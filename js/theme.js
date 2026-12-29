/* ==========================================================================
   LIFESAVER — Blood Drop Lamp Theme Switcher & Locomotion Choreography
   Pure ES6+ · Zero Dependencies · Safe DOM Creation · Reduced-Motion Ready
   ========================================================================== */

const THEME_STORAGE_KEY = 'lifesaver-theme';
const SVG_NS = 'http://www.w3.org/2000/svg';

function prefersReducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getPreferredTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Storage unavailable in restricted privacy contexts
  }
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function applyTheme(theme) {
  const resolved = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', resolved);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, resolved);
  } catch {
    // Ignore storage quota / privacy mode errors
  }

  document.querySelectorAll('.blood-lamp-btn').forEach((btn) => {
    const isDark = resolved === 'dark';
    const nextLabel = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    btn.setAttribute('aria-pressed', String(isDark));
    btn.setAttribute('aria-label', nextLabel);
    btn.setAttribute('title', nextLabel);
    const tip = btn.querySelector('.blood-lamp-tooltip');
    if (tip) tip.textContent = isDark ? 'Light mode' : 'Dark mode';
  });
}

function svgEl(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
  children.forEach((child) => node.appendChild(child));
  return node;
}

function buildBloodLampSvg(uid) {
  const gradId = `blood-lamp-grad-${uid}`;
  const haloId = `blood-lamp-halo-${uid}`;

  const defs = svgEl('defs', {}, [
    svgEl('linearGradient', { id: gradId, x1: '50%', y1: '0%', x2: '50%', y2: '100%' }, [
      svgEl('stop', { offset: '0%', 'stop-color': 'var(--lamp-glass-top)' }),
      svgEl('stop', { offset: '55%', 'stop-color': 'var(--lamp-glass-mid)' }),
      svgEl('stop', { offset: '100%', 'stop-color': 'var(--lamp-glass-bottom)' })
    ]),
    svgEl('radialGradient', { id: haloId, cx: '50%', cy: '50%', r: '50%' }, [
      svgEl('stop', { offset: '0%', 'stop-color': 'rgba(255, 110, 110, 0.7)' }),
      svgEl('stop', { offset: '60%', 'stop-color': 'rgba(239, 68, 68, 0.22)' }),
      svgEl('stop', { offset: '100%', 'stop-color': 'rgba(239, 68, 68, 0)' })
    ])
  ]);

  // Ambient inner lamp halo (illuminates softly when dark mode is active)
  const halo = svgEl('circle', {
    class: 'blood-lamp-halo',
    cx: 15,
    cy: 22,
    r: 12,
    fill: `url(#${haloId})`
  });

  // Braided vertical hanging cord from header ceiling
  const cord = svgEl('line', {
    class: 'blood-lamp-cord',
    x1: 15,
    y1: -3,
    x2: 15,
    y2: 8,
    'stroke-width': 1.6,
    'stroke-linecap': 'round'
  });

  // Pull chain + tiny crimson blood bead beside the shade
  const pullChain = svgEl('line', {
    class: 'blood-lamp-cord',
    x1: 21.5,
    y1: 11.5,
    x2: 21.5,
    y2: 19,
    'stroke-width': 0.9,
    'stroke-dasharray': '1.2 1.2'
  });
  const pullBead = svgEl('circle', {
    class: 'blood-lamp-bead',
    cx: 21.5,
    cy: 20.5,
    r: 1.7
  });

  // Sculpted lamp socket cap
  const cap = svgEl('path', {
    class: 'blood-lamp-cap',
    d: 'M11.5 8.5C11.5 7.4 13.05 6.8 15 6.8C16.95 6.8 18.5 7.4 18.5 8.5L19 11.2H11L11.5 8.5Z'
  });
  const capRidge = svgEl('line', {
    class: 'blood-lamp-cap-ridge',
    x1: 11.6,
    y1: 10.6,
    x2: 18.4,
    y2: 10.6,
    'stroke-width': 0.85,
    'stroke-linecap': 'round'
  });

  // Curved glass blood-drop lantern body
  const drop = svgEl('path', {
    class: 'blood-lamp-drop',
    d: 'M15 11.4C15 11.4 7.6 19.1 7.6 24.4C7.6 28.6 10.9 31.8 15 31.8C19.1 31.8 22.4 28.6 22.4 24.4C22.4 19.1 15 11.4 15 11.4Z',
    fill: `url(#${gradId})`
  });

  // Glossy left specular highlight
  const specular = svgEl('path', {
    d: 'M11.4 20.8C10.5 22.4 10.2 24.1 10.7 25.8',
    stroke: 'rgba(255, 255, 255, 0.65)',
    'stroke-width': 1.25,
    'stroke-linecap': 'round',
    fill: 'none'
  });

  // Inner luminous lifeline/medical filament inside the blood drop
  const filament = svgEl('path', {
    class: 'blood-lamp-filament',
    d: 'M15 20.2V27.4M11.4 23.8H18.6',
    'stroke-width': 1.9,
    'stroke-linecap': 'round',
    fill: 'none'
  });

  return svgEl('svg', {
    class: 'blood-lamp-svg',
    viewBox: '0 0 30 34',
    fill: 'none',
    'aria-hidden': 'true'
  }, [defs, halo, cord, pullChain, pullBead, drop, cap, capRidge, specular, filament]);
}

