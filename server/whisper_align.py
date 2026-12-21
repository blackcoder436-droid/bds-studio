#!/usr/bin/env python3
"""
Dhamma Studio V4 — Offline Burmese/Pali Whisper Forced Alignment
- Local faster-whisper medium (CPU int8, language="my", zero API key)
- FFmpeg 16kHz mono loudnorm PCM decode (bypasses PyAV completely)
- Full-audio transcription for <=5 min recordings (no 30s chunk holes!);
  5s-overlap chunking with deduplication for recordings >5 min
- Strict V4 Validation Gate:
  * Fails if ANY segment duration > 6.0s
  * Fails if ANY gap between consecutive segments > 3.0s
  * Fails if first_start > 10s or avg_dur < 0.8s
  * Never returns broken alignment as done!
"""
import argparse
import json
import os
import re
import subprocess
import sys
import numpy as np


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


def split_whisper_segment(seg_start: float, seg_end: float, text: str, max_chars: int = 48):
    text = text.strip()
    if not text:
        return []
    if len(text) <= max_chars and (seg_end - seg_start) <= 6.0:
        return [{"start": round(seg_start, 2), "end": round(seg_end, 2), "text": text}]
    lines = split_reference_lines(text, max_chars=max_chars)
    total_len = sum(max(1, len(l)) for l in lines)
    dur = max(0.2, seg_end - seg_start)
    cur = seg_start
    out = []
    for idx, l in enumerate(lines):
        share = dur * (max(1, len(l)) / total_len)
        nxt = seg_end if idx == len(lines) - 1 else min(seg_end, cur + share)
        out.append({"start": round(cur, 2), "end": round(max(cur + 0.2, nxt), 2), "text": l})
        cur = nxt
    return out


def load_audio_16k_float32(audio_path: str, ffmpeg_bin: str = "ffmpeg") -> np.ndarray:
    """Decode any audio file to loudness-normalized 16kHz mono float32 PCM via FFmpeg (zero PyAV)."""
    cmd = [
        ffmpeg_bin,
        "-nostdin",
        "-threads", "0",
        "-i", audio_path,
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
        "-f", "s16le",
        "-ac", "1",
        "-acodec", "pcm_s16le",
        "-ar", "16000",
        "-",
    ]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    if proc.returncode != 0 or not proc.stdout:
        err = proc.stderr.decode("utf-8", errors="ignore")[-400:]
        raise RuntimeError(f"FFmpeg audio decode failed (code {proc.returncode}): {err}")
    return np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float32) / 32768.0


def align_reference_to_words(ref_lines, word_spans):
    """
    Aligns known reference_text lines strictly onto Whisper word-level timestamps.
    Uses character weights across real Whisper word durations so every single
    reference line is preserved in exact order with no dropped lines and no
    segment stretching across missing gaps.
    """
    if not ref_lines or not word_spans:
        return []

    # Sort & deduplicate overlapping word timestamps
    cleaned = []
    for s, e in sorted(word_spans, key=lambda x: (x[0], x[1])):
        if e <= s:
            continue
        if cleaned and s < cleaned[-1][1]:
            # Merge/trim overlap cleanly
            if e <= cleaned[-1][1]:
                continue
            s = cleaned[-1][1]
        if e - s >= 0.02:
            cleaned.append((s, e))

    if not cleaned:
        return []

    # Merge micro-pauses <= 0.35s into continuous speech units; NEVER bridge gaps > 2.5s inside one line
    merged = []
    for s, e in cleaned:
        if merged and s - merged[-1][1] <= 0.35:
            merged[-1] = (merged[-1][0], max(merged[-1][1], e))
        else:
            merged.append((s, e))

    total_speech = sum(e - s for s, e in merged)
    if total_speech <= 0.5:
        return []

    def speech_pos_to_time(pos_sec: float) -> float:
        acc = 0.0
        for s, e in merged:
            span = e - s
            if pos_sec <= acc + span:
                return s + max(0.0, pos_sec - acc)
            acc += span
        return merged[-1][1]

    weights = [max(4, len(re.sub(r"[\s။၊.,!?]+", "", l))) for l in ref_lines]
    total_w = sum(weights)

    aligned = []
    cum_w = 0
    for line, w in zip(ref_lines, weights):
        start_pos = (cum_w / total_w) * total_speech
        end_pos = ((cum_w + w) / total_w) * total_speech
        st = speech_pos_to_time(start_pos)
        en = speech_pos_to_time(end_pos)
        # Ensure end stays contiguous if a large internal pause fell between start and end
        if en - st > 6.0:
            # Clamp end to the end of the speech block containing st, or start_pos + active span
            active_len = max(0.8, end_pos - start_pos)
            en = min(en, st + min(5.8, active_len + 0.4))
        if en <= st + 0.25:
            en = st + 0.25
        aligned.append({
            "start": round(st, 2),
            "end": round(en, 2),
            "text": line,
        })
        cum_w += w

    return aligned


