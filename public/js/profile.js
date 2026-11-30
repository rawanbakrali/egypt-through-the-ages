document.addEventListener('DOMContentLoaded', () => {
  initTabs();
  initListsToolbar();
  initEditProfileModal();
  initSettings();
  initLogout();
});

// ---- tab switching (a link like /profile#settings opens that tab) ----
function initTabs() {
  const tabButtons = document.querySelectorAll('.tab');

  function show(tabName) {
    tabButtons.forEach(t => t.classList.toggle('is-active', t.getAttribute('data-tab') === tabName));
    document.querySelectorAll('.tab-panel').forEach(panel => {
      panel.classList.toggle('is-active', panel.id === 'panel-' + tabName);
    });
  }

  tabButtons.forEach(btn => btn.addEventListener('click', () => show(btn.getAttribute('data-tab'))));

  const fromHash = window.location.hash.slice(1);
  if (fromHash && document.getElementById('panel-' + fromHash)) show(fromHash);
}

// ---- Lists tab: filter pills, sort dropdown, grid/list view ----
function initListsToolbar() {
  const grid = document.getElementById('listsGrid');
  if (!grid) return;

  let currentFilter = 'all';
  let currentSort = 'recent';
  let currentView = 'grid';

  function apply() {
    const cards = Array.from(grid.querySelectorAll('.place-card'));

    let visibleCount = 0;
    cards.forEach(card => {
      const status = card.getAttribute('data-status');
      const show = currentFilter === 'all' || status === currentFilter;
      card.hidden = !show;
      if (show) visibleCount++;
    });

    cards.sort((a, b) => {
      if (currentSort === 'name') {
        return a.getAttribute('data-name').localeCompare(b.getAttribute('data-name'));
      } else if (currentSort === 'rating') {
        return parseFloat(b.getAttribute('data-rating')) - parseFloat(a.getAttribute('data-rating'));
      } else if (currentSort === 'location') {
        return a.getAttribute('data-location').localeCompare(b.getAttribute('data-location'));
      }
      return b.getAttribute('data-date').localeCompare(a.getAttribute('data-date'));
    });
    cards.forEach(card => grid.appendChild(card));

    grid.classList.toggle('is-list', currentView === 'list');

    const emptyState = document.getElementById('listsEmpty');
    if (emptyState) emptyState.hidden = visibleCount !== 0;
  }

  document.querySelectorAll('.pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.pill').forEach(p => p.classList.remove('is-active'));
      pill.classList.add('is-active');
      currentFilter = pill.getAttribute('data-filter');
      apply();
    });
  });

  const sortSelect = document.getElementById('sortSelect');
  if (sortSelect) {
    sortSelect.addEventListener('change', (e) => {
      currentSort = e.target.value;
      apply();
    });
  }

  document.querySelectorAll('.view-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      currentView = btn.getAttribute('data-view');
      apply();
    });
  });

  apply(); // run once on load so the empty-state check is correct immediately
}

// ---- JSON requests that never throw ----
async function request(url, method, body) {
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    });
    let data = null;
    try { data = await res.json(); } catch (e) { /* not JSON */ }
    return data || { success: false, message: `Request failed (${res.status}).` };
  } catch (err) {
    return { success: false, message: 'Network error — please try again.' };
  }
}

// ---- Edit Profile modal ----
function initEditProfileModal() {
  const modal = document.getElementById('modalBackdrop');
  const openBtn = document.getElementById('editProfileBtn');
  const closeBtn = document.getElementById('modalClose');
  const cancelBtn = document.getElementById('modalCancel');
  const form = document.getElementById('editProfileForm');
  if (!modal || !form) return;

  function open() { modal.hidden = false; }
  function close() { modal.hidden = true; }

  openBtn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  cancelBtn.addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) close(); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const data = await request('/account', 'PUT', {
      username: document.getElementById('inputName').value.trim(),
      bio: document.getElementById('inputBio').value.trim(),
      location: document.getElementById('inputLocation').value.trim()
    });

    if (!data.success) {
      showToast(data.message || 'Failed to update profile.');
      return;
    }

    showToast('Profile updated');
    close();
    setTimeout(() => window.location.reload(), 600); // reload so the page shows the saved data everywhere
  });
}

// ---- Settings tab: verification email, change password, delete account ----
function initSettings() {
  document.querySelectorAll('[data-resend-verification]').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const data = await request('/resend-verification', 'POST');
      showToast(data.message || (data.success ? 'Email sent.' : 'Could not send the email.'));
      setTimeout(() => { btn.disabled = false; }, 30000); // avoid hammering the button
    });
  });

  const passwordForm = document.getElementById('changePasswordForm');
  if (passwordForm) {
    passwordForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const currentPassword = document.getElementById('currentPassword').value;
      const newPassword = document.getElementById('newPassword').value;
      const confirm = document.getElementById('confirmNewPassword').value;

      if (newPassword !== confirm) return showToast('The new passwords do not match.');

      const btn = passwordForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      const data = await request('/account', 'PUT', { currentPassword, newPassword });
      btn.disabled = false;

      if (!data.success) return showToast(data.message || 'Could not update the password.');
      passwordForm.reset();
      showToast('Password updated');
    });
  }

  const deleteForm = document.getElementById('deleteAccountForm');
  if (deleteForm) {
    deleteForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!window.confirm('Delete your account permanently? This cannot be undone.')) return;

      const btn = deleteForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      const data = await request('/account', 'DELETE', { password: document.getElementById('deletePassword').value });

      if (!data.success) {
        btn.disabled = false;
        return showToast(data.message || 'Could not delete the account.');
      }
      showToast('Your account has been deleted.');
      setTimeout(() => { window.location.href = '/'; }, 1200);
    });
  }
}

function initLogout() {
  const btn = document.getElementById('logoutBtn');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    try { await fetch('/logout', { method: 'POST' }); } catch (e) { /* ignore */ }
    window.location.href = '/';
  });
}

// ---- toast ----
let toastTimer = null;
function showToast(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
}