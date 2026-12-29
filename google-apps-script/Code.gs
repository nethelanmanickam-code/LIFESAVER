/**
 * LIFESAVER - Blood Donor Finder Backend (Google Apps Script)
 *
 * DATABASE DESIGN (ONE Google Spreadsheet, 4 dedicated tabs):
 * 1. Donors           -> donor registrations (Become a Donor / Find Donors)
 * 2. BloodRequests    -> emergency blood requests (Blood Requests page)
 * 3. ContactRequests  -> donor contact requests (Find Donors -> Request Contact modal)
 * 4. ContactMessages  -> general inquiries (Contact page)
 *
 * Tabs and header rows are created automatically on first run!
 *
 * REQUIRED SCRIPT PROPERTIES (Project Settings -> Script Properties):
 * - SPREADSHEET_ID: ID of your Google Spreadsheet
 * - API_SECRET: Shared random secret matching Vercel GOOGLE_SCRIPT_SECRET
 * - ADMIN_EMAIL: First admin email address
 * - ADMIN_EMAIL_2: Second admin email address
 * - ADMIN_PASSWORD_1: (Optional) Password for Admin 1 when calling Apps Script directly
 * - ADMIN_PASSWORD_2: (Optional) Password for Admin 2 when calling Apps Script directly
 *
 * Never hardcode secrets or passwords in this file. Always store them in Script Properties.
 */

const TABS = {
  DONORS: 'Donors',
  BLOOD_REQUESTS: 'BloodRequests',
  CONTACT_REQUESTS: 'ContactRequests',
  CONTACT_MESSAGES: 'ContactMessages',
  LEGACY_ALL: 'BloodData'
};

const SCHEMAS = {
  Donors: [
    'RecordID', 'CreatedAt', 'FullName', 'Mobile', 'Email', 'BloodGroup',
    'Age', 'Gender', 'State', 'District', 'City', 'Area',
    'LastDonationDate', 'Availability', 'Consent'
  ],
  BloodRequests: [
    'RecordID', 'CreatedAt', 'PatientName', 'RequesterName', 'RequesterMobile',
    'BloodGroup', 'RequiredUnits', 'HospitalName', 'City', 'Area',
    'RequiredDate', 'EmergencyLevel', 'AdditionalInfo', 'RequestStatus', 'Consent'
  ],
  ContactRequests: [
    'RecordID', 'CreatedAt', 'DonorID', 'BloodGroup', 'RequesterName',
    'RequesterMobile', 'HospitalName', 'City', 'RequiredDate',
    'EmergencyLevel', 'AdditionalInfo', 'ContactRequestStatus', 'Consent'
  ],
  ContactMessages: [
    'RecordID', 'CreatedAt', 'FullName', 'Email', 'Topic', 'Message', 'Status'
  ]
};

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const AVAILABILITY_VALUES = ['Available', 'Temporarily Unavailable', 'Deactivated'];
const EMERGENCY_LEVELS = ['Normal', 'Urgent', 'Critical'];
const REQUEST_STATUSES = ['Pending', 'Fulfilled', 'Cancelled'];
const CONTACT_STATUSES = ['Pending', 'Reviewed', 'Contacted', 'Donor Approved', 'Declined', 'Closed'];
const MESSAGE_STATUSES = ['New', 'Reviewed', 'Resolved'];

function getSpreadsheet_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!spreadsheetId) {
    throw new Error('SPREADSHEET_ID is not configured in Script Properties.');
  }
  return SpreadsheetApp.openById(spreadsheetId);
}

/**
 * Get a dedicated tab by name, automatically creating it with bold frozen headers if missing.
 */
function getTabSheet_(tabName) {
  const ss = getSpreadsheet_();
  let sheet = ss.getSheetByName(tabName);
  const headers = SCHEMAS[tabName];
  if (!headers) {
    throw new Error('Unknown sheet tab: ' + tabName);
  }
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sheet;
}

/**
 * Helper you can run once in Apps Script Editor to create all 4 tabs right away.
 */
function initializeAllSheets() {
  Object.keys(SCHEMAS).forEach(function (name) {
    getTabSheet_(name);
  });
  return { ok: true, tabs: Object.keys(SCHEMAS) };
}

/**
 * Optional one-time migration helper: copies any legacy rows from BloodData into the new tabs.
 */
