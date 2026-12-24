import fs from 'fs';
import path from 'path';

/**
 * Parse either a JSON array `[{"start": 1.2, "end": 4.5, "text": "..."}]`
 * or standard `.srt` cues, optionally shifting all timestamps by `offsetSec`.
 */
export function parseSrtOrJsonSegments(rawText, offsetSec = 0, maxChunkDur = 0) {
  const offset = Number(offsetSec) || 0;
  let raw = String(rawText || '').trim();
  if (!raw) return [];

  // Strip markdown code fences if present
  const fenceMatch = raw.match(/```(?:json|srt)?\s*([\s\S]*?)```/i);
  if (fenceMatch) raw = fenceMatch[1].trim();

  const segments = [];

  // 1. Try JSON array
  const jsonStart = raw.indexOf('[');
  const jsonEnd = raw.lastIndexOf(']');
  if (jsonStart !== -1 && jsonEnd > jsonStart) {
    try {
      const arr = JSON.parse(raw.slice(jsonStart, jsonEnd + 1));
      if (Array.isArray(arr) && arr.length > 0) {
        for (let i = 0; i < arr.length; i++) {
          const item = arr[i] || {};
          const st = parseFlexibleTime(item.start);
          const en = parseFlexibleTime(item.end);
          const text = String(item.text ?? item.pali ?? '').replace(/\s+/g, ' ').trim();
          const enText = String(item.en || '').replace(/\s+/g, ' ').trim();
          if (!text || en <= st) continue;
          const clampedSt = maxChunkDur > 0 ? Math.min(st, maxChunkDur) : st;
          const clampedEn = maxChunkDur > 0 ? Math.min(en, maxChunkDur + 0.5) : en;
          if (clampedEn <= clampedSt) continue;
          segments.push({
            id: `ai-${Date.now()}-${Math.round(offset)}-${i}`,
            start: Number((clampedSt + offset).toFixed(2)),
            end: Number((clampedEn + offset).toFixed(2)),
            pali: text,
            en: enText,
          });
        }
        if (segments.length > 0) return segments;
      }
    } catch {
      // Fall through to SRT parser
    }
  }

  // 2. Try SRT format
  if (raw.includes('-->')) {
    const blocks = raw.replace(/\r/g, '').split(/\n\n+/);
    for (const blk of blocks) {
      const lines = blk
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const ti = lines.findIndex((l) => l.includes('-->'));
      if (ti === -1) continue;
      const [a, b] = lines[ti].split('-->');
      const st = parseFlexibleTime(a);
      const en = parseFlexibleTime(b);
      const text = lines
        .slice(ti + 1)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text || en <= st) continue;
      const clampedSt = maxChunkDur > 0 ? Math.min(st, maxChunkDur) : st;
      const clampedEn = maxChunkDur > 0 ? Math.min(en, maxChunkDur + 0.5) : en;
      if (clampedEn <= clampedSt) continue;
      segments.push({
        id: `ai-${Date.now()}-${Math.round(offset)}-${segments.length}`,
        start: Number((clampedSt + offset).toFixed(2)),
        end: Number((clampedEn + offset).toFixed(2)),
        pali: text,
        en: '',
      });
    }
  }

  return segments;
}

function parseFlexibleTime(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, val);
  const s = String(val || '').trim();
  if (!s) return 0;
  if (/^\d+(?:\.\d+)?$/.test(s)) return Math.max(0, Number(s));
  // HH:MM:SS,mmm or HH:MM:SS.mmm
  const hms = s.match(/(\d+):(\d+):(\d+)(?:[,.](\d+))?/);
  if (hms) {
    const ms = hms[4] ? Number(hms[4].padEnd(3, '0').slice(0, 3)) / 1000 : 0;
    return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]) + ms;
  }
  // MM:SS.mmm or MM:SS,mmm
  const msMatch = s.match(/(\d+):(\d+)(?:[,.](\d+))?/);
  if (msMatch) {
    const ms = msMatch[3] ? Number(msMatch[3].padEnd(3, '0').slice(0, 3)) / 1000 : 0;
    return Number(msMatch[1]) * 60 + Number(msMatch[2]) + ms;
  }
  return 0;
}

