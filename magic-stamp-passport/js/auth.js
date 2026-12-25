const Session = {
  KEY: 'msp_session',
  save(session) { sessionStorage.setItem(this.KEY, JSON.stringify(session)); },
  get() {
    try {
      const raw = sessionStorage.getItem(this.KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  },
  clear() { sessionStorage.removeItem(this.KEY); },
  requireEmployee() {
    const s = this.get();
    if (!s || s.role !== 'employee' || !s.token) {
      window.location.href = 'login.html';
      return null;
    }
    return s;
  },
  requireManager() {
    const s = this.get();
    if (!s || s.role !== 'manager' || !s.token) {
      window.location.href = 'login.html';
      return null;
    }
    return s;
  }
};

document.addEventListener('DOMContentLoaded', () => {
  const roleEmployeeBtn = document.getElementById('roleEmployeeBtn');
  const roleManagerBtn = document.getElementById('roleManagerBtn');
  const employeeForm = document.getElementById('employeeLoginForm');
  const managerForm = document.getElementById('managerLoginForm');

  if (!roleEmployeeBtn) return;

  try {
    const notice = sessionStorage.getItem('msp_auth_notice');
    if (notice) {
      sessionStorage.removeItem('msp_auth_notice');
      showAlert('authNoticeBox', notice, 'warning');
    }
  } catch (e) { /* ignore */ }

  document.querySelectorAll('.toggle-pin-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.target);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.innerHTML = show ? '<i class="fa-regular fa-eye-slash"></i>' : '<i class="fa-regular fa-eye"></i>';
    });
  });

  function setRole(role) {
    const isEmployee = role === 'employee';
    roleEmployeeBtn.classList.toggle('btn-magic-gold', isEmployee);
    roleEmployeeBtn.classList.toggle('btn-magic-outline', !isEmployee);
    roleManagerBtn.classList.toggle('btn-magic-gold', !isEmployee);
    roleManagerBtn.classList.toggle('btn-magic-outline', isEmployee);
    employeeForm.classList.toggle('d-none', !isEmployee);
    managerForm.classList.toggle('d-none', isEmployee);
  }
  roleEmployeeBtn.addEventListener('click', () => setRole('employee'));
  roleManagerBtn.addEventListener('click', () => setRole('manager'));
  setRole('employee');

  employeeForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const employeeId = document.getElementById('employeeIdInput').value.trim();
    const pin = document.getElementById('employeePinInput').value.trim();
    if (!employeeId || !pin) return;
    const submitBtn = employeeForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    showLoading('กำลังตรวจสอบรหัสพนักงานและ PIN...');
    try {
      const employee = await API.loginEmployee(employeeId, pin);
      Session.save({
        role: 'employee',
        employeeId: employee.EmployeeID,
        name: employee.FullName,
        token: employee.Token || ''
      });
      window.location.href = 'employee.html';
    } catch (err) {
      hideLoading();
      if (submitBtn) submitBtn.disabled = false;
      document.getElementById('employeePinInput').value = '';
      showAlert('employeeAlertBox', err.message, 'danger');
    }
  });

  managerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const managerId = document.getElementById('managerIdInput').value.trim();
    const pin = document.getElementById('managerPinInput').value.trim();
    if (!managerId || !pin) return;
    const submitBtn = managerForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    showLoading('กำลังตรวจสอบสิทธิ์ผู้ดูแล...');
    try {
      const manager = await API.loginManager(managerId, pin);
      Session.save({
        role: 'manager',
        managerId: manager.ManagerID,
        name: manager.FullName,
        approverType: manager.ApproverType,
        token: manager.Token
      });
      window.location.href = 'hr.html';
    } catch (err) {
      hideLoading();
      if (submitBtn) submitBtn.disabled = false;
      document.getElementById('managerPinInput').value = '';
      showAlert('managerAlertBox', err.message, 'danger');
    }
  });
});

async function logout() {
  const s = Session.get();
  if (s && s.token) {
    try {
      await Promise.race([
        API.logoutManager(),
        new Promise(resolve => setTimeout(resolve, 1500))
      ]);
    } catch (e) { /* ignore */ }
  }
  Session.clear();
  window.location.href = 'login.html';
}
