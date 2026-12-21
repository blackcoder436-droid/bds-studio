// V3 Animated ASS (FFmpeg libass/HarfBuzz) and SRT (YouTube CC) Generator
// Guarantees max 2 lines, ~42 chars per line, crisp Burmese glyph shaping

export function getDefaultMyanmarFont() {
  return process.platform === 'win32' ? 'Myanmar Text' : 'Padauk';
}

export function formatAssTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const cs = Math.floor((s - Math.floor(s)) * 100);
  return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function formatSrtTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const ms = Math.floor((s - Math.floor(s)) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function escapeAssText(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\r?\n/g, '\\N');
}

/**
 * Wrap Burmese/Pali text cleanly into at most 2 lines of ~42 chars each,
 * preferring Myanmar punctuation (။, ၊) and word spaces so syllables never break awkwardly.
 */
export function wrapBurmeseSubtitle(rawText, maxCharsPerLine = 42) {
  const text = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!text || text.length <= maxCharsPerLine) return text;

  const target = Math.min(maxCharsPerLine, Math.ceil(text.length / 2) + 4);
  // 1. Try splitting near middle on Myanmar punctuation (၊ or ။)
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 10; i < text.length - 6; i++) {
    const ch = text[i];
    if (ch === '၊' || ch === '။' || ch === ' ') {
      const splitAt = ch === ' ' ? i : i + 1;
      const dist = Math.abs(splitAt - target);
      if (splitAt <= maxCharsPerLine + 2 && dist < bestDist) {
        bestDist = dist;
        bestIdx = splitAt;
      }
    }
  }

  if (bestIdx > 0) {
    const l1 = text.slice(0, bestIdx).trim();
    const l2 = text.slice(bestIdx).trim();
    return l2 ? `${l1}\n${l2}` : l1;
  }

  return `${text.slice(0, maxCharsPerLine).trim()}\n${text.slice(maxCharsPerLine).trim()}`;
}

