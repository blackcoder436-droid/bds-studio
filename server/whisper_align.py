#!/usr/bin/env python3
"""
Dhamma Studio V6 — Phrase-Pause + Syllable-Ratio Forced Alignment Engine
- Primary engine: FFmpeg silencedetect (-32dB, 0.18s) phrase detection on loudnorm 16kHz audio
  + Burmese/Pali syllable-ratio splitting (1–2 lines per phrase)
- Strict V4/V6 Validation Gate:
  * Fails if ANY segment duration > 6.0s
  * Fails if ANY gap between consecutive segments > 3.0s
  * Fails if first_start > 10s or avg_dur < 0.8s
  * On line/phrase count mismatch, reports exact:
    "reference lines X, detected phrases Y — intro/closing missing or extra?"
- Zero Gemini API key, zero PyAV dependency.
"""
import argparse
import json
import os
import re
import subprocess
import sys


def count_myanmar_syllables(text: str) -> int:
    """Count Myanmar/Pali orthographic syllables (base consonants outside medial/virama stacks)."""
    clean = re.sub(r"[\s။၊.,!?\"'()]+", "", text or "")
    if not clean:
        return 1
    # Count base Myanmar letters (\u1000-\u102A) not preceded by virama (\u1039)
    count = 0
    prev = ""
    for ch in clean:
        if "\u1000" <= ch <= "\u102a" and prev != "\u1039":
            count += 1
        prev = ch
    return max(2, count if count > 0 else len(clean))


def split_reference_lines(ref_text: str, max_chars: int = 48):
    raw_lines = [l.strip() for l in re.split(r"[\r\n]+", ref_text) if l.strip()]
    result = []
    for line in raw_lines:
        if len(line) <= max_chars:
            result.append(line)
            continue
        parts = re.split(r"(?<=[။၊])", line)
        buf = ""
        for p in parts:
            p = p.strip()
            if not p:
                continue
            if len(buf) + len(p) + (1 if buf else 0) <= max_chars:
                buf = (buf + " " + p).strip() if buf else p
            else:
                if buf:
                    result.append(buf)
                buf = p
        if buf:
            result.append(buf)
    return result


def detect_phrases_ffmpeg(audio_path: str, ffmpeg_bin: str = "ffmpeg", noise_db: str = "-32dB", min_silence: float = 0.18):
    """
    Runs FFmpeg loudnorm (-16 LUFS) + silencedetect (-32dB, 0.18s) to find exact vocal phrase intervals.
    Returns (phrases: [(start, end), ...], total_duration: float).
    """
    cmd = [
        ffmpeg_bin,
        "-nostdin",
        "-i", audio_path,
        "-af", f"loudnorm=I=-16:TP=-1.5:LRA=11,silencedetect=noise={noise_db}:d={min_silence}",
        "-f", "null",
        "-",
    ]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    stderr = proc.stderr.decode("utf-8", errors="ignore")

    # Parse total duration from ffmpeg output
    total_dur = 0.0
    m_dur = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", stderr)
    if m_dur:
        total_dur = int(m_dur.group(1)) * 3600 + int(m_dur.group(2)) * 60 + float(m_dur.group(3))
    else:
        m_t = re.findall(r"time=(\d+):(\d+):(\d+\.\d+)", stderr)
        if m_t:
            h, mn, sc = m_t[-1]
            total_dur = int(h) * 3600 + int(mn) * 60 + float(sc)

    silences = []
    cur_start = None
    for line in stderr.splitlines():
        ms = re.search(r"silence_start:\s*([0-9.]+)", line)
        if ms:
            cur_start = float(ms.group(1))
        me = re.search(r"silence_end:\s*([0-9.]+)", line)
        if me:
            end_val = float(me.group(1))
            start_val = cur_start if cur_start is not None else 0.0
            silences.append((start_val, end_val))
            cur_start = None
    if cur_start is not None and total_dur > cur_start:
        silences.append((cur_start, total_dur))

    # Invert silence intervals to obtain vocal phrase intervals
    phrases = []
    cursor = 0.0
    for s_start, s_end in sorted(silences):
        if s_start > cursor + 0.12:
            phrases.append((round(cursor, 2), round(s_start, 2)))
        cursor = max(cursor, s_end)
    if total_dur > cursor + 0.12:
        phrases.append((round(cursor, 2), round(total_dur, 2)))

    # Filter tiny micro-clicks < 0.25s
    phrases = [(s, e) for s, e in phrases if (e - s) >= 0.25]
    return phrases, round(total_dur, 2)