function fmtMmSs(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}m${String(r).padStart(2, '0')}s`;
}

function fmtClock(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

/**
 * Split an MP3 audio file into sequential chunks via FFmpeg.
 */
export async function splitAudioIntoChunks({
  audioPath,
  outDir,
  chunkMinutes = 10,
  runFfmpeg,
  probeDuration,
  bitrate = '96k',
  sampleRate = 24000,
  channels = 1,
  prefix = 'chunk',
}) {
  fs.mkdirSync(outDir, { recursive: true });
  const totalDur = Number(((await probeDuration(audioPath)) || 0).toFixed(2));
  if (totalDur <= 0) throw new Error('Could not detect audio duration.');

  const chunkSec = Math.max(60, Math.min(1800, Math.round(Number(chunkMinutes) * 60)));
  const count = Math.max(1, Math.ceil(totalDur / chunkSec));
  const chunks = [];

  for (let i = 0; i < count; i++) {
    const startSec = Number((i * chunkSec).toFixed(2));
    const endSec = Number(Math.min(totalDur, (i + 1) * chunkSec).toFixed(2));
    const durSec = Number((endSec - startSec).toFixed(2));
    if (durSec < 0.5) continue;

    const num = String(i + 1).padStart(2, '0');
    const filename = `${prefix}_${num}_${fmtMmSs(startSec)}-${fmtMmSs(endSec)}.mp3`;
    const filePath = path.join(outDir, filename);

    await runFfmpeg([
      '-y',
      '-ss',
      String(startSec),
      '-t',
      String(durSec),
      '-i',
      audioPath,
      '-vn',
      '-ac',
      String(channels),
      '-ar',
      String(sampleRate),
      '-c:a',
      'libmp3lame',
      '-b:a',
      bitrate,
      filePath,
    ]);

    const stat = fs.statSync(filePath);
    chunks.push({
      index: i + 1,
      total: count,
      label: `Part ${i + 1}/${count} (${fmtClock(startSec)} – ${fmtClock(endSec)})`,
      startSec,
      endSec,
      durationSec: durSec,
      filename,
      filePath,
      bytes: stat.size,
    });
  }

  return { totalDur, chunkMinutes, chunks };
}

async function callGeminiAudioSrt({
  apiKey,
  audioBase64,
  prompt,
  models = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-3-flash-preview'],
}) {
  let lastErr = null;
  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const body = {
      contents: [
        {
          parts: [
            {
              inline_data: {
                mime_type: 'audio/mp3',
                data: audioBase64,
              },
            },
            { text: prompt },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 8192,
      },
    };

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg = data?.error?.message || `Gemini HTTP ${resp.status}`;
      lastErr = new Error(`${model}: ${msg}`);
      // If model not found / rate-limited / overloaded, try next fallback model
      if (resp.status === 404 || resp.status === 429 || resp.status >= 500) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw lastErr;
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts
      .map((p) => p.text || '')
      .join('\n')
      .trim();
    if (!text) {
      lastErr = new Error(`${model} returned empty transcript.`);
      continue;
    }
    return { model, text };
  }
  throw lastErr || new Error('All Gemini models failed.');
}

/**
 * Full zero-click AI SRT pipeline:
 * 1. Splits long MP3 into 6-min mono 64kbps chunks (small payload, accurate timestamps, no output truncation)
 * 2. Sends each chunk to Gemini Audio REST API
 * 3. Offsets, merges, validates, and returns clean segments [{id, start, end, pali, en}]
 */
export async function generateAiSrtForAudio({
  audioPath,
  apiKey,
  referenceText = '',
  title = '',
  chunkMinutes = 6,
  runFfmpeg,
  probeDuration,
  tempDir,
  onProgress,
}) {
  if (!apiKey) {
    throw new Error('Gemini API key is not configured. Add it in Studio AI SRT Settings or .env (GEMINI_API_KEY).');
  }

  const workDir = path.join(tempDir, `aisrt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  try {
    onProgress?.(5, 'Splitting audio into AI-ready chunks...');
    const { totalDur, chunks } = await splitAudioIntoChunks({
      audioPath,
      outDir: workDir,
      chunkMinutes,
      runFfmpeg,
      probeDuration,
      bitrate: '64k',
      sampleRate: 24000,
      channels: 1,
      prefix: 'aisrt',
    });

    const allSegments = [];
    let modelUsed = '';

    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      const basePct = 10 + Math.round((i / chunks.length) * 84);
      onProgress?.(
        basePct,
        `AI Transcribing ${ch.label} (${chunks.length > 1 ? `${i + 1}/${chunks.length}` : 'Full'})...`
      );

      const audioBase64 = fs.readFileSync(ch.filePath).toString('base64');
      const refHint =
        referenceText && chunks.length === 1
          ? `\n\nReference Sutta text (use exact spelling from this text where it matches what is chanted):\n${referenceText.slice(0, 6000)}`
          : title
            ? `\n\nContext: This is Myanmar/Pali Buddhist chanting (${title}).`
            : '';

      const prompt = [
        'Listen carefully to this Myanmar/Pali Buddhist chanting audio and generate accurate timed subtitles.',
        'Rules:',
        '- Transcribe ONLY what is actually spoken/chanted in this audio clip in clean Myanmar Unicode (Pali/Burmese script).',
        '- Keep each subtitle segment concise (1-2 short phrases, <= 45 Myanmar characters, duration 1.5s to 5.5s).',
        '- Timestamps MUST be relative to the START of THIS audio clip (0.0 to ' + ch.durationSec.toFixed(1) + ' seconds).',
        '- Return ONLY a valid JSON array with no markdown or extra commentary:',
        '[{"start": 1.2, "end": 4.4, "text": "နမော တဿ ဘဂဝတော အရဟတော သမ္မာသမ္ဗုဒ္ဓဿ"}]',
        refHint,
      ].join('\n');

      const res = await callGeminiAudioSrt({ apiKey, audioBase64, prompt });
      modelUsed = res.model;
      const segs = parseSrtOrJsonSegments(res.text, ch.startSec, ch.durationSec);
      allSegments.push(...segs);
    }

    // Sort by start time and ensure monotonic non-overlapping cues
    allSegments.sort((a, b) => a.start - b.start);
    const cleaned = [];
    for (const s of allSegments) {
      if (!s.pali) continue;
      if (cleaned.length > 0) {
        const prev = cleaned[cleaned.length - 1];
        if (s.start < prev.end) {
          prev.end = Number(Math.max(prev.start + 0.2, s.start).toFixed(2));
        }
      }
      if (s.end > s.start + 0.1) {
        cleaned.push(s);
      }
    }

    if (cleaned.length === 0) {
      throw new Error('AI returned 0 valid subtitle segments. Please check audio quality or API key.');
    }

    onProgress?.(100, `AI SRT complete (${cleaned.length} segments via ${modelUsed})`);
    return {
      segments: cleaned,
      count: cleaned.length,
      duration_sec: totalDur,
      chunks_processed: chunks.length,
      model: modelUsed,
    };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {}
  }
}
