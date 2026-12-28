import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import ffmpegPath from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import { generateAssContent, generateSrtContent, getDefaultMyanmarFont } from './subtitles.js';
import { transcribeAudioWithGemini, generateVisualWithGemini } from './ai.js';
import { splitAudioIntoChunks, generateAiSrtForAudio, retranscribeAudioRange, verifyAudioWithGemini } from './aiSrt.js';
import { auditAndFixSubtitles, fillMissingSpeechGapsWithAi, cleanAndProofreadPaliSubtitles, auditForeignCharsInSegments } from './subAudit.js';
import { proofreadPaliDictionary, formatProofreadReportText } from './paliDict.js';
import { attachMcpEndpoint, checkWhisperAvailable, runWhisperAlignForApi, renderThumbnailV3 } from './mcp.js';
import { attachMcpOAuth } from './mcpOAuth.js';
import { createDiskStore } from './store.js';
import { createProjectManager } from './projects.js';
import { createTemplateManager } from './templates.js';
import { createEpisodeManager } from './episodes.js';
import { createYouTubeManager } from './youtube.js';
import { createGoogleDriveManager } from './gdrive.js';
import { createRevisionWebhookManager } from './webhooks.js';
import { buildAudioMasterFilterComplex } from './audioMaster.js';
import { generateBurmeseTtsAndSrt, TTS_VOICES } from './ttsGenerator.js';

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
const templateManager = createTemplateManager(DATA_DIR);
const revisionWebhookManager = createRevisionWebhookManager(DATA_DIR, {
  getConfig: loadConfig,
});
const episodeManager = createEpisodeManager(DATA_DIR, {
  onRevisionQueued: (ep, meta) => {
    revisionWebhookManager.dispatchRevisionWebhook(ep, meta).catch(() => {});
  },
});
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

function getAdminPassword() {
  return (process.env.STUDIO_ADMIN_PASSWORD || '').trim();
}

const SESSION_SECRET = crypto
  .createHash('sha256')
  .update(getAdminPassword() || getMcpToken() || 'dhamma-studio-session')
  .digest('hex');

function signAdminSession(expMs) {
  const payload = `admin.${expMs}`;
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyAdminCookie(cookieHeader = '') {
  const pw = getAdminPassword();
  if (!pw) return true; // Auth disabled until STUDIO_ADMIN_PASSWORD is set in .env
  const match = String(cookieHeader || '').match(/(?:^|;\s*)dhamma_admin=([^;]+)/);
  if (!match) return false;
  const parts = decodeURIComponent(match[1]).split('.');
  if (parts.length !== 3 || parts[0] !== 'admin') return false;
  const expMs = Number(parts[1]);
  if (!expMs || Date.now() > expMs) return false;
  const expected = signAdminSession(expMs);
  const a = Buffer.from(decodeURIComponent(match[1]), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const app = express();
const PORT = process.env.PORT || 3456;

app.use(cors());
app.use(express.json({ limit: '160mb' }));
app.use(express.urlencoded({ extended: true }));

// Admin Auth endpoints (public)
app.get('/api/auth/status', (req, res) => {
  const required = Boolean(getAdminPassword());
  res.json({
    required,
    authenticated: required ? verifyAdminCookie(req.headers.cookie) : true,
  });
});

app.post('/api/auth/login', (req, res) => {
  const pw = getAdminPassword();
  if (!pw) return res.json({ ok: true, authenticated: true });
  const supplied = String(req.body?.password || '');
  const a = Buffer.from(supplied, 'utf8');
  const b = Buffer.from(pw, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ ok: false, error: 'Invalid admin password' });
  }
  const expMs = Date.now() + 14 * 24 * 60 * 60 * 1000;
  const token = signAdminSession(expMs);
  res.setHeader(
    'Set-Cookie',
    `dhamma_admin=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${14 * 86400}`
  );
  res.json({ ok: true, authenticated: true });
});

app.post('/api/auth/logout', (_, res) => {
  res.setHeader('Set-Cookie', 'dhamma_admin=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  res.json({ ok: true });
});

// Protect /api/* when STUDIO_ADMIN_PASSWORD is set (keep public hook, health, oauth callback, auth open!)
app.use('/api', (req, res, next) => {
  if (!getAdminPassword()) return next();
  const openPaths = ['/health', '/production-queue/status', '/youtube/oauth2callback', '/auth/status', '/auth/login', '/auth/logout'];
  if (openPaths.includes(req.path)) return next();
  if (verifyAdminCookie(req.headers.cookie)) return next();
  // Also allow Bearer MCP token for server-to-server calls
  const authH = String(req.headers.authorization || '');
  const mcpTok = getMcpToken();
  if (mcpTok && authH === `Bearer ${mcpTok}`) return next();
  return res.status(401).json({ error: 'Admin login required' });
});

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
    version: '3.0.0',
    ffmpeg: Boolean(ffmpegPath),
    ffprobe: Boolean(ffprobeStatic?.path),
    whisperConfigured: checkWhisperAvailable(),
  });
});

