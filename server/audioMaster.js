// Broadcast-Grade Dhamma Audio Mastering Engine (FFmpeg)
// Noise Cleanup + Warm Temple EQ + Sacred Reverb + Procedural Copyright-Free Ambience + Vocal Pitch/Speed Control

export const AUDIO_MASTER_PRESETS = {
  dhamma_clean: {
    label: 'Clean Dhamma Master',
    noiseReduction: 'light',
    warmEq: true,
    reverb: 'light',
    ambience: 'none',
    ambienceDb: -24,
    pitchSemitones: 0,
    speed: 1.0,
    normalizeLufs: -16,
  },
  temple_rain: {
    label: 'Sacred Temple + Soft Rain',
    noiseReduction: 'light',
    warmEq: true,
    reverb: 'temple',
    ambience: 'soft_rain',
    ambienceDb: -24,
    pitchSemitones: 0,
    speed: 1.0,
    normalizeLufs: -16,
  },
  deep_monastic: {
    label: 'Deep Calm Voice + Bowl',
    noiseReduction: 'light',
    warmEq: true,
    reverb: 'light',
    ambience: 'singing_bowl',
    ambienceDb: -26,
    pitchSemitones: -1.5,
    speed: 0.97,
    normalizeLufs: -16,
  },
  bright_clear: {
    label: 'Bright Clear Narration',
    noiseReduction: 'strong',
    warmEq: true,
    reverb: 'off',
    ambience: 'none',
    ambienceDb: -24,
    pitchSemitones: 1.5,
    speed: 1.0,
    normalizeLufs: -16,
  },
};

export function normalizeMasterOptions(raw = {}) {
  const preset = raw.preset && AUDIO_MASTER_PRESETS[raw.preset] ? AUDIO_MASTER_PRESETS[raw.preset] : null;
  const src = preset ? { ...preset, ...raw } : raw;

  const noiseReduction = ['off', 'light', 'strong'].includes(src.noiseReduction) ? src.noiseReduction : 'light';
  const warmEq = src.warmEq !== false;
  const reverb = ['off', 'light', 'temple', 'hall'].includes(src.reverb) ? src.reverb : 'light';
  const ambience = ['none', 'soft_rain', 'temple_breeze', 'singing_bowl'].includes(src.ambience) ? src.ambience : 'none';
  const ambienceDb = Math.max(-36, Math.min(-10, Number(src.ambienceDb ?? -24)));
  const pitchSemitones = Math.max(-6, Math.min(6, Number(src.pitchSemitones ?? 0)));
  const speed = Math.max(0.85, Math.min(1.15, Number(src.speed ?? 1.0)));
  const normalizeLufs = Math.max(-24, Math.min(-12, Number(src.normalizeLufs ?? -16)));

  return {
    noiseReduction,
    warmEq,
    reverb,
    ambience,
    ambienceDb: Number(ambienceDb.toFixed(1)),
    pitchSemitones: Number(pitchSemitones.toFixed(2)),
    speed: Number(speed.toFixed(3)),
    normalizeLufs,
  };
}

function buildAtempoChain(factor) {
  const parts = [];
  let rem = factor;
  while (rem < 0.5) {
    parts.push('atempo=0.5');
    rem /= 0.5;
  }
  while (rem > 2.0) {
    parts.push('atempo=2.0');
    rem /= 2.0;
  }
  if (Math.abs(rem - 1.0) > 0.0005) {
    parts.push(`atempo=${rem.toFixed(5)}`);
  }
  return parts;
}

/**
 * Builds an FFmpeg filter_complex graph for non-destructive Dhamma vocal mastering.
 * Returns { filterComplex, mapLabel, normalizedOptions }.
 */
