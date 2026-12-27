#!/usr/bin/env python3
"""
Kyar Yeik Dhamma Studio — Line-Synced Burmese Neural TTS Generator (edge-tts)
Synthesizes each subtitle cue individually using Microsoft Azure Neural Burmese voices
(my-MM-ThihaNeural / my-MM-NilarNeural) and concatenates them with configurable natural
pauses via FFmpeg so that:
  - Every subtitle cue matches the spoken audio with 0ms drift!
  - Every cue is <= ~48 chars (clean 1-2 lines, never overflows subtitle box)
  - 100% Free, unlimited, zero API key, 100% original copyright-free audio!
"""
import argparse
import asyncio
import json
import os
import re
import subprocess
import sys
import tempfile


def split_text_to_cues(raw_text: str, max_chars: int = 48):
    """Split Burmese/Pali script into clean subtitle-sized cues with paragraph break markers."""
    cues = []
    paragraphs = [p.strip() for p in re.split(r"\r?\n\s*\r?\n", raw_text or "") if p.strip()]
    for p_idx, para in enumerate(paragraphs):
        raw_lines = [ln.strip() for ln in re.split(r"\r?\n", para) if ln.strip()]
        for l_idx, line in enumerate(raw_lines):
            # Split long lines cleanly at ။ / ၊ / spaces
            if len(line) <= max_chars:
                cues.append({"text": line, "pause_after": "line"})
                continue
            parts = [p.strip() for p in re.split(r"(?<=[။၊!?])", line) if p.strip()]
            buf = ""
            for part in parts:
                if len(part) > max_chars:
                    if buf:
                        cues.append({"text": buf, "pause_after": "short"})
                        buf = ""
                    # Split further by spaces or hard char chunks
                    words = part.split(" ")
                    wbuf = ""
                    for w in words:
                        if not w:
                            continue
                        if len(wbuf) + len(w) + (1 if wbuf else 0) <= max_chars:
                            wbuf = f"{wbuf} {w}".strip()
                        else:
                            if wbuf:
                                cues.append({"text": wbuf, "pause_after": "short"})
                            if len(w) > max_chars:
                                for i in range(0, len(w), max_chars):
                                    cues.append({"text": w[i : i + max_chars], "pause_after": "short"})
                                wbuf = ""
                            else:
                                wbuf = w
                    if wbuf:
                        cues.append({"text": wbuf, "pause_after": "short"})
                elif len(buf) + len(part) + (1 if buf else 0) <= max_chars:
                    buf = f"{buf} {part}".strip() if buf else part
                else:
                    if buf:
                        cues.append({"text": buf, "pause_after": "short"})
                    buf = part
            if buf:
                cues.append({"text": buf, "pause_after": "line"})
        if cues and p_idx < len(paragraphs) - 1:
            cues[-1]["pause_after"] = "paragraph"
    if cues:
        cues[-1]["pause_after"] = "end"
    return cues


