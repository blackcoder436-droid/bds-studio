import fs from 'fs';
import path from 'path';
import { createDiskStore } from './store.js';

const SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.force-ssl',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/drive.file',
].join(' ');

export function createYouTubeManager(dataDir) {
  const store = createDiskStore(path.join(dataDir, 'youtube_auth.json'), {
    tokens: null,
    channel: null,
  });

  function getConfig(fallbackOrigin = '') {
    const clientId = (process.env.YOUTUBE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.YOUTUBE_CLIENT_SECRET || '').trim();
    const base = (process.env.PUBLIC_BASE_URL || fallbackOrigin || 'http://localhost:3456').replace(/\/+$/, '');
    const redirectUri = (process.env.YOUTUBE_REDIRECT_URI || `${base}/api/youtube/oauth2callback`).trim();
    return { clientId, clientSecret, redirectUri, configured: Boolean(clientId && clientSecret) };
  }

  function getStatus(fallbackOrigin = '') {
    const cfg = getConfig(fallbackOrigin);
    const data = store.read();
    const scopeStr = String(data.tokens?.scope || '');
    return {
      configured: cfg.configured,
      redirectUri: cfg.redirectUri,
      connected: Boolean(data.tokens?.refresh_token || data.tokens?.access_token),
      driveConnected: scopeStr.includes('drive.file') || scopeStr.includes('drive'),
      channel: data.channel || null,
    };
  }

  function getAuthUrl(fallbackOrigin = '') {
    const cfg = getConfig(fallbackOrigin);
    if (!cfg.configured) {
      throw new Error('YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET are not set in .env');
    }
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: cfg.redirectUri,
      response_type: 'code',
      scope: SCOPES,
      access_type: 'offline',
      prompt: 'consent',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async function fetchChannelInfo(accessToken) {
    try {
      const resp = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await resp.json();
      const item = json.items?.[0];
      if (!item) return null;
      return {
        id: item.id,
        title: item.snippet?.title || '',
        customUrl: item.snippet?.customUrl || '',
        thumbnail: item.snippet?.thumbnails?.default?.url || '',
      };
    } catch {
      return null;
    }
  }

  async function exchangeCode(code, fallbackOrigin = '') {
    const cfg = getConfig(fallbackOrigin);
    if (!cfg.configured) throw new Error('YouTube OAuth not configured in .env');

    const body = new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: 'authorization_code',
    });

    const resp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const tokens = await resp.json();
    if (!resp.ok || tokens.error) {
      throw new Error(tokens.error_description || tokens.error || 'OAuth token exchange failed');
    }

    const prev = store.read();
    const merged = {
      ...(prev.tokens || {}),
      ...tokens,
      expiry_date: Date.now() + (Number(tokens.expires_in) || 3500) * 1000,
    };
    const channel = await fetchChannelInfo(merged.access_token);
    store.write({ tokens: merged, channel });
    return { connected: true, channel };
  }

  async function getValidAccessToken(fallbackOrigin = '') {
    const cfg = getConfig(fallbackOrigin);
    const data = store.read();
    if (!data.tokens) throw new Error('YouTube channel is not connected. Please connect first.');

    if (data.tokens.access_token && data.tokens.expiry_date && Date.now() < data.tokens.expiry_date - 60000) {
      return data.tokens.access_token;
    }

    if (!data.tokens.refresh_token) {
      throw new Error('Missing YouTube refresh token. Please reconnect your YouTube channel.');
    }

    const body = new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: data.tokens.refresh_token,
      grant_type: 'refresh_token',
    });

    const resp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const refreshed = await resp.json();
    if (!resp.ok || refreshed.error) {
      throw new Error(refreshed.error_description || refreshed.error || 'Failed to refresh YouTube token');
    }

    const updated = {
      ...data.tokens,
      access_token: refreshed.access_token,
      expiry_date: Date.now() + (Number(refreshed.expires_in) || 3500) * 1000,
    };
    store.write({ ...data, tokens: updated });
    return updated.access_token;
  }

  function disconnect() {
    store.write({ tokens: null, channel: null });
    return { connected: false };
  }

  async function listPlaylists(fallbackOrigin = '') {
    const accessToken = await getValidAccessToken(fallbackOrigin);
    const resp = await fetch(
      'https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=50',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const json = await resp.json();
    if (!resp.ok) throw new Error(json.error?.message || 'Failed to fetch playlists');
    return (json.items || []).map((p) => ({
      id: p.id,
      title: p.snippet?.title || '',
      itemCount: p.contentDetails?.itemCount || 0,
    }));
  }

  async function getChannelStats(fallbackOrigin = '') {
    const accessToken = await getValidAccessToken(fallbackOrigin);
    const resp = await fetch(
      'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const json = await resp.json();
    const item = json.items?.[0];
    if (!item) return null;
    return {
      id: item.id,
      title: item.snippet?.title || '',
      customUrl: item.snippet?.customUrl || '',
      subscribers: Number(item.statistics?.subscriberCount || 0),
      views: Number(item.statistics?.viewCount || 0),
      videos: Number(item.statistics?.videoCount || 0),
    };
  }

  async function addVideoToPlaylist(accessToken, playlistId, videoId) {
    if (!playlistId || !videoId) return false;
    try {
      const resp = await fetch('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          snippet: {
            playlistId,
            resourceId: { kind: 'youtube#video', videoId },
          },
        }),
      });
      return resp.ok;
    } catch {
      return false;
    }
  }

  async function postFirstComment(accessToken, videoId, text) {
    const clean = String(text || '').trim();
    if (!clean || !videoId) return false;
    try {
      const resp = await fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          snippet: {
            videoId,
            topLevelComment: {
              snippet: { textOriginal: clean },
            },
          },
        }),
      });
      return resp.ok;
    } catch {
      return false;
    }
  }

  async function uploadEpisode({
    videoPath,
    thumbnailPath,
    srtPath,
    title,
    description,
    tags = [],
    visibility = 'unlisted',
    categoryId = '22',
    publishAt = '',
    playlistId = '',
    firstComment = '',
    fallbackOrigin = '',
    onProgress = () => {},
  }) {
    if (!videoPath || !fs.existsSync(videoPath)) {
      throw new Error('Exported MP4 video file not found.');
    }

    const accessToken = await getValidAccessToken(fallbackOrigin);
    const stat = fs.statSync(videoPath);
    const cleanTags = (Array.isArray(tags) ? tags : String(tags || '').split(','))
      .map((t) => String(t).trim())
      .filter(Boolean)
      .slice(0, 30);

    const statusObj = {
      privacyStatus: publishAt ? 'private' : visibility || 'unlisted',
      selfDeclaredMadeForKids: false,
    };
    if (publishAt) {
      statusObj.publishAt = new Date(publishAt).toISOString();
    }

    const metadata = {
      snippet: {
        title: String(title || 'ကြာရိပ်ဓမ္မ တရားတော်').slice(0, 100),
        description: String(description || '').slice(0, 4900),
        tags: cleanTags,
        categoryId: String(categoryId || '22'),
        defaultLanguage: 'my',
        defaultAudioLanguage: 'my',
      },
      status: statusObj,
    };

    onProgress(10, 'Initializing YouTube resumable upload...');
    const initResp = await fetch(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Length': String(stat.size),
          'X-Upload-Content-Type': 'video/mp4',
        },
        body: JSON.stringify(metadata),
      }
    );

    if (!initResp.ok) {
      const errText = await initResp.text();
      throw new Error(`YouTube upload init failed (${initResp.status}): ${errText.slice(0, 300)}`);
    }

    const uploadUrl = initResp.headers.get('location');
    if (!uploadUrl) throw new Error('YouTube did not return a resumable upload URL.');

    // Official Google Chunked Resumable Upload (16MB chunks = 64 * 256KB):
    // Uses constant ~16MB RAM even for 2GB-10GB videos (never fs.readFileSync OOM / 35% stall!)
    const totalBytes = stat.size;
    const totalMB = (totalBytes / 1048576).toFixed(1);
    const CHUNK_SIZE = 16 * 1024 * 1024; // 16 MB (exact multiple of 256 KB)
    const fd = fs.openSync(videoPath, 'r');
    const chunkBuf = Buffer.allocUnsafe(Math.min(CHUNK_SIZE, Math.max(1, totalBytes)));
    let offset = 0;
    let videoJson = null;

    try {
      onProgress(15, `Uploading MP4 (0.0 / ${totalMB} MB) to YouTube...`);
      while (offset < totalBytes) {
        const len = Math.min(CHUNK_SIZE, totalBytes - offset);
        const bytesRead = fs.readSync(fd, chunkBuf, 0, len, offset);
        if (bytesRead <= 0) break;
        const slice = bytesRead === chunkBuf.length ? chunkBuf : chunkBuf.subarray(0, bytesRead);
        const rangeEnd = offset + bytesRead - 1;

        let putResp = null;
        let lastErr = null;
        for (let attempt = 1; attempt <= 4; attempt++) {
          try {
            putResp = await fetch(uploadUrl, {
              method: 'PUT',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'video/mp4',
                'Content-Length': String(bytesRead),
                'Content-Range': `bytes ${offset}-${rangeEnd}/${totalBytes}`,
              },
              body: slice,
            });
            if (putResp.status === 308 || putResp.ok) break;
            if (putResp.status >= 500 || putResp.status === 429) {
              lastErr = new Error(`HTTP ${putResp.status}`);
              await new Promise((r) => setTimeout(r, 1500 * attempt));
              continue;
            }
            const errTxt = await putResp.text().catch(() => '');
            throw new Error(`YouTube chunk upload failed (${putResp.status}): ${errTxt.slice(0, 300)}`);
          } catch (e) {
            lastErr = e;
            if (attempt < 4 && !/chunk upload failed \(4\d\d\)/i.test(e.message || '')) {
              await new Promise((r) => setTimeout(r, 1500 * attempt));
              continue;
            }
            throw e;
          }
        }

        if (!putResp) throw lastErr || new Error('YouTube chunk upload failed (no response).');

        if (putResp.status === 308) {
          const rangeHeader = putResp.headers.get('range');
          if (rangeHeader) {
            const m = rangeHeader.match(/bytes=0-(\d+)/i);
            offset = m ? Number(m[1]) + 1 : rangeEnd + 1;
          } else {
            offset = rangeEnd + 1;
          }
          const uploadedMB = (offset / 1048576).toFixed(1);
          const pct = Math.min(75, 15 + Math.round((offset / totalBytes) * 60));
          onProgress(pct, `Uploading MP4 (${uploadedMB} / ${totalMB} MB) to YouTube...`);
        } else if (putResp.ok) {
          videoJson = await putResp.json();
          offset = totalBytes;
          onProgress(76, `MP4 Uploaded (${totalMB} MB) — finalizing...`);
        } else {
          const errTxt = await putResp.text().catch(() => '');
          throw new Error(`YouTube video upload failed (${putResp.status}): ${errTxt.slice(0, 300)}`);
        }
      }
    } finally {
      try { fs.closeSync(fd); } catch {}
    }

    if (!videoJson || !videoJson.id) {
      throw new Error(`YouTube video upload finished without returning video ID.`);
    }

    const videoId = videoJson.id;
    let thumbnailSet = false;
    let captionUploaded = false;

    // Upload Custom Thumbnail PNG if provided
    if (thumbnailPath && fs.existsSync(thumbnailPath)) {
      onProgress(78, 'Setting custom 1280×720 Thumbnail on YouTube...');
      try {
        const thumbBuf = fs.readFileSync(thumbnailPath);
        const mime = thumbnailPath.toLowerCase().endsWith('.jpg') ? 'image/jpeg' : 'image/png';
        const tResp = await fetch(
          `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': mime,
              'Content-Length': String(thumbBuf.length),
            },
            body: thumbBuf,
          }
        );
        thumbnailSet = tResp.ok;
      } catch {
        thumbnailSet = false;
      }
    }

    // Upload Myanmar SRT Captions if provided
    if (srtPath && fs.existsSync(srtPath)) {
      onProgress(90, 'Uploading Myanmar SRT Captions...');
      try {
        const srtContent = fs.readFileSync(srtPath, 'utf8');
        const boundary = 'dhamma_srt_boundary_' + Date.now();
        const capMeta = JSON.stringify({
          snippet: {
            videoId,
            language: 'my',
            name: 'Myanmar (မြန်မာ)',
            isDraft: false,
          },
        });
        const multipartBody =
          `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${capMeta}\r\n` +
          `--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n${srtContent}\r\n` +
          `--${boundary}--`;
        const cResp = await fetch(
          'https://www.googleapis.com/upload/youtube/v3/captions?uploadType=multipart&part=snippet',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': `multipart/related; boundary=${boundary}`,
            },
            body: multipartBody,
          }
        );
        captionUploaded = cResp.ok;
      } catch {
        captionUploaded = false;
      }
    }

    let playlistAdded = false;
    if (playlistId) {
      onProgress(94, 'Adding video to selected YouTube Playlist...');
      playlistAdded = await addVideoToPlaylist(accessToken, playlistId, videoId);
    }

    let commentPosted = false;
    if (firstComment && String(firstComment).trim()) {
      onProgress(97, 'Posting blessing/credit first comment...');
      commentPosted = await postFirstComment(accessToken, videoId, firstComment);
    }

    onProgress(100, 'Uploaded to YouTube!');
    return {
      videoId,
      videoUrl: `https://youtu.be/${videoId}`,
      studioUrl: `https://studio.youtube.com/video/${videoId}/edit`,
      thumbnailSet,
      captionUploaded,
      playlistAdded,
      commentPosted,
      visibility: statusObj.privacyStatus,
    };
  }

  function buildDefaultDhammaDescription(ep = {}) {
    const titleMy = ep.burmeseTitle || 'တရားတော်';
    const titleEn = ep.englishSubtitle || 'DHAMMA';
    const sayadaw = ep.sayadawName || 'မင်းကွန်းတိပိဋကဓရ ဆရာတော်ဘုရားကြီး';
    const rounds = Math.max(1, Number(ep.rounds) || 1);
    const toMm = (n) => String(n).replace(/\d/g, (d) => ['၀', '၁', '၂', '၃', '၄', '၅', '၆', '၇', '၈', '၉'][Number(d)]);
    const roundsText = rounds > 1 ? ` (${toMm(rounds)}) ကြိမ် ရွတ်ဖတ်ပူဇော်ခြင်း` : ' ပါဠိတော်';
    return [
      `🙏 ${titleMy}${roundsText} — ${sayadaw} ရွတ်ဖတ်ပူဇော်တော်မူအပ်သော တရားတော် (မြန်မာစာတန်းထိုးအပြည့်အစုံ)။`,
      '',
      'နံနက်အိပ်ရာထ၊ ညအိပ်ရာဝင်ချိန်များတွင် စိတ်အေးချမ်းသာစွာ နာယူကြည်ညို၍ ကုသိုလ်တရား ပွားများနိုင်ကြပါစေ။',
      '',
      `🎙️ ရွတ်ဖတ်ပူဇော်သူ: ${sayadaw}`,
      '🎧 အသံဖိုင်မူရင်း Credit: dhammadownload.com',
      '🎬 Animation, Subtitle & Production: ကြာရိပ်ဓမ္မ တရားတော်များ (@KyarYeikDhamma)',
      '',
      '📩 Copyright / ဆက်သွယ်ရန်: myokoaung.dev@gmail.com',
      '(မူပိုင်ခွင့်ဆိုင်ရာ ကိစ္စရပ်များရှိပါက အထက်ပါ email သို့ ဆက်သွယ်ပေးပါရန် မေတ္တာရပ်ခံအပ်ပါသည်။)',
      '',
      `#${titleMy.replace(/\s+/g, '')} #${titleEn.replace(/\s+/g, '')} #တရားတော်များ #ကြာရိပ်ဓမ္မ #MyanmarDhamma`,
    ].join('\n');
  }

  async function updateVideoMetadata({ videoId, title, description, tags, categoryId = '22', fallbackOrigin = '' }) {
    if (!videoId) throw new Error('videoId is required.');
    const accessToken = await getValidAccessToken(fallbackOrigin);
    // Fetch existing snippet first so unspecified fields are preserved
    const getResp = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(videoId)}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const getJson = await getResp.json();
    const curSnippet = getJson.items?.[0]?.snippet;
    if (!getResp.ok || !curSnippet) {
      throw new Error(getJson.error?.message || `YouTube video not found: ${videoId}`);
    }

    const cleanTags =
      tags !== undefined && tags !== null && String(tags).trim() !== ''
        ? (Array.isArray(tags) ? tags : String(tags).split(','))
            .map((t) => String(t).trim())
            .filter(Boolean)
            .slice(0, 30)
        : curSnippet.tags || [];

    const nextSnippet = {
      title: String(title || curSnippet.title || '').slice(0, 100),
      description: String(description !== undefined ? description : curSnippet.description || '').slice(0, 4900),
      tags: cleanTags,
      categoryId: String(categoryId || curSnippet.categoryId || '22'),
      defaultLanguage: curSnippet.defaultLanguage || 'my',
      defaultAudioLanguage: curSnippet.defaultAudioLanguage || 'my',
    };

    const putResp = await fetch('https://www.googleapis.com/youtube/v3/videos?part=snippet', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify({ id: videoId, snippet: nextSnippet }),
    });
    const putJson = await putResp.json();
    if (!putResp.ok || !putJson.id) {
      throw new Error(putJson.error?.message || `YouTube metadata update failed (${putResp.status})`);
    }
    return {
      ok: true,
      videoId: putJson.id,
      title: putJson.snippet?.title,
      descriptionLength: (putJson.snippet?.description || '').length,
      tagsCount: (putJson.snippet?.tags || []).length,
      studioUrl: `https://studio.youtube.com/video/${putJson.id}/edit`,
    };
  }

  return {
    getStatus,
    getAuthUrl,
    exchangeCode,
    disconnect,
    getValidAccessToken,
    listPlaylists,
    getChannelStats,
    uploadEpisode,
    buildDefaultDhammaDescription,
    updateVideoMetadata,
  };
}
