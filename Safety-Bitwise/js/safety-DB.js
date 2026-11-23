// ============ Configuration ============
const CONFIG = {
  APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycby_MdTqD1Py_mqRED9jHDhHJXi2yuZvZUd4bC1HLEjFsoVpybs8qYyWxcuA4QV8ApP2/exec",
  SHEETS: {
    KPI:          "KPI_Monthly",
    INSPECTION:   "Inspection",
    CAR:          "CAR",
    LEGAL:        "Legal_Compliance",
    EMPLOYEE:     "Employee",
    ACCIDENT:     "AccidentReport"
  },
  PLANTS: [
    "Bitwise (thailand) co. ltd",
    "Bitwise heat exchanger co. ltd",
    "Thai tasaki engineering co. ltd"
  ],
  TIMEOUT: 30000,
  RETRY: 3
};

const MONTH_NAMES_TH = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const filterState = { year: "", month: "", plant: "" };
const editFilterState = { year: "", month: "", plant: "" };

// ============ Normalization & Formatting ============

function formatNum(v) {
  if (v === undefined || v === null || v === "") return "-";
  const n = Number(v);
  return isNaN(n) ? v : n.toLocaleString("th-TH");
}

function toISODateString(value) {
  if (!value && value !== 0) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    // รองรับรูปแบบ YYYY-MM-DD หรือ YYYY/MM/DD (รองรับทั้ง ค.ศ. และ พ.ศ.)
    const ymd = trimmed.match(/^(\d{4})[-\/\.](\d{1,2})[-\/\.](\d{1,2})/);
    if (ymd) {
      let y = Number(ymd[1]);
      if (y > 2400) y -= 543;
      const m = String(Number(ymd[2])).padStart(2, '0');
      const d = String(Number(ymd[3])).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    // รองรับรูปแบบ DD/MM/YYYY หรือ DD-MM-YYYY (เช่น 25/03/2026 หรือ 25/03/2569)
    const dmy = trimmed.match(/^(\d{1,2})[\/\.-](\d{1,2})[\/\.-](\d{4})$/);
    if (dmy) {
      let y = Number(dmy[3]);
      if (y > 2400) y -= 543;
      const m = String(Number(dmy[2])).padStart(2, '0');
      const d = String(Number(dmy[1])).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  if (value instanceof Date && !isNaN(value)) {
    let y = value.getFullYear();
    if (y > 2400) y -= 543;
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const num = Number(value);
  if (!isNaN(num) && num > 1000) {
    const excelEpoch = Date.UTC(1899, 11, 30);
    const d = new Date(excelEpoch + num * 86400000);
    let year  = d.getUTCFullYear();
    if (year > 2400) year -= 543;
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day   = String(d.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return null;
}

function formatDateThai(value) {
  if (!value && value !== 0) return "-";
  const iso = toISODateString(value);
  if (!iso) return String(value);
  const [y, m, d] = iso.split('-').map(Number);
  const beYear = y > 2400 ? y : y + 543;
  return `${d} ${MONTH_NAMES_TH[m - 1]} ${beYear}`;
}

function formatMonthThai(monthStr) {
  if (!monthStr) return "-";
  const s = String(monthStr).trim();
  const match = s.match(/^(\d{4})-(\d{2})/);
  if (!match) return s;
  const y = Number(match[1]);
  const m = Number(match[2]);
  return `${MONTH_NAMES_TH[m - 1]} ${y + 543}`;
}

function rowMonthValue(row) {
  if (row.month) {
    const m = String(row.month).trim();
    if (/^\d{4}-\d{2}$/.test(m)) return m;
    if (/^\d{4}-\d{2}-\d{2}/.test(m)) return m.slice(0, 7);
  }
  if (row.date) {
    const iso = toISODateString(row.date);
    if (iso) return iso.slice(0, 7);
  }
  if (row.accident_date) {
    const iso = toISODateString(row.accident_date);
    if (iso) return iso.slice(0, 7);
  }
  return null;
}

function cleanPlantString(str) {
  if (!str) return '';
  return String(str)
    .trim()
    .toLowerCase()
    .replace(/[.,()_\-\/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizePlantName(value) {
  if (!value) return '';
  const cleaned = cleanPlantString(value);
  if (cleaned.includes('heat exchanger')) return 'bitwise heat exchanger co ltd';
  if (cleaned.includes('thai tasaki') || cleaned.includes('tasaki')) return 'thai tasaki engineering co ltd';
  if (cleaned.includes('bitwise')) return 'bitwise thailand co ltd';
  return cleaned;
}

function samePlant(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return normalizePlantName(a) === normalizePlantName(b);
}

function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function numStatus(value, target, mode) {
  const v = Number(value);
  const t = Number(target);
  if (isNaN(t) || isNaN(v)) return "good";
  if (mode === "max") return v <= t ? "good" : (v <= t * 1.2 ? "warn" : "bad");
  if (mode === "min") return v >= t ? "good" : (v >= t * 0.8 ? "warn" : "bad");
  return "good";
}

function legalBadge(status) {
  const s = (status || "").toLowerCase();
  if (s.includes("ส่งแล้ว") || s.includes("ปกติ") || s === "good") return `<span class="badge badge-good">✅ ส่งแล้ว</span>`;
  if (s.includes("ใกล้")    || s === "warn") return `<span class="badge badge-warn">⚠️ ใกล้ครบกำหนดส่ง</span>`;
  if (s.includes("เกิน")    || s === "bad")  return `<span class="badge badge-bad">❌ เกินกำหนดส่ง</span>`;
  return status || "-";
}

function showToast(msg, isError = false) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.className = `toast show ${isError ? "error" : ""}`;
  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(() => { toast.className = "toast"; }, 3000);
}

function showLoading(el) {
  if (el) el.innerHTML = `<div class="skeleton-row">⏳ กำลังโหลด...</div>`;
}

// ============ API Client ============

async function fetchWithRetry(url, options = {}, retries = CONFIG.RETRY) {
  for (let i = 0; i < retries; i++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), CONFIG.TIMEOUT);
      const response = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timeout);
      return response;
    } catch (err) {
      if (i === retries - 1) throw err;
      await new Promise(r => setTimeout(r, 1000 * (i + 1)));
    }
  }
}

async function fetchSheetData(sheetName) {
  const qs = new URLSearchParams({ sheet: sheetName });
  const url = `${CONFIG.APPS_SCRIPT_URL}?${qs.toString()}`;
  const response = await fetchWithRetry(url);
  const text = await response.text();
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`Server error: ${text.slice(0, 100)}`); }
  if (json.error) throw new Error(json.error);
  return json.rows || [];
}

async function postToSheet(payload) {
  try {
    const response = await fetchWithRetry(CONFIG.APPS_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify(payload)
    });
    const text = await response.text();
    let json;
    try { json = JSON.parse(text); } catch { throw new Error(`Server error: ${text.slice(0, 100)}`); }
    if (json.error) throw new Error(json.error);
    return json;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('เชื่อมต่อ timeout (เกิน 30 วินาที)');
    throw err;
  }
}

const addSheetRow    = (sheet, data)           => postToSheet({ action: "add",    sheet, data });
const updateSheetRow = (sheet, rowIndex, data) => postToSheet({ action: "update", sheet, rowIndex, data });
const deleteSheetRow = (sheet, rowIndex)       => postToSheet({ action: "delete", sheet, rowIndex });

async function fetchDaysNoIncident(plant) {
  const qs = new URLSearchParams({ calc: "daysNoIncident" });
  if (plant) qs.set("plant", plant);
  try {
    const response = await fetchWithRetry(`${CONFIG.APPS_SCRIPT_URL}?${qs.toString()}`);
    const json = JSON.parse(await response.text());
    if (json.error) return { days: null, lastAccidentDate: null };
    return { days: json.days, lastAccidentDate: json.lastAccidentDate };
  } catch (err) {
    console.error("fetchDaysNoIncident error:", err);
    return { days: null, lastAccidentDate: null };
  }
}

async function fetchAccidentStats(plant, month, year) {
  const qs = new URLSearchParams({ calc: "accidentStats" });
  if (plant) qs.set("plant", plant);
  if (month) qs.set("month", month);
  else if (year) qs.set("year", year);
  try {
    const response = await fetchWithRetry(`${CONFIG.APPS_SCRIPT_URL}?${qs.toString()}`);
    const json = JSON.parse(await response.text());
    if (!json || !json.success) return { months: {}, bodyParts: {}, causes: {}, natures: {}, severityTypes: {}, thaiInjured: 0, myanmarInjured: 0, lostDays: 0 };
    return {
      months:         json.months || {},
      bodyParts:      json.bodyParts || {},
      causes:         json.causes || {},
      natures:        json.natures || {},
      severityTypes:  json.severityTypes || {},
      nationalities:  json.nationalities || {},
      thaiInjured:    json.thaiInjured || 0,
      myanmarInjured: json.myanmarInjured || 0,
      lostDays:       json.lostDays || 0
    };
  } catch (err) {
    console.error("fetchAccidentStats error:", err);
    return { months: {}, bodyParts: {}, causes: {}, natures: {}, severityTypes: {}, thaiInjured: 0, myanmarInjured: 0, lostDays: 0 };
  }
}

async function fetchAccidentAnalytics(plant, year) {
  const qs = new URLSearchParams({ calc: "accidentAnalytics" });
  if (plant) qs.set("plant", plant);
  if (year)  qs.set("year", year);
  const empty = {
    targetYearCE: new Date().getFullYear(),
    targetYearBE: new Date().getFullYear() + 543,
    yearlyCounts: {}, monthlyLostDays: {}, byDepartment: {},
    byAgeRange: {}, byTenureRange: {}, byTimeRange: {}, byNationality: {}
  };
  try {
    const response = await fetchWithRetry(`${CONFIG.APPS_SCRIPT_URL}?${qs.toString()}`);
    const json = JSON.parse(await response.text());
    if (!json || !json.success) return empty;
    return Object.assign(empty, json);
  } catch (err) {
    console.error("fetchAccidentAnalytics error:", err);
    return empty;
  }
}

// ============ Filter Handlers ============

function populatePlantOptions(selectEl) {
  selectEl.innerHTML = `<option value="">ทุก Plant</option>` +
    CONFIG.PLANTS.map(p => `<option value="${p}">${p}</option>`).join("");
}

function populateYearOptions(selectEl, currentYear) {
  const years = [];
  for (let y = currentYear - 4; y <= currentYear + 1; y++) years.push(y);
  selectEl.innerHTML = `<option value="">ทุกปี</option>` +
    years.map(y => `<option value="${y}">${y + 543}</option>`).join("");
}

function populateMonthOptions(selectEl) {
  selectEl.innerHTML = `<option value="">ทุกเดือน (ดูทั้งปี)</option>` +
    MONTH_NAMES_TH.map((name, i) => {
      const mm = String(i + 1).padStart(2, '0');
      return `<option value="${mm}">${name}</option>`;
    }).join("");
}

function applyClientFilter(rows, { requireMonth = true } = {}) {
  let result = rows;
  if (requireMonth) {
    if (filterState.month) {
      result = result.filter(r => rowMonthValue(r) === filterState.month);
    } else if (filterState.year) {
      result = result.filter(r => {
        const m = rowMonthValue(r);
        return m && m.slice(0, 4) === filterState.year;
      });
    }
  }
  if (filterState.plant) {
    result = result.filter(r => samePlant(r.plant || r.company || r.Plant, filterState.plant));
  }
  return result;
}

function initFilterBar() {
  const now = new Date();
  const yearSel  = document.getElementById("filterYear");
  const monthSel = document.getElementById("filterMonth");
  const plantSel = document.getElementById("filterPlant");
  populateYearOptions(yearSel, now.getFullYear());
  populateMonthOptions(monthSel);
  populatePlantOptions(plantSel);
  
  yearSel.value  = "";
  monthSel.value = "";
  plantSel.value = "";
  filterState.year  = "";
  filterState.month = "";
  filterState.plant = "";

  yearSel.addEventListener("change", onFilterChange);
  monthSel.addEventListener("change", onFilterChange);
  plantSel.addEventListener("change", onFilterChange);

  document.getElementById("clearFilterBtn").addEventListener("click", () => {
    yearSel.value = ""; monthSel.value = ""; plantSel.value = "";
    onFilterChange();
  });
  updateFilterSummary();
}

function onFilterChange() {
  const yearSel  = document.getElementById("filterYear");
  const monthSel = document.getElementById("filterMonth");
  const plantSel = document.getElementById("filterPlant");
  let year  = yearSel.value;
  const month = monthSel.value;
  const plant = plantSel.value;

  if (month && !year) {
    year = String(new Date().getFullYear());
    yearSel.value = year;
  }
  filterState.year  = year;
  filterState.month = (year && month) ? `${year}-${month}` : "";
  filterState.plant = plant;

  updateFilterSummary();
  loadAllDashboardData();
}

function updateFilterSummary() {
  const parts = [];
  parts.push(filterState.month ? `เดือน <b>${formatMonthThai(filterState.month)}</b>`
            : filterState.year ? `ปี <b>${Number(filterState.year) + 543}</b> (ทุกเดือน)`
            : `<b>ทุกช่วงเวลา</b>`);
  parts.push(filterState.plant ? `Plant: <b>${escapeHtml(filterState.plant)}</b>` : `Plant: <b>ทุก Plant</b>`);
  document.getElementById("filterSummary").innerHTML = `🔎 กำลังแสดงข้อมูล: ${parts.join(" &nbsp;|&nbsp; ")}`;
}

// ============ Chart Rendering ============