function migrateFromBloodData() {
  const ss = getSpreadsheet_();
  const legacy = ss.getSheetByName(TABS.LEGACY_ALL);
  if (!legacy || legacy.getLastRow() <= 1) {
    return { ok: true, migrated: 0, message: 'No legacy rows in BloodData.' };
  }

  initializeAllSheets();
  const rows = legacy.getRange(2, 1, legacy.getLastRow() - 1, 27).getValues();
  let migrated = 0;

  const donorIds = getExistingIds_(TABS.DONORS);
  const reqIds = getExistingIds_(TABS.BLOOD_REQUESTS);
  const cntIds = getExistingIds_(TABS.CONTACT_REQUESTS);

  const donorsSheet = getTabSheet_(TABS.DONORS);
  const reqsSheet = getTabSheet_(TABS.BLOOD_REQUESTS);
  const cntsSheet = getTabSheet_(TABS.CONTACT_REQUESTS);

  rows.forEach(function (r) {
    const id = stripFormulaPrefix_(r[0]);
    const type = stripFormulaPrefix_(r[1]);
    if (!id) return;

    if (type === 'DONOR' && !donorIds[id]) {
      donorsSheet.appendRow([
        id, cellOut_(r[2]), r[3], r[4], r[5], r[6], r[7], r[8],
        r[9], r[10], r[11], r[12], cellDate_(r[13]), r[14], r[15]
      ]);
      donorIds[id] = true;
      migrated++;
    } else if (type === 'BLOOD_REQUEST' && !reqIds[id]) {
      reqsSheet.appendRow([
        id, cellOut_(r[2]), r[16], r[17], r[18], r[6], r[19], r[20],
        r[11], r[12], cellDate_(r[21]), r[22], r[23], r[24], r[15]
      ]);
      reqIds[id] = true;
      migrated++;
    } else if (type === 'CONTACT_REQUEST' && !cntIds[id]) {
      cntsSheet.appendRow([
        id, cellOut_(r[2]), r[25], r[6], r[17], r[18], r[20], r[11],
        cellDate_(r[21]), r[22], r[23], r[26], r[15]
      ]);
      cntIds[id] = true;
      migrated++;
    }
  });

  Logger.log('Migrated rows: ' + migrated);
  return { ok: true, migrated: migrated };
}

function getExistingIds_(tabName) {
  const sheet = getTabSheet_(tabName);
  const lastRow = sheet.getLastRow();
  const ids = {};
  if (lastRow <= 1) return ids;
  const col = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  col.forEach(function (r) { ids[stripFormulaPrefix_(r[0])] = true; });
  return ids;
}

function cellOut_(val) {
  return val instanceof Date ? val.toISOString() : val;
}

function cellDate_(val) {
  return val instanceof Date ? Utilities.formatDate(val, 'UTC', 'yyyy-MM-dd') : val;
}

function timingSafeEqual_(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  if (strA.length !== strB.length || strA.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < strA.length; i++) {
    diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i);
  }
  return diff === 0;
}

function verifySecret_(providedSecret) {
  const expected = PropertiesService.getScriptProperties().getProperty('API_SECRET');
  if (!expected) {
    throw new Error('API_SECRET is not configured in Script Properties.');
  }
  return timingSafeEqual_(providedSecret, expected);
}

function sanitizeCell_(value, maxLength) {
  const str = String(value == null ? '' : value).trim();
  const capped = maxLength ? str.slice(0, maxLength) : str;
  if (/^[=+\-@\t\r]/.test(capped)) {
    return "'" + capped;
  }
  return capped;
}

function stripFormulaPrefix_(val) {
  const s = String(val == null ? '' : val);
  return s.startsWith("'") ? s.slice(1) : s;
}

function normalizeText_(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}

