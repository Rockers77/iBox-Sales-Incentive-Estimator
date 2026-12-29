/**
 * Adapter that transforms Google Sheets ("Dashboard 2") data into normalized
 * Staff (with local Drive photos), Targets (Overall & Bolttech), and Transactions.
 */

export const DASHBOARD_2_SPREADSHEET_ID = '1oOqQJw0H3hk3Za1bTrgevljFBx2BGJWWjJXVZfJzZJQ';

export const DASHBOARD_2_GIDS = {
  'Data Sales': 0,
  'Data Payment': 1394249856,
  'Target': 1573388575,
  'Staff': 67353883
};

// Precision-cropped 512x512 portraits from Dashboard 2 Staff / Foto Staff
const LOCAL_STAFF_PHOTOS = {
  'ayu andira': 'assets/staff/ayu-andira.jpg?v=20261227f',
  "fidyah ananda al'asror": 'assets/staff/fidyah-ananda-alasror.jpg?v=20261227f',
  'muh adel yaumil awal': 'assets/staff/muh-adel-yaumil-awal.jpg?v=20261227f',
  'romin': 'assets/staff/romin.jpg?v=20261227f',
  'widyasari solihin putri': 'assets/staff/widyasari-solihin-putri.jpg?v=20261227f'
};

// Baseline Drive IDs already bundled into assets/staff/*.jpg; if the user updates
// column "Foto" in Dashboard 2 Staff tab with a NEW Drive link, the new Drive photo wins.
const BASELINE_SHEET_DRIVE_IDS = new Set([
  '1PWeDu4mi6hMgho2O39DL1NgYO4IRp8M9',
  '11DXQY4g9JXf9hsuXnwUVa1Nl3uLwncEA',
  '1glOrUEX4yd2oBraH708iYP2gK0gFROrq',
  '1KQgDnA1-s80F-2X_vMYP7a6nqkWU8SMv',
  '14N04GjtOX5vdJ18TVsVuyWf_gPNllpbg'
]);

export function resolveStaffPhotoUrl(name, rawPhotoUrl = '') {
  const key = String(name || '').trim().toLowerCase();
  const raw = String(rawPhotoUrl || '').trim();
  const match = raw.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/) ||
    raw.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/) ||
    raw.match(/[?&]id=([a-zA-Z0-9_-]+)/);

  if (match && !BASELINE_SHEET_DRIVE_IDS.has(match[1])) {
    return `https://lh3.googleusercontent.com/d/${match[1]}=w600`;
  }
  if (raw && /^https?:\/\//i.test(raw) && !raw.includes('drive.google.com')) {
    return raw;
  }
  if (LOCAL_STAFF_PHOTOS[key]) return LOCAL_STAFF_PHOTOS[key];
  if (match) return `https://lh3.googleusercontent.com/d/${match[1]}=w600`;
  return raw;
}

export function parseIndonesianNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (raw == null) return 0;
  let str = String(raw).trim();
  if (!str) return 0;
  str = str.replace(/^Rp\s*/i, '').replace(/\s+/g, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(str)) {
    str = str.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d+,\d+$/.test(str)) {
    str = str.replace(',', '.');
  } else {
    str = str.replace(/,/g, '');
  }
  const n = Number(str);
  return Number.isFinite(n) ? n : 0;
}

export function parseSheetDate(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (!m) return null;
  const dd = String(Number(m[1])).padStart(2, '0');
  const mm = String(Number(m[2])).padStart(2, '0');
  let yy = Number(m[3]);
  if (yy < 100) yy += 2000;
  if (Number(mm) < 1 || Number(mm) > 12 || Number(dd) < 1 || Number(dd) > 31) return null;
  return `${yy}-${mm}-${dd}`;
}

export function normalizeStaffName(raw) {
  const s = String(raw || '').trim();
  if (!s) return 'Unassigned';
  const stripped = s.replace(/^\d{6,}\s*[-–]\s*/, '').trim();
  return stripped || s;
}