function renderGauge(value, max, target) {
  const v = Math.max(0, Math.min(Number(value) || 0, max));
  const t = Number(target) || max * 0.66;
  const pct = v / max;
  const angle = -90 + pct * 180;
  const rad = (angle * Math.PI) / 180;
  const cx = 100, cy = 100, r = 78;
  const needleX = cx + r * 0.72 * Math.sin(rad);
  const needleY = cy - r * 0.72 * Math.cos(rad);
  const greenEnd = Math.min((t / max) * 180 - 90, 90);
  const amberEnd = Math.min((t * 1.5 / max) * 180 - 90, 90);

  function arcPath(startAngle, endAngle, radius) {
    const sRad = (startAngle * Math.PI) / 180;
    const eRad = (endAngle * Math.PI) / 180;
    const x1 = cx + radius * Math.sin(sRad);
    const y1 = cy - radius * Math.cos(sRad);
    const x2 = cx + radius * Math.sin(eRad);
    const y2 = cy - radius * Math.cos(eRad);
    return `M ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2}`;
  }

  return `
  <svg viewBox="0 0 200 122" width="100%" style="max-width:200px;display:block;margin:0 auto;">
    <path d="${arcPath(-90, greenEnd, 78)}" stroke="#10B981" stroke-width="14" fill="none" stroke-linecap="round"/>
    <path d="${arcPath(greenEnd, amberEnd, 78)}" stroke="#F59E0B" stroke-width="14" fill="none" stroke-linecap="round"/>
    <path d="${arcPath(amberEnd, 90, 78)}" stroke="#EF4444" stroke-width="14" fill="none" stroke-linecap="round"/>
    <line x1="${cx}" y1="${cy}" x2="${needleX}" y2="${needleY}" stroke="#1A365D" stroke-width="3.5" stroke-linecap="round"/>
    <circle cx="${cx}" cy="${cy}" r="6" fill="#1A365D"/>
    <text x="10" y="112" font-size="10" fill="#64748B" font-family="'Noto Sans Thai', sans-serif">0</text>
    <text x="185" y="112" font-size="10" fill="#64748B" font-family="'Noto Sans Thai', sans-serif" text-anchor="end">${max}</text>
  </svg>`;
}

