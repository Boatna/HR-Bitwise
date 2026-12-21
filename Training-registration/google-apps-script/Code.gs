const SPREADSHEET_ID = '1_Ig-84KfaUxpAnnGgfkTJTXOJA2-d2oJKbu_cdTbtY0';
const DRIVE_FOLDER_ID = '1Ejzpmpc6A1A-sVpSaJpPPaSz4JMv1f5B';

// ความปลอดภัยของไฟล์ (บัตรประชาชน/รูปถ่าย/PDF ของผู้สมัครเป็นข้อมูลส่วนบุคคล)
// false = ไฟล์เป็นส่วนตัว (แนะนำ) ผู้ดูแลระบบยังดึงรูปมาทำ PDF ผ่าน getFileBase64 ได้ตามปกติ
// true  = ใครมีลิงก์ก็เปิดดูได้ (ไม่แนะนำ)
const PUBLIC_LINK_SHARING = false;
const MAX_UPLOAD_BASE64_CHARS = 20 * 1024 * 1024; // ~15MB ต่อไฟล์
const PIN_FAIL_CACHE_KEY = 'pin_fail_count';
const PIN_MAX_FAILS = 10;      // กรอกผิดรวมเกินนี้จะล็อกชั่วคราว
const PIN_LOCK_SECONDS = 300;  // 5 นาที

function assertConfigured_(value, label) {
  if (!value || value.indexOf('ใส่_') === 0) {
    throw new Error('ยังไม่ได้ตั้งค่า ' + label + ' กรุณาแก้ไขค่านี้ในไฟล์ Code.gs ให้เป็นของคุณเองก่อนใช้งานจริง');
  }
}

function normalizeMaybeDate_(value, tz) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, tz || Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return value;
}

function normalizeMaybeDateTime_(value, tz) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, tz || Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
  }
  return value;
}

function formatPhoneNumber(phone) {
  if (phone === undefined || phone === null) return '';
  let str = String(phone).trim();
  if (str.startsWith("'")) {
    str = str.substring(1).trim();
  }
  if (!str) return '';
  const digits = str.replace(/\D/g, '');
  if ((digits.length === 9 || digits.length === 8) && !str.startsWith('0')) {
    str = '0' + str;
  }
  return str;
}

function normalizeAddressNo(v, tz) {
  if (v === undefined || v === null) return '';
  if (v instanceof Date || Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, tz || Session.getScriptTimeZone(), 'd/M');
  }
  let str = String(v).trim();
  if (str.startsWith("'")) {
    str = str.substring(1).trim();
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const parts = str.split('T')[0].split('-');
    return parseInt(parts[2], 10) + '/' + parseInt(parts[1], 10);
  }
  return str;
}

const SESSION_CACHE_PREFIX = 'admsess_';
const SESSION_TTL_SECONDS = 21600; // 6 ชั่วโมง (ค่าสูงสุดที่ CacheService ของ Apps Script รองรับ)

function createSession_(managerName) {
  const token = Utilities.getUuid();
  const cache = CacheService.getScriptCache();
  cache.put(SESSION_CACHE_PREFIX + token, managerName || 'admin', SESSION_TTL_SECONDS);
  return token;
}

function getSessionManagerName_(token) {
  if (!token) return null;
  const cache = CacheService.getScriptCache();
  return cache.get(SESSION_CACHE_PREFIX + token);
}

function isValidSession_(token) {
  return Boolean(getSessionManagerName_(token));
}

function unauthorizedResponse_() {
  return createJsonResponse({
    status: 'unauthorized',
    message: 'เซสชันผู้ดูแลระบบหมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบด้วยรหัส PIN อีกครั้ง'
  });
}