export function normalizePosKey(pos) {
  const s = String(pos || '').trim().toUpperCase();
  if (!s) return '';
  return s.replace(/^([A-Z]{2}\d{3})20(\d{2})/, '$1$2');
}

export function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const clean = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function buildHeaderIndex(headers) {
  const map = new Map();
  (headers || []).forEach((h, i) => {
    const key = String(h || '').trim().toLowerCase();
    if (key && !map.has(key)) map.set(key, i);
  });
  return map;
}

function getCol(row, idxMap, candidates) {
  for (const name of candidates) {
    const i = idxMap.get(name.toLowerCase());
    if (i !== undefined && row[i] !== undefined) return String(row[i]).trim();
  }
  return '';
}

/**
 * Classifies Dashboard 2 rows into the 5 active incentive categories:
 *  - iPhone
 *  - iPad
 *  - MacBook
 *  - Aksesoris (including Apple Watch & all other accessories)
 *  - Bolttech
 * Non-eligible items (e.g. Operator SIM/Telkomsel/Indosat/XL) are tagged "Lainnya (Non-Insentif)".
 */
export function inferCategory({ catApple, itemGroup, itemGroup2, brand, articleDesc }) {
  const cat = String(catApple || '').trim().toLowerCase();
  const ig = String(itemGroup || '').trim().toLowerCase();
  const ig2 = String(itemGroup2 || '').trim().toLowerCase();
  const br = String(brand || '').trim().toLowerCase();
  const desc = String(articleDesc || '').trim().toLowerCase();

  if (ig === 'boltech' || ig2 === 'boltech' || br.includes('tecprotec') || desc.includes('tecprotec') || desc.includes('boltech') || desc.includes('bolttech')) {
    return 'Bolttech';
  }
  if (ig === 'operator' || ig2 === 'operator' || br.includes('telkomsel') || br.includes('indosat') || br.includes('xl')) {
    return 'Lainnya (Non-Insentif)';
  }
  if (cat === 'iphone' || ig2 === 'handphone') return 'iPhone';
  if (cat === 'ipad' || ig2 === 'tablet') return 'iPad';
  if (cat === 'macbook' || cat === 'imac' || ig2 === 'laptop') return 'MacBook';
  if (cat === 'watch' || cat === 'accessories' || ig === 'accessories' || ig2 === 'accessories') {
    return 'Aksesoris';
  }
  return 'Lainnya (Non-Insentif)';
}

function inferSalesTypeId(paymentMethods, posMeta) {
  const methods = paymentMethods || [];
  const upper = methods.map((m) => String(m || '').toUpperCase());
  if (upper.some((m) => m.includes('FINANCING'))) return 'financing';
  if (upper.some((m) => m.includes('TRADE IN') || m.includes('TRADE-IN'))) return 'trade_in';
  if (upper.some((m) => m.includes('CLICK N PICK UP') || m.includes('CLICK'))) return 'cnp';
  if (posMeta && posMeta.itemCount > 1 && posMeta.hasDevice && posMeta.hasAttach) return 'bundling';
  return 'reguler';
}

