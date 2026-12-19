import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { generateAssContent, generateSrtContent } from './subtitles.js';
import { transcribeAudioWithGemini, generateVisualWithGemini } from './ai.js';

const PRESET_PROMPTS = {
  'မေတ္တာသုတ်':
    'Cinematic 16:9 seamless looping video of a majestic motionless golden sitting Buddha statue on a lotus pedestal in a serene morning lotus pond. Only the background moves gently: soft pink-gold sunrise clouds drifting slowly, gentle waterfall flowing, soft mist over calm rippling water, zero distortion on Buddha face or hands, no text, no watermark.',
  'ပရိတ်ကြီး':
    'Cinematic 16:9 seamless looping video of a serene motionless golden Buddha statue with a distant illuminated Myanmar golden pagoda at twilight, warm oil lamps flickering softly, slow moving night clouds, tiny floating golden light particles, zero distortion on Buddha statue, no text, no watermark.',
  'ပဋ္ဌာန်း':
    'Cinematic 16:9 seamless looping video of a peaceful motionless golden Buddha statue surrounded by a softly glowing six-color Buddhist aura halo gently radiating outward against a tranquil starry night sky, floating luminous lotus petals, zero distortion on Buddha statue, no text, no watermark.',
  'ဓမ္မစကြာ':
    'Cinematic 16:9 seamless looping video of a serene motionless golden Buddha statue beneath an ancient Bodhi tree in a peaceful misty forest at golden hour, warm sunbeams gently shifting, soft drifting forest mist, zero distortion on Buddha statue, no text, no watermark.',
};

const MCP_TOOLS = [
  {
    name: 'studio_status',
    description:
      'Check Dhamma Studio server health, FFmpeg/FFprobe availability, AI provider readiness, and library counts.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'generate_animation',
    description:
      'Start an async job to generate a serene 16:9 Buddhist animation clip (via Gemini Veo/Imagen) or ingest an animation from a source_url into the Studio library. Returns job_id for polling with get_job.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Scene description prompt for the animation.' },
        preset: {
          type: 'string',
          description: 'Optional preset name (e.g. မေတ္တာသုတ်, ပရိတ်ကြီး, ပဋ္ဌာန်း, ဓမ္မစကြာ).',
        },
        duration_sec: { type: 'number', description: 'Target clip duration in seconds (default 8).' },
        aspect_ratio: { type: 'string', description: 'Aspect ratio (default 16:9).' },
        mode: { type: 'string', enum: ['video', 'image'], description: 'Generate video loop or 16:9 image.' },
        source_url: {
          type: 'string',
          description: 'Optional HTTPS URL of an already-generated animation clip to save directly into Studio library.',
        },
      },
    },
  },
  {
    name: 'upload_audio',
    description:
      'Upload or import a Dhamma chanting MP3/WAV audio file (via base64 or HTTPS URL). Returns audio_id and exact duration_sec.',
    inputSchema: {
      type: 'object',
      properties: {
        file_name: { type: 'string', description: 'Original filename, e.g. metta_sutta.mp3' },
        audio_base64: { type: 'string', description: 'Base64-encoded audio file bytes.' },
        audio_url: { type: 'string', description: 'HTTPS URL to download the audio file from.' },
      },
      required: ['file_name'],
    },
  },
  {
    name: 'transcribe_audio',
    description:
      'Transcribe a Burmese/Pali chanting audio file by audio_id and return accurately time-aligned subtitle segments [{start, end, text, en}]. Never fabricates or guesses timestamps.',
    inputSchema: {
      type: 'object',
      properties: {
        audio_id: { type: 'string', description: 'Audio filename/ID returned by upload_audio or list_library.' },
        hint_text: { type: 'string', description: 'Optional Sutta name or reference context.' },
      },
      required: ['audio_id'],
    },
  },
  {
    name: 'compose_video',
    description:
      'Compose a clean Dhamma video (NO watermark/logo) combining animation_id + audio_id + bottom-center HarfBuzz-shaped Burmese subtitle_segments. Supports multi-round 0%-CPU looping. Returns job_id.',
    inputSchema: {
      type: 'object',
      properties: {
        animation_id: { type: 'string', description: 'Animation video/image ID from generate_animation or list_library.' },
        audio_id: { type: 'string', description: 'Audio ID from upload_audio or list_library.' },
        subtitle_segments: {
          type: 'array',
          description: 'Array of {start, end, text (or pali), en?} subtitle segments.',
          items: {
            type: 'object',
            properties: {
              start: { type: 'number' },
              end: { type: 'number' },
              text: { type: 'string' },
              pali: { type: 'string' },
              en: { type: 'string' },
            },
            required: ['start', 'end'],
          },
        },
        title_text: { type: 'string', description: 'Optional slug/title for output filename.' },
        rounds: { type: 'number', description: 'Number of chanting rounds (default 1; e.g. 9 for 9 rounds).' },
        style_preset: {
          type: 'string',
          enum: ['golden-glow', 'sacred-box', 'clean-classic'],
          description: 'Subtitle visual style (default golden-glow).',
        },
        resolution: { type: 'string', enum: ['1080p', '720p'], description: 'Output resolution (default 1080p).' },
      },
      required: ['animation_id', 'audio_id'],
    },
  },
  {
    name: 'make_thumbnail',
    description:
      'Generate a crisp 1280x720 HD YouTube thumbnail PNG using HarfBuzz Burmese typography (large Burmese title, 1 small English subtitle line, never covering the Buddha face). Returns job_id and result_url.',
    inputSchema: {
      type: 'object',
      properties: {
        scene_image_id: { type: 'string', description: 'Image or animation video ID to use as background.' },
        burmese_title: { type: 'string', description: 'Main large Burmese title (e.g. မေတ္တာသုတ်).' },
        english_subtitle: { type: 'string', description: 'Small single-line English subtitle (e.g. Metta Sutta).' },
        sayadaw_name: { type: 'string', description: 'Sayadaw title/name.' },
        badge_text: { type: 'string', description: 'Optional short badge (e.g. ၉ ခေါက်).' },
        align_side: { type: 'string', enum: ['left', 'right'], description: 'Side for text (default left).' },
      },
      required: ['burmese_title'],
    },
  },
  {
    name: 'get_job',
    description:
      'Check status and progress of an async job (queued/running/done/error), including HTTPS result_url, file_size_bytes, duration_sec, and resolution.',
    inputSchema: {
      type: 'object',
      properties: {
        job_id: { type: 'string', description: 'Job ID returned by generate_animation, compose_video, or make_thumbnail.' },
      },
      required: ['job_id'],
    },
  },
  {
    name: 'list_library',
    description: 'List all stored animations, audio files, rendered videos, and thumbnails with IDs and HTTPS URLs.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
];