const APPLICANT_FIELDS = [
  { header: 'วันที่สมัคร (Timestamp)', key: 'submittedAt', parse: (v, tz) => normalizeMaybeDateTime_(v, tz) },
  { header: 'รหัสผู้สมัคร (Applicant ID)', key: 'id' },
  {
    header: 'สถานะการเข้าเรียน (Attendance)', key: 'attended',
    format: v => (v ? 'ได้เข้ามาเรียนแล้ว' : 'ยังไม่มา'),
    parse: v => v === 'ได้เข้ามาเรียนแล้ว' || v === true
  },
  { header: 'คำนำหน้า', key: 'title' },
  { header: 'ชื่อ', key: 'firstName' },
  { header: 'นามสกุล', key: 'lastName' },
  { header: 'เพศ', key: 'gender' },
  { header: 'ชื่อ-สกุล ภาษาอังกฤษ', key: 'fullNameEn' },
  {
    header: 'เลขประจำตัวประชาชน', key: 'idCard',
    format: v => (v ? String(v).trim() : ''),
    parse: v => (v ? String(v).trim() : '')
  },
  { header: 'สัญชาติ', key: 'nationality', default: 'ไทย' },
  { header: 'วัน/เดือน/ปีเกิด', key: 'birthDate', parse: (v, tz) => normalizeMaybeDate_(v, tz) },
  {
    header: 'เบอร์โทรศัพท์', key: 'phone',
    format: v => (v ? formatPhoneNumber(v) : ''),
    parse: v => formatPhoneNumber(v)
  },
  { header: 'อีเมล', key: 'email' },
  {
    header: 'ที่อยู่ เลขที่', key: 'addressNo',
    format: v => (v ? String(v).trim() : ''),
    parse: (v, tz) => normalizeAddressNo(v, tz)
  },
  {
    header: 'หมู่', key: 'moo',
    format: v => (v ? String(v).trim() : ''),
    parse: v => (v ? String(v).trim() : '')
  },
  { header: 'ถนน', key: 'street' },
  { header: 'ซอย', key: 'soi' },
  { header: 'แขวง/ตำบล', key: 'subdistrict' },
  { header: 'เขต/อำเภอ', key: 'district' },
  { header: 'จังหวัด', key: 'province' },
  {
    header: 'รหัสไปรษณีย์', key: 'zipcode',
    format: v => (v ? String(v).trim() : ''),
    parse: v => (v ? String(v).trim() : '')
  },
  { header: 'วุฒิการศึกษาสูงสุด', key: 'education' },
  { header: 'สาขาที่เรียน', key: 'educationMajor' },
  { header: 'สภาพร่างกาย', key: 'bodyCondition', default: 'ปกติ' },
  {
    header: 'ประเภทความพิการ', key: 'disabilities',
    format: v => (Array.isArray(v) ? v.join(', ') : (v || '')),
    parse: v => (v ? String(v).split(',').map(s => s.trim()).filter(Boolean) : [])
  },
  { header: 'หน่วยงานที่รับสมัคร', key: 'agency' },
  {
    header: 'วัตถุประสงค์', key: 'objectives',
    format: v => (Array.isArray(v) ? v.join(', ') : (v || '')),
    parse: v => (v ? String(v).split(',').map(s => s.trim()).filter(Boolean) : [])
  },
  {
    header: 'การทดสอบ', key: 'tests',
    format: v => (Array.isArray(v) ? v.join(', ') : (v || '')),
    parse: v => (v ? String(v).split(',').map(s => s.trim()).filter(Boolean) : [])
  },
  { header: 'หลักสูตร', key: 'course' },
  { header: 'จำนวนชั่วโมงฝึก', key: 'trainingHours' },
  { header: 'สาขา', key: 'branch' },
  { header: 'ระดับ', key: 'level' },
  {
    header: 'ประเภทผู้สมัคร', key: 'applicantTypes',
    format: v => (Array.isArray(v) ? v.join(', ') : (v || '')),
    parse: v => (v ? String(v).split(',').map(s => s.trim()).filter(Boolean) : [])
  },
  { header: 'วันที่เริ่มการฝึกอบรม', key: 'startDate', parse: (v, tz) => normalizeMaybeDate_(v, tz) },
  {
    header: 'สถานภาพแรงงาน', key: 'employmentStatus',
    format: v => (v === 'employed' ? 'ทำงาน' : 'ไม่ทำงาน/ว่างงาน'),
    parse: v => (v === 'ทำงาน' ? 'employed' : 'unemployed')
  },
  { header: 'สังกัดการทำงาน', key: 'workSector' },
  { header: 'ประเภทย่อยภาครัฐ', key: 'govtType' },
  { header: 'ประเภทย่อยธุรกิจส่วนตัว', key: 'freelanceType' },
  { header: 'รายได้เฉลี่ยต่อเดือน', key: 'monthlyIncome' },
  { header: 'อาชีพ', key: 'occupation' },
  { header: 'ตำแหน่ง', key: 'position' },
  { header: 'อายุงาน (ปี)', key: 'workExperienceYears' },
  { header: 'ชื่อสถานที่ทำงาน', key: 'workplaceName' },
  { header: 'จังหวัดที่ทำงาน', key: 'workplaceProvince' },
  {
    header: 'โทรศัพท์ที่ทำงาน', key: 'workplacePhone',
    format: v => (v ? formatPhoneNumber(v) : ''),
    parse: v => formatPhoneNumber(v)
  },
  { header: 'กลุ่มอุตสาหกรรม', key: 'industryGroup' },
  { header: 'เหตุผลผู้ไม่มีงานทำ', key: 'unemployedReason' },
  { header: 'แหล่งที่ทราบการฝึก', key: 'infoSource' },
  {
    header: 'ความยินยอม PDPA', key: 'pdpaConsent',
    format: v => (v ? 'ยินยอม' : 'ไม่ยินยอม'),
    parse: v => v === 'ยินยอม' || v === true
  },
  { header: 'ความประสงค์จัดหางาน', key: 'jobAssist' },
  // --- คอลัมน์: ลิงก์ไฟล์บน Google Drive (แทนการฝัง Base64 ทั้งไฟล์ในชีต) ---
  { header: 'ลิงก์รูปถ่าย (Google Drive)', key: 'photoUrl' },
  { header: 'ลิงก์บัตรประชาชน (Google Drive)', key: 'idCardFileUrl' },
  { header: 'ลิงก์วุฒิการศึกษา (Google Drive)', key: 'educationFileUrl' },
  { header: 'ลิงก์ทรานสคริปต์ (Google Drive)', key: 'transcriptFileUrl' },
  { header: 'ลิงก์ใบรับรองการทำงาน (Google Drive)', key: 'workCertFileUrl' },
  { header: 'ข้อมูลดิบ JSON (Raw Data)', key: '__raw' },
  // เพิ่มท้ายตาราง เพื่อไม่ให้คอลัมน์เดิมในชีตที่ใช้งานอยู่เลื่อนตำแหน่ง
  { header: 'วันที่สิ้นสุดการฝึกอบรม', key: 'endDate', parse: (v, tz) => normalizeMaybeDate_(v, tz) }
];

