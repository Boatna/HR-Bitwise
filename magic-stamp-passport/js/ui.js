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

// แทน confirm()/prompt(): คืน true/false หรือข้อความ/null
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

// การ์ดบนมือถือ + ค้นหา/กรอง/แบ่งหน้า (ทำกับข้อมูลที่โหลดมาแล้วเท่านั้น)
function enhanceTable(id, { tools = true, options = [] } = {}) {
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
  bar.innerHTML = '<input type="search" class="form-control" placeholder="กรองในตาราง" aria-label="กรองในตาราง">' +
    (options.length ? '<select class="form-select" aria-label="กรองตามสถานะ"><option value="">ทุกสถานะ</option>' +
      options.map(o => `<option>${o}</option>`).join('') + '</select>' : '');
  pager.innerHTML = '<button type="button" class="btn btn-magic-outline">ก่อนหน้า</button><span></span><button type="button" class="btn btn-magic-outline">ถัดไป</button>';
  if (tools) { wrap.before(bar); wrap.after(pager); }
  const [prev, next] = pager.querySelectorAll('button');

  function draw() {
    const heads = [...table.tHead.rows[0].cells].map(c => c.textContent);
    const rows = [...body.rows];
    rows.forEach(r => [...r.cells].forEach((c, i) => { if (c.colSpan === 1) c.dataset.label = heads[i]; }));
    if (!tools) return;
    const q = bar.querySelector('input').value.trim().toLowerCase();
    const s = bar.querySelector('select')?.value || '';
    const match = rows.filter(r => r.textContent.toLowerCase().includes(q) && r.textContent.includes(s));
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
  prev.onclick = () => { page--; draw(); };
  next.onclick = () => { page++; draw(); };
  new MutationObserver(draw).observe(body, { childList: true });
  draw();
}
