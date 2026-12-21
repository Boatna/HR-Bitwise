function showToast(message, type = 'info', durationMs = 4500) {
  if (typeof document === 'undefined') return;
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }
  const styles = {
    success: 'bg-emerald-950/95 text-emerald-50 border-emerald-500/40',
    error: 'bg-rose-950/95 text-rose-50 border-rose-500/40',
    warning: 'bg-amber-950/95 text-amber-50 border-amber-500/40',
    info: 'bg-slate-900/95 text-slate-50 border-sky-500/40'
  };
  const icons = { success: '✓', error: '!', warning: '⚠', info: 'ℹ' };
  const iconColors = {
    success: 'bg-emerald-500 text-white',
    error: 'bg-rose-500 text-white',
    warning: 'bg-amber-500 text-slate-950',
    info: 'bg-sky-500 text-white'
  };
  const t = styles[type] ? type : 'info';
  const toast = document.createElement('div');
  toast.className = `toast-item flex items-start gap-2.5 px-3.5 py-3 rounded-xl border shadow-xl backdrop-blur-md text-xs sm:text-sm ${styles[t]}`;
  toast.innerHTML = `
    <span class="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0 mt-0.5 ${iconColors[t]}">${icons[t]}</span>
    <span class="flex-1 leading-snug whitespace-pre-line">${escapeHtml(message)}</span>
    <button type="button" aria-label="ปิดการแจ้งเตือน" class="text-white/60 hover:text-white text-xs leading-none px-1">✕</button>
  `;
  const removeToast = () => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(-6px)';
    toast.style.transition = 'all 0.16s ease';
    setTimeout(() => toast.remove(), 160);
  };
  toast.querySelector('button').addEventListener('click', removeToast);
  container.appendChild(toast);
  if (durationMs > 0) {
    setTimeout(removeToast, durationMs);
  }
}

// หลอดสถานะในกล่องโหลด: ไม่ส่ง percent = แถบวิ่ง (ไม่รู้ว่าเหลือเท่าไร)
function setLoadingProgress(percent) {
  const fill = document.getElementById('global-progress-fill');
  const label = document.getElementById('global-progress-label');
  if (!fill || !label) return;
  const known = typeof percent === 'number';
  fill.classList.toggle('indeterminate', !known);
  fill.style.width = known ? Math.min(100, Math.max(0, percent)) + '%' : '';
  label.textContent = known ? Math.round(percent) + '%' : 'กรุณารอสักครู่ อย่าปิดหน้านี้';
}

function escapeHtml(str) {
  if (str === undefined || str === null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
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

function cleanAddressNo(val) {
  if (val === undefined || val === null) return '';
  if (val instanceof Date || Object.prototype.toString.call(val) === '[object Date]') {
    return `${val.getDate()}/${val.getMonth() + 1}`;
  }
  let str = String(val).trim();
  if (str.startsWith("'")) {
    str = str.substring(1).trim();
  }
  if (/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(str)) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      return `${d.getDate()}/${d.getMonth() + 1}`;
    }
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const parts = str.split('T')[0].split('-');
    return `${parseInt(parts[2], 10)}/${parseInt(parts[1], 10)}`;
  }
  return str;
}

