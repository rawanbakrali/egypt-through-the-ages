// Reusable toast. Usage: window.showToast('Your message here');
(function () {
  let toastTimeout = null;

  function showToast(message, duration = 3500) {
    let toastEl = document.getElementById('globalToast');

    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'globalToast';
      toastEl.className = 'toast-notification';
      toastEl.setAttribute('role', 'status');      // screen readers announce changes
      toastEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(toastEl);
    }

    toastEl.textContent = '';
    setTimeout(() => { toastEl.textContent = message; }, 30); // lets the live region register the change
    toastEl.classList.add('is-visible');

    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toastEl.classList.remove('is-visible'), duration);
  }

  window.showToast = showToast;
})();

// Messages that must survive a page reload (e.g. right after registering)
document.addEventListener('DOMContentLoaded', () => {
  try {
    const msg = sessionStorage.getItem('flash');
    if (msg) { sessionStorage.removeItem('flash'); window.showToast(msg, 8000); }
  } catch (e) { /* ignore */ }
});