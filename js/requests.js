import {
  apiRequest,
  showBanner,
  hideBanner,
  isValidIndianMobileClient,
  normalizeIndianMobileClient
} from './api.js';

function initBloodRequestForm() {
  const form = document.querySelector('#blood-request-form');
  const feedback = document.querySelector('#request-feedback');
  if (!form || !feedback) return;

  const dateInput = form.requiredDate;
  if (dateInput) {
    const today = new Date().toISOString().slice(0, 10);
    dateInput.min = today;
    if (!dateInput.value) dateInput.value = today;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    hideBanner(feedback);

    const payload = {
      patientName: form.patientName.value.trim(),
      requesterName: form.requesterName.value.trim(),
      requesterMobile: normalizeIndianMobileClient(form.requesterMobile.value),
      bloodGroup: form.bloodGroup.value,
      requiredUnits: Number(form.requiredUnits.value),
      hospitalName: form.hospitalName.value.trim(),
      hospitalCity: form.hospitalCity.value.trim(),
      hospitalArea: form.hospitalArea.value.trim(),
      requiredDate: form.requiredDate.value,
      emergencyLevel: form.emergencyLevel.value,
      additionalInfo: form.additionalInfo.value.trim(),
      consent: form.consent.checked
    };

    if (payload.patientName.length < 2) {
      return showBanner(feedback, 'error', 'Patient name required', 'Please enter the patient name.');
    }
    if (payload.requesterName.length < 2) {
      return showBanner(feedback, 'error', 'Requester name required', 'Please enter the requester name.');
    }
    if (!isValidIndianMobileClient(payload.requesterMobile)) {
      return showBanner(feedback, 'error', 'Invalid mobile number', 'Please enter a valid 10-digit Indian mobile number.');
    }
    if (!payload.bloodGroup) {
      return showBanner(feedback, 'error', 'Blood group required', 'Please select the required blood group.');
    }
    if (!Number.isInteger(payload.requiredUnits) || payload.requiredUnits < 1 || payload.requiredUnits > 20) {
      return showBanner(feedback, 'error', 'Invalid unit count', 'Required units must be a whole number between 1 and 20.');
    }
    if (payload.hospitalName.length < 2 || !payload.hospitalCity || !payload.hospitalArea) {
      return showBanner(feedback, 'error', 'Hospital details required', 'Please enter hospital name, city, and area.');
    }
    if (!payload.requiredDate) {
      return showBanner(feedback, 'error', 'Required date missing', 'Please select the date blood is needed.');
    }
    if (!payload.consent) {
      return showBanner(feedback, 'error', 'Consent required', 'Please confirm consent before submitting this blood request.');
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting Request...';

    try {
      const res = await apiRequest('/api/requests', {
        method: 'POST',
        body: payload
      });

      showBanner(
        feedback,
        'success',
        'Blood request submitted',
        'Patient name and requester phone number remain private and are accessible only to authorized coordinators. Please also keep searching matching donors directly while coordinating with the hospital blood bank.',
        `Your Request ID: ${res.requestId}`
      );
      form.reset();
      if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);
      feedback.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) {
      showBanner(feedback, 'error', 'Submission failed', err.message || 'Unable to submit blood request right now.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit Blood Request';
    }
  });
}

document.addEventListener('DOMContentLoaded', initBloodRequestForm);
