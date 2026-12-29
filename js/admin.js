import {
  apiRequest,
  el,
  clearNode,
  showBanner,
  hideBanner,
  formatShortDate,
  statusClass
} from './api.js';
import { animateNumber } from './theme.js';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const ADMIN_AVAILABILITY = ['Available', 'Temporarily Unavailable', 'Deactivated'];
const REQUEST_STATUSES = ['Pending', 'Fulfilled', 'Cancelled'];
const CONTACT_STATUSES = ['Pending', 'Reviewed', 'Contacted', 'Donor Approved', 'Declined', 'Closed'];
const MESSAGE_STATUSES = ['New', 'Reviewed', 'Resolved'];

function initAdminChrome() {
  const toggleBtn = document.querySelector('[data-admin-sidebar-toggle]');
  const sidebar = document.querySelector('[data-admin-sidebar]');
  if (toggleBtn && sidebar) {
    toggleBtn.addEventListener('click', () => {
      sidebar.classList.toggle('open');
    });
  }

  document.querySelectorAll('[data-admin-logout]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await apiRequest('/api/admin', { method: 'POST', body: { action: 'logout' } });
      } finally {
        window.location.href = 'login.html';
      }
    });
  });
}

function showBackendModeNote(container, backendMode) {
  if (!container) return;
  if (backendMode === 'preview_memory') {
    showBanner(
      container,
      'info',
      'Preview session storage active',
      'Google Sheets environment variables (GOOGLE_SCRIPT_URL and GOOGLE_SCRIPT_SECRET) are not configured yet. Records submitted during this preview start empty and reset when the server restarts. Connect your deployed Apps Script Web App before production launch.'
    );
  } else {
    hideBanner(container);
  }
}

async function requireAdminSession() {
  try {
    const status = await apiRequest('/api/admin?action=status');
    if (!status.authenticated) {
      window.location.href = 'login.html';
      return null;
    }
    document.querySelectorAll('[data-admin-email]').forEach((n) => {
      n.textContent = status.email || 'Admin';
    });
    return status;
  } catch {
    window.location.href = 'login.html';
    return null;
  }
}

/* ==================== LOGIN / FIRST-RUN SETUP PAGE ==================== */
async function initLoginPage() {
  const loginForm = document.querySelector('#admin-login-form');
  const setupForm = document.querySelector('#admin-setup-form');
  const feedback = document.querySelector('#admin-auth-feedback');
  const titleEl = document.querySelector('#auth-title');
  const subtitleEl = document.querySelector('#auth-subtitle');
  const noteEl = document.querySelector('#auth-config-note');

  if (!loginForm || !setupForm) return;

  try {
    const status = await apiRequest('/api/admin?action=status');
    if (status.authenticated) {
      window.location.href = 'dashboard.html';
      return;
    }

    if (status.auth?.needsSetup) {
      loginForm.classList.add('hidden');
      setupForm.classList.remove('hidden');
      titleEl.textContent = 'Set up admin access';
      subtitleEl.textContent = 'No admin credentials are set in environment variables yet. Claim a one-time preview password below.';
      showBanner(
        noteEl,
        'info',
        'Before deploying to Vercel',
        'Set ADMIN_EMAIL and ADMIN_PASSWORD_HASH (scrypt hash) in your Vercel project settings to lock down production access permanently.'
      );
    } else if (!status.auth?.configured) {
      showBanner(
        feedback,
        'error',
        'Server configuration required',
        'Please configure ADMIN_EMAIL and ADMIN_PASSWORD_HASH in your environment variables before signing in.'
      );
    }
  } catch (err) {
    showBanner(feedback, 'error', 'Connection error', err.message || 'Unable to verify authentication status.');
  }

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideBanner(feedback);
    const btn = loginForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Signing in...';

    try {
      await apiRequest('/api/admin', {
        method: 'POST',
        body: {
          action: 'login',
          email: loginForm.email.value.trim(),
          password: loginForm.password.value
        }
      });
      window.location.href = 'dashboard.html';
    } catch (err) {
      showBanner(feedback, 'error', 'Sign in failed', err.message || 'Invalid credentials.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign In';
    }
  });

  setupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideBanner(feedback);
    const email = setupForm.email.value.trim();
    const password = setupForm.password.value;
    const confirm = setupForm.confirmPassword.value;

    if (password.length < 10) {
      return showBanner(feedback, 'error', 'Password too short', 'Please choose a password of at least 10 characters.');
    }
    if (password !== confirm) {
      return showBanner(feedback, 'error', 'Passwords do not match', 'Please re-enter both password fields identically.');
    }

    const btn = setupForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Creating Admin Session...';

    try {
      await apiRequest('/api/admin', {
        method: 'POST',
        body: { action: 'setup', email, password }
      });
      window.location.href = 'dashboard.html';
    } catch (err) {
      showBanner(feedback, 'error', 'Setup failed', err.message || 'Could not claim admin access.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Claim Admin Access';
    }
  });
}

