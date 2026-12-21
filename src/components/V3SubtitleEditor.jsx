import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Cpu,
  Scissors,
  Merge,
  Plus,
  Trash2,
  Download,
  Upload,
  Eye,
  ArrowLeftRight,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

function fmtTc(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${String(m).padStart(2, '0')}:${rem}`;
}

function parseSrt(text) {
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
      start: Number(toSec(a).toFixed(1)),
      end: Number(toSec(c).toFixed(1)),
      pali: lines.slice(idx + 1).join(' '),
      en: '',
    });
  }
  return out;
}

export default function V3SubtitleEditor({
  mediaInfo,
  audioInfo,
  subtitles,
  setSubtitles,
  referenceText,
  subStyle,
  setSubStyle,
  onRunWhisper,
  whisperBusy,
  whisperErr,
}) {
  const audioRef = useRef(null);
  const waveCanvasRef = useRef(null);
  const [peaks, setPeaks] = useState([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Burn-in HarfBuzz frame verification state
  const [burnFrameUrl, setBurnFrameUrl] = useState('');
  const [burnFont, setBurnFont] = useState('');
  const [burnBusy, setBurnBusy] = useState(false);

  const duration = audioInfo?.duration || 130;

  // Decode real audio waveform peaks using Web Audio API
  useEffect(() => {
    if (!audioInfo?.url) {
      setPeaks([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const resp = await fetch(audioInfo.url);
        const buf = await resp.arrayBuffer();
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const decoded = await ctx.decodeAudioData(buf);
        const raw = decoded.getChannelData(0);
        const bars = 420;
        const step = Math.max(1, Math.floor(raw.length / bars));
        const arr = [];
        for (let i = 0; i < bars; i++) {
          let max = 0;
          const start = i * step;
          for (let j = 0; j < step && start + j < raw.length; j += 8) {
            const v = Math.abs(raw[start + j]);
            if (v > max) max = v;
          }
          arr.push(max);
        }
        ctx.close().catch(() => {});
        if (!cancelled) setPeaks(arr);
      } catch {
        if (!cancelled) setPeaks([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [audioInfo?.url]);

  // Draw waveform + subtitle regions + playhead
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0c0c10';
    ctx.fillRect(0, 0, W, H);

    // Highlight subtitle regions
    for (const s of subtitles) {
      const x1 = (s.start / Math.max(1, duration)) * W;
      const x2 = (s.end / Math.max(1, duration)) * W;
      const isActive = currentTime >= s.start && currentTime <= s.end;
      ctx.fillStyle = isActive ? 'rgba(245, 194, 107, 0.28)' : 'rgba(6, 182, 212, 0.12)';
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), H);
      ctx.strokeStyle = isActive ? '#f5c26b' : 'rgba(6, 182, 212, 0.35)';
      ctx.beginPath();
      ctx.moveTo(x1, 0);
      ctx.lineTo(x1, H);
      ctx.stroke();
    }

    // Draw real audio waveform bars
    if (peaks.length > 0) {
      const barW = W / peaks.length;
      ctx.fillStyle = '#38bdf8';
      for (let i = 0; i < peaks.length; i++) {
        const amp = Math.max(0.04, peaks[i]);
        const bh = amp * (H - 14);
        ctx.fillRect(i * barW, (H - bh) / 2, Math.max(1.2, barW - 0.6), bh);
      }
    } else {
      ctx.fillStyle = '#52525b';
      ctx.font = '12px sans-serif';
      ctx.fillText(audioInfo ? 'Decoding waveform...' : 'MP3 အသံဖိုင် ရွေးချယ်ပါ (Waveform ပြပေးမည်)', 14, H / 2 + 4);
    }

    // Playhead
    const px = Math.min(W - 1, (currentTime / Math.max(1, duration)) * W);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(px, 0, 2, H);
  }, [peaks, subtitles, currentTime, duration, audioInfo]);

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
  }, [audioInfo?.url]);

  const activeIdx = useMemo(
    () => subtitles.findIndex((s) => currentTime >= s.start && currentTime <= s.end),
    [subtitles, currentTime]
  );
  const activeSub = activeIdx >= 0 ? subtitles[activeIdx] : null;

  const seekAndPlay = (sec, autoPlay = true) => {
    const t = Math.max(0, Math.min(duration, sec));
    setCurrentTime(t);
    if (audioRef.current) {
      audioRef.current.currentTime = t;
      if (autoPlay) audioRef.current.play().catch(() => {});
    }
  };

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (audioRef.current.paused) audioRef.current.play().catch(() => {});
    else audioRef.current.pause();
  };

  const updateSeg = (idx, patch) => {
    setSubtitles((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const splitSeg = (idx) => {
    const s = subtitles[idx];
    if (!s || s.end - s.start < 0.6) return;
    const mid = Number(((s.start + s.end) / 2).toFixed(1));
    const words = (s.pali || '').split(' ');
    const half = Math.ceil(words.length / 2);
    const leftText = words.slice(0, half).join(' ');
    const rightText = words.slice(half).join(' ') || s.pali;
    const next = [...subtitles];
    next.splice(
      idx,
      1,
      { ...s, end: mid, pali: leftText },
      { ...s, id: `sp-${Date.now()}`, start: mid, pali: rightText }
    );
    setSubtitles(next);
  };

  const mergeWithNext = (idx) => {
    if (idx >= subtitles.length - 1) return;
    const a = subtitles[idx];
    const b = subtitles[idx + 1];
    const merged = {
      ...a,
      end: b.end,
      pali: `${a.pali} ${b.pali}`.trim(),
      en: `${a.en || ''} ${b.en || ''}`.trim(),
    };
    const next = [...subtitles];
    next.splice(idx, 2, merged);
    setSubtitles(next);
  };

  const shiftAll = (delta) => {
    setSubtitles((prev) =>
      prev.map((s) => ({
        ...s,
        start: Number(Math.max(0, s.start + delta).toFixed(1)),
        end: Number(Math.max(0.2, s.end + delta).toFixed(1)),
      }))
    );
  };

  const exportSrt = (field) => {
    const toSrt = (sec) => {
      const s = Math.max(0, Number(sec) || 0);
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sc = Math.floor(s % 60);
      const ms = Math.floor((s - Math.floor(s)) * 1000);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sc).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
    };
    const out = subtitles
      .filter((s) => (s[field] || '') && s.end > s.start)
      .map((s, i) => `${i + 1}\n${toSrt(s.start)} --> ${toSrt(s.end)}\n${s[field]}\n`)
      .join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + out], { type: 'text/plain;charset=utf-8' }));
    a.download = `dhamma_${field}.srt`;
    a.click();
  };

  const verifyBurnInFrame = async () => {
    setBurnBusy(true);
    try {
      const sampleText =
        activeSub?.pali ||
        subtitles[0]?.pali ||
        'ယဿာနုဘာဝတော ယက္ခာ၊ နေဝ ဒဿေန္တိ ဘီသနံ။';
      const resp = await fetch('/api/v3/preview-subtitle-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mediaFile: mediaInfo?.filename || '',
          sampleText,
          fontSize: subStyle.fontSize,
          marginV: subStyle.marginV,
          textColor: subStyle.textColor,
          boxEnabled: subStyle.boxEnabled,
          boxOpacity: subStyle.boxOpacity,
          frameSec: 1,
        }),
      });
      const d = await resp.json();
      if (resp.ok) {
        setBurnFrameUrl(`${d.imageUrl}?t=${Date.now()}`);
        setBurnFont(d.fontUsed || '');
      }
    } finally {
      setBurnBusy(false);
    }
  };

  return (
    <div className="hub-page" style={{ padding: '14px 18px' }}>
      {audioInfo?.url && <audio ref={audioRef} src={audioInfo.url} preload="auto" />}

      <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: 16, alignItems: 'start' }}>
        {/* LEFT: Waveform + Segment Editor */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong style={{ fontSize: 14, color: 'var(--gold)' }}>
              Subtitle Editor &amp; Audio Waveform ({subtitles.length} segments)
            </strong>
            <div className="row">
              <button
                className="btn btn-primary btn-xs"
                disabled={!audioInfo || whisperBusy}
                onClick={onRunWhisper}
              >
                <Cpu size={13} /> {whisperBusy ? 'Whisper Aligning...' : 'Run Whisper Forced Alignment'}
              </button>
              <button className="btn btn-xs" onClick={togglePlay} disabled={!audioInfo}>
                {isPlaying ? <Pause size={13} /> : <Play size={13} />} {fmtTc(currentTime)} / {fmtTc(duration)}
              </button>
            </div>
          </div>

          {whisperErr && (
            <div
              style={{
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                color: '#fca5a5',
                borderRadius: 6,
                padding: '7px 10px',
                fontSize: 12,
                display: 'flex',
                gap: 6,
              }}
            >
              <AlertCircle size={15} /> <span>{whisperErr}</span>
            </div>
          )}

          {/* REAL AUDIO WAVEFORM CANVAS */}
          <canvas
            ref={waveCanvasRef}
            width={920}
            height={78}
            style={{
              width: '100%',
              height: 78,
              borderRadius: 7,
              border: '1px solid var(--border)',
              cursor: 'pointer',
              display: 'block',
            }}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              seekAndPlay(ratio * duration, true);
            }}
          />

          {/* Toolbar */}
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="row">
              <button className="btn btn-xs" onClick={() => shiftAll(-0.2)}>
                <ArrowLeftRight size={11} /> Shift -0.2s
              </button>
              <button className="btn btn-xs" onClick={() => shiftAll(0.2)}>
                +0.2s
              </button>
              <button
                className="btn btn-xs"
                onClick={() => {
                  const last = subtitles[subtitles.length - 1];
                  const st = last ? Number((last.end + 0.1).toFixed(1)) : 1.0;
                  setSubtitles((p) => [
                    ...p,
                    { id: `seg-${Date.now()}`, start: st, end: Number((st + 3.5).toFixed(1)), pali: '', en: '' },
                  ]);
                }}
              >
                <Plus size={12} /> Add Segment
              </button>
            </div>

            <div className="row">
              <label className="btn btn-xs" style={{ cursor: 'pointer' }}>
                <Upload size={11} /> Import SRT
                <input
                  type="file"
                  accept=".srt"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const r = new FileReader();
                    r.onload = () => {
                      const parsed = parseSrt(String(r.result || ''));
                      if (parsed.length) setSubtitles(parsed);
                    };
                    r.readAsText(f, 'utf-8');
                  }}
                />
              </label>
              <button className="btn btn-xs" onClick={() => exportSrt('pali')}>
                <Download size={11} /> MY .SRT
              </button>
              <button className="btn btn-xs" onClick={() => exportSrt('en')}>
                <Download size={11} /> EN .SRT
              </button>
            </div>
          </div>

          {/* Segment List (0.1s precision + Split + Merge + Click to Play) */}
          <div style={{ maxHeight: 'calc(100vh - 335px)', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {subtitles.map((s, idx) => (
              <div
                key={s.id || idx}
                style={{
                  background: idx === activeIdx ? 'rgba(245, 194, 107, 0.1)' : 'var(--panel-2)',
                  border: `1px solid ${idx === activeIdx ? 'var(--gold)' : 'var(--border)'}`,
                  borderRadius: 7,
                  padding: '7px 9px',
                }}
              >
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 5 }}>
                  <div className="row" style={{ gap: 5 }}>
                    <button
                      className="btn btn-primary btn-xs"
                      onClick={() => seekAndPlay(s.start, true)}
                      title="Play audio at this segment"
                    >
                      <Play size={11} /> #{idx + 1}
                    </button>
                    <input
                      type="number"
                      step="0.1"
                      className="input"
                      style={{ width: 68, padding: '3px 6px', fontSize: 11.5 }}
                      value={s.start}
                      onChange={(e) => updateSeg(idx, { start: parseFloat(e.target.value) || 0 })}
                    />
                    <span style={{ color: 'var(--muted)' }}>→</span>
                    <input
                      type="number"
                      step="0.1"
                      className="input"
                      style={{ width: 68, padding: '3px 6px', fontSize: 11.5 }}
                      value={s.end}
                      onChange={(e) => updateSeg(idx, { end: parseFloat(e.target.value) || 0 })}
                    />
                    <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                      ({Math.max(0, s.end - s.start).toFixed(1)}s • {(s.pali || '').length} chars)
                    </span>
                  </div>
                  <div className="row" style={{ gap: 4 }}>
                    <button className="btn btn-xs" onClick={() => splitSeg(idx)} title="Split segment">
                      <Scissors size={11} />
                    </button>
                    <button
                      className="btn btn-xs"
                      disabled={idx >= subtitles.length - 1}
                      onClick={() => mergeWithNext(idx)}
                      title="Merge with next segment"
                    >
                      <Merge size={11} />
                    </button>
                    <button
                      className="btn btn-xs btn-danger"
                      onClick={() => setSubtitles((p) => p.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>
                <input
                  className="input font-serif-my"
                  style={{ marginBottom: 4, fontSize: 13 }}
                  value={s.pali}
                  onChange={(e) => updateSeg(idx, { pali: e.target.value })}
                  placeholder="မြန်မာ / ပါဠိ စာတန်း (တစ်ကြောင်း ~42 လုံး)..."
                />
                <input
                  className="input"
                  style={{ fontSize: 11.5, color: 'var(--muted)' }}
                  value={s.en || ''}
                  onChange={(e) => updateSeg(idx, { en: e.target.value })}
                  placeholder="English CC track (optional)..."
                />
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT: Live Preview + Style Controls + Real HarfBuzz Burn-In Frame Check */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <strong style={{ fontSize: 13.5, color: 'var(--gold)' }}>Live Subtitle Preview</strong>
              <button className="btn btn-primary btn-xs" onClick={verifyBurnInFrame} disabled={burnBusy}>
                <Eye size={12} /> {burnBusy ? 'Rendering Frame...' : 'Verify Burn-in Frame (HarfBuzz)'}
              </button>
            </div>

            <div
              style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '16 / 9',
                background: '#000',
                borderRadius: 8,
                overflow: 'hidden',
                border: '1px solid var(--border)',
              }}
            >
              {mediaInfo?.url ? (
                mediaInfo.mediaType === 'video' ? (
                  <video
                    src={mediaInfo.url}
                    autoPlay
                    loop
                    muted
                    playsInline
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <img src={mediaInfo.url} alt="Scene" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                )
              ) : null}

              {(activeSub?.pali || subtitles[0]?.pali) && (
                <div
                  style={{
                    position: 'absolute',
                    left: '5%',
                    right: '5%',
                    bottom: `${Math.round((subStyle.marginV / 1080) * 100)}%`,
                    textAlign: 'center',
                    pointerEvents: 'none',
                  }}
                >
                  <span
                    className="font-serif-my"
                    style={{
                      display: 'inline-block',
                      fontSize: `${Math.round(subStyle.fontSize * 0.34)}px`,
                      fontWeight: 700,
                      color: subStyle.textColor,
                      padding: subStyle.boxEnabled ? '5px 14px' : '2px 8px',
                      borderRadius: 6,
                      background: subStyle.boxEnabled
                        ? `rgba(6, 7, 10, ${subStyle.boxOpacity})`
                        : 'transparent',
                      textShadow: '0 2px 8px rgba(0,0,0,0.95)',
                    }}
                  >
                    {activeSub?.pali || subtitles[0]?.pali}
                  </span>
                </div>
              )}
            </div>

            {/* Real FFmpeg libass HarfBuzz Burn-In Frame Check */}
            {burnFrameUrl && (
              <div style={{ marginTop: 12 }}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 5 }}>
                  <span className="pill ok">
                    <CheckCircle2 size={11} /> Real FFmpeg libass Burn-in ({burnFont})
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>ြ / ေ စာလုံးပုံ စစ်ဆေးပါ</span>
                </div>
                <img
                  src={burnFrameUrl}
                  alt="HarfBuzz Burn-in Check"
                  style={{ width: '100%', borderRadius: 6, border: '1px solid var(--border)' }}
                />
              </div>
            )}
          </div>

          <div className="card">
            <strong style={{ fontSize: 13.5, color: 'var(--gold)', display: 'block', marginBottom: 10 }}>
              Subtitle Burn-in Style (1080p)
            </strong>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">Font Size ({subStyle.fontSize}px — min 54px)</label>
                  <input
                    type="range"
                    min={54}
                    max={80}
                    value={subStyle.fontSize}
                    onChange={(e) => setSubStyle({ ...subStyle, fontSize: Number(e.target.value) })}
                    style={{ width: '100%', accentColor: '#06b6d4' }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Bottom Safe Margin ({subStyle.marginV}px)</label>
                  <input
                    type="range"
                    min={40}
                    max={140}
                    value={subStyle.marginV}
                    onChange={(e) => setSubStyle({ ...subStyle, marginV: Number(e.target.value) })}
                    style={{ width: '100%', accentColor: '#06b6d4' }}
                  />
                </div>
              </div>

              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">Text Color</label>
                  <select
                    className="select"
                    value={subStyle.textColor}
                    onChange={(e) => setSubStyle({ ...subStyle, textColor: e.target.value })}
                  >
                    <option value="#ffffff">Crisp White (#FFFFFF)</option>
                    <option value="#fff3cc">Warm Gold-White (#FFF3CC)</option>
                    <option value="#f5c26b">Sacred Gold (#F5C26B)</option>
                  </select>
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Box Opacity ({Math.round(subStyle.boxOpacity * 100)}%)</label>
                  <input
                    type="range"
                    min={0.2}
                    max={0.95}
                    step={0.05}
                    value={subStyle.boxOpacity}
                    disabled={!subStyle.boxEnabled}
                    onChange={(e) => setSubStyle({ ...subStyle, boxOpacity: parseFloat(e.target.value) })}
                    style={{ width: '100%', accentColor: '#06b6d4' }}
                  />
                </div>
              </div>

              <label className="row" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={subStyle.boxEnabled}
                  onChange={(e) => setSubStyle({ ...subStyle, boxEnabled: e.target.checked })}
                />
                Dark Translucent Background Box (ON/OFF)
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
