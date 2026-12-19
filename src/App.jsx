import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clapperboard,
  FolderOpen,
  Download,
  Plug,
  Cpu,
  X,
} from 'lucide-react';
import ProjectHub from './components/ProjectHub';
import CapCutEditor from './components/CapCutEditor';

export default function App() {
  const [projects, setProjects] = useState([]);
  const [activeProject, setActiveProject] = useState(null);
  const [library, setLibrary] = useState({ animations: [], images: [], audios: [], videos: [], thumbnails: [] });
  const [health, setHealth] = useState({ ok: true, ffmpeg: true, whisperConfigured: false });
  const [connectorsOpen, setConnectorsOpen] = useState(false);

  const [exportJob, setExportJob] = useState(null);
  const [exporting, setExporting] = useState(false);
  const saveTimerRef = useRef(null);

  const refreshAll = useCallback(async () => {
    try {
      const [hR, pR, lR] = await Promise.all([
        fetch('/api/health').then((r) => r.json()),
        fetch('/api/projects').then((r) => r.json()),
        fetch('/api/library').then((r) => r.json()),
      ]);
      setHealth(hR);
      if (Array.isArray(pR.projects)) {
        setProjects(pR.projects);
        setActiveProject((cur) => (cur ? pR.projects.find((p) => p.id === cur.id) || cur : null));
      }
      if (lR.animations) setLibrary(lR);
    } catch {}
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleCreateProject = async (payload) => {
    const resp = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    if (resp.ok && data.project) {
      setProjects((prev) => [data.project, ...prev]);
      setActiveProject(data.project);
      setExportJob(null);
    }
  };

  const handleDeleteProject = async (id) => {
    await fetch(`/api/projects/${id}`, { method: 'DELETE' });
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (activeProject?.id === id) setActiveProject(null);
  };

  const handleUpdateProject = useCallback((patch) => {
    setActiveProject((cur) => {
      if (!cur) return cur;
      const next = {
        ...cur,
        ...patch,
        tracks: patch.tracks ? { ...cur.tracks, ...patch.tracks } : cur.tracks,
        exportSettings: patch.exportSettings
          ? { ...cur.exportSettings, ...patch.exportSettings }
          : cur.exportSettings,
      };
      // Debounced auto-save to server disk
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        fetch(`/api/projects/${next.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: next.name,
            width: next.width,
            height: next.height,
            fps: next.fps,
            tracks: next.tracks,
            exportSettings: next.exportSettings,
          }),
        }).catch(() => {});
      }, 300);
      return next;
    });
  }, []);

  const handleExportProject = async () => {
    if (!activeProject) return;
    // Flush latest state before render
    await fetch(`/api/projects/${activeProject.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(activeProject),
    });

    setExporting(true);
    setExportJob({ status: 'processing', stage: 'Starting multi-track export...', progress: 5 });
    try {
      const resp = await fetch(`/api/projects/${activeProject.id}/render`, { method: 'POST' });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Export failed');

      const poll = setInterval(async () => {
        const jr = await fetch(`/api/jobs/${data.jobId}`);
        const jd = await jr.json();
        setExportJob(jd);
        if (jd.status === 'done' || jd.status === 'error') {
          clearInterval(poll);
          setExporting(false);
          refreshAll();
        }
      }, 900);
    } catch (err) {
      setExportJob({ status: 'error', error: err.message, progress: 0 });
      setExporting(false);
    }
  };

  return (
    <div className="studio-root">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark">
            <Clapperboard size={16} />
          </div>
          <span className="brand-name">BDS Video Studio</span>
          {activeProject && (
            <>
              <button className="btn btn-xs" onClick={() => setActiveProject(null)}>
                <FolderOpen size={12} /> Projects
              </button>
              <span className="project-badge">
                {activeProject.name} • {activeProject.width}×{activeProject.height}
              </span>
            </>
          )}
        </div>

        <div className="row">
          <span className="pill ok">
            <span className="pill-dot" /> MCP Live
          </span>
          <span className={`pill ${health.whisperConfigured ? 'ok' : ''}`}>
            <Cpu size={11} /> Whisper
          </span>
          <button className="btn btn-xs" onClick={() => setConnectorsOpen(true)}>
            <Plug size={12} /> MCP / AI
          </button>
          {activeProject && (
            <button
              className="btn btn-primary btn-xs"
              disabled={exporting || (activeProject.tracks?.video?.length || 0) === 0}
              onClick={handleExportProject}
            >
              <Download size={12} /> {exporting ? 'Exporting...' : 'Export MP4'}
            </button>
          )}
        </div>
      </header>

      {!activeProject ? (
        <ProjectHub
          projects={projects}
          onCreateProject={handleCreateProject}
          onOpenProject={(p) => {
            setActiveProject(p);
            setExportJob(null);
          }}
          onDeleteProject={handleDeleteProject}
        />
      ) : (
        <CapCutEditor
          project={activeProject}
          onUpdateProject={handleUpdateProject}
          library={library}
          onRefreshAll={refreshAll}
          whisperReady={health.whisperConfigured}
          exportJob={exportJob}
          exporting={exporting}
          onExportProject={handleExportProject}
        />
      )}

      {connectorsOpen && (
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
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <strong style={{ fontSize: 14 }}>Zero-API Web Chat &amp; MCP Connector</strong>
              <button className="btn btn-xs" onClick={() => setConnectorsOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <label className="label">Streamable HTTP MCP Endpoint (Meta Muse AI / Claude / ChatGPT)</label>
            <input className="input" readOnly value={`${window.location.origin}/mcp`} style={{ marginBottom: 12 }} />
            <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
              • API Key လုံးဝမလိုပါ — Muse AI Web Chat ကနေ Video/Image/Audio ထုတ်ပြီး MCP
              (<code>create_project</code>, <code>upload_animation</code>, <code>add_media_to_project</code>)
              နဲ့ ဒီ Editor Timeline ထဲ တိုက်ရိုက်ပို့နိုင်ပါတယ်။<br />
              • Auto-Captions အတွက် Local <code>faster-whisper</code> (0 API cost) တပ်ဆင်ထားပါတယ်။
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
