/**
 * Cross-Device Cloud Sync for Staff Photos & Shared Configurations.
 *
 * Supports two zero-backend persistence modes for GitHub Pages:
 *  1. Google Apps Script Web App (gas/CloudSync.gs) -> uploads photos straight to
 *     Google Drive folder "Foto Staff", updates Dashboard 2 "Staff" tab, and stores
 *     shared config in Dashboard 2 (instant visibility across Laptop, HP & all browsers).
 *  2. GitHub Repository Contents API -> commits updated photos (assets/staff/<slug>.jpg)
 *     and data/cloud-state.json directly to Rockers77/iBox-Sales-Incentive-Estimator.
 */

const CLOUD_SETTINGS_KEY = 'ibox_incentive_cloud_sync_v1';
const REPO_OWNER = 'Rockers77';
const REPO_NAME = 'iBox-Sales-Incentive-Estimator';
const REPO_BRANCH = 'main';

export function slugifyStaffName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'staff';
}

export function readCloudCredentials() {
  try {
    const raw = localStorage.getItem(CLOUD_SETTINGS_KEY);
    if (!raw) return { appsScriptUrl: '', githubToken: '' };
    const parsed = JSON.parse(raw);
    return {
      appsScriptUrl: String(parsed.appsScriptUrl || '').trim(),
      githubToken: String(parsed.githubToken || '').trim()
    };
  } catch {
    return { appsScriptUrl: '', githubToken: '' };
  }
}

export function saveCloudCredentials({ appsScriptUrl, githubToken }) {
  const payload = {
    appsScriptUrl: String(appsScriptUrl || '').trim(),
    githubToken: String(githubToken || '').trim()
  };
  localStorage.setItem(CLOUD_SETTINGS_KEY, JSON.stringify(payload));
  return payload;
}

export function isCloudSyncConfigured(cloudState = null) {
  const creds = readCloudCredentials();
  const effectiveGasUrl = creds.appsScriptUrl || cloudState?.appsScriptUrl || '';
  return {
    connected: Boolean(effectiveGasUrl || creds.githubToken),
    mode: effectiveGasUrl ? 'apps-script' : (creds.githubToken ? 'github' : 'local-only'),
    appsScriptUrl: effectiveGasUrl,
    hasGithubToken: Boolean(creds.githubToken)
  };
}

/**
 * Loads shared cloud state on app boot so Laptop, HP, and every browser start from
 * the exact same canonical staff photos & shared configuration.
 */
export async function fetchSharedCloudState() {
  const result = {
    staffPhotos: {},
    sharedConfigs: {},
    appsScriptUrl: '',
    updatedAt: null,
    source: 'none'
  };

  // 1. Load repository cloud-state.json (always available on GitHub Pages)
  try {
    const res = await fetch(`data/cloud-state.json?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      if (json && typeof json === 'object') {
        result.staffPhotos = { ...(json.staffPhotos || {}) };
        result.sharedConfigs = { ...(json.sharedConfigs || {}) };
        result.appsScriptUrl = String(json.appsScriptUrl || '').trim();
        result.updatedAt = json.updatedAt || null;
        result.source = 'repo-cloud-state';
      }
    }
  } catch {
    // ignore if offline
  }

  // 2. If Apps Script Web App URL is configured (locally or in cloud-state.json),
  //    fetch live real-time state directly from Google Sheets/Drive (instant, 0s build delay!)
  const creds = readCloudCredentials();
  const gasUrl = creds.appsScriptUrl || result.appsScriptUrl;
  if (gasUrl) {
    try {
      const sep = gasUrl.includes('?') ? '&' : '?';
      const res = await fetch(`${gasUrl}${sep}action=getState&t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const live = await res.json();
        if (live && live.ok) {
          result.staffPhotos = { ...result.staffPhotos, ...(live.staffPhotos || {}) };
          result.sharedConfigs = { ...result.sharedConfigs, ...(live.sharedConfigs || {}) };
          result.updatedAt = live.updatedAt || result.updatedAt;
          result.appsScriptUrl = gasUrl;
          result.source = 'apps-script-live';
        }
      }
    } catch (err) {
      console.warn('Apps Script live state fetch fallback to repo state:', err.message);
    }
  }

  return result;
}