function buildApplicantFolderName(applicant) {
  const a = applicant || {};
  const hasName = Boolean(String(a.firstName || '').trim() || String(a.lastName || '').trim());
  const parts = hasName
    ? [a.title, a.firstName, a.lastName]
        .map(s => (s === undefined || s === null) ? '' : String(s).trim())
        .filter(Boolean)
    : [];
  let name = parts.join(' ').replace(/\s+/g, ' ').trim();
  name = name.replace(/[\/\\:*?"<>|]/g, '').trim();
  if (!name) name = a.id || ('ผู้สมัคร_' + Date.now()); else if (a.id) name = name.substring(0, 70) + ' (' + a.id + ')'; // ต่อรหัส กันคนชื่อซ้ำใช้โฟลเดอร์เดียวกัน
  return name;
}

let adminSessionToken = '';
function withAuthToken(url) {
  if (!adminSessionToken) return url;
  const sep = url.includes('?') ? '&' : '?';
  return url + sep + 'token=' + encodeURIComponent(adminSessionToken);
}

const GAS_URL_PATTERN = /^https:\/\/script\.google(usercontent)?\.com\//;
const DEFAULT_GAS_WEB_APP_URL = 'https://script.google.com/macros/s/AKfycbwkt73k_fiyfzDYhiANKP_kRUGMgKmD2wLVea5qZFnG073m5k_mSaeAMYqaBZXWuiMxYw/exec';

function syncDefaultGasUrlSnapshot_() {
  try {
    const prevDefault = localStorage.getItem('bw_gas_default_url_snapshot');
    if (prevDefault !== DEFAULT_GAS_WEB_APP_URL) {
      localStorage.removeItem('bw_gas_web_app_url');
      localStorage.setItem('bw_gas_default_url_snapshot', DEFAULT_GAS_WEB_APP_URL);
    }
  } catch (e) { }
}
syncDefaultGasUrlSnapshot_();

function getGasWebAppUrl() {
  try {
    const custom = localStorage.getItem('bw_gas_web_app_url');
    if (custom && GAS_URL_PATTERN.test(custom.trim())) return custom.trim();
  } catch (e) { }
  return DEFAULT_GAS_WEB_APP_URL;
}

function setGasWebAppUrl(url) {
  try {
    if (url && GAS_URL_PATTERN.test(url.trim())) {
      localStorage.setItem('bw_gas_web_app_url', url.trim());
      GAS_WEB_APP_URL = url.trim();
    } else {
      localStorage.removeItem('bw_gas_web_app_url');
      GAS_WEB_APP_URL = DEFAULT_GAS_WEB_APP_URL;
    }
  } catch (e) { }
}

let GAS_WEB_APP_URL = getGasWebAppUrl();

function buildGasUrl(baseUrl, action, params) {
  const sep = baseUrl.includes('?') ? '&' : '?';
  const query = new URLSearchParams({ action: action });
  if (params) {
    Object.keys(params).forEach(k => {
      if (params[k] !== undefined && params[k] !== null && params[k] !== '') {
        query.set(k, String(params[k]));
      }
    });
  }
  return baseUrl + sep + query.toString();
}

async function pingGasApi(url, timeoutMs = 15000) {
  const targetUrl = (url || getGasWebAppUrl()).trim();
  const startTime = Date.now();
  try {
    const res = await fetchGasApi(buildGasUrl(targetUrl, 'ping'), timeoutMs);
    const latency = Date.now() - startTime;
    if (res && res.status === 'success') {
      return { ok: true, latency, message: res.message || 'เชื่อมต่อสำเร็จ', timestamp: res.timestamp || new Date().toISOString() };
    }
    return { ok: false, latency, message: (res && res.message) || 'ตอบกลับไม่ถูกต้อง' };
  } catch (err) {
    return { ok: false, latency: Date.now() - startTime, message: (err && err.message) || String(err) };
  }
}

function formatGasFetchError_(err, url) {
  if (err && err.name === 'AbortError') return 'หมดเวลาเชื่อมต่อ (timeout)';
  const msg = (err && err.message) ? err.message : String(err);
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    console.error('GAS fetch failed for URL:', url, err);
    return 'ไม่สามารถเชื่อมต่อ Google Apps Script ได้ (Failed to fetch) — กรุณาตรวจสอบ: 1) อินเทอร์เน็ต/Firewall/ส่วนขยายบล็อกโฆษณา 2) ใน Apps Script Deploy Web App ตั้งค่า "เรียกใช้ในฐานะ: ฉัน (Me)" และ "ผู้มีสิทธิ์เข้าถึง: ทุกคน (Anyone)" 3) URL ในไฟล์ gs-api.js (DEFAULT_GAS_WEB_APP_URL) ตรงกับ Deployment ล่าสุด';
  }
  return msg;
}

async function callGasApi(url, payload, timeoutMs = 45000) { // ต้องนานกว่าเวลารอล็อกฝั่งเซิร์ฟเวอร์ (30 วินาที)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      redirect: 'follow',
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const text = await resp.text();
    try {
      return JSON.parse(text);
    } catch (parseErr) {
      return { status: 'error', message: 'ไม่สามารถแปลงผลลัพธ์จาก Apps Script เป็น JSON ได้ (HTTP ' + resp.status + '): ' + text.slice(0, 300) };
    }
  } catch (err) {
    return {
      status: 'error',
      message: formatGasFetchError_(err, url)
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGasApi(url, timeoutMs = 25000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      mode: 'cors',
      credentials: 'omit',
      redirect: 'follow',
      signal: controller.signal
    });
    const text = await resp.text();
    try {
      return JSON.parse(text);
    } catch (parseErr) {
      return { status: 'error', message: 'ไม่สามารถแปลงผลลัพธ์จาก Apps Script เป็น JSON ได้ (HTTP ' + resp.status + '): ' + text.slice(0, 300) };
    }
  } catch (err) {
    return {
      status: 'error',
      message: formatGasFetchError_(err, url)
    };
  } finally {
    clearTimeout(timer);
  }
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    if (!file) { resolve(''); return; }
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('อ่านไฟล์ไม่สำเร็จ: ' + file.name));
    reader.readAsDataURL(file);
  });
}