function fireLampWave(originBtn, nextTheme) {
  if (prefersReducedMotion()) return;
  const rect = originBtn.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;

  const wave = document.createElement('div');
  wave.className = 'theme-wave';
  wave.style.left = `${x}px`;
  wave.style.top = `${y}px`;
  wave.style.background = nextTheme === 'dark'
    ? 'radial-gradient(circle, rgba(239, 68, 68, 0.35) 0%, rgba(11, 15, 23, 0.55) 55%, transparent 72%)'
    : 'radial-gradient(circle, rgba(254, 226, 226, 0.6) 0%, rgba(255, 255, 255, 0.55) 55%, transparent 72%)';

  document.body.appendChild(wave);
  // Trigger reflow so animation starts reliably
  void wave.offsetWidth;
  wave.classList.add('is-animating');
  window.setTimeout(() => wave.remove(), 620);
}

function initBloodLampButtons() {
  const buttons = document.querySelectorAll('[data-theme-toggle]');
  let uidCounter = 1;

  buttons.forEach((btn) => {
    if (btn.dataset.lampMounted === 'true') return;
    btn.dataset.lampMounted = 'true';
    btn.classList.add('blood-lamp-btn');
    btn.textContent = '';

    const svg = buildBloodLampSvg(uidCounter++);
    const tooltip = document.createElement('span');
    tooltip.className = 'blood-lamp-tooltip';
    tooltip.setAttribute('aria-hidden', 'true');
    btn.appendChild(svg);
    btn.appendChild(tooltip);

    btn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      const next = current === 'dark' ? 'light' : 'dark';

      btn.classList.remove('is-pulling');
      void btn.offsetWidth;
      btn.classList.add('is-pulling');
      window.setTimeout(() => btn.classList.remove('is-pulling'), 560);

      fireLampWave(btn, next);
      applyTheme(next);
    });
  });

  applyTheme(getPreferredTheme());
}

/* ==================== Scroll Progress Lifeline & Header Depth ==================== */
function initScrollChrome() {
  const header = document.querySelector('.site-header');
  if (header && !header.querySelector('.scroll-progress')) {
    const bar = document.createElement('div');
    bar.className = 'scroll-progress';
    bar.setAttribute('aria-hidden', 'true');
    header.appendChild(bar);
  }

  let ticking = false;
  const parallaxImgs = Array.from(document.querySelectorAll('.hero-media img, .media-frame img'));
  const allowParallax = !prefersReducedMotion() && window.matchMedia('(min-width: 768px)').matches;

  function updateScrollEffects() {
    ticking = false;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const progress = Math.min(1, Math.max(0, scrollY / maxScroll));

    document.documentElement.style.setProperty('--scroll-progress', progress.toFixed(4));
    if (header) {
      header.classList.toggle('is-scrolled', scrollY > 8);
    }

    if (allowParallax) {
      const vh = window.innerHeight;
      parallaxImgs.forEach((img) => {
        const frame = img.parentElement;
        if (!frame) return;
        const rect = frame.getBoundingClientRect();
        if (rect.bottom < -80 || rect.top > vh + 80) return;
        const centerOffset = (rect.top + rect.height / 2 - vh / 2) / vh;
        const shift = Math.max(-14, Math.min(14, centerOffset * 20));
        img.style.setProperty('--parallax-y', `${shift.toFixed(1)}px`);
      });
    }
  }

  function onScroll() {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(updateScrollEffects);
    }
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  updateScrollEffects();
}

