import React, { useState } from 'react';
import {
  Sparkles,
  Copy,
  Check,
  RefreshCw,
  Plug,
  Film,
  ArrowRight,
  Download,
  Cpu,
} from 'lucide-react';
import { ANIMATION_PROMPTS } from '../data/suttas';

export default function MuseAiHub({
  library,
  jobs,
  health,
  onRefreshAll,
  onSelectAnimationAndEdit,
}) {
  const [selectedPromptId, setSelectedPromptId] = useState(ANIMATION_PROMPTS[0].id);
  const [scenePrompt, setScenePrompt] = useState(ANIMATION_PROMPTS[0].prompt);
  const [taskMode, setTaskMode] = useState('animation-only');
  const [rounds, setRounds] = useState(9);
  const [copiedKey, setCopiedKey] = useState('');

  const mcpUrl = `${window.location.origin}/mcp`;

  const museBrief =
    taskMode === 'animation-only'
      ? `ကြာရိပ်ဓမ္မ Studio MCP ကို သုံးပြီး အောက်ပါ 16:9 10s seamless loop animation ကို ထုတ်ပေးပါ —\n\nPrompt: ${scenePrompt}\n\nပြီးရင် ငါ့ Dhamma Studio MCP ရဲ့ upload_animation tool နဲ့ တိုက်ရိုက် Upload တင်ပြီး animation_id ပြန်ပြောပေးပါ။ (Video ထဲမှာ စာသား/watermark/logo လုံးဝမထည့်ပါနဲ့)`
      : `ကြာရိပ်ဓမ္မ Studio MCP ကို သုံးပြီး အစအဆုံး Video ထုတ်ပေးပါ —\n1. Animation ထုတ်ပါ: ${scenePrompt}\n2. upload_animation နဲ့ Studio ထဲ တင်ပါ\n3. list_library ထဲက နောက်ဆုံး MP3 ကို transcribe_audio (reference_text နဲ့) ချိန်ပါ\n4. compose_video (${rounds} rounds, 1080p, no watermark) + make_thumbnail (1280x720) ထုတ်ပြီး download link တွေ ပေးပါ။`;

  const copyText = (key, text) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  return (
    <div className="fluid-page">
      <div className="fluid-grid-2">
        {/* Left: Meta Muse AI MCP Director */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="panel-card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <h2 className="section-title" style={{ margin: 0 }}>
                <Sparkles size={16} /> Meta Muse AI — Animation &amp; Video Director (MCP)
              </h2>
              <span className="pill ok">
                <span className="pill-dot" /> MCP Endpoint Live
              </span>
            </div>

            <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 0 }}>
              Muse AI က Animation / Video ထုတ်ပြီးတာနဲ့ MCP <code>upload_animation</code> ကနေ ဒီ Studio
              Media Bin ထဲ အလိုအလျောက် ရောက်လာပါမယ်။
            </p>

            <div className="row" style={{ marginBottom: 10 }}>
              <div style={{ flex: 1 }}>
                <label className="label">တရားတော် Scene Preset</label>
                <select
                  className="select"
                  value={selectedPromptId}
                  onChange={(e) => {
                    setSelectedPromptId(e.target.value);
                    const found = ANIMATION_PROMPTS.find((p) => p.id === e.target.value);
                    if (found) setScenePrompt(found.prompt);
                  }}
                >
                  {ANIMATION_PROMPTS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ width: 190 }}>
                <label className="label">Muse AI ကို ခိုင်းမည့် Mode</label>
                <select className="select" value={taskMode} onChange={(e) => setTaskMode(e.target.value)}>
                  <option value="animation-only">Animation ထုတ် + Studio တင်</option>
                  <option value="full-pipeline">Full Video + Thumbnail (MCP)</option>
                </select>
              </div>
              {taskMode === 'full-pipeline' && (
                <div style={{ width: 110 }}>
                  <label className="label">Rounds</label>
                  <select className="select" value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
                    <option value={1}>1 Round</option>
                    <option value={3}>3 Rounds</option>
                    <option value={9}>9 Rounds</option>
                  </select>
                </div>
              )}
            </div>

            <div style={{ marginBottom: 10 }}>
              <label className="label">Scene Prompt (စိတ်ကြိုက် ပြင်ရေးနိုင်သည်)</label>
              <textarea
                className="textarea"
                rows={3}
                value={scenePrompt}
                onChange={(e) => setScenePrompt(e.target.value)}
              />
            </div>

            <div style={{ marginBottom: 10 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                <span className="label" style={{ margin: 0 }}>
                  Muse AI Chat မှာ ကူးထည့်ခိုင်းရန် MCP Command Brief
                </span>
                <button className="btn btn-primary btn-xs" onClick={() => copyText('brief', museBrief)}>
                  {copiedKey === 'brief' ? <Check size={12} /> : <Copy size={12} />} Copy for Muse AI
                </button>
              </div>
              <textarea className="textarea" rows={5} readOnly value={museBrief} />
            </div>
          </div>

          {/* Incoming Muse AI Animations */}
          <div className="panel-card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <h3 className="section-title" style={{ margin: 0 }}>
                <Film size={15} /> Muse AI မှ တင်ပြီးသား Animations ({library.animations.length})
              </h3>
              <button className="btn btn-xs" onClick={onRefreshAll}>
                <RefreshCw size={12} /> Sync from Muse MCP
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                gap: 12,
              }}
            >
              {library.animations.map((item) => (
                <div key={item.filename} className="media-card">
                  <video src={item.url} muted loop playsInline controls className="media-thumb" style={{ height: 118 }} />
                  <div className="media-meta">
                    <div className="media-title">{item.originalName}</div>
                    <div className="media-sub" style={{ marginBottom: 8 }}>
                      {item.resolution || 'HD'} {item.duration ? `• ${item.duration}s` : ''}
                    </div>
                    <button
                      className="btn btn-primary btn-xs"
                      style={{ width: '100%' }}
                      onClick={() => onSelectAnimationAndEdit(item)}
                    >
                      Studio Editor မှာ သုံးမည် <ArrowRight size={12} />
                    </button>
                  </div>
                </div>
              ))}
              {library.animations.length === 0 && (
                <div style={{ color: 'var(--dim)', fontSize: 12 }}>
                  Muse AI က <code>upload_animation</code> နဲ့ တင်လိုက်တာနဲ့ ဒီမှာ အလိုအလျောက် ပေါ်လာပါမယ်။
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: MCP Connector Info + Live Jobs Queue */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="panel-card">
            <h3 className="section-title">
              <Plug size={15} /> MCP Connector Status
            </h3>
            <div style={{ marginBottom: 10 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                <span className="label" style={{ margin: 0 }}>Streamable HTTP Endpoint</span>
                <button className="btn btn-xs" onClick={() => copyText('mcp', mcpUrl)}>
                  {copiedKey === 'mcp' ? <Check size={12} /> : <Copy size={12} />} Copy URL
                </button>
              </div>
              <input className="input" readOnly value={mcpUrl} />
            </div>

            <div className="row" style={{ gap: 8 }}>
              <span className={`pill ${health.ffmpeg ? 'ok' : ''}`}>
                <span className="pill-dot" /> FFmpeg + HarfBuzz
              </span>
              <span className={`pill ${health.whisperConfigured ? 'ok' : ''}`}>
                <Cpu size={11} /> Local Whisper: {health.whisperConfigured ? 'Ready' : 'Offline'}
              </span>
            </div>
          </div>

          <div className="panel-card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <h3 className="section-title" style={{ margin: 0 }}>
                Recent Studio &amp; MCP Jobs ({jobs.length})
              </h3>
              <button className="btn btn-xs" onClick={onRefreshAll}>
                <RefreshCw size={12} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 420, overflowY: 'auto' }}>
              {jobs.map((j) => {
                const dlUrl =
                  j.outputs?.finalVideoUrl ||
                  j.outputs?.multiVideoUrl ||
                  j.outputs?.singleVideoUrl ||
                  j.outputs?.thumbnailUrl ||
                  j.outputs?.brandedVideoUrl;
                return (
                  <div
                    key={j.id}
                    style={{
                      background: 'var(--panel-2)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      padding: '8px 10px',
                    }}
                  >
                    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ fontWeight: 600, fontSize: 12 }}>{j.id}</span>
                      <span className={`pill ${j.status === 'done' ? 'ok' : ''}`}>{j.status}</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 6 }}>{j.stage}</div>
                    {j.status === 'running' || j.status === 'processing' ? (
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${j.progress || 10}%` }} />
                      </div>
                    ) : null}
                    {j.error && <div style={{ color: '#fca5a5', fontSize: 11 }}>{j.error}</div>}
                    {dlUrl && (
                      <a className="btn btn-primary btn-xs" href={dlUrl} download>
                        <Download size={12} /> Download Output
                      </a>
                    )}
                  </div>
                );
              })}
              {jobs.length === 0 && (
                <div style={{ color: 'var(--dim)', fontSize: 12 }}>No jobs recorded yet.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