function inferFileMimeType(file) {
  if (!file) return 'application/octet-stream';
  if (file.type && file.type !== 'application/octet-stream') return file.type;
  const name = String(file.name || '').toLowerCase();
  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.bmp')) return 'image/bmp';
  return file.type || 'application/octet-stream';
}

function withFileExtension(baseName, file) {
  if (!baseName) return file ? file.name : '';
  if (/\.[a-zA-Z0-9]{2,5}$/.test(baseName)) return baseName;
  const orig = String((file && file.name) || '');
  const m = orig.match(/(\.[a-zA-Z0-9]{2,5})$/);
  return m ? (baseName + m[1].toLowerCase()) : baseName;
}

let lastUploadError = '';
async function uploadFileToDriveWithResult(sheetUrl, file, fileName, subfolder, timeoutMs = 60000) {
  if (!file || !sheetUrl) return { url: '', error: 'ไม่พบไฟล์หรือ Web App URL' };
  try {
    const base64Data = await fileToBase64(file);
    const resolvedName = withFileExtension(fileName || file.name, file);
    const result = await callGasApi(sheetUrl, {
      action: 'uploadFile',
      fileName: resolvedName,
      mimeType: inferFileMimeType(file),
      base64Data,
      subfolder: subfolder || ''
    }, timeoutMs);
    if (result && result.status === 'success') {
      return { url: result.directUrl || result.url || '', error: '' };
    }
    const errMsg = (result && result.message) || 'ไม่ทราบสาเหตุ';
    lastUploadError = errMsg;
    console.warn('อัปโหลดไฟล์ไม่สำเร็จ:', errMsg);
    return { url: '', error: errMsg };
  } catch (err) {
    const errMsg = (err && err.message) || String(err);
    lastUploadError = errMsg;
    console.warn('อัปโหลดไฟล์เกิดข้อผิดพลาด:', err);
    return { url: '', error: errMsg };
  }
}

async function uploadFileToDrive(sheetUrl, file, fileName, subfolder, timeoutMs = 60000) {
  lastUploadError = '';
  const res = await uploadFileToDriveWithResult(sheetUrl, file, fileName, subfolder, timeoutMs);
  return res.url;
}

function extractDriveFileId(url) {
  if (!url) return '';
  const byQueryParam = String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (byQueryParam) return byQueryParam[1];
  const byPath = String(url).match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (byPath) return byPath[1];
  return '';
}

let lastFileFetchError = '';
let lastFileFetchStatus = '';
async function fetchFileAsDataUri(sheetUrl, fileId, timeoutMs = 90000) {
  lastFileFetchError = '';
  lastFileFetchStatus = '';
  if (!fileId || !sheetUrl) { lastFileFetchError = 'ไม่พบรหัสไฟล์หรือ Web App URL'; return ''; }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const url = withAuthToken(buildGasUrl(sheetUrl, 'getFileBase64', { fileId }));
      const result = await fetchGasApi(url, timeoutMs);
      if (result && result.status === 'success' && result.dataUri) {
        return result.dataUri;
      }
      lastFileFetchStatus = (result && result.status) || 'error';
      lastFileFetchError = (result && result.message) || 'ไม่ทราบสาเหตุ';
      if (result && result.status === 'unauthorized') break;
    } catch (err) {
      lastFileFetchStatus = 'error';
      lastFileFetchError = (err && err.message) || String(err);
    }
  }
  console.warn('ไม่สามารถดึงไฟล์ภาพจาก Google Drive เป็น Base64 ได้:', lastFileFetchError);
  return '';
}