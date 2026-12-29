import {
  BLOOD_GROUPS,
  EMERGENCY_LEVELS,
  checkRateLimit,
  verifyCsrfRequest,
  parseJsonBody,
  sanitizeText,
  normalizeIndianMobile,
  isValidIndianMobile,
  sendJson
} from './_lib/security.js';
import { executeStoreAction } from './_lib/store.js';

export default async function handler(req, res) {
  const method = (req.method || 'GET').toUpperCase();

  try {
    if (method === 'GET') {
      const limit = checkRateLimit(req, 'requests_list', 60, 60_000);
      if (!limit.allowed) {
        return sendJson(res, 429, { ok: false, error: 'Too many requests. Please wait a moment.' });
      }
      const result = await executeStoreAction('getPublicRequests');
      return sendJson(res, 200, result);
    }

    if (method === 'POST') {
      if (!verifyCsrfRequest(req)) {
        return sendJson(res, 403, { ok: false, error: 'Invalid request origin.' });
      }

      const limit = checkRateLimit(req, 'requests_create', 10, 60_000);
      if (!limit.allowed) {
        return sendJson(res, 429, { ok: false, error: 'Too many submissions. Please try again shortly.' });
      }

      const body = await parseJsonBody(req);
      const patientName = sanitizeText(body.patientName, 100);
      const requesterName = sanitizeText(body.requesterName, 100);
      const requesterMobile = normalizeIndianMobile(body.requesterMobile);
      const bloodGroup = sanitizeText(body.bloodGroup, 5).toUpperCase();
      const requiredUnits = Number(body.requiredUnits);
      const hospitalName = sanitizeText(body.hospitalName, 140);
      const hospitalCity = sanitizeText(body.hospitalCity, 80);
      const hospitalArea = sanitizeText(body.hospitalArea, 120);
      const requiredDate = sanitizeText(body.requiredDate, 20);
      const emergencyLevel = sanitizeText(body.emergencyLevel, 20);
      const additionalInfo = sanitizeText(body.additionalInfo, 500);
      const consent = body.consent === true;

      if (patientName.length < 2) return sendJson(res, 400, { ok: false, error: 'Please enter the patient name.' });
      if (requesterName.length < 2) return sendJson(res, 400, { ok: false, error: 'Please enter the requester name.' });
      if (!isValidIndianMobile(requesterMobile)) return sendJson(res, 400, { ok: false, error: 'Please enter a valid 10-digit Indian mobile number.' });
      if (!BLOOD_GROUPS.includes(bloodGroup)) return sendJson(res, 400, { ok: false, error: 'Please select a valid required blood group.' });
      if (!Number.isInteger(requiredUnits) || requiredUnits < 1 || requiredUnits > 20) {
        return sendJson(res, 400, { ok: false, error: 'Required units must be between 1 and 20.' });
      }
      if (hospitalName.length < 2) return sendJson(res, 400, { ok: false, error: 'Please enter the hospital name.' });
      if (!hospitalCity || !hospitalArea) return sendJson(res, 400, { ok: false, error: 'Hospital city and area are required.' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(requiredDate)) return sendJson(res, 400, { ok: false, error: 'Please choose a valid required date.' });
      if (!EMERGENCY_LEVELS.includes(emergencyLevel)) return sendJson(res, 400, { ok: false, error: 'Please select a valid emergency level.' });
      if (!consent) return sendJson(res, 400, { ok: false, error: 'Please confirm your consent before submitting.' });

      const result = await executeStoreAction('submitBloodRequest', {
        patientName,
        requesterName,
        requesterMobile,
        bloodGroup,
        requiredUnits,
        hospitalName,
        hospitalCity,
        hospitalArea,
        requiredDate,
        emergencyLevel,
        additionalInfo,
        consent: true
      });

      return sendJson(res, result.ok ? 201 : 400, result);
    }

    res.setHeader('Allow', 'GET, POST');
    return sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
  } catch (err) {
    const status = err.statusCode || 500;
    return sendJson(res, status, { ok: false, error: err.message || 'Unable to process blood request.' });
  }
}
