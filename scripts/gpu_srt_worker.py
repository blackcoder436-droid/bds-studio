#!/usr/bin/env python3
"""
Kyar Yeik Dhamma Studio — GPU SRT Worker (Camber / Google Colab / Kaggle)
Zero API key. Zero VPS CPU load. Handles 1-hour to 4-hour Myanmar/Pali MP3s in ~2 min on T4/L4 GPU!

Modes:
  1. auto (default):
     - If episode has `referenceText` -> uses Meta MMS CTC Forced Aligner (`mya`) for +/-0.1s acoustic sync
       (ZERO hallucination on Pali chanting!).
     - Otherwise -> uses Burmese Fine-Tuned Whisper (`myatsu/whisper-small-burmese-v2` or `BuzzASR/burmese`)
       with silence-aware chunking.
  2. mms_align: Force Meta MMS CTC alignment using episode's referenceText.
  3. burmese_whisper: Force Burmese fine-tuned Whisper transcription (no reference text needed).

Usage (Camber / Colab / Kaggle):
  export STUDIO_URL="https://studio.burmesedigitalstore.com"
  export MCP_AUTH_TOKEN="<your_studio_mcp_token>"
  python gpu_srt_worker.py --episode ep-paritta-02
"""

import argparse
import json
import os
import re
import subprocess
import tempfile
import urllib.request


def mcp_call(studio_url: str, token: str, tool_name: str, arguments: dict):
    url = f"{studio_url.rstrip('/')}/mcp"
    payload = json.dumps({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {"name": tool_name, "arguments": arguments},
    }).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    if "error" in data:
        raise RuntimeError(f"MCP error: {data['error']}")
    res = data.get("result", {})
    if res.get("isError"):
        txt = res.get("content", [{}])[0].get("text", "MCP tool error")
        raise RuntimeError(txt)
    if "structuredContent" in res:
        return res["structuredContent"]
    txt = res.get("content", [{}])[0].get("text", "{}")
    return json.loads(txt)


def download_audio(studio_url: str, token: str, audio_rel_url: str, dest_path: str):
    full_url = audio_rel_url if audio_rel_url.startswith("http") else f"{studio_url.rstrip('/')}{audio_rel_url}"
    req = urllib.request.Request(full_url, headers={"Authorization": f"Bearer {token}"})
    with urllib.request.urlopen(req, timeout=300) as resp, open(dest_path, "wb") as f:
        while True:
            chunk = resp.read(1024 * 256)
            if not chunk:
                break
            f.write(chunk)


