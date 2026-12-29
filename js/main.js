import { apiRequest, el, clearNode, formatShortDate, INDIAN_STATES } from './api.js';
import { animateNumber } from './theme.js';

function initMobileMenu() {
  const toggleBtn = document.querySelector('[data-mobile-toggle]');
  const mobileNav = document.querySelector('[data-mobile-nav]');
  if (!toggleBtn || !mobileNav) return;

  toggleBtn.addEventListener('click', () => {
    const isOpen = mobileNav.classList.toggle('open');
    toggleBtn.setAttribute('aria-expanded', String(isOpen));
  });
}

function setActiveNav() {
  const currentPath = window.location.pathname.replace(/\/$/, '') || '/index.html';
  document.querySelectorAll('.nav-links a, .mobile-nav a').forEach((link) => {
    const href = link.getAttribute('href') || '';
    const normalized = href.startsWith('/') ? href : `/${href}`;
    if (
      normalized === currentPath ||
      (currentPath === '/' && normalized === '/index.html')
    ) {
      link.classList.add('active');
      link.setAttribute('aria-current', 'page');
    }
  });
}

function initFooterYear() {
  document.querySelectorAll('[data-year]').forEach((node) => {
    node.textContent = String(new Date().getFullYear());
  });
}

export function populateStateSelect(selectEl) {
  if (!selectEl) return;
  const current = selectEl.value;
  const hasPlaceholder = selectEl.querySelector('option[value=""]');
  clearNode(selectEl);
  if (hasPlaceholder) {
    selectEl.appendChild(el('option', { value: '', text: hasPlaceholder.textContent || 'All States' }));
  }
  INDIAN_STATES.forEach((state) => {
    selectEl.appendChild(el('option', { value: state, text: state, selected: state === current }));
  });
}

async function initHomepageData() {
  const statsContainer = document.querySelector('[data-home-stats]');
  const requestsContainer = document.querySelector('[data-home-requests]');
  const groupCountsNodes = document.querySelectorAll('[data-group-count]');

  if (!statsContainer && !requestsContainer && groupCountsNodes.length === 0) return;

  try {
    const [statsRes, reqRes] = await Promise.all([
      apiRequest('/api/donors?action=stats'),
      apiRequest('/api/requests')
    ]);

    const stats = statsRes.stats || {};
    const map = {
      totalDonors: stats.totalDonors ?? 0,
      availableDonors: stats.availableDonors ?? 0,
      pendingRequests: stats.pendingRequests ?? 0,
      fulfilledRequests: stats.fulfilledRequests ?? 0
    };

    document.querySelectorAll('[data-stat]').forEach((node) => {
      const key = node.getAttribute('data-stat');
      if (key in map) {
        animateNumber(node, map[key]);
      }
    });

    const byGroup = stats.byBloodGroup || {};
    groupCountsNodes.forEach((node) => {
      const bg = node.getAttribute('data-group-count');
      const count = byGroup[bg] ?? 0;
      node.textContent = `${count} ${count === 1 ? 'donor' : 'donors'}`;
    });

    if (requestsContainer) {
      clearNode(requestsContainer);
      const requests = reqRes.requests || [];
      if (requests.length === 0) {
        requestsContainer.className = '';
        requestsContainer.appendChild(
          el('div', { className: 'empty-state' }, [
            el('h3', { text: 'No active blood requests right now' }),
            el('p', { text: 'Urgent anonymized requests will appear here as soon as families or hospitals submit them through the request form.' }),
            el('a', { href: 'blood-request.html', className: 'btn btn-primary btn-sm', text: 'Submit Blood Request' })
          ])
        );
      } else {
        requestsContainer.className = 'requests-list';
        requests.forEach((req) => {
          const urgencyClass = `urgency-text urgency-${String(req.emergencyLevel || 'normal').toLowerCase()}`;
          requestsContainer.appendChild(
            el('article', { className: 'request-card' }, [
              el('div', { className: 'request-top' }, [
                el('span', { className: 'request-group', text: req.bloodGroup || '—' }),
                el('span', { className: urgencyClass, text: req.emergencyLevel || 'Normal' })
              ]),
              el('div', { className: 'meta-line' }, [
                el('span', { text: req.city || 'Location pending' }),
                el('span', { className: 'sep', text: '·' }),
                el('span', { text: `${req.requiredUnits || 1} ${Number(req.requiredUnits) === 1 ? 'unit' : 'units'} needed` })
              ]),
              el('div', { className: 'meta-line' }, [
                el('span', { text: `Required by ${formatShortDate(req.requiredDate)}` }),
                el('span', { className: 'sep', text: '·' }),
                el('span', { className: 'mono', text: req.requestId })
              ]),
              el('div', { className: 'mt-16' }, [
                el('a', {
                  href: `find-donors.html?bloodGroup=${encodeURIComponent(req.bloodGroup || '')}&city=${encodeURIComponent(req.city || '')}`,
                  className: 'btn btn-secondary btn-sm',
                  text: 'Find Matching Donors'
                })
              ])
            ])
          );
        });
      }
    }
  } catch {
    // Show honest zero state / quiet note without fabricated metrics.
    if (requestsContainer) {
      clearNode(requestsContainer);
      requestsContainer.className = '';
      requestsContainer.appendChild(
        el('div', { className: 'empty-state' }, [
          el('h3', { text: 'Unable to load latest requests' }),
          el('p', { text: 'Please try refreshing shortly or use the emergency blood request form directly.' }),
          el('a', { href: 'blood-request.html', className: 'btn btn-primary btn-sm', text: 'Submit Blood Request' })
        ])
      );
    }
  }
}

function initContactForm() {
  const form = document.querySelector('#contact-inquiry-form');
  const feedback = document.querySelector('#contact-form-feedback');
  if (!form || !feedback) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullName = form.fullName.value.trim();
    const email = form.email.value.trim().toLowerCase();
    const topic = form.topic ? form.topic.value : 'General Inquiry';
    const message = form.message.value.trim();

    clearNode(feedback);
    if (fullName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || message.length < 10) {
      feedback.className = 'alert alert-error';
      feedback.textContent = 'Please provide your name, a valid email address, and a message of at least 10 characters.';
      feedback.classList.remove('hidden');
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending...';

    try {
      const res = await apiRequest('/api/contact', {
        method: 'POST',
        body: { type: 'message', fullName, email, topic, message }
      });

      feedback.className = 'alert alert-success';
      feedback.appendChild(el('strong', { text: 'Message sent successfully' }));
      feedback.appendChild(el('span', { text: 'Your inquiry has been saved for our coordinators to review.' }));
      if (res.messageId) {
        feedback.appendChild(el('div', { className: 'id-highlight mt-16', text: `Reference ID: ${res.messageId}` }));
      }
      feedback.classList.remove('hidden');
      form.reset();
    } catch (err) {
      feedback.className = 'alert alert-error';
      feedback.appendChild(el('strong', { text: 'Could not send message' }));
      feedback.appendChild(el('span', { text: err.message || 'Please try again shortly.' }));
      feedback.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send Message';
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initMobileMenu();
  setActiveNav();
  initFooterYear();
  initHomepageData();
  initContactForm();
});
