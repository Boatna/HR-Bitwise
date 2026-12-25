const REWARD_IMAGE_FOLDER = 'images/rewards/';
const REWARD_PLACEHOLDER_IMG = REWARD_IMAGE_FOLDER + 'reward-placeholder.svg';
const STAMP_IMAGE_FOLDER = 'images/stamps/';
const STAMP_IMAGE_DEFAULT = STAMP_IMAGE_FOLDER + 'stamp.png';

const DEFAULT_STAMP_CATEGORIES = [
  { CategoryID: '5S',      CategoryName: '5ส.',      ColorName: 'Green',  ColorHex: '#16A34A', BadgeBgHex: '#DCFCE7', IconClass: 'fa-broom',         StampImage: 'stamp-5s.png' },
  { CategoryID: 'KAIZEN',  CategoryName: 'Kaizen',   ColorName: 'Yellow', ColorHex: '#B45309', BadgeBgHex: '#FEF9C3', IconClass: 'fa-lightbulb',     StampImage: 'stamp-kaizen.png' },
  { CategoryID: 'WELFARE', CategoryName: 'สวัสดิการ', ColorName: 'Purple', ColorHex: '#7C3AED', BadgeBgHex: '#F3E8FF', IconClass: 'fa-gift',          StampImage: 'stamp-welfare.png' },
  { CategoryID: 'HR',      CategoryName: 'HR',       ColorName: 'Blue',   ColorHex: '#0284C7', BadgeBgHex: '#E0F2FE', IconClass: 'fa-users',         StampImage: 'stamp-hr.png' },
  { CategoryID: 'SAFETY',  CategoryName: 'Safety',   ColorName: 'Orange', ColorHex: '#EA580C', BadgeBgHex: '#FFEDD5', IconClass: 'fa-helmet-safety', StampImage: 'stamp-safety.png' }
];

const GENERAL_CATEGORY_META = {
  CategoryID: 'GENERAL',
  CategoryName: 'กิจกรรมทั่วไป',
  ColorName: 'Slate',
  ColorHex: '#475569',
  BadgeBgHex: '#F1F5F9',
  IconClass: 'fa-stamp',
  StampImage: 'stamp.png'
};

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function getCategoryMeta(categoryId, categoriesList) {
  const id = String(categoryId || '').trim().toUpperCase();
  const source = Array.isArray(categoriesList) && categoriesList.length
    ? categoriesList
    : DEFAULT_STAMP_CATEGORIES;
  const found = source.find(c => String(c.CategoryID || '').trim().toUpperCase() === id);
  if (found) return found;
  const fallback = DEFAULT_STAMP_CATEGORIES.find(c => c.CategoryID === id);
  return fallback || GENERAL_CATEGORY_META;
}

