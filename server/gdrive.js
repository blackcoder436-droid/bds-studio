import fs from 'fs';
import path from 'path';
import { createDiskStore } from './store.js';

const ROOT_FOLDER_NAME = 'KyarYeikDhamma_Archive';
const SUBFOLDERS = ['Final_Videos', 'Animations', 'Thumbnails', 'Subtitles'];

export function createGoogleDriveManager(dataDir, youtubeManager) {
  const folderStore = createDiskStore(path.join(dataDir, 'gdrive_folders.json'), {
    rootId: '',
    subfolders: {},
  });

  async function findOrCreateFolder(accessToken, name, parentId = '') {
    const qParts = [
      `mimeType='application/vnd.google-apps.folder'`,
      `name='${name.replace(/'/g, "\\'")}'`,
      'trashed=false',
    ];
    if (parentId) qParts.push(`'${parentId}' in parents`);

    const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qParts.join(' and '))}&fields=files(id,name)&pageSize=5`;
    const sr = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const sj = await sr.json();
    if (!sr.ok) {
      throw new Error(
        sj.error?.message ||
          `Google Drive API error (${sr.status}). Make sure Google Drive API is enabled and reconnect Google OAuth.`
      );
    }
    if (sj.files?.[0]?.id) return sj.files[0].id;

    const createResp = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });
    const cj = await createResp.json();
    if (!createResp.ok || !cj.id) {
      throw new Error(cj.error?.message || 'Failed to create Google Drive archive folder');
    }
    return cj.id;
  }

  async function ensureFolders(accessToken) {
    const cached = folderStore.read();
    if (cached.rootId && SUBFOLDERS.every((sf) => cached.subfolders?.[sf])) {
      return cached;
    }
    const rootId = cached.rootId || (await findOrCreateFolder(accessToken, ROOT_FOLDER_NAME));
    const subfolders = { ...(cached.subfolders || {}) };
    for (const sf of SUBFOLDERS) {
      if (!subfolders[sf]) {
        subfolders[sf] = await findOrCreateFolder(accessToken, sf, rootId);
      }
    }
    const next = { rootId, subfolders };
    folderStore.write(next);
    return next;
  }

  async function uploadFileResumable(accessToken, filePath, targetName, mimeType, parentId) {
    const stat = fs.statSync(filePath);
    const initResp = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': mimeType,
          'X-Upload-Content-Length': String(stat.size),
        },
        body: JSON.stringify({
          name: targetName,
          parents: [parentId],
        }),
      }
    );
    if (!initResp.ok) {
      const txt = await initResp.text();
      throw new Error(`Drive upload init failed (${initResp.status}): ${txt.slice(0, 260)}`);
    }
    const uploadUrl = initResp.headers.get('location');
    if (!uploadUrl) throw new Error('Google Drive did not return resumable upload URL');

    const buf = fs.readFileSync(filePath);
    const putResp = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': mimeType,
        'Content-Length': String(stat.size),
      },
      body: buf,
    });
    const json = await putResp.json();
    if (!putResp.ok || !json.id) {
      throw new Error(`Drive file upload failed (${putResp.status}): ${JSON.stringify(json).slice(0, 260)}`);
    }
    return {
      id: json.id,
      name: json.name || targetName,
      url: json.webViewLink || `https://drive.google.com/file/d/${json.id}/view`,
      bytes: stat.size,
      uploadedAt: new Date().toISOString(),
    };
  }

  async function archiveEpisode({
    episode,
    videoPath = '',
    animationPath = '',
    thumbnailPath = '',
    mySrtPath = '',
    enSrtPath = '',
    fallbackOrigin = '',
    onProgress = () => {},
  }) {
    const accessToken = await youtubeManager.getValidAccessToken(fallbackOrigin);
    onProgress(10, 'Preparing KyarYeikDhamma_Archive folders in 5TB Google Drive...');
    const folders = await ensureFolders(accessToken);

    const safePrefix = `${episode.id}_${String(episode.englishSubtitle || 'dhamma').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const prev = episode.archive || {};
    const result = {
      status: 'archived',
      rootFolderUrl: `https://drive.google.com/drive/folders/${folders.rootId}`,
      video: prev.video || null,
      animation: prev.animation || null,
      thumbnail: prev.thumbnail || null,
      mySrt: prev.mySrt || null,
      enSrt: prev.enSrt || null,
      archivedAt: new Date().toISOString(),
    };

    if (videoPath && fs.existsSync(videoPath)) {
      const vName = `${safePrefix}_${path.basename(videoPath)}`;
      if (result.video?.name !== vName) {
        onProgress(30, `Uploading Final MP4 (${(fs.statSync(videoPath).size / 1048576).toFixed(1)} MB) to Google Drive...`);
        result.video = await uploadFileResumable(accessToken, videoPath, vName, 'video/mp4', folders.subfolders.Final_Videos);
      }
    }

    if (animationPath && fs.existsSync(animationPath)) {
      const aName = `${safePrefix}_${path.basename(animationPath)}`;
      if (result.animation?.name !== aName) {
        onProgress(65, 'Uploading Clean Animation Loop to Google Drive...');
        result.animation = await uploadFileResumable(accessToken, animationPath, aName, 'video/mp4', folders.subfolders.Animations);
      }
    }

    if (thumbnailPath && fs.existsSync(thumbnailPath)) {
      const tName = `${safePrefix}_${path.basename(thumbnailPath)}`;
      if (result.thumbnail?.name !== tName) {
        onProgress(82, 'Uploading 1280×720 Thumbnail PNG to Google Drive...');
        const mime = thumbnailPath.toLowerCase().endsWith('.jpg') ? 'image/jpeg' : 'image/png';
        result.thumbnail = await uploadFileResumable(accessToken, thumbnailPath, tName, mime, folders.subfolders.Thumbnails);
      }
    }

    if (mySrtPath && fs.existsSync(mySrtPath)) {
      const sName = `${safePrefix}_${path.basename(mySrtPath)}`;
      if (result.mySrt?.name !== sName) {
        onProgress(92, 'Uploading Myanmar SRT Subtitles to Google Drive...');
        result.mySrt = await uploadFileResumable(accessToken, mySrtPath, sName, 'text/plain', folders.subfolders.Subtitles);
      }
    }

    if (enSrtPath && fs.existsSync(enSrtPath)) {
      const eName = `${safePrefix}_${path.basename(enSrtPath)}`;
      if (result.enSrt?.name !== eName) {
        result.enSrt = await uploadFileResumable(accessToken, enSrtPath, eName, 'text/plain', folders.subfolders.Subtitles);
      }
    }

    onProgress(100, 'Safely archived to 5TB Google Drive!');
    return result;
  }

  return { archiveEpisode };
}