function renderDonut(segments, centerLabel, centerValue) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  const r = 54, cx = 64, cy = 64, circumference = 2 * Math.PI * r;
  let offset = 0;
  const circles = segments.map(seg => {
    const frac = seg.value / total;
    const dash = frac * circumference;
    const gap = circumference - dash;
    const circle = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${seg.color}" stroke-width="16"
      stroke-dasharray="${dash} ${gap}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})"/>`;
    offset += dash;
    return circle;
  }).join("");

  return `
  <svg viewBox="0 0 128 128" width="140" height="140">
    ${circles}
    <text x="64" y="60" text-anchor="middle" font-size="20" font-weight="800" fill="#1A365D" font-family="'Noto Sans Thai', sans-serif">${centerValue}</text>
    <text x="64" y="76" text-anchor="middle" font-size="10" fill="#64748B" font-family="'Noto Sans Thai', sans-serif">${centerLabel}</text>
  </svg>`;
}

function renderGroupedBarChart(labels, seriesList, totals, highlightIndex) {
  const hasTotals = Array.isArray(totals);
  const padL = 40, padR = 14, padT = 16, padB = hasTotals ? 42 : 24;
  const groupW = 74;
  const w = Math.max(500, labels.length * groupW);
  const h = 220;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const allVals = seriesList.flatMap(s => s.values).filter(v => v !== null && v !== undefined && !isNaN(v));
  const maxVal = Math.max(...allVals, 1);
  const niceMax = Math.ceil(maxVal * 1.15 / 5) * 5 || 5;
  const stepX = plotW / labels.length;
  const barGap = 3;
  const barW = Math.max(6, (stepX - barGap * (seriesList.length + 1)) / seriesList.length);
  const yAt = (v) => padT + plotH - (Math.max(0, Number(v) || 0) / niceMax) * plotH;

  const gridLines = [];
  for (let g = 0; g <= 4; g++) {
    const gv = (niceMax / 4) * g;
    const gy = yAt(gv);
    gridLines.push(`<line x1="${padL}" y1="${gy}" x2="${w - padR}" y2="${gy}" stroke="#E2E8F0" stroke-width="1"/>`);
    gridLines.push(`<text x="${padL - 8}" y="${gy + 4}" font-size="10" fill="#64748B" text-anchor="end" font-family="'Noto Sans Thai', sans-serif">${Math.round(gv)}</text>`);
  }

  if (highlightIndex !== undefined && highlightIndex !== null && highlightIndex > 0 && highlightIndex < labels.length) {
    const dividerX = padL + stepX * highlightIndex;
    gridLines.push(`<line x1="${dividerX}" y1="${padT - 4}" x2="${dividerX}" y2="${padT + plotH + 4}" stroke="#CBD5E1" stroke-width="1" stroke-dasharray="3 3"/>`);
  }

  const groups = labels.map((lab, i) => {
    const groupX = padL + stepX * i;
    const isHighlight = (i === highlightIndex);
    const bars = seriesList.map((s, si) => {
      const v = Number(s.values[i]) || 0;
      const barX = groupX + barGap + si * (barW + barGap);
      const barY = yAt(v);
      const barH = Math.max(0, (padT + plotH) - barY);
      return `<rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="2" fill="${s.color}">
        <title>${s.label} · ${lab}: ${v}</title>
      </rect>
      ${v > 0 ? `<text x="${barX + barW / 2}" y="${barY - 4}" font-size="9" fill="${s.color}" text-anchor="middle" font-family="'Noto Sans Thai', sans-serif" font-weight="700">${v}</text>` : ''}`;
    }).join("");

    const labelX = groupX + stepX / 2;
    const monthLabelY = hasTotals ? h - 26 : h - 6;
    let extra = `<text x="${labelX}" y="${monthLabelY}" font-size="${isHighlight ? 11 : 10}" fill="${isHighlight ? '#1A365D' : '#64748B'}" text-anchor="middle" font-family="'Noto Sans Thai', sans-serif" font-weight="${isHighlight ? 800 : 400}">${lab}</text>`;
    if (hasTotals) {
      const t = Number(totals[i]) || 0;
      extra += `<text x="${labelX}" y="${h - 10}" font-size="10.5" fill="#1A365D" text-anchor="middle" font-family="'Noto Sans Thai', sans-serif" font-weight="800">รวม ${t}</text>`;
    }
    return `${bars}${extra}`;
  }).join("");

  return `
  <svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="display:block;min-width:${w}px;">
    ${gridLines.join("")}
    <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="#CBD5E1" stroke-width="1"/>
    ${groups}
  </svg>`;
}

function renderMiniBarTrend(monthLabels, series) {
  const allVals = series.flatMap(s => s.values);
  const maxVal = Math.max(...allVals, 1);
  const colorClass = { blue: "#3B82F6", green: "#10B981", amber: "#F59E0B", red: "#EF4444", purple: "#8B5CF6" };

  return monthLabels.map((label, i) => `
    <div class="minibar-group">
      <div class="minibar-bars">
        ${series.map(s => {
          const v = s.values[i] || 0;
          const heightPx = Math.max(2, (v / maxVal) * 110);
          const color = colorClass[s.color] || s.color;
          return `<div class="minibar-col" style="height:${heightPx}px;background:${color};" title="${s.label}: ${v}"></div>`;
        }).join("")}
      </div>
      <div class="minibar-month">${label}</div>
    </div>
  `).join("");
}

// ============ KPI Data Loading ============

function groupKpiRows(rows) {
  const byMonth = {};
  rows.forEach(r => {
    const m = rowMonthValue(r);
    if (!m) return;
    if (!byMonth[m]) {
      byMonth[m] = {
        month: m,
        total_incidents: 0, target_incidents: 0,
        lti: 0, target_lti: 0,
        not_lti: 0, target_not_lti: 0,
        near_miss: 0, target_near_miss: 0,
        days_no_incident: 0,
        ifr_sum: 0, ifr_n: 0,
        target_ifr_sum: 0, target_ifr_n: 0,
        isr_sum: 0, isr_n: 0,
        target_isr_sum: 0, target_isr_n: 0,
      };
    }
    const g = byMonth[m];
    g.total_incidents  += Number(r.total_incidents)  || 0;
    g.target_incidents += Number(r.target_incidents) || 0;
    g.lti               += Number(r.lti)              || 0;
    g.target_lti         += Number(r.target_lti)        || 0;
    g.not_lti             += Number(r.not_lti)            || 0;
    g.target_not_lti        += Number(r.target_not_lti)      || 0;
    g.near_miss               += Number(r.near_miss)            || 0;
    g.target_near_miss          += Number(r.target_near_miss)      || 0;
    g.days_no_incident            = Math.max(g.days_no_incident, Number(r.days_no_incident) || 0);
    if (r.ifr !== undefined && r.ifr !== '') { g.ifr_sum += Number(r.ifr) || 0; g.ifr_n++; }
    if (r.target_ifr !== undefined && r.target_ifr !== '') { g.target_ifr_sum += Number(r.target_ifr) || 0; g.target_ifr_n++; }
    if (r.isr !== undefined && r.isr !== '') { g.isr_sum += Number(r.isr) || 0; g.isr_n++; }
    if (r.target_isr !== undefined && r.target_isr !== '') { g.target_isr_sum += Number(r.target_isr) || 0; g.target_isr_n++; }
  });

  return Object.values(byMonth)
    .map(g => ({
      month: g.month,
      total_incidents: g.total_incidents,
      target_incidents: g.target_incidents,
      lti: g.lti,
      target_lti: g.target_lti,
      not_lti: g.not_lti,
      target_not_lti: g.target_not_lti,
      near_miss: g.near_miss,
      target_near_miss: g.target_near_miss,
      days_no_incident: g.days_no_incident,
      ifr: g.ifr_n ? g.ifr_sum / g.ifr_n : 0,
      target_ifr: g.target_ifr_n ? g.target_ifr_sum / g.target_ifr_n : 0,
      isr: g.isr_n ? g.isr_sum / g.isr_n : 0,
      target_isr: g.target_isr_n ? g.target_isr_sum / g.target_isr_n : 0,
    }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

function applyAccidentOverrides(grouped, accidentMonths) {
  const stats = accidentMonths || {};
  const map = {};
  grouped.forEach(g => { map[g.month] = Object.assign({}, g); });
  Object.keys(stats).forEach(m => {
    if (!map[m]) {
      map[m] = {
        month: m,
        total_incidents: 0, target_incidents: undefined,
        lti: 0, target_lti: undefined,
        not_lti: 0, target_not_lti: undefined,
        near_miss: 0, target_near_miss: undefined,
        days_no_incident: 0,
        ifr: 0, target_ifr: 0,
        isr: 0, target_isr: 0,
      };
    }
  });

  Object.keys(map).forEach(m => {
    const s = stats[m];
    if (s) {
      map[m].total_incidents = s.total_incidents || 0;
      map[m].lti             = s.lti || 0;
      map[m].not_lti         = s.not_lti || 0;
      map[m]._source         = 'accidentReport';
    } else {
      map[m]._source         = 'kpiMonthlyFallback';
    }
  });

  return Object.values(map).sort((a, b) => a.month.localeCompare(b.month));
}

function getKpiScopeAggregate(grouped) {
  if (!grouped.length) return { view: null, isAggregate: false, scopeRows: [] };

  if (filterState.month) {
    const row = grouped.find(g => g.month === filterState.month);
    return { view: row || null, isAggregate: false, scopeRows: row ? [row] : [] };
  }

  const scopeRows = filterState.year
    ? grouped.filter(g => g.month.slice(0, 4) === filterState.year)
    : grouped.slice();

  if (!scopeRows.length) return { view: null, isAggregate: true, scopeRows: [] };

  const latest = scopeRows[scopeRows.length - 1];
  const sum = (key) => scopeRows.reduce((s, g) => s + (Number(g[key]) || 0), 0);

  const view = Object.assign({}, latest, {
    total_incidents: sum('total_incidents'),
    lti:             sum('lti'),
    not_lti:         sum('not_lti'),
    near_miss:       sum('near_miss'),
  });
  return { view, isAggregate: true, scopeRows };
}

async function loadKpi(preFetchedRows, preFetchedAccidentStats, preFetchedDaysAuto) {
  const grid = document.getElementById("kpiGrid");
  showLoading(grid);
  try {
    const allRows = preFetchedRows || await fetchSheetData(CONFIG.SHEETS.KPI);
    const accidentStats = preFetchedAccidentStats || await fetchAccidentStats(filterState.plant, filterState.month, filterState.year);
    const daysAuto = preFetchedDaysAuto || await fetchDaysNoIncident(filterState.plant);

    let baseRows = allRows;
    if (filterState.plant) baseRows = baseRows.filter(r => samePlant(r.plant, filterState.plant));
    
    const grouped = applyAccidentOverrides(groupKpiRows(baseRows), accidentStats.months);
    const { view: latest, isAggregate, scopeRows } = getKpiScopeAggregate(grouped);

    if (!latest) {
      grid.innerHTML = `<div class="skeleton-row">❌ ไม่พบข้อมูล KPI ตามตัวกรองที่เลือก</div>`;
      document.getElementById("dataDate").textContent = `📅 ข้อมูล ณ —`;
      return;
    }

    const idx  = grouped.indexOf(scopeRows[scopeRows.length - 1]);
    const prev = isAggregate ? null : (grouped[idx - 1] || latest);
    const allAccidentReport = scopeRows.length > 0 && scopeRows.every(g => g._source === 'accidentReport');
    const anyFallback = scopeRows.some(g => g._source === 'kpiMonthlyFallback');
    const sourceNote = anyFallback
      ? ' <span title="บางเดือนใช้ค่าจาก KPI_Monthly">🟡 (บางเดือนใช้ค่าจาก KPI_Monthly)</span>'
      : allAccidentReport
        ? ' <span title="คำนวณจาก AccidentReport อัตโนมัติ">🟢 (คำนวณจาก AccidentReport)</span>'
        : '';
    
    const dateLabel = isAggregate
      ? (filterState.year ? `📅 ข้อมูลรวมทั้งปี ${Number(filterState.year) + 543} (${scopeRows.length} เดือน)` : `📅 ข้อมูลรวมทุกช่วงเวลา (${scopeRows.length} เดือน)`)
      : `📅 ข้อมูล ณ เดือน ${formatMonthThai(latest.month)}`;
    document.getElementById("dataDate").innerHTML = `${dateLabel}${sourceNote}`;

    const daysNoIncidentValue = (daysAuto.days !== null && daysAuto.days !== undefined) ? daysAuto.days : latest.days_no_incident;
    const daysNoIncidentMeta = daysAuto.lastAccidentDate
      ? `นับจากอุบัติเหตุหยุดงานล่าสุด ${formatDateThai(daysAuto.lastAccidentDate)}`
      : "ยังไม่มีอุบัติเหตุหยุดงาน (LTI) บันทึกไว้";

    const lostDaysTotal = accidentStats.lostDays;
    const thaiInjured = accidentStats.thaiInjured;
    const myanmarInjured = accidentStats.myanmarInjured;

    function calcChange(current, previous) {
      const c = Number(current) || 0;
      const p = Number(previous) || 0;
      if (p === 0) return { value: 0, percent: 0 };
      const diff = c - p;
      return { value: diff, percent: (diff / p) * 100 };
    }

    function changeHTML(change, goodWhenNegative = false) {
      if (isAggregate) return ''; 
      if (change.value === 0) return `<span class="kpi-change">➖ ไม่เปลี่ยนแปลง</span>`;
      const isGood = goodWhenNegative ? change.value < 0 : change.value > 0;
      const cls    = isGood ? 'positive' : 'negative';
      const arrow  = change.value > 0 ? '↑' : '↓';
      const sign   = change.value > 0 ? '+' : '';
      return `<span class="kpi-change ${cls}">${arrow} ${sign}${change.value.toFixed(1)} (${sign}${change.percent.toFixed(1)}%)</span>`;
    }

    const cards = [
      { label: "อุบัติเหตุทั้งหมด", value: latest.total_incidents,
        target: (latest.target_incidents !== undefined && latest.target_incidents !== null && latest.target_incidents !== "") ? `เป้าหมาย ≤ ${latest.target_incidents}` : "เป้าหมาย —",
        status: numStatus(latest.total_incidents, latest.target_incidents, "max"),
        icon: "⚠️", change: changeHTML(calcChange(latest.total_incidents, prev && prev.total_incidents), true) },
      { label: "อุบัติเหตุหยุดงาน (LTI)", value: latest.lti,
        target: (latest.target_lti !== undefined && latest.target_lti !== null && latest.target_lti !== "") ? `เป้าหมาย = ${latest.target_lti}` : "เป้าหมาย = 0",
        status: numStatus(latest.lti, latest.target_lti, "max"),
        icon: "🩹", change: changeHTML(calcChange(latest.lti, prev && prev.lti), true) },
      { label: "อุบัติเหตุไม่หยุดงาน", value: latest.not_lti,
        target: (latest.target_not_lti !== undefined && latest.target_not_lti !== null && latest.target_not_lti !== "") ? `เป้าหมาย ≤ ${latest.target_not_lti}` : "เป้าหมาย —",
        status: numStatus(latest.not_lti, latest.target_not_lti, "max"),
        icon: "🩺", change: changeHTML(calcChange(latest.not_lti, prev && prev.not_lti), true) },
      { label: "จำนวนวันที่หยุดงาน", value: lostDaysTotal,
        target: "รวมจาก AccidentReport (เฉพาะ LTI)",
        status: lostDaysTotal > 0 ? "warn" : "good",
        icon: "📅", change: "" },
      { label: "ผู้บาดเจ็บ ไทย / ต่างด้าว", value: `${formatNum(thaiInjured)} / ${formatNum(myanmarInjured)}`,
        target: "นับตามจำนวนครั้งที่เกิดเหตุ",
        status: "info",
        icon: "👥", change: "" },
      { label: "วันปลอดอุบัติเหตุ (LTI)", value: daysNoIncidentValue,
        target: daysNoIncidentMeta,
        status: "good",
        icon: "🏆", change: "" },
    ];

    grid.innerHTML = cards.map(c => `
      <div class="kpi-card status-${c.status}">
        <div class="kpi-icon">${c.icon}</div>
        <div class="kpi-label">${c.label}</div>
        <div class="kpi-value">${formatNum(c.value)}</div>
        <div class="kpi-meta"><span class="target">${c.target}</span></div>
        ${c.change}
      </div>
    `).join("");
  } catch (err) {
    grid.innerHTML = `<div class="skeleton-row">❌ ${escapeHtml(err.message)}</div>`;
  }
}

async function loadTrendChart(preFetchedRows, preFetchedAccidentStats) {
  const el = document.getElementById("trendChart");
  const scopeLabel = document.getElementById("trendScopeLabel");
  showLoading(el);
  try {
    const allRows = preFetchedRows || await fetchSheetData(CONFIG.SHEETS.KPI);
    let rows = allRows;
    if (filterState.plant) rows = rows.filter(r => samePlant(r.plant, filterState.plant));
    
    let yearScope = filterState.year;
    if (!yearScope) {
      const allMonths = [
        ...rows.map(r => rowMonthValue(r)).filter(Boolean),
        ...Object.keys(preFetchedAccidentStats?.months || {})
      ];
      const years = allMonths.map(m => m.slice(0, 4)).filter(y => /^\d{4}$/.test(y));
      yearScope = years.length > 0 ? String(Math.max(...years.map(Number))) : String(new Date().getFullYear());
    }
    
    const accidentStats = preFetchedAccidentStats || await fetchAccidentStats(filterState.plant, null, yearScope);
    const groupedRaw = applyAccidentOverrides(groupKpiRows(rows), accidentStats.months)
      .filter(g => g.month.slice(0, 4) === yearScope);

    if (scopeLabel) scopeLabel.textContent = `ปี ${Number(yearScope) + 543}`;

    const byMonthNum = {};
    groupedRaw.forEach(g => { byMonthNum[Number(g.month.slice(5, 7))] = g; });
    const labels     = MONTH_NAMES_TH.slice();
    const ltiVals    = [];
    const notLtiVals = [];

    for (let mIdx = 1; mIdx <= 12; mIdx++) {
      const g = byMonthNum[mIdx];
      ltiVals.push(g ? (Number(g.lti) || 0) : 0);
      notLtiVals.push(g ? (Number(g.not_lti) || 0) : 0);
    }

    const ltiTotal    = ltiVals.reduce((s, v) => s + v, 0);
    const notLtiTotal = notLtiVals.reduce((s, v) => s + v, 0);
    const totalColumnIndex = labels.length;
    labels.push("รวม");
    ltiVals.push(ltiTotal);
    notLtiVals.push(notLtiTotal);

    if (!groupedRaw.length && ltiTotal === 0 && notLtiTotal === 0) {
      el.innerHTML = `<div class="skeleton-row">❌ ไม่พบข้อมูลตามตัวกรองที่เลือก</div>`;
      return;
    }

    el.innerHTML = renderGroupedBarChart(labels, [
      { label: "หยุดงาน (LTI)", values: ltiVals,    color: "#EF4444" },
      { label: "ไม่หยุดงาน",    values: notLtiVals, color: "#F59E0B" }
    ], null, totalColumnIndex);
  } catch (err) {
    el.innerHTML = `<div class="skeleton-row">❌ ${escapeHtml(err.message)}</div>`;
  }
}

async function loadGauges(preFetchedRows, preFetchedAccidentStats) {
  const el = document.getElementById("gaugeRow");
  const noteEl = document.getElementById("gaugeSourceNote");
  showLoading(el);
  if (noteEl) noteEl.textContent = "";
  try {
    const allRows = preFetchedRows || await fetchSheetData(CONFIG.SHEETS.KPI);
    let baseRows = allRows;
    if (filterState.plant) baseRows = baseRows.filter(r => samePlant(r.plant, filterState.plant));
    
    const accidentStats = preFetchedAccidentStats || await fetchAccidentStats(filterState.plant);
    const grouped = applyAccidentOverrides(groupKpiRows(baseRows), accidentStats.months);
    
    let targetRow = null;
    if (filterState.month) {
      targetRow = grouped.find(g => g.month === filterState.month);
    } else if (filterState.year) {
      const yearRows = grouped.filter(g => g.month.startsWith(filterState.year));
      targetRow = yearRows[yearRows.length - 1];
    } else {
      targetRow = grouped[grouped.length - 1];
    }

    if (!targetRow) {
      el.innerHTML = `<div class="skeleton-row">❌ ไม่พบข้อมูลตามตัวกรองที่เลือก</div>`;
      return;
    }

    const ifr = Number(targetRow.ifr) || 0;
    const ifrTarget = Number(targetRow.target_ifr) || 1;
    const ifrMax = Math.max(3, Math.ceil(ifrTarget * 3));
    const isr = Number(targetRow.isr) || 0;
    const isrTarget = Number(targetRow.target_isr) || 2;
    const isrMax = Math.max(3, Math.ceil(isrTarget * 1.5));

    if (noteEl) {
      noteEl.innerHTML = `📅 ข้อมูลเดือน ${formatMonthThai(targetRow.month)}`;
      noteEl.style.color = "var(--text-muted)";
    }

    el.innerHTML = `
      <div class="gauge-card">
        ${renderGauge(ifr, ifrMax, ifrTarget)}
        <div class="gauge-value">${ifr.toFixed(2)}</div>
        <div class="gauge-target">เป้าหมาย &lt; ${ifrTarget.toFixed(2)}</div>
        <div class="gauge-card-label">IFR (อัตราความถี่)</div>
      </div>
      <div class="gauge-card">
        ${renderGauge(isr, isrMax, isrTarget)}
        <div class="gauge-value">${isr.toFixed(2)}</div>
        <div class="gauge-target">เป้าหมาย &lt; ${isrTarget.toFixed(2)}</div>
        <div class="gauge-card-label">ISR (อัตราความรุนแรง)</div>
      </div>
    `;
  } catch (err) {
    el.innerHTML = `<div class="skeleton-row">❌ ${escapeHtml(err.message)}</div>`;
  }
}

async function loadInspectionChart(preFetchedRows) {
  const el = document.getElementById("inspectionChart");
  showLoading(el);
  try {
    const allRows = preFetchedRows || await fetchSheetData(CONFIG.SHEETS.INSPECTION);
    const rows = applyClientFilter(allRows);
    if (!rows.length) { el.innerHTML = `<div class="skeleton-row">❌ ไม่พบข้อมูลตามตัวกรองที่เลือก</div>`; return; }
    const sum = (key) => rows.reduce((s, r) => s + (Number(r[key]) || 0), 0);
    const items = [
      { label: "Safety Inspection", value: sum('safety_inspection'), color: "blue" },
      { label: "Internal Audit",    value: sum('internal_audit'),    color: "green" },
      { label: "Monitoring",        value: sum('monitoring'),        color: "amber" },
    ];
    const maxVal = Math.max(...items.map(i => i.value), 1);
    el.innerHTML = items.map(i => `
      <div class="bar-item">
        <span class="bar-label">${i.label}</span>
        <div class="bar-track">
          <div class="bar-fill ${i.color}" style="width:${(i.value / maxVal) * 100}%">
            ${i.value > 0 ? i.value : ''}
          </div>
        </div>
        <span class="bar-value">${i.value}</span>
      </div>
    `).join("");
  } catch (err) {
    el.innerHTML = `<div class="skeleton-row">❌ ${escapeHtml(err.message)}</div>`;
  }
}

async function loadInspectionMiniTrend(preFetchedRows) {
  const el = document.getElementById("inspectionMiniTrend");
  const label = document.getElementById("inspectionTrendLabel");
  showLoading(el);
  try {
    const allRows = preFetchedRows || await fetchSheetData(CONFIG.SHEETS.INSPECTION);
    let yearScope = filterState.year;
    if (!yearScope) {
      const years = allRows.map(r => rowMonthValue(r)).filter(Boolean).map(m => m.slice(0, 4)).filter(y => /^\d{4}$/.test(y));
      yearScope = years.length > 0 ? String(Math.max(...years.map(Number))) : String(new Date().getFullYear());
    }
    let rows = allRows.filter(r => {
      const m = rowMonthValue(r);
      return m && m.slice(0, 4) === yearScope;
    });
    if (filterState.plant) rows = rows.filter(r => samePlant(r.plant, filterState.plant));
    if (label) label.textContent = `ปี ${Number(yearScope) + 543}`;
    if (!rows.length) { el.innerHTML = `<div class="skeleton-row">❌ ไม่พบข้อมูล</div>`; return; }

    const byMonth = {};
    rows.forEach(r => {
      const m = rowMonthValue(r);
      if (!m) return;
      if (!byMonth[m]) byMonth[m] = { safety_inspection: 0, internal_audit: 0, monitoring: 0 };
      byMonth[m].safety_inspection += Number(r.safety_inspection) || 0;
      byMonth[m].internal_audit    += Number(r.internal_audit)    || 0;
      byMonth[m].monitoring        += Number(r.monitoring)        || 0;
    });
    const months = Object.keys(byMonth).sort();
    const labels = months.map(m => MONTH_NAMES_TH[Number(m.slice(5,7)) - 1]);
    el.innerHTML = renderMiniBarTrend(labels, [
      { label: "Safety Inspection", color: "blue",  values: months.map(m => byMonth[m].safety_inspection) },
      { label: "Internal Audit",    color: "green", values: months.map(m => byMonth[m].internal_audit) },
      { label: "Monitoring",        color: "amber", values: months.map(m => byMonth[m].monitoring) },
    ]);
  } catch (err) {
    el.innerHTML = `<div class="skeleton-row">❌ ${escapeHtml(err.message)}</div>`;
  }
}

async function loadCarChart(preFetchedRows) {
  const el = document.getElementById("carChart");
  const scopeLabel = document.getElementById("carScopeLabel");
  showLoading(el);
  try {
    const allRows = preFetchedRows || await fetchSheetData(CONFIG.SHEETS.CAR);
    const rows = applyClientFilter(allRows);
    if (scopeLabel) scopeLabel.textContent = `${rows.length} แผนก/เดือน`;
    if (!rows.length) { el.innerHTML = `<div class="skeleton-row">❌ ไม่พบข้อมูลตามตัวกรองที่เลือก</div>`; return; }
    
    const totOpen    = rows.reduce((s, r) => s + (Number(r.open)    || 0), 0);
    const totClosed  = rows.reduce((s, r) => s + (Number(r.closed)  || 0), 0);
    const totOverdue = rows.reduce((s, r) => s + (Number(r.overdue) || 0), 0);
    const maxVal = Math.max(totOpen, totClosed, totOverdue, 1);
    
    const items = [
      { label: "เปิด",     value: totOpen,    color: "blue" },
      { label: "ปิดแล้ว", value: totClosed,  color: "green" },
      { label: "ค้าง",    value: totOverdue, color: "red" },
    ];
    el.innerHTML = items.map(i => `
      <div class="bar-item">
        <span class="bar-label">${i.label}</span>
        <div class="bar-track">
          <div class="bar-fill ${i.color}" style="width:${(i.value / maxVal) * 100}%">
            ${i.value > 0 ? i.value : ''}
          </div>
        </div>
        <span class="bar-value">${i.value}</span>
      </div>
    `).join("");
  } catch (err) {
    el.innerHTML = `<div class="skeleton-row">❌ ${escapeHtml(err.message)}</div>`;
  }
}

async function loadCarMiniTrend(preFetchedRows) {
  const el = document.getElementById("carMiniTrend");
  const label = document.getElementById("carTrendLabel");
  showLoading(el);
  try {
    const allRows = preFetchedRows || await fetchSheetData(CONFIG.SHEETS.CAR);
    let yearScope = filterState.year;
    if (!yearScope) {
      const years = allRows.map(r => rowMonthValue(r)).filter(Boolean).map(m => m.slice(0, 4)).filter(y => /^\d{4}$/.test(y));
      yearScope = years.length > 0 ? String(Math.max(...years.map(Number))) : String(new Date().getFullYear());
    }
    let rows = allRows.filter(r => {
      const m = rowMonthValue(r);
      return m && m.slice(0, 4) === yearScope;
    });
    if (filterState.plant) rows = rows.filter(r => samePlant(r.plant, filterState.plant));
    if (label) label.textContent = `ปี ${Number(yearScope) + 543}`;
    if (!rows.length) { el.innerHTML = `<div class="skeleton-row">❌ ไม่พบข้อมูล</div>`; return; }

    const byMonth = {};
    rows.forEach(r => {
      const m = rowMonthValue(r);
      if (!m) return;
      if (!byMonth[m]) byMonth[m] = { open: 0, closed: 0, overdue: 0 };
      byMonth[m].open    += Number(r.open)    || 0;
      byMonth[m].closed  += Number(r.closed)  || 0;
      byMonth[m].overdue += Number(r.overdue) || 0;
    });
    const months = Object.keys(byMonth).sort();
    const labels = months.map(m => MONTH_NAMES_TH[Number(m.slice(5,7)) - 1]);
    el.innerHTML = renderMiniBarTrend(labels, [
      { label: "เปิด",     color: "blue",  values: months.map(m => byMonth[m].open) },
      { label: "ปิดแล้ว",  color: "green", values: months.map(m => byMonth[m].closed) },
      { label: "ค้าง",     color: "red",   values: months.map(m => byMonth[m].overdue) },
    ]);
  } catch (err) {
    el.innerHTML = `<div class="skeleton-row">❌ ${escapeHtml(err.message)}</div>`;
  }
}

async function loadLegal(preFetchedRows) {
  const tbody = document.querySelector("#legalTable tbody");
  const donutEl = document.getElementById("legalDonut");
  tbody.innerHTML = `<tr><td colspan="5" class="skeleton-row">⏳ กำลังโหลด...</td></tr>`;
  try {
    const allRows = preFetchedRows || await fetchSheetData(CONFIG.SHEETS.LEGAL);
    const rows = applyClientFilter(allRows, { requireMonth: false });
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="skeleton-row">❌ ไม่พบข้อมูลตามตัวกรองที่เลือก</td></tr>`;
      if (donutEl) donutEl.innerHTML = "";
      return;
    }
    const norm = (s) => {
      const v = (s || "").toLowerCase();
      if (v.includes("ส่งแล้ว") || v.includes("ปกติ") || v === "good") return "good";
      if (v.includes("ใกล้") || v === "warn") return "warn";
      if (v.includes("เกิน") || v === "bad")  return "bad";
      return "good";
    };
    const counts = { good: 0, warn: 0, bad: 0 };
    rows.forEach(r => counts[norm(r.status)]++);
    const total = rows.length;

    if (donutEl) {
      donutEl.innerHTML = `
        <div class="donut-wrap">
          ${renderDonut([
            { value: counts.good, color: "#10B981" },
            { value: counts.warn, color: "#F59E0B" },
            { value: counts.bad,  color: "#EF4444" }
          ], "ทั้งหมด", total)}
          <div class="donut-legend">
            <div class="donut-legend-item"><span class="sw" style="background:#10B981"></span>ปกติ <b>${counts.good} รายการ (${Math.round(counts.good/total*100)}%)</b></div>
            <div class="donut-legend-item"><span class="sw" style="background:#F59E0B"></span>ใกล้ครบกำหนด <b>${counts.warn} รายการ (${Math.round(counts.warn/total*100)}%)</b></div>
            <div class="donut-legend-item"><span class="sw" style="background:#EF4444"></span>เกินกำหนด <b>${counts.bad} รายการ (${Math.round(counts.bad/total*100)}%)</b></div>
          </div>
        </div>
      `;
    }
    tbody.innerHTML = rows.map(r => `
      <tr>
        <td>${escapeHtml(r.item ?? "-")}</td>
        <td>${escapeHtml(r.agency ?? "-")}</td>
        <td>${formatDateThai(r.due_date)}</td>
        <td>${r.sent_date ? formatDateThai(r.sent_date) : "-"}</td>
        <td>${legalBadge(r.status)}</td>
      </tr>
    `).join("");
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5">❌ ${escapeHtml(err.message)}</td></tr>`;
    if (donutEl) donutEl.innerHTML = "";
  }
}

