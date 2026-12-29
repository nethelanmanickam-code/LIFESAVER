import {
  apiRequest,
  showBanner,
  hideBanner,
  isValidIndianMobileClient,
  normalizeIndianMobileClient
} from './api.js';
import { populateStateSelect } from './main.js';

function initRegistrationForm() {
  const form = document.querySelector('#donor-registration-form');
  const feedback = document.querySelector('#registration-feedback');
  const stateSelect = document.querySelector('#donor-state');

  if (!form || !feedback) return;

  populateStateSelect(stateSelect);

  const lastDonationInput = document.querySelector('#last-donation-date');
  if (lastDonationInput) {
    lastDonationInput.max = new Date().toISOString().slice(0, 10);
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideBanner(feedback);

    const payload = {
      fullName: form.fullName.value.trim(),
      mobile: normalizeIndianMobileClient(form.mobile.value),
      email: form.email.value.trim().toLowerCase(),
      bloodGroup: form.bloodGroup.value,
      state: form.state.value,
      district: form.district.value.trim(),
      city: form.city.value.trim(),
      area: form.area.value.trim(),
      gender: form.gender.value,
      age: Number(form.age.value),
      lastDonationDate: form.lastDonationDate.value,
      availability: form.availability.value,
      consent: form.consent.checked
    };

    if (payload.fullName.length < 2) {
      return showBanner(feedback, 'error', 'Full name required', 'Please enter your full legal name.');
    }
    if (!isValidIndianMobileClient(payload.mobile)) {
      return showBanner(feedback, 'error', 'Invalid mobile number', 'Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.');
    }
    if (payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(payload.email)) {
      return showBanner(feedback, 'error', 'Invalid email address', 'Please enter a valid email address or leave this field blank.');
    }
    if (!payload.bloodGroup) {
      return showBanner(feedback, 'error', 'Blood group required', 'Please select your blood group.');
    }
    if (!payload.state || !payload.district || !payload.city || !payload.area) {
      return showBanner(feedback, 'error', 'Location details required', 'Please complete state, district, city, and area.');
    }
    if (!Number.isInteger(payload.age) || payload.age < 18 || payload.age > 65) {
      return showBanner(feedback, 'error', 'Age requirement not met', 'Registered donors must be between 18 and 65 years of age. Final medical eligibility is determined by the blood bank physician.');
    }
    if (!payload.consent) {
      return showBanner(feedback, 'error', 'Consent required', 'You must give explicit consent before LIFESAVER can store your registration details.');
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving Registration...';

    try {
      const res = await apiRequest('/api/donors', {
        method: 'POST',
        body: payload
      });

      showBanner(
        feedback,
        'success',
        'Thank you for registering as a blood donor',
        'Your record has been saved securely. Your mobile number, email, and exact area will never appear publicly. Final medical eligibility is always verified by qualified hospital blood bank staff.',
        `Your Donor ID: ${res.donorId}`
      );
      form.reset();
      feedback.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) {
      showBanner(feedback, 'error', 'Registration could not be completed', err.message || 'Please check your information and try again.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Register as Donor';
    }
  });
}

document.addEventListener('DOMContentLoaded', initRegistrationForm);
