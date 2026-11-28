/**
 * AquaTrace — Live Attribution Module (Zero-Hardcoding)
 * Connects to POST /api/v1/analyze (FastAPI) and renders ranked candidates with
 * Culprit Probability (%), CLEARED / SUSPECT badges, and TreeSHAP forensic bars.
 */

async function submitAttributionJob(file, spillParams) {
  return analyzeROI({
    lat: spillParams.lat,
    lon: spillParams.lon,
    start_date: spillParams.startDate,
    end_date: spillParams.endDate,
    ais_csv: file ? file.name : undefined,
  });
}

function _renderShapBars(reasons) {
  if (!Array.isArray(reasons) || !reasons.length) return '<span class="text-xs text-slate-400">—</span>';
  return reasons.slice(0, 3).map((r) => {
    const pos = r.shap_contrib >= 0;
    const color = pos ? '#ef4444' : '#10b981';
    const widthPct = Math.min(100, Math.round(Math.abs(r.shap_contrib) * 18));
    return `
      <div style="margin-bottom:3px;font-size:10px;line-height:1.25;">
        <div style="display:flex;justify-content:space-between;gap:6px;">
          <span>${escapeHTML(r.explanation)}</span>
          <span style="color:${color};font-weight:700;">${pos ? '+' : ''}${r.shap_contrib}</span>
        </div>
        <div style="height:3px;background:#e5e7eb;width:100%;">
          <div style="height:3px;background:${color};width:${widthPct}%;"></div>
        </div>
      </div>
    `;
  }).join('');
}

function renderAttributionTable(candidates) {
  const tbody = document.querySelector('.aq-vessel-table tbody');
  if (!tbody) return;

  if (!candidates || !candidates.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" class="p-4 text-center font-mono text-xs text-slate-500">
          No candidate vessels found in the backtracked origin window.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = candidates.map((c, i) => {
    const rank = `#${String(c.rank || i + 1).padStart(2, '0')}`;
    const prob = c.culprit_probability_pct ?? 0;
    const isSuspect = c.status === 'SUSPECT';
    const badgeBg = isSuspect ? '#ef4444' : '#10b981';
    const badgeText = '#ffffff';
    const statusLabel = isSuspect ? 'SUSPECT' : 'CLEARED NEARBY';

    return `
      <tr class="hover:bg-cream transition-colors">
        <td class="p-3 font-bold" data-label="Rank">${escapeHTML(rank)}</td>
        <td class="p-3 font-bold text-darknavy" data-label="Vessel">${escapeHTML(c.vessel_name)}</td>
        <td class="p-3" data-label="IMO/MMSI">${escapeHTML(c.mmsi)}</td>
        <td class="p-3" data-label="Type">${escapeHTML(c.vessel_type || '—')}</td>
        <td class="p-3 font-mono text-xs" data-label="Origin d_M">${c.min_mahalanobis_to_origin != null ? c.min_mahalanobis_to_origin.toFixed(2) : '—'}</td>
        <td class="p-3 font-mono text-xs" data-label="Slick Dist">${c.min_dist_to_current_slick_km != null ? `${c.min_dist_to_current_slick_km.toFixed(1)} km` : '—'}</td>
        <td class="p-3" data-label="Confidence">
          <span style="background:${badgeBg};color:${badgeText};" class="font-bold px-2 py-0.5 border border-stark font-mono text-xs">
            ${prob}% ${statusLabel}
          </span>
        </td>
        <td class="p-3" data-label="TreeSHAP Reasons">
          ${_renderShapBars(c.shap_reasons)}
        </td>
      </tr>
    `;
  }).join('');
}

function initAttribution() {
  window.addEventListener('aquatrace:analysis-complete', (evt) => {
    const res = evt.detail;
    if (!res || !res.is_oil_slick) {
      renderAttributionTable([]);
      return;
    }
    renderAttributionTable(res.candidates || []);
  });
}
