const SHEET_EMPLOYEE = 'Employee';
const SHEET_MANAGERS = 'Managers';
const SHEET_DATA = 'Data';
const SHEET_REWARDS = 'Rewards';
const SHEET_REDEMPTIONS = 'Redemptions';

const TZ = 'Asia/Bangkok';
const LOCK_TIMEOUT_MS = 30000;
const TOKEN_PREFIX = 'mgr_';
const TOKEN_TTL_SEC = 21600;
const MAX_PIN_FAILS = 5;
const PIN_LOCK_SEC = 900;
const MAX_STAMP_PER_GRANT = 1000;

const LEVELS = [
  { name: 'Beginner',    th: 'นักสะสมมือใหม่',        min: 0 },
  { name: 'Collector',   th: 'นักสะสม',               min: 10 },
  { name: 'Curator',     th: 'ภัณฑารักษ์',            min: 25 },
  { name: 'Connoisseur', th: 'ผู้เชี่ยวชาญ',          min: 50 },
  { name: 'Grandmaster', th: 'ปรมาจารย์แห่งการสะสม',  min: 100 },
  { name: 'Luminary',    th: 'ผู้ทรงคุณวุฒิ',         min: 300 },
  { name: 'Legend',      th: 'ตำนาน',                 min: 500 },
  { name: 'Mythic',      th: 'ผู้วิเศษ',              min: 1000 }
];

const MANAGER_ACTIONS = [
  'addStamp', 'getAllRedemptions', 'approveRedemption', 'createReward',
  'updateReward', 'disableReward', 'getHrDashboard', 'searchEmployees',
  'getRewardsAdmin', 'addStampBulk', 'getGrants', 'cancelGrant', 'getEmployeeList', 'uploadImage'
];

function doPost(e) {
  return handleRequest(e);
}

function doGet(e) {
  return jsonResponse({ success: true, data: { status: 'Magic Stamp Passport API is running' } });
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
    }

    const handlers = {
      getEmployee: () => getEmployee(params),
      employeeLogin: () => employeeLogin(params),
      getStampHistory: () => getStampHistory(params),
      getRewards: () => getRewards(),
      redeemReward: () => redeemReward(params),
      getEmployeeDashboard: () => getEmployeeDashboard(params),
      getRedemptionHistory: () => getRedemptionHistory(params),
      authenticateManager: () => authenticateManager(params),
      logoutManager: () => logoutManager(params),
      // ---- manager only ----
      addStampBulk: () => addStampBulk(params, manager),
      getGrants: () => getGrants(),
      cancelGrant: () => cancelGrant(params, manager),
      getEmployeeList: () => getEmployeeList(),
      uploadImage: () => uploadImage(params),
      addStamp: () => addStamp(params, manager),
      getHrDashboard: () => getHrDashboard(),
      approveRedemption: () => approveRedemption(params, manager),
      updateReward: () => updateReward(params),
      createReward: () => createReward(params),
      disableReward: () => disableReward(params),
      searchEmployees: () => searchEmployees(params),
      getAllRedemptions: () => getAllRedemptions(),
      getRewardsAdmin: () => readRewards(true)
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

function authError() {
  const e = new Error('เซสชันหมดอายุหรือไม่มีสิทธิ์ กรุณาเข้าสู่ระบบใหม่');
  e.code = 'AUTH';
  return e;
}

function requireManager(params) {
  const token = String(params.token || '').trim();
  if (!token) throw authError();
  const raw = CacheService.getScriptCache().get(TOKEN_PREFIX + token);
  if (!raw) throw authError();
  return JSON.parse(raw);
}

function authenticateManager(params) {
  const managerId = normalizeId(params.managerId);
  const pin = String(params.pin || '').trim();
  if (!managerId || !pin) throw new Error('กรุณาระบุรหัสและ PIN');

  const cache = CacheService.getScriptCache();
  const failKey = 'pinfail_' + managerId;
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= MAX_PIN_FAILS) {
    throw new Error('ใส่ PIN ผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่');
  }

  const managers = sheetToObjects(SHEET_MANAGERS);
  const mgr = managers.find(m => normalizeId(m['รหัสพนักงาน']) === managerId);
  if (!mgr) throw new Error('ไม่พบรหัสผู้ดูแลนี้');

  // PIN ในชีตอาจถูกแปลงเป็นตัวเลขจนเลข 0 นำหน้าหาย (เช่น 012345 -> 12345)
  const sheetPinRaw = mgr['PIN'];
  const sheetPin = (typeof sheetPinRaw === 'number') ? String(sheetPinRaw) : String(sheetPinRaw).trim();
  const pinOk = sheetPin === pin ||
    (typeof sheetPinRaw === 'number' && sheetPin.length < pin.length &&
      sheetPin.padStart(pin.length, '0') === pin);
  if (!pinOk) {
    cache.put(failKey, String(fails + 1), PIN_LOCK_SEC);
    throw new Error('PIN ไม่ถูกต้อง');
  }

  const status = String(mgr['ActiveStatus'] || 'Active').trim().toLowerCase();
  if (status === 'inactive') throw new Error('บัญชีนี้ถูกระงับการใช้งาน');

  cache.remove(failKey);

  const info = {
    managerId: managerId,
    name: mgr['ชื่อ-นามสกุล'] || '',
    approverType: mgr['ApproverType'] || 'Manager'
  };
  const token = Utilities.getUuid();
  cache.put(TOKEN_PREFIX + token, JSON.stringify(info), TOKEN_TTL_SEC);

  return {
    ManagerID: managerId,
    FullName: info.name,
    Department: mgr['แผนก'] || '',
    ApproverType: info.approverType,
    Email: mgr['Email'] || '',
    Token: token
  };
}

