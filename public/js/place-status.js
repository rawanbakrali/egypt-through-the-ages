// Favorite / Wishlist / Visited buttons in the drawer
document.addEventListener('DOMContentLoaded', () => {
  const buttonConfig = [
    { id: 'drawerFavoriteBtn', type: 'favorite' },
    { id: 'drawerWishlistBtn', type: 'wishlist' },
    { id: 'drawerVisitedBtn', type: 'visited' }
  ];

  function paint(btn, active) {
    const icon = btn.querySelector('svg');
    btn.classList.toggle('is-active', !!active);
    if (icon) icon.setAttribute('fill', active ? 'currentColor' : 'none');
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  buttonConfig.forEach(({ id, type }) => {
    const btn = document.getElementById(id);
    if (!btn) return;

    btn.addEventListener('click', async () => {
      const item = window.currentDrawerItem;
      if (!item || !item.placeId) return;
      if (btn.dataset.busy) return; // ignore double clicks while a request is running

      const placeId = item.placeId;
      btn.dataset.busy = '1';
      try {
        const res = await fetch(`/status/${type}/toggle`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ placeId })
        });
        const data = await res.json();

        if (!data.success) {
          if (window.showToast) window.showToast(data.message || 'Something went wrong.');
          return;
        }
        // Don't paint the result onto a different place if the drawer changed meanwhile
        if (window.currentDrawerItem && window.currentDrawerItem.placeId === placeId) paint(btn, data.active);
      } catch (err) {
        if (window.showToast) window.showToast('Network error — could not update.');
      } finally {
        delete btn.dataset.busy;
      }
    });
  });

  window.resetPlaceStatuses = function () {
    buttonConfig.forEach(({ id }) => {
      const btn = document.getElementById(id);
      if (btn) paint(btn, false);
    });
  };

  window.refreshPlaceStatuses = async function (placeId) {
    window.resetPlaceStatuses();
    if (!window.IS_LOGGED_IN) return; // guests have no statuses: skip the request (it would just be a 401)

    try {
      const res = await fetch(`/status/${encodeURIComponent(placeId)}`);
      const data = await res.json();
      if (!data.success) return;
      if (!window.currentDrawerItem || window.currentDrawerItem.placeId !== placeId) return;

      buttonConfig.forEach(({ id, type }) => {
        const btn = document.getElementById(id);
        if (btn) paint(btn, data.active[type]);
      });
    } catch (err) {
      console.error('Failed to load place statuses:', err);
    }
  };
});