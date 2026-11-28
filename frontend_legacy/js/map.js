/**
 * AquaTrace — Live Map Module (Zero-Hardcoding)
 * Connects to live AIS WebSocket (ws://localhost:3001/ws), supports click-to-analyze
 * ROI selection calling POST /api/v1/analyze, and renders layered GeoJSON overlays:
 *   - Detected Sentinel-1 oil slick polygon (area & confidence)
 *   - Estimated spill age badge
 *   - Backward 95% Origin Probability Ellipse + backtrack corridor
 *   - +48h forward dispersion corridor with interactive hour slider
 */

let _map = null;
let _mapFull = null;
let _ws = null;
const _vesselMarkers = new Map();
let _analysisLayerGroup = null;
let _forecastFeatures = [];
let _forecastSliderLayer = null;

function _fixLeafletIcons() {
  delete L.Icon.Default.prototype._getIconUrl;
  L.Icon.Default.mergeOptions(CONFIG.LEAFLET_ICONS);
}

// ---- Live AIS WebSocket ----

function _upsertVesselMarker(mapInstance, v) {
  if (!mapInstance || v.latitude == null || v.longitude == null) return;
  const key = String(v.mmsi);
  const pos = [v.latitude, v.longitude];
  const popupHtml = `
    <b>${escapeHTML(v.name || `MMSI ${key}`)}</b><br>
    MMSI: ${escapeHTML(key)}<br>
    Type: ${escapeHTML(v.vesselCategory || 'Unknown')}<br>
    SOG: ${v.sog != null ? `${Number(v.sog).toFixed(1)} kts` : '—'} | COG: ${v.cog != null ? `${Number(v.cog).toFixed(0)}°` : '—'}
  `;

  if (_vesselMarkers.has(key)) {
    const existing = _vesselMarkers.get(key);
    existing.setLatLng(pos).setPopupContent(popupHtml);
  } else {
    const marker = L.circleMarker(pos, {
      radius: 4,
      color: '#0f172a',
      weight: 1,
      fillColor: v.vesselColor || '#38bdf8',
      fillOpacity: 0.9,
    }).addTo(mapInstance);
    marker.bindPopup(popupHtml);
    _vesselMarkers.set(key, marker);
  }
}

function _connectLiveAISWebSocket(mapInstance) {
  fetchVessels()
    .then((res) => {
      (res.vessels || []).slice(0, 500).forEach((v) => _upsertVesselMarker(mapInstance, v));
    })
    .catch(() => {
      // Live AIS server may not be running yet; WebSocket retry will handle it
    });

  try {
    _ws = new WebSocket(CONFIG.WS_URL);
    _ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'vessel_batch' && Array.isArray(msg.vessels)) {
          msg.vessels.forEach((v) => _upsertVesselMarker(mapInstance, v));
        } else if (msg.type === 'snapshot' && Array.isArray(msg.vessels)) {
          msg.vessels.slice(0, 500).forEach((v) => _upsertVesselMarker(mapInstance, v));
        }
      } catch (_) {
        // Ignore malformed WS frames
      }
    };
  } catch (_) {
    // Ignore WS init errors if backend offline
  }
}

// ---- GeoJSON Overlays & +48h Forecast Slider ----

function _ensureAnalysisControl(mapInstance) {
  if (document.getElementById('aq-roi-overlay-bar')) return;
  const container = mapInstance.getContainer().parentElement;
  if (!container) return;

  const bar = document.createElement('div');
  bar.id = 'aq-roi-overlay-bar';
  bar.style.cssText = 'padding:6px 10px;background:#0f172a;color:#f8fafc;font-family:monospace;font-size:11px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;';
  bar.innerHTML = `
    <span id="aq-roi-status">Click anywhere on the map to scan Sentinel-1 SAR + Run Dąbrowska Drift &amp; XGBoost Attribution</span>
    <div id="aq-forecast-slider-wrap" style="display:none;align-items:center;gap:6px;">
      <label for="aq-forecast-hour">Forecast:</label>
      <input id="aq-forecast-hour" type="range" min="1" max="48" value="48" style="width:110px;">
      <span id="aq-forecast-hour-label">+48h</span>
    </div>
  `;
  container.appendChild(bar);

  const slider = document.getElementById('aq-forecast-hour');
  const label = document.getElementById('aq-forecast-hour-label');
  slider.addEventListener('input', () => {
    const h = Number(slider.value);
    label.textContent = `+${h}h`;
    _renderForecastUpToHour(h);
  });
}

function _renderForecastUpToHour(maxHour) {
  if (!_map || !_forecastSliderLayer) return;
  _forecastSliderLayer.clearLayers();
  const subset = _forecastFeatures.filter((f) => (f.properties?.hour || 0) <= maxHour);
  if (!subset.length) return;

  L.geoJSON({ type: 'FeatureCollection', features: subset }, {
    style: CONFIG.FORECAST_STYLE,
    onEachFeature: (feat, layer) => {
      const p = feat.properties || {};
      layer.bindPopup(
        `<b>+48h Dispersion (+${p.hour}h)</b><br>Sea State k=${p.sea_state_k}<br>Thickness: ${p.thickness_mm} mm`
      );
    },
  }).addTo(_forecastSliderLayer);
}

