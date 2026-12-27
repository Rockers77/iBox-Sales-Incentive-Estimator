/**
 * Adapter that transforms Google Sheets ("Dashboard 2") data into normalized
 * Staff, Target, and Transaction entities for Sales Incentive Estimator.
 */

export const DASHBOARD_2_SPREADSHEET_ID = '1oOqQJw0H3hk3Za1bTrgevljFBx2BGJWWjJXVZfJzZJQ';

export const DASHBOARD_2_GIDS = {
  'Data Sales': 0,
  'Data Payment': 1394249856,
  'Target': 1573388575,
  'Staff': 67353883
};

export function parseIndonesianNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (raw == null) return 0;
  let str = String(raw).trim();
  if (!str) return 0;
  str = str.replace(/^Rp\s*/i, '').replace(/\s+/g, '');
  // Handle Indonesian formatting like 14.863.964 or -584.685 or 1.234,56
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
  // ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // DD/MM/YY or DD/MM/YYYY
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
  // Strip leading NIK prefix like "8202606718 - Ayu Andira"
  const stripped = s.replace(/^\d{6,}\s*[-–]\s*/, '').trim();
  return stripped || s;
}

export function normalizePosKey(pos) {
  const s = String(pos || '').trim().toUpperCase();
  if (!s) return '';
  // Normalize "SX089202612000424" -> "SX0892612000424"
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

export function inferCategory({ catApple, itemGroup, brand, articleDesc }) {
  const cat = String(catApple || '').trim().toLowerCase();
  const ig = String(itemGroup || '').trim().toLowerCase();
  const br = String(brand || '').trim().toLowerCase();
  const desc = String(articleDesc || '').trim().toLowerCase();

  if (ig === 'boltech' || br.includes('tecprotec') || desc.includes('tecprotec') || desc.includes('boltech')) {
    return 'Boltech / Insurance';
  }
  if (br === 'medpoin' || desc.includes('medpoin') || desc.startsWith('med ')) {
    return 'Medpoin';
  }
  if (ig === 'operator' || br.includes('telkomsel') || br.includes('indosat') || br.includes('xl')) {
    return 'Operator';
  }
  if (cat === 'iphone') return 'iPhone';
  if (cat === 'macbook' || cat === 'imac') return 'MacBook';
  if (cat === 'ipad') return 'iPad';
  if (cat === 'watch') return 'Apple Watch';
  if (cat === 'accessories' || ig === 'accessories') {
    if (br === 'apple') return 'Accessories Apple';
    return 'Accessories 3rd Party';
  }
  return 'Lainnya';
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
    const photoUrl = getCol(row, idx, ['Foto', 'Photo']);
    staff.push({
      id: `staff_${nik || name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      nik,
      name,
      position,
      active: statusRaw !== 'inactive' && statusRaw !== 'nonaktif',
      photoUrl,
      source: 'gsheets'
    });
  }
  return staff;
}

export function extractStoreTargetFromMatrix(matrix) {
  if (!Array.isArray(matrix) || matrix.length < 2) return 10403947000;
  const idx = buildHeaderIndex(matrix[0]);
  let totalCategoryTarget = null;
  let sumCategoryTargets = 0;

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    const cat = getCol(row, idx, ['Category']).toLowerCase();
    const targetVal = parseIndonesianNumber(getCol(row, idx, ['Target Store']));
    if (!cat || targetVal <= 0) continue;
    // Target sheet values in Dashboard 2 are stored in thousands (x 1,000 IDR)
    const scaled = targetVal < 1_000_000_000 ? targetVal * 1000 : targetVal;
    if (cat === 'total category') {
      totalCategoryTarget = scaled;
    } else {
      sumCategoryTargets += scaled;
    }
  }
  return totalCategoryTarget || sumCategoryTargets || 10403947000;
}

export function extractSheetBundle(payload) {
  const sheets = payload?.sheets || {};
  const staffMatrix = sheets['Staff'] || [];
  const targetMatrix = sheets['Target'] || [];
  const salesMatrix = sheets['Data Sales'] || [];
  const paymentMatrix = sheets['Data Payment'] || [];

  const staff = extractStaffFromMatrix(staffMatrix);
  const storeTarget = extractStoreTargetFromMatrix(targetMatrix);

  // Build POS -> Payment lookup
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

  // First pass on Data Sales to detect multi-item POS bundling (device + attach)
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
      const catApple = getCol(row, sidx, ['Cat Apple']);
      const quantity = parseIndonesianNumber(getCol(row, sidx, ['Quantity', 'Qty']));
      const srp = parseIndonesianNumber(getCol(row, sidx, ['SRP', 'Price']));
      const gross = parseIndonesianNumber(getCol(row, sidx, ['Gross']));
      const discount = parseIndonesianNumber(getCol(row, sidx, ['Discount']));
      const category = inferCategory({ catApple, itemGroup, brand, articleDesc });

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
        if (['iPhone', 'MacBook', 'iPad', 'Apple Watch'].includes(category)) {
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
      productId: null, // matched dynamically via product rules unless edited
      salesTypeId,
      quantity: item.quantity,
      grossAmount: item.gross,
      srpAmount: item.srp,
      amount: null, // uses config.salesValueBasis (Gross / SRP) unless overridden manually
      discount: item.discount,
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
