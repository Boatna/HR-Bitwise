let hrSession;
let isHrUser = false;
let categoriesCache = DEFAULT_STAMP_CATEGORIES.slice();
let activitiesCache = [];
let rewardsManageCache = [];
let redemptionsCache = [];
let employeeList = [];
let searchResultsCache = [];
let grantCache = [];
let editorSeq = 0;
let searchInitialized = false;
let redemptionFilterStatus = 'ALL';

const TAB_SUBTITLES = {
  grant: 'เลือกหมวดหมู่ กิจกรรม และพนักงานที่ต้องการมอบแสตมป์',
  history: 'ตรวจสอบรายการที่มอบไปแล้ว หรือยกเลิกกรณีให้ผิดพลาด',
  search: 'ค้นหา เพิ่ม แก้ไข ลบข้อมูลพนักงาน และตั้งรหัส PIN',
  activities: 'ดูหมวดหมู่ทั้ง 5 หมวด และกำหนดกิจกรรมมาตรฐานเพื่อความรวดเร็ว',
  rewards: 'เพิ่ม แก้ไข คัดลอก หรือเปิด-ปิดของรางวัลในระบบ',
  redemptions: 'ตรวจสอบและอนุมัติ/ปฏิเสธคำขอแลกรางวัลของพนักงาน',
  analytics: 'ภาพรวมการแจกแสตมป์แยกตามหมวดหมู่ อันดับพนักงาน และรางวัลยอดนิยม'
};

function generateRequestId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'req-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
}

function applyRoleVisibility() {
  isHrUser = String(hrSession.approverType || '').trim().toUpperCase() === 'HR';
  document.querySelectorAll('.hr-only').forEach(el => {
    el.classList.toggle('d-none', !isHrUser);
  });
  const roleLabel = document.getElementById('sidebarRoleLabel');
  if (roleLabel) {
    roleLabel.textContent = isHrUser ? 'สิทธิ์: HR ผู้ดูแลระบบ' : 'สิทธิ์: Manager (ให้แสตมป์ทุกหมวด)';
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  hrSession = Session.requireManager();
  if (!hrSession) return;

  applyRoleVisibility();
  document.getElementById('welcomeName').textContent = `${hrSession.name} (${hrSession.approverType})`;

  document.querySelectorAll('#hrTabs .nav-link').forEach(btn => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
    });
  });

  document.getElementById('jumpPendingBtn')?.addEventListener('click', () => {
    redemptionFilterStatus = 'Pending';
    switchTab('redemptions');
  });

  document.getElementById('grantStampForm').addEventListener('submit', submitGrantStamp);
  document.getElementById('grantActivityPreset').addEventListener('change', onActivityPresetChange);
  document.getElementById('grantActivity').addEventListener('input', renderGrantStampPreview);
  document.getElementById('grantAmount').addEventListener('input', renderGrantStampPreview);
  document.getElementById('grantIds').addEventListener('input', renderGrantPreview);
  document.getElementById('addDeptBtn').addEventListener('click', addDepartment);

  document.getElementById('quickAmountBar')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-amt]');
    if (!btn) return;
    document.getElementById('grantAmount').value = Number(btn.dataset.amt) || 1;
    renderGrantStampPreview();
  });

  document.getElementById('grantEmpQuickSearch')?.addEventListener('input', renderQuickEmpResults);
  document.getElementById('grantEmpQuickSearch')?.addEventListener('focus', renderQuickEmpResults);
  document.addEventListener('click', e => {
    const box = document.getElementById('grantEmpQuickResults');
    const inp = document.getElementById('grantEmpQuickSearch');
    if (box && inp && !box.contains(e.target) && e.target !== inp) {
      box.classList.add('d-none');
    }
  });

  document.getElementById('grantEmpQuickResults')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-emp-id]');
    if (!btn) return;
    addEmployeeIdToGrant(btn.dataset.empId);
    const inp = document.getElementById('grantEmpQuickSearch');
    if (inp) { inp.value = ''; inp.focus(); }
    document.getElementById('grantEmpQuickResults')?.classList.add('d-none');
  });

  document.getElementById('grantPreview')?.addEventListener('click', e => {
    const rmBtn = e.target.closest('.remove-recipient-btn');
    if (rmBtn) removeEmployeeIdFromGrant(rmBtn.dataset.empId);
  });

  document.getElementById('clearGrantIdsBtn')?.addEventListener('click', () => {
    document.getElementById('grantIds').value = '';
    renderGrantPreview();
  });

  document.getElementById('refreshGrantsBtn')?.addEventListener('click', () => loadGrants());
  document.getElementById('searchBtn').addEventListener('click', doSearch);
  document.getElementById('searchDeptFilter')?.addEventListener('change', doSearch);
  document.getElementById('searchInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); doSearch(); }
  });
  document.getElementById('newRewardBtn')?.addEventListener('click', () => openRewardEditor(null));
  document.getElementById('newEmployeeBtn')?.addEventListener('click', () => openEmployeeEditor(null));
  document.getElementById('saveEmployeeBtn')?.addEventListener('click', saveEmployee);
  ['empPrefixField', 'empFirstNameField', 'empLastNameField'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', syncEmployeeFullNameFromParts);
  });
  document.getElementById('saveRewardBtn').addEventListener('click', saveReward);
  document.getElementById('rewardImageField').addEventListener('input', updateRewardImagePreview);
  document.getElementById('rewardFileField').addEventListener('change', uploadRewardImage);
  document.getElementById('activityForm')?.addEventListener('submit', submitActivityForm);
  document.getElementById('actCancelEditBtn')?.addEventListener('click', resetActivityForm);

  // Event delegation for dynamic tables & pickers
  document.getElementById('grantCategoryPicker')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-category-id]');
    if (btn) selectGrantCategory(btn.dataset.categoryId);
  });

  document.getElementById('grantsBody')?.addEventListener('click', e => {
    const btn = e.target.closest('.cancel-grant-btn');
    if (btn) cancelGrant(Number(btn.dataset.grantIdx));
  });

  document.getElementById('searchResultsBody')?.addEventListener('click', e => {
    const pinBtn = e.target.closest('.set-pin-btn');
    if (pinBtn) { promptSetEmployeePin(pinBtn.dataset.empId, pinBtn.dataset.empName); return; }
    const editBtn = e.target.closest('.edit-emp-btn');
    if (editBtn) { openEmployeeEditor(editBtn.dataset.empId); return; }
    const delBtn = e.target.closest('.delete-emp-btn');
    if (delBtn) { deleteEmployeeRow(delBtn.dataset.empId, delBtn.dataset.empName); }
  });

  document.getElementById('activitiesManageBody')?.addEventListener('click', e => {
    const btn = e.target.closest('.edit-act-btn');
    if (btn) editActivity(btn.dataset.actId);
  });

  document.getElementById('rewardsManageBody')?.addEventListener('click', e => {
    const editBtn = e.target.closest('.edit-reward-btn');
    if (editBtn) { openRewardEditor(editBtn.dataset.rewardId, false); return; }
    const copyBtn = e.target.closest('.copy-reward-btn');
    if (copyBtn) { openRewardEditor(copyBtn.dataset.rewardId, true); return; }
    const toggleBtn = e.target.closest('.toggle-reward-btn');
    if (toggleBtn) toggleRewardStatus(toggleBtn.dataset.rewardId);
  });

  document.getElementById('redemptionStatusBar')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-status-filter]');
    if (!btn) return;
    redemptionFilterStatus = btn.dataset.statusFilter;
    renderRedemptionStatusBar();
    renderRedemptionsTable();
  });

  document.getElementById('redemptionsBody')?.addEventListener('click', e => {
    const btn = e.target.closest('.decide-redemption-btn');
    if (btn) decideRedemption(btn.dataset.redemptionId, btn.dataset.status);
  });

  const catNames = categoriesCache.map(c => c.CategoryName);
  enhanceTable('grantsBody', { categoryOptions: catNames });
  enhanceTable('rewardsManageBody', { options: ['เปิดใช้งาน', 'ปิดใช้งาน'] });
  enhanceTable('searchResultsBody', { search: false });
  enhanceTable('redemptionsBody', { tools: true, options: [] });

  const menuBtn = document.getElementById('menuBtn');
  const side = document.querySelector('.admin-side');
  const setMenu = open => { side.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', open); };
  menuBtn.addEventListener('click', () => setMenu(!side.classList.contains('open')));
  document.getElementById('hrTabs').addEventListener('click', () => setMenu(false));

  showLoading('กำลังโหลดข้อมูลผู้ดูแล...');
  try {
    const tasks = [loadCategoriesAndActivities(), loadEmployeeList()];
    if (isHrUser) {
      tasks.push(loadHrDashboard(), loadRewardsManage(), loadRedemptions());
    }
    await Promise.all(tasks);
    renderGrantStampPreview();
  } catch (err) {
    toast(err.message);
  } finally {
    hideLoading();
  }
});

