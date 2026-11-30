const $ = (id) => document.getElementById(id);

document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  initModalTriggers();
  initGlobalSearch();
  initActionDelegation();
  initDeclarativeActions();
  initThumbnailUploadHandlers();
  initEventLocationFinder();
  populateEraOptions();
  initViewFromHash();
  applyVisibility();

  const logoutBtn = $('adminLogoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try { await fetch('/logout', { method: 'POST' }); } catch (e) { /* ignore */ }
      window.location.href = '/';
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('.modal-backdrop.is-open').forEach(m => closeModal(m.id));
  });
});

// ==========================================
// HELPERS
// ==========================================

// One place for every request: never throws, always returns { success, message, ... }
async function api(url, method, body) {
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
    let data = null;
    try { data = await res.json(); } catch (e) { /* not JSON */ }
    return data || { success: false, message: `Request failed (${res.status}).` };
  } catch (err) {
    return { success: false, message: 'Network error — please try again.' };
  }
}

// Shrinks (browser) then uploads. Throws an Error with a readable message on failure.
async function uploadAdminImage(file) {
  const prepared = window.prepareImageForUpload ? await window.prepareImageForUpload(file) : file;
  const formData = new FormData();
  formData.append('image', prepared);

  let data = null;
  try {
    const res = await fetch('/admin/upload', { method: 'POST', body: formData });
    try { data = await res.json(); } catch (e) { data = { success: false, message: res.status === 413 ? 'Image is too large.' : 'Upload failed.' }; }
  } catch (err) {
    throw new Error('Network error — could not upload image.');
  }
  if (!data.success) throw new Error(data.message || 'Image upload failed.');
  return data.url;
}

function setBusy(form, busy, label) {
  const btn = form.querySelector('button[type="submit"]');
  if (!btn) return;
  if (busy) {
    btn.dataset.label = btn.textContent;
    btn.textContent = label || 'Saving...';
    btn.disabled = true;
  } else {
    btn.textContent = btn.dataset.label || btn.textContent;
    btn.disabled = false;
  }
}

function setImagePreview(imgId, src) {
  const el = $(imgId);
  if (!el) return;
  el.src = src || '';
  el.style.display = src ? 'block' : 'none';
}

// ==========================================
// PLACES: location picker (Leaflet click-to-set-marker)
// ==========================================

const DEFAULT_MAP_CENTER = [30.0444, 31.2357]; // Cairo
const mapPickers = {};

function getOrCreateMapPicker(containerId, latInputId, lngInputId) {
  if (mapPickers[containerId]) return mapPickers[containerId];
  if (typeof L === 'undefined') return null;

  const latInput = $(latInputId);
  const lngInput = $(lngInputId);
  const map = L.map(containerId).setView(DEFAULT_MAP_CENTER, 6);

  L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}{r}.png?key=cb1_4lsf_1_1104bd9a5e2a185e8a6f7eed', {
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 19
  }).addTo(map);

  let marker = null;

  function placeMarker(lat, lng) {
    if (marker) {
      marker.setLatLng([lat, lng]);
    } else {
      marker = L.marker([lat, lng], { draggable: true }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        latInput.value = pos.lat;
        lngInput.value = pos.lng;
      });
    }
    latInput.value = lat;
    lngInput.value = lng;
  }

  function clear() {
    if (marker) { map.removeLayer(marker); marker = null; }
    latInput.value = '';
    lngInput.value = '';
  }

  map.on('click', (e) => placeMarker(e.latlng.lat, e.latlng.lng));

  const picker = { map, placeMarker, clear };
  mapPickers[containerId] = picker;
  return picker;
}

// Call after the modal is opened — `coords` is [lat, lng] or null
function openLocationPicker(containerId, latInputId, lngInputId, coords) {
  const picker = getOrCreateMapPicker(containerId, latInputId, lngInputId);
  if (!picker) return;

  setTimeout(() => {
    picker.map.invalidateSize();
    if (coords && coords.length === 2) {
      picker.placeMarker(coords[0], coords[1]);
      picker.map.setView(coords, 13);
    } else {
      picker.clear();
      picker.map.setView(DEFAULT_MAP_CENTER, 6);
    }
  }, 50);
}

function populateEraOptions() {
  const eraSelect = $('placeFormEra');
  if (!eraSelect || !window.ERA_CATEGORY_MAP) return;

  Object.keys(window.ERA_CATEGORY_MAP).forEach(eraSlug => {
    const opt = document.createElement('option');
    opt.value = eraSlug;
    opt.textContent = window.ERA_CATEGORY_MAP[eraSlug].name;
    eraSelect.appendChild(opt);
  });
}