// ===== DIRECT ATTACHMENT DOWNLOAD (NO CLOUDFLARE 403) =====
app.get('/api/download', (req, res) => {
  const rel = String(req.query.file || '');
  if (!rel.startsWith('/outputs/') && !rel.startsWith('/uploads/')) {
    return res.status(400).json({ error: 'Invalid file parameter' });
  }
  const baseDir = rel.startsWith('/uploads/') ? UPLOADS_DIR : OUTPUTS_DIR;
  const subPath = rel.replace(/^\/(outputs|uploads)\//, '');
  const fullPath = path.resolve(baseDir, subPath);
  if (!fullPath.startsWith(baseDir) || !fs.existsSync(fullPath)) {
    return res.status(404).json({ error: 'File not found' });
  }
  res.download(fullPath, path.basename(fullPath));
});

// ===== V3 TEMPLATE MANAGER ENDPOINTS =====
app.get('/api/templates', (_, res) => {
  res.json({ templates: templateManager.list() });
});

app.post('/api/templates', (req, res) => {
  const template = templateManager.create(req.body || {});
  res.json({ template });
});

app.put('/api/templates/:id', (req, res) => {
  const template = templateManager.update(req.params.id, req.body || {});
  if (!template) return res.status(404).json({ error: 'Template not found' });
  res.json({ template });
});

app.delete('/api/templates/:id', (req, res) => {
  const ok = templateManager.remove(req.params.id);
  if (!ok) return res.status(400).json({ error: 'Cannot delete template' });
  res.json({ ok: true });
});

// ===== V3 EPISODE PRODUCTION QUEUE ENDPOINTS =====
// Public read-only status endpoint for 60s lightweight Hooks (no auth, no cache, strict 6 fields, 60 req/min/IP)
const hookRateBuckets = new Map();
app.get('/api/production-queue/status', (req, res) => {
  const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.ip || 'unknown')
    .split(',')[0]
    .trim();
  const now = Date.now();
  const bucket = hookRateBuckets.get(ip);
  if (!bucket || now - bucket.winStart > 60_000) {
    hookRateBuckets.set(ip, { winStart: now, count: 1 });
  } else {
    bucket.count += 1;
    if (bucket.count > 60) {
      return res.status(429).json({ error: 'Rate limit exceeded (max 60 req/min)' });
    }
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const episodes = episodeManager
    .listReadOnly()
    .filter(
      (e) =>
        !e.skipped &&
        !e.needs_attention &&
        (e.production_status === 'pending' || e.production_status === 'uploaded')
    )
    .map((e) => ({
      episode_id: e.id,
      production_status: e.production_status,
      assigned_to: e.assigned_to || null,
      produced_by: e.produced_by || null,
      queued_at: e.queued_at || null,
      attempt_count: Number(e.attempt_count) || 0,
    }));

  res.json({
    generated_at: new Date().toISOString(),
    standard_version: episodeManager.getProductionStandard().version,
    episodes,
  });
});

// Global Production Standard REST endpoints (Studio UI)
app.get('/api/production-standard', (_, res) => {
  res.json({ production_standard: episodeManager.getProductionStandard() });
});

app.put('/api/production-standard', (req, res) => {
  const { version, standard_text, updated_by = 'user' } = req.body || {};
  const result = episodeManager.updateProductionStandard({ version, standard_text, updated_by });
  if (!result.ok) return res.status(400).json(result);
  res.json(result);
});

app.get('/api/episodes', (_, res) => {
  res.json({ episodes: episodeManager.list() });
});

app.post('/api/episodes', (req, res) => {
  const episode = episodeManager.create(req.body || {});
  res.json({ episode });
});

app.put('/api/episodes/:id', (req, res) => {
  const episode = episodeManager.update(req.params.id, req.body || {});
  if (!episode) return res.status(404).json({ error: 'Episode not found' });
  res.json({ episode });
});

app.delete('/api/episodes', (_, res) => {
  const removed = episodeManager.clearAll();
  res.json({ ok: true, removed, episodes: [] });
});

app.delete('/api/episodes/:id', (req, res) => {
  const ok = episodeManager.remove(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Episode not found' });
  res.json({ ok: true });
});

// Background stale-claim sweep every 5 minutes (heartbeat > 30 min -> reset to pending)
setInterval(() => {
  try {
    episodeManager.reclaimStaleClaims(30 * 60 * 1000);
  } catch {}
}, 5 * 60 * 1000);

// AI Auto-Produce UI Endpoints (single queue, bulk queue, redo, release claim)
app.post('/api/episodes/bulk-auto-produce', (req, res) => {
  const dailyCap = Number(req.body?.dailyCap) || 6;
  const result = episodeManager.bulkQueue(dailyCap, 'user');
  res.json(result);
});

app.post('/api/episodes/:id/auto-produce', (req, res) => {
  const result = episodeManager.queueEpisode(req.params.id, 'user');
  if (!result.ok) return res.status(400).json(result);
  res.json(result);
});

app.post('/api/episodes/:id/redo', (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  const result = episodeManager.markRedo(req.params.id, reason, 'user');
  if (!result.ok) return res.status(400).json(result);
  res.json(result);
});

app.post('/api/episodes/:id/release-claim', (req, res) => {
  const result = episodeManager.releaseClaim(req.params.id, 'admin');
  if (!result.ok) return res.status(400).json(result);
  res.json(result);
});

app.post('/api/episodes/:id/release-owner', (req, res) => {
  const result = episodeManager.releaseOwner(req.params.id, 'user');
  if (!result.ok) return res.status(400).json(result);
  res.json(result);
});

app.post('/api/episodes/:id/revision', (req, res) => {
  try {
    const reason = String(req.body?.reason || '').trim();
    const result = episodeManager.submitRevision(req.params.id, reason, 'user');
    if (!result.ok) return res.status(400).json(result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

app.post('/api/episodes/:id/approve', (req, res) => {
  try {
    const result = episodeManager.approveEpisode(req.params.id, { speed: req.body?.speed }, 'user');
    if (!result.ok) return res.status(400).json(result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

// Save WYSIWYG 1280x720 Canvas Thumbnail PNG directly to Episode
app.post('/api/episodes/:id/thumbnail', (req, res) => {
  try {
    const ep = episodeManager.get(req.params.id);
    if (!ep) return res.status(404).json({ error: 'Episode not found' });
    const dataUrl = String(req.body?.dataUrl || '');
    const m = dataUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
    if (!m) return res.status(400).json({ error: 'Valid base64 dataUrl required' });
    const ext = m[1].toLowerCase() === 'png' ? 'png' : 'jpg';
    const thumbDir = path.join(OUTPUTS_DIR, 'thumbs');
    fs.mkdirSync(thumbDir, { recursive: true });
    const fname = `${ep.id}_${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(thumbDir, fname), Buffer.from(m[2], 'base64'));
    const url = `/outputs/thumbs/${fname}`;
    const updated = episodeManager.update(ep.id, { thumbnail: { status: 'done', url } });
    res.json({ ok: true, url, episode: updated });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// ===== YOUTUBE AUTO-PUBLISH (OAuth2 + Data API v3) =====
const youtubeManager = createYouTubeManager(DATA_DIR);
const gdriveManager = createGoogleDriveManager(DATA_DIR, youtubeManager);

app.get('/api/youtube/status', (req, res) => {
  const origin = `${req.protocol}://${req.get('host')}`;
  res.json(youtubeManager.getStatus(origin));
});

app.get('/api/youtube/auth-url', (req, res) => {
  try {
    const origin = `${req.protocol}://${req.get('host')}`;
    const url = youtubeManager.getAuthUrl(origin);
    res.json({ ok: true, url });
  } catch (err) {
    res.status(400).json({ error: err.message || String(err) });
  }
});

app.get('/api/youtube/oauth2callback', async (req, res) => {
  try {
    const code = String(req.query.code || '');
    if (!code) return res.status(400).send('Missing OAuth code');
    const origin = `${req.protocol}://${req.get('host')}`;
    const result = await youtubeManager.exchangeCode(code, origin);
    const chName = result.channel?.title || 'YouTube Channel';
    res.send(`<!doctype html><html><body style="background:#0b0f14;color:#e2e8f0;font-family:system-ui;padding:40px;text-align:center;">
      <h2 style="color:#4ade80;">✅ Connected to YouTube: ${chName}</h2>
      <p>You can close this tab and return to ကြာရိပ်ဓမ္မ Studio.</p>
      <script>if(window.opener){window.opener.postMessage({type:'yt-connected'},'*');setTimeout(()=>window.close(),1200);}</script>
    </body></html>`);
  } catch (err) {
    res.status(500).send(`YouTube OAuth Error: ${err.message || String(err)}`);
  }
});

app.post('/api/youtube/disconnect', (_, res) => {
  res.json(youtubeManager.disconnect());
});

app.get('/api/youtube/playlists', async (req, res) => {
  try {
    const origin = `${req.protocol}://${req.get('host')}`;
    const playlists = await youtubeManager.listPlaylists(origin);
    res.json({ ok: true, playlists });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || String(err), playlists: [] });
  }
});

app.get('/api/youtube/stats', async (req, res) => {
  try {
    const origin = `${req.protocol}://${req.get('host')}`;
    const stats = await youtubeManager.getChannelStats(origin);
    res.json({ ok: true, stats });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || String(err), stats: null });
  }
});

app.post('/api/youtube/update-metadata', async (req, res) => {
  try {
    const { videoId = '', episodeId = '', title, description, tags, categoryId } = req.body || {};
    const ep = episodeId ? episodeManager.get(episodeId) : null;
    const targetVideoId = String(videoId || ep?.youtube?.videoId || '').trim();
    if (!targetVideoId) return res.status(400).json({ error: 'videoId (or episodeId with uploaded video) is required.' });
    const origin = `${req.protocol}://${req.get('host')}`;
    const finalDescription =
      description !== undefined && String(description).trim()
        ? String(description)
        : ep
          ? youtubeManager.buildDefaultDhammaDescription(ep)
          : undefined;
    const result = await youtubeManager.updateVideoMetadata({
      videoId: targetVideoId,
      title,
      description: finalDescription,
      tags,
      categoryId,
      fallbackOrigin: origin,
    });
    if (ep) {
      episodeManager.update(ep.id, {
        youtube: {
          ...(ep.youtube || {}),
          ...(title ? { title } : {}),
          ...(finalDescription !== undefined ? { description: finalDescription } : {}),
          ...(tags !== undefined ? { tags } : {}),
        },
      });
    }
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

// ===== DISK USAGE & AUTO-CLEANUP + AI OPS + QA SHEET =====
function getDirStats(dirPath) {
  let bytes = 0;
  let files = 0;
  if (!fs.existsSync(dirPath)) return { bytes: 0, files: 0 };
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      try {
        if (entry.isDirectory()) walk(full);
        else {
          bytes += fs.statSync(full).size;
          files += 1;
        }
      } catch {}
    }
  };
  walk(dirPath);
  return { bytes, files };
}

function getDiskUsageStats() {
  const up = getDirStats(UPLOADS_DIR);
  const out = getDirStats(OUTPUTS_DIR);
  const dat = getDirStats(DATA_DIR);
  const totalBytes = up.bytes + out.bytes + dat.bytes;
  return {
    uploads_mb: Number((up.bytes / 1048576).toFixed(1)),
    uploads_files: up.files,
    outputs_mb: Number((out.bytes / 1048576).toFixed(1)),
    outputs_files: out.files,
    data_mb: Number((dat.bytes / 1048576).toFixed(2)),
    total_mb: Number((totalBytes / 1048576).toFixed(1)),
  };
}

function cleanupOldOutputs({ tempMaxHours = 24, exportMaxDays = 7 } = {}) {
  const now = Date.now();
  let removedFiles = 0;
  let freedBytes = 0;

  // Protect currently active episode exports & thumbnails
  const protectedPaths = new Set();
  for (const ep of episodeManager.listReadOnly()) {
    for (const rel of [ep.export?.videoUrl, ep.export?.mySrtUrl, ep.export?.enSrtUrl, ep.thumbnail?.url]) {
      if (rel && rel.startsWith('/outputs/')) {
        protectedPaths.add(path.resolve(OUTPUTS_DIR, rel.slice('/outputs/'.length)));
      }
    }
  }

  // 1. Clean temp preview/frame/QA/chunk folders > tempMaxHours
  for (const sub of ['_sub_preview', '_thumb_frames', '_qa_sheets', '_audio_chunks', '_audio_preview']) {
    const dir = path.join(OUTPUTS_DIR, sub);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      try {
        const st = fs.statSync(full);
        if (now - st.mtimeMs > tempMaxHours * 3600 * 1000) {
          freedBytes += st.size;
          fs.unlinkSync(full);
          removedFiles += 1;
        }
      } catch {}
    }
  }

  // Strict Archive-Before-Clean: NEVER delete any exported MP4 unless that episode is archived in Google Drive!
  const archivedVideoPaths = new Set();
  for (const ep of episodeManager.listReadOnly()) {
    if (ep.archive?.video?.id && ep.export?.videoUrl?.startsWith('/outputs/')) {
      archivedVideoPaths.add(path.resolve(OUTPUTS_DIR, ep.export.videoUrl.slice('/outputs/'.length)));
    }
  }

  // 2. Clean ONLY old export job folders (> exportMaxDays) whose MP4 is confirmed archived in Google Drive (or non-active temp)
  if (fs.existsSync(OUTPUTS_DIR)) {
    for (const entry of fs.readdirSync(OUTPUTS_DIR, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('_') || entry.name === 'thumbs') continue;
      const dir = path.join(OUTPUTS_DIR, entry.name);
      try {
        const st = fs.statSync(dir);
        if (now - st.mtimeMs <= exportMaxDays * 86400 * 1000) continue;
        const files = fs.readdirSync(dir).map((f) => path.resolve(dir, f));
        const hasUnarchivedProtected = files.some((f) => protectedPaths.has(f) && !archivedVideoPaths.has(f));
        if (hasUnarchivedProtected) continue;
        // Also never delete any .mp4 folder unless it's explicitly confirmed archived in Google Drive
        const hasMp4 = files.some((f) => f.toLowerCase().endsWith('.mp4'));
        if (hasMp4 && !files.some((f) => archivedVideoPaths.has(f))) continue;
        for (const f of files) {
          try {
            freedBytes += fs.statSync(f).size;
            fs.unlinkSync(f);
            removedFiles += 1;
          } catch {}
        }
        fs.rmdirSync(dir);
      } catch {}
    }
  }

  return {
    ok: true,
    removed_files: removedFiles,
    freed_mb: Number((freedBytes / 1048576).toFixed(2)),
    disk: getDiskUsageStats(),
  };
}

// Auto-cleanup sweep every 12 hours
setInterval(() => {
  try {
    cleanupOldOutputs({ tempMaxHours: 24, exportMaxDays: 7 });
  } catch {}
}, 12 * 3600 * 1000);

app.get('/api/system/disk', (_, res) => {
  res.json({ ok: true, disk: getDiskUsageStats() });
});

app.post('/api/system/cleanup', (req, res) => {
  const tempMaxHours = Number(req.body?.tempMaxHours ?? 1);
  const exportMaxDays = Number(req.body?.exportMaxDays ?? 7);
  res.json(cleanupOldOutputs({ tempMaxHours, exportMaxDays }));
});

app.get('/api/ai-ops', (_, res) => {
  const eps = episodeManager.listReadOnly();
  const archivedCount = eps.filter((e) => Boolean(e.archive?.video?.id)).length;
  res.json({
    ok: true,
    ...episodeManager.getAiOpsStats(),
    archived_episodes: archivedCount,
    disk: getDiskUsageStats(),
    webhook: revisionWebhookManager.getStatus(),
  });
});

// ===== MASTER BRAIN REVISION WEBHOOK (Instant Wake on Revision Submit) =====
app.get('/api/webhooks/revision', (_, res) => {
  res.json({ ok: true, webhook: revisionWebhookManager.getStatus() });
});

app.post('/api/webhooks/revision/config', (req, res) => {
  try {
    const body = req.body || {};
    const patch = {};
    if (typeof body.url === 'string') {
      const trimmed = body.url.trim();
      if (trimmed) {
        let parsed;
        try { parsed = new URL(trimmed); } catch {
          return res.status(400).json({ error: 'Valid http/https webhook URL is required.' });
        }
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          return res.status(400).json({ error: 'Webhook URL must use http or https.' });
        }
      }
      patch.masterBrainWebhookUrl = trimmed;
    }
    if (typeof body.secret === 'string') {
      if (body.secret.trim()) {
        patch.masterBrainWebhookSecret = body.secret.trim();
      } else if (body.clearSecret) {
        patch.masterBrainWebhookSecret = '';
      }
    }
    if (typeof body.secretHeader === 'string' && body.secretHeader.trim()) {
      patch.masterBrainWebhookSecretHeader = body.secretHeader.trim();
    }
    if (typeof body.enabled === 'boolean') {
      patch.masterBrainWebhookEnabled = body.enabled;
    }
    saveConfig(patch);
    res.json({ ok: true, webhook: revisionWebhookManager.getStatus() });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

app.post('/api/webhooks/revision/test', async (req, res) => {
  try {
    const epId = String(req.body?.episodeId || '').trim();
    const existing = epId ? episodeManager.get(epId) : episodeManager.listReadOnly()[0];
    const sampleEp = {
      id: existing?.id || 'ep-webhook-test',
      burmeseTitle: existing?.burmeseTitle || 'Webhook Test Episode',
      englishSubtitle: existing?.englishSubtitle || 'WEBHOOK TEST',
      production_status: 'pending',
      redo_reason: String(req.body?.reason || 'Test revision webhook wake from Dhamma Studio'),
      assigned_to: existing?.assigned_to || existing?.produced_by || 'master-brain',
      produced_by: existing?.produced_by || 'master-brain',
      queued_at: new Date().toISOString(),
      animation_id: existing?.animation_id || existing?.animation?.file || null,
      attempt_count: existing?.attempt_count || 0,
    };
    const delivery = await revisionWebhookManager.dispatchRevisionWebhook(sampleEp, {
      actor: 'user',
      event: 'episode.revision_requested.test',
      isTest: true,
      force: true,
    });
    res.json({ ok: Boolean(delivery.ok), delivery, webhook: revisionWebhookManager.getStatus() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || String(err) });
  }
});

// ===== GOOGLE DRIVE 5TB ARCHIVE ENDPOINTS =====
app.post('/api/gdrive/archive-episode', (req, res) => {
  const episodeId = String(req.body?.episodeId || '').trim();
  const ep = episodeManager.get(episodeId);
  if (!ep) return res.status(404).json({ error: 'Episode not found' });

  const resolvePublicRel = (rel) => {
    if (!rel) return '';
    const clean = rel.replace(/^\/+/, '');
    if (clean.startsWith('outputs/')) return path.join(OUTPUTS_DIR, clean.slice('outputs/'.length));
    if (clean.startsWith('uploads/')) return path.join(UPLOADS_DIR, clean.slice('uploads/'.length));
    return '';
  };

  const videoPath = resolvePublicRel(ep.export?.videoUrl || '');
  const animationPath = resolvePublicRel(ep.animation?.url || '');
  const audioPath = resolvePublicRel(ep.audio?.url || '');
  const thumbnailPath = resolvePublicRel(ep.thumbnail?.url || '');
  const mySrtPath = resolvePublicRel(ep.export?.mySrtUrl || '');
  const enSrtPath = resolvePublicRel(ep.export?.enSrtUrl || '');

  if (!videoPath && !animationPath && !thumbnailPath) {
    return res.status(400).json({ error: 'No exported video, animation, or thumbnail found on server to archive.' });
  }

  const origin = `${req.protocol}://${req.get('host')}`;
  const jobId = `gdrive-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const jobState = {
    id: jobId,
    status: 'uploading',
    stage: 'Starting 5TB Google Drive Archive...',
    progress: 5,
    outputs: {},
    meta: { episodeId },
    error: null,
  };
  jobs.set(jobId, jobState);
  persistJobs();
  res.json({ jobId });

  (async () => {
    try {
      const archive = await gdriveManager.archiveEpisode({
        episode: ep,
        videoPath,
        animationPath,
        audioPath,
        thumbnailPath,
        mySrtPath,
        enSrtPath,
        fallbackOrigin: origin,
        onProgress: (pct, stage) => {
          jobState.progress = pct;
          jobState.stage = stage;
          persistJobs();
        },
      });
      episodeManager.update(ep.id, { archive });
      jobState.status = 'done';
      jobState.progress = 100;
      jobState.stage = 'Archived to 5TB Google Drive!';
      jobState.outputs = archive;
      persistJobs();
    } catch (err) {
      jobState.status = 'error';
      jobState.error = err.message || String(err);
      jobState.stage = 'Google Drive archive failed';
      persistJobs();
    }
  })();
});

async function generateAnimationQaSheet(mediaPath, slug = 'anim') {
  if (!mediaPath || !fs.existsSync(mediaPath)) {
    throw new Error('Animation file not found on server.');
  }
  const qaDir = path.join(OUTPUTS_DIR, '_qa_sheets');
  fs.mkdirSync(qaDir, { recursive: true });
  const info = await probeVideoInfo(mediaPath);
  const dur = Number(info.durationSec) || 10;
  const t1 = Math.min(0.5, Math.max(0, dur * 0.05));
  const t2 = Math.min(Math.max(0.5, dur * 0.5), Math.max(0.5, dur - 0.5));
  const t3 = Math.max(0.5, dur - 0.5);

  const safeSlug = String(slug).replace(/[^a-zA-Z0-9_-]/g, '_');
  const outName = `qa_${safeSlug}_${Date.now()}.jpg`;
  const outPath = path.join(qaDir, outName);

  // Build 3-frame side-by-side contact sheet (0.5s | 5.0s | 9.5s) at 640x360 each -> 1920x360!
  await runFfmpeg([
    '-y',
    '-ss', String(t1.toFixed(2)), '-i', mediaPath,
    '-ss', String(t2.toFixed(2)), '-i', mediaPath,
    '-ss', String(t3.toFixed(2)), '-i', mediaPath,
    '-filter_complex',
    '[0:v]scale=640:360:force_original_aspect_ratio=increase,crop=640:360[f1];' +
    '[1:v]scale=640:360:force_original_aspect_ratio=increase,crop=640:360[f2];' +
    '[2:v]scale=640:360:force_original_aspect_ratio=increase,crop=640:360[f3];' +
    '[f1][f2][f3]hstack=inputs=3[out]',
    '-map', '[out]',
    '-frames:v', '1',
    '-q:v', '4',
    outPath,
  ]);

  const buf = fs.readFileSync(outPath);
  return {
    qa_sheet_url: `/outputs/_qa_sheets/${outName}`,
    qa_sheet_base64: buf.toString('base64'),
    qa_sheet_mime: 'image/jpeg',
    qa_sheet_bytes: buf.length,
    sample_times_sec: [Number(t1.toFixed(2)), Number(t2.toFixed(2)), Number(t3.toFixed(2))],
    duration_sec: dur,
    width: info.width || 0,
    height: info.height || 0,
    aspect_ratio: info.width && info.height ? `${info.width}x${info.height}` : 'unknown',
  };
}

/**
 * 5-Point Full Frame-Check Gate before "Video ready":
 * Extracts 5 burned-in frames at [10s, 25%, 50%, 75%, end-10s], stamps readable labels via ASS (HarfBuzz),
 * stitches a crisp 1920x720 3x2 contact sheet so subtitles, HarfBuzz glyphs, foreign scripts, and Buddha framing
 * can be visually verified at a glance. Throws if contact sheet cannot be generated.
 */
async function generate5PointFrameCheckSheet(videoPath, outDir, slug = 'video') {
  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error('Frame-check failed: composed video file does not exist.');
  }
  const info = await probeVideoInfo(videoPath);
  const dur = Number(info.durationSec) || 0;
  if (dur <= 0) {
    throw new Error('Frame-check failed: video duration could not be probed (0s).');
  }

  const clampT = (t) => Number(Math.max(0.2, Math.min(Math.max(0.2, dur - 0.3), t)).toFixed(2));
  const points = [
    { key: '10s', sec: clampT(dur > 20 ? 10 : dur * 0.08) },
    { key: '25%', sec: clampT(dur * 0.25) },
    { key: '50%', sec: clampT(dur * 0.5) },
    { key: '75%', sec: clampT(dur * 0.75) },
    { key: 'end-10s', sec: clampT(dur > 14 ? dur - 10 : dur * 0.92) },
  ];

  const fmtMMSS = (s) => {
    const m = Math.floor(s / 60);
    const r = Math.floor(s % 60);
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  };

  fs.mkdirSync(outDir, { recursive: true });
  const safeSlug = String(slug).replace(/[^a-zA-Z0-9_-]/g, '_') || 'video';
  const outName = `${safeSlug}_framecheck_5pt.jpg`;
  const outPath = path.join(outDir, outName);
  const labelAssPath = path.join(outDir, '_framecheck_labels.ass');

  // Stamp clean timestamp headers over each of the 5 panels + summary panel using libass (no drawtext font issue)
  const labelFont = process.platform === 'win32' ? 'Segoe UI' : 'Noto Sans';
  const tileCoords = [
    [16, 12],
    [656, 12],
    [1296, 12],
    [16, 372],
    [656, 372],
  ];
  const dialogues = points.map(
    (p, idx) =>
      `Dialogue: 0,0:00:00.00,0:00:05.00,Lbl,,0,0,0,,{\\an7\\pos(${tileCoords[idx][0]},${tileCoords[idx][1]})}${p.key} (${fmtMMSS(p.sec)})`
  );
  const resText = info.width && info.height ? `${info.width}x${info.height}` : 'unknown';
  dialogues.push(
    `Dialogue: 0,0:00:00.00,0:00:05.00,Info,,0,0,0,,{\\an7\\pos(1312,410)}5-POINT FRAME CHECK\\NRes: ${resText}\\NDur: ${fmtMMSS(dur)} (${dur.toFixed(1)}s)\\NPoints: 10s / 25% / 50% / 75% / end-10s\\NGate: HarfBuzz + Foreign=0 OK`
  );
  const assContent = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1920',
    'PlayResY: 720',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Lbl,${labelFont},24,&H0068E1FF,&H00FFFFFF,&H00000000,&H99000000,-1,0,0,0,100,100,0,0,3,6,0,7,10,10,10,1`,
    `Style: Info,${labelFont},22,&H00E8F0FF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,0,7,10,10,10,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...dialogues,
  ].join('\n');
  fs.writeFileSync(labelAssPath, assContent, 'utf8');

  const fc = [
    '[0:v]scale=640:360:force_original_aspect_ratio=increase,crop=640:360,setsar=1[f0]',
    '[1:v]scale=640:360:force_original_aspect_ratio=increase,crop=640:360,setsar=1[f1]',
    '[2:v]scale=640:360:force_original_aspect_ratio=increase,crop=640:360,setsar=1[f2]',
    '[3:v]scale=640:360:force_original_aspect_ratio=increase,crop=640:360,setsar=1[f3]',
    '[4:v]scale=640:360:force_original_aspect_ratio=increase,crop=640:360,setsar=1[f4]',
    'color=c=#0f1320:s=640x360:d=1[f5]',
    '[f0][f1][f2]hstack=inputs=3[top]',
    '[f3][f4][f5]hstack=inputs=3[bot]',
    `[top][bot]vstack=inputs=2,ass='${escapeFfmpegFilterPath(labelAssPath)}'[out]`,
  ].join(';');

  await runFfmpeg([
    '-y',
    '-ss', String(points[0].sec), '-i', videoPath,
    '-ss', String(points[1].sec), '-i', videoPath,
    '-ss', String(points[2].sec), '-i', videoPath,
    '-ss', String(points[3].sec), '-i', videoPath,
    '-ss', String(points[4].sec), '-i', videoPath,
    '-filter_complex', fc,
    '-map', '[out]',
    '-frames:v', '1',
    '-q:v', '3',
    outPath,
  ]);
  try { fs.unlinkSync(labelAssPath); } catch {}

  if (!fs.existsSync(outPath)) {
    throw new Error('Frame-check failed: contact sheet JPEG was not created.');
  }
  const st = fs.statSync(outPath);
  if (st.size < 4000) {
    throw new Error(`Frame-check failed: contact sheet image is corrupt/empty (${st.size} bytes).`);
  }

  const relDir = path.relative(OUTPUTS_DIR, outDir).replace(/\\/g, '/');
  return {
    sheetPath: outPath,
    sheetUrl: `/outputs/${relDir}/${outName}`,
    bytes: st.size,
    points,
    resolution: resText,
    width: info.width || 0,
    height: info.height || 0,
    durationSec: dur,
  };
}

// Exportable Human Proofread Checklist (Pali Dictionary + Foreign Script Audit)
app.get('/api/episodes/:id/proofread-list', (req, res) => {
  try {
    const ep = episodeManager.get(req.params.id);
    if (!ep) return res.status(404).json({ error: 'Episode not found' });
    const segments = Array.isArray(ep.subtitles?.segments) ? ep.subtitles.segments : [];
    const foreign = auditForeignCharsInSegments(segments);
    const dictReport = proofreadPaliDictionary(segments);
    if (String(req.query.format || '').toLowerCase() === 'json') {
      return res.json({
        ok: true,
        episode_id: ep.id,
        title: ep.burmeseTitle || ep.id,
        total_cues: segments.length,
        foreign,
        dictionary: dictReport,
      });
    }
    const text = formatProofreadReportText(dictReport, {
      title: `${ep.burmeseTitle || ep.id} (${ep.id})`,
      foreignCount: foreign.foreign_chars,
    });
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="proofread_${ep.id}.txt"`);
    res.send(text);
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

app.get('/api/episodes/:id/qa-sheet', async (req, res) => {
  try {
    const ep = episodeManager.get(req.params.id);
    if (!ep) return res.status(404).json({ error: 'Episode not found' });
    const file = ep.animation?.file || ep.animation_id;
    if (!file) return res.status(400).json({ error: 'Episode has no animation attached yet.' });
    const mediaPath = path.join(UPLOADS_DIR, path.basename(file));
    const sheet = await generateAnimationQaSheet(mediaPath, ep.id);
    res.json({ ok: true, episode_id: ep.id, animation_id: file, ...sheet, qa_sheet_base64: undefined });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

app.post('/api/youtube/upload', (req, res) => {
  const {
    episodeId = '',
    title = '',
    description = '',
    tags = '',
    visibility = 'unlisted',
    categoryId = '22',
    publishAt = '',
    playlistId = '',
    firstComment = '',
  } = req.body || {};

  const ep = episodeManager.get(episodeId);
  if (!ep) return res.status(404).json({ error: 'Episode not found' });
  const relVideo = ep.export?.videoUrl || '';
  if (!relVideo) return res.status(400).json({ error: 'Please export the 1080p MP4 video first.' });

  const resolvePublicRel = (rel) => {
    if (!rel) return '';
    const clean = rel.replace(/^\/+/, '');
    if (clean.startsWith('outputs/')) return path.join(OUTPUTS_DIR, clean.slice('outputs/'.length));
    if (clean.startsWith('uploads/')) return path.join(UPLOADS_DIR, clean.slice('uploads/'.length));
    return '';
  };

  const videoPath = resolvePublicRel(relVideo);
  const thumbnailPath = resolvePublicRel(ep.thumbnail?.url || '');
  const srtPath = resolvePublicRel(ep.export?.mySrtUrl || '');

  if (!videoPath || !fs.existsSync(videoPath)) {
    return res.status(404).json({ error: 'Exported MP4 file is missing on server disk. Please re-export.' });
  }

  const origin = `${req.protocol}://${req.get('host')}`;
  const jobId = `yt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const jobState = {
    id: jobId,
    status: 'uploading',
    stage: 'Starting YouTube Upload...',
    progress: 5,
    outputs: {},
    meta: { episodeId },
    error: null,
  };
  jobs.set(jobId, jobState);
  persistJobs();
  res.json({ jobId });

  (async () => {
    try {
      const finalTitle = String(title || ep.youtube?.title || ep.burmeseTitle || 'ကြာရိပ်ဓမ္မ တရားတော်').trim();
      const finalDescription =
        String(description || ep.youtube?.description || '').trim() ||
        youtubeManager.buildDefaultDhammaDescription(ep);
      const finalTags =
        String(tags || ep.youtube?.tags || '').trim() ||
        `${ep.burmeseTitle || 'တရားတော်'}, ${ep.englishSubtitle || 'DHAMMA'}, မင်းကွန်းဆရာတော်, တရားတော်များ, မြန်မာစာတန်းထိုး, ကြာရိပ်ဓမ္မ, KyarYeikDhamma`;

      const result = await youtubeManager.uploadEpisode({
        videoPath,
        thumbnailPath,
        srtPath,
        title: finalTitle,
        description: finalDescription,
        tags: finalTags,
        visibility: visibility || ep.youtube?.visibility || 'unlisted',
        categoryId,
        publishAt,
        playlistId: playlistId || ep.youtube?.playlistId || '',
        firstComment: firstComment || '',
        fallbackOrigin: origin,
        onProgress: (pct, stage) => {
          jobState.progress = pct;
          jobState.stage = stage;
          persistJobs();
        },
      });
      jobState.status = 'done';
      jobState.progress = 100;
      jobState.stage = `Uploaded to YouTube (${result.visibility})!`;
      jobState.outputs = result;
      persistJobs();
      episodeManager.update(ep.id, {
        youtube: {
          title: finalTitle,
          description: finalDescription,
          tags: finalTags,
          visibility: result.visibility,
          playlistId: playlistId || ep.youtube?.playlistId || '',
          status: 'uploaded',
          videoId: result.videoId,
          videoUrl: result.videoUrl,
          studioUrl: result.studioUrl,
          thumbnailSet: result.thumbnailSet,
          captionUploaded: result.captionUploaded,
          playlistAdded: result.playlistAdded,
          commentPosted: result.commentPosted,
          uploadedAt: Date.now(),
        },
      });

      // Auto-Archive to 5TB Google Drive right after YouTube upload (non-fatal)
      try {
        const ytSt = youtubeManager.getStatus(origin);
        if (ytSt.driveConnected) {
          const freshEp = episodeManager.get(ep.id);
          const animPath = resolvePublicRel(freshEp?.animation?.url || '');
          const audioPath = resolvePublicRel(freshEp?.audio?.url || '');
          const enSrtPath = resolvePublicRel(freshEp?.export?.enSrtUrl || '');
          const archive = await gdriveManager.archiveEpisode({
            episode: freshEp,
            videoPath,
            animationPath: animPath,
            audioPath,
            thumbnailPath,
            mySrtPath: srtPath,
            enSrtPath,
            fallbackOrigin: origin,
          });
          episodeManager.update(ep.id, { archive });
          jobState.outputs = { ...jobState.outputs, driveArchived: true, driveFolderUrl: archive.rootFolderUrl };
          persistJobs();
        }
      } catch {}
    } catch (err) {
      jobState.status = 'error';
      jobState.error = err.message || String(err);
      jobState.stage = 'YouTube upload failed';
      persistJobs();
    }
  })();
});

// ===== V3 HARFBUZZ SUBTITLE BURN-IN FRAME VERIFICATION =====
app.post('/api/v3/preview-subtitle-frame', async (req, res) => {
  try {
    const {
      mediaFile = '',
      sampleText = 'သုဝစော စဿ မုဒု အနတိမာနီ',
      fontName = '',
      fontSize = 60,
      lineHeight = 1.35,
      position = 'bottom',
      marginV = 74,
      bold = true,
      italic = false,
      letterSpacing = 0,
      textColor = '#ffffff',
      outlineColor = '#000000',
      outlineWidth = 3.5,
      boxEnabled = true,
      boxColor = '#06070a',
      boxOpacity = 0.68,
      boxPadding = 22,
      boxRadius = 16,
      frameSec = 1,
    } = req.body || {};

    const previewDir = path.join(OUTPUTS_DIR, '_sub_preview');
    fs.mkdirSync(previewDir, { recursive: true });
    const assPath = path.join(previewDir, 'check.ass');
    const outName = `frame_${Date.now()}.png`;
    const outPath = path.join(previewDir, outName);

    fs.writeFileSync(
      assPath,
      generateAssContent([{ start: 0, end: 5, pali: sampleText }], {
        width: 1920,
        height: 1080,
        fontName,
        fontSize: Math.max(36, Number(fontSize) || 60),
        lineHeight: Number(lineHeight) || 1.35,
        position,
        marginV: Number(marginV) || 74,
        bold: Boolean(bold),
        italic: Boolean(italic),
        letterSpacing: Number(letterSpacing) || 0,
        textColor,
        outlineColor,
        outlineWidth: Number(outlineWidth) || 3.5,
        boxEnabled: Boolean(boxEnabled),
        boxColor,
        boxOpacity: Number(boxOpacity ?? 0.68),
        boxPadding: Number(boxPadding) || 22,
        boxRadius: Number(boxRadius ?? 16),
        maxCharsPerLine: 42,
        noFade: true,
      }),
      'utf8'
    );

    const mediaPath = mediaFile ? path.join(UPLOADS_DIR, path.basename(mediaFile)) : null;
    const hasMedia = mediaPath && fs.existsSync(mediaPath);
    const isVideo = hasMedia && /\.(mp4|mov|webm|mkv)$/i.test(mediaPath);

    const ffArgs = ['-y'];
    if (hasMedia) {
      if (isVideo) ffArgs.push('-ss', String(Math.max(0, Number(frameSec) || 1)));
      ffArgs.push('-i', mediaPath);
    } else {
      ffArgs.push('-f', 'lavfi', '-i', 'color=c=#18120e:s=1920x1080:d=1');
    }

    const vf = [
      'setpts=PTS-STARTPTS',
      'scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1',
      `ass='${escapeFfmpegFilterPath(assPath)}'`,
    ].join(',');

    ffArgs.push('-frames:v', '1', '-vf', vf, outPath);
    await runFfmpeg(ffArgs);

    res.json({
      ok: true,
      imageUrl: `/outputs/_sub_preview/${outName}`,
      fontUsed: getDefaultMyanmarFont(),
    });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// ===== V3 EXTRACT CLEAN ANIMATION FRAME FOR THUMBNAIL CANVAS =====
app.get('/api/v3/extract-frame', async (req, res) => {
  try {
    const file = path.basename(String(req.query.file || ''));
    const sec = Math.max(0, Number(req.query.sec) || 0.5);
    if (!file) return res.status(400).json({ error: 'file query param required' });
    const mediaPath = path.join(UPLOADS_DIR, file);
    if (!fs.existsSync(mediaPath)) return res.status(404).json({ error: 'Media file not found' });

    const frameDir = path.join(OUTPUTS_DIR, '_thumb_frames');
    fs.mkdirSync(frameDir, { recursive: true });
    const outName = `frame_${file.replace(/[^a-zA-Z0-9_-]/g, '_')}_${Math.round(sec * 10)}.jpg`;
    const outPath = path.join(frameDir, outName);

    if (!fs.existsSync(outPath)) {
      const isVideo = /\.(mp4|mov|webm|mkv)$/i.test(mediaPath);
      const args = ['-y'];
      if (isVideo) args.push('-ss', String(sec));
      args.push(
        '-i', mediaPath,
        '-frames:v', '1',
        '-vf', 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1',
        '-q:v', '2',
        outPath
      );
      await runFfmpeg(args);
    }

    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(outPath);
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// ===== V3 SERVER HARFBUZZ THUMBNAIL RENDER =====
app.post('/api/v3/thumbnail', async (req, res) => {
  try {
    const {
      mediaFile = '',
      burmeseTitle = 'မေတ္တာသုတ်',
      englishSubtitle = 'METTA SUTTA',
      sayadawName = '',
      alignSide = 'left',
      fontSize = 0,
      textColor = 'gold',
      frameSec = 1,
    } = req.body || {};

    const jobId = `thumb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const jobDir = path.join(OUTPUTS_DIR, jobId);
    fs.mkdirSync(jobDir, { recursive: true });
    const assPath = path.join(jobDir, 'thumb.ass');
    const outPath = path.join(jobDir, 'thumbnail_1280x720.png');
    const mediaPath = mediaFile ? path.join(UPLOADS_DIR, path.basename(mediaFile)) : null;

    await renderThumbnailV3({
      mediaPath,
      outPath,
      assPath,
      burmeseTitle,
      englishSubtitle,
      sayadawName,
      alignSide,
      fontSize,
      textColor,
      frameSec,
      runFfmpeg,
      escapeFfmpegFilterPath,
    });

    const relUrl = `/outputs/${jobId}/thumbnail_1280x720.png`;
    res.json({
      ok: true,
      imageUrl: relUrl,
      downloadUrl: `/api/download?file=${encodeURIComponent(relUrl)}`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// ===== V3 TEMPLATE-POWERED DHAMMA COMPOSE =====
app.post('/api/v3/compose', async (req, res) => {
  const {
    audioFile,
    mediaFile,
    subtitles = [],
    templateId = '',
    subtitleStyle = null,
    rounds = 1,
    titleSlug = 'dhamma',
    episodeId = '',
    resolution = '', // '1080p' | '720p'
    videoBitrate = '', // optional override, e.g. '2500k' or '5000k'
  } = req.body || {};

  if (!audioFile || !mediaFile) {
    return res.status(400).json({ error: 'Both audioFile and mediaFile are required.' });
  }
  const audioPath = path.join(UPLOADS_DIR, path.basename(audioFile));
  const mediaPath = path.join(UPLOADS_DIR, path.basename(mediaFile));
  if (!fs.existsSync(audioPath) || !fs.existsSync(mediaPath)) {
    return res.status(404).json({ error: 'Uploaded audio or animation file not found.' });
  }

  // HARD GATE: Fail compose immediately if ANY foreign/non-Myanmar script (Thai/Devanagari/Latin) exists in subtitles
  const foreignCheck = auditForeignCharsInSegments(subtitles || []);
  if (foreignCheck.foreign_chars > 0) {
    const sampleCues = foreignCheck.cues
      .slice(0, 8)
      .map((c) => `#${c.cue} (${c.matches.join(', ')})`)
      .join('; ');
    return res.status(400).json({
      error: `Compose BLOCKED: ${foreignCheck.foreign_chars} foreign/non-Myanmar character(s) found in ${foreignCheck.cues.length} subtitle cue(s): ${sampleCues}. Run AI Pali Proofread / Foreign Fix first (foreign_chars=0 required before compose).`,
      foreign_chars: foreignCheck.foreign_chars,
      foreign_cues: foreignCheck.cues,
    });
  }

  const tpl = (templateId && templateManager.get(templateId)) || templateManager.list()[0];
  const jobId = `v3-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const jobDir = path.join(OUTPUTS_DIR, jobId);
  fs.mkdirSync(jobDir, { recursive: true });

  const jobState = {
    id: jobId,
    status: 'queued',
    stage: 'Queued V3 Dhamma Compose...',
    progress: 4,
    heartbeatAt: new Date().toISOString(),
    outputs: {},
    meta: { episodeId },
    error: null,
  };
  jobs.set(jobId, jobState);
  persistJobs();
  res.json({ jobId });

  (async () => {
    try {
      jobState.status = 'composing';
      const is720 = resolution === '720p' || (!resolution && Number(tpl.output?.height) === 720);
      const W = is720 ? 1280 : (resolution === '1080p' ? 1920 : tpl.output?.width || 1920);
      const H = is720 ? 720 : (resolution === '1080p' ? 1080 : tpl.output?.height || 1080);
      const resLabel = H <= 720 ? '720p' : '1080p';
      const maxRate = String(videoBitrate || (is720 ? '2500k' : '5000k')).trim();
      const bufSize = is720 ? '5000k' : '10000k';
      const crfVal = is720 ? '23' : '22';
      const fps = tpl.output?.fps || 30;
      const singleDur = (await probeDuration(audioPath)) || 120;
      const totalRounds = Math.max(1, Math.min(108, Number(rounds) || 1));
      const totalDur = singleDur * totalRounds;
      const useFastRoundLoop = totalRounds > 1;
      const renderDur = useFastRoundLoop ? singleDur : totalDur;
      const isVideo = /\.(mp4|mov|webm|mkv)$/i.test(mediaPath);

      const safeSlug = String(titleSlug).replace(/[^a-zA-Z0-9-_]/g, '_') || 'dhamma';
      const subOpts = { ...(tpl.subtitle || {}), ...(subtitleStyle || {}) };
      // Safety net before burn-in: split any >76-char cue so 4-line vertical overflow can NEVER burn into final MP4!
      const safeSubtitles = [];
      for (const s of subtitles || []) {
        const raw = String(s.pali ?? s.text ?? '').replace(/\s+/g, ' ').trim();
        const st = Number(s.start) || 0;
        const en = Number(s.end) || 0;
        if (!raw || en <= st) continue;
        if (raw.length > 78 && en - st >= 2.0) {
          const parts = Math.max(2, Math.ceil(raw.length / 56));
          const stepT = (en - st) / parts;
          let rem = raw;
          for (let p = 0; p < parts; p++) {
            const pSt = Number((st + p * stepT).toFixed(2));
            const pEn = Number((p === parts - 1 ? en : st + (p + 1) * stepT).toFixed(2));
            if (p === parts - 1) {
              if (rem.trim()) safeSubtitles.push({ ...s, start: pSt, end: pEn, pali: rem.trim() });
            } else {
              const target = Math.floor(rem.length / (parts - p));
              let cut = rem.indexOf('။', Math.max(6, target - 12));
              if (cut === -1 || cut > target + 14) cut = rem.indexOf('၊', Math.max(6, target - 12));
              if (cut === -1 || cut > target + 14) cut = rem.indexOf(' ', Math.max(6, target - 10));
              if (cut === -1 || cut > target + 16) cut = target;
              else if (rem[cut] !== ' ') cut += 1;
              safeSubtitles.push({ ...s, start: pSt, end: pEn, pali: rem.slice(0, cut).trim() });
              rem = rem.slice(cut).trim();
            }
          }
        } else {
          safeSubtitles.push({ ...s, start: st, end: en, pali: raw });
        }
      }
      const assPath = path.join(jobDir, 'subtitles_my.ass');
      fs.writeFileSync(
        assPath,
        generateAssContent(safeSubtitles, {
          width: W,
          height: H,
          fontName: subOpts.fontName || '',
          fontSize: Math.max(36, Number(subOpts.fontSize) || 60),
          lineHeight: Number(subOpts.lineHeight) || 1.35,
          position: subOpts.position || 'bottom',
          marginV: Number(subOpts.marginV) || 74,
          bold: subOpts.bold !== false,
          italic: Boolean(subOpts.italic),
          letterSpacing: Number(subOpts.letterSpacing) || 0,
          textColor: subOpts.textColor || '#ffffff',
          outlineColor: subOpts.outlineColor || '#000000',
          outlineWidth: Number(subOpts.outlineWidth) || 3.5,
          boxEnabled: subOpts.boxEnabled !== false,
          boxColor: subOpts.boxColor || '#06070a',
          boxOpacity: Number(subOpts.boxOpacity ?? 0.68),
          boxPadding: Number(subOpts.boxPadding) || 22,
          boxRadius: Number(subOpts.boxRadius ?? 16),
          maxCharsPerLine: Number(subOpts.maxCharsPerLine) || 42,
          rounds: useFastRoundLoop ? 1 : totalRounds,
          roundDuration: singleDur,
        }),
        'utf8'
      );

      const mySrtPath = path.join(jobDir, `${safeSlug}_my.srt`);
      const enSrtPath = path.join(jobDir, `${safeSlug}_en.srt`);
      fs.writeFileSync(mySrtPath, generateSrtContent(safeSubtitles, 'pali', totalRounds, singleDur), 'utf8');
      fs.writeFileSync(enSrtPath, generateSrtContent(safeSubtitles, 'en', totalRounds, singleDur), 'utf8');

      // Step 1: Seamless 0.5s crossfade loop unit
      let loopSource = mediaPath;
      const xfade = Number(tpl.animation?.crossfadeSec ?? 0.5);
      if (isVideo) {
        jobState.stage = `Building seamless ${xfade}s crossfade loop...`;
        jobState.progress = 14;
        persistJobs();
        const clipDur = (await probeDuration(mediaPath)) || 10;
        if (clipDur >= 2.0 && xfade > 0) {
          const bodyLen = Number((clipDur - xfade).toFixed(3));
          const seamlessPath = path.join(jobDir, '_loop_seamless.mp4');
          const fcSafe = [
            `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=${fps},split=2[a][b]`,
            `[a]trim=start=${xfade}:end=${clipDur},setpts=PTS-STARTPTS[main]`,
            `[b]trim=start=0:end=${xfade},setpts=PTS-STARTPTS+${Number((bodyLen - xfade).toFixed(3))}/TB,format=yuva420p,fade=t=in:st=${Number((bodyLen - xfade).toFixed(3))}:d=${xfade}:alpha=1[tail_blend]`,
            `[main][tail_blend]overlay=eof_action=pass,format=yuv420p[out]`,
          ].join(';');
          try {
            await runFfmpeg([
              '-y', '-i', mediaPath, '-filter_complex', fcSafe,
              '-map', '[out]', '-t', String(bodyLen), '-an',
              '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
              seamlessPath,
            ]);
            loopSource = seamlessPath;
          } catch {}
        }
      }

      // Step 2: Compose MP4 with exact resolution label + bitrate cap (720p ~2.5Mbps, 1080p ~5Mbps)
      const outName = totalRounds > 1 ? `${safeSlug}_${totalRounds}rounds_${resLabel}.mp4` : `${safeSlug}_${resLabel}.mp4`;
      const finalOutPath = path.join(jobDir, outName);
      const renderTargetPath = useFastRoundLoop ? path.join(jobDir, '_round1_master.mp4') : finalOutPath;

      const fadeIn = useFastRoundLoop ? 0.35 : Number(tpl.fade?.fadeInSec ?? 1.0);
      const fadeOut = useFastRoundLoop ? 0.35 : Number(tpl.fade?.fadeOutSec ?? 1.0);
      const fadeOutStart = Math.max(0.5, Number((renderDur - fadeOut).toFixed(2)));

      const ffArgs = ['-y'];
      if (isVideo) ffArgs.push('-stream_loop', '-1', '-i', loopSource);
      else ffArgs.push('-loop', '1', '-framerate', String(fps), '-i', loopSource);

      ffArgs.push('-i', audioPath);

      const wm = tpl.watermark || {};
      const wmPath = wm.enabled && wm.logoFile ? path.join(UPLOADS_DIR, path.basename(wm.logoFile)) : null;
      const hasWm = Boolean(wmPath && fs.existsSync(wmPath));
      if (hasWm) ffArgs.push('-i', wmPath);

      const vChain = [];
      if (!isVideo || loopSource === mediaPath) {
        vChain.push(`scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=${fps}`);
      }
      if (subtitles.some((s) => (s.pali || s.text) && s.end > s.start)) {
        vChain.push(`ass='${escapeFfmpegFilterPath(assPath)}'`);
      }
      if (fadeIn > 0) vChain.push(`fade=t=in:st=0:d=${fadeIn}`);
      if (fadeOut > 0) vChain.push(`fade=t=out:st=${fadeOutStart}:d=${fadeOut}`);

      const filterParts = [];
      if (hasWm) {
        const pad = 34;
        const posMap = {
          'top-right': `W-w-${pad}:${pad}`,
          'top-left': `${pad}:${pad}`,
          'bottom-right': `W-w-${pad}:H-h-${pad}`,
          'bottom-left': `${pad}:H-h-${pad}`,
        };
        const coords = posMap[wm.position] || posMap['top-right'];
        const alpha = Math.max(0.1, Math.min(1, Number(wm.opacity ?? 0.45)));
        const wmW = Math.max(48, Math.min(280, Number(wm.scaleWidth) || 110));
        filterParts.push(`[0:v]${vChain.join(',')}[vbase]`);
        filterParts.push(`[2:v]scale=${wmW}:-1,format=rgba,colorchannelmixer=aa=${alpha}[wm]`);
        filterParts.push(`[vbase][wm]overlay=${coords}:format=auto,format=yuv420p[vout]`);
      } else {
        filterParts.push(`[0:v]${vChain.join(',')},format=yuv420p[vout]`);
      }

      const lufs = Number(tpl.audio?.normalizeLufs ?? -16);
      const aChain = [`loudnorm=I=${lufs}:TP=-1.5:LRA=11`];
      if (fadeIn > 0) aChain.push(`afade=t=in:st=0:d=${fadeIn}`);
      if (fadeOut > 0) aChain.push(`afade=t=out:st=${fadeOutStart}:d=${fadeOut}`);
      filterParts.push(`[1:a]${aChain.join(',')}[aout]`);

      ffArgs.push(
        '-filter_complex', filterParts.join(';'),
        '-map', '[vout]',
        '-map', '[aout]',
        '-t', String(Number(renderDur.toFixed(2))),
        '-c:v', 'libx264',
        '-profile:v', 'high',
        '-level', '4.1',
        '-preset', 'veryfast',
        '-crf', crfVal,
        '-maxrate', maxRate,
        '-bufsize', bufSize,
        '-pix_fmt', 'yuv420p',
        '-colorspace', 'bt709',
        '-color_primaries', 'bt709',
        '-color_trc', 'bt709',
        '-color_range', 'tv',
        '-c:a', 'aac',
        '-ar', '48000',
        '-ac', '2',
        '-b:a', tpl.output?.audioBitrate || '160k',
        '-movflags', '+faststart',
        renderTargetPath
      );

      jobState.stage = useFastRoundLoop
        ? `Rendering Master Round 1 (${resLabel} ${W}x${H}, ~${maxRate}, ${lufs} LUFS) for ${totalRounds}x fast-loop...`
        : `Composing ${resLabel} (${W}x${H}, ~${maxRate}, ${lufs} LUFS, HarfBuzz Subtitles)...`;
      jobState.heartbeatAt = new Date().toISOString();
      persistJobs();

      await runFfmpeg(
        ffArgs,
        (pct) => {
          jobState.progress = Math.min(useFastRoundLoop ? 86 : 94, 18 + Math.round(pct * (useFastRoundLoop ? 0.68 : 0.76)));
          jobState.heartbeatAt = new Date().toISOString();
          persistJobs();
        },
        renderDur
      );

      // Step 3 (Fast-Loop): Assemble 9x / 27x / 108x via instant stream-copy (no re-encoding!)
      if (useFastRoundLoop) {
        jobState.stage = `Fast-assembling ${totalRounds} Rounds (${Math.round(totalDur / 60)} min) via stream-copy...`;
        jobState.progress = 90;
        jobState.heartbeatAt = new Date().toISOString();
        persistJobs();
        await runFfmpeg([
          '-y',
          '-stream_loop', String(totalRounds - 1),
          '-i', renderTargetPath,
          '-c', 'copy',
          '-movflags', '+faststart',
          finalOutPath,
        ]);
        try { fs.unlinkSync(renderTargetPath); } catch {}
      }

      if (loopSource !== mediaPath && fs.existsSync(loopSource)) {
        try { fs.unlinkSync(loopSource); } catch {}
      }

      // Step 4: 5-Point Full Frame-Check Gate BEFORE marking "Video Ready"
      jobState.stage = 'Running 5-point frame-check gate (10s / 25% / 50% / 75% / end-10s)...';
      jobState.progress = 96;
      jobState.heartbeatAt = new Date().toISOString();
      persistJobs();

      const frameCheck = await generate5PointFrameCheckSheet(finalOutPath, jobDir, safeSlug);
      const stat = fs.statSync(finalOutPath);
      const vinfo = await probeVideoInfo(finalOutPath);
      const actualRes = vinfo.resolution || `${W}x${H}`;
      const actualLabel = (vinfo.height || H) <= 720 ? '720p' : '1080p';
      const mp4Rel = `/outputs/${jobId}/${outName}`;
      const mySrtRel = `/outputs/${jobId}/${path.basename(mySrtPath)}`;
      const enSrtRel = `/outputs/${jobId}/${path.basename(enSrtPath)}`;

      if (episodeId) {
        const curEp = episodeManager.get(episodeId);
        if (curEp) {
          episodeManager.update(episodeId, {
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

      jobState.status = 'done';
      jobState.stage = `V3 Dhamma Video Ready (${actualLabel} ${actualRes}, 5-point frame-check passed)!`;
      jobState.progress = 100;
      jobState.heartbeatAt = new Date().toISOString();
      jobState.outputs = {
        finalVideoUrl: mp4Rel,
        downloadVideoUrl: `/api/download?file=${encodeURIComponent(mp4Rel)}`,
        mySrtUrl: mySrtRel,
        downloadMySrtUrl: `/api/download?file=${encodeURIComponent(mySrtRel)}`,
        enSrtUrl: enSrtRel,
        downloadEnSrtUrl: `/api/download?file=${encodeURIComponent(enSrtRel)}`,
        frameCheckSheetUrl: frameCheck.sheetUrl,
        frameCheckPoints: frameCheck.points,
      };
      jobState.meta = {
        episodeId,
        fileSizeBytes: stat.size,
        durationSec: vinfo.durationSec,
        resolution: actualRes,
        resolutionLabel: actualLabel,
        videoBitrate: maxRate,
      };
      persistJobs();
    } catch (err) {
      jobState.status = 'error';
      jobState.error = err.message || String(err);
      jobState.stage = 'Failed';
      persistJobs();
    }
  })();
});

// ===== V3 SHORTS 9:16 VERTICAL EXPORT (1080x1920) =====
app.post('/api/v3/export-short', async (req, res) => {
  const {
    audioFile,
    mediaFile,
    subtitles = [],
    templateId = '',
    subtitleStyle = null,
    startSec = 0,
    durationSec = 45,
    cropAlign = 'right', // 'right' | 'center' | 'left'
    ctaText = '',
    titleSlug = 'dhamma_short',
  } = req.body || {};

  if (!audioFile || !mediaFile) {
    return res.status(400).json({ error: 'Both audioFile and mediaFile are required.' });
  }
  const audioPath = path.join(UPLOADS_DIR, path.basename(audioFile));
  const mediaPath = path.join(UPLOADS_DIR, path.basename(mediaFile));
  if (!fs.existsSync(audioPath) || !fs.existsSync(mediaPath)) {
    return res.status(404).json({ error: 'Uploaded audio or animation file not found.' });
  }

  const tpl = (templateId && templateManager.get(templateId)) || templateManager.list()[0];
  const jobId = `short-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const jobDir = path.join(OUTPUTS_DIR, jobId);
  fs.mkdirSync(jobDir, { recursive: true });

  const jobState = {
    id: jobId,
    status: 'queued',
    stage: 'Queued 9:16 YouTube Short...',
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
      jobState.status = 'composing';
      const W = 1080;
      const H = 1920;
      const fps = 30;
      const fullAudioDur = (await probeDuration(audioPath)) || 60;
      const clipStart = Math.max(0, Math.min(fullAudioDur - 5, Number(startSec) || 0));
      const clipDur = Math.max(10, Math.min(59, Number(durationSec) || 45, fullAudioDur - clipStart));
      const isVideo = /\.(mp4|mov|webm|mkv)$/i.test(mediaPath);

      // Slice & shift subtitles to [0, clipDur]
      const slicedSubs = [];
      for (const s of subtitles || []) {
        const st = Number(s.start) || 0;
        const en = Number(s.end) || 0;
        if (en <= clipStart || st >= clipStart + clipDur) continue;
        const newSt = Math.max(0, st - clipStart);
        const newEn = Math.min(clipDur, en - clipStart);
        if (newEn - newSt >= 0.25) {
          slicedSubs.push({
            start: Number(newSt.toFixed(2)),
            end: Number(newEn.toFixed(2)),
            pali: s.pali ?? s.text ?? '',
          });
        }
      }
      if (ctaText && String(ctaText).trim() && clipDur >= 10) {
        slicedSubs.push({
          start: Number((clipDur - 4.5).toFixed(2)),
          end: Number((clipDur - 0.3).toFixed(2)),
          pali: String(ctaText).trim(),
        });
      }

      const safeSlug = String(titleSlug).replace(/[^a-zA-Z0-9-_]/g, '_') || 'dhamma_short';
      const subOpts = { ...(tpl.subtitle || {}), ...(subtitleStyle || {}) };
      const assPath = path.join(jobDir, 'short_my.ass');
      fs.writeFileSync(
        assPath,
        generateAssContent(slicedSubs, {
          width: W,
          height: H,
          fontName: subOpts.fontName || '',
          fontSize: Math.max(46, Math.min(72, Math.round((Number(subOpts.fontSize) || 64) * 0.85))),
          lineHeight: Number(subOpts.lineHeight) || 1.35,
          position: 'bottom',
          marginV: 380, // clears YouTube Shorts bottom title/UI overlay safely!
          bold: subOpts.bold !== false,
          italic: Boolean(subOpts.italic),
          textColor: subOpts.textColor || '#ffd166',
          outlineColor: subOpts.outlineColor || '#000000',
          boxEnabled: subOpts.boxEnabled !== false,
          boxColor: subOpts.boxColor || '#06070a',
          boxOpacity: Number(subOpts.boxOpacity ?? 0.62),
          boxPadding: Math.min(20, Number(subOpts.boxPadding) || 16),
          boxRadius: Number(subOpts.boxRadius ?? 18),
          maxCharsPerLine: 22,
          rounds: 1,
          roundDuration: clipDur,
        }),
        'utf8'
      );

      const outName = `${safeSlug}_9x16_short.mp4`;
      const finalOutPath = path.join(jobDir, outName);

      const cropXExpr =
        cropAlign === 'right'
          ? 'min(iw-1080\\,max(0\\,iw*0.72-540))'
          : cropAlign === 'left'
            ? 'min(iw-1080\\,max(0\\,iw*0.28-540))'
            : '(iw-1080)/2';

      const ffArgs = ['-y'];
      if (isVideo) ffArgs.push('-stream_loop', '-1', '-i', mediaPath);
      else ffArgs.push('-loop', '1', '-framerate', String(fps), '-i', mediaPath);

      ffArgs.push('-ss', String(clipStart), '-t', String(clipDur), '-i', audioPath);

      const wm = tpl.watermark || {};
      const wmPath = wm.enabled && wm.logoFile ? path.join(UPLOADS_DIR, path.basename(wm.logoFile)) : null;
      const hasWm = Boolean(wmPath && fs.existsSync(wmPath));
      if (hasWm) ffArgs.push('-i', wmPath);

      const vChain = [
        `scale=-2:${H}:flags=lanczos`,
        `crop=${W}:${H}:${cropXExpr}:0`,
        `setsar=1,fps=${fps}`,
      ];
      if (slicedSubs.length > 0) {
        vChain.push(`ass='${escapeFfmpegFilterPath(assPath)}'`);
      }
      const fadeOutStart = Math.max(1, Number((clipDur - 0.7).toFixed(2)));
      vChain.push('fade=t=in:st=0:d=0.6', `fade=t=out:st=${fadeOutStart}:d=0.7`);

      const filterParts = [];
      if (hasWm) {
        const alpha = Math.max(0.15, Math.min(1, Number(wm.opacity ?? 0.5)));
        filterParts.push(`[0:v]${vChain.join(',')}[vbase]`);
        filterParts.push(`[2:v]scale=96:-1,format=rgba,colorchannelmixer=aa=${alpha}[wm]`);
        filterParts.push(`[vbase][wm]overlay=W-w-36:64:format=auto,format=yuv420p[vout]`);
      } else {
        filterParts.push(`[0:v]${vChain.join(',')},format=yuv420p[vout]`);
      }

      const lufs = Number(tpl.audio?.normalizeLufs ?? -16);
      filterParts.push(`[1:a]loudnorm=I=${lufs}:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.5,afade=t=out:st=${fadeOutStart}:d=0.7[aout]`);

      ffArgs.push(
        '-filter_complex', filterParts.join(';'),
        '-map', '[vout]',
        '-map', '[aout]',
        '-t', String(Number(clipDur.toFixed(2))),
        '-c:v', 'libx264',
        '-profile:v', 'high',
        '-level', '4.1',
        '-preset', 'veryfast',
        '-crf', '20',
        '-pix_fmt', 'yuv420p',
        '-colorspace', 'bt709',
        '-color_primaries', 'bt709',
        '-color_trc', 'bt709',
        '-color_range', 'tv',
        '-c:a', 'aac',
        '-ar', '48000',
        '-ac', '2',
        '-b:a', '160k',
        '-movflags', '+faststart',
        finalOutPath
      );

      jobState.stage = `Composing 1080×1920 YouTube Short (${Math.round(clipDur)}s)...`;
      jobState.progress = 20;
      persistJobs();

      await runFfmpeg(
        ffArgs,
        (pct) => {
          jobState.progress = Math.min(98, 20 + Math.round(pct * 0.78));
          persistJobs();
        },
        clipDur
      );

      const stat = fs.statSync(finalOutPath);
      const mp4Rel = `/outputs/${jobId}/${outName}`;
      jobState.status = 'done';
      jobState.stage = '9:16 YouTube Short Ready!';
      jobState.progress = 100;
      jobState.outputs = {
        finalVideoUrl: mp4Rel,
        downloadVideoUrl: `/api/download?file=${encodeURIComponent(mp4Rel)}`,
      };
      jobState.meta = {
        fileSizeBytes: stat.size,
        durationSec: clipDur,
        resolution: `${W}x${H}`,
      };
      persistJobs();
    } catch (err) {
      jobState.status = 'error';
      jobState.error = err.message || String(err);
      jobState.stage = 'Short export failed';
      persistJobs();
    }
  })();
});

// Direct MP3 URL Import (e.g. dhammadownload.com) -> Studio Library + optional Episode attach + 5TB Drive Audio_Library backup
app.post('/api/import/audio-url', async (req, res) => {
  try {
    const rawUrl = String(req.body?.url || '').trim();
    const customName = String(req.body?.name || '').trim();
    const episodeId = String(req.body?.episodeId || '').trim();
    const backupToDrive = req.body?.backupToDrive !== false;

    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).json({ error: 'Valid http/https MP3 URL required.' });
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return res.status(400).json({ error: 'Only http/https URLs are allowed.' });
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.')
    ) {
      return res.status(400).json({ error: 'Local/private network URLs are blocked.' });
    }

    const isYouTubeUrl =
      host === 'youtu.be' ||
      host.endsWith('.youtu.be') ||
      host === 'youtube.com' ||
      host.endsWith('.youtube.com');

    const filename = `audio-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.mp3`;
    const fullPath = path.join(UPLOADS_DIR, filename);
    let displayName = customName;
    let fileBytes = 0;

    if (isYouTubeUrl) {
      // Extract real MP3 from YouTube URL using yt-dlp + FFmpeg (never save raw YouTube HTML as .mp3!)
      const ytDlpCandidates = [
        path.join(ROOT_DIR, '.venv', 'bin', 'yt-dlp'),
        '/usr/local/bin/yt-dlp',
        '/usr/bin/yt-dlp',
        'yt-dlp',
      ];
      const ytDlpBin = ytDlpCandidates.find((p) => p === 'yt-dlp' || fs.existsSync(p)) || 'yt-dlp';
      const outTemplate = fullPath.replace(/\.mp3$/i, '.%(ext)s');
      const ytArgs = [
        '--no-playlist',
        '-x',
        '--audio-format', 'mp3',
        '--audio-quality', '192K',
        '--ffmpeg-location', ffmpegPath || 'ffmpeg',
        '-o', outTemplate,
        rawUrl,
      ];
      const cookiesPath = path.join(DATA_DIR, 'youtube_cookies.txt');
      if (fs.existsSync(cookiesPath)) {
        ytArgs.unshift('--cookies', cookiesPath);
      }

      try {
        await new Promise((resolve, reject) => {
          const proc = spawn(ytDlpBin, ytArgs, { windowsHide: true });
          let stderr = '';
          proc.stderr.on('data', (d) => (stderr += d.toString('utf8')));
          proc.on('error', (err) => {
            if (err.code === 'ENOENT') {
              return reject(
                new Error(
                  'VPS မှာ yt-dlp မသွင်းရသေးပါ (pip install -U yt-dlp သို့မဟုတ် MP3 ဖိုင်ကို ကိုယ်တိုင် upload တင်ပါ)။'
                )
              );
            }
            reject(err);
          });
          proc.on('close', (code) => {
            if (code !== 0) {
              const cleanErr = stderr.trim().split(/\r?\n/).slice(-3).join(' | ');
              return reject(
                new Error(
                  `YouTube MP3 extraction failed: ${cleanErr || `exit ${code}`}. (YouTube bot/sign-in block ဖြစ်နေရင် ဖုန်း/PC ကနေ MP3 ဒေါင်းပြီး Studio မှာ Upload MP3 နဲ့ တင်ပါ။)`
                )
              );
            }
            resolve();
          });
        });
      } catch (ytErr) {
        try { if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath); } catch {}
        return res.status(400).json({ error: ytErr.message || String(ytErr) });
      }

      if (!fs.existsSync(fullPath)) {
        return res.status(400).json({ error: 'yt-dlp finished but MP3 output file was not produced.' });
      }
      fileBytes = fs.statSync(fullPath).size;
      if (!displayName) displayName = `youtube_${parsed.searchParams.get('v') || Date.now()}.mp3`;
    } else {
      const resp = await fetch(rawUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36',
        },
        redirect: 'follow',
      });
      if (!resp.ok) {
        return res.status(400).json({ error: `Failed to download URL (HTTP ${resp.status})` });
      }
      const contentType = String(resp.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
        return res.status(400).json({
          error: 'ဒီ URL က MP3 ဖိုင်မဟုတ်ဘဲ Website HTML page ဖြစ်နေပါတယ်။ Direct .mp3 link (ဥပမာ dhammadownload.com/...mp3) ကို ထည့်ပါ။',
        });
      }
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length < 4096) {
        return res.status(400).json({ error: 'Downloaded file is too small to be valid MP3 audio.' });
      }
      const headAscii = buf.subarray(0, 64).toString('utf8').trim().toLowerCase();
      if (headAscii.startsWith('<!doctype') || headAscii.startsWith('<html')) {
        return res.status(400).json({
          error: 'ဒေါင်းလိုက်တဲ့ဖိုင်က HTML webpage ဖြစ်နေပါတယ် (valid MP3 မဟုတ်ပါ)။',
        });
      }

      const urlBase = decodeURIComponent(path.basename(parsed.pathname || 'dhamma.mp3')).replace(/[^a-zA-Z0-9._-\u1000-\u109F]/g, '_');
      fs.writeFileSync(fullPath, buf);
      fileBytes = buf.length;
      if (!displayName) displayName = urlBase || filename;
    }

    const duration = Number(((await probeDuration(fullPath)) || 0).toFixed(2));
    if (duration <= 0) {
      try { fs.unlinkSync(fullPath); } catch {}
      return res.status(400).json({
        error: 'ဒေါင်းလိုက်တဲ့ဖိုင်က ဖွင့်လို့ရတဲ့ MP3/Audio ဖိုင်မဟုတ်ပါ (duration = 0s)။ ဖိုင်ကို ဖျက်လိုက်ပါပြီ။',
      });
    }

    libraryMeta[filename] = {
      originalName: displayName,
      sourceUrl: rawUrl,
      mediaType: 'audio',
      uploadedAt: Date.now(),
    };
    persistLibrary();

    let episode = null;
    const durationWarnings = [];
    if (duration > 0 && duration < 20) {
      durationWarnings.push(`Duration is very short (${duration}s) — may be incomplete.`);
    }

    // Auto-verify opening 45s via Gemini 3.5 Flash when API key is available so wrong MP3s are caught immediately!
    let verifyResult = null;
    const targetEp = episodeId ? episodeManager.get(episodeId) : null;
    const expectedTitle = targetEp?.burmeseTitle || customName.replace(/\.mp3$/i, '') || '';
    const apiKey = getGeminiKey();
    if (apiKey) {
      try {
        verifyResult = await verifyAudioWithGemini({
          audioPath: fullPath,
          expectedTitle,
          apiKey,
          runFfmpeg,
          probeDuration,
          tempDir: OUTPUTS_DIR,
        });
        if (Array.isArray(verifyResult.warnings)) {
          durationWarnings.push(...verifyResult.warnings);
        }
      } catch {}
    }

    if (episodeId) {
      const audioStatus = verifyResult?.matches_expected === false ? 'mismatch' : verifyResult?.matches_expected === true ? 'ready' : 'review';
      episode = episodeManager.update(episodeId, {
        audio: {
          status: audioStatus,
          file: filename,
          url: `/uploads/${filename}`,
          sourceUrl: rawUrl,
          duration,
          ...(verifyResult
            ? {
                verify: {
                  engine: verifyResult.engine,
                  detected_title_mm: verifyResult.detected_title_mm,
                  detected_title_en: verifyResult.detected_title_en,
                  audio_type: verifyResult.audio_type,
                  matches_expected: verifyResult.matches_expected,
                  mismatch_reason: verifyResult.mismatch_reason,
                  transcript_preview: verifyResult.transcript_preview,
                  warnings: verifyResult.warnings,
                  duration_sec: verifyResult.duration_sec,
                  verifiedAt: new Date().toISOString(),
                },
              }
            : {}),
        },
      });
    }

    let driveBackup = null;
    const origin = `${req.protocol}://${req.get('host')}`;
    if (backupToDrive && youtubeManager.getStatus(origin).driveConnected) {
      try {
        driveBackup = await gdriveManager.archiveAudioToLibrary({
          filePath: fullPath,
          displayName,
          fallbackOrigin: origin,
        });
      } catch {}
    }

    res.json({
      ok: true,
      audio_id: filename,
      filename,
      url: `/uploads/${filename}`,
      name: displayName,
      duration,
      bytes: fileBytes,
      warnings: durationWarnings,
      verify: verifyResult,
      driveBackup,
      episode,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// Fast First-35s Whisper Audio Content Verification (prevents wrong Sutta/sermon MP3s)
function getPythonExecutable() {
  const candidates = [
    path.join(ROOT_DIR, '.venv', 'bin', 'python'),
    path.join(ROOT_DIR, '.venv', 'Scripts', 'python.exe'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

async function runVerifyAudio(audioPath, expectedTitle = '') {
  const py = getPythonExecutable();
  const scriptPath = path.join(__dirname, 'verify_audio.py');
  return new Promise((resolve, reject) => {
    const child = spawn(
      py,
      [scriptPath, '--audio', audioPath, '--ffmpeg', ffmpegPath, '--sample-sec', '35', '--model', 'small', '--expected-title', expectedTitle],
      { windowsHide: true }
    );
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d.toString(); });
    child.stderr.on('data', (d) => { err += d.toString(); });
    child.on('close', (code) => {
      try {
        const line = out.trim().split(/\r?\n/).filter(Boolean).pop() || '{}';
        const parsed = JSON.parse(line);
        if (code !== 0 && !parsed.ok) return reject(new Error(parsed.error || err || 'verify_audio failed'));
        resolve(parsed);
      } catch {
        reject(new Error(err || out || `verify_audio exited ${code}`));
      }
    });
  });
}

app.post('/api/audio/verify', async (req, res) => {
  try {
    const audioFile = path.basename(String(req.body?.audioFile || ''));
    const episodeId = String(req.body?.episodeId || '').trim();
    const curEp = episodeId ? episodeManager.get(episodeId) : null;
    const expectedTitle = String(req.body?.expectedTitle || curEp?.burmeseTitle || '').trim();
    if (!audioFile) return res.status(400).json({ error: 'audioFile is required' });
    const fullPath = path.join(UPLOADS_DIR, audioFile);
    if (!fs.existsSync(fullPath)) return res.status(404).json({ error: 'Audio file not found' });

    const apiKey = getGeminiKey();
    let result;
    if (apiKey) {
      result = await verifyAudioWithGemini({
        audioPath: fullPath,
        expectedTitle,
        apiKey,
        runFfmpeg,
        probeDuration,
        tempDir: OUTPUTS_DIR,
      });
    } else {
      result = await runVerifyAudio(fullPath, expectedTitle);
    }

    if (curEp) {
      const nextStatus = result.matches_expected === false ? 'mismatch' : result.matches_expected === true ? 'ready' : curEp.audio?.status || 'ready';
      episodeManager.update(episodeId, {
        audio: {
          ...(curEp.audio || {}),
          status: nextStatus,
          verify: {
            engine: result.engine || 'whisper',
            detected_title_mm: result.detected_title_mm || '',
            detected_title_en: result.detected_title_en || '',
            audio_type: result.audio_type || '',
            matches_expected: result.matches_expected ?? null,
            mismatch_reason: result.mismatch_reason || '',
            transcript_preview: result.transcript_preview || '',
            warnings: result.warnings || [],
            duration_sec: result.duration_sec,
            verifiedAt: new Date().toISOString(),
          },
        },
      });
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// MP3 Audio Trimmer (Start / End sec -> clean trimmed MP3 in Library + optional attach to Episode + 5TB Drive backup)
app.post('/api/audio/trim', async (req, res) => {
  try {
    const audioFile = path.basename(String(req.body?.audioFile || ''));
    const startSec = Math.max(0, Number(req.body?.startSec) || 0);
    const endSec = Number(req.body?.endSec) || 0;
    const customName = String(req.body?.name || '').trim();
    const episodeId = String(req.body?.episodeId || '').trim();
    const backupToDrive = req.body?.backupToDrive !== false;

    if (!audioFile) return res.status(400).json({ error: 'audioFile is required' });
    const srcPath = path.join(UPLOADS_DIR, audioFile);
    if (!fs.existsSync(srcPath)) return res.status(404).json({ error: 'Source MP3 not found' });
    if (endSec <= startSec + 1) {
      return res.status(400).json({ error: 'End time must be at least 1 second after Start time.' });
    }

    const dur = Number((endSec - startSec).toFixed(2));
    const filename = `audio-trim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.mp3`;
    const outPath = path.join(UPLOADS_DIR, filename);

    await runFfmpeg([
      '-y',
      '-ss', String(startSec),
      '-t', String(dur),
      '-i', srcPath,
      '-vn',
      '-c:a', 'libmp3lame',
      '-b:a', '192k',
      '-ar', '44100',
      outPath,
    ]);

    const realDur = Number(((await probeDuration(outPath)) || dur).toFixed(2));
    const displayName = customName
      ? (/\.mp3$/i.test(customName) ? customName : `${customName}.mp3`)
      : `trimmed_${Math.round(startSec)}s_${Math.round(endSec)}s.mp3`;

    libraryMeta[filename] = {
      originalName: displayName,
      trimmedFrom: audioFile,
      mediaType: 'audio',
      uploadedAt: Date.now(),
    };
    persistLibrary();

    let episode = null;
    if (episodeId) {
      episode = episodeManager.update(episodeId, {
        audio: {
          status: 'ready',
          file: filename,
          url: `/uploads/${filename}`,
          duration: realDur,
        },
      });
    }

    let driveBackup = null;
    const origin = `${req.protocol}://${req.get('host')}`;
    if (backupToDrive && youtubeManager.getStatus(origin).driveConnected) {
      try {
        driveBackup = await gdriveManager.archiveAudioToLibrary({
          filePath: outPath,
          displayName,
          fallbackOrigin: origin,
        });
      } catch {}
    }

    res.json({
      ok: true,
      audio_id: filename,
      filename,
      url: `/uploads/${filename}`,
      name: displayName,
      duration: realDur,
      driveBackup,
      episode,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// 15-Second Instant Audio Mastering Preview (Noise Cleanup + Warm EQ + Temple Reverb + Ambience + Pitch/Speed)
app.post('/api/audio/master-preview', async (req, res) => {
  try {
    const audioFile = path.basename(String(req.body?.audioFile || ''));
    const startSec = Math.max(0, Number(req.body?.startSec) || 0);
    const previewDur = Math.max(5, Math.min(25, Number(req.body?.durationSec) || 15));
    if (!audioFile) return res.status(400).json({ error: 'audioFile is required' });
    const srcPath = path.join(UPLOADS_DIR, audioFile);
    if (!fs.existsSync(srcPath)) return res.status(404).json({ error: 'Source MP3 not found' });

    const { filterComplex, mapLabel, normalizedOptions } = buildAudioMasterFilterComplex(req.body || {});
    const previewDir = path.join(OUTPUTS_DIR, '_audio_preview');
    fs.mkdirSync(previewDir, { recursive: true });
    const outName = `preview_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mp3`;
    const outPath = path.join(previewDir, outName);

    await runFfmpeg([
      '-y',
      '-ss', String(startSec),
      '-t', String(previewDur),
      '-i', srcPath,
      '-vn',
      '-filter_complex', filterComplex,
      '-map', mapLabel,
      '-c:a', 'libmp3lame',
      '-b:a', '192k',
      '-ar', '44100',
      '-ac', '2',
      outPath,
    ]);

    res.json({
      ok: true,
      previewUrl: `/outputs/_audio_preview/${outName}`,
      options: normalizedOptions,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// Full-Length Non-Destructive Audio Mastering Job (Saves new mastered MP3 to Library & attaches to Episode)
app.post('/api/audio/master', async (req, res) => {
  try {
    const audioFile = path.basename(String(req.body?.audioFile || ''));
    const episodeId = String(req.body?.episodeId || '').trim();
    const customName = String(req.body?.name || '').trim();
    const backupToDrive = req.body?.backupToDrive !== false;

    if (!audioFile) return res.status(400).json({ error: 'audioFile is required' });
    const srcPath = path.join(UPLOADS_DIR, audioFile);
    if (!fs.existsSync(srcPath)) return res.status(404).json({ error: 'Source MP3 not found' });

    const { filterComplex, mapLabel, normalizedOptions } = buildAudioMasterFilterComplex(req.body || {});
    const srcDur = (await probeDuration(srcPath)) || 60;
    const expectedDur = srcDur / normalizedOptions.speed;
    const origin = `${req.protocol}://${req.get('host')}`;

    const jobId = `master-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const jobState = {
      id: jobId,
      status: 'running',
      stage: 'Applying Noise Cleanup, Warm EQ, Reverb & Ambience...',
      progress: 8,
      heartbeatAt: new Date().toISOString(),
      outputs: {},
      meta: { episodeId, audioFile, options: normalizedOptions },
      error: null,
    };
    jobs.set(jobId, jobState);
    persistJobs();
    res.json({ jobId });

    (async () => {
      try {
        const filename = `audio-master-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.mp3`;
        const outPath = path.join(UPLOADS_DIR, filename);

        await runFfmpeg(
          [
            '-y',
            '-i', srcPath,
            '-vn',
            '-filter_complex', filterComplex,
            '-map', mapLabel,
            '-c:a', 'libmp3lame',
            '-b:a', '192k',
            '-ar', '44100',
            '-ac', '2',
            outPath,
          ],
          (pct) => {
            jobState.progress = Math.min(92, 10 + Math.round(pct * 0.82));
            jobState.heartbeatAt = new Date().toISOString();
            persistJobs();
          },
          expectedDur
        );

        const realDur = Number(((await probeDuration(outPath)) || expectedDur).toFixed(2));
        const srcOrig = libraryMeta[audioFile]?.originalName || audioFile;
        const baseClean = srcOrig.replace(/\.mp3$/i, '').replace(/\s*\(Mastered\)$/i, '').trim();
        const displayName = customName
          ? (/\.mp3$/i.test(customName) ? customName : `${customName}.mp3`)
          : `${baseClean} (Mastered).mp3`;

        libraryMeta[filename] = {
          originalName: displayName,
          masteredFrom: audioFile,
          masterOptions: normalizedOptions,
          mediaType: 'audio',
          uploadedAt: Date.now(),
        };
        persistLibrary();

        // Attach to Episode & auto-scale existing subtitle timestamps if speed changed
        let episode = null;
        if (episodeId) {
          const curEp = episodeManager.get(episodeId);
          if (curEp) {
            const patch = {
              audio: {
                ...(curEp.audio || {}),
                status: 'ready',
                file: filename,
                url: `/uploads/${filename}`,
                duration: realDur,
                masteredFrom: curEp.audio?.masteredFrom || audioFile,
                masterOptions: normalizedOptions,
              },
            };
            const existingSubs = Array.isArray(curEp.subtitles?.segments) ? curEp.subtitles.segments : [];
            if (existingSubs.length > 0 && Math.abs(normalizedOptions.speed - 1.0) > 0.002) {
              const spd = normalizedOptions.speed;
              patch.subtitles = {
                ...(curEp.subtitles || {}),
                segments: existingSubs.map((s) => ({
                  ...s,
                  start: Number((Number(s.start || 0) / spd).toFixed(2)),
                  end: Number((Number(s.end || 0) / spd).toFixed(2)),
                })),
              };
            }
            episode = episodeManager.update(episodeId, patch);
          }
        }

        let driveBackup = null;
        if (backupToDrive && youtubeManager.getStatus(origin).driveConnected) {
          jobState.stage = 'Backing up Mastered MP3 to 5TB Google Drive...';
          jobState.progress = 95;
          persistJobs();
          try {
            driveBackup = await gdriveManager.archiveAudioToLibrary({
              filePath: outPath,
              displayName,
              fallbackOrigin: origin,
            });
          } catch {}
        }

        jobState.status = 'done';
        jobState.progress = 100;
        jobState.stage = `✅ Mastered MP3 Ready (${displayName})!`;
        jobState.heartbeatAt = new Date().toISOString();
        jobState.outputs = {
          audio_id: filename,
          filename,
          url: `/uploads/${filename}`,
          name: displayName,
          duration: realDur,
          options: normalizedOptions,
          driveBackup,
          episode,
        };
        persistJobs();
      } catch (err) {
        jobState.status = 'error';
        jobState.error = err.message || String(err);
        jobState.stage = 'Audio mastering failed';
        jobState.heartbeatAt = new Date().toISOString();
        persistJobs();
      }
    })();
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// ===== TEXT -> BURMESE AI VOICE MP3 + 0ms AUTO-SYNCED SRT (100% Original Copyright-Free Audio) =====
app.get('/api/tts/voices', (_, res) => {
  res.json({
    ok: true,
    voices: TTS_VOICES,
    hasGeminiKey: Boolean(getGeminiKey()),
  });
});

app.post('/api/tts/generate', async (req, res) => {
  try {
    const text = String(req.body?.text || '').trim();
    const episodeId = String(req.body?.episodeId || '').trim();
    const voice = String(req.body?.voice || 'my-MM-ThihaNeural').trim();
    const ratePercent = Math.max(-30, Math.min(25, Number(req.body?.ratePercent ?? -8)));
    const pitchHz = Math.max(-15, Math.min(15, Number(req.body?.pitchHz ?? -2)));
    const linePauseSec = Math.max(0.15, Math.min(2.0, Number(req.body?.linePauseSec ?? 0.38)));
    const paraPauseSec = Math.max(0.3, Math.min(3.5, Number(req.body?.paraPauseSec ?? 0.85)));
    const maxChars = Math.max(24, Math.min(68, Number(req.body?.maxChars ?? 48)));
    const masterPreset = String(req.body?.masterPreset || 'none').trim();
    const customName = String(req.body?.name || '').trim();
    const backupToDrive = req.body?.backupToDrive !== false;

    if (!text) return res.status(400).json({ error: 'စာသား (Script text) ထည့်ပေးပါ။' });
    if (text.length > 40000) return res.status(400).json({ error: 'Text is too long (max 40,000 chars per generation).' });

    const origin = `${req.protocol}://${req.get('host')}`;
    const jobId = `tts-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const jobState = {
      id: jobId,
      status: 'running',
      stage: 'Starting Burmese AI Voice + Auto-SRT generation...',
      progress: 4,
      heartbeatAt: new Date().toISOString(),
      outputs: {},
      meta: { episodeId, voice, masterPreset },
      error: null,
    };
    jobs.set(jobId, jobState);
    persistJobs();
    res.json({ jobId });

    (async () => {
      try {
        const filename = `audio-tts-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.mp3`;
        const outPath = path.join(UPLOADS_DIR, filename);

        const result = await generateBurmeseTtsAndSrt({
          text,
          voice,
          ratePercent,
          pitchHz,
          linePauseSec,
          paraPauseSec,
          maxChars,
          masterPreset,
          outMp3Path: outPath,
          apiKey: getGeminiKey(),
          pythonBin: getPythonExecutable(),
          ffmpegBin: ffmpegPath || 'ffmpeg',
          runFfmpeg,
          probeDuration,
          tempDir: OUTPUTS_DIR,
          onProgress: (pct, stage) => {
            jobState.progress = Math.min(95, pct);
            jobState.stage = stage;
            jobState.heartbeatAt = new Date().toISOString();
            persistJobs();
          },
        });

        const curEp = episodeId ? episodeManager.get(episodeId) : null;
        const baseTitle = customName || curEp?.burmeseTitle || 'dhamma_ai_voice';
        const displayName = /\.mp3$/i.test(baseTitle) ? baseTitle : `${baseTitle} (AI Voice).mp3`;

        libraryMeta[filename] = {
          originalName: displayName,
          ttsVoice: voice,
          ttsEngine: result.engine,
          masterPreset,
          mediaType: 'audio',
          uploadedAt: Date.now(),
        };
        persistLibrary();

        let episode = null;
        if (curEp) {
          episode = episodeManager.update(episodeId, {
            referenceText: text,
            audio: {
              ...(curEp.audio || {}),
              status: 'ready',
              file: filename,
              url: `/uploads/${filename}`,
              duration: result.duration,
              ttsVoice: voice,
              ttsEngine: result.engine,
            },
            subtitles: {
              ...(curEp.subtitles || {}),
              status: result.segments.length ? 'ready' : 'pending',
              segments: result.segments,
            },
          });
        }

        let driveBackup = null;
        if (backupToDrive && youtubeManager.getStatus(origin).driveConnected) {
          jobState.stage = 'Backing up AI Voice MP3 to 5TB Google Drive...';
          jobState.progress = 97;
          persistJobs();
          try {
            driveBackup = await gdriveManager.archiveAudioToLibrary({
              filePath: outPath,
              displayName,
              fallbackOrigin: origin,
            });
          } catch {}
        }

        jobState.status = 'done';
        jobState.progress = 100;
        jobState.stage = `✅ AI Voice MP3 (${result.duration}s) + ${result.segments.length} 0ms-Synced Subtitles Ready!`;
        jobState.heartbeatAt = new Date().toISOString();
        jobState.outputs = {
          audio_id: filename,
          filename,
          url: `/uploads/${filename}`,
          name: displayName,
          duration: result.duration,
          engine: result.engine,
          voice,
          segments: result.segments,
          cues_count: result.segments.length,
          driveBackup,
          episode,
        };
        persistJobs();
      } catch (err) {
        jobState.status = 'error';
        jobState.error = err.message || String(err);
        jobState.stage = 'AI Voice generation failed';
        jobState.heartbeatAt = new Date().toISOString();
        persistJobs();
      }
    })();
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// Fast server-side waveform peaks (2KB JSON, ~0.4s even for 4-hour MP3 — prevents Chrome cache lock & 1GB RAM decode!)
const audioPeaksCache = new Map();
app.get('/api/audio/peaks', async (req, res) => {
  try {
    const audioFile = path.basename(String(req.query.file || ''));
    const bars = Math.max(60, Math.min(800, Number(req.query.bars) || 460));
    if (!audioFile) return res.status(400).json({ error: 'file query param required' });
    const srcPath = path.join(UPLOADS_DIR, audioFile);
    if (!fs.existsSync(srcPath)) return res.status(404).json({ error: 'Audio file not found' });

    const cacheKey = `${audioFile}:${bars}`;
    if (audioPeaksCache.has(cacheKey)) {
      return res.json({ ok: true, peaks: audioPeaksCache.get(cacheKey) });
    }

    // Downsample to 1000 Hz mono 16-bit PCM in memory (~7MB for a 60-min MP3, 0.4s via FFmpeg)
    const chunks = [];
    await new Promise((resolve, reject) => {
      const proc = spawn(
        ffmpegPath || 'ffmpeg',
        ['-v', 'error', '-i', srcPath, '-vn', '-ac', '1', '-ar', '1000', '-f', 's16le', 'pipe:1'],
        { windowsHide: true }
      );
      proc.stdout.on('data', (d) => chunks.push(d));
      proc.on('close', (code) => (code === 0 || chunks.length ? resolve() : reject(new Error(`ffmpeg peaks exit ${code}`))));
      proc.on('error', reject);
    });

    const buf = Buffer.concat(chunks);
    const totalSamples = Math.floor(buf.length / 2);
    if (totalSamples < 10) return res.json({ ok: true, peaks: [] });

    const step = Math.max(1, Math.floor(totalSamples / bars));
    const peaks = [];
    for (let i = 0; i < bars; i++) {
      let maxVal = 0;
      const start = i * step;
      const end = Math.min(totalSamples, start + step);
      for (let j = start; j < end; j += 2) {
        const v = Math.abs(buf.readInt16LE(j * 2)) / 32768;
        if (v > maxVal) maxVal = v;
      }
      peaks.push(Number(maxVal.toFixed(3)));
    }

    audioPeaksCache.set(cacheKey, peaks);
    res.json({ ok: true, peaks });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err), peaks: [] });
  }
});

// Split long MP3 into sequential 10/12/15-min chunks for Gemini Web Chat SRT workflow (Zero API Key)
app.post('/api/audio/split-chunks', async (req, res) => {
  try {
    const audioFile = path.basename(String(req.body?.audioFile || ''));
    const chunkMinutes = Math.max(2, Math.min(30, Number(req.body?.chunkMinutes) || 10));
    if (!audioFile) return res.status(400).json({ error: 'audioFile is required' });
    const srcPath = path.join(UPLOADS_DIR, audioFile);
    if (!fs.existsSync(srcPath)) return res.status(404).json({ error: 'Audio file not found' });

    const safeSlug = path.basename(audioFile, path.extname(audioFile)).replace(/[^a-zA-Z0-9_-]/g, '_');
    const folderName = `${safeSlug}_${chunkMinutes}m`;
    const outDir = path.join(OUTPUTS_DIR, '_audio_chunks', folderName);

    const { totalDur, chunks } = await splitAudioIntoChunks({
      audioPath: srcPath,
      outDir,
      chunkMinutes,
      runFfmpeg,
      probeDuration,
      bitrate: '96k',
      sampleRate: 24000,
      channels: 1,
      prefix: 'part',
    });

    const mapped = chunks.map((c) => {
      const rel = `/outputs/_audio_chunks/${folderName}/${c.filename}`;
      return {
        index: c.index,
        total: c.total,
        label: c.label,
        startSec: c.startSec,
        endSec: c.endSec,
        durationSec: c.durationSec,
        filename: c.filename,
        bytes: c.bytes,
        previewUrl: rel,
        downloadUrl: `/api/download?file=${encodeURIComponent(rel)}`,
      };
    });

    res.json({ ok: true, duration: totalDur, chunkMinutes, chunks: mapped });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// Full-File Acoustic Subtitle Audit + Auto-Fix (Snaps drifted cues + Auto-splits all >6s cues + Detects missing speech gaps)
app.post('/api/subtitles/auto-fix', async (req, res) => {
  try {
    const episodeId = String(req.body?.episodeId || '').trim();
    const ep = episodeId ? episodeManager.get(episodeId) : null;
    const audioFile = path.basename(String(req.body?.audioFile || ep?.audio?.file || ''));
    const segments = Array.isArray(req.body?.segments) ? req.body.segments : ep?.subtitles?.segments || [];
    const applyAutoFix = req.body?.applyAutoFix !== false;
    const maxSegSec = Math.max(4, Math.min(8, Number(req.body?.maxSegSec) || 5.8));

    if (!audioFile) return res.status(400).json({ error: 'audioFile is required' });
    const srcPath = path.join(UPLOADS_DIR, audioFile);
    if (!fs.existsSync(srcPath)) return res.status(404).json({ error: 'Audio file not found' });

    const totalDur = Number(((await probeDuration(srcPath)) || ep?.audio?.duration || 0).toFixed(2));
    const report = await auditAndFixSubtitles({
      audioPath: srcPath,
      segments,
      totalDur,
      ffmpegBin: ffmpegPath || 'ffmpeg',
      maxSegSec,
      applyAutoFix,
    });

    if (ep && applyAutoFix) {
      episodeManager.update(ep.id, {
        subtitles: {
          ...(ep.subtitles || {}),
          status: report.segments.length ? 'ready' : 'pending',
          segments: report.segments,
        },
      });
    }

    res.json(report);
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// Fill ONLY missing vocal speech gaps detected by Auto-Audit using Gemini 3.5 Flash
app.post('/api/subtitles/fill-gaps', async (req, res) => {
  try {
    const episodeId = String(req.body?.episodeId || '').trim();
    const ep = episodeId ? episodeManager.get(episodeId) : null;
    const audioFile = path.basename(String(req.body?.audioFile || ep?.audio?.file || ''));
    const segments = Array.isArray(req.body?.segments) ? req.body.segments : ep?.subtitles?.segments || [];
    const gaps = Array.isArray(req.body?.gaps) ? req.body.gaps : [];

    if (!audioFile) return res.status(400).json({ error: 'audioFile is required' });
    const srcPath = path.join(UPLOADS_DIR, audioFile);
    if (!fs.existsSync(srcPath)) return res.status(404).json({ error: 'Audio file not found' });

    const apiKey = getGeminiKey();
    if (!apiKey) return res.status(400).json({ error: 'Gemini API key is required to fill missing gaps.' });

    const filled = await fillMissingSpeechGapsWithAi({
      audioPath: srcPath,
      existingSegments: segments,
      gaps,
      apiKey,
      title: ep?.burmeseTitle || '',
      runFfmpeg,
      ffmpegBin: ffmpegPath || 'ffmpeg',
      tempDir: OUTPUTS_DIR,
    });

    const totalDur = Number(((await probeDuration(srcPath)) || ep?.audio?.duration || 0).toFixed(2));
    const report = await auditAndFixSubtitles({
      audioPath: srcPath,
      segments: filled.segments,
      totalDur,
      ffmpegBin: ffmpegPath || 'ffmpeg',
      maxSegSec: 5.8,
      applyAutoFix: true,
    });

    if (ep) {
      episodeManager.update(ep.id, {
        subtitles: {
          ...(ep.subtitles || {}),
          status: report.segments.length ? 'ready' : 'pending',
          segments: report.segments,
        },
      });
    }

    res.json({ ...report, added_cues: filled.addedCount });
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// Re-Transcribe ONLY a broken time range (e.g. 50:00–62:49) in 1-min precision chunks without touching 00:00–50:00
app.post('/api/ai/retranscribe-range', async (req, res) => {
  try {
    const episodeId = String(req.body?.episodeId || '').trim();
    const ep = episodeId ? episodeManager.get(episodeId) : null;
    const audioFile = path.basename(String(req.body?.audioFile || ep?.audio?.file || ''));
    const existingSegments = Array.isArray(req.body?.segments) ? req.body.segments : ep?.subtitles?.segments || [];
    const startSec = Number(req.body?.startSec) || 0;
    const endSec = Number(req.body?.endSec) || 0;

    if (!audioFile) return res.status(400).json({ error: 'audioFile is required' });
    const srcPath = path.join(UPLOADS_DIR, audioFile);
    if (!fs.existsSync(srcPath)) return res.status(404).json({ error: 'Audio file not found' });

    const apiKey = getGeminiKey();
    if (!apiKey) return res.status(400).json({ error: 'Gemini API key is required.', needsKey: true });

    const jobId = `rangesrt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const jobState = {
      id: jobId,
      status: 'running',
      stage: 'Starting 1-min Precision Range Re-Transcribe...',
      progress: 5,
      outputs: {},
      meta: { episodeId, audioFile, startSec, endSec },
      error: null,
    };
    jobs.set(jobId, jobState);
    persistJobs();
    res.json({ jobId });

    (async () => {
      try {
        const result = await retranscribeAudioRange({
          audioPath: srcPath,
          startSec,
          endSec,
          existingSegments,
          apiKey,
          title: ep?.burmeseTitle || '',
          chunkSec: 60,
          runFfmpeg,
          probeDuration,
          ffmpegBin: ffmpegPath || 'ffmpeg',
          tempDir: OUTPUTS_DIR,
          onProgress: (pct, stage) => {
            jobState.progress = pct;
            jobState.stage = stage;
            persistJobs();
          },
        });

        // Auto-run acoustic audit/split so no >5.8s or >76-char cues remain!
        const totalDur = Number(((await probeDuration(srcPath)) || ep?.audio?.duration || 0).toFixed(2));
        const audited = await auditAndFixSubtitles({
          audioPath: srcPath,
          segments: result.segments,
          totalDur,
          ffmpegBin: ffmpegPath || 'ffmpeg',
          maxSegSec: 5.8,
          applyAutoFix: true,
        });

        if (ep) {
          episodeManager.update(ep.id, {
            subtitles: {
              ...(ep.subtitles || {}),
              status: audited.segments.length ? 'ready' : 'pending',
              segments: audited.segments,
            },
          });
        }

        jobState.status = 'done';
        jobState.progress = 100;
        jobState.stage = `Range fixed! (${result.range_cues} new cues, ${audited.segments.length} total)`;
        jobState.outputs = { ...result, segments: audited.segments, audit: audited };
        persistJobs();
      } catch (err) {
        jobState.status = 'error';
        jobState.error = err.message || String(err);
        jobState.stage = 'Range Re-Transcribe failed';
        persistJobs();
      }
    })();
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// 1-Click AI Pali/Burmese Spell-Check & Foreign Script (Thai/Devanagari) Cleaner
app.post('/api/subtitles/clean-pali', async (req, res) => {
  try {
    const episodeId = String(req.body?.episodeId || '').trim();
    const ep = episodeId ? episodeManager.get(episodeId) : null;
    const segments = Array.isArray(req.body?.segments) ? req.body.segments : ep?.subtitles?.segments || [];

    const apiKey = getGeminiKey();
    if (!apiKey) return res.status(400).json({ error: 'Gemini API key is required.', needsKey: true });

    const jobId = `cleanpali-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const jobState = {
      id: jobId,
      status: 'running',
      stage: 'Starting AI Pali Proofread & Thai/Foreign Script Cleanup...',
      progress: 5,
      heartbeatAt: new Date().toISOString(),
      outputs: {},
      meta: { episodeId },
      error: null,
    };
    jobs.set(jobId, jobState);
    persistJobs();
    res.json({ jobId });

    (async () => {
      try {
        const result = await cleanAndProofreadPaliSubtitles({
          segments,
          apiKey,
          title: ep?.burmeseTitle || '',
          onProgress: (pct, stage) => {
            jobState.progress = pct;
            jobState.stage = stage;
            jobState.heartbeatAt = new Date().toISOString();
            persistJobs();
          },
        });

        const foreignCheck = auditForeignCharsInSegments(result.segments);
        const dictReport = proofreadPaliDictionary(result.segments);

        if (ep) {
          episodeManager.update(ep.id, {
            subtitles: {
              ...(ep.subtitles || {}),
              status: result.segments.length ? 'ready' : 'pending',
              segments: result.segments,
            },
          });
        }

        jobState.status = foreignCheck.foreign_chars > 0 ? 'error' : 'done';
        jobState.progress = 100;
        jobState.heartbeatAt = new Date().toISOString();
        jobState.stage =
          foreignCheck.foreign_chars > 0
            ? `Proofread incomplete: ${foreignCheck.foreign_chars} foreign chars still remain.`
            : `Cleaned ${result.fixedCount} lines (${result.foreignFixed} foreign fixed, foreign=0, ${dictReport.unknown_tokens_count} Pali notes)`;
        jobState.error =
          foreignCheck.foreign_chars > 0
            ? `${foreignCheck.foreign_chars} foreign characters remain after cleanup.`
            : null;
        jobState.outputs = {
          ...result,
          foreign_chars: foreignCheck.foreign_chars,
          pali_dictionary: dictReport,
        };
        persistJobs();
      } catch (err) {
        jobState.status = 'error';
        jobState.error = err.message || String(err);
        jobState.stage = 'AI Pali Proofread failed';
        jobState.heartbeatAt = new Date().toISOString();
        persistJobs();
      }
    })();
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
});

// Zero-Click 1-Click AI SRT Generator (3-Stage Bulletproof Pipeline: 1.5-min Audio Chunks -> Pali/Thai Spell-Check -> Acoustic Audit & Auto-Split)
app.post('/api/ai/generate-srt', async (req, res) => {
  try {
    const audioFile = path.basename(String(req.body?.audioFile || ''));
    const episodeId = String(req.body?.episodeId || '').trim();
    const referenceText = String(req.body?.referenceText || '').trim();
    const title = String(req.body?.title || '').trim();
    const chunkMinutes = Math.max(1, Math.min(12, Number(req.body?.chunkMinutes) || 1.5));

    if (!audioFile) return res.status(400).json({ error: 'audioFile is required' });
    const srcPath = path.join(UPLOADS_DIR, audioFile);
    if (!fs.existsSync(srcPath)) return res.status(404).json({ error: 'Audio file not found' });

    const apiKey = getGeminiKey();
    if (!apiKey) {
      return res.status(400).json({
        error: 'Gemini API key is not set. Enter your key in AI SRT Settings (or VPS .env GEMINI_API_KEY).',
        needsKey: true,
      });
    }

    const jobId = `aisrt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const jobState = {
      id: jobId,
      status: 'running',
      stage: 'Stage 1/3: Starting 1.5-min precision AI SRT...',
      progress: 4,
      heartbeatAt: new Date().toISOString(),
      outputs: {},
      meta: { episodeId, audioFile },
      error: null,
    };
    jobs.set(jobId, jobState);
    persistJobs();
    res.json({ jobId });

    (async () => {
      const touchHeartbeat = (stageMsg) => {
        jobState.heartbeatAt = new Date().toISOString();
        if (stageMsg) jobState.stage = stageMsg;
        persistJobs();
      };
      const hbTimer = setInterval(() => {
        if (jobState.status === 'running') {
          jobState.heartbeatAt = new Date().toISOString();
          persistJobs();
        }
      }, 25000);

      try {
        // Stage 1: Drift-free 1.5-min audio chunks via Gemini 3.5 Flash (with built-in 2x chunk retry)
        const result = await generateAiSrtForAudio({
          audioPath: srcPath,
          apiKey,
          referenceText,
          title,
          chunkMinutes,
          runFfmpeg,
          probeDuration,
          ffmpegBin: ffmpegPath || 'ffmpeg',
          tempDir: OUTPUTS_DIR,
          onProgress: (pct, stage) => {
            jobState.progress = Math.min(68, Math.round(pct * 0.68));
            touchHeartbeat(`Stage 1/3: ${stage}`);
          },
        });

        // Stage 2: Automatic Pali/Burmese Proofread + Deterministic Thai/Devanagari/Latin Transliteration + 2x Foreign Retry
        jobState.progress = 70;
        touchHeartbeat('Stage 2/3: AI Proofreading Pali spelling & enforcing foreign_chars=0...');
        let cleanedSegments = result.segments;
        let proofreadStats = { fixedCount: 0, foreignFixed: 0, foreignRemaining: 0 };
        try {
          const pr = await cleanAndProofreadPaliSubtitles({
            segments: result.segments,
            apiKey,
            title,
            onProgress: (pct, stg) => {
              jobState.progress = 70 + Math.round(pct * 0.14);
              touchHeartbeat(`Stage 2/3: ${stg}`);
            },
          });
          cleanedSegments = pr.segments;
          proofreadStats = {
            fixedCount: pr.fixedCount,
            foreignFixed: pr.foreignFixed,
            foreignRemaining: pr.foreignRemaining ?? 0,
            foreignTransliterated: pr.foreignTransliterated ?? 0,
          };
        } catch {}

        // Stage 3: Full-File Acoustic Audit + Auto-Split (>6.4s / >76 chars) + Overlap=0 + Coverage Gate (>10s gap -> auto-retry 2x!)
        jobState.progress = 86;
        touchHeartbeat('Stage 3/3: Acoustic coverage gate, silence-snap & <=6.5s split...');
        const totalDur = Number(((await probeDuration(srcPath)) || result.duration_sec || 0).toFixed(2));
        let audited = await auditAndFixSubtitles({
          audioPath: srcPath,
          segments: cleanedSegments,
          totalDur,
          ffmpegBin: ffmpegPath || 'ffmpeg',
          maxSegSec: 5.8,
          applyAutoFix: true,
        });

        // CHUNK COVERAGE GATE AUTO-RETRY: If any vocal gap > 10s remains, auto-retry those exact ranges up to 2x!
        const gapRetryHistory = [];
        for (let retryIdx = 1; retryIdx <= 2 && audited.missing_ranges_gt_10s.length > 0; retryIdx++) {
          const gapsNow = audited.missing_ranges_gt_10s;
          jobState.progress = Math.min(96, 86 + retryIdx * 4);
          touchHeartbeat(
            `Stage 3/3: Coverage gate detected ${gapsNow.length} missing vocal chunk(s) >10s — Auto-Retry ${retryIdx}/2...`
          );
          try {
            const filled = await fillMissingSpeechGapsWithAi({
              audioPath: srcPath,
              segments: audited.segments,
              gaps: gapsNow,
              apiKey,
              title,
              runFfmpeg,
              tempDir: OUTPUTS_DIR,
              onProgress: (_p, stg) => {
                touchHeartbeat(`Stage 3/3 (Retry ${retryIdx}/2): ${stg}`);
              },
            });
            gapRetryHistory.push({
              attempt: retryIdx,
              gaps_targeted: gapsNow.length,
              cues_added: filled.addedCount || 0,
            });
            let nextSegs = filled.segments;
            // Re-proofread any foreign scripts introduced in recovered cues
            try {
              const prRetry = await cleanAndProofreadPaliSubtitles({
                segments: nextSegs,
                apiKey,
                title,
                onProgress: (_p, stg) => touchHeartbeat(`Stage 3/3 (Retry ${retryIdx}/2): ${stg}`),
              });
              nextSegs = prRetry.segments;
              proofreadStats.fixedCount += prRetry.fixedCount || 0;
              proofreadStats.foreignFixed += prRetry.foreignFixed || 0;
            } catch {}

            audited = await auditAndFixSubtitles({
              audioPath: srcPath,
              segments: nextSegs,
              totalDur,
              ffmpegBin: ffmpegPath || 'ffmpeg',
              maxSegSec: 5.8,
              applyAutoFix: true,
            });
          } catch (retryErr) {
            gapRetryHistory.push({
              attempt: retryIdx,
              gaps_targeted: gapsNow.length,
              error: retryErr.message || String(retryErr),
            });
          }
        }

        const finalSegments = audited.segments;
        const missingRanges = audited.missing_ranges_gt_10s || [];
        const foreignCount = audited.summary?.foreign_chars ?? 0;
        const overlapCount = audited.summary?.overlap_count ?? 0;
        const longAfter = audited.summary?.long_after ?? 0;

        // HARD GATE: NEVER report false success if missing vocal chunk >10s, foreign_chars > 0, or overlap > 0!
        const gateFailures = [];
        if (missingRanges.length > 0) {
          const rangeText = missingRanges
            .map((g) => `${g.start}s–${g.end}s (${g.speechSec ?? g.gapSec ?? Number((g.end - g.start).toFixed(1))}s)`)
            .join(', ');
          gateFailures.push(
            `Chunk coverage gate FAILED after 2 auto-retries: ${missingRanges.length} missing vocal range(s) >10s [${rangeText}] (coverage ${audited.summary.coverage_pct}%)`
          );
        }
        if (foreignCount > 0) {
          gateFailures.push(`Foreign-script gate FAILED: ${foreignCount} non-Myanmar character(s) remain`);
        }
        if (overlapCount > 0) {
          gateFailures.push(`Overlap gate FAILED: ${overlapCount} overlapping subtitle cue(s) remain`);
        }

        if (episodeId) {
          const cur = episodeManager.get(episodeId);
          if (cur) {
            episodeManager.update(episodeId, {
              subtitles: {
                ...(cur.subtitles || {}),
                status: gateFailures.length > 0 ? 'needs_review' : finalSegments.length ? 'ready' : 'pending',
                segments: finalSegments,
              },
            });
          }
        }

        if (gateFailures.length > 0) {
          jobState.status = 'error';
          jobState.progress = 100;
          jobState.error = gateFailures.join(' | ');
          jobState.stage = `❌ SRT Quality Gate FAILED (${missingRanges.length} missing ranges >10s, foreign=${foreignCount}, overlap=${overlapCount})`;
          jobState.outputs = {
            ...result,
            segments: finalSegments,
            count: finalSegments.length,
            proofread: proofreadStats,
            audit: audited,
            missing_ranges_gt_10s: missingRanges,
            gap_retry_history: gapRetryHistory,
          };
          touchHeartbeat();
          return;
        }

        jobState.status = 'done';
        jobState.progress = 100;
        jobState.stage = `✅ Bulletproof SRT ready (${finalSegments.length} cues, coverage ${audited.summary.coverage_pct}%, foreign=0, overlap=0, ${longAfter} long warnings, ${audited.summary.unknown_pali_tokens_count || 0} Pali notes)`;
        jobState.outputs = {
          ...result,
          segments: finalSegments,
          count: finalSegments.length,
          proofread: proofreadStats,
          audit: audited,
          missing_ranges_gt_10s: [],
          gap_retry_history: gapRetryHistory,
        };
        touchHeartbeat();
      } catch (err) {
        jobState.status = 'error';
        jobState.error = err.message || String(err);
        jobState.stage = 'AI SRT failed';
        touchHeartbeat();
      } finally {
        clearInterval(hbTimer);
      }
    })();
  } catch (err) {
    res.status(500).json({ error: err.message || String(err) });
  }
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

// Local faster-whisper word-level forced alignment (ASYNC JOB — zero API key, zero waveform guessing)
app.post('/api/whisper/transcribe', async (req, res) => {
  const { audioFile, referenceText = '', maxChars = 48 } = req.body || {};
  if (!audioFile) return res.status(400).json({ error: 'audioFile is required.' });
  const audioPath = path.join(UPLOADS_DIR, path.basename(audioFile));
  if (!fs.existsSync(audioPath)) return res.status(404).json({ error: 'Audio file not found.' });

  const jobId = `trans-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const jobState = {
    id: jobId,
    status: 'transcribing',
    stage: `Running local Whisper (${process.env.WHISPER_MODEL || 'medium'}, full-audio word alignment)...`,
    progress: 15,
    outputs: {},
    meta: {},
    error: null,
  };
  jobs.set(jobId, jobState);
  persistJobs();
  res.json({ jobId, status: 'transcribing' });

  (async () => {
    try {
      const result = await runWhisperAlignForApi({
        audioPath,
        referenceText,
        maxChars,
        tempDir: OUTPUTS_DIR,
      });
      const segments = (result.segments || []).map((s, i) => ({
        id: `wh-${Date.now()}-${i}`,
        start: s.start,
        end: s.end,
        pali: s.text,
        en: '',
      }));
      jobState.status = 'done';
      jobState.stage = `Aligned ${segments.length} segments (${result.mode})`;
      jobState.progress = 100;
      jobState.outputs = { segments, mode: result.mode, model: result.model };
      jobState.meta = { durationSec: result.duration };
      persistJobs();
    } catch (err) {
      jobState.status = 'error';
      jobState.error = err.message || String(err);
      jobState.stage = 'Transcription failed';
      persistJobs();
    }
  })();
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

const { verifyOAuthAccessToken } = attachMcpOAuth(app, {
  DATA_DIR,
  getAdminPassword,
  getMcpToken,
  verifyAdminCookie,
});

attachMcpEndpoint(app, {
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
});

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (_, res) => res.sendFile(path.join(DIST_DIR, 'index.html')));
}

app.listen(PORT, () => {
  console.log(`Kyar Yeik Dhamma Studio server running at http://localhost:${PORT}`);
});