async function loadCategoriesAndActivities() {
  try {
    const [cats, acts] = await Promise.all([API.getCategories(), API.getActivities()]);
    if (cats && cats.length) categoriesCache = cats;
    activitiesCache = acts || [];
  } catch (err) {
    categoriesCache = DEFAULT_STAMP_CATEGORIES.slice();
    activitiesCache = [];
  }
  renderGrantCategoryPicker();
  renderActivityPresetSelect();
  renderCategoriesManage();
  renderActivitiesManage();
}

function renderGrantCategoryPicker() {
  const picker = document.getElementById('grantCategoryPicker');
  if (!picker) return;
  const currentId = document.getElementById('grantCategoryId').value;

  picker.innerHTML = categoriesCache.map(c => {
    const imgSrc = resolveStampImage(c.StampImage, c.CategoryID, categoriesCache);
    const active = currentId === c.CategoryID;
    return `
      <button type="button"
              class="grant-cat-option${active ? ' is-selected' : ''}"
              data-category-id="${escapeHtml(c.CategoryID)}"
              role="radio"
              aria-checked="${active ? 'true' : 'false'}"
              style="--cat-color:${escapeHtml(c.ColorHex)}; --cat-bg:${escapeHtml(c.BadgeBgHex)};">
        <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(c.CategoryName)}" onerror="this.src='${STAMP_IMAGE_DEFAULT}'">
        <span>${escapeHtml(c.CategoryName)}</span>
      </button>`;
  }).join('');

  if (!currentId && categoriesCache.length) {
    selectGrantCategory(categoriesCache[0].CategoryID);
  }
}

