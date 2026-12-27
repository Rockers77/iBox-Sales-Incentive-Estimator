/**
 * Cross-Device Sync via GitHub Direct Sync (Option 2).
 *
 * How it works:
 *  - Admin enters a GitHub Fine-Grained Personal Access Token (Contents: Read & Write
 *    scoped ONLY to Rockers77/iBox-Sales-Incentive-Estimator) once in their admin browser.
 *  - Every "Ubah Foto" (and optional "Publikasikan Config") commits directly to:
 *      1. assets/staff/<slug>.jpg
 *      2. data/cloud-state.json
 *  - Every device (Laptop, HP, any browser) fetches the latest state directly from
 *    raw.githubusercontent.com (with fallback to local data/cloud-state.json), so
 *    updated photos appear on phones immediately without waiting for Pages rebuild!
 */

const CLOUD_SETTINGS_KEY = 'ibox_incentive_github_sync_v2';
export const REPO_OWNER = 'Rockers77';
export const REPO_NAME = 'iBox-Sales-Incentive-Estimator';
export const REPO_BRANCH = 'main';

export const GITHUB_TOKEN_CREATE_URL =
  'https://github.com/settings/personal-access-tokens/new' +
  '?name=iBox-Incentive-Photo-Sync' +
  '&description=Sinkronisasi+foto+staff+dan+pengaturan+iBox+Sales+Incentive+Estimator' +
  '&contents=write';

export function slugifyStaffName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'staff';
}

export function readGithubSyncState() {
  try {
    const raw = localStorage.getItem(CLOUD_SETTINGS_KEY);
    if (!raw) return { githubToken: '', verifiedUser: '', verifiedAt: null };
    const parsed = JSON.parse(raw);
    return {
      githubToken: String(parsed.githubToken || '').trim(),
      verifiedUser: String(parsed.verifiedUser || '').trim(),
      verifiedAt: parsed.verifiedAt || null
    };
  } catch {
    return { githubToken: '', verifiedUser: '', verifiedAt: null };
  }
}

export function saveGithubSyncState({ githubToken, verifiedUser = '', verifiedAt = null }) {
  const payload = {
    githubToken: String(githubToken || '').trim(),
    verifiedUser: String(verifiedUser || '').trim(),
    verifiedAt
  };
  localStorage.setItem(CLOUD_SETTINGS_KEY, JSON.stringify(payload));
  return payload;
}

export function clearGithubSyncState() {
  localStorage.removeItem(CLOUD_SETTINGS_KEY);
}

export function isCloudSyncConfigured() {
  const creds = readGithubSyncState();
  return {
    connected: Boolean(creds.githubToken),
    mode: creds.githubToken ? 'github' : 'local-only',
    verifiedUser: creds.verifiedUser,
    verifiedAt: creds.verifiedAt
  };
}

/**
 * Verifies that the provided GitHub token has Contents write/push access to the repository.
 */