// ============ Accident Insights & Body Map ============

function bodyColorFromCount(count, maxCount) {
  if (!count) return "#E3EEFD";
  const stops = ["#C5D9F7", "#8BB5ED", "#5A94E0", "#3B82F6", "#1E6FD9", "#1557B0"];
  const ratio = maxCount ? count / maxCount : 0;
  const idx = Math.min(stops.length - 1, Math.round(ratio * (stops.length - 1)));
  return stops[idx];
}

function bodyZoneLabelTH(key) {
  const map = {
    head: "ศีรษะ / ใบหน้า", ear: "หู", eye: "ตา", shoulder: "ไหล่", arm: "แขน",
    hand: "มือ", finger: "นิ้วมือ",
    torso: "ลำตัว / เอว", back: "หลัง", leg: "ขา", foot: "เท้า", toe: "นิ้วเท้า"
  };
  return map[key] || key;
}

function bodyFigureSvg(colors) {
  const { head: headFill, ear: earFill, eye: eyeFill, shoulder: shoulderFill, arm: armFill, hand: handFill, finger: fingerFill, torso: torsoFill, leg: legFill, foot: footFill, toe: toeFill } = colors;
  return `
  <svg viewBox="0 0 200 380" width="190" style="display:block;">
    <ellipse cx="100" cy="371" rx="52" ry="6" fill="#1A365D" opacity="0.06"/>
    <path d="M77,231 C74,258 72,286 74,313 C74.6,326 75.6,340 77,352 L93,352 C92.4,338 91.8,324 91.6,308 C91.4,282 91.6,255 92,231 Z" fill="${legFill}" stroke="#CBD5E1" stroke-width="1"/>
    <path d="M123,231 C126,258 128,286 126,313 C125.4,326 124.4,340 123,352 L107,352 C107.6,338 108.2,324 108.4,308 C108.6,282 108.4,255 108,231 Z" fill="${legFill}" stroke="#CBD5E1" stroke-width="1"/>
    <ellipse cx="77" cy="357" rx="14" ry="8" fill="${footFill}" stroke="#CBD5E1" stroke-width="1" transform="rotate(-10 77 357)"/>
    <ellipse cx="123" cy="357" rx="14" ry="8" fill="${footFill}" stroke="#CBD5E1" stroke-width="1" transform="rotate(10 123 357)"/>
    <circle cx="64" cy="354" r="2.6" fill="${toeFill}" stroke="#CBD5E1" stroke-width="0.6"/>
    <circle cx="63.5" cy="359" r="2.6" fill="${toeFill}" stroke="#CBD5E1" stroke-width="0.6"/>
    <circle cx="64.5" cy="364" r="2.6" fill="${toeFill}" stroke="#CBD5E1" stroke-width="0.6"/>
    <circle cx="136" cy="354" r="2.6" fill="${toeFill}" stroke="#CBD5E1" stroke-width="0.6"/>
    <circle cx="136.5" cy="359" r="2.6" fill="${toeFill}" stroke="#CBD5E1" stroke-width="0.6"/>
    <circle cx="135.5" cy="364" r="2.6" fill="${toeFill}" stroke="#CBD5E1" stroke-width="0.6"/>
    <path d="M100,120 C87,120 76,129 71,142 C66,157 65,175 68,196 C70,211 75,223 80,233 L120,233 C125,223 130,211 132,196 C135,175 134,157 129,142 C124,129 113,120 100,120 Z" fill="${torsoFill}" stroke="#CBD5E1" stroke-width="1"/>
    <ellipse cx="61" cy="141" rx="15.5" ry="12.5" fill="${shoulderFill}" stroke="#CBD5E1" stroke-width="1"/>
    <ellipse cx="139" cy="141" rx="15.5" ry="12.5" fill="${shoulderFill}" stroke="#CBD5E1" stroke-width="1"/>
    <path d="M52,147 C45,168 41,192 44,215 C45,224 47,233 51,240 L64,236 C61,220 60,202 61,184 C61.6,172 60.4,159 56,147 Z" fill="${armFill}" stroke="#CBD5E1" stroke-width="1"/>
    <path d="M148,147 C155,168 159,192 156,215 C155,224 153,233 149,240 L136,236 C139,220 140,202 139,184 C138.4,172 139.6,159 144,147 Z" fill="${armFill}" stroke="#CBD5E1" stroke-width="1"/>
    <circle cx="53" cy="246" r="10" fill="${handFill}" stroke="#CBD5E1" stroke-width="1"/>
    <circle cx="147" cy="246" r="10" fill="${handFill}" stroke="#CBD5E1" stroke-width="1"/>
    <g>
      <rect x="38" y="250" width="4.4" height="11" rx="2.2" fill="${fingerFill}" stroke="#CBD5E1" stroke-width="0.6" transform="rotate(-18 40 250)"/>
      <rect x="44" y="253" width="4.4" height="13" rx="2.2" fill="${fingerFill}" stroke="#CBD5E1" stroke-width="0.6" transform="rotate(-6 46 253)"/>
      <rect x="51" y="254" width="4.4" height="13" rx="2.2" fill="${fingerFill}" stroke="#CBD5E1" stroke-width="0.6" transform="rotate(6 53 254)"/>
      <rect x="58" y="252" width="4.4" height="11" rx="2.2" fill="${fingerFill}" stroke="#CBD5E1" stroke-width="0.6" transform="rotate(18 60 252)"/>
    </g>
    <g>
      <rect x="157.6" y="250" width="4.4" height="11" rx="2.2" fill="${fingerFill}" stroke="#CBD5E1" stroke-width="0.6" transform="rotate(18 159.8 250)"/>
      <rect x="151.6" y="253" width="4.4" height="13" rx="2.2" fill="${fingerFill}" stroke="#CBD5E1" stroke-width="0.6" transform="rotate(6 153.8 253)"/>
      <rect x="144.6" y="254" width="4.4" height="13" rx="2.2" fill="${fingerFill}" stroke="#CBD5E1" stroke-width="0.6" transform="rotate(-6 146.8 254)"/>
      <rect x="137.6" y="252" width="4.4" height="11" rx="2.2" fill="${fingerFill}" stroke="#CBD5E1" stroke-width="0.6" transform="rotate(-18 139.8 252)"/>
    </g>
    <path d="M90,96 L110,96 L110,116 C110,122 90,122 90,116 Z" fill="${headFill}" stroke="#CBD5E1" stroke-width="1"/>
    <ellipse cx="70" cy="68" rx="6" ry="10" fill="${earFill}" stroke="#CBD5E1" stroke-width="1"/>
    <ellipse cx="130" cy="68" rx="6" ry="10" fill="${earFill}" stroke="#CBD5E1" stroke-width="1"/>
    <ellipse cx="100" cy="66" rx="29" ry="32" fill="${headFill}" stroke="#CBD5E1" stroke-width="1"/>
    <circle cx="88" cy="62" r="5" fill="${eyeFill}" stroke="#94A3B8" stroke-width="0.75"/>
    <circle cx="112" cy="62" r="5" fill="${eyeFill}" stroke="#94A3B8" stroke-width="0.75"/>
    <circle cx="88" cy="62" r="1.6" fill="#1A365D" opacity="0.55"/>
    <circle cx="112" cy="62" r="1.6" fill="#1A365D" opacity="0.55"/>
  </svg>`;
}

function renderBodyMap(bodyParts) {
  const el = document.getElementById("bodyMapChart");
  const totalEl = document.getElementById("bodyMapTotal");
  if (!el) return;
  const counts = {
    head:     (bodyParts["คอ ศีรษะ"] || 0) + (bodyParts["ใบหน้า"] || 0),
    ear:      (bodyParts["หู"] || 0),
    eye:      (bodyParts["ตา"] || 0),
    shoulder: (bodyParts["ไหล่"] || 0),
    arm:      (bodyParts["แขน"] || 0),
    hand:     (bodyParts["มือ"] || 0),
    finger:   (bodyParts["นิ้วมือ"] || 0),
    torso:    (bodyParts["ลำตัว เอว"] || 0),
    back:     (bodyParts["หลัง"] || 0),
    leg:      (bodyParts["ขา"] || 0),
    foot:     (bodyParts["เท้า"] || 0),
    toe:      (bodyParts["นิ้วเท้า"] || 0),
  };
  const multi = bodyParts["บาดเจ็บหลายส่วน"] || 0;
  const other = bodyParts["อวัยวะอื่นๆ"] || 0;
  const totalAll = Object.values(bodyParts || {}).reduce((s, v) => s + v, 0);

  if (totalEl) totalEl.textContent = `${totalAll} จุด`;
  if (!totalAll) {
    el.innerHTML = `<div class="skeleton-row">❌ ไม่พบข้อมูลตำแหน่งบาดเจ็บตามตัวกรองที่เลือก</div>`;
    return;
  }

  const maxCount = Math.max(...Object.values(counts), 1);
  const colors = {};
  Object.keys(counts).forEach(k => { colors[k] = bodyColorFromCount(counts[k], maxCount); });
  const legendRows = Object.entries(counts)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `<div class="donut-legend-item"><span class="sw" style="background:${colors[k]}"></span>${bodyZoneLabelTH(k)} <b>${v} ครั้ง</b></div>`)
    .join("");
  const multiRow = multi ? `<div class="donut-legend-item"><span class="sw" style="background:${bodyColorFromCount(multi, maxCount)}"></span>บาดเจ็บหลายส่วน <b>${multi} ครั้ง</b></div>` : '';
  const otherRow = other ? `<div class="donut-legend-item"><span class="sw" style="background:#94A3B8"></span>อวัยวะอื่นๆ <b>${other} ครั้ง</b></div>` : '';

  el.innerHTML = `
    <div style="display:flex;gap:20px;flex-wrap:wrap;align-items:center;justify-content:center;">
      <div style="text-align:center;">
        ${bodyFigureSvg(colors)}
        <div style="font-size:11px;color:var(--text-muted);margin-top:2px;font-weight:600;">ด้านหน้า (Front)</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:7px;min-width:180px;">
        ${legendRows}${multiRow}${otherRow}
      </div>
    </div>
  `;
}

