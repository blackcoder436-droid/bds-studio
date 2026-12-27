import React, { useEffect, useState } from 'react';
import {
  Youtube,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  Sparkles,
  ExternalLink,
  Image as ImageIcon,
  Film,
  Subtitles,
  Link2,
  Unlink,
} from 'lucide-react';

function fmtChapterTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function toBurmeseDigits(num) {
  const map = ['၀', '၁', '၂', '၃', '၄', '၅', '၆', '၇', '၈', '၉'];
  return String(num).replace(/\d/g, (d) => map[Number(d)]);
}

function buildAutoYouTubeMetadata(ep) {
  const titleMy = ep.burmeseTitle || 'တရားတော်';
  const titleEn = ep.englishSubtitle || 'DHAMMA';
  const sayadaw = ep.sayadawName || 'မင်းကွန်းတိပိဋကဓရ ဆရာတော်ဘုရားကြီး';
  const segs = ep.subtitles?.segments || [];
  const rounds = Math.max(1, Number(ep.rounds) || 1);
  const singleDur = Number(ep.audio?.duration) || (segs.length ? segs[segs.length - 1].end : 120);

  let chapters = '00:00 အစ';
  if (rounds > 1 && singleDur > 10) {
    const step = rounds > 27 ? Math.ceil(rounds / 18) : 1;
    const lines = [];
    for (let r = 0; r < rounds; r += step) {
      lines.push(`${fmtChapterTime(r * singleDur)} အခေါက် (${toBurmeseDigits(r + 1)}) — ${titleMy}`);
    }
    chapters = lines.join('\n');
  } else if (segs.length >= 10) {
    const midIdx = Math.floor(segs.length / 2);
    const introEnd = segs.findIndex((s) => /ကရဏီယ|နမော/i.test(s.pali || s.text || ''));
    const lines = ['00:00 နိဒါန်း'];
    if (introEnd > 0) {
      lines.push(`${fmtChapterTime(segs[introEnd].start)} ${titleMy} ပါဠိတော်`);
    } else {
      lines.push(`${fmtChapterTime(segs[midIdx].start)} ${titleMy} (အလယ်ပိုင်း)`);
    }
    const lastEnd = segs[segs.length - 1]?.end || 0;
    if (lastEnd > 10) lines.push(`${fmtChapterTime(lastEnd)} အပိတ်`);
    chapters = lines.join('\n');
  }

  const burmeseRounds = toBurmeseDigits(rounds);
  const roundsTitleMy = rounds > 1 ? ` (${burmeseRounds}) ကြိမ် ရွတ်ဖတ်ပူဇော်ခြင်း` : ' ပါဠိတော်';
  const roundsTitleEn = rounds > 1 ? ` (${rounds} ROUNDS)` : '';
  let title = `${titleMy}${roundsTitleMy} (မြန်မာစာတန်းထိုး) | ${sayadaw} | ${titleEn}${roundsTitleEn}`;
  if (title.length > 100) {
    // Clean YouTube <=100 char fit without cutting mid-word!
    const shortTitle = `${titleMy}${rounds > 1 ? ` (${burmeseRounds}) ကြိမ်` : ''} (မြန်မာစာတန်းထိုး) | ${sayadaw} | ${titleEn}`;
    title = shortTitle.length <= 100 ? shortTitle : `${titleMy}${rounds > 1 ? ` (${burmeseRounds}) ကြိမ်` : ''} (မြန်မာစာတန်းထိုး) | ${titleEn}`.slice(0, 100);
  }
  const description = [
    `🙏 ${titleMy}${roundsTitleMy} — ${sayadaw} ရွတ်ဖတ်ပူဇော်တော်မူအပ်သော တရားတော် (မြန်မာစာတန်းထိုးအပြည့်အစုံ)။`,
    '',
    'နံနက်အိပ်ရာထ၊ ညအိပ်ရာဝင်ချိန်များတွင် စိတ်အေးချမ်းသာစွာ နာယူကြည်ညို၍ ကုသိုလ်တရား ပွားများနိုင်ကြပါစေ။',
    '',
    rounds > 1 ? `⏱️ အခေါက်အလိုက် အချိန်ဇယား (${burmeseRounds} ကြိမ် Chapters)` : '⏱️ Chapters',
    chapters,
    '',
    `🎙️ ရွတ်ဖတ်ပူဇော်သူ: ${sayadaw}`,
    '🎧 အသံဖိုင်မူရင်း Credit: dhammadownload.com',
    '🎬 Animation, Subtitle & Production: ကြာရိပ်ဓမ္မ တရားတော်များ (@KyarYeikDhamma)',
    '',
    '📩 Copyright / ဆက်သွယ်ရန်: myokoaung.dev@gmail.com',
    '(မူပိုင်ခွင့်ဆိုင်ရာ ကိစ္စရပ်များရှိပါက အထက်ပါ email သို့ ဆက်သွယ်ပေးပါရန် မေတ္တာရပ်ခံအပ်ပါသည်။)',
    '',
    `#${titleMy.replace(/\s+/g, '')} #${titleEn.replace(/\s+/g, '')} ${rounds > 1 ? `#${burmeseRounds}ခေါက် #${rounds}Rounds ` : ''}#တရားတော်များ #ကြာရိပ်ဓမ္မ #MyanmarDhamma`,
  ].join('\n');

  const tags = [
    titleMy,
    ...(rounds > 1 ? [`${titleMy} ${burmeseRounds} ခေါက်`, `${titleMy} ${burmeseRounds} ကြိမ်`, `${titleEn} ${rounds} rounds`, 'နံနက်ခင်းပရိတ်', 'ညအိပ်ရာဝင်တရား'] : []),
    titleEn,
    sayadaw,
    'တရားတော်များ',
    'ပရိတ်ကြီး',
    'ပါဠိတော်',
    'မြန်မာစာတန်းထိုး',
    'ကြာရိပ်ဓမ္မ',
    'KyarYeikDhamma',
    'Myanmar Dhamma',
  ].join(', ');

  return { title, description, tags };
}