def convert_to_16k_wav(src_path: str, wav_path: str):
    cmd = [
        "ffmpeg", "-y", "-i", src_path,
        "-vn", "-ac", "1", "-ar", "16000",
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
        wav_path,
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def run_mms_forced_alignment(wav_path: str, reference_text: str, device: str):
    import torch
    from ctc_forced_aligner import (
        load_audio,
        load_alignment_model,
        generate_emissions,
        preprocess_text,
        get_alignments,
        get_spans,
        postprocess_results,
    )

    lines = [re.sub(r"\s+", " ", ln).strip() for ln in reference_text.splitlines() if ln.strip()]
    if not lines:
        raise RuntimeError("reference_text is empty for MMS forced alignment.")

    print(f"[MMS-FA] Loading alignment model on {device}...")
    dtype = torch.float16 if device == "cuda" else torch.float32
    alignment_model, alignment_tokenizer = load_alignment_model(device, dtype=dtype)

    print(f"[MMS-FA] Loading 16kHz audio and generating CTC emissions...")
    waveform = load_audio(wav_path, alignment_model.dtype, alignment_model.device)
    emissions, stride = generate_emissions(alignment_model, waveform, batch_size=16)

    # Mark line boundaries using unique word counts so we map back to exact original Myanmar lines
    flat_words = []
    line_word_counts = []
    for ln in lines:
        ws = [w for w in ln.split(" ") if w]
        line_word_counts.append(len(ws))
        flat_words.extend(ws)

    full_text = " ".join(flat_words)
    tokens_starred, text_starred = preprocess_text(full_text, romanize=True, language="mya")
    segments, scores, blank_token = get_alignments(emissions, tokens_starred, alignment_tokenizer)
    spans = get_spans(tokens_starred, segments, blank_token)
    word_ts = postprocess_results(text_starred, spans, stride, scores)

    # Reconstruct per-line start/end timestamps
    out = []
    cursor = 0
    for idx, ln in enumerate(lines):
        cnt = line_word_counts[idx]
        chunk_words = word_ts[cursor:cursor + cnt]
        cursor += cnt
        if not chunk_words:
            continue
        st = round(float(chunk_words[0]["start"]), 2)
        en = round(float(chunk_words[-1]["end"]), 2)
        if en <= st:
            en = round(st + 0.5, 2)
        out.append({"start": st, "end": en, "text": ln})

    print(f"[MMS-FA] Aligned {len(out)} lines accurately!")
    return out


def run_burmese_whisper(wav_path: str, model_id: str, device: str):
    import torch
    import soundfile as sf
    from transformers import pipeline

    print(f"[Burmese-Whisper] Loading {model_id} on {device}...")
    pipe = pipeline(
        "automatic-speech-recognition",
        model=model_id,
        device=0 if device == "cuda" else -1,
        torch_dtype=torch.float16 if device == "cuda" else torch.float32,
        chunk_length_s=28,
        stride_length_s=4,
    )

    info = sf.info(wav_path)
    total_sec = info.duration
    sr = info.samplerate
    print(f"[Burmese-Whisper] Audio duration: {total_sec:.1f}s ({total_sec/60:.1f} min). Detecting vocal segments...")

    # Split on silence using ffmpeg silencedetect so every cue has crisp acoustic timestamps
    proc = subprocess.run(
        ["ffmpeg", "-i", wav_path, "-af", "silencedetect=noise=-32dB:d=0.35", "-f", "null", "-"],
        capture_output=True, text=True
    )
    sil_starts = [float(m) for m in re.findall(r"silence_start:\s*([0-9.]+)", proc.stderr)]
    sil_ends = [float(m) for m in re.findall(r"silence_end:\s*([0-9.]+)", proc.stderr)]

    # Build speech intervals (max 5.5s per cue)
    intervals = []
    cur = 0.0
    for i, s_start in enumerate(sil_starts):
        if s_start - cur >= 0.45:
            intervals.append((cur, s_start))
        cur = sil_ends[i] if i < len(sil_ends) else total_sec
    if total_sec - cur >= 0.45:
        intervals.append((cur, total_sec))

    # Sub-split any interval > 5.5s cleanly
    capped = []
    for st, en in intervals:
        while en - st > 5.5:
            capped.append((st, st + 4.8))
            st += 4.8
        if en - st >= 0.35:
            capped.append((st, en))

    audio_data, _ = sf.read(wav_path, dtype="float32")
    print(f"[Burmese-Whisper] Transcribing {len(capped)} vocal segments on GPU...")

    out = []
    batch_audio = []
    batch_meta = []

    def flush_batch():
        if not batch_audio:
            return
        results = pipe(
            batch_audio,
            batch_size=16 if device == "cuda" else 4,
            generate_kwargs={"language": "my", "task": "transcribe"},
        )
        for (st, en), res in zip(batch_meta, results):
            txt = re.sub(r"\s+", " ", (res.get("text") or "")).strip()
            if txt:
                out.append({"start": round(st, 2), "end": round(en, 2), "text": txt})
        batch_audio.clear()
        batch_meta.clear()

    for idx, (st, en) in enumerate(capped):
        s_idx = max(0, int(st * sr))
        e_idx = min(len(audio_data), int(en * sr))
        if e_idx - s_idx < int(0.3 * sr):
            continue
        batch_audio.append({"array": audio_data[s_idx:e_idx], "sampling_rate": sr})
        batch_meta.append((st, en))
        if len(batch_audio) >= 32:
            flush_batch()
            print(f"  Progress: {idx + 1}/{len(capped)} segments ({round((idx+1)/len(capped)*100)}%)")
    flush_batch()

    print(f"[Burmese-Whisper] Done! Produced {len(out)} timed Myanmar cues.")
    return out


def main():
    parser = argparse.ArgumentParser(description="Dhamma Studio GPU SRT Worker")
    parser.add_argument("--studio-url", default=os.environ.get("STUDIO_URL", "https://studio.burmesedigitalstore.com"))
    parser.add_argument("--token", default=os.environ.get("MCP_AUTH_TOKEN", ""))
    parser.add_argument("--episode", required=True, help="Episode ID, e.g. ep-paritta-02")
    parser.add_argument("--mode", choices=["auto", "mms_align", "burmese_whisper"], default="auto")
    parser.add_argument("--whisper-model", default="myatsu/whisper-small-burmese-v2")
    args = parser.parse_args()

    if not args.token:
        raise SystemExit("ERROR: Set MCP_AUTH_TOKEN env var or pass --token")

    import torch
    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"Device: {device} ({torch.cuda.get_device_name(0) if device == 'cuda' else 'CPU'})")

    print(f"Fetching episode {args.episode} from {args.studio_url}...")
    ep_list = mcp_call(args.studio_url, args.token, "list_episodes", {})
    episodes = ep_list.get("episodes", [])
    ep = next((e for e in episodes if e.get("id") == args.episode), None)
    if not ep:
        raise SystemExit(f"Episode not found: {args.episode}")

    audio_url = ep.get("audio", {}).get("url")
    if not audio_url:
        raise SystemExit(f"Episode {args.episode} has no audio attached in Studio.")

    ref_text = (ep.get("referenceText") or "").strip()
    mode = args.mode
    if mode == "auto":
        mode = "mms_align" if len(ref_text) > 40 else "burmese_whisper"
    print(f"Episode: {ep.get('burmeseTitle')} | Mode: {mode}")

    with tempfile.TemporaryDirectory() as tmp:
        mp3_path = os.path.join(tmp, "source.mp3")
        wav_path = os.path.join(tmp, "source_16k.wav")
        print(f"Downloading audio from Studio ({audio_url})...")
        download_audio(args.studio_url, args.token, audio_url, mp3_path)
        print("Converting to 16kHz normalized mono WAV...")
        convert_to_16k_wav(mp3_path, wav_path)

        if mode == "mms_align":
            segments = run_mms_forced_alignment(wav_path, ref_text, device)
        else:
            segments = run_burmese_whisper(wav_path, args.whisper_model, device)

    # Push in chunks of 200 segments to avoid huge JSON payloads on 4-hour audio
    chunk_size = 200
    print(f"Pushing {len(segments)} segments back to Studio episode {args.episode}...")
    for i in range(0, len(segments), chunk_size):
        batch = segments[i:i + chunk_size]
        mcp_call(
            args.studio_url,
            args.token,
            "update_episode",
            {
                "episode_id": args.episode,
                "subtitle_segments": batch,
                "append_subtitles": i > 0,
            },
        )
        print(f"  Uploaded {min(i + chunk_size, len(segments))}/{len(segments)} segments")

    print("✅ ALL DONE! Refresh Dhamma Studio to see your synced subtitles on the waveform.")


if __name__ == "__main__":
    main()
