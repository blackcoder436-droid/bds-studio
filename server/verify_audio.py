#!/usr/bin/env python3
"""
Fast First-35s Audio Content Verifier for Kyar Yeik Dhamma Studio.
Prevents attaching the wrong Sutta or a 45-min sermon instead of a short Paritta chant.
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile


def probe_duration(ffmpeg_path: str, audio_path: str) -> float:
    cmd = [ffmpeg_path, "-i", audio_path]
    p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors="replace")
    import re
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", p.stderr)
    if not m:
        return 0.0
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--audio", required=True)
    ap.add_argument("--ffmpeg", required=True)
    ap.add_argument("--sample-sec", type=float, default=35.0)
    ap.add_argument("--model", default="small")
    ap.add_argument("--expected-title", default="")
    args = ap.parse_args()

    if not os.path.exists(args.audio):
        print(json.dumps({"ok": False, "error": "Audio file not found"}, ensure_ascii=False))
        sys.exit(1)

    full_dur = probe_duration(args.ffmpeg, args.audio)
    sample_sec = min(args.sample_sec, full_dur) if full_dur > 0 else args.sample_sec

    warnings = []
    if full_dur > 600:
        warnings.append(
            f"Duration is {full_dur/60:.1f} min — looks like a long Dhamma sermon/talk rather than a single Sutta chant (typically 1.5–10 min)."
        )
    elif 0 < full_dur < 20:
        warnings.append(f"Duration is very short ({full_dur:.1f}s) — may be an incomplete or intro-only clip.")

    transcript_text = ""
    whisper_error = None

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = tf.name

    try:
        # Extract ONLY first N seconds as 16kHz mono normalized WAV (fast, avoids PyAV bug)
        ff = subprocess.run(
            [
                args.ffmpeg, "-y",
                "-i", args.audio,
                "-t", str(sample_sec),
                "-vn", "-ac", "1", "-ar", "16000",
                "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
                wav_path,
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        if ff.returncode != 0 or not os.path.exists(wav_path):
            raise RuntimeError("FFmpeg WAV extraction failed")

        # Read 16kHz mono PCM16 WAV directly into float32 numpy array (100% bypasses PyAV metadata_errors bug!)
        import wave
        import numpy as np
        with wave.open(wav_path, "rb") as wf:
            pcm = wf.readframes(wf.getnframes())
        audio_np = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0

        from faster_whisper import WhisperModel

        model = WhisperModel(args.model, device="cpu", compute_type="int8")
        segments, info = model.transcribe(
            audio_np,
            language="my",
            vad_filter=False,
            condition_on_previous_text=False,
            temperature=0,
            no_speech_threshold=0.3,
            log_prob_threshold=-2.0,
            initial_prompt=args.expected_title or "နမော တဿ ဘဂဝတော အရဟတော သမ္မာသမ္ဗုဒ္ဓဿ",
        )
        parts = [s.text.strip() for s in segments if s.text and s.text.strip()]
        transcript_text = " ".join(parts).strip()
        if not transcript_text:
            warnings.append("No clear speech detected in the first 35s — check if audio starts with long silence or music.")
    except Exception as e:
        whisper_error = str(e)
        warnings.append(f"Whisper preview unavailable: {whisper_error}")
    finally:
        try:
            os.unlink(wav_path)
        except OSError:
            pass

    out = {
        "ok": True,
        "duration_sec": round(full_dur, 2),
        "sample_sec": round(sample_sec, 1),
        "transcript_preview": transcript_text,
        "warnings": warnings,
        "whisper_error": whisper_error,
    }
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
