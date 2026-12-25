const API = (() => {
  const WEB_APP_URL = 'https://script.google.com/macros/s/AKfycbxztnsh_bA-h-7W6Wnb4-INs2d5c8JWwsHwqlCV8zNRKTyxNpjh_43OsIBfDWYuY9DM3g/exec';
  const SESSION_KEY = 'msp_session';
  const AUTH_NOTICE_KEY = 'msp_auth_notice';
  const REQUEST_TIMEOUT_MS = 35000;

  function getToken() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      const s = raw ? JSON.parse(raw) : null;
      return s && s.token ? s.token : '';
    } catch (e) { return ''; }
  }

  let authRedirecting = false;
  function handleAuthExpired(msg) {
    if (authRedirecting) return;
    authRedirecting = true;
    sessionStorage.removeItem(SESSION_KEY);
    try {
      sessionStorage.setItem(AUTH_NOTICE_KEY, msg || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
    } catch (e) { /* ignore */ }
    window.location.href = 'login.html';
  }

  async function call(action, payload = {}, opts = {}) {
    if (WEB_APP_URL.indexOf('YOUR_DEPLOYMENT_ID') !== -1) {
      throw new Error('ยังไม่ได้ตั้งค่า WEB_APP_URL ใน js/api.js กรุณาใส่ URL ของ Apps Script Web App ที่ deploy แล้ว (ดู README.md ข้อ 3)');
    }
    const useAuth = Boolean(opts.auth || opts.manager);
    const body = JSON.stringify(
      Object.assign({ action }, payload, useAuth ? { token: getToken() } : {})
    );

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;

    let response;
    try {
      response = await fetch(WEB_APP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body,
        signal: controller ? controller.signal : undefined
      });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new Error('การเชื่อมต่อใช้เวลานานเกินไป กรุณาลองใหม่อีกครั้ง');
      }
      throw new Error('ไม่สามารถเชื่อมต่อกับระบบได้ กรุณาตรวจสอบอินเทอร์เน็ต หรือ URL ของ Apps Script');
    } finally {
      if (timer) clearTimeout(timer);
    }

    if (!response.ok) {
      throw new Error('เซิร์ฟเวอร์ตอบกลับผิดพลาด (HTTP ' + response.status + ')');
    }

    let data;
    try {
      data = await response.json();
    } catch (err) {
      throw new Error('รูปแบบข้อมูลที่ได้รับไม่ถูกต้อง (ตรวจสอบว่า deploy Apps Script เป็น "Anyone" และสร้าง version ใหม่แล้ว)');
    }

    if (!data.success) {
      if (data.code === 'AUTH' && action !== 'logoutManager') {
        handleAuthExpired(data.message);
      }
      const err = new Error(data.message || 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ');
      if (data.code) err.code = data.code;
      throw err;
    }
    return data.data;
  }

  const A = { auth: true };

  return {
    loginEmployee: (employeeId, pin) => call('employeeLogin', { employeeId, pin }),
    loginManager: (managerId, pin) => call('authenticateManager', { managerId, pin }),
    logoutManager: () => call('logoutManager', {}, A),
    getCategories: () => call('getCategories'),
    getActivities: () => call('getActivities'),
    getRewards: () => call('getRewards'),
    getEmployee: (employeeId) => call('getEmployee', { employeeId }, A),
    getStampHistory: (employeeId) => call('getStampHistory', { employeeId }, A),
    getEmployeeDashboard: (employeeId) => call('getEmployeeDashboard', { employeeId }, A),
    getRedemptionHistory: (employeeId) => call('getRedemptionHistory', { employeeId }, A),
    getBootstrapEmployee: (employeeId) => call('getBootstrapEmployee', { employeeId }, A),
    redeemReward: (employeeId, rewardId) => call('redeemReward', { employeeId, rewardId }, A),
    searchEmployees: (query) => call('searchEmployees', { query }, A),
    addStamp: (payload) => call('addStamp', payload, A),
    addStampBulk: (payload) => call('addStampBulk', payload, A),
    getGrants: () => call('getGrants', {}, A),
    cancelGrant: (row, key, reason) => call('cancelGrant', { row, key, reason }, A),
    getEmployeeList: () => call('getEmployeeList', {}, A),
    uploadImage: (data) => call('uploadImage', { data }, A),
    getAllRedemptions: () => call('getAllRedemptions', {}, A),
    approveRedemption: (redemptionId, status, reason) =>
      call('approveRedemption', { redemptionId, status, reason }, A),
    getRewardsAdmin: () => call('getRewardsAdmin', {}, A),
    createReward: (reward) => call('createReward', reward, A),
    updateReward: (reward) => call('updateReward', reward, A),
    disableReward: (rewardId) => call('disableReward', { rewardId }, A),
    getHrDashboard: () => call('getHrDashboard', {}, A),
    saveCategory: (category) => call('saveCategory', category, A),
    saveActivity: (activity) => call('saveActivity', activity, A),
    setEmployeePin: (employeeId, pin) => call('setEmployeePin', { employeeId, pin }, A),
    createEmployee: (employee) => call('createEmployee', employee, A),
    updateEmployee: (employee) => call('updateEmployee', employee, A),
    deleteEmployee: (employeeId) => call('deleteEmployee', { employeeId }, A)
  };
})();