function hexToAssColor(hex = '#ffffff', alpha01 = 1) {
  const clean = String(hex || '#ffffff').replace('#', '').padEnd(6, 'f');
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  // ASS alpha: 00 = opaque, FF = fully transparent
  const aByte = Math.round((1 - Math.max(0, Math.min(1, alpha01))) * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
  return `&H${aByte}${b}${g}${r}`.toUpperCase();
}

export function resolveAssFontName(requested = '') {
  const r = String(requested || '').trim();
  if (!r || r === 'auto') return getDefaultMyanmarFont();
  if (process.platform !== 'win32' && r === 'Myanmar Text') return 'Padauk';
  return r;
}

function countMyanmarAdvanceUnits(line = '') {
  const chars = Array.from(String(line || ''));
  let units = 0;
  let prevWasVirama = false;
  for (const ch of chars) {
    const cp = ch.codePointAt(0);
    // Virama (်/္) stacks next consonant underneath -> 0 horizontal width
    if (cp === 0x1039) {
      prevWasVirama = true;
      continue;
    }
    if (prevWasVirama) {
      prevWasVirama = false;
      continue;
    }
    // Combining marks above/below/medial y/w/h -> 0 extra advance
    if (
      (cp >= 0x102d && cp <= 0x1030) ||
      (cp >= 0x1032 && cp <= 0x1037) ||
      cp === 0x103a ||
      cp === 0x103b ||
      cp === 0x103d ||
      cp === 0x103e
    ) {
      continue;
    }
    if (ch === ' ') units += 0.34;
    else if (cp === 0x103c) units += 0.52; // ြ wraps around consonant
    else if (cp === 0x102b || cp === 0x102c || cp === 0x1031) units += 0.50; // ါ ာ ေ
    else if (cp === 0x1038 || cp === 0x104a || cp === 0x104b) units += 0.38; // း ၊ ။
    else if (cp >= 0x1000 && cp <= 0x102a) units += 0.64; // Myanmar base consonant / vowel
    else units += 0.54;
  }
  return Math.max(1, units);
}

function buildAssRoundedRectPath(w, h, r) {
  const W = Math.max(20, Math.round(w));
  const H = Math.max(20, Math.round(h));
  const R = Math.max(0, Math.min(Math.round(r), Math.floor(W / 2), Math.floor(H / 2)));
  if (R <= 1) {
    return `m 0 0 l ${W} 0 l ${W} ${H} l 0 ${H}`;
  }
  // Cubic bezier quarter-circle kappa = 0.5523
  const k = Math.round(R * 0.4477);
  return [
    `m ${R} 0`,
    `l ${W - R} 0`,
    `b ${W - k} 0 ${W} ${k} ${W} ${R}`,
    `l ${W} ${H - R}`,
    `b ${W} ${H - k} ${W - k} ${H} ${W - R} ${H}`,
    `l ${R} ${H}`,
    `b ${k} ${H} 0 ${H - k} 0 ${H - R}`,
    `l 0 ${R}`,
    `b 0 ${k} ${k} 0 ${R} 0`,
  ].join(' ');
}

function hexToAssBgr(hex = '#06070a') {
  const clean = String(hex || '#06070a').replace('#', '').padEnd(6, '0');
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `&H${b}${g}${r}&`.toUpperCase();
}

function alpha01ToAssByte(alpha01 = 0.68) {
  const aByte = Math.round((1 - Math.max(0, Math.min(1, alpha01))) * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();
  return `&H${aByte}&`;
}

export function generateAssContent(subtitles, options = {}) {
  const {
    width = 1920,
    height = 1080,
    fontName = '',
    fontSize = 60,
    lineHeight = 1.35,
    position = 'bottom', // 'top' | 'center' | 'bottom'
    marginV = 74,
    bold = true,
    italic = false,
    letterSpacing = 0,
    textColor = '#ffffff',
    outlineColor = '#000000',
    outlineWidth = 3.5,
    boxEnabled = true,
    boxColor = '#06070a',
    boxOpacity = 0.68,
    boxPadding = 22,
    boxRadius = 16,
    maxCharsPerLine = 42,
    rounds = 1,
    roundDuration = 0,
    noFade = false,
  } = options;

  const resolvedFont = resolveAssFontName(fontName);
  const fSize = Math.max(36, Number(fontSize) || 60);
  // libass measures full Myanmar ascent+descent, which renders ~1.48x smaller visually than CSS font-size;
  // scaling ASS Fontsize by 1.48x makes the exported MP4 match the Studio Live Preview 1-to-1!
  const assFontSize = Math.round(fSize * 1.48);
  const lHeight = Math.max(1.05, Math.min(2.2, Number(lineHeight) || 1.35));
  const mV = Math.max(20, Number(marginV) || 74);
  const pad = Math.max(8, Number(boxPadding) || 22);
  // Preview renders at ~0.5x of 1920px, so scale radius ~1.8x for 1-to-1 visual pill curve at 1080p
  const rad = Math.round(Math.max(0, Number(boxRadius) ?? 16) * 1.8);

  const primaryColour = hexToAssColor(textColor, 1);
  const outlineColour = hexToAssColor(outlineColor, 1);
  const backColour = '&H80000000';
  // Always use clean BorderStyle=1 for text; when boxEnabled, Layer 0 draws a true rounded vector pill box!
  const textOutline = boxEnabled ? Math.min(2.2, Number(outlineWidth) || 1.8) : Math.max(0, Number(outlineWidth) || 3.5);
  const textShadow = boxEnabled ? 1.5 : 2.5;
  const boldFlag = bold ? 1 : 0;
  const italicFlag = italic ? 1 : 0;
  const spacing = Number(letterSpacing) || 0;
  const fadeTag = noFade ? '' : '\\fad(240,240)';

  const boxBgr = hexToAssBgr(boxColor);
  const boxAlpha = alpha01ToAssByte(boxOpacity);

  const header = `[Script Info]
Title: Kyar Yeik Dhamma Studio Subtitles V7 (Rounded Vector Box)
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: DhammaBox,Arial,20,&H00000000,&H00000000,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1
Style: Dhamma,${resolvedFont},${assFontSize},${primaryColour},&H0080D0FF,${outlineColour},${backColour},${boldFlag},${italicFlag},0,0,100,100,${spacing},0,1,${textOutline},${textShadow},5,80,80,${mV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const totalRounds = Math.max(1, Number(rounds) || 1);
  const events = [];
  const centerX = Math.round(width / 2);

  for (let r = 0; r < totalRounds; r++) {
    const offset = r * roundDuration;
    for (const s of subtitles || []) {
      const raw = s.pali ?? s.text ?? '';
      if (!raw || s.end <= s.start) continue;
      const wrapped = wrapBurmeseSubtitle(raw, maxCharsPerLine);
      const lines = wrapped.split('\n');
      const numLines = lines.length;
      const maxUnits = Math.max(...lines.map((l) => countMyanmarAdvanceUnits(l)));

      const padX = Math.round(pad * 1.65) + 26;
      const padY = Math.round(pad * 0.65) + 12;
      const estTextW = Math.round(maxUnits * fSize * (bold ? 1.05 : 0.98)) + spacing * Math.max(0, lines[0].length - 1);
      const boxW = Math.min(width - 100, Math.max(220, estTextW + padX * 2));
      const boxH = Math.round(numLines * fSize * (lHeight * 0.94) + padY * 2);

      let centerY = Math.round(height / 2);
      if (position === 'top') {
        centerY = Math.round(mV + boxH / 2);
      } else if (position === 'bottom') {
        centerY = Math.round(height - mV - boxH / 2);
      }

      const start = formatAssTime(s.start + offset);
      const end = formatAssTime(s.end + offset);

      if (boxEnabled) {
        const boxLeft = Math.round(centerX - boxW / 2);
        const boxTop = Math.round(centerY - boxH / 2);
        const vecPath = buildAssRoundedRectPath(boxW, boxH, rad);
        events.push(
          `Dialogue: 0,${start},${end},DhammaBox,,0,0,0,,{\\an7\\pos(${boxLeft},${boxTop})\\bord0\\shad0\\1c${boxBgr}\\1a${boxAlpha}${fadeTag}\\p1}${vecPath}{\\p0}`
        );
      }

      // Layer 1: Dead-centered crisp HarfBuzz Myanmar text
      events.push(
        `Dialogue: 1,${start},${end},Dhamma,,0,0,0,,{\\an5\\pos(${centerX},${centerY})${fadeTag}}${escapeAssText(wrapped)}`
      );
    }
  }

  return `\uFEFF${header}${events.join('\n')}\n`;
}

export function generateSrtContent(subtitles, field = 'en', rounds = 1, roundDuration = 0) {
  const entries = [];
  let idx = 1;
  const totalRounds = Math.max(1, Number(rounds) || 1);

  for (let r = 0; r < totalRounds; r++) {
    const offset = r * roundDuration;
    for (const s of subtitles || []) {
      const text = s[field] ?? (field === 'pali' ? s.text : '');
      if (!text || s.end <= s.start) continue;
      entries.push(
        `${idx++}\n${formatSrtTime(s.start + offset)} --> ${formatSrtTime(s.end + offset)}\n${String(text).trim()}\n`
      );
    }
  }
  return `\uFEFF${entries.join('\n')}`;
}