async function githubPutFile({ token, path, contentBase64, message }) {
  const apiUrl = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${path}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json'
  };

  // Check existing file SHA if updating
  let sha = undefined;
  const getRes = await fetch(`${apiUrl}?ref=${REPO_BRANCH}&t=${Date.now()}`, { headers });
  if (getRes.ok) {
    const existing = await getRes.json();
    sha = existing.sha;
  }

  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message,
      content: contentBase64,
      branch: REPO_BRANCH,
      ...(sha ? { sha } : {})
    })
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`GitHub API error (${putRes.status}): ${errText.slice(0, 180)}`);
  }
  return putRes.json();
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

/**
 * Publishes an updated staff photo to the configured Cloud Sync backend
 * (Apps Script -> Google Drive Foto Staff, OR GitHub -> assets/staff/<slug>.jpg + cloud-state.json).
 */
export async function syncStaffPhotoToCloud({ staffName, dataUrl, currentCloudState }) {
  const status = isCloudSyncConfigured(currentCloudState);
  if (!status.connected) {
    return { synced: false, mode: 'local-only', url: dataUrl };
  }

  const key = String(staffName || '').trim().toLowerCase();
  const base64Body = String(dataUrl).replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

  if (status.mode === 'apps-script') {
    const res = await fetch(status.appsScriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'uploadPhoto',
        staffName,
        base64: base64Body,
        mimeType: 'image/jpeg'
      })
    });
    if (!res.ok) throw new Error(`Apps Script HTTP ${res.status}`);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Gagal mengunggah foto ke Google Drive.');
    return {
      synced: true,
      mode: 'apps-script',
      url: json.photoUrl
    };
  }

  // GitHub Direct Commit mode
  const creds = readCloudCredentials();
  const slug = slugifyStaffName(staffName);
  const filePath = `assets/staff/${slug}.jpg`;
  const ts = Date.now();

  await githubPutFile({
    token: creds.githubToken,
    path: filePath,
    contentBase64: base64Body,
    message: `chore(photo): update staff photo for ${staffName}`
  });

  const rawUrl = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${REPO_BRANCH}/${filePath}?v=${ts}`;
  const nextCloudState = {
    version: 1,
    updatedAt: new Date().toISOString(),
    appsScriptUrl: currentCloudState?.appsScriptUrl || '',
    staffPhotos: {
      ...(currentCloudState?.staffPhotos || {}),
      [key]: `${filePath}?v=${ts}`
    },
    sharedConfigs: currentCloudState?.sharedConfigs || {}
  };

  await githubPutFile({
    token: creds.githubToken,
    path: 'data/cloud-state.json',
    contentBase64: utf8ToBase64(JSON.stringify(nextCloudState, null, 2) + '\n'),
    message: `chore(cloud): sync photo metadata for ${staffName}`
  });

  return {
    synced: true,
    mode: 'github',
    url: rawUrl,
    cloudPhotoPath: `${filePath}?v=${ts}`,
    nextCloudState
  };
}

/**
 * Publishes shared monthly configuration (targets, tiers, product rates) to Cloud
 * so every browser and HP computes identical numbers & insights.
 */
export async function syncConfigToCloud({ monthKey, config, currentCloudState }) {
  const status = isCloudSyncConfigured(currentCloudState);
  if (!status.connected) {
    return { synced: false, mode: 'local-only' };
  }

  if (status.mode === 'apps-script') {
    const res = await fetch(status.appsScriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'saveConfig',
        monthKey,
        config
      })
    });
    if (!res.ok) throw new Error(`Apps Script HTTP ${res.status}`);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Gagal menyimpan konfigurasi ke Cloud.');
    return { synced: true, mode: 'apps-script' };
  }

  const creds = readCloudCredentials();
  const nextCloudState = {
    version: 1,
    updatedAt: new Date().toISOString(),
    appsScriptUrl: currentCloudState?.appsScriptUrl || '',
    staffPhotos: currentCloudState?.staffPhotos || {},
    sharedConfigs: {
      ...(currentCloudState?.sharedConfigs || {}),
      [monthKey]: config
    }
  };

  await githubPutFile({
    token: creds.githubToken,
    path: 'data/cloud-state.json',
    contentBase64: utf8ToBase64(JSON.stringify(nextCloudState, null, 2) + '\n'),
    message: `chore(cloud): sync incentive config for ${monthKey}`
  });

  return { synced: true, mode: 'github', nextCloudState };
}