function populateCategoryOptions(preselectCategoryKey) {
  const eraSelect = $('placeFormEra');
  const categorySelect = $('placeFormCategory');
  const eraSlug = eraSelect.value;

  categorySelect.innerHTML = '';

  if (!eraSlug || !window.ERA_CATEGORY_MAP[eraSlug]) {
    categorySelect.innerHTML = '<option value="">Select an era first</option>';
    return;
  }

  window.ERA_CATEGORY_MAP[eraSlug].categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat.key;
    opt.textContent = cat.label;
    if (cat.key === preselectCategoryKey) opt.selected = true;
    categorySelect.appendChild(opt);
  });
}

const VIEW_TITLES = {
  overview: { title: 'Dashboard' },
  places: { title: 'Historical Places' },
  events: { title: 'Events Management' },
  bookings: { title: 'Event Bookings' },
  users: { title: 'User Management' }
};

let activeDeletePayload = null;
let activeSubmissionSlug = null;

// ==========================================
// NAVIGATION
// ==========================================

function initNavigation() {
  document.querySelectorAll('.sidebar-nav .nav-item').forEach(item => {
    item.addEventListener('click', () => {
      const view = item.getAttribute('data-view');
      if (view) switchAdminView(view);
    });
  });
}

// Reloading after a save keeps you on the same tab (the tab name lives in the URL hash)
function initViewFromHash() {
  const view = window.location.hash.slice(1);
  if (VIEW_TITLES[view] && view !== 'overview') switchAdminView(view, { scroll: false });
}

function switchAdminView(viewName, opts) {
  if (!VIEW_TITLES[viewName]) viewName = 'overview';

  document.querySelectorAll('.sidebar-nav .nav-item').forEach(el => {
    el.classList.toggle('is-active', el.getAttribute('data-view') === viewName);
  });
  document.querySelectorAll('.view-section').forEach(sec => {
    sec.classList.toggle('is-active', sec.id === `view-${viewName}`);
  });

  const titleEl = $('currentViewTitle');
  if (titleEl) titleEl.textContent = VIEW_TITLES[viewName].title;

  const search = $('globalAdminSearch');
  if (search && search.value) { search.value = ''; state.query = ''; applyVisibility(); }

  if (window.history && history.replaceState) {
    history.replaceState(null, '', window.location.pathname + window.location.search + (viewName === 'overview' ? '' : '#' + viewName));
  }
  if (!opts || opts.scroll !== false) window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ==========================================
// MODALS
// ==========================================

function openModal(modalId) {
  const modal = $(modalId);
  if (!modal) return;
  modal.classList.add('is-open');
  document.body.style.overflow = 'hidden';
  if (window.A11y) window.A11y.open(modal.querySelector('.white-modal') || modal);
}

function closeModal(modalId) {
  const modal = $(modalId);
  if (!modal) return;
  modal.classList.remove('is-open');
  document.body.style.overflow = '';
  if (window.A11y) window.A11y.close(modal.querySelector('.white-modal') || modal);
}

function initModalTriggers() {
  document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  document.querySelectorAll('.btn-open-add-place').forEach(btn => {
    btn.addEventListener('click', () => {
      $('modalPlaceTitle').textContent = 'Add New Historical Place';
      $('formPlace').reset();
      $('placeFormId').value = '';
      $('placeFormOriginalName').value = '';
      $('placeFormImageFile').value = '';
      $('placeFormImage').value = '';
      setImagePreview('placeFormImagePreview', '');
      resetPlaceThumbnails([]);
      populateCategoryOptions();
      openModal('modalPlace');
      openLocationPicker('placeFormMap', 'placeFormLat', 'placeFormLng', null);
    });
  });

  document.querySelectorAll('.btn-open-add-event').forEach(btn => {
    btn.addEventListener('click', () => {
      $('modalEventTitle').textContent = 'Add Official Event';
      $('formEvent').reset();
      $('eventFormSlug').value = '';
      $('eventFormImageFile').value = '';
      $('eventFormImage').value = '';
      setImagePreview('eventFormImagePreview', '');
      $('eventFormSearch').value = '';
      $('eventFormResults').innerHTML = '';
      setEventPin('', '');
      syncEndDateMin();
      openModal('modalEvent');
    });
  });
}

// data-click="name" data-arg="value" and data-submit="name" (the CSP forbids inline onclick="")
function initDeclarativeActions() {
  const CLICK_ACTIONS = {
    filterPlaces: (arg, el) => filterOverviewPlaces(arg, el),
    filterEvents: (arg, el) => filterOverviewEvents(arg, el),
    filterBookings: (arg, el) => filterOverviewBookings(arg, el),
    eventSubTab: (arg, el) => switchEventSubTab(arg, el),
    switchView: (arg) => switchAdminView(arg),
    closeModal: (arg) => closeModal(arg),
    executeDelete: () => executeDelete(),
    purgeRejected: () => purgeRejectedEvents(),
    approveSubmission: () => handleApproveSubmission(),
    rejectSubmission: () => handleRejectSubmission(),
    editSubmission: () => handleEditSubmission()
  };
  const SUBMIT_ACTIONS = {
    place: handlePlaceFormSubmit,
    event: handleEventFormSubmit,
    user: handleUserFormSubmit,
    bookingOverride: handleBookingOverrideSubmit
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-click]');
    const fn = el && CLICK_ACTIONS[el.dataset.click];
    if (fn) fn(el.dataset.arg, el);
  });
  document.addEventListener('submit', (e) => {
    const fn = SUBMIT_ACTIONS[e.target.dataset.submit];
    if (fn) fn(e);
  });

  const eraSelect = $('placeFormEra');
  if (eraSelect) eraSelect.addEventListener('change', () => populateCategoryOptions());
}

