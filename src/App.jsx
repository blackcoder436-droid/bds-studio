import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Music,
  Film,
  Stamp,
  Settings,
  CheckCircle2,
  X,
  KeyRound,
} from 'lucide-react';
import { SUTTA_PRESETS } from './data/suttas';
import Module1Animation from './components/Module1Animation';
import Module2AudioTranscript from './components/Module2AudioTranscript';
import Module3Composer from './components/Module3Composer';
import Module4Branding from './components/Module4Branding';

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
  const [step, setStep] = useState(1);

  // Approval gates
  const [animApproved, setAnimApproved] = useState(false);
  const [audioApproved, setAudioApproved] = useState(false);
  const [videoApproved, setVideoApproved] = useState(false);

  // Module 1: Animation
  const [mediaInfo, setMediaInfo] = useState(null);

  // Module 2: Audio & Transcript
  const [selectedPresetId, setSelectedPresetId] = useState(SUTTA_PRESETS[0].id);
  const [titleMy, setTitleMy] = useState(SUTTA_PRESETS[0].titleMy);
  const [titleEn, setTitleEn] = useState(SUTTA_PRESETS[0].titleEn);
  const [sayadaw, setSayadaw] = useState(SUTTA_PRESETS[0].defaultSayadaw);
  const [subtitles, setSubtitles] = useState(() => buildInitialSubtitles(SUTTA_PRESETS[0]));
  const [audioInfo, setAudioInfo] = useState(null);
  const [uploadingAudio, setUploadingAudio] = useState(false);

  const audioRef = useRef(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Module 3: Composer
  const [stylePreset, setStylePreset] = useState('golden-glow');
  const [rounds, setRounds] = useState(9);
  const [kenBurns, setKenBurns] = useState(true);
  const [renderedResult, setRenderedResult] = useState(null);

  // Gemini API Key Settings
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [maskedKey, setMaskedKey] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((d) => {
        setHasGeminiKey(Boolean(d.hasGeminiKey));
        setMaskedKey(d.maskedKey || '');
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => setCurrentTime(audio.currentTime);
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onPause);
    return () => {
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onPause);
    };
  }, [audioInfo]);

  const handleSaveKey = async () => {
    setSavingKey(true);
    try {
      const resp = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geminiApiKey: apiKeyInput }),
      });
      const d = await resp.json();
      setHasGeminiKey(Boolean(d.hasGeminiKey));
      setMaskedKey(d.maskedKey || '');
      setApiKeyInput('');
      setSettingsOpen(false);
    } finally {
      setSavingKey(false);
    }
  };

  const handleLoadPreset = (presetId) => {
    const preset = SUTTA_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setTitleMy(preset.titleMy);
    setTitleEn(preset.titleEn);
    setSayadaw(preset.defaultSayadaw);
    setSubtitles(buildInitialSubtitles(preset, audioInfo?.duration || 130));
  };

  const handleUploadAudio = async (file) => {
    setUploadingAudio(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const resp = await fetch('/api/upload/audio', { method: 'POST', body: form });
      const data = await resp.json();
      if (resp.ok) {
        setAudioInfo(data);
        if (data.duration > 5) {
          const count = subtitles.length || 1;
          const step = (data.duration - 2) / count;
          setSubtitles((prev) =>
            prev.map((s, idx) => ({
              ...s,
              start: Number((1 + idx * step).toFixed(2)),
              end: Number((1 + (idx + 1) * step - 0.1).toFixed(2)),
            }))
          );
        }
      }
    } finally {
      setUploadingAudio(false);
    }
  };

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (audioRef.current.paused) audioRef.current.play().catch(() => {});
    else audioRef.current.pause();
  };

  const seekTo = (sec) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = Math.max(0, sec);
    audioRef.current.play().catch(() => {});
  };

  const steps = [
    { id: 1, label: '၁။ Animation', icon: Sparkles, done: animApproved },
    { id: 2, label: '၂။ MP3 & Transcript', icon: Music, done: audioApproved },
    { id: 3, label: '၃။ Video Compose', icon: Film, done: videoApproved },
    { id: 4, label: '၄။ Logo & Thumbnail', icon: Stamp, done: false },
  ];

  return (
    <div className="app-shell">
      {audioInfo?.url && <audio ref={audioRef} src={audioInfo.url} preload="auto" />}

      <header className="header-bar">
        <div className="brand">
          <div className="brand-icon">
            <Sparkles size={22} />
          </div>
          <div>
            <h1>ကြာရိပ်ဓမ္မ Studio</h1>
            <p>Modular 4-Step Dhamma Video Production Pipeline</p>
          </div>
        </div>

        <div className="row">
          <nav className="nav-tabs">
            {steps.map((s) => {
              const Icon = s.icon;
              return (
                <button
                  key={s.id}
                  className={`tab-btn ${step === s.id ? 'active' : ''}`}
                  onClick={() => setStep(s.id)}
                >
                  {s.done ? <CheckCircle2 size={15} color="#4ade80" /> : <Icon size={15} />}
                  {s.label}
                </button>
              );
            })}
          </nav>

          <button className="btn btn-sm" onClick={() => setSettingsOpen(true)}>
            <Settings size={15} />
            {hasGeminiKey ? 'AI Connected' : 'AI Settings'}
          </button>
        </div>
      </header>

      {step === 1 && (
        <Module1Animation
          mediaInfo={mediaInfo}
          setMediaInfo={(m) => {
            setMediaInfo(m);
            setAnimApproved(false);
          }}
          approved={animApproved}
          onApproveAndNext={() => {
            setAnimApproved(true);
            setStep(2);
          }}
          hasGeminiKey={hasGeminiKey}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {step === 2 && (
        <Module2AudioTranscript
          mediaInfo={mediaInfo}
          audioInfo={audioInfo}
          onUploadAudio={handleUploadAudio}
          uploadingAudio={uploadingAudio}
          subtitles={subtitles}
          setSubtitles={setSubtitles}
          audioRef={audioRef}
          currentTime={currentTime}
          isPlaying={isPlaying}
          onTogglePlay={togglePlay}
          onSeek={seekTo}
          onLoadPreset={handleLoadPreset}
          selectedPresetId={selectedPresetId}
          titleMy={titleMy}
          hasGeminiKey={hasGeminiKey}
          onOpenSettings={() => setSettingsOpen(true)}
          approved={audioApproved}
          onApproveAndNext={() => {
            setAudioApproved(true);
            setStep(3);
          }}
        />
      )}

      {step === 3 && (
        <Module3Composer
          mediaInfo={mediaInfo}
          audioInfo={audioInfo}
          subtitles={subtitles}
          stylePreset={stylePreset}
          setStylePreset={setStylePreset}
          rounds={rounds}
          setRounds={setRounds}
          kenBurns={kenBurns}
          setKenBurns={setKenBurns}
          titleEn={titleEn}
          renderedResult={renderedResult}
          setRenderedResult={setRenderedResult}
          onApproveAndNext={() => {
            setVideoApproved(true);
            setStep(4);
          }}
        />
      )}

      {step === 4 && (
        <Module4Branding
          mediaInfo={mediaInfo}
          renderedResult={renderedResult}
          titleMy={titleMy}
          setTitleMy={setTitleMy}
          titleEn={titleEn}
          setTitleEn={setTitleEn}
          sayadaw={sayadaw}
          setSayadaw={setSayadaw}
          rounds={rounds}
        />
      )}

      {/* Gemini API Key Settings Modal */}
      {settingsOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
            padding: 16,
          }}
        >
          <div className="card" style={{ width: '100%', maxWidth: 480 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <h3 className="card-title" style={{ margin: 0 }}>
                <KeyRound size={17} /> Gemini AI Settings (Burmese Digital Store ပုံစံ)
              </h3>
              <button className="btn btn-sm" onClick={() => setSettingsOpen(false)}>
                <X size={15} />
              </button>
            </div>

            <p style={{ fontSize: '0.84rem', color: '#a89f96', marginTop: 0 }}>
              Google AI Studio က <code>GEMINI_API_KEY</code> ထည့်ထားရင် App ထဲကနေ တိုက်ရိုက်{' '}
              <strong>AI Animation (Veo 2 / Imagen 3)</strong> နဲ့{' '}
              <strong>AI Audio Transcribe &amp; Auto-Sync (Gemini 2.5 Flash)</strong> ကို ခေါ်သုံးနိုင်ပါမည်။
            </p>

            {hasGeminiKey && (
              <div className="badge" style={{ marginBottom: 12 }}>
                <CheckCircle2 size={13} /> Saved Key: {maskedKey}
              </div>
            )}

            <label className="label">GEMINI_API_KEY</label>
            <input
              type="password"
              className="input"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="AIzaSy..."
              style={{ marginBottom: 14 }}
            />

            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-sm" onClick={() => setSettingsOpen(false)}>
                ပိတ်မည်
              </button>
              <button className="btn btn-primary btn-sm" onClick={handleSaveKey} disabled={savingKey}>
                {savingKey ? 'သိမ်းနေသည်...' : 'Save Key'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