export default function V3PublishHub({
  episode,
  onUpdateEpisode,
  onOpenEditor,
  onOpenThumbnail,
  onRefresh,
}) {
  const autoMeta = buildAutoYouTubeMetadata(episode);
  const yt = episode.youtube || {};

  const [title, setTitle] = useState(yt.title || autoMeta.title);
  const [description, setDescription] = useState(yt.description || autoMeta.description);
  const [tags, setTags] = useState(yt.tags || autoMeta.tags);
  const [visibility, setVisibility] = useState(yt.visibility || 'unlisted');
  const [publishAt, setPublishAt] = useState(yt.publishAt || '');
  const [playlistId, setPlaylistId] = useState(yt.playlistId || '');
  const [playlists, setPlaylists] = useState([]);
  const [channelStats, setChannelStats] = useState(null);
  const [postCommentEnabled, setPostCommentEnabled] = useState(true);
  const [firstComment, setFirstComment] = useState(
    `🙏 ${episode.burmeseTitle || 'တရားတော်'} ကို နာယူကြည်ညို၍ ကိုယ်စိတ်နှစ်ဖြာ ကျန်းမာချမ်းသာကြပါစေ။\n🎙️ ရွတ်ဖတ်ပူဇော်သူ: ${episode.sayadawName || 'မင်းကွန်းတိပိဋကဓရ ဆရာတော်ဘုရားကြီး'}\n📌 ကြာရိပ်ဓမ္မ တရားတော်များ (@KyarYeikDhamma)`
  );
  const [copiedKey, setCopiedKey] = useState('');

  const [ytStatus, setYtStatus] = useState({ configured: false, connected: false, driveConnected: false, channel: null, redirectUri: '' });
  const [uploadJob, setUploadJob] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [driveJob, setDriveJob] = useState(null);
  const [archivingDrive, setArchivingDrive] = useState(false);

  const startDriveArchive = async () => {
    setArchivingDrive(true);
    setDriveJob({ status: 'uploading', stage: 'Connecting to 5TB Google Drive...', progress: 5 });
    try {
      const r = await fetch('/api/gdrive/archive-episode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episodeId: episode.id }),
      });
      const d = await r.json();
      if (!r.ok) {
        setDriveJob({ status: 'error', stage: 'Failed', progress: 0, error: d.error || 'Archive failed' });
        setArchivingDrive(false);
        return;
      }
      const timer = setInterval(async () => {
        const jr = await fetch(`/api/jobs/${d.jobId}`);
        const jd = await jr.json();
        setDriveJob(jd);
        if (jd.status === 'done' || jd.status === 'error') {
          clearInterval(timer);
          setArchivingDrive(false);
          if (jd.status === 'done' && onRefresh) onRefresh();
        }
      }, 1500);
    } catch (err) {
      setDriveJob({ status: 'error', stage: 'Error', progress: 0, error: String(err) });
      setArchivingDrive(false);
    }
  };

  useEffect(() => {
    const m = buildAutoYouTubeMetadata(episode);
    const y = episode.youtube || {};
    setTitle(y.title || m.title);
    setDescription(y.description || m.description);
    setTags(y.tags || m.tags);
    setVisibility(y.visibility || 'unlisted');
    setPublishAt(y.publishAt || '');
  }, [episode.id]);

  const fetchYtStatus = async () => {
    try {
      const r = await fetch('/api/youtube/status');
      const d = await r.json();
      setYtStatus(d);
      if (d.connected) {
        fetch('/api/youtube/playlists').then((x) => x.json()).then((p) => { if (Array.isArray(p.playlists)) setPlaylists(p.playlists); }).catch(() => {});
        fetch('/api/youtube/stats').then((x) => x.json()).then((s) => { if (s.stats) setChannelStats(s.stats); }).catch(() => {});
      }
    } catch {}
  };

  useEffect(() => {
    fetchYtStatus();
    const onMsg = (ev) => {
      if (ev.data?.type === 'yt-connected') fetchYtStatus();
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  const saveMetadata = async () => {
    await onUpdateEpisode(episode.id, {
      youtube: { title, description, tags, visibility, publishAt, playlistId },
    });
  };

  const handleAutoFill = () => {
    const m = buildAutoYouTubeMetadata(episode);
    setTitle(m.title);
    setDescription(m.description);
    setTags(m.tags);
  };

  const copyField = (key, val) => {
    navigator.clipboard?.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const connectYouTube = async () => {
    const r = await fetch('/api/youtube/auth-url');
    const d = await r.json();
    if (r.ok && d.url) {
      window.open(d.url, 'yt_oauth', 'width=560,height=680');
    } else {
      alert(d.error || 'YouTube OAuth not configured');
    }
  };

  const disconnectYouTube = async () => {
    await fetch('/api/youtube/disconnect', { method: 'POST' });
    fetchYtStatus();
  };

  const startYouTubeUpload = async () => {
    await saveMetadata();
    setUploading(true);
    setUploadJob({ status: 'uploading', stage: 'Starting upload...', progress: 5 });
    try {
      const r = await fetch('/api/youtube/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          episodeId: episode.id,
          title,
          description,
          tags,
          visibility,
          publishAt,
          playlistId,
          firstComment: postCommentEnabled ? firstComment : '',
        }),
      });
      const d = await r.json();
      if (!r.ok) {
        setUploadJob({ status: 'error', stage: 'Failed', progress: 0, error: d.error || 'Upload failed' });
        setUploading(false);
        return;
      }
      const timer = setInterval(async () => {
        const jr = await fetch(`/api/jobs/${d.jobId}`);
        const jd = await jr.json();
        setUploadJob(jd);
        if (jd.status === 'done' || jd.status === 'error') {
          clearInterval(timer);
          setUploading(false);
          if (jd.status === 'done' && onRefresh) onRefresh();
        }
      }, 1500);
    } catch (err) {
      setUploadJob({ status: 'error', stage: 'Error', progress: 0, error: String(err) });
      setUploading(false);
    }
  };

  const hasVideo = Boolean(episode.export?.videoUrl);
  const hasThumb = Boolean(episode.thumbnail?.url);
  const hasSrt = Boolean(episode.export?.mySrtUrl);

  return (
    <div className="hub-page" style={{ padding: '14px 18px' }}>
      <div className="v3-split-even">
        {/* LEFT: Final Video Player + Saved Thumbnail + Captions Check */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <strong style={{ fontSize: 14, color: 'var(--gold)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Film size={15} /> Final 1080p MP4 Preview — {episode.burmeseTitle}
              </strong>
              <span className={`pill ${hasVideo ? 'ok' : 'warn'}`}>
                {hasVideo ? 'Ready' : 'Not Exported Yet'}
              </span>
            </div>

            {hasVideo ? (
              <video
                key={episode.export.videoUrl}
                src={episode.export.videoUrl}
                controls
                playsInline
                style={{ width: '100%', aspectRatio: '16/9', borderRadius: 8, background: '#000', display: 'block' }}
              />
            ) : (
              <div style={{ padding: 32, textAlign: 'center', background: 'var(--panel-2)', borderRadius: 8 }}>
                <div style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 10 }}>
                  Final MP4 video မထုတ်ရသေးပါ။ 3-in-1 Editor မှာ အရင် Export လုပ်ပါ။
                </div>
                <button className="btn btn-primary btn-xs" onClick={onOpenEditor}>
                  Go to 2. 3-in-1 Editor →
                </button>
              </div>
            )}
          </div>

          <div className="v3-two-col">
            {/* Thumbnail Card */}
            <div className="card">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <strong style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ImageIcon size={14} color="var(--gold)" /> Thumbnail (1280×720)
                </strong>
                <button className="btn btn-xs" onClick={onOpenThumbnail}>Edit</button>
              </div>
              {hasThumb ? (
                <img
                  src={`${episode.thumbnail.url}?t=${episode.updatedAt || 1}`}
                  alt="Episode Thumbnail"
                  style={{ width: '100%', aspectRatio: '16/9', objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border)' }}
                />
              ) : (
                <div style={{ padding: 18, textAlign: 'center', background: 'var(--panel-2)', borderRadius: 6, fontSize: 11.5, color: 'var(--muted)' }}>
                  Thumbnail မသိမ်းရသေးပါ — 3. Thumbnail tab မှာ "Save Thumbnail to Episode" နှိပ်ပါ။
                </div>
              )}
            </div>

            {/* Captions & Package Status */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Subtitles size={14} color="#22d3ee" /> Auto-Publish Package Check
              </strong>
              <div className="row" style={{ fontSize: 12 }}>
                {hasVideo ? <CheckCircle2 size={14} color="#4ade80" /> : <AlertTriangle size={14} color="#f59e0b" />}
                <span>1080p Dhamma MP4 Video</span>
              </div>
              <div className="row" style={{ fontSize: 12 }}>
                {hasThumb ? <CheckCircle2 size={14} color="#4ade80" /> : <AlertTriangle size={14} color="#f59e0b" />}
                <span>1280×720 Custom Thumbnail PNG</span>
              </div>
              <div className="row" style={{ fontSize: 12 }}>
                {hasSrt ? <CheckCircle2 size={14} color="#4ade80" /> : <AlertTriangle size={14} color="#f59e0b" />}
                <span>Myanmar Captions (.SRT — {episode.subtitles?.segments?.length || 0} lines)</span>
              </div>

              {/* 5TB Google Drive Archive Box */}
              <div style={{ marginTop: 6, paddingTop: 8, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="row" style={{ justifyContent: 'space-between', fontSize: 11.5 }}>
                  <span style={{ fontWeight: 600, color: 'var(--gold)' }}>5TB Google Drive Backup</span>
                  {episode.archive?.video?.id ? (
                    <span className="pill ok" style={{ fontSize: 10.5 }}>Archived ✓</span>
                  ) : (
                    <span className="pill" style={{ fontSize: 10.5 }}>Not Backed Up</span>
                  )}
                </div>
                {ytStatus.connected && !ytStatus.driveConnected && (
                  <div style={{ fontSize: 11, color: '#fcd34d' }}>
                    Google Drive API ဖွင့်ပြီး ညာဘက်မှာ Disconnect → Connect ပြန်လုပ်ပေးပါ (Drive scope ရရန်)။
                  </div>
                )}
                <button
                  className="btn btn-xs"
                  disabled={!ytStatus.connected || archivingDrive || (!hasVideo && !hasThumb)}
                  onClick={startDriveArchive}
                  style={{ width: '100%', borderColor: '#22d3ee', color: '#22d3ee' }}
                >
                  <Upload size={12} /> {archivingDrive ? 'Backing up to 5TB Drive...' : 'Backup MP4 + Anim + Thumb + SRT to 5TB Drive'}
                </button>
                {driveJob && (
                  <div style={{ fontSize: 11 }}>
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 3 }}>
                      <span style={{ color: '#22d3ee' }}>{driveJob.stage}</span>
                      <span>{driveJob.progress || 0}%</span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${driveJob.progress || 0}%` }} />
                    </div>
                    {driveJob.error && <div style={{ color: '#fca5a5', marginTop: 4 }}>{driveJob.error}</div>}
                  </div>
                )}
                {episode.archive?.rootFolderUrl && (
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <a className="btn btn-xs" href={episode.archive.rootFolderUrl} target="_blank" rel="noreferrer">
                      <ExternalLink size={11} /> Drive Folder
                    </a>
                    {episode.archive.video?.url && (
                      <a className="btn btn-xs" href={episode.archive.video.url} target="_blank" rel="noreferrer">
                        <ExternalLink size={11} /> MP4 on Drive
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: YouTube Metadata + Direct Auto-Upload */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* YouTube OAuth Connection Card */}
          <div className="card" style={{ borderColor: ytStatus.connected ? 'rgba(34,197,94,0.45)' : 'var(--border)' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <strong style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Youtube size={16} color="#ef4444" /> YouTube Auto-Publish Connection
              </strong>
              {ytStatus.connected ? (
                <button className="btn btn-xs" onClick={disconnectYouTube}>
                  <Unlink size={12} /> Disconnect
                </button>
              ) : (
                <button className="btn btn-primary btn-xs" disabled={!ytStatus.configured} onClick={connectYouTube}>
                  <Link2 size={12} /> Connect YouTube Channel
                </button>
              )}
            </div>

            {ytStatus.connected ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 12.5, color: '#4ade80' }}>
                  ✅ Connected: <strong>{ytStatus.channel?.title || 'ကြာရိပ်ဓမ္မ တရားတော်များ'}</strong>{' '}
                  {ytStatus.channel?.customUrl && <span style={{ color: 'var(--muted)' }}>({ytStatus.channel.customUrl})</span>}
                </div>
                {channelStats && (
                  <div className="row" style={{ gap: 10, fontSize: 11.5, color: 'var(--muted)', flexWrap: 'wrap' }}>
                    <span className="pill ok">Subscribers: {channelStats.subscribers.toLocaleString()} / 1,000</span>
                    <span className="pill">Total Views: {channelStats.views.toLocaleString()}</span>
                    <span className="pill">Videos: {channelStats.videos}</span>
                  </div>
                )}
              </div>
            ) : ytStatus.configured ? (
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                OAuth credentials အဆင်သင့်ဖြစ်နေပါပြီ — အပေါ်က <strong>Connect YouTube Channel</strong> ကို နှိပ်ပြီး ချိတ်လိုက်ပါ။
              </div>
            ) : (
              <div style={{ fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.55 }}>
                Auto-Upload ဖွင့်ရန် Google Cloud Console (Free YouTube Data API v3) မှ OAuth Client ID &amp; Secret ကို VPS <code>.env</code> ထဲထည့်ပါ:
                <div style={{ marginTop: 6, padding: '6px 8px', background: 'var(--panel-2)', borderRadius: 6, fontFamily: 'monospace', fontSize: 11 }}>
                  YOUTUBE_CLIENT_ID=...<br />
                  YOUTUBE_CLIENT_SECRET=...<br />
                  YOUTUBE_REDIRECT_URI={ytStatus.redirectUri || 'https://studio.burmesedigitalstore.com/api/youtube/oauth2callback'}
                </div>
              </div>
            )}
          </div>

          {/* YouTube Content / Metadata Editor */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 14, color: 'var(--gold)' }}>YouTube Title, Description &amp; Tags</strong>
              <button className="btn btn-xs" onClick={handleAutoFill}>
                <Sparkles size={12} /> Auto-Fill from Episode
              </button>
            </div>

            <div>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <label className="label">Video Title ({title.length}/100)</label>
                <button className="btn btn-xs" onClick={() => copyField('title', title)}>
                  {copiedKey === 'title' ? <Check size={11} /> : <Copy size={11} />} Copy
                </button>
              </div>
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={saveMetadata} />
            </div>

            <div>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <label className="label">Description (Credits + Auto Chapters ပါပြီး)</label>
                <button className="btn btn-xs" onClick={() => copyField('desc', description)}>
                  {copiedKey === 'desc' ? <Check size={11} /> : <Copy size={11} />} Copy
                </button>
              </div>
              <textarea
                className="textarea"
                rows={7}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={saveMetadata}
                style={{ fontSize: 12, lineHeight: 1.5 }}
              />
            </div>

            <div>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <label className="label">Tags (comma separated)</label>
                <button className="btn btn-xs" onClick={() => copyField('tags', tags)}>
                  {copiedKey === 'tags' ? <Check size={11} /> : <Copy size={11} />} Copy
                </button>
              </div>
              <input className="input" value={tags} onChange={(e) => setTags(e.target.value)} onBlur={saveMetadata} />
            </div>

            <div className="row">
              <div style={{ flex: 1 }}>
                <label className="label">Visibility (Copyright စစ်ရန် Unlisted အကြံပြု)</label>
                <select className="select" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                  <option value="unlisted">Unlisted (Copyright စစ်ပြီးမှ Public ပြောင်း)</option>
                  <option value="private">Private</option>
                  <option value="public">Public (ချက်ချင်းလွှင့်မည်)</option>
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">Schedule Publish (Optional)</label>
                <input
                  type="datetime-local"
                  className="input"
                  value={publishAt}
                  onChange={(e) => setPublishAt(e.target.value)}
                />
              </div>
            </div>

            {/* Playlist Auto-Assign + Auto First Comment */}
            {ytStatus.connected && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, background: 'var(--panel-2)', borderRadius: 8, border: '1px solid var(--border)' }}>
                <div>
                  <label className="label">Auto-Assign Playlist (Optional — {playlists.length} playlists)</label>
                  <select className="select" value={playlistId} onChange={(e) => setPlaylistId(e.target.value)}>
                    <option value="">— No Playlist —</option>
                    {playlists.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.itemCount} videos)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="row" style={{ cursor: 'pointer', fontSize: 12, marginBottom: postCommentEnabled ? 6 : 0 }}>
                    <input
                      type="checkbox"
                      checked={postCommentEnabled}
                      onChange={(e) => setPostCommentEnabled(e.target.checked)}
                    />
                    Auto-Post First Comment (ဆုတောင်းစာ + Credit)
                  </label>
                  {postCommentEnabled && (
                    <textarea
                      className="textarea"
                      rows={3}
                      value={firstComment}
                      onChange={(e) => setFirstComment(e.target.value)}
                      style={{ fontSize: 11.5 }}
                    />
                  )}
                </div>
              </div>
            )}

            <button
              className="btn btn-primary"
              style={{
                width: '100%',
                padding: '11px 14px',
                background: ytStatus.connected ? 'linear-gradient(135deg, #dc2626, #ef4444)' : undefined,
                borderColor: ytStatus.connected ? '#ef4444' : undefined,
              }}
              disabled={!hasVideo || !ytStatus.connected || uploading}
              onClick={startYouTubeUpload}
            >
              <Upload size={15} />
              {uploading
                ? 'Uploading Video + Thumbnail + SRT to YouTube...'
                : 'Auto-Upload Video + Thumbnail + Captions to YouTube'}
            </button>

            {uploadJob && (
              <div className="asset-card" style={{ padding: 10 }}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 12, color: 'var(--gold)' }}>{uploadJob.stage}</span>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>{uploadJob.progress || 0}%</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${uploadJob.progress || 0}%` }} />
                </div>
                {uploadJob.error && <div style={{ color: '#fca5a5', fontSize: 11.5, marginTop: 6 }}>{uploadJob.error}</div>}
              </div>
            )}

            {(episode.youtube?.videoUrl || uploadJob?.outputs?.videoUrl) && (
              <div className="asset-card" style={{ padding: 10, borderColor: 'rgba(34,197,94,0.45)' }}>
                <div style={{ fontSize: 12.5, color: '#4ade80', fontWeight: 600, marginBottom: 6 }}>
                  ✅ Uploaded to YouTube!
                </div>
                <div className="row" style={{ gap: 8 }}>
                  <a
                    className="btn btn-primary btn-xs"
                    href={episode.youtube?.studioUrl || uploadJob?.outputs?.studioUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={12} /> Open in YouTube Studio (Check Copyright)
                  </a>
                  <a
                    className="btn btn-xs"
                    href={episode.youtube?.videoUrl || uploadJob?.outputs?.videoUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={12} /> Watch on YouTube
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
