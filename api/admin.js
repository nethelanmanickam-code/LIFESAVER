import {
  ADMIN_AVAILABILITY_OPTIONS,
  REQUEST_STATUS_OPTIONS,
  CONTACT_STATUS_OPTIONS,
  MESSAGE_STATUS_OPTIONS,
  checkRateLimit,
  verifyCsrfRequest,
  getAuthenticatedAdmin,
  createSessionToken,
  setSessionCookie,
  clearSessionCookie,
  getAdminAuthStatus,
  claimFirstRunAdmin,
  verifyAdminCredentials,
  parseJsonBody,
  sanitizeText,
  escapeCsvCell,
  sendJson
} from './_lib/security.js';
import { executeStoreAction, getBackendMode } from './_lib/store.js';

export default async function handler(req, res) {
  const method = (req.method || 'GET').toUpperCase();

  try {
    if (method === 'GET') {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const action = url.searchParams.get('action') || 'me';

      if (action === 'status') {
        const authStatus = getAdminAuthStatus();
        const session = getAuthenticatedAdmin(req);
        return sendJson(res, 200, {
          ok: true,
          authenticated: Boolean(session),
          email: session ? session.email : null,
          auth: authStatus,
          backendMode: getBackendMode()
        });
      }

      const session = getAuthenticatedAdmin(req);
      if (!session) {
        return sendJson(res, 401, { ok: false, error: 'Authentication required.' });
      }

      const limit = checkRateLimit(req, 'admin_read', 90, 60_000);
      if (!limit.allowed) {
        return sendJson(res, 429, { ok: false, error: 'Rate limit exceeded. Please wait briefly.' });
      }

      if (action === 'me') {
        return sendJson(res, 200, {
          ok: true,
          authenticated: true,
          email: session.email,
          backendMode: getBackendMode()
        });
      }

      if (action === 'dashboard') {
        const stats = await executeStoreAction('getDashboardStatistics');
        const reports = await executeStoreAction('getReports');
        return sendJson(res, 200, {
          ok: true,
          stats: stats.stats,
          reports: reports.reports,
          backendMode: getBackendMode()
        });
      }

      if (action === 'donors') {
        const result = await executeStoreAction('getDonorsAdmin', {
          search: sanitizeText(url.searchParams.get('search'), 80),
          bloodGroup: sanitizeText(url.searchParams.get('bloodGroup'), 5),
          city: sanitizeText(url.searchParams.get('city'), 80)
        });
        return sendJson(res, 200, result);
      }

      if (action === 'requests') {
        const result = await executeStoreAction('getBloodRequests', {
          search: sanitizeText(url.searchParams.get('search'), 80),
          emergencyLevel: sanitizeText(url.searchParams.get('emergencyLevel'), 20),
          status: sanitizeText(url.searchParams.get('status'), 20)
        });
        return sendJson(res, 200, result);
      }

      if (action === 'contacts') {
        const result = await executeStoreAction('getContactRequests', {
          status: sanitizeText(url.searchParams.get('status'), 30)
        });
        return sendJson(res, 200, result);
      }

      if (action === 'messages') {
        const result = await executeStoreAction('getContactMessages', {
          status: sanitizeText(url.searchParams.get('status'), 30)
        });
        return sendJson(res, 200, result);
      }

      if (action === 'exportCsv') {
        const type = sanitizeText(url.searchParams.get('type') || 'donors', 20);
        let csv = '';
        if (type === 'donors') {
          const result = await executeStoreAction('getDonorsAdmin', {});
          const headers = ['RecordID', 'CreatedAt', 'FullName', 'BloodGroup', 'Age', 'Gender', 'State', 'District', 'City', 'LastDonationDate', 'Availability', 'Consent'];
          const rows = (result.donors || []).map((d) => [
            d.recordId, d.createdAt, d.fullName, d.bloodGroup, d.age, d.gender, d.state, d.district, d.city, d.lastDonationDate, d.availability, d.consent
          ].map(escapeCsvCell).join(','));
          csv = [headers.join(','), ...rows].join('\n');
        } else if (type === 'requests') {
          const result = await executeStoreAction('getBloodRequests', {});
          const headers = ['RecordID', 'CreatedAt', 'BloodGroup', 'RequiredUnits', 'HospitalName', 'City', 'Area', 'RequiredDate', 'EmergencyLevel', 'RequestStatus'];
          const rows = (result.requests || []).map((r) => [
            r.recordId, r.createdAt, r.bloodGroup, r.requiredUnits, r.hospitalName, r.city, r.area, r.requiredDate, r.emergencyLevel, r.requestStatus
          ].map(escapeCsvCell).join(','));
          csv = [headers.join(','), ...rows].join('\n');
        } else if (type === 'messages') {
          const result = await executeStoreAction('getContactMessages', {});
          const headers = ['RecordID', 'CreatedAt', 'FullName', 'Email', 'Topic', 'Message', 'Status'];
          const rows = (result.messages || []).map((m) => [
            m.recordId, m.createdAt, m.fullName, m.email, m.topic, m.message, m.status
          ].map(escapeCsvCell).join(','));
          csv = [headers.join(','), ...rows].join('\n');
        } else {
          return sendJson(res, 400, { ok: false, error: 'Unsupported export type.' });
        }

        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="lifesaver-${type}.csv"`);
        res.setHeader('Cache-Control', 'no-store');
        return res.end(csv);
      }

      return sendJson(res, 400, { ok: false, error: 'Unsupported admin action.' });
    }

    if (method === 'POST') {
      if (!verifyCsrfRequest(req)) {
        return sendJson(res, 403, { ok: false, error: 'Invalid request origin.' });
      }

      const body = await parseJsonBody(req);
      const action = sanitizeText(body.action, 40);

      if (action === 'logout') {
        clearSessionCookie(res);
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'setup') {
        const limit = checkRateLimit(req, 'admin_setup', 5, 60_000);
        if (!limit.allowed) {
          return sendJson(res, 429, { ok: false, error: 'Too many setup attempts. Please wait a minute.' });
        }
        const claim = claimFirstRunAdmin(body.email, body.password);
        if (!claim.ok) {
          return sendJson(res, 400, claim);
        }
        const token = createSessionToken(claim.email);
        setSessionCookie(res, token);
        return sendJson(res, 201, {
          ok: true,
          email: claim.email,
          message: 'Admin password claimed for this preview session. Set ADMIN_EMAIL and ADMIN_PASSWORD_HASH before deploying.'
        });
      }

      if (action === 'login') {
        const limit = checkRateLimit(req, 'admin_login', 8, 60_000);
        if (!limit.allowed) {
          return sendJson(res, 429, { ok: false, error: 'Too many login attempts. Please try again in one minute.' });
        }
        const authStatus = getAdminAuthStatus();
        if (!authStatus.configured) {
          return sendJson(res, 400, {
            ok: false,
            error: authStatus.needsSetup
              ? 'Admin credentials are not set yet. Complete the first-run setup form.'
              : 'Admin credentials are not configured in server environment variables.'
          });
        }
        const email = sanitizeText(body.email, 160).toLowerCase();
        const password = typeof body.password === 'string' ? body.password : '';
        if (!verifyAdminCredentials(email, password)) {
          return sendJson(res, 401, { ok: false, error: 'Invalid email address or password.' });
        }
        const token = createSessionToken(email);
        setSessionCookie(res, token);
        return sendJson(res, 200, { ok: true, email });
      }

      // All remaining actions require a verified admin session.
      const session = getAuthenticatedAdmin(req);
      if (!session) {
        return sendJson(res, 401, { ok: false, error: 'Authentication required.' });
      }

      if (action === 'updateDonorAvailability') {
        const recordId = sanitizeText(body.recordId, 40);
        const availability = sanitizeText(body.availability, 30);
        if (!recordId || !ADMIN_AVAILABILITY_OPTIONS.includes(availability)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid donor ID or availability status.' });
        }
        const result = await executeStoreAction('updateDonorAvailability', { recordId, availability });
        return sendJson(res, result.ok ? 200 : 404, result);
      }

      if (action === 'deleteDonorRecord') {
        const recordId = sanitizeText(body.recordId, 40);
        if (!recordId) return sendJson(res, 400, { ok: false, error: 'Donor record ID is required.' });
        const result = await executeStoreAction('deleteDonorRecord', { recordId });
        return sendJson(res, result.ok ? 200 : 404, result);
      }

      if (action === 'updateRequestStatus') {
        const recordId = sanitizeText(body.recordId, 40);
        const status = sanitizeText(body.status, 20);
        if (!recordId || !REQUEST_STATUS_OPTIONS.includes(status)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid request ID or status.' });
        }
        const result = await executeStoreAction('updateRequestStatus', { recordId, status });
        return sendJson(res, result.ok ? 200 : 404, result);
      }

      if (action === 'updateContactRequestStatus') {
        const recordId = sanitizeText(body.recordId, 40);
        const status = sanitizeText(body.status, 30);
        if (!recordId || !CONTACT_STATUS_OPTIONS.includes(status)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid contact request ID or status.' });
        }
        const result = await executeStoreAction('updateContactRequestStatus', { recordId, status });
        return sendJson(res, result.ok ? 200 : 404, result);
      }

      if (action === 'updateContactMessageStatus') {
        const recordId = sanitizeText(body.recordId, 40);
        const status = sanitizeText(body.status, 20);
        if (!recordId || !MESSAGE_STATUS_OPTIONS.includes(status)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid message ID or status.' });
        }
        const result = await executeStoreAction('updateContactMessageStatus', { recordId, status });
        return sendJson(res, result.ok ? 200 : 404, result);
      }

      return sendJson(res, 400, { ok: false, error: 'Unsupported admin action.' });
    }

    res.setHeader('Allow', 'GET, POST');
    return sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
  } catch (err) {
    const status = err.statusCode || 500;
    return sendJson(res, status, { ok: false, error: err.message || 'Admin request failed.' });
  }
}
