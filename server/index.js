import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import ffmpegPath from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import { generateAssContent, generateSrtContent, getDefaultMyanmarFont } from './subtitles.js';
import { transcribeAudioWithGemini, generateVisualWithGemini } from './ai.js';
import { attachMcpEndpoint, checkWhisperAvailable, runWhisperAlignForApi } from './mcp.js';
import { createDiskStore } from './store.js';
import { createProjectManager } from './projects.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');

// Load .env without requiring extra dependency
if (fs.existsSync(ENV_PATH)) {
  const lines = fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim();
    if (k && !(k in process.env)) process.env[k] = v;
  }
}

const UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');
const OUTPUTS_DIR = path.join(ROOT_DIR, 'outputs');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const CONFIG_PATH = path.join(ROOT_DIR, '.studio-config.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(OUTPUTS_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

const jobsStore = createDiskStore(path.join(DATA_DIR, 'jobs.json'), {});
const libraryStore = createDiskStore(path.join(DATA_DIR, 'library.json'), {});
const projectManager = createProjectManager(DATA_DIR);
const libraryMeta = libraryStore.read();
function persistLibrary() {
  libraryStore.write(libraryMeta);
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    }
  } catch {}
  return {};
}

function saveConfig(patch) {
  const next = { ...loadConfig(), ...patch };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

function getGeminiKey() {
  const cfg = loadConfig();
  return (cfg.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
}

function getMcpToken() {
  return (process.env.MCP_AUTH_TOKEN || '').trim();
}

const app = express();
const PORT = process.env.PORT || 3456;

app.use(cors());
app.use(express.json({ limit: '120mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));
app.use('/outputs', express.static(OUTPUTS_DIR));

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOADS_DIR),
  filename: (_, file, cb) => {
    const ext = path.extname(file.originalname) || '';
    const safeBase = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    cb(null, `${safeBase}${ext}`);
  },
});

const upload = multer({ storage, limits: { fileSize: 500 * 1024 * 1024 } });
const jobs = new Map(Object.entries(jobsStore.read()));
function persistJobs() {
  jobsStore.write(Object.fromEntries(jobs.entries()));
}

function probeDuration(filePath) {
  return new Promise((resolve) => {
    const proc = spawn(ffprobeStatic.path, [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]);
    let out = '';
    proc.stdout.on('data', (d) => (out += d.toString()));
    proc.on('close', () => {
      const val = parseFloat(out.trim());
      resolve(Number.isFinite(val) ? val : 0);
    });
    proc.on('error', () => resolve(0));
  });
}

function probeVideoInfo(filePath) {
  return new Promise((resolve) => {
    const proc = spawn(ffprobeStatic.path, [
      '-v',
      'error',
      '-show_entries',
      'format=duration:stream=width,height',
      '-of',
      'json',
      filePath,
    ]);
    let out = '';
    proc.stdout.on('data', (d) => (out += d.toString()));
    proc.on('close', () => {
      try {
        const parsed = JSON.parse(out);
        const dur = parseFloat(parsed?.format?.duration || '0');
        const vStream = (parsed?.streams || []).find((s) => s.width && s.height);
        resolve({
          durationSec: Number.isFinite(dur) ? Number(dur.toFixed(2)) : 0,
          resolution: vStream ? `${vStream.width}x${vStream.height}` : null,
          width: vStream?.width || null,
          height: vStream?.height || null,
        });
      } catch {
        resolve({ durationSec: 0, resolution: null, width: null, height: null });
      }
    });
    proc.on('error', () => resolve({ durationSec: 0, resolution: null, width: null, height: null }));
  });
}

function escapeFfmpegFilterPath(filePath) {
  return filePath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

function runFfmpeg(args, onProgress, durationSec) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, args, { windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      stderr += text;
      if (onProgress && durationSec > 0) {
        const match = text.match(/time=(\d+):(\d+):(\d+\.\d+)/);
        if (match) {
          const current =
            parseInt(match[1], 10) * 3600 +
            parseInt(match[2], 10) * 60 +
            parseFloat(match[3]);
          const pct = Math.min(99, Math.round((current / durationSec) * 100));
          onProgress(pct);
        }
      }
    });
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-800)}`));
    });
    proc.on('error', reject);
  });
}

app.get('/api/health', (_, res) => {
  res.json({
    ok: true,
    version: '2.0.0',
    ffmpeg: Boolean(ffmpegPath),
    ffprobe: Boolean(ffprobeStatic?.path),
    whisperConfigured: checkWhisperAvailable(),
  });
});

app.get('/api/config', (_, res) => {
  const key = getGeminiKey();
  res.json({
    hasGeminiKey: Boolean(key),
    maskedKey: key ? `${key.slice(0, 6)}...${key.slice(-4)}` : '',
  });
});

app.post('/api/config', (req, res) => {
  const { geminiApiKey } = req.body || {};
  if (typeof geminiApiKey === 'string') {
    saveConfig({ geminiApiKey: geminiApiKey.trim() });
  }
  const key = getGeminiKey();
  res.json({
    ok: true,
    hasGeminiKey: Boolean(key),
    maskedKey: key ? `${key.slice(0, 6)}...${key.slice(-4)}` : '',
  });
});

// Unified full library endpoint for Pro Studio Media Bin (includes Muse AI MCP uploads!)
app.get('/api/library', (_, res) => {
  try {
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
          filename: f,
          originalName: meta.title || meta.originalName || f,
          preset: meta.preset || '',
          url: `/uploads/${f}`,
          mediaType: 'video',
          duration: meta.duration_sec ?? 0,
          resolution: meta.resolution || '',
          size: stat.size,
          createdAt: stat.mtimeMs,
        });
      } else if (/\.(png|jpg|jpeg|webp)$/i.test(f)) {
        images.push({
          filename: f,
          originalName: meta.originalName || f,
          url: `/uploads/${f}`,
          mediaType: 'image',
          width: meta.width || null,
          height: meta.height || null,
          size: stat.size,
          createdAt: stat.mtimeMs,
        });
      } else if (/\.(mp3|wav|m4a|ogg|aac)$/i.test(f)) {
        audios.push({
          filename: f,
          originalName: meta.originalName || f,
          url: `/uploads/${f}`,
          duration: meta.duration_sec ?? 0,
          size: stat.size,
          createdAt: stat.mtimeMs,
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
            name: f,
            url: `/outputs/${dir}/${f}`,
            relPath: `${dir}/${f}`,
            size: stat.size,
            createdAt: stat.mtimeMs,
          });
        } else if (/thumb.*\.png$/i.test(f)) {
          thumbnails.push({
            id: `${dir}/${f}`,
            name: f,
            url: `/outputs/${dir}/${f}`,
            size: stat.size,
            createdAt: stat.mtimeMs,
          });
        }
      }
    }
    animations.sort((a, b) => b.createdAt - a.createdAt);
    images.sort((a, b) => b.createdAt - a.createdAt);
    audios.sort((a, b) => b.createdAt - a.createdAt);
    videos.sort((a, b) => b.createdAt - a.createdAt);
    thumbnails.sort((a, b) => b.createdAt - a.createdAt);
    res.json({ animations, images, audios, videos, thumbnails });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Local faster-whisper transcription + forced alignment for Web UI (zero API key!)
app.post('/api/whisper/transcribe', async (req, res) => {
  const { audioFile, referenceText = '', maxChars = 60 } = req.body || {};
  if (!audioFile) return res.status(400).json({ error: 'audioFile is required.' });
  const audioPath = path.join(UPLOADS_DIR, path.basename(audioFile));
  if (!fs.existsSync(audioPath)) return res.status(404).json({ error: 'Audio file not found.' });
  try {
    const result = await runWhisperAlignForApi({
      audioPath,
      referenceText,
      maxChars,
      tempDir: OUTPUTS_DIR,
    });
    res.json({
      mode: result.mode,
      model: result.model,
      duration: result.duration,
      subtitles: (result.segments || []).map((s, i) => ({
        id: `wh-${Date.now()}-${i}`,
        start: s.start,
        end: s.end,
        pali: s.text,
        en: '',
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

app.get('/api/jobs', (_, res) => {
  const list = Array.from(jobs.values()).reverse().slice(0, 30);
  res.json({ jobs: list });
});

// ===== PROJECT MANAGER ENDPOINTS =====
app.get('/api/projects', (_, res) => {
  res.json({ projects: projectManager.list() });
});

app.post('/api/projects', (req, res) => {
  const project = projectManager.create(req.body || {});
  res.json({ project });
});

app.get('/api/projects/:id', (req, res) => {
  const project = projectManager.get(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  res.json({ project });
});

app.put('/api/projects/:id', (req, res) => {
  const project = projectManager.update(req.params.id, req.body || {});
  if (!project) return res.status(404).json({ error: 'Project not found' });
  res.json({ project });
});

app.delete('/api/projects/:id', (req, res) => {
  const ok = projectManager.remove(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Project not found' });
  res.json({ ok: true });
});

// ===== IMPORT MEDIA / AUDIO DIRECTLY FROM URL =====
app.post('/api/import/url', async (req, res) => {
  const { url, kind = 'auto', fileName = '' } = req.body || {};
  if (!url || !/^https?:\/\//i.test(String(url).trim())) {
    return res.status(400).json({ error: 'Valid http/https URL is required.' });
  }
  try {
    const resp = await fetch(String(url).trim());
    if (!resp.ok) throw new Error(`Download failed (HTTP ${resp.status})`);
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    const urlPath = new URL(String(url).trim()).pathname;
    let ext = path.extname(fileName || urlPath).toLowerCase();
    if (!ext) {
      if (ct.includes('audio/mpeg') || ct.includes('mp3')) ext = '.mp3';
      else if (ct.includes('audio/wav')) ext = '.wav';
      else if (ct.includes('audio/')) ext = '.m4a';
      else if (ct.includes('video/')) ext = '.mp4';
      else if (ct.includes('image/png')) ext = '.png';
      else if (ct.includes('image/webp')) ext = '.webp';
      else if (ct.includes('image/')) ext = '.jpg';
      else ext = kind === 'audio' ? '.mp3' : '.mp4';
    }
    const isAudio = kind === 'audio' || /\.(mp3|wav|m4a|ogg|aac)$/i.test(ext);
    const isVideo = /\.(mp4|mov|webm|mkv)$/i.test(ext);
    const prefix = isAudio ? 'audio' : isVideo ? 'anim' : 'img';
    const safeId = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}${ext}`;
    const dest = path.join(UPLOADS_DIR, safeId);
    fs.writeFileSync(dest, Buffer.from(await resp.arrayBuffer()));

    const stat = fs.statSync(dest);
    const orig = fileName || path.basename(urlPath) || safeId;
    if (isAudio) {
      const duration = await probeDuration(dest);
      libraryMeta[safeId] = {
        id: safeId,
        kind: 'audio',
        originalName: orig,
        duration_sec: Number(duration.toFixed(2)),
        file_size_bytes: stat.size,
        created_at: new Date().toISOString(),
      };
      persistLibrary();
      return res.json({
        filename: safeId,
        originalName: orig,
        url: `/uploads/${safeId}`,
        mediaType: 'audio',
        duration: Number(duration.toFixed(2)),
        size: stat.size,
      });
    } else {
      const vinfo = await probeVideoInfo(dest);
      libraryMeta[safeId] = {
        id: safeId,
        kind: isVideo ? 'animation' : 'image',
        originalName: orig,
        duration_sec: vinfo.durationSec,
        resolution: vinfo.resolution,
        width: vinfo.width,
        height: vinfo.height,
        file_size_bytes: stat.size,
        created_at: new Date().toISOString(),
      };
      persistLibrary();
      return res.json({
        filename: safeId,
        originalName: orig,
        url: `/uploads/${safeId}`,
        mediaType: isVideo ? 'video' : 'image',
        duration: vinfo.durationSec,
        resolution: vinfo.resolution,
        width: vinfo.width,
        height: vinfo.height,
        size: stat.size,
      });
    }
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// ===== MULTI-TRACK CAPCUT-STYLE PROJECT RENDERER =====
app.post('/api/projects/:id/render', async (req, res) => {
  const project = projectManager.get(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const vClips = project.tracks?.video || [];
  const aClips = project.tracks?.audio || [];
  const tClips = project.tracks?.text || [];

  if (vClips.length === 0) {
    return res.status(400).json({ error: 'Add at least one video or image clip to track V1 before exporting.' });
  }

  const mainVideo = vClips[0];
  const mediaPath = path.join(UPLOADS_DIR, path.basename(mainVideo.mediaId));
  if (!fs.existsSync(mediaPath)) {
    return res.status(404).json({ error: `Media file missing: ${mainVideo.mediaId}` });
  }

  const voiceClip = aClips.find((c) => c.track === 'A1') || aClips[0] || null;
  const musicClip = aClips.find((c) => c.track === 'A2') || null;
  const voicePath = voiceClip ? path.join(UPLOADS_DIR, path.basename(voiceClip.mediaId)) : null;
  const musicPath = musicClip ? path.join(UPLOADS_DIR, path.basename(musicClip.mediaId)) : null;

  const jobId = `export-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const jobDir = path.join(OUTPUTS_DIR, jobId);
  fs.mkdirSync(jobDir, { recursive: true });

  const jobState = {
    id: jobId,
    projectId: project.id,
    status: 'processing',
    stage: 'Preparing multi-track timeline...',
    progress: 5,
    outputs: {},
    meta: {},
    error: null,
  };
  jobs.set(jobId, jobState);
  persistJobs();
  res.json({ jobId });

  (async () => {
    try {
      const W = project.width || 1920;
      const H = project.height || 1080;
      const fps = project.fps || 30;
      const isVideo = mainVideo.mediaType === 'video' || /\.(mp4|mov|webm|mkv)$/i.test(mainVideo.mediaId);

      let singleAudioDur = 0;
      if (voicePath && fs.existsSync(voicePath)) {
        singleAudioDur = (await probeDuration(voicePath)) || voiceClip.duration || 30;
      }
      const rounds = Math.max(1, Math.min(30, Number(voiceClip?.rounds || 1)));
      const clipDur = isVideo ? (await probeDuration(mediaPath)) || mainVideo.duration || 10 : mainVideo.duration || 15;
      const totalDur = singleAudioDur > 0 ? singleAudioDur * rounds : Math.max(3, mainVideo.duration || clipDur);

      const safeSlug = project.name.replace(/[^a-zA-Z0-9-_]/g, '_') || 'project';
      const outName = `${safeSlug}_${W}x${H}.mp4`;
      const outPath = path.join(jobDir, outName);

      // Build ASS captions for text track
      const hasText = tClips.some((t) => (t.text || t.pali) && t.end > t.start);
      const assPath = path.join(jobDir, 'captions.ass');
      if (hasText) {
        const firstT = tClips[0] || {};
        fs.writeFileSync(
          assPath,
          generateAssContent(
            tClips.map((t) => ({ start: t.start, end: t.end, pali: t.text || t.pali, en: t.en || '' })),
            {
              width: W,
              height: H,
              fontName: getDefaultMyanmarFont(),
              fontSize: Number(firstT.fontSize) || Math.round(H * 0.048),
              marginV: Math.round(H * 0.07),
              stylePreset: firstT.bgStyle || 'sacred-box',
              rounds,
              roundDuration: singleAudioDur || totalDur,
            }
          ),
          'utf8'
        );
      }

      // Build video filter chain (scale, speed, color eq, vignette, captions, fade in/out)
      const vFilters = [
        `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=${fps}`,
      ];
      const spd = Number(mainVideo.speed || 1);
      if (isVideo && spd !== 1 && spd >= 0.5 && spd <= 2) {
        vFilters.push(`setpts=${(1 / spd).toFixed(3)}*PTS`);
      }
      const br = Number(mainVideo.brightness || 0);
      const ct = Number(mainVideo.contrast || 1);
      const sat = Number(mainVideo.saturation || 1);
      if (br !== 0 || ct !== 1 || sat !== 1) {
        vFilters.push(`eq=brightness=${br.toFixed(2)}:contrast=${ct.toFixed(2)}:saturation=${sat.toFixed(2)}`);
      }
      if (mainVideo.vignette) {
        vFilters.push('vignette=PI/5');
      }
      if (hasText) {
        vFilters.push(`ass='${escapeFfmpegFilterPath(assPath)}'`);
      }
      const fadeIn = Number(project.exportSettings?.fadeInSec ?? 1.0);
      const fadeOut = Number(project.exportSettings?.fadeOutSec ?? 1.5);
      if (fadeIn > 0) vFilters.push(`fade=t=in:st=0:d=${fadeIn}`);
      if (fadeOut > 0 && totalDur > fadeOut + 0.5) {
        vFilters.push(`fade=t=out:st=${(totalDur - fadeOut).toFixed(2)}:d=${fadeOut}`);
      }

      const ffArgs = ['-y'];
      if (isVideo) {
        if (Number(mainVideo.trimStart || 0) > 0) ffArgs.push('-ss', String(mainVideo.trimStart));
        ffArgs.push('-stream_loop', '-1', '-i', mediaPath);
      } else {
        ffArgs.push('-loop', '1', '-framerate', String(fps), '-i', mediaPath);
      }

      const hasVoice = Boolean(voicePath && fs.existsSync(voicePath));
      const hasMusic = Boolean(musicPath && fs.existsSync(musicPath));

      if (hasVoice) {
        if (rounds > 1) ffArgs.push('-stream_loop', String(rounds - 1));
        ffArgs.push('-i', voicePath);
      }
      if (hasMusic) {
        ffArgs.push('-stream_loop', '-1', '-i', musicPath);
      }

      const filterParts = [`[0:v]${vFilters.join(',')}[vout]`];
      let audioMap = null;

      if (hasVoice && hasMusic) {
        const vVol = Number(voiceClip?.volume ?? 1).toFixed(2);
        const mVol = Number(musicClip?.volume ?? 0.25).toFixed(2);
        const postA = [];
        if (project.exportSettings?.normalizeAudio !== false) postA.push('loudnorm=I=-16:TP=-1.5:LRA=11');
        if (fadeIn > 0) postA.push(`afade=t=in:st=0:d=${fadeIn}`);
        if (fadeOut > 0 && totalDur > fadeOut + 0.5) postA.push(`afade=t=out:st=${(totalDur - fadeOut).toFixed(2)}:d=${fadeOut}`);
        filterParts.push(`[1:a]volume=${vVol}[a1]`);
        filterParts.push(`[2:a]volume=${mVol}[a2]`);
        filterParts.push(`[a1][a2]amix=inputs=2:duration=first:dropout_transition=2${postA.length ? ',' + postA.join(',') : ''}[aout]`);
        audioMap = '[aout]';
      } else if (hasVoice) {
        const vVol = Number(voiceClip?.volume ?? 1).toFixed(2);
        const aChain = [`volume=${vVol}`];
        if (project.exportSettings?.normalizeAudio !== false) aChain.push('loudnorm=I=-16:TP=-1.5:LRA=11');
        if (fadeIn > 0) aChain.push(`afade=t=in:st=0:d=${fadeIn}`);
        if (fadeOut > 0 && totalDur > fadeOut + 0.5) aChain.push(`afade=t=out:st=${(totalDur - fadeOut).toFixed(2)}:d=${fadeOut}`);
        filterParts.push(`[1:a]${aChain.join(',')}[aout]`);
        audioMap = '[aout]';
      } else if (hasMusic) {
        const mVol = Number(musicClip?.volume ?? 0.6).toFixed(2);
        const aChain = [`volume=${mVol}`];
        if (fadeIn > 0) aChain.push(`afade=t=in:st=0:d=${fadeIn}`);
        if (fadeOut > 0 && totalDur > fadeOut + 0.5) aChain.push(`afade=t=out:st=${(totalDur - fadeOut).toFixed(2)}:d=${fadeOut}`);
        filterParts.push(`[1:a]${aChain.join(',')}[aout]`);
        audioMap = '[aout]';
      }

      ffArgs.push('-filter_complex', filterParts.join(';'), '-map', '[vout]');
      if (audioMap) {
        ffArgs.push('-map', audioMap, '-c:a', 'aac', '-b:a', '160k');
      } else {
        ffArgs.push('-an');
      }

      ffArgs.push(
        '-t',
        String(Number(totalDur.toFixed(2))),
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        outPath
      );

      jobState.stage = `Exporting ${W}x${H} @ ${fps}fps MP4...`;
      persistJobs();

      await runFfmpeg(
        ffArgs,
        (pct) => {
          jobState.progress = Math.min(99, Math.max(8, pct));
          persistJobs();
        },
        totalDur
      );

      const stat = fs.statSync(outPath);
      const vinfo = await probeVideoInfo(outPath);
      jobState.status = 'done';
      jobState.stage = 'Export Complete!';
      jobState.progress = 100;
      jobState.outputs = {
        finalVideoUrl: `/outputs/${jobId}/${outName}`,
        finalVideoRel: `${jobId}/${outName}`,
      };
      jobState.meta = {
        fileSizeBytes: stat.size,
        durationSec: vinfo.durationSec,
        resolution: `${W}x${H}`,
      };
      persistJobs();
    } catch (err) {
      jobState.status = 'error';
      jobState.error = err.message || String(err);
      jobState.stage = 'Export Failed';
      persistJobs();
    }
  })();
});

// List saved animations & images in uploads/
app.get('/api/library/animations', async (_, res) => {
  try {
    const files = fs.readdirSync(UPLOADS_DIR);
    const items = [];
    for (const f of files) {
      const ext = path.extname(f).toLowerCase();
      const isVideo = ['.mp4', '.mov', '.webm', '.mkv'].includes(ext);
      const isImage = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext);
      if (!isVideo && !isImage) continue;
      const fullPath = path.join(UPLOADS_DIR, f);
      const stat = fs.statSync(fullPath);
      items.push({
        filename: f,
        originalName: f,
        url: `/uploads/${f}`,
        mediaType: isVideo ? 'video' : 'image',
        createdAt: stat.mtimeMs,
      });
    }
    items.sort((a, b) => b.createdAt - a.createdAt);
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/upload/audio', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No audio file uploaded' });
  const duration = await probeDuration(req.file.path);
  res.json({
    filename: req.file.filename,
    originalName: req.file.originalname,
    url: `/uploads/${req.file.filename}`,
    duration,
  });
});

app.post('/api/upload/media', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No media file uploaded' });
  const isVideo = req.file.mimetype.startsWith('video/');
  const duration = isVideo ? await probeDuration(req.file.path) : 0;
  res.json({
    filename: req.file.filename,
    originalName: req.file.originalname,
    url: `/uploads/${req.file.filename}`,
    mediaType: isVideo ? 'video' : 'image',
    duration,
  });
});

// Module 1: Direct AI Animation / Scene Generation via Gemini API (Veo 2 / Imagen 3)
app.post('/api/ai/generate-animation', async (req, res) => {
  const { prompt, mode = 'video' } = req.body || {};
  if (!prompt || !prompt.trim()) {
    return res.status(400).json({ error: 'Prompt is required.' });
  }
  const apiKey = getGeminiKey();
  if (!apiKey) {
    return res.status(400).json({ error: 'GEMINI_API_KEY မထည့်ရသေးပါ။ ညာဘက်အပေါ် Settings မှာ ထည့်ပေးပါ။' });
  }

  try {
    const result = await generateVisualWithGemini({
      prompt: prompt.trim(),
      mode,
      apiKey,
      outDir: UPLOADS_DIR,
    });
    const fullPath = path.join(UPLOADS_DIR, result.filename);
    const duration = result.mediaType === 'video' ? await probeDuration(fullPath) : 0;
    res.json({
      filename: result.filename,
      originalName: result.filename,
      url: `/uploads/${result.filename}`,
      mediaType: result.mediaType,
      duration,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// Module 2: Direct AI Audio Transcription & Timestamp Alignment via Gemini 2.5 Flash
app.post('/api/ai/transcribe', async (req, res) => {
  const { audioFile, hintText = '' } = req.body || {};
  if (!audioFile) return res.status(400).json({ error: 'audioFile is required.' });
  const audioPath = path.join(UPLOADS_DIR, path.basename(audioFile));
  if (!fs.existsSync(audioPath)) return res.status(404).json({ error: 'Audio file not found.' });

  const apiKey = getGeminiKey();
  if (!apiKey) {
    return res.status(400).json({ error: 'GEMINI_API_KEY မထည့်ရသေးပါ။ ညာဘက်အပေါ် Settings မှာ ထည့်ပေးပါ။' });
  }

  try {
    const subtitles = await transcribeAudioWithGemini(audioPath, apiKey, hintText);
    res.json({ subtitles });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// Module 3: Clean Video Composer (Animation + Audio + Animated Burmese Subtitles + Rounds)
app.post('/api/render', async (req, res) => {
  const {
    audioFile,
    mediaFile,
    mediaType = 'video',
    subtitles = [],
    stylePreset = 'golden-glow',
    fontName = 'Myanmar Text',
    fontSize = 54,
    rounds = 1,
    kenBurns = true,
    resolution = '1080p',
    titleSlug = 'dhamma-video',
  } = req.body || {};

  if (!audioFile || !mediaFile) {
    return res.status(400).json({ error: 'Both audioFile and mediaFile are required.' });
  }

  const audioPath = path.join(UPLOADS_DIR, path.basename(audioFile));
  const mediaPath = path.join(UPLOADS_DIR, path.basename(mediaFile));
  if (!fs.existsSync(audioPath) || !fs.existsSync(mediaPath)) {
    return res.status(404).json({ error: 'Uploaded audio or media file not found.' });
  }

  const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const jobDir = path.join(OUTPUTS_DIR, jobId);
  fs.mkdirSync(jobDir, { recursive: true });

  const jobState = {
    id: jobId,
    status: 'processing',
    stage: 'Preparing Burmese subtitles & video stream...',
    progress: 5,
    outputs: {},
    error: null,
  };
  jobs.set(jobId, jobState);
  res.json({ jobId });

  (async () => {
    try {
      const duration = (await probeDuration(audioPath)) || 120;
      const is720 = resolution === '720p';
      const width = is720 ? 1280 : 1920;
      const height = is720 ? 720 : 1080;
      const scaledFontSize = is720 ? Math.round(fontSize * 0.72) : fontSize;

      const assPath = path.join(jobDir, 'subtitles_my.ass');
      const assContent = generateAssContent(subtitles, {
        width,
        height,
        fontName,
        fontSize: scaledFontSize,
        marginV: is720 ? 48 : 72,
        stylePreset,
      });
      fs.writeFileSync(assPath, assContent, 'utf8');

      const safeSlug = titleSlug.replace(/[^a-zA-Z0-9-_]/g, '_') || 'dhamma';
      const totalRounds = Math.max(1, Math.min(30, Number(rounds) || 1));

      const enSrtPath = path.join(jobDir, `${safeSlug}_en.srt`);
      const mySrtPath = path.join(jobDir, `${safeSlug}_my.srt`);
      fs.writeFileSync(enSrtPath, generateSrtContent(subtitles, 'en', totalRounds, duration), 'utf8');
      fs.writeFileSync(mySrtPath, generateSrtContent(subtitles, 'pali', totalRounds, duration), 'utf8');

      const singleOutPath = path.join(jobDir, `${safeSlug}_1round.mp4`);
      const escapedAss = escapeFfmpegFilterPath(assPath);

      const filterSteps = [];
      if (mediaType === 'video') {
        filterSteps.push(
          `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`
        );
      } else {
        if (kenBurns) {
          const totalFrames = Math.ceil(duration * 24);
          filterSteps.push(
            `scale=${Math.round(width * 1.12)}:${Math.round(height * 1.12)}:force_original_aspect_ratio=increase,crop=${Math.round(width * 1.12)}:${Math.round(height * 1.12)},zoompan=z='1+0.06*sin(on/${Math.max(240, totalFrames)}*PI)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=${width}x${height}:fps=24`
          );
        } else {
          filterSteps.push(
            `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1`
          );
        }
      }

      if (subtitles.some((s) => s.pali && s.end > s.start)) {
        filterSteps.push(
          `drawbox=x=0:y=${Math.round(height * 0.80)}:w=${width}:h=${Math.round(height * 0.20)}:color=black@0.35:t=fill`
        );
        filterSteps.push(`ass='${escapedAss}'`);
      }

      const args = ['-y'];
      if (mediaType === 'video') {
        args.push('-stream_loop', '-1', '-i', mediaPath);
      } else {
        args.push('-loop', '1', '-framerate', '24', '-i', mediaPath);
      }

      args.push(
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

      jobState.stage = 'Rendering clean video with Burmese subtitles...';
      await runFfmpeg(
        args,
        (pct) => {
          jobState.progress = totalRounds > 1 ? Math.round(pct * 0.9) : pct;
        },
        duration
      );

      jobState.outputs.singleVideoUrl = `/outputs/${jobId}/${path.basename(singleOutPath)}`;
      jobState.outputs.singleVideoRel = `${jobId}/${path.basename(singleOutPath)}`;
      jobState.outputs.enSrtUrl = `/outputs/${jobId}/${path.basename(enSrtPath)}`;
      jobState.outputs.mySrtUrl = `/outputs/${jobId}/${path.basename(mySrtPath)}`;

      if (totalRounds > 1) {
        jobState.stage = `Instant-looping ${totalRounds} rounds (0% CPU stream copy)...`;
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
        jobState.outputs.multiVideoRel = `${jobId}/${path.basename(multiOutPath)}`;
      }

      jobState.status = 'done';
      jobState.stage = 'Video Ready for Review!';
      jobState.progress = 100;
    } catch (err) {
      jobState.status = 'error';
      jobState.error = err.message || String(err);
      jobState.stage = 'Failed';
    }
  })();
});

