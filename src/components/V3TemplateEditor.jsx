import React, { useState } from 'react';
import { Save, Plus, Trash2, Upload, CheckCircle2, Layers } from 'lucide-react';

export default function V3TemplateEditor({
  templates,
  activeTemplateId,
  onSelectTemplate,
  onSaveTemplate,
  onCreateTemplate,
  onDeleteTemplate,
}) {
  const active = templates.find((t) => t.id === activeTemplateId) || templates[0];
  const [draft, setDraft] = useState(active);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // Sync draft when switching templates
  React.useEffect(() => {
    if (active) setDraft(active);
  }, [active?.id]);

  if (!draft) return null;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveTemplate(draft.id, draft);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async () => {
    if (!newName.trim()) return;
    await onCreateTemplate({ ...draft, name: newName.trim() });
    setNewName('');
  };

  const uploadLogo = async (file) => {
    const form = new FormData();
    form.append('file', file);
    const resp = await fetch('/api/upload/media', { method: 'POST', body: form });
    const d = await resp.json();
    if (resp.ok) {
      setDraft({
        ...draft,
        watermark: { ...draft.watermark, enabled: true, logoFile: d.filename, logoName: d.originalName },
      });
    }
  };

  return (
    <div className="hub-page" style={{ padding: '14px 18px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: 16, alignItems: 'start' }}>
        {/* Left: Saved Templates List */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong style={{ fontSize: 14, color: 'var(--gold)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Layers size={15} /> Saved Dhamma Templates ({templates.length})
          </strong>

          {templates.map((t) => {
            const isSel = t.id === activeTemplateId;
            return (
              <div
                key={t.id}
                onClick={() => onSelectTemplate(t.id)}
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: `1px solid ${isSel ? 'var(--accent)' : 'var(--border)'}`,
                  background: isSel ? 'rgba(6, 182, 212, 0.1)' : 'var(--panel-2)',
                  cursor: 'pointer',
                }}
              >
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <strong style={{ fontSize: 12.5 }}>{t.name}</strong>
                  {isSel && <span className="pill ok">Active</span>}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                  {t.output?.width}×{t.output?.height} • Loop {t.animation?.crossfadeSec}s xfade • {t.audio?.normalizeLufs} LUFS •
                  Sub {t.subtitle?.fontSize}px
                </div>
                {templates.length > 1 && (
                  <button
                    className="btn btn-xs btn-danger"
                    style={{ marginTop: 8 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteTemplate(t.id);
                    }}
                  >
                    <Trash2 size={11} /> Delete
                  </button>
                )}
              </div>
            );
          })}

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
            <label className="label">Save Copy as New Template</label>
            <div className="row">
              <input
                className="input"
                style={{ flex: 1 }}
                placeholder="e.g. ပဋ္ဌာန်း 9x Template"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <button className="btn btn-primary btn-xs" onClick={handleCreate} disabled={!newName.trim()}>
                <Plus size={12} /> Save New
              </button>
            </div>
          </div>
        </div>

        {/* Right: Active Template Editor */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong style={{ fontSize: 14, color: 'var(--gold)' }}>Template Configuration</strong>
            <div className="row">
              {savedNotice && (
                <span className="pill ok">
                  <CheckCircle2 size={11} /> Saved
                </span>
              )}
              <button className="btn btn-primary btn-xs" onClick={handleSave} disabled={saving}>
                <Save size={13} /> {saving ? 'Saving...' : 'Save Template'}
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            {/* Loop & Fades */}
            <div className="asset-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong style={{ fontSize: 12.5 }}>1. Animation Loop &amp; Intro/Outro Fade</strong>
              <div>
                <label className="label">Template Name</label>
                <input
                  className="input"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </div>
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">Loop Crossfade (s)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={2}
                    className="input"
                    value={draft.animation?.crossfadeSec ?? 0.5}
                    onChange={(e) =>
                      setDraft({ ...draft, animation: { ...draft.animation, crossfadeSec: parseFloat(e.target.value) || 0 } })
                    }
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Fade In (s)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={3}
                    className="input"
                    value={draft.fade?.fadeInSec ?? 1}
                    onChange={(e) =>
                      setDraft({ ...draft, fade: { ...draft.fade, fadeInSec: parseFloat(e.target.value) || 0 } })
                    }
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Fade Out (s)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={3}
                    className="input"
                    value={draft.fade?.fadeOutSec ?? 1}
                    onChange={(e) =>
                      setDraft({ ...draft, fade: { ...draft.fade, fadeOutSec: parseFloat(e.target.value) || 0 } })
                    }
                  />
                </div>
              </div>
            </div>

            {/* Audio Loudness & Ambience */}
            <div className="asset-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong style={{ fontSize: 12.5 }}>2. Audio &amp; Output Standard</strong>
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">Loudness Target (LUFS)</label>
                  <input
                    type="number"
                    className="input"
                    value={draft.audio?.normalizeLufs ?? -16}
                    onChange={(e) =>
                      setDraft({ ...draft, audio: { ...draft.audio, normalizeLufs: Number(e.target.value) || -16 } })
                    }
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Animation Ambience</label>
                  <select
                    className="select"
                    value={draft.audio?.ambienceMode || 'mute'}
                    onChange={(e) =>
                      setDraft({ ...draft, audio: { ...draft.audio, ambienceMode: e.target.value } })
                    }
                  >
                    <option value="mute">Mute Animation Audio (MP3 Only)</option>
                    <option value="low">Keep Subtle (-32 dB)</option>
                  </select>
                </div>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                Output: <strong>1920×1080 • H.264 • AAC 160kbps • faststart</strong> (YouTube Upload Ready)
              </div>
            </div>

            {/* Logo / Subtle Watermark */}
            <div className="asset-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong style={{ fontSize: 12.5 }}>3. Subtle Logo / Watermark (Optional)</strong>
              <label className="row" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(draft.watermark?.enabled)}
                  onChange={(e) =>
                    setDraft({ ...draft, watermark: { ...draft.watermark, enabled: e.target.checked } })
                  }
                />
                Enable Subtle Corner Logo Watermark
              </label>
              <label className="btn btn-xs" style={{ cursor: 'pointer', width: '100%' }}>
                <Upload size={12} /> {draft.watermark?.logoName || 'Upload Channel Logo PNG'}
                <input type="file" accept="image/png,image/webp,image/*" hidden onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0])} />
              </label>
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">Corner</label>
                  <select
                    className="select"
                    value={draft.watermark?.position || 'top-right'}
                    onChange={(e) =>
                      setDraft({ ...draft, watermark: { ...draft.watermark, position: e.target.value } })
                    }
                  >
                    <option value="top-right">Top-Right</option>
                    <option value="top-left">Top-Left</option>
                    <option value="bottom-right">Bottom-Right</option>
                    <option value="bottom-left">Bottom-Left</option>
                  </select>
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Opacity ({Math.round((draft.watermark?.opacity ?? 0.45) * 100)}%)</label>
                  <input
                    type="range"
                    min={0.15}
                    max={0.85}
                    step={0.05}
                    value={draft.watermark?.opacity ?? 0.45}
                    onChange={(e) =>
                      setDraft({ ...draft, watermark: { ...draft.watermark, opacity: parseFloat(e.target.value) } })
                    }
                    style={{ width: '100%', accentColor: '#06b6d4' }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Size ({draft.watermark?.scaleWidth || 110}px)</label>
                  <input
                    type="range"
                    min={60}
                    max={200}
                    step={10}
                    value={draft.watermark?.scaleWidth || 110}
                    onChange={(e) =>
                      setDraft({ ...draft, watermark: { ...draft.watermark, scaleWidth: Number(e.target.value) } })
                    }
                    style={{ width: '100%', accentColor: '#06b6d4' }}
                  />
                </div>
              </div>
            </div>

            {/* Subtitle Defaults */}
            <div className="asset-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong style={{ fontSize: 12.5 }}>4. Default Subtitle Burn-in Settings</strong>
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">Font Size ({draft.subtitle?.fontSize || 58}px)</label>
                  <input
                    type="range"
                    min={54}
                    max={78}
                    value={draft.subtitle?.fontSize || 58}
                    onChange={(e) =>
                      setDraft({ ...draft, subtitle: { ...draft.subtitle, fontSize: Number(e.target.value) } })
                    }
                    style={{ width: '100%', accentColor: '#06b6d4' }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Max Chars/Line (~42)</label>
                  <input
                    type="number"
                    min={30}
                    max={52}
                    className="input"
                    value={draft.subtitle?.maxCharsPerLine || 42}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        subtitle: { ...draft.subtitle, maxCharsPerLine: Number(e.target.value) || 42 },
                      })
                    }
                  />
                </div>
              </div>
              <label className="row" style={{ cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={draft.subtitle?.boxEnabled !== false}
                  onChange={(e) =>
                    setDraft({ ...draft, subtitle: { ...draft.subtitle, boxEnabled: e.target.checked } })
                  }
                />
                Dark Translucent Box behind Burmese Subtitles
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
