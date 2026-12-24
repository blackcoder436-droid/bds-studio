import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { parseSrtOrJsonSegments } from './aiSrt.js';

/**
 * Run FFmpeg silencedetect over the entire audio file and return:
 *  - silences: [{ start, end, duration }]
 *  - speeches: [{ start, end, duration }] (exact vocal regions!)
 */
export function analyzeAudioVocalRegions(audioPath, totalDur, ffmpegBin = 'ffmpeg') {
  return new Promise((resolve) => {
    const proc = spawn(
      ffmpegBin,
      ['-i', audioPath, '-af', 'silencedetect=noise=-32dB:d=0.16', '-f', 'null', '-'],
      { windowsHide: true }
    );
    let stderr = '';
    proc.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
    });
    proc.on('close', () => {
      const silences = [];
      const lines = stderr.split(/\r?\n/);
      let curStart = null;
      for (const ln of lines) {
        const ms = ln.match(/silence_start:\s*([0-9.]+)/);
        if (ms) {
          curStart = Number(ms[1]);
          continue;
        }
        const me = ln.match(/silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)/);
        if (me) {
          const end = Number(me[1]);
          const dur = Number(me[2]);
          const start = curStart !== null ? curStart : Math.max(0, end - dur);
          silences.push({ start: Number(start.toFixed(2)), end: Number(end.toFixed(2)), duration: Number(dur.toFixed(2)) });
          curStart = null;
        }
      }
      if (curStart !== null && totalDur > curStart) {
        silences.push({
          start: Number(curStart.toFixed(2)),
          end: Number(totalDur.toFixed(2)),
          duration: Number((totalDur - curStart).toFixed(2)),
        });
      }

      // Derive vocal speech intervals as the complement of silences
      const speeches = [];
      let cursor = 0;
      for (const sil of silences) {
        if (sil.start - cursor >= 0.12) {
          speeches.push({
            start: Number(cursor.toFixed(2)),
            end: Number(sil.start.toFixed(2)),
            duration: Number((sil.start - cursor).toFixed(2)),
          });
        }
        cursor = Math.max(cursor, sil.end);
      }
      if (totalDur - cursor >= 0.12) {
        speeches.push({
          start: Number(cursor.toFixed(2)),
          end: Number(totalDur.toFixed(2)),
          duration: Number((totalDur - cursor).toFixed(2)),
        });
      }

      resolve({ silences, speeches });
    });
    proc.on('error', () => resolve({ silences: [], speeches: [] }));
  });
}

function overlapSeconds(aStart, aEnd, intervals) {
  let total = 0;
  for (const iv of intervals) {
    if (iv.end <= aStart) continue;
    if (iv.start >= aEnd) break;
    const s = Math.max(aStart, iv.start);
    const e = Math.min(aEnd, iv.end);
    if (e > s) total += e - s;
  }
  return Number(total.toFixed(2));
}

function countMyanmarSyllables(text) {
  const s = String(text || '').trim();
  if (!s) return 1;
  // Approximate Myanmar consonant/syllable count (ignoring combining marks & spaces)
  let count = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if ((cp >= 0x1000 && cp <= 0x102a) || /[a-zA-Z0-9]/.test(ch)) count++;
  }
  return Math.max(1, count);
}

/**
 * Split a long Myanmar/Pali subtitle text into `n` balanced parts,
 * preferring Myanmar punctuation (။, ၊) and word spaces so syllables NEVER break.
 */