function resolveAssetPath(value, folder, fallback) {
  if (!value) return fallback;
  let v = String(value).trim();
  if (/^https?:\/\//i.test(v)) return v;
  v = v.replace(/\\/g, '/');
  const parts = v.split('/').filter(Boolean);
  const filename = parts[parts.length - 1] || '';
  return filename ? folder + filename : fallback;
}

function resolveRewardImage(value) {
  return resolveAssetPath(value, REWARD_IMAGE_FOLDER, REWARD_PLACEHOLDER_IMG);
}

function resolveStampImage(value, categoryId, categoriesList) {
  if (value) return resolveAssetPath(value, STAMP_IMAGE_FOLDER, STAMP_IMAGE_DEFAULT);
  if (categoryId) {
    const meta = getCategoryMeta(categoryId, categoriesList);
    return resolveAssetPath(meta.StampImage, STAMP_IMAGE_FOLDER, STAMP_IMAGE_DEFAULT);
  }
  return STAMP_IMAGE_DEFAULT;
}

function showLoading(msg) {
  let el = document.getElementById('loadingOverlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'loadingOverlay';
    el.className = 'loading-overlay';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<div class="spinner-magic"></div><div id="loadingMsg"></div>';
    document.body.appendChild(el);
  }
  const msgEl = document.getElementById('loadingMsg');
  if (msgEl) msgEl.textContent = msg || 'กำลังโหลด...';
  el.style.display = 'flex';
}

function hideLoading() {
  const el = document.getElementById('loadingOverlay');
  if (el) el.style.display = 'none';
}

function showAlert(containerId, message, type = 'danger') {
  const box = containerId ? document.getElementById(containerId) : null;
  if (box && box.tagName === 'DIV' && /AlertBox$/i.test(containerId)) {
    box.innerHTML = `<div class="alert alert-${escapeHtml(type)} py-2 mb-3" role="alert">${escapeHtml(message)}</div>`;
    return;
  }
  toast(message, type);
}

function toast(msg, type = 'danger') {
  let box = document.getElementById('toasts');
  if (!box) {
    box = Object.assign(document.createElement('div'), { id: 'toasts' });
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const t = document.createElement('div');
  t.className = 'ui-toast ' + type;
  t.setAttribute('role', type === 'danger' ? 'alert' : 'status');
  const close = Object.assign(document.createElement('button'), { type: 'button', className: 'btn-close', onclick: () => t.remove() });
  close.setAttribute('aria-label', 'ปิด');
  t.append(Object.assign(document.createElement('span'), { textContent: msg }), close);
  box.appendChild(t);
  setTimeout(() => t.remove(), type === 'danger' ? 10000 : 5000);
}

function ask(message, withInput) {
  return new Promise(resolve => {
    const el = document.createElement('div');
    el.className = 'modal fade';
    el.tabIndex = -1;
    el.setAttribute('aria-label', 'ยืนยันรายการ');
    el.innerHTML = `<div class="modal-dialog modal-dialog-centered"><div class="modal-content">
      <div class="modal-body"><p class="ask-msg"></p>${withInput ? '<input class="form-control" aria-label="เหตุผล">' : ''}</div>
      <div class="modal-footer"><button class="btn btn-secondary" data-bs-dismiss="modal">ยกเลิก</button>
      <button class="btn btn-magic-gold ok">ยืนยัน</button></div></div></div>`;
    el.querySelector('.ask-msg').textContent = message;
    document.body.appendChild(el);
    const modal = new bootstrap.Modal(el);
    const input = el.querySelector('input');
    let result = withInput ? null : false;
    el.querySelector('.ok').onclick = () => { result = input ? input.value : true; modal.hide(); };
    el.addEventListener('shown.bs.modal', () => (input || el.querySelector('.btn-secondary')).focus());
    el.addEventListener('hidden.bs.modal', () => { modal.dispose(); el.remove(); resolve(result); });
    modal.show();
  });
}

function enhanceTable(id, { tools = true, search = true, options = [], categoryOptions = [] } = {}) {
  const body = document.getElementById(id);
  if (!body) return;
  const table = body.closest('table');
  const wrap = table.parentElement;
  table.classList.add('cards');
  let page = 0;
  const size = 10;
  const bar = document.createElement('div');
  const pager = document.createElement('div');
  bar.className = 'table-tools';
  pager.className = 'table-pager';
  bar.innerHTML =
    (search ? '<input type="search" class="form-control" data-role="q" placeholder="กรองในตาราง" aria-label="กรองในตาราง">' : '') +
    (categoryOptions.length ? '<select class="form-select" data-role="cat" aria-label="กรองตามหมวดหมู่"><option value="">ทุกหมวดหมู่</option>' +
      categoryOptions.map(o => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join('') + '</select>' : '') +
    (options.length ? '<select class="form-select" data-role="status" aria-label="กรองตามสถานะ"><option value="">ทุกสถานะ</option>' +
      options.map(o => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join('') + '</select>' : '');
  pager.innerHTML = '<button type="button" class="btn btn-magic-outline">ก่อนหน้า</button><span></span><button type="button" class="btn btn-magic-outline">ถัดไป</button>';
  if (tools && bar.children.length) wrap.before(bar);
  if (tools) wrap.after(pager);
  const [prev, next] = pager.querySelectorAll('button');

  function draw() {
    const heads = [...table.tHead.rows[0].cells].map(c => c.textContent);
    const rows = [...body.rows];
    rows.forEach(r => [...r.cells].forEach((c, i) => { if (c.colSpan === 1) c.dataset.label = heads[i]; }));
    if (!tools) return;
    const q = (bar.querySelector('[data-role="q"]')?.value || '').trim().toLowerCase();
    const s = bar.querySelector('[data-role="status"]')?.value || '';
    const cat = bar.querySelector('[data-role="cat"]')?.value || '';
    const match = rows.filter(r =>
      r.textContent.toLowerCase().includes(q) &&
      (!s || r.textContent.includes(s)) &&
      (!cat || r.textContent.includes(cat))
    );
    const pages = Math.max(1, Math.ceil(match.length / size));
    page = Math.min(page, pages - 1);
    const shown = new Set(match.slice(page * size, (page + 1) * size));
    rows.forEach(r => { r.hidden = !shown.has(r); });
    pager.hidden = pages === 1;
    pager.querySelector('span').textContent = `${page + 1} / ${pages}`;
    prev.disabled = page === 0;
    next.disabled = page === pages - 1;
  }
  bar.addEventListener('input', () => { page = 0; draw(); });
  bar.addEventListener('change', () => { page = 0; draw(); });
  prev.onclick = () => { page--; draw(); };
  next.onclick = () => { page++; draw(); };
  new MutationObserver(draw).observe(body, { childList: true });
  draw();
}