function normalizeMobile_(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

function isValidIndianMobile_(mobile) {
  return /^[6-9]\d{9}$/.test(mobile);
}

function isValidEmail_(email) {
  if (!email) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

function generateId_(prefix) {
  const stamp = Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd');
  const random = Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
  return prefix + '-' + stamp + '-' + random;
}

function formatDisplayName_(fullName) {
  const clean = String(fullName || '').trim().replace(/^'+/, '');
  if (!clean) return 'Volunteer Donor';
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0];
  return parts[0] + ' ' + parts[parts.length - 1].charAt(0).toUpperCase() + '.';
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function readRecords_(tabName) {
  const sheet = getTabSheet_(tabName);
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const headers = SCHEMAS[tabName];
  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  return values.map(function (row) {
    const obj = {};
    for (let i = 0; i < headers.length; i++) {
      const h = headers[i];
      const v = row[i];
      if (v instanceof Date) {
        obj[h] = (h === 'CreatedAt')
          ? v.toISOString()
          : Utilities.formatDate(v, 'UTC', 'yyyy-MM-dd');
      } else {
        obj[h] = stripFormulaPrefix_(v);
      }
    }
    return obj;
  });
}

/**
 * HTTP GET handler (strictly protected by API_SECRET).
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (!verifySecret_(params.secret)) {
      return jsonResponse_({ ok: false, error: 'Unauthorized request.' });
    }

    const action = String(params.action || '');
    switch (action) {
      case 'ping':
        initializeAllSheets();
        return jsonResponse_({
          ok: true,
          message: 'LIFESAVER Apps Script active',
          tabs: Object.keys(SCHEMAS),
          configuredAdmins: getConfiguredAdminEntries_().length
        });
      case 'searchDonors':
        return jsonResponse_(searchDonors(params));
      case 'getPublicStats':
        return jsonResponse_(getPublicStatistics_());
      case 'getPublicRequests':
        return jsonResponse_(getPublicRequests_());
      case 'getDashboardStatistics':
        return jsonResponse_(getDashboardStatistics());
      case 'getBloodRequests':
        return jsonResponse_(getBloodRequests(params));
      case 'getDonorsAdmin':
        return jsonResponse_(getDonorsAdmin_(params));
      case 'getContactRequests':
        return jsonResponse_(getContactRequests_(params));
      case 'getContactMessages':
        return jsonResponse_(getContactMessages_(params));
      case 'getReports':
        return jsonResponse_(getReports_());
      default:
        return jsonResponse_({ ok: false, error: 'Unsupported action.' });
    }
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err.message || 'Server error') });
  }
}

/**
 * HTTP POST handler (action-based router protected by API_SECRET and LockService).
 */
function doPost(e) {
  let payload;
  try {
    payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (parseErr) {
    return jsonResponse_({ ok: false, error: 'Invalid JSON payload.' });
  }

  try {
    if (!verifySecret_(payload.secret)) {
      return jsonResponse_({ ok: false, error: 'Unauthorized request.' });
    }

    const action = String(payload.action || '');
    const data = payload.data || {};

    switch (action) {
      case 'initializeAllSheets':
        return jsonResponse_(initializeAllSheets());
      case 'migrateFromBloodData':
        return jsonResponse_(migrateFromBloodData());
      case 'registerDonor':
        return jsonResponse_(registerDonor(data));
      case 'searchDonors':
        return jsonResponse_(searchDonors(data));
      case 'submitBloodRequest':
        return jsonResponse_(submitBloodRequest(data));
      case 'createContactRequest':
        return jsonResponse_(createContactRequest(data));
      case 'submitContactMessage':
        return jsonResponse_(submitContactMessage(data));
      case 'authenticateAdmin':
        return jsonResponse_(authenticateAdmin(data));
      case 'getPublicStats':
        return jsonResponse_(getPublicStatistics_());
      case 'getPublicRequests':
        return jsonResponse_(getPublicRequests_());
      case 'getDashboardStatistics':
        return jsonResponse_(getDashboardStatistics());
      case 'getBloodRequests':
        return jsonResponse_(getBloodRequests(data));
      case 'getDonorsAdmin':
        return jsonResponse_(getDonorsAdmin_(data));
      case 'getContactRequests':
        return jsonResponse_(getContactRequests_(data));
      case 'getContactMessages':
        return jsonResponse_(getContactMessages_(data));
      case 'updateRequestStatus':
        return jsonResponse_(updateRequestStatus(data));
      case 'updateDonorAvailability':
        return jsonResponse_(updateDonorAvailability(data));
      case 'updateContactRequestStatus':
        return jsonResponse_(updateContactRequestStatus_(data));
      case 'updateContactMessageStatus':
        return jsonResponse_(updateContactMessageStatus_(data));
      case 'deleteDonorRecord':
        return jsonResponse_(deleteDonorRecord_(data));
      case 'getReports':
        return jsonResponse_(getReports_());
      default:
        return jsonResponse_({ ok: false, error: 'Unsupported action.' });
    }
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err.message || 'Server error') });
  }
}

/* ==================== DONORS TAB ==================== */
function registerDonor(data) {
  const fullName = sanitizeCell_(data.fullName, 100);
  const mobile = normalizeMobile_(data.mobile);
  const email = sanitizeCell_(data.email, 160).toLowerCase();
  const bloodGroup = String(data.bloodGroup || '').trim().toUpperCase();
  const state = sanitizeCell_(data.state, 80);
  const district = sanitizeCell_(data.district, 80);
  const city = sanitizeCell_(data.city, 80);
  const area = sanitizeCell_(data.area, 120);
  const gender = sanitizeCell_(data.gender, 30);
  const ageNum = Number(data.age);
  const lastDonationDate = sanitizeCell_(data.lastDonationDate, 20);
  const availability = String(data.availability || '').trim();
  const consent = data.consent === true || String(data.consent).toLowerCase() === 'yes';

  if (fullName.length < 2) return { ok: false, error: 'Please enter a valid full name.' };
  if (!isValidIndianMobile_(mobile)) return { ok: false, error: 'Please enter a valid 10-digit Indian mobile number.' };
  if (!isValidEmail_(email)) return { ok: false, error: 'Please enter a valid email address.' };
  if (BLOOD_GROUPS.indexOf(bloodGroup) === -1) return { ok: false, error: 'Please select a valid blood group.' };
  if (!state || !district || !city || !area) return { ok: false, error: 'State, district, city, and area are required.' };
  if (!Number.isInteger(ageNum) || ageNum < 18 || ageNum > 65) return { ok: false, error: 'Donor age must be between 18 and 65 years.' };
  if (availability !== 'Available' && availability !== 'Temporarily Unavailable') return { ok: false, error: 'Invalid availability selection.' };
  if (!consent) return { ok: false, error: 'Explicit consent is required to store donor information.' };
  if (lastDonationDate && !/^\d{4}-\d{2}-\d{2}$/.test(lastDonationDate)) return { ok: false, error: 'Invalid last donation date format.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const existing = readRecords_(TABS.DONORS);
    const duplicate = existing.some(function (rec) {
      if (rec.Availability === 'Deactivated') return false;
      const existingMobile = normalizeMobile_(rec.Mobile);
      const existingEmail = normalizeText_(rec.Email);
      return existingMobile === mobile || (email && existingEmail && existingEmail === email);
    });
    if (duplicate) {
      return { ok: false, error: 'A donor with this mobile number or email address is already registered.' };
    }

    const recordId = generateId_('DNR');
    const createdAt = new Date().toISOString();
    getTabSheet_(TABS.DONORS).appendRow([
      recordId, createdAt, fullName, "'" + mobile, email, bloodGroup,
      String(ageNum), gender, state, district, city, area,
      lastDonationDate, availability, 'Yes'
    ]);

    return { ok: true, donorId: recordId, createdAt: createdAt, message: 'Donor registration saved successfully.' };
  } finally {
    lock.releaseLock();
  }
}

function searchDonors(filters) {
  const donors = readRecords_(TABS.DONORS);
  const fBloodGroup = String(filters.bloodGroup || '').trim().toUpperCase();
  const fState = normalizeText_(filters.state);
  const fDistrict = normalizeText_(filters.district);
  const fCity = normalizeText_(filters.city);
  const fArea = normalizeText_(filters.area);

  const matches = [];
  for (let i = 0; i < donors.length; i++) {
    const rec = donors[i];
    if (rec.Availability !== 'Available') continue;
    if (rec.Consent !== 'Yes') continue;
    if (fBloodGroup && rec.BloodGroup !== fBloodGroup) continue;
    if (fState && normalizeText_(rec.State).indexOf(fState) === -1) continue;
    if (fDistrict && normalizeText_(rec.District).indexOf(fDistrict) === -1) continue;
    if (fCity && normalizeText_(rec.City).indexOf(fCity) === -1) continue;
    if (fArea && normalizeText_(rec.Area).indexOf(fArea) === -1) continue;

    matches.push({
      donorId: rec.RecordID,
      displayName: formatDisplayName_(rec.FullName),
      bloodGroup: rec.BloodGroup,
      city: rec.City,
      district: rec.District,
      state: rec.State,
      availability: rec.Availability
    });
  }

  return { ok: true, count: matches.length, donors: matches };
}

/* ==================== BLOOD REQUESTS TAB ==================== */
function submitBloodRequest(data) {
  const patientName = sanitizeCell_(data.patientName, 100);
  const requesterName = sanitizeCell_(data.requesterName, 100);
  const requesterMobile = normalizeMobile_(data.requesterMobile);
  const bloodGroup = String(data.bloodGroup || '').trim().toUpperCase();
  const requiredUnits = Number(data.requiredUnits);
  const hospitalName = sanitizeCell_(data.hospitalName, 140);
  const city = sanitizeCell_(data.hospitalCity || data.city, 80);
  const area = sanitizeCell_(data.hospitalArea || data.area, 120);
  const requiredDate = sanitizeCell_(data.requiredDate, 20);
  const emergencyLevel = String(data.emergencyLevel || '').trim();
  const additionalInfo = sanitizeCell_(data.additionalInfo, 500);
  const consent = data.consent === true || String(data.consent).toLowerCase() === 'yes';

  if (patientName.length < 2) return { ok: false, error: 'Please enter the patient name.' };
  if (requesterName.length < 2) return { ok: false, error: 'Please enter the requester name.' };
  if (!isValidIndianMobile_(requesterMobile)) return { ok: false, error: 'Please enter a valid 10-digit Indian mobile number.' };
  if (BLOOD_GROUPS.indexOf(bloodGroup) === -1) return { ok: false, error: 'Please select a valid blood group.' };
  if (!Number.isInteger(requiredUnits) || requiredUnits < 1 || requiredUnits > 20) return { ok: false, error: 'Required units must be between 1 and 20.' };
  if (hospitalName.length < 2) return { ok: false, error: 'Please enter the hospital name.' };
  if (!city || !area) return { ok: false, error: 'Hospital city and area are required.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(requiredDate)) return { ok: false, error: 'Please enter a valid required date.' };
  if (EMERGENCY_LEVELS.indexOf(emergencyLevel) === -1) return { ok: false, error: 'Invalid emergency level.' };
  if (!consent) return { ok: false, error: 'Explicit consent is required to submit a blood request.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const recordId = generateId_('REQ');
    const createdAt = new Date().toISOString();
    getTabSheet_(TABS.BLOOD_REQUESTS).appendRow([
      recordId, createdAt, patientName, requesterName, "'" + requesterMobile,
      bloodGroup, String(requiredUnits), hospitalName, city, area,
      requiredDate, emergencyLevel, additionalInfo, 'Pending', 'Yes'
    ]);
    return { ok: true, requestId: recordId, createdAt: createdAt, message: 'Blood request submitted successfully.' };
  } finally {
    lock.releaseLock();
  }
}

/* ==================== CONTACT REQUESTS TAB ==================== */
function createContactRequest(data) {
  const donorId = sanitizeCell_(data.donorId, 40);
  const requesterName = sanitizeCell_(data.requesterName, 100);
  const requesterMobile = normalizeMobile_(data.requesterMobile);
  const hospitalName = sanitizeCell_(data.hospitalName, 140);
  const city = sanitizeCell_(data.city, 80);
  const requiredDate = sanitizeCell_(data.requiredDate, 20);
  const emergencyLevel = String(data.emergencyLevel || 'Urgent').trim();
  const additionalInfo = sanitizeCell_(data.additionalInfo, 400);
  const consent = data.consent === true || String(data.consent).toLowerCase() === 'yes';

  if (!donorId) return { ok: false, error: 'Donor ID is required.' };
  if (requesterName.length < 2) return { ok: false, error: 'Please enter your name.' };
  if (!isValidIndianMobile_(requesterMobile)) return { ok: false, error: 'Please enter a valid 10-digit Indian mobile number.' };
  if (hospitalName.length < 2) return { ok: false, error: 'Please enter the hospital name.' };
  if (!consent) return { ok: false, error: 'Consent is required before submitting a contact request.' };
  if (EMERGENCY_LEVELS.indexOf(emergencyLevel) === -1) return { ok: false, error: 'Invalid emergency level.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const donors = readRecords_(TABS.DONORS);
    const donorRecord = donors.find(function (d) { return d.RecordID === donorId; });
    if (!donorRecord) return { ok: false, error: 'Selected donor record was not found.' };
    if (donorRecord.Consent !== 'Yes' || donorRecord.Availability !== 'Available') {
      return { ok: false, error: 'This donor is not currently accepting contact requests.' };
    }

    const recordId = generateId_('CNT');
    const createdAt = new Date().toISOString();
    getTabSheet_(TABS.CONTACT_REQUESTS).appendRow([
      recordId, createdAt, donorId, donorRecord.BloodGroup, requesterName,
      "'" + requesterMobile, hospitalName, city || donorRecord.City,
      requiredDate, emergencyLevel, additionalInfo, 'Pending', 'Yes'
    ]);
    return {
      ok: true,
      contactRequestId: recordId,
      createdAt: createdAt,
      message: 'Contact request submitted. Our coordinator will review and notify the donor.'
    };
  } finally {
    lock.releaseLock();
  }
}

/* ==================== CONTACT MESSAGES TAB ==================== */
function submitContactMessage(data) {
  const fullName = sanitizeCell_(data.fullName, 100);
  const email = sanitizeCell_(data.email, 160).toLowerCase();
  const topic = sanitizeCell_(data.topic || 'General Inquiry', 80);
  const message = sanitizeCell_(data.message, 1000);

  if (fullName.length < 2) return { ok: false, error: 'Please enter your full name.' };
  if (!email || !isValidEmail_(email)) return { ok: false, error: 'Please enter a valid email address.' };
  if (message.length < 10) return { ok: false, error: 'Message must be at least 10 characters.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const recordId = generateId_('MSG');
    const createdAt = new Date().toISOString();
    getTabSheet_(TABS.CONTACT_MESSAGES).appendRow([
      recordId, createdAt, fullName, email, topic, message, 'New'
    ]);
    return {
      ok: true,
      messageId: recordId,
      createdAt: createdAt,
      message: 'Your message has been saved successfully.'
    };
  } finally {
    lock.releaseLock();
  }
}

/* ==================== PUBLIC STATS & REQUESTS ==================== */
function getPublicStatistics_() {
  const donors = readRecords_(TABS.DONORS);
  const bloodReqs = readRecords_(TABS.BLOOD_REQUESTS);
  let totalDonors = 0;
  let availableDonors = 0;
  const byBloodGroup = {};
  BLOOD_GROUPS.forEach(function (bg) { byBloodGroup[bg] = 0; });

  donors.forEach(function (rec) {
    if (rec.Availability !== 'Deactivated') {
      totalDonors++;
      if (rec.Availability === 'Available') availableDonors++;
      if (byBloodGroup[rec.BloodGroup] !== undefined) byBloodGroup[rec.BloodGroup]++;
    }
  });

  let pendingRequests = 0;
  let fulfilledRequests = 0;
  bloodReqs.forEach(function (rec) {
    if (rec.RequestStatus === 'Pending') pendingRequests++;
    if (rec.RequestStatus === 'Fulfilled') fulfilledRequests++;
  });

  return {
    ok: true,
    stats: {
      totalDonors: totalDonors,
      availableDonors: availableDonors,
      totalRequests: bloodReqs.length,
      pendingRequests: pendingRequests,
      fulfilledRequests: fulfilledRequests,
      byBloodGroup: byBloodGroup
    }
  };
}

function getPublicRequests_() {
  const bloodReqs = readRecords_(TABS.BLOOD_REQUESTS);
  const requests = [];
  for (let i = bloodReqs.length - 1; i >= 0; i--) {
    const rec = bloodReqs[i];
    if (rec.RequestStatus !== 'Pending') continue;
    requests.push({
      requestId: rec.RecordID,
      bloodGroup: rec.BloodGroup,
      requiredUnits: Number(rec.RequiredUnits) || 1,
      city: rec.City,
      emergencyLevel: rec.EmergencyLevel,
      requiredDate: rec.RequiredDate,
      createdAt: rec.CreatedAt
    });
    if (requests.length >= 6) break;
  }
  return { ok: true, requests: requests };
}

/* ==================== TWO-ADMIN AUTH ==================== */
function getConfiguredAdminEntries_() {
  const props = PropertiesService.getScriptProperties();
  const entries = [];

  const email1 = normalizeText_(props.getProperty('ADMIN_EMAIL'));
  const pass1 = props.getProperty('ADMIN_PASSWORD_1') || '';
  if (email1) entries.push({ slot: 1, email: email1, password: pass1 });

  const email2 = normalizeText_(props.getProperty('ADMIN_EMAIL_2'));
  const pass2 = props.getProperty('ADMIN_PASSWORD_2') || pass1;
  if (email2 && email2 !== email1) entries.push({ slot: 2, email: email2, password: pass2 });

  return entries;
}

function checkSetup() {
  const props = PropertiesService.getScriptProperties();
  const admins = getConfiguredAdminEntries_();
  initializeAllSheets();
  const report = {
    hasSpreadsheetId: Boolean(props.getProperty('SPREADSHEET_ID')),
    hasApiSecret: Boolean(props.getProperty('API_SECRET')),
    tabs: Object.keys(SCHEMAS),
    configuredAdminCount: admins.length,
    adminSlots: admins.map(function (a) { return 'Admin ' + a.slot + ' configured'; })
  };
  Logger.log(JSON.stringify(report, null, 2));
  return report;
}

function authenticateAdmin(data) {
  const admins = getConfiguredAdminEntries_();
  const providedEmail = normalizeText_(data && data.email);
  const providedPassword = String((data && data.password) || '');

  if (admins.length === 0) {
    return { ok: true, configured: false, adminCount: 0 };
  }

  let matchedAdmin = null;
  for (let i = 0; i < admins.length; i++) {
    const emailMatch = timingSafeEqual_(providedEmail, admins[i].email);
    const hasPropPassword = admins[i].password.length > 0;
    const passwordMatch = hasPropPassword ? timingSafeEqual_(providedPassword, admins[i].password) : true;
    if (emailMatch && passwordMatch) matchedAdmin = admins[i];
  }

  if (!matchedAdmin) {
    return { ok: false, configured: true, adminCount: admins.length, error: 'Invalid admin credentials.' };
  }
  return { ok: true, configured: true, adminCount: admins.length, adminSlot: matchedAdmin.slot, email: matchedAdmin.email };
}

/* ==================== ADMIN DASHBOARD & CRUD ==================== */
function getDashboardStatistics() {
  const donors = readRecords_(TABS.DONORS);
  const bloodReqs = readRecords_(TABS.BLOOD_REQUESTS);
  const contactReqs = readRecords_(TABS.CONTACT_REQUESTS);
  const messages = readRecords_(TABS.CONTACT_MESSAGES);

  let totalDonors = 0, availableDonors = 0, unavailableDonors = 0, deactivatedDonors = 0;
  const bloodGroupStats = {};
  BLOOD_GROUPS.forEach(function (bg) { bloodGroupStats[bg] = 0; });

  donors.forEach(function (rec) {
    if (rec.Availability === 'Deactivated') {
      deactivatedDonors++;
    } else {
      totalDonors++;
      if (rec.Availability === 'Available') availableDonors++;
      else unavailableDonors++;
      if (bloodGroupStats[rec.BloodGroup] !== undefined) bloodGroupStats[rec.BloodGroup]++;
    }
  });

  let pendingRequests = 0, fulfilledRequests = 0, cancelledRequests = 0;
  bloodReqs.forEach(function (rec) {
    if (rec.RequestStatus === 'Pending') pendingRequests++;
    else if (rec.RequestStatus === 'Fulfilled') fulfilledRequests++;
    else if (rec.RequestStatus === 'Cancelled') cancelledRequests++;
  });

  let pendingContactRequests = 0;
  contactReqs.forEach(function (rec) {
    if (rec.ContactRequestStatus === 'Pending') pendingContactRequests++;
  });

  let newContactMessages = 0;
  messages.forEach(function (rec) {
    if (rec.Status === 'New') newContactMessages++;
  });

  return {
    ok: true,
    stats: {
      totalDonors: totalDonors,
      availableDonors: availableDonors,
      unavailableDonors: unavailableDonors,
      deactivatedDonors: deactivatedDonors,
      totalBloodRequests: bloodReqs.length,
      pendingRequests: pendingRequests,
      fulfilledRequests: fulfilledRequests,
      cancelledRequests: cancelledRequests,
      totalContactRequests: contactReqs.length,
      pendingContactRequests: pendingContactRequests,
      totalContactMessages: messages.length,
      newContactMessages: newContactMessages,
      bloodGroupStats: bloodGroupStats
    }
  };
}

function getDonorsAdmin_(filters) {
  const records = readRecords_(TABS.DONORS);
  const fSearch = normalizeText_(filters && filters.search);
  const fBg = String((filters && filters.bloodGroup) || '').trim().toUpperCase();
  const fCity = normalizeText_(filters && filters.city);
  const donors = [];

  for (let i = records.length - 1; i >= 0; i--) {
    const rec = records[i];
    if (fBg && rec.BloodGroup !== fBg) continue;
    if (fCity && normalizeText_(rec.City).indexOf(fCity) === -1) continue;
    if (fSearch) {
      const hay = normalizeText_(rec.RecordID + ' ' + rec.FullName + ' ' + rec.City + ' ' + rec.District + ' ' + rec.Mobile);
      if (hay.indexOf(fSearch) === -1) continue;
    }
    donors.push({
      recordId: rec.RecordID,
      createdAt: rec.CreatedAt,
      fullName: rec.FullName,
      mobile: rec.Mobile,
      email: rec.Email,
      bloodGroup: rec.BloodGroup,
      age: rec.Age,
      gender: rec.Gender,
      state: rec.State,
      district: rec.District,
      city: rec.City,
      area: rec.Area,
      lastDonationDate: rec.LastDonationDate,
      availability: rec.Availability,
      consent: rec.Consent
    });
  }
  return { ok: true, donors: donors };
}

function getBloodRequests(filters) {
  const records = readRecords_(TABS.BLOOD_REQUESTS);
  const fSearch = normalizeText_(filters && filters.search);
  const fEmergency = String((filters && filters.emergencyLevel) || '').trim();
  const fStatus = String((filters && filters.status) || '').trim();
  const requests = [];

  for (let i = records.length - 1; i >= 0; i--) {
    const rec = records[i];
    if (fEmergency && rec.EmergencyLevel !== fEmergency) continue;
    if (fStatus && rec.RequestStatus !== fStatus) continue;
    if (fSearch) {
      const hay = normalizeText_(rec.RecordID + ' ' + rec.PatientName + ' ' + rec.RequesterName + ' ' + rec.HospitalName + ' ' + rec.City + ' ' + rec.BloodGroup);
      if (hay.indexOf(fSearch) === -1) continue;
    }
    requests.push({
      recordId: rec.RecordID,
      createdAt: rec.CreatedAt,
      patientName: rec.PatientName,
      requesterName: rec.RequesterName,
      requesterMobile: rec.RequesterMobile,
      bloodGroup: rec.BloodGroup,
      requiredUnits: rec.RequiredUnits,
      hospitalName: rec.HospitalName,
      city: rec.City,
      area: rec.Area,
      requiredDate: rec.RequiredDate,
      emergencyLevel: rec.EmergencyLevel,
      additionalInfo: rec.AdditionalInfo,
      requestStatus: rec.RequestStatus
    });
  }
  return { ok: true, requests: requests };
}

function getContactRequests_(filters) {
  const records = readRecords_(TABS.CONTACT_REQUESTS);
  const fStatus = String((filters && filters.status) || '').trim();
  const contactRequests = [];

  for (let i = records.length - 1; i >= 0; i--) {
    const rec = records[i];
    if (fStatus && rec.ContactRequestStatus !== fStatus) continue;
    contactRequests.push({
      recordId: rec.RecordID,
      createdAt: rec.CreatedAt,
      donorId: rec.DonorID,
      bloodGroup: rec.BloodGroup,
      requesterName: rec.RequesterName,
      requesterMobile: rec.RequesterMobile,
      hospitalName: rec.HospitalName,
      city: rec.City,
      requiredDate: rec.RequiredDate,
      emergencyLevel: rec.EmergencyLevel,
      additionalInfo: rec.AdditionalInfo,
      contactRequestStatus: rec.ContactRequestStatus
    });
  }
  return { ok: true, contactRequests: contactRequests };
}

function getContactMessages_(filters) {
  const records = readRecords_(TABS.CONTACT_MESSAGES);
  const fStatus = String((filters && filters.status) || '').trim();
  const messages = [];

  for (let i = records.length - 1; i >= 0; i--) {
    const rec = records[i];
    if (fStatus && rec.Status !== fStatus) continue;
    messages.push({
      recordId: rec.RecordID,
      createdAt: rec.CreatedAt,
      fullName: rec.FullName,
      email: rec.Email,
      topic: rec.Topic,
      message: rec.Message,
      status: rec.Status
    });
  }
  return { ok: true, messages: messages };
}

function updateColumnById_(tabName, recordId, columnName, nextValue) {
  const headers = SCHEMAS[tabName];
  const colIndex = headers.indexOf(columnName);
  if (colIndex === -1) return { ok: false, error: 'Invalid column.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getTabSheet_(tabName);
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return { ok: false, error: 'Record not found.' };
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (stripFormulaPrefix_(ids[i][0]) === recordId) {
        sheet.getRange(i + 2, colIndex + 1).setValue(nextValue);
        return { ok: true, recordId: recordId };
      }
    }
    return { ok: false, error: 'Record not found.' };
  } finally {
    lock.releaseLock();
  }
}

function updateDonorAvailability(data) {
  const recordId = sanitizeCell_(data.recordId || data.donorId, 40);
  const availability = String(data.availability || '').trim();
  if (!recordId || AVAILABILITY_VALUES.indexOf(availability) === -1) {
    return { ok: false, error: 'Invalid donor ID or availability status.' };
  }
  const res = updateColumnById_(TABS.DONORS, recordId, 'Availability', availability);
  return res.ok ? { ok: true, recordId: recordId, availability: availability } : res;
}

function deleteDonorRecord_(data) {
  const recordId = sanitizeCell_(data.recordId || data.donorId, 40);
  if (!recordId) return { ok: false, error: 'Donor record ID is required.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getTabSheet_(TABS.DONORS);
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return { ok: false, error: 'Donor record not found.' };
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (stripFormulaPrefix_(ids[i][0]) === recordId) {
        sheet.deleteRow(i + 2);
        return { ok: true, recordId: recordId, message: 'Donor record permanently deleted.' };
      }
    }
    return { ok: false, error: 'Donor record not found.' };
  } finally {
    lock.releaseLock();
  }
}