def align_lines_to_phrases(ref_lines, phrases):
    """
    Maps N reference lines onto M detected phrases using syllable-weighted allocation:
    - Each phrase receives 1 or 2 lines (or splits proportionally if long) matching syllable counts.
    - If a trailing closing announcement exists after a large final gap (>2.5s) in the last 12% of audio
      and excluding it improves phrase-to-line fit, excludes the closing announcement cleanly.
    """
    n_lines = len(ref_lines)
    if n_lines == 0 or not phrases:
        return [], phrases

    active_phrases = list(phrases)
    # Check if there is a separated closing announcement at the tail (gap > 2.2s in final 15%)
    if len(active_phrases) >= 4:
        total_end = active_phrases[-1][1]
        for cut_idx in range(len(active_phrases) - 1, max(1, len(active_phrases) - 4), -1):
            gap = active_phrases[cut_idx][0] - active_phrases[cut_idx - 1][1]
            if gap > 2.2 and active_phrases[cut_idx][0] > total_end * 0.85:
                active_phrases = active_phrases[:cut_idx]
                break

    m = len(active_phrases)
    # Check if line count vs phrase count is plausibly mappable (0.5x .. 2.5x)
    if n_lines < max(1, int(m * 0.45)) or n_lines > int(m * 2.6) + 2:
        return None, active_phrases

    syllables = [count_myanmar_syllables(l) for l in ref_lines]
    total_syl = sum(syllables)
    phrase_durs = [e - s for s, e in active_phrases]
    total_dur = sum(phrase_durs)

    # Distribute lines across phrases using greedy DP / cumulative duration matching
    # so every phrase gets contiguous lines (1-2 lines typically) and splits by syllable ratio
    assignments = [[] for _ in range(m)]
    cum_syl = 0
    p_cum = []
    acc = 0.0
    for d in phrase_durs:
        acc += d
        p_cum.append(acc / total_dur)

    p_idx = 0
    for i, syl in enumerate(syllables):
        mid_frac = (cum_syl + syl * 0.5) / total_syl
        while p_idx < m - 1 and mid_frac > p_cum[p_idx]:
            p_idx += 1
        assignments[p_idx].append(i)
        cum_syl += syl

    # Ensure no phrase was skipped if n_lines >= m by borrowing from neighbor with >=2 lines
    if n_lines >= m:
        for pi in range(m):
            if not assignments[pi]:
                # Borrow from nearest phrase with >= 2 lines
                if pi > 0 and len(assignments[pi - 1]) >= 2:
                    assignments[pi].append(assignments[pi - 1].pop())
                elif pi < m - 1 and len(assignments[pi + 1]) >= 2:
                    assignments[pi].append(assignments[pi + 1].pop(0))

    segments = []
    for pi, line_indices in enumerate(assignments):
        if not line_indices:
            continue
        p_start, p_end = active_phrases[pi]
        p_dur = max(0.25, p_end - p_start)
        group_syls = [syllables[idx] for idx in line_indices]
        group_total = sum(group_syls)
        cur = p_start
        for k, idx in enumerate(line_indices):
            share = p_dur * (group_syls[k] / group_total)
            nxt = p_end if k == len(line_indices) - 1 else min(p_end, cur + share)
            segments.append({
                "start": round(cur, 2),
                "end": round(max(cur + 0.25, nxt), 2),
                "text": ref_lines[idx],
            })
            cur = nxt

    return segments, active_phrases


