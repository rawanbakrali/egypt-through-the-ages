(function () {
  const overlay = document.getElementById('reviewModalOverlay');
  const dialog = document.getElementById('reviewModal');
  const closeBtn = document.getElementById('reviewModalClose');
  const cancelBtn = document.getElementById('reviewCancelBtn');
  const saveBtn = document.getElementById('reviewSaveBtn');
  const stars = document.querySelectorAll('.review-star');
  const starContainer = document.getElementById('reviewStarRating');
  const textarea = document.getElementById('reviewTextarea');
  const imageInput = document.getElementById('reviewImageInput');
  const previewGrid = document.getElementById('reviewImagePreviewGrid');
  const tagInput = document.getElementById('reviewTagInput');
  const tagChipsContainer = document.getElementById('reviewTagChips');

  const MAX_TAGS = 10;
  const MAX_PHOTOS = 6;

  let currentRating = 0;
  let activeSubject = { type: 'place', id: null };  // what the review MODAL is writing about
  let viewedSubject = { type: null, id: null };     // whose reviews are currently SHOWN
  let uploadedFiles = [];                           // { file, dataUrl } (dataUrl only for preview)
  let reviewTags = [];

  const galleryGrid = document.getElementById('galleryGrid');
  const galleryEmptyMessage = document.getElementById('galleryEmptyMessage');
  const toast = (msg) => { if (window.showToast) window.showToast(msg); };

  const shortDate = (iso) => iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const fullDate = (iso) => iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' }) : '';

  // ---------- Load + render reviews for a place or event ----------
  async function refreshReviews(type, id) {
    viewedSubject = { type, id };
    try {
      const res = await fetch(`/reviews/${type}/${encodeURIComponent(id)}`);
      const data = await res.json();
      if (!data.success) return;
      if (viewedSubject.type !== type || viewedSubject.id !== id) return; // user already moved on

      renderRating(data.summary);
      renderReviewList(data.reviews);
      renderGalleryFromReviews(data.reviews);
    } catch (err) {
      console.error('Failed to load reviews:', err);
    }
  }
  window.refreshPlaceReviews = (placeId) => refreshReviews('place', placeId);
  window.refreshEventReviews = (eventId) => refreshReviews('event', eventId);

  // Called by the drawer when it switches place: wipes the old place's reviews/gallery/rating
  window.clearPlaceReviews = function () {
    viewedSubject = { type: null, id: null }; // also makes any still-loading response get ignored
    renderRating(null);
    renderReviewList([]);
    renderGalleryFromReviews([]);
  };

  function renderRating(summary) {
    const starsEl = document.querySelector('.stars');
    const ratingTextEl = document.querySelector('.rating-text');
    if (!starsEl || !ratingTextEl) return;

    if (summary) {
      const rounded = Math.round(summary.average);
      starsEl.innerText = '★★★★★'.slice(0, rounded) + '☆☆☆☆☆'.slice(0, 5 - rounded);
      ratingTextEl.innerText = `${summary.average.toFixed(1)} (${summary.count} review${summary.count === 1 ? '' : 's'})`;
    } else {
      starsEl.innerText = '☆☆☆☆☆';
      ratingTextEl.innerText = 'No ratings yet';
    }
  }

  function renderReviewList(reviews) {
    const reviewList = document.getElementById('reviewList');
    const reviewEmptyMessage = document.getElementById('reviewEmptyMessage');
    if (!reviewList) return;

    reviewList.querySelectorAll('.review-card').forEach(card => card.remove());

    if (reviews.length === 0) {
      if (reviewEmptyMessage) reviewEmptyMessage.style.display = 'block';
      return;
    }
    if (reviewEmptyMessage) reviewEmptyMessage.style.display = 'none';

    reviews.forEach((review) => {
      const username = review.username || 'Unknown';
      const rating = Math.max(0, Math.min(5, Number(review.rating) || 0));
      const starsFilled = '★'.repeat(rating) + '☆'.repeat(5 - rating);

      const card = document.createElement('div');
      card.className = 'review-card';
      // Every user-controlled value goes through escapeHtml
      card.innerHTML = `
        <div class="review-card-header">
          <div class="review-avatar">${escapeHtml(username.slice(0, 2).toUpperCase())}</div>
          <div class="review-card-meta">
            <h4>${escapeHtml(username)}</h4>
            <span class="review-card-stars">${starsFilled}</span>
            <time class="review-card-date" datetime="${escapeHtml(review.createdAt || '')}" title="${escapeHtml(fullDate(review.createdAt))}">${escapeHtml(shortDate(review.createdAt))}</time>
          </div>
        </div>
        <div class="review-card-tags">
          ${(review.tags || []).map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}
        </div>
        <p class="review-card-text">${escapeHtml(review.reviewText || '(No written review provided.)')}</p>
      `;

      const photos = (review.images || []).map(safeUrl).filter(Boolean);
      if (photos.length > 0) {
        const wrap = document.createElement('div');
        wrap.className = 'review-card-photos';
        photos.forEach(url => {
          const img = document.createElement('img');
          img.className = 'review-card-photo';
          img.src = url;
          img.alt = `Photo from ${username}'s review`;
          img.addEventListener('click', () => openLightbox(url));
          wrap.appendChild(img);
        });
        card.appendChild(wrap);
      }

      // Own review → delete; admins can also remove anyone's (moderation)
      const isOwnReview = window.CURRENT_USER_ID && review.ownerId === window.CURRENT_USER_ID;
      const isAdminModerator = window.CURRENT_USER_ID && window.CURRENT_USER_ROLE === 'admin' && !isOwnReview;

      if (isOwnReview || isAdminModerator) {
        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'review-delete-btn' + (isAdminModerator ? ' review-delete-btn--admin' : '');
        deleteBtn.textContent = isOwnReview ? 'Delete my review' : 'Remove review (admin)';
        deleteBtn.addEventListener('click', () => deleteReview(review.id, isAdminModerator));
        card.appendChild(deleteBtn);
      }

      reviewList.appendChild(card);
    });
  }

  async function deleteReview(reviewId, isModeration) {
    const confirmMessage = isModeration
      ? "Remove this user's review as an admin? This cannot be undone."
      : 'Delete this review? This cannot be undone.';
    if (!confirm(confirmMessage)) return;
    try {
      const res = await fetch(`/reviews/${encodeURIComponent(reviewId)}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        if (viewedSubject.id) refreshReviews(viewedSubject.type, viewedSubject.id);
      } else {
        toast(data.message || 'Failed to delete review.');
      }
    } catch (err) {
      toast('Network error — could not delete review.');
    }
  }

  function renderGalleryFromReviews(reviews) {
    if (!galleryGrid) return;
    galleryGrid.querySelectorAll('img').forEach(img => img.remove());

    const allImages = reviews.flatMap(r => r.images || []).map(safeUrl).filter(Boolean);
    if (allImages.length === 0) {
      if (galleryEmptyMessage) galleryEmptyMessage.style.display = 'block';
      return;
    }
    if (galleryEmptyMessage) galleryEmptyMessage.style.display = 'none';

    allImages.forEach(url => {
      const img = document.createElement('img');
      img.src = url;
      img.alt = 'User-submitted review photo';
      img.addEventListener('click', () => openLightbox(url));
      galleryGrid.appendChild(img);
    });
  }

  // ---------- Photo viewer ----------
  const lightboxOverlay = document.getElementById('galleryLightboxOverlay');
  const lightboxImg = document.getElementById('galleryLightboxImg');
  const lightboxClose = document.getElementById('galleryLightboxClose');

  function openLightbox(src) {
    if (!lightboxOverlay || !lightboxImg) return;
    lightboxImg.src = src;
    lightboxOverlay.classList.add('is-open');
  }
  function closeLightbox() {
    if (lightboxOverlay) lightboxOverlay.classList.remove('is-open');
  }
  if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
  if (lightboxOverlay) {
    lightboxOverlay.addEventListener('click', (e) => { if (e.target === lightboxOverlay) closeLightbox(); });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lightboxOverlay && lightboxOverlay.classList.contains('is-open')) closeLightbox();
  });

  // ---------- Review modal ----------
  function openReviewModal(type, id) {
    activeSubject = { type, id };
    currentRating = 0;
    textarea.value = '';
    uploadedFiles = [];
    reviewTags = [];
    renderImagePreviews();
    renderTagChips();
    tagInput.value = '';
    updateStars(0);
    overlay.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    if (window.A11y) window.A11y.open(dialog);
  }
  window.openReviewModal = openReviewModal;

  function closeReviewModal() {
    if (!overlay.classList.contains('is-open')) return;
    overlay.classList.remove('is-open');
    document.body.style.overflow = document.querySelector('.monument-drawer.open') ? 'hidden' : '';
    if (window.A11y) window.A11y.close(dialog);
  }

  function renderImagePreviews() {
    previewGrid.innerHTML = '';
    uploadedFiles.forEach((item, index) => {
      if (!item.dataUrl) return; // still being read
      const el = document.createElement('div');
      el.className = 'review-image-preview-item';
      el.innerHTML = `
        <img src="${item.dataUrl}" alt="Review photo preview">
        <button type="button" class="review-image-remove-btn" data-index="${index}" aria-label="Remove photo">&times;</button>
      `;
      previewGrid.appendChild(el);
    });
  }

  imageInput.addEventListener('change', (e) => {
    const files = Array.from(e.target.files);
    const room = MAX_PHOTOS - uploadedFiles.length;
    if (files.length > room) toast(`You can attach up to ${MAX_PHOTOS} photos.`);

    files.slice(0, Math.max(room, 0)).forEach((file) => {
      const item = { file, dataUrl: '' };
      uploadedFiles.push(item);
      const reader = new FileReader();
      reader.onload = (event) => {
        item.dataUrl = event.target.result;
        renderImagePreviews();
      };
      reader.readAsDataURL(file);
    });
    imageInput.value = '';
  });

  previewGrid.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('.review-image-remove-btn');
    if (!removeBtn) return;
    uploadedFiles.splice(parseInt(removeBtn.dataset.index, 10), 1);
    renderImagePreviews();
  });

  function renderTagChips() {
    tagChipsContainer.innerHTML = '';
    reviewTags.forEach((tag, index) => {
      const chip = document.createElement('span');
      chip.className = 'review-tag-chip';
      chip.appendChild(document.createTextNode(tag + ' ')); // text node: never parsed as HTML

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'review-tag-remove-btn';
      btn.dataset.index = index;
      btn.setAttribute('aria-label', 'Remove tag');
      btn.innerHTML = '&times;';
      chip.appendChild(btn);

      tagChipsContainer.appendChild(chip);
    });
  }

  function addTagFromInput() {
    const value = tagInput.value.trim().replace(/,$/, '').slice(0, 30);
    if (value && !reviewTags.includes(value)) {
      if (reviewTags.length >= MAX_TAGS) {
        toast(`You can add up to ${MAX_TAGS} tags.`);
      } else {
        reviewTags.push(value);
        renderTagChips();
      }
    }
    tagInput.value = '';
  }

  tagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTagFromInput();
    } else if (e.key === 'Backspace' && tagInput.value === '' && reviewTags.length > 0) {
      reviewTags.pop();
      renderTagChips();
    }
  });

  tagChipsContainer.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('.review-tag-remove-btn');
    if (!removeBtn) return;
    reviewTags.splice(parseInt(removeBtn.dataset.index, 10), 1);
    renderTagChips();
  });

  function updateStars(rating) {
    stars.forEach((star) => {
      star.classList.toggle('is-filled', parseInt(star.dataset.value, 10) <= rating);
    });
  }
  stars.forEach((star) => {
    star.addEventListener('click', () => {
      currentRating = parseInt(star.dataset.value, 10);
      updateStars(currentRating);
    });
    star.addEventListener('mouseenter', () => updateStars(parseInt(star.dataset.value, 10)));
  });
  starContainer.addEventListener('mouseleave', () => updateStars(currentRating));

  closeBtn.addEventListener('click', closeReviewModal);
  cancelBtn.addEventListener('click', closeReviewModal);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeReviewModal(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay.classList.contains('is-open')) closeReviewModal();
  });

  // ---------- Save: upload photos (shrunk first), then create the review ----------
  saveBtn.addEventListener('click', async () => {
    if (currentRating === 0) {
      toast('Please select a star rating before saving.');
      return;
    }
    if (!activeSubject.id) return;
    if (tagInput.value.trim()) addTagFromInput();

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
      const imageUrls = [];
      let failedUploads = 0;
      let lastUploadError = '';

      for (const item of uploadedFiles) {
        const prepared = window.prepareImageForUpload ? await window.prepareImageForUpload(item.file) : item.file;
        const formData = new FormData();
        formData.append('image', prepared);
        try {
          const uploadRes = await fetch('/upload', { method: 'POST', body: formData });
          const uploadData = await uploadRes.json();
          if (uploadData.success) {
            imageUrls.push(uploadData.url);
          } else {
            failedUploads++;
            lastUploadError = uploadData.message || '';
          }
        } catch (err) {
          failedUploads++;
        }
      }

      const payload = { rating: currentRating, reviewText: textarea.value.trim(), tags: reviewTags, images: imageUrls };
      if (activeSubject.type === 'event') payload.eventId = activeSubject.id;
      else payload.placeId = activeSubject.id;

      const res = await fetch('/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (!data.success) {
        toast(data.message || 'Failed to save review.');
        return;
      }

      closeReviewModal();
      refreshReviews(activeSubject.type, activeSubject.id);
      if (failedUploads > 0) {
        toast(`Review saved, but ${failedUploads} photo${failedUploads === 1 ? '' : 's'} couldn't be uploaded${lastUploadError ? ': ' + lastUploadError : '.'}`);
      }
    } catch (err) {
      toast('Network error — could not save review.');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Review';
    }
  });
})();