import {
  apiRequest,
  el,
  clearNode,
  showBanner,
  hideBanner,
  isValidIndianMobileClient,
  normalizeIndianMobileClient
} from './api.js';
import { populateStateSelect } from './main.js';

let selectedDonor = null;

function initFindDonors() {
  const form = document.querySelector('#donor-search-form');
  const resultsEl = document.querySelector('#donor-results');
  const summaryEl = document.querySelector('#results-summary');
  const clearBtn = document.querySelector('#clear-filters-btn');
  const stateSelect = document.querySelector('#filter-state');
  const errorBanner = document.querySelector('#search-error-banner');

  const modal = document.querySelector('#contact-donor-modal');
  const modalCloseBtn = document.querySelector('#modal-close-btn');
  const modalCancelBtn = document.querySelector('#modal-cancel-btn');
  const modalSubtitle = document.querySelector('#modal-donor-subtitle');
  const contactForm = document.querySelector('#donor-contact-form');
  const contactFeedback = document.querySelector('#contact-modal-feedback');

  if (!form || !resultsEl) return;

  populateStateSelect(stateSelect);

  // Apply URL query parameters if arriving from homepage blood group or request cards
  const params = new URLSearchParams(window.location.search);
  if (params.get('bloodGroup')) form.bloodGroup.value = params.get('bloodGroup');
  if (params.get('state')) form.state.value = params.get('state');
  if (params.get('district')) form.district.value = params.get('district');
  if (params.get('city')) form.city.value = params.get('city');
  if (params.get('area')) form.area.value = params.get('area');

  function openModal(donor) {
    selectedDonor = donor;
    if (modalSubtitle) {
      modalSubtitle.textContent = `${donor.displayName} · Blood Group ${donor.bloodGroup} · ${donor.city}`;
    }
    hideBanner(contactFeedback);
    contactForm.reset();
    contactForm.city.value = donor.city || '';
    const today = new Date().toISOString().slice(0, 10);
    contactForm.requiredDate.value = today;
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
    contactForm.requesterName.focus();
  }

  function closeModal() {
    selectedDonor = null;
    modal.classList.remove('open');
    document.body.style.overflow = '';
  }

  modalCloseBtn?.addEventListener('click', closeModal);
  modalCancelBtn?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal?.classList.contains('open')) {
      closeModal();
    }
  });

  async function runSearch() {
    hideBanner(errorBanner);
    const query = new URLSearchParams();
    if (form.bloodGroup.value) query.set('bloodGroup', form.bloodGroup.value);
    if (form.state.value) query.set('state', form.state.value);
    if (form.district.value.trim()) query.set('district', form.district.value.trim());
    if (form.city.value.trim()) query.set('city', form.city.value.trim());
    if (form.area.value.trim()) query.set('area', form.area.value.trim());

    summaryEl.textContent = 'Searching available donors...';
    clearNode(resultsEl);

    try {
      const res = await apiRequest(`/api/donors?${query.toString()}`);
      const donors = res.donors || [];
      summaryEl.textContent = `${donors.length} matching available ${donors.length === 1 ? 'donor' : 'donors'}`;

      if (donors.length === 0) {
        resultsEl.className = '';
        resultsEl.appendChild(
          el('div', { className: 'empty-state' }, [
            el('h3', { text: 'No matching available donors found' }),
            el('p', {
              text: 'Try broadening your city, area, or district filters, or submit an urgent Blood Request so our coordinators can notify new donors as they register.'
            }),
            el('div', { className: 'form-actions', style: 'justify-content:center;' }, [
              el('button', {
                type: 'button',
                className: 'btn btn-secondary btn-sm',
                text: 'Clear All Filters',
                onClick: () => clearFilters()
              }),
              el('a', {
                href: 'blood-request.html',
                className: 'btn btn-primary btn-sm',
                text: 'Submit Blood Request'
              })
            ])
          ])
        );
        return;
      }

      resultsEl.className = 'donors-grid';
      donors.forEach((donor) => {
        resultsEl.appendChild(
          el('article', { className: 'donor-card' }, [
            el('div', {}, [
              el('div', { className: 'donor-card-top' }, [
                el('div', {}, [
                  el('h3', { className: 'donor-name', text: donor.displayName || 'Volunteer Donor' }),
                  el('div', { className: 'meta-line' }, [
                    el('span', { text: donor.city || '—' }),
                    el('span', { className: 'sep', text: '·' }),
                    el('span', { text: donor.district || '—' })
                  ])
                ]),
                el('span', { className: 'donor-group', text: donor.bloodGroup })
              ]),
              el('div', { className: 'meta-line mt-16' }, [
                el('span', { className: 'availability-text', text: donor.availability || 'Available' }),
                el('span', { className: 'sep', text: '·' }),
                el('span', { className: 'mono', text: donor.donorId })
              ])
            ]),
            el('div', {}, [
              el('button', {
                type: 'button',
                className: 'btn btn-primary btn-sm',
                style: 'width:100%;',
                text: 'Request Contact',
                onClick: () => openModal(donor)
              })
            ])
          ])
        );
      });
    } catch (err) {
      summaryEl.textContent = 'Search unavailable';
      showBanner(errorBanner, 'error', 'Could not search donors', err.message || 'Please try again shortly.');
    }
  }

  function clearFilters() {
    form.reset();
    runSearch();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch();
  });

  clearBtn?.addEventListener('click', clearFilters);

  // Trigger initial live search when bloodGroup/city changes
  form.bloodGroup.addEventListener('change', runSearch);
  stateSelect?.addEventListener('change', runSearch);

  contactForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideBanner(contactFeedback);
    if (!selectedDonor) return;

    const requesterName = contactForm.requesterName.value.trim();
    const requesterMobile = normalizeIndianMobileClient(contactForm.requesterMobile.value);
    const hospitalName = contactForm.hospitalName.value.trim();
    const city = contactForm.city.value.trim();
    const requiredDate = contactForm.requiredDate.value;
    const emergencyLevel = contactForm.emergencyLevel.value;
    const additionalInfo = contactForm.additionalInfo.value.trim();
    const consent = contactForm.consent.checked;

    if (requesterName.length < 2) {
      return showBanner(contactFeedback, 'error', 'Check requester name', 'Please enter your full name.');
    }
    if (!isValidIndianMobileClient(requesterMobile)) {
      return showBanner(contactFeedback, 'error', 'Invalid mobile number', 'Please enter a valid 10-digit Indian mobile number.');
    }
    if (hospitalName.length < 2) {
      return showBanner(contactFeedback, 'error', 'Hospital required', 'Please enter the hospital name where blood is needed.');
    }
    if (!consent) {
      return showBanner(contactFeedback, 'error', 'Consent required', 'Please confirm consent before submitting your contact request.');
    }

    const submitBtn = contactForm.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting...';

    try {
      const res = await apiRequest('/api/contact', {
        method: 'POST',
        body: {
          donorId: selectedDonor.donorId,
          requesterName,
          requesterMobile,
          hospitalName,
          city,
          requiredDate,
          emergencyLevel,
          additionalInfo,
          consent
        }
      });

      showBanner(
        contactFeedback,
        'success',
        'Contact request recorded',
        'For privacy, donor contact details are never disclosed automatically. Our coordinator will review this request and ask the donor if they are available to respond.',
        `Reference ID: ${res.contactRequestId}`
      );
      contactForm.reset();
    } catch (err) {
      showBanner(contactFeedback, 'error', 'Submission failed', err.message || 'Please check your details and try again.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send Contact Request';
    }
  });

  runSearch();
}

document.addEventListener('DOMContentLoaded', initFindDonors);
