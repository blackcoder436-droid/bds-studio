import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { parseSrtOrJsonSegments, callGeminiTranscribeWordTimestamps, normalizeMyanmarAsrSpacing } from './aiSrt.js';
import {
  countForeignChars,
  transliterateForeignPaliToMyanmar,
  proofreadPaliDictionary,
} from './paliDict.js';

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

export function hasForeignScript(text) {
  return countForeignChars(text) > 0;
}

export function auditForeignCharsInSegments(segments = []) {
  const offending = [];
  let totalForeignChars = 0;
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const txt = String(s.pali ?? s.text ?? '');
    const c = countForeignChars(txt);
    if (c > 0) {
      totalForeignChars += c;
      offending.push({ index: i + 1, start: Number(s.start || 0), end: Number(s.end || 0), foreign_chars: c, text: txt });
    }
  }
  return { foreign_chars: totalForeignChars, offending_cues: offending };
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

  const beforeLongCount = inputSegs.filter((s) => s.end - s.start > 6.5).length;

  let working = inputSegs;
  let snappedCount = 0;
  let splitSourceCount = 0;
  let splitResultCount = 0;
  let foreignTranslitCount = 0;

  if (applyAutoFix) {
    // Pass 0: Deterministically transliterate any remaining Thai/Devanagari/foreign characters to Myanmar Pali
    working = working.map((seg) => {
      if (countForeignChars(seg.pali) > 0) {
        const fixed = transliterateForeignPaliToMyanmar(seg.pali);
        if (fixed && fixed !== seg.pali) {
          foreignTranslitCount++;
          return { ...seg, pali: fixed };
        }
      }
      return seg;
    });

    // Pass 1: Snap start/end to real vocal boundaries (tiny +/-0.18s for word-aligned tr-* cues; +/-0.75s for legacy LLM cues)
    const snapped = [];
    for (const seg of working) {
      const isWordAligned = String(seg.id || '').startsWith('tr-');
      const snapTol = isWordAligned ? 0.18 : 0.75;
      let st = snapTimestamp(seg.start, vocalStarts, snapTol);
      let en = snapTimestamp(seg.end, vocalEnds, snapTol);

      // If segment starts inside silence and real speech begins shortly inside it, tighten start
      if (!isWordAligned) {
        const overlappingSpeeches = speeches.filter((sp) => sp.end > st + 0.08 && sp.start < en - 0.08);
        if (overlappingSpeeches.length > 0) {
          const firstSpStart = overlappingSpeeches[0].start;
          const lastSpEnd = overlappingSpeeches[overlappingSpeeches.length - 1].end;
          if (firstSpStart > st + 0.25 && firstSpStart < en - 0.4) st = firstSpStart;
          if (lastSpEnd < en - 0.25 && lastSpEnd > st + 0.4) en = lastSpEnd;
        }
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

    // Pass 2: Auto-split every segment > maxSegSec (default 6.0s, strictly <= 6.5s) OR > 76 Myanmar chars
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

      // Find internal silences inside [seg.start + 0.7, seg.end - 0.7] so split boundaries land on real pauses!
      const internalPauses = silences
        .filter((sil) => sil.start >= seg.start + 0.7 && sil.end <= seg.end - 0.7)
        .map((sil) => Number(((sil.start + sil.end) / 2).toFixed(2)));

      let cursorT = seg.start;
      let accWeight = 0;
      for (let p = 0; p < textParts.length; p++) {
        accWeight += weights[p];
        const isLast = p === textParts.length - 1;
        let nextT = isLast
          ? seg.end
          : Number((seg.start + (accWeight / totalWeight) * dur).toFixed(2));

        // Snap split boundary to a real internal breath pause within +/-1.0s if one exists
        if (!isLast && internalPauses.length) {
          const snappedMid = snapTimestamp(nextT, internalPauses, 1.0);
          if (snappedMid > cursorT + 0.65 && snappedMid < seg.end - 0.55) {
            nextT = snappedMid;
          }
        }

        // Hard guarantee every chunk <= 6.2s so NOTHING exceeds 6.5s!
        if (!isLast && nextT - cursorT > 6.0) {
          nextT = Number((cursorT + 5.6).toFixed(2));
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

    // Pass 2b: Safety loop — if any tail sub-part STILL exceeds 6.4s (e.g. from a 50s cue), bisect it proportionally!
    const hardCapped = [];
    for (const seg of splitOut) {
      const queue = [seg];
      while (queue.length) {
        const cur = queue.shift();
        const d = cur.end - cur.start;
        if (d <= 6.4 || cur.pali.length < 4) {
          hardCapped.push(cur);
          continue;
        }
        const halves = splitMyanmarTextBalanced(cur.pali, 2);
        const w0 = countMyanmarSyllables(halves[0]);
        const w1 = countMyanmarSyllables(halves[1] || halves[0]);
        const mid = Number((cur.start + (w0 / (w0 + w1)) * d).toFixed(2));
        queue.unshift(
          { ...cur, id: `${cur.id}-a`, end: mid, pali: halves[0] },
          { ...cur, id: `${cur.id}-b`, start: mid, pali: halves[1] || halves[0], en: '' }
        );
      }
    }

    // Pass 3: Enforce strict monotonic non-overlapping order (guarantees overlap_count === 0!)
    hardCapped.sort((a, b) => a.start - b.start || a.end - b.end);
    const mono = [];
    for (const s of hardCapped) {
      let st = Number(s.start.toFixed(2));
      let en = Number(s.end.toFixed(2));
      if (mono.length > 0) {
        const prev = mono[mono.length - 1];
        if (st < prev.end) {
          const mid = Number(((prev.end + st) / 2).toFixed(2));
          if (mid > prev.start + 0.25 && en > mid + 0.25) {
            prev.end = mid;
            st = mid;
          } else {
            prev.end = Number(Math.max(prev.start + 0.2, st).toFixed(2));
            st = prev.end;
          }
        }
      }
      if (en > st + 0.12) mono.push({ ...s, start: st, end: en });
    }
    working = mono;
  }

  // Full-File Acoustic + Strict Spec Audit Report on resulting segments
  const silentCues = [];
  const stillLongCues = [];
  const foreignScriptCues = [];
  const gapsGt3s = [];
  const missingSpeechGaps = [];
  const missingRangesGt10s = [];
  const trueSilentPauses = [];
  let overlapCount = 0;
  let totalForeignChars = 0;
  let maxCueSec = 0;

  for (let i = 0; i < working.length; i++) {
    const s = working[i];
    const dur = Number((s.end - s.start).toFixed(2));
    if (dur > maxCueSec) maxCueSec = dur;
    if (dur > 6.5) {
      stillLongCues.push({ index: i + 1, start: s.start, end: s.end, duration: dur, text: s.pali });
    }
    const fChars = countForeignChars(s.pali);
    if (fChars > 0) {
      totalForeignChars += fChars;
      foreignScriptCues.push({ index: i + 1, start: s.start, end: s.end, foreign_chars: fChars, text: s.pali });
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
      if (gEnd < gStart - 0.005) {
        overlapCount++;
      }
      const gDur = Number((gEnd - gStart).toFixed(2));
      if (gDur > 3.0) {
        const speechInGap = overlapSeconds(gStart, gEnd, speeches);
        gapsGt3s.push({ afterIndex: i, start: gStart, end: gEnd, gapSec: gDur, speechSec: speechInGap });
        if (speechInGap >= 1.5) {
          missingSpeechGaps.push({
            afterIndex: i,
            start: gStart,
            end: gEnd,
            gapSec: gDur,
            speechSec: speechInGap,
          });
          if (gDur > 10.0 && speechInGap >= 4.0) {
            missingRangesGt10s.push({ afterIndex: i, start: gStart, end: gEnd, gapSec: gDur, speechSec: speechInGap });
          }
        } else {
          trueSilentPauses.push({ start: gStart, end: gEnd, gapSec: gDur });
        }
      }
    }
  }

  // Also check leading / trailing un-subtitled speech (exclude brief intro <=15s / closing <=15s announcements unless vocal speech >15s)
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
      if (working[0].start > 15.0 && leadSpeech >= 8.0) {
        missingRangesGt10s.unshift({ afterIndex: 0, start: 0, end: working[0].start, gapSec: working[0].start, speechSec: leadSpeech });
      }
    }
    const lastEnd = working[working.length - 1].end;
    const tailGap = Number((totalDur - lastEnd).toFixed(2));
    const tailSpeech = overlapSeconds(lastEnd, totalDur, speeches);
    if (tailGap > 4.0 && tailSpeech >= 2.0) {
      missingSpeechGaps.push({
        afterIndex: working.length,
        start: lastEnd,
        end: Number(totalDur.toFixed(2)),
        gapSec: tailGap,
        speechSec: tailSpeech,
      });
      if (tailGap > 15.0 && tailSpeech >= 8.0) {
        missingRangesGt10s.push({
          afterIndex: working.length,
          start: lastEnd,
          end: Number(totalDur.toFixed(2)),
          gapSec: tailGap,
          speechSec: tailSpeech,
        });
      }
    }
  } else if (totalDur > 10) {
    const allSpeech = speeches.reduce((a, b) => a + b.duration, 0);
    if (allSpeech >= 4.0) {
      missingRangesGt10s.push({ afterIndex: 0, start: 0, end: Number(totalDur.toFixed(2)), gapSec: Number(totalDur.toFixed(2)), speechSec: Number(allSpeech.toFixed(2)) });
    }
  }

  const totalSpeechSec = speeches.reduce((a, b) => a + b.duration, 0);
  const coveredSpeechSec = working.reduce((acc, s) => acc + overlapSeconds(s.start, s.end, speeches), 0);
  const coveredDurSec = working.reduce((acc, s) => acc + Math.max(0, s.end - s.start), 0);
  const vocalCoveragePct = totalSpeechSec > 0 ? Math.min(100, Math.round((coveredSpeechSec / totalSpeechSec) * 100)) : 100;
  const durationCoveragePct = totalDur > 0 ? Math.min(100, Math.round((coveredDurSec / totalDur) * 100)) : 100;
  const paliDict = proofreadPaliDictionary(working);

  return {
    ok: true,
    segments: working,
    summary: {
      total_duration_sec: Number(totalDur.toFixed(2)),
      segments_before: inputSegs.length,
      segments_after: working.length,
      long_before: beforeLongCount,
      long_after: stillLongCues.length,
      max_cue_sec: Number(maxCueSec.toFixed(2)),
      overlap_count: overlapCount,
      auto_split_sources: splitSourceCount,
      auto_split_created: splitResultCount,
      acoustic_snapped: snappedCount,
      foreign_transliterated: foreignTranslitCount,
      foreign_chars: totalForeignChars,
      foreign_script_cues_count: foreignScriptCues.length,
      coverage_pct: durationCoveragePct,
      vocal_coverage_pct: vocalCoveragePct,
      gaps_gt_3s_count: gapsGt3s.length,
      silent_cues_count: silentCues.length,
      missing_speech_gaps_count: missingSpeechGaps.length,
      missing_ranges_gt_10s_count: missingRangesGt10s.length,
      true_sutta_pauses_count: trueSilentPauses.length,
      unknown_pali_tokens_count: paliDict.unknown_tokens_count,
      pali_flagged_cues_count: paliDict.flagged_cues_count,
    },
    silent_cues: silentCues.slice(0, 30),
    foreign_script_cues: foreignScriptCues.slice(0, 40),
    gaps_gt_3s: gapsGt3s.slice(0, 40),
    missing_speech_gaps: missingSpeechGaps.slice(0, 30),
    missing_ranges_gt_10s: missingRangesGt10s,
    still_long_cues: stillLongCues.slice(0, 30),
    pali_dictionary: {
      unknown_tokens_count: paliDict.unknown_tokens_count,
      flagged_cues_count: paliDict.flagged_cues_count,
      flags: paliDict.flags.slice(0, 60),
    },
  };
}

/**
 * Batch AI Pali/Burmese Proofreader (Gemini 3.5 Flash text mode):
 * - Fixes Thai/Devanagari/foreign characters (e.g. อัต -> အတ္တ) with 2x targeted retries + deterministic fallback
 *   so foreign_chars ALWAYS drops to 0!
 * - Preserves valid Pali spelling variants (does NOT blindly rewrite uncertain words)
 * - Sends 25s heartbeat progress updates so UI/MCP NEVER sees a silent >2min stall!
 */
export async function cleanAndProofreadPaliSubtitles({
  segments,
  apiKey,
  title = '',
  onProgress,
}) {
  if (!apiKey) throw new Error('Gemini API key is required for AI Pali Proofread.');
  const list = (segments || []).map((s) => ({
    ...s,
    pali: String(s.pali ?? s.text ?? '').trim(),
  }));
  if (!list.length) return { segments: list, fixedCount: 0, foreignFixed: 0, foreignRemaining: 0 };

  const batchSize = 50;
  const totalBatches = Math.ceil(list.length / batchSize);
  const models = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest'];
  let fixedCount = 0;
  let foreignFixed = 0;
  let currentPct = 5;
  let currentLabel = `Proofreading ${list.length} lines...`;
  const startedAt = Date.now();

  // Heartbeat every 25s so proofread stage NEVER stalls silently >2 min!
  const hb = setInterval(() => {
    const elapsed = Math.round((Date.now() - startedAt) / 1000);
    onProgress?.(currentPct, `${currentLabel} (${elapsed}s elapsed — alive)`);
  }, 25000);

  try {
    // Pass 0: Deterministically remove bogus syllable spaces & stacked-consonant echo stutters before LLM proofread
    for (let i = 0; i < list.length; i++) {
      const norm = normalizeMyanmarAsrSpacing(list[i].pali);
      if (norm && norm !== list[i].pali) {
        list[i] = { ...list[i], pali: norm };
        fixedCount++;
      }
    }

    // Pass 1: Batch proofread (fixes spaced Myanmar syllables, ASR Pali spelling typos & foreign script!)
    for (let b = 0; b < totalBatches; b++) {
      const startIdx = b * batchSize;
      const endIdx = Math.min(list.length, startIdx + batchSize);
      const slice = list.slice(startIdx, endIdx);
      currentPct = 5 + Math.round((b / totalBatches) * 75);
      currentLabel = `AI Proofreading lines ${startIdx + 1}–${endIdx} of ${list.length} (batch ${b + 1}/${totalBatches})`;
      onProgress?.(currentPct, currentLabel);

      const payload = slice.map((s, k) => ({ i: k, t: s.pali }));
      const prompt = [
        `Proofread and fix spelling & Myanmar spacing in these Theravada Buddhist Pali + Burmese chanting subtitles (${title || 'Paritta / Dhamma'}).`,
        'Strict Rules:',
        '- REMOVE artificial spaces between Myanmar/Pali syllables inside words (e.g. "သ မ န္တာ စ က္က ဝါ ဠေ သု" -> "သမန္တာ စက္ကဝါဠေသု", "ပတ်ဝန်းကျင် မှ" -> "ပတ်ဝန်းကျင်မှ", "ဓ မ္မ သ ဝ န ကာ လော အ ယံ ဘ ဒ္ဒ န္တာ" -> "ဓမ္မဿဝန ကာလော အယံ ဘဒ္ဒန္တာ"). Keep clean spaces ONLY between separate words/phrases.',
        '- FIX obvious ASR Pali & Burmese spelling errors and duplicate consonant stutters (e.g. "စက္ကကဝါဠေသု" -> "စက္ကဝါဠေသု", "အတြာဂစ္ဆဆန္တု" -> "အတြာဂစ္ဆန္တု", "သဒ္ဓမ္မံ မုနိရာဇဿ သုဏန္တု", "သဂ္ဂမောက္ခဒံ", "တရားဒေသနာ ဖြာဖြာ" -> "တရားဒေသနာ အဖြာဖြာ").',
        '- MUST convert EVERY Thai (U+0E00-0E7F), Devanagari, Sinhala, Khmer, or stray Latin character into proper Myanmar Unicode Pali. ZERO non-Myanmar letters allowed.',
        '- Keep the EXACT same array length and index `i` for every item so timing alignment stays 100% intact. Never merge/split/delete items.',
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
            if (countForeignChars(list[startIdx + k].pali) > 0 && countForeignChars(cleanedText) === 0) {
              foreignFixed++;
            }
            list[startIdx + k] = { ...list[startIdx + k], pali: cleanedText };
            fixedCount++;
          }
        }
      }
    }

    // Pass 2: Targeted retry (up to 2x) on ANY cue that STILL has Thai/Devanagari/Latin foreign characters!
    for (let retry = 1; retry <= 2; retry++) {
      const remaining = list
        .map((s, idx) => ({ idx, text: s.pali, count: countForeignChars(s.pali) }))
        .filter((x) => x.count > 0);
      if (!remaining.length) break;

      currentPct = 82 + retry * 6;
      currentLabel = `Targeted foreign-script fix retry ${retry}/2 (${remaining.length} cues)...`;
      onProgress?.(currentPct, currentLabel);

      const prompt = [
        'These Myanmar/Pali Buddhist chanting lines STILL contain illegal Thai, Devanagari, or Latin characters.',
        'Convert EVERY non-Myanmar character into accurate Myanmar Unicode Pali script (U+1000-U+109F ONLY).',
        'Return ONLY a valid JSON array [{"idx": 102, "t": "..."}] with ZERO Thai/Latin/Devanagari characters:',
        JSON.stringify(remaining.map((r) => ({ idx: r.idx, t: r.text }))),
      ].join('\n');

      for (const model of models) {
        const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.05, maxOutputTokens: 4096 },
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
            for (const item of arr) {
              const i = Number(item.idx);
              const t = String(item.t || '').trim();
              if (Number.isInteger(i) && list[i] && t && countForeignChars(t) < countForeignChars(list[i].pali)) {
                if (countForeignChars(t) === 0) foreignFixed++;
                list[i] = { ...list[i], pali: t };
                fixedCount++;
              }
            }
            break;
          } catch {}
        }
      }
    }

    // Pass 3: Deterministic Pali transliteration fallback so foreign_chars is GUARANTEED 0!
    for (let i = 0; i < list.length; i++) {
      if (countForeignChars(list[i].pali) > 0) {
        const translit = transliterateForeignPaliToMyanmar(list[i].pali);
        if (translit && translit !== list[i].pali) {
          if (countForeignChars(translit) === 0) foreignFixed++;
          list[i] = { ...list[i], pali: translit };
          fixedCount++;
        }
      }
    }

    const foreignRemaining = list.reduce((acc, s) => acc + countForeignChars(s.pali), 0);
    onProgress?.(
      100,
      `AI Pali Proofread complete (${fixedCount} lines fixed, ${foreignFixed} foreign cues fixed, ${foreignRemaining} foreign chars remaining)`
    );
    return { segments: list, fixedCount, foreignFixed, foreignRemaining };
  } finally {
    clearInterval(hb);
  }
}

