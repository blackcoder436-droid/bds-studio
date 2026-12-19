# ကြာရိပ်ဓမ္မ Studio (Kyar Yeik Dhamma Studio)

Modular 4-Step Dhamma Video Production Studio + Streamable HTTP MCP Server for Meta Muse AI (`Settings → Connectors`).

## Features
1. **Module 1 — Animation**: Generate 16:9 Buddhist animations via Gemini AI (Veo 2 / Imagen 3) or upload AI clips (Muse AI / Kling) into a reusable Animation Library.
2. **Module 2 — MP3 & Transcript**: Upload chanting MP3s, auto-transcribe & align via Gemini 2.5 Flash, import `.srt`/`.txt`, or use Spacebar Tap-Sync for 100% exact millisecond timing.
3. **Module 3 — Video Composer**: Fast, low-CPU FFmpeg rendering with HarfBuzz-shaped Burmese Unicode subtitles (`libass`) and 0%-CPU instant multi-round looping (`-stream_loop -c copy`). Clean output (no watermark).
4. **Module 4 — Branding & Thumbnail**: Separate Logo/Watermark applier, 1280×720 HD Burmese Thumbnail Generator (zero broken ligatures), and YouTube Upload Pack.
5. **Streamable HTTP MCP Server (`/mcp`)**: Bearer-authenticated MCP endpoint exposing 8 tools (`studio_status`, `generate_animation`, `upload_audio`, `transcribe_audio`, `compose_video`, `make_thumbnail`, `get_job`, `list_library`).

## Setup on Another Machine

```bash
git clone <YOUR_REPO_URL>
cd Dama
npm install
# If npm skips install scripts for esbuild/ffmpeg-static:
node node_modules/esbuild/install.js
node node_modules/ffmpeg-static/install.js

cp .env.example .env
# Edit .env and set a strong MCP_AUTH_TOKEN (and optional GEMINI_API_KEY)

npm run build
npm start
```

Open **http://localhost:3456** in your browser.

## Connecting to Meta Muse AI (HTTPS Tunnel)

Meta Muse AI runs in the cloud and requires an HTTPS public URL:

```bash
cloudflared tunnel --url http://localhost:3456
```

Use `https://<your-tunnel-id>.trycloudflare.com/mcp` as the MCP endpoint URL in **Muse AI → Settings → Connectors**, and enter your `MCP_AUTH_TOKEN` from `.env` in Muse's secure token vault.