function renderCauseNatureDonut(dataObj, elId, totalElId, unitLabel) {
  const el = document.getElementById(elId);
  const totalEl = document.getElementById(totalElId);
  if (!el) return;
  const entries = Object.entries(dataObj || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!entries.length) {
    el.innerHTML = `<div class="skeleton-row">❌ ไม่พบข้อมูลตามตัวกรองที่เลือก</div>`;
    if (totalEl) totalEl.textContent = "0 รายการ";
    return;
  }
  const total = entries.reduce((s, [, v]) => s + v, 0);
  const colors = ["#2563EB", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6", "#0E7490", "#DB2777", "#65A30D", "#D97706", "#475569", "#0891B2", "#B45309"];
  const segments = entries.map(([label, value], i) => ({ value, color: colors[i % colors.length], label }));
  if (totalEl) totalEl.textContent = `${total} รายการ`;
  el.innerHTML = `
    <div class="donut-wrap">
      ${renderDonut(segments, "ทั้งหมด", total)}
      <div class="donut-legend">
        ${segments.map(s => `
          <div class="donut-legend-item"><span class="sw" style="background:${s.color}"></span>${escapeHtml(s.label)} <b>${s.value} รายการ (${Math.round(s.value / total * 100)}%)</b></div>
        `).join("")}
      </div>
    </div>
  `;
}

function renderHorizontalBar(dataObj, elId) {
  const el = document.getElementById(elId);
  if (!el) return;
  const entries = Object.entries(dataObj || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!entries.length) { el.innerHTML = `<div class="skeleton-row">❌ ไม่พบข้อมูลตามตัวกรองที่เลือก</div>`; return; }
  const maxVal = Math.max(...entries.map(e => e[1]), 1);
  const palette = ["blue", "green", "amber", "purple", "red"];
  el.innerHTML = entries.map(([label, value], i) => `
    <div class="bar-item">
      <span class="bar-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
      <div class="bar-track">
        <div class="bar-fill ${palette[i % palette.length]}" style="width:${(value / maxVal) * 100}%">
          ${value > 0 ? value : ''}
        </div>
      </div>
      <span class="bar-value">${value}</span>
    </div>
  `).join("");
}

function renderHorizontalBarWithTotal(entries, elId, totalElId, unitLabel) {
  const el = document.getElementById(elId);
  const totalEl = document.getElementById(totalElId);
  if (!el) return;
  const total = entries.reduce((s, [, v]) => s + v, 0);
  if (totalEl) totalEl.textContent = `${formatNum(total)} ${unitLabel || 'ครั้ง'}`;
  if (!entries.length || total === 0) {
    el.innerHTML = `<div class="empty-state" style="padding:16px 10px;text-align:center;color:var(--text-muted);font-size:12px;"><div style="font-size:20px;margin-bottom:4px;">✨</div><div>ไม่มีสถิติอุบัติเหตุตามตัวกรองที่เลือก</div></div>`;
    return;
  }
  const maxVal = Math.max(...entries.map(([, v]) => v), 1);
  const palette = ["blue", "green", "amber", "purple", "red"];
  el.innerHTML = entries.map(([label, value], i) => `
    <div class="bar-item">
      <span class="bar-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
      <div class="bar-track">
        <div class="bar-fill ${palette[i % palette.length]}" style="width:${maxVal ? (value / maxVal) * 100 : 0}%">
          ${value > 0 ? formatNum(value) : ''}
        </div>
      </div>
      <span class="bar-value">${formatNum(value)}</span>
    </div>
  `).join("");
}

async function loadAccidentInsights(preFetchedStats) {
  const bodyEl       = document.getElementById("bodyMapChart");
  const causeDonutEl = document.getElementById("causeDonutChart");
  const causeBarEl   = document.getElementById("causeBarChart");
  [bodyEl, causeDonutEl, causeBarEl].forEach(el => el && showLoading(el));
  try {
    const stats = preFetchedStats || await fetchAccidentStats(filterState.plant, filterState.month, filterState.year);
    renderBodyMap(stats.bodyParts);
    renderCauseNatureDonut(stats.natures, "causeDonutChart", "causeDonutTotal", "ลักษณะการเกิดอุบัติเหตุ");
    renderHorizontalBar(stats.causes, "causeBarChart");
  } catch (err) {
    [bodyEl, causeDonutEl, causeBarEl].forEach(el => {
      if (el) el.innerHTML = `<div class="skeleton-row">❌ ${escapeHtml(err.message)}</div>`;
    });
  }
}

async function loadAccidentAnalytics(preFetchedAnalytics) {
  const ids = ["yearlyAccidentChart", "lostDaysChart", "deptAccidentChart", "ageRangeChart", "tenureRangeChart", "timeRangeChart", "nationalityChart"];
  ids.forEach(id => { const el = document.getElementById(id); if (el) showLoading(el); });

  try {
    const a = preFetchedAnalytics || await fetchAccidentAnalytics(filterState.plant, filterState.year);
    const targetYearBE = a.targetYearBE || (new Date().getFullYear() + 543);

    for (let i = 1; i <= 6; i++) {
      const lbl = document.getElementById(`demoYearLabel${i}`);
      if (lbl) lbl.textContent = `ปี ${targetYearBE}`;
    }

    const currentYearBE = new Date().getFullYear() + 543;
    const maxYearBE = Math.max(targetYearBE, currentYearBE);
    
    // คำนวณช่วงปีที่เหมาะสม (ไม่แสดงปีย้อนหลังยาวเกินไปถ้าไม่มีข้อมูล เพื่อให้กราฟสวยงาม)
    const yearsWithCounts = Object.keys(a.yearlyCounts || {}).map(Number).filter(y => !isNaN(y) && a.yearlyCounts[y] > 0);
    const minDataYearBE = yearsWithCounts.length > 0 ? Math.min(...yearsWithCounts) : maxYearBE - 4;
    const startYearBE = Math.min(minDataYearBE, maxYearBE - 4);

    const yearEntries = [];
    for (let y = startYearBE; y <= maxYearBE; y++) {
      yearEntries.push([String(y), Number(a.yearlyCounts[y]) || 0]);
    }
    renderHorizontalBarWithTotal(yearEntries, "yearlyAccidentChart", "yearlyAccidentTotal", "ครั้ง");

    const lostDaysEntries = MONTH_NAMES_TH.map((label, i) => {
      const mm = String(i + 1).padStart(2, '0');
      return [label, Number(a.monthlyLostDays[mm]) || 0];
    });
    renderHorizontalBarWithTotal(lostDaysEntries, "lostDaysChart", null, "วัน");

    const sortDesc = (obj) => Object.entries(obj || {}).sort((x, y) => y[1] - x[1]);
    renderHorizontalBarWithTotal(sortDesc(a.byDepartment), "deptAccidentChart", null, "ครั้ง");
    renderHorizontalBarWithTotal(sortDesc(a.byNationality), "nationalityChart", null, "ครั้ง");

    const keepOrder = (obj) => Object.entries(obj || {});
    renderHorizontalBarWithTotal(keepOrder(a.byAgeRange), "ageRangeChart", null, "ครั้ง");
    renderHorizontalBarWithTotal(keepOrder(a.byTenureRange), "tenureRangeChart", null, "ครั้ง");
    renderHorizontalBarWithTotal(keepOrder(a.byTimeRange), "timeRangeChart", null, "ครั้ง");
  } catch (err) {
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = `<div class="skeleton-row">❌ ${escapeHtml(err.message)}</div>`;
    });
  }
}

async function loadAllDashboardData() {
  try {
    // โหลดข้อมูลทุกชุดพร้อมกันแบบขนาน (Single Pass Batch) ป้องกันการส่ง request ซ้ำซ้อนไปยัง Google Apps Script
    const [kpiRows, inspectionRows, carRows, legalRows, accidentStats, daysAuto, accidentAnalytics] = await Promise.all([
      fetchSheetData(CONFIG.SHEETS.KPI).catch(err => { console.warn("fetch KPI failed:", err); return []; }),
      fetchSheetData(CONFIG.SHEETS.INSPECTION).catch(err => { console.warn("fetch Inspection failed:", err); return []; }),
      fetchSheetData(CONFIG.SHEETS.CAR).catch(err => { console.warn("fetch CAR failed:", err); return []; }),
      fetchSheetData(CONFIG.SHEETS.LEGAL).catch(err => { console.warn("fetch Legal failed:", err); return []; }),
      fetchAccidentStats(filterState.plant, filterState.month, filterState.year),
      fetchDaysNoIncident(filterState.plant),
      fetchAccidentAnalytics(filterState.plant, filterState.year)
    ]);

    await Promise.all([
      loadKpi(kpiRows, accidentStats, daysAuto),
      loadTrendChart(kpiRows, accidentStats),
      loadGauges(kpiRows, accidentStats),
      loadInspectionChart(inspectionRows),
      loadInspectionMiniTrend(inspectionRows),
      loadCarChart(carRows),
      loadCarMiniTrend(carRows),
      loadLegal(legalRows),
      loadAccidentInsights(accidentStats),
      loadAccidentAnalytics(accidentAnalytics)
    ]);
  } catch (err) {
    showToast(`❌ ${err.message}`, true);
  }
}

// ============ Edit View & Form Management ============

const SCHEMAS = {
  KPI: {
    sheet: CONFIG.SHEETS.KPI,
    label: "📊 KPI รายเดือน",
    fields: [
      { key: "month",             label: "เดือน (YYYY-MM)",     type: "month",  required: true },
      { key: "plant",             label: "Plant",                type: "plant",  required: true },
      { key: "total_incidents",   label: "อุบัติเหตุทั้งหมด",  type: "number" },
      { key: "target_incidents",  label: "เป้าหมายอุบัติเหตุ", type: "number" },
      { key: "lti",               label: "อุบัติเหตุหยุดงาน (LTI)", type: "number" },
      { key: "target_lti",        label: "เป้าหมาย LTI",         type: "number" },
      { key: "not_lti",           label: "อุบัติเหตุไม่หยุดงาน",    type: "number" },
      { key: "target_not_lti",    label: "เป้าหมายไม่หยุดงาน",   type: "number" },
      { key: "near_miss",         label: "Near Miss",            type: "number" },
      { key: "target_near_miss",  label: "เป้าหมาย Near Miss",   type: "number" },
      { key: "days_no_incident",  label: "วันปลอดอุบัติเหตุ",   type: "number" },
      { key: "ifr",               label: "IFR (อัตราความถี่)",         type: "number" },
      { key: "target_ifr",        label: "เป้าหมาย IFR",               type: "number" },
      { key: "isr",               label: "ISR (อัตราความรุนแรง)",      type: "number" },
      { key: "target_isr",        label: "เป้าหมาย ISR",               type: "number" },
    ],
  },
  INSPECTION: {
    sheet: CONFIG.SHEETS.INSPECTION,
    label: "📋 การตรวจความปลอดภัย",
    fields: [
      { key: "month",              label: "เดือน (YYYY-MM)",      type: "month",  required: true },
      { key: "plant",              label: "Plant",                 type: "plant",  required: true },
      { key: "safety_inspection",  label: "Safety Inspection",     type: "number" },
      { key: "internal_audit",     label: "Internal Audit",        type: "number" },
      { key: "monitoring",         label: "Monitoring",            type: "number" },
    ],
  },
  CAR: {
    sheet: CONFIG.SHEETS.CAR,
    label: "📌 Corrective Action",
    fields: [
      { key: "month",      label: "เดือน (YYYY-MM)", type: "month",  required: true },
      { key: "plant",      label: "Plant",            type: "plant",  required: true },
      { key: "department", label: "หน่วยงาน",        type: "text",   required: true },
      { key: "open",       label: "เปิด",             type: "number" },
      { key: "closed",     label: "ปิดแล้ว",          type: "number" },
      { key: "overdue",    label: "ค้าง",             type: "number" },
    ],
  },
  LEGAL: {
    sheet: CONFIG.SHEETS.LEGAL,
    label: "📮 รายงานส่งราชการ",
    fields: [
      { key: "item",      label: "ชื่อรายงานที่ต้องส่ง", type: "text",   required: true },
      { key: "plant",     label: "Plant",                type: "plant",  required: true },
      { key: "agency",    label: "หน่วยงานราชการ",       type: "text" },
      { key: "due_date",  label: "กำหนดส่ง",             type: "date" },
      { key: "sent_date", label: "วันที่ส่ง",             type: "date" },
      { key: "status",    label: "สถานะการส่ง",          type: "select", options: ["ส่งแล้ว","ใกล้ครบกำหนดส่ง","เกินกำหนดส่ง"] },
    ],
  },
  EMPLOYEE: {
    sheet: CONFIG.SHEETS.EMPLOYEE,
    label: "👤 พนักงาน",
    fields: [
      { key: "รหัสพนักงาน",  label: "รหัสพนักงาน",  type: "text", required: true },
      { key: "ชื่อ-นามสกุล", label: "ชื่อ-นามสกุล", type: "text", required: true },
      { key: "แผนก",         label: "แผนก",          type: "text" },
      { key: "ตำแหน่ง",     label: "ตำแหน่ง",        type: "text" },
      { key: "Plant",        label: "Plant",          type: "plant" },
      { key: "สัญชาติ",      label: "สัญชาติ",        type: "select", options: ["ไทย","พม่า","เมียนมา","อื่นๆ"] },
      { key: "วันเกิด",      label: "วันเกิด",        type: "date" },
      { key: "วันที่เริ่มงาน", label: "วันที่เริ่มงาน", type: "date" },
    ],
  },
  ACCIDENT: {
    sheet: CONFIG.SHEETS.ACCIDENT,
    label: "🚑 รายงานอุบัติเหตุ",
    custom: true,
    fields: [
      { key: "accident_date",     label: "วันที่เกิดอุบัติเหตุ" },
      { key: "accident_time",     label: "เวลา" },
      { key: "company",           label: "บริษัท" },
      { key: "emp_code",          label: "รหัสพนักงาน" },
      { key: "emp_name",          label: "ชื่อพนักงาน" },
      { key: "department",        label: "ฝ่าย/หน่วยงาน" },
      { key: "severity_type",     label: "ความรุนแรง" },
      { key: "lost_time",         label: "หยุดงาน" },
      { key: "leave_actual_days", label: "จำนวนวันหยุด" },
    ],
  },
};