function employeeLogin(params) {
  const id = normalizeId(params.employeeId);
  const pin = String(params.pin || '').trim();
  const profile = getEmployee({ employeeId: id });
  const row = sheetToObjects(SHEET_EMPLOYEE).find(e => normalizeId(e['รหัสพนักงาน']) === id);
  const raw = row['PIN'];
  const saved = String(raw === undefined ? '' : raw).trim();
  if (!saved) return profile; // ยังไม่ตั้ง PIN: ดูได้อย่างเดียว

  const cache = CacheService.getScriptCache();
  const failKey = 'emppin_' + id;
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= MAX_PIN_FAILS) throw new Error('ใส่ PIN ผิดหลายครั้ง กรุณารอ 15 นาที');
  if (!pin) throw new Error('กรุณาใส่ PIN');
  const ok = typeof raw === 'number' ? /^\d+$/.test(pin) && Number(pin) === raw : pin === saved;
  if (!ok) {
    cache.put(failKey, String(fails + 1), PIN_LOCK_SEC);
    throw new Error('PIN ไม่ถูกต้อง');
  }
  cache.remove(failKey);
  profile.Token = Utilities.getUuid();
  cache.put('emp_' + profile.Token, id, TOKEN_TTL_SEC);
  return profile;
}

function isOwner(params, employeeId) {
  const token = String(params.token || '').trim();
  return !!token && CacheService.getScriptCache().get('emp_' + token) === employeeId;
}

