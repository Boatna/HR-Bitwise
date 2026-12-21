const OFFLINE_KEY = 'fl_offline_queue';
let offlineSyncing = false;

function readQueue() {
  try { return JSON.parse(localStorage.getItem(OFFLINE_KEY) || '[]'); } catch (e) { return []; }
}
function writeQueue(q) {
  try {
    if (q.length) localStorage.setItem(OFFLINE_KEY, JSON.stringify(q));
    else localStorage.removeItem(OFFLINE_KEY);
  } catch (e) { console.warn('writeQueue error', e); }
}

function saveOfflineQueue(payload) {
  const q = readQueue();
  if (!q.some(x => x.data && x.data.submitId === payload.data.submitId)) {
    q.push(payload);
    writeQueue(q);
  }
}

const REJECTED_KEY = 'fl_offline_rejected';
const MAX_TRIES = 5;

async function syncOfflineQueue() {
  if (offlineSyncing || !navigator.onLine || !TOKEN) return;
  offlineSyncing = true;
  const uid = USER_ID;
  try {
    const mine = readQueue().filter(x => (x.userId || uid) === uid);
    let sent = 0, rejected = 0;
    for (const item of mine) {
      if (!TOKEN || USER_ID !== uid) break;
      const r = await apiPost('submitCheck', { token: TOKEN, data: item.data });
      if (!r.ok && (r.network || r.code === 'AUTH')) break;
      // อ่านคิวใหม่ทุกครั้ง เพื่อไม่ทับรายการที่ถูกเพิ่มระหว่างรอเซิร์ฟเวอร์
      const q = readQueue();
      const i = q.findIndex(x => x.data.submitId === item.data.submitId);
      if (i < 0) continue;
      if (r.ok) {
        sent++;
        q.splice(i, 1);
      } else {
        q[i].tries = (q[i].tries || 0) + 1;
        q[i].lastError = r.error || r.msg || '';
        if (q[i].tries >= MAX_TRIES) {
          // ไม่ลบทิ้ง: ย้ายไปเก็บแยกไว้ให้กู้คืนได้
          try {
            const bad = JSON.parse(localStorage.getItem(REJECTED_KEY) || '[]');
            bad.push(q[i]);
            localStorage.setItem(REJECTED_KEY, JSON.stringify(bad));
            q.splice(i, 1);
            rejected++;
          } catch (e) { console.warn('keep rejected error', e); }
        }
      }
      writeQueue(q);
    }
    if (sent) toast(_t('syncDone', { n: sent }), 4000);
    if (rejected) toast(_t('syncRejected', { n: rejected }), 6000);
  } catch (e) {
    console.warn('syncOfflineQueue error', e);
  } finally {
    offlineSyncing = false;
  }
}