export function buildAudioMasterFilterComplex(rawOpts = {}) {
  const opts = normalizeMasterOptions(rawOpts);
  const voiceChain = ['aresample=44100', 'aformat=sample_rates=44100:channel_layouts=stereo'];

  // 1. Noise Cleanup (removes cassette hiss, AC hum, low-end rumble)
  if (opts.noiseReduction === 'light') {
    voiceChain.push('highpass=f=70', 'lowpass=f=12500', 'afftdn=nf=-22:nr=10');
  } else if (opts.noiseReduction === 'strong') {
    voiceChain.push('highpass=f=85', 'lowpass=f=10500', 'afftdn=nf=-28:nr=16');
  }

  // 2. Vocal Pitch / Tone & Speed Control (preserves duration when speed === 1.0!)
  const hasPitch = Math.abs(opts.pitchSemitones) > 0.01;
  const hasSpeed = Math.abs(opts.speed - 1.0) > 0.002;
  if (hasPitch || hasSpeed) {
    const pitchRatio = Math.pow(2, opts.pitchSemitones / 12);
    if (hasPitch) {
      const newRate = Math.max(16000, Math.min(96000, Math.round(44100 * pitchRatio)));
      voiceChain.push(`asetrate=${newRate}`, 'aresample=44100');
    }
    const tempoRatio = opts.speed / pitchRatio;
    voiceChain.push(...buildAtempoChain(tempoRatio));
  }

  // 3. Warm Temple EQ + Gentle Dynamic Compression
  if (opts.warmEq) {
    voiceChain.push(
      'equalizer=f=180:width_type=o:width=1.2:g=2.5',
      'equalizer=f=380:width_type=o:width=1.0:g=-1.5',
      'equalizer=f=2800:width_type=o:width=1.2:g=2.0',
      'equalizer=f=6800:width_type=o:width=1.0:g=-1.5',
      'acompressor=threshold=-20dB:ratio=2.2:attack=15:release=180:makeup=1.5'
    );
  }

  // 4. Sacred Temple Reverb (natural reflections)
  if (opts.reverb === 'light') {
    voiceChain.push('aecho=0.85:0.88:38|75:0.14|0.08');
  } else if (opts.reverb === 'temple') {
    voiceChain.push('aecho=0.82:0.86:55|110|165:0.22|0.14|0.08');
  } else if (opts.reverb === 'hall') {
    voiceChain.push('aecho=0.80:0.84:75|150|230:0.28|0.18|0.11');
  }

  // 5. Optional Procedural Copyright-Free Natural Ambience Layer
  const parts = [];
  if (opts.ambience !== 'none') {
    parts.push(`[0:a]${voiceChain.join(',')}[voice]`);
    const volDb = `${opts.ambienceDb}dB`;
    if (opts.ambience === 'soft_rain') {
      parts.push(
        `anoisesrc=color=pink:sample_rate=44100:amplitude=0.25,aformat=channel_layouts=stereo,highpass=f=450,lowpass=f=4200,aecho=0.8:0.88:30:0.2,volume=${volDb}[amb]`
      );
    } else if (opts.ambience === 'temple_breeze') {
      parts.push(
        `anoisesrc=color=brown:sample_rate=44100:amplitude=0.35,aformat=channel_layouts=stereo,bandpass=f=240:width_type=h:w=320,tremolo=f=0.14:d=0.45,volume=${volDb}[amb]`
      );
    } else if (opts.ambience === 'singing_bowl') {
      parts.push(
        `aevalsrc='0.14*sin(2*PI*136.1*t)+0.07*sin(2*PI*272.2*t)+0.03*sin(2*PI*408.3*t)':s=44100:c=stereo,lowpass=f=900,tremolo=f=0.18:d=0.35,volume=${volDb}[amb]`
      );
    }
    parts.push(
      `[voice][amb]amix=inputs=2:duration=first:dropout_transition=2:normalize=0,loudnorm=I=${opts.normalizeLufs}:TP=-1.5:LRA=11[aout]`
    );
  } else {
    voiceChain.push(`loudnorm=I=${opts.normalizeLufs}:TP=-1.5:LRA=11`);
    parts.push(`[0:a]${voiceChain.join(',')}[aout]`);
  }

  return {
    filterComplex: parts.join(';'),
    mapLabel: '[aout]',
    normalizedOptions: opts,
  };
}