// ==========================================
// PLACES
// ==========================================

let placeThumbnailFiles = [];     // File objects queued for upload on save
let placeExistingThumbnails = []; // already-saved URLs (edit mode), minus any removed

function makeThumbElement(src, kind, index) {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'position:relative; display:inline-block;';

  const img = document.createElement('img');
  img.alt = 'Thumbnail';
  img.style.cssText = 'width:70px; height:70px; object-fit:cover; border-radius:6px;';
  img.src = src; // property assignment: never parsed as HTML

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'thumb-remove-btn';
  btn.dataset.kind = kind;
  btn.dataset.index = index;
  btn.setAttribute('aria-label', 'Remove thumbnail');
  btn.innerHTML = '&times;';
  btn.style.cssText = 'position:absolute; top:-6px; right:-6px; background:#c0392b; color:#fff; border:none; border-radius:50%; width:20px; height:20px; cursor:pointer; line-height:1;';

  wrap.append(img, btn);
  return wrap;
}

function renderPlaceThumbnailPreviews() {
  const grid = $('placeFormThumbnailsPreview');
  if (!grid) return;
  grid.innerHTML = '';
  placeExistingThumbnails.forEach((url, index) => grid.appendChild(makeThumbElement(url, 'existing', index)));
  placeThumbnailFiles.forEach((file, index) => grid.appendChild(makeThumbElement(URL.createObjectURL(file), 'pending', index)));
}

function resetPlaceThumbnails(existing) {
  placeThumbnailFiles = [];
  placeExistingThumbnails = Array.isArray(existing) ? existing.slice() : [];
  $('placeFormThumbnails').value = JSON.stringify(placeExistingThumbnails);
  renderPlaceThumbnailPreviews();
}

function initThumbnailUploadHandlers() {
  const fileInput = $('placeFormThumbnailFiles');
  const grid = $('placeFormThumbnailsPreview');
  if (!fileInput || !grid) return;

  fileInput.addEventListener('change', (e) => {
    placeThumbnailFiles = placeThumbnailFiles.concat(Array.from(e.target.files));
    renderPlaceThumbnailPreviews();
    fileInput.value = '';
  });

  grid.addEventListener('click', (e) => {
    const btn = e.target.closest('.thumb-remove-btn');
    if (!btn) return;
    const index = parseInt(btn.dataset.index, 10);
    if (btn.dataset.kind === 'existing') {
      placeExistingThumbnails.splice(index, 1);
      $('placeFormThumbnails').value = JSON.stringify(placeExistingThumbnails);
    } else {
      placeThumbnailFiles.splice(index, 1);
    }
    renderPlaceThumbnailPreviews();
  });
}

