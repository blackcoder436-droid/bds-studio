#!/usr/bin/env python3
"""
Offline Burmese/Pali Audio Transcription & Known-Text Forced Alignment
Uses faster-whisper (CPU int8) — zero API key required.
Outputs JSON to stdout: { "segments": [{ "start": float, "end": float, "text": str }] }
"""
import argparse
import json
import os
import re
import subprocess
import sys
import numpy as np


def split_reference_lines(ref_text: str, max_chars: int = 60):
    raw_lines = [l.strip() for l in re.split(r"[\r\n]+", ref_text) if l.strip()]
    result = []
    for line in raw_lines:
        # First split by Myanmar sentence/clause punctuation if line is too long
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
                # If a single clause still exceeds max_chars, wrap by spaces
                if len(p) > max_chars:
                    words = p.split(" ")
                    wbuf = ""
                    for w in words:
                        if len(wbuf) + len(w) + (1 if wbuf else 0) <= max_chars:
                            wbuf = (wbuf + " " + w).strip() if wbuf else w
                        else:
                            if wbuf:
                                result.append(wbuf)
                            wbuf = w
                    buf = wbuf
                else:
                    buf = p
        if buf:
            result.append(buf)
    return result


def split_whisper_segment(seg_start: float, seg_end: float, text: str, max_chars: int = 60):
    text = text.strip()
    if not text:
        return []
    if len(text) <= max_chars:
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


def align_reference_to_speech(ref_lines, speech_spans):
    """
    Aligns known reference_text lines strictly onto real Whisper-detected speech spans
    (using character weight across detected speech intervals, skipping silence gaps).
    """
    if not ref_lines or not speech_spans:
        return []

    # Merge tiny gaps (<0.25s) and compute total active speech time
    merged = []
    for s, e in sorted(speech_spans):
        if e <= s:
            continue
        if merged and s - merged[-1][1] < 0.25:
            merged[-1] = (merged[-1][0], max(merged[-1][1], e))
        else:
            merged.append((s, e))

    if not merged:
        return []

    total_speech = sum(e - s for s, e in merged)
    if total_speech <= 0.1:
        return []

    def speech_pos_to_time(pos_sec: float) -> float:
        acc = 0.0
        for s, e in merged:
            span = e - s
            if pos_sec <= acc + span:
                return s + max(0.0, pos_sec - acc)
            acc += span
        return merged[-1][1]

    # Weight each line by syllable/character count (excluding punctuation/spaces)
    weights = [max(4, len(re.sub(r"[\s။၊.,!?]+", "", l))) for l in ref_lines]
    total_w = sum(weights)

    aligned = []
    cum_w = 0
    for idx, (line, w) in enumerate(zip(ref_lines, weights)):
        start_pos = (cum_w / total_w) * total_speech
        end_pos = ((cum_w + w) / total_w) * total_speech
        st = speech_pos_to_time(start_pos)
        en = speech_pos_to_time(end_pos)
        if en <= st + 0.2:
            en = st + 0.2
        aligned.append({
            "start": round(st, 2),
            "end": round(en, 2),
            "text": line,
        })
        cum_w += w

    return aligned


def load_audio_16k_float32(audio_path: str, ffmpeg_bin: str = "ffmpeg") -> np.ndarray:
    """
    Decode any audio file directly to loudness-normalized 16kHz mono float32 numpy array via FFmpeg,
    completely bypassing PyAV (av.open) version incompatibilities in faster-whisper.
    """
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


def detect_vocal_spans_from_pcm(audio_np: np.ndarray, sr: int = 16000):
    """
    Real-signal RMS energy vocal activity detector on the normalized 16kHz waveform.
    Used as fallback when Whisper VAD misses rhythmic Pali chanting.
    Accurately finds real vocal onset (e.g. ~1.64s) and real pauses between verses.
    """
    frame_len = int(sr * 0.02)  # 20ms frames
    n_frames = len(audio_np) // frame_len
    if n_frames <= 0:
        return []
    frames = audio_np[: n_frames * frame_len].reshape(n_frames, frame_len)
    rms = np.sqrt(np.mean(frames * frames, axis=1) + 1e-12)
    # Adaptive threshold relative to 90th-percentile vocal level
    p90 = float(np.percentile(rms, 90))
    thresh = max(0.015, p90 * 0.14)
    active = rms >= thresh

    spans = []
    in_span = False
    start_idx = 0
    for i, val in enumerate(active):
        if val and not in_span:
            in_span = True
            start_idx = i
        elif not val and in_span:
            in_span = False
            s = start_idx * 0.02
            e = i * 0.02
            if e - s >= 0.12:
                spans.append((s, e))
    if in_span:
        s = start_idx * 0.02
        e = n_frames * 0.02
        if e - s >= 0.12:
            spans.append((s, e))
    return spans


