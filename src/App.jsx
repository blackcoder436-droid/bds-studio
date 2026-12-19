import React, { useCallback, useEffect, useState } from 'react';
import {
  Clapperboard,
  Sparkles,
  Image as ImageIcon,
  Plug,
  X,
  Cpu,
} from 'lucide-react';
import { SUTTA_PRESETS } from './data/suttas';
import ProStudioEditor from './components/ProStudioEditor';
import MuseAiHub from './components/MuseAiHub';
import ProThumbnailAndExport from './components/ProThumbnailAndExport';

function buildInitialSubtitles(preset, totalDur = 130) {
  const step = Math.max(3, (totalDur - 2) / Math.max(1, preset.verses.length));
  return preset.verses.map((v, i) => ({
    id: `${preset.id}-${i}`,
    pali: v.pali,
    en: v.en,
    start: Number((1 + i * step).toFixed(2)),
    end: Number((1 + (i + 1) * step - 0.1).toFixed(2)),
  }));
}

export default function App() {
  const [workspace, setWorkspace] = useState('editor'); // 'editor' | 'muse' | 'thumbnail'
  const [connectorsOpen, setConnectorsOpen] = useState(false);

  const [health, setHealth] = useState({ ok: true, ffmpeg: true, whisperConfigured: false });
  const [library, setLibrary] = useState({ animations: [], images: [], audios: [], videos: [], thumbnails: [] });
  const [jobs, setJobs] = useState([]);

  const [mediaInfo, setMediaInfo] = useState(null);
  const [audioInfo, setAudioInfo] = useState(null);

  const [selectedPresetId, setSelectedPresetId] = useState(SUTTA_PRESETS[0].id);
  const [titleMy, setTitleMy] = useState(SUTTA_PRESETS[0].titleMy);
  const [titleEn, setTitleEn] = useState(SUTTA_PRESETS[0].titleEn);
  const [sayadaw, setSayadaw] = useState(SUTTA_PRESETS[0].defaultSayadaw);
  const [subtitles, setSubtitles] = useState(() => buildInitialSubtitles(SUTTA_PRESETS[0]));

  const [stylePreset, setStylePreset] = useState('sacred-box');
  const [fontSize, setFontSize] = useState(54);
  const [rounds, setRounds] = useState(9);
  const [resolution, setResolution] = useState('1080p');
  const [renderedResult, setRenderedResult] = useState(null);

  const refreshAll = useCallback(async () => {
    try {
      const [hR, lR, jR] = await Promise.all([
        fetch('/api/health').then((r) => r.json()),
        fetch('/api/library').then((r) => r.json()),
        fetch('/api/jobs').then((r) => r.json()),
      ]);
      setHealth(hR);
      if (lR.animations) {
        setLibrary(lR);
        // Auto-select latest animation & audio on first load so studio is immediately alive
        setMediaInfo((prev) => prev || lR.animations[0] || lR.images[0] || null);
        setAudioInfo((prev) => prev || lR.audios[0] || null);
      }
      if (Array.isArray(jR.jobs)) setJobs(jR.jobs);
    } catch {}
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleLoadPreset = (presetId) => {
    const preset = SUTTA_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setTitleMy(preset.titleMy);
    setTitleEn(preset.titleEn);
    setSayadaw(preset.defaultSayadaw);
    setSubtitles(buildInitialSubtitles(preset, audioInfo?.duration || 130));
  };

  const handleUploadMedia = async (file) => {
    const form = new FormData();
    form.append('file', file);
    const resp = await fetch('/api/upload/media', { method: 'POST', body: form });
    const data = await resp.json();
    if (resp.ok) {
      setMediaInfo(data);
      refreshAll();
    }
  };

  const handleUploadAudio = async (file) => {
    const form = new FormData();
    form.append('file', file);
    const resp = await fetch('/api/upload/audio', { method: 'POST', body: form });
    const data = await resp.json();
    if (resp.ok) {
      setAudioInfo(data);
      refreshAll();
    }
  };

  return (
    <div className="studio-root">
      {/* ===== SLIM PRO TOP STUDIO BAR ===== */}
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark">
            <Clapperboard size={16} />
          </div>
          <span className="brand-name">ကြာရိပ်ဓမ္မ Studio</span>
          <span className="brand-ver">PRO V2</span>
        </div>

        <nav className="workspace-switcher">
          <button
            className={`ws-btn ${workspace === 'editor' ? 'active' : ''}`}
            onClick={() => setWorkspace('editor')}
          >
            <Clapperboard size={14} /> Studio Editor
          </button>
          <button
            className={`ws-btn ${workspace === 'muse' ? 'active' : ''}`}
            onClick={() => setWorkspace('muse')}
          >
            <Sparkles size={14} /> Muse AI Hub (MCP)
          </button>
          <button
            className={`ws-btn ${workspace === 'thumbnail' ? 'active' : ''}`}
            onClick={() => setWorkspace('thumbnail')}
          >
            <ImageIcon size={14} /> Thumbnail &amp; YouTube Pack
          </button>
        </nav>

        <div className="status-pills">
          <span className="pill ok">
            <span className="pill-dot" /> MCP
          </span>
          <span className={`pill ${health.whisperConfigured ? 'ok' : ''}`}>
            <Cpu size={11} /> Whisper
          </span>
          <button className="btn btn-xs" onClick={() => setConnectorsOpen(true)}>
            <Plug size={12} /> Connectors
          </button>
        </div>
      </header>

      {/* ===== WORKSPACE BODY (100% CONTAINER-FLUID) ===== */}
      {workspace === 'editor' && (
        <ProStudioEditor
          library={library}
          onRefreshLibrary={refreshAll}
          mediaInfo={mediaInfo}
          setMediaInfo={setMediaInfo}
          audioInfo={audioInfo}
          setAudioInfo={setAudioInfo}
          onUploadMedia={handleUploadMedia}
          onUploadAudio={handleUploadAudio}
          subtitles={subtitles}
          setSubtitles={setSubtitles}
          selectedPresetId={selectedPresetId}
          onLoadPreset={handleLoadPreset}
          stylePreset={stylePreset}
          setStylePreset={setStylePreset}
          fontSize={fontSize}
          setFontSize={setFontSize}
          rounds={rounds}
          setRounds={setRounds}
          resolution={resolution}
          setResolution={setResolution}
          titleEn={titleEn}
          renderedResult={renderedResult}
          setRenderedResult={setRenderedResult}
          whisperReady={health.whisperConfigured}
        />
      )}

      {workspace === 'muse' && (
        <MuseAiHub
          library={library}
          jobs={jobs}
          health={health}
          onRefreshAll={refreshAll}
          onSelectAnimationAndEdit={(item) => {
            setMediaInfo(item);
            setWorkspace('editor');
          }}
        />
      )}

      {workspace === 'thumbnail' && (
        <ProThumbnailAndExport
          mediaInfo={mediaInfo}
          library={library}
          titleMy={titleMy}
          setTitleMy={setTitleMy}
          titleEn={titleEn}
          setTitleEn={setTitleEn}
          sayadaw={sayadaw}
          setSayadaw={setSayadaw}
          rounds={rounds}
        />
      )}

      {/* Unified Connectors & Engine Status Modal */}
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
          <div className="panel-card" style={{ width: '100%', maxWidth: 480 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <h3 className="section-title" style={{ margin: 0 }}>
                <Plug size={15} /> Studio Engines &amp; MCP Connector
              </h3>
              <button className="btn btn-xs" onClick={() => setConnectorsOpen(false)}>
                <X size={14} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5 }}>
              <div>
                <label className="label">Meta Muse AI MCP Endpoint (Streamable HTTP)</label>
                <input className="input" readOnly value={`${window.location.origin}/mcp`} />
              </div>
              <div className="panel-card" style={{ background: 'var(--panel-2)', padding: 10 }}>
                <div style={{ marginBottom: 4 }}>
                  <strong>1. Animation Engine:</strong> Meta Muse AI (via MCP <code>upload_animation</code>)
                </div>
                <div style={{ marginBottom: 4 }}>
                  <strong>2. Speech Alignment:</strong> Local <code>faster-whisper</code> CPU int8 ({health.whisperConfigured ? 'Ready' : 'Not installed'}) — 0 API cost
                </div>
                <div>
                  <strong>3. Video Composer:</strong> FFmpeg + HarfBuzz Burmese ASS (1080p H.264 / -16 LUFS)
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
