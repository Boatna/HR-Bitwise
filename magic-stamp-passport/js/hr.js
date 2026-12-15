let hrSession;
let rewardsManageCache = [];
let grantEmployeePreviewData = null;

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
  document.getElementById('grantAmount').addEventListener('input', renderGrantPreview);

  let debounce;
  document.getElementById('grantEmployeeId').addEventListener('input', (e) => {
    clearTimeout(debounce);
    const val = e.target.value.trim();
    const preview = document.getElementById('grantEmployeePreview');
    grantEmployeePreviewData = null;
    if (!val) { preview.textContent = ''; return; }
    preview.innerHTML = `<span class="text-muted-light"><i class="fa-solid fa-spinner fa-spin"></i> กำลังตรวจสอบ...</span>`;
    debounce = setTimeout(async () => {
      try {
        const emp = await API.getEmployee(val);
        // กันผลลัพธ์เก่าทับผลลัพธ์ใหม่ (ผู้ใช้พิมพ์ต่อระหว่างรอ)
        if (document.getElementById('grantEmployeeId').value.trim() !== val) return;
        grantEmployeePreviewData = emp;
        renderGrantPreview();
      } catch (err) {
        if (document.getElementById('grantEmployeeId').value.trim() !== val) return;
        grantEmployeePreviewData = null;
        preview.innerHTML = `<span class="text-danger"><i class="fa-solid fa-circle-xmark"></i> ไม่พบพนักงาน</span>`;
      }
    }, 450);
  });

  const field = document.getElementById('sparkleField');
  for (let i = 0; i < 20; i++) {
    const s = document.createElement('div');
    s.className = 'sparkle';
    s.style.left = Math.random() * 100 + '%';
    s.style.top = Math.random() * 100 + '%';
    s.style.animationDelay = (Math.random() * 3) + 's';
    field.appendChild(s);
  }

  showLoading('กำลังเปิดห้องควบคุมเวทมนตร์...');
  try {
    await Promise.all([loadHrDashboard(), loadRewardsManage(), loadRedemptions()]);
  } catch (err) {
    alert(err.message);
  } finally {
    hideLoading();
  }
});

function renderGrantPreview() {
  const preview = document.getElementById('grantEmployeePreview');
  if (!grantEmployeePreviewData) return;

  const emp = grantEmployeePreviewData;
  const amountRaw = document.getElementById('grantAmount').value;
  const amount = Number(amountRaw);
  const hasValidAmount = amountRaw !== '' && !isNaN(amount) && amount > 0;
  const current = Number(emp.TotalStamps) || 0;

  if (hasValidAmount) {
    const newTotal = current + amount;
    preview.innerHTML = `
      <span class="text-success">
        <i class="fa-solid fa-circle-check"></i> ${escapeHtml(emp.FullName)} — ${escapeHtml(emp.Department)}
      </span><br>
      <span class="text-muted-light">แสตมป์ปัจจุบัน: <strong>${current}</strong> ➜ หลังบันทึก: <strong class="text-success">${newTotal}</strong> (+${amount})</span>
    `;
  } else {
    preview.innerHTML = `<span class="text-success"><i class="fa-solid fa-circle-check"></i> ${escapeHtml(emp.FullName)} — ${escapeHtml(emp.Department)} (แสตมป์ปัจจุบัน: ${current})</span>`;
  }
}

async function switchTab(tab) {
  document.querySelectorAll('#hrTabs .nav-link').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-pane').forEach(p => p.classList.add('d-none'));
  document.getElementById('tab-' + tab).classList.remove('d-none');
  try {
    if (tab === 'analytics') await loadHrDashboard();
    if (tab === 'redemptions') await loadRedemptions();
    if (tab === 'rewards') await loadRewardsManage();
  } catch (err) {
    alert(err.message);
  }
}

