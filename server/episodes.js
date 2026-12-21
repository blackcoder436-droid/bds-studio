import path from 'path';
import { createDiskStore } from './store.js';

// Verified 46 lines chanted in Mingun Sayadaw Metta Sutta MP3 (2:10)
// 8 nidan lines (1.64-20.10s) + 38 chanted Metta Sutta lines (21.68-121.76s)
const DEFAULT_METTA_TEXT = `ယဿာနုဘာဝတော ယက္ခာ
နေဝ ဒဿေန္တိ ဘီသနံ
ယဉှိ စေဝါနုယုဉ္ဇန္တော
ရတ္တိန္ဒိဝမတန္ဒိတော
သုခံ သုပတိ သုတ္တော စ
ပါပံ ကိဉ္စိ န ပဿတိ
ဧဝမာဒိဂုဏူပေတံ
ပရိတ္တံ တံ ဘဏာမ ဟေ
ကရဏီယမတ္ထကုသလေန
ယန္တသန္တံ ပဒံ အဘိသမေစ္စ
သက္ကော ဥဇူ စ သုဟုဇူ စ
သုဝစော စဿ မုဒု အနတိမာနီ
သန္တုဿကော စ သုဘရော စ
အပ္ပကိစ္စော စ သလ္လဟုကဝုတ္တိ
သန္တိန္ဒြိယော စ နိပကော စ
အပ္ပဂဗ္ဘော ကုလေသွနနုဂိဒ္ဓော
န စ ခုဒ္ဒမာစရေ ကိဉ္စိ
ယေန ဝိညူ ပရေ ဥပဝဒေယျုံ
သုခိနော ဝါ ခေမိနော ဟောန္တု
သဗ္ဗသတ္တာ ဘဝန္တု သုခိတတ္တာ
ယေ ကေစိ ပါဏဘူတတ္ထိ
တသာ ဝါ ထာဝရာ ဝါ အနဝသေသာ
ဒီဃာ ဝါ ယေ ဝ မဟန္တာ
မဇ္ဈိမာ ရဿကာ အဏုကထူလာ
ဒိဋ္ဌာ ဝါ ယေ ဝ အဒိဋ္ဌာ
ယေ ဝ ဒူရေ ဝသန္တိ အဝိဒူရေ
ဘူတာ ဝါ သမ္ဘဝေသီ ဝါ
သဗ္ဗသတ္တာ ဘဝန္တု သုခိတတ္တာ
န ပရော ပရံ နိကုဗ္ဗေထ
နာတိမညေထ ကတ္ထစိ န ကဉ္စိ
ဗျာရောသနာ ပဋိဃသညာ
နာညမညဿ ဒုက္ခမိစ္ဆေယျ
မာတာ ယထာ နိယံ ပုတ္တံ
အာယုသာ ဧကပုတ္တမနုရက္ခေ
ဧဝမ္ပိ သဗ္ဗဘူတေသု
မာနသံ ဘာဝယေ အပရိမာဏံ
ဥဒ္ဓံ အဓော စ တိရိယဉ္စ
အသမ္ဗာဓံ အဝေရမသပတ္တံ
တိဋ္ဌံ စရံ နိသိန္နော ဝါ
သယာနော ယာဝတာဿ ဝိတမိဒ္ဓော
ဧတံ သတိံ အဓိဋ္ဌေယျ
ဗြဟ္မမေတံ ဝိဟာရမိဓမာဟု
ဒိဋ္ဌိဉ္စ အနုပဂ္ဂမ္မ
သီလဝါ ဒဿနေန သမ္ပန္နော
ကာမေသု ဝိနေယျ ဂေဓံ
န ဟိ ဇာတုဂ္ဂဗ္ဘသေယျ ပုနရေတီတိ`;

