let hrSession;
let rewardsManageCache = [];
let employeeList = [];

const REWARD_IMAGE_FOLDER = 'images/rewards/';
const PLACEHOLDER_IMG = REWARD_IMAGE_FOLDER + 'reward-placeholder.svg';

function resolveRewardImage(value) {
  if (!value) return PLACEHOLDER_IMG;
  let v = String(value).trim();
  if (/^https?:\/\//i.test(v)) return v;
  v = v.replace(/\\/g, '/');
  const parts = v.split('/').filter(Boolean);
  const filename = parts[parts.length - 1] || '';
  if (!filename) return PLACEHOLDER_IMG;
  return REWARD_IMAGE_FOLDER + filename;
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

document.addEventListener('DOMContentLoaded', async () => {
  hrSession = Session.requireManager();
  if (!hrSession) return;

  document.getElementById('welcomeName').textContent = `${hrSession.name} (${hrSession.approverType})`;

  // ผูก event ก่อนโหลดข้อมูล เพื่อให้ปุ่มทำงานแม้โหลดข้อมูลบางส่วนพลาด
  document.querySelectorAll('#hrTabs .nav-link').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.getElementById('grantStampForm').addEventListener('submit', submitGrantStamp);
  document.getElementById('searchBtn').addEventListener('click', doSearch);
  document.getElementById('searchInput').addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
  document.getElementById('saveRewardBtn').addEventListener('click', saveReward);
  document.getElementById('rewardImageField').addEventListener('input', updateRewardImagePreview);
  document.getElementById('grantIds').addEventListener('input', renderGrantPreview);
  document.getElementById('rewardFileField').addEventListener('change', uploadRewardImage);
  document.getElementById('addDeptBtn').addEventListener('click', addDepartment);

  const field = document.getElementById('sparkleField');
  for (let i = 0; i < 20; i++) {
    const s = document.createElement('div');
    s.className = 'sparkle';
    s.style.left = Math.random() * 100 + '%';
    s.style.top = Math.random() * 100 + '%';
    s.style.animationDelay = (Math.random() * 3) + 's';
    field.appendChild(s);
  }

  ['grantsBody', 'rewardsManageBody', 'searchResultsBody'].forEach(id => enhanceTable(id));
  enhanceTable('redemptionsBody', { options: ['รอดำเนินการ', 'อนุมัติแล้ว', 'ถูกปฏิเสธ'] });
  const menuBtn = document.getElementById('menuBtn');
  const side = document.querySelector('.admin-side');
  const setMenu = open => { side.classList.toggle('open', open); menuBtn.setAttribute('aria-expanded', open); };
  menuBtn.addEventListener('click', () => setMenu(!side.classList.contains('open')));
  document.getElementById('hrTabs').addEventListener('click', () => setMenu(false));

  showLoading('กำลังโหลดข้อมูลผู้ดูแล...');
  try {
    await Promise.all([loadHrDashboard(), loadRewardsManage(), loadRedemptions(), loadEmployeeList()]);
  } catch (err) {
    toast(err.message);
  } finally {
    hideLoading();
  }
});

function parseIds() {
  return [...new Set(document.getElementById('grantIds').value.split(/[\s,;]+/).filter(Boolean))];
}

async function loadEmployeeList() {
  employeeList = await API.getEmployeeList();
  const depts = [...new Set(employeeList.map(e => e.Department).filter(Boolean))].sort();
  document.getElementById('grantDept').innerHTML = '<option value="">เลือกแผนก</option>' +
    depts.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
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
  const ids = parseIds();
  if (!ids.length || !employeeList.length) { box.innerHTML = ''; return; }
  const byId = new Map(employeeList.map(e => [e.EmployeeID, e]));
  const missing = ids.filter(id => !byId.has(id));
  const found = ids.filter(id => byId.has(id));
  box.innerHTML = `<div class="fw-bold text-success">พบ ${found.length} คน</div>` +
    (missing.length ? `<div class="text-danger">ไม่พบ: ${escapeHtml(missing.join(', '))}</div>` : '') +
    `<div class="grant-names">${found.map(id => `<span>${escapeHtml(byId.get(id).FullName)}</span>`).join('')}</div>`;
}

async function switchTab(tab) {
  document.querySelectorAll('#hrTabs .nav-link').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-pane').forEach(p => p.classList.add('d-none'));
  document.getElementById('tab-' + tab).classList.remove('d-none');
  try {
    if (tab === 'history') await loadGrants();
    if (tab === 'grant') await loadEmployeeList();
    if (tab === 'analytics') await loadHrDashboard();
    if (tab === 'redemptions') await loadRedemptions();
    if (tab === 'rewards') await loadRewardsManage();
  } catch (err) {
    toast(err.message);
  }
}

async function submitGrantStamp(e) {
  e.preventDefault();
  const payload = {
    employeeIds: parseIds(),
    activityName: document.getElementById('grantActivity').value.trim(),
    stampAmount: Number(document.getElementById('grantAmount').value),
    remark: document.getElementById('grantRemark').value.trim()
  };
  if (!payload.employeeIds.length) return showAlert('grantAlertBox', 'กรุณาระบุรหัสพนักงาน');
  if (!(await ask(`ให้ ${payload.stampAmount} แสตมป์ แก่พนักงาน ${payload.employeeIds.length} คน ใช่หรือไม่?`))) return;

  const btn = document.querySelector('#grantStampForm button[type="submit"]');
  btn.disabled = true;
  showLoading('กำลังบันทึกแสตมป์...');
  try {
    const result = await API.addStampBulk(payload);
    showAlert('grantAlertBox', `ให้แสตมป์สำเร็จ ${result.count} คน`, 'success');
    document.getElementById('grantStampForm').reset();
    renderGrantPreview();
    loadHrDashboard().catch(err => console.error(err));
  } catch (err) {
    showAlert('grantAlertBox', err.message);
  } finally {
    hideLoading();
    btn.disabled = false;
  }
}

let grantCache = [];

async function loadGrants() {
  grantCache = await API.getGrants();
  document.getElementById('grantsBody').innerHTML = grantCache.map((g, i) => `
    <tr class="${g.CancelledBy ? 'table-secondary' : ''}">
      <td>${escapeHtml(g.DateTime)}</td>
      <td>${escapeHtml(g.EmployeeName)} <span class="small text-muted">(${escapeHtml(g.EmployeeID)})</span></td>
      <td>${escapeHtml(g.ActivityName)}</td>
      <td>${g.StampAmount}</td>
      <td>${escapeHtml(g.GrantedBy)}</td>
      <td>${g.CancelledBy
        ? `<span class="small">ยกเลิกโดย ${escapeHtml(g.CancelledBy)}: ${escapeHtml(g.CancelReason)}</span>`
        : `<button class="btn btn-sm btn-outline-danger" onclick="cancelGrant(${i})">ยกเลิก</button>`}</td>
    </tr>`).join('') || '<tr><td colspan="6" class="text-center text-muted">ยังไม่มีข้อมูล</td></tr>';
}

async function cancelGrant(i) {
  const g = grantCache[i];
  const reason = ((await ask(`เหตุผลที่ยกเลิก ${g.StampAmount} แสตมป์ ของ ${g.EmployeeName}`, true)) || '').trim();
  if (!reason) return;
  showLoading('กำลังยกเลิกแสตมป์...');
  try {
    await API.cancelGrant(g.Row, g.Key, reason);
    await Promise.all([loadGrants(), loadHrDashboard()]);
  } catch (err) {
    toast(err.message);
  } finally {
    hideLoading();
  }
}

async function doSearch() {
  const q = document.getElementById('searchInput').value.trim();
  const body = document.getElementById('searchResultsBody');
  const searchBtn = document.getElementById('searchBtn');
  if (searchBtn) searchBtn.disabled = true;
  body.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">กำลังค้นหา...</td></tr>`;
  try {
    const results = await API.searchEmployees(q);
    if (!results || results.length === 0) {
      body.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">ไม่พบข้อมูล</td></tr>`;
      return;
    }
    body.innerHTML = results.map(r => `
      <tr>
        <td>${escapeHtml(r.EmployeeID)}</td>
        <td>${escapeHtml(r.FullName)}</td>
        <td>${escapeHtml(r.Department)}</td>
        <td>${escapeHtml(r.Position)}</td>
        <td><span class="fw-bold" style="color:var(--primary-blue)">${Number(r.TotalStamps) || 0}</span></td>
      </tr>`).join('');
  } catch (err) {
    body.innerHTML = `<tr><td colspan="5" class="text-center text-danger py-3">${escapeHtml(err.message)}</td></tr>`;
  } finally {
    if (searchBtn) searchBtn.disabled = false;
  }
}

async function loadRewardsManage() {
  const rewards = await API.getRewardsAdmin(); // HR เท่านั้นที่เห็นรหัสของแลก
  rewardsManageCache = rewards || [];
  const body = document.getElementById('rewardsManageBody');
  if (rewardsManageCache.length === 0) {
    body.innerHTML = `<tr><td colspan="7" class="text-center text-muted py-3">ยังไม่มีรางวัล</td></tr>`;
    return;
  }
  body.innerHTML = rewardsManageCache.map(r => {
    const rid = escapeHtml(r.RewardID);
    return `
    <tr>
      <td>
        <img src="${escapeHtml(resolveRewardImage(r.RewardImage))}" alt="${escapeHtml(r.RewardName)}"
             style="width:44px;height:44px;object-fit:contain;border-radius:8px;background:var(--sky-1);padding:3px;"
             onerror="this.onerror=null;this.src='${PLACEHOLDER_IMG}'">
      </td>
      <td>${escapeHtml(r.RewardName)}<div class="small text-muted">${r.StartDate || r.EndDate ? escapeHtml((r.StartDate || 'ไม่กำหนด') + ' ถึง ' + (r.EndDate || 'ไม่กำหนด')) : ''}</div></td>
      <td>${r.RequiredStamps}</td>
      <td>${r.RemainingQuantity}</td>
      <td>${r.RedemptionCode ? `<code>${escapeHtml(r.RedemptionCode)}</code>` : '<span class="text-muted-light">—</span>'}</td>
      <td><span class="badge ${r.Status === 'Active' ? 'badge-status-active' : 'badge-status-rejected'}">${r.Status === 'Active' ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</span></td>
      <td>
        <button class="btn btn-sm btn-purple" title="แก้ไข" onclick="openRewardEditor('${rid}')"><i class="fa-solid fa-pen"></i></button>
        <button class="btn btn-sm btn-outline-primary" title="คัดลอก" onclick="openRewardEditor('${rid}', true)"><i class="fa-solid fa-copy"></i></button>
        <button class="btn btn-sm btn-outline-danger" onclick="toggleRewardStatus('${rid}')"><i class="fa-solid fa-power-off"></i></button>
      </td>
    </tr>`;
  }).join('');
}

let editorSeq = 0;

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
        // รายการใหม่: ไม่คัดลอกรหัสของแลกและช่วงเวลา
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

async function loadRedemptions() {
  const list = await API.getAllRedemptions();
  const body = document.getElementById('redemptionsBody');
  if (!list || list.length === 0) {
    body.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-3">ยังไม่มีคำขอแลกรางวัล</td></tr>`;
    return;
  }
  const statusClass = s => s === 'Approved' ? 'badge-status-active' : (s === 'Rejected' ? 'badge-status-rejected' : 'badge-status-pending');
  const statusLabel = s => s === 'Approved' ? 'อนุมัติแล้ว' : (s === 'Rejected' ? 'ถูกปฏิเสธ' : 'รอดำเนินการ');
  body.innerHTML = list.map(r => {
    const rid = escapeHtml(r.RedemptionID);
    return `
    <tr>
      <td>${escapeHtml(r.EmployeeName)} <span class="text-muted small">(${escapeHtml(r.EmployeeID)})</span></td>
      <td>${escapeHtml(r.RewardName)}</td>
      <td>${escapeHtml(r.RedemptionDate)}</td>
      <td>${r.UsedStamps}</td>
      <td><span class="badge ${statusClass(r.ApprovalStatus)}">${statusLabel(r.ApprovalStatus)}</span></td>
      <td>
        ${r.ApprovalStatus === 'Pending' ? `
          <button class="btn btn-sm btn-magic-gold" title="อนุมัติ" onclick="decideRedemption('${rid}','Approved')"><i class="fa-solid fa-check"></i></button>
          <button class="btn btn-sm btn-outline-danger" title="ปฏิเสธ" onclick="decideRedemption('${rid}','Rejected')"><i class="fa-solid fa-xmark"></i></button>
        ` : '<span class="text-muted small">—</span>'}
      </td>
    </tr>`;
  }).join('');
}

async function decideRedemption(redemptionId, status) {
  const msg = status === 'Rejected'
    ? 'ต้องการปฏิเสธคำขอนี้ใช่หรือไม่? ระบบจะคืนแสตมป์ให้พนักงานและคืนสต็อกรางวัลอัตโนมัติ'
    : 'ต้องการอนุมัติคำขอนี้ใช่หรือไม่? พนักงานจะเห็นรหัสของแลกทันที';
  if (!(await ask(msg))) return;

  showLoading('กำลังบันทึกผลการพิจารณา...');
  try {
    await API.approveRedemption(redemptionId, status);
    await Promise.all([loadRedemptions(), loadHrDashboard()]); // อัปเดตตัวเลข "รออนุมัติ" ด้วย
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

  document.getElementById('topEmployeesList').innerHTML = (stats.topEmployees || [])
    .map(e => `<li>${escapeHtml(e.name)} — <strong>${e.stamps}</strong> แสตมป์</li>`).join('') || '<li class="text-muted">ยังไม่มีข้อมูล</li>';

  document.getElementById('topRewardsList').innerHTML = (stats.topRewards || [])
    .map(r => `<li>${escapeHtml(r.name)} — แลกแล้ว <strong>${r.count}</strong> ครั้ง</li>`).join('') || '<li class="text-muted">ยังไม่มีข้อมูล</li>';

  document.getElementById('monthlySummaryBody').innerHTML = (stats.monthlySummary || [])
    .map(m => `<tr><td>${escapeHtml(m.month)}</td><td>${m.stamps}</td><td>${m.activities}</td></tr>`).join('')
    || '<tr><td colspan="3" class="text-center text-muted">ยังไม่มีข้อมูล</td></tr>';
}

// ย่อรูปในเครื่องก่อนส่ง เพื่อให้อัปโหลดและโหลดหน้าเร็ว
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
