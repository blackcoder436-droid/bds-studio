import React, { useCallback, useEffect, useState } from 'react';
import {
  Clapperboard,
  AudioWaveform,
  Image as ImageIcon,
  Layers,
  Upload,
  RefreshCw,
  Cpu,
  Film,
  Download,
  CheckCircle2,
  AlertCircle,
  Plug,
  X,
} from 'lucide-react';
import { SUTTA_PRESETS } from './data/suttas';
import V3SubtitleEditor from './components/V3SubtitleEditor';
import V3ThumbnailEditor from './components/V3ThumbnailEditor';
import V3TemplateEditor from './components/V3TemplateEditor';

const DEFAULT_METTA_REF = SUTTA_PRESETS[0].verses.map((v) => v.pali).join('\n');

export default function App() {
  const [tab, setTab] = useState('production'); // production | subtitle | thumbnail | templates
  const [mcpOpen, setMcpOpen] = useState(false);

  const [health, setHealth] = useState({ ok: true, version: '3.0.0', ffmpeg: true, whisperConfigured: false });
  const [library, setLibrary] = useState({ animations: [], images: [], audios: [], videos: [], thumbnails: [] });
  const [templates, setTemplates] = useState([]);
  const [activeTemplateId, setActiveTemplateId] = useState('');
  const [jobs, setJobs] = useState([]);

  // Current Dhamma Video Job Inputs
  const [burmeseTitle, setBurmeseTitle] = useState('မေတ္တာသုတ်');
  const [englishSubtitle, setEnglishSubtitle] = useState('METTA SUTTA');
  const [sayadawName, setSayadawName] = useState('မင်းကွန်းတိပိဋကဓရ ဆရာတော်ဘုရားကြီး');
  const [mediaInfo, setMediaInfo] = useState(null);
  const [audioInfo, setAudioInfo] = useState(null);
  const [referenceText, setReferenceText] = useState(DEFAULT_METTA_REF);
  const [rounds, setRounds] = useState(1);

  // Subtitles & Style
  const [subtitles, setSubtitles] = useState([]);
  const [subStyle, setSubStyle] = useState({
    fontSize: 58,
    marginV: 74,
    textColor: '#ffffff',
    boxEnabled: true,
    boxOpacity: 0.68,
  });

  // Whisper Alignment state
  const [whisperBusy, setWhisperBusy] = useState(false);
  const [whisperErr, setWhisperErr] = useState('');

  // Compose Job state
  const [composeJob, setComposeJob] = useState(null);
  const [composing, setComposing] = useState(false);

  const refreshAll = useCallback(async () => {
    try {
      const [hR, lR, tR, jR] = await Promise.all([
        fetch('/api/health').then((r) => r.json()),
        fetch('/api/library').then((r) => r.json()),
        fetch('/api/templates').then((r) => r.json()),
        fetch('/api/jobs').then((r) => r.json()),
      ]);
      setHealth(hR);
      if (lR.animations) {
        setLibrary(lR);
        setMediaInfo((cur) => cur || lR.animations[0] || lR.images[0] || null);
        setAudioInfo((cur) => cur || lR.audios[0] || null);
      }
      if (Array.isArray(tR.templates) && tR.templates.length) {
        setTemplates(tR.templates);
        setActiveTemplateId((cur) => cur || tR.templates[0].id);
      }
      if (Array.isArray(jR.jobs)) setJobs(jR.jobs);
    } catch {}
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleUploadMedia = async (file) => {
    const form = new FormData();
    form.append('file', file);
    const resp = await fetch('/api/upload/media', { method: 'POST', body: form });
    const d = await resp.json();
    if (resp.ok) {
      setMediaInfo(d);
      refreshAll();
    }
  };

  const handleUploadAudio = async (file) => {
    const form = new FormData();
    form.append('file', file);
    const resp = await fetch('/api/upload/audio', { method: 'POST', body: form });
    const d = await resp.json();
    if (resp.ok) {
      setAudioInfo(d);
      refreshAll();
    }
  };

  const runWhisperAlignment = async () => {
    if (!audioInfo?.filename) return;
    setWhisperErr('');
    setWhisperBusy(true);
    try {
      const resp = await fetch('/api/whisper/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFile: audioInfo.filename,
          referenceText: referenceText.trim(),
          maxChars: 42,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Whisper alignment failed');
      if (Array.isArray(data.subtitles) && data.subtitles.length) {
        setSubtitles(data.subtitles);
        setTab('subtitle'); // Jump straight to Waveform Subtitle Editor to verify!
      }
    } catch (err) {
      setWhisperErr(err.message);
    } finally {
      setWhisperBusy(false);
    }
  };

  const startV3Compose = async () => {
    if (!mediaInfo?.filename || !audioInfo?.filename) return;
    setComposing(true);
    setComposeJob({ status: 'queued', stage: 'Starting V3 Dhamma Compose...', progress: 5 });
    try {
      const resp = await fetch('/api/v3/compose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFile: audioInfo.filename,
          mediaFile: mediaInfo.filename,
          subtitles,
          templateId: activeTemplateId,
          subtitleStyle: subStyle,
          rounds,
          titleSlug: englishSubtitle || 'dhamma',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Compose failed');

      const poll = setInterval(async () => {
        const jr = await fetch(`/api/jobs/${data.jobId}`);
        const jd = await jr.json();
        setComposeJob(jd);
        if (jd.status === 'done' || jd.status === 'error') {
          clearInterval(poll);
          setComposing(false);
          refreshAll();
        }
      }, 900);
    } catch (err) {
      setComposeJob({ status: 'error', error: err.message, progress: 0 });
      setComposing(false);
    }
  };

  const handleSaveTemplate = async (id, patch) => {
    const resp = await fetch(`/api/templates/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (resp.ok) {
      const d = await resp.json();
      setTemplates((prev) => prev.map((t) => (t.id === id ? d.template : t)));
      if (d.template?.subtitle) setSubStyle((cur) => ({ ...cur, ...d.template.subtitle }));
    }
  };

  const handleCreateTemplate = async (payload) => {
    const resp = await fetch('/api/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      const d = await resp.json();
      setTemplates((prev) => [d.template, ...prev]);
      setActiveTemplateId(d.template.id);
    }
  };

  const handleDeleteTemplate = async (id) => {
    const resp = await fetch(`/api/templates/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      setTemplates((prev) => {
        const next = prev.filter((t) => t.id !== id);
        if (activeTemplateId === id && next[0]) setActiveTemplateId(next[0].id);
        return next;
      });
    }
  };

  return (
    <div className="studio-root">
      {/* ===== SLIM TOP STUDIO BAR ===== */}
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark" style={{ background: 'linear-gradient(135deg, #d97706, #f5c26b)', color: '#181004' }}>
            <Clapperboard size={16} />
          </div>
          <span className="brand-name" style={{ color: 'var(--gold)' }}>
            ကြာရိပ်ဓမ္မ Studio
          </span>
          <span className="pill">V3</span>
        </div>

        <nav className="row" style={{ gap: 4 }}>
          {[
            { id: 'production', label: '1. Production', icon: Film },
            { id: 'subtitle', label: `2. Subtitle Editor (${subtitles.length})`, icon: AudioWaveform },
            { id: 'thumbnail', label: '3. Thumbnail (Phone HD)', icon: ImageIcon },
            { id: 'templates', label: '4. Templates', icon: Layers },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                className={`btn btn-xs ${tab === t.id ? 'btn-primary' : ''}`}
                style={{ padding: '6px 12px', fontSize: 12 }}
                onClick={() => setTab(t.id)}
              >
                <Icon size={13} /> {t.label}
              </button>
            );
          })}
        </nav>

        <div className="row">
          <span className="pill ok">
            <span className="pill-dot" /> MCP
          </span>
          <span className={`pill ${health.whisperConfigured ? 'ok' : ''}`}>
            <Cpu size={11} /> Whisper
          </span>
          <button className="btn btn-xs" onClick={() => setMcpOpen(true)}>
            <Plug size={12} /> MCP Info
          </button>
        </div>
      </header>

      {/* ===== TAB 1: PRODUCTION WORKFLOW ===== */}
      {tab === 'production' && (
        <div className="hub-page" style={{ padding: '14px 18px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: 16, alignItems: 'start' }}>
            {/* Left: Job Setup (Title, Animation, MP3, Reference Text, Template) */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong style={{ fontSize: 14, color: 'var(--gold)' }}>
                  တရားတော် Video ထုတ်လုပ်မှု စီစဉ်ရန်
                </strong>
                <button className="btn btn-xs" onClick={refreshAll}>
                  <RefreshCw size={12} /> Sync Muse MCP Library
                </button>
              </div>

              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">တရားတော်အမည် (Burmese)</label>
                  <input className="input font-serif-my" value={burmeseTitle} onChange={(e) => setBurmeseTitle(e.target.value)} />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">English Subtitle</label>
                  <input className="input" value={englishSubtitle} onChange={(e) => setEnglishSubtitle(e.target.value)} />
                </div>
              </div>

              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">ဆရာတော်ဘွဲ့</label>
                  <input className="input" value={sayadawName} onChange={(e) => setSayadawName(e.target.value)} />
                </div>
                <div style={{ width: 220 }}>
                  <label className="label">Template</label>
                  <select className="select" value={activeTemplateId} onChange={(e) => setActiveTemplateId(e.target.value)}>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ width: 120 }}>
                  <label className="label">Rounds</label>
                  <select className="select" value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
                    <option value={1}>1 Round</option>
                    <option value={3}>3 Rounds</option>
                    <option value={9}>9 Rounds</option>
                  </select>
                </div>
              </div>

              {/* Animation & MP3 selectors */}
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">Clean Animation (Muse AI / Local)</label>
                  <div className="row" style={{ gap: 6 }}>
                    <select
                      className="select"
                      style={{ flex: 1 }}
                      value={mediaInfo?.filename || ''}
                      onChange={(e) => {
                        const found =
                          library.animations.find((a) => a.filename === e.target.value) ||
                          library.images.find((i) => i.filename === e.target.value);
                        if (found) setMediaInfo(found);
                      }}
                    >
                      <option value="">-- Select Animation --</option>
                      {library.animations.map((a) => (
                        <option key={a.filename} value={a.filename}>
                          MP4: {a.originalName} ({a.resolution || 'HD'})
                        </option>
                      ))}
                      {library.images.map((i) => (
                        <option key={i.filename} value={i.filename}>
                          IMG: {i.originalName}
                        </option>
                      ))}
                    </select>
                    <label className="btn btn-xs" style={{ cursor: 'pointer' }}>
                      <Upload size={12} />
                      <input type="file" accept="video/*,image/*" hidden onChange={(e) => e.target.files?.[0] && handleUploadMedia(e.target.files[0])} />
                    </label>
                  </div>
                </div>

                <div style={{ flex: 1 }}>
                  <label className="label">တရားတော် MP3 Audio</label>
                  <div className="row" style={{ gap: 6 }}>
                    <select
                      className="select"
                      style={{ flex: 1 }}
                      value={audioInfo?.filename || ''}
                      onChange={(e) => {
                        const found = library.audios.find((a) => a.filename === e.target.value);
                        if (found) setAudioInfo(found);
                      }}
                    >
                      <option value="">-- Select MP3 --</option>
                      {library.audios.map((a) => (
                        <option key={a.filename} value={a.filename}>
                          {a.originalName} ({a.duration ? `${a.duration}s` : 'MP3'})
                        </option>
                      ))}
                    </select>
                    <label className="btn btn-xs" style={{ cursor: 'pointer' }}>
                      <Upload size={12} />
                      <input type="file" accept="audio/*" hidden onChange={(e) => e.target.files?.[0] && handleUploadAudio(e.target.files[0])} />
                    </label>
                  </div>
                </div>
              </div>

              {/* Reference Text for Forced Alignment */}
              <div>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                  <label className="label" style={{ margin: 0 }}>
                    Reference Text (သုတ်တော်စာသား — Whisper Forced Alignment အတွက်)
                  </label>
                  <select
                    className="select"
                    style={{ width: 'auto', padding: '3px 8px', fontSize: 11 }}
                    onChange={(e) => {
                      const p = SUTTA_PRESETS.find((x) => x.id === e.target.value);
                      if (p) {
                        setBurmeseTitle(p.titleMy);
                        setEnglishSubtitle(p.titleEn.toUpperCase());
                        setReferenceText(p.verses.map((v) => v.pali).join('\n'));
                      }
                    }}
                  >
                    {SUTTA_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        Load Preset: {p.titleMy}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  className="textarea font-serif-my"
                  rows={6}
                  value={referenceText}
                  onChange={(e) => setReferenceText(e.target.value)}
                />
              </div>

              {whisperErr && (
                <div style={{ color: '#fca5a5', fontSize: 12, display: 'flex', gap: 6 }}>
                  <AlertCircle size={15} /> {whisperErr}
                </div>
              )}

              {/* Action Buttons */}
              <div className="row" style={{ gap: 10 }}>
                <button
                  className="btn btn-primary"
                  style={{ flex: 1, padding: '10px 14px' }}
                  disabled={!audioInfo || whisperBusy}
                  onClick={runWhisperAlignment}
                >
                  <Cpu size={15} />
                  {whisperBusy ? '1. Running Whisper Alignment...' : 'Step 1: Run Whisper Forced Alignment'}
                </button>

                <button
                  className="btn btn-primary"
                  style={{
                    flex: 1,
                    padding: '10px 14px',
                    background: 'linear-gradient(135deg, #d97706, #f5c26b)',
                    color: '#181004',
                    borderColor: '#f5c26b',
                  }}
                  disabled={!mediaInfo || !audioInfo || composing}
                  onClick={startV3Compose}
                >
                  <Film size={15} />
                  {composing ? 'Composing 1080p MP4...' : `Step 2: Compose 1080p Video (${rounds}x)`}
                </button>
              </div>
            </div>

            {/* Right: Live Compose Status + Direct Downloads + Recent Jobs */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {composeJob && (
                <div className="card">
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                    <strong style={{ color: 'var(--gold)' }}>{composeJob.stage}</strong>
                    <span className={`pill ${composeJob.status === 'done' ? 'ok' : ''}`}>
                      {composeJob.status} ({composeJob.progress}%)
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${composeJob.progress || 0}%` }} />
                  </div>
                  {composeJob.error && (
                    <div style={{ color: '#fca5a5', fontSize: 12, marginTop: 8 }}>{composeJob.error}</div>
                  )}
                  {composeJob.status === 'done' && composeJob.outputs?.finalVideoUrl && (
                    <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <video
                        controls
                        src={composeJob.outputs.finalVideoUrl}
                        style={{ width: '100%', borderRadius: 8, border: '1px solid var(--border)' }}
                      />
                      <div className="row">
                        <a className="btn btn-primary btn-xs" href={composeJob.outputs.downloadVideoUrl} download>
                          <Download size={12} /> Download MP4
                        </a>
                        <a className="btn btn-xs" href={composeJob.outputs.downloadMySrtUrl} download>
                          <Download size={12} /> MY .SRT
                        </a>
                        <a className="btn btn-xs" href={composeJob.outputs.downloadEnSrtUrl} download>
                          <Download size={12} /> EN .SRT
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="card">
                <strong style={{ fontSize: 13.5, color: 'var(--gold)', display: 'block', marginBottom: 10 }}>
                  Recent Jobs &amp; Direct Downloads ({jobs.length})
                </strong>
                <div style={{ maxHeight: 420, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {jobs.map((j) => {
                    const rel =
                      j.outputs?.finalVideoUrl ||
                      j.outputs?.multiVideoUrl ||
                      j.outputs?.singleVideoUrl ||
                      j.outputs?.thumbnailUrl;
                    return (
                      <div key={j.id} className="asset-card" style={{ padding: '8px 10px' }}>
                        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                          <span style={{ fontWeight: 600, fontSize: 12 }}>{j.id}</span>
                          <span className={`pill ${j.status === 'done' ? 'ok' : ''}`}>{j.status}</span>
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 6 }}>{j.stage}</div>
                        {j.error && <div style={{ color: '#fca5a5', fontSize: 11 }}>{j.error}</div>}
                        {rel && (
                          <a
                            className="btn btn-primary btn-xs"
                            href={`/api/download?file=${encodeURIComponent(rel)}`}
                            download
                          >
                            <Download size={12} /> Direct Download
                          </a>
                        )}
                      </div>
                    );
                  })}
                  {jobs.length === 0 && <div style={{ color: 'var(--dim)', fontSize: 12 }}>No jobs yet.</div>}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== TAB 2: SUBTITLE EDITOR (WAVEFORM + HARFBUZZ CHECK) ===== */}
      {tab === 'subtitle' && (
        <V3SubtitleEditor
          mediaInfo={mediaInfo}
          audioInfo={audioInfo}
          subtitles={subtitles}
          setSubtitles={setSubtitles}
          referenceText={referenceText}
          subStyle={subStyle}
          setSubStyle={setSubStyle}
          onRunWhisper={runWhisperAlignment}
          whisperBusy={whisperBusy}
          whisperErr={whisperErr}
        />
      )}

      {/* ===== TAB 3: THUMBNAIL EDITOR (HUGE PHONE-READABLE TEXT) ===== */}
      {tab === 'thumbnail' && (
        <V3ThumbnailEditor
          mediaInfo={mediaInfo}
          library={library}
          burmeseTitle={burmeseTitle}
          setBurmeseTitle={setBurmeseTitle}
          englishSubtitle={englishSubtitle}
          setEnglishSubtitle={setEnglishSubtitle}
          sayadawName={sayadawName}
          setSayadawName={setSayadawName}
        />
      )}

      {/* ===== TAB 4: TEMPLATE MANAGER ===== */}
      {tab === 'templates' && (
        <V3TemplateEditor
          templates={templates}
          activeTemplateId={activeTemplateId}
          onSelectTemplate={(id) => {
            setActiveTemplateId(id);
            const found = templates.find((t) => t.id === id);
            if (found?.subtitle) setSubStyle((cur) => ({ ...cur, ...found.subtitle }));
          }}
          onSaveTemplate={handleSaveTemplate}
          onCreateTemplate={handleCreateTemplate}
          onDeleteTemplate={handleDeleteTemplate}
        />
      )}

      {mcpOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 60,
            padding: 16,
          }}
        >
          <div className="card" style={{ width: '100%', maxWidth: 480 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <strong>ကြာရိပ်ဓမ္မ Studio V3 — MCP Endpoint</strong>
              <button className="btn btn-xs" onClick={() => setMcpOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <label className="label">Streamable HTTP MCP URL (Bearer Token Auth)</label>
            <input className="input" readOnly value={`${window.location.origin}/mcp`} style={{ marginBottom: 10 }} />
            <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
              • Tools: <code>studio_status</code>, <code>upload_animation</code>, <code>upload_audio</code>,{' '}
              <code>transcribe_audio</code> (async), <code>compose_video</code>, <code>make_thumbnail</code>,{' '}
              <code>get_job</code>, <code>download_result</code>, <code>list_library</code>
              <br />• Engine: Local <code>faster-whisper</code> medium (`language="my"`) + FFmpeg HarfBuzz (0 Gemini API).
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
