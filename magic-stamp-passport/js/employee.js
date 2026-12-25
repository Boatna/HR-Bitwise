const LEVELS = [
  { name: 'Beginner',    th: 'นักสะสมมือใหม่',       min: 0,    icon: 'fa-compass' },
  { name: 'Collector',   th: 'นักสะสม',              min: 10,   icon: 'fa-star' },
  { name: 'Curator',     th: 'ภัณฑารักษ์',           min: 25,   icon: 'fa-map' },
  { name: 'Connoisseur', th: 'ผู้เชี่ยวชาญ',         min: 50,   icon: 'fa-shield-heart' },
  { name: 'Grandmaster', th: 'ปรมาจารย์แห่งการสะสม', min: 100,  icon: 'fa-crown' },
  { name: 'Luminary',    th: 'ผู้ทรงคุณวุฒิ',        min: 300,  icon: 'fa-gem' },
  { name: 'Legend',      th: 'ตำนาน',                min: 500,  icon: 'fa-meteor' },
  { name: 'Mythic',      th: 'ผู้วิเศษ',             min: 1000, icon: 'fa-award' }
];

const STAMPS_PER_BOOK_PAGE = 9;

let session = null;
let categoriesCache = DEFAULT_STAMP_CATEGORIES.slice();
let categorySummaryCache = [];
let rewardsCache = [];
let employeeCache = null;
let rawStampHistory = [];
let stampGrantEntries = [];
let stampbookEntries = [];
let redemptionHistoryCache = [];
let stampbookPages = [];
let spreadIndex = 0;
let totalSpreadsCache = 1;
let isFlipping = false;
let pendingRewardId = null;
let lastMobileSingleState = null;
let activeCategoryFilter = 'ALL';
let activeRewardFilter = 'all';

function getLevelInfo(stamps) {
  let current = LEVELS[0];
  let next = null;
  for (let i = 0; i < LEVELS.length; i++) {
    if (stamps >= LEVELS[i].min) {
      current = LEVELS[i];
      next = LEVELS[i + 1] || null;
    }
  }
  return { current, next };
}

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isMobileSingle() {
  return window.innerWidth < 768;
}

function applyBootstrapPayload(data) {
  employeeCache = data.employee;
  categoriesCache = (data.categories && data.categories.length) ? data.categories : DEFAULT_STAMP_CATEGORIES.slice();
  categorySummaryCache = data.categorySummary || [];
  rewardsCache = data.rewards || [];
  rawStampHistory = data.stampHistory || [];
  redemptionHistoryCache = data.redemptionHistory || [];

  renderProfile();
  renderDashboardStats(data.dashboard || {});
  processStampHistory();
  renderCategorySummary();
  renderCategoryFilterControls();
  renderStampbook();
  renderStampHistoryList();
  renderRewards();
  renderRedemptionHistory();
}

async function loadAllEmployeeData() {
  try {
    const boot = await API.getBootstrapEmployee(session.employeeId);
    applyBootstrapPayload(boot);
  } catch (err) {
    // Fallback for older Code.gs deployments without getBootstrapEmployee
    if (String(err.message || '').indexOf('ไม่รู้จัก action') === -1) throw err;
    const [emp, rewards, history, redemptions, dash] = await Promise.all([
      API.getEmployee(session.employeeId),
      API.getRewards(),
      API.getStampHistory(session.employeeId),
      API.getRedemptionHistory(session.employeeId),
      API.getEmployeeDashboard(session.employeeId)
    ]);
    applyBootstrapPayload({
      employee: emp,
      categories: DEFAULT_STAMP_CATEGORIES.slice(),
      categorySummary: dash.categorySummary || [],
      rewards: rewards,
      stampHistory: history,
      redemptionHistory: redemptions,
      dashboard: dash
    });
  }
}

function renderProfile() {
  if (!employeeCache) return;
  document.getElementById('empName').textContent = employeeCache.FullName || 'ไม่ระบุชื่อ';
  document.getElementById('empMeta').textContent = [employeeCache.Position, employeeCache.Department, employeeCache.Plant]
    .filter(Boolean).join(' · ');

  const stamps = Number(employeeCache.TotalStamps) || 0;
  document.getElementById('stampCount').textContent = stamps;
  document.getElementById('statTotalStamps').textContent = stamps;

  const { current, next } = getLevelInfo(stamps);
  document.getElementById('levelBadge').innerHTML =
    `<i class="fa-solid ${escapeHtml(current.icon)}"></i> ${escapeHtml(current.th)} (${escapeHtml(current.name)})`;

  let pct = 100;
  let hint = 'คุณไปถึงระดับสูงสุดแล้ว!';
  if (next) {
    const span = next.min - current.min;
    pct = Math.min(100, Math.round(((stamps - current.min) / span) * 100));
    hint = `อีก ${next.min - stamps} แสตมป์ สู่ระดับ "${next.th}"`;
  }
  document.getElementById('journeyFill').style.width = pct + '%';
  document.getElementById('nextLevelHint').textContent = hint;
}