// Module 4: Separate Logo / Watermark Branding step on an approved video
app.post('/api/apply-watermark', async (req, res) => {
  const {
    videoRelPath,
    logoFile,
    position = 'top-right',
    opacity = 0.75,
    scaleWidth = 140,
  } = req.body || {};

  if (!videoRelPath || !logoFile) {
    return res.status(400).json({ error: 'videoRelPath and logoFile are required.' });
  }

  const safeVideoPath = path.resolve(OUTPUTS_DIR, videoRelPath);
  if (!safeVideoPath.startsWith(OUTPUTS_DIR) || !fs.existsSync(safeVideoPath)) {
    return res.status(404).json({ error: 'Approved video not found.' });
  }
  const logoPath = path.join(UPLOADS_DIR, path.basename(logoFile));
  if (!fs.existsSync(logoPath)) {
    return res.status(404).json({ error: 'Logo image not found.' });
  }

  const jobId = `brand-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const outName = path.basename(safeVideoPath, '.mp4') + '_branded.mp4';
  const outPath = path.join(path.dirname(safeVideoPath), outName);
  const relDir = path.relative(OUTPUTS_DIR, path.dirname(safeVideoPath)).replace(/\\/g, '/');

  const jobState = {
    id: jobId,
    status: 'processing',
    stage: 'Applying clean logo watermark...',
    progress: 10,
    outputs: {},
    error: null,
  };
  jobs.set(jobId, jobState);
  res.json({ jobId });

  (async () => {
    try {
      const duration = (await probeDuration(safeVideoPath)) || 120;
      const pad = 36;
      const posMap = {
        'top-right': `W-w-${pad}:${pad}`,
        'top-left': `${pad}:${pad}`,
        'bottom-right': `W-w-${pad}:H-h-${pad}`,
        'bottom-left': `${pad}:H-h-${pad}`,
      };
      const coords = posMap[position] || posMap['top-right'];
      const alpha = Math.max(0.1, Math.min(1, Number(opacity) || 0.75));
      const w = Math.max(48, Math.min(360, Number(scaleWidth) || 140));

      const filterComplex = `[1:v]scale=${w}:-1,format=rgba,colorchannelmixer=aa=${alpha}[wm];[0:v][wm]overlay=${coords}[v]`;

      await runFfmpeg(
        [
          '-y',
          '-i',
          safeVideoPath,
          '-i',
          logoPath,
          '-filter_complex',
          filterComplex,
          '-map',
          '[v]',
          '-map',
          '0:a:0',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '20',
          '-c:a',
          'copy',
          '-movflags',
          '+faststart',
          outPath,
        ],
        (pct) => {
          jobState.progress = pct;
        },
        duration
      );

      jobState.status = 'done';
      jobState.stage = 'Branded Video Complete!';
      jobState.progress = 100;
      jobState.outputs.brandedVideoUrl = `/outputs/${relDir}/${outName}`;
    } catch (err) {
      jobState.status = 'error';
      jobState.error = err.message || String(err);
      jobState.stage = 'Failed';
    }
  })();
});

app.get('/api/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});

attachMcpEndpoint(app, {
  UPLOADS_DIR,
  OUTPUTS_DIR,
  jobs,
  persistJobs,
  libraryMeta,
  persistLibrary,
  projectManager,
  probeDuration,
  probeVideoInfo,
  runFfmpeg,
  escapeFfmpegFilterPath,
  getMcpToken,
});

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (_, res) => res.sendFile(path.join(DIST_DIR, 'index.html')));
}

app.listen(PORT, () => {
  console.log(`Kyar Yeik Dhamma Studio server running at http://localhost:${PORT}`);
});
