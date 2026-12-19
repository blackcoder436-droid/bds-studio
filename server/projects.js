import path from 'path';
import { createDiskStore } from './store.js';

export function createProjectManager(dataDir) {
  const store = createDiskStore(path.join(dataDir, 'projects.json'), { projects: [] });
  const state = store.read();
  if (!Array.isArray(state.projects)) state.projects = [];

  function save() {
    store.write(state);
  }

  function list() {
    return [...state.projects].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  function get(id) {
    return state.projects.find((p) => p.id === id) || null;
  }

  function create({
    name = 'Untitled Project',
    width = 1920,
    height = 1080,
    fps = 30,
    aspectLabel = '16:9',
  } = {}) {
    const now = Date.now();
    const project = {
      id: `proj-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name: String(name || 'Untitled Project').trim(),
      width: Math.max(320, Math.min(3840, Number(width) || 1920)),
      height: Math.max(320, Math.min(3840, Number(height) || 1080)),
      fps: [24, 30, 60].includes(Number(fps)) ? Number(fps) : 30,
      aspectLabel: aspectLabel || `${width}x${height}`,
      createdAt: now,
      updatedAt: now,
      tracks: {
        video: [],
        audio: [],
        text: [],
      },
      exportSettings: {
        normalizeAudio: true,
        fadeInSec: 1.0,
        fadeOutSec: 1.5,
      },
    };
    state.projects.push(project);
    save();
    return project;
  }

  function update(id, patch) {
    const idx = state.projects.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const cur = state.projects[idx];
    const next = {
      ...cur,
      ...patch,
      id: cur.id,
      createdAt: cur.createdAt,
      updatedAt: Date.now(),
      tracks: patch.tracks ? { ...cur.tracks, ...patch.tracks } : cur.tracks,
      exportSettings: patch.exportSettings
        ? { ...cur.exportSettings, ...patch.exportSettings }
        : cur.exportSettings,
    };
    state.projects[idx] = next;
    save();
    return next;
  }

  function remove(id) {
    const before = state.projects.length;
    state.projects = state.projects.filter((p) => p.id !== id);
    if (state.projects.length !== before) {
      save();
      return true;
    }
    return false;
  }

  return { list, get, create, update, remove };
}
