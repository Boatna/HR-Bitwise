/* js/dashboard.js — หน้า Dashboard */
let dashForklifts = [];
let dashFilter = 'all';
let dashQuery = '';
let dashBound = false;

function bindDashControls() {
  if (dashBound) return;
  dashBound = true;
  const filters = $('dashFilters');
  if (filters) {
    filters.onclick = e => {
      const btn = e.target.closest('[data-df]');
      if (!btn) return;
      dashFilter = btn.dataset.df || 'all';
      filters.querySelectorAll('[data-df]').forEach(b => b.classList.toggle('on', b === btn));
      renderDashGrid();
    };
  }
  const search = $('dashSearch');
  if (search) {
    search.oninput = e => {
      dashQuery = (e.target.value || '').trim().toLowerCase();
      renderDashGrid();
    };
  }
}

function dashTag(s) {
  return `<span class="tag ${esc(s)}">${s === 'OK' ? _t('tagOk') : s === 'NG' ? _t('tagNg') : _t('tagPend')}</span>`;
}

function renderDashGrid() {
  const grid = $('mgrid');
  if (!grid) return;
  const list = dashForklifts.filter(m => {
    if (dashFilter === 'pending' && m.checkedToday) return false;
    if (dashFilter === 'checked' && !m.checkedToday) return false;
    if (dashFilter === 'ng' && m.status !== 'NG') return false;
    if (dashQuery) {
      const hay = [m.id, m.name, m.loc, m.owner, m.vehicleType, m.by, m.dept, _tr(m.dept)].join(' ').toLowerCase();
      if (!hay.includes(dashQuery)) return false;
    }
    return true;
  });

  if (!list.length) {
    grid.innerHTML = `<div class="dash-empty">${esc(_t('dashNoMatch'))}</div>`;
    return;
  }

  grid.innerHTML = list.map(m => {
    const ki = typeInfo(m);
    return `
      <div class="mc ${esc(m.status)}">
        <div class="mc-top">
          <h3>${esc(_tr(m.name))}</h3>
          <span class="badge-tag ${esc(ki.badge)}">${esc(ki.icon)} ${esc(_tr(ki.label) || _t('noType'))}</span>
        </div>
        <small><b>${esc(m.id)}</b> · ${esc(_tr(m.loc))}</small>
        <small>${esc(_t('ownerLbl'))}: ${esc(m.owner)} · ${esc(_t('capLbl'))}: ${esc(m.capacity || '-')}</small>
        <p>
          ${dashTag(m.status)}
          ${m.checkedToday ? '<span class="today">' + _t('checkedToday') + '</span>' : '<span class="today" style="color:var(--mute)">' + _t('notChecked') + '</span>'}
        </p>
        <p style="font-size:12px; color:var(--mute);">${esc(_t('lastLbl'))} ${esc(m.last || '-')}${m.by ? ' · ' + esc(m.by) : ''}</p>
        ${m.ng ? `<p class="mc-ng-note">${esc(_t('ngPoints'))} ${esc(m.ng)}</p>` : ''}
      </div>`;
  }).join('');
}

async function loadDash() {
  bindDashControls();
  const r = await apiPost('getDashboard', { token: TOKEN });
  if (!(r.ok && r.data)) {
    if (r.code !== 'AUTH') toast(_tr(r.error || _t('loadStatsFail')), 5000);
    return;
  }

  try {
    const d = r.data;
    const series = d.series || [];

    $('kTotal').textContent = d.total || 0;
    $('kNg').textContent = d.ngToday || 0;
    $('kPend').textContent = d.pending || 0;

    const okCount = series.reduce((a, s) => a + (s.ok || 0), 0);
    const ngCount = series.reduce((a, s) => a + (s.ng || 0), 0);
    const totalAll = okCount + ngCount;
    const rate = totalAll ? Math.round((okCount / totalAll) * 100) : 0;

    $('kRate').textContent = totalAll ? rate + '%' : '-';
    $('ringTxt').textContent = totalAll ? rate + '%' : '-';
    $('ring').style.setProperty('--p', rate);
    $('ring').style.background = totalAll ? '' : '#cbd5e1';

    const maxVal = Math.max(1, ...series.map(s => (s.ok || 0) + (s.ng || 0)));
    $('bars').innerHTML = series.map(s => {
      const sum = (s.ok || 0) + (s.ng || 0);
      return `
        <div class="bar">
          <span>${sum || ''}</span>
          <i class="n" style="height:${(s.ng || 0) / maxVal * 100}%" title="NG: ${s.ng || 0}"></i>
          <i class="o" style="height:${(s.ok || 0) / maxVal * 100}%" title="OK: ${s.ok || 0}"></i>
          ${esc(s.d)}
        </div>`;
    }).join('');

    dashForklifts = d.forklifts || [];
    renderDashGrid();

    const recent = d.recent || [];
    $('tRecent').innerHTML = `
      <tr>
        <th>${_t('thTime')}</th>
        <th>${_t('thBy')}</th>
        <th>${_t('thFl')}</th>
        <th>${_t('thResult')}</th>
        <th>${_t('thNg')}</th>
      </tr>` + (recent.length ? recent.map(x => `
      <tr>
        <td>${esc(x.t)}</td>
        <td>${esc(x.by)}</td>
        <td><b>${esc(x.forkliftId || '')}</b>${x.forkliftId ? '<br>' : ''}<span style="font-size:12px;color:var(--mute)">${esc(_tr(x.forklift))}</span></td>
        <td>${dashTag(x.status)}</td>
        <td>${x.ng ? `<b style="color:var(--ng)">[${esc(x.ng)}]</b> ` : ''}${esc(x.note || '-')}</td>
      </tr>`).join('') : `
      <tr><td colspan="5" style="text-align:center; padding:20px; color:var(--mute);">${_t('noHistory')}</td></tr>`);
  } catch (err) {
    console.error(err);
    toast(_t('showStatsFail'));
  }
}
