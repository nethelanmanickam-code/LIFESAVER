import crypto from 'node:crypto';
import { BLOOD_GROUPS, normalizeIndianMobile } from './security.js';

/**
 * Unified data adapter targeting the Google Apps Script Web App (`BloodData` tab).
 *
 * - In production (or whenever GOOGLE_SCRIPT_URL and GOOGLE_SCRIPT_SECRET are configured),
 *   ALL reads and writes proxy directly to Google Apps Script.
 * - On Vercel without GOOGLE_SCRIPT_URL/GOOGLE_SCRIPT_SECRET, returns a clear 503 error.
 * - In local preview (non-Vercel) without GOOGLE_SCRIPT_URL configured yet, uses a clean,
 *   EMPTY-by-default in-memory session store (ZERO fake donor or request records) so every
 *   form, search filter, contact request, and admin workflow can be verified immediately.
 */

const previewRecords = [];

function stripWrappingQuotes(value) {
  const s = String(value || '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

function getAppsScriptConfigState() {
  const url = stripWrappingQuotes(process.env.GOOGLE_SCRIPT_URL);
  const secret = stripWrappingQuotes(process.env.GOOGLE_SCRIPT_SECRET);

  if (!url && !secret) {
    return {
      config: null,
      error: 'Google Sheets backend is not configured. Both GOOGLE_SCRIPT_URL and GOOGLE_SCRIPT_SECRET are missing in this deployment. Add them in Vercel Project Settings → Environment Variables (for Production and Preview) and Redeploy.'
    };
  }
  if (!url) {
    return {
      config: null,
      error: 'GOOGLE_SCRIPT_URL is missing in this deployment environment. Add it in Vercel Project Settings → Environment Variables and Redeploy.'
    };
  }
  if (!secret) {
    return {
      config: null,
      error: 'GOOGLE_SCRIPT_SECRET is missing in this deployment environment (verify the exact variable name GOOGLE_SCRIPT_SECRET) and Redeploy.'
    };
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { config: null, error: 'GOOGLE_SCRIPT_URL must start with https://.' };
    }
    if (!parsed.hostname.endsWith('script.google.com') && !parsed.hostname.endsWith('googleusercontent.com')) {
      return { config: null, error: 'GOOGLE_SCRIPT_URL must point to your deployed script.google.com Web App URL.' };
    }
    return { config: { url: parsed.toString(), secret }, error: null };
  } catch {
    return { config: null, error: 'GOOGLE_SCRIPT_URL is not a valid URL. Paste the full https://script.google.com/macros/s/.../exec link.' };
  }
}

function getAppsScriptConfig() {
  return getAppsScriptConfigState().config;
}

export function getBackendMode() {
  if (getAppsScriptConfig()) return 'google_sheets';
  if (process.env.VERCEL) return 'unconfigured';
  return 'preview_memory';
}

function generateId(prefix) {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

function formatDisplayName(fullName) {
  const clean = String(fullName || '').trim();
  if (!clean) return 'Volunteer Donor';
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

function norm(v) {
  return String(v == null ? '' : v).trim().toLowerCase();
}

async function callAppsScript(action, data = {}) {
  const config = getAppsScriptConfig();
  if (!config) {
    throw Object.assign(new Error('Google Sheets backend is not configured.'), { statusCode: 503 });
  }

  const response = await fetch(config.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    body: JSON.stringify({
      action,
      secret: config.secret,
      data
    })
  });

  if (!response.ok) {
    throw new Error(`Google Apps Script returned HTTP ${response.status}.`);
  }

  const json = await response.json();
  return json;
}

function handlePreviewAction(action, data = {}) {
  switch (action) {
    case 'registerDonor': {
      const mobile = normalizeIndianMobile(data.mobile);
      const email = norm(data.email);
      const dup = previewRecords.some((r) =>
        r.RecordType === 'DONOR' &&
        r.Availability !== 'Deactivated' &&
        (r.Mobile === mobile || (email && r.Email && r.Email === email))
      );
      if (dup) {
        return { ok: false, error: 'A donor with this mobile number or email address is already registered.' };
      }
      const recordId = generateId('DNR');
      const createdAt = new Date().toISOString();
      previewRecords.push({
        RecordID: recordId,
        RecordType: 'DONOR',
        CreatedAt: createdAt,
        FullName: data.fullName,
        Mobile: mobile,
        Email: email,
        BloodGroup: data.bloodGroup,
        Age: String(data.age),
        Gender: data.gender || '',
        State: data.state,
        District: data.district,
        City: data.city,
        Area: data.area,
        LastDonationDate: data.lastDonationDate || '',
        Availability: data.availability,
        Consent: 'Yes',
        PatientName: '',
        RequesterName: '',
        RequesterMobile: '',
        RequiredUnits: '',
        HospitalName: '',
        RequiredDate: '',
        EmergencyLevel: '',
        AdditionalInfo: '',
        RequestStatus: '',
        DonorID: '',
        ContactRequestStatus: ''
      });
      return { ok: true, donorId: recordId, createdAt, message: 'Donor registration saved successfully.' };
    }

    case 'searchDonors': {
      const fBg = String(data.bloodGroup || '').trim().toUpperCase();
      const fState = norm(data.state);
      const fDistrict = norm(data.district);
      const fCity = norm(data.city);
      const fArea = norm(data.area);

      const donors = previewRecords
        .filter((r) => r.RecordType === 'DONOR' && r.Availability === 'Available' && r.Consent === 'Yes')
        .filter((r) => !fBg || r.BloodGroup === fBg)
        .filter((r) => !fState || norm(r.State).includes(fState))
        .filter((r) => !fDistrict || norm(r.District).includes(fDistrict))
        .filter((r) => !fCity || norm(r.City).includes(fCity))
        .filter((r) => !fArea || norm(r.Area).includes(fArea))
        .map((r) => ({
          donorId: r.RecordID,
          displayName: formatDisplayName(r.FullName),
          bloodGroup: r.BloodGroup,
          city: r.City,
          district: r.District,
          state: r.State,
          availability: r.Availability
        }));

      return { ok: true, count: donors.length, donors };
    }

    case 'submitBloodRequest': {
      const recordId = generateId('REQ');
      const createdAt = new Date().toISOString();
      previewRecords.push({
        RecordID: recordId,
        RecordType: 'BLOOD_REQUEST',
        CreatedAt: createdAt,
        FullName: '',
        Mobile: '',
        Email: '',
        BloodGroup: data.bloodGroup,
        Age: '',
        Gender: '',
        State: '',
        District: '',
        City: data.hospitalCity,
        Area: data.hospitalArea,
        LastDonationDate: '',
        Availability: '',
        Consent: 'Yes',
        PatientName: data.patientName,
        RequesterName: data.requesterName,
        RequesterMobile: normalizeIndianMobile(data.requesterMobile),
        RequiredUnits: String(data.requiredUnits),
        HospitalName: data.hospitalName,
        RequiredDate: data.requiredDate,
        EmergencyLevel: data.emergencyLevel,
        AdditionalInfo: data.additionalInfo || '',
        RequestStatus: 'Pending',
        DonorID: '',
        ContactRequestStatus: ''
      });
      return { ok: true, requestId: recordId, createdAt, message: 'Blood request submitted successfully.' };
    }

    case 'createContactRequest': {
      const donor = previewRecords.find((r) => r.RecordType === 'DONOR' && r.RecordID === data.donorId);
      if (!donor) return { ok: false, error: 'Selected donor record was not found.' };
      if (donor.Consent !== 'Yes' || donor.Availability !== 'Available') {
        return { ok: false, error: 'This donor is not currently accepting contact requests.' };
      }
      const recordId = generateId('CNT');
      const createdAt = new Date().toISOString();
      previewRecords.push({
        RecordID: recordId,
        RecordType: 'CONTACT_REQUEST',
        CreatedAt: createdAt,
        FullName: '',
        Mobile: '',
        Email: '',
        BloodGroup: donor.BloodGroup,
        Age: '',
        Gender: '',
        State: '',
        District: '',
        City: data.city || donor.City,
        Area: '',
        LastDonationDate: '',
        Availability: '',
        Consent: 'Yes',
        PatientName: '',
        RequesterName: data.requesterName,
        RequesterMobile: normalizeIndianMobile(data.requesterMobile),
        RequiredUnits: '',
        HospitalName: data.hospitalName,
        RequiredDate: data.requiredDate || '',
        EmergencyLevel: data.emergencyLevel || 'Urgent',
        AdditionalInfo: data.additionalInfo || '',
        RequestStatus: '',
        DonorID: donor.RecordID,
        ContactRequestStatus: 'Pending'
      });
      return { ok: true, contactRequestId: recordId, createdAt, message: 'Contact request submitted. Our coordinator will review and notify the donor.' };
    }

    case 'getPublicStats': {
      const activeDonors = previewRecords.filter((r) => r.RecordType === 'DONOR' && r.Availability !== 'Deactivated');
      const bloodRequests = previewRecords.filter((r) => r.RecordType === 'BLOOD_REQUEST');
      const byBloodGroup = Object.fromEntries(BLOOD_GROUPS.map((bg) => [bg, 0]));
      activeDonors.forEach((d) => {
        if (byBloodGroup[d.BloodGroup] !== undefined) byBloodGroup[d.BloodGroup] += 1;
      });
      return {
        ok: true,
        stats: {
          totalDonors: activeDonors.length,
          availableDonors: activeDonors.filter((d) => d.Availability === 'Available').length,
          totalRequests: bloodRequests.length,
          pendingRequests: bloodRequests.filter((r) => r.RequestStatus === 'Pending').length,
          fulfilledRequests: bloodRequests.filter((r) => r.RequestStatus === 'Fulfilled').length,
          byBloodGroup
        }
      };
    }

    case 'getPublicRequests': {
      const requests = previewRecords
        .filter((r) => r.RecordType === 'BLOOD_REQUEST' && r.RequestStatus === 'Pending')
        .slice()
        .reverse()
        .slice(0, 6)
        .map((r) => ({
          requestId: r.RecordID,
          bloodGroup: r.BloodGroup,
          requiredUnits: Number(r.RequiredUnits) || 1,
          city: r.City,
          emergencyLevel: r.EmergencyLevel,
          requiredDate: r.RequiredDate,
          createdAt: r.CreatedAt
        }));
      return { ok: true, requests };
    }

    case 'getDashboardStatistics': {
      const donors = previewRecords.filter((r) => r.RecordType === 'DONOR');
      const activeDonors = donors.filter((d) => d.Availability !== 'Deactivated');
      const bloodRequests = previewRecords.filter((r) => r.RecordType === 'BLOOD_REQUEST');
      const contactRequests = previewRecords.filter((r) => r.RecordType === 'CONTACT_REQUEST');
      const contactMessages = previewRecords.filter((r) => r.RecordType === 'CONTACT_MESSAGE');
      const bloodGroupStats = Object.fromEntries(BLOOD_GROUPS.map((bg) => [bg, 0]));
      activeDonors.forEach((d) => {
        if (bloodGroupStats[d.BloodGroup] !== undefined) bloodGroupStats[d.BloodGroup] += 1;
      });
      return {
        ok: true,
        stats: {
          totalDonors: activeDonors.length,
          availableDonors: activeDonors.filter((d) => d.Availability === 'Available').length,
          unavailableDonors: activeDonors.filter((d) => d.Availability === 'Temporarily Unavailable').length,
          deactivatedDonors: donors.filter((d) => d.Availability === 'Deactivated').length,
          totalBloodRequests: bloodRequests.length,
          pendingRequests: bloodRequests.filter((r) => r.RequestStatus === 'Pending').length,
          fulfilledRequests: bloodRequests.filter((r) => r.RequestStatus === 'Fulfilled').length,
          cancelledRequests: bloodRequests.filter((r) => r.RequestStatus === 'Cancelled').length,
          totalContactRequests: contactRequests.length,
          pendingContactRequests: contactRequests.filter((r) => r.ContactRequestStatus === 'Pending').length,
          totalContactMessages: contactMessages.length,
          newContactMessages: contactMessages.filter((r) => r.Status === 'New').length,
          bloodGroupStats
        }
      };
    }

    case 'getDonorsAdmin': {
      const fSearch = norm(data.search);
      const fBg = String(data.bloodGroup || '').trim().toUpperCase();
      const fCity = norm(data.city);
      const donors = previewRecords
        .filter((r) => r.RecordType === 'DONOR')
        .filter((r) => !fBg || r.BloodGroup === fBg)
        .filter((r) => !fCity || norm(r.City).includes(fCity))
        .filter((r) => !fSearch || norm(`${r.RecordID} ${r.FullName} ${r.City} ${r.District} ${r.Mobile}`).includes(fSearch))
        .slice()
        .reverse()
        .map((r) => ({
          recordId: r.RecordID,
          createdAt: r.CreatedAt,
          fullName: r.FullName,
          mobile: r.Mobile,
          email: r.Email,
          bloodGroup: r.BloodGroup,
          age: r.Age,
          gender: r.Gender,
          state: r.State,
          district: r.District,
          city: r.City,
          area: r.Area,
          lastDonationDate: r.LastDonationDate,
          availability: r.Availability,
          consent: r.Consent
        }));
      return { ok: true, donors };
    }

    case 'getBloodRequests': {
      const fSearch = norm(data.search);
      const fEmergency = String(data.emergencyLevel || '').trim();
      const fStatus = String(data.status || '').trim();
      const requests = previewRecords
        .filter((r) => r.RecordType === 'BLOOD_REQUEST')
        .filter((r) => !fEmergency || r.EmergencyLevel === fEmergency)
        .filter((r) => !fStatus || r.RequestStatus === fStatus)
        .filter((r) => !fSearch || norm(`${r.RecordID} ${r.PatientName} ${r.RequesterName} ${r.HospitalName} ${r.City} ${r.BloodGroup}`).includes(fSearch))
        .slice()
        .reverse()
        .map((r) => ({
          recordId: r.RecordID,
          createdAt: r.CreatedAt,
          patientName: r.PatientName,
          requesterName: r.RequesterName,
          requesterMobile: r.RequesterMobile,
          bloodGroup: r.BloodGroup,
          requiredUnits: r.RequiredUnits,
          hospitalName: r.HospitalName,
          city: r.City,
          area: r.Area,
          requiredDate: r.RequiredDate,
          emergencyLevel: r.EmergencyLevel,
          additionalInfo: r.AdditionalInfo,
          requestStatus: r.RequestStatus
        }));
      return { ok: true, requests };
    }

    case 'getContactRequests': {
      const fStatus = String(data.status || '').trim();
      const contactRequests = previewRecords
        .filter((r) => r.RecordType === 'CONTACT_REQUEST')
        .filter((r) => !fStatus || r.ContactRequestStatus === fStatus)
        .slice()
        .reverse()
        .map((r) => ({
          recordId: r.RecordID,
          createdAt: r.CreatedAt,
          donorId: r.DonorID,
          bloodGroup: r.BloodGroup,
          requesterName: r.RequesterName,
          requesterMobile: r.RequesterMobile,
          hospitalName: r.HospitalName,
          city: r.City,
          requiredDate: r.RequiredDate,
          emergencyLevel: r.EmergencyLevel,
          additionalInfo: r.AdditionalInfo,
          contactRequestStatus: r.ContactRequestStatus
        }));
      return { ok: true, contactRequests };
    }

    case 'updateDonorAvailability': {
      const rec = previewRecords.find((r) => r.RecordType === 'DONOR' && r.RecordID === data.recordId);
      if (!rec) return { ok: false, error: 'Donor record not found.' };
      rec.Availability = data.availability;
      return { ok: true, recordId: rec.RecordID, availability: rec.Availability };
    }

    case 'deleteDonorRecord': {
      const idx = previewRecords.findIndex((r) => r.RecordType === 'DONOR' && r.RecordID === data.recordId);
      if (idx === -1) return { ok: false, error: 'Donor record not found.' };
      previewRecords.splice(idx, 1);
      return { ok: true, recordId: data.recordId, message: 'Donor record permanently deleted.' };
    }

    case 'updateRequestStatus': {
      const rec = previewRecords.find((r) => r.RecordType === 'BLOOD_REQUEST' && r.RecordID === data.recordId);
      if (!rec) return { ok: false, error: 'Blood request record not found.' };
      rec.RequestStatus = data.status;
      return { ok: true, recordId: rec.RecordID, requestStatus: rec.RequestStatus };
    }

    case 'submitContactMessage': {
      const recordId = generateId('MSG');
      const createdAt = new Date().toISOString();
      previewRecords.push({
        RecordID: recordId,
        RecordType: 'CONTACT_MESSAGE',
        CreatedAt: createdAt,
        FullName: data.fullName,
        Email: data.email,
        Topic: data.topic || 'General Inquiry',
        Message: data.message,
        Status: 'New'
      });
      return { ok: true, messageId: recordId, createdAt, message: 'Your message has been saved successfully.' };
    }

    case 'getContactMessages': {
      const fStatus = String(data.status || '').trim();
      const messages = previewRecords
        .filter((r) => r.RecordType === 'CONTACT_MESSAGE')
        .filter((r) => !fStatus || r.Status === fStatus)
        .slice()
        .reverse()
        .map((r) => ({
          recordId: r.RecordID,
          createdAt: r.CreatedAt,
          fullName: r.FullName,
          email: r.Email,
          topic: r.Topic,
          message: r.Message,
          status: r.Status
        }));
      return { ok: true, messages };
    }

    case 'updateContactMessageStatus': {
      const rec = previewRecords.find((r) => r.RecordType === 'CONTACT_MESSAGE' && r.RecordID === data.recordId);
      if (!rec) return { ok: false, error: 'Message record not found.' };
      rec.Status = data.status;
      return { ok: true, recordId: rec.RecordID, status: rec.Status };
    }

    case 'updateContactRequestStatus': {
      const rec = previewRecords.find((r) => r.RecordType === 'CONTACT_REQUEST' && r.RecordID === data.recordId);
      if (!rec) return { ok: false, error: 'Contact request record not found.' };
      rec.ContactRequestStatus = data.status;
      return { ok: true, recordId: rec.RecordID, contactRequestStatus: rec.ContactRequestStatus };
    }

    case 'getReports': {
      const cityCounts = {};
      const monthlyCounts = {};
      const bloodGroupStats = Object.fromEntries(BLOOD_GROUPS.map((bg) => [bg, 0]));
      previewRecords
        .filter((r) => r.RecordType === 'DONOR' && r.Availability !== 'Deactivated')
        .forEach((r) => {
          if (bloodGroupStats[r.BloodGroup] !== undefined) bloodGroupStats[r.BloodGroup] += 1;
          const cityKey = r.City || 'Unknown';
          cityCounts[cityKey] = (cityCounts[cityKey] || 0) + 1;
          const monthKey = (r.CreatedAt || '').slice(0, 7) || 'Unknown';
          monthlyCounts[monthKey] = (monthlyCounts[monthKey] || 0) + 1;
        });
      return { ok: true, reports: { bloodGroupStats, cityCounts, monthlyCounts } };
    }

    default:
      return { ok: false, error: 'Unsupported action.' };
  }
}

export async function executeStoreAction(action, data = {}) {
  const mode = getBackendMode();
  if (mode === 'google_sheets') {
    const result = await callAppsScript(action, data);
    return { ...result, backendMode: 'google_sheets' };
  }
  if (mode === 'unconfigured') {
    const { error } = getAppsScriptConfigState();
    const err = new Error(error || 'Google Sheets backend is not configured. Set GOOGLE_SCRIPT_URL and GOOGLE_SCRIPT_SECRET in environment variables.');
    err.statusCode = 503;
    throw err;
  }
  const result = handlePreviewAction(action, data);
  return { ...result, backendMode: 'preview_memory' };
}
