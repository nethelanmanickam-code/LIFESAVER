import {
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

  if (method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
  }

  try {
    if (!verifyCsrfRequest(req)) {
      return sendJson(res, 403, { ok: false, error: 'Invalid request origin.' });
    }

    const limit = checkRateLimit(req, 'contact_request', 12, 60_000);
    if (!limit.allowed) {
      return sendJson(res, 429, { ok: false, error: 'Too many requests. Please wait a few minutes and try again.' });
    }

    const body = await parseJsonBody(req);

    // Handle general Contact page inquiries -> ContactMessages sheet tab
    if (body.type === 'message') {
      const fullName = sanitizeText(body.fullName, 100);
      const email = sanitizeText(body.email, 160).toLowerCase();
      const topic = sanitizeText(body.topic || 'General Inquiry', 80);
      const message = sanitizeText(body.message, 1000);

      if (fullName.length < 2) return sendJson(res, 400, { ok: false, error: 'Please enter your full name.' });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return sendJson(res, 400, { ok: false, error: 'Please enter a valid email address.' });
      if (message.length < 10) return sendJson(res, 400, { ok: false, error: 'Message must be at least 10 characters long.' });

      const msgResult = await executeStoreAction('submitContactMessage', {
        fullName,
        email,
        topic,
        message
      });
      return sendJson(res, msgResult.ok ? 201 : 400, msgResult);
    }

    const donorId = sanitizeText(body.donorId, 40);
    const requesterName = sanitizeText(body.requesterName, 100);
    const requesterMobile = normalizeIndianMobile(body.requesterMobile);
    const hospitalName = sanitizeText(body.hospitalName, 140);
    const city = sanitizeText(body.city, 80);
    const requiredDate = sanitizeText(body.requiredDate, 20);
    const emergencyLevel = sanitizeText(body.emergencyLevel || 'Urgent', 20);
    const additionalInfo = sanitizeText(body.additionalInfo, 400);
    const consent = body.consent === true;

    if (!donorId) return sendJson(res, 400, { ok: false, error: 'A matching donor must be selected.' });
    if (requesterName.length < 2) return sendJson(res, 400, { ok: false, error: 'Please enter your name.' });
    if (!isValidIndianMobile(requesterMobile)) return sendJson(res, 400, { ok: false, error: 'Please enter a valid 10-digit Indian mobile number.' });
    if (hospitalName.length < 2) return sendJson(res, 400, { ok: false, error: 'Please enter the hospital name.' });
    if (requiredDate && !/^\d{4}-\d{2}-\d{2}$/.test(requiredDate)) {
      return sendJson(res, 400, { ok: false, error: 'Please enter a valid required date.' });
    }
    if (!EMERGENCY_LEVELS.includes(emergencyLevel)) {
      return sendJson(res, 400, { ok: false, error: 'Please select a valid emergency level.' });
    }
    if (!consent) return sendJson(res, 400, { ok: false, error: 'Please confirm your consent before submitting.' });

    const result = await executeStoreAction('createContactRequest', {
      donorId,
      requesterName,
      requesterMobile,
      hospitalName,
      city,
      requiredDate,
      emergencyLevel,
      additionalInfo,
      consent: true
    });

    return sendJson(res, result.ok ? 201 : 400, result);
  } catch (err) {
    const status = err.statusCode || 500;
    return sendJson(res, status, { ok: false, error: err.message || 'Unable to submit contact request.' });
  }
}
