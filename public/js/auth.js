(function () {
  const overlay = document.getElementById('authModalOverlay');
  if (!overlay) return;
  const modal = document.getElementById('authModal');
  const closeBtn = document.getElementById('authModalClose');
  const messageBox = document.getElementById('authModalMessage');

  const views = {
    login: document.getElementById('authViewLogin'),
    register: document.getElementById('authViewRegister'),
    forgot: document.getElementById('authViewForgot')
  };

  function showMessage(text, type) {
    messageBox.textContent = text;
    messageBox.className = 'auth-modal-message' + (type === 'success' ? ' success' : '');
    messageBox.style.display = 'block';
  }

  function clearMessage() {
    messageBox.style.display = 'none';
    messageBox.textContent = '';
  }

  function switchView(viewName) {
    clearMessage();
    Object.values(views).forEach(v => v.classList.remove('active'));
    if (views[viewName]) views[viewName].classList.add('active');
  }

  function openAuthModal(viewName, message) {
    switchView(viewName || 'login');
    if (message) showMessage(message, 'info');

    // Remember the current page so login can send the person back here
    const redirectField = document.getElementById('loginRedirectTo');
    if (redirectField) redirectField.value = window.location.pathname;

    overlay.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    if (window.A11y) window.A11y.open(modal, '.auth-view.active input');
  }

  function closeAuthModal() {
    if (!overlay.classList.contains('is-open')) return;
    overlay.classList.remove('is-open');
    document.body.style.overflow = document.querySelector('.monument-drawer.open') ? 'hidden' : '';
    if (window.A11y) window.A11y.close(modal);
  }

  closeBtn.addEventListener('click', closeAuthModal);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeAuthModal(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay.classList.contains('is-open')) closeAuthModal();
  });

  document.querySelectorAll('[data-switch-to]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      switchView(link.dataset.switchTo);
      const input = modal.querySelector('.auth-view.active input');
      if (input) input.focus();
    });
  });

  // One helper for all three forms: disables the button, handles non-JSON replies and network errors
  async function submitForm(form, url, init, onSuccess) {
    const btn = form.querySelector('button[type="submit"]');
    if (btn.disabled) return;
    const label = btn.textContent;
    clearMessage();
    btn.disabled = true;
    btn.textContent = 'Please wait…';
    try {
      const res = await fetch(url, { method: 'POST', ...init });
      let data = null;
      try { data = await res.json(); } catch (e) { /* not JSON */ }
      if (data && data.success) {
        onSuccess(data);
      } else {
        showMessage((data && data.message) || `Something went wrong (error ${res.status}). Please try again.`, 'error');
      }
    } catch (err) {
      showMessage('Network error — please try again.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  const FORM_HEADERS = { 'Content-Type': 'application/x-www-form-urlencoded' };
  const enc = encodeURIComponent;

  document.getElementById('loginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;
    const redirectTo = document.getElementById('loginRedirectTo').value;
    submitForm(e.target, '/login', {
      headers: FORM_HEADERS,
      body: `email=${enc(email)}&password=${enc(password)}&redirectTo=${enc(redirectTo)}`
    }, (data) => { window.location.href = data.redirectTo || '/'; });
  });

  document.getElementById('registerForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const username = document.getElementById('registerUsername').value;
    const email = document.getElementById('registerEmail').value;
    const password = document.getElementById('registerPassword').value;
    const confirmPassword = document.getElementById('registerConfirmPassword').value;
    submitForm(e.target, '/register', {
      headers: FORM_HEADERS,
      body: `username=${enc(username)}&email=${enc(email)}&password=${enc(password)}&confirmPassword=${enc(confirmPassword)}`
        }, () => {
      try { sessionStorage.setItem('flash', 'Account created! We sent you an email: click the link in it to confirm your address.'); } catch (err) { /* ignore */ }
      window.location.reload();
    });
  });

  document.getElementById('forgotForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submitForm(e.target, '/forgot-password', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: document.getElementById('forgotEmail').value })
    }, (data) => showMessage(data.message, 'success'));
  });

  window.openAuthModal = openAuthModal;

  // /profile sends guests to /?login=1: open sign-in and send them back to their profile afterwards
  const startParams = new URLSearchParams(window.location.search);
  if (startParams.get('login') === '1') {
    startParams.delete('login');
    const q = startParams.toString();
    window.history.replaceState({}, '', window.location.pathname + (q ? '?' + q : '') + window.location.hash);
    openAuthModal('login', 'Sign in to view your profile.');
    const redirectField = document.getElementById('loginRedirectTo');
    if (redirectField) redirectField.value = '/profile';
  }
})();