// กันข้อความที่ขึ้นต้นด้วย = + - @ ถูกชีตตีความเป็นสูตร
function safeText(v) {
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

// คงเลข 0 นำหน้าของรหัสพนักงานเมื่อบันทึกลงชีต
function idCell(id) {
  return /^0\d+$/.test(id) ? "'" + id : id;
}

function logoutManager(params) {
  const token = String(params.token || '').trim();
  if (token) CacheService.getScriptCache().removeAll([TOKEN_PREFIX + token, 'emp_' + token]);
  return { message: 'ออกจากระบบแล้ว' };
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

function getSheet(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(name);
  if (!sheet) throw new Error('ไม่พบชีต: ' + name);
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
  return String(v).trim();
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (isNaN(date)) return String(value);
  try {
    return Utilities.formatDate(date, TZ, 'dd/MM/yyyy HH:mm');
  } catch (e) {
    return date.toString();
  }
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

function getEmployee(params) {
  const employeeId = normalizeId(params.employeeId);
  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');

  const employees = sheetToObjects(SHEET_EMPLOYEE);
  const emp = employees.find(e => normalizeId(e['รหัสพนักงาน']) === employeeId);
  if (!emp) throw new Error('ไม่พบรหัสพนักงานนี้ในระบบ');

  const totalStamps = computeTotalStamps(employeeId);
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

function searchEmployees(params) {
  const query = String(params.query || '').trim();
  const employees = sheetToObjects(SHEET_EMPLOYEE);

  let filtered = employees;
  if (query) {
    const q = query.toLowerCase();
    filtered = employees.filter(e => {
      const id = normalizeId(e['รหัสพนักงาน']).toLowerCase();
      const name = String(e['ชื่อ-นามสกุล'] || '').toLowerCase();
      return id.indexOf(q) !== -1 || name.indexOf(q) !== -1;
    });
  }

  const totalsMap = getStampTotalsMap();

  return filtered.slice(0, 50).map(e => {
    const id = normalizeId(e['รหัสพนักงาน']);
    return {
      EmployeeID: id,
      FullName: e['ชื่อ-นามสกุล'] || '',
      Department: e['แผนก'] || '',
      Position: e['ตำแหน่ง'] || '',
      TotalStamps: totalsMap[id] || 0
    };
  });
}

function getStampHistory(params) {
  const employeeId = normalizeId(params.employeeId);
  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  const data = readData();
  return data
    .filter(d => normalizeId(d['รหัสพนักงาน']) === employeeId)
    .sort((a, b) => new Date(b['Timestamp']) - new Date(a['Timestamp']))
    .map(d => ({
      ActivityName: d['กิจกรรม'] || '',
      StampAmount: Number(d['จำนวนแสตมป์']) || 0,
      DateTime: formatDate(d['Timestamp']),
      GrantedBy: d['ผู้ให้แสตมป์'] || '',
      Remark: d['หมายเหตุ'] || ''
    }));
}

function addStamp(params, manager) {
  const employeeId = normalizeId(params.employeeId);
  const activityName = String(params.activityName || '').trim();
  const stampAmount = Number(params.stampAmount);
  const remark = String(params.remark || '');
  const grantedById = manager.managerId;
  const grantedByName = manager.name;

  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  if (!activityName) throw new Error('กรุณาระบุชื่อกิจกรรม');
  if (!isFinite(stampAmount) || stampAmount <= 0 || Math.floor(stampAmount) !== stampAmount) {
    throw new Error('จำนวนแสตมป์ต้องเป็นจำนวนเต็มที่มากกว่า 0');
  }
  if (stampAmount > MAX_STAMP_PER_GRANT) {
    throw new Error('ให้แสตมป์ได้ไม่เกิน ' + MAX_STAMP_PER_GRANT + ' ดวงต่อครั้ง');
  }

  return withLock(() => {
    const employees = sheetToObjects(SHEET_EMPLOYEE);
    const emp = employees.find(e => normalizeId(e['รหัสพนักงาน']) === employeeId);
    if (!emp) throw new Error('ไม่พบรหัสพนักงานนี้ในระบบ');

    const sheet = getSheet(SHEET_DATA);
    const headers = getHeaders(SHEET_DATA);

    const row = headers.map(h => {
      switch (h) {
        case 'Timestamp': return new Date();
        case 'รหัสพนักงาน': return idCell(employeeId);
        case 'ชื่อ-นามสกุล': return emp['ชื่อ-นามสกุล'] || '';
        case 'แผนก': return emp['แผนก'] || '';
        case 'กิจกรรม': return safeText(activityName);
        case 'จำนวนแสตมป์': return stampAmount;
        case 'ผู้ให้แสตมป์': return grantedByName;
        case 'รหัสผู้ให้': return grantedById;
        case 'หมายเหตุ': return safeText(remark);
        default: return '';
      }
    });
    sheet.appendRow(row);

    return {
      newTotal: computeTotalStamps(employeeId) ,
      message: 'เพิ่มแสตมป์สำเร็จ!'
    };
  });
}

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
      EndDate: dayText(r['วันหมดเขต'])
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
    startDate: String(params.startDate || ''),
    endDate: String(params.endDate || '')
  };
}

function createReward(params) {
  const p = readRewardParams(params);
  validateRewardParams(p);

  return withLock(() => {
    const sheet = getSheet(SHEET_REWARDS);
    ensureColumnExists(SHEET_REWARDS, 'คำอธิบาย');
    ensureColumnExists(SHEET_REWARDS, 'รหัสของรางวัล');
    ensureColumnExists(SHEET_REWARDS, 'วันเริ่ม');
    ensureColumnExists(SHEET_REWARDS, 'วันหมดเขต');
    const headers = getHeaders(SHEET_REWARDS);
    const newId = 'R' + new Date().getTime();

    const row = headers.map(h => {
      switch (h) {
        case 'RewardID': return newId;
        case 'ชื่อของรางวัล': return p.rewardName;
        case 'แสตมป์ที่ใช้แลก': return p.requiredStamps;
        case 'จำนวนคงเหลือ': return p.remainingQuantity;
        case 'สถานะ': return p.status;
        case 'รูปภาพ': return p.rewardImage;
        case 'วันเริ่ม': return p.startDate ? "'" + p.startDate : '';
        case 'วันหมดเขต': return p.endDate ? "'" + p.endDate : '';
        case 'Description':
        case 'คำอธิบาย': return p.description;
        case 'RedemptionCode':
        case 'รหัสของรางวัล': return p.redemptionCode;
        default: return '';
      }
    });
    sheet.appendRow(row);

    return { RewardID: newId, message: 'สร้างรางวัลสำเร็จ!' };
  });
}

function updateReward(params) {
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
    const headers = getHeaders(SHEET_REWARDS);

    headers.forEach((h, idx) => {
      const col = idx + 1;
      let value;
      switch (h) {
        case 'ชื่อของรางวัล': value = p.rewardName; break;
        case 'แสตมป์ที่ใช้แลก': value = p.requiredStamps; break;
        case 'จำนวนคงเหลือ':
          // HR ไม่ได้แก้จำนวน: ไม่เขียนทับสต็อกล่าสุด
          if (p.remainingQuantity === Number(params.originalQuantity === '' ? NaN : params.originalQuantity)) return;
          value = p.remainingQuantity; break;
        case 'สถานะ': value = p.status; break;
        case 'รูปภาพ': value = p.rewardImage; break;
        case 'วันเริ่ม': value = p.startDate ? "'" + p.startDate : ''; break;
        case 'วันหมดเขต': value = p.endDate ? "'" + p.endDate : ''; break;
        case 'Description':
        case 'คำอธิบาย': value = p.description; break;
        case 'RedemptionCode':
        case 'รหัสของรางวัล': value = p.redemptionCode; break;
        default: return;
      }
      sheet.getRange(rowIdx, col).setValue(value);
    });

    return { RewardID: rewardId, message: 'อัปเดตรางวัลสำเร็จ!' };
  });
}

