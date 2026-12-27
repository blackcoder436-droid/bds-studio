import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { buildAudioMasterFilterComplex, AUDIO_MASTER_PRESETS } from './audioMaster.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const EDGE_TTS_SCRIPT = path.join(__dirname, 'edge_tts_gen.py');

export const TTS_VOICES = [
  { id: 'my-MM-ThihaNeural', engine: 'edge', label: 'Thiha (မြန်မာ ယောက်ျား · Free)', gender: 'male', free: true },
  { id: 'my-MM-NilarNeural', engine: 'edge', label: 'Nilar (မြန်မာ မိန်းကလေး · Free)', gender: 'female', free: true },
  { id: 'gemini-calm-male', engine: 'gemini', label: 'Gemini 3.8 — Calm Dhamma Male', gender: 'male', free: false, style: 'Speak in a calm, warm, deeply respectful Burmese Dhamma narrator male voice with measured peaceful pacing.' },
  { id: 'gemini-serene-female', engine: 'gemini', label: 'Gemini 3.8 — Serene Dhamma Female', gender: 'female', free: false, style: 'Speak in a gentle, serene, clear Burmese Dhamma narrator female voice with soothing pacing.' },
];

export function splitScriptToCues(rawText, maxChars = 48) {
  const cues = [];
  const paragraphs = String(rawText || '')
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const rawLines = paragraphs[pIdx]
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    for (const line of rawLines) {
      if (line.length <= maxChars) {
        cues.push({ text: line, pauseAfter: 'line' });
        continue;
      }
      const parts = line
        .split(/(?<=[။၊!?])/)
        .map((p) => p.trim())
        .filter(Boolean);
      let buf = '';
      for (const part of parts) {
        if (part.length > maxChars) {
          if (buf) {
            cues.push({ text: buf, pauseAfter: 'short' });
            buf = '';
          }
          const words = part.split(' ').filter(Boolean);
          let wbuf = '';
          for (const w of words) {
            if (wbuf.length + w.length + (wbuf ? 1 : 0) <= maxChars) {
              wbuf = wbuf ? `${wbuf} ${w}` : w;
            } else {
              if (wbuf) cues.push({ text: wbuf, pauseAfter: 'short' });
              if (w.length > maxChars) {
                for (let i = 0; i < w.length; i += maxChars) {
                  cues.push({ text: w.slice(i, i + maxChars), pauseAfter: 'short' });
                }
                wbuf = '';
              } else {
                wbuf = w;
              }
            }
          }
          if (wbuf) cues.push({ text: wbuf, pauseAfter: 'short' });
        } else if (buf.length + part.length + (buf ? 1 : 0) <= maxChars) {
          buf = buf ? `${buf} ${part}` : part;
        } else {
          if (buf) cues.push({ text: buf, pauseAfter: 'short' });
          buf = part;
        }
      }
      if (buf) cues.push({ text: buf, pauseAfter: 'line' });
    }

    if (cues.length && pIdx < paragraphs.length - 1) {
      cues[cues.length - 1].pauseAfter = 'paragraph';
    }
  }
  if (cues.length) cues[cues.length - 1].pauseAfter = 'end';
  return cues;
}

async function callGeminiTtsLine({ text, apiKey, style }) {
  const models = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
  let lastErr = '';
  for (const model of models) {
    try {
      const resp = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          model,
          input: [
            {
              type: 'text',
              text,
              annotations: [{ type: 'speech_metadata', style: style || 'Calm, serene, respectful Burmese Dhamma narration.' }],
            },
          ],
          response_modalities: ['audio'],
          response_format: { type: 'audio', mime_type: 'audio/wav' },
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        lastErr = json?.error?.message || `HTTP ${resp.status}`;
        continue;
      }
      // Extract base64 audio from Interactions API steps[].content[]
      for (const step of json.steps || []) {
        if (step.type !== 'model_output') continue;
        for (const item of step.content || []) {
          if (item.type === 'audio' && item.data) {
            return {
              buffer: Buffer.from(item.data, 'base64'),
              mimeType: item.mime_type || 'audio/wav',
              model,
            };
          }
        }
      }
      // Fallback: check output_audio convenience field if present
      if (json.output_audio?.data) {
        return {
          buffer: Buffer.from(json.output_audio.data, 'base64'),
          mimeType: json.output_audio.mime_type || 'audio/wav',
          model,
        };
      }
      lastErr = `${model} returned no audio payload`;
    } catch (err) {
      lastErr = err.message || String(err);
    }
  }
  throw new Error(`Gemini 3.8 TTS failed: ${lastErr || 'unknown error'}`);
}

