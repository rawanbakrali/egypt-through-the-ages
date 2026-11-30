document.addEventListener("DOMContentLoaded", () => {
    const ERA = window.ERA_DATA || {};
    const categoryData = ERA.categoryData || {};
    const markersData = ERA.markersData || [];
    const allItems = Object.values(categoryData).flat();
    const toast = (m) => { if (window.showToast) window.showToast(m); };

    // /assets/eras/foo.jpg → /assets/eras/cards/foo.webp (small copy for cards). Other URLs are used as they are.
    function cardImageUrl(url) {
        const m = /^\/assets\/eras\/([^/]+)\.(?:jpe?g|png|avif)$/i.exec(url || '');
        return m ? `/assets/eras/cards/${m[1]}.webp` : url;
    }

    // ---------------- 1. Section tabs ----------------
    const tabs = document.querySelectorAll('.era-tabs .tab-btn');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const target = document.getElementById(tab.getAttribute('data-tab'));
            if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    });

    // ---------------- 2. Map ----------------
    const map = L.map('era-map', { center: ERA.mapCenter, zoom: ERA.mapZoom, zoomControl: false });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    cartoTiles('dark_all').addTo(map);

    let currentMarkers = [];
    let activeCity = null;
    let activeCategory = 'All Sites';

    // Markers carry no "city", so a city filter means "within ~25 km of that city"
    const CITY_RADIUS_KM = 25;
    const cityCoords = {};
    const cityNames = {};
    (ERA.cities || []).forEach(city => { cityCoords[city.key] = city.coords; cityNames[city.key] = city.name; });

    function distanceKm(a, b) {
        const rad = (x) => x * Math.PI / 180;
        const dLat = rad(b[0] - a[0]);
        const dLng = rad(b[1] - a[1]);
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
        return 2 * 6371 * Math.asin(Math.sqrt(h));
    }

    function fitToMarkers() {
        if (currentMarkers.length > 1) {
            map.fitBounds(L.featureGroup(currentMarkers).getBounds().pad(0.25));
        } else if (currentMarkers.length === 1) {
            map.setView(currentMarkers[0].getLatLng(), 12);
        } else {
            map.setView(ERA.mapCenter, ERA.mapZoom);
        }
    }

    function renderMarkers() {
        currentMarkers.forEach(m => map.removeLayer(m));
        currentMarkers = [];

        markersData.forEach(loc => {
            if (!Array.isArray(loc.coords) || loc.coords.length !== 2) return;
            if (activeCategory !== 'All Sites' && loc.category !== activeCategory) return;
            if (activeCity && cityCoords[activeCity] && distanceKm(cityCoords[activeCity], loc.coords) > CITY_RADIUS_KM) return;

            const color = ERA.markerColor;
            const icon = L.divIcon({
                className: 'custom-map-marker',
                html: `<div class="marker-pin" style="background-color:${color}; box-shadow:0 0 10px ${color}99; width:16px; height:16px; border-radius:50%; border:2px solid #050505;"></div>`,
                iconSize: [16, 16],
                iconAnchor: [8, 8]
            });

            const marker = L.marker(loc.coords, { icon }).addTo(map);
            marker.on('click', () => {
                const full = allItems.find(d => d.placeId === loc.placeId) || allItems.find(d => d.name === loc.name);
                populateDrawer(full || {
                    name: loc.name, location: loc.location, fullLocation: loc.location,
                    desc: loc.desc, image: loc.image, interactive: false, tags: [], thumbnails: []
                });
                openDrawer();
            });
            currentMarkers.push(marker);
        });
        return currentMarkers.length;
    }

    renderMarkers();
    fitToMarkers();

    // ---------------- 3. Map filters (categories + cities) ----------------
    const cityItems = document.querySelectorAll('.city-item');

    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeCategory = btn.dataset.label;

            if (activeCategory === 'All Sites') { // "All Sites" also clears the city filter
                activeCity = null;
                cityItems.forEach(c => c.classList.remove('active'));
            }
            renderMarkers();
            fitToMarkers();
        });
    });

    cityItems.forEach(item => {
        item.addEventListener('click', () => {
            const city = item.getAttribute('data-city');
            if (!cityCoords[city]) return;

            if (activeCity === city) { // click again to clear
                activeCity = null;
                item.classList.remove('active');
                renderMarkers();
                fitToMarkers();
                return;
            }

            activeCity = city;
            cityItems.forEach(c => c.classList.toggle('active', c === item));
            const count = renderMarkers();
            map.flyTo(cityCoords[city], 11, { duration: 1.2 });
            if (count === 0) toast(`No ${activeCategory === 'All Sites' ? '' : activeCategory.toLowerCase() + ' '}places listed near ${cityNames[city]} yet.`);
        });
    });

    // ---------------- 4. Drawer ----------------
    const drawer = document.getElementById('monumentDrawer');
    const overlay = document.getElementById('drawerOverlay');
    const closeBtn = document.getElementById('closeDrawerBtn');

    const drawerTabs = document.querySelectorAll('.drawer-nav-btn');
    const panelMap = {
        'Overview': document.getElementById('drawerPanelOverview'),
        'Reviews': document.getElementById('drawerPanelReviews'),
        'Gallery': document.getElementById('drawerPanelGallery'),
        'History': document.getElementById('drawerPanelHistory')
    };
    const allDrawerPanels = Object.values(panelMap);

    function showDrawerTab(name) {
        drawerTabs.forEach(t => t.classList.toggle('active', t.dataset.panel === name));
        allDrawerPanels.forEach(p => p && p.classList.remove('active'));
        if (panelMap[name]) panelMap[name].classList.add('active');
    }
    drawerTabs.forEach(tab => tab.addEventListener('click', () => showDrawerTab(tab.dataset.panel)));

    const thumbsContainerEl = document.querySelector('.drawer-thumbnails');
    if (thumbsContainerEl) {
        thumbsContainerEl.addEventListener('click', (e) => {
            const clicked = e.target.closest('img');
            const main = document.querySelector('.drawer-main-img');
            if (clicked && main) main.src = clicked.src;
        });
    }

    function openDrawer() {
        if (!drawer || !overlay) return;
        showDrawerTab('Overview');
        overlay.style.opacity = '1';
        overlay.style.pointerEvents = 'auto';
        drawer.classList.add('open');
        document.body.classList.add('drawer-open');
        document.body.style.overflow = 'hidden';
        if (window.A11y) window.A11y.open(drawer, '#closeDrawerBtn');
    }

    function closeDrawer() {
        if (!drawer || !overlay) return;
        overlay.style.opacity = '0';
        overlay.style.pointerEvents = 'none';
        drawer.classList.remove('open');
        document.body.classList.remove('drawer-open');
        document.body.style.overflow = '';
        if (window.A11y) window.A11y.close(drawer);
        // Stop the 3D tour and unload the map so nothing keeps running behind the closed drawer
        const tourFrame = document.getElementById('tour3DFrame');
        if (tourFrame) { tourFrame.src = ''; tourFrame.style.display = 'none'; }
        const mini = document.getElementById('drawerMiniMapFrame');
        if (mini) mini.src = '';
    }

    if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
    if (overlay) overlay.addEventListener('click', closeDrawer);
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !drawer || !drawer.classList.contains('open')) return;
        // If a modal or the photo viewer is open on top, Escape closes that first
        if (document.querySelector('.review-modal-overlay.is-open, .auth-modal-overlay.is-open, .gallery-lightbox-overlay.is-open')) return;
        closeDrawer();
    });

    function setText(id, text) {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    }

    function populateDrawer(item) {
        window.currentDrawerItem = item;
        const isInteractive = item.interactive !== false && !!item.placeId;

        setText('drawerTitle', item.name || '');
        setText('drawerLocation', item.fullLocation || item.location || '');
        setText('drawerDesc', item.desc || '');

        // The drawer always uses the full-quality original
        const mainImageEl = document.querySelector('.drawer-main-img');
        if (mainImageEl) {
            mainImageEl.src = safeUrl(item.image) || 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
            mainImageEl.alt = item.name || '';
        }

        // Reset whatever the previous place left behind, then load fresh data
        if (window.clearPlaceReviews) window.clearPlaceReviews();
        if (window.resetPlaceStatuses) window.resetPlaceStatuses();

        const ratingRow = document.getElementById('drawerRatingRow');
        if (ratingRow) ratingRow.style.display = isInteractive ? 'flex' : 'none';
        const actionsRow = document.getElementById('drawerActionsRow');
        if (actionsRow) actionsRow.style.display = isInteractive ? 'flex' : 'none';
        drawerTabs.forEach(t => {
            const n = t.dataset.panel;
            if (n === 'Reviews' || n === 'Gallery') t.style.display = isInteractive ? '' : 'none';
        });

        if (isInteractive) {
            if (window.refreshPlaceReviews) window.refreshPlaceReviews(item.placeId);
            if (window.refreshPlaceStatuses) window.refreshPlaceStatuses(item.placeId);
        }

        const tagsContainer = document.querySelector('.drawer-tags');
        if (tagsContainer) {
            tagsContainer.innerHTML = (item.tags || []).map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
        }

        if (thumbsContainerEl) {
            thumbsContainerEl.innerHTML = (item.thumbnails || [])
                .map(safeUrl).filter(Boolean)
                .map(t => `<img src="${escapeHtml(t)}" alt="Thumb">`).join('');
        }

        const aboutTitle = document.querySelector('.content-col .content-title');
        if (aboutTitle) aboutTitle.textContent = `About ${item.name || ''}`;
        const aboutText = document.querySelector('.content-col .content-text');
        if (aboutText) aboutText.textContent = item.desc || '';

        setText('drawerHistoryText', item.history || item.desc || '');

        const qf = item.quickFacts || {};
        const labels = item.interactive === false
            ? ['Practiced', 'Origin', 'Style', 'Type']
            : ['Built', 'Founder', 'Architectural Style', 'Function'];
        const quickFactsList = document.querySelector('.quick-facts');
        if (quickFactsList) {
            quickFactsList.innerHTML = `
                <li><span class="fact-icon">⏱</span> <strong>${labels[0]}:</strong> ${escapeHtml(qf.built || '—')}</li>
                <li><span class="fact-icon">👤</span> <strong>${labels[1]}:</strong> ${escapeHtml(qf.founder || '—')}</li>
                <li><span class="fact-icon">🏛</span> <strong>${labels[2]}:</strong> ${escapeHtml(qf.style || '—')}</li>
                <li><span class="fact-icon">📌</span> <strong>${labels[3]}:</strong> ${escapeHtml(qf.function || '—')}</li>
            `;
        }

        const vi = item.visitorInfo || {};
        const infoGroups = document.querySelectorAll('.info-group p');
        if (infoGroups.length >= 4) {
            infoGroups[0].textContent = vi.hours || '—';
            infoGroups[1].textContent = vi.bestTime || '—';
            infoGroups[2].textContent = vi.dressCode || '—';
            infoGroups[3].textContent = vi.entryFee || '—';
        }

        // 3D tour
        const tourPlayOverlay = document.getElementById('tourPlayOverlay');
        const tour3DFrame = document.getElementById('tour3DFrame');
        const tourComingSoon = document.getElementById('tourComingSoon');
        if (tourPlayOverlay && tour3DFrame) {
            tour3DFrame.style.display = 'none';
            tour3DFrame.src = '';
            if (item.embed3D) {
                tourPlayOverlay.style.display = 'flex';
                if (tourComingSoon) tourComingSoon.style.display = 'none';
                tourPlayOverlay.onclick = () => {
                    tour3DFrame.src = item.embed3D;
                    tour3DFrame.style.display = 'block';
                    tourPlayOverlay.style.display = 'none';
                };
            } else {
                tourPlayOverlay.style.display = 'none';
                if (tourComingSoon) tourComingSoon.style.display = 'flex';
            }
        }

        // Mini map
        const miniMapFrame = document.getElementById('drawerMiniMapFrame');
        const miniMapLink = document.getElementById('drawerMiniMapLink');
        if (miniMapFrame && miniMapLink) {
            const query = encodeURIComponent(`${item.name || ''}, ${item.fullLocation || item.location || ''}`);
            miniMapFrame.src = `https://maps.google.com/maps?q=${query}&output=embed`;
            miniMapLink.href = `https://www.google.com/maps/search/?api=1&query=${query}`;
        }
                // Street View: opens Google's own viewer in a new tab (no API key needed)
        const streetLink = document.getElementById('drawerStreetViewLink');
        if (streetLink) {
            const c = item.coords;
            const ok = Array.isArray(c) && c.length === 2 && c.every(Number.isFinite);
            streetLink.hidden = !ok;
            if (ok) streetLink.href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${c[0]},${c[1]}`;
        }
    }

    // ---------------- 5. Category grid ----------------
    const categoryCards = document.querySelectorAll('.feature-card-vertical');
    const dynamicGridContainer = document.getElementById('dynamic-grid-container');
    const dynamicGrid = document.getElementById('dynamicGrid');
    const dynamicGridTitle = document.getElementById('dynamicGridTitle');
    const locationFilterStrip = document.getElementById('locationFilterStrip');

    let activeGridCategory = null;
    let activeLocationFilter = 'All';

    function syncGridHeight() {
        dynamicGridContainer.style.maxHeight = dynamicGridContainer.scrollHeight + 'px';
    }
    window.addEventListener('resize', () => { if (activeGridCategory) syncGridHeight(); });

    function renderLocationFilters(category) {
        activeLocationFilter = 'All'; // always reset, even when the strip is hidden
        const items = categoryData[category] || [];
        const uniqueLocations = new Set(items.map(item => item.location));

        if (uniqueLocations.size <= 1) {
            locationFilterStrip.classList.remove('active');
            locationFilterStrip.innerHTML = '';
            return;
        }

        locationFilterStrip.innerHTML = '';
        ['All', ...uniqueLocations].forEach(loc => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'location-filter-btn' + (loc === 'All' ? ' active' : '');
            btn.textContent = loc;
            btn.addEventListener('click', () => {
                activeLocationFilter = loc;
                locationFilterStrip.querySelectorAll('.location-filter-btn').forEach(b => b.classList.toggle('active', b === btn));
                renderFilteredCards(category);
            });
            locationFilterStrip.appendChild(btn);
        });
        locationFilterStrip.classList.add('active');
    }

    function renderFilteredCards(category) {
        const items = categoryData[category] || [];
        const filtered = activeLocationFilter === 'All' ? items : items.filter(i => i.location === activeLocationFilter);
        renderCardsIntoGrid(filtered);
        syncGridHeight();
    }

    function renderCardsIntoGrid(items) {
        dynamicGrid.innerHTML = '';

        if (items.length === 0) {
            const empty = document.createElement('p');
            empty.className = 'dynamic-grid-empty';
            empty.textContent = 'No places have been published in this category yet.';
            dynamicGrid.appendChild(empty);
            return;
        }

        items.forEach(item => {
            const card = document.createElement('div');
            card.className = 'dynamic-card';
            card.tabIndex = 0;
            card.setAttribute('role', 'button');

            // Cards use the small copy; if it doesn't exist yet, fall back to the original
            const image = document.createElement('img');
            image.className = 'dynamic-card-image';
            image.alt = '';
            image.decoding = 'async';
            const full = safeUrl(item.image) || '';
            const small = cardImageUrl(full);
            let triedFull = false;
            const markLoaded = () => image.classList.add('is-loaded');
            image.addEventListener('load', markLoaded);
            image.addEventListener('error', () => {
                if (!triedFull && small !== full) { triedFull = true; image.src = full; } else markLoaded();
            });
            image.src = small;
            if (image.complete) markLoaded();

            const info = document.createElement('div');
            info.className = 'dynamic-card-info';
            const title = document.createElement('h4');
            title.textContent = item.name;
            const meta = document.createElement('div');
            meta.className = 'dynamic-card-meta';
            const loc = document.createElement('span');
            loc.textContent = item.location;

            meta.appendChild(loc);
            info.append(title, meta);
            card.append(image, info);

            const open = () => { populateDrawer(item); openDrawer(); };
            card.addEventListener('click', open);
            card.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
            });
            dynamicGrid.appendChild(card);
        });
    }

    function injectCategory(category) {
        renderLocationFilters(category);
        renderFilteredCards(category);
    }

    function collapseGrid() {
        dynamicGridContainer.classList.remove('visible');
        dynamicGridContainer.style.maxHeight = '0px';
        categoryCards.forEach(c => c.classList.remove('active-category'));
        activeGridCategory = null;
    }

    function scrollToGrid() {
        requestAnimationFrame(() => dynamicGridContainer.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }

    function switchCategory(category, cardEl) {
        if (activeGridCategory === category) { collapseGrid(); return; } // click again to close

        categoryCards.forEach(c => c.classList.remove('active-category'));
        cardEl.classList.add('active-category');

        const isFirstOpen = activeGridCategory === null;
        activeGridCategory = category;

        const info = (ERA.categories || []).find(c => c.key === category);
        dynamicGridTitle.textContent = info ? info.label : '';

        if (isFirstOpen) {
            injectCategory(category);
            dynamicGridContainer.classList.add('visible');
            syncGridHeight();
            scrollToGrid();
        } else {
            dynamicGrid.classList.add('swapping');
            setTimeout(() => {
                injectCategory(category);
                dynamicGrid.classList.remove('swapping');
                syncGridHeight();
                scrollToGrid();
            }, 150);
        }
    }

    categoryCards.forEach(card => {
        card.addEventListener('click', () => {
            const category = card.getAttribute('data-category');
            if (category) switchCategory(category, card);
        });
    });

    // ---------------- 6. Deep link: /era/<slug>?openPlace=<name> ----------------
    (function openPlaceFromQueryParam() {
        const params = new URLSearchParams(window.location.search);
        const targetName = params.get('openPlace');
        if (!targetName) return;

        const normalized = targetName.trim().toLowerCase();
        let matchedCategory = null;
        let matchedItem = null;

        for (const [categoryKey, items] of Object.entries(categoryData)) {
            const found = items.find(item => item.name.trim().toLowerCase() === normalized);
            if (found) { matchedCategory = categoryKey; matchedItem = found; break; }
        }
        if (!matchedItem) return; // not found / unpublished: stay on the normal era page

        const cardEl = document.querySelector(`.feature-card-vertical[data-category="${matchedCategory}"]`);
        if (cardEl) switchCategory(matchedCategory, cardEl);

        populateDrawer(matchedItem);
        openDrawer();

        params.delete('openPlace');
        const cleanQuery = params.toString();
        window.history.replaceState({}, '', window.location.pathname + (cleanQuery ? `?${cleanQuery}` : '') + window.location.hash);
    })();

    // ---------------- 7. Review button + keyboard support for div cards ----------------
    const reviewBtn = document.getElementById('drawerReviewBtn');
    if (reviewBtn) {
        reviewBtn.addEventListener('click', () => {
            const item = window.currentDrawerItem;
            if (item && item.placeId && window.openReviewModal) window.openReviewModal('place', item.placeId);
        });
    }

    document.querySelectorAll('.feature-card-vertical, .city-item').forEach(el => {
        el.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); }
        });
    });

    // ---------------- 8. Warm the cache: load small card images while the page is idle ----------------
    window.addEventListener('load', () => {
        const conn = navigator.connection;
        if (conn && (conn.saveData || /2g/.test(conn.effectiveType || ''))) return;
        const urls = [...new Set(allItems.map(i => cardImageUrl(safeUrl(i.image))).filter(Boolean))];
        const run = () => urls.forEach(u => { const im = new Image(); im.decoding = 'async'; im.src = u; });
        if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 4000 }); else setTimeout(run, 2000);
    });
});