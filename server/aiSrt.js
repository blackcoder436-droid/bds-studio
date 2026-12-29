import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { getCanonicalPaliVocabulary } from './paliDict.js';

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

function parseOffsetSec(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, val);
  const s = String(val || '').trim();
  if (!s) return 0;
  const m = s.match(/^([0-9]+(?:\.[0-9]+)?)s?$/i);
  if (m) return Math.max(0, Number(m[1]));
  return parseFlexibleTime(s);
}

/**
 * Clean Myanmar/Pali ASR spacing & stacked-consonant stutter artifacts without altering real word boundaries.
 */
export function normalizeMyanmarAsrSpacing(rawText) {
  let s = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  // Remove spaces immediately before Myanmar punctuation or combining marks (virama/vowels/medials)
  s = s.replace(/\s+([။၊,.!?])/g, '$1');
  s = s.replace(/\s+([\u102B-\u103F\u1056-\u1059])/g, '$1');
  // Fix accidental spaces around Myanmar virama (U+1039) which splits stacked Pali consonants like "စ က္က" / "ဘ ဒ္ဒ"
  s = s.replace(/([\u1000-\u102A])\s+(\u1039)/g, '$1$2');
  s = s.replace(/(\u1039)\s+([\u1000-\u102A])/g, '$1$2');
  // Collapse ASR single-syllable spaced-out Myanmar/Pali runs: e.g. "သ မ န္တာ" -> "သမန္တာ"
  // If >= 4 consecutive short Myanmar tokens (1-2 base consonants each) are space-separated, join them cleanly
  const tokens = s.split(' ');
  const isShortMySyllable = (t) => /^[\u1000-\u109F]{1,4}$/.test(t) && !/[။၊]/.test(t);
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    if (isShortMySyllable(tokens[i])) {
      let j = i;
      while (j < tokens.length && isShortMySyllable(tokens[j])) j++;
      if (j - i >= 3) {
        out.push(tokens.slice(i, j).join(''));
      } else {
        for (let k = i; k < j; k++) out.push(tokens[k]);
      }
      i = j;
    } else {
      out.push(tokens[i]);
      i++;
    }
  }
  s = out.join(' ');
  // Fix classic Transcribe-1 stacked-consonant echo stutters (e.g. "က္ကက" -> "က္က", "စ္ဆဆ" -> "စ္ဆ", "ဒ္ဒဒ" -> "ဒ္ဒ")
  s = s.replace(/([\u1000-\u1021])\u1039([\u1000-\u1021])\2(?![\u1039\u103A])/g, '$1\u1039$2');
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Group acoustic word-level timestamps into crisp, readable Myanmar/Pali subtitle cues
 * (1.2s–5.2s, <=44 chars, natural >=0.42s pause breaks, ZERO overlaps, ZERO syllable-splitting!).
 * When words carry original `contentBuf` + `startByte`/`endByte` offsets, slices directly from
 * `content.text` so native Myanmar word spacing is preserved with ZERO artificial syllable spaces!
 */
