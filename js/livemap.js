/* ==========================================================================
   FleetPulse Detailed Live Fleet Map & Indian Highway Route Tracker
   ========================================================================== */

(function (global) {
  'use strict';

  const Store = global.FleetStore;
  const UI = global.FleetUI;
  const Sound = global.FleetSound;

  const SVG_W = 740;
  const SVG_H = 780;
  const BOUNDS = {
    minLat: 6.2,
    maxLat: 37.6,
    minLng: 67.2,
    maxLng: 97.8
  };

  // Detailed India geographic perimeter (lat, lng)
  const INDIA_BOUNDARY = [
    [35.5, 74.0], [36.8, 74.5], [37.1, 75.3], [36.2, 76.7], [35.4, 78.2],
    [34.3, 79.1], [33.1, 78.8], [32.3, 78.9], [31.3, 78.5], [30.8, 79.8],
    [29.9, 80.9], [28.8, 81.1], [27.9, 82.8], [27.4, 84.5], [26.8, 86.4],
    [26.5, 88.0], [27.3, 88.2], [27.9, 88.8], [27.2, 89.2], [26.8, 90.3],
    [26.9, 91.8], [27.7, 92.8], [28.7, 94.4], [29.1, 95.8], [28.3, 96.9],
    [27.2, 97.3], [26.2, 95.4], [24.8, 94.7], [23.6, 93.4], [22.1, 93.0],
    [23.5, 92.2], [24.2, 91.3], [25.1, 90.0], [25.2, 88.9], [24.2, 88.6],
    [22.4, 89.0], [21.6, 87.6], [20.7, 86.9], [19.6, 85.4], [18.5, 84.1],
    [17.5, 83.1], [16.5, 82.1], [15.5, 80.2], [13.9, 80.2], [12.6, 80.2],
    [11.2, 79.8], [10.2, 79.8], [9.2, 79.1], [8.1, 77.5], [8.9, 76.6],
    [10.1, 76.2], [11.6, 75.5], [13.0, 74.8], [14.8, 74.1], [16.2, 73.5],
    [18.1, 73.0], [19.1, 72.8], [20.5, 72.8], [21.6, 72.5], [21.1, 71.7],
    [20.7, 70.9], [21.6, 69.6], [22.4, 69.0], [23.0, 68.7], [23.7, 68.5],
    [24.1, 68.9], [24.5, 70.8], [25.6, 70.2], [26.9, 69.6], [27.9, 70.5],
    [29.3, 72.4], [30.3, 73.9], [31.6, 74.6], [32.7, 74.5], [33.8, 73.8],
    [34.6, 73.8]
  ];

  const SRI_LANKA = [
    [9.6, 80.1], [8.8, 81.2], [7.2, 81.8], [6.0, 80.5], [7.1, 79.8], [8.7, 79.9]
  ];

  // Internal regional corridors/state dividers for cartographic detail
  const REGION_BORDERS = [
    [[24.5, 70.8], [25.0, 72.8], [23.8, 74.2], [22.0, 74.4], [20.5, 72.8]], // Gujarat
    [[29.9, 74.0], [28.3, 76.2], [26.8, 77.6], [24.6, 76.8], [23.8, 74.2]], // Rajasthan
    [[21.6, 72.5], [21.4, 76.2], [21.2, 79.8], [18.8, 80.2], [17.8, 77.5], [16.0, 74.4], [15.7, 73.7]], // Maharashtra
    [[26.8, 77.6], [25.4, 80.8], [24.1, 82.8], [22.3, 81.8], [21.4, 76.2]], // Madhya Pradesh
    [[29.8, 77.6], [28.6, 79.8], [27.2, 83.2], [25.2, 83.8], [25.4, 80.8], [26.8, 77.6]], // UP
    [[18.8, 80.2], [17.2, 81.2], [15.9, 79.6], [16.2, 77.4], [17.8, 77.5]], // Telangana
    [[16.0, 74.4], [17.8, 77.5], [16.2, 77.4], [14.2, 77.8], [12.5, 77.7], [11.9, 75.7], [14.8, 74.1]], // Karnataka
    [[13.9, 80.2], [12.5, 77.7], [10.6, 76.9], [8.1, 77.5]], // Tamil Nadu / Kerala split
    [[24.2, 83.8], [24.6, 87.8], [22.4, 87.4], [21.6, 87.6]], // West Bengal / Jharkhand
    [[22.3, 81.8], [21.6, 87.6], [18.5, 84.1], [18.8, 80.2]] // Odisha / Chhattisgarh
  ];

  const REGION_LABELS = [
    { name: 'RAJASTHAN', lat: 26.8, lng: 73.6 },
    { name: 'GUJARAT', lat: 22.6, lng: 71.5 },
    { name: 'UTTAR PRADESH', lat: 27.1, lng: 80.4 },
    { name: 'MADHYA PRADESH', lat: 23.6, lng: 77.9 },
    { name: 'MAHARASHTRA', lat: 19.4, lng: 76.0 },
    { name: 'TELANGANA', lat: 17.9, lng: 79.0 },
    { name: 'KARNATAKA', lat: 14.6, lng: 75.9 },
    { name: 'ANDHRA', lat: 15.6, lng: 79.3 },
    { name: 'TAMIL NADU', lat: 11.1, lng: 78.6 },
    { name: 'ODISHA', lat: 20.5, lng: 84.6 },
    { name: 'WEST BENGAL', lat: 23.4, lng: 87.6 }
  ];

  // Indian Logistics Cities, Sea Ports & EV/Service Depots
  const INDIAN_HUBS = [
    { name: 'New Delhi', lat: 28.6139, lng: 77.209, tier: 1, kind: 'hub' },
    { name: 'Jaipur', lat: 26.9124, lng: 75.7873, tier: 1, kind: 'hub' },
    { name: 'Ahmedabad', lat: 23.0225, lng: 72.5714, tier: 1, kind: 'hub' },
    { name: 'Surat', lat: 21.1702, lng: 72.8311, tier: 1, kind: 'hub' },
    { name: 'Mumbai', lat: 19.076, lng: 72.8777, tier: 1, kind: 'port' },
    { name: 'Pune', lat: 18.5204, lng: 73.8567, tier: 1, kind: 'hub' },
    { name: 'Nagpur', lat: 21.1458, lng: 79.0882, tier: 1, kind: 'hub' },
    { name: 'Hyderabad', lat: 17.385, lng: 78.4867, tier: 1, kind: 'hub' },
    { name: 'Bengaluru', lat: 12.9716, lng: 77.5946, tier: 1, kind: 'ev' },
    { name: 'Chennai', lat: 13.0827, lng: 80.2707, tier: 1, kind: 'port' },
    { name: 'Kolkata', lat: 22.5726, lng: 88.3639, tier: 1, kind: 'port' },
    { name: 'Chandigarh', lat: 30.7333, lng: 76.7794, tier: 2, kind: 'hub' },
    { name: 'Lucknow', lat: 26.8467, lng: 80.9462, tier: 2, kind: 'hub' },
    { name: 'Patna', lat: 25.5941, lng: 85.1376, tier: 2, kind: 'hub' },
    { name: 'Indore', lat: 22.7196, lng: 75.8577, tier: 2, kind: 'hub' },
    { name: 'Bhopal', lat: 23.2599, lng: 77.4126, tier: 2, kind: 'hub' },
    { name: 'Vadodara', lat: 22.3072, lng: 73.1812, tier: 2, kind: 'hub' },
    { name: 'Nashik', lat: 19.9975, lng: 73.7898, tier: 2, kind: 'hub' },
    { name: 'Mundra Port', lat: 22.8395, lng: 69.7244, tier: 2, kind: 'port' },
    { name: 'Visakhapatnam', lat: 17.6868, lng: 83.2185, tier: 2, kind: 'port' },
    { name: 'Vijayawada', lat: 16.5062, lng: 80.648, tier: 2, kind: 'hub' },
    { name: 'Kochi', lat: 9.9312, lng: 76.2673, tier: 2, kind: 'port' },
    { name: 'Coimbatore', lat: 11.0168, lng: 76.9558, tier: 2, kind: 'ev' }
  ];

  // Primary National Highway Corridors
  const PRIMARY_HIGHWAYS = [
    { code: 'NH-48', path: ['New Delhi', 'Jaipur', 'Ahmedabad', 'Vadodara', 'Surat', 'Mumbai', 'Pune', 'Bengaluru', 'Chennai'] },
    { code: 'NH-44', path: ['Chandigarh', 'New Delhi', 'Bhopal', 'Nagpur', 'Hyderabad', 'Bengaluru', 'Coimbatore'] },
    { code: 'NH-19', path: ['New Delhi', 'Lucknow', 'Patna', 'Kolkata'] },
    { code: 'NH-16', path: ['Kolkata', 'Visakhapatnam', 'Vijayawada', 'Chennai'] },
    { code: 'NH-53', path: ['Surat', 'Nashik', 'Nagpur', 'Kolkata'] }
  ];

  const SECONDARY_ROADS = [
    ['Ahmedabad', 'Mundra Port'],
    ['Vadodara', 'Indore'],
    ['Indore', 'Bhopal'],
    ['Pune', 'Nashik'],
    ['Pune', 'Hyderabad'],
    ['Hyderabad', 'Vijayawada'],
    ['Bengaluru', 'Kochi'],
    ['Coimbatore', 'Kochi']
  ];

  const HIGHWAY_SHIELDS = [
    { code: 'NH-48', lat: 24.9, lng: 74.1 },
    { code: 'NH-48', lat: 15.8, lng: 75.6 },
    { code: 'NH-44', lat: 25.0, lng: 78.2 },
    { code: 'NH-44', lat: 15.2, lng: 77.9 },
    { code: 'NH-19', lat: 26.2, lng: 83.2 },
    { code: 'NH-16', lat: 19.8, lng: 85.4 },
    { code: 'NH-53', lat: 21.4, lng: 82.8 },
    { code: 'MPEW', lat: 18.8, lng: 73.35 }
  ];

  // Curved multi-point paths for known vehicle corridors
  const VEHICLE_WAYPOINTS = {
    'veh-1': [
      [18.5204, 73.8567], // Pune
      [18.7557, 73.4091], // Lonavala
      [18.9200, 73.1200], // Panvel
      [18.9498, 72.9512]  // JNPT
    ],
    'veh-2': [
      [13.0285, 77.5197], // Peenya
      [12.9141, 77.6101], // Silk Board
      [12.8399, 77.6770], // Electronic City
      [12.7409, 77.8253]  // Hosur
    ],
    'veh-4': [
      [19.1136, 72.8697], // Andheri
      [19.1900, 72.9600], // Thane
      [19.2813, 73.0483]  // Bhiwandi
    ],
    'veh-5': [
      [21.1702, 72.8311], // Surat
      [21.7051, 72.9959], // Bharuch
      [22.3072, 73.1812], // Vadodara
      [23.0225, 72.5714]  // Ahmedabad
    ],
    'veh-8': [
      [12.9698, 77.7500], // Whitefield
      [12.9562, 77.7019], // Marathahalli
      [12.8900, 77.6850],
      [12.8399, 77.6770]  // Electronic City
    ]
  };

  let selectedVehicleId = null;
  let statusFilter = 'all';
  let simTimer = null;
  let isSimulating = true;
  let zoomState = { scale: 1, tx: 0, ty: 0 };
  let isPanning = false;
  let panStart = { x: 0, y: 0 };
  const layers = {
    regions: true,
    highways: true,
    hubs: true,
    routes: true
  };

  function project(lat, lng) {
    const padX = 52;
    const padY = 40;
    const x = padX + ((lng - BOUNDS.minLng) / (BOUNDS.maxLng - BOUNDS.minLng)) * (SVG_W - padX * 2);
    const y = padY + ((BOUNDS.maxLat - lat) / (BOUNDS.maxLat - BOUNDS.minLat)) * (SVG_H - padY * 2);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  }

  function getVehicleRoutePoints(v) {
    if (VEHICLE_WAYPOINTS[v.id]) {
      return VEHICLE_WAYPOINTS[v.id].map(([lat, lng]) => project(lat, lng));
    }
    const t = v.telemetry;
    if (!t || !t.origin) return [project(19.076, 72.8777)];
    const p1 = project(t.origin.lat, t.origin.lng);
    const p2 = t.destination ? project(t.destination.lat, t.destination.lng) : p1;
    return [p1, p2];
  }

  function samplePolyline(pts, progress) {
    if (!pts.length) return { pos: project(19.076, 72.8777), angle: 0, completed: [], remaining: [] };
    if (pts.length === 1) return { pos: pts[0], angle: 0, completed: pts, remaining: pts };

    const segLengths = [];
    let totalLen = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      segLengths.push(len);
      totalLen += len;
    }

    if (totalLen === 0) return { pos: pts[0], angle: 0, completed: pts, remaining: pts };

    const targetDist = Math.max(0, Math.min(1, progress)) * totalLen;
    let acc = 0;
    for (let i = 0; i < segLengths.length; i++) {
      const segLen = segLengths[i];
      if (acc + segLen >= targetDist || i === segLengths.length - 1) {
        const localT = segLen > 0 ? (targetDist - acc) / segLen : 0;
        const a = pts[i];
        const b = pts[i + 1];
        const pos = {
          x: Number((a.x + (b.x - a.x) * localT).toFixed(1)),
          y: Number((a.y + (b.y - a.y) * localT).toFixed(1))
        };
        const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
        const completed = [...pts.slice(0, i + 1), pos];
        const remaining = [pos, ...pts.slice(i + 1)];
        return { pos, angle, completed, remaining };
      }
      acc += segLen;
    }
    return { pos: pts[0], angle: 0, completed: pts, remaining: pts };
  }

  function getVehicleNavState(v) {
    const pts = getVehicleRoutePoints(v);
    const p = v.status === 'Active' ? Number(v.telemetry?.progress ?? 0.5) : 0;
    return { pts, ...samplePolyline(pts, p) };
  }

  function statusColor(status) {
    if (status === 'Active') return 'var(--success)';
    if (status === 'Maintenance') return 'var(--danger)';
    return 'var(--text-muted)';
  }

  function initInteractions() {
    const stage = document.getElementById('liveMapStage');
    if (!stage || stage.dataset.bound) return;
    stage.dataset.bound = '1';

    document.getElementById('mapZoomInBtn')?.addEventListener('click', () => adjustZoom(1.24));
    document.getElementById('mapZoomOutBtn')?.addEventListener('click', () => adjustZoom(0.8));
    document.getElementById('mapResetBtn')?.addEventListener('click', resetZoom);

    document.getElementById('liveMapStatusFilter')?.addEventListener('change', (e) => {
      statusFilter = e.target.value;
      render();
    });

    document.getElementById('toggleSimBtn')?.addEventListener('click', () => {
      isSimulating = !isSimulating;
      updateSimButton();
      if (isSimulating) startSimulation();
      else stopSimulation();
    });

    document.querySelectorAll('#mapLayersBar .map-layer-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        const key = pill.getAttribute('data-layer');
        layers[key] = !layers[key];
        pill.classList.toggle('active', layers[key]);
        Sound?.play('nav');
        render();
      });
    });

    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      adjustZoom(e.deltaY < 0 ? 1.14 : 0.88);
    }, { passive: false });

    stage.addEventListener('mousedown', (e) => {
      if (e.target.closest('.vehicle-marker') || e.target.closest('.map-controls') || e.target.closest('.map-layers-bar')) return;
      isPanning = true;
      panStart = { x: e.clientX - zoomState.tx, y: e.clientY - zoomState.ty };
    });

    window.addEventListener('mousemove', (e) => {
      if (!isPanning) return;
      zoomState.tx = e.clientX - panStart.x;
      zoomState.ty = e.clientY - panStart.y;
      applyTransform();
    });

    window.addEventListener('mouseup', () => {
      isPanning = false;
    });
  }

  function adjustZoom(factor) {
    zoomState.scale = Math.max(0.85, Math.min(3.8, zoomState.scale * factor));
    applyTransform();
  }

  function resetZoom() {
    zoomState = { scale: 1, tx: 0, ty: 0 };
    applyTransform();
  }

  function focusOnVehicle(v) {
    if (!v) return;
    const { pos } = getVehicleNavState(v);
    zoomState.scale = 1.95;
    zoomState.tx = (SVG_W / 2 - pos.x) * 0.85;
    zoomState.ty = (SVG_H / 2 - pos.y) * 0.85;
    applyTransform();
  }

  function applyTransform() {
    const vp = document.getElementById('mapViewportGroup');
    if (vp) {
      vp.setAttribute(
        'transform',
        `translate(${zoomState.tx.toFixed(1)}, ${zoomState.ty.toFixed(1)}) translate(${SVG_W / 2}, ${SVG_H / 2}) scale(${zoomState.scale.toFixed(2)}) translate(${-SVG_W / 2}, ${-SVG_H / 2})`
      );
    }
    const zoomLbl = document.getElementById('mapZoomLabel');
    if (zoomLbl) {
      zoomLbl.textContent = `Zoom ${Math.round(zoomState.scale * 100)}%`;
    }
  }

  function updateSimButton() {
    const btn = document.getElementById('toggleSimBtn');
    const chip = document.getElementById('liveMapChipText');
    if (btn) {
      btn.innerHTML = isSimulating
        ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg> Pause Live Feed'
        : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg> Resume Live Feed';
    }
    if (chip) {
      chip.textContent = isSimulating ? 'Live GPS Telemetry • Updating' : 'GPS Feed Paused';
    }
  }

  function startSimulation() {
    stopSimulation();
    if (!isSimulating) return;
    simTimer = setInterval(() => {
      const view = document.getElementById('view-livemap');
      if (!view || !view.classList.contains('active')) return;
      Store.advanceTelemetryTick();
      render();
    }, 1700);
  }

  function stopSimulation() {
    if (simTimer) {
      clearInterval(simTimer);
      simTimer = null;
    }
  }

  function ptsToStr(pts) {
    return pts.map((p) => `${p.x},${p.y}`).join(' ');
  }

  function renderMapSvg(vehicles) {
    const svg = document.getElementById('liveMapSvg');
    if (!svg) return;
    const { drivers } = Store.getState();

    const landPoints = ptsToStr(INDIA_BOUNDARY.map(([lat, lng]) => project(lat, lng)));
    const slPoints = ptsToStr(SRI_LANKA.map(([lat, lng]) => project(lat, lng)));

    // Degree graticule with lat/lng coordinate labels
    let graticule = '';
    [10, 15, 20, 25, 30, 35].forEach((lat) => {
      const p = project(lat, BOUNDS.minLng);
      graticule += `<line x1="0" y1="${p.y}" x2="${SVG_W}" y2="${p.y}" stroke="var(--map-grid)" stroke-width="1" stroke-dasharray="3 4" />`;
      graticule += `<text x="10" y="${p.y - 4}" font-size="9" font-weight="600" fill="var(--text-muted)" opacity="0.65">${lat}°N</text>`;
    });
    [70, 75, 80, 85, 90, 95].forEach((lng) => {
      const p = project(BOUNDS.minLat, lng);
      graticule += `<line x1="${p.x}" y1="0" x2="${p.x}" y2="${SVG_H}" stroke="var(--map-grid)" stroke-width="1" stroke-dasharray="3 4" />`;
      graticule += `<text x="${p.x + 4}" y="${SVG_H - 12}" font-size="9" font-weight="600" fill="var(--text-muted)" opacity="0.65">${lng}°E</text>`;
    });

    // Ocean Labels
    const arabian = project(15.2, 69.2);
    const bengal = project(15.5, 88.2);
    const oceanLabels = `
      <text x="${arabian.x}" y="${arabian.y}" font-size="11" font-weight="700" letter-spacing="2.5" fill="var(--text-muted)" opacity="0.4">ARABIAN SEA</text>
      <text x="${bengal.x}" y="${bengal.y}" font-size="11" font-weight="700" letter-spacing="2.5" fill="var(--text-muted)" opacity="0.4">BAY OF BENGAL</text>
    `;

    // Regional boundaries & state labels
    let regionsSvg = '';
    if (layers.regions) {
      const lines = REGION_BORDERS.map((poly) => {
        const pts = ptsToStr(poly.map(([lat, lng]) => project(lat, lng)));
        return `<polyline points="${pts}" fill="none" stroke="var(--map-region-stroke)" stroke-width="1.2" stroke-dasharray="4 3" />`;
      }).join('');
      const labels = REGION_LABELS.map((r) => {
        const p = project(r.lat, r.lng);
        return `<text x="${p.x}" y="${p.y}" text-anchor="middle" font-size="8.5" font-weight="700" letter-spacing="1.2" fill="var(--text-muted)" opacity="0.5">${r.name}</text>`;
      }).join('');
      regionsSvg = lines + labels;
    }

    // Highway network
    const hubByName = Object.fromEntries(INDIAN_HUBS.map((h) => [h.name, project(h.lat, h.lng)]));
    let highwaysSvg = '';
    if (layers.highways) {
      const sec = SECONDARY_ROADS.map(([a, b]) => {
        const p1 = hubByName[a];
        const p2 = hubByName[b];
        if (!p1 || !p2) return '';
        return `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="var(--map-highway-secondary)" stroke-width="1.3" stroke-opacity="0.38" stroke-dasharray="3 2" />`;
      }).join('');

      const priCasing = PRIMARY_HIGHWAYS.map((hw) => {
        const pts = ptsToStr(hw.path.map((n) => hubByName[n]).filter(Boolean));
        return `<polyline points="${pts}" fill="none" stroke="var(--map-highway-casing)" stroke-width="4.2" stroke-opacity="0.5" stroke-linejoin="round" stroke-linecap="round" />`;
      }).join('');

      const priRibbon = PRIMARY_HIGHWAYS.map((hw) => {
        const pts = ptsToStr(hw.path.map((n) => hubByName[n]).filter(Boolean));
        return `<polyline points="${pts}" fill="none" stroke="var(--map-highway)" stroke-width="2" stroke-opacity="0.65" stroke-linejoin="round" stroke-linecap="round" />`;
      }).join('');

      const shields = HIGHWAY_SHIELDS.map((s) => {
        const p = project(s.lat, s.lng);
        return `
          <g transform="translate(${p.x - 19}, ${p.y - 8})">
            <rect width="38" height="15" rx="4" fill="var(--bg-surface)" stroke="var(--primary)" stroke-width="1" opacity="0.92" />
            <text x="19" y="10.5" text-anchor="middle" font-size="8" font-weight="800" fill="var(--primary)">${s.code}</text>
          </g>`;
      }).join('');

      highwaysSvg = sec + priCasing + priRibbon + shields;
    }

    // Cities, Ports & EV Hubs
    let hubsSvg = '';
    if (layers.hubs) {
      hubsSvg = INDIAN_HUBS.map((h) => {
        const p = project(h.lat, h.lng);
        const dotColor = h.kind === 'port' ? 'var(--map-port)' : h.kind === 'ev' ? 'var(--map-ev)' : 'var(--primary)';
        const r = h.tier === 1 ? 4 : 2.8;
        return `
          <g>
            <circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${dotColor}" stroke="var(--bg-surface)" stroke-width="1.2" />
            ${h.tier === 1 ? `<circle cx="${p.x}" cy="${p.y}" r="7" fill="none" stroke="${dotColor}" stroke-width="0.9" opacity="0.35" />` : ''}
            <text x="${p.x + 6}" y="${p.y + 3}" font-size="${h.tier === 1 ? 9.8 : 8.3}" font-weight="${h.tier === 1 ? 700 : 500}" fill="var(--map-city-label)" opacity="${h.tier === 1 ? 0.95 : 0.72}">${UI.escapeHtml(h.name)}</text>
          </g>`;
      }).join('');
    }

    // Active Routes (Completed solid + Remaining animated dash)
    let routesSvg = '';
    if (layers.routes) {
      routesSvg = vehicles
        .filter((v) => v.status === 'Active')
        .map((v) => {
          const nav = getVehicleNavState(v);
          const isSel = v.id === selectedVehicleId;
          const compStr = ptsToStr(nav.completed);
          const remStr = ptsToStr(nav.remaining);
          const endPt = nav.pts[nav.pts.length - 1];
          const startPt = nav.pts[0];
          return `
            <g>
              <polyline points="${compStr}" fill="none" stroke="${isSel ? 'var(--primary)' : 'var(--success)'}" stroke-width="${isSel ? 3.8 : 2}" stroke-opacity="${isSel ? 0.95 : 0.5}" stroke-linecap="round" stroke-linejoin="round" />
              <polyline points="${remStr}" fill="none" stroke="${isSel ? 'var(--info)' : 'var(--success)'}" stroke-width="${isSel ? 3 : 1.7}" stroke-opacity="${isSel ? 0.95 : 0.45}" class="route-flow-line" stroke-linecap="round" stroke-linejoin="round" />
              ${
                isSel
                  ? `
                    <circle cx="${startPt.x}" cy="${startPt.y}" r="5" fill="var(--bg-surface)" stroke="var(--primary)" stroke-width="2" />
                    <circle cx="${endPt.x}" cy="${endPt.y}" r="5.5" fill="var(--primary)" stroke="#ffffff" stroke-width="1.8" />
                  `
                  : ''
              }
            </g>`;
        })
        .join('');
    }

    // Directional Vehicle Markers
    const markersSvg = vehicles
      .map((v) => {
        const nav = getVehicleNavState(v);
        const pos = nav.pos;
        const color = statusColor(v.status);
        const isSel = v.id === selectedVehicleId;
        const speed = v.telemetry?.speed ?? 0;
        const drv = drivers.find((d) => d.id === v.assignedDriverId);
        const driverName = drv ? drv.name : 'Unassigned';

        return `
          <g class="vehicle-marker" data-map-veh="${v.id}" data-veh-name="${UI.escapeHtml(v.name)}" data-veh-reg="${UI.escapeHtml(v.registration)}" data-veh-loc="${UI.escapeHtml(v.telemetry?.location || '')}" data-veh-drv="${UI.escapeHtml(driverName)}" data-veh-speed="${v.status === 'Active' ? speed : 0}" data-veh-fuel="${v.fuelLevel}" data-veh-status="${UI.escapeHtml(v.status)}" transform="translate(${pos.x}, ${pos.y})">
            ${v.status === 'Active' ? `<circle r="15" fill="${color}" class="vehicle-marker-pulse" />` : ''}
            ${isSel ? `<circle r="17" fill="none" stroke="var(--primary)" stroke-width="2.5" />` : ''}
            <g transform="rotate(${nav.angle.toFixed(1)})">
              <circle r="10.5" fill="${color}" stroke="#ffffff" stroke-width="2.2" />
              ${
                v.status === 'Active'
                  ? `<polygon points="5,0 -3,-4 -1.5,0 -3,4" fill="#ffffff" />`
                  : `<rect x="-3" y="-3" width="6" height="6" rx="1.2" fill="#ffffff" />`
              }
            </g>
            <g transform="translate(13, -18)">
              <rect x="0" y="0" width="${v.status === 'Active' ? 128 : 96}" height="21" rx="6" fill="var(--bg-surface)" stroke="${isSel ? 'var(--primary)' : 'var(--border-color)'}" stroke-width="1.2" opacity="0.95" />
              <text x="7" y="13.5" font-size="9.3" font-weight="700" fill="var(--text-primary)">${UI.escapeHtml(v.registration)}${v.status === 'Active' ? ` • ${speed} km/h` : ''}</text>
            </g>
          </g>`;
      })
      .join('');

    // Static Compass Rose & Scale Bar (fixed overlay inside SVG)
    const hudOverlay = `
      <g transform="translate(${SVG_W - 68}, ${SVG_H - 96})" opacity="0.85">
        <circle cx="24" cy="24" r="18" fill="var(--bg-surface)" stroke="var(--border-color)" stroke-width="1.2" />
        <polygon points="24,9 28,24 24,20 20,24" fill="var(--primary)" />
        <polygon points="24,39 28,24 24,28 20,24" fill="var(--text-muted)" opacity="0.45" />
        <text x="24" y="52" text-anchor="middle" font-size="8.5" font-weight="800" fill="var(--text-secondary)">NORTH</text>
      </g>
    `;

    svg.innerHTML = `
      <g id="mapViewportGroup">
        ${graticule}
        ${oceanLabels}
        <polygon points="${slPoints}" fill="var(--map-land)" stroke="var(--map-land-stroke)" stroke-width="1.4" opacity="0.65" />
        <polygon points="${landPoints}" fill="var(--map-land)" stroke="var(--map-land-stroke)" stroke-width="2.2" stroke-linejoin="round" />
        ${regionsSvg}
        ${highwaysSvg}
        ${routesSvg}
        ${hubsSvg}
        ${markersSvg}
      </g>
      ${hudOverlay}
    `;

    applyTransform();

    const hoverCard = document.getElementById('mapHoverCard');
    svg.querySelectorAll('.vehicle-marker').forEach((marker) => {
      marker.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedVehicleId = marker.getAttribute('data-map-veh');
        Sound?.play('ping');
        render();
      });

      marker.addEventListener('mousemove', (e) => {
        if (!hoverCard) return;
        const name = marker.getAttribute('data-veh-name');
        const reg = marker.getAttribute('data-veh-reg');
        const loc = marker.getAttribute('data-veh-loc');
        const drv = marker.getAttribute('data-veh-drv');
        const spd = marker.getAttribute('data-veh-speed');
        const fuel = marker.getAttribute('data-veh-fuel');
        const st = marker.getAttribute('data-veh-status');
        hoverCard.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
            <strong style="font-size:0.86rem;">${name}</strong>
            <span class="mono-tag" style="font-size:0.7rem;">${reg}</span>
          </div>
          <div style="font-size:0.76rem; color:var(--text-secondary); margin-bottom:6px;">${loc}</div>
          <div style="display:flex; justify-content:space-between; font-size:0.74rem; color:var(--text-muted); border-top:1px solid var(--border-subtle); padding-top:5px;">
            <span>Driver: <strong style="color:var(--text-primary);">${drv}</strong></span>
            <span>${st === 'Active' ? `${spd} km/h` : st} • ${fuel}%</span>
          </div>
        `;
        hoverCard.style.left = `${Math.min(window.innerWidth - 240, e.clientX + 14)}px`;
        hoverCard.style.top = `${Math.max(12, e.clientY - 76)}px`;
        hoverCard.classList.add('visible');
      });

      marker.addEventListener('mouseleave', () => {
        hoverCard?.classList.remove('visible');
      });
    });
  }

  function renderMetricsStrip(vehicles) {
    const strip = document.getElementById('mapMetricsStrip');
    if (!strip) return;
    const active = vehicles.filter((v) => v.status === 'Active');
    const avgSpeed = active.length
      ? Math.round(active.reduce((s, v) => s + Number(v.telemetry?.speed || 54), 0) / active.length)
      : 0;
    const lowFuelCount = vehicles.filter((v) => v.fuelLevel <= 25).length;

    strip.innerHTML = `
      <div class="map-metric-cell">
        <div class="map-metric-label">Active on Highway</div>
        <div class="map-metric-val">${active.length} / ${vehicles.length} Units</div>
      </div>
      <div class="map-metric-cell">
        <div class="map-metric-label">Avg Corridor Speed</div>
        <div class="map-metric-val">${avgSpeed} km/h</div>
      </div>
      <div class="map-metric-cell">
        <div class="map-metric-label">NH Corridors Covered</div>
        <div class="map-metric-val">${PRIMARY_HIGHWAYS.length} Expressways</div>
      </div>
      <div class="map-metric-cell">
        <div class="map-metric-label">Fuel / Refill Alerts</div>
        <div class="map-metric-val" style="color:${lowFuelCount ? 'var(--warning-text)' : 'var(--success-text)'};">${lowFuelCount} Unit(s)</div>
      </div>
    `;
  }

  function renderTelemetryInspector(vehicles) {
    const { drivers, preferences } = Store.getState();
    const selected = vehicles.find((v) => v.id === selectedVehicleId) || vehicles[0] || null;
    if (selected) selectedVehicleId = selected.id;

    const card = document.getElementById('liveTelemetryCard');
    if (card) {
      if (!selected) {
        card.innerHTML = '<div class="empty-state"><p>No vehicles match the selected filter.</p></div>';
      } else {
        const drv = drivers.find((d) => d.id === selected.assignedDriverId);
        const t = selected.telemetry || {};
        const pct = selected.status === 'Active' ? Math.round((t.progress || 0) * 100) : selected.status === 'Maintenance' ? 100 : 0;
        const fuelCls = UI.fuelClass(selected.fuelLevel, preferences.lowFuelThreshold);

        card.innerHTML = `
          <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:10px;">
            <div>
              <h3 style="font-size:1.05rem; font-weight:700;">${UI.escapeHtml(selected.name)}</h3>
              <span class="mono-tag" style="margin-top:4px; display:inline-block;">${UI.escapeHtml(selected.registration)}</span>
            </div>
            ${UI.statusBadge(selected.status)}
          </div>

          <div class="telemetry-detail-grid">
            <div class="telemetry-box" style="grid-column: 1 / -1;">
              <div class="telemetry-box-label">Current Highway / Location</div>
              <div class="telemetry-box-val">${UI.escapeHtml(t.location || 'India Logistics Hub')}</div>
            </div>
            <div class="telemetry-box">
              <div class="telemetry-box-label">Live Speed</div>
              <div class="telemetry-box-val">${selected.status === 'Active' ? `${t.speed || 54} km/h` : '0 km/h'}</div>
            </div>
            <div class="telemetry-box">
              <div class="telemetry-box-label">ETA / State</div>
              <div class="telemetry-box-val">${UI.escapeHtml(t.eta || selected.status)}</div>
            </div>
            <div class="telemetry-box">
              <div class="telemetry-box-label">Assigned Driver</div>
              <div class="telemetry-box-val">${drv ? UI.escapeHtml(drv.name) : 'Unassigned'}</div>
            </div>
            <div class="telemetry-box">
              <div class="telemetry-box-label">Odometer</div>
              <div class="telemetry-box-val">${UI.formatDistance(selected.mileage)}</div>
            </div>
          </div>

          <div style="margin-top: 14px;">
            <div class="meter-label">
              <span>Route: ${UI.escapeHtml(t.routeName || 'Standby')}</span>
              <span>${pct}%</span>
            </div>
            <div class="meter-track">
              <div class="meter-fill mid" style="width:${pct}%;"></div>
            </div>
          </div>

          <div style="margin-top: 12px;">
            <div class="meter-label">
              <span>${selected.fuelType === 'Electric' ? 'Battery Charge' : 'Fuel Tank'}</span>
              <span>${selected.fuelLevel}%</span>
            </div>
            <div class="meter-track">
              <div class="meter-fill ${fuelCls}" style="width:${selected.fuelLevel}%;"></div>
            </div>
          </div>

          <div style="margin-top: 16px; display:flex; gap:8px;">
            <button type="button" class="btn btn-secondary btn-sm" id="focusSelectedVehBtn" style="flex:1;">Center on Map</button>
            <button type="button" class="btn btn-primary btn-sm" id="dispatchFromMapBtn" style="flex:1;">+ Log Trip</button>
          </div>
        `;

        document.getElementById('focusSelectedVehBtn')?.addEventListener('click', () => {
          Sound?.play('ping');
          focusOnVehicle(selected);
        });
        document.getElementById('dispatchFromMapBtn')?.addEventListener('click', () => {
          document.getElementById('logTripQuickBtn')?.click();
        });
      }
    }

    const listEl = document.getElementById('liveTrackerList');
    if (listEl) {
      if (!vehicles.length) {
        listEl.innerHTML = '<div class="empty-state" style="padding:20px;"><p>No vehicles found.</p></div>';
      } else {
        listEl.innerHTML = vehicles
          .map((v) => {
            const isSel = v.id === selectedVehicleId;
            const t = v.telemetry || {};
            return `
              <button type="button" class="tracker-item ${isSel ? 'selected' : ''}" data-tracker-id="${v.id}">
                <div>
                  <div class="cell-title">${UI.escapeHtml(v.name)}</div>
                  <div class="cell-sub">${UI.escapeHtml(v.registration)} • ${UI.escapeHtml(t.routeName || 'Standby')}</div>
                </div>
                <div style="text-align:right;">
                  ${UI.statusBadge(v.status)}
                  <div class="cell-sub" style="margin-top:4px;">${v.status === 'Active' ? `${t.speed || 50} km/h` : 'Stationary'}</div>
                </div>
              </button>`;
          })
          .join('');

        listEl.querySelectorAll('.tracker-item').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectedVehicleId = btn.getAttribute('data-tracker-id');
            const target = vehicles.find((x) => x.id === selectedVehicleId);
            Sound?.play('ping');
            render();
            if (target) focusOnVehicle(target);
          });
        });
      }
    }
  }

  function render() {
    initInteractions();
    updateSimButton();

    const { vehicles } = Store.getState();
    const filtered = vehicles.filter((v) => statusFilter === 'all' || v.status === statusFilter);
    renderMapSvg(filtered);
    renderMetricsStrip(filtered);
    renderTelemetryInspector(filtered);
  }

  global.FleetLiveMap = {
    render,
    startSimulation,
    stopSimulation
  };
})(window);
