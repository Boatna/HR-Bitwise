const API = (() => {
  const WEB_APP_URL = 'https://script.google.com/macros/s/AKfycbz7i-11z7RJ7gC3HQmXtKb1ALFymSpONujXzwFyyvVrp5xrSMY1RZ6Cop8jVEj6ABHoJg/exec';
  const SESSION_KEY = 'msp_session';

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
    alert(msg || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
    window.location.href = 'login.html';
  }

  // opts.manager = true  -> แนบ token ผู้ดูแลไปกับทุกคำสั่ง
  async function call(action, payload = {}, opts = {}) {
    if (WEB_APP_URL.indexOf('YOUR_DEPLOYMENT_ID') !== -1) {
      throw new Error('ยังไม่ได้ตั้งค่า WEB_APP_URL ใน js/api.js กรุณาใส่ URL ของ Apps Script Web App ที่ deploy แล้ว (ดู README.md ข้อ 3)');
    }
    const body = JSON.stringify(
      Object.assign({ action }, payload, opts.manager ? { token: getToken() } : {})
    );

    let response;
    try {
      response = await fetch(WEB_APP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body
      });
    } catch (err) {
      throw new Error('ไม่สามารถเชื่อมต่อกับระบบได้ กรุณาตรวจสอบอินเทอร์เน็ต หรือ URL ของ Apps Script');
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
      throw new Error(data.message || 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ');
    }
    return data.data;
  }

  const M = { manager: true };

  return {
    // ---- Auth ----
    loginEmployee: (employeeId) => call('getEmployee', { employeeId }),
    loginManager: (managerId, pin) => call('authenticateManager', { managerId, pin }),
    logoutManager: () => call('logoutManager', {}, M),

    // ---- Employee portal ----
    getEmployee: (employeeId) => call('getEmployee', { employeeId }),
    getStampHistory: (employeeId) => call('getStampHistory', { employeeId }),
    getRewards: () => call('getRewards'),
    redeemReward: (employeeId, rewardId) => call('redeemReward', { employeeId, rewardId }),
    getEmployeeDashboard: (employeeId) => call('getEmployeeDashboard', { employeeId }),
    getRedemptionHistory: (employeeId) => call('getRedemptionHistory', { employeeId }),

    // ---- HR / Manager portal (ต้องมี token) ----
    searchEmployees: (query) => call('searchEmployees', { query }, M),
    addStamp: (payload) => call('addStamp', payload, M),
    getAllRedemptions: () => call('getAllRedemptions', {}, M),
    approveRedemption: (redemptionId, status) =>
      call('approveRedemption', { redemptionId, status }, M),
    getRewardsAdmin: () => call('getRewardsAdmin', {}, M),
    createReward: (reward) => call('createReward', reward, M),
    updateReward: (reward) => call('updateReward', reward, M),
    disableReward: (rewardId) => call('disableReward', { rewardId }, M),
    getHrDashboard: () => call('getHrDashboard', {}, M)
  };
})();