def validate_segments(segments, audio_duration: float, expected_count: int = 0):
    """
    Strict V6 Validation Gate:
    - Never allow 0 segments
    - Never allow first_start > 10s (when audio > 15s)
    - Never allow avg duration < 0.8s
    - Never allow ANY single segment > 6.0s
    - Never allow ANY gap between consecutive segments > 3.0s
    - Never allow dropped reference lines when reference_text is given
    """
    if not segments:
        return False, "alignment failed validation: 0 segments produced"

    if expected_count > 0 and len(segments) != expected_count:
        return (
            False,
            f"alignment failed validation: expected {expected_count} reference lines, got {len(segments)}",
        )

    first_start = float(segments[0]["start"])
    durs = [max(0.0, float(s["end"]) - float(s["start"])) for s in segments]
    avg_dur = sum(durs) / len(durs)

    if audio_duration > 15.0 and first_start > 10.0:
        return False, f"alignment failed validation: first segment starts too late ({first_start:.2f}s > 10s)"

    if avg_dur < 0.8:
        return False, f"alignment failed validation: average segment duration too short ({avg_dur:.2f}s < 0.8s)"

    for idx, s in enumerate(segments):
        dur = float(s["end"]) - float(s["start"])
        if dur > 6.0:
            return (
                False,
                f'alignment failed validation: segment #{idx + 1} ("{s["text"]}") is {dur:.2f}s (> 6.0s max)',
            )
        if idx > 0:
            gap = float(s["start"]) - float(segments[idx - 1]["end"])
            if gap > 3.0:
                return (
                    False,
                    f"alignment failed validation: gap between segment #{idx} and #{idx + 1} is {gap:.2f}s (> 3.0s max)",
                )

    return True, "ok"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--audio", required=True)
    parser.add_argument("--ffmpeg", default=os.environ.get("FFMPEG_PATH", "ffmpeg"))
    parser.add_argument("--model", default=os.environ.get("WHISPER_MODEL", "medium"))
    parser.add_argument("--cache-dir", default=os.environ.get("WHISPER_CACHE_DIR", ""))
    parser.add_argument("--reference-file", default="")
    parser.add_argument("--max-chars", type=int, default=48)
    args = parser.parse_args()

    ref_text = ""
    if args.reference_file and os.path.exists(args.reference_file):
        with open(args.reference_file, "r", encoding="utf-8") as f:
            ref_text = f.read().strip()

    # Primary V6 Engine: Phrase-Pause (-32dB, 0.18s) + Syllable-Ratio Alignment
    phrases, audio_duration = detect_phrases_ffmpeg(args.audio, args.ffmpeg, noise_db="-32dB", min_silence=0.18)

    if not ref_text:
        sys.stderr.write(
            f"reference_text is required for phrase-pause alignment (detected {len(phrases)} vocal phrases in {audio_duration}s audio).\n"
        )
        sys.exit(3)

    ref_lines = split_reference_lines(ref_text, max_chars=args.max_chars)
    segments, used_phrases = align_lines_to_phrases(ref_lines, phrases)

    if segments is None:
        sys.stderr.write(
            f"reference lines {len(ref_lines)}, detected phrases {len(used_phrases)} — intro/closing missing or extra?\n"
        )
        sys.exit(4)

    ok, reason = validate_segments(segments, audio_duration, expected_count=len(ref_lines))
    if not ok:
        sys.stderr.write(
            f"{reason} (reference lines {len(ref_lines)}, detected phrases {len(used_phrases)} — intro/closing missing or extra?)\n"
        )
        sys.exit(4)

    max_dur = max(round(s["end"] - s["start"], 2) for s in segments)
    max_gap = max((round(segments[i]["start"] - segments[i - 1]["end"], 2) for i in range(1, len(segments))), default=0.0)

    print(
        json.dumps(
            {
                "mode": "phrase-pause-syllable-v6",
                "model": "silencedetect(-32dB,0.18s)+syllable-ratio",
                "language": "my",
                "duration": audio_duration,
                "detected_phrases": len(used_phrases),
                "max_segment_sec": max_dur,
                "max_gap_sec": max_gap,
                "segments": segments,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