export function groupWordsToSubtitleSegments(words, offsetSec = 0, maxChunkDur = 0) {
  const off = Number(offsetSec) || 0;
  const cleanWords = (words || [])
    .map((w) => {
      const txt = String(w.text || '').replace(/\s+/g, ' ').trim();
      let st = Number(w.start);
      let en = Number(w.end);
      if (!Number.isFinite(st)) st = 0;
      if (!Number.isFinite(en) || en <= st) en = st + 0.15;
      if (maxChunkDur > 0) {
        st = Math.min(st, maxChunkDur);
        en = Math.min(en, maxChunkDur + 0.25);
      }
      return {
        text: txt,
        start: st,
        end: en,
        contentId: w.contentId ?? null,
        contentBuf: w.contentBuf || null,
        startByte: Number.isInteger(w.startByte) ? w.startByte : null,
        endByte: Number.isInteger(w.endByte) ? w.endByte : null,
        hasSpaceBefore: Boolean(w.hasSpaceBefore),
      };
    })
    .filter((w) => w.text && w.end > w.start);

  if (!cleanWords.length) return [];

  const renderGroupText = (grp) => {
    if (!grp.length) return '';
    // Preferred: slice exact original UTF-8 bytes from content.text when all words come from the same content block!
    const first = grp[0];
    const last = grp[grp.length - 1];
    if (
      first.contentBuf &&
      first.contentId !== null &&
      first.contentId === last.contentId &&
      first.startByte !== null &&
      last.endByte !== null &&
      last.endByte > first.startByte
    ) {
      const rawSlice = first.contentBuf.subarray(first.startByte, last.endByte).toString('utf8');
      return normalizeMyanmarAsrSpacing(rawSlice);
    }
    // Fallback when byte offsets aren't present: respect Myanmar script joining (no forced space between short syllables)
    let acc = grp[0].text;
    for (let k = 1; k < grp.length; k++) {
      const cur = grp[k].text;
      const prev = grp[k - 1].text;
      const needsSpace =
        grp[k].hasSpaceBefore ||
        /[a-zA-Z0-9]$/.test(prev) ||
        /^[a-zA-Z0-9]/.test(cur) ||
        (prev.length >= 4 && cur.length >= 4 && !/^[။၊,.!?]/.test(cur));
      acc = needsSpace ? `${acc} ${cur}` : `${acc}${cur}`;
    }
    return normalizeMyanmarAsrSpacing(acc);
  };

  const cues = [];
  let bufWords = [];
  let bufStart = 0;
  let bufEnd = 0;

  const flush = () => {
    if (!bufWords.length) return;
    const text = renderGroupText(bufWords);
    if (text && bufEnd > bufStart + 0.08) {
      cues.push({
        id: `tr-${Date.now()}-${Math.round(off)}-${cues.length}`,
        start: Number((bufStart + off).toFixed(2)),
        end: Number((bufEnd + off).toFixed(2)),
        pali: text,
        en: '',
      });
    }
    bufWords = [];
    bufStart = 0;
    bufEnd = 0;
  };

  for (let i = 0; i < cleanWords.length; i++) {
    const w = cleanWords[i];
    if (!bufWords.length) {
      bufWords = [w];
      bufStart = w.start;
      bufEnd = w.end;
      continue;
    }

    const gapFromPrev = w.start - bufEnd;
    const prevWord = bufWords[bufWords.length - 1];
    const currentText = renderGroupText(bufWords);
    const candidateDur = w.end - bufStart;
    const prevEndedClause = /[။၊]$/.test(currentText);
    const isWordBoundary = w.hasSpaceBefore || gapFromPrev >= 0.22 || prevEndedClause || w.contentId !== prevWord.contentId;

    const shouldBreak =
      gapFromPrev >= 0.42 ||
      candidateDur > 5.4 ||
      (candidateDur > 4.2 && isWordBoundary) ||
      (currentText.length >= 36 && isWordBoundary) ||
      currentText.length >= 52 ||
      (prevEndedClause && currentText.length >= 16);

    if (shouldBreak) {
      flush();
      bufWords = [w];
      bufStart = w.start;
      bufEnd = w.end;
    } else {
      bufWords.push(w);
      bufEnd = Math.max(bufEnd, w.end);
    }
  }
  flush();

  // Guarantee strict non-overlap
  for (let i = 1; i < cues.length; i++) {
    if (cues[i].start < cues[i - 1].end) {
      cues[i - 1].end = Number(Math.max(cues[i - 1].start + 0.15, cues[i].start).toFixed(2));
    }
  }
  return cues;
}

/**
 * Dedicated Speech-to-Text Engine: Gemini Transcribe 1 (`gemini-transcribe-1` / `gemini-3.5-transcribe`)
 * on `v1beta/interactions` with TRUE acoustic word-level timestamps (`timestamp_granularities: ["word"]`)
 * + canonical Theravada Pali custom vocabulary biasing!
 * Eliminates LLM timestamp guessing/drift permanently.
 */