/* ==================== Staggered Scroll Reveals ==================== */
function initScrollReveals() {
  const selectors = [
    '.section-header',
    '.kpi-item',
    '.blood-card',
    '.step-card',
    '.request-card',
    '.donor-card',
    '.value-card',
    '.fact-list li',
    '.emergency-band',
    '.info-item',
    '.aside-panel',
    '.form-panel',
    '.admin-kpi-card'
  ].join(', ');

  const reduced = prefersReducedMotion();
  const hasIO = 'IntersectionObserver' in window;

  const observer = hasIO && !reduced
    ? new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              observer.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.08, rootMargin: '0px 0px -32px 0px' }
      )
    : null;

  function registerElements(root = document) {
    const nodes = root.querySelectorAll(selectors);
    const parentCounts = new Map();

    nodes.forEach((node) => {
      if (node.dataset.revealReady === 'true') return;
      node.dataset.revealReady = 'true';

      const parent = node.parentElement;
      const idx = parentCounts.get(parent) || 0;
      parentCounts.set(parent, idx + 1);

      if (!observer) {
        node.classList.add('is-visible');
        return;
      }

      const rect = node.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.96) {
        node.classList.add('reveal-item', 'is-visible');
      } else {
        node.classList.add('reveal-item');
        node.style.setProperty('--reveal-delay', `${Math.min(idx * 55, 280)}ms`);
        observer.observe(node);
      }
    });
  }

  registerElements(document);

  // Observe dynamically loaded donor / request cards
  const mutationObserver = new MutationObserver((mutations) => {
    mutations.forEach((m) => {
      m.addedNodes.forEach((n) => {
        if (n.nodeType !== 1) return;
        if (n.matches && n.matches(selectors)) {
          n.classList.add('reveal-item');
          if (observer) observer.observe(n);
          else n.classList.add('is-visible');
        }
        if (n.querySelectorAll) registerElements(n);
      });
    });
  });

  mutationObserver.observe(document.body, { childList: true, subtree: true });
}

/* ==================== Pointer Spotlight & Button Ripples ==================== */
function initMicroInteractions() {
  const canHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (canHover) {
    const spotSelector = '.blood-card, .request-card, .donor-card, .admin-kpi-card';
    document.querySelectorAll(spotSelector).forEach((el) => el.classList.add('spotlight-card'));

    document.addEventListener('pointermove', (e) => {
      const card = e.target.closest && e.target.closest(spotSelector);
      if (!card) return;
      if (!card.classList.contains('spotlight-card')) card.classList.add('spotlight-card');
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
      card.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
    }, { passive: true });
  }

  // Tactile ripple feedback on buttons
  if (!prefersReducedMotion()) {
    document.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest && e.target.closest('.btn');
      if (!btn || btn.disabled) return;
      const rect = btn.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 0.7;
      const ripple = document.createElement('span');
      ripple.className = 'btn-ripple';
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
      btn.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 540);
    }, { passive: true });
  }
}

/* ==================== Animated KPI Count-Up (Live Backend Values Only) ==================== */
export function animateNumber(node, targetValue, duration = 620) {
  if (!node) return;
  const end = Number(targetValue) || 0;
  if (prefersReducedMotion() || end === 0) {
    node.textContent = end.toLocaleString('en-IN');
    return;
  }

  const startTime = performance.now();
  const start = 0;

  function step(now) {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const value = Math.round(start + (end - start) * eased);
    node.textContent = value.toLocaleString('en-IN');
    if (progress < 1) {
      window.requestAnimationFrame(step);
    } else {
      node.textContent = end.toLocaleString('en-IN');
    }
  }

  window.requestAnimationFrame(step);
}

/* ==================== Mobile Drawer Backdrop Enhancement ==================== */
export function enhanceMobileDrawer() {
  const toggleBtn = document.querySelector('[data-mobile-toggle]');
  const mobileNav = document.querySelector('[data-mobile-nav]');
  if (!toggleBtn || !mobileNav) return;

  let backdrop = document.querySelector('.mobile-nav-backdrop');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.className = 'mobile-nav-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    document.body.appendChild(backdrop);
  }

  function closeDrawer() {
    mobileNav.classList.remove('open');
    backdrop.classList.remove('open');
    toggleBtn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
  }

  const observer = new MutationObserver(() => {
    const isOpen = mobileNav.classList.contains('open');
    backdrop.classList.toggle('open', isOpen);
    document.body.style.overflow = isOpen ? 'hidden' : '';
  });
  observer.observe(mobileNav, { attributes: true, attributeFilter: ['class'] });

  backdrop.addEventListener('click', closeDrawer);
  mobileNav.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', closeDrawer);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && mobileNav.classList.contains('open')) closeDrawer();
  });
}

/* ==================== Admin Sidebar Backdrop Enhancement ==================== */
export function enhanceAdminDrawer() {
  const sidebar = document.querySelector('[data-admin-sidebar]');
  if (!sidebar) return;

  let backdrop = document.querySelector('.admin-sidebar-backdrop');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.className = 'admin-sidebar-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    document.body.appendChild(backdrop);
  }

  const observer = new MutationObserver(() => {
    backdrop.classList.toggle('open', sidebar.classList.contains('open'));
  });
  observer.observe(sidebar, { attributes: true, attributeFilter: ['class'] });

  backdrop.addEventListener('click', () => sidebar.classList.remove('open'));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sidebar.classList.contains('open')) {
      sidebar.classList.remove('open');
    }
  });
}

function initThemeAndMotion() {
  initBloodLampButtons();
  initScrollChrome();
  initScrollReveals();
  initMicroInteractions();
  enhanceMobileDrawer();
  enhanceAdminDrawer();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initThemeAndMotion);
} else {
  initThemeAndMotion();
}