function renderDashboardStats(stats) {
  document.getElementById('statTotalStamps').textContent = stats.totalStamps ?? (employeeCache ? employeeCache.TotalStamps : 0) ?? 0;
  document.getElementById('statActivities').textContent = stats.totalActivities || 0;
  document.getElementById('statRedeemed').textContent = stats.totalRedeemed || 0;
}

function processStampHistory() {
  const chronological = (rawStampHistory || []).slice().reverse();
  const grantEntries = [];
  const collected = [];
  let totalUsed = 0;

  chronological.forEach(item => {
    const amount = Math.trunc(Number(item.StampAmount) || 0);
    if (amount < 0 || String(item.GrantedBy || '').indexOf('System') === 0) {
      totalUsed -= amount;
      return;
    }
    const meta = getCategoryMeta(item.CategoryID, categoriesCache);
    const enriched = {
      ...item,
      CategoryID: item.CategoryID || meta.CategoryID,
      CategoryName: item.CategoryName || meta.CategoryName,
      ColorHex: item.ColorHex || meta.ColorHex,
      BadgeBgHex: item.BadgeBgHex || meta.BadgeBgHex,
      IconClass: item.IconClass || meta.IconClass,
      StampImage: item.StampImage || meta.StampImage,
      StampAmount: amount
    };
    grantEntries.push(enriched);

    // Split each granted stamp into an individual stamp slot across pages
    for (let i = 0; i < amount; i++) {
      collected.push({
        ...enriched,
        StampAmount: 1,
        grantTotal: amount,
        stampIndexInGrant: i + 1,
        used: false
      });
    }
  });

  const usedCount = Math.max(0, totalUsed);
  collected.forEach((stamp, idx) => {
    stamp.used = idx < usedCount;
  });

  stampGrantEntries = grantEntries.reverse();
  stampbookEntries = collected.reverse();

  // Compute category summary locally if backend didn't provide it
  if (!categorySummaryCache.length) {
    const byCat = {};
    categoriesCache.forEach(c => {
      byCat[c.CategoryID] = { ...c, stamps: 0, activities: 0 };
    });
    grantEntries.forEach(e => {
      const cid = e.CategoryID || 'GENERAL';
      if (!byCat[cid]) byCat[cid] = { ...getCategoryMeta(cid, categoriesCache), stamps: 0, activities: 0 };
      byCat[cid].stamps += e.StampAmount;
      byCat[cid].activities += 1;
    });
    categorySummaryCache = Object.values(byCat);
  }
}

function renderCategorySummary() {
  const row = document.getElementById('categorySummaryRow');
  if (!row) return;
  const items = categorySummaryCache.length ? categorySummaryCache : categoriesCache.map(c => ({ ...c, stamps: 0, activities: 0 }));

  row.innerHTML = items.map(c => {
    const isActive = activeCategoryFilter === c.CategoryID;
    const imgSrc = resolveStampImage(c.StampImage, c.CategoryID, categoriesCache);
    return `
      <button type="button"
              class="category-summary-card${isActive ? ' is-active' : ''}"
              data-category-id="${escapeHtml(c.CategoryID)}"
              style="--cat-color:${escapeHtml(c.ColorHex || '#1C6FB0')}; --cat-bg:${escapeHtml(c.BadgeBgHex || '#E0F2FE')};">
        <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(c.CategoryName)}" class="cat-mini-stamp"
             onerror="this.src='${STAMP_IMAGE_DEFAULT}'">
        <div class="cat-card-info">
          <div class="cat-card-name">${escapeHtml(c.CategoryName)}</div>
          <div class="cat-card-count"><strong>${Number(c.stamps) || 0}</strong> แสตมป์ · ${Number(c.activities) || 0} ครั้ง</div>
        </div>
      </button>`;
  }).join('');
}

function renderCategoryFilterControls() {
  const bar = document.getElementById('stampbookFilterBar');
  const select = document.getElementById('historyCategorySelect');
  const items = categorySummaryCache.length ? categorySummaryCache : categoriesCache.map(c => ({ ...c, stamps: 0 }));

  if (bar) {
    const totalCount = stampbookEntries.length;
    bar.innerHTML = `
      <button type="button" class="cat-filter-chip${activeCategoryFilter === 'ALL' ? ' is-active' : ''}" data-category-id="ALL">
        <i class="fa-solid fa-border-all"></i> ทั้งหมด <span class="chip-count">${totalCount}</span>
      </button>` +
      items.map(c => `
        <button type="button"
                class="cat-filter-chip${activeCategoryFilter === c.CategoryID ? ' is-active' : ''}"
                data-category-id="${escapeHtml(c.CategoryID)}"
                style="--cat-color:${escapeHtml(c.ColorHex || '#1C6FB0')}; --cat-bg:${escapeHtml(c.BadgeBgHex || '#E0F2FE')};">
          <i class="fa-solid ${escapeHtml(c.IconClass || 'fa-stamp')}"></i>
          ${escapeHtml(c.CategoryName)}
          <span class="chip-count">${Number(c.stamps) || 0}</span>
        </button>`).join('');
  }

  if (select) {
    const current = select.value;
    select.innerHTML = '<option value="">ทุกหมวดหมู่</option>' +
      items.map(c => `<option value="${escapeHtml(c.CategoryID)}">${escapeHtml(c.CategoryName)}</option>`).join('');
    select.value = current;
  }
}