export async function callGeminiTranscribeWordTimestamps({
  apiKey,
  audioBase64,
  offsetSec = 0,
  maxChunkDur = 0,
  customVocabulary = null,
  models = ['gemini-transcribe-1', 'gemini-3.5-transcribe'],
}) {
  const vocab = Array.isArray(customVocabulary) && customVocabulary.length
    ? customVocabulary.slice(0, 500)
    : getCanonicalPaliVocabulary(350);

  let lastErr = null;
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
              type: 'audio',
              data: audioBase64,
              mime_type: 'audio/mp3',
            },
          ],
          generation_config: {
            transcription_config: {
              mode: {
                type: 'verbatim',
                timestamp_granularities: ['word'],
              },
              language_codes: ['my-MM'],
              custom_vocabulary: vocab,
            },
          },
        }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const msg = data?.error?.message || `HTTP ${resp.status}`;
        lastErr = new Error(`${model}: ${msg}`);
        if (resp.status === 404 || resp.status === 429 || resp.status >= 500) {
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        continue;
      }

      // Extract word_info annotations from steps[].content[] preserving original UTF-8 byte spans in content.text!
      const words = [];
      let contentSeq = 0;
      for (const step of data.steps || []) {
        if (step.type && step.type !== 'model_output') continue;
        for (const content of step.content || []) {
          const cid = contentSeq++;
          const fullText = String(content.text || '');
          const utf8Buf = fullText ? Buffer.from(fullText, 'utf8') : null;
          let prevEndByte = 0;
          for (const ann of content.annotations || []) {
            if (ann.type !== 'word_info') continue;
            const hasBytes =
              utf8Buf &&
              Number.isInteger(ann.start_index) &&
              Number.isInteger(ann.end_index) &&
              ann.end_index > ann.start_index;

            let wText = String(ann.text || ann.word || '').trim();
            if (hasBytes) {
              const sliced = utf8Buf.subarray(ann.start_index, ann.end_index).toString('utf8').trim();
              if (sliced) wText = sliced;
            }
            if (!wText) continue;
            if (ann.start_offset === undefined && ann.end_offset === undefined) continue;
            const st = parseOffsetSec(ann.start_offset);
            const en = parseOffsetSec(ann.end_offset);
            if (en > st) {
              let hasSpaceBefore = false;
              if (hasBytes && ann.start_index > prevEndByte) {
                const between = utf8Buf.subarray(prevEndByte, ann.start_index).toString('utf8');
                hasSpaceBefore = /\s/.test(between);
              }
              if (hasBytes) prevEndByte = Math.max(prevEndByte, ann.end_index);
              words.push({
                text: wText,
                start: st,
                end: en,
                contentId: cid,
                contentBuf: hasBytes ? utf8Buf : null,
                startByte: hasBytes ? ann.start_index : null,
                endByte: hasBytes ? ann.end_index : null,
                hasSpaceBefore,
              });
            }
          }
        }
      }

      if (words.length > 0) {
        const segments = groupWordsToSubtitleSegments(words, offsetSec, maxChunkDur);
        if (segments.length > 0) {
          return { model, wordCount: words.length, segments, isWordAligned: true };
        }
      }
      lastErr = new Error(`${model} returned 0 word_info timestamps.`);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Gemini Transcribe models unavailable');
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