function splitMyanmarTextBalanced(rawText, partsCount) {
  const text = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (partsCount <= 1 || text.length < 10) return [text];

  // Recursively bisect into balanced halves until we reach partsCount
  if (partsCount === 2) {
    const target = Math.floor(text.length / 2);
    let bestIdx = -1;
    let bestScore = Infinity;

    for (let i = Math.floor(text.length * 0.25); i <= Math.floor(text.length * 0.75); i++) {
      const ch = text[i];
      let weight = null;
      let splitAt = i;
      if (ch === '။') {
        weight = 0.2;
        splitAt = i + 1;
      } else if (ch === '၊') {
        weight = 0.35;
        splitAt = i + 1;
      } else if (ch === ' ') {
        weight = 0.6;
        splitAt = i;
      }
      if (weight !== null) {
        const score = Math.abs(splitAt - target) * weight;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = splitAt;
        }
      }
    }

    if (bestIdx > 0 && bestIdx < text.length - 1) {
      const a = text.slice(0, bestIdx).trim();
      const b = text.slice(bestIdx).trim();
      if (a && b) return [a, b];
    }

    // Fallback: split at Myanmar consonant boundary near middle (never split combining mark)
    let cut = target;
    while (cut < text.length - 2) {
      const cp = text.codePointAt(cut);
      if (cp >= 0x1000 && cp <= 0x1021) break;
      cut++;
    }
    const a = text.slice(0, cut).trim();
    const b = text.slice(cut).trim();
    return a && b ? [a, b] : [text];
  }

  // For 3+ parts: split first piece proportionally, recurse on remainder
  const targetFirst = Math.floor(text.length / partsCount);
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = Math.max(4, targetFirst - 16); i <= Math.min(text.length - 6, targetFirst + 16); i++) {
    const ch = text[i];
    if (ch === '။' || ch === '၊' || ch === ' ') {
      const splitAt = ch === ' ' ? i : i + 1;
      const dist = Math.abs(splitAt - targetFirst) * (ch === '။' ? 0.3 : ch === '၊' ? 0.5 : 1.0);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = splitAt;
      }
    }
  }
  if (bestIdx > 0 && bestIdx < text.length - 3) {
    const head = text.slice(0, bestIdx).trim();
    const tail = text.slice(bestIdx).trim();
    if (head && tail) return [head, ...splitMyanmarTextBalanced(tail, partsCount - 1)];
  }
  const halves = splitMyanmarTextBalanced(text, 2);
  if (halves.length === 2) {
    const leftCount = Math.floor(partsCount / 2);
    return [...splitMyanmarTextBalanced(halves[0], leftCount), ...splitMyanmarTextBalanced(halves[1], partsCount - leftCount)];
  }
  return [text];
}

// Detect Thai, Devanagari, Sinhala, Lao, Khmer, or stray Latin letters inside Myanmar/Pali subtitles
const FOREIGN_SCRIPT_RE = /[\u0E00-\u0E7F\u0900-\u097F\u0D80-\u0DFF\u0E80-\u0EFF\u1780-\u17FFa-zA-Z]/;

export function hasForeignScript(text) {
  return FOREIGN_SCRIPT_RE.test(String(text || ''));
}

