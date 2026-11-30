/* ===== Escaping helpers ===== */
(function () {
  const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  window.escapeHtml = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => MAP[c]);
  window.safeUrl = function (v) {
    const s = String(v == null ? '' : v).trim();
    if (/^https?:\/\//i.test(s)) return s;
    if (/^\/(?!\/)/.test(s)) return s;
    return '';
  };
  window.cssUrl = function (v) {
    const s = window.safeUrl(v);
    if (!s) return 'none';
    return 'url("' + s.replace(/[\\"\n\r\f]/g, c => '\\' + c.charCodeAt(0).toString(16) + ' ') + '")';
  };
})();

/* ===== Shrink photos before upload (Vercel rejects bodies over ~4.5 MB) ===== */
window.prepareImageForUpload = async function (file, opts) {
  const maxDim = (opts && opts.maxDim) || 1600;
  const quality = (opts && opts.quality) || 0.82;
  if (!file || !file.type || !file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    if (bitmap.close) bitmap.close();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) return file;
    if (scale === 1 && file.type === 'image/jpeg' && blob.size >= file.size) return file;
    const base = (file.name || 'photo').replace(/\.[^.]+$/, '') || 'photo';
    return new File([blob], base + '.jpg', { type: 'image/jpeg' });
  } catch (err) {
    return file;
  }
};

/* ===== Login state (written into the page by navbar.ejs) ===== */
(function () {
  const el = document.getElementById('appState');
  window.IS_LOGGED_IN = !!el && el.dataset.loggedIn === 'true';
  window.CURRENT_USER_ROLE = el ? el.dataset.role : '';
  window.CURRENT_USER_ID = el ? el.dataset.userId : '';
})();

/* ===== Dialog focus: moves in, Tab stays inside, returns to the opener on close ===== */
(function () {
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';
  const stack = [];
  const focusables = (root) => Array.from(root.querySelectorAll(FOCUSABLE)).filter(el => el.getClientRects().length > 0);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !stack.length) return;
    const root = stack[stack.length - 1].root;
    const items = focusables(root);
    if (!items.length) { e.preventDefault(); root.focus(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const outside = !root.contains(document.activeElement);
    if (e.shiftKey && (document.activeElement === first || outside)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || outside)) { e.preventDefault(); first.focus(); }
  });

  window.A11y = {
    open(root, initialSelector) {
      if (!root) return;
      stack.push({ root, opener: document.activeElement });
      if (!root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
      requestAnimationFrame(() => {
        const target = (initialSelector && root.querySelector(initialSelector)) || focusables(root)[0] || root;
        target.focus({ preventScroll: true });
      });
    },
    close(root) {
      const i = stack.findIndex(s => s.root === root);
      if (i === -1) return;
      const entry = stack.splice(i, 1)[0];
      if (entry.opener && document.contains(entry.opener) && typeof entry.opener.focus === 'function') {
        entry.opener.focus({ preventScroll: true });
      }
    }
  };
})();

/* ===== Side menu + sign-in / log-out links ===== */
document.addEventListener('DOMContentLoaded', () => {
  const hamburger = document.getElementById('hamburgerBtn');
  const overlay = document.getElementById('sideNavOverlay');
  const panel = document.getElementById('sideNavPanel');
  const closeBtn = document.getElementById('sideNavClose');
  if (!panel || !hamburger) return;

  const isOpen = () => panel.classList.contains('is-open');

  function openSideNav() {
    overlay.classList.add('is-open');
    panel.classList.add('is-open');
    hamburger.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    window.A11y.open(panel, '#sideNavClose');
  }
  function closeSideNav() {
    if (!isOpen()) return;
    overlay.classList.remove('is-open');
    panel.classList.remove('is-open');
    hamburger.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = document.querySelector('.monument-drawer.open') ? 'hidden' : '';
    window.A11y.close(panel);
  }

  hamburger.addEventListener('click', openSideNav);
  closeBtn.addEventListener('click', closeSideNav);
  overlay.addEventListener('click', closeSideNav);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSideNav(); });

  ['navSignInBtn', 'sideNavSignInBtn'].forEach(id => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      closeSideNav();
      if (window.openAuthModal) window.openAuthModal('login');
    });
  });

  const logoutBtn = document.getElementById('sideNavLogoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      try { await fetch('/logout', { method: 'POST' }); } catch (err) { /* ignore */ }
      window.location.reload();
    });
  }
});

/* ===== Map tiles: the provider URL lives in one place ===== */
window.cartoTiles = function (style) { // 'light_all' or 'dark_all'
  return L.tileLayer(`https://{s}.basemaps.cartocdn.com/rastertiles/${style}/{z}/{x}/{y}{r}.png?key=cb1_4lsf_1_1104bd9a5e2a185e8a6f7eed`, {
    attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
    maxZoom: 19
  });
};