async function generateWithGeminiTts({
  text,
  voiceInfo,
  outMp3Path,
  apiKey,
  linePauseSec,
  paraPauseSec,
  maxChars,
  runFfmpeg,
  probeDuration,
  tempDir,
  onProgress,
}) {
  if (!apiKey) {
    throw new Error('Gemini API key is required for Gemini 3.8 TTS. (Or choose Free Edge-TTS Burmese — zero API key!)');
  }
  const cues = splitScriptToCues(text, maxChars);
  if (!cues.length) throw new Error('Input text is empty.');

  const workDir = path.join(tempDir, `_gemtts_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  fs.mkdirSync(workDir, { recursive: true });

  const pauseMap = {
    short: Math.max(0.12, linePauseSec * 0.6),
    line: Math.max(0.18, linePauseSec),
    paragraph: Math.max(0.4, paraPauseSec),
    end: 0.45,
  };

  try {
    const makeSilence = async (dur, dst) => {
      await runFfmpeg(['-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', dur.toFixed(3), dst]);
    };

    const concatPaths = [];
    const segments = [];
    let cursor = 0;

    const leadWav = path.join(workDir, 'lead.wav');
    await makeSilence(0.35, leadWav);
    concatPaths.push(leadWav);
    cursor += 0.35;

    const silCache = {};
    for (const [k, d] of Object.entries(pauseMap)) {
      const p = path.join(workDir, `sil_${k}.wav`);
      await makeSilence(d, p);
      silCache[k] = { path: p, dur: d };
    }

    for (let i = 0; i < cues.length; i++) {
      const cue = cues[i];
      onProgress(Math.round(((i + 0.3) / cues.length) * 84), `Gemini 3.8 TTS line ${i + 1}/${cues.length}...`);
      const { buffer } = await callGeminiTtsLine({
        text: cue.text,
        apiKey,
        style: voiceInfo.style,
      });

      const rawPath = path.join(workDir, `raw_${i}.wav`);
      const cleanWav = path.join(workDir, `clean_${i}.wav`);
      fs.writeFileSync(rawPath, buffer);

      try {
        await runFfmpeg([
          '-y',
          '-i', rawPath,
          '-af', 'silenceremove=start_periods=1:start_duration=0.02:start_threshold=-46dB,areverse,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-46dB,areverse,aresample=44100',
          '-ac', '2', '-ar', '44100',
          cleanWav,
        ]);
      } catch {
        await runFfmpeg(['-y', '-i', rawPath, '-ac', '2', '-ar', '44100', cleanWav]);
      }

      const dur = (await probeDuration(cleanWav)) || 0;
      if (dur <= 0.05) continue;

      segments.push({
        id: `tts-${i + 1}`,
        start: Number(cursor.toFixed(2)),
        end: Number((cursor + dur).toFixed(2)),
        pali: cue.text,
        en: '',
      });
      concatPaths.push(cleanWav);
      cursor += dur;

      const sil = silCache[cue.pauseAfter];
      concatPaths.push(sil.path);
      cursor += sil.dur;
    }

    const concatTxt = path.join(workDir, 'concat.txt');
    fs.writeFileSync(
      concatTxt,
      concatPaths.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'),
      'utf8'
    );

    onProgress(88, 'Merging Gemini TTS lines into broadcast 192k MP3...');
    await runFfmpeg([
      '-y',
      '-f', 'concat', '-safe', '0', '-i', concatTxt,
      '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11',
      '-c:a', 'libmp3lame', '-b:a', '192k', '-ar', '44100', '-ac', '2',
      outMp3Path,
    ]);

    const finalDur = Number(((await probeDuration(outMp3Path)) || cursor).toFixed(2));
    return {
      ok: true,
      engine: 'gemini-3.8-tts',
      voice: voiceInfo.id,
      duration: finalDur,
      cues_count: segments.length,
      segments,
    };
  } finally {
    try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
  }
}

async function generateWithEdgeTts({
  text,
  voiceId,
  ratePercent,
  pitchHz,
  linePauseSec,
  paraPauseSec,
  maxChars,
  outMp3Path,
  pythonBin,
  ffmpegBin,
  tempDir,
  onProgress,
}) {
  const tmpTxt = path.join(tempDir, `_tts_in_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.txt`);
  fs.writeFileSync(tmpTxt, text, 'utf8');

  const rateStr = `${ratePercent >= 0 ? '+' : ''}${Math.round(ratePercent)}%`;
  const pitchStr = `${pitchHz >= 0 ? '+' : ''}${Math.round(pitchHz)}Hz`;

  try {
    const result = await new Promise((resolve, reject) => {
      const args = [
        EDGE_TTS_SCRIPT,
        '--text-file', tmpTxt,
        '--out', outMp3Path,
        '--voice', voiceId,
        '--rate', rateStr,
        '--pitch', pitchStr,
        '--max-chars', String(maxChars),
        '--line-pause', String(linePauseSec),
        '--para-pause', String(paraPauseSec),
        '--ffmpeg', ffmpegBin || 'ffmpeg',
      ];
      const proc = spawn(pythonBin, args, {
        windowsHide: true,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      });
      let stdout = '';
      let stderr = '';
      proc.stdout.on('data', (d) => (stdout += d.toString('utf8')));
      proc.stderr.on('data', (d) => {
        const chunk = d.toString('utf8');
        stderr += chunk;
        for (const line of chunk.split(/\r?\n/)) {
          const m = line.match(/^PROGRESS:(\d+):(.*)$/);
          if (m) onProgress(Math.min(88, Number(m[1])), m[2].trim());
        }
      });
      proc.on('error', (err) => reject(err));
      proc.on('close', (code) => {
        const lastJson = stdout.trim().split(/\r?\n/).filter(Boolean).pop() || '{}';
        try {
          const parsed = JSON.parse(lastJson);
          if (code !== 0 || !parsed.ok) {
            return reject(new Error(parsed.error || stderr.trim() || `edge_tts_gen.py exited ${code}`));
          }
          resolve(parsed);
        } catch {
          reject(new Error(stderr.trim() || stdout.trim() || `edge_tts_gen.py exited ${code}`));
        }
      });
    });
    return result;
  } finally {
    try { if (fs.existsSync(tmpTxt)) fs.unlinkSync(tmpTxt); } catch {}
  }
}

/**
 * Unified Burmese AI Voice + 0ms-Synced Auto-SRT Generator.
 * Supports Free Edge-TTS Burmese (Thiha/Nilar) and Gemini 3.8 Flash TTS,
 * plus optional 1-click Temple Reverb / Soft Rain Ambience mastering!
 */
export async function generateBurmeseTtsAndSrt({
  text,
  voice = 'my-MM-ThihaNeural',
  ratePercent = -8,
  pitchHz = -2,
  linePauseSec = 0.38,
  paraPauseSec = 0.85,
  maxChars = 48,
  masterPreset = 'none', // 'none' | 'dhamma_clean' | 'temple_rain' | 'deep_monastic'
  outMp3Path,
  apiKey = '',
  pythonBin = 'python3',
  ffmpegBin = 'ffmpeg',
  runFfmpeg,
  probeDuration,
  tempDir,
  onProgress = () => {},
}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) throw new Error('Script text is required.');

  const voiceInfo = TTS_VOICES.find((v) => v.id === voice) || TTS_VOICES[0];
  const needsMaster = masterPreset && masterPreset !== 'none' && Boolean(AUDIO_MASTER_PRESETS[masterPreset]);
  const rawMp3Path = needsMaster
    ? path.join(tempDir, `_tts_raw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mp3`)
    : outMp3Path;

  let res;
  if (voiceInfo.engine === 'gemini') {
    res = await generateWithGeminiTts({
      text: cleanText,
      voiceInfo,
      outMp3Path: rawMp3Path,
      apiKey,
      linePauseSec,
      paraPauseSec,
      maxChars,
      runFfmpeg,
      probeDuration,
      tempDir,
      onProgress,
    });
  } else {
    res = await generateWithEdgeTts({
      text: cleanText,
      voiceId: voiceInfo.id,
      ratePercent,
      pitchHz,
      linePauseSec,
      paraPauseSec,
      maxChars,
      outMp3Path: rawMp3Path,
      pythonBin,
      ffmpegBin,
      tempDir,
      onProgress,
    });
  }

  // Optional 1-click Temple Reverb / Soft Ambience mastering (speed locked at 1.0 -> 0ms subtitle drift!)
  if (needsMaster) {
    try {
      onProgress(92, `Applying ${AUDIO_MASTER_PRESETS[masterPreset].label} mastering...`);
      const presetOpts = { ...AUDIO_MASTER_PRESETS[masterPreset], speed: 1.0, pitchSemitones: 0 };
      const { filterComplex, mapLabel } = buildAudioMasterFilterComplex(presetOpts);
      await runFfmpeg([
        '-y',
        '-i', rawMp3Path,
        '-vn',
        '-filter_complex', filterComplex,
        '-map', mapLabel,
        '-c:a', 'libmp3lame', '-b:a', '192k', '-ar', '44100', '-ac', '2',
        outMp3Path,
      ]);
      res.duration = Number(((await probeDuration(outMp3Path)) || res.duration).toFixed(2));
      res.masterPreset = masterPreset;
    } finally {
      try { if (fs.existsSync(rawMp3Path)) fs.unlinkSync(rawMp3Path); } catch {}
    }
  }

  onProgress(100, `✅ AI Voice MP3 + ${res.segments.length} Synced Subtitles Ready!`);
  return res;
}