function snapTimestamp(val, candidates, maxDelta = 0.75) {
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
 * Full-file Acoustic Subtitle Audit + Auto-Fix:
 * 1. Snaps drifted cue start/end to real vocal onset/offset (+/-0.75s) and strips dead silence inside cues.
 * 2. Splits ALL segments > maxSegSec (default 5.8s) into balanced pieces using Myanmar punctuation/syllable ratio
 *    AND real internal breath pauses from FFmpeg silencedetect!
 * 3. Audits every segment for real vocal presence (flags silent cues) and audits every >3.0s gap to distinguish
 *    "True Sutta Silence Pause" vs "Missing Speech Gap" (real un-subtitled audio!).
 */
export async function auditAndFixSubtitles({
  audioPath,
  segments,
  totalDur,
  ffmpegBin = 'ffmpeg',
  maxSegSec = 5.8,
  applyAutoFix = true,
}) {
  const { silences, speeches } = await analyzeAudioVocalRegions(audioPath, totalDur, ffmpegBin);
  const vocalStarts = speeches.map((sp) => sp.start);
  const vocalEnds = speeches.map((sp) => sp.end);

  const inputSegs = (segments || [])
    .map((s, i) => ({
      id: s.id || `seg-${Date.now()}-${i}`,
      start: Number(Number(s.start || 0).toFixed(2)),
      end: Number(Number(s.end || 0).toFixed(2)),
      pali: String(s.pali ?? s.text ?? '').replace(/\s+/g, ' ').trim(),
      en: String(s.en || '').trim(),
    }))
    .filter((s) => s.pali && s.end > s.start)
    .sort((a, b) => a.start - b.start);

  const beforeLongCount = inputSegs.filter((s) => s.end - s.start > 6.0).length;

  let working = inputSegs;
  let snappedCount = 0;
  let splitSourceCount = 0;
  let splitResultCount = 0;

  if (applyAutoFix) {
    // Pass 1: Snap start/end to real vocal boundaries (+/-0.75s) & trim leading/trailing dead silence
    const snapped = [];
    for (const seg of working) {
      let st = snapTimestamp(seg.start, vocalStarts, 0.75);
      let en = snapTimestamp(seg.end, vocalEnds, 0.75);

      // If segment starts inside silence and real speech begins shortly inside it, tighten start
      const overlappingSpeeches = speeches.filter((sp) => sp.end > st + 0.08 && sp.start < en - 0.08);
      if (overlappingSpeeches.length > 0) {
        const firstSpStart = overlappingSpeeches[0].start;
        const lastSpEnd = overlappingSpeeches[overlappingSpeeches.length - 1].end;
        if (firstSpStart > st + 0.25 && firstSpStart < en - 0.4) st = firstSpStart;
        if (lastSpEnd < en - 0.25 && lastSpEnd > st + 0.4) en = lastSpEnd;
      }

      if (en <= st + 0.35) {
        st = seg.start;
        en = seg.end;
      }
      if (Math.abs(st - seg.start) >= 0.08 || Math.abs(en - seg.end) >= 0.08) {
        snappedCount++;
      }
      snapped.push({ ...seg, start: Number(st.toFixed(2)), end: Number(en.toFixed(2)) });
    }

    // Pass 2: Auto-split every segment > maxSegSec (e.g. 5.8s) OR > 76 Myanmar chars (so NEVER 3-4 stacked lines!)
    const splitOut = [];
    for (const seg of snapped) {
      const dur = seg.end - seg.start;
      const tooLongTime = dur > maxSegSec;
      const tooLongChars = seg.pali.length > 76 && dur >= 2.2;
      if (!tooLongTime && !tooLongChars) {
        splitOut.push(seg);
        continue;
      }

      splitSourceCount++;
      const partsByTime = Math.ceil(dur / 4.8);
      const partsByChars = Math.ceil(seg.pali.length / 56);
      const partsNeeded = Math.max(2, partsByTime, partsByChars);
      const textParts = splitMyanmarTextBalanced(seg.pali, partsNeeded);
      const weights = textParts.map((tp) => countMyanmarSyllables(tp));
      const totalWeight = weights.reduce((a, b) => a + b, 0);

      // Find internal silences inside [seg.start + 0.8, seg.end - 0.8] so split boundaries land on real pauses!
      const internalPauses = silences
        .filter((sil) => sil.start >= seg.start + 0.8 && sil.end <= seg.end - 0.8)
        .map((sil) => Number(((sil.start + sil.end) / 2).toFixed(2)));

      let cursorT = seg.start;
      let accWeight = 0;
      for (let p = 0; p < textParts.length; p++) {
        accWeight += weights[p];
        const isLast = p === textParts.length - 1;
        let nextT = isLast
          ? seg.end
          : Number((seg.start + (accWeight / totalWeight) * dur).toFixed(2));

        // Snap split boundary to a real internal breath pause within +/-1.1s if one exists
        if (!isLast && internalPauses.length) {
          const snappedMid = snapTimestamp(nextT, internalPauses, 1.1);
          if (snappedMid > cursorT + 0.7 && snappedMid < seg.end - 0.6) {
            nextT = snappedMid;
          }
        }

        // Guarantee <= 5.9s even if an internal pause stretched it
        if (!isLast && nextT - cursorT > 5.85) {
          nextT = Number((cursorT + 5.5).toFixed(2));
        }
        if (nextT <= cursorT + 0.25) nextT = Number(Math.min(seg.end, cursorT + 0.5).toFixed(2));

        splitOut.push({
          id: `${seg.id}-p${p + 1}`,
          start: Number(cursorT.toFixed(2)),
          end: Number(nextT.toFixed(2)),
          pali: textParts[p],
          en: p === 0 ? seg.en : '',
        });
        cursorT = nextT;
        splitResultCount++;
      }
    }

    // Pass 3: Enforce strict monotonic non-overlapping order
    splitOut.sort((a, b) => a.start - b.start);
    const mono = [];
    for (const s of splitOut) {
      if (mono.length > 0) {
        const prev = mono[mono.length - 1];
        if (s.start < prev.end) {
          prev.end = Number(Math.max(prev.start + 0.2, s.start).toFixed(2));
        }
      }
      if (s.end > s.start + 0.12) mono.push(s);
    }
    working = mono;
  }

  // Full-File Acoustic Audit Report on resulting segments
  const silentCues = [];
  const stillLongCues = [];
  const foreignScriptCues = [];
  const missingSpeechGaps = [];
  const trueSilentPauses = [];

  for (let i = 0; i < working.length; i++) {
    const s = working[i];
    const dur = Number((s.end - s.start).toFixed(2));
    if (dur > 6.0) {
      stillLongCues.push({ index: i + 1, start: s.start, end: s.end, duration: dur, text: s.pali });
    }
    if (hasForeignScript(s.pali)) {
      foreignScriptCues.push({ index: i + 1, start: s.start, end: s.end, text: s.pali });
    }
    const speechInCue = overlapSeconds(s.start, s.end, speeches);
    const speechRatio = dur > 0 ? speechInCue / dur : 0;
    if (speechRatio < 0.25 && dur >= 0.8) {
      silentCues.push({
        index: i + 1,
        start: s.start,
        end: s.end,
        duration: dur,
        speechRatio: Number((speechRatio * 100).toFixed(0)),
        text: s.pali,
      });
    }

    if (i > 0) {
      const gStart = working[i - 1].end;
      const gEnd = s.start;
      const gDur = Number((gEnd - gStart).toFixed(2));
      if (gDur > 3.0) {
        const speechInGap = overlapSeconds(gStart, gEnd, speeches);
        if (speechInGap >= 1.5) {
          missingSpeechGaps.push({
            afterIndex: i,
            start: gStart,
            end: gEnd,
            gapSec: gDur,
            speechSec: speechInGap,
          });
        } else {
          trueSilentPauses.push({ start: gStart, end: gEnd, gapSec: gDur });
        }
      }
    }
  }

  // Also check leading / trailing un-subtitled speech
  if (working.length > 0) {
    const leadSpeech = overlapSeconds(0, working[0].start, speeches);
    if (working[0].start > 3.0 && leadSpeech >= 1.5) {
      missingSpeechGaps.unshift({
        afterIndex: 0,
        start: 0,
        end: working[0].start,
        gapSec: working[0].start,
        speechSec: leadSpeech,
      });
    }
    const lastEnd = working[working.length - 1].end;
    const tailSpeech = overlapSeconds(lastEnd, totalDur, speeches);
    if (totalDur - lastEnd > 4.0 && tailSpeech >= 2.0) {
      missingSpeechGaps.push({
        afterIndex: working.length,
        start: lastEnd,
        end: Number(totalDur.toFixed(2)),
        gapSec: Number((totalDur - lastEnd).toFixed(2)),
        speechSec: tailSpeech,
      });
    }
  }

  const totalSpeechSec = speeches.reduce((a, b) => a + b.duration, 0);
  const coveredSpeechSec = working.reduce((acc, s) => acc + overlapSeconds(s.start, s.end, speeches), 0);
  const vocalCoveragePct = totalSpeechSec > 0 ? Math.min(100, Math.round((coveredSpeechSec / totalSpeechSec) * 100)) : 100;

  return {
    ok: true,
    segments: working,
    summary: {
      total_duration_sec: Number(totalDur.toFixed(2)),
      segments_before: inputSegs.length,
      segments_after: working.length,
      long_before: beforeLongCount,
      long_after: stillLongCues.length,
      auto_split_sources: splitSourceCount,
      auto_split_created: splitResultCount,
      acoustic_snapped: snappedCount,
      vocal_coverage_pct: vocalCoveragePct,
      silent_cues_count: silentCues.length,
      foreign_script_cues_count: foreignScriptCues.length,
      missing_speech_gaps_count: missingSpeechGaps.length,
      true_sutta_pauses_count: trueSilentPauses.length,
    },
    silent_cues: silentCues.slice(0, 30),
    foreign_script_cues: foreignScriptCues.slice(0, 40),
    missing_speech_gaps: missingSpeechGaps.slice(0, 30),
    still_long_cues: stillLongCues.slice(0, 30),
  };
}

/**
 * Batch AI Pali/Burmese Proofreader (Gemini 3.5 Flash text mode):
 * Fixes Thai/foreign characters (e.g. อัต -> အတ္တ) and Pali chanting spelling typos
 * across ALL segments in seconds while preserving exact start/end timestamps!
 */
export async function cleanAndProofreadPaliSubtitles({
  segments,
  apiKey,
  title = '',
  onProgress,
}) {
  if (!apiKey) throw new Error('Gemini API key is required for AI Pali Proofread.');
  const list = (segments || []).map((s, i) => ({
    ...s,
    pali: String(s.pali ?? s.text ?? '').trim(),
  }));
  if (!list.length) return { segments: list, fixedCount: 0, foreignFixed: 0 };

  const batchSize = 60;
  const totalBatches = Math.ceil(list.length / batchSize);
  const models = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest'];
  let fixedCount = 0;
  let foreignFixed = 0;

  for (let b = 0; b < totalBatches; b++) {
    const startIdx = b * batchSize;
    const endIdx = Math.min(list.length, startIdx + batchSize);
    const slice = list.slice(startIdx, endIdx);
    onProgress?.(
      5 + Math.round((b / totalBatches) * 90),
      `AI Proofreading Pali/Burmese spelling (lines ${startIdx + 1}–${endIdx} of ${list.length})...`
    );

    const payload = slice.map((s, k) => ({ i: k, t: s.pali }));
    const prompt = [
      `Proofread these Theravada Buddhist Pali/Burmese chanting subtitles (${title || 'Paritta 11 Suttas'}).`,
      'Strict Rules:',
      '- Fix ANY Thai, Devanagari, Sinhala, Khmer, or stray non-Myanmar characters into proper Myanmar Unicode (e.g. "อัตတသမ္မာပဏိဓိ" -> "အတ္တသမ္မာပဏိဓိ").',
      '- Fix obvious Pali chanting OCR/ASR typos into canonical Myanmar Pali spelling, WITHOUT adding or deleting lines and WITHOUT merging/splitting items.',
      '- Keep the EXACT same array length and index `i` for every item.',
      '- Return ONLY a valid JSON array [{"i": 0, "t": "..."}] with no markdown.',
      '',
      JSON.stringify(payload),
    ].join('\n');

    let updatedMap = null;
    for (const model of models) {
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.05, maxOutputTokens: 8192 },
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) continue;
      const raw = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('\n').trim();
      const s0 = raw.indexOf('[');
      const s1 = raw.lastIndexOf(']');
      if (s0 !== -1 && s1 > s0) {
        try {
          const arr = JSON.parse(raw.slice(s0, s1 + 1));
          if (Array.isArray(arr) && arr.length > 0) {
            updatedMap = new Map(arr.map((x) => [Number(x.i), String(x.t || '').trim()]));
            break;
          }
        } catch {}
      }
    }

    if (updatedMap) {
      for (let k = 0; k < slice.length; k++) {
        const cleanedText = updatedMap.get(k);
        if (cleanedText && cleanedText !== list[startIdx + k].pali) {
          if (hasForeignScript(list[startIdx + k].pali) && !hasForeignScript(cleanedText)) {
            foreignFixed++;
          }
          list[startIdx + k] = { ...list[startIdx + k], pali: cleanedText };
          fixedCount++;
        }
      }
    }
  }

  onProgress?.(100, `AI Pali Proofread complete (${fixedCount} lines fixed, ${foreignFixed} foreign scripts removed)`);
  return { segments: list, fixedCount, foreignFixed };
}

