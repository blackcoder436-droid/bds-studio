// Bundled Theravada Pali-Myanmar Canonical Wordlist & Foreign-Script Transliterator
// Used to: (1) Deterministically eliminate stray Thai/Devanagari/Sinhala script in Pali cues,
// (2) Flag unknown/suspect Pali tokens for human proofread WITHOUT blindly auto-replacing valid variants.

export const FOREIGN_SCRIPT_REGEX = /[\u0E00-\u0E7F\u0900-\u097F\u0D80-\u0DFF\u0E80-\u0EFF\u1780-\u17FFa-zA-Z]/g;

export function findForeignMatches(text) {
  const s = String(text || '');
  return s.match(FOREIGN_SCRIPT_REGEX) || [];
}

export function countForeignChars(text) {
  return findForeignMatches(text).length;
}

// Common Pali-Thai whole-word / prefix fixes seen in Gemini ASR outputs
const THAI_PALI_PHRASE_MAP = [
  ['อัตต', 'အတ္တ'],
  ['อัต', 'အတ္တ'],
  ['อตุ', 'အတု'],
  ['พุทธ', 'ဗုဒ္ဓ'],
  ['ธัมม', 'ဓမ္မ'],
  ['สังฆ', 'သံဃ'],
  ['เมตต', 'မေတ္တ'],
  ['มังคล', 'မင်္ဂလ'],
  ['รัตน', 'ရတန'],
  ['นโม', 'နမော'],
  ['ตัสส', 'တဿ'],
  ['ภควโต', 'ဘဂဝတော'],
  ['อรหโต', 'အရဟတော'],
  ['สัมมา', 'သမ္မာ'],
  ['สัพพ', 'သဗ္ဗ'],
  ['เทวตา', 'ဒေဝတာ'],
  ['สาธุ', 'သာဓု'],
];

const THAI_TO_MYANMAR_CHAR = {
  'ก': 'က', 'ข': 'ခ', 'ค': 'ဂ', 'ฆ': 'ဃ', 'ง': 'င',
  'จ': 'စ', 'ฉ': 'ဆ', 'ช': 'ဇ', 'ซ': 'ဇ', 'ฌ': 'ဈ', 'ญ': 'ည',
  'ฎ': 'ဋ', 'ฏ': 'ဋ', 'ฐ': 'ဌ', 'ฑ': 'ဍ', 'ฒ': 'ဎ', 'ณ': 'ဏ',
  'ด': 'ဒ', 'ต': 'တ', 'ถ': 'ထ', 'ท': 'ဒ', 'ธ': 'ဓ', 'น': 'န',
  'บ': 'ဗ', 'ป': 'ပ', 'ผ': 'ဖ', 'ฝ': 'ဖ', 'พ': 'ဗ', 'ฟ': 'ဖ', 'ภ': 'ဘ', 'ม': 'မ',
  'ย': 'ယ', 'ร': 'ရ', 'ล': 'လ', 'ว': 'ဝ', 'ศ': 'သ', 'ษ': 'သ', 'ส': 'သ', 'ห': 'ဟ', 'ฬ': 'ဠ', 'อ': 'အ', 'ฮ': 'ဟ',
  'ะ': '', 'า': 'ာ', 'ำ': 'ံ', 'ิ': 'ိ', 'ี': 'ီ', 'ึ': 'ိ', 'ื': 'ီ', 'ุ': 'ု', 'ู': 'ူ',
  'ั': '္', '์': '်', 'ํ': 'ံ', 'ฺ': '္', 'ๆ': '', 'ฯ': '။',
};

const DEVANAGARI_TO_MYANMAR_CHAR = {
  'अ': 'အ', 'आ': 'အာ', 'इ': 'ဣ', 'ई': 'ဤ', 'उ': 'ဥ', 'ऊ': 'ဦ', 'ए': 'ဧ', 'ओ': 'ဩ',
  'क': 'က', 'ख': 'ခ', 'ग': 'ဂ', 'घ': 'ဃ', 'ङ': 'င',
  'च': 'စ', 'छ': 'ဆ', 'ज': 'ဇ', 'झ': 'ဈ', 'ञ': 'ည',
  'ट': 'ဋ', 'ठ': 'ဌ', 'ड': 'ဍ', 'ढ': 'ဎ', 'ण': 'ဏ',
  'त': 'တ', 'थ': 'ထ', 'द': 'ဒ', 'ध': 'ဓ', 'न': 'န',
  'प': 'ပ', 'फ': 'ဖ', 'ब': 'ဗ', 'भ': 'ဘ', 'म': 'မ',
  'य': 'ယ', 'र': 'ရ', 'ल': 'လ', 'व': 'ဝ', 'श': 'သ', 'ष': 'သ', 'स': 'သ', 'ह': 'ဟ', 'ळ': 'ဠ',
  'ा': 'ာ', 'ि': 'ိ', 'ी': 'ီ', 'ु': 'ု', 'ू': 'ူ', 'े': 'ေ', 'ो': 'ော', 'ं': 'ံ', 'ः': 'း', '्': '္',
  '।': '၊', '॥': '။',
};