/* ==================== DASHBOARD PAGE ==================== */
async function initDashboardPage() {
  const kpiWrap = document.querySelector('[data-admin-dashboard]');
  if (!kpiWrap) return;

  const session = await requireAdminSession();
  if (!session) return;

  const modeBanner = document.querySelector('#backend-mode-banner');
  const distContainer = document.querySelector('#blood-group-distribution');
  const cityTableBody = document.querySelector('#city-report-body');
  const monthlyTableBody = document.querySelector('#monthly-report-body');
  const errorBanner = document.querySelector('#dashboard-error-banner');

  async function loadDashboard() {
    hideBanner(errorBanner);
    try {
      const data = await apiRequest('/api/admin?action=dashboard');
      showBackendModeNote(modeBanner, data.backendMode);
      const stats = data.stats || {};
      const reports = data.reports || {};

      const map = {
        totalDonors: stats.totalDonors ?? 0,
        availableDonors: stats.availableDonors ?? 0,
        unavailableDonors: stats.unavailableDonors ?? 0,
        totalBloodRequests: stats.totalBloodRequests ?? 0,
        pendingRequests: stats.pendingRequests ?? 0,
        fulfilledRequests: stats.fulfilledRequests ?? 0,
        totalContactRequests: stats.totalContactRequests ?? 0,
        pendingContactRequests: stats.pendingContactRequests ?? 0
      };

      document.querySelectorAll('[data-dash-stat]').forEach((node) => {
        const key = node.getAttribute('data-dash-stat');
        if (key in map) animateNumber(node, map[key]);
      });

      // Blood Group Distribution Bars
      if (distContainer) {
        clearNode(distContainer);
        const bgStats = stats.bloodGroupStats || {};
        const maxVal = Math.max(1, ...BLOOD_GROUPS.map((bg) => bgStats[bg] || 0));
        BLOOD_GROUPS.forEach((bg) => {
          const count = bgStats[bg] || 0;
          const pct = Math.round((count / maxVal) * 100);
          distContainer.appendChild(
            el('div', { className: 'dist-row' }, [
              el('span', { className: 'dist-label', text: bg }),
              el('div', { className: 'dist-track' }, [
                el('div', { className: 'dist-fill', style: `width:${pct}%` })
              ]),
              el('span', { className: 'dist-count', text: String(count) })
            ])
          );
        });
      }

      // City-wise table
      if (cityTableBody) {
        clearNode(cityTableBody);
        const entries = Object.entries(reports.cityCounts || {}).sort((a, b) => b[1] - a[1]);
        if (entries.length === 0) {
          cityTableBody.appendChild(
            el('tr', {}, [el('td', { colspan: '2', className: 'text-muted', text: 'No donor registrations yet.' })])
          );
        } else {
          entries.forEach(([city, count]) => {
            cityTableBody.appendChild(
              el('tr', {}, [
                el('td', { text: city }),
                el('td', { className: 'num', text: String(count) })
              ])
            );
          });
        }
      }

      // Monthly registrations table
      if (monthlyTableBody) {
        clearNode(monthlyTableBody);
        const entries = Object.entries(reports.monthlyCounts || {}).sort((a, b) => b[0].localeCompare(a[0]));
        if (entries.length === 0) {
          monthlyTableBody.appendChild(
            el('tr', {}, [el('td', { colspan: '2', className: 'text-muted', text: 'No monthly data recorded yet.' })])
          );
        } else {
          entries.forEach(([month, count]) => {
            monthlyTableBody.appendChild(
              el('tr', {}, [
                el('td', { className: 'num', text: month }),
                el('td', { className: 'num', text: String(count) })
              ])
            );
          });
        }
      }
    } catch (err) {
      if (err.status === 401) {
        window.location.href = 'login.html';
        return;
      }
      showBanner(errorBanner, 'error', 'Unable to load dashboard', err.message || 'Please refresh the page.');
    }
  }

  document.querySelectorAll('[data-refresh-dashboard]').forEach((btn) => {
    btn.addEventListener('click', loadDashboard);
  });

  await loadDashboard();
}