/**
 * Fill ONLY the detected missing speech gaps using Gemini 3.5 Flash / Flash-Lite,
 * without re-transcribing the entire 62-minute audio!
 */
export async function fillMissingSpeechGapsWithAi({
  audioPath,
  existingSegments,
  gaps,
  apiKey,
  title = '',
  runFfmpeg,
  ffmpegBin = 'ffmpeg',
  tempDir,
}) {
  if (!apiKey) throw new Error('Gemini API key required to fill missing speech gaps.');
  if (!Array.isArray(gaps) || !gaps.length) {
    return { addedCount: 0, segments: existingSegments };
  }

  const workDir = path.join(tempDir, `fillgaps-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  fs.mkdirSync(workDir, { recursive: true });
  const added = [];

  try {
    const models = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest'];
    for (let i = 0; i < gaps.length; i++) {
      const g = gaps[i];
      const clipStart = Math.max(0, Number(g.start) - 0.25);
      const clipDur = Math.min(120, Math.max(1, Number(g.end) - clipStart + 0.25));
      const clipPath = path.join(workDir, `gap_${i}.mp3`);

      await runFfmpeg([
        '-y',
        '-ss',
        String(clipStart),
        '-t',
        String(clipDur),
        '-i',
        audioPath,
        '-vn',
        '-ac',
        '1',
        '-ar',
        '24000',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '64k',
        clipPath,
      ]);

      const audioBase64 = fs.readFileSync(clipPath).toString('base64');
      const prompt = [
        `Listen carefully to this short Myanmar/Pali Buddhist chanting clip (${title || 'Dhamma Chanting'}, ${clipDur.toFixed(1)}s) and transcribe EVERY spoken/chanted line with exact timestamps relative to 0.0s of this clip.`,
        'Rules: clean Myanmar Unicode, 1.5s–5.5s per cue, <= 45 Myanmar chars per line.',
        'Return ONLY a valid JSON array: [{"start": 0.4, "end": 3.8, "text": "..."}]',
      ].join('\n');

      for (const model of models) {
        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ inline_data: { mime_type: 'audio/mp3', data: audioBase64 } }, { text: prompt }] }],
            generationConfig: { temperature: 0.1, maxOutputTokens: 4096 },
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) continue;
        const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('\n').trim();
        if (!text) continue;
        const parsed = parseSrtOrJsonSegments(text, clipStart, clipDur);
        if (parsed.length) {
          added.push(...parsed);
          break;
        }
      }
    }

    const combined = [...existingSegments, ...added].sort((a, b) => a.start - b.start);
    // Clean overlaps
    const mono = [];
    for (const s of combined) {
      if (mono.length > 0) {
        const prev = mono[mono.length - 1];
        if (s.start < prev.end) {
          prev.end = Number(Math.max(prev.start + 0.2, s.start).toFixed(2));
        }
      }
      if (s.end > s.start + 0.12) mono.push(s);
    }

    return { addedCount: added.length, segments: mono };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {}
  }
}