def probe_duration_ffmpeg(file_path: str, ffmpeg_bin: str) -> float:
    proc = subprocess.run(
        [ffmpeg_bin, "-nostdin", "-i", file_path, "-f", "null", "-"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    stderr = proc.stderr.decode("utf-8", errors="ignore")
    m = re.findall(r"time=(\d+):(\d+):(\d+\.\d+)", stderr)
    if m:
        h, mn, sc = m[-1]
        return int(h) * 3600 + int(mn) * 60 + float(sc)
    m2 = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", stderr)
    if m2:
        return int(m2.group(1)) * 3600 + int(m2.group(2)) * 60 + float(m2.group(3))
    return 0.0


def trim_and_convert_wav(src_mp3: str, dst_wav: str, ffmpeg_bin: str) -> float:
    """Convert to clean 44.1kHz stereo WAV and trim leading/trailing dead silence for crisp timing."""
    cmd = [
        ffmpeg_bin, "-y", "-nostdin",
        "-i", src_mp3,
        "-af", "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-48dB,areverse,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-48dB,areverse,aresample=44100",
        "-ac", "2", "-ar", "44100",
        dst_wav,
    ]
    r = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    if r.returncode != 0 or not os.path.exists(dst_wav) or os.path.getsize(dst_wav) < 1000:
        # Fallback without silenceremove
        subprocess.run(
            [ffmpeg_bin, "-y", "-nostdin", "-i", src_mp3, "-ac", "2", "-ar", "44100", dst_wav],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=True,
        )
    return probe_duration_ffmpeg(dst_wav, ffmpeg_bin)


def make_silence_wav(dur_sec: float, dst_wav: str, ffmpeg_bin: str):
    subprocess.run(
        [
            ffmpeg_bin, "-y", "-nostdin",
            "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
            "-t", f"{dur_sec:.3f}",
            dst_wav,
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=True,
    )


async def synth_line(edge_tts, text: str, voice: str, rate: str, pitch: str, out_mp3: str):
    last_err = None
    for attempt in range(3):
        try:
            comm = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
            await comm.save(out_mp3)
            if os.path.exists(out_mp3) and os.path.getsize(out_mp3) > 200:
                return
        except Exception as e:
            last_err = e
            await asyncio.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"edge-tts failed for line '{text[:30]}': {last_err}")


async def run_generation(args):
    try:
        import edge_tts
    except ImportError:
        print(json.dumps({"ok": False, "error": "edge-tts Python package not installed. Run: .venv/bin/pip install -U edge-tts"}))
        sys.exit(1)

    with open(args.text_file, "r", encoding="utf-8") as f:
        raw_text = f.read().strip()

    cues = split_text_to_cues(raw_text, max_chars=args.max_chars)
    if not cues:
        print(json.dumps({"ok": False, "error": "Input script text is empty."}))
        sys.exit(1)

    pause_map = {
        "short": max(0.12, args.line_pause * 0.6),
        "line": max(0.18, args.line_pause),
        "paragraph": max(0.4, args.para_pause),
        "end": 0.45,
    }

    with tempfile.TemporaryDirectory(prefix="dhamma_tts_") as tmpdir:
        concat_entries = []
        segments = []
        cursor = 0.0

        # Small 0.35s clean lead-in silence
        lead_wav = os.path.join(tmpdir, "lead.wav")
        make_silence_wav(0.35, lead_wav, args.ffmpeg)
        concat_entries.append(lead_wav)
        cursor += 0.35

        # Pre-generate reusable silence clips
        sil_cache = {}
        for k, d in pause_map.items():
            p = os.path.join(tmpdir, f"sil_{k}.wav")
            make_silence_wav(d, p, args.ffmpeg)
            sil_cache[k] = (p, d)

        total = len(cues)
        for idx, cue in enumerate(cues):
            raw_mp3 = os.path.join(tmpdir, f"line_{idx:04d}.mp3")
            clean_wav = os.path.join(tmpdir, f"line_{idx:04d}.wav")
            await synth_line(edge_tts, cue["text"], args.voice, args.rate, args.pitch, raw_mp3)
            dur = trim_and_convert_wav(raw_mp3, clean_wav, args.ffmpeg)
            if dur <= 0.05:
                continue

            start_t = round(cursor, 2)
            end_t = round(cursor + dur, 2)
            segments.append({
                "id": f"tts-{idx + 1}",
                "start": start_t,
                "end": end_t,
                "pali": cue["text"],
                "en": "",
            })
            concat_entries.append(clean_wav)
            cursor += dur

            sil_path, sil_dur = sil_cache[cue["pause_after"]]
            concat_entries.append(sil_path)
            cursor += sil_dur

            # Progress line on stderr for Node parent to stream live %
            pct = int(((idx + 1) / total) * 90)
            sys.stderr.write(f"PROGRESS:{pct}:Synthesized {idx + 1}/{total} lines\n")
            sys.stderr.flush()

        concat_list = os.path.join(tmpdir, "concat.txt")
        with open(concat_list, "w", encoding="utf-8") as cf:
            for p in concat_entries:
                escaped = p.replace("\\", "/").replace("'", "'\\''")
                cf.write(f"file '{escaped}'\n")

        subprocess.run(
            [
                args.ffmpeg, "-y", "-nostdin",
                "-f", "concat", "-safe", "0", "-i", concat_list,
                "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
                "-c:a", "libmp3lame", "-b:a", "192k", "-ar", "44100", "-ac", "2",
                args.out,
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=True,
        )

    final_dur = round(probe_duration_ffmpeg(args.out, args.ffmpeg), 2)
    print(json.dumps({
        "ok": True,
        "engine": "edge-tts",
        "voice": args.voice,
        "duration": final_dur,
        "cues_count": len(segments),
        "segments": segments,
    }, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--text-file", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--voice", default="my-MM-ThihaNeural")
    parser.add_argument("--rate", default="-8%")
    parser.add_argument("--pitch", default="-2Hz")
    parser.add_argument("--max-chars", type=int, default=48)
    parser.add_argument("--line-pause", type=float, default=0.35)
    parser.add_argument("--para-pause", type=float, default=0.80)
    parser.add_argument("--ffmpeg", default="ffmpeg")
    args = parser.parse_args()
    asyncio.run(run_generation(args))


if __name__ == "__main__":
    main()
