import React, { useState } from 'react';
import { Plus, FolderOpen, Trash2, Film, ArrowRight } from 'lucide-react';

const ASPECT_PRESETS = [
  { id: '16:9', label: '16:9 YouTube', desc: '1920 × 1080', width: 1920, height: 1080 },
  { id: '9:16', label: '9:16 Shorts / TikTok', desc: '1080 × 1920', width: 1080, height: 1920 },
  { id: '1:1', label: '1:1 Square', desc: '1080 × 1080', width: 1080, height: 1080 },
  { id: '4:5', label: '4:5 Portrait', desc: '1080 × 1350', width: 1080, height: 1350 },
  { id: 'custom', label: 'Custom Size', desc: 'စိတ်ကြိုက် W × H', width: 1920, height: 1080 },
];

export default function ProjectHub({ projects, onCreateProject, onOpenProject, onDeleteProject }) {
  const [name, setName] = useState('');
  const [aspectId, setAspectId] = useState('16:9');
  const [customW, setCustomW] = useState(1920);
  const [customH, setCustomH] = useState(1080);
  const [fps, setFps] = useState(30);
  const [creating, setCreating] = useState(false);

  const selectedPreset = ASPECT_PRESETS.find((a) => a.id === aspectId) || ASPECT_PRESETS[0];

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      const width = aspectId === 'custom' ? Number(customW) || 1920 : selectedPreset.width;
      const height = aspectId === 'custom' ? Number(customH) || 1080 : selectedPreset.height;
      await onCreateProject({
        name: name.trim() || `Project ${projects.length + 1}`,
        width,
        height,
        fps,
        aspectLabel: aspectId === 'custom' ? `${width}x${height}` : selectedPreset.id,
      });
      setName('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="hub-page">
      <div className="hub-grid">
        {/* Left: Create New Project */}
        <form className="card" onSubmit={handleCreate}>
          <h2 style={{ margin: '0 0 12px', fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Plus size={18} color="#22d3ee" /> New Video Project
          </h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="label">Project Name</label>
              <input
                className="input"
                placeholder="e.g. Metta Sutta 9x, Product Promo, Daily Vlog..."
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div>
              <label className="label">Video Size &amp; Aspect Ratio</label>
              <div className="aspect-grid">
                {ASPECT_PRESETS.map((a) => (
                  <button
                    type="button"
                    key={a.id}
                    className={`aspect-card ${aspectId === a.id ? 'active' : ''}`}
                    onClick={() => {
                      setAspectId(a.id);
                      if (a.id !== 'custom') {
                        setCustomW(a.width);
                        setCustomH(a.height);
                      }
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: 12.5 }}>{a.label}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>{a.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {aspectId === 'custom' && (
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">Width (px)</label>
                  <input
                    type="number"
                    className="input"
                    min={320}
                    max={3840}
                    value={customW}
                    onChange={(e) => setCustomW(e.target.value)}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Height (px)</label>
                  <input
                    type="number"
                    className="input"
                    min={320}
                    max={3840}
                    value={customH}
                    onChange={(e) => setCustomH(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="label">Frame Rate (FPS)</label>
              <select className="select" value={fps} onChange={(e) => setFps(Number(e.target.value))}>
                <option value={24}>24 fps (Cinema)</option>
                <option value={30}>30 fps (Standard YouTube / Social)</option>
                <option value={60}>60 fps (Ultra Smooth)</option>
              </select>
            </div>

            <button type="submit" className="btn btn-primary" style={{ padding: '10px 14px' }} disabled={creating}>
              <Plus size={15} /> {creating ? 'Creating...' : 'Create & Open Editor'}
            </button>
          </div>
        </form>

        {/* Right: Saved Projects */}
        <div className="card">
          <h2 style={{ margin: '0 0 12px', fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}>
            <FolderOpen size={17} color="#22d3ee" /> Saved Projects ({projects.length})
          </h2>

          {projects.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--muted)' }}>
              <Film size={36} style={{ opacity: 0.4, marginBottom: 8 }} />
              <div>Project မရှိသေးပါ။ ဘယ်ဘက်မှ Project အသစ်တစ်ခု ဖွင့်ပြီး စတင်တည်းဖြတ်ပါ။</div>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
                gap: 12,
              }}
            >
              {projects.map((p) => (
                <div
                  key={p.id}
                  style={{
                    background: 'var(--panel-2)',
                    border: '1px solid var(--border)',
                    borderRadius: 9,
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 4 }}>{p.name}</div>
                    <div className="row" style={{ gap: 6 }}>
                      <span className="pill">{p.aspectLabel || `${p.width}x${p.height}`}</span>
                      <span className="pill">{p.width}×{p.height}</span>
                      <span className="pill">{p.fps}fps</span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 8 }}>
                      V1: {p.tracks?.video?.length || 0} • Audio: {p.tracks?.audio?.length || 0} • Text:{' '}
                      {p.tracks?.text?.length || 0}
                    </div>
                  </div>

                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <button className="btn btn-primary btn-xs" onClick={() => onOpenProject(p)}>
                      Open Editor <ArrowRight size={12} />
                    </button>
                    <button
                      className="btn btn-xs btn-danger"
                      onClick={() => onDeleteProject(p.id)}
                      title="Delete project"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
