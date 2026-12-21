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


def merge_intra_phrase_microbreaks(phrases):
    """
    Merge micro-breaks inside a single chanted couplet (e.g. a 0.23s hesitation
    followed by a 0.89s syllable tail) without merging real verse pauses (>=0.35s).
    """
    if not phrases:
        return []
    merged = [phrases[0]]
    for s, e in phrases[1:]:
        ps, pe = merged[-1]
        gap = s - pe
        if gap < 0.28 and ((e - s) < 1.8 or (pe - ps) < 1.8) and (e - ps) <= 6.2:
            merged[-1] = (ps, e)
        else:
            merged.append((s, e))
    return merged


def align_lines_to_phrases(ref_lines, phrases, chant_end_sec=None):
    """
    Sequential phrase-pause + syllable-ratio alignment:
    - Merges intra-phrase micro-breaks (<0.28s with short tail).
    - Classifies each vocal phrase as 1-line (short) or 2-line couplet based on
      the recording's natural couplet duration (median of phrases >= 3.2s).
    - Consumes phrases sequentially from start and STOPS as soon as all N
      reference lines are assigned — NEVER stretches into trailing closing
      announcements!
    """
    n_lines = len(ref_lines)
    if n_lines == 0 or not phrases:
        return [], phrases, []

    filtered = list(phrases)
    if chant_end_sec is not None and float(chant_end_sec) > 0:
        filtered = [(s, e) for s, e in filtered if s < float(chant_end_sec)]

    clean_phrases = merge_intra_phrase_microbreaks(filtered)
    if not clean_phrases:
        return None, [], []

    durs = [e - s for s, e in clean_phrases]
    long_durs = sorted(d for d in durs if d >= 3.2)
    couplet_ref = long_durs[len(long_durs) // 2] if long_durs else max(durs)
    single_thresh = min(3.35, couplet_ref * 0.72)

    syllables = [count_myanmar_syllables(l) for l in ref_lines]
    segments = []
    line_idx = 0
    used_phrases = []
    unused_trailing = []

    for p_start, p_end in clean_phrases:
        if line_idx >= n_lines:
            unused_trailing.append((p_start, p_end))
            continue

        p_dur = max(0.25, p_end - p_start)
        remaining = n_lines - line_idx
        take = 1 if (p_dur < single_thresh or remaining == 1) else 2

        group_indices = list(range(line_idx, min(n_lines, line_idx + take)))
        line_idx += len(group_indices)
        used_phrases.append((p_start, p_end))

        group_syls = [syllables[idx] for idx in group_indices]
        group_total = sum(group_syls)
        cur = p_start
        for k, idx in enumerate(group_indices):
            share = p_dur * (group_syls[k] / group_total)
            nxt = p_end if k == len(group_indices) - 1 else min(p_end, cur + share)
            segments.append({
                "start": round(cur, 2),
                "end": round(max(cur + 0.25, nxt), 2),
                "text": ref_lines[idx],
            })
            cur = nxt

    if line_idx < n_lines:
        return None, clean_phrases, unused_trailing

    return segments, used_phrases, unused_trailing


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
    parser.add_argument("--chant-end-sec", type=float, default=0.0)
    args = parser.parse_args()

    ref_text = ""
    if args.reference_file and os.path.exists(args.reference_file):
        with open(args.reference_file, "r", encoding="utf-8") as f:
            ref_text = f.read().strip()

    # Primary V6 Engine: Phrase-Pause (-32dB, 0.18s) + Syllable-Ratio Sequential Alignment
    phrases, audio_duration = detect_phrases_ffmpeg(args.audio, args.ffmpeg, noise_db="-32dB", min_silence=0.18)

    if not ref_text:
        sys.stderr.write(
            f"reference_text is required for phrase-pause alignment (detected {len(phrases)} vocal phrases in {audio_duration}s audio).\n"
        )
        sys.exit(3)

    ref_lines = split_reference_lines(ref_text, max_chars=args.max_chars)
    segments, used_phrases, unused_trailing = align_lines_to_phrases(
        ref_lines, phrases, chant_end_sec=args.chant_end_sec if args.chant_end_sec > 0 else None
    )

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
                "model": "silencedetect(-32dB,0.18s)+syllable-ratio-sequential",
                "language": "my",
                "duration": audio_duration,
                "chant_end_sec": segments[-1]["end"],
                "detected_phrases": len(used_phrases),
                "ignored_trailing_phrases": len(unused_trailing),
                "max_segment_sec": max_dur,
                "max_gap_sec": max_gap,
                "segments": segments,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