const ACCIDENT_OPTIONS = {
  injured_parts: ["ตา","หู","คอ ศีรษะ","ใบหน้า","มือ","นิ้วมือ","แขน","ลำตัว เอว","หลัง","ไหล่","เท้า","นิ้วเท้า","ขา","บาดเจ็บหลายส่วน","อวัยวะอื่นๆ"],
  cause: ["ยานพาหนะ","เครื่องจักร","ตกจากที่สูง","ของหล่นทับ","ลื่นล้ม","ความร้อน","ไฟฟ้า","สิ่งมีพิษ สารเคมี","ระเบิด","เศษวัสดุ","ถูกทำร้ายร่างกาย","เสียงในโรงงาน","วัตถุหรือสิ่งของทับ กระแทก","โรคเนื่องจากการทำงาน","ยกของหนัก","อื่นๆ"],
  nature: ["ตกจากที่สูง","หกล้ม ลื่นล้ม","อาคารหรือสิ่งก่อสร้างพังทับ","วัตถุหรือสิ่งของพังทลาย/หล่น","วัตถุหรือสิ่งของหนีบทับ","วัตถุหรือสิ่งของตัด บาด ทิ่ม","วัตถุหรือสิ่งของกระเด็นเข้าตา","ยกหรือเคลื่อนย้ายของหนัก","อาการเจ็บป่วยจากท่าทางการทำงาน","อุบัติเหตุจากยานพาหนะ","วัตถุหรือสิ่งของระเบิด","ไฟฟ้าช็อต","ผลจากความร้อนสูงหรือสัมผัสความร้อน","ผลจากความเย็นจัดหรือสัมผัสความเย็น","สัมผัสสิ่งมีพิษ สารเคมี","แพ้จากการสัมผัสสิ่งของ","อันตรายจากแสง","อันตรายจากรังสี","ถูกทำร้ายร่างกาย","ถูกสัตว์ทำร้าย","โรคเนื่องจากการทำงาน","อื่นๆ"],
  severity_type: ["ปฐมพยาบาล (First Aid)","รักษาพยาบาล (Medical Treatment)","สูญเสียอวัยวะบางส่วน (Partial Disability)","ทุพพลภาพ (Disability)","เสียชีวิต (Fatality)"]
};

let employeeCache = null;
async function getEmployeeCache(forceReload = false) {
  if (employeeCache && !forceReload) return employeeCache;
  try {
    employeeCache = await fetchSheetData(CONFIG.SHEETS.EMPLOYEE);
  } catch (err) {
    employeeCache = [];
  }
  return employeeCache;
}

function matchEmployeeFromDatalistValue(value) {
  if (!value || !employeeCache) return null;
  const val = String(value).trim().toLowerCase();
  const code = val.includes(" - ") ? val.split(" - ")[0].trim() : val;
  return employeeCache.find(e => String(e["รหัสพนักงาน"] || "").trim().toLowerCase() === code) ||
         employeeCache.find(e => String(e["ชื่อ-นามสกุล"] || "").trim().toLowerCase() === val) ||
         null;
}

function checkboxGroupHtml(groupName, options, selected) {
  const sel = selected || [];
  return `<div class="chip-check-group">` + options.map(o => `
    <label class="chip-check">
      <input type="checkbox" data-group="${groupName}" value="${escapeHtml(o)}" ${sel.includes(o) ? "checked" : ""}>
      <span>${escapeHtml(o)}</span>
    </label>`).join("") + `</div>`;
}

function getCheckedGroup(groupName) {
  return Array.from(document.querySelectorAll(`input[type="checkbox"][data-group="${groupName}"]:checked`)).map(el => el.value);
}

