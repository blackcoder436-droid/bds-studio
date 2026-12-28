import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { spawn, execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import ffmpegPath from 'ffmpeg-static';
import { generateAssContent, generateSrtContent, getDefaultMyanmarFont } from './subtitles.js';
import { auditForeignCharsInSegments } from './subAudit.js';
import { proofreadPaliDictionary, formatProofreadReportText } from './paliDict.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WHISPER_SCRIPT = path.join(__dirname, 'whisper_align.py');
const WHISPER_CACHE_DIR = path.resolve(__dirname, '..', 'data', 'whisper-cache');

let cachedWhisperStatus = null;

export function getPythonBin() {
  if (process.env.PYTHON_BIN) return process.env.PYTHON_BIN;
  return process.platform === 'win32' ? 'python' : 'python3';
}

export function checkWhisperAvailable(force = false) {
  if (cachedWhisperStatus !== null && !force) return cachedWhisperStatus;
  try {
    execFileSync(getPythonBin(), ['-c', 'import faster_whisper'], {
      stdio: 'ignore',
      timeout: 8000,
    });
    cachedWhisperStatus = true;
  } catch {
    cachedWhisperStatus = false;
  }
  return cachedWhisperStatus;
}

export function runWhisperAlignForApi({ audioPath, referenceText, maxChars = 48, chantEndSec = 0, tempDir }) {
  return runWhisperAlign({ audioPath, referenceText, maxChars, chantEndSec, tempDir });
}

function runWhisperAlign({ audioPath, referenceText, maxChars = 48, chantEndSec = 0, tempDir }) {
  return new Promise((resolve, reject) => {
    const py = getPythonBin();
    const args = [
      WHISPER_SCRIPT,
      '--audio',
      audioPath,
      '--ffmpeg',
      ffmpegPath || 'ffmpeg',
      '--model',
      process.env.WHISPER_MODEL || 'medium',
      '--cache-dir',
      WHISPER_CACHE_DIR,
      '--max-chars',
      String(maxChars),
    ];
    if (Number(chantEndSec) > 0) {
      args.push('--chant-end-sec', String(Number(chantEndSec)));
    }

    let refFilePath = '';
    if (referenceText && String(referenceText).trim()) {
      refFilePath = path.join(tempDir, `ref-${Date.now()}.txt`);
      fs.writeFileSync(refFilePath, String(referenceText).trim(), 'utf8');
      args.push('--reference-file', refFilePath);
    }

    const proc = spawn(py, args, {
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d) => (stdout += d.toString('utf8')));
    proc.stderr.on('data', (d) => (stderr += d.toString('utf8')));
    proc.on('close', (code) => {
      if (refFilePath && fs.existsSync(refFilePath)) {
        try {
          fs.unlinkSync(refFilePath);
        } catch {}
      }
      if (code !== 0) {
        return reject(new Error(stderr.trim() || `whisper_align.py exited with code ${code}`));
      }
      try {
        resolve(JSON.parse(stdout.trim()));
      } catch (e) {
        reject(new Error(`Invalid JSON from whisper_align.py: ${stdout.slice(0, 300)}`));
      }
    });
    proc.on('error', (err) => reject(err));
  });
}

const MCP_TOOLS = [
  {
    name: 'studio_status',
    description:
      'Check Dhamma Studio V2 server status, FFmpeg/FFprobe readiness, local Whisper availability, and library counts.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'upload_animation',
    description:
      'Upload an AI-generated animation MP4 directly via base64 (up to 50MB+) into the persistent Studio library. Returns animation_id, duration_sec, resolution, file_size_bytes, and download_url.',
    inputSchema: {
      type: 'object',
      properties: {
        file_name: { type: 'string', description: 'Filename, e.g. metta_loop.mp4' },
        video_base64: { type: 'string', description: 'Base64-encoded MP4 video bytes.' },
        preset: { type: 'string', description: 'Optional Sutta preset tag (e.g. မေတ္တာသုတ်).' },
        title: { type: 'string', description: 'Optional human-readable title.' },
      },
      required: ['file_name', 'video_base64'],
    },
  },
  {
    name: 'upload_image',
    description:
      'Upload a scene or thumbnail background image (PNG/JPG/WEBP) via base64 into the persistent Studio library. Returns image_id, width, height, and download_url.',
    inputSchema: {
      type: 'object',
      properties: {
        file_name: { type: 'string', description: 'Filename, e.g. buddha_scene.png' },
        image_base64: { type: 'string', description: 'Base64-encoded image bytes.' },
      },
      required: ['file_name', 'image_base64'],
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
      'Start an async V6 phrase-pause (-32dB, 0.18s) + Myanmar syllable-ratio sequential alignment job (zero API key). Stops automatically at chant end (never spreads into closing announcements) and enforces strict <=6s segment / <=3s gap validation. Poll get_job for segments [{start, end, text}].',
    inputSchema: {
      type: 'object',
      properties: {
        audio_id: { type: 'string', description: 'Audio ID returned by upload_audio or list_library.' },
        reference_text: {
          type: 'string',
          description: 'Verified Sutta Pali/Burmese text (including intro/nidan lines actually chanted in the audio).',
        },
        max_chars: { type: 'number', description: 'Max characters per subtitle line (default 48).' },
        chant_end_sec: { type: 'number', description: 'Optional hard cutoff timestamp in seconds where chanting ends.' },
      },
      required: ['audio_id', 'reference_text'],
    },
  },
  {
    name: 'compose_video',
    description:
      'Compose a broadcast-quality 1080p (~5Mbps) or 720p (~2.5Mbps) Dhamma MP4 (NO watermark/logo, seamless 0.5s crossfade animation loop, 1s fade-in, 1.5s fade-out, -16 LUFS audio normalization, HarfBuzz subtitles, multi-round repeat). Enforces HARD foreign_chars=0 gate (fails if Thai/Devanagari/Latin remains in Pali subtitles) and runs a 5-point frame-check contact sheet gate (10s, 25%, 50%, 75%, end-10s) before marking done. Output label always matches actual resolution. Returns job_id.',
    inputSchema: {
      type: 'object',
      properties: {
        animation_id: { type: 'string', description: 'Animation ID from upload_animation or list_library.' },
        audio_id: { type: 'string', description: 'Audio ID from upload_audio or list_library.' },
        episode_id: { type: 'string', description: 'Optional episode_id to attach final export video & 5-point frame-check contact sheet to.' },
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
          enum: ['sacred-box', 'golden-glow', 'clean-classic'],
          description: 'Subtitle style (default sacred-box: crisp white text on dark semi-transparent box).',
        },
        resolution: { type: 'string', enum: ['1080p', '720p'], description: 'Output resolution: 1080p (~5Mbps) or 720p (~2.5Mbps). Default 1080p.' },
        video_bitrate: { type: 'string', description: 'Optional maxrate cap override (e.g. "2500k" for 720p, "5000k" for 1080p).' },
      },
      required: ['animation_id', 'audio_id'],
    },
  },
  {
    name: 'export_srt',
    description:
      'Export an episode\'s current subtitles as a clean .srt file (with optional multi-round repeat), plus live foreign_chars count, overlap count, and Pali dictionary human proofread checklist URL.',
    inputSchema: {
      type: 'object',
      properties: {
        episode_id: { type: 'string', description: 'Episode ID to export SRT from.' },
        lang: { type: 'string', enum: ['my', 'en'], description: 'Subtitle track language: my (Pali/Myanmar, default) or en.' },
        rounds: { type: 'number', description: 'Optional number of chanting rounds to repeat SRT for (default 1).' },
        include_proofread_list: { type: 'boolean', description: 'Also generate exportable human proofread checklist .txt (default true).' },
      },
      required: ['episode_id'],
    },
  },
  {
    name: 'make_thumbnail',
    description:
      'Generate a crisp 1280x720 PNG thumbnail with HUGE phone-readable HarfBuzz Burmese typography (110px-145px auto-fit) + smooth gradient (no hard edge) + small English subtitle, avoiding Buddha face. If scene_image_id is an animation video, extracts a clean frame automatically.',
    inputSchema: {
      type: 'object',
      properties: {
        scene_image_id: { type: 'string', description: 'Image ID (from upload_image) or animation video ID (from upload_animation).' },
        burmese_title: { type: 'string', description: 'Main HUGE Burmese title (3-5 words max, e.g. မေတ္တာသုတ်).' },
        english_subtitle: { type: 'string', description: 'Small single-line English subtitle (e.g. METTA SUTTA).' },
        sayadaw_name: { type: 'string', description: 'Optional Sayadaw name.' },
        align_side: { type: 'string', enum: ['left', 'right'], description: 'Side for text to avoid Buddha face (default left).' },
        font_size: { type: 'number', description: 'Optional override font size (default auto-fit 110-145px).' },
        text_color: { type: 'string', enum: ['gold', 'white'], description: 'Primary title color (default gold).' },
        frame_sec: { type: 'number', description: 'Timestamp in seconds if extracting frame from video (default 1).' },
      },
      required: ['burmese_title'],
    },
  },
  {
    name: 'download_result',
    description:
      'Retrieve a rendered MP4, thumbnail PNG, or SRT file by job_id (or relative path) as a direct attachment URL or base64 payload.',
    inputSchema: {
      type: 'object',
      properties: {
        job_id: { type: 'string', description: 'Job ID returned by compose_video or make_thumbnail.' },
        artifact: {
          type: 'string',
          enum: ['primary', 'en_srt', 'my_srt'],
          description: 'Which output file to retrieve (default primary).',
        },
        format: {
          type: 'string',
          enum: ['signed_url', 'base64'],
          description: 'Return direct download URL (default) or base64 bytes (for files <= 35MB).',
        },
      },
      required: ['job_id'],
    },
  },
  {
    name: 'generate_animation',
    description:
      'Ingest an animation clip from a public HTTPS source_url into the Studio library (for direct upload without public URL, prefer upload_animation). Returns job_id.',
    inputSchema: {
      type: 'object',
      properties: {
        source_url: { type: 'string', description: 'HTTPS URL of an animation MP4/image to save into Studio library.' },
        preset: { type: 'string' },
        title: { type: 'string' },
      },
      required: ['source_url'],
    },
  },
  {
    name: 'get_job',
    description:
      'Check status and progress of an async job (queued/running/done/error), including HTTPS result_url, file_size_bytes, duration_sec, and resolution.',
    inputSchema: {
      type: 'object',
      properties: {
        job_id: { type: 'string', description: 'Job ID returned by compose_video, make_thumbnail, or generate_animation.' },
      },
      required: ['job_id'],
    },
  },
  {
    name: 'list_library',
    description: 'List all stored animations, images, audio files, rendered videos, and thumbnails with IDs and HTTPS URLs.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'list_projects',
    description: 'List all Studio video editing projects (id, name, width, height, fps, track clip counts).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'create_project',
    description: 'Create a new CapCut-style video editing project with custom canvas dimensions (e.g. 1920x1080, 1080x1920, 1080x1080) and FPS.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Project name' },
        width: { type: 'number', description: 'Canvas width in pixels (default 1920)' },
        height: { type: 'number', description: 'Canvas height in pixels (default 1080)' },
        fps: { type: 'number', description: 'Frame rate: 24, 30, or 60 (default 30)' },
      },
      required: ['name'],
    },
  },
  {
    name: 'add_media_to_project',
    description: 'Add an uploaded video/image/audio asset directly onto a project timeline track (V1 video, A1 voice, or A2 music).',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'string', description: 'Target project ID from list_projects or create_project.' },
        media_id: { type: 'string', description: 'Asset ID from upload_animation, upload_image, or upload_audio.' },
        track: { type: 'string', enum: ['video', 'A1', 'A2'], description: 'Target timeline track (default video).' },
      },
      required: ['project_id', 'media_id'],
    },
  },
  {
    name: 'list_episodes',
    description:
      'List all scheduled Dhamma production queue episodes AND the global production_standard (version + standard_text). Production accounts MUST read production_standard (version + standard_text) before claiming/generating; scene_spec is per-episode, production_standard is global and overrides older copies. Skip episodes already claimed/uploaded/approved or assigned_to another owner.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_production_standard',
    description:
      'Read-only: return the current global Studio production_standard (version, updated_at, updated_by, standard_text) and version history.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'update_production_standard',
    description:
      'Update the global Studio production_standard (Master Brain / admin only). Requires a new version string (e.g. "v7") and full standard_text (no truncation, 10,000+ chars supported). Previous version is automatically archived to history.',
    inputSchema: {
      type: 'object',
      properties: {
        version: { type: 'string', description: 'New standard version label, e.g. v6.1 or v7' },
        standard_text: { type: 'string', description: 'Full untruncated production standard text.' },
        updated_by: { type: 'string', description: 'Author label (default: master-brain).' },
      },
      required: ['version', 'standard_text'],
    },
  },
  {
    name: 'create_episode',
    description:
      'Add a new Dhamma video episode to the Production Queue with optional scene_spec and production_status (pending | claimed | uploaded | approved | redo).',
    inputSchema: {
      type: 'object',
      properties: {
        slot_time: { type: 'string', description: 'Schedule slot, e.g. 06:00' },
        schedule_date: { type: 'string', description: 'YYYY-MM-DD' },
        burmese_title: { type: 'string' },
        english_subtitle: { type: 'string' },
        sayadaw_name: { type: 'string' },
        reference_text: { type: 'string' },
        animation_id: { type: 'string', description: 'Optional animation_id already uploaded.' },
        audio_id: { type: 'string', description: 'Optional audio_id already uploaded.' },
        production_status: {
          type: 'string',
          enum: ['pending', 'claimed', 'uploaded', 'approved', 'redo'],
          description: 'Multi-account production lock status (default: pending, or uploaded if animation_id is supplied).',
        },
        scene_spec: {
          type: 'object',
          description: 'Master Brain visual scene specification for production accounts to generate clean 10s loop animations without user relay.',
          properties: {
            place: { type: 'string' },
            time_of_day: { type: 'string' },
            colour: { type: 'string' },
            key_motion: { type: 'string' },
            thumbnail_text_mm: { type: 'string' },
            thumbnail_text_en: { type: 'string' },
            standard: { type: 'string' },
          },
        },
      },
      required: ['burmese_title'],
    },
  },
  {
    name: 'claim_episode',
    description:
      'Atomically claim a pending episode for animation production (compare-and-swap lock). Succeeds ONLY if production_status=="pending", needs_attention==false, AND (assigned_to==null OR assigned_to==account_label). Owner-only redo: if assigned_to is set to another account, returns ok:false (assigned_to_owner_only) without mutating anything.',
    inputSchema: {
      type: 'object',
      properties: {
        episode_id: { type: 'string', description: 'Episode ID to claim (must be pending).' },
        account_label: { type: 'string', description: 'Unique production account label, e.g. prod-acc-01.' },
      },
      required: ['episode_id', 'account_label'],
    },
  },
  {
    name: 'heartbeat_episode',
    description:
      'Keep an active episode claim alive while generating animation (claims expire after 30 min without heartbeat). Only the claiming account_label may call this.',
    inputSchema: {
      type: 'object',
      properties: {
        episode_id: { type: 'string' },
        account_label: { type: 'string', description: 'Must match claimed_by on the episode.' },
      },
      required: ['episode_id', 'account_label'],
    },
  },
  {
    name: 'update_episode',
    description:
      'Update an existing episode: link animation_id (requires matching account_label if claimed, auto-sets production_status=uploaded), attach audio_id, set/merge scene_spec, Master Brain QA approve (production_status=approved) or reject (production_status=redo + redo_reason -> returns to pending), or replace subtitle_segments / subtitle_srt. Rejects direct production_status="claimed" (use claim_episode instead).',
    inputSchema: {
      type: 'object',
      properties: {
        episode_id: { type: 'string' },
        account_label: {
          type: 'string',
          description: 'Caller label (required when linking animation_id to a claimed episode so only claimed_by can link it).',
        },
        master_override: {
          type: 'boolean',
          description: 'Optional Master Brain override flag when linking animation_id outside a claim.',
        },
        production_status: {
          type: 'string',
          enum: ['pending', 'uploaded', 'approved', 'redo'],
          description: 'Use claim_episode for "claimed". Master Brain sets "approved" or "redo" (with redo_reason).',
        },
        redo_reason: {
          type: 'string',
          description: 'Specific QA failure reason when setting production_status="redo" (shown to the next production account).',
        },
        scene_spec: {
          type: 'object',
          description: 'Optional scene_spec fields to set or merge on this episode.',
          properties: {
            place: { type: 'string' },
            time_of_day: { type: 'string' },
            colour: { type: 'string' },
            key_motion: { type: 'string' },
            thumbnail_text_mm: { type: 'string' },
            thumbnail_text_en: { type: 'string' },
            standard: { type: 'string' },
          },
        },
        animation_id: { type: 'string' },
        audio_id: { type: 'string' },
        reference_text: { type: 'string' },
        subtitle_segments: {
          type: 'array',
          description: 'Array of {start, end, text (or pali), en?} to replace the episode subtitles directly.',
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
        subtitle_srt: {
          type: 'string',
          description: 'Optional raw SRT text to parse and replace (or append to) the episode subtitles directly.',
        },
        append_subtitles: {
          type: 'boolean',
          description: 'If true, append subtitle_segments / subtitle_srt to existing subtitles (sorted by start) instead of replacing. Great for long 60-min chanting files pushed in parts.',
        },
        subtitle_offset_sec: {
          type: 'number',
          description: 'Optional timestamp offset in seconds to add to every cue in subtitle_segments / subtitle_srt (e.g. 600 for Part 2 starting at 10:00).',
        },
      },
      required: ['episode_id'],
    },
  },
  {
    name: 'generate_ai_srt',
    description:
      'Start an async 1-click AI SRT transcription job (Gemini Audio, auto-chunked for long 60+ min MP3s) for an episode or audio_id. Saves segments straight onto the episode when done. Poll get_job(job_id).',
    inputSchema: {
      type: 'object',
      properties: {
        episode_id: { type: 'string', description: 'Optional episode_id to attach generated SRT segments to.' },
        audio_id: { type: 'string', description: 'Optional audio filename (defaults to episode audio).' },
        chunk_minutes: { type: 'number', description: 'Chunk length in minutes (default 2).' },
      },
    },
  },
  {
    name: 'audit_and_fix_subtitles',
    description:
      'Run a full-file FFmpeg acoustic subtitle audit & auto-fix on an episode: snaps drifted cues to real vocal onset/offset, cleanly splits all >6s segments at Myanmar punctuation + internal breath pauses, and reports exact vocal coverage %, silent cues, and missing speech gaps.',
    inputSchema: {
      type: 'object',
      properties: {
        episode_id: { type: 'string', description: 'Episode ID to audit & fix.' },
        apply_auto_fix: { type: 'boolean', description: 'Apply acoustic snap + >6s auto-split and save to episode (default true).' },
      },
      required: ['episode_id'],
    },
  },
  {
    name: 'get_animation_qa_sheet',
    description:
      'Fast Master Brain QA tool: generates a 3-frame side-by-side contact sheet (0.5s | 5.0s | 9.5s, 1920x360 JPEG) + duration/resolution metadata directly on the server in ~1s without downloading the full 20MB MP4.',
    inputSchema: {
      type: 'object',
      properties: {
        episode_id: { type: 'string', description: 'Episode ID whose attached animation should be inspected.' },
        include_base64: { type: 'boolean', description: 'Return inline base64 JPEG (default true, ~80KB).' },
      },
      required: ['episode_id'],
    },
  },
  {
    name: 'export_short',
    description:
      'Start an async 9:16 vertical YouTube Short export (1080x1920) from an episode animation + MP3 + subtitles. Poll get_job(job_id) for the final MP4.',
    inputSchema: {
      type: 'object',
      properties: {
        episode_id: { type: 'string' },
        start_sec: { type: 'number', description: 'Start second in MP3 (default 21).' },
        duration_sec: { type: 'number', description: 'Clip duration 15–59s (default 45).' },
        crop_align: { type: 'string', enum: ['right', 'center', 'left'], description: 'Horizontal crop focus (default right for Buddha).' },
        cta_text: { type: 'string', description: 'Optional last-4.5s call-to-action pill text.' },
      },
      required: ['episode_id'],
    },
  },
  {
    name: 'publish_youtube_unlisted',
    description:
      'Auto-upload an episode (exported 1080p MP4 + saved 1280x720 Thumbnail + MY SRT Captions + optional Playlist + First Comment) to the connected YouTube channel strictly as UNLISTED so the user can check Copyright before switching Public. Returns job_id for get_job polling.',
    inputSchema: {
      type: 'object',
      properties: {
        episode_id: { type: 'string' },
        title: { type: 'string', description: 'Optional override YouTube title.' },
        description: { type: 'string', description: 'Optional override YouTube description.' },
        tags: { type: 'string', description: 'Optional comma-separated tags.' },
        playlist_id: { type: 'string', description: 'Optional YouTube Playlist ID to auto-assign.' },
        first_comment: { type: 'string', description: 'Optional blessing/credit first comment to post automatically.' },
      },
      required: ['episode_id'],
    },
  },
  {
    name: 'import_audio_from_url',
    description:
      'Download a Dhamma MP3 directly from an online URL (e.g. dhammadownload.com) into Studio Audio Library, optionally attach it to an episode_id (marked audio.status="review"), and auto-backup to 5TB Google Drive Audio_Library/. IMPORTANT: ALWAYS call verify_audio(audio_id, episode_id) right after importing to verify the first 35s spoken Sutta matches before aligning or composing.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Direct http/https MP3 URL.' },
        name: { type: 'string', description: 'Optional human-readable title/filename.' },
        episode_id: { type: 'string', description: 'Optional episode_id to attach this MP3 to immediately.' },
        backup_to_drive: { type: 'boolean', description: 'Backup to 5TB Google Drive Audio_Library (default true).' },
      },
      required: ['url'],
    },
  },
  {
    name: 'verify_audio',
    description:
      'Fast (~3s) real audio verification using Gemini 3.5 Flash on the opening 45 seconds of an MP3. Returns detected_title_mm, detected_title_en, audio_type (chanting/sermon), clean Myanmar/Pali opening_transcript, matches_expected (true/false), and mismatch_reason. ALWAYS verify before composing so a wrong Dhamma MP3 never ships!',
    inputSchema: {
      type: 'object',
      properties: {
        audio_id: { type: 'string', description: 'Audio filename in Studio uploads/.' },
        episode_id: { type: 'string', description: 'Optional episode_id to save verification status (ready vs mismatch) on.' },
        expected_title: { type: 'string', description: 'Expected Dhamma Sutta/Talk title to verify against.' },
      },
      required: ['audio_id'],
    },
  },
  {
    name: 'list_pending_revisions',
    description:
      'List all episodes currently in pending/redo state that have a redo_reason (submitted from Studio GUI or QA). Includes episode_id, title, redo_reason, assigned_to/owner, queued_at, nonce (dedupe key), animation_id, attempt_count, scene_spec, and current global production_standard. Used by Master Brain on webhook wake or recovery sync.',
    inputSchema: {
      type: 'object',
      properties: {
        owner: {
          type: 'string',
          description: 'Optional owner/account filter (matches assigned_to, produced_by, or unassigned episodes).',
        },
        include_all_pending: {
          type: 'boolean',
          description: 'If true, also include pending episodes without a redo_reason (default false: revisions only).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'generate_tts_voice',
    description:
      'Generate 100% copyright-free original Burmese AI Voice MP3 + 0ms-synced SRT subtitles directly from Burmese/Pali text. Supports Free unlimited Edge-TTS Burmese voices (my-MM-ThihaNeural male, my-MM-NilarNeural female) and Gemini 3.8 Flash TTS, plus optional 1-click Temple Reverb / Soft Rain mastering. Auto-attaches audio + synced subtitles to episode_id if provided. Returns job_id.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Burmese/Pali script text to narrate.' },
        episode_id: { type: 'string', description: 'Optional episode_id to auto-attach MP3 & 0ms-synced subtitles to.' },
        voice: {
          type: 'string',
          enum: ['my-MM-ThihaNeural', 'my-MM-NilarNeural', 'gemini-calm-male', 'gemini-serene-female'],
          description: 'Voice ID (default my-MM-ThihaNeural: free calm Burmese male).',
        },
        rate_percent: { type: 'number', description: 'Speaking speed adjustment -30..25 (default -8 for calm Dhamma pacing).' },
        pitch_hz: { type: 'number', description: 'Pitch adjustment -15..15 Hz (default -2).' },
        master_preset: {
          type: 'string',
          enum: ['none', 'dhamma_clean', 'temple_rain', 'deep_monastic'],
          description: 'Optional built-in Temple Reverb / Ambience mastering preset (default dhamma_clean).',
        },
      },
      required: ['text'],
    },
  },
  {
    name: 'update_youtube_metadata',
    description:
      'Update Title, Description, and/or Tags on an already-uploaded YouTube video directly via YouTube Data API v3 (no re-upload needed). Fixes missing descriptions in 1 call.',
    inputSchema: {
      type: 'object',
      properties: {
        video_id: { type: 'string', description: 'YouTube video ID (e.g. VAs81hDN1GQ).' },
        episode_id: { type: 'string', description: 'Optional episode_id to sync metadata with.' },
        title: { type: 'string', description: 'Optional updated video title (<=100 chars).' },
        description: { type: 'string', description: 'Updated video description (Burmese/English + chapters + credits + hashtags).' },
        tags: { type: 'string', description: 'Optional comma-separated tags.' },
      },
      required: ['video_id'],
    },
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

function generateThumbnailAss({
  burmeseTitle,
  englishSubtitle,
  sayadawName,
  alignSide = 'left',
  fontSize = 0,
  textColor = 'gold',
}) {
  const myFont = getDefaultMyanmarFont();
  const enFont = process.platform === 'win32' ? 'Segoe UI' : 'Noto Sans';
  const isRight = alignSide === 'right';
  const align = isRight ? 6 : 4;
  const marginL = isRight ? 420 : 68;
  const marginR = isRight ? 68 : 420;
  const posX = isRight ? 1212 : 68;
  const anTag = isRight ? 9 : 7;

  // V3 Auto-fit HUGE Burmese font size (min 110px, up to 146px for short titles)
  const titleLen = String(burmeseTitle || '').trim().length;
  const autoSize = titleLen <= 10 ? 144 : titleLen <= 16 ? 128 : 112;
  const finalSize = Math.max(110, Number(fontSize) || autoSize);
  const titlePrimary = textColor === 'white' ? '&H00FFFFFF' : '&H0068C8FF'; // bright crisp white or rich warm gold

  const lines = [];
  lines.push(
    `Dialogue: 0,0:00:00.00,0:00:05.00,Title,,0,0,0,,{\\an${anTag}\\pos(${posX},175)}${escapeAss(burmeseTitle)}`
  );
  if (englishSubtitle) {
    lines.push(
      `Dialogue: 0,0:00:00.00,0:00:05.00,English,,0,0,0,,{\\an${anTag}\\pos(${posX},370)}${escapeAss(String(englishSubtitle).toUpperCase())}`
    );
  }
  if (sayadawName) {
    const sy = englishSubtitle ? 445 : 375;
    lines.push(
      `Dialogue: 0,0:00:00.00,0:00:05.00,Sayadaw,,0,0,0,,{\\an${anTag}\\pos(${posX},${sy})}${escapeAss(sayadawName)}`
    );
  }

  return `\uFEFF[Script Info]
ScriptType: v4.00+
PlayResX: 1280
PlayResY: 720
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Title,${myFont},${finalSize},${titlePrimary},&H00FFFFFF,&H00080A10,&H90000000,1,0,0,0,100,100,0,0,1,6.5,4.5,${align},${marginL},${marginR},40,1
Style: English,${enFont},42,&H00F2F6FA,&H00FFFFFF,&H00080A10,&H90000000,1,0,0,0,100,100,2,0,1,3.2,2.5,${align},${marginL},${marginR},40,1
Style: Sayadaw,${myFont},40,&H00E8EEF5,&H00FFFFFF,&H00080A10,&H90000000,1,0,0,0,100,100,0,0,1,3.0,2.2,${align},${marginL},${marginR},40,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${lines.join('\n')}
`;
}

export async function renderThumbnailV3({
  mediaPath,
  outPath,
  assPath,
  burmeseTitle,
  englishSubtitle = '',
  sayadawName = '',
  alignSide = 'left',
  fontSize = 0,
  textColor = 'gold',
  frameSec = 1,
  runFfmpeg,
  escapeFfmpegFilterPath,
}) {
  fs.writeFileSync(
    assPath,
    generateThumbnailAss({
      burmeseTitle,
      englishSubtitle,
      sayadawName,
      alignSide,
      fontSize,
      textColor,
    }),
    'utf8'
  );

  const hasMedia = mediaPath && fs.existsSync(mediaPath);
  const isVideo = hasMedia && /\.(mp4|mov|webm|mkv)$/i.test(mediaPath);

  // Smooth horizontal dark gradient (NO hard vertical edge!)
  const gradExpr =
    alignSide === 'right'
      ? 'clip((X-460)/820,0,1)*225'
      : 'clip((820-X)/820,0,1)*225';

  const filterComplex = [
    `[0:v]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1,format=rgba[bg]`,
    `color=c=black:s=1280x720:d=1,format=rgba,geq=r=0:g=0:b=0:a='${gradExpr}'[grad]`,
    `[bg][grad]overlay=0:0:format=auto,ass='${escapeFfmpegFilterPath(assPath)}'[out]`,
  ].join(';');

  const ffArgs = ['-y'];
  if (hasMedia) {
    if (isVideo) ffArgs.push('-ss', String(Math.max(0, Number(frameSec) || 1)));
    ffArgs.push('-i', mediaPath);
  } else {
    ffArgs.push('-f', 'lavfi', '-i', 'color=c=#1a120d:s=1280x720:d=1');
  }
  ffArgs.push('-filter_complex', filterComplex, '-map', '[out]', '-frames:v', '1', outPath);

  await runFfmpeg(ffArgs);
}

export function attachMcpEndpoint(app, deps) {
  const {
    UPLOADS_DIR,
    OUTPUTS_DIR,
    jobs,
    persistJobs,
    libraryMeta,
    persistLibrary,
    projectManager,
    templateManager,
    episodeManager,
    youtubeManager,
    generateAnimationQaSheet,
    generate5PointFrameCheckSheet,
    probeDuration,
    probeVideoInfo,
    runFfmpeg,
    escapeFfmpegFilterPath,
    getMcpToken,
    verifyOAuthAccessToken,
  } = deps;

  function setJob(jobId, state) {
    jobs.set(jobId, state);
    persistJobs();
  }

  function verifyAuth(req, res) {
    const expected = getMcpToken();
    const baseUrl = getPublicBaseUrl(req);
    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const provided = match ? match[1].trim() : '';

    const isStaticOk = Boolean(expected && timingSafeMatch(provided, expected));
    const isOAuthOk = Boolean(provided && verifyOAuthAccessToken && verifyOAuthAccessToken(provided));

    if (!isStaticOk && !isOAuthOk) {
      res.setHeader(
        'WWW-Authenticate',
        `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource"`
      );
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
      job.outputs?.finalVideoUrl ||
      job.outputs?.multiVideoUrl ||
      job.outputs?.singleVideoUrl ||
      job.outputs?.thumbnailUrl ||
      job.outputs?.animationUrl ||
      null;

    const resp = {
      job_id: job.id,
      status: job.status === 'processing' ? 'running' : job.status,
      progress: job.progress ?? 0,
      stage: job.stage || '',
      heartbeat_at: job.heartbeatAt || null,
      result_url: toAbs(primaryRel),
      file_size_bytes: job.meta?.fileSizeBytes ?? null,
      duration_sec: job.meta?.durationSec ?? null,
      resolution: job.meta?.resolution ?? null,
      resolution_label: job.meta?.resolutionLabel ?? null,
      video_bitrate: job.meta?.videoBitrate ?? null,
      extra_outputs: {
        en_srt_url: toAbs(job.outputs?.enSrtUrl),
        my_srt_url: toAbs(job.outputs?.mySrtUrl),
        frame_check_sheet_url: toAbs(job.outputs?.frameCheckSheetUrl),
        frame_check_points: job.outputs?.frameCheckPoints || null,
        animation_id: job.outputs?.animationId || null,
        mode: job.outputs?.mode || null,
        model: job.outputs?.model || null,
        coverage_pct: job.outputs?.audit?.summary?.coverage_pct ?? null,
        foreign_chars: job.outputs?.audit?.summary?.foreign_chars ?? null,
        overlap_count: job.outputs?.audit?.summary?.overlap_count ?? null,
        missing_ranges_gt_10s: job.outputs?.missing_ranges_gt_10s ?? null,
      },
      error: job.error || null,
    };
    if (Array.isArray(job.outputs?.segments)) {
      resp.segments = job.outputs.segments;
    }
    return resp;
  }

  /**
   * Builds a seamless 0.5s crossfade looping video unit so looping over long audio never jumps.
   */
  async function createSeamlessLoopUnit({ srcPath, outPath, width, height, clipDur }) {
    const xfade = 0.5;
    if (clipDur < 2.0) {
      await runFfmpeg([
        '-y',
        '-i',
        srcPath,
        '-vf',
        `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=30`,
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '18',
        '-pix_fmt',
        'yuv420p',
        outPath,
      ]);
      return;
    }

    const bodyLen = Number((clipDur - xfade).toFixed(3));
    const fc = [
      `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=30,format=yuva420p,split=2[v1][v2]`,
      `[v1]trim=start=${xfade}:end=${clipDur},setpts=PTS-STARTPTS[main]`,
      `[v2]trim=start=0:end=${xfade},setpts=PTS-STARTPTS,fade=t=in:st=0:d=${xfade}:alpha=1[head]`,
      `[main][head]overlay=eof_action=pass:enable='gte(t,${Number((bodyLen - xfade).toFixed(3))})',format=yuv420p[out]`,
    ].join(';');

    // Simpler and guaranteed-offset xfade: overlap [head] onto the last 0.5s of [main]
    const fcSafe = [
      `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=30,split=2[a][b]`,
      `[a]trim=start=${xfade}:end=${clipDur},setpts=PTS-STARTPTS[main]`,
      `[b]trim=start=0:end=${xfade},setpts=PTS-STARTPTS+${Number((bodyLen - xfade).toFixed(3))}/TB,format=yuva420p,fade=t=in:st=${Number((bodyLen - xfade).toFixed(3))}:d=${xfade}:alpha=1[tail_blend]`,
      `[main][tail_blend]overlay=eof_action=pass,format=yuv420p[out]`,
    ].join(';');

    try {
      await runFfmpeg([
        '-y',
        '-i',
        srcPath,
        '-filter_complex',
        fcSafe,
        '-map',
        '[out]',
        '-t',
        String(bodyLen),
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '18',
        '-pix_fmt',
        'yuv420p',
        outPath,
      ]);
    } catch {
      // Fallback to clean normalized loop clip
      await runFfmpeg([
        '-y',
        '-i',
        srcPath,
        '-vf',
        `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=30`,
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '18',
        '-pix_fmt',
        'yuv420p',
        outPath,
      ]);
    }
  }

  async function executeTool(name, args = {}, baseUrl) {
    switch (name) {
      case 'studio_status': {
        const uploads = fs.readdirSync(UPLOADS_DIR);
        const animations = uploads.filter((f) => /\.(mp4|mov|webm|mkv)$/i.test(f));
        const images = uploads.filter((f) => /\.(png|jpg|jpeg|webp)$/i.test(f));
        const audios = uploads.filter((f) => /\.(mp3|wav|m4a|ogg|aac)$/i.test(f));
        return {
          ok: true,
          version: '2.0.0',
          studio: 'Kyar Yeik Dhamma Studio',
          public_base_url: baseUrl,
          modules: {
            animation_library: true,
            image_library: true,
            ffmpeg_composer: true,
            harfbuzz_burmese_subtitles: true,
            thumbnail_generator: true,
            whisper_configured: checkWhisperAvailable(),
            whisper_model: process.env.WHISPER_MODEL || 'medium',
          },
          counts: {
            animations: animations.length,
            images: images.length,
            audios: audios.length,
            jobs: jobs.size,
          },
        };
      }

      case 'upload_animation': {
        const { file_name, video_base64, preset = '', title = '' } = args;
        if (!file_name || !video_base64) {
          throw new Error('file_name and video_base64 are required.');
        }
        const ext = path.extname(file_name) || '.mp4';
        const safeId = `anim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${ext}`;
        const destPath = path.join(UPLOADS_DIR, safeId);
        const cleaned = String(video_base64).replace(/^data:video\/[^;]+;base64,/, '');
        fs.writeFileSync(destPath, Buffer.from(cleaned, 'base64'));

        const stat = fs.statSync(destPath);
        const vinfo = await probeVideoInfo(destPath);
        libraryMeta[safeId] = {
          id: safeId,
          kind: 'animation',
          originalName: file_name,
          preset,
          title,
          duration_sec: vinfo.durationSec,
          resolution: vinfo.resolution,
          file_size_bytes: stat.size,
          created_at: new Date().toISOString(),
        };
        persistLibrary();

        return {
          animation_id: safeId,
          duration_sec: vinfo.durationSec,
          resolution: vinfo.resolution,
          file_size_bytes: stat.size,
          preset,
          title,
          download_url: `${baseUrl}/uploads/${safeId}`,
        };
      }

      case 'upload_image': {
        const { file_name, image_base64 } = args;
        if (!file_name || !image_base64) {
          throw new Error('file_name and image_base64 are required.');
        }
        const ext = path.extname(file_name) || '.png';
        const safeId = `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${ext}`;
        const destPath = path.join(UPLOADS_DIR, safeId);
        const cleaned = String(image_base64).replace(/^data:image\/[^;]+;base64,/, '');
        fs.writeFileSync(destPath, Buffer.from(cleaned, 'base64'));

        const stat = fs.statSync(destPath);
        const vinfo = await probeVideoInfo(destPath);
        libraryMeta[safeId] = {
          id: safeId,
          kind: 'image',
          originalName: file_name,
          width: vinfo.width,
          height: vinfo.height,
          file_size_bytes: stat.size,
          created_at: new Date().toISOString(),
        };
        persistLibrary();

        return {
          image_id: safeId,
          width: vinfo.width,
          height: vinfo.height,
          file_size_bytes: stat.size,
          download_url: `${baseUrl}/uploads/${safeId}`,
        };
      }

      case 'list_library': {
        const uploads = fs.readdirSync(UPLOADS_DIR);
        const animations = [];
        const images = [];
        const audios = [];
        for (const f of uploads) {
          const full = path.join(UPLOADS_DIR, f);
          const stat = fs.statSync(full);
          const meta = libraryMeta[f] || {};
          if (/\.(mp4|mov|webm|mkv)$/i.test(f)) {
            animations.push({
              id: f,
              preset: meta.preset || '',
              title: meta.title || meta.originalName || f,
              duration_sec: meta.duration_sec ?? null,
              resolution: meta.resolution ?? null,
              file_size_bytes: stat.size,
              download_url: `${baseUrl}/uploads/${f}`,
            });
          } else if (/\.(png|jpg|jpeg|webp)$/i.test(f)) {
            images.push({
              id: f,
              width: meta.width ?? null,
              height: meta.height ?? null,
              file_size_bytes: stat.size,
              download_url: `${baseUrl}/uploads/${f}`,
            });
          } else if (/\.(mp3|wav|m4a|ogg|aac)$/i.test(f)) {
            audios.push({
              id: f,
              duration_sec: meta.duration_sec ?? null,
              file_size_bytes: stat.size,
              download_url: `${baseUrl}/uploads/${f}`,
            });
          }
        }

        const videos = [];
        const thumbnails = [];
        for (const dir of fs.readdirSync(OUTPUTS_DIR)) {
          const dirPath = path.join(OUTPUTS_DIR, dir);
          if (!fs.statSync(dirPath).isDirectory()) continue;
          for (const f of fs.readdirSync(dirPath)) {
            const full = path.join(dirPath, f);
            const stat = fs.statSync(full);
            if (/\.mp4$/i.test(f) && !f.startsWith('_loop_')) {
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
        return { animations, images, audios, videos, thumbnails };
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
          const cleaned = String(audio_base64).replace(/^data:audio\/[^;]+;base64,/, '');
          fs.writeFileSync(destPath, Buffer.from(cleaned, 'base64'));
        } else {
          const resp = await fetch(audio_url);
          if (!resp.ok) throw new Error(`Failed to download audio_url (HTTP ${resp.status})`);
          fs.writeFileSync(destPath, Buffer.from(await resp.arrayBuffer()));
        }

        const duration_sec = await probeDuration(destPath);
        const stat = fs.statSync(destPath);
        libraryMeta[safeId] = {
          id: safeId,
          kind: 'audio',
          originalName: file_name,
          duration_sec: Number(duration_sec.toFixed(2)),
          file_size_bytes: stat.size,
          created_at: new Date().toISOString(),
        };
        persistLibrary();

        return {
          audio_id: safeId,
          duration_sec: Number(duration_sec.toFixed(2)),
          file_size_bytes: stat.size,
          download_url: `${baseUrl}/uploads/${safeId}`,
        };
      }

      case 'transcribe_audio': {
        const { audio_id, reference_text = '', max_chars = 48, chant_end_sec = 0 } = args;
        if (!audio_id) throw new Error('audio_id is required.');
        const audioPath = path.join(UPLOADS_DIR, path.basename(audio_id));
        if (!fs.existsSync(audioPath)) throw new Error(`Audio not found: ${audio_id}`);

        const jobId = `trans-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const jobState = {
          id: jobId,
          status: 'queued',
          stage: 'Queued V6 phrase-pause forced alignment...',
          progress: 5,
          outputs: {},
          meta: {},
          error: null,
        };
        setJob(jobId, jobState);

        (async () => {
          try {
            jobState.status = 'running';
            jobState.stage = 'Running V6 phrase-pause (-32dB, 0.18s) + syllable-ratio alignment...';
            jobState.progress = 25;
            setJob(jobId, jobState);

            const result = await runWhisperAlign({
              audioPath,
              referenceText: reference_text,
              maxChars: Math.max(24, Math.min(80, Number(max_chars) || 48)),
              chantEndSec: Number(chant_end_sec) || 0,
              tempDir: OUTPUTS_DIR,
            });

            jobState.outputs = {
              segments: result.segments || [],
              mode: result.mode,
              model: result.model,
              detected_phrases: result.detected_phrases,
              max_segment_sec: result.max_segment_sec,
              max_gap_sec: result.max_gap_sec,
            };
            jobState.meta = {
              durationSec: result.duration,
              fileSizeBytes: null,
              resolution: null,
            };
            jobState.status = 'done';
            jobState.stage = `Aligned ${(result.segments || []).length} segments (max ${result.max_segment_sec}s, gap ${result.max_gap_sec}s)`;
            jobState.progress = 100;
            setJob(jobId, jobState);
          } catch (err) {
            jobState.status = 'error';
            jobState.error = err.message || String(err);
            jobState.stage = 'Alignment failed validation';
            setJob(jobId, jobState);
          }
        })();

        return {
          job_id: jobId,
          status: 'queued',
          audio_id,
          engine: 'phrase-pause-syllable-v6',
        };
      }

      case 'generate_animation': {
        const { source_url, preset = '', title = '' } = args;
        if (!source_url) {
          throw new Error(
            'Please provide source_url, or use upload_animation with video_base64 to upload directly from Muse AI.'
          );
        }

        const jobId = `anim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const jobState = {
          id: jobId,
          status: 'queued',
          stage: 'Queued animation download...',
          progress: 5,
          outputs: {},
          meta: {},
          error: null,
        };
        setJob(jobId, jobState);

        (async () => {
          try {
            jobState.status = 'running';
            jobState.stage = 'Downloading animation clip into Studio library...';
            jobState.progress = 35;
            setJob(jobId, jobState);

            const resp = await fetch(source_url);
            if (!resp.ok) throw new Error(`Failed to fetch source_url (HTTP ${resp.status})`);
            const ct = resp.headers.get('content-type') || '';
            const ext = ct.includes('png') ? '.png' : ct.includes('jpeg') ? '.jpg' : '.mp4';
            const filename = `muse-${Date.now()}${ext}`;
            const dest = path.join(UPLOADS_DIR, filename);
            fs.writeFileSync(dest, Buffer.from(await resp.arrayBuffer()));
            const stat = fs.statSync(dest);
            const vinfo = await probeVideoInfo(dest);

            libraryMeta[filename] = {
              id: filename,
              kind: ext === '.mp4' ? 'animation' : 'image',
              preset,
              title,
              duration_sec: vinfo.durationSec,
              resolution: vinfo.resolution,
              file_size_bytes: stat.size,
              created_at: new Date().toISOString(),
            };
            persistLibrary();

            jobState.outputs.animationUrl = `/uploads/${filename}`;
            jobState.outputs.animationId = filename;
            jobState.meta = {
              fileSizeBytes: stat.size,
              durationSec: vinfo.durationSec,
              resolution: vinfo.resolution,
            };
            jobState.status = 'done';
            jobState.stage = 'Animation saved to library!';
            jobState.progress = 100;
            setJob(jobId, jobState);
          } catch (err) {
            jobState.status = 'error';
            jobState.error = err.message || String(err);
            jobState.stage = 'Failed';
            setJob(jobId, jobState);
          }
        })();

        return { job_id: jobId, status: 'queued' };
      }

      case 'export_srt': {
        const {
          episode_id,
          lang = 'my',
          rounds = 1,
          include_proofread_list = true,
        } = args;
        if (!episode_id) throw new Error('episode_id is required.');
        const ep = episodeManager.get(episode_id);
        if (!ep) throw new Error(`Episode not found: ${episode_id}`);

        const segments = Array.isArray(ep.subtitles?.segments) ? ep.subtitles.segments : [];
        if (!segments.length) {
          throw new Error(`Episode ${episode_id} has 0 subtitle segments.`);
        }

        const totalRounds = Math.max(1, Math.min(108, Number(rounds) || 1));
        const roundDur = Number(ep.audio?.duration) || Math.max(...segments.map((s) => Number(s.end) || 0), 0);
        const mode = lang === 'en' ? 'en' : 'pali';
        const srtContent = generateSrtContent(segments, mode, totalRounds, roundDur);

        const exportDir = path.join(OUTPUTS_DIR, '_srt_exports');
        fs.mkdirSync(exportDir, { recursive: true });
        const safeId = String(ep.id).replace(/[^a-zA-Z0-9_-]/g, '_');
        const srtName = `${safeId}_${lang}${totalRounds > 1 ? `_${totalRounds}r` : ''}.srt`;
        const srtPath = path.join(exportDir, srtName);
        fs.writeFileSync(srtPath, srtContent, 'utf8');

        const foreign = auditForeignCharsInSegments(segments);
        const dictReport = proofreadPaliDictionary(segments);
        let overlapCount = 0;
        for (let i = 1; i < segments.length; i++) {
          if (Number(segments[i].start) < Number(segments[i - 1].end) - 0.005) overlapCount++;
        }

        let proofreadListUrl = null;
        if (include_proofread_list) {
          const prName = `proofread_${safeId}.txt`;
          const prPath = path.join(exportDir, prName);
          const prText = formatProofreadReportText(dictReport, {
            title: `${ep.burmeseTitle || ep.id} (${ep.id})`,
            foreignCount: foreign.foreign_chars,
          });
          fs.writeFileSync(prPath, prText, 'utf8');
          proofreadListUrl = `${baseUrl}/outputs/_srt_exports/${prName}`;
        }

        return {
          ok: true,
          episode_id: ep.id,
          lang,
          rounds: totalRounds,
          cues_count: segments.length,
          foreign_chars: foreign.foreign_chars,
          foreign_cues: foreign.cues.slice(0, 20),
          overlap_count: overlapCount,
          unknown_pali_tokens_count: dictReport.unknown_tokens_count,
          flagged_pali_cues_count: dictReport.flagged_cues_count,
          download_url: `${baseUrl}/outputs/_srt_exports/${srtName}`,
          proofread_list_url: proofreadListUrl,
          api_proofread_endpoint: `${baseUrl}/api/episodes/${encodeURIComponent(ep.id)}/proofread-list`,
          srt_content: srtContent,
        };
      }

      case 'compose_video': {
        const {
          animation_id,
          audio_id,
          episode_id = '',
          subtitle_segments = [],
          title_text = 'dhamma',
          rounds = 1,
          style_preset = 'sacred-box',
          resolution = '1080p',
          video_bitrate = '',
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

        // HARD GATE: Fail compose immediately if ANY foreign/non-Myanmar script remains in subtitles!
        const foreignCheck = auditForeignCharsInSegments(normalizedSubs);
        if (foreignCheck.foreign_chars > 0) {
          const sample = foreignCheck.cues
            .slice(0, 8)
            .map((c) => `#${c.cue} (${c.matches.join(', ')})`)
            .join('; ');
          throw new Error(
            `Compose BLOCKED: ${foreignCheck.foreign_chars} foreign/non-Myanmar character(s) found in ${foreignCheck.cues.length} subtitle cue(s): ${sample}. Clean subtitles until foreign_chars=0 before composing.`
          );
        }

        const jobId = `comp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const jobDir = path.join(OUTPUTS_DIR, jobId);
        fs.mkdirSync(jobDir, { recursive: true });

        const is720 = resolution === '720p';
        const resLabel = is720 ? '720p' : '1080p';
        const width = is720 ? 1280 : 1920;
        const height = is720 ? 720 : 1080;
        const maxRate = String(video_bitrate || (is720 ? '2500k' : '5000k')).trim();
        const bufSize = is720 ? '5000k' : '10000k';
        const crfVal = is720 ? '23' : '22';

        const jobState = {
          id: jobId,
          status: 'queued',
          stage: `Queued ${resLabel} (${width}x${height}) video composition...`,
          progress: 5,
          heartbeatAt: new Date().toISOString(),
          outputs: {},
          meta: { episodeId: episode_id, resolutionLabel: resLabel, videoBitrate: maxRate },
          error: null,
        };
        setJob(jobId, jobState);

        (async () => {
          try {
            jobState.status = 'running';
            jobState.heartbeatAt = new Date().toISOString();
            const singleDur = (await probeDuration(audioPath)) || 120;
            const totalRounds = Math.max(1, Math.min(30, Number(rounds) || 1));
            const totalDur = singleDur * totalRounds;

            const safeSlug = String(title_text).replace(/[^a-zA-Z0-9-_]/g, '_') || 'dhamma';
            const assPath = path.join(jobDir, 'subtitles_my.ass');
            fs.writeFileSync(
              assPath,
              generateAssContent(normalizedSubs, {
                width,
                height,
                fontName: getDefaultMyanmarFont(),
                fontSize: is720 ? 38 : 54,
                marginV: is720 ? 48 : 74,
                stylePreset: style_preset,
                rounds: totalRounds,
                roundDuration: singleDur,
              }),
              'utf8'
            );

            const enSrtPath = path.join(jobDir, `${safeSlug}_en.srt`);
            const mySrtPath = path.join(jobDir, `${safeSlug}_my.srt`);
            fs.writeFileSync(enSrtPath, generateSrtContent(normalizedSubs, 'en', totalRounds, singleDur), 'utf8');
            fs.writeFileSync(mySrtPath, generateSrtContent(normalizedSubs, 'pali', totalRounds, singleDur), 'utf8');

            // Step 1: Build seamless 0.5s crossfade loop unit for video clips
            let loopSource = mediaPath;
            if (isVideo) {
              jobState.stage = `Building seamless 0.5s crossfade loop (${resLabel})...`;
              jobState.progress = 12;
              jobState.heartbeatAt = new Date().toISOString();
              setJob(jobId, jobState);
              const clipDur = (await probeDuration(mediaPath)) || 10;
              const seamlessPath = path.join(jobDir, '_loop_seamless.mp4');
              await createSeamlessLoopUnit({
                srcPath: mediaPath,
                outPath: seamlessPath,
                width,
                height,
                clipDur,
              });
              loopSource = seamlessPath;
            }

            // Step 2: Compose final video with exact resolution label + bitrate cap (720p ~2.5Mbps, 1080p ~5Mbps)
            const outName =
              totalRounds > 1
                ? `${safeSlug}_${totalRounds}rounds_${resLabel}.mp4`
                : `${safeSlug}_${resLabel}.mp4`;
            const finalOutPath = path.join(jobDir, outName);

            const fadeOutStart = Math.max(0.5, Number((totalDur - 1.5).toFixed(2)));
            const vFilters = [];
            if (!isVideo) {
              vFilters.push(
                `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=30`
              );
            }
            if (normalizedSubs.some((s) => s.pali && s.end > s.start)) {
              vFilters.push(`ass='${escapeFfmpegFilterPath(assPath)}'`);
            }
            vFilters.push(`fade=t=in:st=0:d=1`);
            vFilters.push(`fade=t=out:st=${fadeOutStart}:d=1.5`);

            const aFilters = [
              'loudnorm=I=-16:TP=-1.5:LRA=11',
              'afade=t=in:st=0:d=1',
              `afade=t=out:st=${fadeOutStart}:d=1.5`,
            ];

            const ffArgs = ['-y'];
            if (isVideo) ffArgs.push('-stream_loop', '-1', '-i', loopSource);
            else ffArgs.push('-loop', '1', '-framerate', '30', '-i', loopSource);

            if (totalRounds > 1) {
              ffArgs.push('-stream_loop', String(totalRounds - 1), '-i', audioPath);
            } else {
              ffArgs.push('-i', audioPath);
            }

            ffArgs.push(
              '-vf',
              vFilters.join(','),
              '-af',
              aFilters.join(','),
              '-map',
              '0:v:0',
              '-map',
              '1:a:0',
              '-t',
              String(Number(totalDur.toFixed(2))),
              '-c:v',
              'libx264',
              '-preset',
              'veryfast',
              '-crf',
              crfVal,
              '-maxrate',
              maxRate,
              '-bufsize',
              bufSize,
              '-pix_fmt',
              'yuv420p',
              '-c:a',
              'aac',
              '-b:a',
              '160k',
              '-movflags',
              '+faststart',
              finalOutPath
            );

            jobState.stage = `Rendering ${resLabel} (${width}x${height}, ~${maxRate}) H.264 video (fade-in/out, -16 LUFS, Burmese subtitles)...`;
            jobState.heartbeatAt = new Date().toISOString();
            setJob(jobId, jobState);

            await runFfmpeg(
              ffArgs,
              (pct) => {
                jobState.progress = Math.min(93, 15 + Math.round(pct * 0.78));
                jobState.heartbeatAt = new Date().toISOString();
                setJob(jobId, jobState);
              },
              totalDur
            );

            // Clean up temp loop file
            if (loopSource !== mediaPath && fs.existsSync(loopSource)) {
              try {
                fs.unlinkSync(loopSource);
              } catch {}
            }

            // Step 3: 5-Point Full Frame-Check Gate before marking "done"
            jobState.stage = 'Running 5-point frame-check gate (10s / 25% / 50% / 75% / end-10s)...';
            jobState.progress = 96;
            jobState.heartbeatAt = new Date().toISOString();
            setJob(jobId, jobState);

            const frameCheck = await generate5PointFrameCheckSheet(finalOutPath, jobDir, safeSlug);
            const stat = fs.statSync(finalOutPath);
            const vinfo = await probeVideoInfo(finalOutPath);
            const actualRes = vinfo.resolution || `${width}x${height}`;
            const actualLabel = (vinfo.height || height) <= 720 ? '720p' : '1080p';
            const mp4Rel = `/outputs/${jobId}/${outName}`;
            const enSrtRel = `/outputs/${jobId}/${path.basename(enSrtPath)}`;
            const mySrtRel = `/outputs/${jobId}/${path.basename(mySrtPath)}`;

            if (episode_id) {
              const curEp = episodeManager.get(episode_id);
              if (curEp) {
                episodeManager.update(episode_id, {
                  export: {
                    ...(curEp.export || {}),
                    status: 'done',
                    videoUrl: mp4Rel,
                    downloadVideoUrl: `/api/download?file=${encodeURIComponent(mp4Rel)}`,
                    mySrtUrl: mySrtRel,
                    enSrtUrl: enSrtRel,
                    frameCheckSheetUrl: frameCheck.sheetUrl,
                    frameCheckPoints: frameCheck.points,
                    resolution: actualRes,
                    resolutionLabel: actualLabel,
                    fileSizeBytes: stat.size,
                    durationSec: vinfo.durationSec,
                    exportedAt: new Date().toISOString(),
                  },
                });
              }
            }

            jobState.outputs.finalVideoUrl = mp4Rel;
            jobState.outputs.enSrtUrl = enSrtRel;
            jobState.outputs.mySrtUrl = mySrtRel;
            jobState.outputs.frameCheckSheetUrl = frameCheck.sheetUrl;
            jobState.outputs.frameCheckPoints = frameCheck.points;
            jobState.meta = {
              episodeId: episode_id,
              fileSizeBytes: stat.size,
              durationSec: vinfo.durationSec,
              resolution: actualRes,
              resolutionLabel: actualLabel,
              videoBitrate: maxRate,
            };
            jobState.status = 'done';
            jobState.stage = `Video Ready (${actualLabel} ${actualRes}, 5-point frame-check passed)!`;
            jobState.progress = 100;
            jobState.heartbeatAt = new Date().toISOString();
            setJob(jobId, jobState);
          } catch (err) {
            jobState.status = 'error';
            jobState.error = err.message || String(err);
            jobState.stage = 'Failed';
            jobState.heartbeatAt = new Date().toISOString();
            setJob(jobId, jobState);
          }
        })();

        return { job_id: jobId, status: 'queued', resolution: resLabel, video_bitrate: maxRate };
      }

      case 'make_thumbnail': {
        const {
          scene_image_id,
          burmese_title,
          english_subtitle = '',
          sayadaw_name = '',
          align_side = 'left',
          font_size = 0,
          text_color = 'gold',
          frame_sec = 1,
        } = args;

        if (!burmese_title) throw new Error('burmese_title is required.');

        const jobId = `thumb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const jobDir = path.join(OUTPUTS_DIR, jobId);
        fs.mkdirSync(jobDir, { recursive: true });

        const assPath = path.join(jobDir, 'thumb.ass');
        const outPath = path.join(jobDir, 'thumbnail_1280x720.png');
        const mediaPath = scene_image_id
          ? path.join(UPLOADS_DIR, path.basename(scene_image_id))
          : null;

        await renderThumbnailV3({
          mediaPath,
          outPath,
          assPath,
          burmeseTitle: burmese_title,
          englishSubtitle: english_subtitle,
          sayadawName: sayadaw_name,
          alignSide: align_side,
          fontSize: font_size,
          textColor: text_color,
          frameSec: frame_sec,
          runFfmpeg,
          escapeFfmpegFilterPath,
        });

        const stat = fs.statSync(outPath);
        const relUrl = `/outputs/${jobId}/thumbnail_1280x720.png`;
        const jobState = {
          id: jobId,
          status: 'done',
          stage: 'V3 Thumbnail generated!',
          progress: 100,
          outputs: { thumbnailUrl: relUrl },
          meta: { fileSizeBytes: stat.size, durationSec: 0, resolution: '1280x720' },
          error: null,
        };
        setJob(jobId, jobState);

        return formatJobResponse(jobState, baseUrl);
      }

      case 'download_result': {
        const { job_id, artifact = 'primary', format = 'signed_url' } = args;
        if (!job_id) throw new Error('job_id is required.');
        const job = jobs.get(job_id);
        if (!job) throw new Error(`Job not found: ${job_id}`);
        if (job.status !== 'done') {
          throw new Error(`Job ${job_id} is not done yet (status: ${job.status}).`);
        }

        let relUrl = null;
        if (artifact === 'en_srt') relUrl = job.outputs?.enSrtUrl;
        else if (artifact === 'my_srt') relUrl = job.outputs?.mySrtUrl;
        else {
          relUrl =
            job.outputs?.finalVideoUrl ||
            job.outputs?.multiVideoUrl ||
            job.outputs?.singleVideoUrl ||
            job.outputs?.thumbnailUrl ||
            job.outputs?.animationUrl;
        }
        if (!relUrl) throw new Error(`Artifact "${artifact}" not found for job ${job_id}.`);

        const relPath = relUrl.replace(/^\/(outputs|uploads)\//, '');
        const baseDir = relUrl.startsWith('/uploads/') ? UPLOADS_DIR : OUTPUTS_DIR;
        const fullPath = path.resolve(baseDir, relPath);
        if (!fullPath.startsWith(baseDir) || !fs.existsSync(fullPath)) {
          throw new Error(`Result file missing on disk: ${relUrl}`);
        }

        const stat = fs.statSync(fullPath);
        const fileName = path.basename(fullPath);
        if (format === 'base64') {
          if (stat.size > 80 * 1024 * 1024) {
            throw new Error(
              `File is ${(stat.size / 1024 / 1024).toFixed(1)}MB (>80MB base64 limit). Use format="signed_url".`
            );
          }
          return {
            job_id,
            file_name: fileName,
            file_size_bytes: stat.size,
            base64: fs.readFileSync(fullPath).toString('base64'),
          };
        }

        return {
          job_id,
          file_name: fileName,
          file_size_bytes: stat.size,
          download_url: `${baseUrl}/api/download?file=${encodeURIComponent(relUrl)}`,
          direct_url: `${baseUrl}${relUrl}`,
        };
      }

      case 'get_job': {
        const { job_id } = args;
        if (!job_id) throw new Error('job_id is required.');
        const job = jobs.get(job_id);
        if (!job) throw new Error(`Job not found: ${job_id}`);
        return formatJobResponse(job, baseUrl);
      }

      case 'list_projects': {
        return {
          projects: projectManager.list().map((p) => ({
            id: p.id,
            name: p.name,
            width: p.width,
            height: p.height,
            fps: p.fps,
            video_clips: p.tracks?.video?.length || 0,
            audio_clips: p.tracks?.audio?.length || 0,
            text_clips: p.tracks?.text?.length || 0,
          })),
        };
      }

      case 'create_project': {
        const p = projectManager.create({
          name: args.name || 'Untitled Project',
          width: args.width || 1920,
          height: args.height || 1080,
          fps: args.fps || 30,
        });
        return { project_id: p.id, name: p.name, width: p.width, height: p.height, fps: p.fps };
      }

      case 'add_media_to_project': {
        const { project_id, media_id, track = 'video' } = args;
        const proj = projectManager.get(project_id);
        if (!proj) throw new Error(`Project not found: ${project_id}`);
        const fullPath = path.join(UPLOADS_DIR, path.basename(media_id));
        if (!fs.existsSync(fullPath)) throw new Error(`Media not found: ${media_id}`);

        const meta = libraryMeta[media_id] || {};
        const dur = meta.duration_sec || (await probeDuration(fullPath)) || 10;

        if (track === 'A1' || track === 'A2') {
          const clip = {
            id: `ac-${Date.now()}`,
            mediaId: media_id,
            name: meta.originalName || media_id,
            url: `/uploads/${media_id}`,
            track,
            start: 0,
            duration: Number(dur.toFixed(2)),
            volume: track === 'A2' ? 0.25 : 1.0,
            rounds: 1,
          };
          const nextAudio = [...(proj.tracks.audio || []).filter((c) => c.track !== track), clip];
          projectManager.update(project_id, { tracks: { audio: nextAudio } });
          return { ok: true, project_id, track, clip };
        } else {
          const isVideo = /\.(mp4|mov|webm|mkv)$/i.test(media_id);
          const clip = {
            id: `vc-${Date.now()}`,
            mediaId: media_id,
            name: meta.title || meta.originalName || media_id,
            url: `/uploads/${media_id}`,
            mediaType: isVideo ? 'video' : 'image',
            start: 0,
            duration: Number(dur.toFixed(2)),
            trimStart: 0,
            speed: 1,
            loop: true,
            brightness: 0,
            contrast: 1,
            saturation: 1,
            vignette: false,
          };
          const nextVideo = [...(proj.tracks.video || []), clip];
          projectManager.update(project_id, { tracks: { video: nextVideo } });
          return { ok: true, project_id, track: 'video', clip };
        }
      }

      case 'list_pending_revisions': {
        const ownerFilter = String(args.owner || '').trim();
        const includeAllPending = Boolean(args.include_all_pending);
        const std = episodeManager.getProductionStandard();
        const allEps = episodeManager.list();

        const revisions = allEps
          .filter((e) => {
            const st = String(e.production_status || 'pending').toLowerCase();
            if (st !== 'pending' && st !== 'redo') return false;
            const hasReason = Boolean(String(e.redo_reason || '').trim());
            if (!includeAllPending && !hasReason) return false;
            if (ownerFilter) {
              const assigned = e.assigned_to || null;
              const produced = e.produced_by || null;
              if (assigned && assigned !== ownerFilter && produced !== ownerFilter) return false;
            }
            return true;
          })
          .sort((a, b) => String(a.queued_at || '').localeCompare(String(b.queued_at || '')))
          .map((e) => {
            const queuedAt = e.queued_at || null;
            const notes = Array.isArray(e.animation?.revisionNotes) ? e.animation.revisionNotes : [];
            const latestNote = notes.length ? notes[notes.length - 1] : null;
            return {
              episode_id: e.id,
              title: e.burmeseTitle || e.englishSubtitle || e.id,
              english_title: e.englishSubtitle || '',
              production_status: e.production_status || 'pending',
              redo_reason: e.redo_reason || '',
              assigned_to: e.assigned_to || null,
              owner: e.assigned_to || e.produced_by || null,
              produced_by: e.produced_by || null,
              queued_at: queuedAt,
              nonce: queuedAt ? `${e.id}:${queuedAt}` : null,
              animation_id: e.animation_id || e.animation?.file || null,
              attempt_count: e.attempt_count || 0,
              needs_attention: Boolean(e.needs_attention),
              scene_spec: e.scene_spec || null,
              latest_revision_note: latestNote,
            };
          });

        return {
          generated_at: new Date().toISOString(),
          count: revisions.length,
          production_standard: {
            version: std.version,
            updated_at: std.updated_at,
            standard_text: std.standard_text,
          },
          revisions,
        };
      }

      case 'list_episodes': {
        const std = episodeManager.getProductionStandard();
        return {
          production_standard: {
            version: std.version,
            updated_at: std.updated_at,
            updated_by: std.updated_by,
            standard_text: std.standard_text,
          },
          episodes: episodeManager.list().map((e) => ({
            id: e.id,
            slot_time: e.slotTime,
            schedule_date: e.scheduleDate,
            burmese_title: e.burmeseTitle,
            english_subtitle: e.englishSubtitle,
            sayadaw_name: e.sayadawName,
            approved: e.approved,
            production_status: e.production_status || 'pending',
            claimed_by: e.claimed_by || null,
            claimed_at: e.claimed_at || null,
            heartbeat_at: e.heartbeat_at || null,
            queued_at: e.queued_at || null,
            attempt_count: e.attempt_count || 0,
            needs_attention: Boolean(e.needs_attention),
            redo_reason: e.redo_reason || null,
            animation_id: e.animation_id || e.animation?.file || null,
            produced_by: e.produced_by || null,
            assigned_to: e.assigned_to || null,
            standard_version_at_claim: e.standard_version_at_claim || null,
            scene_spec: e.scene_spec || null,
            animation_status: e.animation?.status,
            animation_file: e.animation?.file,
            audio_status: e.audio?.status,
            audio_file: e.audio?.file,
            subtitles_count: e.subtitles?.segments?.length || 0,
            export_status: e.export?.status,
            production_logs: (e.production_logs || []).slice(-5),
          })),
        };
      }

      case 'get_production_standard': {
        const std = episodeManager.getProductionStandard();
        return {
          version: std.version,
          updated_at: std.updated_at,
          updated_by: std.updated_by,
          standard_text: std.standard_text,
          history_count: std.history.length,
          history: std.history,
        };
      }

      case 'update_production_standard': {
        const res = episodeManager.updateProductionStandard({
          version: args.version,
          standard_text: args.standard_text,
          updated_by: args.updated_by || 'master-brain',
        });
        if (!res.ok) throw new Error(`Failed to update production standard: ${res.reason}`);
        return res;
      }

      case 'claim_episode': {
        return episodeManager.claim(args.episode_id, args.account_label);
      }

      case 'heartbeat_episode': {
        return episodeManager.heartbeat(args.episode_id, args.account_label);
      }

      case 'create_episode': {
        const variety = episodeManager.checkSceneVariety(args.scene_spec || null);
        const ep = episodeManager.create({
          slotTime: args.slot_time || '06:00',
          scheduleDate: args.schedule_date,
          burmeseTitle: args.burmese_title,
          englishSubtitle: args.english_subtitle || '',
          sayadawName: args.sayadaw_name || '',
          referenceText: args.reference_text || '',
          animationFile: args.animation_id || '',
          audioFile: args.audio_id || '',
          production_status: args.production_status,
          scene_spec: args.scene_spec || null,
        });
        return {
          episode_id: ep.id,
          production_status: ep.production_status,
          scene_spec: ep.scene_spec,
          scene_similarity_warnings: variety.warnings,
          episode: ep,
        };
      }

      case 'update_episode': {
        const cur = episodeManager.get(args.episode_id);
        if (!cur) throw new Error(`Episode not found: ${args.episode_id}`);
        const patch = {};
        if (args.reference_text !== undefined) patch.referenceText = args.reference_text;
        if (args.scene_spec && typeof args.scene_spec === 'object') {
          patch.scene_spec = args.scene_spec;
        }
        if (args.redo_reason !== undefined) patch.redo_reason = args.redo_reason;
        if (args.production_status !== undefined) {
          patch.production_status = args.production_status;
          if (args.production_status === 'approved') {
            patch.approved = true;
            if (cur.animation?.file) {
              patch.animation = { ...cur.animation, status: 'approved' };
            }
          }
        }
        if (args.animation_id) {
          const versions = [...(cur.animation?.versions || [])];
          versions.push({
            file: args.animation_id,
            url: `/uploads/${args.animation_id}`,
            label: `v${versions.length + 1}`,
            createdAt: Date.now(),
          });
          patch.animation = {
            ...cur.animation,
            status: args.production_status === 'approved' ? 'approved' : 'review',
            file: args.animation_id,
            url: `/uploads/${args.animation_id}`,
            versions,
          };
          if (args.production_status === undefined) {
            patch.production_status = 'uploaded';
          }
        }
        if (args.audio_id) {
          const full = path.join(UPLOADS_DIR, path.basename(args.audio_id));
          const dur = fs.existsSync(full) ? await probeDuration(full) : 0;
          patch.audio = {
            ...cur.audio,
            status: 'ready',
            file: args.audio_id,
            url: `/uploads/${args.audio_id}`,
            duration: Number(dur.toFixed(2)),
          };
        }
        const subOffset = Number(args.subtitle_offset_sec) || 0;
        const mergeSubs = (incoming) => {
          const base = args.append_subtitles ? [...(cur.subtitles?.segments || [])] : [];
          const combined = [...base, ...incoming].sort((a, b) => a.start - b.start);
          return {
            ...(cur.subtitles || {}),
            status: combined.length ? 'ready' : 'pending',
            segments: combined,
          };
        };
        if (Array.isArray(args.subtitle_segments)) {
          const normalized = args.subtitle_segments.map((s, i) => ({
            id: `mcp-${Date.now()}-${i}`,
            start: Number((Number(s.start || 0) + subOffset).toFixed(2)),
            end: Number((Number(s.end || 0) + subOffset).toFixed(2)),
            pali: String(s.text ?? s.pali ?? '').trim(),
            en: String(s.en || '').trim(),
          }));
          patch.subtitles = mergeSubs(normalized);
        } else if (typeof args.subtitle_srt === 'string' && args.subtitle_srt.includes('-->')) {
          const toSec = (t) => {
            const m = t.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
            if (!m) return 0;
            return +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, '0').slice(0, 3) / 1000;
          };
          const parsed = [];
          for (const blk of args.subtitle_srt.replace(/\r/g, '').trim().split(/\n\n+/)) {
            const ls = blk.split('\n').map((l) => l.trim()).filter(Boolean);
            const ti = ls.findIndex((l) => l.includes('-->'));
            if (ti === -1) continue;
            const [a, b] = ls[ti].split('-->');
            parsed.push({
              id: `srt-${Date.now()}-${parsed.length}`,
              start: Number((toSec(a) + subOffset).toFixed(2)),
              end: Number((toSec(b) + subOffset).toFixed(2)),
              pali: ls.slice(ti + 1).join(' '),
              en: '',
            });
          }
          patch.subtitles = mergeSubs(parsed);
        }
        const updated = episodeManager.update(args.episode_id, patch, {
          fromMcp: true,
          accountLabel: args.account_label || '',
          masterOverride: Boolean(args.master_override),
          redoReason: args.redo_reason || '',
        });
        return {
          ok: true,
          episode_id: updated.id,
          production_status: updated.production_status,
          claimed_by: updated.claimed_by || null,
          attempt_count: updated.attempt_count || 0,
          needs_attention: Boolean(updated.needs_attention),
          redo_reason: updated.redo_reason || null,
          animation_id: updated.animation_id || updated.animation?.file || null,
          produced_by: updated.produced_by || null,
          assigned_to: updated.assigned_to || null,
          scene_spec: updated.scene_spec || null,
          subtitles_count: updated.subtitles?.segments?.length || 0,
          episode: updated,
        };
      }

      case 'get_animation_qa_sheet': {
        const ep = episodeManager.get(args.episode_id);
        if (!ep) throw new Error(`Episode not found: ${args.episode_id}`);
        const file = ep.animation?.file || ep.animation_id;
        if (!file) throw new Error(`Episode ${args.episode_id} has no animation attached yet.`);
        const mediaPath = path.join(UPLOADS_DIR, path.basename(file));
        const sheet = await generateAnimationQaSheet(mediaPath, ep.id);
        const includeB64 = args.include_base64 !== false;
        return {
          ok: true,
          episode_id: ep.id,
          animation_id: file,
          produced_by: ep.produced_by || null,
          standard_version_at_claim: ep.standard_version_at_claim || null,
          scene_spec: ep.scene_spec || null,
          qa_sheet_url: `${baseUrl}${sheet.qa_sheet_url}`,
          sample_times_sec: sheet.sample_times_sec,
          duration_sec: sheet.duration_sec,
          width: sheet.width,
          height: sheet.height,
          aspect_ratio: sheet.aspect_ratio,
          qa_sheet_bytes: sheet.qa_sheet_bytes,
          ...(includeB64 ? { qa_sheet_mime: sheet.qa_sheet_mime, qa_sheet_base64: sheet.qa_sheet_base64 } : {}),
        };
      }

      case 'export_short': {
        const ep = episodeManager.get(args.episode_id);
        if (!ep) throw new Error(`Episode not found: ${args.episode_id}`);
        const animFile = ep.animation?.file || ep.animation_id;
        const audioFile = ep.audio?.file;
        if (!animFile || !audioFile) throw new Error('Episode must have both animation and audio attached.');
        const resp = await fetch(`http://127.0.0.1:${process.env.PORT || 3456}/api/v3/export-short`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(getMcpToken() ? { Authorization: `Bearer ${getMcpToken()}` } : {}),
          },
          body: JSON.stringify({
            audioFile,
            mediaFile: animFile,
            subtitles: ep.subtitles?.segments || [],
            templateId: ep.templateId || '',
            subtitleStyle: ep.subtitles?.style || null,
            startSec: Number(args.start_sec ?? 21),
            durationSec: Number(args.duration_sec ?? 45),
            cropAlign: args.crop_align || 'right',
            ctaText: args.cta_text || 'တရားတော်အပြည့်အစုံ ကြည့်ရန် ⬇',
            titleSlug: ep.englishSubtitle || ep.id,
          }),
        });
        const d = await resp.json();
        if (!resp.ok) throw new Error(d.error || 'export_short failed');
        return { ok: true, job_id: d.jobId, status: 'queued', note: 'Poll get_job(job_id) for final 9:16 MP4.' };
      }

      case 'update_youtube_metadata': {
        if (!youtubeManager) throw new Error('YouTube manager unavailable');
        const resp = await fetch(`http://127.0.0.1:${process.env.PORT || 3456}/api/youtube/update-metadata`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(getMcpToken() ? { Authorization: `Bearer ${getMcpToken()}` } : {}),
          },
          body: JSON.stringify({
            videoId: args.video_id,
            episodeId: args.episode_id || '',
            title: args.title,
            description: args.description,
            tags: args.tags,
          }),
        });
        const d = await resp.json();
        if (!resp.ok) throw new Error(d.error || 'update_youtube_metadata failed');
        return d;
      }

      case 'publish_youtube_unlisted': {
        if (!youtubeManager) throw new Error('YouTube manager unavailable');
        const ep = episodeManager.get(args.episode_id);
        if (!ep) throw new Error(`Episode not found: ${args.episode_id}`);
        const resp = await fetch(`http://127.0.0.1:${process.env.PORT || 3456}/api/youtube/upload`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(getMcpToken() ? { Authorization: `Bearer ${getMcpToken()}` } : {}),
          },
          body: JSON.stringify({
            episodeId: ep.id,
            title: args.title || ep.youtube?.title || `${ep.burmeseTitle} | ${ep.englishSubtitle || 'DHAMMA'}`,
            description: args.description || ep.youtube?.description || '',
            tags: args.tags || ep.youtube?.tags || '',
            visibility: 'unlisted',
            playlistId: args.playlist_id || ep.youtube?.playlistId || '',
            firstComment: args.first_comment || '',
          }),
        });
        const d = await resp.json();
        if (!resp.ok) throw new Error(d.error || 'YouTube upload start failed');
        return {
          ok: true,
          job_id: d.jobId,
          visibility: 'unlisted',
          note: 'Poll get_job(job_id) for YouTube Studio URL & copyright check.',
        };
      }

      case 'import_audio_from_url': {
        const resp = await fetch(`http://127.0.0.1:${process.env.PORT || 3456}/api/import/audio-url`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(getMcpToken() ? { Authorization: `Bearer ${getMcpToken()}` } : {}),
          },
          body: JSON.stringify({
            url: args.url,
            name: args.name || '',
            episodeId: args.episode_id || '',
            backupToDrive: args.backup_to_drive !== false,
          }),
        });
        const d = await resp.json();
        if (!resp.ok) throw new Error(d.error || 'import_audio_from_url failed');
        return d;
      }

      case 'verify_audio': {
        const resp = await fetch(`http://127.0.0.1:${process.env.PORT || 3456}/api/audio/verify`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(getMcpToken() ? { Authorization: `Bearer ${getMcpToken()}` } : {}),
          },
          body: JSON.stringify({
            audioFile: args.audio_id,
            episodeId: args.episode_id || '',
            expectedTitle: args.expected_title || '',
          }),
        });
        const d = await resp.json();
        if (!resp.ok) throw new Error(d.error || 'verify_audio failed');
        return d;
      }

      case 'generate_ai_srt': {
        const ep = args.episode_id ? episodeManager.get(args.episode_id) : null;
        const audioFile = args.audio_id || ep?.audio?.file || '';
        if (!audioFile) throw new Error('audio_id or episode_id with attached audio is required.');
        const resp = await fetch(`http://127.0.0.1:${process.env.PORT || 3456}/api/ai/generate-srt`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(getMcpToken() ? { Authorization: `Bearer ${getMcpToken()}` } : {}),
          },
          body: JSON.stringify({
            audioFile,
            episodeId: ep?.id || args.episode_id || '',
            referenceText: ep?.referenceText || '',
            title: ep?.burmeseTitle || '',
            chunkMinutes: Number(args.chunk_minutes) || 2,
          }),
        });
        const d = await resp.json();
        if (!resp.ok) throw new Error(d.error || 'generate_ai_srt failed');
        return {
          ok: true,
          job_id: d.jobId,
          status: 'running',
          note: 'Poll get_job(job_id) until done; subtitles auto-save to the episode.',
        };
      }

      case 'generate_tts_voice': {
        const resp = await fetch(`http://127.0.0.1:${process.env.PORT || 3456}/api/tts/generate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(getMcpToken() ? { Authorization: `Bearer ${getMcpToken()}` } : {}),
          },
          body: JSON.stringify({
            text: args.text,
            episodeId: args.episode_id || '',
            voice: args.voice || 'my-MM-ThihaNeural',
            ratePercent: args.rate_percent ?? -8,
            pitchHz: args.pitch_hz ?? -2,
            masterPreset: args.master_preset || 'dhamma_clean',
          }),
        });
        const d = await resp.json();
        if (!resp.ok) throw new Error(d.error || 'generate_tts_voice failed');
        return {
          ok: true,
          job_id: d.jobId,
          status: 'running',
          note: 'Poll get_job(job_id) until done; MP3 + 0ms-synced subtitles auto-save to the episode.',
        };
      }

      case 'audit_and_fix_subtitles': {
        const ep = episodeManager.get(args.episode_id);
        if (!ep) throw new Error(`Episode not found: ${args.episode_id}`);
        const resp = await fetch(`http://127.0.0.1:${process.env.PORT || 3456}/api/subtitles/auto-fix`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(getMcpToken() ? { Authorization: `Bearer ${getMcpToken()}` } : {}),
          },
          body: JSON.stringify({
            episodeId: ep.id,
            applyAutoFix: args.apply_auto_fix !== false,
          }),
        });
        const d = await resp.json();
        if (!resp.ok) throw new Error(d.error || 'audit_and_fix_subtitles failed');
        return {
          ok: true,
          episode_id: ep.id,
          summary: d.summary,
          foreign_cues: d.foreign_cues || [],
          silent_cues: d.silent_cues,
          missing_speech_gaps: d.missing_speech_gaps,
          gaps_gt_3s: d.gaps_gt_3s || [],
          missing_ranges_gt_10s: d.missing_ranges_gt_10s || [],
          still_long_cues: d.still_long_cues,
          pali_dictionary: d.pali_dictionary || null,
          proofread_list_url: `${baseUrl}/api/episodes/${encodeURIComponent(ep.id)}/proofread-list`,
        };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  }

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
            serverInfo: { name: 'kyar-yeik-dhamma-studio-mcp', version: '2.0.0' },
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

  app.options('/mcp', (_, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Mcp-Session-Id, MCP-Protocol-Version');
    res.status(204).end();
  });

  app.delete('/mcp', (req, res) => {
    if (!verifyAuth(req, res)) return;
    res.status(204).end();
  });

  app.get('/mcp', (req, res) => {
    if (!verifyAuth(req, res)) return;
    res.status(405).json({ error: 'Use POST /mcp for Streamable HTTP MCP requests.' });
  });
}