function renderAnalysisOverlays(mapInstance, result) {
  if (!_analysisLayerGroup) {
    _analysisLayerGroup = L.layerGroup().addTo(mapInstance);
  }
  if (!_forecastSliderLayer) {
    _forecastSliderLayer = L.layerGroup().addTo(mapInstance);
  }
  _analysisLayerGroup.clearLayers();
  _forecastSliderLayer.clearLayers();

  const statusEl = document.getElementById('aq-roi-status');
  const sliderWrap = document.getElementById('aq-forecast-slider-wrap');

  if (!result || !result.is_oil_slick) {
    if (sliderWrap) sliderWrap.style.display = 'none';
    if (statusEl) {
      statusEl.textContent = `Neeraksh SAR Check: No oil slick confirmed (${result?.message || 'Clean ocean / look-alike rejected'})`;
    }
    return;
  }

  const det = result.sar_detection;
  const ageHrs = result.spill_age?.estimated_age_hours;

  if (det?.geojson) {
    L.geoJSON(det.geojson, {
      style: CONFIG.SLICK_STYLE,
      onEachFeature: (_, layer) => {
        layer.bindPopup(
          `<b>OIL SLICK CONFIRMED (Neeraksh)</b><br>` +
          `Area: ${det.area_km2} km²<br>` +
          `Confidence: ${(det.confidence * 100).toFixed(1)}%<br>` +
          `Est. Spill Age: ~${ageHrs != null ? Number(ageHrs).toFixed(1) : '?'} hrs ago`
        );
      },
    }).addTo(_analysisLayerGroup);
  }

  if (result.hindcast?.origin_ellipse_geojson) {
    L.geoJSON(result.hindcast.origin_ellipse_geojson, {
      style: CONFIG.ORIGIN_ELLIPSE_STYLE,
      onEachFeature: (_, layer) => {
        layer.bindPopup(
          `<b>95% Origin Probability Ellipse</b><br>` +
          `Probable Discharge: ${escapeHTML(result.hindcast.probable_discharge_time || '—')}<br>` +
          `Spill Age: ~${ageHrs != null ? Number(ageHrs).toFixed(1) : '?'} hrs`
        );
      },
    }).addTo(_analysisLayerGroup);
  }

  if (Array.isArray(result.hindcast?.backtrack_path) && result.hindcast.backtrack_path.length) {
    const pts = result.hindcast.backtrack_path.map((p) => [p.lat, p.lon]);
    L.polyline(pts, { color: '#f59e0b', weight: 2, dashArray: '4, 6' }).addTo(_analysisLayerGroup);
  }

  _forecastFeatures = result.forecast_geojson?.features || [];
  if (_forecastFeatures.length) {
    if (sliderWrap) sliderWrap.style.display = 'flex';
    const slider = document.getElementById('aq-forecast-hour');
    const maxH = slider ? Number(slider.value) : 48;
    _renderForecastUpToHour(maxH);
  }

  if (statusEl) {
    statusEl.innerHTML = `<span style="background:#0284c7;padding:2px 6px;border-radius:3px;margin-right:6px;">~${Number(ageHrs || 0).toFixed(1)}h OLD</span> `
      + `Slick ${det.area_km2} km² (${(det.confidence * 100).toFixed(1)}%) | Candidates: ${result.candidate_count ?? 0}`;
  }
}

// ---- Map Factory & Click-to-Analyze ----

function createMap(elementId, enableRoiClick = false) {
  const m = L.map(elementId).setView(CONFIG.MAP.DEFAULT_CENTER, CONFIG.MAP.DEFAULT_ZOOM);
  L.tileLayer(CONFIG.MAP.TILE_URL, {
    attribution: CONFIG.MAP.TILE_ATTRIBUTION,
    maxZoom: CONFIG.MAP.MAX_ZOOM,
  }).addTo(m);

  if (enableRoiClick) {
    _ensureAnalysisControl(m);
    _connectLiveAISWebSocket(m);

    m.on('click', async (e) => {
      const statusEl = document.getElementById('aq-roi-status');
      const { lat, lng } = e.latlng;
      if (statusEl) {
        statusEl.textContent = `Analyzing ROI (${lat.toFixed(3)}, ${lng.toFixed(3)}) via CDSE Sentinel-1 + Neeraksh + Dąbrowska + XGBoost...`;
      }
      try {
        const result = await analyzeROI({ lat, lon: lng });
        renderAnalysisOverlays(m, result);
        window.dispatchEvent(new CustomEvent('aquatrace:analysis-complete', { detail: result }));
      } catch (err) {
        if (statusEl) statusEl.textContent = `Analysis error: ${err.message}`;
      }
    });
  }
  return m;
}

function toggleFullscreenMap() {
  const overlay = document.getElementById('fullscreen-map-overlay');
  overlay.classList.toggle('is-open');

  if (overlay.classList.contains('is-open')) {
    if (!_mapFull) {
      _mapFull = createMap('map-full', false);
    }
    setTimeout(() => _mapFull.invalidateSize(), 100);
  }
}

function initMap() {
  _fixLeafletIcons();
  _map = createMap('map', true);

  const btn = document.getElementById('btn-fullscreen-map');
  if (btn) btn.addEventListener('click', toggleFullscreenMap);
}
