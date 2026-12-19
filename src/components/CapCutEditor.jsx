import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Film,
  Music,
  Type,
  Sparkles,
  Sliders,
  Image as ImageIcon,
  Upload,
  Link2,
  RefreshCw,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Scissors,
  Copy,
  Check,
  Trash2,
  ZoomIn,
  ZoomOut,
  Eye,
  Maximize2,
  Cpu,
  Keyboard,
  FileText,
  Download,
  Plus,
  ArrowLeftRight,
} from 'lucide-react';

function fmtTc(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(2).padStart(5, '0');
  return `${String(m).padStart(2, '0')}:${rem}`;
}

function parseSrtText(text) {
  const blocks = text.replace(/\r/g, '').trim().split(/\n\n+/);
  const toSec = (t) => {
    const m = t.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    if (!m) return 0;
    return (
      parseInt(m[1], 10) * 3600 +
      parseInt(m[2], 10) * 60 +
      parseInt(m[3], 10) +
      parseInt(m[4].padEnd(3, '0').slice(0, 3), 10) / 1000
    );
  };
  const out = [];
  for (const b of blocks) {
    const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
    const idx = lines.findIndex((l) => l.includes('-->'));
    if (idx === -1) continue;
    const [a, c] = lines[idx].split('-->');
    out.push({
      id: `tc-${Date.now()}-${out.length}`,
      start: Number(toSec(a).toFixed(2)),
      end: Number(toSec(c).toFixed(2)),
      text: lines.slice(idx + 1).join(' '),
      fontSize: 54,
      bgStyle: 'sacred-box',
      position: 'bottom',
    });
  }
  return out;
}

