const STORAGE_KEYS = {
  APPLICANTS: 'bw_skill_applicants',
  CALENDAR_EVENTS: 'bw_calendar_events',
  ADMIN_PIN: 'bw_admin_pin',
  NOTIFICATIONS: 'bw_notifications'
};
 
let applicants = [];
let isSubmittingForm = false;
let pendingSubmissionId = '';
let pendingUploadCache = {};
let pendingPersonKey = '';
 
document.addEventListener('DOMContentLoaded', async () => {
  await initApplicantsData();
  setupFormDynamicControls();
  setupAddressDropdowns();
  const birthEl = document.getElementById('birthDate');
  if (birthEl) birthEl.max = localDateStr(new Date());
  // ผู้ใช้มักพิมพ์ปีเป็น พ.ศ. (เช่น 2540) ซึ่งเบราว์เซอร์มองเป็นอนาคตและไม่ยอมให้ส่ง จึงแปลงเป็น ค.ศ.
  ['birthDate', 'startDate', 'endDate'].forEach(id => {
    const el = document.getElementById(id);
    el?.addEventListener('change', () => {
      const m = el.value.match(/^(\d{4})(-\d{2}-\d{2})$/);
      if (m && Number(m[1]) >= 2400 && Number(m[1]) < 2700) el.value = (Number(m[1]) - 543) + m[2];
    });
  });
});
 
function loadLocalApplicants() {
  const saved = localStorage.getItem(STORAGE_KEYS.APPLICANTS);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        parsed.forEach(a => {
          if (a.phone) a.phone = formatPhoneNumber(a.phone);
          if (a.workplacePhone) a.workplacePhone = formatPhoneNumber(a.workplacePhone);
          if (a.addressNo) a.addressNo = cleanAddressNo(a.addressNo);
        });
      }
      return parsed;
    } catch (e) { return []; }
  }
  return [];
}

async function initApplicantsData() {
  applicants = [];
  try {
    localStorage.removeItem(STORAGE_KEYS.APPLICANTS);
    localStorage.removeItem(STORAGE_KEYS.NOTIFICATIONS);
  } catch (e) { /* ignore */ }
}
 