function setCategoryFilter(categoryId) {
  activeCategoryFilter = categoryId || 'ALL';
  spreadIndex = 0;
  const select = document.getElementById('historyCategorySelect');
  if (select) select.value = activeCategoryFilter === 'ALL' ? '' : activeCategoryFilter;
  renderCategorySummary();
  renderCategoryFilterControls();
  renderStampbook();
  renderStampHistoryList();
}

function getFilteredStampEntries() {
  if (activeCategoryFilter === 'ALL') return stampbookEntries;
  return stampbookEntries.filter(e => String(e.CategoryID).toUpperCase() === activeCategoryFilter);
}

function renderStampHistoryList() {
  const listEl = document.getElementById('stampHistoryList');
  if (!listEl) return;
  const q = (document.getElementById('historySearchInput')?.value || '').trim().toLowerCase();
  const catFilter = document.getElementById('historyCategorySelect')?.value || '';

  const filtered = stampGrantEntries.filter(d => {
    const matchCat = !catFilter || String(d.CategoryID).toUpperCase() === catFilter;
    const matchText = !q ||
      String(d.ActivityName || '').toLowerCase().includes(q) ||
      String(d.CategoryName || '').toLowerCase().includes(q) ||
      String(d.Remark || '').toLowerCase().includes(q);
    return matchCat && matchText;
  });

  listEl.innerHTML = filtered.map(d => {
    const imgSrc = resolveStampImage(d.StampImage, d.CategoryID, categoriesCache);
    return `
      <li>
        <div class="d-flex align-items-center gap-2 min-w-0">
          <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(d.CategoryName)}" class="history-stamp-thumb"
               onerror="this.src='${STAMP_IMAGE_DEFAULT}'">
          <div class="min-w-0">
            <div class="d-flex flex-wrap align-items-center gap-1">
              <span class="cat-badge" style="--cat-color:${escapeHtml(d.ColorHex)}; --cat-bg:${escapeHtml(d.BadgeBgHex)};">
                ${escapeHtml(d.CategoryName)}
              </span>
              <strong>${escapeHtml(d.ActivityName || 'กิจกรรม')}</strong>
            </div>
            <small>${escapeHtml(d.DateTime)}${d.GrantedBy ? ' · โดย ' + escapeHtml(d.GrantedBy) : ''}</small>
          </div>
        </div>
        <b class="flex-shrink-0">+${Number(d.StampAmount)}</b>
      </li>`;
  }).join('') || '<li class="text-muted">ไม่พบประวัติแสตมป์ที่ตรงกับเงื่อนไข</li>';
}

function buildStampbookPages() {
  const filtered = getFilteredStampEntries();
  const pages = [{ type: 'cover' }, { type: 'summary' }];

  if (!filtered.length) {
    pages.push({ type: 'empty' });
  } else {
    const totalStampPages = Math.ceil(filtered.length / STAMPS_PER_BOOK_PAGE);
    for (let p = 0; p < totalStampPages; p++) {
      pages.push({
        type: 'stamps',
        pageNumber: p + 1,
        items: filtered.slice(p * STAMPS_PER_BOOK_PAGE, p * STAMPS_PER_BOOK_PAGE + STAMPS_PER_BOOK_PAGE)
      });
    }
  }

  pages.push({ type: 'back' });
  return pages;
}

