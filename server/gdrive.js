import fs from 'fs';
import path from 'path';
import { createDiskStore } from './store.js';

const ROOT_FOLDER_NAME = 'KyarYeikDhamma_Archive';

export function createGoogleDriveManager(dataDir, youtubeManager) {
  const folderStore = createDiskStore(path.join(dataDir, 'gdrive_folders.json'), {
    rootId: '',
    episodeFolders: {},
  });

  async function findOrCreateFolder(accessToken, name, parentId = '') {
    const qParts = [
      `mimeType='application/vnd.google-apps.folder'`,
      `name='${name.replace(/'/g, "\\'")}'`,
      'trashed=false',
    ];
    if (parentId) qParts.push(`'${parentId}' in parents`);

    const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qParts.join(' and '))}&fields=files(id,name)&pageSize=5`;
    const sr = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const sj = await sr.json();
    if (!sr.ok) {
      throw new Error(
        sj.error?.message ||
          `Google Drive API error (${sr.status}). Make sure Google Drive API is enabled and reconnect Google OAuth.`
      );
    }
    if (sj.files?.[0]?.id) return sj.files[0].id;

    const createResp = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });
    const cj = await createResp.json();
    if (!createResp.ok || !cj.id) {
      throw new Error(cj.error?.message || 'Failed to create Google Drive archive folder');
    }
    return cj.id;
  }

  async function ensureEpisodeFolder(accessToken, episode) {
    const cached = folderStore.read();
    const rootId = cached.rootId || (await findOrCreateFolder(accessToken, ROOT_FOLDER_NAME));
    const episodeFolders = { ...(cached.episodeFolders || {}) };
    const audioLibraryFolderId = cached.audioLibraryFolderId || '';

    const titleMm = String(episode.burmeseTitle || 'တရားတော်').replace(/[\\/:*?"<>|]/g, '').trim();
    const titleEn = String(episode.englishSubtitle || '').replace(/[\\/:*?"<>|]/g, '').trim();
    const folderName = titleEn
      ? `${titleMm} — ${titleEn} (${episode.id})`
      : `${titleMm} (${episode.id})`;

    if (!episodeFolders[episode.id]) {
      episodeFolders[episode.id] = await findOrCreateFolder(accessToken, folderName, rootId);
      folderStore.write({ rootId, episodeFolders, audioLibraryFolderId });
    } else if (!cached.rootId) {
      folderStore.write({ rootId, episodeFolders, audioLibraryFolderId });
    }

    return {
      rootId,
      episodeFolderId: episodeFolders[episode.id],
      episodeFolderName: folderName,
    };
  }

  async function ensureAudioLibraryFolder(accessToken) {
    const cached = folderStore.read();
    const rootId = cached.rootId || (await findOrCreateFolder(accessToken, ROOT_FOLDER_NAME));
    if (cached.audioLibraryFolderId) return cached.audioLibraryFolderId;
    const audioLibraryFolderId = await findOrCreateFolder(accessToken, 'Audio_Library', rootId);
    folderStore.write({
      rootId,
      episodeFolders: cached.episodeFolders || {},
      audioLibraryFolderId,
    });
    return audioLibraryFolderId;
  }

  async function archiveAudioToLibrary({ filePath, displayName = '', fallbackOrigin = '' }) {
    if (!filePath || !fs.existsSync(filePath)) throw new Error('Audio file not found');
    const accessToken = await youtubeManager.getValidAccessToken(fallbackOrigin);
    const folderId = await ensureAudioLibraryFolder(accessToken);
    const cleanName = String(displayName || path.basename(filePath)).replace(/[\\/:*?"<>|]/g, '_').trim();
    const finalName = /\.mp3$/i.test(cleanName) ? cleanName : `${cleanName}.mp3`;
    return uploadFileResumable(accessToken, filePath, finalName, 'audio/mpeg', folderId);
  }

  async function uploadFileResumable(accessToken, filePath, targetName, mimeType, parentId) {
    const stat = fs.statSync(filePath);
    const initResp = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': mimeType,
          'X-Upload-Content-Length': String(stat.size),
        },
        body: JSON.stringify({
          name: targetName,
          parents: [parentId],
        }),
      }
    );
    if (!initResp.ok) {
      const txt = await initResp.text();
      throw new Error(`Drive upload init failed (${initResp.status}): ${txt.slice(0, 260)}`);
    }
    const uploadUrl = initResp.headers.get('location');
    if (!uploadUrl) throw new Error('Google Drive did not return resumable upload URL');

    const buf = fs.readFileSync(filePath);
    const putResp = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': mimeType,
        'Content-Length': String(stat.size),
      },
      body: buf,
    });
    const json = await putResp.json();
    if (!putResp.ok || !json.id) {
      throw new Error(`Drive file upload failed (${putResp.status}): ${JSON.stringify(json).slice(0, 260)}`);
    }
    return {
      id: json.id,
      name: json.name || targetName,
      url: json.webViewLink || `https://drive.google.com/file/d/${json.id}/view`,
      bytes: stat.size,
      uploadedAt: new Date().toISOString(),
    };
  }

  async function archiveEpisode({
    episode,
    videoPath = '',
    animationPath = '',
    audioPath = '',
    thumbnailPath = '',
    mySrtPath = '',
    enSrtPath = '',
    fallbackOrigin = '',
    onProgress = () => {},
  }) {
    const accessToken = await youtubeManager.getValidAccessToken(fallbackOrigin);
    onProgress(10, `Preparing folder "${episode.burmeseTitle}" in 5TB Google Drive...`);
    const { episodeFolderId, episodeFolderName } = await ensureEpisodeFolder(accessToken, episode);

    const prev = episode.archive || {};
    const sameFolder = prev.episodeFolderId === episodeFolderId;
    const result = {
      status: 'archived',
      episodeFolderId,
      episodeFolderName,
      rootFolderUrl: `https://drive.google.com/drive/folders/${episodeFolderId}`,
      video: sameFolder ? (prev.video || null) : null,
      animation: sameFolder ? (prev.animation || null) : null,
      audio: sameFolder ? (prev.audio || null) : null,
      thumbnail: sameFolder ? (prev.thumbnail || null) : null,
      mySrt: sameFolder ? (prev.mySrt || null) : null,
      enSrt: sameFolder ? (prev.enSrt || null) : null,
      archivedAt: new Date().toISOString(),
    };

    if (videoPath && fs.existsSync(videoPath)) {
      const vName = `final_${path.basename(videoPath)}`;
      if (result.video?.name !== vName) {
        onProgress(30, `Uploading Final MP4 (${(fs.statSync(videoPath).size / 1048576).toFixed(1)} MB)...`);
        result.video = await uploadFileResumable(accessToken, videoPath, vName, 'video/mp4', episodeFolderId);
      }
    }

    if (animationPath && fs.existsSync(animationPath)) {
      const aName = `clean_animation_${path.basename(animationPath)}`;
      if (result.animation?.name !== aName) {
        onProgress(60, 'Uploading Clean Animation Loop...');
        result.animation = await uploadFileResumable(accessToken, animationPath, aName, 'video/mp4', episodeFolderId);
      }
    }

    if (audioPath && fs.existsSync(audioPath)) {
      const auName = `audio_${path.basename(audioPath)}`;
      if (result.audio?.name !== auName) {
        onProgress(72, 'Uploading Dhamma MP3 Audio...');
        result.audio = await uploadFileResumable(accessToken, audioPath, auName, 'audio/mpeg', episodeFolderId);
      }
    }

    if (thumbnailPath && fs.existsSync(thumbnailPath)) {
      const ext = path.extname(thumbnailPath) || '.png';
      const tName = `thumbnail_1280x720${ext}`;
      if (result.thumbnail?.name !== tName) {
        onProgress(82, 'Uploading 1280×720 Thumbnail...');
        const mime = ext.toLowerCase() === '.jpg' ? 'image/jpeg' : 'image/png';
        result.thumbnail = await uploadFileResumable(accessToken, thumbnailPath, tName, mime, episodeFolderId);
      }
    }

    if (mySrtPath && fs.existsSync(mySrtPath)) {
      const sName = 'subtitles_my.srt';
      if (result.mySrt?.name !== sName) {
        onProgress(92, 'Uploading Myanmar SRT Subtitles...');
        result.mySrt = await uploadFileResumable(accessToken, mySrtPath, sName, 'text/plain', episodeFolderId);
      }
    }

    if (enSrtPath && fs.existsSync(enSrtPath)) {
      const eName = 'subtitles_en.srt';
      if (result.enSrt?.name !== eName) {
        result.enSrt = await uploadFileResumable(accessToken, enSrtPath, eName, 'text/plain', episodeFolderId);
      }
    }

    onProgress(100, `Safely archived to "${episodeFolderName}"!`);
    return result;
  }

  return { archiveEpisode, archiveAudioToLibrary };
}