/**
 * Deterministically transliterate stray Thai / Devanagari Pali characters to Myanmar Unicode,
 * and strip stray isolated Latin artifacts in Pali chanting lines.
 */
export function transliterateForeignPaliToMyanmar(rawText) {
  let s = String(rawText || '');
  if (!s || countForeignChars(s) === 0) return s;

  // 1. Apply known Thai-Pali phrase mappings first (handles preposed vowels & geminates cleanly)
  for (const [th, my] of THAI_PALI_PHRASE_MAP) {
    if (s.includes(th)) s = s.split(th).join(my);
  }

  // 2. Reorder Thai preposed vowels (เ / โ + consonant -> consonant + ေ / ော)
  s = s.replace(/เ([\u0E01-\u0E2E])/g, (_, c) => `${THAI_TO_MYANMAR_CHAR[c] || ''}ေ`);
  s = s.replace(/โ([\u0E01-\u0E2E])/g, (_, c) => `${THAI_TO_MYANMAR_CHAR[c] || ''}ော`);
  s = s.replace(/แ([\u0E01-\u0E2E])/g, (_, c) => `${THAI_TO_MYANMAR_CHAR[c] || ''}ေ`);

  // 3. Map remaining Thai & Devanagari characters
  let out = '';
  for (const ch of s) {
    if (ch in THAI_TO_MYANMAR_CHAR) {
      out += THAI_TO_MYANMAR_CHAR[ch];
    } else if (ch in DEVANAGARI_TO_MYANMAR_CHAR) {
      out += DEVANAGARI_TO_MYANMAR_CHAR[ch];
    } else if (/[\u0E00-\u0E7F\u0900-\u097F\u0D80-\u0DFF\u0E80-\u0EFF\u1780-\u17FF]/.test(ch)) {
      // Drop any remaining unmapped foreign tone mark
    } else {
      out += ch;
    }
  }

  // 4. Remove stray Latin characters inside predominantly Myanmar/Pali lines
  const myCount = (out.match(/[\u1000-\u109F]/g) || []).length;
  if (myCount >= 4) {
    out = out.replace(/[a-zA-Z]+/g, ' ');
  }

  return out.replace(/\s+/g, ' ').trim();
}