function formatFileSize(bytes) {
  return bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

function readFileAsDataUrl(file) {
  return new Promise((resolve) => {
    if (!file) {
      resolve('');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}
 
function setupFormDynamicControls() {
  const bodyNormal = document.getElementById('body-normal');
  const bodyDisability = document.getElementById('body-disability');
  const disabilityContainer = document.getElementById('disability-details-container');
 
  if (bodyNormal && bodyDisability && disabilityContainer) {
    bodyNormal.addEventListener('change', () => {
      if (bodyNormal.checked) {
        bodyDisability.checked = false;
        disabilityContainer.classList.add('hidden');
        document.querySelectorAll('input[name="disabilities"]').forEach(cb => { cb.checked = false; });
      }
    });
 
    bodyDisability.addEventListener('change', () => {
      if (bodyDisability.checked) {
        bodyNormal.checked = false;
        disabilityContainer.classList.remove('hidden');
      } else {
        disabilityContainer.classList.add('hidden');
      }
    });
  }
 
  const empWorking = document.getElementById('emp-working');
  const empUnemployed = document.getElementById('emp-unemployed');
  const section21 = document.getElementById('section-2-1');
  const section22 = document.getElementById('section-2-2');
 
  function updateEmploymentView() {
    if (empWorking && empWorking.checked) {
      section21.classList.remove('hidden');
      section22.classList.add('hidden');
    } else if (empUnemployed && empUnemployed.checked) {
      section21.classList.add('hidden');
      section22.classList.remove('hidden');
    }
  }
 
  if (empWorking && empUnemployed) {
    empWorking.addEventListener('change', updateEmploymentView);
    empUnemployed.addEventListener('change', updateEmploymentView);
  }
 
  const sectorGovt = document.getElementById('sector-govt');
  const govtContainer = document.getElementById('govt-sub-container');
  const govtSub = document.getElementById('govt-sub-select');
  const sectorBusiness = document.getElementById('sector-business');
  const freelanceContainer = document.getElementById('freelance-sub-container');
  const freelanceSub = document.getElementById('freelance-sub-select');
 
  function updateSectorDropdowns() {
    if (govtContainer && sectorGovt) {
      if (sectorGovt.checked) {
        govtContainer.classList.remove('hidden');
        if (govtSub) govtSub.disabled = false;
      } else {
        govtContainer.classList.add('hidden');
        if (govtSub) govtSub.disabled = true;
      }
    }
    if (freelanceContainer && sectorBusiness) {
      if (sectorBusiness.checked) {
        freelanceContainer.classList.remove('hidden');
        if (freelanceSub) freelanceSub.disabled = false;
      } else {
        freelanceContainer.classList.add('hidden');
        if (freelanceSub) freelanceSub.disabled = true;
      }
    }
  }
 
  document.querySelectorAll('input[name="workSector"]').forEach(radio => {
    radio.addEventListener('change', updateSectorDropdowns);
  });
  updateSectorDropdowns();
  const unemployedReasonSelect = document.getElementById('unemployedReason');
  const unemployedReasonOtherText = document.getElementById('unemployedReasonOtherText');
  if (unemployedReasonSelect && unemployedReasonOtherText) {
    unemployedReasonSelect.addEventListener('change', () => {
      if (unemployedReasonSelect.value === 'other') {
        unemployedReasonOtherText.classList.remove('hidden');
      } else {
        unemployedReasonOtherText.classList.add('hidden');
        unemployedReasonOtherText.value = '';
      }
    });
  }
 
  const idCardInput = document.getElementById('idCard');
  if (idCardInput) {
    idCardInput.addEventListener('input', (e) => {
      let val = e.target.value.replace(/\D/g, '').substring(0, 13);
      let formatted = '';
      if (val.length > 0) formatted += val.substring(0, 1);
      if (val.length > 1) formatted += '-' + val.substring(1, 5);
      if (val.length > 5) formatted += '-' + val.substring(5, 10);
      if (val.length > 10) formatted += '-' + val.substring(10, 12);
      if (val.length > 12) formatted += '-' + val.substring(12, 13);
      e.target.value = formatted;
    });
  }
 
  const validateSelectedFile = (fid, file) => {
    if (!file) return true;
    if (file.size === 0) {
      alert(`ไฟล์ "${file.name}" ไม่มีข้อมูล (0 bytes) กรุณาเลือกไฟล์ใหม่อีกครั้ง`);
      return false;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert(`ไฟล์ "${file.name}" มีขนาดใหญ่เกิน 10 MB กรุณาลดขนาดไฟล์แล้วลองใหม่`);
      return false;
    }
    const mt = (typeof inferFileMimeType === 'function') ? inferFileMimeType(file) : (file.type || '');
    if (fid === 'filePhoto') {
      if (!mt.startsWith('image/') || mt === 'image/svg+xml') {
        alert(`ไฟล์ภาพถ่าย "${file.name}" ต้องเป็นไฟล์รูปภาพ (JPG/PNG/WEBP) เท่านั้น`);
        return false;
      }
    } else if (mt === 'image/svg+xml' || !(mt.startsWith('image/') || mt === 'application/pdf')) {
      alert(`ไฟล์ "${file.name}" ต้องเป็นไฟล์รูปภาพหรือ PDF เท่านั้น`);
      return false;
    }
    // รูปภาพถูกย่อก่อนอัปโหลด แต่ PDF ส่งทั้งไฟล์ จึงเตือนเมื่อไฟล์ใหญ่
    if (mt === 'application/pdf' && file.size > 5 * 1024 * 1024 && typeof showToast === 'function') {
      showToast(`ไฟล์ "${file.name}" มีขนาด ${formatFileSize(file.size)} อาจอัปโหลดนาน หรือไม่สำเร็จถ้าอินเทอร์เน็ตช้า`, 'warning', 8000);
    }
    return true;
  };

  const photoInput = document.getElementById('filePhoto');
  const photoLabel = document.getElementById('filePhotoLabel');
  if (photoInput && photoLabel) {
    photoInput.addEventListener('change', () => {
      if (photoInput.files && photoInput.files[0]) {
        const file = photoInput.files[0];
        if (!validateSelectedFile('filePhoto', file)) {
          photoInput.value = '';
          photoLabel.textContent = 'ยังไม่ได้เลือกไฟล์';
          photoLabel.classList.remove('text-green-600', 'font-semibold');
          return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
          photoLabel.innerHTML = `
            <div class="flex items-center justify-center gap-1.5 mt-1 text-emerald-700 font-semibold">
              <img src="${e.target.result}" class="w-8 h-10 rounded border border-emerald-400 object-cover shadow-sm">
              <span>✓ ${formatFileSize(file.size)} · ${escapeHtml(file.name.substring(0, 14))}</span>
            </div>
          `;
          photoInput.closest('.upload-dropzone')?.classList.add('has-file');
        };
        reader.readAsDataURL(file);
      } else {
        photoLabel.textContent = 'ยังไม่ได้เลือกไฟล์';
        photoLabel.classList.remove('text-green-600', 'font-semibold');
        photoInput.closest('.upload-dropzone')?.classList.remove('has-file');
      }
    });
  }
 
  const otherFileInputs = ['fileIdCard', 'fileEdu', 'fileTranscript', 'fileWorkCert'];
  otherFileInputs.forEach(inputId => {
    const input = document.getElementById(inputId);
    const label = document.getElementById(inputId + 'Label');
    if (input && label) {
      input.addEventListener('change', () => {
        if (input.files && input.files[0]) {
          if (!validateSelectedFile(inputId, input.files[0])) {
            input.value = '';
            label.textContent = 'ยังไม่ได้เลือกไฟล์';
            label.classList.remove('text-green-600', 'font-semibold');
            input.closest('.upload-dropzone')?.classList.remove('has-file');
            return;
          }
          label.textContent = '✓ ' + formatFileSize(input.files[0].size) + ' · ' + input.files[0].name.substring(0, 18);
          label.classList.add('text-green-600', 'font-semibold');
          input.closest('.upload-dropzone')?.classList.add('has-file');
        } else {
          label.textContent = 'ยังไม่ได้เลือกไฟล์';
          label.classList.remove('text-green-600', 'font-semibold');
          input.closest('.upload-dropzone')?.classList.remove('has-file');
        }
      });
    }
  });
 
  function updateJobAssistView() {
    const v = document.querySelector('input[name="jobAssist"]:checked')?.value || 'not_needed';
    document.getElementById('job-extra-domestic')?.classList.toggle('hidden', v !== 'domestic');
    document.getElementById('job-extra-overseas')?.classList.toggle('hidden', v !== 'overseas');
  }
  document.querySelectorAll('input[name="jobAssist"]').forEach(r => r.addEventListener('change', updateJobAssistView));
  updateJobAssistView();

  const regForm = document.getElementById('registration-form');
  if (regForm) {
    regForm.addEventListener('reset', () => setTimeout(resetFormDynamicUi, 0));
    regForm.addEventListener('submit', handleFormSubmit);
  }
}
 
function setupAddressDropdowns() {
  const provSelect = document.getElementById('address-province');
  const distInput = document.getElementById('address-district');
  const subdistInput = document.getElementById('address-subdistrict');
  const distDatalist = document.getElementById('district-options');
  const subdistDatalist = document.getElementById('subdistrict-options');
  const zipInput = document.getElementById('address-zipcode');
 
  if (!provSelect || typeof THAI_PROVINCES === 'undefined') return;
 
  provSelect.innerHTML = '<option value="">-- เลือกจังหวัด --</option>';
  THAI_PROVINCES.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p;
    opt.textContent = p;
    provSelect.appendChild(opt);
  });
 
  function fillDistrictDatalist(prov) {
    if (!distDatalist) return;
    distDatalist.innerHTML = '';
    if (typeof THAI_DISTRICT_MAP !== 'undefined' && THAI_DISTRICT_MAP[prov]) {
      THAI_DISTRICT_MAP[prov].forEach(d => {
        const opt = document.createElement('option');
        opt.value = d.district;
        distDatalist.appendChild(opt);
      });
    }
  }
 
  function fillSubdistrictDatalist(prov, distName) {
    if (!subdistDatalist) return;
    subdistDatalist.innerHTML = '';
    if (typeof THAI_DISTRICT_MAP !== 'undefined' && THAI_DISTRICT_MAP[prov]) {
      const found = THAI_DISTRICT_MAP[prov].find(d => d.district === distName);
      if (found) {
        found.subdistricts.forEach(s => {
          const opt = document.createElement('option');
          opt.value = s;
          subdistDatalist.appendChild(opt);
        });
      }
    }
  }
 
  if (!distInput || !subdistInput) return;
 
  let lastDistrictVal = distInput.value.trim();

  provSelect.addEventListener('change', () => {
    const prov = provSelect.value;
    distInput.value = '';
    lastDistrictVal = '';
    subdistInput.value = '';
    zipInput.value = '';
    fillDistrictDatalist(prov);
    if (subdistDatalist) subdistDatalist.innerHTML = '';
  });
 
  function handleDistrictInput() {
    const prov = provSelect.value;
    const distName = distInput.value.trim();
    if (distName !== lastDistrictVal) {
      subdistInput.value = '';
      lastDistrictVal = distName;
    }
    fillSubdistrictDatalist(prov, distName);
 
    if (typeof THAI_DISTRICT_MAP !== 'undefined' && THAI_DISTRICT_MAP[prov]) {
      const found = THAI_DISTRICT_MAP[prov].find(d => d.district === distName);
      if (found && found.zip) {
        zipInput.value = found.zip;
      }
    }
  }
 
  distInput.addEventListener('input', handleDistrictInput);
  distInput.addEventListener('change', handleDistrictInput);
}
 
async function handleFormSubmit(e) {
  e.preventDefault();
  if (isSubmittingForm) return;

  for (const [fieldId, fieldName] of [['firstName', 'ชื่อ'], ['lastName', 'นามสกุล']]) {
    const el = document.getElementById(fieldId);
    if (!(el?.value || '').trim()) {
      alert(`กรุณากรอก${fieldName}`);
      el?.focus();
      return;
    }
  }

  const idCardEl = document.getElementById('idCard');
  const idCardDigits = (idCardEl?.value || '').replace(/\D/g, '');
  const nationalityVal = (document.getElementById('nationality')?.value || '').trim();
  if (idCardDigits.length > 0) {
    if (idCardDigits.length !== 13) {
      alert('กรุณากรอกเลขประจำตัวประชาชนให้ครบ 13 หลัก');
      idCardEl?.focus();
      return;
    }
    if ((nationalityVal === '' || nationalityVal === 'ไทย') && !isValidThaiNationalId(idCardDigits)) {
      alert('เลขประจำตัวประชาชนไม่ถูกต้อง (ตรวจสอบหลักตรวจสอบไม่ผ่าน) กรุณาตรวจสอบตัวเลขอีกครั้ง');
      idCardEl?.focus();
      return;
    }
  }

  const phoneEl = document.getElementById('phone');
  const phoneDigits = (phoneEl?.value || '').replace(/\D/g, '');
  if (phoneDigits.length > 0 && (phoneDigits.length < 9 || phoneDigits.length > 10)) {
    alert('กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง (9-10 หลัก)');
    phoneEl?.focus();
    return;
  }

  const zipEl = document.getElementById('address-zipcode');
  const zipVal = (zipEl?.value || '').trim();
  if (zipVal !== '' && !/^\d{5}$/.test(zipVal)) {
    alert('กรุณากรอกรหัสไปรษณีย์ให้ถูกต้อง (5 หลัก)');
    zipEl?.focus();
    return;
  }

  const birthVal = document.getElementById('birthDate')?.value || '';
  if (birthVal && birthVal > localDateStr(new Date())) {
    alert('วันเกิดต้องไม่เป็นวันในอนาคต');
    document.getElementById('birthDate')?.focus();
    return;
  }

  const startVal = document.getElementById('startDate')?.value || '';
  const endVal = document.getElementById('endDate')?.value || '';
  if (startVal && endVal && endVal < startVal) {
    alert('วันที่สิ้นสุดการฝึกอบรมต้องไม่ก่อนวันที่เริ่มการฝึกอบรม');
    document.getElementById('endDate')?.focus();
    return;
  }

  const pdpaCheck = document.getElementById('pdpa-consent');
 
  const MAX_FILE_MB = 10;
  for (const fid of ['filePhoto', 'fileIdCard', 'fileEdu', 'fileTranscript', 'fileWorkCert']) {
    const f = document.getElementById(fid)?.files?.[0];
    if (!f) continue;
    if (f.size === 0) {
      alert(`ไฟล์ "${f.name}" ไม่มีข้อมูล (0 bytes) กรุณาเลือกไฟล์ใหม่อีกครั้ง`);
      document.getElementById(fid)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (f.size > MAX_FILE_MB * 1024 * 1024) {
      alert(`ไฟล์ "${f.name}" มีขนาดใหญ่เกิน ${MAX_FILE_MB} MB กรุณาลดขนาดไฟล์แล้วลองใหม่`);
      document.getElementById(fid)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const mt = (typeof inferFileMimeType === 'function') ? inferFileMimeType(f) : (f.type || '');
    if (fid === 'filePhoto') {
      if (!mt.startsWith('image/') || mt === 'image/svg+xml') {
        alert(`ไฟล์ภาพถ่าย "${f.name}" ต้องเป็นไฟล์รูปภาพ (JPG/PNG/WEBP) เท่านั้น`);
        document.getElementById(fid)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    } else if (mt === 'image/svg+xml' || !(mt.startsWith('image/') || mt === 'application/pdf')) {
      alert(`ไฟล์ "${f.name}" ต้องเป็นไฟล์รูปภาพหรือ PDF เท่านั้น`);
      document.getElementById(fid)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
  }

  isSubmittingForm = true;
  const submitBtn = document.querySelector('#registration-form button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;
 
  showLoading(true, 'กำลังเตรียมข้อมูลใบสมัคร...');
 
  try {
 
  const sheetUrl = GAS_WEB_APP_URL;
  let photoDataUrl = '';
  const photoInput = document.getElementById('filePhoto');
  if (photoInput && photoInput.files && photoInput.files[0]) {
    try {
      photoDataUrl = await resizeImageToDataUrl(photoInput.files[0], 900);
    } catch (err) {
      console.warn('Error reading photo:', err);
    }
  }
 
  const getChecked = (selector) => Array.from(document.querySelectorAll(selector + ':checked')).map(el => el.value);
 
  const now = new Date();
  const thaiYear = now.getFullYear() + 543;
  const dateStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${thaiYear}`;
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  // ใช้รหัสเดิมเฉพาะเมื่อเป็นคนเดิม กันคนถัดไป (เครื่องเดียวกัน) ถูกมองว่าส่งซ้ำแล้วข้อมูลหาย
  const personKey = ['firstName', 'lastName', 'idCard'].map(id => (document.getElementById(id)?.value || '').trim()).join('|');
  if (personKey !== pendingPersonKey) {
    pendingSubmissionId = '';
    pendingUploadCache = {};
    pendingPersonKey = personKey;
  }
  const newId = pendingSubmissionId || `BW-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getTime()).slice(-6)}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  if (pendingSubmissionId !== newId) {
    pendingUploadCache = {};
  }
  pendingSubmissionId = newId;

  const valTrim = id => (document.getElementById(id)?.value || '').trim();
  const isDisability = Boolean(document.getElementById('body-disability')?.checked);
  const isEmployed = Boolean(document.getElementById('emp-working')?.checked);
  const selectedSector = isEmployed ? (document.querySelector('input[name="workSector"]:checked')?.value || '') : '';
  const selectedJobAssist = document.querySelector('input[name="jobAssist"]:checked')?.value || 'not_needed';

  const newApplicant = {
    id: newId,
    submittedAt: `${localDateStr(now)} ${timeStr}`,
    submittedAtDate: dateStr,
    agency: valTrim('agency') || 'ศูนย์ทดสอบมาตรฐานฝีมือแรงงาน ทาซากิ เทรนนิ่ง เซ็นเตอร์',
    objectives: getChecked('input[name="objectives"]'),
    tests: getChecked('input[name="tests"]'),
    course: valTrim('course'),
    trainingHours: valTrim('trainingHours'),
    branch: valTrim('branch'),
    level: valTrim('level'),
    applicantTypes: getChecked('input[name="applicantTypes"]'),
    startDate: valTrim('startDate'),
    endDate: valTrim('endDate'),
    title: valTrim('title'),
    firstName: valTrim('firstName'),
    lastName: valTrim('lastName'),
    gender: valTrim('gender'),
    fullNameEn: valTrim('fullNameEn'),
    idCard: valTrim('idCard'),
    nationality: valTrim('nationality') || 'ไทย',
    birthDate: valTrim('birthDate'),
    phone: formatPhoneNumber(valTrim('phone')),
    email: valTrim('email'),
    addressNo: valTrim('addressNo'),
    moo: valTrim('moo'),
    street: valTrim('street'),
    soi: valTrim('soi'),
    province: valTrim('address-province'),
    district: valTrim('address-district'),
    subdistrict: valTrim('address-subdistrict'),
    zipcode: valTrim('address-zipcode'),
    education: valTrim('education'),
    educationMajor: valTrim('educationMajor'),
    bodyCondition: isDisability ? 'พิการ' : 'ปกติ',
    disabilities: isDisability ? getChecked('input[name="disabilities"]') : [],
    employmentStatus: isEmployed ? 'employed' : 'unemployed',
    workSector: selectedSector,
    govtType: (isEmployed && selectedSector === 'government') ? valTrim('govt-sub-select') : '',
    freelanceType: (isEmployed && selectedSector === 'business') ? valTrim('freelance-sub-select') : '',
    monthlyIncome: isEmployed ? valTrim('monthlyIncome') : '',
    occupation: isEmployed ? valTrim('occupation') : '',
    position: isEmployed ? valTrim('position') : '',
    workExperienceYears: isEmployed ? valTrim('workExperienceYears') : '',
    workplaceName: isEmployed ? valTrim('workplaceName') : '',
    workplaceProvince: isEmployed ? valTrim('workplaceProvince') : '',
    workplacePhone: isEmployed ? formatPhoneNumber(valTrim('workplacePhone')) : '',
    industryGroup: isEmployed ? valTrim('industryGroup') : '',
    unemployedReason: !isEmployed
      ? ((valTrim('unemployedReason') === 'other') ? valTrim('unemployedReasonOtherText') : valTrim('unemployedReason'))
      : '',
    infoSource: valTrim('infoSource'),
    pdpaConsent: Boolean(pdpaCheck && pdpaCheck.checked),
    jobAssist: selectedJobAssist,
    jobPosition: selectedJobAssist === 'domestic' ? valTrim('jobPosition') : '',
    jobIndustry: selectedJobAssist === 'domestic' ? valTrim('jobIndustry') : '',
    jobCountry: selectedJobAssist === 'overseas' ? valTrim('jobCountry') : '',
    photoDataUrl: photoDataUrl,
    photoUrl: '',
    idCardFileUrl: '',
    educationFileUrl: '',
    transcriptFileUrl: '',
    workCertFileUrl: '',
    hasPhoto: Boolean(photoDataUrl || document.getElementById('filePhoto')?.files?.[0]),
    hasIdCardFile: Boolean(document.getElementById('fileIdCard')?.files?.[0]),
    hasEducationFile: Boolean(document.getElementById('fileEdu')?.files?.[0]),
    hasTranscriptFile: Boolean(document.getElementById('fileTranscript')?.files?.[0]),
    hasWorkCertFile: Boolean(document.getElementById('fileWorkCert')?.files?.[0]),
    attended: false
  };
  if (sheetUrl) {
    try {
      const subfolder = buildApplicantFolderName(newApplicant);

      const prepareUploadFile = async (file, maxSide) => {
        if (!file) return null;
        const mt = (typeof inferFileMimeType === 'function') ? inferFileMimeType(file) : (file.type || '');
        if (mt.startsWith('image/') && mt !== 'image/gif' && mt !== 'image/svg+xml') {
          return await resizeImageToFile(file, maxSide, file.name);
        }
        return file;
      };

      const uploadCachedOrNew = async (cacheKey, origFile, maxSide, targetName) => {
        if (!origFile) return { url: '', error: '' };
        const sig = `${origFile.name}:${origFile.size}:${origFile.lastModified}`;
        if (pendingUploadCache[cacheKey] && pendingUploadCache[cacheKey].sig === sig && pendingUploadCache[cacheKey].url) {
          return { url: pendingUploadCache[cacheKey].url, error: '' };
        }
        const uploadFile = await prepareUploadFile(origFile, maxSide);
        const res = (typeof uploadFileToDriveWithResult === 'function')
          ? await uploadFileToDriveWithResult(sheetUrl, uploadFile, targetName, subfolder)
          : { url: await uploadFileToDrive(sheetUrl, uploadFile, targetName, subfolder), error: lastUploadError };
        if (res.url) {
          pendingUploadCache[cacheKey] = { sig, url: res.url };
        }
        return res;
      };

      const rawPhotoFile = document.getElementById('filePhoto')?.files?.[0];
      const idCardFile = document.getElementById('fileIdCard')?.files?.[0];
      const eduFile = document.getElementById('fileEdu')?.files?.[0];
      const transcriptFile = document.getElementById('fileTranscript')?.files?.[0];
      const workCertFile = document.getElementById('fileWorkCert')?.files?.[0];

      const uploadTasks = [
        ['filePhoto', rawPhotoFile, 1280, `รูปถ่าย_${newApplicant.id}.jpg`, 'ภาพถ่ายหน้าตรง'],
        ['fileIdCard', idCardFile, 1600, `บัตรประชาชน_${newApplicant.id}`, 'บัตรประชาชน'],
        ['fileEdu', eduFile, 1600, `วุฒิการศึกษา_${newApplicant.id}`, 'วุฒิการศึกษา'],
        ['fileTranscript', transcriptFile, 1600, `ทรานสคริปต์_${newApplicant.id}`, 'ทรานสคริปต์'],
        ['fileWorkCert', workCertFile, 1600, `ใบรับรองงาน_${newApplicant.id}`, 'ใบรับรองการทำงาน']
      ];
      const totalFilesToUpload = uploadTasks.filter(t => Boolean(t[1])).length;
      let uploadedStep = 0;
      const resultsByKey = {};
      for (const [key, fileObj, maxSide, targetName, label] of uploadTasks) {
        if (fileObj) {
          uploadedStep += 1;
          showLoading(true, `กำลังอัปโหลด${label} (${uploadedStep}/${totalFilesToUpload})...`, 10 + (uploadedStep - 1) / totalFilesToUpload * 70);
        }
        resultsByKey[key] = await uploadCachedOrNew(key, fileObj, maxSide, targetName);
      }
      const photoRes = resultsByKey.filePhoto;
      const idCardRes = resultsByKey.fileIdCard;
      const eduRes = resultsByKey.fileEdu;
      const transcriptRes = resultsByKey.fileTranscript;
      const workCertRes = resultsByKey.fileWorkCert;

      newApplicant.photoUrl = photoRes.url;
      newApplicant.idCardFileUrl = idCardRes.url;
      newApplicant.educationFileUrl = eduRes.url;
      newApplicant.transcriptFileUrl = transcriptRes.url;
      newApplicant.workCertFileUrl = workCertRes.url;

      const uploadChecks = [
        ['filePhoto', photoRes, 'ภาพถ่ายหน้าตรง'],
        ['fileIdCard', idCardRes, 'บัตรประชาชน'],
        ['fileEdu', eduRes, 'วุฒิการศึกษา'],
        ['fileTranscript', transcriptRes, 'ทรานสคริปต์'],
        ['fileWorkCert', workCertRes, 'ใบรับรองการทำงาน']
      ];
      const failedItems = uploadChecks
        .filter(([id, res]) => document.getElementById(id)?.files?.[0] && !res.url);
      if (failedItems.length > 0) {
        showLoading(false);
        const failedNames = failedItems.map(x => x[2]);
        const firstErr = failedItems.map(x => x[1].error).find(Boolean) || '';
        const errHint = firstErr ? `\nสาเหตุ: ${firstErr}` : '';
        const goOn = confirm('อัปโหลดไฟล์ต่อไปนี้ไม่สำเร็จ: ' + failedNames.join(', ') + errHint +
          '\n\nกด "ตกลง" เพื่อส่งใบสมัครต่อโดยไม่มีไฟล์เหล่านี้ (ต้องส่งไฟล์ให้เจ้าหน้าที่ภายหลัง)\nกด "ยกเลิก" เพื่อกลับไปตรวจสอบอินเทอร์เน็ตแล้วลองส่งใหม่');
        if (!goOn) return;
        showLoading(true, 'กำลังเตรียมข้อมูลใบสมัคร...');
      }
    } catch (err) {
      console.warn('อัปโหลดไฟล์ขึ้น Google Drive ไม่สำเร็จ:', err);
      showLoading(false);
      if (!confirm('อัปโหลดไฟล์แนบไม่สำเร็จ\n\nกด "ตกลง" เพื่อส่งใบสมัครต่อ (ต้องส่งไฟล์ให้เจ้าหน้าที่ภายหลัง)\nกด "ยกเลิก" เพื่อกลับไปลองใหม่')) return;
      showLoading(true, 'กำลังเตรียมข้อมูลใบสมัคร...');
    }
  }
 
  applicants.unshift(newApplicant);
  if (!sheetUrl) {
    alert('ยังไม่ได้ตั้งค่า Google Apps Script Web App URL จึงส่งใบสมัครไม่ได้ กรุณาแจ้งผู้ดูแลระบบ');
    return;
  }
  let sheetOk = false;
  let sheetMsg = '';
  try {
    showLoading(true, 'กำลังบันทึกข้อมูลลง Google Sheet...', 85);
    const payloadForSheet = Object.assign({}, newApplicant);
    delete payloadForSheet.photoDataUrl;
    const result = await callGasApi(sheetUrl, { action: 'addApplicant', data: payloadForSheet }, 60000);
    sheetOk = Boolean(result && result.status === 'success');
    sheetMsg = (result && result.message) || '';
  } catch (err) {
    sheetMsg = String(err);
  }
  if (!sheetOk) {
    applicants.shift();
    alert('ส่งใบสมัครไม่สำเร็จ: ' + (sheetMsg || 'ไม่ทราบสาเหตุ') + '\nข้อมูลที่กรอกยังอยู่ครบ กรุณาตรวจสอบอินเทอร์เน็ตแล้วกด "ยืนยันการส่งใบสมัคร" อีกครั้ง');
    return;
  }

  pendingSubmissionId = '';
  pendingUploadCache = {};
  showLoading(true, 'บันทึกเสร็จแล้ว', 100);
  await new Promise(resolve => setTimeout(resolve, 700));
  showLoading(false);
  if (typeof showToast === 'function') showToast('บันทึกใบสมัครลง Google Sheet สำเร็จแล้ว', 'success');
  showSubmitSuccessModal(newApplicant);
 
  } finally {
    isSubmittingForm = false;
    if (submitBtn) submitBtn.disabled = false;
    showLoading(false);
  }
}
 
function showSubmitSuccessModal(applicant) {
  const modal = document.getElementById('success-modal');
  const details = document.getElementById('success-modal-details');
  if (modal && details) {
    details.innerHTML = `
      <div class="bg-blue-50 border border-blue-200 rounded-xl p-4 text-left text-sm space-y-2">
        <div class="flex items-center gap-3 border-b border-blue-200 pb-2 mb-2">
          ${applicant.photoDataUrl ? `<img src="${escapeHtml(applicant.photoDataUrl)}" class="w-12 h-14 object-cover rounded border border-blue-300 shadow-sm">` : ''}
          <div>
            <div class="text-xs text-blue-600 font-semibold">รหัสผู้สมัคร</div>
            <div class="text-blue-900 font-bold text-base">${escapeHtml(applicant.id)}</div>
          </div>
        </div>
        <div><strong>ชื่อ-นามสกุล:</strong> ${(applicant.firstName || applicant.lastName) ? escapeHtml([applicant.title, applicant.firstName, applicant.lastName].filter(Boolean).join(' ')) : '-'}</div>
        <div><strong>หลักสูตร:</strong> ${escapeHtml(applicant.course) || '-'}</div>
        <div><strong>เบอร์โทรศัพท์:</strong> ${escapeHtml(formatPhoneNumber(applicant.phone))}</div>
        <div><strong>วันที่สมัคร:</strong> ${escapeHtml(applicant.submittedAtDate)}</div>
      </div>
    `;
 
    const printBtn = document.getElementById('btn-print-immediate');
    if (printBtn) {
      printBtn.onclick = () => printApplicantForm(applicant);
    }
 
    const downloadBtn = document.getElementById('btn-download-immediate');
    if (downloadBtn) {
      downloadBtn.onclick = () => downloadApplicantPDF(applicant);
    }
 
    const saveDriveBtn = document.getElementById('btn-savedrive-immediate');
    if (saveDriveBtn) {
      saveDriveBtn.onclick = () => saveApplicantPdfToDrive(applicant);
    }
 
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}
 
function closeSuccessModal() {
  const modal = document.getElementById('success-modal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    const form = document.getElementById('registration-form');
    if (form) form.reset();
    const photoLabel = document.getElementById('filePhotoLabel');
    if (photoLabel) {
      photoLabel.innerHTML = 'ยังไม่ได้เลือกไฟล์';
      photoLabel.classList.remove('text-green-600', 'font-semibold');
    }
    ['fileIdCard', 'fileEdu', 'fileTranscript', 'fileWorkCert'].forEach(inputId => {
      const label = document.getElementById(inputId + 'Label');
      if (label) {
        label.innerHTML = 'ยังไม่ได้เลือกไฟล์';
        label.classList.remove('text-green-600', 'font-semibold');
      }
    });
 
    document.getElementById('disability-details-container')?.classList.add('hidden');
    const unemployedOtherEl = document.getElementById('unemployedReasonOtherText');
    if (unemployedOtherEl) unemployedOtherEl.classList.add('hidden');
    const section21 = document.getElementById('section-2-1');
    const section22 = document.getElementById('section-2-2');
    if (section21) section21.classList.remove('hidden');
    if (section22) section22.classList.add('hidden');
  }
}
 
function showLoading(show, text, percent) {
  if (typeof setLoadingProgress === 'function') setLoadingProgress(percent);
  const spinner = document.getElementById('global-spinner-overlay');
  const textEl = document.getElementById('global-spinner-text');
  if (textEl) {
    textEl.textContent = text || 'กำลังประมวลผลข้อมูล...';
  }
  if (spinner) {
    if (show) {
      spinner.classList.remove('hidden');
      spinner.classList.add('flex');
    } else {
      spinner.classList.add('hidden');
      spinner.classList.remove('flex');
    }
  }
}

function resizeImageToDataUrl(file, maxSide) {
  return new Promise(resolve => {
    if (!file) { resolve(''); return; }
    const reader = new FileReader();
    reader.onerror = () => resolve('');
    reader.onload = (ev) => {
      const original = ev.target.result;
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.9));
        } catch (err) {
          resolve(original);
        }
      };
      img.onerror = () => resolve(original);
      img.src = original;
    };
    reader.readAsDataURL(file);
  });
}

function isValidThaiNationalId(digits) {
  if (!/^\d{13}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += parseInt(digits[i], 10) * (13 - i);
  return ((11 - (sum % 11)) % 10) === parseInt(digits[12], 10);
}

function resizeImageToFile(file, maxSide, fallbackName) {
  return new Promise(resolve => {
    if (!file) { resolve(file); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const outBase = String(fallbackName || file.name || 'image').replace(/\.[^.]+$/, '');
        canvas.toBlob(blob => {
          URL.revokeObjectURL(url);
          resolve(blob ? new File([blob], outBase + '.jpg', { type: 'image/jpeg' }) : file);
        }, 'image/jpeg', 0.88);
      } catch (e) { URL.revokeObjectURL(url); resolve(file); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

function localDateStr(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function resetFormDynamicUi() {
  const $ = id => document.getElementById(id);
  $('disability-details-container')?.classList.toggle('hidden', !$('body-disability')?.checked);
  $('unemployedReasonOtherText')?.classList.toggle('hidden', $('unemployedReason')?.value !== 'other');
  const working = $('emp-working')?.checked !== false;
  $('section-2-1')?.classList.toggle('hidden', !working);
  $('section-2-2')?.classList.toggle('hidden', working);
  const sector = document.querySelector('input[name="workSector"]:checked')?.value;
  $('govt-sub-container')?.classList.toggle('hidden', sector !== 'government');
  if ($('govt-sub-select')) $('govt-sub-select').disabled = sector !== 'government';
  $('freelance-sub-container')?.classList.toggle('hidden', sector !== 'business');
  if ($('freelance-sub-select')) $('freelance-sub-select').disabled = sector !== 'business';
  const job = document.querySelector('input[name="jobAssist"]:checked')?.value || 'not_needed';
  $('job-extra-domestic')?.classList.toggle('hidden', job !== 'domestic');
  $('job-extra-overseas')?.classList.toggle('hidden', job !== 'overseas');
  ['filePhoto', 'fileIdCard', 'fileEdu', 'fileTranscript', 'fileWorkCert'].forEach(id => {
    const l = $(id + 'Label');
    if (l) { l.textContent = 'ยังไม่ได้เลือกไฟล์'; l.classList.remove('text-green-600', 'font-semibold'); }
    $(id)?.closest('.upload-dropzone')?.classList.remove('has-file');
  });
  if ($('district-options')) $('district-options').innerHTML = '';
  if ($('subdistrict-options')) $('subdistrict-options').innerHTML = '';
  pendingSubmissionId = '';
  pendingUploadCache = {};
}