export function extractStaffFromMatrix(matrix) {
  if (!Array.isArray(matrix) || matrix.length < 2) return [];
  const idx = buildHeaderIndex(matrix[0]);
  const staff = [];
  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    const name = normalizeStaffName(getCol(row, idx, ['Nama', 'Name']));
    if (!name || name === 'Unassigned') continue;
    const nik = getCol(row, idx, ['NIK']);
    const position = getCol(row, idx, ['Posisi', 'Position']) || 'ERO';
    const statusRaw = getCol(row, idx, ['Status']).toLowerCase();
    const rawPhoto = getCol(row, idx, ['Foto', 'Photo', 'Foto URL']);
    staff.push({
      id: `staff_${nik || name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      nik,
      name,
      position,
      active: statusRaw !== 'inactive' && statusRaw !== 'nonaktif',
      photoUrl: resolveStaffPhotoUrl(name, rawPhoto),
      source: 'gsheets'
    });
  }
  return staff;
}

export function extractTargetsFromMatrix(matrix) {
  const defaults = { storeTarget: 10403947000, bolttechTarget: 244149000 };
  if (!Array.isArray(matrix) || matrix.length < 2) return defaults;
  const idx = buildHeaderIndex(matrix[0]);
  let totalCategoryTarget = null;
  let bolttechTarget = null;
  let sumCategoryTargets = 0;

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    const cat = getCol(row, idx, ['Category']).toLowerCase();
    const targetVal = parseIndonesianNumber(getCol(row, idx, ['Target Store']));
    if (!cat || targetVal <= 0) continue;
    const scaled = targetVal < 1_000_000_000 ? targetVal * 1000 : targetVal;
    if (cat === 'total category') {
      totalCategoryTarget = scaled;
    } else {
      sumCategoryTargets += scaled;
      if (cat.includes('boltech') || cat.includes('bolttech')) {
        bolttechTarget = scaled;
      }
    }
  }
  return {
    storeTarget: totalCategoryTarget || sumCategoryTargets || defaults.storeTarget,
    bolttechTarget: bolttechTarget || defaults.bolttechTarget
  };
}

export function extractSheetBundle(payload) {
  const sheets = payload?.sheets || {};
  const staffMatrix = sheets['Staff'] || [];
  const targetMatrix = sheets['Target'] || [];
  const salesMatrix = sheets['Data Sales'] || [];
  const paymentMatrix = sheets['Data Payment'] || [];

  const staff = extractStaffFromMatrix(staffMatrix);
  const { storeTarget, bolttechTarget } = extractTargetsFromMatrix(targetMatrix);

  const paymentByPos = new Map();
  const paymentDetailByPos = new Map();
  if (paymentMatrix.length >= 2) {
    const pidx = buildHeaderIndex(paymentMatrix[0]);
    for (let r = 1; r < paymentMatrix.length; r++) {
      const row = paymentMatrix[r];
      const posKey = normalizePosKey(getCol(row, pidx, ['POS Number / Order Number', 'POS']));
      if (!posKey) continue;
      const method = getCol(row, pidx, ['PAYMENT']);
      const subtype = getCol(row, pidx, ['TYPE 2']);
      if (method) {
        if (!paymentByPos.has(posKey)) paymentByPos.set(posKey, []);
        paymentByPos.get(posKey).push(method);
      }
      if (subtype) {
        if (!paymentDetailByPos.has(posKey)) paymentDetailByPos.set(posKey, new Set());
        paymentDetailByPos.get(posKey).add(subtype);
      }
    }
  }

  const posSummary = new Map();
  const rawRows = [];
  if (salesMatrix.length >= 2) {
    const sidx = buildHeaderIndex(salesMatrix[0]);
    for (let r = 1; r < salesMatrix.length; r++) {
      const row = salesMatrix[r];
      const isoDate = parseSheetDate(getCol(row, sidx, ['Order Date', 'Tanggal']));
      if (!isoDate) continue;

      const pos = getCol(row, sidx, ['POS']);
      const posKey = normalizePosKey(pos);
      const staffName = normalizeStaffName(getCol(row, sidx, ['ERO', 'Staff', 'Sales']));
      const articleDesc = getCol(row, sidx, ['Article Desc', 'Product']) || getCol(row, sidx, ['Type 2']) || 'Produk Tanpa Nama';
      const type2 = getCol(row, sidx, ['Type 2']);
      const brand = getCol(row, sidx, ['Brand']);
      const itemGroup = getCol(row, sidx, ['Item Group']);
      const itemGroup2 = getCol(row, sidx, ['Item Group 2']);
      const catApple = getCol(row, sidx, ['Cat Apple']);
      const quantity = parseIndonesianNumber(getCol(row, sidx, ['Quantity', 'Qty']));
      const srp = parseIndonesianNumber(getCol(row, sidx, ['SRP', 'Price']));
      const gross = parseIndonesianNumber(getCol(row, sidx, ['Gross']));
      const discount = parseIndonesianNumber(getCol(row, sidx, ['Discount']));
      const category = inferCategory({ catApple, itemGroup, itemGroup2, brand, articleDesc });

      const isReturnOrCancelled =
        pos.toUpperCase().startsWith('RX') ||
        quantity <= 0 ||
        (gross < 0 && srp < 0);

      if (!isReturnOrCancelled && posKey) {
        if (!posSummary.has(posKey)) {
          posSummary.set(posKey, { itemCount: 0, hasDevice: false, hasAttach: false });
        }
        const meta = posSummary.get(posKey);
        meta.itemCount += 1;
        if (['iPhone', 'MacBook', 'iPad'].includes(category)) {
          meta.hasDevice = true;
        } else {
          meta.hasAttach = true;
        }
      }

      rawRows.push({
        rowIndex: r,
        isoDate,
        monthKey: isoDate.slice(0, 7),
        pos,
        posKey,
        staffName,
        productName: articleDesc,
        productShort: type2 || articleDesc,
        brand,
        category,
        quantity,
        gross,
        srp,
        discount,
        isReturnOrCancelled
      });
    }
  }

  const monthSet = new Set();
  const transactions = rawRows.map((item) => {
    monthSet.add(item.monthKey);
    const payments = paymentByPos.get(item.posKey) || [];
    const paymentSubtypes = paymentDetailByPos.get(item.posKey)
      ? Array.from(paymentDetailByPos.get(item.posKey)).join(', ')
      : '';
    const salesTypeId = inferSalesTypeId(payments, posSummary.get(item.posKey));

    return {
      id: `gs_${item.monthKey}_${item.posKey || 'NOPOS'}_${item.rowIndex}`,
      source: 'gsheets',
      posNumber: item.pos,
      date: item.isoDate,
      monthKey: item.monthKey,
      staffName: item.staffName,
      productName: item.productName,
      productShort: item.productShort,
      brand: item.brand,
      category: item.category,
      productId: null,
      salesTypeId,
      quantity: item.quantity,
      grossAmount: item.gross,
      srpAmount: item.srp,
      amount: null,
      discount: item.discount,
      isReturn: item.isReturnOrCancelled,
      status: item.isReturnOrCancelled ? 'cancelled' : 'valid',
      notes: item.isReturnOrCancelled
        ? `Retur / Dibatalkan (${item.pos || 'RX'})`
        : (paymentSubtypes ? `Payment: ${paymentSubtypes}` : '')
    };
  });

  const availableMonths = Array.from(monthSet).sort();

  return {
    spreadsheetId: payload?.spreadsheetId || DASHBOARD_2_SPREADSHEET_ID,
    spreadsheetTitle: payload?.spreadsheetTitle || 'Dashboard 2',
    syncedAt: payload?.syncedAt || null,
    syncMode: payload?.syncMode || 'snapshot',
    staff,
    storeTarget,
    bolttechTarget,
    transactions,
    availableMonths
  };
}

export async function fetchLiveFromGoogleSheets(spreadsheetId = DASHBOARD_2_SPREADSHEET_ID) {
  const sheets = {};
  const tabs = Object.entries(DASHBOARD_2_GIDS);
  for (const [tabName, gid] of tabs) {
    const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`;
    const res = await fetch(url, { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    const text = await res.text();
    if (!res.ok || ct.includes('text/html') || /^\s*<!doctype html/i.test(text)) {
      throw new Error(`Tidak dapat mengambil tab "${tabName}" secara langsung dari Google Sheets.`);
    }
    sheets[tabName] = parseCSV(text);
  }
  return {
    spreadsheetId,
    spreadsheetTitle: 'Dashboard 2',
    syncedAt: new Date().toISOString(),
    syncMode: 'live-browser-csv',
    sheets
  };
}