def validate_segments(segments, audio_duration: float, expected_count: int = 0):
    """
    Strict V4 Validation Gate:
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
    last_end = float(segments[-1]["end"])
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

    if audio_duration > 20.0 and (last_end - first_start) < audio_duration * 0.45:
        return (
            False,
            f"alignment failed validation: span too compressed ({first_start:.2f}s-{last_end:.2f}s vs {audio_duration:.2f}s audio)",
        )

    return True, "ok"


def transcribe_full_or_overlapped(model, audio_np, sr, lang, beam, prompt_hint):
    """
    For audio <= 300s (5 minutes), transcribe in ONE continuous pass (eliminates 30s chunk boundary holes!).
    For longer audio, use 30s chunks with 5s overlap and deduplicate boundaries.
    """
    duration = len(audio_np) / float(sr)
    all_raw = []
    word_spans = []

    if duration <= 300.0:
        seg_gen, _ = model.transcribe(
            audio_np,
            language=lang,
            task="transcribe",
            vad_filter=False,
            word_timestamps=True,
            beam_size=beam,
            temperature=0.0,
            condition_on_previous_text=False,
            no_speech_threshold=0.3,
            log_prob_threshold=-2.0,
            initial_prompt=prompt_hint,
        )
        for seg in seg_gen:
            s_abs = float(seg.start)
            e_abs = float(seg.end)
            all_raw.append((s_abs, e_abs, seg.text))
            if getattr(seg, "words", None):
                for w in seg.words:
                    if float(w.end) > float(w.start):
                        word_spans.append((float(w.start), float(w.end)))
            elif e_abs > s_abs:
                word_spans.append((s_abs, e_abs))
        return all_raw, word_spans

    # > 5 minutes: 30s windows with 5s overlap (step = 25s) + boundary deduplication
    win_sec = 30.0
    overlap_sec = 5.0
    step_sec = win_sec - overlap_sec
    win_samples = int(win_sec * sr)
    step_samples = int(step_sec * sr)

    offset = 0
    while offset < len(audio_np):
        chunk = audio_np[offset : offset + win_samples]
        if len(chunk) < int(0.5 * sr):
            break
        offset_sec = offset / float(sr)
        keep_start = offset_sec + (overlap_sec / 2.0 if offset > 0 else 0.0)
        keep_end = offset_sec + win_sec - (overlap_sec / 2.0 if offset + win_samples < len(audio_np) else 0.0)

        seg_gen, _ = model.transcribe(
            chunk,
            language=lang,
            task="transcribe",
            vad_filter=False,
            word_timestamps=True,
            beam_size=beam,
            temperature=0.0,
            condition_on_previous_text=False,
            no_speech_threshold=0.3,
            log_prob_threshold=-2.0,
            initial_prompt=prompt_hint,
        )
        for seg in seg_gen:
            s_abs = offset_sec + float(seg.start)
            e_abs = offset_sec + float(seg.end)
            mid = (s_abs + e_abs) / 2.0
            if keep_start <= mid <= keep_end:
                all_raw.append((s_abs, e_abs, seg.text))
            if getattr(seg, "words", None):
                for w in seg.words:
                    ws = offset_sec + float(w.start)
                    we = offset_sec + float(w.end)
                    wmid = (ws + we) / 2.0
                    if we > ws and keep_start <= wmid <= keep_end:
                        word_spans.append((ws, we))
            elif e_abs > s_abs and keep_start <= mid <= keep_end:
                word_spans.append((s_abs, e_abs))

        offset += step_samples

    return all_raw, word_spans


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--audio", required=True)
    parser.add_argument("--ffmpeg", default=os.environ.get("FFMPEG_PATH", "ffmpeg"))
    parser.add_argument("--model", default=os.environ.get("WHISPER_MODEL", "medium"))
    parser.add_argument("--cache-dir", default=os.environ.get("WHISPER_CACHE_DIR", ""))
    parser.add_argument("--reference-file", default="")
    parser.add_argument("--max-chars", type=int, default=48)
    args = parser.parse_args()

    try:
        from faster_whisper import WhisperModel
    except ImportError:
        sys.stderr.write("faster-whisper is not installed. Install with: pip install faster-whisper\n")
        sys.exit(2)

    sr = 16000
    audio_np = load_audio_16k_float32(args.audio, args.ffmpeg)
    audio_duration = round(len(audio_np) / float(sr), 2)

    ref_text = ""
    if args.reference_file and os.path.exists(args.reference_file):
        with open(args.reference_file, "r", encoding="utf-8") as f:
            ref_text = f.read().strip()

    compute_type = os.environ.get("WHISPER_COMPUTE_TYPE", "int8")
    device = os.environ.get("WHISPER_DEVICE", "cpu")
    model_kwargs = {"device": device, "compute_type": compute_type}
    if args.cache_dir:
        os.makedirs(args.cache_dir, exist_ok=True)
        model_kwargs["download_root"] = args.cache_dir
    model = WhisperModel(args.model, **model_kwargs)

    lang = os.environ.get("WHISPER_LANGUAGE", "my")
    beam = 1 if ref_text else 5
    prompt_hint = (
        ref_text[:200]
        if ref_text
        else "နမော တဿ ဘဂဝတော အရဟတော သမ္မာသမ္ဗုဒ္ဓဿ။ ယဿာနုဘာဝတော ယက္ခာ၊ ကရဏီယမတ္ထကုသလေန၊ သဗ္ဗသတ္တာ ဘဝန္တု သုခိတတ္တာ။"
    )

    all_raw, word_spans = transcribe_full_or_overlapped(model, audio_np, sr, lang, beam, prompt_hint)

    if ref_text:
        ref_lines = split_reference_lines(ref_text, max_chars=args.max_chars)
        out_segments = align_reference_to_words(ref_lines, word_spans)
        mode = "whisper-word-forced-alignment"
        ok, reason = validate_segments(out_segments, audio_duration, expected_count=len(ref_lines))
        if not ok:
            sys.stderr.write(f"{reason}\n")
            sys.exit(4)
    else:
        out_segments = []
        for s_abs, e_abs, txt in all_raw:
            out_segments.extend(split_whisper_segment(s_abs, e_abs, txt, max_chars=args.max_chars))
        mode = "whisper-direct"
        ok, reason = validate_segments(out_segments, audio_duration)
        if not ok:
            sys.stderr.write(f"{reason}\n")
            sys.exit(4)

    print(
        json.dumps(
            {
                "mode": mode,
                "model": args.model,
                "language": lang,
                "duration": audio_duration,
                "segments": out_segments,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
