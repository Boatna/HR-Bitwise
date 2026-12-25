const SHEET_EMPLOYEE = 'Employee';
const SHEET_MANAGERS = 'Managers';
const SHEET_DATA = 'Data';
const SHEET_REWARDS = 'Rewards';
const SHEET_REDEMPTIONS = 'Redemptions';
const SHEET_CATEGORIES = 'Categories';
const SHEET_ACTIVITIES = 'Activities';
const SHEET_AUDIT_LOG = 'AuditLog';

const SHEET_SCHEMAS = {
  [SHEET_EMPLOYEE]: [
    'รหัสพนักงาน', 'ชื่อ-นามสกุล', 'แผนก', 'ตำแหน่ง', 'Plant',
    'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'PIN', 'PINHash', 'PINSalt', 'ActiveStatus'
  ],
  [SHEET_MANAGERS]: [
    'รหัสพนักงาน', 'ชื่อ-นามสกุล', 'แผนก', 'PIN', 'ตำแหน่ง', 'Plant',
    'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'ApproverType', 'Email', 'ActiveStatus',
    'PINHash', 'PINSalt'
  ],
  [SHEET_DATA]: [
    'Timestamp', 'รหัสพนักงาน', 'ชื่อ-นามสกุล', 'แผนก', 'กิจกรรม',
    'จำนวนแสตมป์', 'ผู้ให้แสตมป์', 'รหัสผู้ให้', 'หมายเหตุ',
    'CategoryID', 'CategoryName', 'ActivityID', 'StampImage', 'RequestID',
    'ยกเลิกโดย', 'เวลายกเลิก', 'เหตุผลยกเลิก'
  ],
  [SHEET_REWARDS]: [
    'RewardID', 'ชื่อของรางวัล', 'แสตมป์ที่ใช้แลก', 'จำนวนคงเหลือ', 'สถานะ',
    'รูปภาพ', 'คำอธิบาย', 'รหัสของรางวัล', 'วันเริ่ม', 'วันหมดเขต', 'Version'
  ],
  [SHEET_REDEMPTIONS]: [
    'RedemptionID', 'Timestamp', 'รหัสพนักงาน', 'ชื่อพนักงาน', 'RewardID',
    'ชื่อของรางวัล', 'แสตมป์ที่ใช้', 'สถานะ', 'ผู้ดำเนินการ', 'หมายเหตุ',
    'ProcessedAt', 'RejectReason'
  ],
  [SHEET_CATEGORIES]: [
    'CategoryID', 'CategoryName', 'ColorName', 'ColorHex', 'BadgeBgHex',
    'IconClass', 'StampImage', 'Description', 'SortOrder', 'Status'
  ],
  [SHEET_ACTIVITIES]: [
    'ActivityID', 'ActivityName', 'CategoryID', 'DefaultStamps',
    'Description', 'Status', 'CreatedBy', 'CreatedAt'
  ],
  [SHEET_AUDIT_LOG]: [
    'LogID', 'Timestamp', 'ActorID', 'ActorRole', 'Action',
    'TargetType', 'TargetID', 'DetailsJSON', 'Status'
  ]
};

const TEXT_FORMAT_HEADERS = {
  'รหัสพนักงาน': true,
  'PIN': true,
  'รหัสผู้ให้': true,
  'รหัสของรางวัล': true,
  'วันเริ่ม': true,
  'วันหมดเขต': true
};

const _ensuredSheets = {};

const TZ = 'Asia/Bangkok';
const LOCK_TIMEOUT_MS = 30000;
const TOKEN_PREFIX = 'mgr_';
const EMP_TOKEN_PREFIX = 'emp_';
const TOKEN_TTL_SEC = 21600;
const MAX_PIN_FAILS = 5;
const PIN_LOCK_SEC = 900;
const PIN_HASH_ITERATIONS = 128;
const MAX_STAMP_PER_GRANT = 1000;
const BACKUP_FOLDER_NAME = 'StampPassport-Backups';
const BACKUP_RETENTION_DAYS = 30;

const LEVELS = [
  { name: 'Beginner',    th: 'นักสะสมมือใหม่',       min: 0 },
  { name: 'Collector',   th: 'นักสะสม',              min: 10 },
  { name: 'Curator',     th: 'ภัณฑารักษ์',           min: 25 },
  { name: 'Connoisseur', th: 'ผู้เชี่ยวชาญ',         min: 50 },
  { name: 'Grandmaster', th: 'ปรมาจารย์แห่งการสะสม', min: 100 },
  { name: 'Luminary',    th: 'ผู้ทรงคุณวุฒิ',        min: 300 },
  { name: 'Legend',      th: 'ตำนาน',                min: 500 },
  { name: 'Mythic',      th: 'ผู้วิเศษ',             min: 1000 }
];

const DEFAULT_CATEGORIES = [
  {
    CategoryID: '5S',
    CategoryName: '5ส.',
    ColorName: 'Green',
    ColorHex: '#16A34A',
    BadgeBgHex: '#DCFCE7',
    IconClass: 'fa-broom',
    StampImage: 'stamp-5s.png',
    Description: 'กิจกรรมความสะอาด ความเป็นระเบียบเรียบร้อย และ 5ส.',
    SortOrder: 1,
    Status: 'Active'
  },
  {
    CategoryID: 'KAIZEN',
    CategoryName: 'Kaizen',
    ColorName: 'Yellow',
    ColorHex: '#B45309',
    BadgeBgHex: '#FEF9C3',
    IconClass: 'fa-lightbulb',
    StampImage: 'stamp-kaizen.png',
    Description: 'กิจกรรมข้อเสนอแนะ ความคิดสร้างสรรค์ และปรับปรุงงาน',
    SortOrder: 2,
    Status: 'Active'
  },
  {
    CategoryID: 'WELFARE',
    CategoryName: 'สวัสดิการ',
    ColorName: 'Purple',
    ColorHex: '#7C3AED',
    BadgeBgHex: '#F3E8FF',
    IconClass: 'fa-gift',
    StampImage: 'stamp-welfare.png',
    Description: 'กิจกรรมสวัสดิการ สุขภาพ และความสุขของพนักงาน',
    SortOrder: 3,
    Status: 'Active'
  },
  {
    CategoryID: 'HR',
    CategoryName: 'HR',
    ColorName: 'Blue',
    ColorHex: '#0284C7',
    BadgeBgHex: '#E0F2FE',
    IconClass: 'fa-users',
    StampImage: 'stamp-hr.png',
    Description: 'กิจกรรมพัฒนาบุคลากร การอบรม และกิจกรรมองค์กร',
    SortOrder: 4,
    Status: 'Active'
  },
  {
    CategoryID: 'SAFETY',
    CategoryName: 'Safety',
    ColorName: 'Orange',
    ColorHex: '#EA580C',
    BadgeBgHex: '#FFEDD5',
    IconClass: 'fa-helmet-safety',
    StampImage: 'stamp-safety.png',
    Description: 'กิจกรรมความปลอดภัย อาชีวอนามัย และสิ่งแวดล้อม',
    SortOrder: 5,
    Status: 'Active'
  }
];

const FALLBACK_CATEGORY = {
  CategoryID: 'GENERAL',
  CategoryName: 'กิจกรรมทั่วไป',
  ColorName: 'Slate',
  ColorHex: '#475569',
  BadgeBgHex: '#F1F5F9',
  IconClass: 'fa-stamp',
  StampImage: 'stamp.png'
};

const MANAGER_ACTIONS = [
  'addStamp', 'addStampBulk', 'getGrants', 'cancelGrant',
  'getEmployeeList', 'searchEmployees', 'saveActivity',
  'getAllRedemptions', 'approveRedemption', 'createReward',
  'updateReward', 'disableReward', 'getHrDashboard',
  'getRewardsAdmin', 'uploadImage', 'saveCategory', 'setEmployeePin',
  'createEmployee', 'updateEmployee', 'deleteEmployee'
];

const HR_ONLY_ACTIONS = [
  'getAllRedemptions', 'approveRedemption', 'createReward',
  'updateReward', 'disableReward', 'getHrDashboard',
  'getRewardsAdmin', 'uploadImage', 'saveCategory', 'setEmployeePin',
  'createEmployee', 'updateEmployee', 'deleteEmployee'
];

function doPost(e) {
  return handleRequest(e);
}

function doGet(e) {
  return jsonResponse({ success: true, data: { status: 'Magic Stamp Passport API is running', version: '2.0' } });
}