export async function verifyGithubToken(token) {
  const clean = String(token || '').trim();
  if (!clean) throw new Error('Token GitHub tidak boleh kosong.');

  const headers = {
    Authorization: `Bearer ${clean}`,
    Accept: 'application/vnd.github+json'
  };

  const repoRes = await fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}?t=${Date.now()}`, { headers });
  if (repoRes.status === 401) {
    throw new Error('Token tidak valid atau sudah kedaluwarsa (HTTP 401).');
  }
  if (!repoRes.ok) {
    throw new Error(`Gagal mengakses repository ${REPO_OWNER}/${REPO_NAME} (HTTP ${repoRes.status}).`);
  }
  const repo = await repoRes.json();
  if (repo.permissions && repo.permissions.push === false) {
    throw new Error('Token belum memiliki izin Contents: Read and write pada repository ini.');
  }

  let login = REPO_OWNER;
  try {
    const uRes = await fetch('https://api.github.com/user', { headers });
    if (uRes.ok) {
      const u = await uRes.json();
      if (u.login) login = u.login;
    }
  } catch {
    // Fine-grained PAT scoped only to repo contents may not have user:read — that's fine!
  }

  return { ok: true, login, repoFullName: repo.full_name };
}

/**
 * Loads shared cloud state on app boot so Laptop, HP, and every browser show
 * the exact same staff photos & shared configuration immediately.
 */
export async function fetchSharedCloudState() {
  const fallback = {
    version: 1,
    updatedAt: null,
    staffPhotos: {},
    sharedConfigs: {},
    source: 'none'
  };

  const ts = Date.now();
  const isLocalhost = typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);

  // On live GitHub Pages, read raw.githubusercontent.com first so newly committed photos
  // appear immediately on phones without waiting for GitHub Pages to finish rebuilding.
  const urls = isLocalhost
    ? [`data/cloud-state.json?t=${ts}`]
    : [
        `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${REPO_BRANCH}/data/cloud-state.json?t=${ts}`,
        `data/cloud-state.json?t=${ts}`
      ];

  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json && typeof json === 'object') {
          return {
            version: json.version || 1,
            updatedAt: json.updatedAt || null,
            staffPhotos: { ...(json.staffPhotos || {}) },
            sharedConfigs: { ...(json.sharedConfigs || {}) },
            source: url.startsWith('https://raw.') ? 'github-raw-live' : 'repo-local'
          };
        }
      }
    } catch {
      // try next URL
    }
  }

  return fallback;
}

async function githubPutFile({ token, path, contentBase64, message }) {
  const apiUrl = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contents/${path}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json'
  };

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
    let detail = '';
    try {
      const errJson = await putRes.json();
      detail = errJson.message || '';
    } catch {
      detail = await putRes.text();
    }
    throw new Error(`GitHub API (${putRes.status}): ${detail.slice(0, 160)}`);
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
 * Commits an updated staff photo directly to assets/staff/<slug>.jpg AND updates
 * data/cloud-state.json so phones and other browsers see the new photo immediately.
 */
export async function syncStaffPhotoToCloud({ staffName, dataUrl, currentCloudState }) {
  const creds = readGithubSyncState();
  if (!creds.githubToken) {
    return { synced: false, mode: 'local-only', url: dataUrl };
  }

  const key = String(staffName || '').trim().toLowerCase();
  const base64Body = String(dataUrl).replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  const slug = slugifyStaffName(staffName);
  const filePath = `assets/staff/${slug}.jpg`;
  const ts = Date.now();

  await githubPutFile({
    token: creds.githubToken,
    path: filePath,
    contentBase64: base64Body,
    message: `chore(photo): update staff photo for ${staffName}`
  });

  // Use raw.githubusercontent.com URL with cache-buster so HP gets the updated image instantly!
  const instantPhotoUrl = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${REPO_BRANCH}/${filePath}?v=${ts}`;

  const nextCloudState = {
    version: 1,
    updatedAt: new Date().toISOString(),
    staffPhotos: {
      ...(currentCloudState?.staffPhotos || {}),
      [key]: instantPhotoUrl
    },
    sharedConfigs: currentCloudState?.sharedConfigs || {}
  };

  await githubPutFile({
    token: creds.githubToken,
    path: 'data/cloud-state.json',
    contentBase64: utf8ToBase64(JSON.stringify(nextCloudState, null, 2) + '\n'),
    message: `chore(cloud): sync staff photo metadata for ${staffName}`
  });

  return {
    synced: true,
    mode: 'github',
    url: instantPhotoUrl,
    nextCloudState
  };
}

/**
 * Publishes shared monthly configuration (targets, tiers, rates) to data/cloud-state.json.
 */
export async function syncConfigToCloud({ monthKey, config, currentCloudState }) {
  const creds = readGithubSyncState();
  if (!creds.githubToken) {
    return { synced: false, mode: 'local-only' };
  }

  const nextCloudState = {
    version: 1,
    updatedAt: new Date().toISOString(),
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