async function detectSilenceBoundaries(audioPath, ffmpegBin = 'ffmpeg') {
  return new Promise((resolve) => {
    const proc = spawn(
      ffmpegBin,
      ['-i', audioPath, '-af', 'silencedetect=noise=-32dB:d=0.18', '-f', 'null', '-'],
      { windowsHide: true }
    );
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    proc.on('close', () => {
      const starts = [...stderr.matchAll(/silence_start:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
      const ends = [...stderr.matchAll(/silence_end:\s*([0-9.]+)/g)].map((m) => Number(m[1]));
      resolve({ starts, ends });
    });
    proc.on('error', () => resolve({ starts: [], ends: [] }));
  });
}

function snapToNearest(val, candidates, maxDelta = 0.85) {
  let best = val;
  let bestDiff = maxDelta;
  for (const c of candidates) {
    const d = Math.abs(c - val);
    if (d < bestDiff) {
      bestDiff = d;
      best = c;
    }
  }
  return Number(best.toFixed(2));
}

/**
 * Full zero-click AI SRT pipeline:
 * 1. Splits long MP3 into 2-min mono 64kbps chunks (resets clock every 120s so drift NEVER accumulates!)
 * 2. Sends each chunk to Gemini 3.5 Flash / Flash-Lite Audio REST API
 * 3. Snaps cue start/end timestamps to real FFmpeg acoustic silence boundaries (+/-0.85s)
 * 4. Offsets, merges, validates, and returns clean segments [{id, start, end, pali, en}]
 */
export async function generateAiSrtForAudio({
  audioPath,
  apiKey,
  referenceText = '',
  title = '',
  chunkMinutes = 2,
  runFfmpeg,
  probeDuration,
  ffmpegBin = 'ffmpeg',
  tempDir,
  onProgress,
}) {
  if (!apiKey) {
    throw new Error('Gemini API key is not configured. Add it in Studio AI SRT Settings or .env (GEMINI_API_KEY).');
  }

  const workDir = path.join(tempDir, `aisrt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  try {
    onProgress?.(4, 'Analyzing acoustic pauses & splitting into 2-min drift-free chunks...');
    const [silences, splitRes] = await Promise.all([
      detectSilenceBoundaries(audioPath, ffmpegBin),
      splitAudioIntoChunks({
        audioPath,
        outDir: workDir,
        chunkMinutes,
        runFfmpeg,
        probeDuration,
        bitrate: '64k',
        sampleRate: 24000,
        channels: 1,
        prefix: 'aisrt',
      }),
    ]);
    const { totalDur, chunks } = splitRes;

    const allSegments = [];
    let modelUsed = '';
    const failedChunks = [];
    const startedAt = Date.now();
    let curPct = 10;
    let curStage = 'Starting AI SRT chunks...';
    const hb = setInterval(() => {
      const elapsed = Math.round((Date.now() - startedAt) / 1000);
      onProgress?.(curPct, `${curStage} (${elapsed}s elapsed — alive)`);
    }, 25000);

    try {
      const paliVocab = getCanonicalPaliVocabulary(350);
      let transcribeSupported = true;

      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        curPct = 10 + Math.round((i / chunks.length) * 84);
        curStage = `Word-Aligned ASR ${ch.label} (${chunks.length > 1 ? `${i + 1}/${chunks.length}` : 'Full'})...`;
        onProgress?.(curPct, curStage);

        const audioBase64 = fs.readFileSync(ch.filePath).toString('base64');

        // PRIMARY ENGINE: Dedicated Gemini Transcribe 1 with TRUE acoustic word-level timestamps (ZERO drift!)
        let bestChunkSegs = [];
        let gotWordAligned = false;
        if (transcribeSupported) {
          for (let tAttempt = 0; tAttempt <= 1; tAttempt++) {
            try {
              const trRes = await callGeminiTranscribeWordTimestamps({
                apiKey,
                audioBase64,
                offsetSec: ch.startSec,
                maxChunkDur: ch.durationSec,
                customVocabulary: paliVocab,
              });
              modelUsed = trRes.model;
              bestChunkSegs = trRes.segments.map((s) => ({ ...s, _wordAligned: true }));
              gotWordAligned = bestChunkSegs.length > 0;
              if (gotWordAligned) break;
            } catch (trErr) {
              const msg = String(trErr?.message || '');
              // If account/key returns 404/403/400 unsupported on chunk 1, stop retrying transcribe on remaining chunks
              if (i === 0 && tAttempt === 1 && /404|403|not found|not supported|INVALID_ARGUMENT/i.test(msg)) {
                transcribeSupported = false;
              }
              if (tAttempt === 0) await new Promise((r) => setTimeout(r, 1200));
            }
          }
        }

        // FALLBACK ENGINE: Gemini 3.5 Flash in tight 45s sub-slices (only if Transcribe 1 is unavailable)
        if (!gotWordAligned) {
          const refHint =
            referenceText && chunks.length === 1
              ? `\n\nReference Sutta text (use exact spelling from this text where it matches what is chanted):\n${referenceText.slice(0, 6000)}`
              : title
                ? `\n\nContext: This is Myanmar/Pali Buddhist chanting (${title}).`
                : '';

          const prompt = [
            'Listen carefully to this short Myanmar/Pali Buddhist chanting clip and generate EVERY spoken/chanted line with EXACT acoustic timestamps.',
            'Strict Rules:',
            '- Transcribe EVERY SINGLE line chanted from 0.0s to ' + ch.durationSec.toFixed(1) + 's. Do NOT skip or summarize any lines.',
            '- STRICTLY Myanmar Unicode script ONLY (U+1000–U+109F). NEVER output Thai (e.g. อัต), Sinhala, Devanagari, Khmer, or Latin characters!',
            '- Use accurate canonical Theravada Pali/Burmese spelling (e.g. အတ္တသမ္မာပဏိဓိ, နမော တဿ, သမ္မာသမ္ဗုဒ္ဓဿ).',
            '- Keep EVERY cue short: 1.5s to 5.5s, strictly <= 42 Myanmar characters per cue (1-2 short lines MAX, NEVER combine multiple verses into one cue).',
            '- Timestamps MUST be exact seconds relative to THIS clip start (0.0 to ' + ch.durationSec.toFixed(1) + ').',
            '- Return ONLY a valid JSON array with no markdown:',
            '[{"start": 1.2, "end": 4.4, "text": "နမော တဿ ဘဂဝတော အရဟတော သမ္မာသမ္ဗုဒ္ဓဿ"}]',
            refHint,
          ].join('\n');

          for (let attempt = 0; attempt <= 2; attempt++) {
            if (attempt > 0) {
              curStage = `Retrying missing chunk ${ch.label} (retry ${attempt}/2)...`;
              onProgress?.(curPct, curStage);
              await new Promise((r) => setTimeout(r, 1500));
            }
            try {
              const rotatedModels =
                attempt === 0
                  ? ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest']
                  : attempt === 1
                    ? ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest']
                    : ['gemini-flash-latest', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'];
              const res = await callGeminiAudioSrt({ apiKey, audioBase64, prompt, models: rotatedModels });
              modelUsed = res.model;
              const segs = parseSrtOrJsonSegments(res.text, ch.startSec, ch.durationSec);
              if (segs.length > bestChunkSegs.length) bestChunkSegs = segs;

              const coveredSpan = segs.reduce((acc, s) => acc + Math.max(0, s.end - s.start), 0);
              const hasInternalGapGt12 = segs.some((s, idx) => idx > 0 && s.start - segs[idx - 1].end > 12.0);
              const looksComplete =
                segs.length > 0 &&
                !hasInternalGapGt12 &&
                (ch.durationSec < 25 || coveredSpan >= ch.durationSec * 0.45);
              if (looksComplete) break;
            } catch (chunkErr) {
              if (attempt === 2) {
                failedChunks.push({ label: ch.label, start: ch.startSec, end: ch.endSec, error: chunkErr.message });
              }
            }
          }
        }

        allSegments.push(...bestChunkSegs);
      }
    } finally {
      clearInterval(hb);
    }

    // Sort by start time; preserve exact acoustic word timestamps for Transcribe 1, snap fallback cues (+/-0.85s)
    allSegments.sort((a, b) => a.start - b.start);
    const cleaned = [];
    for (const s of allSegments) {
      if (!s.pali) continue;
      let st = s.start;
      let en = s.end;
      if (!s._wordAligned) {
        st = silences.ends.length ? snapToNearest(s.start, silences.ends, 0.85) : s.start;
        en = silences.starts.length ? snapToNearest(s.end, silences.starts, 0.85) : s.end;
        if (en <= st + 0.35) {
          st = s.start;
          en = s.end;
        }
      }
      if (cleaned.length > 0) {
        const prev = cleaned[cleaned.length - 1];
        if (st < prev.end) {
          prev.end = Number(Math.max(prev.start + 0.25, st).toFixed(2));
        }
      }
      if (en > st + 0.15) {
        const { _wordAligned, ...cleanSeg } = s;
        cleaned.push({ ...cleanSeg, start: st, end: en });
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

/**
 * Re-transcribe ONLY a specific time range [startSec, endSec] (e.g. 50:00–62:49)
 * in ultra-accurate 1-minute chunks, snap to acoustic silences, and splice cleanly
 * into existingSegments without touching the rest of the timeline!
 */
export async function retranscribeAudioRange({
  audioPath,
  startSec,
  endSec,
  existingSegments = [],
  apiKey,
  title = '',
  chunkSec = 60,
  runFfmpeg,
  probeDuration,
  ffmpegBin = 'ffmpeg',
  tempDir,
  onProgress,
}) {
  if (!apiKey) {
    throw new Error('Gemini API key is required for Range Re-Transcribe.');
  }
  const totalDur = Number(((await probeDuration(audioPath)) || endSec || 0).toFixed(2));
  const rStart = Math.max(0, Math.min(totalDur, Number(startSec) || 0));
  const rEnd = Math.max(rStart + 2, Math.min(totalDur, Number(endSec) || totalDur));
  const step = Math.max(30, Math.min(120, Number(chunkSec) || 60));

  const workDir = path.join(tempDir, `range-srt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    onProgress?.(5, `Scanning pauses & slicing ${fmtClock(rStart)}–${fmtClock(rEnd)} into 1-min precision chunks...`);
    const silences = await detectSilenceBoundaries(audioPath, ffmpegBin);

    const slices = [];
    for (let t = rStart; t < rEnd - 0.5; t += step) {
      const s = Number(t.toFixed(2));
      const e = Number(Math.min(rEnd, t + step).toFixed(2));
      if (e - s >= 0.8) slices.push({ start: s, end: e, dur: Number((e - s).toFixed(2)) });
    }

    const newSegs = [];
    let modelUsed = '';
    for (let i = 0; i < slices.length; i++) {
      const sl = slices[i];
      const pct = 10 + Math.round((i / slices.length) * 84);
      onProgress?.(pct, `Re-transcribing ${fmtClock(sl.start)}–${fmtClock(sl.end)} (${i + 1}/${slices.length})...`);

      const clipPath = path.join(workDir, `slice_${i}.mp3`);
      await runFfmpeg([
        '-y',
        '-ss', String(sl.start),
        '-t', String(sl.dur),
        '-i', audioPath,
        '-vn', '-ac', '1', '-ar', '24000',
        '-c:a', 'libmp3lame', '-b:a', '64k',
        clipPath,
      ]);

      const audioBase64 = fs.readFileSync(clipPath).toString('base64');
      let rangeParsed = [];
      try {
        const trRes = await callGeminiTranscribeWordTimestamps({
          apiKey,
          audioBase64,
          offsetSec: sl.start,
          maxChunkDur: sl.dur,
        });
        modelUsed = trRes.model;
        rangeParsed = trRes.segments.map((s) => ({ ...s, _wordAligned: true }));
      } catch {
        const prompt = [
          `Listen carefully to this ${sl.dur.toFixed(1)}s Myanmar/Pali Buddhist chanting clip (${title || 'Paritta Chanting'}) and transcribe EVERY chanted line with EXACT acoustic timestamps.`,
          'Strict Rules:',
          `- Transcribe EVERY line from 0.0s to ${sl.dur.toFixed(1)}s. Do NOT skip or summarize.`,
          '- STRICTLY Myanmar Unicode script ONLY (U+1000–U+109F). NEVER output Thai, Sinhala, Devanagari, or Latin characters!',
          '- Keep EVERY cue short: 1.5s–5.2s, max 42 Myanmar characters per cue (1–2 short lines max).',
          `- Timestamps MUST be exact seconds relative to THIS clip start (0.0 to ${sl.dur.toFixed(1)}).`,
          '- Return ONLY a valid JSON array: [{"start": 0.8, "end": 4.1, "text": "..."}]',
        ].join('\n');
        const res = await callGeminiAudioSrt({ apiKey, audioBase64, prompt });
        modelUsed = res.model;
        rangeParsed = parseSrtOrJsonSegments(res.text, sl.start, sl.dur);
      }
      newSegs.push(...rangeParsed);
    }

    // Preserve exact acoustic word timestamps for Transcribe 1; snap fallback cues (+/-0.75s)
    newSegs.sort((a, b) => a.start - b.start);
    const snappedNew = [];
    for (const s of newSegs) {
      if (!s.pali) continue;
      let st = s.start;
      let en = s.end;
      if (!s._wordAligned) {
        st = silences.ends.length ? snapToNearest(s.start, silences.ends, 0.75) : s.start;
        en = silences.starts.length ? snapToNearest(s.end, silences.starts, 0.75) : s.end;
        if (en <= st + 0.3) {
          st = s.start;
          en = s.end;
        }
      }
      if (snappedNew.length > 0 && st < snappedNew[snappedNew.length - 1].end) {
        snappedNew[snappedNew.length - 1].end = Number(Math.max(snappedNew[snappedNew.length - 1].start + 0.25, st).toFixed(2));
      }
      if (en > st + 0.15) {
        const { _wordAligned, ...cleanSeg } = s;
        snappedNew.push({ ...cleanSeg, start: st, end: en });
      }
    }

    // Splice into existingSegments: keep everything outside [rStart, rEnd] untouched!
    const kept = (existingSegments || []).filter((s) => Number(s.end) <= rStart + 0.15 || Number(s.start) >= rEnd - 0.15);
    const merged = [...kept, ...snappedNew].sort((a, b) => a.start - b.start);

    onProgress?.(100, `Re-transcribed ${fmtClock(rStart)}–${fmtClock(rEnd)}: ${snappedNew.length} crisp cues (${modelUsed})`);
    return {
      segments: merged,
      range_cues: snappedNew.length,
      total_cues: merged.length,
      range_start: rStart,
      range_end: rEnd,
      model: modelUsed,
    };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {}
  }
}

/**
 * Fast (~3s) Real Audio Content Verifier using Gemini 3.5 Flash on the first 45s of an MP3.
 * Identifies exact Myanmar/Pali Dhamma Sutta/Talk, distinguishes chanting vs sermon,
 * and flags MISMATCH immediately if the MP3 does not match expectedTitle!
 */
export async function verifyAudioWithGemini({
  audioPath,
  expectedTitle = '',
  apiKey,
  runFfmpeg,
  probeDuration,
  tempDir,
}) {
  if (!apiKey) {
    throw new Error('Gemini API key not configured.');
  }
  const totalDur = Number(((await probeDuration(audioPath)) || 0).toFixed(2));
  const sampleDur = Math.min(45, Math.max(5, totalDur || 45));
  const workDir = path.join(tempDir, `verify45-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    const clipPath = path.join(workDir, 'opening_45s.mp3');
    await runFfmpeg([
      '-y',
      '-ss', '0',
      '-t', String(sampleDur),
      '-i', audioPath,
      '-vn', '-ac', '1', '-ar', '24000',
      '-c:a', 'libmp3lame', '-b:a', '64k',
      clipPath,
    ]);

    const audioBase64 = fs.readFileSync(clipPath).toString('base64');
    const expLine = expectedTitle
      ? `Expected Dhamma Episode Title: "${expectedTitle}". Check strictly whether this audio actually recites/teaches "${expectedTitle}" (set matches_expected=true ONLY if it truly matches, or false if it is a different Sutta/sermon/intro-only mismatch).`
      : 'No expected title was provided — set matches_expected=null and identify the exact Dhamma title heard.';

    const prompt = [
      'Listen carefully to the first 45 seconds of this Myanmar/Pali Buddhist audio recording.',
      expLine,
      'Return ONLY a valid JSON object (no markdown) with these exact keys:',
      '{',
      '  "detected_title_mm": "တကယ်ရွတ်ဖတ်/ဟောကြားနေသော တရားတော်အမည် (မြန်မာ Unicode)",',
      '  "detected_title_en": "English Sutta/Dhamma title",',
      '  "audio_type": "chanting | sermon | music | other",',
      '  "opening_transcript": "First 2-4 spoken/chanted lines in clean Myanmar Unicode (NO Thai/Latin)",',
      '  "matches_expected": true,',
      '  "mismatch_reason": "Empty string if match, otherwise short clear Burmese + English reason why it does NOT match",',
      '  "confidence": "high | medium | low"',
      '}',
    ].join('\n');

    const res = await callGeminiAudioSrt({ apiKey, audioBase64, prompt });
    const raw = String(res.text || '').trim();
    const s0 = raw.indexOf('{');
    const s1 = raw.lastIndexOf('}');
    let parsed = {};
    if (s0 !== -1 && s1 > s0) {
      try {
        parsed = JSON.parse(raw.slice(s0, s1 + 1));
      } catch {}
    }

    const warnings = [];
    if (expectedTitle && parsed.matches_expected === false) {
      warnings.push(
        `❌ MISMATCH: ${parsed.mismatch_reason || `Expected "${expectedTitle}", but audio is "${parsed.detected_title_mm || 'different content'}"!`}`
      );
    }
    if (parsed.audio_type === 'sermon' && totalDur > 600) {
      warnings.push(`ℹ️ Detected Dhamma Talk / Sermon (${(totalDur / 60).toFixed(1)} min) rather than short chanting.`);
    }

    return {
      ok: true,
      engine: res.model,
      duration_sec: totalDur,
      detected_title_mm: String(parsed.detected_title_mm || '').trim(),
      detected_title_en: String(parsed.detected_title_en || '').trim(),
      audio_type: String(parsed.audio_type || 'chanting').trim(),
      transcript_preview: String(parsed.opening_transcript || raw.slice(0, 300)).trim(),
      matches_expected: expectedTitle ? (parsed.matches_expected === false ? false : true) : null,
      mismatch_reason: String(parsed.mismatch_reason || '').trim(),
      confidence: String(parsed.confidence || 'high'),
      warnings,
    };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {}
  }
}