function handleRequest(e) {
  try {
    let params = {};
    if (e && e.postData && e.postData.contents) {
      params = JSON.parse(e.postData.contents);
    } else if (e && e.parameter) {
      params = e.parameter;
    }

    const action = params.action;
    if (!action) throw new Error('ไม่ระบุ action');

    let manager = null;
    if (MANAGER_ACTIONS.indexOf(action) !== -1) {
      manager = requireManager(params);
      if (HR_ONLY_ACTIONS.indexOf(action) !== -1 && !isHrRole(manager)) {
        throw forbiddenError('เฉพาะเจ้าหน้าที่ HR เท่านั้นที่สามารถดำเนินการส่วนนี้ได้');
      }
    }

    const handlers = {
      employeeLogin: () => employeeLogin(params),
      authenticateManager: () => authenticateManager(params),
      logoutManager: () => logoutManager(params),
      getCategories: () => getCategories(),
      getActivities: () => getActivities(),
      getRewards: () => getRewards(),
      // ---- employee owner or manager/HR ----
      getEmployee: () => getEmployee(params),
      getStampHistory: () => getStampHistory(params),
      getEmployeeDashboard: () => getEmployeeDashboard(params),
      getRedemptionHistory: () => getRedemptionHistory(params),
      getBootstrapEmployee: () => getBootstrapEmployee(params),
      // ---- employee owner only ----
      redeemReward: () => redeemReward(params),
      // ---- manager & HR (all categories allowed) ----
      addStampBulk: () => addStampBulk(params, manager),
      addStamp: () => addStamp(params, manager),
      getGrants: () => getGrants(manager),
      cancelGrant: () => cancelGrant(params, manager),
      getEmployeeList: () => getEmployeeList(),
      searchEmployees: () => searchEmployees(params),
      saveActivity: () => saveActivity(params, manager),
      // ---- HR only ----
      getHrDashboard: () => getHrDashboard(),
      getAllRedemptions: () => getAllRedemptions(),
      approveRedemption: () => approveRedemption(params, manager),
      createReward: () => createReward(params, manager),
      updateReward: () => updateReward(params, manager),
      disableReward: () => disableReward(params, manager),
      getRewardsAdmin: () => readRewards(true),
      uploadImage: () => uploadImage(params),
      saveCategory: () => saveCategory(params, manager),
      setEmployeePin: () => setEmployeePin(params, manager),
      createEmployee: () => createEmployee(params, manager),
      updateEmployee: () => updateEmployee(params, manager),
      deleteEmployee: () => deleteEmployee(params, manager)
    };

    if (!handlers[action]) throw new Error('ไม่รู้จัก action: ' + action);

    const result = handlers[action]();
    return jsonResponse({ success: true, data: result });
  } catch (err) {
    console.error('Error in handleRequest:', err);
    return jsonResponse({ success: false, message: err.message, code: err.code || '' });
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function authError(msg) {
  const e = new Error(msg || 'เซสชันหมดอายุหรือไม่มีสิทธิ์ กรุณาเข้าสู่ระบบใหม่');
  e.code = 'AUTH';
  return e;
}

function forbiddenError(msg) {
  const e = new Error(msg || 'คุณไม่มีสิทธิ์ดำเนินการนี้');
  e.code = 'FORBIDDEN';
  return e;
}

function isHrRole(manager) {
  return !!manager && String(manager.approverType || '').trim().toUpperCase() === 'HR';
}

function getManagerFromToken(params) {
  const token = String(params.token || '').trim();
  if (!token) return null;
  const raw = CacheService.getScriptCache().get(TOKEN_PREFIX + token);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}

function requireManager(params) {
  const mgr = getManagerFromToken(params);
  if (!mgr) throw authError();
  return mgr;
}

function isOwner(params, employeeId) {
  const token = String(params.token || '').trim();
  if (!token) return false;
  return CacheService.getScriptCache().get(EMP_TOKEN_PREFIX + token) === normalizeId(employeeId);
}

function requireEmployeeOrManager(params, employeeId) {
  const targetId = normalizeId(employeeId);
  if (isOwner(params, targetId)) return { type: 'employee', employeeId: targetId };
  const mgr = getManagerFromToken(params);
  if (mgr) return { type: 'manager', manager: mgr };
  throw authError();
}

// ---------- PIN Security (Salted Stretched SHA-256 + Persistent Rate Limit) ----------

function getPinPepper() {
  const props = PropertiesService.getScriptProperties();
  let pepper = props.getProperty('PIN_PEPPER');
  if (!pepper) {
    pepper = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty('PIN_PEPPER', pepper);
  }
  return pepper;
}

function toHex(bytes) {
  return bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

function hashPin(pin, salt) {
  const pepper = getPinPepper();
  let digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + ':' + String(pin) + ':' + pepper,
    Utilities.Charset.UTF_8
  );
  for (let i = 1; i < PIN_HASH_ITERATIONS; i++) {
    digest = Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      toHex(digest) + ':' + salt + ':' + pepper,
      Utilities.Charset.UTF_8
    );
  }
  return toHex(digest);
}

function constantTimeEquals(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  let diff = sa.length ^ sb.length;
  const len = Math.max(sa.length, sb.length);
  for (let i = 0; i < len; i++) {
    diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function verifyRowPin(rowObj, inputPin) {
  const pin = String(inputPin || '').trim();
  if (!pin) return false;
  const storedHash = String(rowObj['PINHash'] || '').trim();
  const storedSalt = String(rowObj['PINSalt'] || '').trim();
  if (storedHash && storedSalt) {
    return constantTimeEquals(hashPin(pin, storedSalt), storedHash);
  }
  const legacyRaw = rowObj['PIN'];
  if (legacyRaw === undefined || legacyRaw === null || String(legacyRaw).trim() === '') {
    return null; // PIN ยังไม่ถูกตั้งค่า
  }
  const legacyStr = typeof legacyRaw === 'number' ? String(Math.trunc(legacyRaw)) : String(legacyRaw).trim();
  if (constantTimeEquals(legacyStr, pin)) return true;
  if (typeof legacyRaw === 'number' && legacyStr.length < pin.length) {
    return constantTimeEquals(legacyStr.padStart(pin.length, '0'), pin);
  }
  return false;
}

function rateLimitKey(scope, id) {
  return 'pinfail_' + scope + '_' + normalizeId(id);
}

function checkPinRateLimit(scope, id) {
  const key = rateLimitKey(scope, id);
  const now = Date.now();
  const cacheVal = CacheService.getScriptCache().get(key);
  if (cacheVal && Number(cacheVal) >= MAX_PIN_FAILS) {
    throw new Error('ใส่ PIN ผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่');
  }
  const propRaw = PropertiesService.getScriptProperties().getProperty(key);
  if (propRaw) {
    try {
      const rec = JSON.parse(propRaw);
      if (rec.until && rec.until > now && rec.count >= MAX_PIN_FAILS) {
        const mins = Math.max(1, Math.ceil((rec.until - now) / 60000));
        throw new Error('ใส่ PIN ผิดหลายครั้งเกินไป กรุณารออีกประมาณ ' + mins + ' นาทีแล้วลองใหม่');
      }
      if (rec.until && rec.until <= now) {
        PropertiesService.getScriptProperties().deleteProperty(key);
      }
    } catch (err) {
      if (err.message && err.message.indexOf('ใส่ PIN ผิด') === 0) throw err;
    }
  }
}

function recordPinFailure(scope, id) {
  const key = rateLimitKey(scope, id);
  const props = PropertiesService.getScriptProperties();
  const now = Date.now();
  let count = 0;
  try {
    const existing = props.getProperty(key);
    if (existing) {
      const rec = JSON.parse(existing);
      if (!rec.until || rec.until > now) count = Number(rec.count || 0);
    }
  } catch (e) { /* ignore */ }
  count += 1;
  const until = now + PIN_LOCK_SEC * 1000;
  props.setProperty(key, JSON.stringify({ count: count, until: until }));
  CacheService.getScriptCache().put(key, String(count), PIN_LOCK_SEC);
  if (count >= MAX_PIN_FAILS) {
    logAudit(normalizeId(id), scope, 'PIN_LOCKOUT', scope, normalizeId(id), { attempts: count }, 'LOCKED');
  }
}

function clearPinFailures(scope, id) {
  const key = rateLimitKey(scope, id);
  CacheService.getScriptCache().remove(key);
  PropertiesService.getScriptProperties().deleteProperty(key);
}

function authenticateManager(params) {
  const managerId = normalizeId(params.managerId);
  const pin = String(params.pin || '').trim();
  if (!managerId || !pin) throw new Error('กรุณาระบุรหัสและ PIN');

  checkPinRateLimit('manager', managerId);

  const managers = sheetToObjects(SHEET_MANAGERS);
  const mgr = managers.find(m => normalizeId(m['รหัสพนักงาน']) === managerId);
  if (!mgr) {
    recordPinFailure('manager', managerId);
    throw new Error('รหัสผู้ดูแลหรือ PIN ไม่ถูกต้อง');
  }

  const status = String(mgr['ActiveStatus'] || 'Active').trim().toLowerCase();
  if (status === 'inactive') throw new Error('บัญชีนี้ถูกระงับการใช้งาน');

  const pinVerified = verifyRowPin(mgr, pin);
  if (pinVerified === null) {
    throw new Error('บัญชีผู้ดูแลนี้ยังไม่ได้ตั้งค่า PIN กรุณาติดต่อผู้ดูแลระบบ');
  }
  if (!pinVerified) {
    recordPinFailure('manager', managerId);
    throw new Error('รหัสผู้ดูแลหรือ PIN ไม่ถูกต้อง');
  }

  clearPinFailures('manager', managerId);

  const approverType = String(mgr['ApproverType'] || 'Manager').trim() || 'Manager';
  const info = {
    managerId: managerId,
    name: mgr['ชื่อ-นามสกุล'] || '',
    approverType: approverType,
    department: mgr['แผนก'] || ''
  };
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put(TOKEN_PREFIX + token, JSON.stringify(info), TOKEN_TTL_SEC);

  logAudit(managerId, approverType, 'MANAGER_LOGIN', 'Manager', managerId, { department: info.department }, 'SUCCESS');

  return {
    ManagerID: managerId,
    FullName: info.name,
    Department: info.department,
    ApproverType: approverType,
    Email: mgr['Email'] || '',
    Token: token
  };
}

function employeeLogin(params) {
  const employeeId = normalizeId(params.employeeId);
  const pin = String(params.pin || '').trim();
  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  if (!pin) throw new Error('กรุณาระบุรหัส PIN');

  checkPinRateLimit('employee', employeeId);

  const employees = sheetToObjects(SHEET_EMPLOYEE);
  const emp = employees.find(e => normalizeId(e['รหัสพนักงาน']) === employeeId);
  if (!emp) {
    recordPinFailure('employee', employeeId);
    throw new Error('รหัสพนักงานหรือ PIN ไม่ถูกต้อง');
  }

  const status = String(emp['ActiveStatus'] || 'Active').trim().toLowerCase();
  if (status === 'inactive') throw new Error('บัญชีพนักงานนี้ถูกระงับการใช้งาน');

  const pinVerified = verifyRowPin(emp, pin);
  if (pinVerified === null) {
    throw new Error('บัญชีพนักงานนี้ยังไม่ได้ตั้งค่า PIN กรุณาติดต่อ HR เพื่อตั้งรหัส PIN');
  }
  if (!pinVerified) {
    recordPinFailure('employee', employeeId);
    throw new Error('รหัสพนักงานหรือ PIN ไม่ถูกต้อง');
  }

  clearPinFailures('employee', employeeId);

  const token = Utilities.getUuid();
  CacheService.getScriptCache().put(EMP_TOKEN_PREFIX + token, employeeId, TOKEN_TTL_SEC);

  const profile = buildEmployeeProfile(emp, employeeId);
  profile.Token = token;
  return profile;
}

function setEmployeePin(params, manager) {
  const employeeId = normalizeId(params.employeeId);
  const newPin = String(params.pin || '').trim();
  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  if (!/^\d{4,8}$/.test(newPin)) throw new Error('รหัส PIN ต้องเป็นตัวเลข 4–8 หลัก');

  return withLock(() => {
    const rowIdx = findRowIndexById(SHEET_EMPLOYEE, 'รหัสพนักงาน', employeeId);
    if (rowIdx === -1) throw new Error('ไม่พบรหัสพนักงานนี้ในระบบ');

    const sheet = getSheet(SHEET_EMPLOYEE);
    const saltCol = ensureColumnExists(SHEET_EMPLOYEE, 'PINSalt');
    const hashCol = ensureColumnExists(SHEET_EMPLOYEE, 'PINHash');
    const legacyCol = getColumnIndex(SHEET_EMPLOYEE, 'PIN');

    const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
    const hash = hashPin(newPin, salt);
    sheet.getRange(rowIdx, saltCol).setValue(salt);
    sheet.getRange(rowIdx, hashCol).setValue(hash);
    if (legacyCol !== -1) sheet.getRange(rowIdx, legacyCol).setValue('');

    clearPinFailures('employee', employeeId);
    logAudit(manager.managerId, manager.approverType, 'SET_EMPLOYEE_PIN', 'Employee', employeeId, {}, 'SUCCESS');
    return { EmployeeID: employeeId, message: 'อัปเดต PIN พนักงานสำเร็จ!' };
  });
}

function logoutManager(params) {
  const token = String(params.token || '').trim();
  if (token) CacheService.getScriptCache().removeAll([TOKEN_PREFIX + token, EMP_TOKEN_PREFIX + token]);
  return { message: 'ออกจากระบบแล้ว' };
}

// ---------- Sheet & Sanitization Helpers ----------

function safeText(v) {
  const s = String(v === null || v === undefined ? '' : v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function idCell(id) {
  return /^0\d+$/.test(id) ? "'" + id : id;
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  const gotLock = lock.tryLock(LOCK_TIMEOUT_MS);
  if (!gotLock) {
    throw new Error('ระบบกำลังประมวลผลรายการอื่นอยู่ กรุณาลองใหม่อีกครั้ง');
  }
  try {
    const result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

function formatHeaderRowSafe(sheet, colCount) {
  try {
    if (sheet.setFrozenRows) sheet.setFrozenRows(1);
    const headerRange = sheet.getRange(1, 1, 1, colCount);
    if (headerRange.setFontWeight) headerRange.setFontWeight('bold');
    if (headerRange.setBackground) headerRange.setBackground('#E0F2FE');
  } catch (e) { /* ignore styling errors in minimal environments */ }
}

function applyTextFormatToColumn(sheet, colIndex) {
  try {
    const maxRows = Math.max(2, sheet.getMaxRows ? sheet.getMaxRows() : 100);
    const colRange = sheet.getRange(2, colIndex, maxRows - 1, 1);
    if (colRange.setNumberFormat) colRange.setNumberFormat('@');
  } catch (e) { /* ignore formatting errors */ }
}

function applyTextFormatToColumns(sheet, headers) {
  headers.forEach((h, idx) => {
    if (TEXT_FORMAT_HEADERS[h]) applyTextFormatToColumn(sheet, idx + 1);
  });
}

function ensureSheetSchema(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(name);
  const schema = SHEET_SCHEMAS[name];
  let created = false;
  let addedCols = [];

  if (!sheet) {
    if (!schema) throw new Error('ไม่พบชีต: ' + name);
    sheet = ss.insertSheet(name);
    created = true;
  }

  if (schema && schema.length) {
    const lastCol = sheet.getLastColumn();
    const existing = lastCol > 0
      ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim())
      : [];
    const isEmptyHeader = existing.length === 0 || existing.every(h => !h);

    if (isEmptyHeader) {
      sheet.getRange(1, 1, 1, schema.length).setValues([schema]);
      formatHeaderRowSafe(sheet, schema.length);
      applyTextFormatToColumns(sheet, schema);
      addedCols = schema.slice();
    } else {
      let nextCol = existing.length + 1;
      schema.forEach(colName => {
        if (existing.indexOf(colName) === -1) {
          sheet.getRange(1, nextCol).setValue(colName);
          if (TEXT_FORMAT_HEADERS[colName]) {
            applyTextFormatToColumn(sheet, nextCol);
          }
          existing.push(colName);
          addedCols.push(colName);
          nextCol++;
        }
      });
      if (addedCols.length) formatHeaderRowSafe(sheet, existing.length);
    }

    if (name === SHEET_CATEGORIES && sheet.getLastRow() < 2) {
      const catHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
      const rows = DEFAULT_CATEGORIES.map(c => catHeaders.map(h => h in c ? c[h] : ''));
      sheet.getRange(2, 1, rows.length, catHeaders.length).setValues(rows);
    }
  }

  _ensuredSheets[name] = true;
  return { sheet: sheet, created: created, addedCols: addedCols };
}

function getSheet(name) {
  if (!_ensuredSheets[name]) {
    return ensureSheetSchema(name).sheet;
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(name);
  if (!sheet) return ensureSheetSchema(name).sheet;
  return sheet;
}

function getHeaders(sheetName) {
  const sheet = getSheet(sheetName);
  const lastCol = sheet.getLastColumn();
  if (lastCol < 1) return [];
  return sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim());
}

function sheetToObjects(sheetName) {
  const sheet = getSheet(sheetName);
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(h => String(h).trim());
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (row.every(c => c === '' || c === null || c === undefined)) continue;
    const obj = { __row: i + 1 };
    headers.forEach((h, idx) => {
      if (h) obj[h] = row[idx] !== undefined ? row[idx] : '';
    });
    rows.push(obj);
  }
  return rows;
}

function findRowIndexByValue(sheetName, headerName, value) {
  const sheet = getSheet(sheetName);
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map(h => String(h).trim());
  const col = headers.indexOf(headerName);
  if (col === -1) throw new Error('ไม่พบคอลัมน์ ' + headerName + ' ในชีต ' + sheetName);

  for (let i = 1; i < values.length; i++) {
    if (String(values[i][col]).trim() === String(value).trim()) {
      return i + 1;
    }
  }
  return -1;
}

function findRowIndexById(sheetName, headerName, idValue) {
  const target = normalizeId(idValue);
  const sheet = getSheet(sheetName);
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map(h => String(h).trim());
  const col = headers.indexOf(headerName);
  if (col === -1) throw new Error('ไม่พบคอลัมน์ ' + headerName + ' ในชีต ' + sheetName);

  for (let i = 1; i < values.length; i++) {
    if (normalizeId(values[i][col]) === target) {
      return i + 1;
    }
  }
  return -1;
}

function getColumnIndex(sheetName, headerName) {
  const idx = getHeaders(sheetName).indexOf(headerName);
  return idx === -1 ? -1 : idx + 1;
}

function getColumnIndexRequired(sheetName, headerName) {
  const idx = getColumnIndex(sheetName, headerName);
  if (idx === -1) throw new Error('ไม่พบคอลัมน์ ' + headerName + ' ในชีต ' + sheetName);
  return idx;
}

function ensureColumnExists(sheetName, headerName) {
  const sheet = getSheet(sheetName);
  const headers = getHeaders(sheetName);
  const idx = headers.indexOf(headerName);
  if (idx !== -1) return idx + 1;
  const newCol = sheet.getLastColumn() + 1;
  sheet.getRange(1, newCol).setValue(headerName);
  return newCol;
}

function normalizeId(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(Math.trunc(v));
  return String(v).trim().replace(/^'/, '');
}

function parseDateSafe(value) {
  if (!value) return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  const s = String(value).trim();
  const ddmmyyyy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (ddmmyyyy) {
    const day = Number(ddmmyyyy[1]);
    const month = Number(ddmmyyyy[2]) - 1;
    const year = Number(ddmmyyyy[3]);
    const hour = Number(ddmmyyyy[4] || 0);
    const min = Number(ddmmyyyy[5] || 0);
    const sec = Number(ddmmyyyy[6] || 0);
    const d = new Date(year, month, day, hour, min, sec);
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function dateMs(value) {
  const d = parseDateSafe(value);
  return d ? d.getTime() : 0;
}

function formatDate(value) {
  if (!value) return '';
  const date = parseDateSafe(value);
  if (!date) return String(value);
  try {
    return Utilities.formatDate(date, TZ, 'dd/MM/yyyy HH:mm');
  } catch (e) {
    return date.toString();
  }
}

function dayKeyBangkok(value) {
  const d = parseDateSafe(value);
  if (!d) return '';
  return Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
}

function getLevel(stamps) {
  let current = LEVELS[0];
  for (let i = 0; i < LEVELS.length; i++) {
    if (stamps >= LEVELS[i].min) current = LEVELS[i];
  }
  return current;
}

function isSystemRow(d) {
  return String(d['ผู้ให้แสตมป์'] || '').indexOf('System') === 0;
}

// ---------- Audit Log ----------

function ensureAuditSheet() {
  return getSheet(SHEET_AUDIT_LOG);
}

function logAudit(actorId, actorRole, action, targetType, targetId, details, status) {
  try {
    const sheet = ensureAuditSheet();
    sheet.appendRow([
      'LOG' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      new Date(),
      safeText(actorId || ''),
      safeText(actorRole || ''),
      safeText(action || ''),
      safeText(targetType || ''),
      safeText(targetId || ''),
      safeText(JSON.stringify(details || {})),
      safeText(status || 'SUCCESS')
    ]);
  } catch (e) {
    console.warn('AuditLog write skipped:', e);
  }
}

// ---------- Categories & Activities ----------

function ensureCategoriesSheet() {
  return getSheet(SHEET_CATEGORIES);
}

function readCategories(includeInactive) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_CATEGORIES);
  let list = [];
  if (!sheet) {
    list = DEFAULT_CATEGORIES.slice();
  } else {
    list = sheetToObjects(SHEET_CATEGORIES).map(c => ({
      CategoryID: String(c['CategoryID'] || '').trim().toUpperCase(),
      CategoryName: String(c['CategoryName'] || '').trim(),
      ColorName: String(c['ColorName'] || '').trim(),
      ColorHex: String(c['ColorHex'] || '#1C6FB0').trim(),
      BadgeBgHex: String(c['BadgeBgHex'] || '#E0F2FE').trim(),
      IconClass: String(c['IconClass'] || 'fa-stamp').trim(),
      StampImage: String(c['StampImage'] || 'stamp.png').trim(),
      Description: String(c['Description'] || '').trim(),
      SortOrder: Number(c['SortOrder']) || 99,
      Status: String(c['Status'] || 'Active').trim()
    })).filter(c => c.CategoryID);
    if (!list.length) list = DEFAULT_CATEGORIES.slice();
  }
  list.sort((a, b) => (a.SortOrder || 99) - (b.SortOrder || 99));
  return includeInactive ? list : list.filter(c => c.Status.toLowerCase() === 'active');
}

function getCategories() {
  return readCategories(false);
}

function getCategoryMap() {
  const map = {};
  readCategories(true).forEach(c => { map[c.CategoryID] = c; });
  return map;
}

function inferLegacyCategoryId(activityName) {
  const text = String(activityName || '').trim();
  if (/5\s*ส|5s|big\s*clean|สะอาด|ระเบียบ/i.test(text)) return '5S';
  if (/kaizen|ไคเซ็น|ปรับปรุง|นวัตกรรม|ไอเดีย/i.test(text)) return 'KAIZEN';
  if (/สวัสดิการ|welfare|สุขภาพ|ของขวัญ|วันเกิด|กีฬา|เลี้ยง|ท่องเที่ยว/i.test(text)) return 'WELFARE';
  if (/safety|ปลอดภัย|นิรภัย|ซ้อมหนีไฟ|จป|อุบัติเหตุ|ppe/i.test(text)) return 'SAFETY';
  if (/\bhr\b|อบรม|ปฐมนิเทศ|training|ประเมิน|townhall|พัฒนา/i.test(text)) return 'HR';
  return FALLBACK_CATEGORY.CategoryID;
}

function resolveRowCategory(d, catMap) {
  const rawId = String(d['CategoryID'] || '').trim().toUpperCase();
  if (rawId && catMap[rawId]) {
    const c = catMap[rawId];
    return {
      CategoryID: c.CategoryID,
      CategoryName: String(d['CategoryName'] || '').trim() || c.CategoryName,
      StampImage: String(d['StampImage'] || '').trim() || c.StampImage,
      ColorHex: c.ColorHex,
      BadgeBgHex: c.BadgeBgHex,
      IconClass: c.IconClass,
      CategoryInferred: false
    };
  }
  if (rawId) {
    return {
      CategoryID: rawId,
      CategoryName: String(d['CategoryName'] || rawId).trim(),
      StampImage: String(d['StampImage'] || FALLBACK_CATEGORY.StampImage).trim(),
      ColorHex: FALLBACK_CATEGORY.ColorHex,
      BadgeBgHex: FALLBACK_CATEGORY.BadgeBgHex,
      IconClass: FALLBACK_CATEGORY.IconClass,
      CategoryInferred: false
    };
  }
  if (isSystemRow(d)) {
    return {
      CategoryID: 'SYSTEM',
      CategoryName: 'ระบบ',
      StampImage: FALLBACK_CATEGORY.StampImage,
      ColorHex: '#64748B',
      BadgeBgHex: '#F1F5F9',
      IconClass: 'fa-gear',
      CategoryInferred: false
    };
  }
  const inferredId = inferLegacyCategoryId(d['กิจกรรม']);
  const cat = catMap[inferredId] || FALLBACK_CATEGORY;
  return {
    CategoryID: cat.CategoryID,
    CategoryName: cat.CategoryName,
    StampImage: cat.StampImage,
    ColorHex: cat.ColorHex,
    BadgeBgHex: cat.BadgeBgHex,
    IconClass: cat.IconClass,
    CategoryInferred: true
  };
}

function saveCategory(params, manager) {
  const categoryId = String(params.categoryId || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const categoryName = String(params.categoryName || '').trim();
  const colorName = String(params.colorName || '').trim();
  const colorHex = String(params.colorHex || '#1C6FB0').trim();
  const badgeBgHex = String(params.badgeBgHex || '#E0F2FE').trim();
  const iconClass = String(params.iconClass || 'fa-stamp').trim();
  const stampImage = String(params.stampImage || 'stamp.png').trim();
  const description = String(params.description || '').trim();
  const sortOrder = Number(params.sortOrder) || 99;
  const status = String(params.status || 'Active').trim();

  if (!categoryId || !categoryName) throw new Error('กรุณาระบุรหัสหมวดหมู่และชื่อหมวดหมู่');
  if (!/^#[0-9a-fA-F]{6}$/.test(colorHex) || !/^#[0-9a-fA-F]{6}$/.test(badgeBgHex)) {
    throw new Error('รหัสสีต้องเป็น Hex เช่น #16A34A');
  }
  if (['Active', 'Inactive'].indexOf(status) === -1) throw new Error('สถานะหมวดหมู่ไม่ถูกต้อง');

  return withLock(() => {
    const sheet = ensureCategoriesSheet();
    const headers = getHeaders(SHEET_CATEGORIES);
    const rowIdx = findRowIndexByValue(SHEET_CATEGORIES, 'CategoryID', categoryId);
    const dataMap = {
      CategoryID: categoryId,
      CategoryName: safeText(categoryName),
      ColorName: safeText(colorName),
      ColorHex: colorHex,
      BadgeBgHex: badgeBgHex,
      IconClass: safeText(iconClass),
      StampImage: safeText(stampImage),
      Description: safeText(description),
      SortOrder: sortOrder,
      Status: status
    };
    if (rowIdx === -1) {
      sheet.appendRow(headers.map(h => h in dataMap ? dataMap[h] : ''));
    } else {
      headers.forEach((h, idx) => {
        if (h in dataMap) sheet.getRange(rowIdx, idx + 1).setValue(dataMap[h]);
      });
    }
    logAudit(manager.managerId, manager.approverType, 'SAVE_CATEGORY', 'Category', categoryId, { categoryName, status }, 'SUCCESS');
    return { CategoryID: categoryId, message: 'บันทึกหมวดหมู่สำเร็จ!' };
  });
}

function ensureActivitiesSheet() {
  return getSheet(SHEET_ACTIVITIES);
}

function getActivities() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName(SHEET_ACTIVITIES)) return [];
  const catMap = getCategoryMap();
  return sheetToObjects(SHEET_ACTIVITIES)
    .map(a => {
      const catId = String(a['CategoryID'] || '').trim().toUpperCase();
      const cat = catMap[catId] || FALLBACK_CATEGORY;
      return {
        ActivityID: String(a['ActivityID'] || '').trim(),
        ActivityName: String(a['ActivityName'] || '').trim(),
        CategoryID: catId || FALLBACK_CATEGORY.CategoryID,
        CategoryName: cat.CategoryName,
        StampImage: cat.StampImage,
        DefaultStamps: Math.max(1, Number(a['DefaultStamps']) || 1),
        Description: String(a['Description'] || '').trim(),
        Status: String(a['Status'] || 'Active').trim()
      };
    })
    .filter(a => a.ActivityID && a.ActivityName && a.Status.toLowerCase() === 'active');
}

function saveActivity(params, manager) {
  const activityName = String(params.activityName || '').trim();
  const categoryId = String(params.categoryId || '').trim().toUpperCase();
  const defaultStamps = Number(params.defaultStamps || 1);
  const description = String(params.description || '').trim();
  const status = String(params.status || 'Active').trim();
  let activityId = String(params.activityId || '').trim();

  if (!activityName) throw new Error('กรุณาระบุชื่อกิจกรรม');
  const catMap = getCategoryMap();
  if (!catMap[categoryId] || catMap[categoryId].Status.toLowerCase() !== 'active') {
    throw new Error('ไม่พบหมวดหมู่ที่เลือกหรือหมวดหมู่ถูกปิดใช้งาน');
  }
  if (!Number.isInteger(defaultStamps) || defaultStamps < 1 || defaultStamps > MAX_STAMP_PER_GRANT) {
    throw new Error('จำนวนแสตมป์เริ่มต้นไม่ถูกต้อง');
  }
  if (['Active', 'Inactive'].indexOf(status) === -1) throw new Error('สถานะไม่ถูกต้อง');

  return withLock(() => {
    const sheet = ensureActivitiesSheet();
    const headers = getHeaders(SHEET_ACTIVITIES);
    if (!activityId) activityId = 'ACT' + Date.now();
    const rowIdx = findRowIndexByValue(SHEET_ACTIVITIES, 'ActivityID', activityId);
    const values = {
      ActivityID: activityId,
      ActivityName: safeText(activityName),
      CategoryID: categoryId,
      DefaultStamps: defaultStamps,
      Description: safeText(description),
      Status: status,
      CreatedBy: manager.name,
      CreatedAt: new Date()
    };
    if (rowIdx === -1) {
      sheet.appendRow(headers.map(h => h in values ? values[h] : ''));
    } else {
      headers.forEach((h, idx) => {
        if (h !== 'CreatedBy' && h !== 'CreatedAt' && h in values) {
          sheet.getRange(rowIdx, idx + 1).setValue(values[h]);
        }
      });
    }
    logAudit(manager.managerId, manager.approverType, 'SAVE_ACTIVITY', 'Activity', activityId, { activityName, categoryId, status }, 'SUCCESS');
    return { ActivityID: activityId, message: 'บันทึกกิจกรรมสำเร็จ!' };
  });
}

// ---------- Employee Queries & Balances ----------

function getStampTotalsMap() {
  const data = readData();
  const totals = {};
  data.forEach(d => {
    const id = normalizeId(d['รหัสพนักงาน']);
    const amount = Number(d['จำนวนแสตมป์']) || 0;
    totals[id] = (totals[id] || 0) + amount;
  });
  return totals;
}

function computeTotalStamps(employeeId) {
  return getStampTotalsMap()[normalizeId(employeeId)] || 0;
}

function buildEmployeeProfile(emp, employeeId, totalOverride) {
  const totalStamps = totalOverride !== undefined ? totalOverride : computeTotalStamps(employeeId);
  const level = getLevel(totalStamps);
  return {
    EmployeeID: employeeId,
    FullName: emp['ชื่อ-นามสกุล'] || '',
    Department: emp['แผนก'] || '',
    Position: emp['ตำแหน่ง'] || '',
    Plant: emp['Plant'] || '',
    TotalStamps: totalStamps,
    Level: level.name,
    LevelTH: level.th
  };
}

function getEmployee(params) {
  const employeeId = normalizeId(params.employeeId);
  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  requireEmployeeOrManager(params, employeeId);

  const employees = sheetToObjects(SHEET_EMPLOYEE);
  const emp = employees.find(e => normalizeId(e['รหัสพนักงาน']) === employeeId);
  if (!emp) throw new Error('ไม่พบรหัสพนักงานนี้ในระบบ');

  return buildEmployeeProfile(emp, employeeId);
}

function searchEmployees(params) {
  const query = String(params.query || '').trim();
  const employees = sheetToObjects(SHEET_EMPLOYEE);

  let filtered = employees;
  if (query) {
    const q = query.toLowerCase();
    filtered = employees.filter(e => {
      const id = normalizeId(e['รหัสพนักงาน']).toLowerCase();
      const name = String(e['ชื่อ-นามสกุล'] || '').toLowerCase();
      const dept = String(e['แผนก'] || '').toLowerCase();
      return id.indexOf(q) !== -1 || name.indexOf(q) !== -1 || dept.indexOf(q) !== -1;
    });
  }

  const totalsMap = getStampTotalsMap();
  return filtered.slice(0, 100).map(e => {
    const id = normalizeId(e['รหัสพนักงาน']);
    const statusRaw = String(e['ActiveStatus'] || 'Active').trim();
    const status = statusRaw.toLowerCase() === 'inactive' ? 'Inactive' : 'Active';
    const hasHash = !!(String(e['PINHash'] || '').trim() && String(e['PINSalt'] || '').trim());
    const hasLegacy = !!String(e['PIN'] || '').trim();
    return {
      EmployeeID: id,
      FullName: e['ชื่อ-นามสกุล'] || '',
      Department: e['แผนก'] || '',
      Position: e['ตำแหน่ง'] || '',
      Plant: e['Plant'] || '',
      Prefix: e['คำนำหน้า'] || '',
      FirstName: e['ชื่อ'] || '',
      LastName: e['นามสกุล'] || '',
      ActiveStatus: status,
      HasPin: hasHash || hasLegacy,
      TotalStamps: totalsMap[id] || 0
    };
  });
}

function buildCategorySummary(earnedEntries, categories) {
  const byCat = {};
  categories.forEach(c => {
    byCat[c.CategoryID] = {
      CategoryID: c.CategoryID,
      CategoryName: c.CategoryName,
      ColorHex: c.ColorHex,
      BadgeBgHex: c.BadgeBgHex,
      IconClass: c.IconClass,
      StampImage: c.StampImage,
      stamps: 0,
      activities: 0
    };
  });
  earnedEntries.forEach(d => {
    const cid = d.CategoryID || FALLBACK_CATEGORY.CategoryID;
    if (!byCat[cid]) {
      byCat[cid] = {
        CategoryID: cid,
        CategoryName: d.CategoryName || FALLBACK_CATEGORY.CategoryName,
        ColorHex: d.ColorHex || FALLBACK_CATEGORY.ColorHex,
        BadgeBgHex: d.BadgeBgHex || FALLBACK_CATEGORY.BadgeBgHex,
        IconClass: d.IconClass || FALLBACK_CATEGORY.IconClass,
        StampImage: d.StampImage || FALLBACK_CATEGORY.StampImage,
        stamps: 0,
        activities: 0
      };
    }
    byCat[cid].stamps += Number(d.StampAmount) || 0;
    byCat[cid].activities += 1;
  });
  return Object.keys(byCat).map(k => byCat[k]).filter(c => c.CategoryID !== FALLBACK_CATEGORY.CategoryID || c.stamps > 0);
}

function mapStampHistoryRows(employeeId, allData, catMap) {
  return allData
    .filter(d => normalizeId(d['รหัสพนักงาน']) === employeeId)
    .sort((a, b) => dateMs(b['Timestamp']) - dateMs(a['Timestamp']))
    .map(d => {
      const cat = resolveRowCategory(d, catMap);
      return {
        ActivityID: String(d['ActivityID'] || '').trim(),
        ActivityName: d['กิจกรรม'] || '',
        CategoryID: cat.CategoryID,
        CategoryName: cat.CategoryName,
        StampImage: cat.StampImage,
        ColorHex: cat.ColorHex,
        BadgeBgHex: cat.BadgeBgHex,
        IconClass: cat.IconClass,
        CategoryInferred: cat.CategoryInferred,
        StampAmount: Number(d['จำนวนแสตมป์']) || 0,
        DateTime: formatDate(d['Timestamp']),
        GrantedBy: d['ผู้ให้แสตมป์'] || '',
        Remark: d['หมายเหตุ'] || ''
      };
    });
}

function getStampHistory(params) {
  const employeeId = normalizeId(params.employeeId);
  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  requireEmployeeOrManager(params, employeeId);

  const catMap = getCategoryMap();
  return mapStampHistoryRows(employeeId, readData(), catMap);
}

function getBootstrapEmployee(params) {
  const employeeId = normalizeId(params.employeeId);
  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  requireEmployeeOrManager(params, employeeId);

  const employees = sheetToObjects(SHEET_EMPLOYEE);
  const emp = employees.find(e => normalizeId(e['รหัสพนักงาน']) === employeeId);
  if (!emp) throw new Error('ไม่พบรหัสพนักงานนี้ในระบบ');

  const allData = readData();
  const empData = allData.filter(d => normalizeId(d['รหัสพนักงาน']) === employeeId);
  const totalStamps = empData.reduce((s, d) => s + (Number(d['จำนวนแสตมป์']) || 0), 0);

  const categories = getCategories();
  const catMap = {};
  categories.forEach(c => { catMap[c.CategoryID] = c; });
  readCategories(true).forEach(c => { if (!catMap[c.CategoryID]) catMap[c.CategoryID] = c; });

  const stampHistory = mapStampHistoryRows(employeeId, empData, catMap);
  const earnedHistory = stampHistory.filter(h => h.StampAmount > 0 && String(h.GrantedBy).indexOf('System') !== 0);
  const categorySummary = buildCategorySummary(earnedHistory, categories);

  const redemptions = getRedemptionHistory({ employeeId: employeeId, token: params.token });
  const totalRedeemed = redemptions.filter(r => String(r.ApprovalStatus).toLowerCase() === 'approved').length;

  return {
    employee: buildEmployeeProfile(emp, employeeId, totalStamps),
    categories: categories,
    categorySummary: categorySummary,
    stampHistory: stampHistory,
    rewards: getRewards(),
    redemptionHistory: redemptions,
    dashboard: {
      totalStamps: totalStamps,
      totalActivities: earnedHistory.length,
      totalRedeemed: totalRedeemed
    }
  };
}

// ---------- Granting Stamps (with Category, Idempotency & Duplicate Check) ----------

function resolveGrantCategory(params) {
  const categories = readCategories(false);
  const catMap = {};
  categories.forEach(c => { catMap[c.CategoryID] = c; });

  const categoryId = String(params.categoryId || '').trim().toUpperCase();
  if (!categoryId) throw new Error('กรุณาเลือกหมวดหมู่แสตมป์');
  const cat = catMap[categoryId];
  if (!cat) throw new Error('ไม่พบหมวดหมู่แสตมป์ที่เลือก หรือหมวดหมู่ถูกปิดใช้งาน');
  return cat;
}

function ensureDataCategoryColumns() {
  ensureColumnExists(SHEET_DATA, 'CategoryID');
  ensureColumnExists(SHEET_DATA, 'CategoryName');
  ensureColumnExists(SHEET_DATA, 'ActivityID');
  ensureColumnExists(SHEET_DATA, 'StampImage');
  ensureColumnExists(SHEET_DATA, 'RequestID');
}

function addStamp(params, manager) {
  return addStampBulk({
    employeeIds: [params.employeeId],
    categoryId: params.categoryId,
    activityId: params.activityId,
    activityName: params.activityName,
    stampAmount: params.stampAmount,
    remark: params.remark,
    requestId: params.requestId,
    allowDuplicate: params.allowDuplicate
  }, manager);
}

function addStampBulk(params, manager) {
  const ids = Array.from(new Set((params.employeeIds || []).map(normalizeId).filter(String)));
  const cat = resolveGrantCategory(params);
  const activityId = String(params.activityId || '').trim();
  const activityName = String(params.activityName || '').trim();
  const amount = Number(params.stampAmount);
  const remark = String(params.remark || '').trim();
  const requestId = String(params.requestId || '').trim();
  const allowDuplicate = !!params.allowDuplicate;

  if (!ids.length) throw new Error('กรุณาระบุรหัสพนักงาน');
  if (ids.length > 500) throw new Error('ให้ได้ไม่เกิน 500 คนต่อครั้ง');
  if (!activityName) throw new Error('กรุณาระบุชื่อกิจกรรม');
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_STAMP_PER_GRANT) {
    throw new Error('จำนวนแสตมป์ต้องเป็น 1 ถึง ' + MAX_STAMP_PER_GRANT);
  }

  return withLock(() => {
    const cache = CacheService.getScriptCache();
    if (requestId) {
      if (cache.get('req_' + requestId)) {
        throw new Error('รายการนี้ถูกบันทึกไปแล้ว (ป้องกันการส่งซ้ำ)');
      }
      const existingData = sheetToObjects(SHEET_DATA);
      if (existingData.some(d => String(d['RequestID'] || '').trim() === requestId)) {
        throw new Error('รายการนี้ถูกบันทึกไปแล้ว (RequestID ซ้ำ)');
      }
    }

    const byId = {};
    sheetToObjects(SHEET_EMPLOYEE).forEach(e => { byId[normalizeId(e['รหัสพนักงาน'])] = e; });
    const missing = ids.filter(id => !byId[id]);
    if (missing.length) throw new Error('ไม่พบรหัส: ' + missing.join(', ') + ' (ยังไม่ได้บันทึกให้ใคร)');

    if (!allowDuplicate) {
      const todayKey = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
      const existingToday = readData().filter(d =>
        (Number(d['จำนวนแสตมป์']) || 0) > 0 &&
        !isSystemRow(d) &&
        dayKeyBangkok(d['Timestamp']) === todayKey &&
        String(d['กิจกรรม'] || '').trim().toLowerCase() === activityName.toLowerCase() &&
        String(d['CategoryID'] || '').trim().toUpperCase() === cat.CategoryID
      );
      const dupSet = {};
      existingToday.forEach(d => { dupSet[normalizeId(d['รหัสพนักงาน'])] = true; });
      const dups = ids.filter(id => dupSet[id]);
      if (dups.length) {
        const err = new Error('พบการให้แสตมป์กิจกรรม "' + activityName + '" หมวด ' + cat.CategoryName + ' วันนี้แล้วสำหรับรหัส: ' + dups.slice(0, 10).join(', '));
        err.code = 'DUPLICATE_GRANT';
        throw err;
      }
    }

    ensureDataCategoryColumns();
    const headers = getHeaders(SHEET_DATA);
    const now = new Date();
    const finalReqId = requestId || Utilities.getUuid();

    const rows = ids.map(id => {
      const values = {
        'Timestamp': now,
        'รหัสพนักงาน': idCell(id),
        'ชื่อ-นามสกุล': byId[id]['ชื่อ-นามสกุล'] || '',
        'แผนก': byId[id]['แผนก'] || '',
        'กิจกรรม': safeText(activityName),
        'จำนวนแสตมป์': amount,
        'ผู้ให้แสตมป์': manager.name,
        'รหัสผู้ให้': idCell(manager.managerId),
        'หมายเหตุ': safeText(remark),
        'CategoryID': cat.CategoryID,
        'CategoryName': cat.CategoryName,
        'ActivityID': activityId,
        'StampImage': cat.StampImage,
        'RequestID': finalReqId
      };
      return headers.map(h => h in values ? values[h] : '');
    });

    const sheet = getSheet(SHEET_DATA);
    const start = sheet.getLastRow() + 1;
    const extra = start + rows.length - 1 - sheet.getMaxRows();
    if (extra > 0) sheet.insertRowsAfter(sheet.getMaxRows(), extra);
    sheet.getRange(start, 1, rows.length, headers.length).setValues(rows);

    cache.put('req_' + finalReqId, '1', 3600);
    logAudit(manager.managerId, manager.approverType, 'GRANT_STAMPS', 'Data', finalReqId, {
      categoryId: cat.CategoryID, activityName: activityName, amount: amount, employeeCount: rows.length
    }, 'SUCCESS');

    const res = { count: rows.length, categoryId: cat.CategoryID, requestId: finalReqId };
    if (rows.length === 1) res.newTotal = computeTotalStamps(ids[0]);
    return res;
  });
}

// ---------- Rewards ----------

function readRewards(includeCode) {
  return sheetToObjects(SHEET_REWARDS).map(r => {
    const o = {
      RewardID: String(r['RewardID'] || '').trim(),
      RewardName: r['ชื่อของรางวัล'] || '',
      Description: r['คำอธิบาย'] || r['Description'] || '',
      RequiredStamps: Number(r['แสตมป์ที่ใช้แลก']) || 0,
      RemainingQuantity: Number(r['จำนวนคงเหลือ']) || 0,
      Status: r['สถานะ'] || 'Active',
      RewardImage: r['รูปภาพ'] || '',
      StartDate: dayText(r['วันเริ่ม']),
      EndDate: dayText(r['วันหมดเขต']),
      Version: Number(r['Version']) || 1
    };
    if (includeCode) {
      o.RedemptionCode = String(r['รหัสของรางวัล'] || r['RedemptionCode'] || '');
    }
    return o;
  });
}

function getRewards() {
  return readRewards(false).filter(inPeriod);
}

function validateRewardParams(p) {
  [p.startDate, p.endDate].forEach(d => {
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('รูปแบบวันที่ไม่ถูกต้อง');
  });
  if (p.startDate && p.endDate && p.startDate > p.endDate) throw new Error('วันหมดเขตต้องไม่ก่อนวันเริ่ม');
  if (!p.rewardName) throw new Error('กรุณาระบุชื่อรางวัล');
  if (!(p.requiredStamps > 0) || Math.floor(p.requiredStamps) !== p.requiredStamps) {
    throw new Error('จำนวนแสตมป์ที่ใช้แลกต้องเป็นจำนวนเต็มที่มากกว่า 0');
  }
  if (!(p.remainingQuantity >= 0) || Math.floor(p.remainingQuantity) !== p.remainingQuantity) {
    throw new Error('จำนวนคงเหลือต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป');
  }
  if (['Active', 'Disabled'].indexOf(p.status) === -1) {
    throw new Error('สถานะรางวัลไม่ถูกต้อง');
  }
}

function readRewardParams(params) {
  return {
    rewardName: String(params.rewardName || '').trim(),
    requiredStamps: Number(params.requiredStamps),
    remainingQuantity: Number(params.remainingQuantity),
    status: params.status || 'Active',
    rewardImage: String(params.rewardImage || '').trim(),
    description: String(params.description || '').trim(),
    redemptionCode: String(params.redemptionCode || '').trim(),
    startDate: String(params.startDate || '').trim(),
    endDate: String(params.endDate || '').trim()
  };
}

function createReward(params, manager) {
  const p = readRewardParams(params);
  validateRewardParams(p);

  return withLock(() => {
    const sheet = getSheet(SHEET_REWARDS);
    ensureColumnExists(SHEET_REWARDS, 'คำอธิบาย');
    ensureColumnExists(SHEET_REWARDS, 'รหัสของรางวัล');
    ensureColumnExists(SHEET_REWARDS, 'วันเริ่ม');
    ensureColumnExists(SHEET_REWARDS, 'วันหมดเขต');
    ensureColumnExists(SHEET_REWARDS, 'Version');
    const headers = getHeaders(SHEET_REWARDS);
    const newId = 'R' + new Date().getTime();

    const row = headers.map(h => {
      switch (h) {
        case 'RewardID': return newId;
        case 'ชื่อของรางวัล': return safeText(p.rewardName);
        case 'แสตมป์ที่ใช้แลก': return p.requiredStamps;
        case 'จำนวนคงเหลือ': return p.remainingQuantity;
        case 'สถานะ': return p.status;
        case 'รูปภาพ': return safeText(p.rewardImage);
        case 'วันเริ่ม': return p.startDate ? "'" + p.startDate : '';
        case 'วันหมดเขต': return p.endDate ? "'" + p.endDate : '';
        case 'Description':
        case 'คำอธิบาย': return safeText(p.description);
        case 'RedemptionCode':
        case 'รหัสของรางวัล': return safeText(p.redemptionCode);
        case 'Version': return 1;
        default: return '';
      }
    });
    sheet.appendRow(row);
    logAudit(manager.managerId, manager.approverType, 'CREATE_REWARD', 'Reward', newId, { rewardName: p.rewardName }, 'SUCCESS');
    return { RewardID: newId, message: 'สร้างรางวัลสำเร็จ!' };
  });
}

function updateReward(params, manager) {
  const rewardId = String(params.rewardId || '').trim();
  if (!rewardId) throw new Error('กรุณาระบุรหัสรางวัล');
  const p = readRewardParams(params);
  validateRewardParams(p);

  return withLock(() => {
    const rowIdx = findRowIndexByValue(SHEET_REWARDS, 'RewardID', rewardId);
    if (rowIdx === -1) throw new Error('ไม่พบรางวัลนี้');

    const sheet = getSheet(SHEET_REWARDS);
    ensureColumnExists(SHEET_REWARDS, 'คำอธิบาย');
    ensureColumnExists(SHEET_REWARDS, 'รหัสของรางวัล');
    ensureColumnExists(SHEET_REWARDS, 'วันเริ่ม');
    ensureColumnExists(SHEET_REWARDS, 'วันหมดเขต');
    const versionCol = ensureColumnExists(SHEET_REWARDS, 'Version');
    const headers = getHeaders(SHEET_REWARDS);

    const qtyCol = getColumnIndexRequired(SHEET_REWARDS, 'จำนวนคงเหลือ');
    const currentSheetQty = Number(sheet.getRange(rowIdx, qtyCol).getValue()) || 0;
    const origQty = params.originalQuantity === '' || params.originalQuantity === undefined
      ? NaN
      : Number(params.originalQuantity);

    headers.forEach((h, idx) => {
      const col = idx + 1;
      let value;
      switch (h) {
        case 'ชื่อของรางวัล': value = safeText(p.rewardName); break;
        case 'แสตมป์ที่ใช้แลก': value = p.requiredStamps; break;
        case 'จำนวนคงเหลือ':
          if (!isNaN(origQty)) {
            if (p.remainingQuantity === origQty) return; // HR didn't edit quantity
            const delta = p.remainingQuantity - origQty;
            value = Math.max(0, currentSheetQty + delta);
          } else {
            value = p.remainingQuantity;
          }
          break;
        case 'สถานะ': value = p.status; break;
        case 'รูปภาพ': value = safeText(p.rewardImage); break;
        case 'วันเริ่ม': value = p.startDate ? "'" + p.startDate : ''; break;
        case 'วันหมดเขต': value = p.endDate ? "'" + p.endDate : ''; break;
        case 'Description':
        case 'คำอธิบาย': value = safeText(p.description); break;
        case 'RedemptionCode':
        case 'รหัสของรางวัล': value = safeText(p.redemptionCode); break;
        case 'Version': value = (Number(sheet.getRange(rowIdx, versionCol).getValue()) || 1) + 1; break;
        default: return;
      }
      sheet.getRange(rowIdx, col).setValue(value);
    });

    logAudit(manager.managerId, manager.approverType, 'UPDATE_REWARD', 'Reward', rewardId, { rewardName: p.rewardName }, 'SUCCESS');
    return { RewardID: rewardId, message: 'อัปเดตรางวัลสำเร็จ!' };
  });
}

function disableReward(params, manager) {
  const rewardId = String(params.rewardId || '').trim();
  if (!rewardId) throw new Error('กรุณาระบุรหัสรางวัล');

  return withLock(() => {
    const rowIdx = findRowIndexByValue(SHEET_REWARDS, 'RewardID', rewardId);
    if (rowIdx === -1) throw new Error('ไม่พบรางวัลนี้');

    const sheet = getSheet(SHEET_REWARDS);
    const col = getColumnIndexRequired(SHEET_REWARDS, 'สถานะ');
    const current = String(sheet.getRange(rowIdx, col).getValue() || 'Active');
    const newStatus = current === 'Active' ? 'Disabled' : 'Active';
    sheet.getRange(rowIdx, col).setValue(newStatus);

    logAudit(manager.managerId, manager.approverType, 'TOGGLE_REWARD', 'Reward', rewardId, { status: newStatus }, 'SUCCESS');
    return {
      RewardID: rewardId,
      status: newStatus,
      message: newStatus === 'Active' ? 'เปิดใช้งานรางวัลสำเร็จ!' : 'ปิดใช้งานรางวัลสำเร็จ!'
    };
  });
}

// ---------- Redemptions & Approval Workflow ----------

function redeemReward(params) {
  const employeeId = normalizeId(params.employeeId);
  const rewardId = String(params.rewardId || '').trim();

  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  if (!rewardId) throw new Error('กรุณาระบุรางวัลที่ต้องการแลก');
  if (!isOwner(params, employeeId)) throw authError();

  return withLock(() => {
    const employees = sheetToObjects(SHEET_EMPLOYEE);
    const empRow = employees.find(e => normalizeId(e['รหัสพนักงาน']) === employeeId);
    if (!empRow) throw new Error('ไม่พบรหัสพนักงานนี้ในระบบ');
    const emp = buildEmployeeProfile(empRow, employeeId);

    const reward = readRewards(false).find(r => r.RewardID === rewardId);
    if (!reward) throw new Error('ไม่พบรางวัลนี้');
    if (reward.Status !== 'Active') throw new Error('รางวัลนี้ปิดใช้งานแล้ว');
    if (!inPeriod(reward)) throw new Error('รางวัลนี้ยังไม่เริ่มหรือหมดเขตแล้ว');
    if (reward.RemainingQuantity <= 0) throw new Error('รางวัลนี้หมดแล้ว');
    if (emp.TotalStamps < reward.RequiredStamps) {
      throw new Error('แสตมป์สะสมไม่เพียงพอ (ต้องการ ' + reward.RequiredStamps + ' มี ' + emp.TotalStamps + ')');
    }

    const rewardRow = findRowIndexByValue(SHEET_REWARDS, 'RewardID', rewardId);
    if (rewardRow === -1) throw new Error('ไม่พบรางวัลในระบบ');

    const redemptionId = 'RD' + new Date().getTime() + '-' + Math.floor(Math.random() * 100);
    const rHeaders = getHeaders(SHEET_REDEMPTIONS);
    getSheet(SHEET_REDEMPTIONS).appendRow(rHeaders.map(h => {
      switch (h) {
        case 'RedemptionID': return redemptionId;
        case 'Timestamp': return new Date();
        case 'รหัสพนักงาน': return idCell(employeeId);
        case 'ชื่อพนักงาน': return emp.FullName;
        case 'RewardID': return rewardId;
        case 'ชื่อของรางวัล': return safeText(reward.RewardName);
        case 'แสตมป์ที่ใช้': return reward.RequiredStamps;
        case 'สถานะ': return 'Pending';
        case 'ผู้ดำเนินการ': return '';
        case 'หมายเหตุ': return '';
        default: return '';
      }
    }));

    ensureDataCategoryColumns();
    const dataHeaders = getHeaders(SHEET_DATA);
    getSheet(SHEET_DATA).appendRow(dataHeaders.map(h => {
      switch (h) {
        case 'Timestamp': return new Date();
        case 'รหัสพนักงาน': return idCell(employeeId);
        case 'ชื่อ-นามสกุล': return emp.FullName;
        case 'แผนก': return emp.Department;
        case 'กิจกรรม': return safeText('แลกรางวัล: ' + reward.RewardName);
        case 'จำนวนแสตมป์': return -reward.RequiredStamps;
        case 'ผู้ให้แสตมป์': return 'System (Redemption)';
        case 'รหัสผู้ให้': return '';
        case 'หมายเหตุ': return safeText('แลกรางวัล ' + reward.RewardName + ' (' + redemptionId + ')');
        case 'CategoryID': return 'SYSTEM';
        case 'CategoryName': return 'ระบบ';
        case 'StampImage': return FALLBACK_CATEGORY.StampImage;
        case 'RequestID': return redemptionId;
        default: return '';
      }
    }));

    const qtyCol = getColumnIndexRequired(SHEET_REWARDS, 'จำนวนคงเหลือ');
    getSheet(SHEET_REWARDS).getRange(rewardRow, qtyCol).setValue(reward.RemainingQuantity - 1);

    logAudit(employeeId, 'Employee', 'REDEEM_REWARD', 'Redemption', redemptionId, {
      rewardId: rewardId, rewardName: reward.RewardName, usedStamps: reward.RequiredStamps
    }, 'PENDING');

    return {
      RedemptionID: redemptionId,
      newTotal: emp.TotalStamps - reward.RequiredStamps,
      message: 'แลกรางวัลสำเร็จ! กรุณารอการอนุมัติ'
    };
  });
}

function mapRedemptionRow(r) {
  return {
    RedemptionID: String(r['RedemptionID'] || '').trim(),
    EmployeeID: normalizeId(r['รหัสพนักงาน']),
    EmployeeName: r['ชื่อพนักงาน'] || '',
    RewardID: String(r['RewardID'] || '').trim(),
    RewardName: r['ชื่อของรางวัล'] || '',
    UsedStamps: Number(r['แสตมป์ที่ใช้']) || 0,
    RedemptionDate: formatDate(r['Timestamp']),
    _tsMs: dateMs(r['Timestamp']),
    ApprovalStatus: String(r['สถานะ'] || 'Pending').trim(),
    ProcessedBy: r['ผู้ดำเนินการ'] || '',
    ProcessedAt: formatDate(r['ProcessedAt']),
    RejectReason: r['RejectReason'] || r['หมายเหตุ'] || ''
  };
}

function mapRedemptions() {
  return sheetToObjects(SHEET_REDEMPTIONS)
    .map(mapRedemptionRow)
    .sort((a, b) => b._tsMs - a._tsMs);
}

function getRedemptionHistory(params) {
  const employeeId = normalizeId(params.employeeId);
  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  requireEmployeeOrManager(params, employeeId);

  const rewardMap = {};
  readRewards(true).forEach(r => { rewardMap[r.RewardID] = r; });
  const owner = isOwner(params, employeeId);

  return mapRedemptions()
    .filter(r => r.EmployeeID === employeeId)
    .map(r => {
      const rw = rewardMap[r.RewardID] || {};
      const approved = r.ApprovalStatus.toLowerCase() === 'approved';
      return Object.assign({}, r, {
        RewardImage: rw.RewardImage || '',
        RedemptionCode: approved && owner ? (rw.RedemptionCode || '') : ''
      });
    });
}

function getAllRedemptions() {
  return mapRedemptions();
}

function approveRedemption(params, manager) {
  const redemptionId = String(params.redemptionId || '').trim();
  const status = String(params.status || '').trim();
  const reason = String(params.reason || '').trim();
  const approverName = manager.name;

  if (!redemptionId) throw new Error('กรุณาระบุรหัสคำขอ');
  if (['Approved', 'Rejected'].indexOf(status) === -1) {
    throw new Error('สถานะต้องเป็น Approved หรือ Rejected');
  }

  return withLock(() => {
    const redemption = sheetToObjects(SHEET_REDEMPTIONS)
      .find(r => String(r['RedemptionID']).trim() === redemptionId);
    if (!redemption) throw new Error('ไม่พบคำขอแลกรางวัลนี้');

    const currentStatus = String(redemption['สถานะ'] || 'Pending').trim();
    if (currentStatus.toLowerCase() !== 'pending') {
      throw new Error('คำขอนี้ถูกดำเนินการแล้ว (' + currentStatus + ')');
    }

    if (status === 'Rejected') {
      const employeeId = normalizeId(redemption['รหัสพนักงาน']);
      const usedStamps = Number(redemption['แสตมป์ที่ใช้']) || 0;
      const rewardId = String(redemption['RewardID'] || '').trim();

      let department = '';
      const emp = sheetToObjects(SHEET_EMPLOYEE)
        .find(e => normalizeId(e['รหัสพนักงาน']) === employeeId);
      if (emp) department = emp['แผนก'] || '';

      ensureDataCategoryColumns();
      const dataHeaders = getHeaders(SHEET_DATA);
      getSheet(SHEET_DATA).appendRow(dataHeaders.map(h => {
        switch (h) {
          case 'Timestamp': return new Date();
          case 'รหัสพนักงาน': return idCell(employeeId);
          case 'ชื่อ-นามสกุล': return redemption['ชื่อพนักงาน'] || '';
          case 'แผนก': return department;
          case 'กิจกรรม': return 'คืนแสตมป์: คำขอแลกรางวัลถูกปฏิเสธ';
          case 'จำนวนแสตมป์': return usedStamps;
          case 'ผู้ให้แสตมป์': return 'System (Refund)';
          case 'รหัสผู้ให้': return '';
          case 'หมายเหตุ': return safeText('ปฏิเสธโดย ' + approverName + (reason ? ' (' + reason + ')' : ''));
          case 'CategoryID': return 'SYSTEM';
          case 'CategoryName': return 'ระบบ';
          case 'StampImage': return FALLBACK_CATEGORY.StampImage;
          case 'RequestID': return 'REFUND_' + redemptionId;
          default: return '';
        }
      }));

      if (rewardId) {
        const rewardRowIdx = findRowIndexByValue(SHEET_REWARDS, 'RewardID', rewardId);
        if (rewardRowIdx !== -1) {
          const rewardSheet = getSheet(SHEET_REWARDS);
          const qtyCol = getColumnIndexRequired(SHEET_REWARDS, 'จำนวนคงเหลือ');
          const currentQty = Number(rewardSheet.getRange(rewardRowIdx, qtyCol).getValue()) || 0;
          rewardSheet.getRange(rewardRowIdx, qtyCol).setValue(currentQty + 1);
        }
      }
    }

    const sheet = getSheet(SHEET_REDEMPTIONS);
    const statusCol = getColumnIndexRequired(SHEET_REDEMPTIONS, 'สถานะ');
    sheet.getRange(redemption.__row, statusCol).setValue(status);
    const approverCol = getColumnIndex(SHEET_REDEMPTIONS, 'ผู้ดำเนินการ');
    if (approverCol !== -1) sheet.getRange(redemption.__row, approverCol).setValue(approverName);
    const processedAtCol = ensureColumnExists(SHEET_REDEMPTIONS, 'ProcessedAt');
    sheet.getRange(redemption.__row, processedAtCol).setValue(new Date());
    if (reason) {
      const rejectReasonCol = ensureColumnExists(SHEET_REDEMPTIONS, 'RejectReason');
      sheet.getRange(redemption.__row, rejectReasonCol).setValue(safeText(reason));
    }

    logAudit(manager.managerId, manager.approverType, 'APPROVE_REDEMPTION', 'Redemption', redemptionId, { status, reason }, 'SUCCESS');

    return {
      RedemptionID: redemptionId,
      status: status,
      message: status === 'Approved' ? 'อนุมัติการแลกรางวัลสำเร็จ!' : 'ปฏิเสธการแลกรางวัลสำเร็จ!'
    };
  });
}

// ---------- Dashboards ----------

function getEmployeeDashboard(params) {
  const employeeId = normalizeId(params.employeeId);
  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  requireEmployeeOrManager(params, employeeId);

  const data = readData().filter(d => normalizeId(d['รหัสพนักงาน']) === employeeId);
  const totalStamps = data.reduce((sum, d) => sum + (Number(d['จำนวนแสตมป์']) || 0), 0);
  const earnedRows = data.filter(d => (Number(d['จำนวนแสตมป์']) || 0) > 0 && !isSystemRow(d));
  const totalActivities = earnedRows.length;

  const totalRedeemed = mapRedemptions()
    .filter(r => r.EmployeeID === employeeId && r.ApprovalStatus.toLowerCase() === 'approved').length;

  const categories = getCategories();
  const catMap = {};
  categories.forEach(c => { catMap[c.CategoryID] = c; });
  const mappedEarned = earnedRows.map(d => {
    const c = resolveRowCategory(d, catMap);
    return {
      CategoryID: c.CategoryID,
      CategoryName: c.CategoryName,
      StampImage: c.StampImage,
      ColorHex: c.ColorHex,
      BadgeBgHex: c.BadgeBgHex,
      IconClass: c.IconClass,
      StampAmount: Number(d['จำนวนแสตมป์']) || 0
    };
  });

  return {
    totalStamps: totalStamps,
    totalActivities: totalActivities,
    totalRedeemed: totalRedeemed,
    categorySummary: buildCategorySummary(mappedEarned, categories)
  };
}

function getHrDashboard() {
  const employees = sheetToObjects(SHEET_EMPLOYEE);
  const data = readData();
  const redemptions = mapRedemptions();
  const categories = getCategories();
  const catMap = {};
  readCategories(true).forEach(c => { catMap[c.CategoryID] = c; });

  const earnedRows = data.filter(d => (Number(d['จำนวนแสตมป์']) || 0) > 0 && !isSystemRow(d));
  const totalEmployees = employees.length;
  const totalStampsIssued = earnedRows.reduce((s, d) => s + (Number(d['จำนวนแสตมป์']) || 0), 0);
  const totalRedemptions = redemptions.length;
  const pendingRedemptions = redemptions.filter(r => r.ApprovalStatus.toLowerCase() === 'pending').length;

  const stampsByEmployee = {};
  const mappedForCat = [];
  const monthlyMap = {};

  earnedRows.forEach(d => {
    const id = normalizeId(d['รหัสพนักงาน']);
    const amt = Number(d['จำนวนแสตมป์']) || 0;
    stampsByEmployee[id] = (stampsByEmployee[id] || 0) + amt;

    const c = resolveRowCategory(d, catMap);
    mappedForCat.push({
      CategoryID: c.CategoryID,
      CategoryName: c.CategoryName,
      StampImage: c.StampImage,
      ColorHex: c.ColorHex,
      BadgeBgHex: c.BadgeBgHex,
      IconClass: c.IconClass,
      StampAmount: amt
    });

    const date = parseDateSafe(d['Timestamp']);
    if (date) {
      const key = Utilities.formatDate(date, TZ, 'yyyy-MM');
      if (!monthlyMap[key]) monthlyMap[key] = { stamps: 0, activities: 0 };
      monthlyMap[key].stamps += amt;
      monthlyMap[key].activities += 1;
    }
  });

  const empNameById = {};
  employees.forEach(e => { empNameById[normalizeId(e['รหัสพนักงาน'])] = e['ชื่อ-นามสกุล'] || ''; });

  const topEmployees = Object.keys(stampsByEmployee)
    .map(id => ({ employeeId: id, name: empNameById[id] || id, stamps: stampsByEmployee[id] }))
    .sort((a, b) => b.stamps - a.stamps)
    .slice(0, 5);

  const countByReward = {};
  redemptions.filter(r => r.ApprovalStatus.toLowerCase() !== 'rejected').forEach(r => {
    countByReward[r.RewardName] = (countByReward[r.RewardName] || 0) + 1;
  });
  const topRewards = Object.keys(countByReward)
    .map(name => ({ name: name, count: countByReward[name] }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const monthlySummary = Object.keys(monthlyMap).sort().reverse().slice(0, 12)
    .map(key => ({ month: key, stamps: monthlyMap[key].stamps, activities: monthlyMap[key].activities }));

  return {
    totalEmployees: totalEmployees,
    totalStampsIssued: totalStampsIssued,
    totalRedemptions: totalRedemptions,
    pendingRedemptions: pendingRedemptions,
    topEmployees: topEmployees,
    topRewards: topRewards,
    monthlySummary: monthlySummary,
    categorySummary: buildCategorySummary(mappedForCat, categories)
  };
}

// ---------- Grants & Employees Management ----------

function readData() {
  return sheetToObjects(SHEET_DATA).filter(d => !d['ยกเลิกโดย']);
}

function getEmployeeList() {
  return sheetToObjects(SHEET_EMPLOYEE)
    .filter(e => String(e['ActiveStatus'] || 'Active').trim().toLowerCase() !== 'inactive')
    .map(e => ({
      EmployeeID: normalizeId(e['รหัสพนักงาน']),
      FullName: e['ชื่อ-นามสกุล'] || '',
      Department: e['แผนก'] || ''
    }));
}

function readEmployeeFormParams(params) {
  const employeeId = normalizeId(params.employeeId);
  const prefix = String(params.prefix || '').trim();
  const firstName = String(params.firstName || '').trim();
  const lastName = String(params.lastName || '').trim();
  let fullName = String(params.fullName || '').trim();
  if (!fullName && (firstName || lastName)) {
    fullName = (prefix + firstName + (lastName ? ' ' + lastName : '')).trim();
  }
  const department = String(params.department || '').trim();
  const position = String(params.position || '').trim();
  const plant = String(params.plant || '').trim();
  const activeStatus = String(params.activeStatus || 'Active').trim() === 'Inactive' ? 'Inactive' : 'Active';
  const pin = String(params.pin || '').trim();
  if (pin && !/^\d{4,8}$/.test(pin)) {
    throw new Error('รหัส PIN ต้องเป็นตัวเลข 4–8 หลัก');
  }
  return { employeeId, prefix, firstName, lastName, fullName, department, position, plant, activeStatus, pin };
}

function createEmployee(params, manager) {
  const p = readEmployeeFormParams(params);
  if (!p.employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  if (!p.fullName) throw new Error('กรุณาระบุชื่อ-นามสกุล');

  return withLock(() => {
    const existingIdx = findRowIndexById(SHEET_EMPLOYEE, 'รหัสพนักงาน', p.employeeId);
    if (existingIdx !== -1) throw new Error('มีรหัสพนักงานนี้ในระบบแล้ว: ' + p.employeeId);

    const sheet = getSheet(SHEET_EMPLOYEE);
    ensureColumnExists(SHEET_EMPLOYEE, 'PINHash');
    ensureColumnExists(SHEET_EMPLOYEE, 'PINSalt');
    ensureColumnExists(SHEET_EMPLOYEE, 'ActiveStatus');
    const headers = getHeaders(SHEET_EMPLOYEE);

    let salt = '';
    let hash = '';
    if (p.pin) {
      salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
      hash = hashPin(p.pin, salt);
    }

    const rowMap = {
      'รหัสพนักงาน': idCell(p.employeeId),
      'ชื่อ-นามสกุล': safeText(p.fullName),
      'แผนก': safeText(p.department),
      'ตำแหน่ง': safeText(p.position),
      'Plant': safeText(p.plant),
      'คำนำหน้า': safeText(p.prefix),
      'ชื่อ': safeText(p.firstName),
      'นามสกุล': safeText(p.lastName),
      'PIN': '',
      'PINHash': hash,
      'PINSalt': salt,
      'ActiveStatus': p.activeStatus
    };

    sheet.appendRow(headers.map(h => h in rowMap ? rowMap[h] : ''));
    logAudit(manager.managerId, manager.approverType, 'CREATE_EMPLOYEE', 'Employee', p.employeeId, {
      fullName: p.fullName, department: p.department, activeStatus: p.activeStatus
    }, 'SUCCESS');

    return { EmployeeID: p.employeeId, message: 'เพิ่มข้อมูลพนักงานสำเร็จ!' };
  });
}

function updateEmployee(params, manager) {
  const p = readEmployeeFormParams(params);
  if (!p.employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  if (!p.fullName) throw new Error('กรุณาระบุชื่อ-นามสกุล');

  return withLock(() => {
    const rowIdx = findRowIndexById(SHEET_EMPLOYEE, 'รหัสพนักงาน', p.employeeId);
    if (rowIdx === -1) throw new Error('ไม่พบรหัสพนักงานนี้ในระบบ');

    const sheet = getSheet(SHEET_EMPLOYEE);
    ensureColumnExists(SHEET_EMPLOYEE, 'PINHash');
    ensureColumnExists(SHEET_EMPLOYEE, 'PINSalt');
    ensureColumnExists(SHEET_EMPLOYEE, 'ActiveStatus');
    const headers = getHeaders(SHEET_EMPLOYEE);

    const updates = {
      'ชื่อ-นามสกุล': safeText(p.fullName),
      'แผนก': safeText(p.department),
      'ตำแหน่ง': safeText(p.position),
      'Plant': safeText(p.plant),
      'คำนำหน้า': safeText(p.prefix),
      'ชื่อ': safeText(p.firstName),
      'นามสกุล': safeText(p.lastName),
      'ActiveStatus': p.activeStatus
    };

    if (p.pin) {
      const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
      updates['PINSalt'] = salt;
      updates['PINHash'] = hashPin(p.pin, salt);
      updates['PIN'] = '';
      clearPinFailures('employee', p.employeeId);
    }

    headers.forEach((h, idx) => {
      if (h in updates) {
        sheet.getRange(rowIdx, idx + 1).setValue(updates[h]);
      }
    });

    logAudit(manager.managerId, manager.approverType, 'UPDATE_EMPLOYEE', 'Employee', p.employeeId, {
      fullName: p.fullName, department: p.department, activeStatus: p.activeStatus, pinUpdated: !!p.pin
    }, 'SUCCESS');

    return { EmployeeID: p.employeeId, message: 'อัปเดตข้อมูลพนักงานสำเร็จ!' };
  });
}

function deleteEmployee(params, manager) {
  const employeeId = normalizeId(params.employeeId);
  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');

  return withLock(() => {
    const rowIdx = findRowIndexById(SHEET_EMPLOYEE, 'รหัสพนักงาน', employeeId);
    if (rowIdx === -1) throw new Error('ไม่พบรหัสพนักงานนี้ในระบบ');

    const hasStampTx = sheetToObjects(SHEET_DATA).some(d => normalizeId(d['รหัสพนักงาน']) === employeeId);
    const hasRedeemTx = sheetToObjects(SHEET_REDEMPTIONS).some(r => normalizeId(r['รหัสพนักงาน']) === employeeId);

    const sheet = getSheet(SHEET_EMPLOYEE);
    if (hasStampTx || hasRedeemTx) {
      const statusCol = ensureColumnExists(SHEET_EMPLOYEE, 'ActiveStatus');
      sheet.getRange(rowIdx, statusCol).setValue('Inactive');
      clearPinFailures('employee', employeeId);
      logAudit(manager.managerId, manager.approverType, 'DEACTIVATE_EMPLOYEE', 'Employee', employeeId, {
        reason: 'has_transaction_history'
      }, 'SUCCESS');
      return {
        EmployeeID: employeeId,
        deleted: false,
        softDisabled: true,
        message: 'พนักงานมีประวัติแสตมป์/การแลกรางวัลอยู่ ระบบจึงเปลี่ยนสถานะเป็น Inactive เพื่อรักษาประวัติ (ไม่สามารถล็อกอินหรือรับแสตมป์ได้)'
      };
    }

    sheet.deleteRow(rowIdx);
    clearPinFailures('employee', employeeId);
    logAudit(manager.managerId, manager.approverType, 'DELETE_EMPLOYEE', 'Employee', employeeId, {}, 'SUCCESS');
    return {
      EmployeeID: employeeId,
      deleted: true,
      softDisabled: false,
      message: 'ลบข้อมูลพนักงานสำเร็จ!'
    };
  });
}

function grantKey(d) {
  return [dateMs(d['Timestamp']), normalizeId(d['รหัสพนักงาน']), d['จำนวนแสตมป์']].join('|');
}

function getGrants(manager) {
  const catMap = getCategoryMap();
  const isHr = isHrRole(manager);
  return sheetToObjects(SHEET_DATA)
    .filter(d => Number(d['จำนวนแสตมป์']) > 0 && !isSystemRow(d))
    .filter(d => isHr || normalizeId(d['รหัสผู้ให้']) === manager.managerId)
    .sort((a, b) => dateMs(b['Timestamp']) - dateMs(a['Timestamp']))
    .slice(0, 200)
    .map(d => {
      const cat = resolveRowCategory(d, catMap);
      return {
        Row: d.__row,
        Key: grantKey(d),
        DateTime: formatDate(d['Timestamp']),
        EmployeeID: normalizeId(d['รหัสพนักงาน']),
        EmployeeName: d['ชื่อ-นามสกุล'] || '',
        CategoryID: cat.CategoryID,
        CategoryName: cat.CategoryName,
        ColorHex: cat.ColorHex,
        BadgeBgHex: cat.BadgeBgHex,
        StampImage: cat.StampImage,
        ActivityName: d['กิจกรรม'] || '',
        StampAmount: Number(d['จำนวนแสตมป์']),
        GrantedBy: d['ผู้ให้แสตมป์'] || '',
        GrantedById: normalizeId(d['รหัสผู้ให้']),
        CancelledBy: d['ยกเลิกโดย'] || '',
        CancelReason: d['เหตุผลยกเลิก'] || ''
      };
    });
}

function cancelGrant(params, manager) {
  const reason = String(params.reason || '').trim();
  if (!reason) throw new Error('กรุณาระบุเหตุผลที่ยกเลิก');

  return withLock(() => {
    const row = sheetToObjects(SHEET_DATA).find(d => d.__row === Number(params.row));
    if (!row || grantKey(row) !== params.key || isSystemRow(row)) {
      throw new Error('ข้อมูลเปลี่ยนไปแล้ว กรุณาโหลดประวัติใหม่');
    }
    if (!isHrRole(manager) && normalizeId(row['รหัสผู้ให้']) !== manager.managerId) {
      throw forbiddenError('คุณสามารถยกเลิกได้เฉพาะรายการที่คุณเป็นผู้ให้เท่านั้น');
    }
    if (row['ยกเลิกโดย']) throw new Error('รายการนี้ถูกยกเลิกแล้ว');
    if (computeTotalStamps(row['รหัสพนักงาน']) < Number(row['จำนวนแสตมป์'])) {
      throw new Error('ยกเลิกไม่ได้ เพราะพนักงานใช้แสตมป์ไปแล้ว ให้ปฏิเสธคำขอแลกรางวัลก่อน');
    }
    const set = (header, value) =>
      getSheet(SHEET_DATA).getRange(row.__row, ensureColumnExists(SHEET_DATA, header)).setValue(value);
    set('เหตุผลยกเลิก', safeText(reason));
    set('เวลายกเลิก', new Date());
    set('ยกเลิกโดย', manager.name);

    logAudit(manager.managerId, manager.approverType, 'CANCEL_GRANT', 'Data', String(row.__row), {
      employeeId: normalizeId(row['รหัสพนักงาน']), amount: row['จำนวนแสตมป์'], reason: reason
    }, 'SUCCESS');

    return { message: 'ยกเลิกแล้ว' };
  });
}

// ---------- Dates & Media Upload ----------

function dayText(v) {
  if (!v) return '';
  return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v).trim();
}

function inPeriod(r) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  return (!r.StartDate || r.StartDate <= today) && (!r.EndDate || today <= r.EndDate);
}

function getUploadFolder() {
  const name = 'StampPassport-Rewards';
  const found = DriveApp.getFoldersByName(name);
  return found.hasNext() ? found.next() : DriveApp.createFolder(name);
}

function authorizeDrive() {
  getUploadFolder();
}

function detectImageMime(bytes) {
  if (!bytes || bytes.length < 12) return null;
  const b0 = bytes[0] & 0xff, b1 = bytes[1] & 0xff, b2 = bytes[2] & 0xff, b3 = bytes[3] & 0xff;
  if (b0 === 0xff && b1 === 0xd8 && b2 === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47) return { mime: 'image/png', ext: 'png' };
  if (b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46 &&
      (bytes[8] & 0xff) === 0x57 && (bytes[9] & 0xff) === 0x45 && (bytes[10] & 0xff) === 0x42 && (bytes[11] & 0xff) === 0x50) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

function uploadImage(params) {
  const data = String(params.data || '');
  if (!data || data.length > 3000000) throw new Error('ไม่มีรูป หรือรูปใหญ่เกินไป');
  const decoded = Utilities.base64Decode(data);
  const detected = detectImageMime(decoded);
  if (!detected) throw new Error('รองรับเฉพาะไฟล์รูปภาพ JPEG, PNG หรือ WebP เท่านั้น');

  const blob = Utilities.newBlob(decoded, detected.mime, 'reward-' + Date.now() + '.' + detected.ext);
  const file = getUploadFolder().createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    file.setTrashed(true);
    throw new Error('บัญชีนี้ไม่อนุญาตให้แชร์ไฟล์ด้วยลิงก์ กรุณาติดต่อ IT');
  }
  return { url: 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w800' };
}

// ---------- One-Time Admin Migrations & Daily Backup (Run from Apps Script Editor) ----------

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('✨ Magic Stamp Passport')
      .addItem('สร้างชีตและหัวตารางทั้งหมด (Setup)', 'setupAllSheets')
      .addItem('เข้ารหัส PIN ทั้งหมด (Migrate PINs)', 'migratePinsToHash')
      .addItem('เติมหมวดหมู่ข้อมูลเก่า (Migrate Categories)', 'migrateLegacyCategories')
      .addSeparator()
      .addItem('อนุญาตสิทธิ์ Google Drive', 'authorizeDrive')
      .addItem('สำรองข้อมูลทันที (Backup)', 'backupSpreadsheetDaily')
      .addToUi();
  } catch (e) { /* ignore outside UI context */ }
}

function setupAllSheets() {
  return withLock(() => {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const created = [];
    const updated = {};

    Object.keys(SHEET_SCHEMAS).forEach(name => {
      delete _ensuredSheets[name];
      const res = ensureSheetSchema(name);
      if (res.created) created.push(name);
      if (res.addedCols.length) updated[name] = res.addedCols;
    });

    // Remove empty default Sheet1 / ชีต1 if present alongside our sheets
    ['Sheet1', 'ชีต1'].forEach(defName => {
      const defSheet = ss.getSheetByName(defName);
      if (defSheet && ss.getSheets && ss.getSheets().length > 1 && defSheet.getLastRow() === 0 && defSheet.getLastColumn() === 0) {
        try { ss.deleteSheet(defSheet); } catch (e) { /* ignore */ }
      }
    });

    return {
      created: created,
      updated: updated,
      sheets: Object.keys(SHEET_SCHEMAS)
    };
  });
}

function migratePinsToHash() {
  return withLock(() => {
    let migrated = 0;
    [SHEET_MANAGERS, SHEET_EMPLOYEE].forEach(sheetName => {
      const sheet = getSheet(sheetName);
      const rows = sheetToObjects(sheetName);
      if (!rows.length) return;
      const saltCol = ensureColumnExists(sheetName, 'PINSalt');
      const hashCol = ensureColumnExists(sheetName, 'PINHash');
      const pinCol = getColumnIndex(sheetName, 'PIN');
      if (pinCol === -1) return;

      rows.forEach(r => {
        const hasHash = String(r['PINHash'] || '').trim() && String(r['PINSalt'] || '').trim();
        const rawPin = r['PIN'];
        const plainPin = rawPin !== undefined && rawPin !== null ? String(rawPin).trim() : '';
        if (!hasHash && plainPin) {
          const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
          const hash = hashPin(plainPin, salt);
          sheet.getRange(r.__row, saltCol).setValue(salt);
          sheet.getRange(r.__row, hashCol).setValue(hash);
          sheet.getRange(r.__row, pinCol).setValue('');
          migrated++;
        }
      });
    });
    ensureCategoriesSheet();
    ensureActivitiesSheet();
    ensureAuditSheet();
    return { migrated: migrated };
  });
}

function initializeEmployeePinsFromIdSuffix(digits) {
  const len = Number(digits) || 4;
  return withLock(() => {
    const sheet = getSheet(SHEET_EMPLOYEE);
    const rows = sheetToObjects(SHEET_EMPLOYEE);
    const saltCol = ensureColumnExists(SHEET_EMPLOYEE, 'PINSalt');
    const hashCol = ensureColumnExists(SHEET_EMPLOYEE, 'PINHash');
    let initialized = 0;

    rows.forEach(r => {
      const hasHash = String(r['PINHash'] || '').trim() && String(r['PINSalt'] || '').trim();
      const hasLegacy = String(r['PIN'] || '').trim();
      if (!hasHash && !hasLegacy) {
        const id = normalizeId(r['รหัสพนักงาน']);
        if (!id) return;
        const pin = id.slice(-len).padStart(len, '0');
        const salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
        sheet.getRange(r.__row, saltCol).setValue(salt);
        sheet.getRange(r.__row, hashCol).setValue(hashPin(pin, salt));
        initialized++;
      }
    });
    return { initialized: initialized };
  });
}

function migrateLegacyCategories() {
  return withLock(() => {
    ensureCategoriesSheet();
    ensureDataCategoryColumns();
    const sheet = getSheet(SHEET_DATA);
    const headers = getHeaders(SHEET_DATA);
    const catIdCol = headers.indexOf('CategoryID') + 1;
    const catNameCol = headers.indexOf('CategoryName') + 1;
    const imgCol = headers.indexOf('StampImage') + 1;
    const catMap = getCategoryMap();
    const rows = sheetToObjects(SHEET_DATA);
    let updated = 0;

    rows.forEach(r => {
      if (String(r['CategoryID'] || '').trim()) return;
      const resolved = resolveRowCategory(r, catMap);
      sheet.getRange(r.__row, catIdCol).setValue(resolved.CategoryID);
      sheet.getRange(r.__row, catNameCol).setValue(resolved.CategoryName);
      sheet.getRange(r.__row, imgCol).setValue(resolved.StampImage);
      updated++;
    });
    return { updated: updated };
  });
}

function backupSpreadsheetDaily() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const folders = DriveApp.getFoldersByName(BACKUP_FOLDER_NAME);
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(BACKUP_FOLDER_NAME);
  const stamp = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd_HHmm');
  const copy = DriveApp.getFileById(ss.getId()).makeCopy(ss.getName() + '_backup_' + stamp, folder);

  const cutoff = Date.now() - BACKUP_RETENTION_DAYS * 86400000;
  const files = folder.getFiles();
  while (files.hasNext()) {
    const f = files.next();
    if (f.getId() !== copy.getId() && f.getDateCreated().getTime() < cutoff) {
      f.setTrashed(true);
    }
  }
  return { backupId: copy.getId(), name: copy.getName() };
}
