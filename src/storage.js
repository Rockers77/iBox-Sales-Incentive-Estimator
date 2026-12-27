/**
 * LocalStorage persistence layer (v2) with strict per-month config,
 * transaction history, and persistent in-browser custom staff portrait photos.
 */

import { createDefaultMonthConfig } from './default-config.js';
import { resolveStaffPhotoUrl } from './sheets-adapter.js';

const STORAGE_KEY = 'ibox_sales_incentive_estimator_v3';
const LEGACY_V2_KEY = 'ibox_sales_incentive_estimator_v2';

function createEmptyStore() {
  return {
    monthConfigs: {},
    manualTransactions: {},
    syncedOverrides: {},
    staffPhotos: {}, // { [lowercaseStaffName]: "data:image/jpeg;base64,..." }
    cachedSheetsMeta: null
  };
}

function readRoot() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        monthConfigs: parsed.monthConfigs || {},
        manualTransactions: parsed.manualTransactions || {},
        syncedOverrides: parsed.syncedOverrides || {},
        staffPhotos: parsed.staffPhotos || {},
        cachedSheetsMeta: parsed.cachedSheetsMeta || null
      };
    }
    // Cleanly migrate only custom uploaded staff photos from v2 so stale configs
    // from older deployments cannot cause cross-browser insight discrepancies.
    const legacyRaw = localStorage.getItem(LEGACY_V2_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      const fresh = createEmptyStore();
      fresh.staffPhotos = legacy.staffPhotos || {};
      writeRoot(fresh);
      return fresh;
    }
    return createEmptyStore();
  } catch {
    return createEmptyStore();
  }
}

function writeRoot(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn('Gagal menyimpan state ke localStorage:', err);
    return false;
  }
}

export class IncentiveStore {
  constructor() {
    this.state = readRoot();
  }

  save() {
    return writeRoot(this.state);
  }

  getCustomPhoto(staffName) {
    const key = String(staffName || '').trim().toLowerCase();
    return this.state.staffPhotos?.[key] || '';
  }

  setCustomPhoto(staffName, dataUrl) {
    const key = String(staffName || '').trim().toLowerCase();
    if (!key) return false;
    if (!this.state.staffPhotos) this.state.staffPhotos = {};
    this.state.staffPhotos[key] = dataUrl;
    return this.save();
  }

  clearCustomPhoto(staffName) {
    const key = String(staffName || '').trim().toLowerCase();
    if (this.state.staffPhotos && key in this.state.staffPhotos) {
      delete this.state.staffPhotos[key];
      return this.save();
    }
    return true;
  }

  getCustomPhotosMap() {
    return this.state.staffPhotos || {};
  }

  getOrCreateMonthConfig(monthKey, { defaultStoreTarget, defaultBolttechTarget, defaultTeamMembers }) {
    if (this.state.monthConfigs[monthKey]) {
      const existing = this.state.monthConfigs[monthKey];
      let dirty = false;
      if (!existing.bolttechTarget && defaultBolttechTarget) {
        existing.bolttechTarget = defaultBolttechTarget;
        dirty = true;
      }
      const existingByName = new Map((existing.teamMembers || []).map((m) => [m.name.toLowerCase(), m]));
      for (const s of defaultTeamMembers || []) {
        const key = s.name.toLowerCase();
        if (!existingByName.has(key) && s.active) {
          existing.teamMembers.push(structuredClone(s));
          dirty = true;
        } else if (existingByName.has(key)) {
          const cur = existingByName.get(key);
          const resolved = resolveStaffPhotoUrl(s.name, s.photoUrl);
          if (resolved && cur.photoUrl !== resolved) {
            cur.photoUrl = resolved;
            dirty = true;
          }
        }
      }
      if (dirty) this.save();
      return existing;
    }

    const savedMonths = Object.keys(this.state.monthConfigs).sort();
    let cfg;
    if (savedMonths.length > 0) {
      const latestKey = savedMonths[savedMonths.length - 1];
      cfg = structuredClone(this.state.monthConfigs[latestKey]);
      cfg.monthKey = monthKey;
      cfg.updatedAt = new Date().toISOString();
    } else {
      cfg = createDefaultMonthConfig({
        monthKey,
        storeTarget: defaultStoreTarget,
        bolttechTarget: defaultBolttechTarget,
        teamMembers: defaultTeamMembers
      });
    }

    this.state.monthConfigs[monthKey] = cfg;
    this.save();
    return cfg;
  }

  updateMonthConfig(monthKey, updater) {
    const current = this.state.monthConfigs[monthKey];
    if (!current) return null;
    const next = typeof updater === 'function' ? updater(structuredClone(current)) : structuredClone(updater);
    next.monthKey = monthKey;
    next.updatedAt = new Date().toISOString();
    this.state.monthConfigs[monthKey] = next;
    this.save();
    return next;
  }

  listConfiguredMonths() {
    return Object.keys(this.state.monthConfigs).sort();
  }

