/**
 * Google Apps Script Cloud Sync Bridge for Sales Incentive Estimator.
 *
 * Cara deploy (sekali saja, ~1 menit):
 * 1. Buka Google Sheets "Dashboard 2" -> Extensions -> Apps Script.
 * 2. Buat file baru bernama "CloudSync.gs" dan tempel seluruh kode ini.
 * 3. Klik Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Salin Web App URL (https://script.google.com/macros/s/.../exec)
 *    lalu tempel di Pengaturan -> Sinkronisasi Cloud pada website.
 *
 * Setelah aktif, setiap perubahan Foto Staff di website otomatis tersimpan
 * ke folder Google Drive "Foto Staff" & tab "Staff" di Dashboard 2, dan
 * langsung tampil sama di HP, laptop, serta semua browser secara real-time!
 */

const CLOUD_CONFIG = {
  SPREADSHEET_ID: '1oOqQJw0H3hk3Za1bTrgevljFBx2BGJWWjJXVZfJzZJQ',
  FOTO_FOLDER_ID: '1Ulji031Enu_p8ZrtKHZZlGVgpFhRzxze',
  STAFF_SHEET_NAME: 'Staff',
  STATE_SHEET_NAME: 'Incentive Cloud State'
};

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSpreadsheet_() {
  return SpreadsheetApp.openById(CLOUD_CONFIG.SPREADSHEET_ID);
}

function ensureStateSheet_(ss) {
  let sheet = ss.getSheetByName(CLOUD_CONFIG.STATE_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CLOUD_CONFIG.STATE_SHEET_NAME);
    sheet.getRange(1, 1, 1, 3).setValues([['Key', 'Value', 'UpdatedAt']]);
  }
  return sheet;
}

function readStateJson_(ss, key, fallback) {
  const sheet = ensureStateSheet_(ss);
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === key) {
      try {
        return JSON.parse(rows[i][1]);
      } catch (e) {
        return fallback;
      }
    }
  }
  return fallback;
}

function writeStateJson_(ss, key, value) {
  const sheet = ensureStateSheet_(ss);
  const rows = sheet.getDataRange().getValues();
  const now = new Date().toISOString();
  const serialized = JSON.stringify(value);
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === key) {
      sheet.getRange(i + 1, 2, 1, 2).setValues([[serialized, now]]);
      return;
    }
  }
  sheet.appendRow([key, serialized, now]);
}

function driveViewUrl_(fileId) {
  return 'https://lh3.googleusercontent.com/d/' + fileId + '=w600';
}

function extractDriveId_(url) {
  const s = String(url || '');
  const m = s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/) ||
            s.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/) ||
            s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return m ? m[1] : '';
}

function doGet(e) {
  try {
    const ss = getSpreadsheet_();
    const staffPhotos = readStateJson_(ss, 'staffPhotos', {});
    const sharedConfigs = readStateJson_(ss, 'sharedConfigs', {});

    // Also inspect Staff tab Foto column so direct edits in Sheets sync automatically
    const staffSheet = ss.getSheetByName(CLOUD_CONFIG.STAFF_SHEET_NAME);
    if (staffSheet) {
      const vals = staffSheet.getDataRange().getValues();
      if (vals.length >= 2) {
        const headers = vals[0].map((h) => String(h || '').trim().toLowerCase());
        const nameIdx = headers.indexOf('nama');
        const fotoIdx = headers.findIndex((h) => ['foto', 'foto url', 'photo', 'photo url'].indexOf(h) !== -1);
        if (nameIdx !== -1 && fotoIdx !== -1) {
          for (let r = 1; r < vals.length; r++) {
            const name = String(vals[r][nameIdx] || '').trim().toLowerCase();
            const rawUrl = String(vals[r][fotoIdx] || '').trim();
            if (name && rawUrl && !staffPhotos[name]) {
              const id = extractDriveId_(rawUrl);
              staffPhotos[name] = id ? driveViewUrl_(id) : rawUrl;
            }
          }
        }
      }
    }

    return jsonResponse_({
      ok: true,
      updatedAt: new Date().toISOString(),
      staffPhotos: staffPhotos,
      sharedConfigs: sharedConfigs
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const action = body.action;
    const ss = getSpreadsheet_();

    if (action === 'uploadPhoto') {
      const staffName = String(body.staffName || '').trim();
      const base64 = String(body.base64 || '');
      const mimeType = String(body.mimeType || 'image/jpeg');
      if (!staffName || !base64) {
        return jsonResponse_({ ok: false, error: 'staffName dan base64 wajib diisi.' });
      }

      const folder = DriveApp.getFolderById(CLOUD_CONFIG.FOTO_FOLDER_ID);
      const safeFileName = staffName + ' - Updated ' + Utilities.formatDate(new Date(), 'Asia/Makassar', 'yyyyMMdd-HHmmss') + '.jpg';
      const blob = Utilities.newBlob(Utilities.base64Decode(base64), mimeType, safeFileName);
      const file = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

      const fileId = file.getId();
      const driveShareUrl = 'https://drive.google.com/file/d/' + fileId + '/view';
      const directImgUrl = driveViewUrl_(fileId);

      // Update Staff tab Foto column in Dashboard 2
      const staffSheet = ss.getSheetByName(CLOUD_CONFIG.STAFF_SHEET_NAME);
      if (staffSheet) {
        const vals = staffSheet.getDataRange().getValues();
        if (vals.length >= 2) {
          const headers = vals[0].map((h) => String(h || '').trim().toLowerCase());
          const nameIdx = headers.indexOf('nama');
          const fotoIdx = headers.findIndex((h) => ['foto', 'foto url', 'photo', 'photo url'].indexOf(h) !== -1);
          if (nameIdx !== -1 && fotoIdx !== -1) {
            for (let r = 1; r < vals.length; r++) {
              if (String(vals[r][nameIdx] || '').trim().toLowerCase() === staffName.toLowerCase()) {
                staffSheet.getRange(r + 1, fotoIdx + 1).setValue(driveShareUrl);
                break;
              }
            }
          }
        }
      }

      // Save direct image URL in shared state for instant cross-device load
      const staffPhotos = readStateJson_(ss, 'staffPhotos', {});
      staffPhotos[staffName.toLowerCase()] = directImgUrl + '&t=' + Date.now();
      writeStateJson_(ss, 'staffPhotos', staffPhotos);

      return jsonResponse_({
        ok: true,
        staffName: staffName,
        fileId: fileId,
        driveUrl: driveShareUrl,
        photoUrl: staffPhotos[staffName.toLowerCase()]
      });
    }

    if (action === 'saveConfig') {
      const monthKey = String(body.monthKey || '').trim();
      const config = body.config;
      if (!monthKey || !config) {
        return jsonResponse_({ ok: false, error: 'monthKey dan config wajib diisi.' });
      }
      const sharedConfigs = readStateJson_(ss, 'sharedConfigs', {});
      sharedConfigs[monthKey] = config;
      writeStateJson_(ss, 'sharedConfigs', sharedConfigs);
      return jsonResponse_({ ok: true, monthKey: monthKey });
    }

    return jsonResponse_({ ok: false, error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