/* ==================== DONORS MANAGEMENT PAGE ==================== */
async function initDonorsAdminPage() {
  const tableBody = document.querySelector('#admin-donors-body');
  const filterForm = document.querySelector('#admin-donors-filter');
  const modeBanner = document.querySelector('#backend-mode-banner');
  const feedback = document.querySelector('#admin-donors-feedback');

  if (!tableBody || !filterForm) return;

  const session = await requireAdminSession();
  if (!session) return;
  showBackendModeNote(modeBanner, session.backendMode);

  async function loadDonors() {
    clearNode(tableBody);
    tableBody.appendChild(el('tr', {}, [el('td', { colspan: '8', className: 'text-muted', text: 'Loading donor records...' })]));

    const query = new URLSearchParams({ action: 'donors' });
    if (filterForm.search.value.trim()) query.set('search', filterForm.search.value.trim());
    if (filterForm.bloodGroup.value) query.set('bloodGroup', filterForm.bloodGroup.value);
    if (filterForm.city.value.trim()) query.set('city', filterForm.city.value.trim());

    try {
      const res = await apiRequest(`/api/admin?${query.toString()}`);
      const donors = res.donors || [];
      clearNode(tableBody);

      if (donors.length === 0) {
        tableBody.appendChild(
          el('tr', {}, [el('td', { colspan: '8', className: 'text-muted', text: 'No matching donor records found.' })])
        );
        return;
      }

      donors.forEach((donor) => {
        const selectEl = el('select', {
          className: 'table-select',
          'aria-label': `Update availability for ${donor.recordId}`,
          onChange: async (e) => {
            const nextStatus = e.target.value;
            try {
              await apiRequest('/api/admin', {
                method: 'POST',
                body: { action: 'updateDonorAvailability', recordId: donor.recordId, availability: nextStatus }
              });
              showBanner(feedback, 'success', 'Updated', `${donor.recordId} marked as ${nextStatus}.`);
              loadDonors();
            } catch (err) {
              showBanner(feedback, 'error', 'Update failed', err.message);
            }
          }
        }, ADMIN_AVAILABILITY.map((opt) =>
          el('option', { value: opt, text: opt, selected: opt === donor.availability })
        ));

        const deleteBtn = el('button', {
          type: 'button',
          className: 'btn-danger-outline',
          text: 'Delete',
          onClick: async () => {
            const confirmed = deleteBtn.dataset.confirm === 'true';
            if (!confirmed) {
              deleteBtn.dataset.confirm = 'true';
              deleteBtn.textContent = 'Confirm?';
              setTimeout(() => {
                deleteBtn.dataset.confirm = 'false';
                deleteBtn.textContent = 'Delete';
              }, 3500);
              return;
            }
            try {
              await apiRequest('/api/admin', {
                method: 'POST',
                body: { action: 'deleteDonorRecord', recordId: donor.recordId }
              });
              showBanner(feedback, 'success', 'Record deleted', `${donor.recordId} was permanently removed.`);
              loadDonors();
            } catch (err) {
              showBanner(feedback, 'error', 'Delete failed', err.message);
            }
          }
        });

        tableBody.appendChild(
          el('tr', {}, [
            el('td', { className: 'num', text: donor.recordId }),
            el('td', { text: donor.fullName }),
            el('td', { style: 'font-weight:700;color:#DC2626;', text: donor.bloodGroup }),
            el('td', { text: `${donor.city}, ${donor.district}` }),
            el('td', { className: 'num', text: donor.mobile }),
            el('td', { className: 'num', text: donor.lastDonationDate ? formatShortDate(donor.lastDonationDate) : '—' }),
            el('td', {}, [el('span', { className: statusClass(donor.availability), text: donor.availability })]),
            el('td', {}, [el('div', { className: 'table-actions' }, [selectEl, deleteBtn])])
          ])
        );
      });
    } catch (err) {
      if (err.status === 401) {
        window.location.href = 'login.html';
        return;
      }
      showBanner(feedback, 'error', 'Failed to load donors', err.message);
    }
  }

  filterForm.addEventListener('submit', (e) => {
    e.preventDefault();
    loadDonors();
  });
  filterForm.bloodGroup.addEventListener('change', loadDonors);
  document.querySelector('#admin-donors-reset')?.addEventListener('click', () => {
    filterForm.reset();
    loadDonors();
  });

  await loadDonors();
}