// Canonical Theravada Pali & Myanmar Dhamma wordlist (Paritta 11 Suttas, Patthana, Dhammacakka, Mahasamaya, Anattalakkhana, blessings)
const CANONICAL_PALI_TOKENS = new Set([
  // Common particles & connectors
  'စ', 'ဝါ', 'တေ', 'မေ', 'န', 'နော', 'ဟိ', 'တံ', 'ယံ', 'သာ', 'သော', 'တိ', 'ဣတိ', 'ဧတံ', 'ဧဝံ',
  'အထ', 'တတြ', 'ယထာ', 'တထာ', 'ပိ', 'ခေါ', 'တု', 'ကိဉ္စိ', 'သဗ္ဗေ', 'သဗ္ဗ', 'သဗ္ဗဒါ', 'သဗ္ဗတ္ထ',
  'ယေ', 'ကေစိ', 'ဣဓ', 'ဟုရံ', 'ပန', 'ဝေါ', 'တုမှေ', 'အမှေ', 'မမ', 'မယာ', 'တဿ', 'အဿ',
  // Namo Tassa & Devata Invitation
  'နမော', 'ဘဂဝတော', 'အရဟတော', 'သမ္မာသမ္ဗုဒ္ဓဿ', 'သမ္မာ', 'သမ္ဗုဒ္ဓဿ', 'သမန္တာ', 'စက္ကဝါဠေသု',
  'အတြာ', 'ဂစ္ဆန္တု', 'ဒေဝတာ', 'သဒ္ဓမ္မံ', 'မုနိရာဇဿ', 'သုဏန္တု', 'သဂ္ဂမောက္ခဒံ',
  'ဓမ္မဿဝန', 'ဓမ္မသဝန', 'ကာလော', 'အယံ', 'ဘဒ္ဒန္တာ', 'သန္တာ', 'သန္တစိတ္တာ', 'တိသရဏသရဏာ',
  'ဧတ္ထ', 'လောကန္တရေ', 'ဘုမ္မာဘုမ္မာ', 'ဒေဝါ', 'ဂုဏဂဏဂဟဏ', 'ဗျာဝဋာ', 'သဗ္ဗကာလံ',
  'ဧတေ', 'အာယန္တု', 'ဝရကနကမယေ', 'မေရုရာဇေ', 'ဝသန္တော', 'သန္တော', 'သဟေတုံ', 'မုနိဝရဝစနံ',
  'သောတုမဂ္ဂံ', 'သမဂ္ဂါ', 'သဗ္ဗေသု', 'ယက္ခာ', 'ဗြာဟ္မဏော', 'အမှေဟိ', 'ကတံ', 'ပုညံ',
  'သဗ္ဗသမ္ပတ္တိ', 'သာဓကံ', 'အနုမောဒိတွာ', 'သာသနေ', 'ရတာ', 'ပမာဒရဟိတာ', 'ဟောန္တု',
  'အာရက္ခာသု', 'ဝိသေသတော', 'သာသနဿ', 'လောကဿ', 'ဝုဍ္ဎီ', 'ဘဝတု', 'သာသနမ္ပိ', 'လောကဉ္စ',
  'ရက္ခန္တု', 'သဒ္ဓိံ', 'သုခီ', 'ပရိဝါရေဟိ', 'အတ္တနော', 'အနီဃာ', 'သုမနာ', 'သဟ', 'ဉာတိဘိ',
  'ရာဇတော', 'စောရတော', 'မနုဿတော', 'အမနုဿတော', 'အဂ္ဂိတော', 'ဥဒကတော', 'ပိသာစတော', 'ခါဏုကတော',
  'ကဏ္ဋကတော', 'နက္ခတ္တတော', 'ဇနပဒရောဂတော', 'အသဒ္ဓမ္မတော', 'အသန္ဒိဋ္ဌိတော', 'အသပ္ပုရိသတော',
  // Mangala Sutta
  'ယံ', 'မင်္ဂလံ', 'ဒွါဒသဟိ', 'စိန္တယိံသု', 'သဒေဝကာ', 'သောတ္ထာနံ', 'နာဓိဂစ္ဆန္တိ', 'အဋ္ဌတိံသဉ္စ',
  'မင်္ဂလမုတ္တမံ', 'ဒေသိတံ', 'ဒေဝဒေဝေန', 'သဗ္ဗပါပဝိနာသနံ', 'သဗ္ဗလောကဟိတတ္ထာယ', 'မင်္ဂလံ',
  'ဘဏာမ', 'ဟေ', 'သုတံ', 'ဧကံ', 'သမယံ', 'ဘဂဝါ', 'သာဝတ္ထိယံ', 'ဝိဟရတိ', 'ဇေတဝနေ',
  'အနာထပိဏ္ဍိကဿ', 'အာရာမေ', 'အညတရာ', 'အဘိက္ကန္တာယ', 'ရတ္တိယာ', 'အဘိက္ကန္တဝဏ္ဏာ', 'ကေဝလကပ္ပံ',
  'ဇေတဝနံ', 'ဩဘာသေတွာ', 'ယေန', 'တေနုပသင်္ကမိ', 'ဥပသင်္ကမိတွာ', 'ဘဂဝန္တံ', 'အဘိဝါဒေတွာ',
  'ဧကမန္တံ', 'အဋ္ဌာသိ', 'ဌိတာ', 'ဂါထာယ', 'အဇ္ဈဘာသိ', 'ဗဟူ', 'မနုဿာ', 'မင်္ဂလာနိ', 'အစိန္တယုံ',
  'အာကင်္ခမာနာ', 'သောတ္ထာနံ', 'ဗြူဟိ', 'အသေဝနာ', 'ဗာလာနံ', 'ပဏ္ဍိတာနဉ္စ', 'သေဝနာ',
  'ပူဇာ', 'ပူဇနေယျာနံ', 'ပတိရူပဒေသဝါသော', 'ပုဗ္ဗေ', 'ကတပုညတာ', 'အတ္တသမ္မာပဏိဓိ',
  'ဗာဟုသစ္စဉ္စ', 'သိပ္ပဉ္စ', 'ဝိနယော', 'သုသိက္ခိတော', 'သုဘာသိတာ', 'ယာ', 'ဝါစာ',
  'မာတာပိတု', 'ဥပဋ္ဌာနံ', 'ပုတ္တဒါရဿ', 'သင်္ဂဟော', 'အနာကုလာ', 'ကမ္မန္တာ', 'ဒါနဉ္စ',
  'ဓမ္မစရိယာ', 'ဉာတကာနဉ္စ', 'အနဝဇ္ဇာနိ', 'ကမ္မာနိ', 'အာရတီ', 'ဝိရတီ', 'ပါပါ', 'မဇ္ဇပါနာ',
  'သံယမော', 'အပ္ပမာဒေါ', 'ဓမ္မေသု', 'ဂါရဝေါ', 'နိဝါတော', 'သန္တုဋ္ဌီ', 'ကတညုတာ', 'ကာလေန',
  'ဓမ္မဿဝနံ', 'ခန္တီ', 'သောဝစဿတာ', 'သမဏာနဉ္စ', 'ဒဿနံ', 'ဓမ္မသာကစ္ဆာ', 'တပေါ', 'ဗြဟ္မစရိယဉ္စ',
  'အရိယသစ္စာန', 'နိဗ္ဗာနသစ္ဆိကိရိယာ', 'ဖုဋ္ဌဿ', 'လောကဓမ္မေဟိ', 'စိတ္တံ', 'ယဿ', 'ကမ္ပတိ',
  'အသောကံ', 'ဝိရဇံ', 'ခေမံ', 'ဧတာဒိသာနိ', 'ကတွာန', 'သဗ္ဗတ္ထမပရာဇိတာ', 'သောတ္ထိံ', 'ဂစ္ဆန္တိ',
  // Ratana Sutta
  'ပဏိဓာနတော', 'ပဋ္ဌာယ', 'တထာဂတဿ', 'ဒသ', 'ပါရမိယော', 'ဥပပါရမိယော', 'ပရမတ္ထပါရမိယော',
  'သမတိံသ', 'ပဉ္စ', 'မဟာပရိစ္စာဂေ', 'လောကတ္ထစရိယံ', 'ဉာတတ္ထစရိယံ', 'ဗုဒ္ဓတ္ထစရိယန္တိ',
  'ယာနီဓ', 'ဘူတာနိ', 'သမာဂတာနိ', 'ဘုမ္မာနိ', 'အန္တလိက္ခေ', 'သဗ္ဗေဝ', 'ဘူတာ', 'သုမနာ', 'ဘဝန္တု',
  'အထောပိ', 'သက္ကစ္စ', 'ဘာသိတံ', 'တသ္မာ', 'နိသာမေထ', 'မေတ္တံ', 'ကရောထ', 'မာနုသိယာ', 'ပဇာယ',
  'ဒိဝါ', 'ရတ္တော', 'ဟရန္တိ', 'ဗလိံ', 'ရက္ခထ', 'အပ္ပမတ္တာ', 'ကိဉ္စိ', 'ဝိတ္တံ', 'သဂ္ဂေသု',
  'ရတနံ', 'ပဏီတံ', 'သမံ', 'အတ္ထိ', 'တထာဂတေန', 'ဣဒမ္ပိ', 'ဗုဒ္ဓေ', 'ဓမ္မေ', 'သံဃေ', 'ဧတေန',
  'သစ္စေန', 'သုဝတ္ထိ', 'ဟောတု', 'ခယံ', 'ဝိရာဂံ', 'အမတံ', 'ယဒဇ္ဈဂါ', 'သကျမုနီ', 'သမာဟိတော',
  'တေန', 'ဓမ္မေန', 'သမတ္ထိ', 'ဗုဒ္ဓသေဋ္ဌော', 'ပရိဝဏ္ဏယီ', 'သုစိံ', 'သမာဓိမာနန္တရိကညမာဟု',
  'ပုဂ္ဂလာ', 'အဋ္ဌ', 'သတံ', 'ပသတ္ထာ', 'စတ္တာရိ', 'ဧတာနိ', 'ယုဂါနိ', 'ဒက္ခိဏေယျာ', 'သုဂတဿ',
  'သာဝကာ', 'ဧတေသု', 'ဒိန္နာနိ', 'မဟပ္ဖလာနိ', 'သုပ္ပယုတ္တာ', 'မနသာ', 'ဒဠှေန', 'နိက္ကာမိနော',
  'ဂေါတမသာသနမှိ', 'ပတ္တိပတ္တာ', 'အမတံ', 'ဝိဂယှ', 'လဒ္ဓါ', 'မုဓာ', 'နိဗ္ဗုတိံ', 'ဘုဉ္ဇမာနာ',
  'ယထိန္ဒခီလော', 'ပထဝိဿိတော', 'သိယာ', 'စတုဗ္ဘိ', 'ဝါတေဟိ', 'အသမ္ပကမ္ပိယော', 'တထူပမံ',
  'သပ္ပုရိသံ', 'ဝဒါမိ', 'အရိယသစ္စာနိ', 'အဝေစ္စ', 'ပဿတိ', 'ဂမ္ဘီရပညေန', 'သုဒေသိတာနိ',
  'ကိဉ္စာပိ', 'ဘဝန္တိ', 'ဘုသံ', 'ပမတ္တာ', 'ဘဝံ', 'အဋ္ဌမမာဒိယန္တိ', 'သဟာဝဿ', 'ဒဿနသမ္ပဒါယ',
  'တယဿု', 'ဓမ္မာ', 'ဇဟိတာ', 'သက္ကာယဒိဋ္ဌီ', 'ဝိစိကိစ္ဆိတဉ္စ', 'သီလဗ္ဗတံ', 'ယဒတ္ထိ', 'စတူဟပါယေဟိ',
  'ဝိပ္ပမုတ္တော', 'ဆစ္စာဘိဌာနာနိ', 'အဘဗ္ဗ', 'ကာတုံ', 'ကမ္မံ', 'ကရောတိ', 'ပါပကံ', 'ကာယေန',
  'ဝါစာ', 'ဥဒ', 'စေတသာ', 'အဘဗ္ဗော', 'တဿ', 'ပဋိစ္ဆဒါယ', 'အဘဗ္ဗတာ', 'ဒိဋ္ဌပဒဿ', 'ဝုတ္တာ',
  'ဝနပ္ပဂုမ္ဗေ', 'ယထ', 'ဖုဿိတဂ္ဂေ', 'ဂိမှာနမာသေ', 'ပဌမသ္မိံ', 'ဂိမှေ', 'တထူပမံ', 'ဓမ္မဝရံ',
  'အဒေသယိ', 'နိဗ္ဗာနဂါမိံ', 'ပရမံ', 'ဟိတာယ', 'ဝရော', 'ဝရညူ', 'ဝရဒေါ', 'ဝရာဟရော', 'အနုတ္တရော',
  'ခီဏံ', 'ပုရာဏံ', 'နဝ', 'နတ္ထိ', 'သမ္ဘဝံ', 'ဝိရတ္တစိတ္တာယတိကေ', 'ဘဝသ္မိံ', 'ခီဏဗီဇာ',
  'အဝိရူဠှိဆန္ဒာ', 'နိဗ္ဗန္တိ', 'ဓီရာ', 'ယထာယံ', 'ပဒီပေါ', 'တထာဂတံ', 'ဒေဝမနုဿပူဇိတံ',
  'ဗုဒ္ဓံ', 'ဓမ္မံ', 'သံဃံ', 'နမဿာမ', 'သုဝတ္ထိ',
  // Metta Sutta
  'ယဿာနုဘာဝတော', 'နေဝ', 'ဒဿေန္တိ', 'ဘီသနံ', 'ယမှိ', 'စေဝါနုယုဉ္ဇန္တော', 'ရတ္တိန္ဒိဝမတန္ဒိတော',
  'သုခံ', 'သုပတိ', 'သုတ္တော', 'ပါပံ', 'ပဿတိ', 'ဧဝမာဒိဂုဏူပေတံ', 'ပရိတ္တံ', 'ကရဏီယမတ္ထကုသလေန',
  'ယန္တသန္တံ', 'ပဒံ', 'အဘိသမေစ္စ', 'သက္ကော', 'ဥဇူ', 'သုဟုဇူ', 'သုဝစော', 'စဿ', 'မုဒု',
  'အနတိမာနီ', 'သန္တုဿကော', 'သုဘရော', 'အပ္ပကိစ္စော', 'သလ္လဟုကဝုတ္တိ', 'သန္တိန္ဒြိယော', 'နိပကော',
  'အပ္ပဂဗ္ဘော', 'ကုလေသွနနုဂိဒ္ဓော', 'ခုဒ္ဒမာစရေ', 'ဝိညူ', 'ပရေ', 'ဥပဝဒေယျုံ', 'သုခိနော',
  'ခေမိနော', 'သဗ္ဗသတ္တာ', 'သုခိတတ္တာ', 'ပါဏဘူတတ္ထိ', 'တသာ', 'ထာဝရာ', 'အနဝသေသာ', 'ဒီဃာ',
  'မဟန္တာ', 'မဇ္ဈိမာ', 'ရဿကာ', 'အဏုကထူလာ', 'ဒိဋ္ဌာ', 'အဒိဋ္ဌာ', 'ဒူရေ', 'ဝသန္တိ', 'အဝိဒူရေ',
  'သမ္ဘဝေသီ', 'ပရော', 'ပရံ', 'နိကုဗ္ဗေထ', 'နာတိမညေထ', 'ကတ္ထစိ', 'ကဉ္စိ', 'ဗျာရောသနာ',
  'ပဋိဃသညာ', 'နာညမညဿ', 'ဒုက္ခမိစ္ဆေယျ', 'မာတာ', 'နိယံ', 'ပုတ္တံ', 'အာယုသာ', 'ဧကပုတ္တမနုရက္ခေ',
  'ဧဝမ္ပိ', 'သဗ္ဗဘူတေသု', 'မာနသံ', 'ဘာဝယေ', 'အပရိမာဏံ', 'မေတ္တဉ္စ', 'သဗ္ဗလောကသ္မိံ', 'ဥဒ္ဓံ',
  'အဓော', 'တိရိယဉ္စ', 'အသမ္ဗာဓံ', 'အဝေရမသပတ္တံ', 'တိဋ္ဌံ', 'စရံ', 'နိသိန္နော', 'သယာနော',
  'ယာဝတာဿ', 'ဝိတမိဒ္ဓော', 'သတိံ', 'အဓိဋ္ဌေယျ', 'ဗြဟ္မမေတံ', 'ဝိဟာရမိဓမာဟု', 'ဒိဋ္ဌိဉ္စ',
  'အနုပဂ္ဂမ္မ', 'သီလဝါ', 'ဒဿနေန', 'သမ္ပန္နော', 'ကာမေသု', 'ဝိနယ', 'ဂေဓံ', 'ဇာတုဂ္ဂဗ္ဘသေယျ', 'ပုနရေတီတိ',
  // Khandha, Mora, Vatta, Dhajagga, Atanatiya, Angulimala, Bojjhanga, Pubbanha & Patthana
  'ဝိရူပက္ခေဟိ', 'မေတ္တံ', 'ဧရာပထေဟိ', 'ဆဗျာပုတ္တေဟိ', 'ကဏှာဂေါတမကေဟိ', 'အပါဒကေဟိ', 'ဒွိပါဒကေဟိ',
  'စတုပ္ပဒေဟိ', 'ဗဟုပ္ပဒေဟိ', 'ဟိံသိ', 'အပ္ပမာဏော', 'ဗုဒ္ဓေါ', 'ဓမ္မော', 'သံဃော', 'ပမာဏဝန္တာနိ',
  'သရီသပါနိ', 'အဟိ', 'ဝိစ္ဆိကာ', 'သတပဒီ', 'ဥဏ္ဏာနာဘီ', 'သရဗူ', 'မူသိကာ', 'ကတာ', 'ရက္ခာ',
  'ပရိတ္တာ', 'ပဋိက္ကမန္တု', 'ဘူတာနိ', 'ဥဒေတယံ', 'စက္ခုမာ', 'ဧကရာဇာ', 'ဟရိဿဝဏ္ဏော', 'ပထဝိပ္ပဘာသော',
  'နမဿာမိ', 'ဝိဟရေမု', 'ဒိဝသံ', 'ဗြာဟ္မဏာ', 'ဝေဒဂူ', 'သဗ္ဗဓမ္မေ', 'ပါလယန္တု', 'နမတ္ထု',
  'ဗုဒ္ဓါနံ', 'ဗောဓိယာ', 'ဝိမုတ္တာနံ', 'ဝိမုတ္တိယာ', 'ပရိတ္တံ', 'ကတွာ', 'မောရော', 'စရတိ',
  'အတ္ထိ', 'လောကေ', 'သီလဂုဏော', 'သစ္စံ', 'သောစေယျနုဒ္ဒယာ', 'သစ္စကိရိယံ', 'အကာသံ', 'အနုတ္တရံ',
  'သန္တိ', 'ပက္ခာ', 'အပတနာ', 'ပါဒါ', 'အဝဉ္စနာ', 'မာတာပိတာ', 'နိက္ခန္တာ', 'ဇာတဝေဒ', 'ပဋိက္ကမ',
  'ဣတိပိ', 'အရဟံ', 'ဝိဇ္ဇာစရဏသမ္ပန္နော', 'သုဂတော', 'လောကဝိဒူ', 'ပုရိသဒမ္မသာရထိ', 'သတ္ထာ',
  'ဒေဝမနုဿာနံ', 'သွာက္ခာတော', 'သန္ဒိဋ္ဌိကော', 'အကာလိကော', 'ဧဟိပဿိကော', 'ဩပနေယျိကော',
  'ပစ္စတ္တံ', 'ဝေဒိတဗ္ဗော', 'ဝိညူဟိ', 'သုပ္ပဋိပန္နော', 'ဥဇုပ္ပဋိပန္နော', 'ဉာယပ္ပဋိပန္နော', 'သာမီစိပ္ပဋိပန္နော',
  'ဝိပဿိဿ', 'သိခိဿာပိ', 'ဝေဿဘုဿ', 'ကကုသန္ဓဿ', 'ကောဏာဂမနဿ', 'ကဿပဿ', 'အင်္ဂီရသဿ',
  'ယတောဟံ', 'ဘဂိနိ', 'အရိယာယ', 'ဇာတိယာ', 'ဇာတော', 'နာဘိဇာနာမိ', 'သဉ္စိစ္စ', 'ပါဏံ',
  'ဇီဝိတာ', 'ဝေါရောပေတာ', 'ဗောဇ္ဈင်္ဂေါ', 'သတိသင်္ခါတော', 'ဓမ္မာနံ', 'ဝိစယော', 'ဝီရိယံ',
  'ပီတိ', 'ပဿဒ္ဓိ', 'သမာဓုပေက္ခာ', 'သတ္တေတေ', 'သဗ္ဗဒဿိနာ', 'မုနိနာ', 'သမ္မဒက္ခာတာ', 'ဘာဝိတာ',
  'ဗဟုလီကတာ', 'သံဝတ္တန္တိ', 'အဘိညာယ', 'နိဗ္ဗာနာယ', 'ဗောဓိယာ', 'ဒုန္နိမိတ္တံ', 'အဝမင်္ဂလဉ္စ',
  'ဟေတုပစ္စယော', 'အာရမ္မဏပစ္စယော', 'အဓိပတိပစ္စယော', 'အနန္တရပစ္စယော', 'သမနန္တရပစ္စယော',
  'သဟဇာတပစ္စယော', 'အညမညပစ္စယော', 'နိဿယပစ္စယော', 'ဥပနိဿယပစ္စယော', 'ပုရေဇာတပစ္စယော',
  'ပစ္ဆာဇာတပစ္စယော', 'အာသေဝနပစ္စယော', 'ကမ္မပစ္စယော', 'ဝိပါကပစ္စယော', 'အာဟာရပစ္စယော',
  'ဣန္ဒြိယပစ္စယော', 'ဈာနပစ္စယော', 'မဂ္ဂပစ္စယော', 'သမ္ပယုတ္တပစ္စယော', 'ဝိပ္ပယုတ္တပစ္စယော',
  'အတ္ထိပစ္စယော', 'နတ္ထိပစ္စယော', 'ဝိဂတပစ္စယော', 'အဝိဂတပစ္စယော',
  // Common Myanmar Dhamma intro/closing words
  'ရှေးဦးစွာ', 'သမ္မာဒေဝ', 'နတ်များ', 'တရားတော်', 'ရွတ်ဆို', 'ပူဇော်', 'သာဓု', 'ပါဘုရား', 'ပရိတ်ကြီး', 'သုတ်',
]);

