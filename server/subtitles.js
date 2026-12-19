// V2 Animated ASS (FFmpeg libass/HarfBuzz) and SRT (YouTube CC) Generator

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

export function generateAssContent(subtitles, options = {}) {
  const {
    width = 1920,
    height = 1080,
    fontName = getDefaultMyanmarFont(),
    fontSize = 54,
    marginV = 74,
    stylePreset = 'sacred-box',
    rounds = 1,
    roundDuration = 0,
  } = options;

  // V2 Default: crisp white text on subtle semi-transparent dark box (bottom-center)
  let primaryColour = '&H00FFFFFF';
  let outlineColour = '&H96080A10';
  let backColour = '&H96080A10';
  let borderStyle = 3;
  let outline = 16;
  let shadow = 0;
  let fadeTag = '{\\fad(300,300)}';

  if (stylePreset === 'golden-glow') {
    primaryColour = '&H00C8EEFF';
    outlineColour = '&H00102448';
    backColour = '&H90050508';
    borderStyle = 1;
    outline = 3.5;
    shadow = 3;
    fadeTag = '{\\fad(360,340)\\blur1.0}';
  } else if (stylePreset === 'clean-classic') {
    primaryColour = '&H00FFFFFF';
    outlineColour = '&H00000000';
    backColour = '&H80000000';
    borderStyle = 1;
    outline = 3;
    shadow = 2;
    fadeTag = '{\\fad(260,260)}';
  }

  const header = `[Script Info]
Title: Kyar Yeik Dhamma Studio Subtitles V2
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Dhamma,${fontName},${fontSize},${primaryColour},&H0080D0FF,${outlineColour},${backColour},1,0,0,0,100,100,0,0,${borderStyle},${outline},${shadow},2,100,100,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const totalRounds = Math.max(1, Number(rounds) || 1);
  const events = [];

  for (let r = 0; r < totalRounds; r++) {
    const offset = r * roundDuration;
    for (const s of subtitles || []) {
      const text = s.pali ?? s.text ?? '';
      if (!text || s.end <= s.start) continue;
      const start = formatAssTime(s.start + offset);
      const end = formatAssTime(s.end + offset);
      events.push(`Dialogue: 0,${start},${end},Dhamma,,0,0,0,,${fadeTag}${escapeAssText(text)}`);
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