function renderStampbook() {
  const leftEl = document.getElementById('stampPageLeftGrid');
  const rightEl = document.getElementById('stampPageRightGrid');
  const leftHeader = document.getElementById('stampPageLeftHeader');
  const rightHeader = document.getElementById('stampPageRightHeader');
  const indicatorEl = document.getElementById('pageIndicator');
  const prevBtn = document.getElementById('prevPageBtn');
  const nextBtn = document.getElementById('nextPageBtn');
  const spreadEl = document.querySelector('.stampbook-spread');
  const countEl = document.getElementById('stampbookFilterCount');

  const filtered = getFilteredStampEntries();
  if (countEl) {
    const totalPages = filtered.length ? Math.ceil(filtered.length / STAMPS_PER_BOOK_PAGE) : 0;
    const label = activeCategoryFilter === 'ALL'
      ? 'ทุกหมวดหมู่'
      : getCategoryMeta(activeCategoryFilter, categoriesCache).CategoryName;
    countEl.textContent = totalPages ? `${label}: ${filtered.length} ดวง (${totalPages} หน้า)` : `${label}: 0 ดวง`;
  }

  stampbookPages = buildStampbookPages();
  const mobileSingle = isMobileSingle();
  const pagesPerView = mobileSingle ? 1 : 2;
  totalSpreadsCache = Math.ceil(stampbookPages.length / pagesPerView);
  spreadIndex = Math.min(Math.max(spreadIndex, 0), totalSpreadsCache - 1);

  if (spreadEl) spreadEl.classList.toggle('is-mobile-single', mobileSingle);

  if (mobileSingle) {
    const page = stampbookPages[spreadIndex];
    renderBookPage(rightEl, rightHeader, page, 'right', true);
    if (leftHeader) leftHeader.textContent = '';
    if (leftEl) { leftEl.className = 'stampbook-grid'; leftEl.innerHTML = ''; }
  } else {
    const leftPage = stampbookPages[spreadIndex * 2];
    const rightPage = stampbookPages[spreadIndex * 2 + 1];
    renderBookPage(leftEl, leftHeader, leftPage, 'left', false);
    renderBookPage(rightEl, rightHeader, rightPage, 'right', false);
  }

  indicatorEl.textContent = `แผ่นที่ ${spreadIndex + 1} / ${totalSpreadsCache}`;
  prevBtn.disabled = isFlipping || spreadIndex === 0;
  nextBtn.disabled = isFlipping || spreadIndex >= totalSpreadsCache - 1;

  const leftPageWrap = document.querySelector('.stampbook-page-left');
  const rightPageWrap = document.querySelector('.stampbook-page-right');
  if (leftPageWrap) {
    leftPageWrap.style.cursor = (mobileSingle || isFlipping || spreadIndex === 0) ? 'default' : 'pointer';
  }
  if (rightPageWrap) {
    rightPageWrap.style.cursor = (isFlipping || spreadIndex >= totalSpreadsCache - 1) ? 'default' : 'pointer';
  }
}

function renderBookPage(container, headerEl, page, side, singleMode) {
  if (!page) {
    headerEl.textContent = '';
    container.className = 'stampbook-grid is-cover';
    container.innerHTML = '<i class="fa-solid fa-book stampbook-cover-icon" style="opacity:.35"></i>';
    return;
  }

  if (page.type === 'cover') {
    headerEl.textContent = 'ปกหน้า';
    container.className = 'stampbook-grid is-cover';
    const stamps = employeeCache ? (employeeCache.TotalStamps || 0) : 0;
    const name = employeeCache ? (employeeCache.FullName || '') : '';
    const coverHint = singleMode
      ? 'แตะ "แผ่นถัดไป" เพื่อดูสรุปและแสตมป์ที่สะสมไว้ →'
      : (side === 'left' ? 'พลิกดูสรุปและแสตมป์ทั้งหมดที่สะสมไว้ →' : '← กลับไปหน้าแรก');
    container.innerHTML = `
      <img src="images/stamps/stamp-hr.png" alt="ทาคุจัง" class="cover-mascot-img"
           onerror="this.src='${STAMP_IMAGE_DEFAULT}'">
      <div class="stampbook-cover-title">สมุดสะสมแสตมป์</div>
      <div class="stampbook-cover-name">${escapeHtml(name)}</div>
      <div class="stampbook-cover-count"><i class="fa-solid fa-stamp"></i> ${stamps} แสตมป์คงเหลือ</div>
      <div class="stampbook-cover-hint">${coverHint}</div>
    `;
    return;
  }

  if (page.type === 'summary') {
    headerEl.textContent = 'สรุปการสะสม';
    container.className = 'stampbook-grid is-summary';
    const items = categorySummaryCache.length ? categorySummaryCache : categoriesCache.map(c => ({ ...c, stamps: 0, activities: 0 }));
    const earnedTotal = stampbookEntries.length;
    container.innerHTML = `
      <div class="book-summary-head">
        <span>สะสมทั้งหมด <strong>${earnedTotal}</strong> ดวง</span>
        <span>${stampGrantEntries.length} กิจกรรม</span>
      </div>
      <div class="book-summary-list">
        ${items.map(c => {
          const imgSrc = resolveStampImage(c.StampImage, c.CategoryID, categoriesCache);
          return `
            <div class="book-summary-row" style="--cat-color:${escapeHtml(c.ColorHex)}; --cat-bg:${escapeHtml(c.BadgeBgHex)};">
              <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(c.CategoryName)}" onerror="this.src='${STAMP_IMAGE_DEFAULT}'">
              <span class="bsr-name">${escapeHtml(c.CategoryName)}</span>
              <span class="bsr-val">${Number(c.stamps) || 0} ดวง</span>
            </div>`;
        }).join('')}
      </div>
    `;
    return;
  }

  if (page.type === 'back') {
    headerEl.textContent = 'ปกหลัง';
    container.className = 'stampbook-grid is-cover';
    container.innerHTML = `
      <img src="images/stamps/stamp-welfare.png" alt="ทาคุจัง" class="cover-mascot-img"
           onerror="this.src='${STAMP_IMAGE_DEFAULT}'">
      <div class="stampbook-cover-title" style="font-size:1rem;">สะสมแสตมป์ต่อไปเรื่อยๆ</div>
      <div class="stampbook-cover-hint">เข้าร่วมกิจกรรมทั้ง 5 หมวดเพื่อปลดล็อกระดับใหม่และแลกรางวัลพิเศษ</div>
    `;
    return;
  }

  if (page.type === 'empty') {
    headerEl.textContent = 'หน้า 1';
    container.className = 'stampbook-grid is-cover';
    container.innerHTML = `
      <i class="fa-solid fa-stamp stampbook-cover-icon" style="opacity:.45"></i>
      <div class="stampbook-cover-title" style="font-size:1rem;">ยังไม่มีแสตมป์ในหมวดนี้</div>
      <div class="stampbook-cover-hint">เข้าร่วมกิจกรรมของบริษัทเพื่อสะสมแสตมป์ทาคุจัง!</div>
    `;
    return;
  }

  headerEl.textContent = `หน้า ${page.pageNumber}`;
  container.className = 'stampbook-grid page-fade-in';
  let html = '';
  for (let i = 0; i < STAMPS_PER_BOOK_PAGE; i++) {
    const item = page.items[i];
    html += item ? stampCardHtml(item, i % 2 === 0 ? '' : 'tone-b') : emptyStampCardHtml();
  }
  container.innerHTML = html;
}

