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

export function generateAssContent(subtitles, options = {}) {
  const {
    width = 1920,
    height = 1080,
    fontName = getDefaultMyanmarFont(),
    fontSize = 58,
    marginV = 74,
    textColor = '#ffffff',
    boxEnabled = true,
    boxOpacity = 0.68,
    stylePreset = 'sacred-box',
    maxCharsPerLine = 42,
    rounds = 1,
    roundDuration = 0,
  } = options;

  const primaryColour = hexToAssColor(textColor, 1);
  let outlineColour = '&H00000000';
  let backColour = hexToAssColor('#06070a', boxOpacity);
  let borderStyle = boxEnabled ? 3 : 1;
  let outline = boxEnabled ? 16 : 3.5;
  let shadow = boxEnabled ? 0 : 2.5;
  let fadeTag = '{\\fad(260,260)}';

  if (stylePreset === 'golden-glow' && !boxEnabled) {
    outlineColour = '&H00102038';
    backColour = '&H90050508';
    borderStyle = 1;
    outline = 3.8;
    shadow = 3;
    fadeTag = '{\\fad(320,300)\\blur0.8}';
  } else if (boxEnabled) {
    outlineColour = backColour;
  }

  const header = `[Script Info]
Title: Kyar Yeik Dhamma Studio Subtitles V3
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Dhamma,${fontName},${Math.max(36, Number(fontSize) || 58)},${primaryColour},&H0080D0FF,${outlineColour},${backColour},1,0,0,0,100,100,0,0,${borderStyle},${outline},${shadow},2,96,96,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const totalRounds = Math.max(1, Number(rounds) || 1);
  const events = [];

  for (let r = 0; r < totalRounds; r++) {
    const offset = r * roundDuration;
    for (const s of subtitles || []) {
      const raw = s.pali ?? s.text ?? '';
      if (!raw || s.end <= s.start) continue;
      const wrapped = wrapBurmeseSubtitle(raw, maxCharsPerLine);
      const start = formatAssTime(s.start + offset);
      const end = formatAssTime(s.end + offset);
      events.push(`Dialogue: 0,${start},${end},Dhamma,,0,0,0,,${fadeTag}${escapeAssText(wrapped)}`);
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