function selectGrantCategory(categoryId) {
  document.getElementById('grantCategoryId').value = categoryId;
  document.querySelectorAll('#grantCategoryPicker .grant-cat-option').forEach(btn => {
    const active = btn.dataset.categoryId === categoryId;
    btn.classList.toggle('is-selected', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
  });
  renderActivityPresetSelect(categoryId);
  renderGrantStampPreview();
}

function renderGrantStampPreview() {
  const box = document.getElementById('grantStampPreviewCard');
  if (!box) return;
  const catId = document.getElementById('grantCategoryId').value || (categoriesCache[0] && categoriesCache[0].CategoryID) || '5S';
  const meta = getCategoryMeta(catId, categoriesCache);
  const imgSrc = resolveStampImage(meta.StampImage, meta.CategoryID, categoriesCache);
  const activity = document.getElementById('grantActivity').value.trim() || 'ชื่อกิจกรรมที่จะแสดงบนแสตมป์';
  const amount = Math.max(1, Number(document.getElementById('grantAmount').value) || 1);
  const recipientCount = parseIds().filter(id => employeeList.some(e => e.EmployeeID === id)).length;

  box.innerHTML = `
    <div class="d-flex align-items-center gap-3">
      <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(meta.CategoryName)}" style="width:76px;height:76px;object-fit:contain;flex-shrink:0;" onerror="this.src='${STAMP_IMAGE_DEFAULT}'">
      <div class="min-w-0 flex-grow-1">
        <span class="cat-badge mb-1" style="--cat-color:${escapeHtml(meta.ColorHex)}; --cat-bg:${escapeHtml(meta.BadgeBgHex)};">
          <i class="fa-solid ${escapeHtml(meta.IconClass)}"></i> ${escapeHtml(meta.CategoryName)}
        </span>
        <div class="fw-bold text-truncate" style="color:var(--gray-800);">${escapeHtml(activity)}</div>
        <div class="small text-muted-light">
          คนละ <strong>${amount}</strong> ดวง${recipientCount ? ` · รวม <strong>${amount * recipientCount}</strong> ดวง (${recipientCount} คน)` : ''}
        </div>
      </div>
    </div>`;
}

function renderActivityPresetSelect(filterCategoryId) {
  const sel = document.getElementById('grantActivityPreset');
  if (!sel) return;
  const catId = filterCategoryId || document.getElementById('grantCategoryId').value;
  const filtered = catId
    ? activitiesCache.filter(a => a.CategoryID === catId)
    : activitiesCache;

  sel.innerHTML = '<option value="">-- กำหนดชื่อกิจกรรมเองด้านล่าง --</option>' +
    filtered.map(a => `<option value="${escapeHtml(a.ActivityID)}">${escapeHtml(a.ActivityName)} (+${a.DefaultStamps})</option>`).join('');
}

function onActivityPresetChange(e) {
  const actId = e.target.value;
  if (!actId) return;
  const act = activitiesCache.find(a => a.ActivityID === actId);
  if (!act) return;
  if (act.CategoryID) selectGrantCategory(act.CategoryID);
  document.getElementById('grantActivity').value = act.ActivityName;
  document.getElementById('grantAmount').value = act.DefaultStamps || 1;
  renderGrantStampPreview();
}

function renderCategoriesManage() {
  const box = document.getElementById('categoriesList');
  const select = document.getElementById('actCategoryField');
  if (box) {
    box.innerHTML = categoriesCache.map(c => {
      const imgSrc = resolveStampImage(c.StampImage, c.CategoryID, categoriesCache);
      return `
        <div class="d-flex align-items-center gap-3 p-2 mb-2 rounded-3 border" style="border-color:var(--sky-2)!important; background:var(--sky-1);">
          <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(c.CategoryName)}" style="width:52px;height:52px;object-fit:contain;" onerror="this.src='${STAMP_IMAGE_DEFAULT}'">
          <div class="flex-grow-1 min-w-0">
            <div class="d-flex align-items-center gap-2">
              <span class="cat-badge" style="--cat-color:${escapeHtml(c.ColorHex)}; --cat-bg:${escapeHtml(c.BadgeBgHex)};">
                <i class="fa-solid ${escapeHtml(c.IconClass)}"></i> ${escapeHtml(c.CategoryName)}
              </span>
              <code class="small">${escapeHtml(c.CategoryID)}</code>
            </div>
            <div class="small text-muted mt-1">${escapeHtml(c.Description || '')}</div>
          </div>
        </div>`;
    }).join('');
  }
  if (select) {
    select.innerHTML = categoriesCache.map(c =>
      `<option value="${escapeHtml(c.CategoryID)}">${escapeHtml(c.CategoryName)} (${escapeHtml(c.CategoryID)})</option>`
    ).join('');
  }
}

function renderActivitiesManage() {
  const body = document.getElementById('activitiesManageBody');
  if (!body) return;
  if (!activitiesCache.length) {
    body.innerHTML = '<tr><td colspan="4" class="text-center text-muted py-3">ยังไม่มีกิจกรรมมาตรฐาน</td></tr>';
    return;
  }
  body.innerHTML = activitiesCache.map(a => {
    const meta = getCategoryMeta(a.CategoryID, categoriesCache);
    return `
      <tr>
        <td><span class="cat-badge" style="--cat-color:${escapeHtml(meta.ColorHex)}; --cat-bg:${escapeHtml(meta.BadgeBgHex)};">${escapeHtml(meta.CategoryName)}</span></td>
        <td><strong>${escapeHtml(a.ActivityName)}</strong><div class="small text-muted">${escapeHtml(a.Description || '')}</div></td>
        <td>+${a.DefaultStamps}</td>
        <td><button type="button" class="btn btn-sm btn-purple edit-act-btn" data-act-id="${escapeHtml(a.ActivityID)}" title="แก้ไข"><i class="fa-solid fa-pen"></i></button></td>
      </tr>`;
  }).join('');
}

function editActivity(actId) {
  const act = activitiesCache.find(a => a.ActivityID === actId);
  if (!act) return;
  document.getElementById('actIdField').value = act.ActivityID;
  document.getElementById('actCategoryField').value = act.CategoryID;
  document.getElementById('actNameField').value = act.ActivityName;
  document.getElementById('actStampsField').value = act.DefaultStamps;
  document.getElementById('actDescField').value = act.Description || '';
  document.getElementById('actCancelEditBtn').classList.remove('d-none');
}

function resetActivityForm() {
  document.getElementById('activityForm').reset();
  document.getElementById('actIdField').value = '';
  document.getElementById('actCancelEditBtn').classList.add('d-none');
}

async function submitActivityForm(e) {
  e.preventDefault();
  const payload = {
    activityId: document.getElementById('actIdField').value || '',
    categoryId: document.getElementById('actCategoryField').value,
    activityName: document.getElementById('actNameField').value.trim(),
    defaultStamps: Number(document.getElementById('actStampsField').value),
    description: document.getElementById('actDescField').value.trim(),
    status: 'Active'
  };
  showLoading('กำลังบันทึกกิจกรรม...');
  try {
    await API.saveActivity(payload);
    toast('บันทึกกิจกรรมมาตรฐานสำเร็จ', 'success');
    resetActivityForm();
    await loadCategoriesAndActivities();
  } catch (err) {
    toast(err.message);
  } finally {
    hideLoading();
  }
}

function parseIds() {
  return [...new Set(document.getElementById('grantIds').value.split(/[\s,;]+/).filter(Boolean))];
}

function addEmployeeIdToGrant(empId) {
  const ids = new Set(parseIds());
  ids.add(empId);
  document.getElementById('grantIds').value = [...ids].join('\n');
  renderGrantPreview();
}

function removeEmployeeIdFromGrant(empId) {
  const ids = parseIds().filter(id => id !== empId);
  document.getElementById('grantIds').value = ids.join('\n');
  renderGrantPreview();
}

function renderQuickEmpResults() {
  const box = document.getElementById('grantEmpQuickResults');
  const inp = document.getElementById('grantEmpQuickSearch');
  if (!box || !inp) return;
  const q = inp.value.trim().toLowerCase();
  if (!q) { box.classList.add('d-none'); return; }

  const selected = new Set(parseIds());
  const matches = employeeList
    .filter(e =>
      e.EmployeeID.toLowerCase().includes(q) ||
      String(e.FullName || '').toLowerCase().includes(q) ||
      String(e.Department || '').toLowerCase().includes(q)
    )
    .slice(0, 8);

  if (!matches.length) {
    box.innerHTML = '<div class="p-2 text-muted small text-center">ไม่พบพนักงาน</div>';
    box.classList.remove('d-none');
    return;
  }

  box.innerHTML = matches.map(e => {
    const added = selected.has(e.EmployeeID);
    return `
      <button type="button" class="quick-emp-item${added ? ' is-added' : ''}" data-emp-id="${escapeHtml(e.EmployeeID)}">
        <div>
          <strong>${escapeHtml(e.FullName)}</strong>
          <span class="small text-muted-light ms-1">(${escapeHtml(e.EmployeeID)})</span>
          <div class="small text-muted-light">${escapeHtml(e.Department || '—')}</div>
        </div>
        <span class="badge ${added ? 'bg-success' : 'bg-primary'}">${added ? 'เลือกแล้ว' : '+ เพิ่ม'}</span>
      </button>`;
  }).join('');
  box.classList.remove('d-none');
}

async function loadEmployeeList() {
  employeeList = await API.getEmployeeList();
  const depts = [...new Set(employeeList.map(e => e.Department).filter(Boolean))].sort();
  document.getElementById('grantDept').innerHTML = '<option value="">เลือกแผนก</option>' +
    depts.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
  const searchDept = document.getElementById('searchDeptFilter');
  if (searchDept) {
    searchDept.innerHTML = '<option value="">ทุกแผนก</option>' +
      depts.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
  }
  renderGrantPreview();
}

function addDepartment() {
  const dept = document.getElementById('grantDept').value;
  if (!dept) return;
  const ids = new Set(parseIds());
  employeeList.filter(e => String(e.Department) === dept).forEach(e => ids.add(e.EmployeeID));
  document.getElementById('grantIds').value = [...ids].join('\n');
  renderGrantPreview();
}

function renderGrantPreview() {
  const box = document.getElementById('grantPreview');
  const clearBtn = document.getElementById('clearGrantIdsBtn');
  const ids = parseIds();
  if (clearBtn) clearBtn.classList.toggle('d-none', !ids.length);

  if (!ids.length || !employeeList.length) {
    box.innerHTML = '<div class="text-muted-light small p-3 text-center rounded-3 border" style="border-style:dashed!important;">ยังไม่ได้เลือกพนักงาน</div>';
    renderGrantStampPreview();
    return;
  }
  const byId = new Map(employeeList.map(e => [e.EmployeeID, e]));
  const missing = ids.filter(id => !byId.has(id));
  const found = ids.filter(id => byId.has(id));

  box.innerHTML =
    `<div class="small fw-bold text-success mb-1"><i class="fa-solid fa-circle-check me-1"></i>พบ ${found.length} คน</div>` +
    (missing.length ? `<div class="small text-danger mb-2"><i class="fa-solid fa-triangle-exclamation me-1"></i>ไม่พบรหัส: ${escapeHtml(missing.join(', '))}</div>` : '') +
    `<div class="grant-names">${found.map(id =>
      `<span class="recipient-chip">${escapeHtml(byId.get(id).FullName)} <small class="text-muted">(${escapeHtml(id)})</small><button type="button" class="remove-recipient-btn" data-emp-id="${escapeHtml(id)}" aria-label="ลบ ${escapeHtml(byId.get(id).FullName)}">&times;</button></span>`
    ).join('')}</div>`;
  renderGrantStampPreview();
}

async function switchTab(tab) {
  document.querySelectorAll('#hrTabs .nav-link').forEach(b => {
    const active = b.dataset.tab === tab;
    b.classList.toggle('active', active);
    if (active) {
      const labelSpan = b.querySelector('span');
      document.getElementById('pageTitle').textContent = labelSpan ? labelSpan.textContent.trim() : b.textContent.trim();
    }
  });
  const subEl = document.getElementById('pageSubtitle');
  if (subEl) subEl.textContent = TAB_SUBTITLES[tab] || '';

  document.querySelectorAll('.tab-pane').forEach(p => p.classList.add('d-none'));
  const target = document.getElementById('tab-' + tab);
  if (target) target.classList.remove('d-none');

  try {
    if (tab === 'history') await loadGrants();
    if (tab === 'grant') await loadEmployeeList();
    if (tab === 'search' && !searchInitialized) { searchInitialized = true; await doSearch(); }
    if (tab === 'activities' && isHrUser) await loadCategoriesAndActivities();
    if (tab === 'analytics' && isHrUser) await loadHrDashboard();
    if (tab === 'redemptions' && isHrUser) await loadRedemptions();
    if (tab === 'rewards' && isHrUser) await loadRewardsManage();
  } catch (err) {
    toast(err.message);
  }
}

async function submitGrantStamp(e) {
  e.preventDefault();
  const categoryId = document.getElementById('grantCategoryId').value;
  const catMeta = getCategoryMeta(categoryId, categoriesCache);
  const payload = {
    employeeIds: parseIds(),
    categoryId: categoryId,
    activityId: document.getElementById('grantActivityPreset').value || '',
    activityName: document.getElementById('grantActivity').value.trim(),
    stampAmount: Number(document.getElementById('grantAmount').value),
    remark: document.getElementById('grantRemark').value.trim(),
    requestId: generateRequestId(),
    allowDuplicate: false
  };
  if (!payload.categoryId) return showAlert('grantAlertBox', 'กรุณาเลือกหมวดหมู่แสตมป์');
  if (!payload.employeeIds.length) return showAlert('grantAlertBox', 'กรุณาระบุรหัสพนักงาน');
  if (!(await ask(`มอบแสตมป์หมวด "${catMeta.CategoryName}" จำนวน ${payload.stampAmount} ดวง แก่พนักงาน ${payload.employeeIds.length} คน ใช่หรือไม่?`))) return;

  const btn = document.querySelector('#grantStampForm button[type="submit"]');
  btn.disabled = true;
  showLoading('กำลังบันทึกแสตมป์...');
  try {
    const result = await API.addStampBulk(payload);
    showAlert('grantAlertBox', `ให้แสตมป์หมวด "${catMeta.CategoryName}" สำเร็จ ${result.count} คน`, 'success');
    document.getElementById('grantStampForm').reset();
    selectGrantCategory(catMeta.CategoryID);
    renderGrantPreview();
    if (isHrUser) loadHrDashboard().catch(err => console.error(err));
  } catch (err) {
    if (err.code === 'DUPLICATE_GRANT') {
      hideLoading();
      if (await ask(err.message + '\n\nต้องการยืนยันให้แสตมป์ซ้ำในวันนี้หรือไม่?')) {
        showLoading('กำลังบันทึกแสตมป์ (ยืนยันซ้ำ)...');
        try {
          payload.allowDuplicate = true;
          payload.requestId = generateRequestId();
          const retry = await API.addStampBulk(payload);
          showAlert('grantAlertBox', `ให้แสตมป์หมวด "${catMeta.CategoryName}" สำเร็จ ${retry.count} คน`, 'success');
          document.getElementById('grantStampForm').reset();
          selectGrantCategory(catMeta.CategoryID);
          renderGrantPreview();
          if (isHrUser) loadHrDashboard().catch(e2 => console.error(e2));
        } catch (retryErr) {
          showAlert('grantAlertBox', retryErr.message);
        }
      }
    } else {
      showAlert('grantAlertBox', err.message);
    }
  } finally {
    hideLoading();
    btn.disabled = false;
  }
}

async function loadGrants() {
  grantCache = await API.getGrants();
  document.getElementById('grantsBody').innerHTML = grantCache.map((g, i) => {
    const meta = getCategoryMeta(g.CategoryID, categoriesCache);
    return `
    <tr class="${g.CancelledBy ? 'table-secondary' : ''}">
      <td>${escapeHtml(g.DateTime)}</td>
      <td><span class="cat-badge" style="--cat-color:${escapeHtml(g.ColorHex || meta.ColorHex)}; --cat-bg:${escapeHtml(g.BadgeBgHex || meta.BadgeBgHex)};">${escapeHtml(g.CategoryName || meta.CategoryName)}</span></td>
      <td>${escapeHtml(g.EmployeeName)} <span class="small text-muted">(${escapeHtml(g.EmployeeID)})</span></td>
      <td>${escapeHtml(g.ActivityName)}</td>
      <td><strong>+${g.StampAmount}</strong></td>
      <td>${escapeHtml(g.GrantedBy)}</td>
      <td>${g.CancelledBy
        ? `<span class="small text-muted">ยกเลิกโดย ${escapeHtml(g.CancelledBy)}: ${escapeHtml(g.CancelReason)}</span>`
        : `<button type="button" class="btn btn-sm btn-outline-danger cancel-grant-btn" data-grant-idx="${i}"><i class="fa-solid fa-ban me-1"></i>ยกเลิก</button>`}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="7" class="text-center text-muted">ยังไม่มีข้อมูล</td></tr>';
}

async function cancelGrant(i) {
  const g = grantCache[i];
  if (!g) return;
  const reason = ((await ask(`เหตุผลที่ยกเลิก ${g.StampAmount} แสตมป์ ของ ${g.EmployeeName}`, true)) || '').trim();
  if (!reason) return;
  showLoading('กำลังยกเลิกแสตมป์...');
  try {
    await API.cancelGrant(g.Row, g.Key, reason);
    const updates = [loadGrants()];
    if (isHrUser) updates.push(loadHrDashboard());
    await Promise.all(updates);
    toast('ยกเลิกการให้แสตมป์สำเร็จ', 'success');
  } catch (err) {
    toast(err.message);
  } finally {
    hideLoading();
  }
}

async function doSearch() {
  const textQ = document.getElementById('searchInput').value.trim();
  const deptQ = document.getElementById('searchDeptFilter')?.value || '';
  const query = textQ || deptQ;
  const body = document.getElementById('searchResultsBody');
  const summaryEl = document.getElementById('searchSummaryText');
  const searchBtn = document.getElementById('searchBtn');
  const cols = isHrUser ? 7 : 6;

  if (searchBtn) searchBtn.disabled = true;
  body.innerHTML = `<tr><td colspan="${cols}" class="text-center text-muted py-3">กำลังค้นหา...</td></tr>`;
  try {
    let results = await API.searchEmployees(query);
    if (deptQ) {
      results = (results || []).filter(r => String(r.Department || '') === deptQ);
    }
    searchResultsCache = results || [];
    if (!searchResultsCache.length) {
      if (summaryEl) summaryEl.textContent = 'ไม่พบข้อมูลที่ตรงกับคำค้นหา';
      body.innerHTML = `<tr><td colspan="${cols}" class="text-center text-muted py-3">ไม่พบข้อมูล</td></tr>`;
      return;
    }
    if (summaryEl) {
      summaryEl.textContent = searchResultsCache.length >= 100
        ? 'แสดงผล 100 รายการแรก (พิมพ์คำค้นหาหรือเลือกแผนกเพื่อกรองให้เฉพาะเจาะจงขึ้น)'
        : `พบ ${searchResultsCache.length} รายการ`;
    }
    body.innerHTML = searchResultsCache.map(r => {
      const eid = escapeHtml(r.EmployeeID);
      const ename = escapeHtml(r.FullName);
      const isInactive = String(r.ActiveStatus || 'Active').toLowerCase() === 'inactive';
      return `
      <tr class="${isInactive ? 'table-secondary' : ''}">
        <td><code>${eid}</code></td>
        <td class="fw-semibold">${ename}${r.Plant ? ` <span class="small text-muted">(${escapeHtml(r.Plant)})</span>` : ''}</td>
        <td>${escapeHtml(r.Department)}</td>
        <td>${escapeHtml(r.Position)}</td>
        <td><span class="fw-bold" style="color:var(--primary-blue)">${Number(r.TotalStamps) || 0} ดวง</span></td>
        <td><span class="badge ${isInactive ? 'badge-status-rejected' : 'badge-status-active'}">${isInactive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}</span></td>
        ${isHrUser ? `<td>
          <div class="d-flex flex-wrap gap-1">
            <button type="button" class="btn btn-sm btn-purple edit-emp-btn" data-emp-id="${eid}" title="แก้ไขข้อมูล"><i class="fa-solid fa-pen"></i></button>
            <button type="button" class="btn btn-sm btn-outline-primary set-pin-btn" data-emp-id="${eid}" data-emp-name="${ename}" title="ตั้ง PIN"><i class="fa-solid fa-key"></i></button>
            <button type="button" class="btn btn-sm btn-outline-danger delete-emp-btn" data-emp-id="${eid}" data-emp-name="${ename}" title="ลบ / ปิดใช้งาน"><i class="fa-solid fa-trash"></i></button>
          </div>
        </td>` : ''}
      </tr>`;
    }).join('');
  } catch (err) {
    body.innerHTML = `<tr><td colspan="${cols}" class="text-center text-danger py-3">${escapeHtml(err.message)}</td></tr>`;
  } finally {
    if (searchBtn) searchBtn.disabled = false;
  }
}

function syncEmployeeFullNameFromParts() {
  const fullEl = document.getElementById('empFullNameField');
  if (!fullEl || fullEl.dataset.manual === '1') return;
  const prefix = document.getElementById('empPrefixField').value.trim();
  const first = document.getElementById('empFirstNameField').value.trim();
  const last = document.getElementById('empLastNameField').value.trim();
  const combined = (prefix + first + (last ? ' ' + last : '')).trim();
  if (combined) fullEl.value = combined;
}

function openEmployeeEditor(empId) {
  const form = document.getElementById('employeeForm');
  form.reset();
  const isEdit = !!empId;
  document.getElementById('empEditModeField').value = isEdit ? 'edit' : 'create';
  document.getElementById('employeeModalTitle').textContent = isEdit ? 'แก้ไขข้อมูลพนักงาน' : 'เพิ่มพนักงานใหม่';

  const idInput = document.getElementById('empIdField');
  const fullInput = document.getElementById('empFullNameField');
  const pinInput = document.getElementById('empPinField');
  fullInput.dataset.manual = isEdit ? '1' : '';
  fullInput.oninput = () => { fullInput.dataset.manual = fullInput.value.trim() ? '1' : ''; };

  if (isEdit) {
    const emp = searchResultsCache.find(e => String(e.EmployeeID) === String(empId));
    if (!emp) return;
    idInput.value = emp.EmployeeID;
    idInput.readOnly = true;
    document.getElementById('empIdHelp').textContent = 'ไม่สามารถแก้รหัสพนักงานได้ เพื่อรักษาความถูกต้องของประวัติแสตมป์';
    document.getElementById('empPrefixField').value = emp.Prefix || '';
    document.getElementById('empFirstNameField').value = emp.FirstName || '';
    document.getElementById('empLastNameField').value = emp.LastName || '';
    fullInput.value = emp.FullName || '';
    document.getElementById('empDeptField').value = emp.Department || '';
    document.getElementById('empPositionField').value = emp.Position || '';
    document.getElementById('empPlantField').value = emp.Plant || '';
    document.getElementById('empStatusField').value = emp.ActiveStatus || 'Active';
    pinInput.placeholder = 'เว้นว่างหากไม่ต้องการเปลี่ยน PIN';
  } else {
    idInput.readOnly = false;
    document.getElementById('empIdHelp').textContent = 'รหัสพนักงานใช้สำหรับเข้าสู่ระบบและสะสมแสตมป์';
    document.getElementById('empStatusField').value = 'Active';
    pinInput.placeholder = 'เว้นว่างได้ถ้ายังไม่ตั้ง (4–8 หลัก)';
  }

  document.getElementById('saveEmployeeBtn').disabled = false;
  bootstrap.Modal.getOrCreateInstance(document.getElementById('employeeModal')).show();
}

async function saveEmployee() {
  const isEdit = document.getElementById('empEditModeField').value === 'edit';
  const payload = {
    employeeId: document.getElementById('empIdField').value.trim(),
    prefix: document.getElementById('empPrefixField').value.trim(),
    firstName: document.getElementById('empFirstNameField').value.trim(),
    lastName: document.getElementById('empLastNameField').value.trim(),
    fullName: document.getElementById('empFullNameField').value.trim(),
    department: document.getElementById('empDeptField').value.trim(),
    position: document.getElementById('empPositionField').value.trim(),
    plant: document.getElementById('empPlantField').value.trim(),
    activeStatus: document.getElementById('empStatusField').value,
    pin: document.getElementById('empPinField').value.trim()
  };

  if (!payload.employeeId) { toast('กรุณาระบุรหัสพนักงาน'); return; }
  if (!payload.fullName) { toast('กรุณาระบุชื่อ-นามสกุล'); return; }
  if (payload.pin && !/^\d{4,8}$/.test(payload.pin)) {
    toast('รหัส PIN ต้องเป็นตัวเลข 4–8 หลัก');
    return;
  }

  const btn = document.getElementById('saveEmployeeBtn');
  btn.disabled = true;
  showLoading(isEdit ? 'กำลังอัปเดตข้อมูลพนักงาน...' : 'กำลังเพิ่มข้อมูลพนักงาน...');
  try {
    if (isEdit) {
      await API.updateEmployee(payload);
    } else {
      await API.createEmployee(payload);
    }
    bootstrap.Modal.getOrCreateInstance(document.getElementById('employeeModal')).hide();
    await Promise.all([doSearch(), loadEmployeeList(), loadHrDashboard()]);
    toast(isEdit ? 'อัปเดตข้อมูลพนักงานสำเร็จ' : 'เพิ่มพนักงานใหม่สำเร็จ', 'success');
  } catch (err) {
    toast(err.message);
  } finally {
    hideLoading();
    btn.disabled = false;
  }
}

async function deleteEmployeeRow(empId, empName) {
  const ok = await ask(`ต้องการลบข้อมูลพนักงาน "${empName}" (${empId}) ใช่หรือไม่?\n(หากพนักงานมีประวัติแสตมป์หรือการแลกรางวัลแล้ว ระบบจะเปลี่ยนเป็น Inactive เพื่อรักษาประวัติ)`);
  if (!ok) return;

  showLoading('กำลังดำเนินการ...');
  try {
    const res = await API.deleteEmployee(empId);
    await Promise.all([doSearch(), loadEmployeeList(), loadHrDashboard()]);
    toast(res.message || 'ดำเนินการเรียบร้อย', res.softDisabled ? 'warning' : 'success');
  } catch (err) {
    toast(err.message);
  } finally {
    hideLoading();
  }
}

async function promptSetEmployeePin(empId, empName) {
  const newPin = ((await ask(`ตั้งรหัส PIN ใหม่ให้ ${empName} (${empId}) — กรอกตัวเลข 4–8 หลัก`, true)) || '').trim();
  if (!newPin) return;
  if (!/^\d{4,8}$/.test(newPin)) {
    toast('รหัส PIN ต้องเป็นตัวเลข 4–8 หลัก', 'warning');
    return;
  }
  showLoading('กำลังอัปเดต PIN...');
  try {
    await API.setEmployeePin(empId, newPin);
    toast(`ตั้งรหัส PIN ให้ ${empName} สำเร็จ`, 'success');
  } catch (err) {
    toast(err.message);
  } finally {
    hideLoading();
  }
}

async function loadRewardsManage() {
  const rewards = await API.getRewardsAdmin();
  rewardsManageCache = rewards || [];
  const body = document.getElementById('rewardsManageBody');
  if (rewardsManageCache.length === 0) {
    body.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-3">ยังไม่มีรางวัล</td></tr>';
    return;
  }
  body.innerHTML = rewardsManageCache.map(r => {
    const rid = escapeHtml(r.RewardID);
    const qty = Number(r.RemainingQuantity) || 0;
    const qtyBadge = qty <= 0
      ? '<span class="badge bg-danger">หมด (0)</span>'
      : (qty <= 3 ? `<span class="badge bg-warning text-dark">เหลือน้อย (${qty})</span>` : `<span class="fw-bold">${qty}</span>`);

    return `
    <tr>
      <td>
        <img src="${escapeHtml(resolveRewardImage(r.RewardImage))}" alt="${escapeHtml(r.RewardName)}"
             style="width:44px;height:44px;object-fit:contain;border-radius:8px;background:var(--sky-1);padding:3px;"
             onerror="this.onerror=null;this.src='${REWARD_PLACEHOLDER_IMG}'">
      </td>
      <td><strong>${escapeHtml(r.RewardName)}</strong><div class="small text-muted">${r.StartDate || r.EndDate ? escapeHtml((r.StartDate || 'ไม่กำหนด') + ' ถึง ' + (r.EndDate || 'ไม่กำหนด')) : ''}</div></td>
      <td>${r.RequiredStamps} ดวง</td>
      <td>${qtyBadge}</td>
      <td>${r.RedemptionCode ? `<code>${escapeHtml(r.RedemptionCode)}</code>` : '<span class="text-muted-light">—</span>'}</td>
      <td><span class="badge ${r.Status === 'Active' ? 'badge-status-active' : 'badge-status-rejected'}">${r.Status === 'Active' ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</span></td>
      <td>
        <div class="d-flex flex-wrap gap-1">
          <button type="button" class="btn btn-sm btn-purple edit-reward-btn" data-reward-id="${rid}" title="แก้ไข"><i class="fa-solid fa-pen"></i></button>
          <button type="button" class="btn btn-sm btn-outline-primary copy-reward-btn" data-reward-id="${rid}" title="คัดลอก"><i class="fa-solid fa-copy"></i></button>
          <button type="button" class="btn btn-sm btn-outline-danger toggle-reward-btn" data-reward-id="${rid}" title="เปิด/ปิดใช้งาน"><i class="fa-solid fa-power-off"></i></button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

function openRewardEditor(rewardId, isCopy) {
  editorSeq++;
  document.getElementById('saveRewardBtn').disabled = false;
  const isEdit = !!rewardId;
  document.getElementById('rewardModalTitle').textContent = isEdit ? 'แก้ไขรางวัล' : 'เพิ่มรางวัลใหม่';
  document.getElementById('rewardForm').reset();
  document.getElementById('rewardIdField').value = rewardId || '';
  if (isEdit) {
    const r = rewardsManageCache.find(x => String(x.RewardID) === String(rewardId));
    if (r) {
      document.getElementById('rewardNameField').value = r.RewardName;
      document.getElementById('rewardDescField').value = r.Description || '';
      document.getElementById('rewardStampsField').value = r.RequiredStamps;
      document.getElementById('rewardQtyField').value = r.RemainingQuantity;
      document.getElementById('rewardCodeField').value = r.RedemptionCode || '';
      document.getElementById('rewardImageField').value = r.RewardImage || '';
      document.getElementById('rewardStatusField').value = r.Status;
      document.getElementById('rewardStartField').value = r.StartDate || '';
      document.getElementById('rewardEndField').value = r.EndDate || '';
      if (isCopy) {
        document.getElementById('rewardModalTitle').textContent = 'คัดลอกรางวัล';
        ['rewardIdField', 'rewardCodeField', 'rewardStartField', 'rewardEndField']
          .forEach(id => { document.getElementById(id).value = ''; });
        document.getElementById('rewardStatusField').value = 'Active';
      }
    }
  }
  document.getElementById('uploadStatus').textContent = '';
  updateRewardImagePreview();
  bootstrap.Modal.getOrCreateInstance(document.getElementById('rewardModal')).show();
}

function updateRewardImagePreview() {
  const val = document.getElementById('rewardImageField').value.trim();
  const preview = document.getElementById('rewardImagePreview');
  if (!val) { preview.style.display = 'none'; return; }
  preview.onerror = () => { preview.style.display = 'none'; };
  preview.src = resolveRewardImage(val);
  preview.style.display = 'inline-block';
}

async function saveReward() {
  const rewardId = document.getElementById('rewardIdField').value;
  const payload = {
    rewardId: rewardId || null,
    originalQuantity: (rewardsManageCache.find(x => String(x.RewardID) === rewardId) || {}).RemainingQuantity ?? '',
    rewardName: document.getElementById('rewardNameField').value.trim(),
    description: document.getElementById('rewardDescField').value.trim(),
    requiredStamps: Number(document.getElementById('rewardStampsField').value),
    remainingQuantity: Number(document.getElementById('rewardQtyField').value),
    redemptionCode: document.getElementById('rewardCodeField').value.trim(),
    rewardImage: document.getElementById('rewardImageField').value.trim(),
    status: document.getElementById('rewardStatusField').value,
    startDate: document.getElementById('rewardStartField').value,
    endDate: document.getElementById('rewardEndField').value
  };

  if (!payload.rewardName) { toast('กรุณาระบุชื่อรางวัล'); return; }
  if (!Number.isInteger(payload.requiredStamps) || payload.requiredStamps < 1) { toast('แสตมป์ที่ใช้แลกต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป'); return; }
  if (!Number.isInteger(payload.remainingQuantity) || payload.remainingQuantity < 0) { toast('จำนวนคงเหลือต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป'); return; }

  const saveBtn = document.getElementById('saveRewardBtn');
  if (saveBtn) saveBtn.disabled = true;
  showLoading('กำลังบันทึกรางวัล...');
  try {
    if (rewardId) { await API.updateReward(payload); } else { await API.createReward(payload); }
    bootstrap.Modal.getOrCreateInstance(document.getElementById('rewardModal')).hide();
    await loadRewardsManage();
    toast('บันทึกรางวัลสำเร็จ', 'success');
  } catch (err) {
    toast(err.message);
  } finally {
    hideLoading();
    if (saveBtn) saveBtn.disabled = false;
  }
}

async function toggleRewardStatus(rewardId) {
  if (!(await ask('ต้องการเปลี่ยนสถานะรางวัลนี้ใช่หรือไม่?'))) return;
  showLoading('กำลังอัปเดต...');
  try {
    await API.disableReward(rewardId);
    await loadRewardsManage();
  } catch (err) {
    toast(err.message);
  } finally {
    hideLoading();
  }
}

function updatePendingIndicators(pendingCount) {
  const navBadge = document.getElementById('pendingNavBadge');
  const banner = document.getElementById('pendingActionBanner');
  const bannerCount = document.getElementById('pendingBannerCount');
  if (navBadge) {
    navBadge.textContent = pendingCount;
    navBadge.classList.toggle('d-none', !pendingCount);
  }
  if (banner && bannerCount) {
    bannerCount.textContent = pendingCount;
    banner.classList.toggle('d-none', !pendingCount || !isHrUser);
  }
}

function renderRedemptionStatusBar() {
  const bar = document.getElementById('redemptionStatusBar');
  if (!bar) return;
  const counts = {
    ALL: redemptionsCache.length,
    Pending: redemptionsCache.filter(r => r.ApprovalStatus === 'Pending').length,
    Approved: redemptionsCache.filter(r => r.ApprovalStatus === 'Approved').length,
    Rejected: redemptionsCache.filter(r => r.ApprovalStatus === 'Rejected').length
  };
  const tabs = [
    { id: 'ALL', label: 'ทั้งหมด' },
    { id: 'Pending', label: 'รอดำเนินการ' },
    { id: 'Approved', label: 'อนุมัติแล้ว' },
    { id: 'Rejected', label: 'ถูกปฏิเสธ' }
  ];
  bar.innerHTML = tabs.map(t => `
    <button type="button"
            class="cat-filter-chip${redemptionFilterStatus === t.id ? ' is-active' : ''}"
            data-status-filter="${t.id}">
      ${t.label} <span class="chip-count">${counts[t.id]}</span>
    </button>`).join('');
}

function renderRedemptionsTable() {
  const body = document.getElementById('redemptionsBody');
  const list = redemptionFilterStatus === 'ALL'
    ? redemptionsCache
    : redemptionsCache.filter(r => r.ApprovalStatus === redemptionFilterStatus);

  if (!list || list.length === 0) {
    body.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-3">ไม่มีคำขอแลกรางวัลในสถานะนี้</td></tr>';
    return;
  }

  const statusClass = s => s === 'Approved' ? 'badge-status-active' : (s === 'Rejected' ? 'badge-status-rejected' : 'badge-status-pending');
  const statusLabel = s => s === 'Approved' ? 'อนุมัติแล้ว' : (s === 'Rejected' ? 'ถูกปฏิเสธ' : 'รอดำเนินการ');
  body.innerHTML = list.map(r => {
    const rid = escapeHtml(r.RedemptionID);
    return `
    <tr>
      <td><strong>${escapeHtml(r.EmployeeName)}</strong> <span class="text-muted small">(${escapeHtml(r.EmployeeID)})</span></td>
      <td>${escapeHtml(r.RewardName)}</td>
      <td class="small text-muted-light">${escapeHtml(r.RedemptionDate)}</td>
      <td>${r.UsedStamps} ดวง</td>
      <td><span class="badge ${statusClass(r.ApprovalStatus)}">${statusLabel(r.ApprovalStatus)}</span></td>
      <td>
        ${r.ApprovalStatus === 'Pending' ? `
          <div class="d-flex flex-wrap gap-1">
            <button type="button" class="btn btn-sm btn-magic-gold decide-redemption-btn" data-redemption-id="${rid}" data-status="Approved"><i class="fa-solid fa-check me-1"></i>อนุมัติ</button>
            <button type="button" class="btn btn-sm btn-outline-danger decide-redemption-btn" data-redemption-id="${rid}" data-status="Rejected"><i class="fa-solid fa-xmark me-1"></i>ปฏิเสธ</button>
          </div>
        ` : `<span class="text-muted small">${r.ProcessedBy ? 'โดย ' + escapeHtml(r.ProcessedBy) : '—'}</span>`}
      </td>
    </tr>`;
  }).join('');
}

async function loadRedemptions() {
  redemptionsCache = (await API.getAllRedemptions()) || [];
  const pendingCount = redemptionsCache.filter(r => r.ApprovalStatus === 'Pending').length;
  updatePendingIndicators(pendingCount);
  renderRedemptionStatusBar();
  renderRedemptionsTable();
}

async function decideRedemption(redemptionId, status) {
  let reason = '';
  if (status === 'Rejected') {
    const input = await ask('ระบุเหตุผลที่ปฏิเสธคำขอนี้ (ระบบจะคืนแสตมป์และสต็อกรางวัลอัตโนมัติ)', true);
    if (input === null) return;
    reason = input.trim();
  } else {
    if (!(await ask('ต้องการอนุมัติคำขอนี้ใช่หรือไม่? พนักงานจะเห็นรหัสของแลกทันที'))) return;
  }

  showLoading('กำลังบันทึกผลการพิจารณา...');
  try {
    await API.approveRedemption(redemptionId, status, reason);
    await Promise.all([loadRedemptions(), loadHrDashboard()]);
    toast(status === 'Approved' ? 'อนุมัติคำขอเรียบร้อย' : 'ปฏิเสธคำขอและคืนแสตมป์แล้ว', 'success');
  } catch (err) {
    toast(err.message);
  } finally {
    hideLoading();
  }
}

async function loadHrDashboard() {
  const stats = await API.getHrDashboard();
  document.getElementById('statTotalEmployees').textContent = stats.totalEmployees;
  document.getElementById('statTotalIssued').textContent = stats.totalStampsIssued;
  document.getElementById('statTotalRedemptions').textContent = stats.totalRedemptions;
  document.getElementById('statPendingRedemptions').textContent = stats.pendingRedemptions;
  updatePendingIndicators(stats.pendingRedemptions || 0);

  const breakdownEl = document.getElementById('hrCategoryBreakdown');
  if (breakdownEl) {
    const cats = stats.categorySummary || [];
    const totalCatStamps = Math.max(1, cats.reduce((s, c) => s + (Number(c.stamps) || 0), 0));
    breakdownEl.innerHTML = cats.map(c => {
      const imgSrc = resolveStampImage(c.StampImage, c.CategoryID, categoriesCache);
      const count = Number(c.stamps) || 0;
      const pct = Math.round((count / totalCatStamps) * 100);
      return `
        <div class="category-summary-card flex-column align-items-stretch" style="--cat-color:${escapeHtml(c.ColorHex)}; --cat-bg:${escapeHtml(c.BadgeBgHex)}; cursor:default;">
          <div class="d-flex align-items-center gap-2">
            <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(c.CategoryName)}" class="cat-mini-stamp" onerror="this.src='${STAMP_IMAGE_DEFAULT}'">
            <div class="cat-card-info flex-grow-1">
              <div class="cat-card-name">${escapeHtml(c.CategoryName)}</div>
              <div class="cat-card-count"><strong>${count}</strong> ดวง · ${Number(c.activities) || 0} ครั้ง (${pct}%)</div>
            </div>
          </div>
          <div class="ranked-bar-track"><div class="ranked-bar-fill" style="width:${pct}%; background:${escapeHtml(c.ColorHex)};"></div></div>
        </div>`;
    }).join('') || '<div class="text-muted">ยังไม่มีข้อมูล</div>';
  }

  const maxEmp = Math.max(1, ...((stats.topEmployees || []).map(e => e.stamps || 0)));
  document.getElementById('topEmployeesList').innerHTML = (stats.topEmployees || []).map((e, i) => {
    const pct = Math.round(((e.stamps || 0) / maxEmp) * 100);
    return `
      <div class="ranked-item">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <span><span class="rank-num">${i + 1}</span> <strong>${escapeHtml(e.name)}</strong></span>
          <span class="fw-bold" style="color:var(--primary-blue);">${e.stamps} ดวง</span>
        </div>
        <div class="ranked-bar-track"><div class="ranked-bar-fill" style="width:${pct}%;"></div></div>
      </div>`;
  }).join('') || '<div class="text-muted">ยังไม่มีข้อมูล</div>';

  const maxRw = Math.max(1, ...((stats.topRewards || []).map(r => r.count || 0)));
  document.getElementById('topRewardsList').innerHTML = (stats.topRewards || []).map((r, i) => {
    const pct = Math.round(((r.count || 0) / maxRw) * 100);
    return `
      <div class="ranked-item">
        <div class="d-flex justify-content-between align-items-center mb-1">
          <span><span class="rank-num">${i + 1}</span> <strong>${escapeHtml(r.name)}</strong></span>
          <span class="fw-bold" style="color:var(--primary-blue);">แลก ${r.count} ครั้ง</span>
        </div>
        <div class="ranked-bar-track"><div class="ranked-bar-fill" style="width:${pct}%;"></div></div>
      </div>`;
  }).join('') || '<div class="text-muted">ยังไม่มีข้อมูล</div>';

  document.getElementById('monthlySummaryBody').innerHTML = (stats.monthlySummary || [])
    .map(m => `<tr><td>${escapeHtml(m.month)}</td><td><strong>${m.stamps}</strong> ดวง</td><td>${m.activities} ครั้ง</td></tr>`).join('')
    || '<tr><td colspan="3" class="text-center text-muted">ยังไม่มีข้อมูล</td></tr>';
}

async function uploadRewardImage(e) {
  const file = e.target.files[0];
  if (!file) return;
  const seq = editorSeq;
  const saveBtn = document.getElementById('saveRewardBtn');
  const status = document.getElementById('uploadStatus');
  saveBtn.disabled = true;
  status.textContent = 'กำลังอัปโหลด...';
  try {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 800 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const result = await API.uploadImage(canvas.toDataURL('image/jpeg', 0.85).split(',')[1]);
    if (seq !== editorSeq) return;
    document.getElementById('rewardImageField').value = result.url;
    updateRewardImagePreview();
    status.textContent = 'อัปโหลดแล้ว กด "บันทึกรางวัล" เพื่อใช้รูปนี้';
  } catch (err) {
    if (seq === editorSeq) status.textContent = 'อัปโหลดไม่สำเร็จ: ' + err.message;
  } finally {
    if (seq === editorSeq) saveBtn.disabled = false;
  }
}