async function togglePlaceStatus(compositeId) {
  const data = await api(`/admin/places/${compositeId}/status`, 'PATCH');
  if (!data.success) return showToast(data.message || 'Failed to update status.');

  document.querySelectorAll(`tr[data-id="${compositeId}"]`).forEach(row => {
    const badge = row.querySelector('.status-badge');
    if (badge) {
      const isPublished = data.status === 'published';
      badge.classList.toggle('badge-published', isPublished);
      badge.classList.toggle('badge-draft', !isPublished);
      badge.textContent = isPublished ? 'Published' : 'Draft';
    }
  });
  applyVisibility();
  showToast(`Place status updated to ${data.status === 'published' ? 'Published' : 'Draft'}`);
}

function openEditPlaceModal(compositeId) {
  const place = (window.ADMIN_PLACES || []).find(p => p.compositeId === compositeId);
  if (!place) return;

  const qf = place.quickFacts || {};
  const vi = place.visitorInfo || {};

  $('modalPlaceTitle').textContent = 'Edit Historical Place';
  $('placeFormId').value = compositeId;
  $('placeFormOriginalName').value = place.name;
  $('placeFormName').value = place.name;
  $('placeFormStatus').value = place.status;
  $('placeFormLocation').value = place.location || '';
  $('placeFormImage').value = place.image || '';
  $('placeFormImageFile').value = ''; // a file picked for an earlier place must not carry over
  $('placeFormDescription').value = place.description || '';
  $('placeFormHistory').value = place.history || '';
  $('placeFormTags').value = (place.tags || []).join(', ');
  $('placeFormEmbed3D').value = place.embed3D || '';
  $('placeFormInteractive').checked = place.interactive !== false;
  $('placeFormBuilt').value = qf.built || '';
  $('placeFormFounder').value = qf.founder || '';
  $('placeFormStyle').value = qf.style || '';
  $('placeFormFunction').value = qf.function || '';
  $('placeFormHours').value = vi.hours || '';
  $('placeFormBestTime').value = vi.bestTime || '';
  $('placeFormDressCode').value = vi.dressCode || '';
  $('placeFormEntryFee').value = vi.entryFee || '';

  setImagePreview('placeFormImagePreview', place.image);
  resetPlaceThumbnails(place.thumbnails || []);

  $('placeFormEra').value = place.eraSlug;
  populateCategoryOptions(place.categoryKey);

  openModal('modalPlace');
  openLocationPicker('placeFormMap', 'placeFormLat', 'placeFormLng', place.coords || null);
}

async function handlePlaceFormSubmit(e) {
  e.preventDefault();
  const form = e.target;

  const compositeId = $('placeFormId').value;
  const eraSlug = $('placeFormEra').value;
  const categoryKey = $('placeFormCategory').value;
  const lat = $('placeFormLat').value;
  const lng = $('placeFormLng').value;

  if (!eraSlug || !categoryKey) return showToast('Please select both an era and a category.');
  if (!lat || !lng) return showToast('Please click the map to set a location.');

  setBusy(form, true, 'Saving...');
  try {
    let imageUrl = $('placeFormImage').value;
    const file = $('placeFormImageFile').files[0];
    if (file) imageUrl = await uploadAdminImage(file);
    if (!imageUrl) throw new Error('Please choose an image.');

    const thumbnailUrls = placeExistingThumbnails.slice();
    for (const thumb of placeThumbnailFiles) {
      try {
        thumbnailUrls.push(await uploadAdminImage(thumb));
      } catch (err) {
        showToast(`A thumbnail was skipped: ${err.message}`);
      }
    }

    const payload = {
      name: $('placeFormName').value,
      era: eraSlug,
      category: categoryKey,
      location: $('placeFormLocation').value,
      image: imageUrl,
      description: $('placeFormDescription').value,
      history: $('placeFormHistory').value,
      status: $('placeFormStatus').value,
      lat, lng,
      thumbnails: thumbnailUrls,
      tags: $('placeFormTags').value,
      embed3D: $('placeFormEmbed3D').value.trim(),
      interactive: $('placeFormInteractive').checked,
      built: $('placeFormBuilt').value,
      founder: $('placeFormFounder').value,
      style: $('placeFormStyle').value,
      function: $('placeFormFunction').value,
      hours: $('placeFormHours').value,
      bestTime: $('placeFormBestTime').value,
      dressCode: $('placeFormDressCode').value,
      entryFee: $('placeFormEntryFee').value
    };

    const data = await api(compositeId ? `/admin/places/${compositeId}` : '/admin/places', compositeId ? 'PUT' : 'POST', payload);
    if (!data.success) throw new Error(data.message || 'Failed to save place.');

    closeModal('modalPlace');
    window.location.reload();
  } catch (err) {
    showToast(err.message);
  } finally {
    setBusy(form, false);
  }
}

