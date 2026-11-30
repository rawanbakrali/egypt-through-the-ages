document.addEventListener('DOMContentLoaded', () => {
  initFilters();
  initSubmissionModal();
  initBookingActions();
  initEventsOverviewMap();
});

const EVENT_TYPE_COLOR = { official: '#F5F5F5', business: '#2563EB', community: '#16A34A' };

function markerIcon(color) {
  return L.divIcon({
    className: 'event-marker',
    html: `<span style="display:block;width:14px;height:14px;border-radius:50%;background:${color};border:2px solid #050505;box-shadow:0 0 0 2px rgba(255,255,255,0.25);"></span>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7]
  });
}

function grayscaleTileLayer() {
  return cartoTiles('light_all');
}

/* ---------- Events list: overview map of all pins ---------- */
function initEventsOverviewMap() {
  const mapEl = document.getElementById('eventsMap');
  const dataEl = document.getElementById('eventsMapData');
  if (!mapEl || !dataEl || typeof L === 'undefined') return;

  const events = JSON.parse(dataEl.textContent);
  if (!events.length) return;

  const map = L.map(mapEl, { scrollWheelZoom: false }).setView([26.8, 30.8], 6);
  grayscaleTileLayer().addTo(map);
  mapEl.classList.add('map-grayscale');

  const markers = events.map(event =>
    L.marker([event.coordinates.lat, event.coordinates.lng], { icon: markerIcon(EVENT_TYPE_COLOR[event.type] || '#8A8A8A') })
      .addTo(map)
      .bindPopup(`
        <strong>${escapeHtml(event.title)}</strong><br>
        <a href="/event/${encodeURIComponent(event.slug)}">View event &rarr;</a><br>
        <a href="https://www.google.com/maps/dir/?api=1&destination=${event.coordinates.lat},${event.coordinates.lng}" target="_blank" rel="noopener noreferrer">Directions in Google Maps &rarr;</a>
      `)
  );

  if (markers.length > 1) map.fitBounds(L.featureGroup(markers).getBounds().pad(0.3));
}

/* ---------- Events list: filter pills ---------- */
function initFilters() {
  const filterGroup = document.getElementById('typeFilters');
  const grid = document.getElementById('eventsGrid');
  const emptyState = document.getElementById('eventsEmpty');
  if (!filterGroup || !grid) return;

  filterGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-pill');
    if (!btn) return;

    filterGroup.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('is-active'));
    btn.classList.add('is-active');

    const filter = btn.dataset.filter;
    let visibleCount = 0;
    grid.querySelectorAll('.event-card').forEach(card => {
      const matches = filter === 'all' || card.dataset.type === filter;
      card.style.display = matches ? '' : 'none';
      if (matches) visibleCount++;
    });

    if (emptyState) emptyState.hidden = visibleCount > 0;
  });
}

/* ---------- Submit an Event modal ---------- */
function initSubmissionModal() {
  const overlay = document.getElementById('submitEventOverlay');
  if (!overlay) return;

  const dialog = overlay.querySelector('.modal');
  const openBtn = document.getElementById('openSubmitEvent');
  const emptyLink = document.getElementById('eventsEmptySubmitLink');
  const closeBtn = document.getElementById('submitEventClose');
  const cancelBtn = document.getElementById('submitEventCancel');
  const form = document.getElementById('submitEventForm');
  const successMsg = document.getElementById('submitEventSuccess');
  const errorBox = document.getElementById('submitEventError');
  const businessOnlyFields = overlay.querySelectorAll('[data-business-only]');
  const toggleBtns = overlay.querySelectorAll('.type-toggle-btn');
  const locationInput = document.getElementById('submitEventLocation');
  const mapFrame = document.getElementById('submitMapFrame');
  const mapLink = document.getElementById('submitMapLink');
  const dateInput = form.elements['date'];
  const endInput = form.elements['endDate'];

  // Egypt's calendar day/time, so "today" doesn't depend on the visitor's own time zone
  const cairoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const cairoNowTime = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  }

  // Live Google map: updates 0.6s after the person stops typing
  let mapTimer = null;
  function updateMapPreview() {
    clearTimeout(mapTimer);
    mapTimer = setTimeout(() => {
      const q = locationInput.value.trim();
      if (q.length < 3) { mapFrame.removeAttribute('src'); mapLink.hidden = true; return; }
      mapFrame.src = `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=15&output=embed`;
      mapLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
      mapLink.hidden = false;
    }, 600);
  }
  locationInput.addEventListener('input', updateMapPreview);

  // The end date can't be earlier than the start date
  dateInput.addEventListener('change', () => {
    endInput.min = dateInput.value || cairoToday();
    if (endInput.value && endInput.value < endInput.min) endInput.value = '';
  });

  const open = () => {
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
    dateInput.min = cairoToday(); // the date picker greys out past days
    endInput.min = cairoToday();
    showError('');
    if (window.A11y) window.A11y.open(dialog);
  };
  const close = () => {
    if (overlay.hidden) return;
    overlay.hidden = true;
    document.body.style.overflow = '';
    form.reset();
    form.hidden = false;
    successMsg.hidden = true;
    mapFrame.removeAttribute('src');
    mapLink.hidden = true;
    showError('');
    if (window.A11y) window.A11y.close(dialog);
  };

  openBtn?.addEventListener('click', open);
  emptyLink?.addEventListener('click', (e) => { e.preventDefault(); open(); });
  closeBtn?.addEventListener('click', close);
  cancelBtn?.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  toggleBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      toggleBtns.forEach(b => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      const isBusiness = btn.dataset.submissionType === 'business';
      businessOnlyFields.forEach(field => { field.style.display = isBusiness ? '' : 'none'; });
    });
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError('');

    const activeToggle = overlay.querySelector('.type-toggle-btn.is-active');
    const submissionType = activeToggle ? activeToggle.dataset.submissionType : 'business';
    const formData = new FormData(form);

    // Same rules as the server, so the person gets the message immediately
    const date = formData.get('date');
    const endDate = formData.get('endDate') || '';
    const time = formData.get('time');
    if (date < cairoToday()) return showError('The event date cannot be in the past.');
    if (date === cairoToday() && time <= cairoNowTime()) return showError('Please choose a time later today.');
    if (endDate && endDate < date) return showError('The end date cannot be before the start date.');

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting…';

    try {
      let imageUrl = null;
      const rawImage = formData.get('images');
      if (rawImage && rawImage.size > 0) {
        const imageFile = window.prepareImageForUpload ? await window.prepareImageForUpload(rawImage) : rawImage;
        const uploadForm = new FormData();
        uploadForm.append('image', imageFile);
        try {
          const uploadRes = await fetch('/upload', { method: 'POST', body: uploadForm });
          const uploadData = await uploadRes.json();
          if (uploadData.success) imageUrl = uploadData.url;
          else showError((uploadData.message || 'Image upload failed') + ' — submitting without it.');
        } catch (err) {
          showError('Image not uploaded — submitting without it.');
        }
      }

      const res = await fetch('/events/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionType,
          title: formData.get('title'),
          description: formData.get('description'),
          date,
          endDate: endDate || null,
          time,
          location: formData.get('location'),
          category: formData.get('category'),
          ticketUrl: formData.get('ticketUrl') || null,
          image: imageUrl
        })
      });
      const data = await res.json();

      if (data.success) {
        form.hidden = true;
        successMsg.hidden = false;
      } else {
        showError(data.message || 'Something went wrong submitting your event.');
      }
    } catch (err) {
      showError('Network error — could not submit your event.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Submit for review';
    }
  });
}

/* ---------- Single event page: booking actions ---------- */
function initBookingActions() {
  const card = document.querySelector('.booking-card');
  if (!card) return;

  const eventId = card.dataset.eventId;
  const interestedBtn = card.querySelector('[data-action="interested"]');
  const attendBtn = card.querySelector('[data-action="attend"]');
  const markAttendedBtn = card.querySelector('[data-action="mark-attended"]');
  const leaveReviewBtn = card.querySelector('[data-action="leave-review"]');
  const attendedBadge = card.querySelector('[data-role="attended-badge"]');
  const toast = (m) => { if (window.showToast) window.showToast(m); };

  // Returns { status } on success (null when toggled off), or null on failure
  async function setBookingStatus(status) {
    try {
      const res = await fetch('/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId, status })
      });
      const data = await res.json();
      if (!data.success) {
        toast(data.message || 'Something went wrong.');
        return null;
      }
      return { status: data.status };
    } catch (err) {
      toast('Network error — could not update booking.');
      return null;
    }
  }

  function paint(btn, active, onText, offText) {
    if (!btn) return;
    btn.textContent = active ? onText : offText;
    btn.classList.toggle('is-active', active);
  }

  // "Interested" and "Attending" are mutually exclusive. A failed request changes nothing on screen.
  interestedBtn?.addEventListener('click', async () => {
    const result = await setBookingStatus('interested');
    if (!result) return;
    paint(interestedBtn, result.status === 'interested', '✓ Interested', "I'm Interested");
    paint(attendBtn, false, '✓ Attending', "I'll Attend");
  });

  attendBtn?.addEventListener('click', async () => {
    const result = await setBookingStatus('attending');
    if (!result) return;
    paint(attendBtn, result.status === 'attending', '✓ Attending', "I'll Attend");
    paint(interestedBtn, false, '✓ Interested', "I'm Interested");
  });

  markAttendedBtn?.addEventListener('click', async () => {
    const result = await setBookingStatus('attended');
    if (result && result.status === 'attended') {
      markAttendedBtn.hidden = true;
      if (interestedBtn) interestedBtn.hidden = true;
      if (attendBtn) attendBtn.hidden = true;
      if (leaveReviewBtn) leaveReviewBtn.hidden = false;
      if (attendedBadge) attendedBadge.hidden = false;
      toast("Marked as attended — you'll see it on your profile.");
    }
  });

  leaveReviewBtn?.addEventListener('click', () => {
    if (window.openReviewModal) window.openReviewModal('event', eventId);
  });

  if (window.refreshEventReviews) window.refreshEventReviews(eventId);
}