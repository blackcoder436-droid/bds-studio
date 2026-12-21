import path from 'path';
import { createDiskStore } from './store.js';

const DEFAULT_TEMPLATE = {
  id: 'tpl-kyar-yeik-default',
  name: 'ကြာရိပ်ဓမ္မ — Standard 1080p',
  isDefault: true,
  updatedAt: Date.now(),
  animation: {
    crossfadeSec: 0.5,
  },
  watermark: {
    enabled: false,
    logoFile: '',
    logoName: '',
    position: 'top-right',
    scaleWidth: 110,
    opacity: 0.45,
  },
  fade: {
    fadeInSec: 1.0,
    fadeOutSec: 1.0,
  },
  audio: {
    normalizeLufs: -16,
    ambienceMode: 'mute', // 'mute' | 'low' (-32dB)
  },
  subtitle: {
    fontSize: 58,
    marginV: 74,
    textColor: '#ffffff',
    boxEnabled: true,
    boxOpacity: 0.68,
    maxCharsPerLine: 42,
  },
  output: {
    width: 1920,
    height: 1080,
    fps: 30,
    audioBitrate: '160k',
  },
};

export function createTemplateManager(dataDir) {
  const store = createDiskStore(path.join(dataDir, 'templates.json'), {
    templates: [DEFAULT_TEMPLATE],
  });
  const state = store.read();
  if (!Array.isArray(state.templates) || state.templates.length === 0) {
    state.templates = [DEFAULT_TEMPLATE];
    store.write(state);
  }

  function save() {
    store.write(state);
  }

  function list() {
    return [...state.templates].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  function get(id) {
    return state.templates.find((t) => t.id === id) || null;
  }

  function create(payload = {}) {
    const tpl = {
      ...structuredClone(DEFAULT_TEMPLATE),
      ...payload,
      id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: String(payload.name || 'New Dhamma Template').trim(),
      isDefault: false,
      updatedAt: Date.now(),
      animation: { ...DEFAULT_TEMPLATE.animation, ...(payload.animation || {}) },
      watermark: { ...DEFAULT_TEMPLATE.watermark, ...(payload.watermark || {}) },
      fade: { ...DEFAULT_TEMPLATE.fade, ...(payload.fade || {}) },
      audio: { ...DEFAULT_TEMPLATE.audio, ...(payload.audio || {}) },
      subtitle: { ...DEFAULT_TEMPLATE.subtitle, ...(payload.subtitle || {}) },
      output: { ...DEFAULT_TEMPLATE.output, ...(payload.output || {}) },
    };
    state.templates.push(tpl);
    save();
    return tpl;
  }

  function update(id, patch = {}) {
    const idx = state.templates.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    const cur = state.templates[idx];
    const next = {
      ...cur,
      ...patch,
      id: cur.id,
      updatedAt: Date.now(),
      animation: patch.animation ? { ...cur.animation, ...patch.animation } : cur.animation,
      watermark: patch.watermark ? { ...cur.watermark, ...patch.watermark } : cur.watermark,
      fade: patch.fade ? { ...cur.fade, ...patch.fade } : cur.fade,
      audio: patch.audio ? { ...cur.audio, ...patch.audio } : cur.audio,
      subtitle: patch.subtitle ? { ...cur.subtitle, ...patch.subtitle } : cur.subtitle,
      output: patch.output ? { ...cur.output, ...patch.output } : cur.output,
    };
    state.templates[idx] = next;
    save();
    return next;
  }

  function remove(id) {
    if (state.templates.length <= 1) return false;
    const before = state.templates.length;
    state.templates = state.templates.filter((t) => t.id !== id);
    if (state.templates.length !== before) {
      save();
      return true;
    }
    return false;
  }

  return { list, get, create, update, remove };
}