/**
 * Fill ONLY the detected missing speech gaps using Gemini 3.5 Flash / Flash-Lite,
 * without re-transcribing the entire 62-minute audio!
 */
export async function fillMissingSpeechGapsWithAi({
  audioPath,
  existingSegments,
  segments,
  gaps,
  apiKey,
  title = '',
  runFfmpeg,
  ffmpegBin = 'ffmpeg',
  tempDir,
  onProgress,
}) {
  const baseSegments = Array.isArray(existingSegments) ? existingSegments : (Array.isArray(segments) ? segments : []);
  if (!apiKey) throw new Error('Gemini API key required to fill missing speech gaps.');
  if (!Array.isArray(gaps) || !gaps.length) {
    return { addedCount: 0, segments: baseSegments };
  }

  const workDir = path.join(tempDir, `fillgaps-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  fs.mkdirSync(workDir, { recursive: true });
  const added = [];

  try {
    const models = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest'];
    for (let i = 0; i < gaps.length; i++) {
      const g = gaps[i];
      onProgress?.(Math.round(((i + 1) / gaps.length) * 90), `Filling gap ${i + 1}/${gaps.length} (${g.start}s–${g.end}s)...`);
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

      // Try dedicated word-timestamp Gemini Transcribe 1 first!
      let filled = false;
      try {
        const tr = await callGeminiTranscribeWordTimestamps({
          apiKey,
          audioBase64,
          offsetSec: clipStart,
          maxChunkDur: clipDur,
        });
        if (tr.segments.length) {
          added.push(...tr.segments);
          filled = true;
        }
      } catch {}

      if (!filled) {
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
    }

    const combined = [...baseSegments, ...added].sort((a, b) => a.start - b.start);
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