// ==========================================
// EVENTS: address search + Google preview (no Leaflet)
// ==========================================

function syncEndDateMin() {
  const end = $('eventFormEndDate');
  if (!end) return;
  end.min = $('eventFormDate').value || '';
  if (end.value && end.min && end.value < end.min) end.value = '';
}

// Sets (or clears, with '') the exact pin and refreshes the preview
function setEventPin(lat, lng) {
  $('eventFormLat').value = lat === '' ? '' : String(lat);
  $('eventFormLng').value = lng === '' ? '' : String(lng);
  updateEventMapPreview();
}

function updateEventMapPreview() {
  const lat = $('eventFormLat').value;
  const lng = $('eventFormLng').value;
  const text = $('eventFormLocation').value.trim();
  const hasPin = !!(lat && lng);
  const query = hasPin ? `${lat},${lng}` : text;

  const box = $('eventFormMapBox');
  const frame = $('eventFormMapFrame');
  if (query.length < 3) {
    box.hidden = true;
    frame.removeAttribute('src');
  } else {
    box.hidden = false;
    const src = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=15&output=embed`;
    if (frame.getAttribute('src') !== src) frame.src = src;
  }

  $('eventFormMapStatus').textContent = hasPin
    ? `Exact pin saved (${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}). The event also appears on the events map.`
    : 'No exact pin: visitors will see Google Maps searching for the location text. Use "Find" to add one.';
  $('eventFormClearPin').hidden = !hasPin;
}

function chooseEventResult(result) {
  setEventPin(result.lat, result.lng);
  const location = $('eventFormLocation');
  if (!location.value.trim()) location.value = String(result.label).split(',').slice(0, 3).join(',').trim().slice(0, 150);
  $('eventFormResults').innerHTML = '';
  $('eventFormSearch').value = '';
  updateEventMapPreview();
}

async function runEventMapSearch() {
  const q = $('eventFormSearch').value.trim();
  const list = $('eventFormResults');
  list.innerHTML = '';
  if (q.length < 2) return showToast('Type an address or paste a Google Maps link.');

  const btn = $('eventFormSearchBtn');
  btn.disabled = true;
  btn.textContent = 'Searching…';
  const data = await api('/admin/map-lookup', 'POST', { q });
  btn.disabled = false;
  btn.textContent = 'Find';

  if (!data.success) return showToast(data.message || 'Search failed.');

  if (!data.results.length) {
    const li = document.createElement('li');
    li.className = 'map-result-empty';
    li.textContent = 'No matches. Try another name, or paste a Google Maps link.';
    list.appendChild(li);
    return;
  }

  // A pasted link points at exactly one place: use it straight away
  if (data.results.length === 1 && /^(https?:\/\/|maps\.app\.goo\.gl|goo\.gl)/i.test(q)) {
    chooseEventResult(data.results[0]);
    return showToast('Location set from the link.');
  }

  data.results.forEach(result => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'map-result';
    button.textContent = result.label; // textContent: never parsed as HTML
    button.addEventListener('click', () => chooseEventResult(result));
    li.appendChild(button);
    list.appendChild(li);
  });
}

function initEventLocationFinder() {
  if (!$('eventFormSearch')) return;
  $('eventFormSearchBtn').addEventListener('click', runEventMapSearch);
  $('eventFormSearch').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); runEventMapSearch(); }
  });
  $('eventFormClearPin').addEventListener('click', () => setEventPin('', ''));
  $('eventFormDate').addEventListener('change', syncEndDateMin);

  let timer = null;
  $('eventFormLocation').addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(updateEventMapPreview, 600);
  });
}

// ==========================================
// EVENTS: add / edit
// ==========================================

function openEditEventModal(eventSlug) {
  const event = (window.ADMIN_EVENTS || []).find(e => e.slug === eventSlug);
  if (!event) return;

  $('modalEventTitle').textContent = 'Edit Event';
  $('eventFormSlug').value = event.slug;
  $('eventFormTitle').value = event.title;
  $('eventFormType').value = event.type;
  $('eventFormCategory').value = event.category || '';
  $('eventFormDate').value = event.date ? event.date.slice(0, 10) : '';
  $('eventFormEndDate').value = event.endDate ? event.endDate.slice(0, 10) : '';
  $('eventFormTime').value = event.time || '';
  $('eventFormBookingStatus').value = event.booking === 'reserved' ? 'reserved' : 'none'; // older "open" = no booking needed
  $('eventFormTicketUrl').value = event.ticketUrl || '';
  $('eventFormFeatured').checked = !!event.featured;
  $('eventFormLocation').value = event.location || '';
  $('eventFormImage').value = event.image || '';
  $('eventFormImageFile').value = '';
  setImagePreview('eventFormImagePreview', event.image);
  $('eventFormDescription').value = event.description || '';
  $('eventFormSearch').value = '';
  $('eventFormResults').innerHTML = '';

  const c = event.coordinates;
  if (c && c.lat != null && c.lng != null) setEventPin(c.lat, c.lng);
  else setEventPin('', '');
  syncEndDateMin();

  openModal('modalEvent');
}

async function handleEventFormSubmit(e) {
  e.preventDefault();
  const form = e.target;

  const slug = $('eventFormSlug').value;
  const booking = $('eventFormBookingStatus').value;
  const ticketUrl = $('eventFormTicketUrl').value.trim();
  const date = $('eventFormDate').value;
  const endDate = $('eventFormEndDate').value;

  if (booking === 'reserved' && !ticketUrl) return showToast('Add the booking link, or choose "No booking needed".');
  if (endDate && endDate < date) return showToast('The end date cannot be before the start date.');

  setBusy(form, true, 'Saving...');
  try {
    let imageUrl = $('eventFormImage').value;
    const file = $('eventFormImageFile').files[0];
    if (file) imageUrl = await uploadAdminImage(file);
    if (!imageUrl) throw new Error('Please choose an image.');

    const payload = {
      title: $('eventFormTitle').value,
      type: $('eventFormType').value,
      category: $('eventFormCategory').value,
      date,
      endDate,                      // '' clears it
      time: $('eventFormTime').value,
      bookingStatus: booking,
      ticketUrl: booking === 'reserved' ? ticketUrl : '',
      featured: $('eventFormFeatured').checked,
      location: $('eventFormLocation').value,
      image: imageUrl,
      description: $('eventFormDescription').value,
      lat: $('eventFormLat').value, // '' clears the pin
      lng: $('eventFormLng').value
    };

    const data = await api(slug ? `/admin/events/${slug}` : '/admin/events', slug ? 'PUT' : 'POST', payload);
    if (!data.success) throw new Error(data.message || 'Failed to save event.');

    closeModal('modalEvent');
    window.location.reload();
  } catch (err) {
    showToast(err.message);
  } finally {
    setBusy(form, false);
  }
}

// ==========================================
// TABLE FILTERS + SEARCH
// ==========================================
// The dashboard cards show the first 3 rows matching the active tab and search.
// Every row is rendered by the server, so tabs filter ALL data, not just 3 rows.

const state = { query: '', places: 'all', events: 'all', bookings: 'all', eventsFull: 'all' };

function placeMatch(row, f) {
  if (f === 'all') return true;
  const badge = row.querySelector('.status-badge');
  const published = !!badge && badge.classList.contains('badge-published');
  return f === 'published' ? published : !published;
}
function eventMatch(row, f) {
  if (f === 'all') return true;
  if (f === 'submission') return row.dataset.type !== 'official';
  if (f === 'official') return row.dataset.type === 'official';
  if (f === 'featured') return row.dataset.featured === 'true';
  return true;
}

const TABLES = [
  { id: 'tablePlacesOverview', limit: 3, match: (r) => placeMatch(r, state.places) },
  { id: 'tableEventsOverview', limit: 3, match: (r) => eventMatch(r, state.events) },
  { id: 'tableBookingsOverview', limit: 3, match: (r) => state.bookings === 'all' || r.dataset.status === state.bookings },
  { id: 'tablePlacesFull' },
  { id: 'tableEventsFull', match: (r) => eventMatch(r, state.eventsFull) },
  { id: 'tableBookingsFull' },
  { id: 'tableUsers' }
];

function applyVisibility() {
  TABLES.forEach(t => {
    const body = document.querySelector(`#${t.id} tbody`);
    if (!body) return;
    let shown = 0;
    body.querySelectorAll('tr').forEach(row => {
      const matchesTab = !t.match || t.match(row);
      const matchesSearch = !state.query || row.textContent.toLowerCase().includes(state.query);
      const withinLimit = state.query || !t.limit || shown < t.limit; // searching ignores the 3-row cap
      const visible = matchesTab && matchesSearch && withinLimit;
      row.style.display = visible ? '' : 'none';
      if (visible) shown++;
    });
  });
}