/* ==================== BLOOD, CONTACT REQUESTS & MESSAGES PAGE ==================== */
async function initRequestsAdminPage() {
  const bloodBody = document.querySelector('#admin-blood-requests-body');
  const contactBody = document.querySelector('#admin-contact-requests-body');
  const messagesBody = document.querySelector('#admin-contact-messages-body');
  const bloodPanel = document.querySelector('#panel-blood-requests');
  const contactPanel = document.querySelector('#panel-contact-requests');
  const messagesPanel = document.querySelector('#panel-contact-messages');
  const filterForm = document.querySelector('#admin-requests-filter');
  const feedback = document.querySelector('#admin-requests-feedback');
  const modeBanner = document.querySelector('#backend-mode-banner');

  if (!bloodBody || !contactBody) return;

  const session = await requireAdminSession();
  if (!session) return;
  showBackendModeNote(modeBanner, session.backendMode);

  // Tab switching
  const tabButtons = document.querySelectorAll('[data-request-tab]');
  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-request-tab');
      tabButtons.forEach((b) => b.classList.toggle('active', b === btn));
      bloodPanel.classList.toggle('hidden', target !== 'blood');
      contactPanel.classList.toggle('hidden', target !== 'contact');
      if (messagesPanel) messagesPanel.classList.toggle('hidden', target !== 'messages');
    });
  });

  async function loadBloodRequests() {
    clearNode(bloodBody);
    bloodBody.appendChild(el('tr', {}, [el('td', { colspan: '9', className: 'text-muted', text: 'Loading blood requests...' })]));

    const query = new URLSearchParams({ action: 'requests' });
    if (filterForm?.search.value.trim()) query.set('search', filterForm.search.value.trim());
    if (filterForm?.emergencyLevel.value) query.set('emergencyLevel', filterForm.emergencyLevel.value);
    if (filterForm?.status.value) query.set('status', filterForm.status.value);

    try {
      const res = await apiRequest(`/api/admin?${query.toString()}`);
      const requests = res.requests || [];
      clearNode(bloodBody);

      if (requests.length === 0) {
        bloodBody.appendChild(
          el('tr', {}, [el('td', { colspan: '9', className: 'text-muted', text: 'No matching blood requests.' })])
        );
        return;
      }

      requests.forEach((req) => {
        const statusSelect = el('select', {
          className: 'table-select',
          'aria-label': `Update status for ${req.recordId}`,
          onChange: async (e) => {
            const nextStatus = e.target.value;
            try {
              await apiRequest('/api/admin', {
                method: 'POST',
                body: { action: 'updateRequestStatus', recordId: req.recordId, status: nextStatus }
              });
              showBanner(feedback, 'success', 'Status updated', `${req.recordId} is now ${nextStatus}.`);
              loadBloodRequests();
            } catch (err) {
              showBanner(feedback, 'error', 'Update failed', err.message);
            }
          }
        }, REQUEST_STATUSES.map((opt) =>
          el('option', { value: opt, text: opt, selected: opt === req.requestStatus })
        ));

        bloodBody.appendChild(
          el('tr', {}, [
            el('td', { className: 'num', text: req.recordId }),
            el('td', { text: req.patientName }),
            el('td', { text: `${req.requesterName} (${req.requesterMobile})` }),
            el('td', { style: 'font-weight:700;color:#DC2626;', text: `${req.bloodGroup} · ${req.requiredUnits}u` }),
            el('td', { text: `${req.hospitalName}, ${req.city}` }),
            el('td', { className: 'num', text: formatShortDate(req.requiredDate) }),
            el('td', {}, [el('span', { className: `urgency-text urgency-${String(req.emergencyLevel || 'normal').toLowerCase()}`, text: req.emergencyLevel })]),
            el('td', {}, [el('span', { className: statusClass(req.requestStatus), text: req.requestStatus })]),
            el('td', {}, [statusSelect])
          ])
        );
      });
    } catch (err) {
      showBanner(feedback, 'error', 'Load failed', err.message);
    }
  }

  async function loadContactRequests() {
    clearNode(contactBody);
    contactBody.appendChild(el('tr', {}, [el('td', { colspan: '7', className: 'text-muted', text: 'Loading contact requests...' })]));

    try {
      const res = await apiRequest('/api/admin?action=contacts');
      const contacts = res.contactRequests || [];
      clearNode(contactBody);

      if (contacts.length === 0) {
        contactBody.appendChild(
          el('tr', {}, [el('td', { colspan: '7', className: 'text-muted', text: 'No donor contact requests submitted yet.' })])
        );
        return;
      }

      contacts.forEach((item) => {
        const statusSelect = el('select', {
          className: 'table-select',
          'aria-label': `Update contact request ${item.recordId}`,
          onChange: async (e) => {
            const nextStatus = e.target.value;
            try {
              await apiRequest('/api/admin', {
                method: 'POST',
                body: { action: 'updateContactRequestStatus', recordId: item.recordId, status: nextStatus }
              });
              showBanner(feedback, 'success', 'Contact request updated', `${item.recordId} is now ${nextStatus}.`);
              loadContactRequests();
            } catch (err) {
              showBanner(feedback, 'error', 'Update failed', err.message);
            }
          }
        }, CONTACT_STATUSES.map((opt) =>
          el('option', { value: opt, text: opt, selected: opt === item.contactRequestStatus })
        ));

        contactBody.appendChild(
          el('tr', {}, [
            el('td', { className: 'num', text: item.recordId }),
            el('td', { className: 'num', text: `${item.donorId} (${item.bloodGroup})` }),
            el('td', { text: `${item.requesterName} (${item.requesterMobile})` }),
            el('td', { text: `${item.hospitalName}, ${item.city}` }),
            el('td', {}, [el('span', { className: `urgency-text urgency-${String(item.emergencyLevel || 'normal').toLowerCase()}`, text: item.emergencyLevel })]),
            el('td', {}, [el('span', { className: statusClass(item.contactRequestStatus), text: item.contactRequestStatus })]),
            el('td', {}, [statusSelect])
          ])
        );
      });
    } catch (err) {
      showBanner(feedback, 'error', 'Load failed', err.message);
    }
  }

  async function loadContactMessages() {
    if (!messagesBody) return;
    clearNode(messagesBody);
    messagesBody.appendChild(el('tr', {}, [el('td', { colspan: '7', className: 'text-muted', text: 'Loading contact messages...' })]));

    try {
      const res = await apiRequest('/api/admin?action=messages');
      const messages = res.messages || [];
      clearNode(messagesBody);

      if (messages.length === 0) {
        messagesBody.appendChild(
          el('tr', {}, [el('td', { colspan: '7', className: 'text-muted', text: 'No contact messages received yet.' })])
        );
        return;
      }

      messages.forEach((msg) => {
        const statusSelect = el('select', {
          className: 'table-select',
          'aria-label': `Update message ${msg.recordId}`,
          onChange: async (e) => {
            const nextStatus = e.target.value;
            try {
              await apiRequest('/api/admin', {
                method: 'POST',
                body: { action: 'updateContactMessageStatus', recordId: msg.recordId, status: nextStatus }
              });
              showBanner(feedback, 'success', 'Message updated', `${msg.recordId} is now ${nextStatus}.`);
              loadContactMessages();
            } catch (err) {
              showBanner(feedback, 'error', 'Update failed', err.message);
            }
          }
        }, MESSAGE_STATUSES.map((opt) =>
          el('option', { value: opt, text: opt, selected: opt === msg.status })
        ));

        messagesBody.appendChild(
          el('tr', {}, [
            el('td', { className: 'num', text: msg.recordId }),
            el('td', { text: msg.fullName }),
            el('td', { text: msg.email }),
            el('td', { text: msg.topic }),
            el('td', { text: msg.message }),
            el('td', {}, [el('span', { className: statusClass(msg.status), text: msg.status })]),
            el('td', {}, [statusSelect])
          ])
        );
      });
    } catch (err) {
      showBanner(feedback, 'error', 'Load failed', err.message);
    }
  }

  filterForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    loadBloodRequests();
  });
  filterForm?.emergencyLevel.addEventListener('change', loadBloodRequests);
  filterForm?.status.addEventListener('change', loadBloodRequests);
  document.querySelector('#admin-requests-reset')?.addEventListener('click', () => {
    filterForm?.reset();
    loadBloodRequests();
  });

  await Promise.all([loadBloodRequests(), loadContactRequests(), loadContactMessages()]);
}

document.addEventListener('DOMContentLoaded', () => {
  initAdminChrome();
  initLoginPage();
  initDashboardPage();
  initDonorsAdminPage();
  initRequestsAdminPage();
});