function timingSafeMatch(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getPublicBaseUrl(req) {
  const envUrl = (process.env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3456').split(',')[0].trim();
  return `${proto}://${host}`;
}

function escapeAss(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\r?\n/g, '\\N');
}

function generateThumbnailAss({ burmeseTitle, sayadawName, englishSubtitle, badgeText, alignSide = 'left' }) {
  // Alignment: 1=bottom-left, 3=bottom-right, 4=mid-left, 6=mid-right, 7=top-left, 9=top-right
  const isRight = alignSide === 'right';
  const align = isRight ? 6 : 4;
  const marginL = isRight ? 460 : 72;
  const marginR = isRight ? 72 : 460;

  const lines = [];
  if (badgeText) {
    lines.push(
      `Dialogue: 0,0:00:00.00,0:00:05.00,Badge,,0,0,0,,{\\an${isRight ? 9 : 7}\\pos(${isRight ? 1208 : 72},90)}${escapeAss(badgeText)}`
    );
  }
  lines.push(
    `Dialogue: 0,0:00:00.00,0:00:05.00,Title,,0,0,0,,{\\an${isRight ? 9 : 7}\\pos(${isRight ? 1208 : 72},185)}${escapeAss(burmeseTitle)}`
  );
  if (sayadawName) {
    lines.push(
      `Dialogue: 0,0:00:00.00,0:00:05.00,Sayadaw,,0,0,0,,{\\an${isRight ? 9 : 7}\\pos(${isRight ? 1208 : 72},330)}${escapeAss(sayadawName)}`
    );
  }
  if (englishSubtitle) {
    lines.push(
      `Dialogue: 0,0:00:00.00,0:00:05.00,English,,0,0,0,,{\\an${isRight ? 9 : 7}\\pos(${isRight ? 1208 : 72},410)}${escapeAss(englishSubtitle)}`
    );
  }
  lines.push(
    `Dialogue: 0,0:00:00.00,0:00:05.00,Channel,,0,0,0,,{\\an${isRight ? 3 : 1}\\pos(${isRight ? 1208 : 72},655)}ကြာရိပ်ဓမ္မ တရားတော်များ`
  );

  return `\uFEFF[Script Info]
ScriptType: v4.00+
PlayResX: 1280
PlayResY: 720
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Badge,Myanmar Text,32,&H00A8E8FF,&H00FFFFFF,&H0012243A,&H9008080C,1,0,0,0,100,100,0,0,3,10,0,${align},${marginL},${marginR},40,1
Style: Title,Myanmar Text,96,&H006BC2F5,&H00FFFFFF,&H00080C18,&H80000000,1,0,0,0,100,100,0,0,1,4.5,3,${align},${marginL},${marginR},40,1
Style: Sayadaw,Myanmar Text,38,&H00F0F5FA,&H00FFFFFF,&H000A0A10,&H80000000,1,0,0,0,100,100,0,0,1,2.5,2,${align},${marginL},${marginR},40,1
Style: English,Segoe UI,30,&H00B2C7D6,&H00FFFFFF,&H000A0A10,&H80000000,0,0,0,0,100,100,0,0,1,2,2,${align},${marginL},${marginR},40,1
Style: Channel,Myanmar Text,26,&H006BC2F5,&H00FFFFFF,&H0008080C,&H80000000,1,0,0,0,100,100,0,0,1,2,1,${align},${marginL},${marginR},40,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${lines.join('\n')}
`;
}

export function attachMcpEndpoint(app, deps) {
  const {
    UPLOADS_DIR,
    OUTPUTS_DIR,
    jobs,
    probeDuration,
    probeVideoInfo,
    runFfmpeg,
    escapeFfmpegFilterPath,
    getGeminiKey,
    getMcpToken,
  } = deps;

  function verifyAuth(req, res) {
    const expected = getMcpToken();
    if (!expected) {
      res.status(503).json({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'MCP_AUTH_TOKEN is not configured in .env on the server.' },
      });
      return false;
    }
    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const provided = match ? match[1].trim() : '';
    if (!timingSafeMatch(provided, expected)) {
      res.status(401).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Unauthorized: missing or invalid Bearer token.' },
      });
      return false;
    }
    return true;
  }

  function formatJobResponse(job, baseUrl) {
    const toAbs = (relUrl) => (relUrl ? `${baseUrl}${relUrl}` : null);
    const primaryRel =
      job.outputs?.multiVideoUrl ||
      job.outputs?.singleVideoUrl ||
      job.outputs?.thumbnailUrl ||
      job.outputs?.animationUrl ||
      null;

    return {
      job_id: job.id,
      status: job.status === 'processing' ? 'running' : job.status,
      progress: job.progress ?? 0,
      stage: job.stage || '',
      result_url: toAbs(primaryRel),
      file_size_bytes: job.meta?.fileSizeBytes ?? null,
      duration_sec: job.meta?.durationSec ?? null,
      resolution: job.meta?.resolution ?? null,
      extra_outputs: {
        single_video_url: toAbs(job.outputs?.singleVideoUrl),
        multi_video_url: toAbs(job.outputs?.multiVideoUrl),
        en_srt_url: toAbs(job.outputs?.enSrtUrl),
        my_srt_url: toAbs(job.outputs?.mySrtUrl),
        animation_id: job.outputs?.animationId || null,
      },
      error: job.error || null,
    };
  }

  async function executeTool(name, args = {}, baseUrl) {
    switch (name) {
      case 'studio_status': {
        const uploads = fs.readdirSync(UPLOADS_DIR);
        const animations = uploads.filter((f) => /\.(mp4|mov|webm|mkv|png|jpg|jpeg|webp)$/i.test(f));
        const audios = uploads.filter((f) => /\.(mp3|wav|m4a|ogg|aac)$/i.test(f));
        return {
          ok: true,
          studio: 'Kyar Yeik Dhamma Studio',
          public_base_url: baseUrl,
          modules: {
            animation_library: true,
            ffmpeg_composer: true,
            harfbuzz_burmese_subtitles: true,
            thumbnail_generator: true,
            gemini_ai_configured: Boolean(getGeminiKey()),
          },
          counts: {
            animations: animations.length,
            audios: audios.length,
            active_jobs: jobs.size,
          },
        };
      }

      case 'list_library': {
        const uploads = fs.readdirSync(UPLOADS_DIR);
        const animations = [];
        const audios = [];
        for (const f of uploads) {
          const full = path.join(UPLOADS_DIR, f);
          const stat = fs.statSync(full);
          if (/\.(mp4|mov|webm|mkv|png|jpg|jpeg|webp)$/i.test(f)) {
            animations.push({
              id: f,
              type: /\.(mp4|mov|webm|mkv)$/i.test(f) ? 'video' : 'image',
              file_size_bytes: stat.size,
              download_url: `${baseUrl}/uploads/${f}`,
            });
          } else if (/\.(mp3|wav|m4a|ogg|aac)$/i.test(f)) {
            audios.push({
              id: f,
              file_size_bytes: stat.size,
              download_url: `${baseUrl}/uploads/${f}`,
            });
          }
        }

        const videos = [];
        const thumbnails = [];
        const jobFolders = fs.readdirSync(OUTPUTS_DIR);
        for (const dir of jobFolders) {
          const dirPath = path.join(OUTPUTS_DIR, dir);
          if (!fs.statSync(dirPath).isDirectory()) continue;
          for (const f of fs.readdirSync(dirPath)) {
            const full = path.join(dirPath, f);
            const stat = fs.statSync(full);
            if (/\.mp4$/i.test(f)) {
              videos.push({
                id: `${dir}/${f}`,
                file_size_bytes: stat.size,
                download_url: `${baseUrl}/outputs/${dir}/${f}`,
              });
            } else if (/thumb.*\.png$/i.test(f)) {
              thumbnails.push({
                id: `${dir}/${f}`,
                file_size_bytes: stat.size,
                download_url: `${baseUrl}/outputs/${dir}/${f}`,
              });
            }
          }
        }
        return { animations, audios, videos, thumbnails };
      }

      case 'upload_audio': {
        const { file_name, audio_base64, audio_url } = args;
        if (!file_name) throw new Error('file_name is required.');
        if (!audio_base64 && !audio_url) {
          throw new Error('Provide either audio_base64 or audio_url.');
        }

        const ext = path.extname(file_name) || '.mp3';
        const safeId = `audio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${ext}`;
        const destPath = path.join(UPLOADS_DIR, safeId);

        if (audio_base64) {
          const cleaned = audio_base64.replace(/^data:audio\/[^;]+;base64,/, '');
          fs.writeFileSync(destPath, Buffer.from(cleaned, 'base64'));
        } else {
          const resp = await fetch(audio_url);
          if (!resp.ok) throw new Error(`Failed to download audio_url (HTTP ${resp.status})`);
          fs.writeFileSync(destPath, Buffer.from(await resp.arrayBuffer()));
        }

        const duration_sec = await probeDuration(destPath);
        const stat = fs.statSync(destPath);
        return {
          audio_id: safeId,
          duration_sec: Number(duration_sec.toFixed(2)),
          file_size_bytes: stat.size,
          download_url: `${baseUrl}/uploads/${safeId}`,
        };
      }

      case 'transcribe_audio': {
        const { audio_id, hint_text = '' } = args;
        if (!audio_id) throw new Error('audio_id is required.');
        const audioPath = path.join(UPLOADS_DIR, path.basename(audio_id));
        if (!fs.existsSync(audioPath)) throw new Error(`Audio not found: ${audio_id}`);

        const apiKey = getGeminiKey();
        if (!apiKey) {
          throw new Error(
            'No transcription model configured (GEMINI_API_KEY is empty). We never guess timestamps — please configure GEMINI_API_KEY in .env or sync timestamps in the Studio Web UI.'
          );
        }
        const subs = await transcribeAudioWithGemini(audioPath, apiKey, hint_text);
        return {
          audio_id,
          segments: subs.map((s) => ({
            start: s.start,
            end: s.end,
            text: s.pali,
            en: s.en,
          })),
        };
      }

      case 'generate_animation': {
        const { prompt, preset, mode = 'video', source_url } = args;
        const finalPrompt =
          (prompt && prompt.trim()) ||
          (preset && PRESET_PROMPTS[preset]) ||
          PRESET_PROMPTS['မေတ္တာသုတ်'];

        const jobId = `anim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const jobState = {
          id: jobId,
          status: 'queued',
          stage: 'Queued animation job...',
          progress: 5,
          outputs: {},
          meta: {},
          error: null,
        };
        jobs.set(jobId, jobState);

        (async () => {
          try {
            jobState.status = 'running';
            if (source_url) {
              jobState.stage = 'Downloading animation clip into Studio library...';
              jobState.progress = 35;
              const resp = await fetch(source_url);
              if (!resp.ok) throw new Error(`Failed to fetch source_url (HTTP ${resp.status})`);
              const ct = resp.headers.get('content-type') || '';
              const ext = ct.includes('png') ? '.png' : ct.includes('jpeg') ? '.jpg' : '.mp4';
              const filename = `muse-${Date.now()}${ext}`;
              const dest = path.join(UPLOADS_DIR, filename);
              fs.writeFileSync(dest, Buffer.from(await resp.arrayBuffer()));
              const stat = fs.statSync(dest);
              const vinfo = await probeVideoInfo(dest);
              jobState.outputs.animationUrl = `/uploads/${filename}`;
              jobState.outputs.animationId = filename;
              jobState.meta = {
                fileSizeBytes: stat.size,
                durationSec: vinfo.durationSec,
                resolution: vinfo.resolution,
              };
            } else {
              const apiKey = getGeminiKey();
              if (!apiKey) {
                throw new Error(
                  'GEMINI_API_KEY is not set in .env. Either set GEMINI_API_KEY or pass source_url with a Muse-generated animation clip URL to save it into the Studio.'
                );
              }
              jobState.stage = `Generating ${mode} via Gemini AI...`;
              jobState.progress = 25;
              const res = await generateVisualWithGemini({
                prompt: finalPrompt,
                mode,
                apiKey,
                outDir: UPLOADS_DIR,
              });
              const dest = path.join(UPLOADS_DIR, res.filename);
              const stat = fs.statSync(dest);
              const vinfo = await probeVideoInfo(dest);
              jobState.outputs.animationUrl = `/uploads/${res.filename}`;
              jobState.outputs.animationId = res.filename;
              jobState.meta = {
                fileSizeBytes: stat.size,
                durationSec: vinfo.durationSec,
                resolution: vinfo.resolution,
              };
            }
            jobState.status = 'done';
            jobState.stage = 'Animation ready!';
            jobState.progress = 100;
          } catch (err) {
            jobState.status = 'error';
            jobState.error = err.message || String(err);
            jobState.stage = 'Failed';
          }
        })();

        return { job_id: jobId, status: 'queued' };
      }

      case 'compose_video': {
        const {
          animation_id,
          audio_id,
          subtitle_segments = [],
          title_text = 'dhamma',
          rounds = 1,
          style_preset = 'golden-glow',
          resolution = '1080p',
        } = args;

        if (!animation_id || !audio_id) {
          throw new Error('animation_id and audio_id are required.');
        }

        const mediaPath = path.join(UPLOADS_DIR, path.basename(animation_id));
        const audioPath = path.join(UPLOADS_DIR, path.basename(audio_id));
        if (!fs.existsSync(mediaPath)) throw new Error(`Animation not found: ${animation_id}`);
        if (!fs.existsSync(audioPath)) throw new Error(`Audio not found: ${audio_id}`);

        const isVideo = /\.(mp4|mov|webm|mkv)$/i.test(animation_id);
        const normalizedSubs = (subtitle_segments || []).map((s) => ({
          start: Number(s.start || 0),
          end: Number(s.end || 0),
          pali: String(s.text ?? s.pali ?? '').trim(),
          en: String(s.en || '').trim(),
        }));

        const jobId = `comp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const jobDir = path.join(OUTPUTS_DIR, jobId);
        fs.mkdirSync(jobDir, { recursive: true });

        const jobState = {
          id: jobId,
          status: 'queued',
          stage: 'Queued video composition...',
          progress: 5,
          outputs: {},
          meta: {},
          error: null,
        };
        jobs.set(jobId, jobState);

        (async () => {
          try {
            jobState.status = 'running';
            const duration = (await probeDuration(audioPath)) || 120;
            const is720 = resolution === '720p';
            const width = is720 ? 1280 : 1920;
            const height = is720 ? 720 : 1080;

            const assPath = path.join(jobDir, 'subtitles_my.ass');
            fs.writeFileSync(
              assPath,
              generateAssContent(normalizedSubs, {
                width,
                height,
                fontName: 'Myanmar Text',
                fontSize: is720 ? 38 : 54,
                marginV: is720 ? 48 : 72,
                stylePreset: style_preset,
              }),
              'utf8'
            );

            const safeSlug = String(title_text).replace(/[^a-zA-Z0-9-_]/g, '_') || 'dhamma';
            const totalRounds = Math.max(1, Math.min(30, Number(rounds) || 1));

            const enSrtPath = path.join(jobDir, `${safeSlug}_en.srt`);
            const mySrtPath = path.join(jobDir, `${safeSlug}_my.srt`);
            fs.writeFileSync(enSrtPath, generateSrtContent(normalizedSubs, 'en', totalRounds, duration), 'utf8');
            fs.writeFileSync(mySrtPath, generateSrtContent(normalizedSubs, 'pali', totalRounds, duration), 'utf8');

            const singleOutPath = path.join(jobDir, `${safeSlug}_1round.mp4`);
            const filterSteps = [
              `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`,
            ];
            if (normalizedSubs.some((s) => s.pali && s.end > s.start)) {
              filterSteps.push(
                `drawbox=x=0:y=${Math.round(height * 0.8)}:w=${width}:h=${Math.round(height * 0.2)}:color=black@0.35:t=fill`
              );
              filterSteps.push(`ass='${escapeFfmpegFilterPath(assPath)}'`);
            }

            const ffArgs = ['-y'];
            if (isVideo) ffArgs.push('-stream_loop', '-1', '-i', mediaPath);
            else ffArgs.push('-loop', '1', '-framerate', '24', '-i', mediaPath);

            ffArgs.push(
              '-i',
              audioPath,
              '-vf',
              filterSteps.join(','),
              '-map',
              '0:v:0',
              '-map',
              '1:a:0',
              '-c:v',
              'libx264',
              '-preset',
              'veryfast',
              '-crf',
              '20',
              '-pix_fmt',
              'yuv420p',
              '-c:a',
              'aac',
              '-b:a',
              '192k',
              '-shortest',
              '-movflags',
              '+faststart',
              singleOutPath
            );

            jobState.stage = 'Rendering clean video (no watermark) with Burmese subtitles...';
            await runFfmpeg(
              ffArgs,
              (pct) => {
                jobState.progress = totalRounds > 1 ? Math.round(pct * 0.9) : pct;
              },
              duration
            );

            jobState.outputs.singleVideoUrl = `/outputs/${jobId}/${path.basename(singleOutPath)}`;
            jobState.outputs.enSrtUrl = `/outputs/${jobId}/${path.basename(enSrtPath)}`;
            jobState.outputs.mySrtUrl = `/outputs/${jobId}/${path.basename(mySrtPath)}`;

            let finalPath = singleOutPath;
            if (totalRounds > 1) {
              jobState.stage = `Instant-looping ${totalRounds} rounds...`;
              jobState.progress = 94;
              const multiOutPath = path.join(jobDir, `${safeSlug}_${totalRounds}rounds.mp4`);
              await runFfmpeg([
                '-y',
                '-stream_loop',
                String(totalRounds - 1),
                '-i',
                singleOutPath,
                '-c',
                'copy',
                '-movflags',
                '+faststart',
                multiOutPath,
              ]);
              jobState.outputs.multiVideoUrl = `/outputs/${jobId}/${path.basename(multiOutPath)}`;
              finalPath = multiOutPath;
            }

            const stat = fs.statSync(finalPath);
            const vinfo = await probeVideoInfo(finalPath);
            jobState.meta = {
              fileSizeBytes: stat.size,
              durationSec: vinfo.durationSec,
              resolution: vinfo.resolution || `${width}x${height}`,
            };
            jobState.status = 'done';
            jobState.stage = 'Clean video complete!';
            jobState.progress = 100;
          } catch (err) {
            jobState.status = 'error';
            jobState.error = err.message || String(err);
            jobState.stage = 'Failed';
          }
        })();

        return { job_id: jobId, status: 'queued' };
      }

      case 'make_thumbnail': {
        const {
          scene_image_id,
          burmese_title,
          english_subtitle = '',
          sayadaw_name = '',
          badge_text = '',
          align_side = 'left',
        } = args;

        if (!burmese_title) throw new Error('burmese_title is required.');

        const jobId = `thumb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const jobDir = path.join(OUTPUTS_DIR, jobId);
        fs.mkdirSync(jobDir, { recursive: true });

        const assPath = path.join(jobDir, 'thumb.ass');
        fs.writeFileSync(
          assPath,
          generateThumbnailAss({
            burmeseTitle: burmese_title,
            sayadawName: sayadaw_name,
            englishSubtitle: english_subtitle,
            badgeText: badge_text,
            alignSide: align_side,
          }),
          'utf8'
        );

        const outPath = path.join(jobDir, 'thumbnail_1280x720.png');
        const mediaPath = scene_image_id
          ? path.join(UPLOADS_DIR, path.basename(scene_image_id))
          : null;
        const hasMedia = mediaPath && fs.existsSync(mediaPath);
        const isVideo = hasMedia && /\.(mp4|mov|webm|mkv)$/i.test(mediaPath);

        const scrimX = align_side === 'right' ? 560 : 0;
        const vf = [
          'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1',
          `drawbox=x=${scrimX}:y=0:w=720:h=720:color=black@0.52:t=fill`,
          `ass='${escapeFfmpegFilterPath(assPath)}'`,
        ].join(',');

        const ffArgs = ['-y'];
        if (hasMedia) {
          if (isVideo) ffArgs.push('-ss', '00:00:01');
          ffArgs.push('-i', mediaPath);
        } else {
          ffArgs.push('-f', 'lavfi', '-i', 'color=c=#1e140e:s=1280x720:d=1');
        }
        ffArgs.push('-frames:v', '1', '-vf', vf, outPath);

        await runFfmpeg(ffArgs);

        const stat = fs.statSync(outPath);
        const relUrl = `/outputs/${jobId}/thumbnail_1280x720.png`;
        const jobState = {
          id: jobId,
          status: 'done',
          stage: 'Thumbnail generated!',
          progress: 100,
          outputs: { thumbnailUrl: relUrl },
          meta: { fileSizeBytes: stat.size, durationSec: 0, resolution: '1280x720' },
          error: null,
        };
        jobs.set(jobId, jobState);

        return formatJobResponse(jobState, baseUrl);
      }

      case 'get_job': {
        const { job_id } = args;
        if (!job_id) throw new Error('job_id is required.');
        const job = jobs.get(job_id);
        if (!job) throw new Error(`Job not found: ${job_id}`);
        return formatJobResponse(job, baseUrl);
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  }

  // Streamable HTTP MCP Endpoint: POST /mcp
  app.post('/mcp', async (req, res) => {
    if (!verifyAuth(req, res)) return;

    const msg = req.body;
    if (!msg || typeof msg !== 'object') {
      return res.status(400).json({
        jsonrpc: '2.0',
        error: { code: -32700, message: 'Invalid JSON-RPC payload' },
      });
    }

    const { id, method, params } = msg;
    const baseUrl = getPublicBaseUrl(req);

    // JSON-RPC Notification (no id) -> 202 Accepted
    if (id === undefined || id === null) {
      return res.status(202).end();
    }

    try {
      if (method === 'initialize') {
        return res.json({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2025-03-26',
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'kyar-yeik-dhamma-studio-mcp', version: '1.0.0' },
          },
        });
      }

      if (method === 'ping') {
        return res.json({ jsonrpc: '2.0', id, result: {} });
      }

      if (method === 'tools/list') {
        return res.json({
          jsonrpc: '2.0',
          id,
          result: { tools: MCP_TOOLS },
        });
      }

      if (method === 'tools/call') {
        const toolName = params?.name;
        const toolArgs = params?.arguments || {};
        const output = await executeTool(toolName, toolArgs, baseUrl);
        return res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
            structuredContent: output,
            isError: false,
          },
        });
      }

      return res.json({
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
    } catch (err) {
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ error: err.message || String(err) }) }],
          isError: true,
        },
      });
    }
  });

  app.get('/mcp', (req, res) => {
    if (!verifyAuth(req, res)) return;
    res.status(405).json({ error: 'Use POST /mcp for Streamable HTTP MCP requests.' });
  });
}
