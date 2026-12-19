import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Upload,
  CheckCircle2,
  ArrowRight,
  Film,
  Image as ImageIcon,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { ANIMATION_PROMPTS } from '../data/suttas';

export default function Module1Animation({
  mediaInfo,
  setMediaInfo,
  approved,
  onApproveAndNext,
  hasGeminiKey,
  onOpenSettings,
}) {
  const [prompt, setPrompt] = useState(ANIMATION_PROMPTS[0].prompt);
  const [genMode, setGenMode] = useState('video');
  const [generating, setGenerating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [library, setLibrary] = useState([]);

  const fetchLibrary = async () => {
    try {
      const r = await fetch('/api/library/animations');
      const d = await r.json();
      if (Array.isArray(d.items)) setLibrary(d.items);
    } catch {}
  };

  useEffect(() => {
    fetchLibrary();
  }, []);

  const handleGenerate = async () => {
    if (!hasGeminiKey) {
      onOpenSettings();
      return;
    }
    setError('');
    setGenerating(true);
    try {
      const resp = await fetch('/api/ai/generate-animation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, mode: genMode }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'AI generation failed');
      setMediaInfo(data);
      fetchLibrary();
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleUpload = async (file) => {
    setError('');
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const resp = await fetch('/api/upload/media', { method: 'POST', body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Upload failed');
      setMediaInfo(data);
      fetchLibrary();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="grid-2">
      {/* Left: AI Generate + Upload + Library */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <h2 className="card-title" style={{ margin: 0 }}>
              <Sparkles size={18} /> Module 1: AI Animation ထုတ်ယူရန်
            </h2>
            {!hasGeminiKey && (
              <button className="btn btn-sm" onClick={onOpenSettings}>
                Gemini API Key ထည့်ရန်
              </button>
            )}
          </div>

          <div style={{ marginBottom: 10 }}>
            <label className="label">တရားတော်အလိုက် Prompt Preset ရွေးရန်</label>
            <select
              className="select"
              onChange={(e) => {
                const found = ANIMATION_PROMPTS.find((p) => p.id === e.target.value);
                if (found) setPrompt(found.prompt);
              }}
            >
              {ANIMATION_PROMPTS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div style={{ marginBottom: 10 }}>
            <label className="label">AI Animation Prompt (လိုသလို ပြင်ရေးနိုင်သည်)</label>
            <textarea
              className="textarea"
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
          </div>

          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <div className="row">
              <button
                className={`btn btn-sm ${genMode === 'video' ? 'btn-primary' : ''}`}
                onClick={() => setGenMode('video')}
              >
                <Film size={14} /> Veo 2 Video Loop
              </button>
              <button
                className={`btn btn-sm ${genMode === 'image' ? 'btn-primary' : ''}`}
                onClick={() => setGenMode('image')}
              >
                <ImageIcon size={14} /> Imagen 3 16:9 Art
              </button>
            </div>

            <button
              className="btn btn-primary"
              onClick={handleGenerate}
              disabled={generating || !prompt.trim()}
            >
              <Sparkles size={16} />
              {generating
                ? genMode === 'video'
                  ? 'Veo AI Video ထုတ်နေသည် (၁-၂ မိနစ်)...'
                  : 'Imagen AI ပုံထုတ်နေသည်...'
                : 'Gemini AI နဲ့ တိုက်ရိုက်ထုတ်မည်'}
            </button>
          </div>

          {error && (
            <div
              style={{
                background: 'rgba(248, 113, 113, 0.1)',
                border: '1px solid rgba(248, 113, 113, 0.35)',
                color: '#fca5a5',
                borderRadius: 8,
                padding: '10px 12px',
                fontSize: '0.82rem',
                display: 'flex',
                gap: 8,
                alignItems: 'flex-start',
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Upload from Muse AI / Kling / Local + Saved Library */}
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <h3 className="card-title" style={{ margin: 0 }}>
              <Upload size={17} /> Muse AI / Kling Animation Clip တင်ရန် &amp; Library
            </h3>
            <button className="btn btn-sm" onClick={fetchLibrary} title="Refresh">
              <RefreshCw size={13} />
            </button>
          </div>

          <label className="btn" style={{ cursor: 'pointer', width: '100%', marginBottom: 12 }}>
            <Upload size={16} />
            {uploading
              ? 'တင်နေသည်...'
              : 'Muse AI / Kling က ထုတ်ထားတဲ့ MP4 Loop (သို့) ပုံ ထည့်ရန်'}
            <input
              type="file"
              accept="video/*,image/*"
              hidden
              onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])}
            />
          </label>

          {library.length > 0 && (
            <div>
              <span className="label">သိမ်းထားပြီးသား Animation Library ({library.length})</span>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                  gap: 8,
                  maxHeight: 190,
                  overflowY: 'auto',
                }}
              >
                {library.map((item) => {
                  const selected = mediaInfo?.filename === item.filename;
                  return (
                    <button
                      key={item.filename}
                      onClick={() => setMediaInfo(item)}
                      style={{
                        border: `2px solid ${selected ? '#f5c26b' : '#332a24'}`,
                        borderRadius: 8,
                        overflow: 'hidden',
                        background: '#0f0d0c',
                        padding: 0,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      {item.mediaType === 'video' ? (
                        <video
                          src={item.url}
                          muted
                          style={{ width: '100%', height: 76, objectFit: 'cover', display: 'block' }}
                        />
                      ) : (
                        <img
                          src={item.url}
                          alt={item.filename}
                          style={{ width: '100%', height: 76, objectFit: 'cover', display: 'block' }}
                        />
                      )}
                      <div
                        style={{
                          padding: '4px 6px',
                          fontSize: '0.72rem',
                          color: selected ? '#f5c26b' : '#a89f96',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.mediaType === 'video' ? 'MP4' : 'IMG'} • {item.filename}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Clean Animation Review & Approval Gate */}
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h3 className="card-title" style={{ margin: 0 }}>
            Animation စစ်ဆေးရန် (စိတ်တိုင်းကျမှ နောက်တစ်ဆင့်သွားမည်)
          </h3>
          {approved && (
            <span className="badge">
              <CheckCircle2 size={13} /> Approved
            </span>
          )}
        </div>

        <div className="preview-stage">
          {mediaInfo?.url ? (
            mediaInfo.mediaType === 'video' ? (
              <video
                key={mediaInfo.url}
                src={mediaInfo.url}
                controls
                autoPlay
                loop
                muted
                playsInline
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <img
                src={mediaInfo.url}
                alt="Selected Animation"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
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
                color: '#a89f96',
                padding: 24,
                textAlign: 'center',
              }}
            >
              <Film size={36} style={{ color: '#f5c26b', marginBottom: 10, opacity: 0.7 }} />
              <div style={{ fontWeight: 600, color: '#f5f0ea' }}>Animation မရွေးရသေးပါ</div>
              <div style={{ fontSize: '0.82rem', marginTop: 4 }}>
                ဘယ်ဘက်မှာ Gemini AI နဲ့ ထုတ်ပါ (သို့) Muse AI က ရထားတဲ့ MP4 Loop ကို တင်ပါ။
              </div>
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
            {mediaInfo
              ? `ရွေးထားသည် — ${mediaInfo.originalName} (${mediaInfo.mediaType.toUpperCase()})`
              : 'Animation စိတ်တိုင်းကျ ရွေးချယ်ပြီးမှ Step 2 သွားပါ'}
          </span>
          <button
            className="btn btn-primary"
            disabled={!mediaInfo}
            onClick={onApproveAndNext}
          >
            Animation အတည်ပြုပြီး Step 2 သွားမည် <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