function setActiveTab(btnEl) {
  btnEl.parentElement.querySelectorAll('.tab-btn').forEach(t => t.classList.remove('is-active'));
  btnEl.classList.add('is-active');
}

function filterOverviewPlaces(filter, btnEl) { setActiveTab(btnEl); state.places = filter; applyVisibility(); }
function filterOverviewEvents(filter, btnEl) { setActiveTab(btnEl); state.events = filter; applyVisibility(); }
function filterOverviewBookings(filter, btnEl) { setActiveTab(btnEl); state.bookings = filter; applyVisibility(); }
function switchEventSubTab(filter, btnEl) { setActiveTab(btnEl); state.eventsFull = filter; applyVisibility(); }

function initGlobalSearch() {
  const searchInput = $('globalAdminSearch');
  if (!searchInput) return;
  searchInput.addEventListener('input', (e) => {
    state.query = e.target.value.toLowerCase().trim();
    applyVisibility();
  });
}

// ==========================================
// SUBMISSION REVIEW QUEUE
// ==========================================

const shortDay = (iso) => new Date(iso).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });

function openReviewSubmissionModal(slug) {
  activeSubmissionSlug = slug;
  const content = $('submissionReviewContent');
  const event = (window.ADMIN_EVENTS || []).find(e => e.slug === slug);
  $('rejectionReason').value = event && event.rejectionReason ? event.rejectionReason : '';

  if (content && event) {
    content.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'display:flex; flex-direction:column; gap:1rem;';

    const headerBlock = document.createElement('div');
    const badge = document.createElement('span');
    badge.className = 'status-badge badge-submission';
    badge.textContent = event.type === 'community' ? 'Community Submission' : 'Business Submission';
    const heading = document.createElement('h3');
    heading.style.cssText = 'font-family:var(--font-serif); font-size:1.2rem; margin-top:0.5rem;';
    heading.textContent = event.title;
    headerBlock.append(badge, heading);

    const descBlock = document.createElement('div');
    descBlock.style.cssText = 'background:#f9fafb; padding:1rem; border-radius:8px; border:1px solid #e5e7eb; font-size:0.85rem; white-space:pre-line;';
    const descLabel = document.createElement('strong');
    descLabel.textContent = 'Description:';
    descBlock.append(descLabel, document.createElement('br'), document.createTextNode(event.description || ''));

    const metaBlock = document.createElement('div');
    metaBlock.style.fontSize = '0.85rem';
    const appendMeta = (label, value) => {
      const strong = document.createElement('strong');
      strong.textContent = `${label}: `;
      metaBlock.append(strong, document.createTextNode(value || ''), document.createElement('br'));
    };

    let when = event.date ? shortDay(event.date) : '';
    if (event.endDate) when += ` → ${shortDay(event.endDate)}`;
    appendMeta('Date', `${when} ${event.time || ''}`.trim());
    appendMeta('Location', event.location);
    appendMeta('Category', event.category);
    appendMeta('Status', event.status);

    if (event.ticketUrl && /^https?:\/\//i.test(event.ticketUrl)) {
      const strong = document.createElement('strong');
      strong.textContent = 'Booking Link: ';
      const link = document.createElement('a');
      link.href = event.ticketUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = event.ticketUrl;
      metaBlock.append(strong, link);
    }

    wrapper.append(headerBlock, descBlock, metaBlock);
    content.appendChild(wrapper);
  }
  openModal('modalSubmission');
}