function seedEpisodes() {
  const today = new Date().toISOString().slice(0, 10);
  const now = Date.now();
  return [
    {
      id: 'ep-metta-01',
      slotTime: '06:00',
      scheduleDate: today,
      burmeseTitle: 'မေတ္တာသုတ်',
      englishSubtitle: 'METTA SUTTA',
      sayadawName: 'မင်းကွန်းတိပိဋကဓရ ဆရာတော်ဘုရားကြီး',
      referenceText: DEFAULT_METTA_TEXT,
      templateId: 'tpl-kyar-yeik-default',
      rounds: 1,
      approved: true,
      skipped: false,
      animation: {
        status: 'pending',
        file: '',
        url: '',
        mediaType: 'video',
        speed: 1.0,
        crossfadeSec: 0.5,
        revisionNotes: [],
        versions: [],
      },
      audio: {
        status: 'pending',
        file: '',
        url: '',
        duration: 0,
        trimStart: 0,
        volume: 1.0,
      },
      subtitles: {
        status: 'pending',
        segments: [],
        style: { fontSize: 58, marginV: 74, textColor: '#ffffff', boxEnabled: true, boxOpacity: 0.68 },
      },
      thumbnail: { status: 'pending', url: '' },
      export: { status: 'pending', jobId: '', videoUrl: '', downloadVideoUrl: '', mySrtUrl: '', enSrtUrl: '' },
      youtube: { status: 'pending', title: '', description: '', tags: '', visibility: 'unlisted', videoId: '', videoUrl: '', studioUrl: '', uploadedAt: null },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'ep-paritta-02',
      slotTime: '08:00',
      scheduleDate: today,
      burmeseTitle: 'ပရိတ်ကြီး ၁၁ သုတ်',
      englishSubtitle: 'PARITTA 11 SUTTAS',
      sayadawName: 'မင်းကွန်းတိပိဋကဓရ ဆရာတော်ဘုရားကြီး',
      referenceText: '',
      templateId: 'tpl-kyar-yeik-default',
      rounds: 1,
      approved: false,
      skipped: false,
      animation: {
        status: 'pending',
        file: '',
        url: '',
        mediaType: 'video',
        speed: 1.0,
        crossfadeSec: 0.5,
        revisionNotes: [],
        versions: [],
      },
      audio: { status: 'pending', file: '', url: '', duration: 0, trimStart: 0, volume: 1.0 },
      subtitles: {
        status: 'pending',
        segments: [],
        style: { fontSize: 58, marginV: 74, textColor: '#ffffff', boxEnabled: true, boxOpacity: 0.68 },
      },
      thumbnail: { status: 'pending', url: '' },
      export: { status: 'pending', jobId: '', videoUrl: '', downloadVideoUrl: '', mySrtUrl: '', enSrtUrl: '' },
      createdAt: now + 1,
      updatedAt: now + 1,
    },
    {
      id: 'ep-patthana-03',
      slotTime: '10:00',
      scheduleDate: today,
      burmeseTitle: 'ပဋ္ဌာန်း ၂၄ ပစ္စည်း',
      englishSubtitle: 'PATTHANA 24 PACCAYA',
      sayadawName: 'မင်းကွန်းတိပိဋကဓရ ဆရာတော်ဘုရားကြီး',
      referenceText: '',
      templateId: 'tpl-kyar-yeik-default',
      rounds: 1,
      approved: false,
      skipped: false,
      animation: {
        status: 'pending',
        file: '',
        url: '',
        mediaType: 'video',
        speed: 1.0,
        crossfadeSec: 0.5,
        revisionNotes: [],
        versions: [],
      },
      audio: { status: 'pending', file: '', url: '', duration: 0, trimStart: 0, volume: 1.0 },
      subtitles: {
        status: 'pending',
        segments: [],
        style: { fontSize: 58, marginV: 74, textColor: '#ffffff', boxEnabled: true, boxOpacity: 0.68 },
      },
      thumbnail: { status: 'pending', url: '' },
      export: { status: 'pending', jobId: '', videoUrl: '', downloadVideoUrl: '', mySrtUrl: '', enSrtUrl: '' },
      createdAt: now + 2,
      updatedAt: now + 2,
    },
    {
      id: 'ep-dhammacakka-04',
      slotTime: '18:00',
      scheduleDate: today,
      burmeseTitle: 'ဓမ္မစကြာတရားတော်',
      englishSubtitle: 'DHAMMACAKKA SUTTA',
      sayadawName: 'မင်းကွန်းတိပိဋကဓရ ဆရာတော်ဘုရားကြီး',
      referenceText: '',
      templateId: 'tpl-kyar-yeik-default',
      rounds: 1,
      approved: false,
      skipped: false,
      animation: {
        status: 'pending',
        file: '',
        url: '',
        mediaType: 'video',
        speed: 1.0,
        crossfadeSec: 0.5,
        revisionNotes: [],
        versions: [],
      },
      audio: { status: 'pending', file: '', url: '', duration: 0, trimStart: 0, volume: 1.0 },
      subtitles: {
        status: 'pending',
        segments: [],
        style: { fontSize: 58, marginV: 74, textColor: '#ffffff', boxEnabled: true, boxOpacity: 0.68 },
      },
      thumbnail: { status: 'pending', url: '' },
      export: { status: 'pending', jobId: '', videoUrl: '', downloadVideoUrl: '', mySrtUrl: '', enSrtUrl: '' },
      createdAt: now + 3,
      updatedAt: now + 3,
    },
  ];
}