function stampCardHtml(item, tone) {
  const amount = item.StampAmount || 1;
  const activity = item.ActivityName || 'กิจกรรม';
  const date = String(item.DateTime || '').slice(0, 10);
  const imgSrc = resolveStampImage(item.StampImage, item.CategoryID, categoriesCache);
  const idx = stampbookEntries.indexOf(item);
  const usedBadge = item.used ? '<span class="stamp-used-pill">ใช้แล้ว</span>' : '';

  return `
    <button type="button"
            class="postage-stamp ${tone}${item.used ? ' is-used' : ''}"
            data-stamp-idx="${idx}"
            style="--cat-color:${escapeHtml(item.ColorHex || '#1C6FB0')}; --cat-bg:${escapeHtml(item.BadgeBgHex || '#E0F2FE')};"
            title="${escapeHtml(item.CategoryName + ' — ' + activity)}">
      ${amount > 1 ? `<div class="postage-stamp-value">+${amount}</div>` : ''}
      ${usedBadge}
      <div class="postage-stamp-inner">
        <div class="postage-stamp-icon">
          <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.CategoryName)}"
               onerror="this.src='${STAMP_IMAGE_DEFAULT}'">
        </div>
        <div class="postage-stamp-caption">${escapeHtml(activity)}</div>
        <div class="postage-stamp-date">${escapeHtml(date)}</div>
      </div>
    </button>`;
}

function emptyStampCardHtml() {
  return `
    <div class="postage-stamp-empty">
      <i class="fa-regular fa-square"></i>
      <span>ว่าง</span>
    </div>`;
}

function openStampDetailModal(idx) {
  const item = stampbookEntries[idx];
  if (!item) return;
  const imgSrc = resolveStampImage(item.StampImage, item.CategoryID, categoriesCache);
  const batchNote = item.grantTotal > 1
    ? ` (ดวงที่ ${item.stampIndexInGrant}/${item.grantTotal} จากกิจกรรมนี้)`
    : '';
  document.getElementById('stampDetailBody').innerHTML = `
    <div class="text-center mb-3">
      <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.CategoryName)}" style="width:128px;height:128px;object-fit:contain;">
    </div>
    <div class="text-center mb-2">
      <span class="cat-badge" style="--cat-color:${escapeHtml(item.ColorHex)}; --cat-bg:${escapeHtml(item.BadgeBgHex)};">
        <i class="fa-solid ${escapeHtml(item.IconClass || 'fa-stamp')}"></i> ${escapeHtml(item.CategoryName)}
      </span>
    </div>
    <h5 class="text-center mb-3">${escapeHtml(item.ActivityName || 'กิจกรรม')}</h5>
    <dl class="row small mb-0">
      <dt class="col-5 text-muted-light">มูลค่าแสตมป์</dt><dd class="col-7 fw-bold">1 ดวง${escapeHtml(batchNote)}</dd>
      <dt class="col-5 text-muted-light">สถานะ</dt><dd class="col-7">${item.used ? '<span class="badge badge-status-rejected">ใช้แลกรางวัลแล้ว</span>' : '<span class="badge badge-status-active">ยังไม่ได้ใช้</span>'}</dd>
      <dt class="col-5 text-muted-light">วันที่ได้รับ</dt><dd class="col-7">${escapeHtml(item.DateTime || '—')}</dd>
      <dt class="col-5 text-muted-light">ผู้มอบแสตมป์</dt><dd class="col-7">${escapeHtml(item.GrantedBy || '—')}</dd>
      <dt class="col-5 text-muted-light">หมายเหตุ</dt><dd class="col-7">${escapeHtml(item.Remark || '—')}</dd>
    </dl>
  `;
  bootstrap.Modal.getOrCreateInstance(document.getElementById('stampDetailModal')).show();
}