async function handleSubmissionDecision(action) {
  if (!activeSubmissionSlug) return closeModal('modalSubmission');
  const body = action === 'reject' ? { reason: $('rejectionReason').value.trim() } : undefined;
  const data = await api(`/admin/events/${activeSubmissionSlug}/${action}`, 'POST', body);
  if (data.success) {
    closeModal('modalSubmission');
    window.location.reload();
    return;
  }
  showToast(data.message || `Failed to ${action} submission.`);
}
function handleApproveSubmission() { return handleSubmissionDecision('approve'); }
function handleRejectSubmission() { return handleSubmissionDecision('reject'); }

function handleEditSubmission() {
  closeModal('modalSubmission');
  openEditEventModal(activeSubmissionSlug);
}

// ==========================================
// BOOKINGS: status change (saved to the database)
// ==========================================

function openOverrideBookingModal(bookingId, currentStatus) {
  $('overrideBookingId').value = bookingId;
  $('overrideBookingIdLabel').textContent = '#' + bookingId.slice(-6).toUpperCase();
  $('overrideBookingSelect').value = currentStatus || 'interested';
  openModal('modalBooking');
}

async function handleBookingOverrideSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const id = $('overrideBookingId').value;
  const newStatus = $('overrideBookingSelect').value;

  setBusy(form, true, 'Saving...');
  const data = await api(`/admin/bookings/${id}`, 'PATCH', { status: newStatus });
  setBusy(form, false);

  if (!data.success) return showToast(data.message || 'Failed to update booking.');

  document.querySelectorAll(`tr[data-id="${id}"]`).forEach(row => {
    row.dataset.status = data.status;
    row.querySelectorAll('[data-action="override-booking"]').forEach(el => { el.dataset.status = data.status; });
    const badge = row.querySelector('.status-badge');
    if (badge) {
      badge.className = `status-badge badge-${data.status}`;
      badge.textContent = data.status.charAt(0).toUpperCase() + data.status.slice(1);
    }
  });
  applyVisibility();
  showToast(`Booking status changed to ${data.status}.`);
  closeModal('modalBooking');
}