function updateRequestStatus(data) {
  const recordId = sanitizeCell_(data.recordId || data.requestId, 40);
  const status = String(data.status || data.requestStatus || '').trim();
  if (!recordId || REQUEST_STATUSES.indexOf(status) === -1) {
    return { ok: false, error: 'Invalid request ID or status.' };
  }
  const res = updateColumnById_(TABS.BLOOD_REQUESTS, recordId, 'RequestStatus', status);
  return res.ok ? { ok: true, recordId: recordId, requestStatus: status } : res;
}

function updateContactRequestStatus_(data) {
  const recordId = sanitizeCell_(data.recordId, 40);
  const status = String(data.status || data.contactRequestStatus || '').trim();
  if (!recordId || CONTACT_STATUSES.indexOf(status) === -1) {
    return { ok: false, error: 'Invalid contact request ID or status.' };
  }
  const res = updateColumnById_(TABS.CONTACT_REQUESTS, recordId, 'ContactRequestStatus', status);
  return res.ok ? { ok: true, recordId: recordId, contactRequestStatus: status } : res;
}

function updateContactMessageStatus_(data) {
  const recordId = sanitizeCell_(data.recordId, 40);
  const status = String(data.status || '').trim();
  if (!recordId || MESSAGE_STATUSES.indexOf(status) === -1) {
    return { ok: false, error: 'Invalid message ID or status.' };
  }
  const res = updateColumnById_(TABS.CONTACT_MESSAGES, recordId, 'Status', status);
  return res.ok ? { ok: true, recordId: recordId, status: status } : res;
}

function getReports_() {
  const donors = readRecords_(TABS.DONORS);
  const cityCounts = {};
  const monthlyCounts = {};
  const bloodGroupStats = {};
  BLOOD_GROUPS.forEach(function (bg) { bloodGroupStats[bg] = 0; });

  donors.forEach(function (rec) {
    if (rec.Availability === 'Deactivated') return;
    if (bloodGroupStats[rec.BloodGroup] !== undefined) bloodGroupStats[rec.BloodGroup]++;
    const cityKey = rec.City || 'Unknown';
    cityCounts[cityKey] = (cityCounts[cityKey] || 0) + 1;
    const monthKey = (rec.CreatedAt || '').slice(0, 7) || 'Unknown';
    monthlyCounts[monthKey] = (monthlyCounts[monthKey] || 0) + 1;
  });

  return {
    ok: true,
    reports: {
      bloodGroupStats: bloodGroupStats,
      cityCounts: cityCounts,
      monthlyCounts: monthlyCounts
    }
  };
}
