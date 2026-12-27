import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Play,
  Pause,
  Upload,
  Film,
  Eye,
  Scissors,
  Merge,
  Plus,
  Trash2,
  Download,
  ArrowLeftRight,
  CheckCircle2,
  AlertCircle,
  FileText,
  Sparkles,
  Copy,
  ExternalLink,
  KeyRound,
  Search,
  Sliders,
  ListVideo,
  Wand2,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';

function fmtTc(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${String(m).padStart(2, '0')}:${rem}`;
}

export default function V3UnifiedEditor({
  episode,
  library,
  templates,
  onRefresh,
  onUpdateEpisode,
  onBackToQueue,
  onOpenThumbnail,
  onOpenPublish,
}) {
  const audioRef = useRef(null);
  const videoRef = useRef(null);
  const previewStageRef = useRef(null);
  const waveRef = useRef(null);
  const subRowRefs = useRef({});

  const [rightTab, setRightTab] = useState('subtitles'); // 'subtitles' | 'style' | 'export'
  const [autoFollow, setAutoFollow] = useState(true);
  const [subSearch, setSubSearch] = useState('');
  const [moreToolsOpen, setMoreToolsOpen] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(720);

  const [peaks, setPeaks] = useState([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [audioErr, setAudioErr] = useState('');
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importErr, setImportErr] = useState('');
  const [importOkMsg, setImportOkMsg] = useState('');
  const [importOffsetSec, setImportOffsetSec] = useState(0);
  const [importMode, setImportMode] = useState('replace'); // 'replace' | 'append'
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedMcpPrompt, setCopiedMcpPrompt] = useState(false);

  // Gemini Web Chunk Splitter state
  const [chunkMinutes, setChunkMinutes] = useState(10);
  const [splitBusy, setSplitBusy] = useState(false);
  const [audioChunks, setAudioChunks] = useState([]);
  const [splitErr, setSplitErr] = useState('');

  // 1-Click AI SRT (Gemini 3.5 Flash / Flash-Lite, auto-chunked for 1-4h MP3s)
  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [maskedKey, setMaskedKey] = useState('');
  const [keyOpen, setKeyOpen] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [keySaving, setKeySaving] = useState(false);
  const [aiSrtBusy, setAiSrtBusy] = useState(false);
  const [aiSrtJob, setAiSrtJob] = useState(null);
  const [aiSrtErr, setAiSrtErr] = useState('');

  // Full-File Acoustic Auto-Audit & Auto-Fix state
  const [auditBusy, setAuditBusy] = useState(false);
  const [fillGapsBusy, setFillGapsBusy] = useState(false);
  const [auditReport, setAuditReport] = useState(null);
  const [auditErr, setAuditErr] = useState('');

  // Targeted Range Re-Transcribe (e.g. 50:00–62:49) + AI Pali Proofread state
  const [rangeOpen, setRangeOpen] = useState(false);
  const [rangeStartMin, setRangeStartMin] = useState(50);
  const [rangeEndMin, setRangeEndMin] = useState(63);
  const [rangeBusy, setRangeBusy] = useState(false);
  const [cleanPaliBusy, setCleanPaliBusy] = useState(false);

  const [burnFrameUrl, setBurnFrameUrl] = useState('');
  const [burnFont, setBurnFont] = useState('');
  const [burnBusy, setBurnBusy] = useState(false);

  const [exportJob, setExportJob] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportResolution, setExportResolution] = useState('1080p'); // '1080p' (~5Mbps) | '720p' (~2.5Mbps)

  // 9:16 YouTube Shorts vertical export state
  const [shortStart, setShortStart] = useState(21);
  const [shortDur, setShortDur] = useState(45);
  const [shortCrop, setShortCrop] = useState('right'); // 'right' | 'center' | 'left'
  const [shortCta, setShortCta] = useState('တရားတော်အပြည့်အစုံ ကြည့်ရန် ⬇');
  const [shortJob, setShortJob] = useState(null);
  const [exportingShort, setExportingShort] = useState(false);
  const [urlImportOpen, setUrlImportOpen] = useState(false);
  const [mp3UrlInput, setMp3UrlInput] = useState('');
  const [importingUrl, setImportingUrl] = useState(false);
  const [urlImportMsg, setUrlImportMsg] = useState('');
  const [verifyingAudio, setVerifyingAudio] = useState(false);
  const [audioVerifyResult, setAudioVerifyResult] = useState(episode?.audio?.verify || null);
  const [trimOpen, setTrimOpen] = useState(false);
  const [trimStartSec, setTrimStartSec] = useState(0);
  const [trimEndSec, setTrimEndSec] = useState(Math.round(episode?.audio?.duration || 120));

  // Studio Audio Mastering + Ambience Mixer + Voice Pitch/Speed state
  const [masterOpen, setMasterOpen] = useState(false);
  const [masterOpts, setMasterOpts] = useState({
    noiseReduction: 'light',
    warmEq: true,
    reverb: 'light',
    ambience: 'none',
    ambienceDb: -24,
    pitchSemitones: 0,
    speed: 1.0,
  });
  const [masterPreviewBusy, setMasterPreviewBusy] = useState(false);
  const [masterPreviewUrl, setMasterPreviewUrl] = useState('');
  const [masterBusy, setMasterBusy] = useState(false);
  const [masterJob, setMasterJob] = useState(null);
  const [masterErr, setMasterErr] = useState('');

  // Text -> Burmese AI Voice MP3 + 0ms Auto-Synced SRT Generator state
  const [ttsOpen, setTtsOpen] = useState(false);
  const [ttsText, setTtsText] = useState(episode?.referenceText || '');
  const [ttsVoice, setTtsVoice] = useState('my-MM-ThihaNeural');
  const [ttsRate, setTtsRate] = useState(-8);
  const [ttsPitch, setTtsPitch] = useState(-2);
  const [ttsLinePause, setTtsLinePause] = useState(0.38);
  const [ttsMasterPreset, setTtsMasterPreset] = useState('dhamma_clean');
  const [ttsBusy, setTtsBusy] = useState(false);
  const [ttsJob, setTtsJob] = useState(null);
  const [ttsErr, setTtsErr] = useState('');
  const [trimName, setTrimName] = useState('');
  const [trimBusy, setTrimBusy] = useState(false);
  const [trimMsg, setTrimMsg] = useState('');

  useEffect(() => {
    setAudioVerifyResult(episode?.audio?.verify || null);
    setTrimStartSec(0);
    setTrimEndSec(Math.round(episode?.audio?.duration || 120));
    setAudioChunks([]);
    setSplitErr('');
    setImportOkMsg('');
    setAuditReport(null);
    setAuditErr('');
    const durMin = Math.ceil((episode?.audio?.duration || 120) / 60);
    setRangeStartMin(Math.max(0, durMin - 13));
    setRangeEndMin(durMin);
  }, [episode.id, episode?.audio?.file]);

  const runRetranscribeRange = async () => {
    if (!audio.file) return;
    if (!hasGeminiKey) {
      setKeyOpen(true);
      setAiSrtErr('Range Re-Transcribe သုံးရန် Gemini API Key ထည့်ပေးပါ။');
      return;
    }
    setRangeBusy(true);
    setAiSrtErr('');
    setAiSrtJob({ status: 'running', stage: `Re-transcribing ${rangeStartMin}m – ${rangeEndMin}m (1-min chunks)...`, progress: 5 });
    try {
      const resp = await fetch('/api/ai/retranscribe-range', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          episodeId: episode.id,
          audioFile: audio.file,
          segments: subs,
          startSec: Math.max(0, Number(rangeStartMin) * 60),
          endSec: Math.min(duration, Number(rangeEndMin) * 60),
        }),
      });
      const d = await resp.json();
      if (!resp.ok) throw new Error(d.error || 'Range Re-Transcribe failed');
      const poll = setInterval(async () => {
        try {
          const jr = await fetch(`/api/jobs/${d.jobId}`);
          const jd = await jr.json();
          setAiSrtJob(jd);
          if (jd.status === 'done') {
            clearInterval(poll);
            setRangeBusy(false);
            if (Array.isArray(jd.outputs?.segments)) setSegments(jd.outputs.segments);
            if (jd.outputs?.audit) setAuditReport(jd.outputs.audit);
            if (onRefresh) onRefresh();
          } else if (jd.status === 'error') {
            clearInterval(poll);
            setRangeBusy(false);
            setAiSrtErr(jd.error || 'Range Re-Transcribe failed');
          }
        } catch (e) {
          clearInterval(poll);
          setRangeBusy(false);
          setAiSrtErr(e.message || String(e));
        }
      }, 1500);
    } catch (err) {
      setRangeBusy(false);
      setAiSrtErr(err.message || String(err));
    }
  };

  const runCleanPaliProofread = async () => {
    if (!subs.length) return;
    if (!hasGeminiKey) {
      setKeyOpen(true);
      setAiSrtErr('AI Pali Proofread သုံးရန် Gemini API Key ထည့်ပေးပါ။');
      return;
    }
    setCleanPaliBusy(true);
    setAiSrtErr('');
    setAiSrtJob({ status: 'running', stage: 'AI Proofreading Pali spelling & removing Thai/foreign chars...', progress: 5 });
    try {
      const resp = await fetch('/api/subtitles/clean-pali', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ episodeId: episode.id, segments: subs }),
      });
      const d = await resp.json();
      if (!resp.ok) throw new Error(d.error || 'AI Pali Proofread failed');
      const poll = setInterval(async () => {
        try {
          const jr = await fetch(`/api/jobs/${d.jobId}`);
          const jd = await jr.json();
          setAiSrtJob(jd);
          if (jd.status === 'done') {
            clearInterval(poll);
            setCleanPaliBusy(false);
            if (Array.isArray(jd.outputs?.segments)) setSegments(jd.outputs.segments);
            if (onRefresh) onRefresh();
          } else if (jd.status === 'error') {
            clearInterval(poll);
            setCleanPaliBusy(false);
            setAiSrtErr(jd.error || 'AI Pali Proofread failed');
          }
        } catch (e) {
          clearInterval(poll);
          setCleanPaliBusy(false);
          setAiSrtErr(e.message || String(e));
        }
      }, 1500);
    } catch (err) {
      setCleanPaliBusy(false);
      setAiSrtErr(err.message || String(err));
    }
  };

  const runAutoAuditAndFix = async () => {
    if (!audio.file || !subs.length) return;
    setAuditBusy(true);
    setAuditErr('');
    try {
      const resp = await fetch('/api/subtitles/auto-fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          episodeId: episode.id,
          audioFile: audio.file,
          segments: subs,
          applyAutoFix: true,
          maxSegSec: 5.8,
        }),
      });
      const d = await resp.json();
      if (!resp.ok) throw new Error(d.error || 'Auto-Audit failed');
      setAuditReport(d);
      if (Array.isArray(d.segments)) {
        setSegments(d.segments);
      }
      if (onRefresh) onRefresh();
    } catch (err) {
      setAuditErr(err.message || String(err));
    } finally {
      setAuditBusy(false);
    }
  };

  const runFillMissingGaps = async () => {
    const gaps = auditReport?.missing_speech_gaps || [];
    if (!audio.file || !gaps.length) return;
    setFillGapsBusy(true);
    setAuditErr('');
    try {
      const resp = await fetch('/api/subtitles/fill-gaps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          episodeId: episode.id,
          audioFile: audio.file,
          segments: subs,
          gaps,
        }),
      });
      const d = await resp.json();
      if (!resp.ok) throw new Error(d.error || 'Fill missing gaps failed');
      setAuditReport(d);
      if (Array.isArray(d.segments)) {
        setSegments(d.segments);
      }
      if (onRefresh) onRefresh();
    } catch (err) {
      setAuditErr(err.message || String(err));
    } finally {
      setFillGapsBusy(false);
    }
  };

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((d) => {
        setHasGeminiKey(Boolean(d.hasGeminiKey));
        setMaskedKey(d.maskedKey || '');
      })
      .catch(() => {});
  }, []);

  const saveGeminiApiKey = async () => {
    const k = keyInput.trim();
    if (!k) return;
    setKeySaving(true);
    try {
      const resp = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ geminiApiKey: k }),
      });
      const d = await resp.json();
      if (resp.ok) {
        setHasGeminiKey(Boolean(d.hasGeminiKey));
        setMaskedKey(d.maskedKey || '');
        setKeyInput('');
        setKeyOpen(false);
        setAiSrtErr('');
      }
    } finally {
      setKeySaving(false);
    }
  };

  const runAiSrt = async () => {
    if (!audio.file) return;
    if (!hasGeminiKey) {
      setKeyOpen(true);
      setAiSrtErr('1-Click AI SRT သုံးရန် Gemini API Key တစ်ကြိမ် ထည့်သိမ်းပေးပါ။');
      return;
    }
    setAiSrtErr('');
    setAiSrtBusy(true);
    setAiSrtJob({ status: 'running', stage: 'Starting 1-Click AI SRT...', progress: 5 });
    try {
      const resp = await fetch('/api/ai/generate-srt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFile: audio.file,
          episodeId: episode.id,
          referenceText: (episode.referenceText || '').trim(),
          title: episode.burmeseTitle || '',
          chunkMinutes: 1.5,
        }),
      });
      const d = await resp.json();
      if (!resp.ok) {
        if (d.needsKey) setKeyOpen(true);
        throw new Error(d.error || 'AI SRT failed');
      }
      const poll = setInterval(async () => {
        try {
          const jr = await fetch(`/api/jobs/${d.jobId}`);
          const jd = await jr.json();
          setAiSrtJob(jd);
          if (jd.status === 'done') {
            clearInterval(poll);
            setAiSrtBusy(false);
            if (Array.isArray(jd.outputs?.segments)) {
              setSegments(jd.outputs.segments);
            }
            if (jd.outputs?.audit) {
              setAuditReport(jd.outputs.audit);
            }
            if (onRefresh) onRefresh();
          } else if (jd.status === 'error') {
            clearInterval(poll);
            setAiSrtBusy(false);
            if (Array.isArray(jd.outputs?.segments) && jd.outputs.segments.length) {
              setSegments(jd.outputs.segments);
            }
            if (jd.outputs?.audit) {
              setAuditReport(jd.outputs.audit);
            }
            setAiSrtErr(jd.error || 'AI SRT failed');
            if (onRefresh) onRefresh();
          }
        } catch (e) {
          clearInterval(poll);
          setAiSrtBusy(false);
          setAiSrtErr(e.message || String(e));
        }
      }, 1500);
    } catch (err) {
      setAiSrtErr(err.message || String(err));
      setAiSrtBusy(false);
    }
  };

  const buildGeminiSrtPrompt = () => {
    const hasRef = Boolean((episode.referenceText || '').trim());
    return hasRef
      ? `ဒီ MP3 တရားတော်အသံဖိုင် (${episode.burmeseTitle || 'Dhamma Chanting'}) ကို နားထောင်ပြီး .srt subtitle file အနေနဲ့ ထုတ်ပေးပါ။\n- တကယ်ရွတ်ဖတ်တဲ့ အချိန်အတိအကျနဲ့ ကိုက်ညီပါစေ (1 cue = 1.5s–5.5s, တစ်ကြောင်း စာလုံး ၄၅ လုံးထက်မပိုရ)\n- Download လုပ်လို့ရတဲ့ .srt ဖိုင် (သို့မဟုတ် .srt text အပြည့်) ပြန်ပေးပါ။\n\nReference text:\n${episode.referenceText}`
      : `ဒီ MP3 တရားတော်အသံဖိုင် (${episode.burmeseTitle || 'Dhamma Chanting'}) ကို နားထောင်ပြီး မြန်မာ/ပါဠိ Unicode အမှန်နဲ့ .srt subtitle file အနေနဲ့ ထုတ်ပေးပါ။\n- တကယ်ရွတ်ဖတ်တဲ့ အသံအချိန်အတိအကျနဲ့ ကိုက်ညီပါစေ (1 cue = 1.5s–5.5s, တစ်ကြောင်း စာလုံး ၄၅ လုံးထက်မပိုရ)\n- 00:00:00,000 မှ စပြီး အဆုံးထိ အပြည့်အစုံ .srt file အနေနဲ့ ထုတ်ပေးပါ။`;
  };

  const openGeminiWebWithPrompt = () => {
    navigator.clipboard.writeText(buildGeminiSrtPrompt()).catch(() => {});
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2600);
    window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer');
  };

  const parseAndLoadSrtOrJson = (rawInput, mode = importMode, offset = importOffsetSec, sourceLabel = '') => {
    setImportErr('');
    setImportOkMsg('');
    const raw = String(rawInput || '')
      .replace(/^\uFEFF/, '')
      .trim()
      .replace(/^```(?:json|srt|vtt)?\s*/i, '')
      .replace(/```\s*$/, '')
      .trim();
    if (!raw) return false;
    const off = Number(offset) || 0;

    const toSec = (t) => {
      const s = String(t || '').trim();
      const hms = s.match(/(\d+):(\d+):(\d+)[,.](\d+)/);
      if (hms) return +hms[1] * 3600 + +hms[2] * 60 + +hms[3] + +hms[4].padEnd(3, '0').slice(0, 3) / 1000;
      const ms = s.match(/(\d+):(\d+)[,.](\d+)/);
      if (ms) return +ms[1] * 60 + +ms[2] + +ms[3].padEnd(3, '0').slice(0, 3) / 1000;
      return Number(s) || 0;
    };

    let incoming = [];
    if (raw.startsWith('[')) {
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr) || !arr.length) throw new Error('Empty JSON array');
      incoming = arr
        .map((item, i) => ({
          id: `imp-${Date.now()}-${i}`,
          start: Number((Number(item.start || 0) + off).toFixed(2)),
          end: Number((Number(item.end || 0) + off).toFixed(2)),
          pali: String(item.text ?? item.pali ?? '').trim(),
          en: String(item.en || '').trim(),
        }))
        .filter((x) => x.pali && x.end > x.start);
    } else if (raw.includes('-->')) {
      for (const blk of raw.replace(/\r/g, '').split(/\n\n+/)) {
        const ls = blk
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        const ti = ls.findIndex((l) => l.includes('-->'));
        if (ti === -1) continue;
        const [a, b] = ls[ti].split('-->');
        const st = Number((toSec(a) + off).toFixed(2));
        const en = Number((toSec(b) + off).toFixed(2));
        const txt = ls.slice(ti + 1).join(' ').trim();
        if (!txt || en <= st) continue;
        incoming.push({
          id: `srt-${Date.now()}-${incoming.length}`,
          start: st,
          end: en,
          pali: txt,
          en: '',
        });
      }
      if (!incoming.length) throw new Error('No valid SRT cues found');
    } else {
      throw new Error('Invalid format — upload a .srt file or paste SRT / JSON array');
    }

    const base = mode === 'append' ? [...subs] : [];
    const merged = [...base, ...incoming].sort((a, b) => a.start - b.start);
    setSegments(merged);
    setImportOkMsg(
      `✅ Loaded ${incoming.length} cues${sourceLabel ? ` from ${sourceLabel}` : ''}${off ? ` (+${Math.round(off)}s offset)` : ''} — Total ${merged.length} segments!`
    );
    return true;
  };

  const handleUploadSrtFile = async (file) => {
    if (!file) return;
    try {
      const txt = await file.text();
      parseAndLoadSrtOrJson(txt, importOpen ? importMode : 'replace', importOpen ? importOffsetSec : 0, file.name);
    } catch (e) {
      setImportErr(e.message || String(e));
    }
  };

  const handleSplitChunks = async () => {
    if (!audio.file) return;
    setSplitBusy(true);
    setSplitErr('');
    try {
      const resp = await fetch('/api/audio/split-chunks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audioFile: audio.file, chunkMinutes: Number(chunkMinutes) || 10 }),
      });
      const d = await resp.json();
      if (!resp.ok) throw new Error(d.error || 'Chunk split failed');
      setAudioChunks(d.chunks || []);
    } catch (err) {
      setSplitErr(err.message || String(err));
    } finally {
      setSplitBusy(false);
    }
  };

  const copyMasterBrainMcpPrompt = () => {
    const durMin = (duration / 60).toFixed(1);
    const msg = `Studio Episode "${episode.burmeseTitle || episode.id}" (episode_id: ${episode.id}, audio_id: ${audio.file || 'none'}, duration: ${durMin} min) အတွက် Subtitle (.srt) ထည့်ပေးပါ။\nMCP tool: update_episode(episode_id="${episode.id}", subtitle_srt="...", append_subtitles=false, subtitle_offset_sec=0)`;
    navigator.clipboard.writeText(msg);
    setCopiedMcpPrompt(true);
    setTimeout(() => setCopiedMcpPrompt(false), 2200);
  };

  const handleTrimAudio = async () => {
    if (!audio.file) return;
    setTrimBusy(true);
    setTrimMsg('');
    try {
      const resp = await fetch('/api/audio/trim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFile: audio.file,
          startSec: Number(trimStartSec) || 0,
          endSec: Number(trimEndSec) || 0,
          name: trimName.trim() || `${episode.burmeseTitle || 'dhamma'}_trimmed.mp3`,
          episodeId: episode.id,
          backupToDrive: true,
        }),
      });
      const d = await resp.json();
      if (!resp.ok) {
        setTrimMsg(`Error: ${d.error || 'Trim failed'}`);
        return;
      }
      setTrimMsg(`✅ Trimmed & attached (${d.duration}s)${d.driveBackup ? ' + Saved to 5TB Drive!' : ''}`);
      if (onRefresh) await onRefresh();
    } catch (err) {
      setTrimMsg(`Error: ${err.message || String(err)}`);
    } finally {
      setTrimBusy(false);
    }
  };

  const handleVerifyAudio = async () => {
    if (!audio.file) return;
    setVerifyingAudio(true);
    try {
      const resp = await fetch('/api/audio/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFile: audio.file,
          episodeId: episode.id,
          expectedTitle: episode.burmeseTitle || '',
        }),
      });
      const d = await resp.json();
      if (resp.ok) {
        setAudioVerifyResult(d);
        if (onRefresh) await onRefresh();
      }
    } finally {
      setVerifyingAudio(false);
    }
  };

  const handleImportMp3Url = async () => {
    const u = mp3UrlInput.trim();
    if (!u) return;
    setImportingUrl(true);
    setUrlImportMsg('');
    try {
      const resp = await fetch('/api/import/audio-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: u,
          name: `${episode.burmeseTitle || 'dhamma'}.mp3`,
          episodeId: episode.id,
          backupToDrive: true,
        }),
      });
      const d = await resp.json();
      if (!resp.ok) {
        setUrlImportMsg(`Error: ${d.error || 'Import failed'}`);
        return;
      }
      setMp3UrlInput('');
      setUrlImportMsg(`✅ Imported (${d.duration}s)${d.driveBackup ? ' + Backed up to 5TB Drive!' : ''}`);
      if (onRefresh) await onRefresh();
    } catch (err) {
      setUrlImportMsg(`Error: ${err.message || String(err)}`);
    } finally {
      setImportingUrl(false);
    }
  };

  function fmtLongDur(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  const startShortExport = async () => {
    if (!anim.file || !audio.file) return;
    setExportingShort(true);
    setShortJob({ status: 'queued', stage: 'Queued 9:16 Short...', progress: 5 });
    try {
      const resp = await fetch('/api/v3/export-short', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFile: audio.file,
          mediaFile: anim.file,
          subtitles: subs,
          templateId: episode.templateId || templates[0]?.id || '',
          subtitleStyle: subStyle,
          startSec: Number(shortStart) || 0,
          durationSec: Number(shortDur) || 45,
          cropAlign: shortCrop,
          ctaText: shortCta,
          titleSlug: episode.englishSubtitle || episode.id || 'dhamma_short',
        }),
      });
      const d = await resp.json();
      if (!resp.ok) {
        setShortJob({ status: 'error', stage: 'Failed', progress: 0, error: d.error || 'Short export failed' });
        setExportingShort(false);
        return;
      }
      const timer = setInterval(async () => {
        const jr = await fetch(`/api/jobs/${d.jobId}`);
        const jd = await jr.json();
        setShortJob(jd);
        if (jd.status === 'done' || jd.status === 'error') {
          clearInterval(timer);
          setExportingShort(false);
        }
      }, 1500);
    } catch (err) {
      setShortJob({ status: 'error', stage: 'Error', progress: 0, error: String(err) });
      setExportingShort(false);
    }
  };

  const anim = episode.animation || {};
  const audio = episode.audio || {};
  const subs = episode.subtitles?.segments || [];
  const rawStyle = episode.subtitles?.style || {};
  const subStyle = {
    fontName: rawStyle.fontName || 'Padauk',
    fontSize: rawStyle.fontSize ?? 60,
    position: rawStyle.position || 'bottom', // 'top' | 'center' | 'bottom'
    marginV: rawStyle.marginV ?? 74,
    bold: rawStyle.bold !== false,
    italic: Boolean(rawStyle.italic),
    lineHeight: rawStyle.lineHeight ?? 1.75,
    letterSpacing: rawStyle.letterSpacing ?? 0,
    textColor: rawStyle.textColor || '#ffffff',
    outlineColor: rawStyle.outlineColor || '#000000',
    outlineWidth: rawStyle.outlineWidth ?? 3.5,
    boxEnabled: rawStyle.boxEnabled !== false,
    boxColor: rawStyle.boxColor || '#06070a',
    boxOpacity: rawStyle.boxOpacity ?? 0.68,
    boxPadding: rawStyle.boxPadding ?? 22,
    boxRadius: rawStyle.boxRadius ?? 10,
  };

  function hexToRgba(hex, alpha) {
    const c = String(hex || '#06070a').replace('#', '').padEnd(6, '0');
    const r = parseInt(c.slice(0, 2), 16) || 0;
    const g = parseInt(c.slice(2, 4), 16) || 0;
    const b = parseInt(c.slice(4, 6), 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  const rounds = episode.rounds || 1;
  const duration = audio.duration || 130;
  const totalOutputDuration = duration * rounds;

  // Measure real 16:9 preview container width so subtitles scale identically to 1920x1080 MP4 on ALL devices (Phone, Tablet, Desktop, 4K)!
  useEffect(() => {
    const el = previewStageRef.current;
    if (!el) return;
    const updateW = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 40) setPreviewWidth(w);
    };
    updateW();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateW) : null;
    if (ro) ro.observe(el);
    window.addEventListener('resize', updateW);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', updateW);
    };
  }, []);

  const stageScale = Math.max(0.14, previewWidth / 1920);
  const cyclePlaybackSpeed = () => {
    const next = playbackSpeed === 1 ? 1.5 : playbackSpeed === 1.5 ? 2 : 1;
    changePlaybackSpeed(next);
  };

  // Fetch lightweight 2KB server-side waveform peaks (zero 90MB download & zero Chrome cache-lock deadlock!)
  useEffect(() => {
    if (!audio.file) {
      setPeaks([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/audio/peaks?file=${encodeURIComponent(audio.file)}&bars=460`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && Array.isArray(d.peaks)) setPeaks(d.peaks);
      })
      .catch(() => {
        if (!cancelled) setPeaks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [audio.file]);

  // Draw waveform + subtitle regions + playhead
  useEffect(() => {
    const canvas = waveRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0c0c10';
    ctx.fillRect(0, 0, W, H);

    for (const s of subs) {
      const x1 = (s.start / Math.max(1, duration)) * W;
      const x2 = (s.end / Math.max(1, duration)) * W;
      const active = currentTime >= s.start && currentTime <= s.end;
      ctx.fillStyle = active ? 'rgba(245, 194, 107, 0.28)' : 'rgba(6, 182, 212, 0.12)';
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), H);
      ctx.strokeStyle = active ? '#f5c26b' : 'rgba(6, 182, 212, 0.35)';
      ctx.beginPath();
      ctx.moveTo(x1, 0);
      ctx.lineTo(x1, H);
      ctx.stroke();
    }

    if (peaks.length) {
      const bw = W / peaks.length;
      ctx.fillStyle = '#38bdf8';
      for (let i = 0; i < peaks.length; i++) {
        const bh = Math.max(0.04, peaks[i]) * (H - 12);
        ctx.fillRect(i * bw, (H - bh) / 2, Math.max(1.2, bw - 0.5), bh);
      }
    } else {
      ctx.fillStyle = '#646476';
      ctx.font = '12px sans-serif';
      ctx.fillText(audio.url ? 'Decoding audio waveform...' : 'ညာဘက်မှာ MP3 အသံဖိုင် ရွေးထည့်ပါ (Waveform ပြပေးမည်)', 14, H / 2 + 4);
    }

    const px = Math.min(W - 1, (currentTime / Math.max(1, duration)) * W);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(px, 0, 2, H);
  }, [peaks, subs, currentTime, duration, audio.url]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    setAudioErr('');
    const onTime = () => setCurrentTime(a.currentTime);
    const onWaiting = () => setIsBuffering(true);
    const onCanPlay = () => setIsBuffering(false);
    const onPlaying = () => {
      setIsBuffering(false);
      setIsPlaying(true);
      if (videoRef.current) {
        videoRef.current.playbackRate = (anim.speed || 1.0) * playbackSpeed;
        videoRef.current.play().catch(() => {});
      }
    };
    const onPlay = () => {
      setIsPlaying(true);
      if (videoRef.current) {
        videoRef.current.playbackRate = (anim.speed || 1.0) * playbackSpeed;
        videoRef.current.play().catch(() => {});
      }
    };
    const onPause = () => {
      setIsPlaying(false);
      setIsBuffering(false);
      if (videoRef.current) videoRef.current.pause();
    };
    const onError = () => {
      setIsPlaying(false);
      setIsBuffering(false);
      setAudioErr('Audio stream could not load — click Play again or refresh.');
    };
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('waiting', onWaiting);
    a.addEventListener('canplay', onCanPlay);
    a.addEventListener('playing', onPlaying);
    a.addEventListener('play', onPlay);
    a.addEventListener('pause', onPause);
    a.addEventListener('ended', onPause);
    a.addEventListener('error', onError);
    return () => {
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('waiting', onWaiting);
      a.removeEventListener('canplay', onCanPlay);
      a.removeEventListener('playing', onPlaying);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('ended', onPause);
      a.removeEventListener('error', onError);
    };
  }, [audio.url, anim.speed, playbackSpeed]);

  // 60fps precision clock while playing so subtitle timing on the video player has zero 250ms lag!
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      if (audioRef.current) {
        setCurrentTime(audioRef.current.currentTime);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Keyboard shortcuts for fast video checking: Space = Play/Pause, Left/Right = -5s/+5s
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seekAndPlay(Math.max(0, currentTime - 5), isPlaying);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seekAndPlay(Math.min(duration, currentTime + 5), isPlaying);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentTime, isPlaying, duration]);

  const activeIdx = useMemo(
    () => subs.findIndex((s) => currentTime >= s.start && currentTime <= s.end),
    [subs, currentTime]
  );
  const activeSub = activeIdx >= 0 ? subs[activeIdx] : null;

  // Strictly show exact activeSub when playing so you see true sync; when paused, also know nearest cue for editing
  const nearestIdx = useMemo(() => {
    if (activeIdx >= 0) return activeIdx;
    if (!subs.length) return -1;
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < subs.length; i++) {
      const s = subs[i];
      const d = currentTime < s.start ? s.start - currentTime : currentTime > s.end ? currentTime - s.end : 0;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }, [activeIdx, subs, currentTime]);

  const displaySub = activeSub;
  const displayIdx = activeIdx >= 0 ? activeIdx : nearestIdx;

  // Auto-scroll active subtitle row into view inside the right panel while playing or seeking!
  useEffect(() => {
    if (!autoFollow || rightTab !== 'subtitles' || displayIdx < 0) return;
    const el = subRowRefs.current[displayIdx];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [displayIdx, autoFollow, rightTab]);

  const filteredSubs = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return subs
      .map((s, idx) => ({ s, idx }))
      .filter(({ s, idx }) => {
        if (!q) return true;
        if (q.startsWith('#') && String(idx + 1) === q.slice(1)) return true;
        return String(idx + 1).includes(q) || String(s.pali || '').toLowerCase().includes(q);
      });
  }, [subs, subSearch]);

  const setSegments = (next) => {
    onUpdateEpisode(episode.id, {
      subtitles: { ...episode.subtitles, status: next.length ? 'ready' : 'pending', segments: next, style: subStyle },
    });
  };

  const setStyle = (patch) => {
    onUpdateEpisode(episode.id, {
      subtitles: { ...episode.subtitles, style: { ...subStyle, ...patch } },
    });
  };

  const seekAndPlay = (sec, autoPlay = true) => {
    const t = Math.max(0, Math.min(duration, sec));
    setCurrentTime(t);
    if (audioRef.current) {
      audioRef.current.currentTime = t;
      audioRef.current.playbackRate = playbackSpeed;
      if (autoPlay) audioRef.current.play().catch(() => {});
    }
    if (videoRef.current && videoRef.current.duration > 0) {
      videoRef.current.currentTime = t % videoRef.current.duration;
      videoRef.current.playbackRate = (anim.speed || 1.0) * playbackSpeed;
      if (autoPlay) videoRef.current.play().catch(() => {});
    }
  };

  const changePlaybackSpeed = (spd) => {
    setPlaybackSpeed(spd);
    if (audioRef.current) audioRef.current.playbackRate = spd;
    if (videoRef.current) videoRef.current.playbackRate = (anim.speed || 1.0) * spd;
  };

  const changeVolume = (v) => {
    const nv = Math.max(0, Math.min(1, v));
    setVolume(nv);
    setIsMuted(nv === 0);
    if (audioRef.current) {
      audioRef.current.volume = nv;
      audioRef.current.muted = nv === 0;
    }
  };

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    if (audioRef.current) audioRef.current.muted = next;
  };

  const snapCueBoundaryHere = (which) => {
    if (displayIdx < 0 || !subs[displayIdx]) return;
    const t = Number(currentTime.toFixed(2));
    setSegments(
      subs.map((x, i) => {
        if (i !== displayIdx) return x;
        if (which === 'start') return { ...x, start: Math.min(t, Math.max(0, x.end - 0.3)) };
        return { ...x, end: Math.max(t, x.start + 0.3) };
      })
    );
  };

  const qaStats = useMemo(() => {
    if (!subs.length) return { coveragePct: 0, warnIndices: [], foreignCount: 0, longTextCount: 0, lastEnd: 0 };
    const foreignRe = /[\u0E00-\u0E7F\u0900-\u097F\u0D80-\u0DFF\u0E80-\u0EFF\u1780-\u17FFa-zA-Z]/;
    const warnIndices = [];
    let foreignCount = 0;
    let longTextCount = 0;
    for (let i = 0; i < subs.length; i++) {
      const txt = String(subs[i].pali || '');
      const segDur = (subs[i].end || 0) - (subs[i].start || 0);
      const prevGap = i > 0 ? (subs[i].start || 0) - (subs[i - 1].end || 0) : 0;
      const isForeign = foreignRe.test(txt);
      const isTooLongTxt = txt.length > 76;
      if (isForeign) foreignCount++;
      if (isTooLongTxt) longTextCount++;
      if (segDur > 6.0 || prevGap > 3.0 || isForeign || isTooLongTxt) warnIndices.push(i);
    }
    const lastEnd = subs[subs.length - 1]?.end || 0;
    const coveragePct = Math.min(100, Math.round((lastEnd / Math.max(1, duration)) * 100));
    return { coveragePct, warnIndices, foreignCount, longTextCount, lastEnd };
  }, [subs, duration]);

  const jumpNextWarning = () => {
    if (!qaStats.warnIndices.length) return;
    const nextIdx = qaStats.warnIndices.find((i) => (subs[i]?.start || 0) > currentTime + 0.5) ?? qaStats.warnIndices[0];
    seekAndPlay(subs[nextIdx].start, true);
  };

  const togglePlay = () => {
    const a = audioRef.current;
    if (!a) return;
    setAudioErr('');
    if (a.paused) {
      a.playbackRate = playbackSpeed;
      a.volume = isMuted ? 0 : volume;
      a.muted = isMuted;
      const p = a.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          setIsPlaying(false);
          setAudioErr(err?.message || 'Playback blocked — click Play again.');
        });
      }
      if (videoRef.current) {
        videoRef.current.playbackRate = (anim.speed || 1.0) * playbackSpeed;
        videoRef.current.play().catch(() => {});
      }
    } else {
      a.pause();
      if (videoRef.current) videoRef.current.pause();
    }
  };

  const handleUploadMp3 = async (file) => {
    const form = new FormData();
    form.append('file', file);
    const resp = await fetch('/api/upload/audio', { method: 'POST', body: form });
    const d = await resp.json();
    if (resp.ok) {
      await onUpdateEpisode(episode.id, {
        audio: { ...audio, status: 'ready', file: d.filename, url: d.url, duration: d.duration },
      });
      onRefresh();
    }
  };

  const applyMasterPreset = (presetKey) => {
    const presets = {
      dhamma_clean: { noiseReduction: 'light', warmEq: true, reverb: 'light', ambience: 'none', ambienceDb: -24, pitchSemitones: 0, speed: 1.0 },
      temple_rain: { noiseReduction: 'light', warmEq: true, reverb: 'temple', ambience: 'soft_rain', ambienceDb: -24, pitchSemitones: 0, speed: 1.0 },
      deep_monastic: { noiseReduction: 'light', warmEq: true, reverb: 'light', ambience: 'singing_bowl', ambienceDb: -26, pitchSemitones: -1.5, speed: 0.97 },
      bright_clear: { noiseReduction: 'strong', warmEq: true, reverb: 'off', ambience: 'none', ambienceDb: -24, pitchSemitones: 1.5, speed: 1.0 },
    };
    if (presets[presetKey]) setMasterOpts(presets[presetKey]);
  };

  const handleMasterPreview = async () => {
    if (!audio.file) return;
    setMasterPreviewBusy(true);
    setMasterErr('');
    try {
      const resp = await fetch('/api/audio/master-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFile: audio.file,
          startSec: Number(currentTime.toFixed(1)),
          durationSec: 15,
          ...masterOpts,
        }),
      });
      const d = await resp.json();
      if (!resp.ok) throw new Error(d.error || 'Preview failed');
      setMasterPreviewUrl(`${d.previewUrl}?t=${Date.now()}`);
    } catch (e) {
      setMasterErr(e.message || String(e));
    } finally {
      setMasterPreviewBusy(false);
    }
  };

  const handleApplyMaster = async () => {
    if (!audio.file) return;
    setMasterBusy(true);
    setMasterErr('');
    setMasterJob({ status: 'running', stage: 'Starting Audio Mastering...', progress: 8 });
    try {
      const resp = await fetch('/api/audio/master', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFile: audio.file,
          episodeId: episode.id,
          ...masterOpts,
        }),
      });
      const d = await resp.json();
      if (!resp.ok) throw new Error(d.error || 'Audio mastering failed');
      const poll = setInterval(async () => {
        try {
          const jr = await fetch(`/api/jobs/${d.jobId}`);
          const jd = await jr.json();
          setMasterJob(jd);
          if (jd.status === 'done') {
            clearInterval(poll);
            setMasterBusy(false);
            if (onRefresh) onRefresh();
          } else if (jd.status === 'error') {
            clearInterval(poll);
            setMasterBusy(false);
            setMasterErr(jd.error || 'Audio mastering failed');
          }
        } catch (err) {
          clearInterval(poll);
          setMasterBusy(false);
          setMasterErr(err.message || String(err));
        }
      }, 1200);
    } catch (e) {
      setMasterErr(e.message || String(e));
      setMasterBusy(false);
    }
  };

  const handleGenerateTts = async () => {
    const clean = String(ttsText || '').trim();
    if (!clean) {
      setTtsErr('အသံထုတ်မယ့် မြန်မာ/ပါဠိ စာသား အရင်ထည့်ပေးပါ။');
      return;
    }
    setTtsBusy(true);
    setTtsErr('');
    setTtsJob({ status: 'running', stage: 'Starting Burmese AI Voice + 0ms Auto-SRT...', progress: 5 });
    try {
      const resp = await fetch('/api/tts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: clean,
          episodeId: episode.id,
          voice: ttsVoice,
          ratePercent: ttsRate,
          pitchHz: ttsPitch,
          linePauseSec: ttsLinePause,
          masterPreset: ttsMasterPreset,
        }),
      });
      const d = await resp.json();
      if (!resp.ok) throw new Error(d.error || 'AI Voice generation failed');
      const poll = setInterval(async () => {
        try {
          const jr = await fetch(`/api/jobs/${d.jobId}`);
          const jd = await jr.json();
          setTtsJob(jd);
          if (jd.status === 'done') {
            clearInterval(poll);
            setTtsBusy(false);
            if (Array.isArray(jd.outputs?.segments)) {
              setSegments(jd.outputs.segments);
            }
            if (onRefresh) onRefresh();
          } else if (jd.status === 'error') {
            clearInterval(poll);
            setTtsBusy(false);
            setTtsErr(jd.error || 'AI Voice generation failed');
          }
        } catch (err) {
          clearInterval(poll);
          setTtsBusy(false);
          setTtsErr(err.message || String(err));
        }
      }, 1200);
    } catch (e) {
      setTtsErr(e.message || String(e));
      setTtsBusy(false);
    }
  };

  const verifyBurnInFrame = async () => {
    setBurnBusy(true);
    try {
      const sampleText = activeSub?.pali || subs[0]?.pali || 'ယဿာနုဘာဝတော ယက္ခာ၊ နေဝ ဒဿေန္တိ ဘီသနံ။';
      const resp = await fetch('/api/v3/preview-subtitle-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mediaFile: anim.file || '',
          sampleText,
          fontName: subStyle.fontName,
          fontSize: subStyle.fontSize,
          position: subStyle.position,
          marginV: subStyle.marginV,
          lineHeight: subStyle.lineHeight,
          bold: subStyle.bold,
          italic: subStyle.italic,
          letterSpacing: subStyle.letterSpacing,
          textColor: subStyle.textColor,
          outlineColor: subStyle.outlineColor,
          outlineWidth: subStyle.outlineWidth,
          boxEnabled: subStyle.boxEnabled,
          boxColor: subStyle.boxColor,
          boxOpacity: subStyle.boxOpacity,
          boxPadding: subStyle.boxPadding,
          boxRadius: subStyle.boxRadius,
          frameSec: 1,
        }),
      });
      const d = await resp.json();
      if (resp.ok) {
        setBurnFrameUrl(`${d.imageUrl}?t=${Date.now()}`);
        setBurnFont(d.fontUsed || '');
      }
    } finally {
      setBurnBusy(false);
    }
  };

  const startExport = async () => {
    if (!anim.file || !audio.file) return;
    setExporting(true);
    setExportJob({ status: 'queued', stage: `Starting ${exportResolution} V3 Compose...`, progress: 5 });
    try {
      const resp = await fetch('/api/v3/compose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          episodeId: episode.id,
          audioFile: audio.file,
          mediaFile: anim.file,
          subtitles: subs,
          templateId: episode.templateId,
          subtitleStyle: subStyle,
          rounds,
          resolution: exportResolution,
          titleSlug: episode.englishSubtitle || episode.id,
        }),
      });
      const d = await resp.json();
      if (!resp.ok) throw new Error(d.error || 'Export failed');

      const poll = setInterval(async () => {
        const jr = await fetch(`/api/jobs/${d.jobId}`);
        const jd = await jr.json();
        setExportJob(jd);
        if (jd.status === 'done') {
          clearInterval(poll);
          setExporting(false);
          onUpdateEpisode(episode.id, {
            export: {
              status: 'done',
              jobId: jd.id,
              videoUrl: jd.outputs.finalVideoUrl,
              downloadVideoUrl: jd.outputs.downloadVideoUrl,
              mySrtUrl: jd.outputs.downloadMySrtUrl,
              enSrtUrl: jd.outputs.downloadEnSrtUrl,
              frameCheckSheetUrl: jd.outputs.frameCheckSheetUrl || '',
              frameCheckPoints: jd.outputs.frameCheckPoints || [],
              resolution: jd.meta?.resolution || '',
              resolutionLabel: jd.meta?.resolutionLabel || exportResolution,
              fileSizeBytes: jd.meta?.fileSizeBytes || 0,
            },
          });
          onRefresh();
        } else if (jd.status === 'error') {
          clearInterval(poll);
          setExporting(false);
        }
      }, 900);
    } catch (err) {
      setExportJob({ status: 'error', error: err.message, progress: 0 });
      setExporting(false);
    }
  };

  const splitSeg = (idx) => {
    const s = subs[idx];
    if (!s || s.end - s.start < 0.6) return;
    const mid = Number(((s.start + s.end) / 2).toFixed(1));
    const words = (s.pali || '').split(' ');
    const half = Math.ceil(words.length / 2);
    const next = [...subs];
    next.splice(
      idx,
      1,
      { ...s, end: mid, pali: words.slice(0, half).join(' ') },
      { ...s, id: `sp-${Date.now()}`, start: mid, pali: words.slice(half).join(' ') || s.pali }
    );
    setSegments(next);
  };

  const mergeWithNext = (idx) => {
    if (idx >= subs.length - 1) return;
    const a = subs[idx];
    const b = subs[idx + 1];
    const next = [...subs];
    next.splice(idx, 2, {
      ...a,
      end: b.end,
      pali: `${a.pali} ${b.pali}`.trim(),
      en: `${a.en || ''} ${b.en || ''}`.trim(),
    });
    setSegments(next);
  };

  return (
    <div className="v3-editor-page">
      {audio.url && <audio key={audio.url} ref={audioRef} src={audio.url} preload="metadata" />}

      {/* Clean Single-Line Episode Header */}
      <div className="row" style={{ justifyContent: 'space-between', flexShrink: 0, flexWrap: 'nowrap', gap: 6 }}>
        <div className="row" style={{ gap: 6, flexWrap: 'nowrap', minWidth: 0, flex: 1 }}>
          <button className="btn btn-xs" onClick={onBackToQueue} style={{ flexShrink: 0 }}>
            <ArrowLeft size={13} />
          </button>
          <strong
            className="font-serif-my"
            style={{ fontSize: 14, color: 'var(--gold)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            {episode.burmeseTitle}
          </strong>
          <span className={`pill pill-hide-mobile ${audio.status === 'ready' ? 'ok' : ''}`}>
            {audio.duration ? fmtTc(audio.duration) : 'No MP3'}
          </span>
          <span className={`pill pill-hide-mobile ${subs.length ? 'ok' : ''}`}>Subs: {subs.length}</span>
        </div>

        <button className="btn btn-xs" onClick={onOpenThumbnail} style={{ flexShrink: 0 }}>
          Thumbnail →
        </button>
      </div>

      {/* PRO SPLIT-SCREEN (Desktop) + CLEAN STICKY PLAYER (Mobile) */}
      <div className="v3-editor-shell">
        {/* LEFT COLUMN: Clean 16:9 Synced Video Player + Compact Scrubber + Waveform */}
        <div className="v3-preview-col">
          <div className="v3-video-sticky-mobile">
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 6 }}>
              {/* Real Interactive 16:9 Video Player Stage (True 1920p Proportional Scaling!) */}
              <div
                ref={previewStageRef}
                onClick={togglePlay}
                style={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: '16 / 9',
                  background: '#000',
                  borderRadius: 7,
                  overflow: 'hidden',
                  border: '1px solid var(--border)',
                  cursor: 'pointer',
                  userSelect: 'none',
                }}
              >
                {anim.url && (
                  <video
                    key={anim.url}
                    ref={videoRef}
                    src={anim.url}
                    loop
                    muted
                    playsInline
                    preload="auto"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                )}

                {/* Subtle Top-Right Verify Frame Pill (doesn't waste vertical height!) */}
                <button
                  className="btn btn-xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    verifyBurnInFrame();
                  }}
                  disabled={burnBusy}
                  style={{
                    position: 'absolute',
                    top: 6,
                    right: 6,
                    background: 'rgba(10,10,16,0.72)',
                    borderColor: 'rgba(255,255,255,0.18)',
                    padding: '3px 7px',
                    fontSize: 10,
                    minHeight: 24,
                    backdropFilter: 'blur(4px)',
                  }}
                  title="Verify Real FFmpeg HarfBuzz Burn-in Frame"
                >
                  <Eye size={11} /> {burnBusy ? '...' : 'Verify'}
                </button>

                {/* Compact Center Play Badge when Paused */}
                {!isPlaying && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'rgba(0, 0, 0, 0.16)',
                      pointerEvents: 'none',
                    }}
                  >
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: '50%',
                        background: 'rgba(6, 182, 212, 0.86)',
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: '0 6px 20px rgba(0,0,0,0.5)',
                      }}
                    >
                      <Play size={18} style={{ marginLeft: 2 }} />
                    </div>
                  </div>
                )}

                {displaySub?.pali && (
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      ...(subStyle.position === 'top'
                        ? { top: `${(subStyle.marginV * stageScale).toFixed(1)}px` }
                        : subStyle.position === 'center'
                          ? { top: '50%', transform: 'translateY(-50%)' }
                          : { bottom: `${(subStyle.marginV * stageScale).toFixed(1)}px` }),
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                      padding: `0 ${(48 * stageScale).toFixed(1)}px`,
                      pointerEvents: 'none',
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-block',
                        textAlign: 'center',
                        maxWidth: '92%',
                        fontFamily: `"${subStyle.fontName}", "Padauk", "Noto Serif Myanmar", "Noto Sans Myanmar", sans-serif`,
                        fontSize: `${(subStyle.fontSize * 0.96 * stageScale).toFixed(1)}px`,
                        fontWeight: subStyle.bold ? 700 : 400,
                        fontStyle: subStyle.italic ? 'italic' : 'normal',
                        lineHeight: subStyle.lineHeight,
                        letterSpacing: `${(subStyle.letterSpacing * stageScale).toFixed(1)}px`,
                        color: subStyle.textColor,
                        padding: subStyle.boxEnabled
                          ? `${(subStyle.boxPadding * 0.55 * stageScale).toFixed(1)}px ${(subStyle.boxPadding * 1.45 * stageScale).toFixed(1)}px`
                          : `${(4 * stageScale).toFixed(1)}px ${(10 * stageScale).toFixed(1)}px`,
                        borderRadius: `${(subStyle.boxRadius * 1.5 * stageScale).toFixed(1)}px`,
                        background: subStyle.boxEnabled
                          ? hexToRgba(subStyle.boxColor, subStyle.boxOpacity)
                          : 'transparent',
                        textShadow: subStyle.boxEnabled
                          ? '0 1px 3px rgba(0,0,0,0.65)'
                          : `0 1px 6px ${subStyle.outlineColor}`,
                      }}
                    >
                      {displaySub?.pali}
                    </span>
                  </div>
                )}
              </div>

              {/* Single-Row Clean Video Scrubber + Transport Controls */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 2px' }}>
                <button
                  className="btn btn-primary btn-xs"
                  onClick={togglePlay}
                  disabled={!audio.url}
                  style={{ padding: '4px 8px', minHeight: 28, flexShrink: 0 }}
                  title="Play / Pause (Space)"
                >
                  {isPlaying ? <Pause size={12} /> : <Play size={12} />}
                </button>
                <button
                  className="btn btn-xs"
                  onClick={() => seekAndPlay(Math.max(0, currentTime - 5), isPlaying)}
                  style={{ padding: '4px 6px', minHeight: 28, flexShrink: 0 }}
                  title="-5s"
                >
                  <SkipBack size={11} />
                </button>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, duration)}
                  step={0.1}
                  value={Math.min(duration, currentTime)}
                  onChange={(e) => seekAndPlay(parseFloat(e.target.value) || 0, isPlaying)}
                  style={{ flex: 1, minWidth: 60, accentColor: '#22d3ee', cursor: 'pointer', margin: 0 }}
                />
                <button
                  className="btn btn-xs"
                  onClick={() => seekAndPlay(Math.min(duration, currentTime + 5), isPlaying)}
                  style={{ padding: '4px 6px', minHeight: 28, flexShrink: 0 }}
                  title="+5s"
                >
                  <SkipForward size={11} />
                </button>
                <span style={{ fontSize: 10.5, fontFamily: 'monospace', color: 'var(--muted)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {fmtTc(currentTime)}/{fmtTc(duration)}
                </span>
                <button
                  className="btn btn-xs"
                  onClick={cyclePlaybackSpeed}
                  style={{ padding: '3px 6px', fontSize: 10.5, minHeight: 26, flexShrink: 0 }}
                  title="Tap to switch speed (1x / 1.5x / 2x)"
                >
                  {playbackSpeed}x
                </button>
                <button
                  className="btn btn-xs pill-hide-mobile"
                  onClick={toggleMute}
                  style={{ padding: '3px 6px', minHeight: 26, flexShrink: 0 }}
                  title="Mute / Unmute"
                >
                  {isMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                </button>
              </div>

              {(isBuffering || audioErr) && (
                <div style={{ fontSize: 11, color: audioErr ? '#fca5a5' : 'var(--gold)', padding: '0 4px' }}>
                  {audioErr || 'Buffering audio...'}
                </div>
              )}

              {/* Slim Active Cue Strip + Quick Start/End Snap */}
              {displayIdx >= 0 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '4px 7px',
                    background: 'var(--panel-2)',
                    borderRadius: 6,
                    fontSize: 11,
                  }}
                >
                  <span style={{ color: activeIdx >= 0 ? '#4ade80' : 'var(--gold)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                    #{displayIdx + 1}
                  </span>
                  <span
                    className="font-serif-my"
                    style={{ color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}
                  >
                    {activeSub?.pali || subs[displayIdx]?.pali}
                  </span>
                  <button
                    className="btn btn-xs"
                    style={{ padding: '2px 6px', fontSize: 10, minHeight: 22 }}
                    onClick={() => snapCueBoundaryHere('start')}
                    title="Set start here"
                  >
                    Start
                  </button>
                  <button
                    className="btn btn-xs"
                    style={{ padding: '2px 6px', fontSize: 10, minHeight: 22 }}
                    onClick={() => snapCueBoundaryHere('end')}
                    title="Set end here"
                  >
                    End
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Compact Waveform + Spot-Check (Desktop & Mobile) */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8 }}>
            <canvas
              ref={waveRef}
              width={1200}
              height={46}
              style={{ width: '100%', height: 46, borderRadius: 6, border: '1px solid var(--border)', cursor: 'pointer' }}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                seekAndPlay(ratio * duration, true);
              }}
            />

            {subs.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4, overflowX: 'auto' }}>
                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                  {[
                    { label: '0%', pct: 0.01 },
                    { label: '25%', pct: 0.25 },
                    { label: '50%', pct: 0.5 },
                    { label: '75%', pct: 0.75 },
                    { label: '96%', pct: 0.96 },
                  ].map((pt) => (
                    <button
                      key={pt.label}
                      className="btn btn-xs"
                      style={{ padding: '2px 6px', fontSize: 10, minHeight: 24 }}
                      onClick={() => seekAndPlay(duration * pt.pct, true)}
                    >
                      {pt.label}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                  <span className={`pill ${qaStats.coveragePct >= 90 ? 'ok' : ''}`} style={{ fontSize: 10 }}>
                    {qaStats.coveragePct}%
                  </span>
                  {qaStats.warnIndices.length > 0 ? (
                    <button
                      className="btn btn-xs"
                      style={{ borderColor: '#ef4444', color: '#fca5a5', padding: '2px 6px', fontSize: 10, minHeight: 24 }}
                      onClick={jumpNextWarning}
                    >
                      ⚠ {qaStats.warnIndices.length}
                    </button>
                  ) : (
                    <span className="pill ok" style={{ fontSize: 10 }}>✓ OK</span>
                  )}
                </div>
              </div>
            )}

            {burnFrameUrl && (
              <div>
                <span className="pill ok" style={{ marginBottom: 6 }}>
                  <CheckCircle2 size={11} /> Real FFmpeg HarfBuzz Frame ({burnFont})
                </span>
                <img src={burnFrameUrl} alt="HarfBuzz Check" style={{ width: '100%', borderRadius: 6, border: '1px solid var(--border)' }} />
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: 3-Tab Pro Inspector (Subtitles | Audio & Style | Export & Shorts) */}
        <div className="v3-inspector-col">
          <div className="v3-tab-bar">
            <button
              className={`v3-tab-btn ${rightTab === 'subtitles' ? 'active' : ''}`}
              onClick={() => setRightTab('subtitles')}
            >
              <ListVideo size={13} /> Subtitles ({subs.length})
            </button>
            <button
              className={`v3-tab-btn ${rightTab === 'style' ? 'active' : ''}`}
              onClick={() => setRightTab('style')}
            >
              <Sliders size={13} /> Audio &amp; Style
            </button>
            <button
              className={`v3-tab-btn ${rightTab === 'export' ? 'active' : ''}`}
              onClick={() => setRightTab('export')}
            >
              <Film size={13} /> Export &amp; Shorts
            </button>
          </div>

          <div className="v3-tab-body">
            {rightTab === 'style' && (
              <>

          {/* MP3 Selector */}
          <div>
            <label className="label">တရားတော် MP3 Audio</label>
            <div className="row" style={{ gap: 6 }}>
              <select
                className="select"
                style={{ flex: 1 }}
                value={audio.file || ''}
                onChange={(e) => {
                  const found = library.audios.find((a) => a.filename === e.target.value);
                  if (found) {
                    onUpdateEpisode(episode.id, {
                      audio: { ...audio, status: 'ready', file: found.filename, url: found.url, duration: found.duration },
                    });
                  }
                }}
              >
                <option value="">-- Select MP3 from Library --</option>
                {library.audios.map((a) => (
                  <option key={a.filename} value={a.filename}>
                    {a.originalName} ({a.duration ? fmtTc(a.duration) : 'MP3'})
                  </option>
                ))}
              </select>
              <label className="btn btn-xs" style={{ cursor: 'pointer' }}>
                <Upload size={12} /> MP3
                <input type="file" accept="audio/*" hidden onChange={(e) => e.target.files?.[0] && handleUploadMp3(e.target.files[0])} />
              </label>
              <button
                className={`btn btn-xs ${urlImportOpen ? 'btn-primary' : ''}`}
                onClick={() => setUrlImportOpen((v) => !v)}
                title="Import MP3 directly from dhammadownload.com or any URL"
              >
                URL
              </button>
              <button
                className={`btn btn-xs ${ttsOpen ? 'btn-primary' : ''}`}
                onClick={() => {
                  if (!ttsText && episode?.referenceText) setTtsText(episode.referenceText);
                  setTtsOpen((v) => !v);
                }}
                title="Generate 100% Copyright-Free Burmese AI Voice MP3 + 0ms Auto-Synced SRT from Text"
                style={!ttsOpen ? { borderColor: '#f5c26b', color: '#fde68a' } : undefined}
              >
                <Sparkles size={11} /> AI Voice
              </button>
              <button
                className={`btn btn-xs ${trimOpen ? 'btn-primary' : ''}`}
                disabled={!audio.file}
                onClick={() => setTrimOpen((v) => !v)}
                title="Trim Start / End of current MP3 and save as clean clip"
              >
                Trim
              </button>
              <button
                className={`btn btn-xs ${masterOpen ? 'btn-primary' : ''}`}
                disabled={!audio.file}
                onClick={() => setMasterOpen((v) => !v)}
                title="Audio Mastering: Noise Cleanup, Warm Temple EQ, Reverb, Ambience & Voice Tone"
                style={!masterOpen ? { borderColor: '#22d3ee', color: '#67e8f9' } : undefined}
              >
                <Wand2 size={11} /> Master
              </button>
              <button
                className="btn btn-xs"
                disabled={!audio.file || verifyingAudio}
                onClick={handleVerifyAudio}
                title="Verify opening 45s with Gemini 3.5 Flash Audio to confirm exact Sutta matches episode title"
              >
                {verifyingAudio ? 'Listening...' : 'Verify MP3'}
              </button>
            </div>

            {ttsOpen && (
              <div
                style={{
                  marginTop: 8,
                  padding: 10,
                  background: 'var(--panel-2)',
                  borderRadius: 7,
                  border: '1px solid rgba(245, 194, 107, 0.5)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <strong style={{ fontSize: 12, color: 'var(--gold)' }}>
                    Text → Burmese AI Voice MP3 + 0ms Auto-SRT (Copyright 0%)
                  </strong>
                  <span style={{ fontSize: 10.5, color: '#4ade80' }}>
                    အသံ + စာတန်း 0ms ကိုက်ညီအောင် တစ်ခါတည်း ထုတ်ပေးမယ်
                  </span>
                </div>

                <textarea
                  className="textarea font-serif-my"
                  rows={5}
                  placeholder="ဒီမှာ မြန်မာတရားတော် / ဂါထာအနက် / နိဒါန်း စာသား ထည့်ပါ (တစ်ကြောင်းချင်း Enter ခွဲရေးရင် စာတန်းလည်း အဲ့ဒီအတိုင်း တစ်ကြောင်းချင်း သပ်သပ်ရပ်ရပ် ထွက်ပါမယ်)..."
                  value={ttsText}
                  onChange={(e) => setTtsText(e.target.value)}
                />

                <div className="v3-two-col">
                  <div>
                    <label className="label">AI Voice (အသံရွေးရန်)</label>
                    <select
                      className="select"
                      style={{ padding: '4px 6px', fontSize: 11.5 }}
                      value={ttsVoice}
                      onChange={(e) => setTtsVoice(e.target.value)}
                    >
                      <option value="my-MM-ThihaNeural">Thiha (မြန်မာ ယောက်ျား · အခမဲ့)</option>
                      <option value="my-MM-NilarNeural">Nilar (မြန်မာ မိန်းကလေး · အခမဲ့)</option>
                      <option value="gemini-calm-male">Gemini 3.8 — Calm Dhamma Male (API)</option>
                      <option value="gemini-serene-female">Gemini 3.8 — Serene Dhamma Female (API)</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Atmosphere / Temple Mastering</label>
                    <select
                      className="select"
                      style={{ padding: '4px 6px', fontSize: 11.5 }}
                      value={ttsMasterPreset}
                      onChange={(e) => setTtsMasterPreset(e.target.value)}
                    >
                      <option value="dhamma_clean">Clean Dhamma EQ + Light Reverb</option>
                      <option value="temple_rain">Sacred Temple + Soft Rain</option>
                      <option value="deep_monastic">Temple Reverb + Singing Bowl</option>
                      <option value="none">Raw Clean Voice Only</option>
                    </select>
                  </div>
                </div>

                {ttsVoice.startsWith('my-MM-') && (
                  <div className="v3-three-col">
                    <div>
                      <label className="label">Speed ({ttsRate >= 0 ? `+${ttsRate}%` : `${ttsRate}%`})</label>
                      <input
                        type="range"
                        min={-25}
                        max={15}
                        step={1}
                        value={ttsRate}
                        onChange={(e) => setTtsRate(Number(e.target.value))}
                        style={{ width: '100%', accentColor: '#f5c26b' }}
                      />
                    </div>
                    <div>
                      <label className="label">Pitch ({ttsPitch >= 0 ? `+${ttsPitch}Hz` : `${ttsPitch}Hz`})</label>
                      <input
                        type="range"
                        min={-10}
                        max={10}
                        step={1}
                        value={ttsPitch}
                        onChange={(e) => setTtsPitch(Number(e.target.value))}
                        style={{ width: '100%', accentColor: '#f5c26b' }}
                      />
                    </div>
                    <div>
                      <label className="label">Line Pause ({ttsLinePause}s)</label>
                      <input
                        type="range"
                        min={0.2}
                        max={1.2}
                        step={0.05}
                        value={ttsLinePause}
                        onChange={(e) => setTtsLinePause(parseFloat(e.target.value))}
                        style={{ width: '100%', accentColor: '#22d3ee' }}
                      />
                    </div>
                  </div>
                )}

                <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                    {ttsText.trim().length} chars · ~{Math.max(1, Math.ceil(ttsText.trim().length / 45))} cues
                  </span>
                  <button
                    className="btn btn-primary btn-xs"
                    disabled={ttsBusy || !ttsText.trim()}
                    onClick={handleGenerateTts}
                  >
                    <Sparkles size={11} />{' '}
                    {ttsBusy ? 'Generating Voice + Subtitles...' : 'Generate AI Voice MP3 + Auto-SRT'}
                  </button>
                </div>

                {ttsJob && (
                  <div>
                    <div className="row" style={{ justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                      <span style={{ color: ttsJob.status === 'done' ? '#4ade80' : 'var(--gold)' }}>{ttsJob.stage}</span>
                      <strong>{ttsJob.progress || 0}%</strong>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${ttsJob.progress || 0}%` }} />
                    </div>
                  </div>
                )}

                {ttsErr && <div style={{ fontSize: 11, color: '#fca5a5' }}>⚠ {ttsErr}</div>}
              </div>
            )}

            {masterOpen && audio.file && (
              <div
                style={{
                  marginTop: 8,
                  padding: 10,
                  background: 'var(--panel-2)',
                  borderRadius: 7,
                  border: '1px solid rgba(34, 211, 238, 0.45)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <strong style={{ fontSize: 12, color: '#22d3ee' }}>
                    Studio Audio Mastering &amp; Voice Tone (Non-Destructive)
                  </strong>
                  <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>
                    မူရင်း MP3 မပျက်ဘဲ ဖိုင်အသစ်သိမ်းပေးပါမယ်
                  </span>
                </div>

                {/* 1-Click Presets */}
                <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
                  <button className="btn btn-xs" onClick={() => applyMasterPreset('dhamma_clean')}>
                    Clean Dhamma
                  </button>
                  <button className="btn btn-xs" onClick={() => applyMasterPreset('temple_rain')}>
                    Temple + Soft Rain
                  </button>
                  <button className="btn btn-xs" onClick={() => applyMasterPreset('deep_monastic')}>
                    Deep Voice + Bowl
                  </button>
                  <button className="btn btn-xs" onClick={() => applyMasterPreset('bright_clear')}>
                    Bright Clear
                  </button>
                </div>

                {/* Noise Cleanup + Temple Reverb + Warm EQ */}
                <div className="v3-three-col">
                  <div>
                    <label className="label">Noise Cleanup</label>
                    <select
                      className="select"
                      style={{ padding: '4px 6px', fontSize: 11.5 }}
                      value={masterOpts.noiseReduction}
                      onChange={(e) => setMasterOpts((o) => ({ ...o, noiseReduction: e.target.value }))}
                    >
                      <option value="off">Off</option>
                      <option value="light">Light (Clean Hiss)</option>
                      <option value="strong">Strong (Old Tape)</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Temple Reverb</label>
                    <select
                      className="select"
                      style={{ padding: '4px 6px', fontSize: 11.5 }}
                      value={masterOpts.reverb}
                      onChange={(e) => setMasterOpts((o) => ({ ...o, reverb: e.target.value }))}
                    >
                      <option value="off">Off</option>
                      <option value="light">Light Space</option>
                      <option value="temple">Sacred Temple</option>
                      <option value="hall">Grand Hall</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Warm Temple EQ</label>
                    <label className="row" style={{ fontSize: 11.5, cursor: 'pointer', paddingTop: 5 }}>
                      <input
                        type="checkbox"
                        checked={masterOpts.warmEq}
                        onChange={(e) => setMasterOpts((o) => ({ ...o, warmEq: e.target.checked }))}
                      />
                      Warm + Clarity
                    </label>
                  </div>
                </div>

                {/* Soft Natural Ambience Mixer */}
                <div className="v3-two-col">
                  <div>
                    <label className="label">Soft Ambience Mixer (Copyright-Free)</label>
                    <select
                      className="select"
                      style={{ padding: '4px 6px', fontSize: 11.5 }}
                      value={masterOpts.ambience}
                      onChange={(e) => setMasterOpts((o) => ({ ...o, ambience: e.target.value }))}
                    >
                      <option value="none">None (Voice Only)</option>
                      <option value="soft_rain">Soft Rain (မိုးသံမှိန်မှိန်)</option>
                      <option value="temple_breeze">Temple Breeze (လေပြည်ညင်း)</option>
                      <option value="singing_bowl">Singing Bowl Drone (ကြေးစည်)</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Ambience Level ({masterOpts.ambienceDb} dB)</label>
                    <input
                      type="range"
                      min={-34}
                      max={-14}
                      step={1}
                      disabled={masterOpts.ambience === 'none'}
                      value={masterOpts.ambienceDb}
                      onChange={(e) => setMasterOpts((o) => ({ ...o, ambienceDb: Number(e.target.value) }))}
                      style={{ width: '100%', accentColor: '#22d3ee' }}
                    />
                  </div>
                </div>

                {/* Voice Tone (Pitch Semitones) & Speed */}
                <div className="v3-two-col">
                  <div>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <label className="label">
                        Voice Pitch ({masterOpts.pitchSemitones > 0 ? `+${masterOpts.pitchSemitones}` : masterOpts.pitchSemitones} st)
                      </label>
                      {masterOpts.pitchSemitones !== 0 && (
                        <button
                          className="btn btn-xs"
                          style={{ padding: '0 4px', fontSize: 10 }}
                          onClick={() => setMasterOpts((o) => ({ ...o, pitchSemitones: 0 }))}
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <input
                      type="range"
                      min={-4}
                      max={4}
                      step={0.5}
                      value={masterOpts.pitchSemitones}
                      onChange={(e) => setMasterOpts((o) => ({ ...o, pitchSemitones: parseFloat(e.target.value) }))}
                      style={{ width: '100%', accentColor: '#f5c26b' }}
                    />
                    <div style={{ fontSize: 10, color: 'var(--dim)' }}>
                      − Deeper/Calm Voice · 0 Original · + Brighter/Lighter
                    </div>
                  </div>
                  <div>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <label className="label">Tempo / Speed ({masterOpts.speed.toFixed(2)}x)</label>
                      {masterOpts.speed !== 1.0 && (
                        <button
                          className="btn btn-xs"
                          style={{ padding: '0 4px', fontSize: 10 }}
                          onClick={() => setMasterOpts((o) => ({ ...o, speed: 1.0 }))}
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <input
                      type="range"
                      min={0.9}
                      max={1.1}
                      step={0.01}
                      value={masterOpts.speed}
                      onChange={(e) => setMasterOpts((o) => ({ ...o, speed: parseFloat(e.target.value) }))}
                      style={{ width: '100%', accentColor: '#f5c26b' }}
                    />
                    <div style={{ fontSize: 10, color: 'var(--dim)' }}>
                      {masterOpts.speed !== 1.0 && subs.length > 0
                        ? 'ရှိပြီးသား Subtitle timestamps တွေကို အလိုအလျောက် ချိန်ပေးမယ်'
                        : '0.95x Calm Slow · 1.00x Original · 1.05x Slightly Faster'}
                    </div>
                  </div>
                </div>

                {/* Preview 15s + Apply Full Mastering */}
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-xs"
                    disabled={masterPreviewBusy || masterBusy}
                    onClick={handleMasterPreview}
                  >
                    <Play size={11} /> {masterPreviewBusy ? 'Rendering 15s...' : `Preview 15s (from ${fmtTc(currentTime)})`}
                  </button>
                  <button
                    className="btn btn-primary btn-xs"
                    disabled={masterBusy}
                    onClick={handleApplyMaster}
                  >
                    <Sparkles size={11} /> {masterBusy ? 'Mastering Full MP3...' : 'Apply & Save Mastered MP3'}
                  </button>
                </div>

                {masterPreviewUrl && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <span style={{ fontSize: 10.5, color: '#67e8f9' }}>15s Mastered Preview (နားထောင်စစ်ကြည့်ပါ):</span>
                    <audio key={masterPreviewUrl} src={masterPreviewUrl} controls autoPlay style={{ width: '100%', height: 32 }} />
                  </div>
                )}

                {masterJob && (
                  <div>
                    <div className="row" style={{ justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                      <span style={{ color: masterJob.status === 'done' ? '#4ade80' : 'var(--gold)' }}>{masterJob.stage}</span>
                      <strong>{masterJob.progress || 0}%</strong>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${masterJob.progress || 0}%` }} />
                    </div>
                  </div>
                )}

                {masterErr && <div style={{ fontSize: 11, color: '#fca5a5' }}>⚠ {masterErr}</div>}
              </div>
            )}
            {trimOpen && audio.file && (
              <div style={{ marginTop: 8, padding: 8, background: 'var(--panel-2)', borderRadius: 6, border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="row" style={{ justifyContent: 'space-between', fontSize: 11.5 }}>
                  <strong style={{ color: 'var(--gold)' }}>MP3 Trimmer (Start / End ဖြတ်သိမ်း)</strong>
                  <span style={{ color: 'var(--muted)' }}>Playhead: {fmtTc(currentTime)}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <div>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <label className="label">Start (sec)</label>
                      <button className="btn btn-xs" style={{ padding: '1px 5px', fontSize: 10 }} onClick={() => setTrimStartSec(Number(currentTime.toFixed(1)))}>
                        Use Playhead
                      </button>
                    </div>
                    <input type="number" step="0.5" min={0} className="input" style={{ fontSize: 11.5, padding: '4px 6px' }} value={trimStartSec} onChange={(e) => setTrimStartSec(Number(e.target.value) || 0)} />
                  </div>
                  <div>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <label className="label">End (sec)</label>
                      <button className="btn btn-xs" style={{ padding: '1px 5px', fontSize: 10 }} onClick={() => setTrimEndSec(Number(currentTime.toFixed(1)))}>
                        Use Playhead
                      </button>
                    </div>
                    <input type="number" step="0.5" min={1} className="input" style={{ fontSize: 11.5, padding: '4px 6px' }} value={trimEndSec} onChange={(e) => setTrimEndSec(Number(e.target.value) || 0)} />
                  </div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <input
                    className="input"
                    style={{ fontSize: 11.5, padding: '4px 6px' }}
                    value={trimName}
                    onChange={(e) => setTrimName(e.target.value)}
                    placeholder={`${episode.burmeseTitle || 'dhamma'}_trimmed.mp3`}
                  />
                  <button className="btn btn-primary btn-xs" disabled={trimBusy || trimEndSec <= trimStartSec + 1} onClick={handleTrimAudio}>
                    {trimBusy ? 'Trimming...' : `Trim & Save (${Math.max(0, Math.round(trimEndSec - trimStartSec))}s)`}
                  </button>
                </div>
                {trimMsg && (
                  <div style={{ fontSize: 11, color: trimMsg.startsWith('Error') ? '#fca5a5' : '#4ade80' }}>
                    {trimMsg}
                  </div>
                )}
              </div>
            )}
            {audioVerifyResult && (
              <div
                style={{
                  marginTop: 6,
                  padding: '8px 10px',
                  background:
                    audioVerifyResult.matches_expected === false
                      ? 'rgba(239, 68, 68, 0.14)'
                      : audioVerifyResult.matches_expected === true
                        ? 'rgba(34, 197, 94, 0.1)'
                        : 'var(--panel-2)',
                  borderRadius: 6,
                  border: `1px solid ${
                    audioVerifyResult.matches_expected === false
                      ? '#ef4444'
                      : audioVerifyResult.matches_expected === true
                        ? 'rgba(34, 197, 94, 0.45)'
                        : 'var(--border)'
                  }`,
                  fontSize: 11.5,
                  lineHeight: 1.45,
                }}
              >
                <div className="row" style={{ justifyContent: 'space-between', gap: 6 }}>
                  <strong
                    style={{
                      color:
                        audioVerifyResult.matches_expected === false
                          ? '#f87171'
                          : audioVerifyResult.matches_expected === true
                            ? '#4ade80'
                            : 'var(--gold)',
                    }}
                  >
                    {audioVerifyResult.matches_expected === false
                      ? '❌ MISMATCH — အသံဖိုင် မှားနေပါတယ်!'
                      : audioVerifyResult.matches_expected === true
                        ? '✅ MATCH — တရားတော်အသံဖိုင် မှန်ကန်ပါတယ်'
                        : 'Audio Check (45s)'}
                    {audioVerifyResult.detected_title_mm ? ` • ${audioVerifyResult.detected_title_mm}` : ''}
                  </strong>
                  <span style={{ fontSize: 10.5, color: 'var(--muted)' }}>
                    {audioVerifyResult.audio_type ? `${audioVerifyResult.audio_type} • ` : ''}
                    {audioVerifyResult.duration_sec ? fmtTc(audioVerifyResult.duration_sec) : ''}
                    {audioVerifyResult.engine ? ` (${audioVerifyResult.engine})` : ''}
                  </span>
                </div>
                {audioVerifyResult.transcript_preview && (
                  <div className="font-serif-my" style={{ color: 'var(--text)', marginTop: 4, fontSize: 11.5 }}>
                    {audioVerifyResult.transcript_preview}
                  </div>
                )}
                {(audioVerifyResult.warnings || []).map((w, idx) => (
                  <div key={idx} style={{ color: '#fca5a5', marginTop: 3, fontWeight: 600 }}>{w}</div>
                ))}
              </div>
            )}
            {urlImportOpen && (
              <div style={{ marginTop: 8, padding: 8, background: 'var(--panel-2)', borderRadius: 6, border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="row" style={{ gap: 6 }}>
                  <input
                    className="input"
                    style={{ fontSize: 11.5 }}
                    value={mp3UrlInput}
                    onChange={(e) => setMp3UrlInput(e.target.value)}
                    placeholder="https://www.dhammadownload.com/.../*.mp3"
                  />
                  <button className="btn btn-primary btn-xs" disabled={importingUrl || !mp3UrlInput.trim()} onClick={handleImportMp3Url}>
                    {importingUrl ? '...' : 'Fetch'}
                  </button>
                </div>
                {urlImportMsg && (
                  <div style={{ fontSize: 11, color: urlImportMsg.startsWith('Error') ? '#fca5a5' : '#4ade80' }}>
                    {urlImportMsg}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Duration Match Pill */}
          <div
            style={{
              background: 'var(--panel-2)',
              border: '1px solid var(--border)',
              borderRadius: 7,
              padding: '8px 10px',
              fontSize: 11.5,
              color: 'var(--muted)',
            }}
          >
            <strong style={{ color: '#22d3ee' }}>Auto Duration Match:</strong> Animation clip ကို{' '}
            <strong>0.5s Seamless Crossfade Loop</strong> နဲ့ MP3 အရှည် ({fmtTc(totalOutputDuration)}) အတိအကျ
            အလိုအလျောက် ဆက်ညှိပေးပါမယ်။
          </div>

          <div className="row">
            <div style={{ flex: 1 }}>
              <label className="label">Rounds (အခေါက်)</label>
              <select
                className="select"
                value={rounds}
                onChange={(e) => onUpdateEpisode(episode.id, { rounds: Number(e.target.value), _roundsUserSet: true })}
              >
                <option value={1}>1 Round ({fmtTc(duration)})</option>
                <option value={3}>3 Rounds ({fmtLongDur(duration * 3)})</option>
                <option value={9}>9 Rounds — Watch Hour ({fmtLongDur(duration * 9)})</option>
                <option value={27}>27 Rounds — ~1 Hour ({fmtLongDur(duration * 27)})</option>
                <option value={108}>108 Rounds — Long Chanting ({fmtLongDur(duration * 108)})</option>
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label className="label">Template</label>
              <select
                className="select"
                value={episode.templateId || templates[0]?.id || ''}
                onChange={(e) => onUpdateEpisode(episode.id, { templateId: e.target.value })}
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Full Subtitle Box & Typography Studio */}
          <div className="asset-card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 12, color: 'var(--gold)' }}>Subtitle Typography &amp; Box Style</strong>
              <div className="row" style={{ gap: 4 }}>
                {['top', 'center', 'bottom'].map((pos) => (
                  <button
                    key={pos}
                    className={`btn btn-xs ${subStyle.position === pos ? 'btn-primary' : ''}`}
                    onClick={() => setStyle({ position: pos })}
                  >
                    {pos === 'top' ? 'အပေါ်' : pos === 'center' ? 'အလယ်' : 'အောက်'}
                  </button>
                ))}
              </div>
            </div>

            <div className="row">
              <div style={{ flex: 1 }}>
                <label className="label">Font Family</label>
                <select
                  className="select"
                  style={{ padding: '4px 8px', fontSize: 11.5 }}
                  value={subStyle.fontName}
                  onChange={(e) => setStyle({ fontName: e.target.value })}
                >
                  <option value="Padauk">Padauk (Myanmar Standard)</option>
                  <option value="Noto Serif Myanmar">Noto Serif Myanmar</option>
                  <option value="Noto Sans Myanmar">Noto Sans Myanmar</option>
                  <option value="Myanmar Text">Myanmar Text</option>
                </select>
              </div>
              <div>
                <label className="label">Format</label>
                <div className="row" style={{ gap: 4 }}>
                  <button
                    className={`btn btn-xs ${subStyle.bold ? 'btn-primary' : ''}`}
                    onClick={() => setStyle({ bold: !subStyle.bold })}
                    title="Bold"
                    style={{ fontWeight: 800, width: 28 }}
                  >
                    B
                  </button>
                  <button
                    className={`btn btn-xs ${subStyle.italic ? 'btn-primary' : ''}`}
                    onClick={() => setStyle({ italic: !subStyle.italic })}
                    title="Italic"
                    style={{ fontStyle: 'italic', width: 28 }}
                  >
                    I
                  </button>
                </div>
              </div>
              <div>
                <label className="label">Text</label>
                <input
                  type="color"
                  value={subStyle.textColor}
                  onChange={(e) => setStyle({ textColor: e.target.value })}
                  style={{ width: 32, height: 26, border: '1px solid var(--border)', borderRadius: 4, background: 'transparent', cursor: 'pointer' }}
                />
              </div>
              <div>
                <label className="label">Box</label>
                <input
                  type="color"
                  value={subStyle.boxColor}
                  onChange={(e) => setStyle({ boxColor: e.target.value })}
                  style={{ width: 32, height: 26, border: '1px solid var(--border)', borderRadius: 4, background: 'transparent', cursor: 'pointer' }}
                />
              </div>
            </div>

            <div className="row">
              <div style={{ flex: 1 }}>
                <label className="label">Size ({subStyle.fontSize}px)</label>
                <input
                  type="range"
                  min={40}
                  max={90}
                  value={subStyle.fontSize}
                  onChange={(e) => setStyle({ fontSize: Number(e.target.value) })}
                  style={{ width: '100%', accentColor: '#06b6d4' }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">Line Height ({subStyle.lineHeight})</label>
                <input
                  type="range"
                  min={1.3}
                  max={2.3}
                  step={0.05}
                  value={subStyle.lineHeight}
                  onChange={(e) => setStyle({ lineHeight: parseFloat(e.target.value) })}
                  style={{ width: '100%', accentColor: '#06b6d4' }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">Margin V ({subStyle.marginV}px)</label>
                <input
                  type="range"
                  min={24}
                  max={240}
                  value={subStyle.marginV}
                  onChange={(e) => setStyle({ marginV: Number(e.target.value) })}
                  style={{ width: '100%', accentColor: '#06b6d4' }}
                />
              </div>
            </div>

            <div className="row">
              <label className="row" style={{ cursor: 'pointer', fontSize: 11.5 }}>
                <input
                  type="checkbox"
                  checked={subStyle.boxEnabled}
                  onChange={(e) => setStyle({ boxEnabled: e.target.checked })}
                />
                Box
              </label>
              <div style={{ flex: 1 }}>
                <label className="label">Opacity ({Math.round(subStyle.boxOpacity * 100)}%)</label>
                <input
                  type="range"
                  min={0.1}
                  max={0.95}
                  step={0.05}
                  disabled={!subStyle.boxEnabled}
                  value={subStyle.boxOpacity}
                  onChange={(e) => setStyle({ boxOpacity: parseFloat(e.target.value) })}
                  style={{ width: '100%', accentColor: '#06b6d4' }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">Padding ({subStyle.boxPadding}px)</label>
                <input
                  type="range"
                  min={12}
                  max={38}
                  disabled={!subStyle.boxEnabled}
                  value={subStyle.boxPadding}
                  onChange={(e) => setStyle({ boxPadding: Number(e.target.value) })}
                  style={{ width: '100%', accentColor: '#06b6d4' }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">Radius ({subStyle.boxRadius}px)</label>
                <input
                  type="range"
                  min={0}
                  max={22}
                  disabled={!subStyle.boxEnabled}
                  value={subStyle.boxRadius}
                  onChange={(e) => setStyle({ boxRadius: Number(e.target.value) })}
                  style={{ width: '100%', accentColor: '#06b6d4' }}
                />
              </div>
            </div>
          </div>
              </>
            )}

            {rightTab === 'export' && (
              <>
          {/* Quick Multi-Round Repeat Selector (Default 9x for Single Sutta Long Watch-Hour Videos!) */}
          <div className="asset-card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 12, color: 'var(--gold)' }}>Repeat Rounds (အခေါက်ရေ ရွေးရန်)</strong>
              <span className="pill ok" style={{ fontSize: 11 }}>
                Total: {fmtLongDur(totalOutputDuration)} ({rounds}x)
              </span>
            </div>
            <div className="row" style={{ gap: 5 }}>
              {[1, 3, 9, 27, 108].map((r) => (
                <button
                  key={r}
                  className={`btn btn-xs ${rounds === r ? 'btn-primary' : ''}`}
                  style={{ flex: 1, fontWeight: r === 9 ? 700 : 500 }}
                  onClick={() => onUpdateEpisode(episode.id, { rounds: r, _roundsUserSet: true })}
                >
                  {r}x{r === 9 ? ' ⭐' : ''}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>
              {rounds > 1
                ? `✅ Round 1 ကို Subtitle အပြည့် render ပြီး ${rounds} ခေါက် (${fmtLongDur(totalOutputDuration)}) ကို 0ms drift နဲ့ အလိုအလျောက် ဆက်ပေးပါမယ်။`
                : '💡 တစ်သုတ်ချင်း video တွေအတွက် 9x (၉ ခေါက် ~20–30 min) ရွေးထုတ်ရင် YouTube Watch Hour အများကြီး ပိုတက်ပါတယ်။'}
            </div>
          </div>

          {/* Pre-Export Subtitle Quality Gate (Prevents Thai typos, >6s drift, or 4-line box overflow!) */}
          {subs.length > 0 && (
            <div
              className="asset-card"
              style={{
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                borderColor:
                  qaStats.foreignCount > 0 || qaStats.longTextCount > 0 || qaStats.warnIndices.length > 0
                    ? 'rgba(245, 158, 11, 0.5)'
                    : 'rgba(34, 197, 94, 0.45)',
              }}
            >
              <strong style={{ fontSize: 12, color: qaStats.warnIndices.length ? '#fcd34d' : '#4ade80' }}>
                {qaStats.warnIndices.length === 0
                  ? '✅ Pre-Export Subtitle Quality: 100% Clean!'
                  : `⚠ Pre-Export Quality Check: ${qaStats.warnIndices.length} issue(s) found`}
              </strong>
              <div className="row" style={{ gap: 5, fontSize: 11 }}>
                <span className={`pill ${qaStats.foreignCount === 0 ? 'ok' : ''}`}>
                  {qaStats.foreignCount === 0 ? '✅ 0 Thai/Foreign' : `⚠ ${qaStats.foreignCount} Foreign/Thai`}
                </span>
                <span className={`pill ${qaStats.longTextCount === 0 ? 'ok' : ''}`}>
                  {qaStats.longTextCount === 0 ? '✅ 0 Box Overflow' : `⚠ ${qaStats.longTextCount} Too Long (>76ch)`}
                </span>
                <span className={`pill ${qaStats.coveragePct >= 90 ? 'ok' : ''}`}>Coverage: {qaStats.coveragePct}%</span>
              </div>
              {(qaStats.foreignCount > 0 || qaStats.longTextCount > 0 || qaStats.warnIndices.length > 0) && (
                <div className="row" style={{ gap: 6, marginTop: 2 }}>
                  {qaStats.foreignCount > 0 && (
                    <button className="btn btn-primary btn-xs" disabled={cleanPaliBusy} onClick={runCleanPaliProofread}>
                      {cleanPaliBusy ? 'Fixing...' : 'Fix Thai/Pali Typos'}
                    </button>
                  )}
                  <button className="btn btn-xs" style={{ borderColor: '#34d399', color: '#6ee7b7' }} disabled={auditBusy} onClick={runAutoAuditAndFix}>
                    <Wand2 size={11} /> {auditBusy ? 'Fixing...' : 'Auto-Audit & Fix All'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Resolution & Bitrate Selector (Prevents 680MB bloated MP4s) */}
          <div className="asset-card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 12, color: 'var(--gold)' }}>Resolution &amp; Bitrate Cap</strong>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>5-Point Frame Check Gate ON</span>
            </div>
            <div className="row" style={{ gap: 6 }}>
              {[
                { id: '1080p', label: '1080p Full HD (~5 Mbps)' },
                { id: '720p', label: '720p Compact (~2.5 Mbps)' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  className={`btn btn-xs ${exportResolution === opt.id ? 'btn-primary' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => setExportResolution(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 1-Click Export (Blocked automatically if foreign_chars > 0) */}
          <button
            className="btn btn-primary"
            style={{
              width: '100%',
              padding: '10px 14px',
              background: qaStats.foreignCount > 0 ? '#7f1d1d' : 'linear-gradient(135deg, #d97706, #f5c26b)',
              color: qaStats.foreignCount > 0 ? '#fecaca' : '#181004',
              borderColor: qaStats.foreignCount > 0 ? '#ef4444' : '#f5c26b',
            }}
            disabled={!anim.file || !audio.file || exporting || qaStats.foreignCount > 0}
            onClick={startExport}
          >
            <Film size={15} />{' '}
            {qaStats.foreignCount > 0
              ? `Blocked: Fix ${qaStats.foreignCount} Foreign/Thai Cue(s) First`
              : exporting
                ? `Composing ${exportResolution} MP4...`
                : `Export ${exportResolution} Dhamma MP4 (${rounds}x)`}
          </button>

          {exportJob && (
            <div className="asset-card" style={{ padding: 10 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 11.5, color: 'var(--gold)' }}>{exportJob.stage}</span>
                <span style={{ fontSize: 11.5, fontWeight: 700 }}>{exportJob.progress}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${exportJob.progress || 0}%` }} />
              </div>
              {exportJob.error && <div style={{ color: '#fca5a5', fontSize: 11.5, marginTop: 6 }}>{exportJob.error}</div>}
            </div>
          )}

          {/* INSTANT IN-BROWSER FINAL RESULT PLAYER + 5-POINT FRAME-CHECK SHEET */}
          {(exportJob?.outputs?.finalVideoUrl || episode.export?.videoUrl) && (
            <div className="asset-card" style={{ padding: 10, borderColor: 'rgba(34, 197, 94, 0.4)' }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <span className="pill ok" style={{ fontSize: 11 }}>
                  Final {exportJob?.meta?.resolutionLabel || episode.export?.resolutionLabel || exportResolution} Ready
                  {(exportJob?.meta?.fileSizeBytes || episode.export?.fileSizeBytes)
                    ? ` · ${((exportJob?.meta?.fileSizeBytes || episode.export?.fileSizeBytes) / 1048576).toFixed(1)} MB`
                    : ''}
                </span>
                {onOpenPublish && (
                  <button className="btn btn-gold btn-xs" onClick={onOpenPublish}>
                    Publish to YouTube →
                  </button>
                )}
              </div>
              <video
                key={exportJob?.outputs?.finalVideoUrl || episode.export?.videoUrl}
                src={exportJob?.outputs?.finalVideoUrl || episode.export?.videoUrl}
                controls
                playsInline
                style={{ width: '100%', aspectRatio: '16/9', borderRadius: 6, background: '#000', display: 'block' }}
              />
              <div className="row" style={{ marginTop: 8, flexWrap: 'wrap', gap: 6 }}>
                <a
                  className="btn btn-xs"
                  href={exportJob?.outputs?.downloadVideoUrl || episode.export?.downloadVideoUrl || episode.export?.videoUrl}
                  download
                >
                  <Download size={12} /> Download MP4
                </a>
                {(exportJob?.outputs?.downloadMySrtUrl || episode.export?.mySrtUrl) && (
                  <a className="btn btn-xs" href={exportJob?.outputs?.downloadMySrtUrl || episode.export?.mySrtUrl} download>
                    <Download size={12} /> MY .SRT
                  </a>
                )}
                {(exportJob?.outputs?.downloadEnSrtUrl || episode.export?.enSrtUrl) && (
                  <a className="btn btn-xs" href={exportJob?.outputs?.downloadEnSrtUrl || episode.export?.enSrtUrl} download>
                    <Download size={12} /> EN .SRT
                  </a>
                )}
                <a className="btn btn-xs" href={`/api/episodes/${encodeURIComponent(episode.id)}/proofread-list`} download>
                  <Download size={12} /> Proofread List (.txt)
                </a>
              </div>

              {(exportJob?.outputs?.frameCheckSheetUrl || episode.export?.frameCheckSheetUrl) && (
                <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                    <strong style={{ fontSize: 11.5, color: '#34d399' }}>
                      ✅ 5-Point Frame-Check Sheet (10s · 25% · 50% · 75% · end-10s)
                    </strong>
                    <a
                      className="btn btn-xs"
                      href={exportJob?.outputs?.frameCheckSheetUrl || episode.export?.frameCheckSheetUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open Full Size
                    </a>
                  </div>
                  <img
                    src={exportJob?.outputs?.frameCheckSheetUrl || episode.export?.frameCheckSheetUrl}
                    alt="5-point burned-in frame check contact sheet"
                    style={{ width: '100%', borderRadius: 6, border: '1px solid var(--border)', display: 'block' }}
                  />
                </div>
              )}
            </div>
          )}

          {/* 9:16 YOUTUBE SHORTS VERTICAL EXPORT (1080x1920) */}
          <div className="asset-card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 12, color: '#22d3ee' }}>9:16 YouTube Shorts Export (1080×1920)</strong>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>Vertical Funnel</span>
            </div>

            <div className="v3-three-col">
              <div>
                <label className="label">Start (sec)</label>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, Math.floor(duration - 10))}
                  className="input"
                  style={{ padding: '4px 8px', fontSize: 12 }}
                  value={shortStart}
                  onChange={(e) => setShortStart(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <label className="label">Length</label>
                <select
                  className="select"
                  style={{ padding: '4px 8px', fontSize: 12 }}
                  value={shortDur}
                  onChange={(e) => setShortDur(Number(e.target.value))}
                >
                  <option value={30}>30 sec</option>
                  <option value={45}>45 sec</option>
                  <option value={58}>58 sec (Max)</option>
                </select>
              </div>
              <div>
                <label className="label">Crop Focus</label>
                <select
                  className="select"
                  style={{ padding: '4px 8px', fontSize: 12 }}
                  value={shortCrop}
                  onChange={(e) => setShortCrop(e.target.value)}
                >
                  <option value="right">Right (Buddha)</option>
                  <option value="center">Center</option>
                  <option value="left">Left</option>
                </select>
              </div>
            </div>

            <div>
              <label className="label">Last 4.5s CTA Text (Optional)</label>
              <input
                className="input"
                style={{ padding: '4px 8px', fontSize: 12 }}
                value={shortCta}
                onChange={(e) => setShortCta(e.target.value)}
                placeholder="တရားတော်အပြည့်အစုံ ကြည့်ရန် ⬇"
              />
            </div>

            <button
              className="btn btn-xs"
              style={{ width: '100%', padding: '8px 10px', borderColor: '#22d3ee', color: '#22d3ee' }}
              disabled={!anim.file || !audio.file || exportingShort}
              onClick={startShortExport}
            >
              <Film size={13} /> {exportingShort ? 'Exporting 9:16 Short...' : `Export 9:16 YouTube Short (${shortDur}s)`}
            </button>

            {shortJob && (
              <div style={{ marginTop: 4 }}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontSize: 11, color: '#22d3ee' }}>{shortJob.stage}</span>
                  <span style={{ fontSize: 11, fontWeight: 700 }}>{shortJob.progress || 0}%</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${shortJob.progress || 0}%` }} />
                </div>
                {shortJob.error && <div style={{ color: '#fca5a5', fontSize: 11, marginTop: 4 }}>{shortJob.error}</div>}
                {shortJob.status === 'done' && shortJob.outputs?.finalVideoUrl && (
                  <div style={{ marginTop: 8, display: 'flex', gap: 10, alignItems: 'center' }}>
                    <video
                      key={shortJob.outputs.finalVideoUrl}
                      src={shortJob.outputs.finalVideoUrl}
                      controls
                      playsInline
                      style={{ width: 120, aspectRatio: '9/16', borderRadius: 6, background: '#000' }}
                    />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <span className="pill ok" style={{ fontSize: 11 }}>1080×1920 Short Ready</span>
                      <a className="btn btn-primary btn-xs" href={shortJob.outputs.downloadVideoUrl} download>
                        <Download size={12} /> Download 9:16 MP4
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
              </>
            )}

            {rightTab === 'subtitles' && (
              <>
        {/* CLEAN SUBTITLES TOOLBAR: 2 Primary Actions + Collapsible More Tools */}
        <div className="row" style={{ justifyContent: 'space-between', gap: 6 }}>
          <div className="row" style={{ gap: 5, flex: 1 }}>
            <button
              className="btn btn-xs"
              style={{
                background: 'linear-gradient(135deg, #0ea5e9, #6366f1)',
                color: '#fff',
                borderColor: '#38bdf8',
                fontWeight: 700,
              }}
              disabled={!audio.file || aiSrtBusy}
              onClick={runAiSrt}
              title="1-Click Bulletproof AI SRT (1.5m chunks + Auto Pali Proofread + Auto-Split)"
            >
              <Sparkles size={12} /> {aiSrtBusy ? 'Generating...' : '1-Click AI SRT'}
            </button>
            <button
              className="btn btn-xs"
              style={{
                background: 'linear-gradient(135deg, #059669, #10b981)',
                color: '#fff',
                borderColor: '#34d399',
                fontWeight: 700,
              }}
              disabled={!audio.file || !subs.length || auditBusy}
              onClick={runAutoAuditAndFix}
              title="Auto-split >6s/>76ch cues + acoustic timing snap + audit"
            >
              <Wand2 size={12} /> {auditBusy ? 'Fixing...' : 'Auto-Fix All'}
            </button>
            <button
              className={`btn btn-xs ${moreToolsOpen ? 'btn-primary' : ''}`}
              onClick={() => setMoreToolsOpen((v) => !v)}
            >
              Tools {moreToolsOpen ? '▴' : '▾'}
            </button>
          </div>
          <button
            className={`btn btn-xs ${autoFollow ? 'btn-primary' : ''}`}
            onClick={() => setAutoFollow((v) => !v)}
            title="Auto-scroll subtitle list to follow video"
          >
            Sync: {autoFollow ? 'ON' : 'OFF'}
          </button>
        </div>

        {moreToolsOpen && (
          <div
            className="asset-card"
            style={{ padding: 8, display: 'flex', flexWrap: 'wrap', gap: 5, background: 'var(--panel-2)' }}
          >
            <button
              className={`btn btn-xs ${rangeOpen ? 'btn-primary' : ''}`}
              disabled={!audio.file || rangeBusy}
              onClick={() => setRangeOpen((v) => !v)}
            >
              {rangeBusy ? 'Fixing Range...' : 'Fix Time Range'}
            </button>
            <button
              className="btn btn-xs"
              disabled={!subs.length || cleanPaliBusy}
              onClick={runCleanPaliProofread}
            >
              {cleanPaliBusy ? 'Cleaning...' : 'Fix Pali / Typos'}
            </button>
            <label className="btn btn-xs" style={{ cursor: 'pointer' }}>
              <Upload size={11} /> Upload .SRT
              <input
                type="file"
                accept=".srt,.vtt,.txt,.json"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadSrtFile(f);
                  e.target.value = '';
                }}
              />
            </label>
            <button className={`btn btn-xs ${importOpen ? 'btn-primary' : ''}`} onClick={() => setImportOpen((v) => !v)}>
              <FileText size={11} /> Paste / Split MP3
            </button>
            <button className="btn btn-xs" onClick={openGeminiWebWithPrompt}>
              <ExternalLink size={11} /> {copiedPrompt ? 'Copied!' : 'Gemini Web'}
            </button>
            <button className={`btn btn-xs ${keyOpen ? 'btn-primary' : ''}`} onClick={() => setKeyOpen((v) => !v)}>
              <KeyRound size={11} /> {hasGeminiKey ? 'API Ready' : 'API Key'}
            </button>
            <button className="btn btn-xs" onClick={copyMasterBrainMcpPrompt}>
              <Copy size={11} /> {copiedMcpPrompt ? 'Copied!' : 'MCP'}
            </button>
            <button
              className="btn btn-xs"
              onClick={() =>
                setSegments(
                  subs.map((s) => ({
                    ...s,
                    start: Number(Math.max(0, s.start - 0.2).toFixed(1)),
                    end: Number(Math.max(0.2, s.end - 0.2).toFixed(1)),
                  }))
                )
              }
            >
              <ArrowLeftRight size={11} /> -0.2s
            </button>
            <button
              className="btn btn-xs"
              onClick={() =>
                setSegments(
                  subs.map((s) => ({
                    ...s,
                    start: Number((s.start + 0.2).toFixed(1)),
                    end: Number((s.end + 0.2).toFixed(1)),
                  }))
                )
              }
            >
              +0.2s
            </button>
            <button
              className="btn btn-xs"
              onClick={() => {
                const last = subs[subs.length - 1];
                const st = last ? Number((last.end + 0.1).toFixed(1)) : 1.0;
                setSegments([...subs, { id: `seg-${Date.now()}`, start: st, end: Number((st + 3.5).toFixed(1)), pali: '', en: '' }]);
              }}
            >
              <Plus size={11} /> Add
            </button>
          </div>
        )}

        {keyOpen && (
          <div className="asset-card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6, borderColor: 'rgba(56, 189, 248, 0.45)' }}>
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 12, color: '#38bdf8' }}>
                1-Click AI SRT — Gemini API Key {hasGeminiKey ? `(Saved: ${maskedKey})` : '(Not set yet)'}
              </strong>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                Supports AQ.Ab8RN6... &amp; AIzaSy... keys (gemini-3.5-flash / flash-lite)
              </span>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <input
                type="password"
                className="input"
                style={{ fontSize: 12, padding: '5px 8px' }}
                placeholder="Paste Gemini API Key..."
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
              />
              <button className="btn btn-primary btn-xs" disabled={keySaving || !keyInput.trim()} onClick={saveGeminiApiKey}>
                {keySaving ? 'Saving...' : 'Save Key'}
              </button>
              <button className="btn btn-xs" onClick={() => setKeyOpen(false)}>Close</button>
            </div>
          </div>
        )}

        {rangeOpen && (
          <div className="asset-card" style={{ padding: 8, display: 'flex', flexDirection: 'column', gap: 6, borderColor: 'rgba(245, 194, 107, 0.45)' }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong style={{ fontSize: 11.5, color: 'var(--gold)' }}>
                1-Min Precision Re-Transcribe Range (ဥပမာ မိနစ် 50 မှ 63 အထိပဲ ပြန်ထုတ်ရန်)
              </strong>
              <button className="btn btn-xs" onClick={() => setRangeOpen(false)}>Close</button>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <label className="label" style={{ margin: 0 }}>Start (min):</label>
              <input
                type="number"
                min={0}
                max={Math.ceil(duration / 60)}
                className="input"
                style={{ width: 66, padding: '4px 6px', fontSize: 12 }}
                value={rangeStartMin}
                onChange={(e) => setRangeStartMin(Number(e.target.value) || 0)}
              />
              <label className="label" style={{ margin: 0 }}>End (min):</label>
              <input
                type="number"
                min={1}
                max={Math.ceil(duration / 60)}
                className="input"
                style={{ width: 66, padding: '4px 6px', fontSize: 12 }}
                value={rangeEndMin}
                onChange={(e) => setRangeEndMin(Number(e.target.value) || 1)}
              />
              <button
                className="btn btn-primary btn-xs"
                disabled={rangeBusy || rangeEndMin <= rangeStartMin}
                onClick={runRetranscribeRange}
              >
                <Sparkles size={11} /> {rangeBusy ? 'Re-transcribing...' : `Re-Transcribe ${rangeStartMin}m–${rangeEndMin}m`}
              </button>
            </div>
          </div>
        )}

        {aiSrtJob && (aiSrtBusy || rangeBusy || cleanPaliBusy || aiSrtJob.status === 'done') && (
          <div className="asset-card" style={{ padding: 8, borderColor: aiSrtJob.status === 'done' ? 'rgba(74, 222, 128, 0.4)' : 'rgba(56, 189, 248, 0.4)' }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ fontSize: 11.5, color: aiSrtJob.status === 'done' ? '#4ade80' : '#38bdf8' }}>
                {aiSrtJob.stage}
              </span>
              <span style={{ fontSize: 11.5, fontWeight: 700 }}>{aiSrtJob.progress || 0}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${aiSrtJob.progress || 0}%` }} />
            </div>
          </div>
        )}
        {aiSrtErr && (
          <div style={{ color: '#fca5a5', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertCircle size={14} /> {aiSrtErr}
          </div>
        )}

        {auditErr && (
          <div style={{ color: '#fca5a5', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertCircle size={14} /> {auditErr}
          </div>
        )}

        {/* Full-File Acoustic Audit Report Card */}
        {auditReport?.summary && (
          <div
            className="asset-card"
            style={{
              padding: 9,
              display: 'flex',
              flexDirection: 'column',
              gap: 7,
              borderColor: 'rgba(16, 185, 129, 0.45)',
              background: 'rgba(16, 185, 129, 0.06)',
            }}
          >
            <div className="row" style={{ justifyContent: 'space-between', gap: 6 }}>
              <strong style={{ fontSize: 12, color: (auditReport.summary.foreign_chars > 0 || auditReport.missing_ranges_gt_10s?.length > 0) ? '#fca5a5' : '#34d399' }}>
                {(auditReport.summary.foreign_chars > 0 || auditReport.missing_ranges_gt_10s?.length > 0)
                  ? '⚠ Full-File Acoustic Audit — Gate Warnings'
                  : '✅ Full-File Acoustic Audit & Auto-Fix Report'}
              </strong>
              <div className="row" style={{ gap: 4 }}>
                <a className="btn btn-xs" href={`/api/episodes/${encodeURIComponent(episode.id)}/proofread-list`} download>
                  <Download size={11} /> Proofread List (.txt)
                </a>
                <button className="btn btn-xs" onClick={() => setAuditReport(null)}>Hide</button>
              </div>
            </div>
            <div className="row" style={{ gap: 5, fontSize: 11, flexWrap: 'wrap' }}>
              <span className={`pill ${(auditReport.summary.coverage_pct ?? auditReport.summary.vocal_coverage_pct) >= 95 ? 'ok' : ''}`}>
                Coverage: {auditReport.summary.coverage_pct ?? auditReport.summary.vocal_coverage_pct}% (Vocal {auditReport.summary.vocal_coverage_pct}%)
              </span>
              <span className={`pill ${(auditReport.summary.foreign_chars ?? 0) === 0 ? 'ok' : ''}`} style={(auditReport.summary.foreign_chars ?? 0) > 0 ? { borderColor: '#ef4444', color: '#fca5a5' } : undefined}>
                Foreign: {auditReport.summary.foreign_chars ?? 0}
              </span>
              <span className={`pill ${(auditReport.summary.overlap_count ?? 0) === 0 ? 'ok' : ''}`}>
                Overlaps: {auditReport.summary.overlap_count ?? 0}
              </span>
              <span className="pill ok">
                &gt;6.5s Fixed: {auditReport.summary.long_before} → {auditReport.summary.long_after} (Max {auditReport.summary.max_cue_sec ?? 0}s)
              </span>
              <span className="pill">
                Gaps &gt;3s: {auditReport.summary.gaps_gt_3s_count ?? 0}
              </span>
              <span className="pill">
                Pali Notes: {auditReport.summary.unknown_pali_tokens_count ?? 0}
              </span>
            </div>

            {auditReport.missing_ranges_gt_10s?.length > 0 && (
              <div style={{ fontSize: 11, color: '#fca5a5' }}>
                <strong>❌ Coverage Gate: {auditReport.missing_ranges_gt_10s.length} Missing Vocal Range(s) &gt;10s:</strong>
                <div className="row" style={{ gap: 4, marginTop: 4 }}>
                  {auditReport.missing_ranges_gt_10s.map((g, i) => (
                    <button
                      key={`m10-${i}`}
                      className="btn btn-xs"
                      style={{ padding: '2px 6px', fontSize: 10.5, borderColor: '#ef4444', color: '#fca5a5' }}
                      onClick={() => seekAndPlay(g.start, true)}
                    >
                      ▶ {fmtTc(g.start)}–{fmtTc(g.end)} ({g.speechSec ?? g.gapSec ?? Math.round(g.end - g.start)}s)
                    </button>
                  ))}
                </div>
              </div>
            )}

            {auditReport.foreign_script_cues?.length > 0 && (
              <div style={{ fontSize: 11, color: '#fde68a' }}>
                <div className="row" style={{ justifyContent: 'space-between', gap: 6 }}>
                  <strong>⚠ {auditReport.foreign_script_cues.length} Foreign/Thai Script Cues detected (e.g. อัต):</strong>
                  <button className="btn btn-primary btn-xs" disabled={cleanPaliBusy} onClick={runCleanPaliProofread}>
                    <Sparkles size={11} /> {cleanPaliBusy ? 'Fixing...' : 'Auto-Fix All with AI'}
                  </button>
                </div>
                <div className="row" style={{ gap: 4, marginTop: 4 }}>
                  {auditReport.foreign_script_cues.slice(0, 10).map((c) => (
                    <button
                      key={`fs-${c.index}`}
                      className="btn btn-xs"
                      style={{ padding: '2px 6px', fontSize: 10.5, borderColor: '#f59e0b', color: '#fde68a' }}
                      onClick={() => seekAndPlay(c.start, true)}
                    >
                      ▶ #{c.index} ({fmtTc(c.start)})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {auditReport.silent_cues?.length > 0 && (
              <div style={{ fontSize: 11, color: '#fcd34d' }}>
                <strong>⚠ {auditReport.silent_cues.length} Cues in Low Volume / Possible Drift (click to inspect):</strong>
                <div className="row" style={{ gap: 4, marginTop: 4 }}>
                  {auditReport.silent_cues.slice(0, 12).map((c) => (
                    <button
                      key={`${c.index}-${c.start}`}
                      className="btn btn-xs"
                      style={{ padding: '2px 6px', fontSize: 10.5, borderColor: '#f59e0b', color: '#fde68a' }}
                      onClick={() => seekAndPlay(c.start, true)}
                    >
                      ▶ #{c.index} ({fmtTc(c.start)})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {auditReport.missing_speech_gaps?.length > 0 && (
              <div style={{ fontSize: 11, color: '#fca5a5' }}>
                <div className="row" style={{ justifyContent: 'space-between', gap: 6 }}>
                  <strong>⚠ {auditReport.missing_speech_gaps.length} Missing Speech Gaps (real chanting with no subtitle):</strong>
                  {hasGeminiKey && (
                    <button
                      className="btn btn-primary btn-xs"
                      disabled={fillGapsBusy}
                      onClick={runFillMissingGaps}
                    >
                      <Sparkles size={11} /> {fillGapsBusy ? 'Filling Gaps with AI...' : `Fill ${auditReport.missing_speech_gaps.length} Gaps with AI`}
                    </button>
                  )}
                </div>
                <div className="row" style={{ gap: 4, marginTop: 4 }}>
                  {auditReport.missing_speech_gaps.slice(0, 12).map((g, i) => (
                    <button
                      key={i}
                      className="btn btn-xs"
                      style={{ padding: '2px 6px', fontSize: 10.5, borderColor: '#ef4444', color: '#fca5a5' }}
                      onClick={() => seekAndPlay(g.start, true)}
                    >
                      ▶ {fmtTc(g.start)}–{fmtTc(g.end)} ({g.speechSec}s vocal)
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {importOkMsg && (
          <div style={{ color: '#4ade80', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={14} /> {importOkMsg}
          </div>
        )}
        {importErr && !importOpen && (
          <div style={{ color: '#fca5a5', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertCircle size={14} /> {importErr}
          </div>
        )}

        {/* Gemini Web Chat Helper (Download/Split MP3 + Paste SRT + Append Offset — Zero API) */}
        {importOpen && (
          <div className="asset-card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 10, borderColor: 'rgba(245, 194, 107, 0.35)' }}>
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
              <strong style={{ fontSize: 12.5, color: 'var(--gold)' }}>
                Gemini Web Chat SRT Workflow (API မလို / အခမဲ့)
              </strong>
              <div className="row" style={{ gap: 6 }}>
                {audio.url && (
                  <a className="btn btn-xs" href={audio.url} download>
                    <Download size={11} /> Download Full MP3
                  </a>
                )}
                <button className="btn btn-primary btn-xs" onClick={openGeminiWebWithPrompt}>
                  <Sparkles size={11} /> {copiedPrompt ? 'Copied!' : 'Copy Prompt & Open Gemini'}
                </button>
              </div>
            </div>

            {/* Optional: Split very long MP3 into downloadable chunks */}
            {audio.file && (
              <div style={{ padding: 8, background: 'var(--panel-2)', borderRadius: 6, border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                    <strong>Optional Split:</strong> ဖိုင်ရှည်လွန်းရင် ({fmtTc(duration)}) Gemini Web အတွက် အပိုင်းခွဲဒေါင်းနိုင်ပါတယ်
                  </span>
                  <div className="row" style={{ gap: 6 }}>
                    <select
                      className="select"
                      style={{ padding: '3px 6px', fontSize: 11.5, width: 'auto' }}
                      value={chunkMinutes}
                      onChange={(e) => setChunkMinutes(Number(e.target.value))}
                    >
                      <option value={8}>8 min / part</option>
                      <option value={10}>10 min / part</option>
                      <option value={12}>12 min / part</option>
                      <option value={15}>15 min / part</option>
                    </select>
                    <button className="btn btn-xs btn-primary" disabled={splitBusy} onClick={handleSplitChunks}>
                      {splitBusy ? 'Splitting...' : 'Split MP3 Chunks'}
                    </button>
                  </div>
                </div>

                {splitErr && <div style={{ color: '#fca5a5', fontSize: 11 }}>{splitErr}</div>}

                {audioChunks.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 6 }}>
                    {audioChunks.map((ch) => (
                      <div
                        key={ch.index}
                        style={{
                          padding: '6px 8px',
                          borderRadius: 6,
                          background: importOffsetSec === ch.startSec ? 'rgba(6, 182, 212, 0.14)' : 'rgba(255,255,255,0.03)',
                          border: `1px solid ${importOffsetSec === ch.startSec ? '#22d3ee' : 'var(--border)'}`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 5,
                        }}
                      >
                        <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text)' }}>{ch.label}</div>
                        <div className="row" style={{ gap: 5 }}>
                          <a className="btn btn-xs" href={ch.downloadUrl} download>
                            <Download size={10} /> MP3 ({(ch.bytes / 1048576).toFixed(1)}MB)
                          </a>
                          <button
                            className={`btn btn-xs ${importOffsetSec === ch.startSec ? 'btn-primary' : ''}`}
                            onClick={() => {
                              setImportOffsetSec(ch.startSec);
                              setImportMode(ch.index === 1 && subs.length === 0 ? 'replace' : 'append');
                            }}
                          >
                            Offset +{Math.round(ch.startSec)}s
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Paste SRT / JSON OR Upload .srt file with Replace/Append + Offset */}
            <textarea
              className="textarea"
              rows={4}
              placeholder='Gemini Web Chat က ထုတ်ပေးတဲ့ .srt ဖိုင်ကို အပေါ်က "Upload .SRT File" နဲ့ တိုက်ရိုက်တင်ပါ — သို့မဟုတ် .srt / JSON text ကို ဒီမှာ Paste ထည့်ပါ...'
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
            {importErr && <div style={{ color: '#fca5a5', fontSize: 11.5 }}>{importErr}</div>}

            <div className="row" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <div className="row" style={{ gap: 5 }}>
                <label className="label" style={{ margin: 0 }}>Mode:</label>
                <select
                  className="select"
                  style={{ padding: '4px 6px', fontSize: 11.5, width: 'auto' }}
                  value={importMode}
                  onChange={(e) => setImportMode(e.target.value)}
                >
                  <option value="replace">Replace All Subtitles</option>
                  <option value="append">Append to Existing ({subs.length} segs)</option>
                </select>
              </div>
              <div className="row" style={{ gap: 5 }}>
                <label className="label" style={{ margin: 0 }}>Time Offset (sec):</label>
                <input
                  type="number"
                  step="1"
                  className="input"
                  style={{ width: 86, padding: '4px 6px', fontSize: 11.5 }}
                  value={importOffsetSec}
                  onChange={(e) => setImportOffsetSec(Number(e.target.value) || 0)}
                />
              </div>
              <button
                className="btn btn-primary btn-xs"
                onClick={() => {
                  try {
                    if (parseAndLoadSrtOrJson(importText, importMode, importOffsetSec)) {
                      setImportText('');
                      if (importMode === 'replace') setImportOpen(false);
                    }
                  } catch (e) {
                    setImportErr(e.message);
                  }
                }}
              >
                {importMode === 'append' ? `Append (+${Math.round(importOffsetSec)}s) to Waveform` : 'Load into Waveform'}
              </button>
              <button className="btn btn-xs" onClick={() => setImportOpen(false)}>
                Close
              </button>
            </div>
          </div>
        )}

        {/* Clean Search Input */}
        <div style={{ position: 'relative' }}>
          <Search size={12} style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
          <input
            className="input"
            style={{ padding: '5px 8px 5px 26px', fontSize: 12 }}
            placeholder="စာသား သို့မဟုတ် #နံပါတ် ရှာရန် (ဥပမာ #50)..."
            value={subSearch}
            onChange={(e) => setSubSearch(e.target.value)}
          />
        </div>

        <div className="v3-sub-list">
          {filteredSubs.map(({ s, idx }) => {
            const segDur = Number((s.end - s.start).toFixed(2));
            const prevGap = idx > 0 ? Number((s.start - subs[idx - 1].end).toFixed(2)) : 0;
            const tooLong = segDur > 6.0;
            const bigGap = prevGap > 3.0;
            const hasWarn = tooLong || bigGap;
            const isCurrent = idx === displayIdx;
            return (
              <div
                key={s.id || idx}
                ref={(el) => {
                  if (el) subRowRefs.current[idx] = el;
                }}
                className="v3-sub-row"
                style={{
                  background: isCurrent
                    ? 'rgba(245, 194, 107, 0.16)'
                    : hasWarn
                      ? 'rgba(239, 68, 68, 0.12)'
                      : 'var(--panel-2)',
                  border: `1px solid ${isCurrent ? 'var(--gold)' : hasWarn ? '#ef4444' : 'var(--border)'}`,
                }}
              >
                <button className="btn btn-primary btn-xs" onClick={() => seekAndPlay(s.start, true)}>
                  <Play size={10} /> #{idx + 1}
                </button>
                <input
                  type="number"
                  step="0.1"
                  className="input"
                  style={{ padding: '4px 5px', fontSize: 11, width: 64 }}
                  value={s.start}
                  onChange={(e) =>
                    setSegments(subs.map((x, i) => (i === idx ? { ...x, start: parseFloat(e.target.value) || 0 } : x)))
                  }
                />
                <input
                  type="number"
                  step="0.1"
                  className="input"
                  style={{ padding: '4px 5px', fontSize: 11, width: 64 }}
                  value={s.end}
                  onChange={(e) =>
                    setSegments(subs.map((x, i) => (i === idx ? { ...x, end: parseFloat(e.target.value) || 0 } : x)))
                  }
                />
                <input
                  className="input font-serif-my v3-sub-text-input"
                  style={{ padding: '4px 8px', fontSize: 12.5 }}
                  value={s.pali}
                  onChange={(e) =>
                    setSegments(subs.map((x, i) => (i === idx ? { ...x, pali: e.target.value } : x)))
                  }
                />
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: hasWarn ? 700 : 400,
                    color: hasWarn ? '#f87171' : 'var(--muted)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {tooLong ? `⚠ ${segDur}s` : bigGap ? `⚠ +${prevGap}s` : `${segDur}s`}
                </span>
                <div className="v3-sub-actions">
                  <button className="btn btn-xs" onClick={() => splitSeg(idx)} title="Split">
                    <Scissors size={11} />
                  </button>
                  <button className="btn btn-xs" disabled={idx >= subs.length - 1} onClick={() => mergeWithNext(idx)} title="Merge">
                    <Merge size={11} />
                  </button>
                  <button className="btn btn-xs btn-danger" onClick={() => setSegments(subs.filter((_, i) => i !== idx))}>
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