// ==========================================
// USERS
// ==========================================

function openEditUserModal(userId) {
  const user = (window.ADMIN_USERS || []).find(u => u.id === userId);
  if (!user) return;

  $('userFormId').value = user.id;
  $('userFormUsername').value = user.username;
  $('userFormEmail').value = user.email;
  $('userFormRole').value = user.role;
  openModal('modalUser');
}

async function handleUserFormSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const id = $('userFormId').value;

  setBusy(form, true, 'Saving...');
  const data = await api(`/admin/users/${id}`, 'PUT', {
    username: $('userFormUsername').value,
    email: $('userFormEmail').value,
    role: $('userFormRole').value
  });
  setBusy(form, false);

  if (!data.success) return showToast(data.message || 'Failed to save user.');
  closeModal('modalUser');
  window.location.reload();
}

// ==========================================
// DELETE
// ==========================================

const DELETE_URLS = {
  place: (id) => `/admin/places/${id}`,
  event: (id) => `/admin/events/${id}`,
  user: (id) => `/admin/users/${id}`,
  rejected: () => '/admin/rejected-events'
};

function confirmDelete(type, id, name) {
  activeDeletePayload = { type, id, name };
  $('deleteTargetName').textContent = `"${name}"`;
  openModal('modalDelete');
}

function purgeRejectedEvents() {
  const n = (window.ADMIN_EVENTS || []).filter(e => e.status === 'rejected').length;
  if (!n) return showToast('There are no rejected events.');
  confirmDelete('rejected', 'all', `${n} rejected event${n === 1 ? '' : 's'}`);
}

async function executeDelete() {
  if (!activeDeletePayload) return;
  const { type, id } = activeDeletePayload;
  const urlFor = DELETE_URLS[type];
  if (!urlFor) return closeModal('modalDelete');

  const data = await api(urlFor(id), 'DELETE');
  closeModal('modalDelete');

  if (!data.success) return showToast(data.message || `Failed to delete ${type}.`);
  window.location.reload();
}

// ==========================================
// ROW BUTTONS (data-action)
// ==========================================

function initActionDelegation() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;

    switch (el.dataset.action) {
      case 'toggle-place-status': togglePlaceStatus(el.dataset.id); break;
      case 'edit-place': openEditPlaceModal(el.dataset.id); break;
      case 'delete-place': confirmDelete('place', el.dataset.id, el.dataset.name); break;
      case 'edit-event': openEditEventModal(el.dataset.slug); break;
      case 'delete-event': confirmDelete('event', el.dataset.slug, el.dataset.name); break;
      case 'view-event-page': window.open('/event/' + encodeURIComponent(el.dataset.slug), '_blank'); break;
      case 'review-submission': openReviewSubmissionModal(el.dataset.slug); break;
      case 'override-booking': openOverrideBookingModal(el.dataset.id, el.dataset.status); break;
      case 'edit-user': openEditUserModal(el.dataset.id); break;
      case 'delete-user': confirmDelete('user', el.dataset.id, el.dataset.name); break;
      default: break;
    }
  });
}