export default function CapCutEditor({
  project,
  onUpdateProject,
  library,
  onRefreshAll,
  whisperReady,
  exportJob,
  exporting,
  onExportProject,
}) {
  const [rail, setRail] = useState('media'); // media | audio | text | ai | effects | thumb
  const [selected, setSelected] = useState(null); // { track: 'video'|'audio'|'text', id }
  const [zoom, setZoom] = useState(1);
  const [showSafe, setShowSafe] = useState(false);

  // Playback state
  const a1Ref = useRef(null);
  const a2Ref = useRef(null);
  const monitorRef = useRef(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // URL Importer state
  const [importUrl, setImportUrl] = useState('');
  const [importingUrl, setImportingUrl] = useState(false);
  const [importErr, setImportErr] = useState('');

  // Whisper / Tap-Sync state
  const [refScript, setRefScript] = useState('');
  const [whisperBusy, setWhisperBusy] = useState(false);
  const [whisperErr, setWhisperErr] = useState('');
  const [tapMode, setTapMode] = useState(false);
  const [tapIdx, setTapIdx] = useState(0);

  // Freeform AI Studio state (ZERO theme restrictions)
  const [aiType, setAiType] = useState('video');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiDuration, setAiDuration] = useState(10);
  const [copiedKey, setCopiedKey] = useState('');

  // Thumbnail Canvas state
  const thumbCanvasRef = useRef(null);
  const [thumbTitle, setThumbTitle] = useState(project.name || '');
  const [thumbSub, setThumbSub] = useState('');
  const [thumbAlign, setThumbAlign] = useState('left');
  const [thumbBg, setThumbBg] = useState('');

  const vClips = project.tracks?.video || [];
  const aClips = project.tracks?.audio || [];
  const tClips = project.tracks?.text || [];

  const mainVideo = vClips[0] || null;
  const voiceClip = aClips.find((c) => c.track === 'A1') || aClips[0] || null;
  const musicClip = aClips.find((c) => c.track === 'A2') || null;

  const totalDuration = useMemo(() => {
    const vMax = vClips.reduce((m, c) => Math.max(m, (c.start || 0) + (c.duration || 10)), 0);
    const aMax = aClips.reduce((m, c) => Math.max(m, (c.start || 0) + (c.duration || 0)), 0);
    const tMax = tClips.reduce((m, c) => Math.max(m, c.end || 0), 0);
    return Math.max(15, vMax, aMax, tMax);
  }, [vClips, aClips, tClips]);

  // Sync audio playback
  useEffect(() => {
    const a1 = a1Ref.current;
    if (!a1) return;
    const onTime = () => setCurrentTime(a1.currentTime);
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    a1.addEventListener('timeupdate', onTime);
    a1.addEventListener('play', onPlay);
    a1.addEventListener('pause', onPause);
    a1.addEventListener('ended', onPause);
    return () => {
      a1.removeEventListener('timeupdate', onTime);
      a1.removeEventListener('play', onPlay);
      a1.removeEventListener('pause', onPause);
      a1.removeEventListener('ended', onPause);
    };
  }, [voiceClip?.url]);

  // Sync music volume
  useEffect(() => {
    if (a1Ref.current && voiceClip) a1Ref.current.volume = Math.min(1, Number(voiceClip.volume ?? 1));
    if (a2Ref.current && musicClip) a2Ref.current.volume = Math.min(1, Number(musicClip.volume ?? 0.25));
  }, [voiceClip, musicClip]);

  // Fallback timer playback when there's no A1 audio clip
  useEffect(() => {
    if (!isPlaying || voiceClip?.url) return;
    const timer = setInterval(() => {
      setCurrentTime((t) => (t + 0.05 >= totalDuration ? 0 : Number((t + 0.05).toFixed(2))));
    }, 50);
    return () => clearInterval(timer);
  }, [isPlaying, voiceClip?.url, totalDuration]);

  // Spacebar Tap-Sync
  useEffect(() => {
    if (!tapMode) return;
    const onKey = (e) => {
      if (e.code === 'Space' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        const now = a1Ref.current ? a1Ref.current.currentTime : currentTime;
        const next = [...tClips];
        if (tapIdx < next.length) {
          if (tapIdx > 0) {
            next[tapIdx - 1] = {
              ...next[tapIdx - 1],
              end: Math.max(next[tapIdx - 1].start + 0.3, Number(now.toFixed(2))),
            };
          }
          next[tapIdx] = { ...next[tapIdx], start: Number(now.toFixed(2)), end: Number((now + 4.5).toFixed(2)) };
        } else if (tapIdx === next.length && next.length > 0) {
          next[next.length - 1] = {
            ...next[next.length - 1],
            end: Math.max(next[next.length - 1].start + 0.4, Number(now.toFixed(2))),
          };
        }
        onUpdateProject({ tracks: { text: next } });
        if (tapIdx >= next.length) setTapMode(false);
        else setTapIdx((i) => i + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tapMode, tapIdx, tClips, currentTime, onUpdateProject]);

  // Render Thumbnail Canvas whenever on Thumb rail
  useEffect(() => {
    if (rail !== 'thumb' || !thumbCanvasRef.current) return;
    const canvas = thumbCanvasRef.current;
    const ctx = canvas.getContext('2d');
    const W = 1280;
    const H = 720;
    const bgSrc = thumbBg || (mainVideo?.mediaType === 'image' ? mainVideo.url : library.images[0]?.url || '');

    const paint = (img) => {
      ctx.fillStyle = '#111116';
      ctx.fillRect(0, 0, W, H);
      if (img) {
        const sc = Math.max(W / img.width, H / img.height);
        ctx.drawImage(img, (W - img.width * sc) / 2, (H - img.height * sc) / 2, img.width * sc, img.height * sc);
      }
      const scrim =
        thumbAlign === 'left'
          ? ctx.createLinearGradient(0, 0, W * 0.62, 0)
          : ctx.createLinearGradient(W, 0, W * 0.38, 0);
      scrim.addColorStop(0, 'rgba(6,6,10,0.88)');
      scrim.addColorStop(1, 'rgba(6,6,10,0)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, W, H);

      const x = thumbAlign === 'left' ? 72 : W - 72;
      ctx.textAlign = thumbAlign === 'left' ? 'left' : 'right';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 16;
      ctx.font = '700 88px "Noto Serif Myanmar", "Padauk", system-ui, sans-serif';
      ctx.fillStyle = '#f5c26b';
      ctx.fillText(thumbTitle || project.name, x, 310, 720);

      if (thumbSub.trim()) {
        ctx.font = '500 32px "Noto Sans Myanmar", system-ui, sans-serif';
        ctx.fillStyle = '#f4f4f8';
        ctx.fillText(thumbSub, x, 395, 700);
      }
      ctx.shadowBlur = 0;
    };

    if (bgSrc) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => paint(img);
      img.onerror = () => paint(null);
      img.src = bgSrc;
    } else {
      paint(null);
    }
  }, [rail, thumbBg, thumbTitle, thumbSub, thumbAlign, mainVideo, library.images, project.name]);

  const togglePlay = () => {
    if (voiceClip?.url && a1Ref.current) {
      if (a1Ref.current.paused) {
        a1Ref.current.play().catch(() => {});
        a2Ref.current?.play().catch(() => {});
      } else {
        a1Ref.current.pause();
        a2Ref.current?.pause();
      }
    } else {
      setIsPlaying((p) => !p);
    }
  };

  const seekTo = (sec, autoPlay = false) => {
    const t = Math.max(0, Math.min(totalDuration, sec));
    setCurrentTime(t);
    if (a1Ref.current) {
      a1Ref.current.currentTime = t;
      if (autoPlay) a1Ref.current.play().catch(() => {});
    }
    if (a2Ref.current && musicClip?.duration) {
      a2Ref.current.currentTime = t % musicClip.duration;
      if (autoPlay) a2Ref.current.play().catch(() => {});
    }
  };

  // Add clips to tracks
  const addVideoClip = (item) => {
    const clip = {
      id: `vc-${Date.now()}`,
      mediaId: item.filename,
      name: item.originalName || item.filename,
      url: item.url,
      mediaType: item.mediaType || 'video',
      start: 0,
      duration: Number(item.duration || 10),
      trimStart: 0,
      speed: 1,
      loop: true,
      brightness: 0,
      contrast: 1,
      saturation: 1,
      vignette: false,
    };
    onUpdateProject({ tracks: { video: [...vClips, clip] } });
    setSelected({ track: 'video', id: clip.id });
  };

  const addAudioClip = (item, trackName = 'A1') => {
    const clip = {
      id: `ac-${Date.now()}`,
      mediaId: item.filename,
      name: item.originalName || item.filename,
      url: item.url,
      track: trackName,
      start: 0,
      duration: Number(item.duration || 60),
      volume: trackName === 'A2' ? 0.25 : 1.0,
      rounds: 1,
    };
    const nextAudio = [...aClips.filter((c) => c.track !== trackName), clip];
    onUpdateProject({ tracks: { audio: nextAudio } });
    setSelected({ track: 'audio', id: clip.id });
  };

  const addTextAtPlayhead = () => {
    const clip = {
      id: `tc-${Date.now()}`,
      start: Number(currentTime.toFixed(2)),
      end: Number((currentTime + 4).toFixed(2)),
      text: 'New Text / စာသားအသစ်',
      fontSize: 54,
      bgStyle: 'sacred-box',
      position: 'bottom',
    };
    onUpdateProject({ tracks: { text: [...tClips, clip] } });
    setSelected({ track: 'text', id: clip.id });
  };

  // Upload & URL Import
  const handleFileUpload = async (file, endpoint, autoTrack) => {
    const form = new FormData();
    form.append('file', file);
    const resp = await fetch(endpoint, { method: 'POST', body: form });
    const data = await resp.json();
    if (resp.ok) {
      await onRefreshAll();
      if (autoTrack === 'video') addVideoClip(data);
      if (autoTrack === 'A1' || autoTrack === 'A2') addAudioClip(data, autoTrack);
    }
  };

  const handleImportUrl = async (kind) => {
    if (!importUrl.trim()) return;
    setImportErr('');
    setImportingUrl(true);
    try {
      const resp = await fetch('/api/import/url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: importUrl.trim(), kind }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Import failed');
      setImportUrl('');
      await onRefreshAll();
      if (data.mediaType === 'audio') addAudioClip(data, 'A1');
      else addVideoClip(data);
    } catch (err) {
      setImportErr(err.message);
    } finally {
      setImportingUrl(false);
    }
  };

  // Local Whisper Auto-Captions
  const runWhisperCaptions = async () => {
    if (!voiceClip?.mediaId) return;
    setWhisperErr('');
    setWhisperBusy(true);
    try {
      const resp = await fetch('/api/whisper/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFile: voiceClip.mediaId,
          referenceText: refScript.trim(),
          maxChars: 60,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Whisper failed');
      const nextText = (data.subtitles || []).map((s, i) => ({
        id: `wh-${Date.now()}-${i}`,
        start: s.start,
        end: s.end,
        text: s.pali,
        fontSize: 54,
        bgStyle: 'sacred-box',
        position: 'bottom',
      }));
      onUpdateProject({ tracks: { text: nextText } });
    } catch (err) {
      setWhisperErr(err.message);
    } finally {
      setWhisperBusy(false);
    }
  };

  // Timeline Clip Operations: Split, Duplicate, Delete
  const handleSplitSelected = () => {
    if (!selected) return;
    if (selected.track === 'text') {
      const idx = tClips.findIndex((c) => c.id === selected.id);
      if (idx === -1) return;
      const c = tClips[idx];
      if (currentTime <= c.start + 0.2 || currentTime >= c.end - 0.2) return;
      const mid = Number(currentTime.toFixed(2));
      const next = [...tClips];
      next.splice(
        idx,
        1,
        { ...c, end: mid },
        { ...c, id: `tc-${Date.now()}`, start: mid }
      );
      onUpdateProject({ tracks: { text: next } });
    }
  };

  const handleDuplicateSelected = () => {
    if (!selected) return;
    if (selected.track === 'text') {
      const c = tClips.find((x) => x.id === selected.id);
      if (!c) return;
      const dur = Math.max(1, c.end - c.start);
      const copy = { ...c, id: `tc-${Date.now()}`, start: Number((c.end + 0.1).toFixed(2)), end: Number((c.end + 0.1 + dur).toFixed(2)) };
      onUpdateProject({ tracks: { text: [...tClips, copy] } });
      setSelected({ track: 'text', id: copy.id });
    } else if (selected.track === 'video') {
      const c = vClips.find((x) => x.id === selected.id);
      if (!c) return;
      const copy = { ...c, id: `vc-${Date.now()}`, start: Number(((c.start || 0) + (c.duration || 10)).toFixed(2)) };
      onUpdateProject({ tracks: { video: [...vClips, copy] } });
      setSelected({ track: 'video', id: copy.id });
    }
  };

  const handleDeleteSelected = () => {
    if (!selected) return;
    if (selected.track === 'video') {
      onUpdateProject({ tracks: { video: vClips.filter((c) => c.id !== selected.id) } });
    } else if (selected.track === 'audio') {
      onUpdateProject({ tracks: { audio: aClips.filter((c) => c.id !== selected.id) } });
    } else if (selected.track === 'text') {
      onUpdateProject({ tracks: { text: tClips.filter((c) => c.id !== selected.id) } });
    }
    setSelected(null);
  };

  const updateSelectedClip = (patch) => {
    if (!selected) return;
    if (selected.track === 'video') {
      onUpdateProject({ tracks: { video: vClips.map((c) => (c.id === selected.id ? { ...c, ...patch } : c)) } });
    } else if (selected.track === 'audio') {
      onUpdateProject({ tracks: { audio: aClips.map((c) => (c.id === selected.id ? { ...c, ...patch } : c)) } });
    } else if (selected.track === 'text') {
      onUpdateProject({ tracks: { text: tClips.map((c) => (c.id === selected.id ? { ...c, ...patch } : c)) } });
    }
  };

  const selectedClip = useMemo(() => {
    if (!selected) return null;
    if (selected.track === 'video') return vClips.find((c) => c.id === selected.id) || null;
    if (selected.track === 'audio') return aClips.find((c) => c.id === selected.id) || null;
    if (selected.track === 'text') return tClips.find((c) => c.id === selected.id) || null;
    return null;
  }, [selected, vClips, aClips, tClips]);

  const activeCaption = useMemo(
    () => tClips.find((c) => currentTime >= c.start && currentTime <= c.end) || null,
    [tClips, currentTime]
  );

  const freeformBrief = useMemo(() => {
    const pText = aiPrompt.trim() || '[Describe exactly what you want to create...]';
    const ratio = `${project.width}x${project.height} (${project.aspectLabel})`;
    if (aiType === 'video') {
      return `Please generate a ${aiDuration}s seamless video/animation in ${ratio} aspect ratio:\n\n${pText}\n\n(No text or watermark inside the video.)\nThen upload it directly to my Studio MCP using upload_animation, and add it to project_id="${project.id}" using add_media_to_project (track="video").`;
    }
    if (aiType === 'image') {
      return `Please generate a high-resolution image in ${ratio}:\n\n${pText}\n\nThen upload it directly to my Studio MCP using upload_image, and add it to project_id="${project.id}" using add_media_to_project (track="video").`;
    }
    if (aiType === 'audio') {
      return `Please help me find or generate clean audio for:\n\n${pText}\n\nThen upload it to my Studio MCP using upload_audio and attach to project_id="${project.id}" via add_media_to_project (track="A1").`;
    }
    return `Please write a clean, engaging narration script (1 short sentence per line, max 60 chars per line) for:\n\n${pText}\n\nI will paste it directly into my Studio Editor for Local Whisper Forced Alignment.`;
  }, [aiType, aiPrompt, aiDuration, project]);

  const copyText = (key, txt) => {
    navigator.clipboard.writeText(txt);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  // Dynamic CSS aspect ratio for Monitor
  const monitorAspect = `${project.width} / ${project.height}`;
  const videoFilterCss = mainVideo
    ? `brightness(${1 + Number(mainVideo.brightness || 0)}) contrast(${Number(mainVideo.contrast ?? 1)}) saturate(${Number(mainVideo.saturation ?? 1)})`
    : 'none';

  const laneWidthPx = Math.max(700, Math.round(totalDuration * 12 * zoom));

  return (
    <div className="editor-body">
      {voiceClip?.url && <audio ref={a1Ref} src={voiceClip.url} preload="auto" />}
      {musicClip?.url && <audio ref={a2Ref} src={musicClip.url} loop preload="auto" />}

      {/* ===== 1. FAR-LEFT CAPCUT TOOL RAIL ===== */}
      <nav className="tool-rail">
        {[
          { id: 'media', label: 'Media', icon: Film },
          { id: 'audio', label: 'Audio', icon: Music },
          { id: 'text', label: 'Text', icon: Type },
          { id: 'ai', label: 'AI Studio', icon: Sparkles },
          { id: 'effects', label: 'Effects', icon: Sliders },
          { id: 'thumb', label: 'Thumb', icon: ImageIcon },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              className={`rail-btn ${rail === item.id ? 'active' : ''}`}
              onClick={() => setRail(item.id)}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* ===== 2. LEFT TOOL DRAWER ===== */}
      <aside className="tool-drawer">
        <div className="pane-header">
          <span>
            {rail === 'media' && 'Media (Upload / URL / AI)'}
            {rail === 'audio' && 'Audio (Voice A1 & Music A2)'}
            {rail === 'text' && 'Text & Auto-Captions'}
            {rail === 'ai' && 'AI Studio (Zero-API Web Chat)'}
            {rail === 'effects' && 'Color & Effects'}
            {rail === 'thumb' && 'Thumbnail Designer'}
          </span>
          <button className="btn btn-xs" onClick={onRefreshAll} title="Sync Library">
            <RefreshCw size={12} />
          </button>
        </div>

        <div className="pane-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* MEDIA DRAWER */}
          {rail === 'media' && (
            <>
              <label className="btn btn-primary btn-xs" style={{ width: '100%', padding: '8px 10px', cursor: 'pointer' }}>
                <Upload size={13} /> Upload Video / Image
                <input
                  type="file"
                  accept="video/*,image/*"
                  hidden
                  onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0], '/api/upload/media', 'video')}
                />
              </label>

              <div className="row" style={{ gap: 5 }}>
                <input
                  className="input"
                  style={{ flex: 1, fontSize: 11.5, padding: '5px 8px' }}
                  placeholder="Paste Video/Image URL..."
                  value={importUrl}
                  onChange={(e) => setImportUrl(e.target.value)}
                />
                <button
                  className="btn btn-xs"
                  disabled={importingUrl || !importUrl.trim()}
                  onClick={() => handleImportUrl('video')}
                >
                  <Link2 size={12} /> {importingUrl ? '...' : 'Get'}
                </button>
              </div>
              {importErr && <div style={{ color: '#fca5a5', fontSize: 11 }}>{importErr}</div>}

              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                Library &amp; AI Inbox ({library.animations.length + library.images.length})
              </div>

              {library.animations.map((item) => (
                <div key={item.filename} className="asset-card">
                  <video src={item.url} muted className="asset-thumb" />
                  <div style={{ padding: '7px 9px' }}>
                    <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.originalName}
                    </div>
                    <div className="row" style={{ justifyContent: 'space-between', marginTop: 5 }}>
                      <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>
                        MP4 {item.resolution || ''} {item.duration ? `• ${item.duration}s` : ''}
                      </span>
                      <button className="btn btn-primary btn-xs" onClick={() => addVideoClip(item)}>
                        <Plus size={11} /> V1
                      </button>
                    </div>
                  </div>
                </div>
              ))}

              {library.images.map((item) => (
                <div key={item.filename} className="asset-card">
                  <img src={item.url} alt={item.originalName} className="asset-thumb" />
                  <div style={{ padding: '7px 9px' }}>
                    <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.originalName}
                    </div>
                    <div className="row" style={{ justifyContent: 'space-between', marginTop: 5 }}>
                      <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>IMG</span>
                      <button className="btn btn-primary btn-xs" onClick={() => addVideoClip(item)}>
                        <Plus size={11} /> V1
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}

          {/* AUDIO DRAWER */}
          {rail === 'audio' && (
            <>
              <label className="btn btn-primary btn-xs" style={{ width: '100%', padding: '8px 10px', cursor: 'pointer' }}>
                <Upload size={13} /> Upload Audio (MP3 / WAV)
                <input
                  type="file"
                  accept="audio/*"
                  hidden
                  onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0], '/api/upload/audio', 'A1')}
                />
              </label>

              <div className="row" style={{ gap: 5 }}>
                <input
                  className="input"
                  style={{ flex: 1, fontSize: 11.5, padding: '5px 8px' }}
                  placeholder="Paste MP3/Audio URL..."
                  value={importUrl}
                  onChange={(e) => setImportUrl(e.target.value)}
                />
                <button
                  className="btn btn-xs"
                  disabled={importingUrl || !importUrl.trim()}
                  onClick={() => handleImportUrl('audio')}
                >
                  <Link2 size={12} /> {importingUrl ? '...' : 'Get'}
                </button>
              </div>
              {importErr && <div style={{ color: '#fca5a5', fontSize: 11 }}>{importErr}</div>}

              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                Audio Library ({library.audios.length})
              </div>

              {library.audios.map((item) => (
                <div key={item.filename} className="asset-card" style={{ padding: '8px 10px' }}>
                  <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.originalName}
                  </div>
                  <div style={{ fontSize: 10.5, color: 'var(--muted)', margin: '3px 0 7px' }}>
                    {item.duration ? fmtTc(item.duration) : 'Audio'} • {(item.size / 1024 / 1024).toFixed(1)} MB
                  </div>
                  <div className="row">
                    <button className="btn btn-primary btn-xs" onClick={() => addAudioClip(item, 'A1')}>
                      + A1 Voice
                    </button>
                    <button className="btn btn-xs" onClick={() => addAudioClip(item, 'A2')}>
                      + A2 Music
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}

          {/* TEXT & CAPTIONS DRAWER */}
          {rail === 'text' && (
            <>
              <button className="btn btn-primary btn-xs" style={{ width: '100%', padding: '8px 10px' }} onClick={addTextAtPlayhead}>
                <Plus size={13} /> Add Text / Title at Playhead
              </button>

              <div className="asset-card" style={{ padding: 10 }}>
                <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>
                  <Cpu size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
                  Local Whisper Auto-Captions (0 API)
                </div>
                <textarea
                  className="textarea"
                  rows={4}
                  placeholder="Optional: Paste verified script here for 100% exact Forced Alignment (leave blank for auto-transcribe)..."
                  value={refScript}
                  onChange={(e) => setRefScript(e.target.value)}
                  style={{ fontSize: 11.5, marginBottom: 8 }}
                />
                <button
                  className="btn btn-primary btn-xs"
                  style={{ width: '100%', padding: '7px 10px' }}
                  disabled={!voiceClip || whisperBusy}
                  onClick={runWhisperCaptions}
                >
                  {whisperBusy ? 'Whisper Aligning...' : 'Generate Captions from A1 Audio'}
                </button>
                {whisperErr && <div style={{ color: '#fca5a5', fontSize: 11, marginTop: 6 }}>{whisperErr}</div>}
              </div>

              <div className="row">
                {!tapMode ? (
                  <button
                    className="btn btn-xs"
                    style={{ flex: 1 }}
                    disabled={!tClips.length}
                    onClick={() => {
                      setTapIdx(0);
                      setTapMode(true);
                      seekTo(0, true);
                    }}
                  >
                    <Keyboard size={12} /> Tap-Sync
                  </button>
                ) : (
                  <button className="btn btn-danger btn-xs" style={{ flex: 1 }} onClick={() => setTapMode(false)}>
                    Stop Tap ({tapIdx + 1}/{tClips.length})
                  </button>
                )}

                <label className="btn btn-xs" style={{ flex: 1, cursor: 'pointer' }}>
                  <FileText size={12} /> Import SRT
                  <input
                    type="file"
                    accept=".srt,.txt"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const r = new FileReader();
                      r.onload = () => {
                        const parsed = parseSrtText(String(r.result || ''));
                        if (parsed.length) onUpdateProject({ tracks: { text: parsed } });
                      };
                      r.readAsText(f, 'utf-8');
                    }}
                  />
                </label>
              </div>
            </>
          )}

          {/* FREEFORM AI STUDIO DRAWER (ZERO THEME RESTRICTIONS, ZERO API) */}
          {rail === 'ai' && (
            <>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                Theme ကန့်သတ်ချက် မရှိပါ။ ကြိုက်တဲ့ Prompt ရေးပြီး Muse AI (MCP) / Web Chat ဆီ API 0 ကျပ်နဲ့ ပို့ခိုင်းပါ။
              </div>

              <div>
                <label className="label">Generate Type</label>
                <select className="select" value={aiType} onChange={(e) => setAiType(e.target.value)}>
                  <option value="video">Video / Animation ({project.width}×{project.height})</option>
                  <option value="image">Image / Scene ({project.width}×{project.height})</option>
                  <option value="script">Script / Narration Text</option>
                  <option value="audio">Audio / Voice / Music</option>
                </select>
              </div>

              {aiType === 'video' && (
                <div>
                  <label className="label">Duration (seconds)</label>
                  <input
                    type="number"
                    className="input"
                    min={4}
                    max={60}
                    value={aiDuration}
                    onChange={(e) => setAiDuration(Number(e.target.value) || 10)}
                  />
                </div>
              )}

              <div>
                <label className="label">Freeform Prompt (ဘယ်အကြောင်းအရာမဆို)</label>
                <textarea
                  className="textarea"
                  rows={4}
                  placeholder="Describe any scene, style, camera movement, mood..."
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                />
              </div>

              <div>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                  <span className="label" style={{ margin: 0 }}>Ready MCP Brief for Muse AI Web Chat</span>
                  <button className="btn btn-primary btn-xs" onClick={() => copyText('ai', freeformBrief)}>
                    {copiedKey === 'ai' ? <Check size={12} /> : <Copy size={12} />} Copy
                  </button>
                </div>
                <textarea className="textarea" rows={5} readOnly value={freeformBrief} style={{ fontSize: 11 }} />
              </div>

              <button className="btn btn-xs" onClick={onRefreshAll} style={{ width: '100%' }}>
                <RefreshCw size={12} /> Sync New Clips from Muse AI MCP
              </button>
            </>
          )}

          {/* EFFECTS DRAWER */}
          {rail === 'effects' && (
            <>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                V1 Video Clip အတွက် Color Look &amp; Effects ချက်ချင်းပြောင်းရန်:
              </div>
              {[
                { label: 'Natural (Reset)', patch: { brightness: 0, contrast: 1, saturation: 1, vignette: false } },
                { label: 'Warm Golden Cinema', patch: { brightness: 0.03, contrast: 1.08, saturation: 1.18, vignette: true } },
                { label: 'Moody Dark Vignette', patch: { brightness: -0.05, contrast: 1.15, saturation: 0.92, vignette: true } },
                { label: 'Bright Vivid Pop', patch: { brightness: 0.05, contrast: 1.1, saturation: 1.28, vignette: false } },
              ].map((fx) => (
                <button
                  key={fx.label}
                  className="btn"
                  style={{ width: '100%', justifyContent: 'flex-start' }}
                  disabled={!mainVideo}
                  onClick={() => {
                    if (!mainVideo) return;
                    onUpdateProject({
                      tracks: { video: vClips.map((c, i) => (i === 0 ? { ...c, ...fx.patch } : c)) },
                    });
                  }}
                >
                  <Sliders size={13} color="#22d3ee" /> {fx.label}
                </button>
              ))}
            </>
          )}

          {/* THUMBNAIL DRAWER */}
          {rail === 'thumb' && (
            <>
              <canvas
                ref={thumbCanvasRef}
                width={1280}
                height={720}
                style={{ width: '100%', height: 'auto', borderRadius: 6, border: '1px solid var(--border)' }}
              />
              <div>
                <label className="label">Main Title (Myanmar / English)</label>
                <input className="input font-serif-my" value={thumbTitle} onChange={(e) => setThumbTitle(e.target.value)} />
              </div>
              <div>
                <label className="label">Subtitle</label>
                <input className="input" value={thumbSub} onChange={(e) => setThumbSub(e.target.value)} />
              </div>
              <div className="row">
                <button className={`btn btn-xs ${thumbAlign === 'left' ? 'btn-primary' : ''}`} onClick={() => setThumbAlign('left')}>
                  Text Left
                </button>
                <button className={`btn btn-xs ${thumbAlign === 'right' ? 'btn-primary' : ''}`} onClick={() => setThumbAlign('right')}>
                  Text Right
                </button>
                <label className="btn btn-xs" style={{ cursor: 'pointer' }}>
                  BG Image
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setThumbBg(URL.createObjectURL(f));
                    }}
                  />
                </label>
              </div>
              <button
                className="btn btn-primary btn-xs"
                style={{ width: '100%', padding: '8px 10px' }}
                onClick={() => {
                  const a = document.createElement('a');
                  a.download = `${project.name.replace(/\s+/g, '_')}_thumbnail.png`;
                  a.href = thumbCanvasRef.current.toDataURL('image/png');
                  a.click();
                }}
              >
                <Download size={13} /> Download 1280×720 PNG
              </button>
            </>
          )}
        </div>
      </aside>

      {/* ===== 3. CENTER: MONITOR + MULTI-TRACK TIMELINE ===== */}
      <main className="editor-center">
        <div className="monitor-stage">
          <div
            ref={monitorRef}
            className="monitor-canvas"
            style={{
              aspectRatio: monitorAspect,
              height: project.height > project.width ? '100%' : 'auto',
              width: project.width >= project.height ? 'min(100%, calc((100vh - 360px) * 16 / 9))' : 'auto',
            }}
          >
            {mainVideo?.url ? (
              mainVideo.mediaType === 'video' ? (
                <video
                  key={mainVideo.url}
                  src={mainVideo.url}
                  autoPlay
                  loop
                  muted
                  playsInline
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    display: 'block',
                    filter: videoFilterCss,
                  }}
                />
              ) : (
                <img
                  src={mainVideo.url}
                  alt="Canvas"
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    display: 'block',
                    filter: videoFilterCss,
                  }}
                />
              )
            ) : (
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  minWidth: 360,
                  minHeight: 202,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--dim)',
                  padding: 20,
                  textAlign: 'center',
                }}
              >
                <Film size={32} style={{ opacity: 0.45, marginBottom: 8 }} />
                <div>Canvas ({project.width}×{project.height})</div>
                <div style={{ fontSize: 11.5, marginTop: 4 }}>
                  ဘယ်ဘက် Media မှ Video/Image ထည့်ပါ (သို့) AI Studio မှ ထုတ်ပါ
                </div>
              </div>
            )}

            {mainVideo?.vignette && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'radial-gradient(circle, transparent 52%, rgba(0,0,0,0.65) 100%)',
                  pointerEvents: 'none',
                }}
              />
            )}

            {showSafe && (
              <div
                style={{
                  position: 'absolute',
                  inset: '5%',
                  border: '1px dashed rgba(34, 211, 238, 0.55)',
                  pointerEvents: 'none',
                }}
              />
            )}

            {activeCaption?.text && (
              <div className={`monitor-caption ${activeCaption.position || 'bottom'} ${activeCaption.bgStyle || 'sacred-box'}`}>
                <span style={{ fontSize: `${Math.max(12, Math.round((activeCaption.fontSize || 54) * 0.36))}px` }}>
                  {activeCaption.text}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Transport Bar */}
        <div className="transport-bar">
          <button className="btn btn-xs" onClick={() => seekTo(currentTime - 5)}>
            <SkipBack size={13} />
          </button>
          <button className="btn btn-primary btn-xs" onClick={togglePlay}>
            {isPlaying ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button className="btn btn-xs" onClick={() => seekTo(currentTime + 5)}>
            <SkipForward size={13} />
          </button>

          <span className="timecode">
            {fmtTc(currentTime)} / {fmtTc(totalDuration)}
          </span>

          <input
            type="range"
            className="scrub-slider"
            min={0}
            max={totalDuration}
            step={0.05}
            value={currentTime}
            onChange={(e) => seekTo(parseFloat(e.target.value))}
          />

          <span className="pill">{project.width}×{project.height} • {project.fps}fps</span>
          <button className={`btn btn-xs ${showSafe ? 'btn-primary' : ''}`} onClick={() => setShowSafe((v) => !v)}>
            <Eye size={12} /> Safe
          </button>
          <button className="btn btn-xs" onClick={() => monitorRef.current?.requestFullscreen?.()}>
            <Maximize2 size={12} />
          </button>
        </div>

        {/* ===== REAL 4-TRACK MULTI-TRACK TIMELINE ===== */}
        <section className="timeline-panel">
          <div className="timeline-bar">
            <div className="row" style={{ gap: 6 }}>
              <button className="btn btn-xs" disabled={!selected || selected.track !== 'text'} onClick={handleSplitSelected} title="Split selected caption at Playhead">
                <Scissors size={12} /> Split
              </button>
              <button className="btn btn-xs" disabled={!selected} onClick={handleDuplicateSelected}>
                <Copy size={12} /> Duplicate
              </button>
              <button className="btn btn-xs btn-danger" disabled={!selected} onClick={handleDeleteSelected}>
                <Trash2 size={12} /> Delete
              </button>
              <button
                className="btn btn-xs"
                disabled={!tClips.length}
                onClick={() =>
                  onUpdateProject({
                    tracks: {
                      text: tClips.map((c) => ({
                        ...c,
                        start: Number(Math.max(0, c.start - 0.2).toFixed(2)),
                        end: Number(Math.max(0.2, c.end - 0.2).toFixed(2)),
                      })),
                    },
                  })
                }
              >
                <ArrowLeftRight size={11} /> -0.2s
              </button>
              <button
                className="btn btn-xs"
                disabled={!tClips.length}
                onClick={() =>
                  onUpdateProject({
                    tracks: {
                      text: tClips.map((c) => ({
                        ...c,
                        start: Number((c.start + 0.2).toFixed(2)),
                        end: Number((c.end + 0.2).toFixed(2)),
                      })),
                    },
                  })
                }
              >
                +0.2s
              </button>
            </div>

            <div className="row" style={{ gap: 6 }}>
              <button className="btn btn-xs" onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}>
                <ZoomOut size={12} />
              </button>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>{Math.round(zoom * 100)}%</span>
              <button className="btn btn-xs" onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}>
                <ZoomIn size={12} />
              </button>
            </div>
          </div>

          <div className="tracks-viewport">
            {/* Helper for clicking timeline lane to scrub */}
            {[
              { key: 'video', label: 'V1 Video', cls: 'v1', items: vClips },
              { key: 'text', label: 'T1 Text', cls: 't1', items: tClips },
              { key: 'a1', label: 'A1 Voice', cls: 'a1', items: aClips.filter((c) => c.track !== 'A2') },
              { key: 'a2', label: 'A2 Music', cls: 'a2', items: aClips.filter((c) => c.track === 'A2') },
            ].map((row) => (
              <div className="track-row" key={row.key}>
                <div className="track-label">{row.label}</div>
                <div
                  className="track-lane"
                  style={{ width: laneWidthPx }}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    seekTo(ratio * totalDuration);
                  }}
                >
                  {row.items.map((clip) => {
                    const start = clip.start || 0;
                    const dur = row.key === 'text' ? Math.max(0.5, (clip.end || start + 2) - start) : Math.max(2, clip.duration || 10);
                    const leftPct = `${Math.min(98, (start / totalDuration) * 100)}%`;
                    const widthPct = `${Math.max(1.5, Math.min(100, (dur / totalDuration) * 100))}%`;
                    const trackType = row.key === 'a1' || row.key === 'a2' ? 'audio' : row.key;
                    const isSel = selected?.track === trackType && selected?.id === clip.id;
                    return (
                      <div
                        key={clip.id}
                        className={`clip-block ${row.cls} ${isSel ? 'selected' : ''}`}
                        style={{ left: leftPct, width: widthPct }}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected({ track: trackType, id: clip.id });
                          seekTo(start);
                        }}
                        title={clip.text || clip.name}
                      >
                        {clip.text || clip.name}
                      </div>
                    );
                  })}

                  <div
                    className="playhead"
                    style={{ left: `${Math.min(100, (currentTime / totalDuration) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* ===== 4. RIGHT CONTEXT-AWARE INSPECTOR ===== */}
      <aside className="inspector-pane">
        <div className="pane-header">
          <span>
            {selected?.track === 'video' && 'Video Clip Inspector'}
            {selected?.track === 'audio' && 'Audio Clip Inspector'}
            {selected?.track === 'text' && 'Text / Caption Inspector'}
            {!selected && 'Project & Export Inspector'}
          </span>
          {selected && (
            <button className="btn btn-xs" onClick={() => setSelected(null)}>
              Project
            </button>
          )}
        </div>

        <div className="pane-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* VIDEO INSPECTOR */}
          {selected?.track === 'video' && selectedClip && (
            <>
              <div style={{ fontWeight: 600, fontSize: 12.5 }}>{selectedClip.name}</div>
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">Trim Start (s)</label>
                  <input
                    type="number"
                    step="0.1"
                    className="input"
                    value={selectedClip.trimStart || 0}
                    onChange={(e) => updateSelectedClip({ trimStart: Math.max(0, parseFloat(e.target.value) || 0) })}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Speed ({selectedClip.speed || 1}x)</label>
                  <select
                    className="select"
                    value={selectedClip.speed || 1}
                    onChange={(e) => updateSelectedClip({ speed: parseFloat(e.target.value) })}
                  >
                    <option value={0.5}>0.5x Slow</option>
                    <option value={0.75}>0.75x</option>
                    <option value={1}>1.0x Normal</option>
                    <option value={1.25}>1.25x</option>
                    <option value={1.5}>1.5x</option>
                    <option value={2}>2.0x Fast</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="label">Brightness ({Number(selectedClip.brightness || 0).toFixed(2)})</label>
                <input
                  type="range"
                  min={-0.3}
                  max={0.3}
                  step={0.02}
                  value={selectedClip.brightness || 0}
                  onChange={(e) => updateSelectedClip({ brightness: parseFloat(e.target.value) })}
                  style={{ width: '100%', accentColor: '#06b6d4' }}
                />
              </div>
              <div>
                <label className="label">Contrast ({Number(selectedClip.contrast ?? 1).toFixed(2)})</label>
                <input
                  type="range"
                  min={0.6}
                  max={1.5}
                  step={0.02}
                  value={selectedClip.contrast ?? 1}
                  onChange={(e) => updateSelectedClip({ contrast: parseFloat(e.target.value) })}
                  style={{ width: '100%', accentColor: '#06b6d4' }}
                />
              </div>
              <div>
                <label className="label">Saturation ({Number(selectedClip.saturation ?? 1).toFixed(2)})</label>
                <input
                  type="range"
                  min={0}
                  max={1.8}
                  step={0.05}
                  value={selectedClip.saturation ?? 1}
                  onChange={(e) => updateSelectedClip({ saturation: parseFloat(e.target.value) })}
                  style={{ width: '100%', accentColor: '#06b6d4' }}
                />
              </div>
              <label className="row" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(selectedClip.vignette)}
                  onChange={(e) => updateSelectedClip({ vignette: e.target.checked })}
                />
                Cinema Vignette
              </label>
            </>
          )}

          {/* AUDIO INSPECTOR */}
          {selected?.track === 'audio' && selectedClip && (
            <>
              <div style={{ fontWeight: 600, fontSize: 12.5 }}>{selectedClip.name}</div>
              <div>
                <label className="label">Track</label>
                <span className="pill">{selectedClip.track === 'A2' ? 'A2 Music / Ambient' : 'A1 Main Voice / Audio'}</span>
              </div>
              <div>
                <label className="label">Volume ({Math.round((selectedClip.volume ?? 1) * 100)}%)</label>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={selectedClip.volume ?? 1}
                  onChange={(e) => updateSelectedClip({ volume: parseFloat(e.target.value) })}
                  style={{ width: '100%', accentColor: '#06b6d4' }}
                />
              </div>
              {selectedClip.track !== 'A2' && (
                <div>
                  <label className="label">Repeat / Rounds</label>
                  <select
                    className="select"
                    value={selectedClip.rounds || 1}
                    onChange={(e) => updateSelectedClip({ rounds: Number(e.target.value) })}
                  >
                    <option value={1}>1x (Original)</option>
                    <option value={3}>3x Loop</option>
                    <option value={9}>9x Loop</option>
                    <option value={15}>15x Loop</option>
                  </select>
                </div>
              )}
            </>
          )}

          {/* TEXT INSPECTOR */}
          {selected?.track === 'text' && selectedClip && (
            <>
              <div>
                <label className="label">Caption / Title Text</label>
                <textarea
                  className="textarea font-serif-my"
                  rows={3}
                  value={selectedClip.text || ''}
                  onChange={(e) => updateSelectedClip({ text: e.target.value })}
                />
              </div>
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">Start (s)</label>
                  <input
                    type="number"
                    step="0.1"
                    className="input"
                    value={selectedClip.start}
                    onChange={(e) => updateSelectedClip({ start: parseFloat(e.target.value) || 0 })}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">End (s)</label>
                  <input
                    type="number"
                    step="0.1"
                    className="input"
                    value={selectedClip.end}
                    onChange={(e) => updateSelectedClip({ end: parseFloat(e.target.value) || 0 })}
                  />
                </div>
              </div>
              <div className="row">
                <button className="btn btn-xs" style={{ flex: 1 }} onClick={() => updateSelectedClip({ start: Number(currentTime.toFixed(2)) })}>
                  Set In (Playhead)
                </button>
                <button className="btn btn-xs" style={{ flex: 1 }} onClick={() => updateSelectedClip({ end: Number(currentTime.toFixed(2)) })}>
                  Set Out (Playhead)
                </button>
              </div>
              <div>
                <label className="label">Style</label>
                <select
                  className="select"
                  value={selectedClip.bgStyle || 'sacred-box'}
                  onChange={(e) => updateSelectedClip({ bgStyle: e.target.value })}
                >
                  <option value="sacred-box">Dark Translucent Box + White</option>
                  <option value="golden-glow">Golden Glow</option>
                  <option value="clean-classic">Clean Classic Outline</option>
                </select>
              </div>
              <div>
                <label className="label">Position</label>
                <select
                  className="select"
                  value={selectedClip.position || 'bottom'}
                  onChange={(e) => updateSelectedClip({ position: e.target.value })}
                >
                  <option value="bottom">Bottom Center</option>
                  <option value="center">Center</option>
                  <option value="top">Top Center</option>
                </select>
              </div>
              <div>
                <label className="label">Font Size ({selectedClip.fontSize || 54}px)</label>
                <input
                  type="range"
                  min={32}
                  max={84}
                  value={selectedClip.fontSize || 54}
                  onChange={(e) => updateSelectedClip({ fontSize: Number(e.target.value) })}
                  style={{ width: '100%', accentColor: '#06b6d4' }}
                />
              </div>
            </>
          )}

          {/* PROJECT & EXPORT INSPECTOR (DEFAULT) */}
          {!selected && (
            <>
              <div>
                <label className="label">Project Name</label>
                <input
                  className="input"
                  value={project.name}
                  onChange={(e) => onUpdateProject({ name: e.target.value })}
                />
              </div>
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">Width</label>
                  <input
                    type="number"
                    className="input"
                    value={project.width}
                    onChange={(e) => onUpdateProject({ width: Math.max(320, Number(e.target.value) || 1920) })}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Height</label>
                  <input
                    type="number"
                    className="input"
                    value={project.height}
                    onChange={(e) => onUpdateProject({ height: Math.max(320, Number(e.target.value) || 1080) })}
                  />
                </div>
              </div>
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">Fade In (s)</label>
                  <input
                    type="number"
                    step="0.5"
                    className="input"
                    value={project.exportSettings?.fadeInSec ?? 1}
                    onChange={(e) =>
                      onUpdateProject({
                        exportSettings: { ...project.exportSettings, fadeInSec: Math.max(0, parseFloat(e.target.value) || 0) },
                      })
                    }
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Fade Out (s)</label>
                  <input
                    type="number"
                    step="0.5"
                    className="input"
                    value={project.exportSettings?.fadeOutSec ?? 1.5}
                    onChange={(e) =>
                      onUpdateProject({
                        exportSettings: { ...project.exportSettings, fadeOutSec: Math.max(0, parseFloat(e.target.value) || 0) },
                      })
                    }
                  />
                </div>
              </div>
              <label className="row" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={project.exportSettings?.normalizeAudio !== false}
                  onChange={(e) =>
                    onUpdateProject({
                      exportSettings: { ...project.exportSettings, normalizeAudio: e.target.checked },
                    })
                  }
                />
                Normalize Audio (-16 LUFS)
              </label>

              <button
                className="btn btn-primary"
                style={{ width: '100%', padding: '10px 12px', marginTop: 4 }}
                disabled={vClips.length === 0 || exporting}
                onClick={onExportProject}
              >
                <Download size={15} /> {exporting ? 'Exporting MP4...' : `Export ${project.width}×${project.height} MP4`}
              </button>

              {exportJob && (
                <div className="asset-card" style={{ padding: 10 }}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontSize: 11.5, color: 'var(--accent-2)' }}>{exportJob.stage}</span>
                    <span style={{ fontSize: 11.5, fontWeight: 700 }}>{exportJob.progress}%</span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${exportJob.progress}%` }} />
                  </div>
                  {exportJob.error && <div style={{ color: '#fca5a5', fontSize: 11, marginTop: 6 }}>{exportJob.error}</div>}
                  {exportJob.status === 'done' && exportJob.outputs?.finalVideoUrl && (
                    <a
                      className="btn btn-primary btn-xs"
                      style={{ width: '100%', marginTop: 10 }}
                      href={exportJob.outputs.finalVideoUrl}
                      download
                    >
                      <Download size={12} /> Download Final MP4
                    </a>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