const HEADERS_CALENDAR = [
  'รหัสกิจกรรม (Event ID)',
  'วันที่ (YYYY-MM-DD)',
  'การดำเนินงาน / กิจกรรม / หลักสูตร',
  'ผู้รับผิดชอบ',
  'สถานที่จัดกิจกรรม',
  'รายละเอียดเพิ่มเติม'
];

const HEADERS_MANAGERS = [
  'ชื่อผู้ดูแลระบบ',
  'รหัส PIN (6 หลัก)',
  'สถานะ',
  'หมายเหตุ'
];

function getSS_() {
  assertConfigured_(SPREADSHEET_ID, 'SPREADSHEET_ID');
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function setupSheets() {
  const ss = getSS_();

  let sheetApp = ss.getSheetByName('Applicants');
  if (!sheetApp) sheetApp = ss.insertSheet('Applicants');
  const headers = APPLICANT_FIELDS.map(f => f.header);
  // ชีตใหม่มีแค่ 26 คอลัมน์ แต่ตารางผู้สมัครใช้มากกว่านั้น
  if (sheetApp.getMaxColumns() < headers.length) {
    sheetApp.insertColumnsAfter(sheetApp.getMaxColumns(), headers.length - sheetApp.getMaxColumns());
  }
  sheetApp.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheetApp.getRange(1, 1, 1, headers.length)
    .setFontWeight('bold').setBackground('#0284c7').setFontColor('#ffffff');
  sheetApp.setFrozenRows(1);
  ensureRows_(sheetApp, 5001);
  const PLAIN_TEXT_APPLICANT_KEYS = [
    'submittedAt', 'id', 'idCard', 'birthDate', 'phone', 'addressNo', 'moo', 'zipcode',
    'startDate', 'endDate', 'workplacePhone'
  ];
  PLAIN_TEXT_APPLICANT_KEYS.forEach(key => {
    const colIdx = APPLICANT_FIELDS.findIndex(f => f.key === key);
    if (colIdx >= 0) {
      sheetApp.getRange(2, colIdx + 1, 5000, 1).setNumberFormat('@');
    }
  });

  let sheetCal = ss.getSheetByName('CalendarEvents');
  if (!sheetCal) sheetCal = ss.insertSheet('CalendarEvents');
  sheetCal.getRange(1, 1, 1, HEADERS_CALENDAR.length).setValues([HEADERS_CALENDAR]);
  sheetCal.getRange(1, 1, 1, HEADERS_CALENDAR.length)
    .setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
  sheetCal.setFrozenRows(1);
  ensureRows_(sheetCal, 5001);
  sheetCal.getRange(2, 2, 5000, 1).setNumberFormat('@');

  let sheetMgr = ss.getSheetByName('Managers');
  const isNewManagerSheet = !sheetMgr;
  if (!sheetMgr) sheetMgr = ss.insertSheet('Managers');
  sheetMgr.getRange(1, 1, 1, HEADERS_MANAGERS.length).setValues([HEADERS_MANAGERS]);
  sheetMgr.getRange(1, 1, 1, HEADERS_MANAGERS.length)
    .setFontWeight('bold').setBackground('#7c3aed').setFontColor('#ffffff');
  sheetMgr.setFrozenRows(1);
  sheetMgr.getRange(2, 2, Math.max(sheetMgr.getMaxRows() - 1, 1), 1).setNumberFormat('@');
  if (isNewManagerSheet) {
    sheetMgr.getRange(2, 1, 1, HEADERS_MANAGERS.length).setValues([
      ['ผู้ดูแลระบบ (ค่าเริ่มต้น)', '123456', 'ใช้งาน', 'กรุณาเปลี่ยนรหัส PIN นี้ทันทีหลังติดตั้งระบบ']
    ]);
  }
}

// ตรวจว่ามีชีตครบและหัวตารางครบหรือยัง — เรียก setupSheets() เฉพาะเมื่อจำเป็น (เดิมรันทุกคำขอ ทำให้ช้า/หมดเวลา)
function ensureSheets_(ss) {
  const spreadsheet = ss || getSS_();
  const sApp = spreadsheet.getSheetByName('Applicants');
  if (!sApp || !spreadsheet.getSheetByName('CalendarEvents') || !spreadsheet.getSheetByName('Managers') ||
      sApp.getLastColumn() < APPLICANT_FIELDS.length) {
    setupSheets();
  }
}

// ตั้งชีตใหม่ทั้งหมด: เปลี่ยนชื่อชีตเดิมเป็นชีตสำรอง (ไม่ลบข้อมูล) แล้วสร้างใหม่ โดยคงรายชื่อผู้ดูแลและ PIN เดิม
function resetSheets() {
  const ss = getSS_();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const stamp = Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyyMMdd_HHmmss');
    const backups = {};
    ['Applicants', 'CalendarEvents', 'Managers'].forEach(name => {
      const sheet = ss.getSheetByName(name);
      if (sheet) {
        sheet.setName(name + '_backup_' + stamp);
        backups[name] = sheet;
      }
    });
    setupSheets();
    const oldMgr = backups.Managers;
    if (oldMgr && oldMgr.getLastRow() > 1) {
      const rows = oldMgr.getRange(2, 1, oldMgr.getLastRow() - 1, HEADERS_MANAGERS.length).getDisplayValues();
      const newMgr = ss.getSheetByName('Managers');
      ensureRows_(newMgr, rows.length + 1);
      const range = newMgr.getRange(2, 1, rows.length, HEADERS_MANAGERS.length);
      range.setNumberFormat('@');
      range.setValues(rows);
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function repairExistingPlainTextColumns() {
  const ss = getSS_();
  const tz = ss.getSpreadsheetTimeZone();

  const sheetApp = ss.getSheetByName('Applicants');
  if (sheetApp) {
    const lastRow = sheetApp.getLastRow();
    if (lastRow > 1) {
      const PLAIN_TEXT_KEYS = [
        'submittedAt', 'id', 'idCard', 'birthDate', 'phone', 'addressNo', 'moo', 'zipcode',
        'startDate', 'endDate', 'workplacePhone'
      ];
      PLAIN_TEXT_KEYS.forEach(key => {
        const colIdx = APPLICANT_FIELDS.findIndex(f => f.key === key);
        if (colIdx < 0) return;
        const range = sheetApp.getRange(2, colIdx + 1, lastRow - 1, 1);
        const values = range.getValues();
        const fixed = values.map(row => {
          const v = row[0];
          if (v instanceof Date) {
            if (key === 'submittedAt') return [normalizeMaybeDateTime_(v, tz)];
            if (key === 'addressNo') return [normalizeAddressNo(v, tz)];
            return [normalizeMaybeDate_(v, tz)];
          }
          if (key === 'phone' || key === 'workplacePhone') {
            return [formatPhoneNumber(v)];
          }
          if (key === 'addressNo') {
            return [normalizeAddressNo(v, tz)];
          }
          if (v !== undefined && v !== null) {
            return [String(v)];
          }
          return [''];
        });
        range.setNumberFormat('@');
        range.setValues(fixed);
      });
    }
  }

  const sheetCal = ss.getSheetByName('CalendarEvents');
  if (sheetCal) {
    const range = sheetCal.getRange(2, 2, Math.max(sheetCal.getLastRow() - 1, 1), 1);
    const values = range.getValues();
    const fixed = values.map(row => {
      const v = row[0];
      return [v instanceof Date ? normalizeMaybeDate_(v, tz) : v];
    });
    range.setNumberFormat('@');
    range.setValues(fixed);
  }

  const sheetMgr = ss.getSheetByName('Managers');
  if (sheetMgr) {
    const range = sheetMgr.getRange(2, 2, Math.max(sheetMgr.getLastRow() - 1, 1), 1);
    const values = range.getValues();
    const fixed = values.map(row => {
      const v = row[0];
      return [v instanceof Date ? Utilities.formatDate(v, tz, 'HHmmss') : String(v)];
    });
    range.setNumberFormat('@');
    range.setValues(fixed);
  }

  Logger.log('ซ่อมแซมฟอร์แมตคอลัมน์ข้อความล้วนเรียบร้อยแล้ว');
}

function buildApplicantRow(d) {
  return APPLICANT_FIELDS.map(f => {
    if (f.key === '__raw') {
      const copy = Object.assign({}, d);
      delete copy.photoDataUrl;
      return JSON.stringify(copy);
    }
    let v = d[f.key];
    if ((v === undefined || v === null || v === '') && f.default !== undefined) v = f.default;
    if (f.format) return f.format(v);
    return (v === undefined || v === null) ? '' : v;
  });
}

function parseApplicantRow(row, tz) {
  const obj = {};
  const rawIdx = APPLICANT_FIELDS.findIndex(f => f.key === '__raw');
  let rawJsonObj = null;
  if (rawIdx >= 0 && row[rawIdx]) {
    try {
      rawJsonObj = JSON.parse(row[rawIdx]);
      Object.assign(obj, rawJsonObj);
    } catch (e) { /* ignore */ }
  }
  
  APPLICANT_FIELDS.forEach((f, i) => {
    if (f.key === '__raw') return;
    const raw = row[i];
    let parsedVal = f.parse ? f.parse(raw, tz) : raw;
    if (typeof parsedVal === 'string' && parsedVal.charAt(0) === "'") {
      parsedVal = parsedVal.substring(1);
    }
    if (f.key === 'addressNo') {
      const isDate = raw instanceof Date || Object.prototype.toString.call(raw) === '[object Date]';
      if (rawJsonObj && rawJsonObj.addressNo && (isDate || /^\d{4}-\d{2}-\d{2}/.test(String(raw)))) {
        obj[f.key] = rawJsonObj.addressNo;
        return;
      }
      obj[f.key] = normalizeAddressNo(parsedVal, tz);
      return;
    }
    if (f.key === 'phone' || f.key === 'workplacePhone') {
      if (rawJsonObj && rawJsonObj[f.key] && (!parsedVal || !String(parsedVal).startsWith('0'))) {
        obj[f.key] = formatPhoneNumber(rawJsonObj[f.key]);
        return;
      }
      obj[f.key] = formatPhoneNumber(parsedVal);
      return;
    }
    if (parsedVal !== undefined && parsedVal !== null && parsedVal !== '') {
      obj[f.key] = parsedVal;
    } else if (obj[f.key] === undefined) {
      obj[f.key] = '';
    }
  });
  return obj;
}

function getOrCreateFolder(name, parent) {
  const lock = LockService.getScriptLock();
  let gotLock = false;
  try {
    gotLock = lock.tryLock(30000);
  } catch (e) {
    gotLock = false;
  }
  try {
    const folders = parent.getFoldersByName(name);
    if (folders.hasNext()) return folders.next();
    return parent.createFolder(name);
  } finally {
    if (gotLock) {
      try { lock.releaseLock(); } catch (e) { /* ignore */ }
    }
  }
}

function getUploadFolder(subfolder) {
  assertConfigured_(DRIVE_FOLDER_ID, 'DRIVE_FOLDER_ID');
  const root = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  const safeName_ = sanitizeFolderName_(subfolder);
  if (safeName_) return getOrCreateFolder(safeName_, root);
  return root;
}

function base64ToBlob(base64Data, mimeType, fileName) {
  const commaIdx = String(base64Data).indexOf(',');
  const pureBase64 = commaIdx >= 0 ? base64Data.substring(commaIdx + 1) : base64Data;
  const bytes = Utilities.base64Decode(pureBase64);
  return Utilities.newBlob(bytes, mimeType || 'application/octet-stream', fileName || ('file_' + Date.now()));
}

function inferUploadMimeType_(mimeType, fileName) {
  const mt = String(mimeType || '').toLowerCase().trim();
  if (mt && mt !== 'application/octet-stream') return mt;
  const name = String(fileName || '').toLowerCase().trim();
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.bmp')) return 'image/bmp';
  return mt;
}

function sanitizeFileName_(name, fallback) {
  let s = String(name || '').replace(/[\/\\:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
  if (s.length > 150) s = s.substring(0, 150).trim();
  return s || fallback || ('file_' + Date.now());
}

function handleUploadFile(postData) {
  try {
    if (!postData.base64Data) {
      return createJsonResponse({ status: 'error', message: 'ไม่พบข้อมูลไฟล์ (base64Data)' });
    }
    const mt = inferUploadMimeType_(postData.mimeType, postData.fileName);
    if (mt === 'image/svg+xml' || !(mt.indexOf('image/') === 0 || mt === 'application/pdf')) {
      return createJsonResponse({ status: 'error', message: 'รองรับเฉพาะไฟล์รูปภาพ (JPG/PNG/WEBP) หรือ PDF เท่านั้น' });
    }
    if (String(postData.base64Data).length > MAX_UPLOAD_BASE64_CHARS) {
      return createJsonResponse({ status: 'error', message: 'ไฟล์มีขนาดใหญ่เกินไป (สูงสุดประมาณ 15MB)' });
    }
    const folder = getUploadFolder(postData.subfolder);
    const safeFileName = sanitizeFileName_(postData.fileName, 'upload_' + Date.now());
    const blob = base64ToBlob(postData.base64Data, mt, safeFileName);
    const file = folder.createFile(blob);
    if (PUBLIC_LINK_SHARING) file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const directUrl = 'https://drive.google.com/uc?export=view&id=' + file.getId();
    return createJsonResponse({
      status: 'success',
      fileId: file.getId(),
      url: file.getUrl(),
      directUrl: directUrl
    });
  } catch (err) {
    return createJsonResponse({ status: 'error', message: 'อัปโหลดไฟล์ไม่สำเร็จ: ' + err.toString() });
  }
}

function handleSavePdfToDrive(postData) {
  try {
    if (!postData.base64Data) {
      return createJsonResponse({ status: 'error', message: 'ไม่พบข้อมูล PDF (base64Data)' });
    }
    const folder = getUploadFolder(postData.subfolder || 'ใบสมัคร (PDF)');
    const fileName = sanitizeFileName_(postData.fileName, 'ใบสมัคร_' + Date.now() + '.pdf');
    if (String(postData.base64Data).length > MAX_UPLOAD_BASE64_CHARS) {
      return createJsonResponse({ status: 'error', message: 'ไฟล์ PDF มีขนาดใหญ่เกินไป' });
    }
    const blob = base64ToBlob(postData.base64Data, 'application/pdf', fileName);
    const file = folder.createFile(blob);
    if (PUBLIC_LINK_SHARING) file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return createJsonResponse({
      status: 'success',
      fileId: file.getId(),
      url: file.getUrl()
    });
  } catch (err) {
    return createJsonResponse({ status: 'error', message: 'บันทึก PDF ลง Drive ไม่สำเร็จ: ' + err.toString() });
  }
}

// อนุญาตเฉพาะไฟล์ในโฟลเดอร์ DRIVE_FOLDER_ID (รวมโฟลเดอร์ย่อยรายผู้สมัคร) กันการดึงไฟล์อื่นในไดรฟ์
function isInsideUploadFolder_(file) {
  const parents = file.getParents();
  while (parents.hasNext()) {
    const p = parents.next();
    if (p.getId() === DRIVE_FOLDER_ID) return true;
    const grand = p.getParents();
    while (grand.hasNext()) {
      if (grand.next().getId() === DRIVE_FOLDER_ID) return true;
    }
  }
  return false;
}

function handleGetFileBase64(fileId) {
  try {
    if (!fileId) {
      return createJsonResponse({ status: 'error', message: 'ไม่พบ fileId ที่ต้องการดึงข้อมูล' });
    }
    const file = DriveApp.getFileById(fileId);
    if (!isInsideUploadFolder_(file)) {
      return createJsonResponse({ status: 'error', message: 'ไฟล์นี้ไม่ได้อยู่ในโฟลเดอร์ใบสมัคร จึงไม่อนุญาตให้ดึงข้อมูล' });
    }
    const blob = file.getBlob();
    const base64 = Utilities.base64Encode(blob.getBytes());
    const mimeType = blob.getContentType() || 'application/octet-stream';
    return createJsonResponse({
      status: 'success',
      fileId: fileId,
      mimeType: mimeType,
      base64: base64,
      dataUri: 'data:' + mimeType + ';base64,' + base64
    });
  } catch (err) {
    return createJsonResponse({ status: 'error', message: 'ไม่สามารถอ่านไฟล์จาก Google Drive ได้: ' + err.toString() });
  }
}

function handleVerifyManagerPin(postData) {
  try {
    const cache = CacheService.getScriptCache();
    const failCount = parseInt(cache.get(PIN_FAIL_CACHE_KEY) || '0', 10);
    if (failCount >= PIN_MAX_FAILS) {
      return createJsonResponse({ status: 'error', code: 'pin_locked', message: 'มีการกรอกรหัส PIN ผิดหลายครั้ง ระบบล็อกชั่วคราว กรุณารอสักครู่แล้วลองใหม่' });
    }
    const pin = String(postData.pin || '').trim();
    if (!/^[0-9]{6}$/.test(pin)) {
      return createJsonResponse({ status: 'error', code: 'invalid_pin', message: 'รูปแบบรหัส PIN ไม่ถูกต้อง' });
    }
    const ss = getSS_();
    const sheet = ss.getSheetByName('Managers');
    if (!sheet) {
      return createJsonResponse({ status: 'error', message: 'ยังไม่ได้ตั้งค่าชีต Managers กรุณารัน setupSheets() ก่อน' });
    }
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      const name = String(data[i][0] || '').trim();
      const rawPinCell = String(data[i][1] || '').trim();
      const status = String(data[i][2] || '').trim();
      if (!name || !rawPinCell || !/^[0-9]{1,6}$/.test(rawPinCell)) continue;
      const rowPin = rawPinCell.padStart(6, '0');
      if (rowPin === pin && status === 'ใช้งาน') {
        cache.remove(PIN_FAIL_CACHE_KEY);
        const token = createSession_(name);
        return createJsonResponse({ status: 'success', name: name, token: token, weakPin: pin === '123456' });
      }
    }
    cache.put(PIN_FAIL_CACHE_KEY, String(failCount + 1), PIN_LOCK_SECONDS);
    return createJsonResponse({ status: 'error', code: 'invalid_pin', message: 'รหัส PIN ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าใช้งาน' });
  } catch (err) {
    return createJsonResponse({ status: 'error', message: 'ตรวจสอบรหัส PIN ไม่สำเร็จ: ' + err.toString() });
  }
}

const AUTH_REQUIRED_GET_ACTIONS = ['getApplicants', 'getCalendarEvents', 'getFileBase64'];

function doGet(e) {
  try {
    const action = e && e.parameter && e.parameter.action ? e.parameter.action : 'ping';

    if (action === 'ping') {
      getSS_();
      return createJsonResponse({ status: 'success', message: 'HR Bitwise Google Sheet API พร้อมใช้งาน', timestamp: new Date().toISOString() });
    }

    if (AUTH_REQUIRED_GET_ACTIONS.indexOf(action) !== -1) {
      const token = e && e.parameter ? e.parameter.token : '';
      if (!isValidSession_(token)) {
        return unauthorizedResponse_();
      }
    }

    if (action === 'getApplicants') {
      const ss = getSS_();
      ensureSheets_(ss);
      const sheet = ss.getSheetByName('Applicants');
      const data = sheet.getDataRange().getValues();
      if (data.length <= 1) return createJsonResponse({ status: 'success', data: [] });
      const idColIdx = APPLICANT_FIELDS.findIndex(f => f.key === 'id');
      const rows = data.slice(1).filter(r => r[idColIdx]); // ข้ามแถวว่าง
      const tz = ss.getSpreadsheetTimeZone();
      const applicantsData = rows.map(r => parseApplicantRow(r, tz));
      return createJsonResponse({ status: 'success', data: applicantsData });
    }

    if (action === 'getCalendarEvents') {
      const ss = getSS_();
      ensureSheets_(ss);
      const sheet = ss.getSheetByName('CalendarEvents');
      const data = sheet.getDataRange().getValues();
      if (data.length <= 1) return createJsonResponse({ status: 'success', data: [] });
      const rows = data.slice(1).filter(r => r[0]);
      const tz = ss.getSpreadsheetTimeZone();
      const events = rows.map(r => ({
        id: plainCell_(r[0]), date: normalizeMaybeDate_(r[1], tz), title: plainCell_(r[2]),
        responsible: plainCell_(r[3]), location: plainCell_(r[4]), details: plainCell_(r[5])
      }));
      return createJsonResponse({ status: 'success', data: events });
    }

    if (action === 'getFileBase64') {
      const fileId = e && e.parameter ? e.parameter.fileId : '';
      return handleGetFileBase64(fileId);
    }

    return createJsonResponse({ status: 'unknown_action', message: 'ไม่รู้จัก action: ' + action });
  } catch (error) {
    return createJsonResponse({ status: 'error', message: error.toString() });
  }
}

// verifyManagerPin ต้องล็อกด้วย ไม่เช่นนั้นยิงพร้อมกันหลายคำขอจะหลบตัวนับ PIN ผิดได้
const LOCK_REQUIRED_ACTIONS = ['addApplicant', 'updateAttendance', 'addEvent', 'verifyManagerPin'];
const AUTH_REQUIRED_POST_ACTIONS = ['updateAttendance', 'addEvent'];

function doPost(e) {
  let action = '';
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return createJsonResponse({ status: 'error', message: 'ไม่พบข้อมูลที่ส่งมา (postData ว่าง)' });
    }
    const postData = JSON.parse(e.postData.contents);
    action = postData.action;

    if (AUTH_REQUIRED_POST_ACTIONS.indexOf(action) !== -1 && !isValidSession_(postData.token)) {
      return unauthorizedResponse_();
    }

    let lock = null;
    if (LOCK_REQUIRED_ACTIONS.indexOf(action) !== -1) {
      lock = LockService.getScriptLock();
      const gotLock = lock.tryLock(30000); // รอสูงสุด 30 วินาที (เผื่อมีผู้สมัครส่งพร้อมกันหลายคน)
      if (!gotLock) {
        return createJsonResponse({
          status: 'error',
          message: 'ระบบกำลังประมวลผลคำขออื่นอยู่ กรุณาลองใหม่อีกครั้งในอีกสักครู่ (บันทึกไม่สำเร็จเนื่องจากมีผู้ใช้งานพร้อมกัน)'
        });
      }
    }

    try {
      if (action === 'addApplicant') {
        const ss = getSS_();
        ensureSheets_(ss);
        const d = sanitizeApplicant_(postData.data || {});
        if (d.id && !/^BW-\d{6}-[A-Z0-9]{6,10}$/.test(String(d.id))) {
          return createJsonResponse({ status: 'error', message: 'รูปแบบรหัสผู้สมัครไม่ถูกต้อง' });
        }
        if (d.idCard && !/^\d{13}$/.test(String(d.idCard).replace(/\D/g, ''))) {
          return createJsonResponse({ status: 'error', message: 'รูปแบบเลขบัตรประชาชนไม่ถูกต้อง (ต้องเป็นตัวเลข 13 หลัก)' });
        }
        if (!d.firstName || !d.lastName) {
          return createJsonResponse({ status: 'error', message: 'กรุณากรอกชื่อและนามสกุล' });
        }
        const sheet = ss.getSheetByName('Applicants');
        if (!d.id) {
          return createJsonResponse({ status: 'error', message: 'ไม่พบรหัสผู้สมัคร (id)' });
        }
        const idCol = APPLICANT_FIELDS.findIndex(f => f.key === 'id') + 1;
        const lastRow = sheet.getLastRow();
        if (lastRow > 1) {
          // กันแถวซ้ำ กรณีผู้สมัครกดส่งซ้ำเพราะตอบกลับไม่ถึง
          const ids = sheet.getRange(2, idCol, lastRow - 1, 1).getValues();
          for (let i = 0; i < ids.length; i++) {
            if (String(ids[i][0]) === String(d.id)) {
              return createJsonResponse({ status: 'success', message: 'ใบสมัครนี้ถูกบันทึกไว้แล้ว' });
            }
          }
        }
        const rowValues = buildApplicantRow(d).map(safeCell_);
        ensureRows_(sheet, lastRow + 1);
        const targetRange = sheet.getRange(lastRow + 1, 1, 1, rowValues.length);
        targetRange.setNumberFormat('@'); // บังคับเป็นข้อความ (เบอร์โทร/เลขบัตร/รหัสไปรษณีย์ไม่ถูกตัดเลข 0)
        targetRange.setValues([rowValues]);
        return createJsonResponse({ status: 'success', message: 'บันทึกผู้สมัครสำเร็จ' });
      }

      if (action === 'updateAttendance') {
        const applicantId = String(postData.applicantId || '').trim();
        if (!applicantId) {
          return createJsonResponse({ status: 'error', message: 'ไม่พบรหัสผู้สมัคร (applicantId)' });
        }
        const ss = getSS_();
        ensureSheets_(ss);
        const attended = Boolean(postData.attended);
        const sheet = ss.getSheetByName('Applicants');
        const idColIdx = APPLICANT_FIELDS.findIndex(f => f.key === 'id');
        const attColIdx = APPLICANT_FIELDS.findIndex(f => f.key === 'attended');
        const data = sheet.getDataRange().getValues();
        for (let i = 1; i < data.length; i++) {
          if (String(data[i][idColIdx]) === applicantId) {
            sheet.getRange(i + 1, attColIdx + 1).setValue(attended ? 'ได้เข้ามาเรียนแล้ว' : 'ยังไม่มา');
            return createJsonResponse({ status: 'success', message: 'อัปเดตสถานะสำเร็จ' });
          }
        }
        return createJsonResponse({ status: 'not_found', message: 'ไม่พบรหัสผู้สมัคร: ' + applicantId });
      }

      if (action === 'addEvent') {
        const evt = postData.event || {};
        const title = String(evt.title || '').trim().substring(0, 300);
        const dateStr = String(evt.date || '').trim();
        if (!title) {
          return createJsonResponse({ status: 'error', message: 'กรุณาระบุชื่อการดำเนินงาน/กิจกรรม' });
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
          return createJsonResponse({ status: 'error', message: 'รูปแบบวันที่กิจกรรมไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)' });
        }
        const ss = getSS_();
        ensureSheets_(ss);
        const sheet = ss.getSheetByName('CalendarEvents');
        const rowValues = [
          String(evt.id || ('evt-' + Date.now())).trim().substring(0, 100),
          dateStr,
          title,
          String(evt.responsible || '').trim().substring(0, 200),
          String(evt.location || '').trim().substring(0, 200),
          String(evt.details || '').trim().substring(0, 500)
        ];
        const lastRow = sheet.getLastRow();
        ensureRows_(sheet, lastRow + 1);
        const targetRange = sheet.getRange(lastRow + 1, 1, 1, rowValues.length);
        targetRange.setNumberFormat('@');
        targetRange.setValues([rowValues.map(safeCell_)]);
        return createJsonResponse({ status: 'success', message: 'บันทึกกิจกรรมสำเร็จ' });
      }

      if (action === 'logout') {
        if (postData.token) CacheService.getScriptCache().remove(SESSION_CACHE_PREFIX + postData.token);
        return createJsonResponse({ status: 'success', message: 'ออกจากระบบแล้ว' });
      }

      if (action === 'uploadFile') {
        return handleUploadFile(postData);
      }

      if (action === 'savePdfToDrive') {
        return handleSavePdfToDrive(postData);
      }

      if (action === 'verifyManagerPin') {
        return handleVerifyManagerPin(postData);
      }

      return createJsonResponse({ status: 'invalid_action', message: 'ไม่รู้จัก action: ' + action });
    } finally {
      if (lock) {
        // เขียนลงชีตให้เสร็จจริงก่อนปล่อยล็อก กันคำขอถัดไปเขียนทับแถวเดิม
        try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
      }
    }
  } catch (error) {
    return createJsonResponse({ status: 'error', message: error.toString() });
  }
}

// กันข้อความจากผู้ใช้ถูกชีตตีความเป็นสูตร (เช่น =IMPORTXML(...)) โดยเติม ' นำหน้า
function safeCell_(v) {
  return (typeof v === 'string' && v.length > 1 && /^[=+\-@]/.test(v)) ? "'" + v : v; // "-" ตัวเดียวไม่ต้องเติม
}

function plainCell_(v) {
  return (typeof v === 'string' && /^'[=+\-@]/.test(v)) ? v.substring(1) : v;
}

function createJsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---------- ฟังก์ชันช่วยเพิ่มเติม (ความปลอดภัย/ความเสถียร) ----------

// ชีตใหม่มี 1,000 แถว แต่ setupSheets ตั้งฟอร์แมต 5,000 แถว และ addApplicant เขียนต่อท้าย — ขยายแถวให้พอก่อนเสมอ
function ensureRows_(sheet, minRows) {
  const max = sheet.getMaxRows();
  if (max < minRows) sheet.insertRowsAfter(max, Math.max(minRows - max, 1000));
}

// ชื่อโฟลเดอร์ย่อยมาจากฝั่งผู้ใช้ จึงล้างอักขระต้องห้ามและจำกัดความยาวที่ฝั่งเซิร์ฟเวอร์ด้วย
function sanitizeFolderName_(name) {
  let s = String(name || '').replace(/[\/\\:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
  if (s.length > 100) s = s.substring(0, 100).trim();
  return s;
}

// รับเฉพาะ key ที่ระบบรู้จัก, จำกัดความยาว (กัน JSON ดิบเกินขีดจำกัดเซลล์ 50,000 ตัวอักษร)
// และบังคับ attended=false เสมอ (ผู้สมัครทั่วไปห้ามตั้งสถานะ "เข้าเรียนแล้ว" เอง)
function sanitizeApplicant_(d) {
  const allowed = {};
  APPLICANT_FIELDS.forEach(f => { if (f.key !== '__raw') allowed[f.key] = true; });
  [
    'submittedAtDate', 'jobPosition', 'jobIndustry', 'jobCountry',
    'hasPhoto', 'hasIdCardFile', 'hasEducationFile', 'hasTranscriptFile', 'hasWorkCertFile'
  ].forEach(k => { allowed[k] = true; });
  const out = {};
  Object.keys(d || {}).forEach(k => {
    if (!allowed[k]) return;
    let v = d[k];
    if (Array.isArray(v)) v = v.slice(0, 20).map(x => String(x).trim().substring(0, 200));
    else if (typeof v === 'string') v = v.trim().substring(0, 500);
    else if (typeof v !== 'boolean' && typeof v !== 'number') v = '';
    out[k] = v;
  });
  if (out.bodyCondition !== 'พิการ') {
    out.disabilities = [];
  }
  if (out.jobAssist !== 'domestic') {
    out.jobPosition = '';
    out.jobIndustry = '';
  }
  if (out.jobAssist !== 'overseas') {
    out.jobCountry = '';
  }
  out.attended = false;
  return out;
} 