// Common Burmese prose markers (if a token contains Burmese grammatical endings, don't flag it as unknown Pali!)
const BURMESE_PROSE_HINT_RE = /(?:ပါ|သည်|၏|၍|နှင့်|များ|သော|ကို|မှ|တွင်|၌|ပြီး|မယ်|ဘုရား|ဆရာတော်|တရား|ပရိတ်|သုတ်|ဂါထာ|တို့)/;
const PALI_INFLECTION_END_RE = /(?:ဿ|နံ|န္တု|တိ|တော|ေန|သ္မိံ|ေသု|မ္ပိ|ဉ္စ|တ္တာ|ယျ|ထ|ဟိ|ဝါ|ကံ|တံ|ဒံ|မံ|ဝံ|သံ|နိ|ယော|နော|ကော|တော|ဝါ|တာ|နာ|မာ|ရာ|လာ|သာ|ဟာ)$/;

/**
 * Audit subtitles against the bundled Pali-Myanmar wordlist.
 * Flags unknown/suspect tokens WITHOUT auto-replacing spelling variants.
 * Returns { unknown_tokens_count, flagged_cues_count, flags: [{ index, start, end, text, unknown_tokens }] }
 */
export function proofreadPaliDictionary(segments = []) {
  const flags = [];
  let unknownTotal = 0;

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const text = String(s.pali ?? s.text ?? '').trim();
    if (!text) continue;

    // Split on spaces & Myanmar punctuation
    const rawTokens = text
      .split(/[\s၊။,.;:!?()[\]"'“”‘’]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2);

    const unknown = [];
    for (const tok of rawTokens) {
      if (countForeignChars(tok) > 0) {
        unknown.push(`${tok} [foreign]`);
        continue;
      }
      if (CANONICAL_PALI_TOKENS.has(tok)) continue;
      if (BURMESE_PROSE_HINT_RE.test(tok)) continue;
      // Check if token is a compound of 2 known canonical Pali roots or standard Pali inflection
      if (tok.length <= 5 && PALI_INFLECTION_END_RE.test(tok)) continue;
      let composedOfKnown = false;
      for (const root of CANONICAL_PALI_TOKENS) {
        if (root.length >= 4 && tok.includes(root)) {
          composedOfKnown = true;
          break;
        }
      }
      if (!composedOfKnown) {
        unknown.push(tok);
      }
    }

    if (unknown.length > 0) {
      unknownTotal += unknown.length;
      flags.push({
        index: i + 1,
        start: Number(s.start || 0),
        end: Number(s.end || 0),
        text,
        unknown_tokens: [...new Set(unknown)],
      });
    }
  }

  return {
    unknown_tokens_count: unknownTotal,
    flagged_cues_count: flags.length,
    flags,
  };
}

export function getCanonicalPaliVocabulary(limit = 350) {
  return [...CANONICAL_PALI_TOKENS].filter((t) => t.length >= 2).slice(0, limit);
}

export function formatProofreadReportText(firstArg, secondArg, thirdArg = []) {
  // Support both formatProofreadReportText(dictReport, { title, foreignCount, foreignCues })
  // and formatProofreadReportText(episodeTitle, dictReport, foreignCues)
  let episodeTitle = 'Dhamma';
  let dictReport = { flagged_cues_count: 0, unknown_tokens_count: 0, flags: [] };
  let foreignCues = [];
  let foreignCount = 0;

  if (firstArg && typeof firstArg === 'object' && Array.isArray(firstArg.flags)) {
    dictReport = firstArg;
    const opts = secondArg && typeof secondArg === 'object' ? secondArg : {};
    episodeTitle = opts.title || 'Dhamma';
    foreignCues = Array.isArray(opts.foreignCues) ? opts.foreignCues : [];
    foreignCount = Number(opts.foreignCount ?? foreignCues.length) || 0;
  } else {
    episodeTitle = String(firstArg || 'Dhamma');
    if (secondArg && typeof secondArg === 'object') dictReport = secondArg;
    foreignCues = Array.isArray(thirdArg) ? thirdArg : [];
    foreignCount = foreignCues.length;
  }

  const flags = Array.isArray(dictReport.flags) ? dictReport.flags : [];
  const lines = [
    `=== Pali/Myanmar Human Proofread Checklist ===`,
    `Episode: ${episodeTitle}`,
    `Generated: ${new Date().toISOString()}`,
    `Foreign Script Chars/Cues: ${foreignCount}`,
    `Dictionary Flagged Cues: ${dictReport.flagged_cues_count ?? flags.length} (${dictReport.unknown_tokens_count ?? 0} unknown tokens)`,
    '',
  ];
  if (foreignCues.length) {
    lines.push('--- FOREIGN SCRIPT CUES (MUST FIX TO 0 BEFORE COMPOSE) ---');
    for (const c of foreignCues) {
      const idx = c.cue ?? c.index ?? '?';
      lines.push(`Cue #${idx} [${c.start ?? 0}s - ${c.end ?? 0}s] ${c.text || ''}`);
    }
    lines.push('');
  }
  lines.push('--- UNKNOWN / VARIANT PALI TOKENS (HUMAN REVIEW) ---');
  if (!flags.length) {
    lines.push('(None — all tokens matched canonical Pali/Myanmar wordlist)');
  }
  for (const f of flags) {
    lines.push(`Cue #${f.index} [${f.start}s - ${f.end}s] Unknown: ${(f.unknown_tokens || []).join(', ')}`);
    lines.push(`   Text: ${f.text}`);
  }
  return lines.join('\n');
}
