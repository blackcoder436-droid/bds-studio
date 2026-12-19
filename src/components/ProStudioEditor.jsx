import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Upload,
  RefreshCw,
  Film,
  Music,
  Image as ImageIcon,
  Cpu,
  Keyboard,
  FileText,
  Download,
  Plus,
  Trash2,
  Sliders,
  Stamp,
  Eye,
  Maximize2,
  ArrowLeftRight,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { SUTTA_PRESETS } from '../data/suttas';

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
      id: `srt-${Date.now()}-${out.length}`,
      start: Number(toSec(a).toFixed(2)),
      end: Number(toSec(c).toFixed(2)),
      pali: lines.slice(idx + 1).join(' '),
      en: '',
    });
  }
  return out;
}

export default function ProStudioEditor({
  library,
  onRefreshLibrary,
  mediaInfo,
  setMediaInfo,
  audioInfo,
  setAudioInfo,
  onUploadMedia,
  onUploadAudio,
  subtitles,
  setSubtitles,
  selectedPresetId,
  onLoadPreset,
  stylePreset,
  setStylePreset,
  fontSize,
  setFontSize,
  rounds,
  setRounds,
  resolution,
  setResolution,
  titleEn,
  renderedResult,
  setRenderedResult,
  whisperReady,
}) {
  const [binTab, setBinTab] = useState('animations');
  const [inspectorTab, setInspectorTab] = useState('compose');
  const [showSafeArea, setShowSafeArea] = useState(false);

  const audioRef = useRef(null);
  const monitorRef = useRef(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Tap-Sync & Whisper state
  const [tapMode, setTapMode] = useState(false);
  const [tapIndex, setTapIndex] = useState(0);
  const [whisperBusy, setWhisperBusy] = useState(false);
  const [whisperError, setWhisperError] = useState('');

  // Render & Watermark state
  const [renderJob, setRenderJob] = useState(null);
  const [rendering, setRendering] = useState(false);
  const [logoInfo, setLogoInfo] = useState(null);
  const [wmPos, setWmPos] = useState('top-right');
  const [wmOpacity, setWmOpacity] = useState(0.7);
  const [wmScale, setWmScale] = useState(130);
  const [wmJob, setWmJob] = useState(null);
  const [applyingWm, setApplyingWm] = useState(false);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onTime = () => setCurrentTime(a.currentTime);
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('play', onPlay);
    a.addEventListener('pause', onPause);
    a.addEventListener('ended', onPause);
    return () => {
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('ended', onPause);
    };
  }, [audioInfo]);

  // Spacebar Tap-Sync
  useEffect(() => {
    if (!tapMode) return;
    const onKey = (e) => {
      if (e.code === 'Space' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        const now = audioRef.current ? audioRef.current.currentTime : currentTime;
        setSubtitles((prev) => {
          const next = [...prev];
          if (tapIndex < next.length) {
            if (tapIndex > 0) {
              next[tapIndex - 1] = {
                ...next[tapIndex - 1],
                end: Math.max(next[tapIndex - 1].start + 0.3, Number(now.toFixed(2))),
              };
            }
            next[tapIndex] = {
              ...next[tapIndex],
              start: Number(now.toFixed(2)),
              end: Number((now + 4.5).toFixed(2)),
            };
          } else if (tapIndex === next.length && next.length > 0) {
            next[next.length - 1] = {
              ...next[next.length - 1],
              end: Math.max(next[next.length - 1].start + 0.5, Number(now.toFixed(2))),
            };
          }
          return next;
        });
        if (tapIndex >= subtitles.length) setTapMode(false);
        else setTapIndex((i) => i + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tapMode, tapIndex, currentTime, subtitles.length, setSubtitles]);

  const duration = audioInfo?.duration || 130;
  const activeIdx = useMemo(
    () => subtitles.findIndex((s) => currentTime >= s.start && currentTime <= s.end),
    [subtitles, currentTime]
  );
  const activeSub = activeIdx >= 0 ? subtitles[activeIdx] : null;

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (audioRef.current.paused) audioRef.current.play().catch(() => {});
    else audioRef.current.pause();
  };

  const seekTo = (sec, autoPlay = false) => {
    const t = Math.max(0, Math.min(duration, sec));
    setCurrentTime(t);
    if (audioRef.current) {
      audioRef.current.currentTime = t;
      if (autoPlay) audioRef.current.play().catch(() => {});
    }
  };

  const runLocalWhisper = async () => {
    if (!audioInfo?.filename) return;
    setWhisperError('');
    setWhisperBusy(true);
    try {
      const refText = subtitles.map((s) => s.pali).filter(Boolean).join('\n');
      const resp = await fetch('/api/whisper/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFile: audioInfo.filename,
          referenceText: refText,
          maxChars: 60,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Whisper transcription failed');
      if (Array.isArray(data.subtitles) && data.subtitles.length) {
        setSubtitles(data.subtitles);
      }
    } catch (err) {
      setWhisperError(err.message);
    } finally {
      setWhisperBusy(false);
    }
  };

  const shiftAllSubtitles = (delta) => {
    setSubtitles((prev) =>
      prev.map((s) => ({
        ...s,
        start: Number(Math.max(0, s.start + delta).toFixed(2)),
        end: Number(Math.max(0.2, s.end + delta).toFixed(2)),
      }))
    );
  };

  const handleImportSrt = (file) => {
    const reader = new FileReader();
    reader.onload = () => {
      const txt = String(reader.result || '');
      if (file.name.toLowerCase().endsWith('.srt') || txt.includes('-->')) {
        const parsed = parseSrtText(txt);
        if (parsed.length) setSubtitles(parsed);
      } else {
        const lines = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const step = Math.max(2, (duration - 2) / Math.max(1, lines.length));
        setSubtitles(
          lines.map((l, i) => ({
            id: `txt-${Date.now()}-${i}`,
            start: Number((1 + i * step).toFixed(2)),
            end: Number((1 + (i + 1) * step - 0.1).toFixed(2)),
            pali: l,
            en: '',
          }))
        );
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const downloadSrt = () => {
    const toSrt = (sec) => {
      const s = Math.max(0, Number(sec) || 0);
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sc = Math.floor(s % 60);
      const ms = Math.floor((s - Math.floor(s)) * 1000);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sc).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
    };
    const out = subtitles
      .filter((s) => s.pali && s.end > s.start)
      .map((s, i) => `${i + 1}\n${toSrt(s.start)} --> ${toSrt(s.end)}\n${s.pali}\n`)
      .join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + out], { type: 'text/plain;charset=utf-8' }));
    a.download = 'dhamma_subtitles.srt';
    a.click();
  };

  const startCompose = async () => {
    if (!mediaInfo?.filename || !audioInfo?.filename) return;
    setRendering(true);
    setRenderJob({ status: 'processing', stage: 'Starting FFmpeg V2 Render...', progress: 5 });
    try {
      const resp = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFile: audioInfo.filename,
          mediaFile: mediaInfo.filename,
          mediaType: mediaInfo.mediaType,
          subtitles,
          stylePreset,
          fontSize,
          rounds,
          resolution,
          titleSlug: titleEn || 'dhamma',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Render failed');
      const poll = setInterval(async () => {
        const jr = await fetch(`/api/jobs/${data.jobId}`);
        const jd = await jr.json();
        setRenderJob(jd);
        if (jd.status === 'done') {
          clearInterval(poll);
          setRendering(false);
          setRenderedResult(jd.outputs);
          onRefreshLibrary();
        } else if (jd.status === 'error') {
          clearInterval(poll);
          setRendering(false);
        }
      }, 900);
    } catch (err) {
      setRenderJob({ status: 'error', error: err.message, progress: 0 });
      setRendering(false);
    }
  };

  const handleApplyWatermark = async () => {
    const rel = renderedResult?.multiVideoRel || renderedResult?.singleVideoRel;
    if (!rel || !logoInfo?.filename) return;
    setApplyingWm(true);
    setWmJob({ status: 'processing', stage: 'Applying logo watermark...', progress: 10 });
    try {
      const resp = await fetch('/api/apply-watermark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoRelPath: rel,
          logoFile: logoInfo.filename,
          position: wmPos,
          opacity: wmOpacity,
          scaleWidth: wmScale,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Watermark failed');
      const poll = setInterval(async () => {
        const jr = await fetch(`/api/jobs/${data.jobId}`);
        const jd = await jr.json();
        setWmJob(jd);
        if (jd.status === 'done' || jd.status === 'error') {
          clearInterval(poll);
          setApplyingWm(false);
          onRefreshLibrary();
        }
      }, 900);
    } catch (err) {
      setWmJob({ status: 'error', error: err.message, progress: 0 });
      setApplyingWm(false);
    }
  };

  return (
    <div className="studio-body">
      {audioInfo?.url && <audio ref={audioRef} src={audioInfo.url} preload="auto" />}

      {/* ===== LEFT PANE: PROJECT MEDIA BIN ===== */}
      <aside className="nle-left">
        <div className="pane-header">
          <span>Media Bin (Muse + Local)</span>
          <button className="btn btn-xs" onClick={onRefreshLibrary} title="Sync from Server / Muse MCP">
            <RefreshCw size={12} /> Sync
          </button>
        </div>

        <div className="tab-strip">
          <button
            className={`strip-btn ${binTab === 'animations' ? 'active' : ''}`}
            onClick={() => setBinTab('animations')}
          >
            Clips ({library.animations.length + library.images.length})
          </button>
          <button
            className={`strip-btn ${binTab === 'audio' ? 'active' : ''}`}
            onClick={() => setBinTab('audio')}
          >
            Audio ({library.audios.length})
          </button>
          <button
            className={`strip-btn ${binTab === 'outputs' ? 'active' : ''}`}
            onClick={() => setBinTab('outputs')}
          >
            Exports ({library.videos.length})
          </button>
        </div>

        <div className="pane-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {binTab === 'animations' && (
            <>
              <label className="btn btn-primary btn-xs" style={{ width: '100%', cursor: 'pointer', padding: '7px 10px' }}>
                <Upload size={13} /> Upload Animation MP4 / Scene Image
                <input
                  type="file"
                  accept="video/*,image/*"
                  hidden
                  onChange={(e) => e.target.files?.[0] && onUploadMedia(e.target.files[0])}
                />
              </label>

              {library.animations.map((item) => (
                <button
                  key={item.filename}
                  className={`media-card ${mediaInfo?.filename === item.filename ? 'selected' : ''}`}
                  onClick={() => setMediaInfo(item)}
                >
                  <video src={item.url} muted className="media-thumb" />
                  <div className="media-meta">
                    <div className="media-title">{item.originalName}</div>
                    <div className="media-sub">
                      MP4 • {item.resolution || 'HD'} {item.duration ? `• ${item.duration}s` : ''}
                    </div>
                  </div>
                </button>
              ))}

              {library.images.map((item) => (
                <button
                  key={item.filename}
                  className={`media-card ${mediaInfo?.filename === item.filename ? 'selected' : ''}`}
                  onClick={() => setMediaInfo(item)}
                >
                  <img src={item.url} alt={item.originalName} className="media-thumb" />
                  <div className="media-meta">
                    <div className="media-title">{item.originalName}</div>
                    <div className="media-sub">IMG • {item.width ? `${item.width}x${item.height}` : 'Image'}</div>
                  </div>
                </button>
              ))}

              {library.animations.length === 0 && library.images.length === 0 && (
                <div style={{ color: 'var(--dim)', textAlign: 'center', padding: 24, fontSize: 12 }}>
                  Animation မရှိသေးပါ။ Muse AI Hub မှ ထုတ်ပို့ပါ (သို့) အပေါ်မှ Upload တင်ပါ။
                </div>
              )}
            </>
          )}

          {binTab === 'audio' && (
            <>
              <label className="btn btn-primary btn-xs" style={{ width: '100%', cursor: 'pointer', padding: '7px 10px' }}>
                <Upload size={13} /> Upload Chanting MP3 / WAV
                <input
                  type="file"
                  accept="audio/*"
                  hidden
                  onChange={(e) => e.target.files?.[0] && onUploadAudio(e.target.files[0])}
                />
              </label>

              {library.audios.map((item) => (
                <button
                  key={item.filename}
                  className={`media-card ${audioInfo?.filename === item.filename ? 'selected' : ''}`}
                  onClick={() => setAudioInfo(item)}
                  style={{ padding: '9px 10px' }}
                >
                  <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                    <Music size={16} color="#f5c26b" style={{ flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <div className="media-title">{item.originalName}</div>
                      <div className="media-sub">
                        {item.duration ? fmtTc(item.duration) : 'Audio'} • {(item.size / 1024 / 1024).toFixed(1)} MB
                      </div>
                    </div>
                  </div>
                </button>
              ))}
            </>
          )}

          {binTab === 'outputs' && (
            <>
              {library.videos.map((v) => (
                <div key={v.id} className="media-card" style={{ padding: '9px 10px' }}>
                  <div className="media-title">{v.name}</div>
                  <div className="media-sub" style={{ marginBottom: 6 }}>
                    {(v.size / 1024 / 1024).toFixed(1)} MB
                  </div>
                  <div className="row">
                    <a className="btn btn-xs btn-primary" href={v.url} download>
                      <Download size={12} /> Download MP4
                    </a>
                  </div>
                </div>
              ))}
              {library.videos.length === 0 && (
                <div style={{ color: 'var(--dim)', textAlign: 'center', padding: 24, fontSize: 12 }}>
                  Render ထုတ်ပြီးသား Video မရှိသေးပါ။
                </div>
              )}
            </>
          )}
        </div>
      </aside>

      {/* ===== CENTER COLUMN: 16:9 MONITOR + TIMELINE ===== */}
      <main className="nle-center">
        {/* Top Monitor */}
        <div className="monitor-wrap">
          <div className="monitor-frame" ref={monitorRef}>
            {mediaInfo?.url ? (
              mediaInfo.mediaType === 'video' ? (
                <video
                  key={mediaInfo.url}
                  src={mediaInfo.url}
                  autoPlay
                  loop
                  muted
                  playsInline
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                <img
                  src={mediaInfo.url}
                  alt="Monitor"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              )
            ) : (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--dim)',
                }}
              >
                <Film size={36} style={{ marginBottom: 8, opacity: 0.5 }} />
                <div>ဘယ်ဘက် Media Bin မှ Animation Clip တစ်ခု ရွေးချယ်ပါ</div>
              </div>
            )}

            {showSafeArea && (
              <div
                style={{
                  position: 'absolute',
                  inset: '5%',
                  border: '1px dashed rgba(245, 194, 107, 0.55)',
                  pointerEvents: 'none',
                  zIndex: 5,
                }}
              />
            )}

            {activeSub?.pali && (
              <div className={`monitor-subtitle ${stylePreset}`}>
                <span>{activeSub.pali}</span>
              </div>
            )}
          </div>
        </div>

        {/* Transport Bar */}
        <div className="transport-bar">
          <button className="btn btn-xs" onClick={() => seekTo(currentTime - 5)} disabled={!audioInfo}>
            <SkipBack size={13} />
          </button>
          <button className="btn btn-primary btn-xs" onClick={togglePlay} disabled={!audioInfo}>
            {isPlaying ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button className="btn btn-xs" onClick={() => seekTo(currentTime + 5)} disabled={!audioInfo}>
            <SkipForward size={13} />
          </button>

          <span className="timecode">
            {fmtTc(currentTime)} / {fmtTc(duration)}
          </span>

          <input
            type="range"
            className="scrub-slider"
            min={0}
            max={duration || 1}
            step={0.05}
            value={currentTime}
            onChange={(e) => seekTo(parseFloat(e.target.value))}
          />

          <button
            className={`btn btn-xs ${showSafeArea ? 'btn-primary' : ''}`}
            onClick={() => setShowSafeArea((v) => !v)}
            title="Broadcast Title Safe Area"
          >
            <Eye size={13} /> Safe
          </button>
          <button
            className="btn btn-xs"
            onClick={() => monitorRef.current?.requestFullscreen?.()}
            title="Fullscreen Monitor"
          >
            <Maximize2 size={13} />
          </button>
        </div>

        {/* Bottom Pro Timeline & Subtitle Track */}
        <section className="timeline-dock">
          <div className="timeline-toolbar">
            <div className="row">
              <select
                className="select"
                style={{ width: 'auto', padding: '4px 8px', fontSize: 11.5 }}
                value={selectedPresetId}
                onChange={(e) => onLoadPreset(e.target.value)}
              >
                {SUTTA_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    Preset: {p.titleMy}
                  </option>
                ))}
              </select>

              <button
                className="btn btn-primary btn-xs"
                disabled={!audioInfo || whisperBusy}
                onClick={runLocalWhisper}
                title="Offline faster-whisper forced alignment (0 API key)"
              >
                <Cpu size={13} />
                {whisperBusy ? 'Whisper Aligning...' : 'Whisper Auto-Sync (Local)'}
              </button>

              {!tapMode ? (
                <button
                  className="btn btn-xs"
                  disabled={!audioInfo || !subtitles.length}
                  onClick={() => {
                    setTapIndex(0);
                    setTapMode(true);
                    seekTo(0, true);
                  }}
                >
                  <Keyboard size={13} /> Spacebar Tap-Sync
                </button>
              ) : (
                <button className="btn btn-danger btn-xs" onClick={() => setTapMode(false)}>
                  Stop Tap ({tapIndex + 1}/{subtitles.length})
                </button>
              )}

              <button className="btn btn-xs" onClick={() => shiftAllSubtitles(-0.2)} title="Shift all -0.2s">
                <ArrowLeftRight size={12} /> -0.2s
              </button>
              <button className="btn btn-xs" onClick={() => shiftAllSubtitles(0.2)} title="Shift all +0.2s">
                +0.2s
              </button>
            </div>

            <div className="row">
              <label className="btn btn-xs" style={{ cursor: 'pointer' }}>
                <FileText size={12} /> Import SRT/TXT
                <input
                  type="file"
                  accept=".srt,.txt"
                  hidden
                  onChange={(e) => e.target.files?.[0] && handleImportSrt(e.target.files[0])}
                />
              </label>
              <button className="btn btn-xs" onClick={downloadSrt}>
                <Download size={12} /> SRT
              </button>
              <button
                className="btn btn-xs"
                onClick={() => {
                  const last = subtitles[subtitles.length - 1];
                  const st = last ? Number((last.end + 0.2).toFixed(2)) : 0;
                  setSubtitles((p) => [...p, { id: `v-${Date.now()}`, start: st, end: st + 4, pali: '', en: '' }]);
                }}
              >
                <Plus size={12} /> Line
              </button>
            </div>
          </div>

          {whisperError && (
            <div
              style={{
                padding: '6px 12px',
                background: 'rgba(239, 68, 68, 0.12)',
                color: '#fca5a5',
                fontSize: 11.5,
                borderBottom: '1px solid var(--border)',
              }}
            >
              Whisper: {whisperError}
            </div>
          )}

          {/* Horizontal Visual Subtitle Track */}
          <div
            className="visual-track"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = (e.clientX - rect.left) / rect.width;
              seekTo(ratio * duration);
            }}
          >
            {subtitles.map((s, idx) => {
              const left = `${Math.min(100, (s.start / Math.max(1, duration)) * 100)}%`;
              const width = `${Math.max(1.2, ((s.end - s.start) / Math.max(1, duration)) * 100)}%`;
              return (
                <div
                  key={s.id || idx}
                  className={`track-clip ${idx === activeIdx ? 'active' : ''}`}
                  style={{ left, width }}
                  title={`#${idx + 1} (${s.start}s - ${s.end}s): ${s.pali}`}
                >
                  {s.pali}
                </div>
              );
            })}
            <div
              className="playhead-line"
              style={{ left: `${Math.min(100, (currentTime / Math.max(1, duration)) * 100)}%` }}
            />
          </div>

          {/* Compact Subtitle Cue Table */}
          <div className="subtitle-table">
            {subtitles.map((s, idx) => (
              <div
                key={s.id || idx}
                className={`sub-row ${idx === activeIdx ? 'active' : ''} ${tapMode && idx === tapIndex ? 'tap-next' : ''}`}
              >
                <button className="btn btn-xs" onClick={() => seekTo(s.start, true)}>
                  #{idx + 1}
                </button>
                <input
                  type="number"
                  step="0.1"
                  className="input"
                  style={{ padding: '4px 6px', fontSize: 11.5 }}
                  value={s.start}
                  onChange={(e) =>
                    setSubtitles((p) =>
                      p.map((x, i) => (i === idx ? { ...x, start: parseFloat(e.target.value) || 0 } : x))
                    )
                  }
                />
                <input
                  type="number"
                  step="0.1"
                  className="input"
                  style={{ padding: '4px 6px', fontSize: 11.5 }}
                  value={s.end}
                  onChange={(e) =>
                    setSubtitles((p) =>
                      p.map((x, i) => (i === idx ? { ...x, end: parseFloat(e.target.value) || 0 } : x))
                    )
                  }
                />
                <input
                  className="input font-serif-my"
                  style={{ padding: '4px 8px', fontSize: 12.5 }}
                  value={s.pali}
                  onChange={(e) =>
                    setSubtitles((p) => p.map((x, i) => (i === idx ? { ...x, pali: e.target.value } : x)))
                  }
                />
                <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                  <button
                    className="btn btn-xs"
                    onClick={() =>
                      setSubtitles((p) =>
                        p.map((x, i) => (i === idx ? { ...x, start: Number(currentTime.toFixed(2)) } : x))
                      )
                    }
                    title="Set Start to Playhead"
                  >
                    In
                  </button>
                  <button
                    className="btn btn-xs"
                    onClick={() =>
                      setSubtitles((p) =>
                        p.map((x, i) => (i === idx ? { ...x, end: Number(currentTime.toFixed(2)) } : x))
                      )
                    }
                    title="Set End to Playhead"
                  >
                    Out
                  </button>
                  <button
                    className="btn btn-xs"
                    onClick={() => setSubtitles((p) => p.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* ===== RIGHT PANE: PRO INSPECTOR ===== */}
      <aside className="nle-right">
        <div className="pane-header">
          <span>Inspector &amp; Render</span>
        </div>

        <div className="tab-strip">
          <button
            className={`strip-btn ${inspectorTab === 'compose' ? 'active' : ''}`}
            onClick={() => setInspectorTab('compose')}
          >
            <Film size={12} /> Compose
          </button>
          <button
            className={`strip-btn ${inspectorTab === 'style' ? 'active' : ''}`}
            onClick={() => setInspectorTab('style')}
          >
            <Sliders size={12} /> Subtitles
          </button>
          <button
            className={`strip-btn ${inspectorTab === 'watermark' ? 'active' : ''}`}
            onClick={() => setInspectorTab('watermark')}
          >
            <Stamp size={12} /> Watermark
          </button>
        </div>

        <div className="pane-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {inspectorTab === 'compose' && (
            <>
              <div className="panel-card" style={{ padding: 10 }}>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 4 }}>Active Sequence</div>
                <div style={{ fontSize: 12, marginBottom: 3 }}>
                  <strong style={{ color: 'var(--gold)' }}>Video:</strong> {mediaInfo?.originalName || 'Not selected'}
                </div>
                <div style={{ fontSize: 12, marginBottom: 3 }}>
                  <strong style={{ color: 'var(--gold)' }}>Audio:</strong> {audioInfo?.originalName || 'Not selected'}
                </div>
                <div style={{ fontSize: 12 }}>
                  <strong style={{ color: 'var(--gold)' }}>Cues:</strong> {subtitles.length} lines
                </div>
              </div>

              <div>
                <label className="label">Chanting Rounds (Video Length)</label>
                <select className="select" value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
                  <option value={1}>1 Round (Original)</option>
                  <option value={3}>3 Rounds</option>
                  <option value={9}>9 Rounds (~19 min)</option>
                  <option value={15}>15 Rounds (~30 min)</option>
                </select>
              </div>

              <div>
                <label className="label">Export Resolution</label>
                <select className="select" value={resolution} onChange={(e) => setResolution(e.target.value)}>
                  <option value="1080p">1080p Full HD (H.264 / AAC 160k)</option>
                  <option value="720p">720p HD (Fast Preview)</option>
                </select>
              </div>

              <div style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.55 }}>
                V2 Broadcast Standard: Seamless 0.5s crossfade loop • 1s fade-in / 1.5s fade-out • -16 LUFS audio •
                Zero watermark.
              </div>

              <button
                className="btn btn-primary"
                style={{ width: '100%', padding: '10px 12px' }}
                disabled={!mediaInfo || !audioInfo || rendering}
                onClick={startCompose}
              >
                <Film size={15} /> {rendering ? 'Rendering...' : 'Render Clean Video (MP4)'}
              </button>

              {renderJob && (
                <div className="panel-card" style={{ padding: 10 }}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontSize: 11.5, color: 'var(--gold)' }}>{renderJob.stage}</span>
                    <span style={{ fontSize: 11.5, fontWeight: 700 }}>{renderJob.progress}%</span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${renderJob.progress}%` }} />
                  </div>
                  {renderJob.status === 'error' && (
                    <div style={{ color: '#fca5a5', fontSize: 11.5, marginTop: 8 }}>{renderJob.error}</div>
                  )}
                  {renderJob.status === 'done' && (
                    <div className="row" style={{ marginTop: 10 }}>
                      <a className="btn btn-primary btn-xs" href={renderJob.outputs.singleVideoUrl} download>
                        <Download size={12} /> 1-Round MP4
                      </a>
                      {renderJob.outputs.multiVideoUrl && (
                        <a className="btn btn-primary btn-xs" href={renderJob.outputs.multiVideoUrl} download>
                          <Download size={12} /> {rounds}-Rounds MP4
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {inspectorTab === 'style' && (
            <>
              <div>
                <label className="label">Subtitle Look (HarfBuzz Myanmar)</label>
                <select className="select" value={stylePreset} onChange={(e) => setStylePreset(e.target.value)}>
                  <option value="sacred-box">Dark Translucent Box + White Text (V2 Standard)</option>
                  <option value="golden-glow">Golden Glow + Smooth Fade</option>
                  <option value="clean-classic">Clean Classic White</option>
                </select>
              </div>
              <div>
                <label className="label">Font Size ({fontSize}px at 1080p)</label>
                <input
                  type="range"
                  min={38}
                  max={72}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#f5c26b' }}
                />
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                Preview updates live on the 16:9 Cinema Monitor.
              </div>
            </>
          )}

          {inspectorTab === 'watermark' && (
            <>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                Optional post-render step. Main composed videos stay 100% clean.
              </div>
              <label className="btn btn-xs" style={{ cursor: 'pointer', width: '100%' }}>
                <ImageIcon size={13} /> {logoInfo ? logoInfo.originalName : 'Upload Logo PNG'}
                <input
                  type="file"
                  accept="image/png,image/webp,image/*"
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const form = new FormData();
                    form.append('file', f);
                    const r = await fetch('/api/upload/media', { method: 'POST', body: form });
                    const d = await r.json();
                    if (r.ok) setLogoInfo(d);
                  }}
                />
              </label>

              <div>
                <label className="label">Position</label>
                <select className="select" value={wmPos} onChange={(e) => setWmPos(e.target.value)}>
                  <option value="top-right">Top-Right</option>
                  <option value="top-left">Top-Left</option>
                  <option value="bottom-right">Bottom-Right</option>
                  <option value="bottom-left">Bottom-Left</option>
                </select>
              </div>
              <div>
                <label className="label">Opacity ({Math.round(wmOpacity * 100)}%)</label>
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={wmOpacity}
                  onChange={(e) => setWmOpacity(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#f5c26b' }}
                />
              </div>
              <div>
                <label className="label">Width ({wmScale}px)</label>
                <input
                  type="range"
                  min={60}
                  max={240}
                  step={10}
                  value={wmScale}
                  onChange={(e) => setWmScale(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#f5c26b' }}
                />
              </div>

              <button
                className="btn btn-primary"
                disabled={!logoInfo || !renderedResult?.singleVideoRel || applyingWm}
                onClick={handleApplyWatermark}
              >
                <Stamp size={14} /> {applyingWm ? 'Applying...' : 'Apply Watermark to Rendered MP4'}
              </button>

              {wmJob?.status === 'done' && wmJob.outputs?.brandedVideoUrl && (
                <a className="btn btn-primary btn-xs" href={wmJob.outputs.brandedVideoUrl} download>
                  <Download size={12} /> Download Branded MP4
                </a>
              )}
              {wmJob?.status === 'error' && (
                <div style={{ color: '#fca5a5', fontSize: 11.5 }}>{wmJob.error}</div>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
