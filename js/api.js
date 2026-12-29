/**
 * LIFESAVER — Shared API Client & Safe DOM Utilities
 * Always uses CSRF custom header and avoids innerHTML with untrusted data.
 */

export async function apiRequest(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = {
    Accept: 'application/json',
    ...(options.headers || {})
  };

  if (method !== 'GET' && method !== 'HEAD') {
    headers['Content-Type'] = 'application/json';
    headers['X-Requested-With'] = 'LIFESAVER';
  }

  const response = await fetch(url, {
    method,
    headers,
    credentials: 'same-origin',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = { ok: false, error: 'Unexpected server response.' };
  }

  if (!response.ok) {
    const err = new Error(data?.error || `Request failed with status ${response.status}.`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

/**
 * Safe DOM element builder — always sets text via textContent to prevent XSS.
 */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === 'className') {
      node.className = value;
    } else if (key === 'text') {
      node.textContent = String(value);
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'dataset' && typeof value === 'object') {
      for (const [dk, dv] of Object.entries(value)) {
        node.dataset[dk] = String(dv);
      }
    } else if (key === 'value') {
      node.value = String(value);
    } else if (key === 'selected' && value === true) {
      node.selected = true;
    } else if (key === 'disabled' && value === true) {
      node.disabled = true;
    } else {
      node.setAttribute(key, String(value));
    }
  }

  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child == null || child === false) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      node.appendChild(document.createTextNode(String(child)));
    } else if (child instanceof Node) {
      node.appendChild(child);
    }
  }
  return node;
}

export function clearNode(node) {
  while (node && node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function showBanner(container, type, title, message, codeText) {
  if (!container) return;
  clearNode(container);
  container.className = `alert alert-${type}`;
  if (title) {
    container.appendChild(el('strong', { text: title }));
  }
  if (message) {
    container.appendChild(el('span', { text: message }));
  }
  if (codeText) {
    container.appendChild(el('div', { className: 'id-highlight mt-16', text: codeText }));
  }
  container.classList.remove('hidden');
}

export function hideBanner(container) {
  if (!container) return;
  clearNode(container);
  container.classList.add('hidden');
}

export function normalizeIndianMobileClient(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

export function isValidIndianMobileClient(value) {
  return /^[6-9]\d{9}$/.test(normalizeIndianMobileClient(value));
}

export function formatShortDate(isoOrDate) {
  if (!isoOrDate) return '—';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return String(isoOrDate);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function statusClass(statusText) {
  const slug = String(statusText || '').toLowerCase().replace(/\s+/g, '-');
  return `status-text status-${slug}`;
}

export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Delhi (NCT)', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand',
  'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim',
  'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'
];