function disableReward(params) {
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

    return {
      RewardID: rewardId,
      status: newStatus,
      message: newStatus === 'Active' ? 'เปิดใช้งานรางวัลสำเร็จ!' : 'ปิดใช้งานรางวัลสำเร็จ!'
    };
  });
}

function redeemReward(params) {
  const employeeId = normalizeId(params.employeeId);
  const rewardId = String(params.rewardId || '').trim();

  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  if (!rewardId) throw new Error('กรุณาระบุรางวัลที่ต้องการแลก');

  if (!isOwner(params, employeeId)) throw new Error('ต้องเข้าสู่ระบบด้วย PIN ก่อนแลกรางวัล (ติดต่อ HR หากยังไม่มี PIN)');

  return withLock(() => {
    const emp = getEmployee({ employeeId });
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
    const redemptionId = 'RD' + new Date().getTime();
    const rHeaders = getHeaders(SHEET_REDEMPTIONS);
    getSheet(SHEET_REDEMPTIONS).appendRow(rHeaders.map(h => {
      switch (h) {
        case 'RedemptionID': return redemptionId;
        case 'Timestamp': return new Date();
        case 'รหัสพนักงาน': return idCell(employeeId);
        case 'ชื่อพนักงาน': return emp.FullName;
        case 'RewardID': return rewardId;
        case 'ชื่อของรางวัล': return reward.RewardName;
        case 'แสตมป์ที่ใช้': return reward.RequiredStamps;
        case 'สถานะ': return 'Pending';
        case 'ผู้ดำเนินการ': return '';
        case 'หมายเหตุ': return '';
        default: return '';
      }
    }));

    const dataHeaders = getHeaders(SHEET_DATA);
    getSheet(SHEET_DATA).appendRow(dataHeaders.map(h => {
      switch (h) {
        case 'Timestamp': return new Date();
        case 'รหัสพนักงาน': return idCell(employeeId);
        case 'ชื่อ-นามสกุล': return emp.FullName;
        case 'แผนก': return emp.Department;
        case 'กิจกรรม': return 'แลกรางวัล: ' + reward.RewardName;
        case 'จำนวนแสตมป์': return -reward.RequiredStamps;
        case 'ผู้ให้แสตมป์': return 'System (Redemption)';
        case 'รหัสผู้ให้': return '';
        case 'หมายเหตุ': return 'แลกรางวัล ' + reward.RewardName;
        default: return '';
      }
    }));

    const qtyCol = getColumnIndexRequired(SHEET_REWARDS, 'จำนวนคงเหลือ');
    getSheet(SHEET_REWARDS).getRange(rewardRow, qtyCol).setValue(reward.RemainingQuantity - 1);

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
    ApprovalStatus: r['สถานะ'] || 'Pending',
    ProcessedBy: r['ผู้ดำเนินการ'] || ''
  };
}

function mapRedemptions() {
  return sheetToObjects(SHEET_REDEMPTIONS)
    .sort((a, b) => new Date(b['Timestamp']) - new Date(a['Timestamp']))
    .map(mapRedemptionRow);
}

function getRedemptionHistory(params) {
  const employeeId = normalizeId(params.employeeId);
  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');

  const rewardMap = {};
  readRewards(true).forEach(r => { rewardMap[r.RewardID] = r; });

  return mapRedemptions()
    .filter(r => r.EmployeeID === employeeId)
    .map(r => {
      const rw = rewardMap[r.RewardID] || {};
      const approved = String(r.ApprovalStatus).toLowerCase() === 'approved';
      return Object.assign({}, r, {
        RewardImage: rw.RewardImage || '',
        RedemptionCode: approved && isOwner(params, employeeId) ? (rw.RedemptionCode || '') : ''
      });
    });
}

function getAllRedemptions() {
  return mapRedemptions();
}

function approveRedemption(params, manager) {
  const redemptionId = String(params.redemptionId || '').trim();
  const status = String(params.status || '').trim();
  const approverName = manager.name; // จาก token

  if (!redemptionId) throw new Error('กรุณาระบุรหัสคำขอ');
  if (['Approved', 'Rejected'].indexOf(status) === -1) {
    throw new Error('สถานะต้องเป็น Approved หรือ Rejected');
  }

  return withLock(() => {
    const redemption = sheetToObjects(SHEET_REDEMPTIONS)
      .find(r => String(r['RedemptionID']).trim() === redemptionId);
    if (!redemption) throw new Error('ไม่พบคำขอแลกรางวัลนี้');

    const currentStatus = String(redemption['สถานะ'] || 'Pending').trim();
    if (currentStatus !== 'Pending') {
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
          case 'หมายเหตุ': return 'ปฏิเสธโดย ' + approverName;
          default: return '';
        }
      }));

      if (rewardId) {
        const rewardRowIdx = findRowIndexByValue(SHEET_REWARDS, 'RewardID', rewardId);
        if (rewardRowIdx !== -1) {
          const rewardSheet = getSheet(SHEET_REWARDS);
          const qtyCol = getColumnIndexRequired(SHEET_REWARDS, 'จำนวนคงเหลือ');
          const currentQty = Number(rewardSheet.getRange(rewardRowIdx, qtyCol).getValue()) || 0;
          // BUG เดิม: บวกกลับด้วย usedStamps  ->  ที่ถูกต้องคือ +1 ชิ้น
          rewardSheet.getRange(rewardRowIdx, qtyCol).setValue(currentQty + 1);
        }
      }
    }

    const sheet = getSheet(SHEET_REDEMPTIONS);
    const statusCol = getColumnIndexRequired(SHEET_REDEMPTIONS, 'สถานะ');
    sheet.getRange(redemption.__row, statusCol).setValue(status);
    const approverCol = getColumnIndex(SHEET_REDEMPTIONS, 'ผู้ดำเนินการ');
    if (approverCol !== -1) sheet.getRange(redemption.__row, approverCol).setValue(approverName);

    return {
      RedemptionID: redemptionId,
      status: status,
      message: status === 'Approved' ? 'อนุมัติการแลกรางวัลสำเร็จ!' : 'ปฏิเสธการแลกรางวัลสำเร็จ!'
    };
  });
}

