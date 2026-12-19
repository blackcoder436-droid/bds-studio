import React, { useEffect, useState } from 'react';
import {
  Upload,
  Play,
  Pause,
  Sparkles,
  Plus,
  Trash2,
  Download,
  FileText,
  CheckCircle2,
  ArrowRight,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import { SUTTA_PRESETS } from '../data/suttas';

function fmtTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(2).padStart(5, '0');
  return `${m}:${rem}`;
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
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;
    const [startStr, endStr] = lines[timeLineIdx].split('-->');
    const body = lines.slice(timeLineIdx + 1).join(' ');
    out.push({
      id: `srt-${Date.now()}-${out.length}`,
      start: Number(toSec(startStr).toFixed(2)),
      end: Number(toSec(endStr).toFixed(2)),
      pali: body,
      en: '',
    });
  }
  return out;
}

export default function Module2AudioTranscript({
  mediaInfo,
  audioInfo,
  onUploadAudio,
  uploadingAudio,
  subtitles,
  setSubtitles,
  audioRef,
  currentTime,
  isPlaying,
  onTogglePlay,
  onSeek,
  onLoadPreset,
  selectedPresetId,
  titleMy,
  hasGeminiKey,
  onOpenSettings,
  approved,
  onApproveAndNext,
}) {
  const [tapMode, setTapMode] = useState(false);
  const [tapIndex, setTapIndex] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!tapMode) return;
    const handleKey = (e) => {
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

        if (tapIndex >= subtitles.length) {
          setTapMode(false);
        } else {
          setTapIndex((i) => i + 1);
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [tapMode, tapIndex, audioRef, currentTime, subtitles.length, setSubtitles]);

  const handleAiTranscribe = async () => {
    if (!audioInfo?.filename) return;
    if (!hasGeminiKey) {
      onOpenSettings();
      return;
    }
    setError('');
    setTranscribing(true);
    try {
      const resp = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFile: audioInfo.filename,
          hintText: titleMy,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'AI transcription failed');
      if (Array.isArray(data.subtitles) && data.subtitles.length > 0) {
        setSubtitles(data.subtitles);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setTranscribing(false);
    }
  };

  const handleImportTranscriptFile = (file) => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      if (file.name.toLowerCase().endsWith('.srt') || content.includes('-->')) {
        const parsed = parseSrtText(content);
        if (parsed.length) setSubtitles(parsed);
      } else {
        const lines = content
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        const dur = audioInfo?.duration || lines.length * 5;
        const step = Math.max(2, (dur - 2) / Math.max(1, lines.length));
        setSubtitles(
          lines.map((line, i) => {
            const [pali, en = ''] = line.split('|').map((x) => x.trim());
            return {
              id: `txt-${Date.now()}-${i}`,
              pali,
              en,
              start: Number((1 + i * step).toFixed(2)),
              end: Number((1 + (i + 1) * step - 0.1).toFixed(2)),
            };
          })
        );
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const startTapSync = () => {
    setTapIndex(0);
    setTapMode(true);
    if (audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(() => {});
    }
  };

  const autoDistribute = () => {
    const dur = audioInfo?.duration || 130;
    const count = subtitles.length || 1;
    const step = Math.max(1.5, (dur - 2) / count);
    setSubtitles((prev) =>
      prev.map((s, idx) => ({
        ...s,
        start: Number((1 + idx * step).toFixed(2)),
        end: Number((1 + (idx + 1) * step - 0.1).toFixed(2)),
      }))
    );
  };

  const updateLine = (idx, patch) => {
    setSubtitles((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const addLine = () => {
    const last = subtitles[subtitles.length - 1];
    const start = last ? Number((last.end + 0.2).toFixed(2)) : 0;
    setSubtitles((prev) => [
      ...prev,
      { id: `v-${Date.now()}`, pali: '', en: '', start, end: Number((start + 4).toFixed(2)) },
    ]);
  };

  const removeLine = (idx) => {
    setSubtitles((prev) => prev.filter((_, i) => i !== idx));
  };

  const downloadSrt = (field) => {
    const toSrt = (sec) => {
      const s = Math.max(0, Number(sec) || 0);
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sc = Math.floor(s % 60);
      const ms = Math.floor((s - Math.floor(s)) * 1000);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sc).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
    };
    const content = subtitles
      .filter((s) => s[field] && s.end > s.start)
      .map((s, i) => `${i + 1}\n${toSrt(s.start)} --> ${toSrt(s.end)}\n${s[field]}\n`)
      .join('\n');
    const blob = new Blob(['\uFEFF' + content], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `dhamma_transcript_${field}.srt`;
    a.click();
  };

  const activeIdx = subtitles.findIndex((s) => currentTime >= s.start && currentTime <= s.end);
  const activeSubtitle = activeIdx >= 0 ? subtitles[activeIdx] : null;

  return (
    <div className="grid-2">
      {/* Left: MP3 + Transcript + AI Transcribe + Tap-Sync */}
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 className="card-title" style={{ margin: 0 }}>
            Module 2: MP3 &amp; Transcript (100% အချိန်ကိုက် စစ်ဆေးရန်)
          </h2>
          {approved && (
            <span className="badge">
              <CheckCircle2 size={13} /> Approved
            </span>
          )}
        </div>

        {/* Audio bar */}
        <div
          className="row"
          style={{
            background: '#110e0d',
            border: '1px solid #2b231e',
            borderRadius: 10,
            padding: 12,
            marginBottom: 12,
            justifyContent: 'space-between',
          }}
        >
          <div className="row">
            <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={15} />
              {uploadingAudio ? 'တင်နေသည်...' : audioInfo ? 'MP3 ပြောင်းရန်' : 'MP3 ထည့်ရန်'}
              <input
                type="file"
                accept="audio/*"
                hidden
                onChange={(e) => e.target.files?.[0] && onUploadAudio(e.target.files[0])}
              />
            </label>
            {audioInfo ? (
              <span className="badge">
                <CheckCircle2 size={13} /> {audioInfo.originalName} ({fmtTime(audioInfo.duration)})
              </span>
            ) : (
              <span style={{ fontSize: '0.82rem', color: '#a89f96' }}>တရားတော် MP3 ဖိုင်ထည့်ပါ</span>
            )}
          </div>

          <div className="row">
            <button className="btn btn-sm" onClick={onTogglePlay} disabled={!audioInfo}>
              {isPlaying ? <Pause size={15} /> : <Play size={15} />}
              {isPlaying ? 'ရပ်' : 'ဖွင့်'}
            </button>
            <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: '0.84rem', color: '#f5c26b' }}>
              {fmtTime(currentTime)} / {fmtTime(audioInfo?.duration || 0)}
            </span>
          </div>
        </div>

        {/* Transcript source options */}
        <div className="row" style={{ marginBottom: 12, justifyContent: 'space-between' }}>
          <div className="row">
            <button
              className="btn btn-primary btn-sm"
              onClick={handleAiTranscribe}
              disabled={!audioInfo || transcribing}
            >
              <Sparkles size={14} />
              {transcribing ? 'Gemini AI နားထောင်နေသည်...' : 'AI Transcribe & Auto-Sync (Gemini)'}
            </button>

            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
              <FileText size={14} /> .SRT / .TXT ဖိုင်ထည့်ရန်
              <input
                type="file"
                accept=".srt,.txt"
                hidden
                onChange={(e) => e.target.files?.[0] && handleImportTranscriptFile(e.target.files[0])}
              />
            </label>
          </div>

          <select
            className="select"
            style={{ width: 'auto', minWidth: 165, padding: '6px 10px', fontSize: '0.82rem' }}
            value={selectedPresetId}
            onChange={(e) => onLoadPreset(e.target.value)}
          >
            {SUTTA_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                Preset: {p.titleMy}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <div
            style={{
              background: 'rgba(248, 113, 113, 0.1)',
              border: '1px solid rgba(248, 113, 113, 0.35)',
              color: '#fca5a5',
              borderRadius: 8,
              padding: '8px 12px',
              fontSize: '0.82rem',
              marginBottom: 12,
              display: 'flex',
              gap: 8,
            }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        {/* Spacebar Tap-Sync */}
        <div
          style={{
            background: tapMode ? 'rgba(74, 222, 128, 0.1)' : 'rgba(245, 194, 107, 0.06)',
            border: `1px solid ${tapMode ? '#4ade80' : '#332a24'}`,
            borderRadius: 10,
            padding: '10px 12px',
            marginBottom: 12,
          }}
        >
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div>
              <strong style={{ color: tapMode ? '#4ade80' : '#f5c26b', fontSize: '0.86rem' }}>
                {tapMode
                  ? `Tap-Sync ဖွင့်ထားသည် — အကြောင်း (${tapIndex + 1}/${subtitles.length}) စရွတ်တာနဲ့ SPACEBAR နှိပ်ပါ`
                  : 'Spacebar Tap-Sync (အသံနဲ့ စာတန်း 100% တိကျစေရန်)'}
              </strong>
              <div style={{ fontSize: '0.78rem', color: '#c4b8ab' }}>
                {tapMode
                  ? subtitles[tapIndex]?.pali || 'နောက်ဆုံးစာကြောင်း အဆုံးသတ်ရန် SPACEBAR ထပ်နှိပ်ပါ'
                  : 'AI Transcribe လုပ်ပြီးနောက် (သို့) Preset ထည့်ပြီးနောက် လိုအပ်ရင် Spacebar နဲ့ အတိအကျ ပြန်ညှိနိုင်ပါတယ်။'}
              </div>
            </div>
            <div className="row">
              {!tapMode ? (
                <button
                  className="btn btn-sm"
                  onClick={startTapSync}
                  disabled={!audioInfo || !subtitles.length}
                >
                  Tap-Sync စမယ်
                </button>
              ) : (
                <button className="btn btn-danger btn-sm" onClick={() => setTapMode(false)}>
                  ရပ်မယ်
                </button>
              )}
              <button className="btn btn-sm" onClick={autoDistribute} title="အချိန်အညီအမျှခွဲ">
                <RotateCcw size={13} />
              </button>
            </div>
          </div>
        </div>

        {/* Editable Verse List */}
        <div className="verse-list">
          {subtitles.map((item, idx) => {
            const isCurrent = idx === activeIdx;
            const isTapTarget = tapMode && idx === tapIndex;
            return (
              <div
                key={item.id || idx}
                className={`verse-item ${isCurrent ? 'active' : ''} ${isTapTarget ? 'tap-target' : ''}`}
              >
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                  <div className="row">
                    <button className="btn btn-sm" onClick={() => onSeek(item.start)}>
                      <Play size={12} /> #{idx + 1}
                    </button>
                    <input
                      type="number"
                      step="0.1"
                      className="input"
                      style={{ width: 76, padding: '4px 6px', fontSize: '0.8rem' }}
                      value={item.start}
                      onChange={(e) => updateLine(idx, { start: parseFloat(e.target.value) || 0 })}
                    />
                    <span style={{ color: '#a89f96', fontSize: '0.8rem' }}>-</span>
                    <input
                      type="number"
                      step="0.1"
                      className="input"
                      style={{ width: 76, padding: '4px 6px', fontSize: '0.8rem' }}
                      value={item.end}
                      onChange={(e) => updateLine(idx, { end: parseFloat(e.target.value) || 0 })}
                    />
                    <button
                      className="btn btn-sm"
                      onClick={() => updateLine(idx, { start: Number(currentTime.toFixed(2)) })}
                    >
                      Start
                    </button>
                    <button
                      className="btn btn-sm"
                      onClick={() => updateLine(idx, { end: Number(currentTime.toFixed(2)) })}
                    >
                      End
                    </button>
                  </div>
                  <button className="btn btn-sm" onClick={() => removeLine(idx)}>
                    <Trash2 size={13} />
                  </button>
                </div>
                <input
                  className="input font-serif-my"
                  style={{ marginBottom: 5, fontSize: '0.9rem' }}
                  value={item.pali}
                  onChange={(e) => updateLine(idx, { pali: e.target.value })}
                  placeholder="ပါဠိ / မြန်မာစာတန်း..."
                />
                <input
                  className="input"
                  style={{ fontSize: '0.78rem', color: '#c4b8ab' }}
                  value={item.en}
                  onChange={(e) => updateLine(idx, { en: e.target.value })}
                  placeholder="English CC translation..."
                />
              </div>
            );
          })}
        </div>

        <div className="row" style={{ justifyContent: 'space-between', marginTop: 12 }}>
          <button className="btn btn-sm" onClick={addLine}>
            <Plus size={14} /> စာကြောင်းထပ်ထည့်
          </button>
          <div className="row">
            <button className="btn btn-sm" onClick={() => downloadSrt('pali')}>
              <Download size={13} /> MY .SRT
            </button>
            <button className="btn btn-sm" onClick={() => downloadSrt('en')}>
              <Download size={13} /> EN .SRT
            </button>
          </div>
        </div>
      </div>

      {/* Right: Clean Live Sync Check Preview + Approve Gate */}
      <div className="card">
        <h3 className="card-title">Live Sync စစ်ဆေးရန်</h3>

        <div className="preview-stage">
          {mediaInfo?.url ? (
            mediaInfo.mediaType === 'video' ? (
              <video
                src={mediaInfo.url}
                autoPlay
                loop
                muted
                playsInline
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <img
                src={mediaInfo.url}
                alt="Approved Animation"
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
              />
            )
          ) : (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: '#110e0d',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#78716c',
                fontSize: '0.85rem',
              }}
            >
              Step 1 မှာ Animation ရွေးထားရင် ဒီနေရာမှာ ပေါ်ပါမည်
            </div>
          )}

          {/* Soft bottom gradient for readable subtitles */}
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: '28%',
              background: 'linear-gradient(to top, rgba(0,0,0,0.75), rgba(0,0,0,0))',
              pointerEvents: 'none',
            }}
          />

          {activeSubtitle?.pali && (
            <div className="subtitle-overlay-live golden-glow">
              <span className="my-text">{activeSubtitle.pali}</span>
            </div>
          )}
        </div>

        <div
          style={{
            marginTop: 14,
            paddingTop: 14,
            borderTop: '1px solid #2b231e',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <span style={{ fontSize: '0.82rem', color: '#a89f96' }}>
            စာသားနဲ့ အသံ 100% ကိုက်ညီမှ Step 3 (Video Compose) သွားပါ
          </span>
          <button
            className="btn btn-primary"
            disabled={!audioInfo || subtitles.length === 0}
            onClick={onApproveAndNext}
          >
            Audio &amp; Subtitle အတည်ပြုမည် <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
