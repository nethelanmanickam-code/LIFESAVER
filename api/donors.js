import {
  BLOOD_GROUPS,
  AVAILABILITY_OPTIONS,
  checkRateLimit,
  verifyCsrfRequest,
  parseJsonBody,
  sanitizeText,
  normalizeIndianMobile,
  isValidIndianMobile,
  isValidEmail,
  sendJson
} from './_lib/security.js';
import { executeStoreAction } from './_lib/store.js';

export default async function handler(req, res) {
  const method = (req.method || 'GET').toUpperCase();

  try {
    if (method === 'GET') {
      const limit = checkRateLimit(req, 'donors_search', 60, 60_000);
      if (!limit.allowed) {
        return sendJson(res, 429, { ok: false, error: 'Too many requests. Please wait a moment and try again.' });
      }

      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const action = url.searchParams.get('action') || 'search';

      if (action === 'stats') {
        const result = await executeStoreAction('getPublicStats');
        return sendJson(res, 200, result);
      }

      const rawBloodGroup = sanitizeText(url.searchParams.get('bloodGroup'), 5).toUpperCase();
      if (rawBloodGroup && !BLOOD_GROUPS.includes(rawBloodGroup)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid blood group filter.' });
      }

      const filters = {
        bloodGroup: rawBloodGroup,
        state: sanitizeText(url.searchParams.get('state'), 80),
        district: sanitizeText(url.searchParams.get('district'), 80),
        city: sanitizeText(url.searchParams.get('city'), 80),
        area: sanitizeText(url.searchParams.get('area'), 100)
      };

      const result = await executeStoreAction('searchDonors', filters);
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (method === 'POST') {
      if (!verifyCsrfRequest(req)) {
        return sendJson(res, 403, { ok: false, error: 'Invalid request origin.' });
      }

      const limit = checkRateLimit(req, 'donors_register', 10, 60_000);
      if (!limit.allowed) {
        return sendJson(res, 429, { ok: false, error: 'Too many registration attempts. Please try again shortly.' });
      }

      const body = await parseJsonBody(req);
      const fullName = sanitizeText(body.fullName, 100);
      const mobile = normalizeIndianMobile(body.mobile);
      const email = sanitizeText(body.email, 160).toLowerCase();
      const bloodGroup = sanitizeText(body.bloodGroup, 5).toUpperCase();
      const state = sanitizeText(body.state, 80);
      const district = sanitizeText(body.district, 80);
      const city = sanitizeText(body.city, 80);
      const area = sanitizeText(body.area, 120);
      const gender = sanitizeText(body.gender, 30);
      const age = Number(body.age);
      const lastDonationDate = sanitizeText(body.lastDonationDate, 20);
      const availability = sanitizeText(body.availability, 30);
      const consent = body.consent === true;

      if (fullName.length < 2) return sendJson(res, 400, { ok: false, error: 'Please enter your full name.' });
      if (!isValidIndianMobile(mobile)) return sendJson(res, 400, { ok: false, error: 'Please enter a valid 10-digit Indian mobile number.' });
      if (email && !isValidEmail(email)) return sendJson(res, 400, { ok: false, error: 'Please enter a valid email address.' });
      if (!BLOOD_GROUPS.includes(bloodGroup)) return sendJson(res, 400, { ok: false, error: 'Please select a valid blood group.' });
      if (!state || !district || !city || !area) return sendJson(res, 400, { ok: false, error: 'State, district, city, and area are all required.' });
      if (!Number.isInteger(age) || age < 18 || age > 65) return sendJson(res, 400, { ok: false, error: 'Age must be between 18 and 65 years.' });
      if (lastDonationDate && !/^\d{4}-\d{2}-\d{2}$/.test(lastDonationDate)) {
        return sendJson(res, 400, { ok: false, error: 'Please enter a valid last donation date.' });
      }
      if (lastDonationDate && new Date(lastDonationDate) > new Date()) {
        return sendJson(res, 400, { ok: false, error: 'Last donation date cannot be in the future.' });
      }
      if (!AVAILABILITY_OPTIONS.includes(availability)) {
        return sendJson(res, 400, { ok: false, error: 'Please choose a valid availability status.' });
      }
      if (!consent) {
        return sendJson(res, 400, { ok: false, error: 'Please confirm your consent before submitting.' });
      }

      const result = await executeStoreAction('registerDonor', {
        fullName,
        mobile,
        email,
        bloodGroup,
        state,
        district,
        city,
        area,
        gender,
        age,
        lastDonationDate,
        availability,
        consent: true
      });

      return sendJson(res, result.ok ? 201 : 409, result);
    }

    res.setHeader('Allow', 'GET, POST');
    return sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
  } catch (err) {
    const status = err.statusCode || 500;
    return sendJson(res, status, { ok: false, error: err.message || 'Unable to process donor request.' });
  }
}