function getEmployeeDashboard(params) {
  const employeeId = normalizeId(params.employeeId);
  if (!employeeId) throw new Error('กรุณาระบุรหัสพนักงาน');
  const data = readData().filter(d => normalizeId(d['รหัสพนักงาน']) === employeeId);

  const totalStamps = data.reduce((sum, d) => sum + (Number(d['จำนวนแสตมป์']) || 0), 0);
  // นับเฉพาะกิจกรรมจริง (ไม่รวมแถวคืนแสตมป์ของระบบ)
  const totalActivities = data.filter(d => (Number(d['จำนวนแสตมป์']) || 0) > 0 && !isSystemRow(d)).length;

  const totalRedeemed = mapRedemptions()
    .filter(r => r.EmployeeID === employeeId && String(r.ApprovalStatus).toLowerCase() === 'approved').length;

  return { totalStamps, totalActivities, totalRedeemed };
}

function getHrDashboard() {
  const employees = sheetToObjects(SHEET_EMPLOYEE);
  const data = readData();
  const redemptions = mapRedemptions();
  const earnedRows = data.filter(d => (Number(d['จำนวนแสตมป์']) || 0) > 0 && !isSystemRow(d));
  const totalEmployees = employees.length;
  const totalStampsIssued = earnedRows.reduce((s, d) => s + (Number(d['จำนวนแสตมป์']) || 0), 0);
  const totalRedemptions = redemptions.length;
  const pendingRedemptions = redemptions.filter(r => r.ApprovalStatus === 'Pending').length;
  const stampsByEmployee = {};
  earnedRows.forEach(d => {
    const id = normalizeId(d['รหัสพนักงาน']);
    stampsByEmployee[id] = (stampsByEmployee[id] || 0) + (Number(d['จำนวนแสตมป์']) || 0);
  });

  const empNameById = {};
  employees.forEach(e => { empNameById[normalizeId(e['รหัสพนักงาน'])] = e['ชื่อ-นามสกุล'] || ''; });

  const topEmployees = Object.keys(stampsByEmployee)
    .map(id => ({ employeeId: id, name: empNameById[id] || id, stamps: stampsByEmployee[id] }))
    .sort((a, b) => b.stamps - a.stamps)
    .slice(0, 5);
  const countByReward = {};
  redemptions.filter(r => r.ApprovalStatus !== 'Rejected').forEach(r => {
    countByReward[r.RewardName] = (countByReward[r.RewardName] || 0) + 1;
  });
  const topRewards = Object.keys(countByReward)
    .map(name => ({ name, count: countByReward[name] }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const monthlyMap = {};
  earnedRows.forEach(d => {
    const date = new Date(d['Timestamp']);
    if (isNaN(date)) return;
    const key = Utilities.formatDate(date, TZ, 'yyyy-MM');
    if (!monthlyMap[key]) monthlyMap[key] = { stamps: 0, activities: 0 };
    monthlyMap[key].stamps += Number(d['จำนวนแสตมป์']) || 0;
    monthlyMap[key].activities += 1;
  });
  const monthlySummary = Object.keys(monthlyMap).sort().reverse().slice(0, 12)
    .map(key => ({ month: key, stamps: monthlyMap[key].stamps, activities: monthlyMap[key].activities }));

  return { totalEmployees, totalStampsIssued, totalRedemptions, pendingRedemptions, topEmployees, topRewards, monthlySummary };
}

// แถวที่ถูกยกเลิกยังเก็บในชีต แต่ไม่นำมาคำนวณหรือแสดง
function readData() {
  return sheetToObjects(SHEET_DATA).filter(d => !d['ยกเลิกโดย']);
}

function getEmployeeList() {
  return sheetToObjects(SHEET_EMPLOYEE).map(e => ({
    EmployeeID: normalizeId(e['รหัสพนักงาน']),
    FullName: e['ชื่อ-นามสกุล'] || '',
    Department: e['แผนก'] || ''
  }));
}

function addStampBulk(params, manager) {
  const ids = Array.from(new Set((params.employeeIds || []).map(normalizeId).filter(String)));
  const activity = String(params.activityName || '').trim();
  const amount = Number(params.stampAmount);
  const remark = String(params.remark || '');
  if (!ids.length) throw new Error('กรุณาระบุรหัสพนักงาน');
  if (ids.length > 500) throw new Error('ให้ได้ไม่เกิน 500 คนต่อครั้ง');
  if (!activity) throw new Error('กรุณาระบุชื่อกิจกรรม');
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_STAMP_PER_GRANT) {
    throw new Error('จำนวนแสตมป์ต้องเป็น 1 ถึง ' + MAX_STAMP_PER_GRANT);
  }

  return withLock(() => {
    const byId = {};
    sheetToObjects(SHEET_EMPLOYEE).forEach(e => { byId[normalizeId(e['รหัสพนักงาน'])] = e; });
    const missing = ids.filter(id => !byId[id]);
    if (missing.length) throw new Error('ไม่พบรหัส: ' + missing.join(', ') + ' (ยังไม่ได้บันทึกให้ใคร)');

    const headers = getHeaders(SHEET_DATA);
    const now = new Date();
    const rows = ids.map(id => {
      const values = {
        'Timestamp': now, 'รหัสพนักงาน': idCell(id),
        'ชื่อ-นามสกุล': byId[id]['ชื่อ-นามสกุล'] || '', 'แผนก': byId[id]['แผนก'] || '',
        'กิจกรรม': safeText(activity), 'จำนวนแสตมป์': amount,
        'ผู้ให้แสตมป์': manager.name, 'รหัสผู้ให้': manager.managerId, 'หมายเหตุ': safeText(remark)
      };
      return headers.map(h => h in values ? values[h] : '');
    });
    const sheet = getSheet(SHEET_DATA);
    const start = sheet.getLastRow() + 1;
    const extra = start + rows.length - 1 - sheet.getMaxRows();
    if (extra > 0) sheet.insertRowsAfter(sheet.getMaxRows(), extra);
    sheet.getRange(start, 1, rows.length, headers.length).setValues(rows);
    return { count: rows.length };
  });
}

function grantKey(d) {
  return [new Date(d['Timestamp']).getTime(), normalizeId(d['รหัสพนักงาน']), d['จำนวนแสตมป์']].join('|');
}

function getGrants() {
  return sheetToObjects(SHEET_DATA)
    .filter(d => Number(d['จำนวนแสตมป์']) > 0 && !isSystemRow(d))
    .sort((a, b) => new Date(b['Timestamp']) - new Date(a['Timestamp']))
    .slice(0, 200)
    .map(d => ({
      Row: d.__row, Key: grantKey(d),
      DateTime: formatDate(d['Timestamp']),
      EmployeeID: normalizeId(d['รหัสพนักงาน']), EmployeeName: d['ชื่อ-นามสกุล'] || '',
      ActivityName: d['กิจกรรม'] || '', StampAmount: Number(d['จำนวนแสตมป์']),
      GrantedBy: d['ผู้ให้แสตมป์'] || '',
      CancelledBy: d['ยกเลิกโดย'] || '', CancelReason: d['เหตุผลยกเลิก'] || ''
    }));
}

function cancelGrant(params, manager) {
  const reason = String(params.reason || '').trim();
  if (!reason) throw new Error('กรุณาระบุเหตุผลที่ยกเลิก');

  return withLock(() => {
    const row = sheetToObjects(SHEET_DATA).find(d => d.__row === Number(params.row));
    if (!row || grantKey(row) !== params.key || isSystemRow(row)) {
      throw new Error('ข้อมูลเปลี่ยนไปแล้ว กรุณาโหลดประวัติใหม่');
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
    return { message: 'ยกเลิกแล้ว' };
  });
}

function dayText(v) {
  if (!v) return '';
  return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v).trim();
}

// วันหมดเขตนับรวมทั้งวัน ตามเวลาไทย
function inPeriod(r) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  return (!r.StartDate || r.StartDate <= today) && (!r.EndDate || today <= r.EndDate);
}

function getUploadFolder() {
  const name = 'StampPassport-Rewards';
  const found = DriveApp.getFoldersByName(name);
  return found.hasNext() ? found.next() : DriveApp.createFolder(name);
}

// รันฟังก์ชันนี้ 1 ครั้งในตัวแก้ไข Apps Script เพื่ออนุญาตการใช้ Drive
function authorizeDrive() {
  getUploadFolder();
}

function uploadImage(params) {
  const data = String(params.data || '');
  if (!data || data.length > 3000000) throw new Error('ไม่มีรูป หรือรูปใหญ่เกินไป');
  const blob = Utilities.newBlob(Utilities.base64Decode(data), 'image/jpeg', 'reward-' + Date.now() + '.jpg');
  const file = getUploadFolder().createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    file.setTrashed(true);
    throw new Error('บัญชีนี้ไม่อนุญาตให้แชร์ไฟล์ด้วยลิงก์ กรุณาติดต่อ IT');
  }
  return { url: 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w800' };
}