def validate_segments(segments, audio_duration: float):
    """
    Mandatory quality gate: never allow broken/compressed alignment to pass as done.
    Returns (ok: bool, reason: str).
    """
    if not segments:
        return False, "alignment failed validation: 0 segments produced"
    first_start = float(segments[0]["start"])
    last_end = float(segments[-1]["end"])
    durs = [max(0.0, float(s["end"]) - float(s["start"])) for s in segments]
    avg_dur = sum(durs) / len(durs)

    if audio_duration > 15.0 and first_start > 10.0:
        return False, f"alignment failed validation: first segment starts too late ({first_start:.2f}s > 10s)"
    if avg_dur < 0.8:
        return False, f"alignment failed validation: average segment duration too short ({avg_dur:.2f}s < 0.8s)"
    if audio_duration > 20.0 and (last_end - first_start) < audio_duration * 0.45:
        return False, f"alignment failed validation: span too compressed ({first_start:.2f}s-{last_end:.2f}s vs {audio_duration:.2f}s audio)"
    return True, "ok"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--audio", required=True)
    parser.add_argument("--ffmpeg", default=os.environ.get("FFMPEG_PATH", "ffmpeg"))
    parser.add_argument("--model", default=os.environ.get("WHISPER_MODEL", "medium"))
    parser.add_argument("--cache-dir", default=os.environ.get("WHISPER_CACHE_DIR", ""))
    parser.add_argument("--reference-file", default="")
    parser.add_argument("--max-chars", type=int, default=60)
    parser.add_argument("--fast-rms", action="store_true", help="Align reference_text directly to real-signal 16kHz RMS vocal spans in ~1.5s")
    args = parser.parse_args()

    sr = 16000
    audio_np = load_audio_16k_float32(args.audio, args.ffmpeg)
    audio_duration = round(len(audio_np) / float(sr), 2)

    ref_text = ""
    if args.reference_file and os.path.exists(args.reference_file):
        with open(args.reference_file, "r", encoding="utf-8") as f:
            ref_text = f.read().strip()

    # FAST REAL-SIGNAL MODE (~1.5s on CPU, zero model load): aligns verified reference_text to real vocal onset & breath pauses
    if args.fast_rms:
        if not ref_text:
            sys.stderr.write("reference_text is required for fast waveform alignment.\n")
            sys.exit(3)
        ref_lines = split_reference_lines(ref_text, max_chars=args.max_chars)
        pcm_spans = detect_vocal_spans_from_pcm(audio_np, sr=sr)
        out_segments = align_reference_to_speech(ref_lines, pcm_spans)
        ok, reason = validate_segments(out_segments, audio_duration)
        if not ok:
            sys.stderr.write(f"{reason}\n")
            sys.exit(4)
        print(
            json.dumps(
                {
                    "mode": "fast-waveform-rms",
                    "model": "rms-vad-16k",
                    "language": "my",
                    "duration": audio_duration,
                    "segments": out_segments,
                },
                ensure_ascii=False,
            )
        )
        return

    try:
        from faster_whisper import WhisperModel
    except ImportError:
        sys.stderr.write(
            "faster-whisper is not installed. Install with: pip install faster-whisper\n"
        )
        sys.exit(2)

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
        ref_text[:180]
        if ref_text
        else "နမော တဿ ဘဂဝတော အရဟတော သမ္မာသမ္ဗုဒ္ဓဿ။ ယဿာနုဘာဝတော ယက္ခာ၊ ကရဏီယမတ္ထကုသလေန၊ သဗ္ဗသတ္တာ ဘဝန္တု သုခိတတ္တာ။"
    )

    # 30-second chunking so timing stays accurate across the entire recording
    chunk_sec = 30.0
    chunk_samples = int(chunk_sec * sr)
    all_raw_segments = []
    speech_spans = []

    offset_samples = 0
    while offset_samples < len(audio_np):
        chunk = audio_np[offset_samples : offset_samples + chunk_samples]
        if len(chunk) < int(0.4 * sr):
            break
        offset_sec = offset_samples / float(sr)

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
        chunk_segs = list(seg_gen)
        chunk_spans = []

        for seg in chunk_segs:
            s_abs = offset_sec + float(seg.start)
            e_abs = offset_sec + float(seg.end)
            all_raw_segments.append((s_abs, e_abs, seg.text))
            if getattr(seg, "words", None):
                for w in seg.words:
                    ws = offset_sec + float(w.start)
                    we = offset_sec + float(w.end)
                    if we > ws:
                        chunk_spans.append((ws, we))
            elif e_abs > s_abs:
                chunk_spans.append((s_abs, e_abs))

        # If Whisper missed chanting in this 30s chunk, capture real vocal RMS spans for this chunk
        if not chunk_spans:
            pcm_spans = detect_vocal_spans_from_pcm(chunk, sr=sr)
            chunk_spans = [(offset_sec + s, offset_sec + e) for s, e in pcm_spans]

        speech_spans.extend(chunk_spans)
        offset_samples += chunk_samples

    if ref_text:
        ref_lines = split_reference_lines(ref_text, max_chars=args.max_chars)
        out_segments = align_reference_to_speech(ref_lines, speech_spans)
        mode = "forced-alignment-chunked"

        ok, reason = validate_segments(out_segments, audio_duration)
        if not ok:
            # Retry alignment directly against full-waveform real-signal RMS vocal spans
            full_pcm_spans = detect_vocal_spans_from_pcm(audio_np, sr=sr)
            out_segments = align_reference_to_speech(ref_lines, full_pcm_spans)
            mode = "forced-alignment-rms"
            ok, reason = validate_segments(out_segments, audio_duration)
            if not ok:
                sys.stderr.write(f"{reason}\n")
                sys.exit(4)
    else:
        out_segments = []
        for s_abs, e_abs, txt in all_raw_segments:
            out_segments.extend(
                split_whisper_segment(s_abs, e_abs, txt, max_chars=args.max_chars)
            )
        mode = "whisper-chunked"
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