async function submitGrantStamp(e) {
  e.preventDefault();
  const payload = {
    employeeId: document.getElementById('grantEmployeeId').value.trim(),
    activityName: document.getElementById('grantActivity').value.trim(),
    stampAmount: Number(document.getElementById('grantAmount').value),
    remark: document.getElementById('grantRemark').value.trim()
    // ผู้ให้แสตมป์: เซิร์ฟเวอร์ดึงจาก token เอง
  };

  if (!Number.isInteger(payload.stampAmount) || payload.stampAmount <= 0) {
    showAlert('grantAlertBox', 'จำนวนแสตมป์ต้องเป็นจำนวนเต็มที่มากกว่า 0', 'danger');
    return;
  }

  const submitBtn = document.querySelector('#grantStampForm button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;
  showLoading('กำลังประทับตราเวทมนตร์...');
  try {
    await API.addStamp(payload);
    hideLoading();
    showAlert('grantAlertBox', `มอบแสตมป์ ${payload.stampAmount} ดวง ให้พนักงาน ${payload.employeeId} สำเร็จ!`, 'success');
    document.getElementById('grantStampForm').reset();
    document.getElementById('grantEmployeePreview').textContent = '';
    grantEmployeePreviewData = null;
    loadHrDashboard().catch(err => console.error(err));
  } catch (err) {
    hideLoading();
    showAlert('grantAlertBox', err.message, 'danger');
  } finally {
    if (submitBtn) submitBtn.disabled = false;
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
      <td>${escapeHtml(r.RewardName)}</td>
      <td>${r.RequiredStamps}</td>
      <td>${r.RemainingQuantity}</td>
      <td>${r.RedemptionCode ? `<code>${escapeHtml(r.RedemptionCode)}</code>` : '<span class="text-muted-light">—</span>'}</td>
      <td><span class="badge ${r.Status === 'Active' ? 'badge-status-active' : 'badge-status-rejected'}">${r.Status === 'Active' ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</span></td>
      <td>
        <button class="btn btn-sm btn-purple" onclick="openRewardEditor('${rid}')"><i class="fa-solid fa-pen"></i></button>
        <button class="btn btn-sm btn-outline-danger" onclick="toggleRewardStatus('${rid}')"><i class="fa-solid fa-power-off"></i></button>
      </td>
    </tr>`;
  }).join('');
}

function openRewardEditor(rewardId) {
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
    }
  }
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
    rewardName: document.getElementById('rewardNameField').value.trim(),
    description: document.getElementById('rewardDescField').value.trim(),
    requiredStamps: Number(document.getElementById('rewardStampsField').value),
    remainingQuantity: Number(document.getElementById('rewardQtyField').value),
    redemptionCode: document.getElementById('rewardCodeField').value.trim(),
    rewardImage: document.getElementById('rewardImageField').value.trim(),
    status: document.getElementById('rewardStatusField').value
  };

  if (!payload.rewardName) { alert('กรุณาระบุชื่อรางวัล'); return; }
  if (!Number.isInteger(payload.requiredStamps) || payload.requiredStamps < 1) { alert('แสตมป์ที่ใช้แลกต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป'); return; }
  if (!Number.isInteger(payload.remainingQuantity) || payload.remainingQuantity < 0) { alert('จำนวนคงเหลือต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป'); return; }

  const saveBtn = document.getElementById('saveRewardBtn');
  if (saveBtn) saveBtn.disabled = true;
  showLoading('กำลังบันทึกรางวัล...');
  try {
    if (rewardId) { await API.updateReward(payload); } else { await API.createReward(payload); }
    bootstrap.Modal.getOrCreateInstance(document.getElementById('rewardModal')).hide();
    await loadRewardsManage();
  } catch (err) {
    alert(err.message);
  } finally {
    hideLoading();
    if (saveBtn) saveBtn.disabled = false;
  }
}

async function toggleRewardStatus(rewardId) {
  if (!confirm('ต้องการเปลี่ยนสถานะรางวัลนี้ใช่หรือไม่?')) return;
  showLoading('กำลังอัปเดต...');
  try {
    await API.disableReward(rewardId);
    await loadRewardsManage();
  } catch (err) {
    alert(err.message);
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
  if (!confirm(msg)) return;

  showLoading('กำลังบันทึกผลการพิจารณา...');
  try {
    await API.approveRedemption(redemptionId, status);
    await Promise.all([loadRedemptions(), loadHrDashboard()]); // อัปเดตตัวเลข "รออนุมัติ" ด้วย
  } catch (err) {
    alert(err.message);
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