function goToSpread(delta) {
  if (isFlipping) return;
  const newIndex = spreadIndex + delta;
  if (newIndex < 0 || newIndex > totalSpreadsCache - 1) return;
  playPageFlip(delta > 0 ? 'next' : 'prev', newIndex);
}

function playPageFlip(direction, newIndex) {
  const spread = document.querySelector('.stampbook-spread');
  if (!spread || prefersReducedMotion() || !spread.animate) {
    spreadIndex = newIndex;
    renderStampbook();
    return;
  }
  const single = isMobileSingle();
  const forward = direction === 'next';
  const left = spread.querySelector('.stampbook-page-left');
  const right = spread.querySelector('.stampbook-page-right');
  const oldLeft = left.innerHTML;
  const oldRight = right.innerHTML;
  const source = single || forward ? right : left;
  const box = { left: source.offsetLeft, width: source.offsetWidth };

  isFlipping = true;
  spreadIndex = newIndex;
  renderStampbook();

  let front, back = '';
  if (single) {
    front = forward ? oldRight : right.innerHTML;
    if (!forward) right.innerHTML = oldRight;
  } else if (forward) {
    front = oldRight;
    back = left.innerHTML;
    left.innerHTML = oldLeft;
  } else {
    front = oldLeft;
    back = right.innerHTML;
    right.innerHTML = oldRight;
  }

  const leaf = document.createElement('div');
  leaf.className = 'book-leaf ' + (single ? 'leaf-single' : (forward ? 'leaf-next' : 'leaf-prev'));
  leaf.style.left = box.left + 'px';
  leaf.style.width = box.width + 'px';
  [front, back].forEach((html, n) => {
    const face = document.createElement('div');
    face.className = 'page-flip-face' + (n ? ' page-flip-back' : '');
    face.innerHTML = html;
    face.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    leaf.appendChild(face);
  });
  spread.classList.add('is-turning');
  spread.appendChild(leaf);

  const turned = 'rotateY(' + (single ? -105 : (forward ? -180 : 180)) + 'deg)';
  const frames = [{ transform: 'rotateY(0deg)', opacity: 1 }, { transform: turned, opacity: single ? 0 : 1 }];
  if (single && !forward) frames.reverse();

  const done = () => {
    leaf.remove();
    spread.classList.remove('is-turning');
    isFlipping = false;
    renderStampbook();
  };
  const anim = leaf.animate(frames, {
    duration: single ? 550 : 850,
    easing: 'cubic-bezier(.4, .05, .25, 1)',
    fill: 'forwards'
  });
  anim.onfinish = done;
  anim.oncancel = done;
}

function enableSwipe() {
  const spread = document.querySelector('.stampbook-spread');
  if (!spread) return;
  let x = 0, y = 0;
  spread.addEventListener('touchstart', e => { x = e.touches[0].clientX; y = e.touches[0].clientY; }, { passive: true });
  spread.addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - x;
    const dy = e.changedTouches[0].clientY - y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) goToSpread(dx < 0 ? 1 : -1);
  }, { passive: true });
}