  getCombinedTransactions(monthKey, syncedTransactions = []) {
    const out = [];
    const seen = new Set();

    for (const tx of syncedTransactions) {
      if (String(tx.date || '').slice(0, 7) !== monthKey) continue;
      const override = this.state.syncedOverrides[tx.id];
      const merged = override ? { ...tx, ...override, isEdited: !override.deleted } : tx;
      seen.add(merged.id);
      out.push(merged);
    }

    const manuals = this.state.manualTransactions[monthKey] || [];
    for (const tx of manuals) {
      if (seen.has(tx.id)) continue;
      seen.add(tx.id);
      out.push(tx);
    }

    return out;
  }

  addManualTransaction(tx) {
    const monthKey = String(tx.date).slice(0, 7);
    if (!this.state.manualTransactions[monthKey]) {
      this.state.manualTransactions[monthKey] = [];
    }
    const id = tx.id || `man_${monthKey}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const record = {
      ...tx,
      id,
      monthKey,
      source: tx.source || 'manual',
      status: tx.status || 'valid',
      deleted: false
    };
    this.state.manualTransactions[monthKey].unshift(record);
    this.save();
    return record;
  }

  updateTransaction(txId, monthKey, patch) {
    for (const mKey of Object.keys(this.state.manualTransactions)) {
      const list = this.state.manualTransactions[mKey] || [];
      const idx = list.findIndex((t) => t.id === txId);
      if (idx !== -1) {
        const updated = { ...list[idx], ...patch };
        const newMonth = String(updated.date || mKey).slice(0, 7);
        updated.monthKey = newMonth;
        if (newMonth !== mKey) {
          list.splice(idx, 1);
          if (!this.state.manualTransactions[newMonth]) this.state.manualTransactions[newMonth] = [];
          this.state.manualTransactions[newMonth].unshift(updated);
        } else {
          list[idx] = updated;
        }
        this.save();
        return updated;
      }
    }

    const prev = this.state.syncedOverrides[txId] || {};
    this.state.syncedOverrides[txId] = { ...prev, ...patch, isEdited: true };
    this.save();
    return this.state.syncedOverrides[txId];
  }

  deleteTransaction(txId, isSynced) {
    if (!isSynced) {
      for (const mKey of Object.keys(this.state.manualTransactions)) {
        const list = this.state.manualTransactions[mKey] || [];
        const idx = list.findIndex((t) => t.id === txId);
        if (idx !== -1) {
          list[idx].deleted = true;
          list[idx].status = 'deleted';
          this.save();
          return true;
        }
      }
    }
    const prev = this.state.syncedOverrides[txId] || {};
    this.state.syncedOverrides[txId] = { ...prev, deleted: true, status: 'deleted' };
    this.save();
    return true;
  }

  restoreTransaction(txId, isSynced) {
    if (!isSynced) {
      for (const mKey of Object.keys(this.state.manualTransactions)) {
        const list = this.state.manualTransactions[mKey] || [];
        const idx = list.findIndex((t) => t.id === txId);
        if (idx !== -1) {
          list[idx].deleted = false;
          list[idx].status = 'valid';
          this.save();
          return true;
        }
      }
    }
    if (this.state.syncedOverrides[txId]) {
      this.state.syncedOverrides[txId].deleted = false;
      this.state.syncedOverrides[txId].status = 'valid';
      this.save();
    }
    return true;
  }

  importTransactions(records) {
    let added = 0;
    let skipped = 0;
    const existingIds = new Set();
    for (const list of Object.values(this.state.manualTransactions)) {
      for (const t of list) existingIds.add(t.id);
    }

    for (const rec of records) {
      if (!rec.date || !rec.staffName || !rec.productName) {
        skipped++;
        continue;
      }
      const id = rec.id || `imp_${rec.date}_${rec.staffName}_${rec.productName}_${rec.amount}_${rec.quantity}`.replace(/\s+/g, '_');
      if (existingIds.has(id)) {
        skipped++;
        continue;
      }
      existingIds.add(id);
      this.addManualTransaction({ ...rec, id, source: 'import' });
      added++;
    }
    return { added, skipped };
  }

  exportBackupJSON() {
    return JSON.stringify({
      version: 2,
      exportedAt: new Date().toISOString(),
      ...this.state
    }, null, 2);
  }

  importBackupJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || !parsed.monthConfigs) {
      throw new Error('Format file backup konfigurasi tidak valid.');
    }
    this.state = {
      monthConfigs: parsed.monthConfigs || {},
      manualTransactions: parsed.manualTransactions || {},
      syncedOverrides: parsed.syncedOverrides || {},
      staffPhotos: parsed.staffPhotos || {},
      cachedSheetsMeta: parsed.cachedSheetsMeta || null
    };
    this.save();
    return true;
  }

  resetMonthConfig(monthKey, { defaultStoreTarget, defaultBolttechTarget, defaultTeamMembers }) {
    this.state.monthConfigs[monthKey] = createDefaultMonthConfig({
      monthKey,
      storeTarget: defaultStoreTarget,
      bolttechTarget: defaultBolttechTarget,
      teamMembers: defaultTeamMembers
    });
    this.save();
    return this.state.monthConfigs[monthKey];
  }

  clearAllLocalOverrides() {
    this.state = createEmptyStore();
    this.save();
  }
}
