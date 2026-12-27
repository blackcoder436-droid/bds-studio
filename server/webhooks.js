import crypto from 'crypto';
import path from 'path';
import { createDiskStore } from './store.js';

const MAX_HISTORY = 50;
const NONCE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Revision Webhook Dispatcher — instantly wakes Master Brain (Muse) whenever an episode
 * enters pending/redo with a redo_reason.
 * Features:
 *  - Immediate POST (<5s delivery) with configurable URL + secret header + HMAC-SHA256 signature
 *  - Exponential backoff retries (0s, 2s, 6s, 15s) on network / 5xx / 429 errors
 *  - Persistent deduplication by queued_at nonce (`${episode_id}:${queued_at}`)
 *  - Delivery audit log (last 50 deliveries)
 */
export function createRevisionWebhookManager(dataDir, { getConfig, retryDelaysMs = [0, 2000, 6000, 15000], timeoutMs = 10000 } = {}) {
  const store = createDiskStore(path.join(dataDir, 'webhook_deliveries.json'), {
    nonces: {},
    history: [],
  });
  const inFlightNonces = new Set();

  function readWebhookConfig() {
    const cfg = (typeof getConfig === 'function' ? getConfig() : {}) || {};
    const url = String(cfg.masterBrainWebhookUrl || process.env.MASTER_BRAIN_WEBHOOK_URL || '').trim();
    const secret = String(cfg.masterBrainWebhookSecret || process.env.MASTER_BRAIN_WEBHOOK_SECRET || '').trim();
    const secretHeader = String(
      cfg.masterBrainWebhookSecretHeader || process.env.MASTER_BRAIN_WEBHOOK_SECRET_HEADER || 'X-Studio-Webhook-Secret'
    ).trim() || 'X-Studio-Webhook-Secret';
    const enabled = cfg.masterBrainWebhookEnabled !== false;
    return { url, secret, secretHeader, enabled };
  }

  function pruneOldNonces(nonces) {
    const now = Date.now();
    const out = {};
    for (const [k, ts] of Object.entries(nonces || {})) {
      if (typeof ts === 'number' && now - ts < NONCE_TTL_MS) {
        out[k] = ts;
      }
    }
    return out;
  }

  function recordDelivery(entry, markNonce = false) {
    const data = store.read();
    const nonces = pruneOldNonces(data.nonces);
    if (markNonce && entry.nonce) {
      nonces[entry.nonce] = Date.now();
    }
    const history = [entry, ...(Array.isArray(data.history) ? data.history : [])].slice(0, MAX_HISTORY);
    store.write({ nonces, history });
  }

  function buildPayload(episode, meta = {}) {
    const queuedAt = episode.queued_at || new Date().toISOString();
    const nonce = `${episode.id}:${queuedAt}`;
    const owner = episode.assigned_to || episode.produced_by || null;
    return {
      event: meta.event || 'episode.revision_requested',
      nonce,
      episode_id: episode.id,
      title: episode.burmeseTitle || episode.englishSubtitle || episode.id,
      english_title: episode.englishSubtitle || '',
      production_status: episode.production_status || 'pending',
      redo_reason: episode.redo_reason || '',
      assigned_to: episode.assigned_to || null,
      owner,
      produced_by: episode.produced_by || null,
      queued_at: queuedAt,
      animation_id: episode.animation_id || episode.animation?.file || null,
      attempt_count: Number(episode.attempt_count || 0),
      actor: meta.actor || 'user',
      sent_at: new Date().toISOString(),
    };
  }

  async function dispatchRevisionWebhook(episode, meta = {}) {
    if (!episode || !episode.id) {
      return { ok: false, skipped: true, reason: 'invalid_episode' };
    }
    const redoReason = String(episode.redo_reason || '').trim();
    const status = String(episode.production_status || '').toLowerCase();
    const isTest = Boolean(meta.isTest);
    if (!isTest && (!redoReason || !['pending', 'redo'].includes(status))) {
      return { ok: false, skipped: true, reason: 'not_a_revision_event' };
    }

    const { url, secret, secretHeader, enabled } = readWebhookConfig();
    const payload = buildPayload(episode, meta);
    const nonce = payload.nonce;

    if (!enabled || !url) {
      const entry = {
        nonce,
        episode_id: payload.episode_id,
        title: payload.title,
        event: payload.event,
        url: url || null,
        ok: false,
        skipped: true,
        status_code: null,
        attempts: 0,
        duration_ms: 0,
        error: !url ? 'webhook_url_not_configured' : 'webhook_disabled',
        sent_at: new Date().toISOString(),
      };
      if (isTest) recordDelivery(entry, false);
      return entry;
    }

    // Dedupe by queued_at nonce so duplicate status writes NEVER wake Master Brain twice
    if (!meta.force) {
      const data = store.read();
      if (inFlightNonces.has(nonce) || Boolean(data.nonces?.[nonce])) {
        return {
          ok: true,
          skipped: true,
          reason: 'duplicate_nonce',
          nonce,
          episode_id: payload.episode_id,
        };
      }
    }

    inFlightNonces.add(nonce);
    const startedAt = Date.now();
    const rawBody = JSON.stringify(payload);
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'User-Agent': 'KyarYeikDhammaStudio-Webhook/1.0',
      'X-Studio-Event': payload.event,
      'X-Studio-Delivery-Id': nonce,
    };
    if (secret) {
      headers[secretHeader] = secret;
      const sig = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
      headers['X-Studio-Signature-256'] = `sha256=${sig}`;
    }

    let lastStatus = null;
    let lastError = null;
    let attempts = 0;
    let ok = false;

    try {
      for (let i = 0; i < retryDelaysMs.length; i++) {
        const delay = retryDelaysMs[i];
        if (delay > 0) {
          await new Promise((r) => setTimeout(r, delay));
        }
        attempts = i + 1;
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), timeoutMs);
          let resp;
          try {
            resp = await fetch(url, {
              method: 'POST',
              headers,
              body: rawBody,
              signal: controller.signal,
            });
          } finally {
            clearTimeout(timer);
          }

          lastStatus = resp.status;
          if (resp.ok) {
            ok = true;
            lastError = null;
            break;
          }

          const bodySnippet = await resp.text().catch(() => '');
          lastError = `HTTP ${resp.status}${bodySnippet ? `: ${bodySnippet.slice(0, 180)}` : ''}`;
          // Retry only on 408, 429, or 5xx
          if (resp.status !== 408 && resp.status !== 429 && resp.status < 500) {
            break;
          }
        } catch (err) {
          lastError = err?.name === 'AbortError' ? `Timeout after ${timeoutMs}ms` : (err?.message || String(err));
        }
      }

      const entry = {
        nonce,
        episode_id: payload.episode_id,
        title: payload.title,
        event: payload.event,
        url,
        ok,
        skipped: false,
        status_code: lastStatus,
        attempts,
        duration_ms: Date.now() - startedAt,
        error: lastError,
        sent_at: new Date().toISOString(),
      };
      recordDelivery(entry, ok && !isTest);
      return entry;
    } finally {
      inFlightNonces.delete(nonce);
    }
  }

  function getStatus() {
    const { url, secret, secretHeader, enabled } = readWebhookConfig();
    const data = store.read();
    return {
      configured: Boolean(url),
      enabled,
      url,
      secretHeader,
      hasSecret: Boolean(secret),
      maskedSecret: secret ? `${secret.slice(0, 4)}••••${secret.slice(-3)}` : '',
      history: Array.isArray(data.history) ? data.history.slice(0, 20) : [],
    };
  }

  return {
    dispatchRevisionWebhook,
    buildPayload,
    getStatus,
    readWebhookConfig,
  };
}