function renderRewards() {
  const grid = document.getElementById('rewardsGrid');
  const employeeStamps = employeeCache ? (employeeCache.TotalStamps || 0) : 0;
  let active = rewardsCache.filter(r => r.Status === 'Active');

  if (activeRewardFilter === 'available') {
    active = active.filter(r => (r.RemainingQuantity || 0) > 0 && employeeStamps >= (r.RequiredStamps || 0));
  }

  if (active.length === 0) {
    grid.innerHTML = `<div class="text-center text-muted-light py-4 w-100">${activeRewardFilter === 'available' ? 'ยังไม่มีรางวัลที่แลกได้ในตอนนี้' : 'ยังไม่มีรางวัลในขณะนี้'}</div>`;
    return;
  }

  grid.innerHTML = active.map(r => {
    const id = r.RewardID;
    const name = r.RewardName;
    const desc = r.Description || '';
    const cost = r.RequiredStamps || 0;
    const qty = r.RemainingQuantity || 0;
    const img = resolveRewardImage(r.RewardImage);
    const canRedeem = employeeStamps >= cost && qty > 0;

    return `
    <div class="col-md-6 col-lg-4 col-xxl-3">
      <div class="reward-card">
        <div class="reward-image">
          <img src="${escapeHtml(img)}" alt="${escapeHtml(name)}"
               onerror="this.src='${REWARD_PLACEHOLDER_IMG}'">
        </div>
        <div class="reward-body">
          <h5 class="font-heading" style="color:var(--primary-blue)">${escapeHtml(name)}</h5>
          <p class="small text-muted-light flex-grow-1">${escapeHtml(desc)}</p>
          <div class="d-flex flex-wrap gap-1 justify-content-between align-items-center mb-2">
            <span class="reward-req"><i class="fa-solid fa-stamp"></i> ${cost} แสตมป์</span>
            <span class="small text-muted-light">เหลือ ${qty} ชิ้น${r.EndDate ? ' (ถึง ' + escapeHtml(r.EndDate.split('-').reverse().join('/')) + ')' : ''}</span>
          </div>
          <button type="button" class="btn btn-magic-gold w-100 redeem-trigger-btn"
            data-reward-id="${escapeHtml(id)}"
            ${!canRedeem ? 'disabled' : ''}>
            ${qty <= 0 ? 'ของหมด' : (employeeStamps < cost ? 'แสตมป์ไม่พอ' : 'แลกรางวัลนี้')}
          </button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function renderRedemptionHistory() {
  const box = document.getElementById('redemptionHistoryList');

  if (!redemptionHistoryCache || redemptionHistoryCache.length === 0) {
    box.innerHTML = '<tr><td colspan="6" class="text-center text-muted-light py-4">ยังไม่มีการแลกรางวัล</td></tr>';
    return;
  }

  const statusClass = s => {
    const status = (s || '').toLowerCase();
    if (status === 'approved') return 'badge-status-active';
    if (status === 'rejected') return 'badge-status-rejected';
    return 'badge-status-pending';
  };

  const statusLabel = s => {
    const status = (s || '').toLowerCase();
    if (status === 'approved') return 'อนุมัติแล้ว';
    if (status === 'rejected') return 'ถูกปฏิเสธ';
    return 'รอดำเนินการ';
  };

  box.innerHTML = redemptionHistoryCache.map(r => {
    const reward = rewardsCache.find(x => String(x.RewardID) === String(r.RewardID));
    const imgSrc = resolveRewardImage(r.RewardImage || (reward ? reward.RewardImage : ''));
    const usedStamps = r.UsedStamps || 0;
    const isApproved = (r.ApprovalStatus || '').toLowerCase() === 'approved';
    const code = isApproved ? (r.RedemptionCode || '') : '';

    return `
    <tr>
      <td>
        <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(r.RewardName || 'reward')}"
             style="width:44px;height:44px;object-fit:contain;border-radius:8px;background:var(--sky-1);padding:3px;"
             onerror="this.src='${REWARD_PLACEHOLDER_IMG}'">
      </td>
      <td class="fw-bold" style="color:var(--primary-blue)">${escapeHtml(r.RewardName || 'รางวัล')}</td>
      <td class="small text-muted-light">${escapeHtml(r.RedemptionDate || '')}</td>
      <td>${usedStamps}</td>
      <td><span class="badge ${statusClass(r.ApprovalStatus)}">${statusLabel(r.ApprovalStatus)}</span></td>
      <td>
        ${code
          ? `<div class="d-inline-flex align-items-center gap-2"><code>${escapeHtml(code)}</code><button type="button" class="btn btn-sm btn-outline-primary copy-code-btn" data-code="${escapeHtml(code)}" aria-label="คัดลอกรหัสของแลก" title="คัดลอกรหัส"><i class="fa-regular fa-copy"></i></button></div>`
          : '<span class="text-muted-light">—</span>'}
      </td>
    </tr>`;
  }).join('');
}

function openRedeemModal(rewardId) {
  const reward = rewardsCache.find(r => String(r.RewardID) === String(rewardId));
  if (!reward) return;

  const stamps = employeeCache ? (employeeCache.TotalStamps || 0) : 0;
  const cost = reward.RequiredStamps || 0;
  const qty = reward.RemainingQuantity || 0;

  pendingRewardId = rewardId;
  const body = document.getElementById('redeemModalBody');

  if (qty <= 0) {
    body.innerHTML = '<div class="alert alert-warning mb-0">รางวัลนี้หมดแล้ว!</div>';
    document.getElementById('confirmRedeemBtn').disabled = true;
  } else if (stamps < cost) {
    body.innerHTML = `
      <div class="alert alert-warning mb-0">
        แสตมป์ของคุณไม่เพียงพอสำหรับรางวัลนี้ (ต้องการ ${cost} มีอยู่ ${stamps})
      </div>`;
    document.getElementById('confirmRedeemBtn').disabled = true;
  } else {
    const name = reward.RewardName || 'รางวัล';
    const imgSrc = resolveRewardImage(reward.RewardImage);
    body.innerHTML = `
      <div class="text-center mb-3">
        <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(name)}"
             style="width:88px;height:88px;object-fit:contain;border-radius:10px;background:var(--sky-1);padding:8px;"
             onerror="this.src='${REWARD_PLACEHOLDER_IMG}'">
        <h5 class="mt-2">${escapeHtml(name)}</h5>
        <p class="text-muted-light">${escapeHtml(reward.Description || '')}</p>
      </div>
      <div class="alert alert-info">
        <i class="fa-solid fa-stamp me-1"></i> ต้องใช้ ${cost} แสตมป์
      </div>
      <p class="small text-muted-light mb-0">
        คุณมี <strong>${stamps}</strong> แสตมป์ (เหลือหลังแลก: <strong>${stamps - cost}</strong>)
      </p>`;
    document.getElementById('confirmRedeemBtn').disabled = false;
  }

  bootstrap.Modal.getOrCreateInstance(document.getElementById('redeemModal')).show();
}

async function doRedeem() {
  if (!pendingRewardId) return;
  const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('redeemModal'));
  const confirmBtn = document.getElementById('confirmRedeemBtn');
  confirmBtn.disabled = true;
  showLoading('กำลังบันทึกการแลกรางวัล...');

  let redeemed = false;
  try {
    await API.redeemReward(session.employeeId, pendingRewardId);
    redeemed = true;
    modal.hide();
    await loadAllEmployeeData();
    toast('แลกรางวัลสำเร็จ กรุณารอ HR อนุมัติ', 'success');
  } catch (err) {
    modal.hide();
    toast(redeemed
      ? 'แลกรางวัลสำเร็จแล้ว แต่โหลดข้อมูลใหม่ไม่ได้ กรุณารีเฟรชหน้า ไม่ต้องกดแลกซ้ำ'
      : err.message, redeemed ? 'warning' : 'danger');
  } finally {
    hideLoading();
    pendingRewardId = null;
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  session = Session.requireEmployee();
  if (!session) return;

  document.getElementById('welcomeName').textContent = 'สวัสดี, ' + (session.name || 'พนักงาน');

  enhanceTable('redemptionHistoryList', { tools: false });
  document.body.classList.add('is-loading');

  try {
    await loadAllEmployeeData();
  } catch (err) {
    console.error('Error loading employee data:', err);
    toast(err.message || 'เกิดข้อผิดพลาดในการโหลดข้อมูล', 'danger');
  } finally {
    document.body.classList.remove('is-loading');
  }

  // Event bindings & delegation
  document.getElementById('categorySummaryRow')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-category-id]');
    if (!btn) return;
    const cid = btn.dataset.categoryId;
    setCategoryFilter(activeCategoryFilter === cid ? 'ALL' : cid);
    document.getElementById('stampbook')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.getElementById('stampbookFilterBar')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-category-id]');
    if (!btn) return;
    setCategoryFilter(btn.dataset.categoryId);
  });

  document.getElementById('historySearchInput')?.addEventListener('input', renderStampHistoryList);
  document.getElementById('historyCategorySelect')?.addEventListener('change', renderStampHistoryList);

  document.getElementById('rewardFilterGroup')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    activeRewardFilter = btn.dataset.filter;
    document.querySelectorAll('#rewardFilterGroup .btn').forEach(b => {
      const on = b.dataset.filter === activeRewardFilter;
      b.classList.toggle('btn-magic-gold', on);
      b.classList.toggle('btn-magic-outline', !on);
    });
    renderRewards();
  });

  document.getElementById('rewardsGrid')?.addEventListener('click', e => {
    const btn = e.target.closest('.redeem-trigger-btn');
    if (btn && !btn.disabled) openRedeemModal(btn.dataset.rewardId);
  });

  document.getElementById('redemptionHistoryList')?.addEventListener('click', async e => {
    const btn = e.target.closest('.copy-code-btn');
    if (!btn) return;
    try {
      await navigator.clipboard.writeText(btn.dataset.code || '');
      toast('คัดลอกรหัสของแลกแล้ว', 'success');
    } catch (err) {
      toast('คัดลอกไม่สำเร็จ กรุณาคัดลอกรหัสด้วยตนเอง', 'warning');
    }
  });

  document.getElementById('stampbookSpread')?.addEventListener('click', e => {
    const stampBtn = e.target.closest('[data-stamp-idx]');
    if (stampBtn) {
      openStampDetailModal(Number(stampBtn.dataset.stampIdx));
      return;
    }
    if (e.target.closest('button, a')) return;
    const leftSide = e.target.closest('.stampbook-page-left');
    const rightSide = e.target.closest('.stampbook-page-right');
    if (leftSide && !isFlipping && spreadIndex > 0) goToSpread(-1);
    if (rightSide && !isFlipping && spreadIndex < totalSpreadsCache - 1) goToSpread(1);
  });

  document.getElementById('confirmRedeemBtn')?.addEventListener('click', doRedeem);
  document.getElementById('prevPageBtn')?.addEventListener('click', () => goToSpread(-1));
  document.getElementById('nextPageBtn')?.addEventListener('click', () => goToSpread(1));

  enableSwipe();
  lastMobileSingleState = isMobileSingle();

  let resizeDebounce;
  window.addEventListener('resize', () => {
    clearTimeout(resizeDebounce);
    resizeDebounce = setTimeout(() => {
      const nowSingle = isMobileSingle();
      if (nowSingle === lastMobileSingleState) return;
      spreadIndex = nowSingle ? spreadIndex * 2 : Math.floor(spreadIndex / 2);
      lastMobileSingleState = nowSingle;
      if (!isFlipping) renderStampbook();
    }, 150);
  });
});
