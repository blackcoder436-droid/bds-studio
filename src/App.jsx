import React, { useCallback, useEffect, useState } from 'react';
import {
  Clapperboard,
  ListChecks,
  Film,
  Sliders,
  Image as ImageIcon,
  Layers,
  Youtube,
  Cpu,
  Plug,
  X,
} from 'lucide-react';
import V3ProductionQueue from './components/V3ProductionQueue';
import V3AnimationReview from './components/V3AnimationReview';
import V3UnifiedEditor from './components/V3UnifiedEditor';
import V3ThumbnailEditor from './components/V3ThumbnailEditor';
import V3PublishHub from './components/V3PublishHub';
import V3TemplateEditor from './components/V3TemplateEditor';

export default function App() {
  const [view, setView] = useState('queue'); // queue | anim | editor | thumbnail | templates
  const [mcpOpen, setMcpOpen] = useState(false);

  const [health, setHealth] = useState({ ok: true, version: '3.0.0', ffmpeg: true, whisperConfigured: false });
  const [library, setLibrary] = useState({ animations: [], images: [], audios: [], videos: [], thumbnails: [] });
  const [episodes, setEpisodes] = useState([]);
  const [activeEpisodeId, setActiveEpisodeId] = useState('');
  const [templates, setTemplates] = useState([]);
  const [activeTemplateId, setActiveTemplateId] = useState('');
  const [productionStandard, setProductionStandard] = useState(null);

  const refreshAll = useCallback(async () => {
    try {
      const [hR, lR, eR, tR, sR] = await Promise.all([
        fetch('/api/health').then((r) => r.json()),
        fetch('/api/library').then((r) => r.json()),
        fetch('/api/episodes').then((r) => r.json()),
        fetch('/api/templates').then((r) => r.json()),
        fetch('/api/production-standard').then((r) => r.json()),
      ]);
      setHealth(hR);
      if (lR.animations) setLibrary(lR);
      if (Array.isArray(eR.episodes)) {
        setEpisodes(eR.episodes);
        setActiveEpisodeId((cur) => cur || eR.episodes[0]?.id || '');
      }
      if (Array.isArray(tR.templates) && tR.templates.length) {
        setTemplates(tR.templates);
        setActiveTemplateId((cur) => cur || tR.templates[0].id);
      }
      if (sR?.production_standard) {
        setProductionStandard(sR.production_standard);
      }
    } catch {}
  }, []);

  const handleSaveProductionStandard = async ({ version, standard_text }) => {
    const resp = await fetch('/api/production-standard', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version, standard_text, updated_by: 'user' }),
    });
    const d = await resp.json();
    if (resp.ok && d.production_standard) {
      setProductionStandard(d.production_standard);
    }
    return d;
  };

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const activeEpisode = episodes.find((e) => e.id === activeEpisodeId) || episodes[0] || null;

  const handleCreateEpisode = async (payload) => {
    const resp = await fetch('/api/episodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      const d = await resp.json();
      setEpisodes((prev) => [...prev, d.episode]);
      setActiveEpisodeId(d.episode.id);
    }
  };

  const handleUpdateEpisode = async (id, patch) => {
    // Optimistic update for snappy UI
    setEpisodes((prev) =>
      prev.map((ep) =>
        ep.id === id
          ? {
              ...ep,
              ...patch,
              animation: patch.animation ? { ...ep.animation, ...patch.animation } : ep.animation,
              audio: patch.audio ? { ...ep.audio, ...patch.audio } : ep.audio,
              subtitles: patch.subtitles ? { ...ep.subtitles, ...patch.subtitles } : ep.subtitles,
              thumbnail: patch.thumbnail ? { ...ep.thumbnail, ...patch.thumbnail } : ep.thumbnail,
              export: patch.export ? { ...ep.export, ...patch.export } : ep.export,
            }
          : ep
      )
    );
    await fetch(`/api/episodes/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => {});
  };

  const handleDeleteEpisode = async (id) => {
    await fetch(`/api/episodes/${id}`, { method: 'DELETE' });
    setEpisodes((prev) => {
      const next = prev.filter((e) => e.id !== id);
      if (activeEpisodeId === id) setActiveEpisodeId(next[0]?.id || '');
      return next;
    });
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
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark" style={{ background: 'linear-gradient(135deg, #d97706, #f5c26b)', color: '#181004' }}>
            <Clapperboard size={16} />
          </div>
          <span className="brand-name" style={{ color: 'var(--gold)' }}>
            ကြာရိပ်ဓမ္မ Studio
          </span>
          <span className="pill">ADMIN V3</span>
        </div>

        <nav className="row" style={{ gap: 4 }}>
          {[
            { id: 'queue', label: `Production Queue (${episodes.length})`, icon: ListChecks },
            { id: 'anim', label: '1. Animation Review', icon: Film },
            { id: 'editor', label: '2. 3-in-1 Editor', icon: Sliders },
            { id: 'thumbnail', label: '3. Thumbnail', icon: ImageIcon },
            { id: 'publish', label: '4. Publish (YouTube)', icon: Youtube },
            { id: 'templates', label: 'Templates', icon: Layers },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                className={`btn btn-xs ${view === t.id ? 'btn-primary' : ''}`}
                style={{ padding: '6px 11px', fontSize: 12 }}
                onClick={() => setView(t.id)}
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

      {view === 'queue' && (
        <V3ProductionQueue
          episodes={episodes}
          productionStandard={productionStandard}
          onSaveProductionStandard={handleSaveProductionStandard}
          onRefresh={refreshAll}
          onCreateEpisode={handleCreateEpisode}
          onUpdateEpisode={handleUpdateEpisode}
          onDeleteEpisode={handleDeleteEpisode}
          onOpenAnimationReview={(ep) => {
            setActiveEpisodeId(ep.id);
            setView('anim');
          }}
          onOpenUnifiedEditor={(ep) => {
            setActiveEpisodeId(ep.id);
            setView('editor');
          }}
          onOpenThumbnail={(ep) => {
            setActiveEpisodeId(ep.id);
            setView('thumbnail');
          }}
        />
      )}

      {view === 'anim' && activeEpisode && (
        <V3AnimationReview
          episode={activeEpisode}
          productionStandard={productionStandard}
          library={library}
          onRefresh={refreshAll}
          onUpdateEpisode={handleUpdateEpisode}
          onBackToQueue={() => setView('queue')}
          onApproveAndOpenEditor={() => setView('editor')}
        />
      )}

      {view === 'editor' && activeEpisode && (
        <V3UnifiedEditor
          episode={activeEpisode}
          library={library}
          templates={templates}
          onRefresh={refreshAll}
          onUpdateEpisode={handleUpdateEpisode}
          onBackToQueue={() => setView('queue')}
          onOpenThumbnail={() => setView('thumbnail')}
          onOpenPublish={() => setView('publish')}
        />
      )}

      {view === 'thumbnail' && activeEpisode && (
        <V3ThumbnailEditor
          episodeId={activeEpisode.id}
          mediaInfo={
            activeEpisode.animation?.file
              ? { filename: activeEpisode.animation.file, url: activeEpisode.animation.url, mediaType: 'video' }
              : null
          }
          library={library}
          onRefreshLibrary={refreshAll}
          onSavedToEpisode={(ep) => {
            if (ep) setEpisodes((prev) => prev.map((x) => (x.id === ep.id ? ep : x)));
          }}
          onOpenPublish={() => setView('publish')}
          burmeseTitle={activeEpisode.burmeseTitle}
          setBurmeseTitle={(v) => handleUpdateEpisode(activeEpisode.id, { burmeseTitle: v })}
          englishSubtitle={activeEpisode.englishSubtitle}
          setEnglishSubtitle={(v) => handleUpdateEpisode(activeEpisode.id, { englishSubtitle: v })}
          sayadawName={activeEpisode.sayadawName}
          setSayadawName={(v) => handleUpdateEpisode(activeEpisode.id, { sayadawName: v })}
        />
      )}

      {view === 'publish' && activeEpisode && (
        <V3PublishHub
          episode={activeEpisode}
          onUpdateEpisode={handleUpdateEpisode}
          onOpenEditor={() => setView('editor')}
          onOpenThumbnail={() => setView('thumbnail')}
          onRefresh={refreshAll}
        />
      )}

      {view === 'templates' && (
        <V3TemplateEditor
          templates={templates}
          activeTemplateId={activeTemplateId}
          onSelectTemplate={setActiveTemplateId}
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
          <div className="card" style={{ width: '100%', maxWidth: 490 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <strong>ကြာရိပ်ဓမ္မ Studio V3 — Muse AI MCP Connector</strong>
              <button className="btn btn-xs" onClick={() => setMcpOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <label className="label">Streamable HTTP MCP URL</label>
            <input className="input" readOnly value={`${window.location.origin}/mcp`} style={{ marginBottom: 10 }} />
            <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
              • Queue Tools: <code>list_episodes</code>, <code>create_episode</code>, <code>update_episode</code>
              <br />• Media &amp; Production: <code>upload_animation</code>, <code>upload_audio</code>,{' '}
              <code>transcribe_audio</code> (async), <code>compose_video</code>, <code>make_thumbnail</code>,{' '}
              <code>download_result</code>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