export function createEpisodeManager(dataDir) {
  const store = createDiskStore(path.join(dataDir, 'episodes.json'), { episodes: seedEpisodes() });
  const state = store.read();
  if (!Array.isArray(state.episodes) || state.episodes.length === 0) {
    state.episodes = seedEpisodes();
    store.write(state);
  }

  function save() {
    store.write(state);
  }

  function list() {
    return [...state.episodes].sort((a, b) => (a.slotTime || '').localeCompare(b.slotTime || ''));
  }

  function get(id) {
    return state.episodes.find((e) => e.id === id) || null;
  }

  function create(payload = {}) {
    const now = Date.now();
    const today = new Date().toISOString().slice(0, 10);
    const ep = {
      id: `ep-${now}-${Math.random().toString(36).slice(2, 5)}`,
      slotTime: payload.slotTime || '06:00',
      scheduleDate: payload.scheduleDate || today,
      burmeseTitle: String(payload.burmeseTitle || 'တရားတော်အသစ်').trim(),
      englishSubtitle: String(payload.englishSubtitle || 'DHAMMA CHANTING').trim(),
      sayadawName: String(payload.sayadawName || '').trim(),
      referenceText: String(payload.referenceText || ''),
      templateId: payload.templateId || 'tpl-kyar-yeik-default',
      rounds: Number(payload.rounds) || 1,
      approved: Boolean(payload.approved),
      skipped: false,
      animation: {
        status: payload.animationFile ? 'review' : 'pending',
        file: payload.animationFile || '',
        url: payload.animationFile ? `/uploads/${payload.animationFile}` : '',
        mediaType: 'video',
        speed: 1.0,
        crossfadeSec: 0.5,
        revisionNotes: [],
        versions: payload.animationFile
          ? [{ file: payload.animationFile, url: `/uploads/${payload.animationFile}`, label: 'v1', createdAt: now }]
          : [],
      },
      audio: {
        status: payload.audioFile ? 'ready' : 'pending',
        file: payload.audioFile || '',
        url: payload.audioFile ? `/uploads/${payload.audioFile}` : '',
        duration: Number(payload.audioDuration) || 0,
        trimStart: 0,
        volume: 1.0,
      },
      subtitles: {
        status: 'pending',
        segments: [],
        style: { fontSize: 58, marginV: 74, textColor: '#ffffff', boxEnabled: true, boxOpacity: 0.68 },
      },
      thumbnail: { status: 'pending', url: '' },
      export: { status: 'pending', jobId: '', videoUrl: '', downloadVideoUrl: '', mySrtUrl: '', enSrtUrl: '' },
      youtube: { status: 'pending', title: '', description: '', tags: '', visibility: 'unlisted', videoId: '', videoUrl: '', studioUrl: '', uploadedAt: null },
      createdAt: now,
      updatedAt: now,
    };
    state.episodes.push(ep);
    save();
    return ep;
  }

  function update(id, patch = {}) {
    const idx = state.episodes.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    const cur = state.episodes[idx];
    const next = {
      ...cur,
      ...patch,
      id: cur.id,
      updatedAt: Date.now(),
      animation: patch.animation ? { ...cur.animation, ...patch.animation } : cur.animation,
      audio: patch.audio ? { ...cur.audio, ...patch.audio } : cur.audio,
      subtitles: patch.subtitles ? { ...cur.subtitles, ...patch.subtitles } : cur.subtitles,
      thumbnail: patch.thumbnail ? { ...cur.thumbnail, ...patch.thumbnail } : cur.thumbnail,
      export: patch.export ? { ...cur.export, ...patch.export } : cur.export,
      youtube: patch.youtube ? { ...(cur.youtube || {}), ...patch.youtube } : (cur.youtube || {}),
    };
    state.episodes[idx] = next;
    save();
    return next;
  }

  function remove(id) {
    const before = state.episodes.length;
    state.episodes = state.episodes.filter((e) => e.id !== id);
    if (state.episodes.length !== before) {
      save();
      return true;
    }
    return false;
  }

  return { list, get, create, update, remove };
}