function renderAccidentForm() {
  const plantOpts = CONFIG.PLANTS.map(p => `<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join("");
  const fieldGridEl = document.getElementById("fieldGrid");
  fieldGridEl.classList.add("accident-mode");
  fieldGridEl.innerHTML = `
    <div class="accident-form-sections">

      <div class="accident-section acc-employee">
        <div class="accident-section-head">
          <div class="accident-section-icon">🏢</div>
          <div class="accident-section-titles">
            <div class="accident-section-title">ข้อมูลพนักงาน</div>
            <div class="accident-section-sub">ผู้ประสบอุบัติเหตุ — ค้นหาจากรายชื่อพนักงานเพื่อดึงข้อมูลอัตโนมัติ</div>
          </div>
        </div>
        <div class="accident-section-body">
          <div class="field-grid">
            <div class="field"><label>บริษัท</label>
              <select id="acc_company"><option value="">-- เลือกบริษัท --</option>${plantOpts}</select>
            </div>
            <div class="field wide">
              <label>🔍 ค้นหาพนักงาน (พิมพ์รหัสหรือชื่อ แล้วเลือกจากรายการ)</label>
              <input id="acc_emp_search" type="text" list="acc_emp_datalist" placeholder="พิมพ์รหัสพนักงานหรือชื่อ-นามสกุล...">
              <datalist id="acc_emp_datalist"></datalist>
              <div class="hint">เลือกพนักงานจากรายการเพื่อดึงรหัส/ตำแหน่ง/หน่วยงานอัตโนมัติจากชีต Employee</div>
            </div>
            <div class="field"><label>รหัสพนักงาน</label><input id="acc_emp_code" type="text"></div>
            <div class="field"><label>ชื่อพนักงาน <span style="color:var(--red)">*</span></label><input id="acc_emp_name" type="text"></div>
            <div class="field"><label>ตำแหน่ง</label><input id="acc_position" type="text"></div>
            <div class="field"><label>ฝ่าย/หน่วยงาน</label><input id="acc_department" type="text"></div>
            <div class="field"><label>อายุ</label><input id="acc_age" type="number" step="1"></div>
            <div class="field"><label>สัญชาติ</label><input id="acc_nationality" type="text"></div>
            <div class="field"><label>อายุงาน (ปี)</label><input id="acc_tenure_years" type="number" step="1"></div>
            <div class="field"><label>อายุงาน (เดือน)</label><input id="acc_tenure_months" type="number" step="1"></div>
            <div class="field"><label>อายุงาน (วัน)</label><input id="acc_tenure_days" type="number" step="1"></div>
          </div>
        </div>
      </div>

      <div class="accident-section acc-supervisor">
        <div class="accident-section-head">
          <div class="accident-section-icon">👔</div>
          <div class="accident-section-titles">
            <div class="accident-section-title">ผู้บังคับบัญชา</div>
            <div class="accident-section-sub">ผจก. / หัวหน้างานที่ดูแลผู้ประสบอุบัติเหตุ</div>
          </div>
        </div>
        <div class="accident-section-body">
          <div class="field-grid">
            <div class="field wide">
              <label>🔍 ค้นหา ผจก./หัวหน้างาน</label>
              <input id="acc_sup_search" type="text" list="acc_sup_datalist" placeholder="พิมพ์รหัสหรือชื่อหัวหน้างาน...">
              <datalist id="acc_sup_datalist"></datalist>
            </div>
            <div class="field"><label>รหัสผจก./หัวหน้างาน</label><input id="acc_supervisor_code" type="text"></div>
            <div class="field"><label>ชื่อผจก./หัวหน้างาน</label><input id="acc_supervisor_name" type="text"></div>
          </div>
        </div>
      </div>

      <div class="accident-section acc-when">
        <div class="accident-section-head">
          <div class="accident-section-icon">🗓️</div>
          <div class="accident-section-titles">
            <div class="accident-section-title">วัน เวลา และสถานที่เกิดเหตุ</div>
            <div class="accident-section-sub">ระบุเวลาและอุปกรณ์ / สถานที่ที่เกี่ยวข้องกับอุบัติเหตุ</div>
          </div>
        </div>
        <div class="accident-section-body">
          <div class="field-grid">
            <div class="field"><label>วันที่เกิดอุบัติเหตุ <span style="color:var(--red)">*</span></label><input id="acc_accident_date" type="date"></div>
            <div class="field"><label>เวลาที่เกิดอุบัติเหตุ (24 ชม.)</label>
              <input id="acc_accident_time" type="text" inputmode="numeric" placeholder="HH:MM เช่น 14:30" maxlength="5">
              <div class="hint">กรอกเวลาแบบ 24 ชั่วโมง (00:00 - 23:59)</div>
            </div>
            <div class="field"><label>เครื่องจักร เครื่องมือ/อุปกรณ์ที่เกี่ยวข้อง</label><input id="acc_equipment" type="text"></div>
            <div class="field"><label>สถานที่เกิดอุบัติเหตุ</label><input id="acc_location" type="text"></div>
          </div>
        </div>
      </div>

      <div class="accident-section acc-narrative">
        <div class="accident-section-head">
          <div class="accident-section-icon">📝</div>
          <div class="accident-section-titles">
            <div class="accident-section-title">รายละเอียดเหตุการณ์อุบัติเหตุ</div>
            <div class="accident-section-sub">อธิบายเหตุการณ์ ผลที่เกิดขึ้น และการรักษาเบื้องต้น</div>
          </div>
        </div>
        <div class="accident-section-body">
          <div class="field-grid">
            <div class="field wide"><label>รายละเอียดของอุบัติเหตุที่เกิดขึ้น</label><textarea id="acc_incident_detail"></textarea></div>
            <div class="field wide"><label>ผลของอุบัติเหตุ</label><textarea id="acc_incident_result"></textarea></div>
            <div class="field wide"><label>รายละเอียดการรักษา</label><textarea id="acc_treatment_detail"></textarea></div>
          </div>
        </div>
      </div>

      <div class="accident-section acc-injury">
        <div class="accident-section-head">
          <div class="accident-section-icon">🩹</div>
          <div class="accident-section-titles">
            <div class="accident-section-title">การบาดเจ็บ</div>
            <div class="accident-section-sub">เลือกอวัยวะที่ได้รับบาดเจ็บได้มากกว่า 1 รายการ</div>
          </div>
        </div>
        <div class="accident-section-body">
          <div class="field-grid">
            <div class="field wide"><label>อวัยวะที่ได้รับบาดเจ็บ</label>
              <div id="acc_injured_parts_group">${checkboxGroupHtml("injured_parts", ACCIDENT_OPTIONS.injured_parts)}</div>
            </div>
            <div class="field wide"><label>อวัยวะอื่นๆ (โปรดระบุ)</label><input id="acc_injured_parts_other" type="text"></div>
          </div>
        </div>
      </div>

      <div class="accident-section acc-cause">
        <div class="accident-section-head">
          <div class="accident-section-icon">🔍</div>
          <div class="accident-section-titles">
            <div class="accident-section-title">สาเหตุและลักษณะการเกิดอุบัติเหตุ</div>
            <div class="accident-section-sub">เลือกได้มากกว่า 1 รายการในแต่ละหัวข้อ</div>
          </div>
        </div>
        <div class="accident-section-body">
          <div class="field-grid">
            <div class="field wide"><label>สิ่งที่ทำให้เกิดอุบัติเหตุ</label>
              <div id="acc_cause_group">${checkboxGroupHtml("cause", ACCIDENT_OPTIONS.cause)}</div>
            </div>
            <div class="field wide"><label>อื่นๆ (โปรดระบุ) — สิ่งที่ทำให้เกิดอุบัติเหตุ</label><input id="acc_cause_other" type="text"></div>
            <div class="field wide"><label>ลักษณะการเกิดอุบัติเหตุ</label>
              <div id="acc_nature_group">${checkboxGroupHtml("nature", ACCIDENT_OPTIONS.nature)}</div>
            </div>
            <div class="field wide"><label>อื่นๆ (โปรดระบุ) — ลักษณะการเกิดอุบัติเหตุ</label><input id="acc_nature_other" type="text"></div>
          </div>
        </div>
      </div>

      <div class="accident-section acc-severity">
        <div class="accident-section-head">
          <div class="accident-section-icon">⚖️</div>
          <div class="accident-section-titles">
            <div class="accident-section-title">ความรุนแรงของอุบัติเหตุ</div>
            <div class="accident-section-sub">ระดับความรุนแรงและระยะเวลาหยุดงาน (ถ้ามี)</div>
          </div>
        </div>
        <div class="accident-section-body">
          <div class="field-grid">
            <div class="field"><label>ประเภทความรุนแรงของการเกิดอุบัติเหตุ</label>
              <select id="acc_severity_type"><option value="">-- เลือก --</option>${ACCIDENT_OPTIONS.severity_type.map(o => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join("")}</select>
            </div>
            <div class="field"><label>หยุดงานหรือไม่หยุด <span style="color:var(--red)">*</span></label>
              <select id="acc_lost_time"><option value="">-- เลือก --</option><option value="หยุดงาน">หยุดงาน</option><option value="ไม่หยุดงาน">ไม่หยุดงาน</option></select>
              <div class="hint">ระบบจะเลือกให้อัตโนมัติตามความรุนแรงที่เลือกไว้ (แก้ไขเองได้)</div>
            </div>
            <div class="field"><label>วันที่เริ่มหยุดงาน</label><input id="acc_leave_start_date" type="date"></div>
            <div class="field"><label>หยุดงานถึงวันที่</label><input id="acc_leave_end_date" type="date"></div>
            <div class="field"><label>จำนวนวันที่หยุดจริง</label><input id="acc_leave_actual_days" type="number" step="1"></div>
          </div>
        </div>
      </div>

      <div class="accident-section acc-submit">
        <div class="accident-section-head">
          <div class="accident-section-icon">✅</div>
          <div class="accident-section-titles">
            <div class="accident-section-title">ข้อมูลผู้บันทึก</div>
            <div class="accident-section-sub">วันที่ทำรายการจะถูกบันทึกอัตโนมัติเมื่อกดบันทึก</div>
          </div>
        </div>
        <div class="accident-section-body">
          <div class="field-grid">
            <div class="field"><label>ผู้ทำรายการ</label><input id="acc_submitted_by" type="text"></div>
            <div class="field"><label>วันที่ทำรายการ</label><input id="acc_submitted_date" type="text" disabled placeholder="บันทึกอัตโนมัติเมื่อกดบันทึก"></div>
          </div>
        </div>
      </div>

    </div>
  `;

  getEmployeeCache().then(refreshAccidentEmployeeDatalists);

  const LOST_TIME_SEVERITY_MAP = {
    "ปฐมพยาบาล (First Aid)": "ไม่หยุดงาน",
    "รักษาพยาบาล (Medical Treatment)": "ไม่หยุดงาน",
    "สูญเสียอวัยวะบางส่วน (Partial Disability)": "หยุดงาน",
    "ทุพพลภาพ (Disability)": "หยุดงาน",
    "เสียชีวิต (Fatality)": "หยุดงาน",
  };

  const accTimeInput = document.getElementById("acc_accident_time");
  if (accTimeInput) {
    accTimeInput.addEventListener("input", () => {
      let digits = accTimeInput.value.replace(/[^0-9]/g, "").slice(0, 4);
      if (digits.length >= 3) {
        accTimeInput.value = `${digits.slice(0, 2)}:${digits.slice(2)}`;
      } else {
        accTimeInput.value = digits;
      }
    });
    accTimeInput.addEventListener("blur", () => {
      const v = accTimeInput.value.trim();
      if (!v) { accTimeInput.classList.remove("error"); return; }
      const m = v.match(/^([0-9]{1,2}):([0-9]{2})$/);
      let valid = false;
      if (m) {
        const hh = Number(m[1]), mm = Number(m[2]);
        if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
          accTimeInput.value = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
          valid = true;
        }
      }
      accTimeInput.classList.toggle("error", !valid);
      if (!valid) showToast("รูปแบบเวลาไม่ถูกต้อง กรุณากรอกแบบ 24 ชม. เช่น 14:30", true);
    });
  }

  const severitySel = document.getElementById("acc_severity_type");
  const lostTimeSel = document.getElementById("acc_lost_time");
  if (severitySel && lostTimeSel) {
    severitySel.addEventListener("change", () => {
      const mapped = LOST_TIME_SEVERITY_MAP[severitySel.value];
      if (mapped) lostTimeSel.value = mapped;
    });
  }

  const empSearch = document.getElementById("acc_emp_search");
  if (empSearch) {
    const handleEmpSelect = () => {
      const match = matchEmployeeFromDatalistValue(empSearch.value);
      if (match) {
        document.getElementById("acc_emp_code").value   = match["รหัสพนักงาน"] || "";
        document.getElementById("acc_emp_name").value   = match["ชื่อ-นามสกุล"] || "";
        document.getElementById("acc_position").value   = match["ตำแหน่ง"] || "";
        document.getElementById("acc_department").value = match["แผนก"] || "";
        if (match["Plant"] && document.getElementById("acc_company")) {
          document.getElementById("acc_company").value = match["Plant"];
        }
        if (match["สัญชาติ"] && document.getElementById("acc_nationality")) {
          document.getElementById("acc_nationality").value = match["สัญชาติ"];
        }
        if (match["วันเกิด"] && document.getElementById("acc_age")) {
          const birthIso = toISODateString(match["วันเกิด"]);
          if (birthIso) {
            const birthY = Number(birthIso.slice(0, 4));
            const nowY = new Date().getFullYear();
            const age = nowY - birthY;
            if (age > 0 && age < 120) document.getElementById("acc_age").value = age;
          }
        }
        if (match["วันที่เริ่มงาน"]) {
          const startIso = toISODateString(match["วันที่เริ่มงาน"]);
          if (startIso) {
            const sDate = new Date(startIso);
            const now = new Date();
            if (!isNaN(sDate) && now >= sDate) {
              let diffY = now.getFullYear() - sDate.getFullYear();
              let diffM = now.getMonth() - sDate.getMonth();
              let diffD = now.getDate() - sDate.getDate();
              if (diffD < 0) { diffM--; diffD += 30; }
              if (diffM < 0) { diffY--; diffM += 12; }
              if (diffY >= 0) {
                if (document.getElementById("acc_tenure_years")) document.getElementById("acc_tenure_years").value = diffY;
                if (document.getElementById("acc_tenure_months")) document.getElementById("acc_tenure_months").value = Math.max(0, diffM);
                if (document.getElementById("acc_tenure_days")) document.getElementById("acc_tenure_days").value = Math.max(0, diffD);
              }
            }
          }
        }
        showToast(`✅ ดึงข้อมูลพนักงาน: ${match["ชื่อ-นามสกุล"] || ""}`);
      }
    };
    empSearch.addEventListener("change", handleEmpSelect);
    empSearch.addEventListener("input", handleEmpSelect);
  }

  const leaveStart = document.getElementById("acc_leave_start_date");
  const leaveEnd   = document.getElementById("acc_leave_end_date");
  const leaveDays  = document.getElementById("acc_leave_actual_days");
  const calcLeaveDays = () => {
    if (!leaveStart || !leaveEnd || !leaveDays) return;
    if (leaveStart.value && leaveEnd.value) {
      const s = new Date(leaveStart.value);
      const e = new Date(leaveEnd.value);
      if (!isNaN(s) && !isNaN(e) && e >= s) {
        const days = Math.round((e - s) / 86400000) + 1;
        leaveDays.value = days;
      }
    }
  };
  if (leaveStart) leaveStart.addEventListener("change", calcLeaveDays);
  if (leaveEnd) leaveEnd.addEventListener("change", calcLeaveDays);

  const supSearch = document.getElementById("acc_sup_search");
  if (supSearch) {
    const handleSupSelect = () => {
      const match = matchEmployeeFromDatalistValue(supSearch.value);
      if (match) {
        document.getElementById("acc_supervisor_code").value = match["รหัสพนักงาน"] || "";
        document.getElementById("acc_supervisor_name").value = match["ชื่อ-นามสกุล"] || "";
        showToast(`✅ ดึงข้อมูลหัวหน้างาน: ${match["ชื่อ-นามสกุล"] || ""}`);
      }
    };
    supSearch.addEventListener("change", handleSupSelect);
    supSearch.addEventListener("input", handleSupSelect);
  }
}

function refreshAccidentEmployeeDatalists() {
  const opts = (employeeCache || []).map(e =>
    `<option value="${escapeHtml((e["รหัสพนักงาน"] || "") + " - " + (e["ชื่อ-นามสกุล"] || ""))}">`
  ).join("");
  const empDl = document.getElementById("acc_emp_datalist");
  const supDl = document.getElementById("acc_sup_datalist");
  if (empDl) empDl.innerHTML = opts;
  if (supDl) supDl.innerHTML = opts;
}

function validateAccidentForm() {
  let isValid = true;
  const req = [
    { id: "acc_emp_name",      label: "ชื่อพนักงาน" },
    { id: "acc_accident_date", label: "วันที่เกิดอุบัติเหตุ" },
    { id: "acc_lost_time",     label: "หยุดงานหรือไม่หยุด" },
  ];
  req.forEach(f => {
    const el = document.getElementById(f.id);
    if (!el) return;
    if (!el.value || el.value.trim() === "") {
      el.classList.add("error");
      isValid = false;
    } else {
      el.classList.remove("error");
    }
  });

  const accTime = document.getElementById("acc_accident_time");
  if (accTime && accTime.value.trim()) {
    const m = accTime.value.trim().match(/^([0-9]{1,2}):([0-9]{2})$/);
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) {
      accTime.classList.add("error");
      isValid = false;
      showToast("รูปแบบเวลาไม่ถูกต้อง กรุณากรอกแบบ 24 ชม. เช่น 14:30", true);
      return false;
    } else {
      accTime.classList.remove("error");
    }
  }

  if (!isValid) showToast(`กรุณากรอก ${req.map(r => r.label).join(", ")} ให้ครบถ้วน`, true);
  return isValid;
}

function getAccidentFormData() {
  const val = (id) => { const el = document.getElementById(id); return el ? el.value : ""; };
  const num = (id) => { const v = val(id); return v === "" ? "" : Number(v); };
  return {
    company:              val("acc_company"),
    emp_code:             val("acc_emp_code"),
    emp_name:             val("acc_emp_name"),
    position:             val("acc_position"),
    department:           val("acc_department"),
    age:                  num("acc_age"),
    nationality:          val("acc_nationality"),
    tenure_years:         num("acc_tenure_years"),
    tenure_months:        num("acc_tenure_months"),
    tenure_days:          num("acc_tenure_days"),
    supervisor_code:      val("acc_supervisor_code"),
    supervisor_name:      val("acc_supervisor_name"),
    accident_date:        val("acc_accident_date"),
    accident_time:        val("acc_accident_time"),
    incident_detail:      val("acc_incident_detail"),
    incident_result:      val("acc_incident_result"),
    treatment_detail:     val("acc_treatment_detail"),
    injured_parts:        getCheckedGroup("injured_parts").join(", "),
    injured_parts_other:  val("acc_injured_parts_other"),
    equipment:            val("acc_equipment"),
    location:             val("acc_location"),
    cause:                getCheckedGroup("cause").join(", "),
    cause_other:          val("acc_cause_other"),
    nature:               getCheckedGroup("nature").join(", "),
    nature_other:         val("acc_nature_other"),
    severity_type:        val("acc_severity_type"),
    lost_time:            val("acc_lost_time"),
    leave_start_date:     val("acc_leave_start_date"),
    leave_end_date:       val("acc_leave_end_date"),
    leave_actual_days:    num("acc_leave_actual_days"),
    submitted_by:         val("acc_submitted_by"),
  };
}

function resetAccidentForm() {
  const ids = [
    "acc_company","acc_emp_search","acc_emp_code","acc_emp_name","acc_position","acc_department",
    "acc_age","acc_nationality","acc_tenure_years","acc_tenure_months","acc_tenure_days",
    "acc_sup_search","acc_supervisor_code","acc_supervisor_name",
    "acc_accident_date","acc_accident_time","acc_incident_detail","acc_incident_result","acc_treatment_detail",
    "acc_injured_parts_other","acc_equipment","acc_location","acc_cause_other","acc_nature_other",
    "acc_severity_type","acc_lost_time","acc_leave_start_date","acc_leave_end_date","acc_leave_actual_days",
    "acc_submitted_by","acc_submitted_date"
  ];
  ids.forEach(id => { const el = document.getElementById(id); if (el) { el.value = ""; el.classList.remove("error"); } });
  document.querySelectorAll('input[type="checkbox"][data-group]').forEach(el => { el.checked = false; });
}

function startAccidentEdit(row) {
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = (v !== undefined && v !== null) ? v : ""; };
  setVal("acc_company", row.company);
  setVal("acc_emp_code", row.emp_code);
  setVal("acc_emp_name", row.emp_name);
  setVal("acc_position", row.position);
  setVal("acc_department", row.department);
  setVal("acc_age", row.age);
  setVal("acc_nationality", row.nationality);
  setVal("acc_tenure_years", row.tenure_years);
  setVal("acc_tenure_months", row.tenure_months);
  setVal("acc_tenure_days", row.tenure_days);
  setVal("acc_supervisor_code", row.supervisor_code);
  setVal("acc_supervisor_name", row.supervisor_name);
  setVal("acc_accident_date", toISODateString(row.accident_date) || "");
  setVal("acc_accident_time", row.accident_time);
  setVal("acc_incident_detail", row.incident_detail);
  setVal("acc_incident_result", row.incident_result);
  setVal("acc_treatment_detail", row.treatment_detail);
  setVal("acc_injured_parts_other", row.injured_parts_other);
  setVal("acc_equipment", row.equipment);
  setVal("acc_location", row.location);
  setVal("acc_cause_other", row.cause_other);
  setVal("acc_nature_other", row.nature_other);
  setVal("acc_severity_type", row.severity_type);
  setVal("acc_lost_time", row.lost_time);
  setVal("acc_leave_start_date", toISODateString(row.leave_start_date) || "");
  setVal("acc_leave_end_date", toISODateString(row.leave_end_date) || "");
  setVal("acc_leave_actual_days", row.leave_actual_days);
  setVal("acc_submitted_by", row.submitted_by);
  setVal("acc_submitted_date", row.submitted_date ? formatDateThai(row.submitted_date) : "");

  const injuredArr = String(row.injured_parts || "").split(",").map(s => s.trim()).filter(Boolean);
  const causeArr   = String(row.cause || "").split(",").map(s => s.trim()).filter(Boolean);
  const natureArr  = String(row.nature || "").split(",").map(s => s.trim()).filter(Boolean);
  document.querySelectorAll('input[type="checkbox"][data-group="injured_parts"]').forEach(el => el.checked = injuredArr.includes(el.value));
  document.querySelectorAll('input[type="checkbox"][data-group="cause"]').forEach(el => el.checked = causeArr.includes(el.value));
  document.querySelectorAll('input[type="checkbox"][data-group="nature"]').forEach(el => el.checked = natureArr.includes(el.value));

  document.querySelector(".form-card").scrollIntoView({ behavior: "smooth" });
}

let activeSchemaKey    = "KPI";
let editingRowIndex    = null;
let editInitialized    = false;
let employeeSearchTerm = "";

function initEditView() {
  if (editInitialized) return;
  editInitialized = true;
  renderTabs();
  switchSchema("KPI");
  document.getElementById("saveBtn").addEventListener("click", handleSave);
  document.getElementById("cancelEditBtn").addEventListener("click", resetForm);
  initEditFilterBar();
}

function initEditFilterBar() {
  const now = new Date();
  const yearSel  = document.getElementById("editFilterYear");
  const monthSel = document.getElementById("editFilterMonth");
  const plantSel = document.getElementById("editFilterPlant");
  populateYearOptions(yearSel, now.getFullYear());
  populateMonthOptions(monthSel);
  populatePlantOptions(plantSel);
  [yearSel, monthSel, plantSel].forEach(sel => sel.addEventListener("change", () => {
    if (monthSel.value && !yearSel.value) yearSel.value = String(now.getFullYear());
    editFilterState.year  = yearSel.value;
    editFilterState.month = (yearSel.value && monthSel.value) ? `${yearSel.value}-${monthSel.value}` : "";
    editFilterState.plant = plantSel.value;
    loadTableData();
  }));
}

function initEmployeeSearch() {
  const input = document.getElementById("employeeQuickSearch");
  const clear = document.getElementById("employeeClearSearch");
  if (!input) return;
  input.value = employeeSearchTerm;
  input.oninput = () => {
    employeeSearchTerm = input.value.trim().toLowerCase();
    loadTableData();
  };
  if (clear) clear.onclick = () => {
    input.value = "";
    employeeSearchTerm = "";
    loadTableData();
    input.focus();
  };
}

function renderTabs() {
  const tabsEl = document.getElementById("sheetTabs");
  tabsEl.innerHTML = Object.entries(SCHEMAS).map(([key, schema]) =>
    `<button class="sheet-tab ${key === activeSchemaKey ? "active" : ""}" data-key="${key}">${schema.label}</button>`
  ).join("");
  tabsEl.querySelectorAll(".sheet-tab").forEach(btn => {
    btn.addEventListener("click", () => switchSchema(btn.dataset.key));
  });
}

function switchSchema(key) {
  activeSchemaKey = key;
  renderTabs();
  resetForm();
  employeeSearchTerm = "";
  renderFormFields();
  loadTableData();
  if (key === "EMPLOYEE") initEmployeeSearch();
  if (key === "ACCIDENT") getEmployeeCache();
}

function renderFormFields() {
  const schema = SCHEMAS[activeSchemaKey];
  const fieldGridEl = document.getElementById("fieldGrid");
  fieldGridEl.classList.remove("accident-mode");
  if (schema.custom) { renderAccidentForm(); return; }

  const employeeNote = activeSchemaKey === "EMPLOYEE" ? `
    <div class="field wide" style="background:var(--primary-bg);border:1.5px dashed var(--primary);border-radius:8px;padding:12px 14px;">
      <div style="font-size:12px;color:var(--text-secondary);line-height:1.6;">
        👤 <b>จัดการข้อมูลพนักงาน</b> — เพิ่ม / แก้ไข / ลบ ได้จากฟอร์มและตารางด้านล่าง
        <br>🔒 ระบบตรวจ <b>รหัสพนักงานซ้ำ</b> ก่อนบันทึก และใช้หมายเลขแถวจริงของ Google Sheet ในการอ้างอิง
      </div>
      <div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap;">
        <input id="employeeQuickSearch" type="search" placeholder="🔎 ค้นหารหัส / ชื่อ / แผนก / ตำแหน่ง..." style="flex:1;min-width:260px;padding:8px 12px;border:1.5px solid var(--border);border-radius:8px;font-family:inherit;font-size:12.5px;background:#fff;">
        <button type="button" class="btn btn-outline btn-sm" id="employeeClearSearch">ล้างค้นหา</button>
      </div>
      <div id="employeeSearchSummary" style="font-size:11px;color:var(--text-muted);margin-top:6px;"></div>
    </div>` : "";

  const autoCalcNote = (activeSchemaKey === "KPI") ? `
    <div class="field wide" style="background:var(--primary-bg);border:1.5px dashed var(--primary);border-radius:8px;padding:10px 14px;">
      <div style="font-size:12px;color:var(--text-secondary);line-height:1.5;">
        ℹ️ ตัวเลขอุบัติเหตุบน Dashboard คำนวณจากแท็บ AccidentReport โดยอัตโนมัติ<br>
        กรอกข้อมูลเป้าหมาย (Targets) และดัชนี IFR/ISR ประจำเดือนได้ที่นี่
      </div>
    </div>` : ``;

  fieldGridEl.innerHTML = autoCalcNote + employeeNote + schema.fields.map(f => {
    let inputHtml;
    if (f.type === "select") {
      inputHtml = `<select id="f_${f.key}">${f.options.map(o => `<option value="${o}">${o}</option>`).join("")}</select>`;
    } else if (f.type === "plant") {
      inputHtml = `<select id="f_${f.key}">
        <option value="">-- เลือก Plant --</option>
        ${CONFIG.PLANTS.map(p => `<option value="${p}">${p}</option>`).join("")}
      </select>`;
    } else if (f.type === "month") {
      inputHtml = `<input id="f_${f.key}" type="month">`;
    } else if (f.type === "date") {
      inputHtml = `<input id="f_${f.key}" type="date">`;
    } else {
      inputHtml = `<input id="f_${f.key}" type="${f.type === "number" ? "number" : "text"}" step="any">`;
    }
    return `
      <div class="field">
        <label for="f_${f.key}">${f.label}${f.required ? ' <span style="color:var(--red)">*</span>' : ''}</label>
        ${inputHtml}
        <div class="error-msg" id="err_${f.key}">กรุณากรอกข้อมูล</div>
      </div>
    `;
  }).join("");
}

function validateForm() {
  const schema = SCHEMAS[activeSchemaKey];
  if (schema.custom) return validateAccidentForm();
  let isValid = true;
  schema.fields.forEach(f => {
    const el    = document.getElementById(`f_${f.key}`);
    const errEl = document.getElementById(`err_${f.key}`);
    if (!el) return;
    if (f.required && (!el.value || el.value.trim() === '')) {
      el.classList.add('error');
      if (errEl) errEl.style.display = 'block';
      isValid = false;
    } else {
      el.classList.remove('error');
      if (errEl) errEl.style.display = 'none';
    }
  });
  return isValid;
}

function getFormData() {
  const schema = SCHEMAS[activeSchemaKey];
  if (schema.custom) return getAccidentFormData();
  const data = {};
  schema.fields.forEach(f => {
    const el = document.getElementById(`f_${f.key}`);
    if (!el) return;
    data[f.key] = f.type === 'number'
      ? (el.value === '' ? '' : Number(el.value))
      : el.value;
  });
  return data;
}

async function loadTableData() {
  const schema = SCHEMAS[activeSchemaKey];
  const thead  = document.querySelector("#dataTable thead");
  const tbody  = document.querySelector("#dataTable tbody");
  thead.innerHTML = `<tr>${schema.fields.map(f => `<th>${f.label}</th>`).join("")}<th>จัดการ</th></tr>`;
  tbody.innerHTML = `<tr><td colspan="${schema.fields.length + 1}" class="skeleton-row">⏳ กำลังโหลด...</td></tr>`;
  try {
    const allRows = await fetchSheetData(schema.sheet);
    let rows = allRows;
    const hasMonthField = schema.fields.some(f => f.key === 'month');
    const hasAccidentDateField = schema.fields.some(f => f.key === 'accident_date');
    
    if (hasMonthField) {
      if (editFilterState.month) rows = rows.filter(r => rowMonthValue(r) === editFilterState.month);
      else if (editFilterState.year) rows = rows.filter(r => { const m = rowMonthValue(r); return m && m.slice(0,4) === editFilterState.year; });
    } else if (hasAccidentDateField) {
      const getAccidentMonth = (r) => {
        const iso = toISODateString(r.accident_date);
        return iso ? iso.slice(0, 7) : null;
      };
      if (editFilterState.month) {
        rows = rows.filter(r => getAccidentMonth(r) === editFilterState.month);
      } else if (editFilterState.year) {
        rows = rows.filter(r => { const m = getAccidentMonth(r); return m && m.slice(0, 4) === editFilterState.year; });
      }
    }

    if (editFilterState.plant) {
      let plantField = 'plant';
      if (hasAccidentDateField) plantField = 'company';
      else if (schema.fields.some(f => f.key === 'Plant')) plantField = 'Plant';
      rows = rows.filter(r => samePlant(r[plantField], editFilterState.plant));
    }

    if (activeSchemaKey === "EMPLOYEE" && employeeSearchTerm) {
      rows = rows.filter(r => [
        r["รหัสพนักงาน"], r["ชื่อ-นามสกุล"], r["แผนก"], r["ตำแหน่ง"], r["Plant"], r["สัญชาติ"]
      ].some(v => String(v || "").toLowerCase().includes(employeeSearchTerm)));
    }

    const employeeSummary = document.getElementById("employeeSearchSummary");
    if (employeeSummary && activeSchemaKey === "EMPLOYEE") {
      employeeSummary.textContent = employeeSearchTerm ? `พบ ${rows.length.toLocaleString('th-TH')} รายการจากคำค้นหา` : `พนักงานทั้งหมด ${rows.length.toLocaleString('th-TH')} รายการ`;
    }

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="${schema.fields.length + 1}" class="skeleton-row">❌ ไม่พบข้อมูลตามตัวกรองที่เลือก</td></tr>`;
      return;
    }
    tbody.innerHTML = rows.map(row => `
      <tr>
        ${schema.fields.map(f => {
          const isDateField = ['date','due_date','sent_date','accident_date','leave_start_date','leave_end_date','วันเกิด','วันที่เริ่มงาน'].includes(f.key);
          const isMonthField = f.key === 'month';
          let rawVal = row[f.key];
          let val = (rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== "") ? rawVal : "-";
          if (isDateField && val !== "-") val = formatDateThai(val);
          else if (isMonthField && val !== "-") val = formatMonthThai(val);
          return `<td>${escapeHtml(val)}</td>`;
        }).join("")}
        <td class="row-actions">
          <button class="edit-btn" title="แก้ไข" data-row="${row._rowIndex}">✏️ แก้ไข</button>
          <button class="delete-btn" title="ลบ" data-row="${row._rowIndex}">🗑️ ลบ</button>
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll(".edit-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const rowIndex = Number(btn.dataset.row);
        const row = rows.find(r => r._rowIndex === rowIndex);
        if (row) startEdit(row);
      });
    });
    tbody.querySelectorAll(".delete-btn").forEach(btn => {
      btn.addEventListener("click", () => handleDelete(Number(btn.dataset.row)));
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="${schema.fields.length + 1}">❌ ${escapeHtml(err.message)}</td></tr>`;
  }
}

function startEdit(row) {
  const schema    = SCHEMAS[activeSchemaKey];
  editingRowIndex = row._rowIndex;
  document.getElementById("formTitle").textContent      = "✏️ แก้ไขข้อมูล";
  document.getElementById("cancelEditBtn").style.display = "inline-block";
  if (schema.custom) { startAccidentEdit(row); return; }

  schema.fields.forEach(f => {
    const el = document.getElementById(`f_${f.key}`);
    if (!el) return;
    let val = row[f.key] !== undefined && row[f.key] !== null ? row[f.key] : "";
    if (f.type === 'date' && val) {
      val = toISODateString(val) || "";
    } else if (f.type === 'month' && val) {
      const iso = toISODateString(val);
      val = iso ? iso.slice(0, 7) : (String(val).match(/^\d{4}-\d{2}/) ? String(val).slice(0, 7) : val);
    }
    el.value = val;
    el.classList.remove('error');
  });
  document.querySelector(".form-card").scrollIntoView({ behavior: "smooth" });
}

function resetForm() {
  editingRowIndex = null;
  document.getElementById("formTitle").textContent      = "➕ เพิ่มข้อมูลใหม่";
  document.getElementById("cancelEditBtn").style.display = "none";
  const schema = SCHEMAS[activeSchemaKey];
  if (schema && schema.custom) { resetAccidentForm(); return; }
  schema.fields.forEach(f => {
    const el = document.getElementById(`f_${f.key}`);
    if (el) { el.value = ""; el.classList.remove('error'); }
  });
}

async function handleSave() {
  if (!validateForm()) { showToast("กรุณากรอกข้อมูลให้ครบถ้วน", true); return; }
  const schema  = SCHEMAS[activeSchemaKey];
  const data    = getFormData();
  const saveBtn = document.getElementById("saveBtn");
  saveBtn.disabled    = true;
  saveBtn.textContent = "⏳ กำลังบันทึก...";
  try {
    if (editingRowIndex !== null) {
      await updateSheetRow(schema.sheet, editingRowIndex, data);
      showToast("✅ แก้ไขข้อมูลสำเร็จ");
    } else {
      await addSheetRow(schema.sheet, data);
      showToast("✅ เพิ่มข้อมูลสำเร็จ");
    }
    resetForm();
    await loadTableData();
  } catch (err) {
    showToast(`❌ ${err.message}`, true);
  } finally {
    saveBtn.disabled    = false;
    saveBtn.textContent = "💾 บันทึก";
  }
}

async function handleDelete(rowIndex) {
  if (!confirm("ยืนยันการลบข้อมูลแถวนี้?")) return;
  const schema = SCHEMAS[activeSchemaKey];
  try {
    await deleteSheetRow(schema.sheet, rowIndex);
    showToast("✅ ลบข้อมูลสำเร็จ");
    await loadTableData();
  } catch (err) {
    showToast(`❌ ${err.message}`, true);
  }
}

// ============ Navigation ============
function switchView(view) {
  document.getElementById("dashboardView").classList.toggle("active", view === "dashboard");
  document.getElementById("editView").classList.toggle("active", view === "edit");
  document.getElementById("toEditBtn").style.display         = view === "edit" ? "none" : "inline-flex";
  document.getElementById("toDashboardBtn").style.display    = view === "dashboard" ? "none" : "inline-flex";
  if (view === "edit") { initEditView(); }
  else { loadAllDashboardData(); }
}

// ============ Event Listeners ============
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.key === 'e') { e.preventDefault(); switchView('edit'); }
  if (e.ctrlKey && e.key === 'd') { e.preventDefault(); switchView('dashboard'); }
  if (e.key === 'Escape' && editingRowIndex !== null) { resetForm(); showToast('ยกเลิกการแก้ไข'); }
});

document.addEventListener("DOMContentLoaded", () => {
  initFilterBar();
  loadAllDashboardData();
});

document.getElementById("toEditBtn").addEventListener("click",      () => switchView("edit"));
document.getElementById("toDashboardBtn").addEventListener("click", () => switchView("dashboard"));
document.getElementById("refreshBtn").addEventListener("click", () => {
  const isDash = document.getElementById("dashboardView").classList.contains("active");
  if (isDash) loadAllDashboardData();
  else loadTableData();
  showToast("🔄 รีเฟรชข้อมูลแล้ว");
});

console.log('✅ Executive Safety Dashboard - Script loaded successfully!');
