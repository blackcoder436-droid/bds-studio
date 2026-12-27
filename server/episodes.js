import path from 'path';
import { createDiskStore } from './store.js';

export const DEFAULT_SCENE_STANDARD =
  '16:9, 10s loop, static camera, clouds drift independently, birds flap (night: fireflies/shooting star), golden Buddha right side, left side empty for text, no text/logo/watermark, no real sayadaw face, soft natural ambience only';

export const VALID_PRODUCTION_STATUSES = ['pending', 'claimed', 'uploaded', 'approved', 'redo'];

const PARITTA_SCENE_SPECS = [
  {
    id: 'ep-1797882412058-38q',
    slotTime: '06:30',
    burmeseTitle: 'မင်္ဂလသုတ်',
    englishSubtitle: 'MANGALA SUTTA',
    scene_spec: {
      place: 'ကျေးရွာကျောင်းတိုက် ခြံဝန်း',
      time_of_day: 'နံနက်ခင်း',
      colour: 'ရွှေနေခြည်',
      key_motion: 'တံခွန်လေတိုက်၊ တိမ်ရွေ့၊ ငှက်ပျံ',
      thumbnail_text_mm: 'မင်္ဂလသုတ်',
      thumbnail_text_en: 'MANGALA SUTTA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-1797882413109-23x',
    slotTime: '07:00',
    burmeseTitle: 'ရတနသုတ်',
    englishSubtitle: 'RATANA SUTTA',
    scene_spec: {
      place: 'ရှေးမြို့တံခါးနဲ့ စေတီ',
      time_of_day: 'မနက်ကြည်လင်',
      colour: 'ရတနာရောင်',
      key_motion: 'အလင်းစက်ကြွေ၊ ကောင်းကင်ကြည်လာ',
      thumbnail_text_mm: 'ရတနသုတ်',
      thumbnail_text_en: 'RATANA SUTTA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-1797882415354-seo',
    slotTime: '07:30',
    burmeseTitle: 'ခန္ဓပရိတ်',
    englishSubtitle: 'KHANDHA PARITTA',
    scene_spec: {
      place: 'တောနက် ညောင်ပင်ကြီးအောက်',
      time_of_day: 'နေ့လယ် အရိပ်',
      colour: 'စိမ်းရောင်ငြိမ်းချမ်း',
      key_motion: 'အရွက်လှုပ်၊ လိပ်ပြာနဲ့ ငှက်',
      thumbnail_text_mm: 'ခန္ဓပရိတ်',
      thumbnail_text_en: 'KHANDHA PARITTA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-1797882417758-t6f',
    slotTime: '08:30',
    burmeseTitle: 'မောရပရိတ်',
    englishSubtitle: 'MORA PARITTA',
    scene_spec: {
      place: 'တောင်ကုန်းပေါ်',
      time_of_day: 'နေထွက်',
      colour: 'ဥဒေါင်းမြီး အပြာ-စိမ်း',
      key_motion: 'အလင်းဖြာ၊ တိမ်ရွေ့၊ ငှက်ပျံ',
      thumbnail_text_mm: 'မောရပရိတ်',
      thumbnail_text_en: 'MORA PARITTA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-1797882419409-0b7',
    slotTime: '09:00',
    burmeseTitle: 'ဝဋ္ဋပရိတ်',
    englishSubtitle: 'VATTA PARITTA',
    scene_spec: {
      place: 'ကျောင်းခြံ မိုးရာသီ',
      time_of_day: 'မိုးတိမ်တက်လာ',
      colour: 'အေးချမ်း စိမ်း-ပြာ',
      key_motion: 'မိုးစက်ကျ၊ ရေကန်လှိုင်း',
      thumbnail_text_mm: 'ဝဋ္ဋပရိတ်',
      thumbnail_text_en: 'VATTA PARITTA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-1797882421347-lmk',
    slotTime: '09:30',
    burmeseTitle: 'ဓဇဂ္ဂသုတ်',
    englishSubtitle: 'DHAJAGGA SUTTA',
    scene_spec: {
      place: 'တောင်ထိပ် အလံတော်',
      time_of_day: 'မနက်',
      colour: 'ကောင်းကင်အလင်း ရွှေ-ပြာ',
      key_motion: 'အလံလေတိုက်၊ တိမ်ရွေ့',
      thumbnail_text_mm: 'ဓဇဂ္ဂသုတ်',
      thumbnail_text_en: 'DHAJAGGA SUTTA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-1797882422702-dpx',
    slotTime: '19:00',
    burmeseTitle: 'အာဋာနာဋိယသုတ်',
    englishSubtitle: 'ATANATIYA SUTTA',
    scene_spec: {
      place: 'ညတောနက်',
      time_of_day: 'ည',
      colour: 'ဆီမီးရွှေ၊ နက်ပြာ',
      key_motion: 'ဆီမီးတန်း၊ အကာအကွယ်အလင်းဝိုင်း၊ ပိုးစုန်းကြူး',
      thumbnail_text_mm: 'အာဋာနာဋိယသုတ်',
      thumbnail_text_en: 'ATANATIYA SUTTA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-1797882423794-tsy',
    slotTime: '19:30',
    burmeseTitle: 'အင်္ဂုလိမာလပရိတ်',
    englishSubtitle: 'ANGULIMALA PARITTA',
    scene_spec: {
      place: 'ကြာပန်းကန်',
      time_of_day: 'နံနက်ခင်း',
      colour: 'နူးညံ့ရွှေ၊ ပန်းရောင်',
      key_motion: 'ကြာပွင့်လှုပ်၊ မြူရွေ့၊ ငှက်',
      thumbnail_text_mm: 'အင်္ဂုလိမာလပရိတ်',
      thumbnail_text_en: 'ANGULIMALA PARITTA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-1797882425494-px8',
    slotTime: '20:00',
    burmeseTitle: 'ဗောဇ္ဈင်္ဂသုတ်',
    englishSubtitle: 'BOJJHANGA SUTTA',
    scene_spec: {
      place: 'ဗောဓိပင်အောက်',
      time_of_day: 'မနက်ခင်း',
      colour: 'ကုသအလင်း ရွှေ-စိမ်း',
      key_motion: 'ဗောဓိရွက်လှုပ်၊ အလင်းစက်',
      thumbnail_text_mm: 'ဗောဇ္ဈင်္ဂသုတ်',
      thumbnail_text_en: 'BOJJHANGA SUTTA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-1797882427405-gqt',
    slotTime: '20:30',
    burmeseTitle: 'ပုဗ္ဗဏှသုတ်',
    englishSubtitle: 'PUBBANHA SUTTA',
    scene_spec: {
      place: 'နံနက်အရုဏ် လယ်ကွင်း',
      time_of_day: 'အရုဏ်တက်',
      colour: 'ရွှေရောင်နေ့သစ်',
      key_motion: 'ငှက်အုပ်ပျံ၊ တိမ်ရွေ့',
      thumbnail_text_mm: 'ပုဗ္ဗဏှသုတ်',
      thumbnail_text_en: 'PUBBANHA SUTTA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
];

// High-view full-MP3 Dhamma Episodes (complete scene specs, distinct settings for Scene Variety Guard)
const MAJOR_DHAMMA_SPECS = [
  {
    id: 'ep-patthana-03',
    slotTime: '10:00',
    rounds: 1,
    burmeseTitle: 'ပဋ္ဌာန်း ၂၄ ပစ္စည်း',
    englishSubtitle: 'PATTHANA 24 PACCAYA',
    scene_spec: {
      place: 'ရွှေရောင်တန်ဆောင်း စကြဝဠာကောင်းကင်အောက်',
      time_of_day: 'ညဦးယံ ကြည်လင်',
      colour: 'ရွှေရောင်ခြည်၊ နက်ပြာ',
      key_motion: 'ရောင်ခြည်တော်ဖြာ၊ ကြယ်စင်လင်း၊ တိမ်ပါးရွေ့',
      thumbnail_text_mm: 'ပဋ္ဌာန်း ၂၄ ပစ္စည်း',
      thumbnail_text_en: 'PATTHANA 24 PACCAYA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-dhammacakka-04',
    slotTime: '18:00',
    rounds: 1,
    burmeseTitle: 'ဓမ္မစကြာတရားတော်',
    englishSubtitle: 'DHAMMACAKKA SUTTA',
    scene_spec: {
      place: 'မိဂဒါဝုန် သမင်တော ကျောက်တိုင်အနီး',
      time_of_day: 'ညနေ နေဝင်ချိန်',
      colour: 'ရွှေလိမ္မော်၊ ပယင်းရောင်',
      key_motion: 'နေရောင်ခြည်ဖြာ၊ သစ်ရွက်လှုပ်၊ ငှက်ပျံ',
      thumbnail_text_mm: 'ဓမ္မစကြာတရားတော်',
      thumbnail_text_en: 'DHAMMACAKKA SUTTA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-mahasamaya-05',
    slotTime: '21:00',
    rounds: 1,
    burmeseTitle: 'မဟာသမယသုတ်',
    englishSubtitle: 'MAHASAMAYA SUTTA',
    scene_spec: {
      place: 'မဟာဝုန်တောကြီး လရောင်အောက်',
      time_of_day: 'လပြည့်ည',
      colour: 'ငွေလရောင်၊ စိမ်းပြာနက်',
      key_motion: 'မြူခိုးရွေ့၊ ပိုးစုန်းကြူးလင်း၊ အလင်းစက်ကြွေ',
      thumbnail_text_mm: 'မဟာသမယသုတ်',
      thumbnail_text_en: 'MAHASAMAYA SUTTA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-anattalakkhana-06',
    slotTime: '19:00',
    rounds: 1,
    burmeseTitle: 'အနတ္တလက္ခဏသုတ်',
    englishSubtitle: 'ANATTALAKKHANA SUTTA',
    scene_spec: {
      place: 'ဗောဓိညောင်ပင်ရိပ် ကျောက်ပြင်ပေါ်',
      time_of_day: 'နေ့လယ်ခင်း အေးချမ်း',
      colour: 'ရွှေဝါနု၊ မြစိမ်းရောင်',
      key_motion: 'ညောင်ရွက်ကြွေကျ၊ အလင်းတန်းဖြာ၊ တိမ်ရွေ့',
      thumbnail_text_mm: 'အနတ္တလက္ခဏသုတ်',
      thumbnail_text_en: 'ANATTALAKKHANA SUTTA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-guntawkoncha-07',
    slotTime: '06:00',
    rounds: 9,
    burmeseTitle: 'ဂုဏ်တော်ကွန်ချာ',
    englishSubtitle: 'GUNTAW KONCHA',
    scene_spec: {
      place: 'ပုဂံရှေးဟောင်းစေတီတော် မြေပြင်',
      time_of_day: 'နံနက်နေထွက်ချိန်',
      colour: 'ရွှေနေခြည်၊ ပန်းနုရောင်',
      key_motion: 'မြူခိုးဖြတ်ရွေ့၊ ငှက်အုပ်ပျံ၊ တိမ်ရွေ့',
      thumbnail_text_mm: 'ဂုဏ်တော်ကွန်ချာ',
      thumbnail_text_en: 'GUNTAW KONCHA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
  {
    id: 'ep-sambuddhe-08',
    slotTime: '20:00',
    rounds: 9,
    burmeseTitle: 'သမ္ဗုဒ္ဓေဂါထာတော်',
    englishSubtitle: 'SAMBUDDHE GATHA',
    scene_spec: {
      place: 'ကြာကန်ဘေး ဆီမီးထွန်း ကျောက်တန်ဆောင်း',
      time_of_day: 'ဆည်းဆာ ညနေခင်း',
      colour: 'ဆီမီးရွှေ၊ ခရမ်းပြာနက်',
      key_motion: 'ရေကန်လှိုင်းလှုပ်၊ ဆီမီးရောင်တောက်၊ မီးပုံးပျံလွင့်',
      thumbnail_text_mm: 'သမ္ဗုဒ္ဓေဂါထာတော်',
      thumbnail_text_en: 'SAMBUDDHE GATHA',
      standard: DEFAULT_SCENE_STANDARD,
    },
  },
];

function normalizeSceneSpec(spec = null, fallbackTitleMm = '', fallbackTitleEn = '') {
  if (!spec || typeof spec !== 'object') return null;
  return {
    place: String(spec.place || '').trim(),
    time_of_day: String(spec.time_of_day || '').trim(),
    colour: String(spec.colour || '').trim(),
    key_motion: String(spec.key_motion || '').trim(),
    thumbnail_text_mm: String(spec.thumbnail_text_mm || fallbackTitleMm || '').trim(),
    thumbnail_text_en: String(spec.thumbnail_text_en || fallbackTitleEn || '').trim(),
    standard: String(spec.standard || DEFAULT_SCENE_STANDARD).trim(),
  };
}

function normalizeProductionStatus(status, fallback = 'pending') {
  const s = String(status || '').trim().toLowerCase();
  return VALID_PRODUCTION_STATUSES.includes(s) ? s : fallback;
}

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

  // Non-destructively ensure the 10 Paritta episodes have Master Brain's exact scene_spec + production_status
  let migrated = false;
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);

  for (const ep of state.episodes) {
    if (!ep.production_status) {
      ep.production_status =
        ep.animation?.status === 'approved' || ep.approved
          ? 'approved'
          : ep.animation?.file
            ? 'uploaded'
            : 'pending';
      migrated = true;
    }
    if (ep.claimed_by === undefined) { ep.claimed_by = null; migrated = true; }
    if (ep.claimed_at === undefined) { ep.claimed_at = null; migrated = true; }
    if (ep.heartbeat_at === undefined) { ep.heartbeat_at = null; migrated = true; }
    if (ep.queued_at === undefined) { ep.queued_at = null; migrated = true; }
    if (ep.attempt_count === undefined) { ep.attempt_count = 0; migrated = true; }
    if (ep.redo_reason === undefined) { ep.redo_reason = null; migrated = true; }
    if (ep.animation_id === undefined) { ep.animation_id = ep.animation?.file || null; migrated = true; }
    if (ep.produced_by === undefined) { ep.produced_by = null; migrated = true; }
    if (ep.assigned_to === undefined) { ep.assigned_to = null; migrated = true; }
    if (ep.standard_version_at_claim === undefined) { ep.standard_version_at_claim = null; migrated = true; }
    if (ep.needs_attention === undefined) { ep.needs_attention = false; migrated = true; }
    if (!Array.isArray(ep.production_logs)) { ep.production_logs = []; migrated = true; }
  }

  for (let i = 0; i < PARITTA_SCENE_SPECS.length; i++) {
    const seed = PARITTA_SCENE_SPECS[i];
    const existing = state.episodes.find((e) => e.id === seed.id);
    if (existing) {
      if (!existing.scene_spec || !existing.scene_spec.place) {
        existing.scene_spec = { ...seed.scene_spec };
        migrated = true;
      }
      if (!existing.production_status) {
        existing.production_status = existing.animation?.file ? 'uploaded' : 'pending';
        migrated = true;
      }
      // Single-Sutta Paritta episodes default to 9 Rounds (long watch-hour repeat) until exported
      if (existing.export?.status !== 'done' && !existing.youtube?.videoId && Number(existing.rounds || 1) === 1 && !existing._roundsUserSet) {
        existing.rounds = 9;
        migrated = true;
      }
    } else {
      state.episodes.push({
        id: seed.id,
        slotTime: seed.slotTime,
        scheduleDate: today,
        burmeseTitle: seed.burmeseTitle,
        englishSubtitle: seed.englishSubtitle,
        sayadawName: 'မင်းကွန်းတိပိဋကဓရ ဆရာတော်ဘုရားကြီး',
        referenceText: '',
        templateId: 'tpl-kyar-yeik-default',
        rounds: 9,
        approved: false,
        skipped: false,
        production_status: 'pending',
        scene_spec: { ...seed.scene_spec },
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
        youtube: { status: 'pending', title: '', description: '', tags: '', visibility: 'unlisted', videoId: '', videoUrl: '', studioUrl: '', uploadedAt: null },
        createdAt: now + 10 + i,
        updatedAt: now + 10 + i,
      });
      migrated = true;
    }
  }

  // Non-destructively seed & enrich the 6 Major Full-MP3 Dhamma Episodes (Patthana, Dhammacakka, Mahasamaya, Anattalakkhana, Guntaw Koncha, Sambuddhe)
  for (let i = 0; i < MAJOR_DHAMMA_SPECS.length; i++) {
    const seed = MAJOR_DHAMMA_SPECS[i];
    const existing = state.episodes.find((e) => e.id === seed.id);
    if (existing) {
      if (!existing.scene_spec || !existing.scene_spec.place) {
        existing.scene_spec = { ...seed.scene_spec };
        migrated = true;
      }
    } else {
      state.episodes.push({
        id: seed.id,
        slotTime: seed.slotTime,
        scheduleDate: today,
        burmeseTitle: seed.burmeseTitle,
        englishSubtitle: seed.englishSubtitle,
        sayadawName: 'မင်းကွန်းတိပိဋကဓရ ဆရာတော်ဘုရားကြီး',
        referenceText: '',
        templateId: 'tpl-kyar-yeik-default',
        rounds: seed.rounds || 1,
        approved: false,
        skipped: false,
        production_status: 'pending',
        claimed_by: null,
        claimed_at: null,
        heartbeat_at: null,
        queued_at: null,
        attempt_count: 0,
        redo_reason: null,
        animation_id: null,
        produced_by: null,
        assigned_to: null,
        standard_version_at_claim: null,
        needs_attention: false,
        production_logs: [],
        scene_spec: { ...seed.scene_spec },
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
        youtube: { status: 'pending', title: '', description: '', tags: '', visibility: 'unlisted', videoId: '', videoUrl: '', studioUrl: '', uploadedAt: null },
        createdAt: now + 100 + i,
        updatedAt: now + 100 + i,
      });
      migrated = true;
    }
  }
  // One-time safe restore for ep-metta-01 (already public on YouTube; accidental revision at 06:55 UTC knocked status)
  const mettaEp = state.episodes.find((e) => e.id === 'ep-metta-01');
  if (mettaEp) {
    const alreadyRestored = (mettaEp.production_logs || []).some((l) => l.action === 'status_restored');
    if (!alreadyRestored && (mettaEp.production_status !== 'approved' || mettaEp.redo_reason || mettaEp.assigned_to)) {
      const prevStatus = mettaEp.production_status || 'pending';
      const nowIso = new Date().toISOString();
      mettaEp.production_status = 'approved';
      mettaEp.approved = true;
      mettaEp.redo_reason = null;
      mettaEp.assigned_to = null;
      mettaEp.claimed_by = null;
      mettaEp.claimed_at = null;
      mettaEp.heartbeat_at = null;
      mettaEp.needs_attention = false;
      mettaEp.updatedAt = Date.now();
      if (!Array.isArray(mettaEp.production_logs)) mettaEp.production_logs = [];
      mettaEp.production_logs.push({
        ts: nowIso,
        at: nowIso,
        from: prevStatus,
        to: 'approved',
        actor: 'system',
        action: 'status_restored',
        reason: 'already public on YouTube',
        note: 'already public on YouTube',
      });
      migrated = true;
    }
  }

  if (migrated) store.write(state);

  // Singleton Global Production Standard (data/production_standard.json)
  // Auto-seed from ep-1797882412058-38q (or any episode with Master Brain's long v6 standard) if not yet saved
  const stdStore = createDiskStore(path.join(dataDir, 'production_standard.json'), null);
  let prodStandard = stdStore.read();
  if (!prodStandard || !prodStandard.standard_text) {
    const seedEp =
      state.episodes.find((e) => e.id === 'ep-1797882412058-38q' && e.scene_spec?.standard) ||
      state.episodes.find((e) => (e.scene_spec?.standard || '').length > 300) ||
      null;
    const initialText = String(seedEp?.scene_spec?.standard || DEFAULT_SCENE_STANDARD).trim();
    const verMatch = initialText.match(/PRODUCTION STANDARD\s+(v[\d.]+)/i);
    prodStandard = {
      version: verMatch ? verMatch[1] : 'v6',
      updated_at: new Date().toISOString(),
      updated_by: 'master-brain',
      standard_text: initialText,
      history: [],
    };
    stdStore.write(prodStandard);
  }

  function getProductionStandard() {
    return {
      version: prodStandard.version,
      updated_at: prodStandard.updated_at,
      updated_by: prodStandard.updated_by || 'master-brain',
      standard_text: prodStandard.standard_text,
      history: Array.isArray(prodStandard.history) ? prodStandard.history : [],
    };
  }

  function updateProductionStandard({ version, standard_text, updated_by = 'user' } = {}) {
    const ver = String(version || '').trim();
    const text = String(standard_text || '').trim();
    if (!ver) return { ok: false, reason: 'version_required' };
    if (!text) return { ok: false, reason: 'standard_text_required' };

    const prevEntry = {
      version: prodStandard.version,
      updated_at: prodStandard.updated_at,
      updated_by: prodStandard.updated_by || 'master-brain',
      standard_text: prodStandard.standard_text,
    };
    const nextHistory = [prevEntry, ...(Array.isArray(prodStandard.history) ? prodStandard.history : [])].slice(0, 50);
    prodStandard = {
      version: ver,
      updated_at: new Date().toISOString(),
      updated_by: String(updated_by || 'user').trim(),
      standard_text: text,
      history: nextHistory,
    };
    stdStore.write(prodStandard);
    return { ok: true, production_standard: getProductionStandard() };
  }

  const STALE_MS = 30 * 60 * 1000;
  const OWNER_STALE_MS = 2 * 60 * 60 * 1000;
  const MAX_ATTEMPTS = 3;

  function appendLog(ep, fromStatus, toStatus, actor = 'system', note = '', extra = {}) {
    if (!Array.isArray(ep.production_logs)) ep.production_logs = [];
    const nowIso = new Date().toISOString();
    ep.production_logs.push({
      ts: nowIso,
      at: nowIso,
      from: fromStatus,
      to: toStatus,
      actor: String(actor || 'system'),
      ...(extra.action ? { action: extra.action } : {}),
      ...(extra.reason ? { reason: extra.reason } : {}),
      ...(extra.previous_owner ? { previous_owner: extra.previous_owner } : {}),
      ...(extra.standard_version ? { standard_version: extra.standard_version } : {}),
      note: String(note || ''),
    });
    if (ep.production_logs.length > 30) {
      ep.production_logs = ep.production_logs.slice(-30);
    }
  }

  function save() {
    store.write(state);
  }

  // Lazy + background stale-claim sweep (heartbeat > 30 min -> reset to pending, keep attempt_count)
  function reclaimStaleClaims(staleMs = STALE_MS) {
    const nowMs = Date.now();
    let changed = 0;
    for (const ep of state.episodes) {
      if (ep.production_status !== 'claimed') continue;
      const refIso = ep.heartbeat_at || ep.claimed_at;
      const refMs = refIso ? Date.parse(refIso) : 0;
      if (!refMs || nowMs - refMs > staleMs) {
        const prevAcc = ep.claimed_by || 'unknown';
        ep.production_status = 'pending';
        ep.claimed_by = null;
        ep.claimed_at = null;
        ep.heartbeat_at = null;
        if ((ep.attempt_count || 0) >= MAX_ATTEMPTS) {
          ep.needs_attention = true;
        }
        ep.updatedAt = nowMs;
        appendLog(ep, 'claimed', 'pending', 'system', `reclaimed stale claim from ${prevAcc}`);
        changed++;
      }
    }
    if (changed > 0) save();
    return changed;
  }

  function list() {
    reclaimStaleClaims();
    return [...state.episodes].sort((a, b) => (a.slotTime || '').localeCompare(b.slotTime || ''));
  }

  // Strictly read-only snapshot (zero side effects, zero disk writes) for public hook status endpoint
  function listReadOnly() {
    return [...state.episodes].sort((a, b) => (a.slotTime || '').localeCompare(b.slotTime || ''));
  }

  function get(id) {
    reclaimStaleClaims();
    return state.episodes.find((e) => e.id === id) || null;
  }

  // Atomic compare-and-swap claim (Node single-threaded sync write guarantees no interleaving!)
  function claim(id, accountLabel) {
    reclaimStaleClaims();
    const acc = String(accountLabel || '').trim();
    if (!acc) return { ok: false, reason: 'missing_account_label' };
    const ep = state.episodes.find((e) => e.id === id);
    if (!ep) return { ok: false, reason: 'not_found' };
    if (ep.needs_attention) {
      return { ok: false, reason: 'needs_attention', attempt_count: ep.attempt_count || 0 };
    }
    if (ep.production_status === 'claimed') {
      return { ok: false, reason: 'already_claimed', claimed_by: ep.claimed_by };
    }
    if (ep.production_status !== 'pending') {
      return { ok: false, reason: `not_pending_${ep.production_status}`, production_status: ep.production_status };
    }
    // Owner-only redo enforcement (2.1): if assigned_to is set, ONLY that owner may claim
    if (ep.assigned_to && ep.assigned_to !== acc) {
      return {
        ok: false,
        reason: `assigned_to_owner_only: ${ep.assigned_to}`,
        assigned_to: ep.assigned_to,
      };
    }
    const nowIso = new Date().toISOString();
    const curStdVer = prodStandard?.version || 'v6';
    ep.production_status = 'claimed';
    ep.claimed_by = acc;
    ep.claimed_at = nowIso;
    ep.heartbeat_at = nowIso;
    ep.standard_version_at_claim = curStdVer;
    ep.attempt_count = (ep.attempt_count || 0) + 1;
    ep.updatedAt = Date.now();
    appendLog(ep, 'pending', 'claimed', acc, `attempt #${ep.attempt_count} (standard ${curStdVer})`, {
      action: 'claimed',
      standard_version: curStdVer,
    });
    save();
    return { ok: true, standard_version_at_claim: curStdVer, episode: ep };
  }

  function heartbeat(id, accountLabel) {
    const acc = String(accountLabel || '').trim();
    const ep = state.episodes.find((e) => e.id === id);
    if (!ep) return { ok: false, reason: 'not_found' };
    if (ep.production_status !== 'claimed') {
      return { ok: false, reason: 'not_claimed', production_status: ep.production_status };
    }
    if (ep.claimed_by !== acc) {
      return { ok: false, reason: 'not_claimant', claimed_by: ep.claimed_by };
    }
    const nowIso = new Date().toISOString();
    ep.heartbeat_at = nowIso;
    ep.updatedAt = Date.now();
    save();
    return { ok: true, episode_id: ep.id, heartbeat_at: nowIso };
  }

  function queueEpisode(id, actor = 'user') {
    const ep = state.episodes.find((e) => e.id === id);
    if (!ep) return { ok: false, reason: 'not_found' };
    if (ep.production_status === 'approved' || ep.approved) {
      return { ok: false, reason: 'already_approved' };
    }
    const prev = ep.production_status || 'pending';
    const nowIso = new Date().toISOString();
    ep.production_status = 'pending';
    ep.queued_at = nowIso;
    ep.claimed_by = null;
    ep.claimed_at = null;
    ep.heartbeat_at = null;
    ep.needs_attention = false;
    ep.attempt_count = 0;
    ep.updatedAt = Date.now();
    appendLog(ep, prev, 'pending', actor, 'queued via AI Auto-Produce');
    save();
    return { ok: true, episode: ep };
  }

  function bulkQueue(dailyCap = 6, actor = 'user') {
    reclaimStaleClaims();
    const cap = Math.max(1, Math.min(50, Number(dailyCap) || 6));
    const nowIso = new Date().toISOString();
    const queuedIds = [];
    for (const ep of state.episodes) {
      if (queuedIds.length >= cap) break;
      if (ep.approved || ep.skipped) continue;
      if (ep.production_status === 'approved' || ep.production_status === 'claimed' || ep.production_status === 'uploaded') continue;
      if (!ep.scene_spec || !ep.scene_spec.place) continue;
      const prev = ep.production_status || 'pending';
      ep.production_status = 'pending';
      ep.queued_at = nowIso;
      ep.claimed_by = null;
      ep.claimed_at = null;
      ep.heartbeat_at = null;
      ep.needs_attention = false;
      ep.attempt_count = 0;
      ep.updatedAt = Date.now();
      appendLog(ep, prev, 'pending', actor, 'bulk queued via AI Auto-Produce');
      queuedIds.push(ep.id);
    }
    if (queuedIds.length > 0) save();
    return { ok: true, queued_count: queuedIds.length, queued_ids: queuedIds };
  }

  function markRedo(id, reason = '', actor = 'master-brain') {
    const ep = state.episodes.find((e) => e.id === id);
    if (!ep) return { ok: false, reason: 'not_found' };
    const prev = ep.production_status || 'uploaded';
    const cleanReason = String(reason || 'QA failed — please regenerate per scene_spec').trim();
    ep.production_status = 'pending';
    ep.approved = false;
    ep.redo_reason = cleanReason;
    ep.assigned_to = ep.produced_by || null;
    ep.claimed_by = null;
    ep.claimed_at = null;
    ep.heartbeat_at = null;
    ep.queued_at = new Date().toISOString();
    if ((ep.attempt_count || 0) >= MAX_ATTEMPTS) {
      ep.needs_attention = true;
    }
    ep.updatedAt = Date.now();
    appendLog(ep, prev, 'redo->pending', actor, cleanReason, { action: 'redo_requested', reason: cleanReason });
    save();
    return { ok: true, episode: ep };
  }

  // Reassign escape hatch (2.1): ONLY allowed when owner stale > 2h after queued_at OR attempt_count >= 3
  function releaseOwner(id, actor = 'user') {
    const idx = state.episodes.findIndex((e) => e.id === id);
    if (idx === -1) return { ok: false, reason: 'not_found' };
    const ep = state.episodes[idx];
    if (!ep.assigned_to) return { ok: false, reason: 'no_assigned_owner' };

    const queuedMs = ep.queued_at ? Date.parse(ep.queued_at) : 0;
    const isStaleOwner = Boolean(queuedMs && Date.now() - queuedMs > OWNER_STALE_MS);
    const isMaxAttempts = (ep.attempt_count || 0) >= MAX_ATTEMPTS;
    if (!isStaleOwner && !isMaxAttempts) {
      return {
        ok: false,
        reason: 'owner_not_stale_yet',
        assigned_to: ep.assigned_to,
        attempt_count: ep.attempt_count || 0,
      };
    }

    const prevOwner = ep.assigned_to;
    const prevStatus = ep.production_status || 'pending';
    const next = {
      ...ep,
      assigned_to: null,
      needs_attention: false,
      production_status: 'pending',
      claimed_by: null,
      claimed_at: null,
      heartbeat_at: null,
      updatedAt: Date.now(),
    };
    appendLog(next, prevStatus, 'pending', actor, `owner released (was ${prevOwner})`, {
      action: 'owner_released',
      previous_owner: prevOwner,
    });
    const prevSnapshot = state.episodes[idx];
    state.episodes[idx] = next;
    try {
      save();
    } catch (err) {
      state.episodes[idx] = prevSnapshot;
      throw err;
    }
    return { ok: true, previous_owner: prevOwner, episode: next };
  }

  function releaseClaim(id, actor = 'admin') {
    const ep = state.episodes.find((e) => e.id === id);
    if (!ep) return { ok: false, reason: 'not_found' };
    const prevAcc = ep.claimed_by || 'none';
    const prev = ep.production_status || 'claimed';
    ep.production_status = 'pending';
    ep.claimed_by = null;
    ep.claimed_at = null;
    ep.heartbeat_at = null;
    ep.needs_attention = false;
    ep.updatedAt = Date.now();
    appendLog(ep, prev, 'pending', actor, `manual claim release (was ${prevAcc})`, { action: 'claim_released' });
    save();
    return { ok: true, episode: ep };
  }

  // Atomic UI Revision Submit: writes Revision History + MCP production fields in ONE single save
  function submitRevision(id, reason = '', actor = 'user') {
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) return { ok: false, reason: 'empty_revision_reason' };
    const idx = state.episodes.findIndex((e) => e.id === id);
    if (idx === -1) return { ok: false, reason: 'not_found' };

    const cur = state.episodes[idx];
    const prev = cur.production_status || (cur.approved ? 'approved' : 'pending');
    const nowIso = new Date().toISOString();
    const curAnim = cur.animation || {};
    const nextNotes = [
      ...(curAnim.revisionNotes || []),
      { text: cleanReason, at: new Date().toLocaleTimeString(), ts: nowIso },
    ];

    const next = {
      ...cur,
      approved: false,
      production_status: 'pending',
      redo_reason: cleanReason,
      assigned_to: cur.produced_by || null,
      claimed_by: null,
      claimed_at: null,
      heartbeat_at: null,
      queued_at: nowIso,
      // Keep attempt_count & existing animation_id/versions intact!
      animation: {
        ...curAnim,
        status: 'review',
        revisionNotes: nextNotes,
      },
      updatedAt: Date.now(),
    };
    appendLog(next, prev, 'pending', actor, cleanReason, {
      action: 'revision_requested',
      reason: cleanReason,
    });

    // Single atomic write: stage into state only after object is complete, rollback if save throws
    const prevSnapshot = state.episodes[idx];
    state.episodes[idx] = next;
    try {
      save();
    } catch (err) {
      state.episodes[idx] = prevSnapshot;
      throw err;
    }
    return { ok: true, episode: next };
  }

  // Atomic UI Approve: syncs approved + animation.status + production_status="approved" + redo_reason=null in ONE save
  function approveEpisode(id, { speed } = {}, actor = 'user') {
    const idx = state.episodes.findIndex((e) => e.id === id);
    if (idx === -1) return { ok: false, reason: 'not_found' };

    const cur = state.episodes[idx];
    const prev = cur.production_status || 'pending';
    const curAnim = cur.animation || {};
    const next = {
      ...cur,
      approved: true,
      skipped: false,
      production_status: 'approved',
      redo_reason: null,
      assigned_to: null,
      claimed_by: null,
      claimed_at: null,
      heartbeat_at: null,
      needs_attention: false,
      animation: {
        ...curAnim,
        status: 'approved',
        ...(speed !== undefined ? { speed: Number(speed) || 1.0 } : {}),
      },
      updatedAt: Date.now(),
    };
    appendLog(next, prev, 'approved', actor, 'approved', { action: 'approved' });

    const prevSnapshot = state.episodes[idx];
    state.episodes[idx] = next;
    try {
      save();
    } catch (err) {
      state.episodes[idx] = prevSnapshot;
      throw err;
    }
    return { ok: true, episode: next };
  }

  function create(payload = {}) {
    const nowTs = Date.now();
    const todayStr = new Date().toISOString().slice(0, 10);
    const titleMm = String(payload.burmeseTitle || 'တရားတော်အသစ်').trim();
    const titleEn = String(payload.englishSubtitle || 'DHAMMA CHANTING').trim();
    const ep = {
      id: `ep-${nowTs}-${Math.random().toString(36).slice(2, 5)}`,
      slotTime: payload.slotTime || '06:00',
      scheduleDate: payload.scheduleDate || todayStr,
      burmeseTitle: titleMm,
      englishSubtitle: titleEn,
      sayadawName: String(payload.sayadawName || '').trim(),
      referenceText: String(payload.referenceText || ''),
      templateId: payload.templateId || 'tpl-kyar-yeik-default',
      rounds: Number(payload.rounds) || 1,
      approved: Boolean(payload.approved),
      skipped: false,
      production_status: normalizeProductionStatus(
        payload.production_status,
        payload.animationFile ? 'uploaded' : 'pending'
      ),
      claimed_by: null,
      claimed_at: null,
      heartbeat_at: null,
      queued_at: payload.queued_at || null,
      attempt_count: 0,
      redo_reason: null,
      animation_id: payload.animationFile || null,
      produced_by: null,
      assigned_to: null,
      standard_version_at_claim: null,
      needs_attention: false,
      production_logs: [],
      scene_spec: normalizeSceneSpec(payload.scene_spec, titleMm, titleEn),
      animation: {
        status: payload.animationFile ? 'review' : 'pending',
        file: payload.animationFile || '',
        url: payload.animationFile ? `/uploads/${payload.animationFile}` : '',
        mediaType: 'video',
        speed: 1.0,
        crossfadeSec: 0.5,
        revisionNotes: [],
        versions: payload.animationFile
          ? [{ file: payload.animationFile, url: `/uploads/${payload.animationFile}`, label: 'v1', createdAt: nowTs }]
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
      createdAt: nowTs,
      updatedAt: nowTs,
    };
    state.episodes.push(ep);
    save();
    return ep;
  }

  function update(id, patch = {}, opts = {}) {
    const idx = state.episodes.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    const cur = state.episodes[idx];

    // Guard 1.3: reject direct claim bypass via MCP update_episode
    if (opts.fromMcp && patch.production_status === 'claimed') {
      throw new Error('Cannot set production_status="claimed" via update_episode. Use claim_episode(episode_id, account_label) for atomic locking.');
    }

    // Guard 1.3: reject animation_id link from non-claimant when episode is claimed (unless masterOverride)
    const isLinkingAnim = Boolean(patch.animation?.file && patch.animation.file !== cur.animation?.file);
    if (opts.fromMcp && isLinkingAnim && cur.production_status === 'claimed' && !opts.masterOverride) {
      const caller = String(opts.accountLabel || '').trim();
      if (!caller || caller !== cur.claimed_by) {
        throw new Error(`Rejected: episode is claimed by "${cur.claimed_by}". Only claiming account may link animation_id (pass account_label="${cur.claimed_by}" or master_override=true).`);
      }
    }

    // Handle redo -> immediately return to pending with redo_reason preserved & claimed_by cleared
    if (patch.production_status === 'redo') {
      const res = markRedo(id, patch.redo_reason || opts.redoReason || '', opts.accountLabel || 'master-brain');
      return res.episode;
    }

    const prevNotesLen = (cur.animation?.revisionNotes || []).length;
    const nextNotesArr = patch.animation?.revisionNotes;
    const hasNewRevisionNote = Array.isArray(nextNotesArr) && nextNotesArr.length > prevNotesLen;
    if (!opts.fromMcp && hasNewRevisionNote) {
      const latestNote = nextNotesArr[nextNotesArr.length - 1];
      const reasonText = String(latestNote?.text || '').trim();
      if (reasonText) {
        return submitRevision(id, reasonText, 'user').episode;
      }
    }

    if (!opts.fromMcp && patch.approved === true && !cur.approved) {
      return approveEpisode(id, { speed: patch.animation?.speed }, 'user').episode;
    }

    const nextSceneSpec = patch.scene_spec
      ? normalizeSceneSpec(
          { ...(cur.scene_spec || {}), ...patch.scene_spec },
          patch.burmeseTitle || cur.burmeseTitle,
          patch.englishSubtitle || cur.englishSubtitle
        )
      : cur.scene_spec || null;

    const prevProdStatus = cur.production_status || 'pending';
    let nextProdStatus = prevProdStatus;
    let nextClaimedBy = cur.claimed_by ?? null;
    let nextClaimedAt = cur.claimed_at ?? null;
    let nextHeartbeatAt = cur.heartbeat_at ?? null;
    let nextRedoReason = patch.redo_reason !== undefined ? patch.redo_reason : (cur.redo_reason ?? null);
    let nextProducedBy = cur.produced_by ?? null;
    let nextAssignedTo = patch.assigned_to !== undefined ? patch.assigned_to : (cur.assigned_to ?? null);
    let nextAnimId = cur.animation_id ?? (cur.animation?.file || null);
    let nextNeedsAttention = patch.needs_attention !== undefined ? Boolean(patch.needs_attention) : Boolean(cur.needs_attention);

    if (patch.production_status !== undefined) {
      nextProdStatus = normalizeProductionStatus(patch.production_status, nextProdStatus);
    } else if (isLinkingAnim) {
      nextProdStatus = patch.animation?.status === 'approved' ? 'approved' : 'uploaded';
    } else if (patch.animation?.status === 'approved') {
      nextProdStatus = 'approved';
    }

    if (isLinkingAnim) {
      nextAnimId = patch.animation.file;
      nextProducedBy = opts.accountLabel || cur.claimed_by || cur.produced_by || 'studio';
      nextAssignedTo = null;
      nextClaimedBy = null;
      nextClaimedAt = null;
      nextHeartbeatAt = null;
      nextRedoReason = null;
      nextNeedsAttention = false;
    }

    if (nextProdStatus === 'approved') {
      nextAssignedTo = null;
      nextClaimedBy = null;
      nextClaimedAt = null;
      nextHeartbeatAt = null;
      nextRedoReason = null;
      nextNeedsAttention = false;
    }

    if (nextProdStatus === 'pending' && prevProdStatus === 'claimed') {
      nextClaimedBy = null;
      nextClaimedAt = null;
      nextHeartbeatAt = null;
      if ((cur.attempt_count || 0) >= MAX_ATTEMPTS) nextNeedsAttention = true;
    }

    const next = {
      ...cur,
      ...patch,
      id: cur.id,
      updatedAt: Date.now(),
      production_status: nextProdStatus,
      claimed_by: nextClaimedBy,
      claimed_at: nextClaimedAt,
      heartbeat_at: nextHeartbeatAt,
      redo_reason: nextRedoReason,
      animation_id: nextAnimId,
      produced_by: nextProducedBy,
      assigned_to: nextAssignedTo,
      needs_attention: nextNeedsAttention,
      scene_spec: nextSceneSpec,
      animation: patch.animation ? { ...cur.animation, ...patch.animation } : cur.animation,
      audio: patch.audio ? { ...cur.audio, ...patch.audio } : cur.audio,
      subtitles: patch.subtitles ? { ...cur.subtitles, ...patch.subtitles } : cur.subtitles,
      thumbnail: patch.thumbnail ? { ...cur.thumbnail, ...patch.thumbnail } : cur.thumbnail,
      export: patch.export ? { ...cur.export, ...patch.export } : cur.export,
      youtube: patch.youtube ? { ...(cur.youtube || {}), ...patch.youtube } : (cur.youtube || {}),
      archive: patch.archive ? { ...(cur.archive || {}), ...patch.archive } : (cur.archive || null),
    };

    if (nextProdStatus !== prevProdStatus || isLinkingAnim) {
      appendLog(
        next,
        prevProdStatus,
        nextProdStatus,
        opts.accountLabel || cur.claimed_by || 'studio',
        isLinkingAnim ? `linked ${patch.animation.file}` : (patch.redo_reason || '')
      );
    }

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

  // Scene Variety / Duplicate Guard: warns if place or (colour + time_of_day) repeats a recent episode
  function checkSceneVariety(spec = null, excludeId = '') {
    if (!spec || typeof spec !== 'object') return { ok: true, warnings: [] };
    const place = String(spec.place || '').trim().toLowerCase();
    const tod = String(spec.time_of_day || '').trim().toLowerCase();
    const col = String(spec.colour || '').trim().toLowerCase();
    const recent = [...state.episodes]
      .filter((e) => e.id !== excludeId && !e.skipped && e.scene_spec?.place)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, 12);

    const warnings = [];
    for (const ep of recent) {
      const epPlace = String(ep.scene_spec.place || '').trim().toLowerCase();
      const epTod = String(ep.scene_spec.time_of_day || '').trim().toLowerCase();
      const epCol = String(ep.scene_spec.colour || '').trim().toLowerCase();
      if (place && epPlace && (place === epPlace || (place.length >= 6 && epPlace.includes(place)))) {
        warnings.push(`Duplicate place "${spec.place}" matches ${ep.id} (${ep.burmeseTitle})`);
      } else if (tod && col && tod === epTod && col === epCol) {
        warnings.push(`Same time_of_day+colour (${spec.time_of_day}/${spec.colour}) matches ${ep.id} (${ep.burmeseTitle})`);
      }
    }
    return { ok: warnings.length === 0, warnings };
  }

  // AI Ops & Worker Health aggregation across all episodes
  function getAiOpsStats() {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const workers = new Map();
    const ensureWorker = (name) => {
      if (!name || name === 'system' || name === 'studio') return null;
      if (!workers.has(name)) {
        workers.set(name, {
          account: name,
          today_uploads: 0,
          today_claims: 0,
          total_produced: 0,
          approved_count: 0,
          redo_count: 0,
          active_claim: null,
          last_active: null,
        });
      }
      return workers.get(name);
    };

    // Seed known worker labels so dashboard always displays them cleanly
    for (const label of ['prod-acc-01', 'prod-acc-02', 'prod-acc-03', 'master-brain']) {
      ensureWorker(label);
    }

    const timeline = [];
    for (const ep of state.episodes) {
      if (ep.produced_by) {
        const w = ensureWorker(ep.produced_by);
        if (w) {
          w.total_produced += 1;
          if (ep.production_status === 'approved' || ep.approved) w.approved_count += 1;
        }
      }
      if (ep.production_status === 'claimed' && ep.claimed_by) {
        const w = ensureWorker(ep.claimed_by);
        if (w) {
          w.active_claim = {
            episode_id: ep.id,
            title: ep.burmeseTitle,
            claimed_at: ep.claimed_at,
            heartbeat_at: ep.heartbeat_at,
          };
        }
      }
      for (const log of ep.production_logs || []) {
        const ts = log.at || log.ts || '';
        const isToday = ts.startsWith(todayPrefix);
        timeline.push({
          ts,
          episode_id: ep.id,
          title: ep.burmeseTitle,
          actor: log.actor || 'system',
          action: log.action || `${log.from || ''}→${log.to || ''}`,
          from: log.from || '',
          to: log.to || '',
          note: log.reason || log.note || '',
        });
        const w = ensureWorker(log.actor);
        if (w) {
          if (!w.last_active || ts > w.last_active) w.last_active = ts;
          if (isToday && (log.action === 'claimed' || log.to === 'claimed')) w.today_claims += 1;
          if (isToday && log.to === 'uploaded') w.today_uploads += 1;
        }
        if ((log.action === 'revision_requested' || log.action === 'redo_requested' || log.to === 'redo->pending') && ep.produced_by) {
          const ownerW = ensureWorker(ep.produced_by);
          if (ownerW) ownerW.redo_count += 1;
        }
      }
    }

    timeline.sort((a, b) => (b.ts || '').localeCompare(a.ts || ''));
    return {
      generated_at: new Date().toISOString(),
      standard_version: prodStandard?.version || 'v6',
      workers: [...workers.values()],
      timeline: timeline.slice(0, 40),
    };
  }

  return {
    list,
    listReadOnly,
    get,
    create,
    update,
    remove,
    claim,
    heartbeat,
    reclaimStaleClaims,
    queueEpisode,
    bulkQueue,
    markRedo,
    releaseClaim,
    releaseOwner,
    submitRevision,
    approveEpisode,
    getProductionStandard,
    updateProductionStandard,
    checkSceneVariety,
    getAiOpsStats,
  };
}
