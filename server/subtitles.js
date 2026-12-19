// Utilities to generate animated ASS (for FFmpeg libass/HarfBuzz) and SRT (for YouTube CC)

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
    fontName = 'Myanmar Text',
    fontSize = 54,
    marginV = 78,
    stylePreset = 'golden-glow',
  } = options;

  // ASS colors are &HAABBGGRR
  let primaryColour = '&H00D8F5FF'; // warm cream-gold
  let outlineColour = '&H00121828'; // deep dark outline
  let backColour = '&H88080A10'; // soft dark shadow/box
  let borderStyle = 1;
  let outline = 3.2;
  let shadow = 2.2;
  let fadeTag = '{\\fad(380,380)}';

  if (stylePreset === 'golden-glow') {
    primaryColour = '&H00C8EEFF'; // warm luminous gold-white
    outlineColour = '&H00102448'; // warm dark bronze outline
    backColour = '&H90050508';
    outline = 3.5;
    shadow = 3;
    fadeTag = '{\\fad(420,380)\\blur1.2}';
  } else if (stylePreset === 'sacred-box') {
    primaryColour = '&H00F0FAFF';
    outlineColour = '&H8008080C';
    backColour = '&H8008080C';
    borderStyle = 3; // opaque rounded-like background box
    outline = 16;
    shadow = 0;
    fadeTag = '{\\fad(320,320)}';
  } else if (stylePreset === 'clean-classic') {
    primaryColour = '&H00FFFFFF';
    outlineColour = '&H00000000';
    backColour = '&H80000000';
    outline = 3;
    shadow = 2;
    fadeTag = '{\\fad(280,280)}';
  }

  const header = `[Script Info]
Title: Kyar Yeik Dhamma Studio Subtitles
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Dhamma,${fontName},${fontSize},${primaryColour},&H0080D0FF,${outlineColour},${backColour},1,0,0,0,100,100,0,0,${borderStyle},${outline},${shadow},2,110,110,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const events = (subtitles || [])
    .filter((s) => s.pali && s.end > s.start)
    .map((s) => {
      const start = formatAssTime(s.start);
      const end = formatAssTime(s.end);
      const txt = escapeAssText(s.pali);
      return `Dialogue: 0,${start},${end},Dhamma,,0,0,0,,${fadeTag}${txt}`;
    })
    .join('\n');

  return `\uFEFF${header}${events}\n`;
}

export function generateSrtContent(subtitles, field = 'en', rounds = 1, roundDuration = 0) {
  const entries = [];
  let idx = 1;
  const totalRounds = Math.max(1, Number(rounds) || 1);

  for (let r = 0; r < totalRounds; r++) {
    const offset = r * roundDuration;
    for (const s of subtitles || []) {
      const text = s[field];
      if (!text || s.end <= s.start) continue;
      entries.push(
        `${idx++}\n${formatSrtTime(s.start + offset)} --> ${formatSrtTime(s.end + offset)}\n${text.trim()}\n`
      );
    }
  }
  return `\uFEFF${entries.join('\n')}`;
}
