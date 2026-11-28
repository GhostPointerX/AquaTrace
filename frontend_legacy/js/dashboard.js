/**
 * AquaTrace — Live Dashboard Module (Zero-Hardcoding)
 * Dynamically updates the incident alert stream from live FastAPI /api/v1/analyze events.
 */

const SEVERITY_COLORS = {
  red:   '#ef4444',
  amber: '#f59e0b',
  green: '#10b981',
};

const SEVERITY_TEXT_COLORS = {
  red:   '#dc2626',
  amber: '#d97706',
  green: '#047857',
};

function renderAlertItem(alert) {
  const borderColor = SEVERITY_COLORS[alert.severity] || '#9ca3af';
  const timeColor   = SEVERITY_TEXT_COLORS[alert.severity] || '#374151';
  return `
    <div style="padding:8px;border-left:4px solid ${borderColor};background:#F6F4EE;">
      <div style="display:flex;justify-content:space-between;font-weight:700;">
        <span>${escapeHTML(alert.id)}</span>
        <span style="color:${timeColor};">${escapeHTML(alert.time)}</span>
      </div>
      <div style="font-size:11px;color:#4b5563;margin-top:4px;">${escapeHTML(alert.detail)}</div>
    </div>
  `;
}

function renderLiveAlerts(alerts) {
  const container = document.getElementById('alert-stream-container');
  if (!container) return;
  if (!alerts.length) {
    container.innerHTML = `
      <div style="padding:10px;border-left:4px solid #0284c7;background:#F6F4EE;font-size:11px;color:#334155;">
        Awaiting live ROI scan. Click anywhere on the map to query Sentinel-1 SAR, Dąbrowska drift, and XGBoost attribution.
      </div>
    `;
    return;
  }
  container.innerHTML = alerts.map(renderAlertItem).join('');
}

function initDashboard() {
  renderLiveAlerts([]);

  window.addEventListener('aquatrace:analysis-complete', (evt) => {
    const res = evt.detail;
    const nowTime = new Date().toISOString().slice(11, 16) + ' UTC';
    if (!res || !res.is_oil_slick) {
      renderLiveAlerts([
        {
          severity: 'green',
          id: 'SAR SCAN — NO OIL SLICK',
          time: nowTime,
          detail: res?.message || 'Neeraksh U-Net verified clean ocean / look-alike (no false alarm).',
        },
      ]);
      return;
    }

    const top = (res.candidates || [])[0];
    const cleared = (res.candidates || []).filter((c) => c.status === 'CLEARED').length;
    const age = res.spill_age?.estimated_age_hours != null
      ? `~${Number(res.spill_age.estimated_age_hours).toFixed(1)}h old`
      : 'age unknown';

    renderLiveAlerts([
      {
        severity: 'red',
        id: `SLICK CONFIRMED (${res.sar_detection.area_km2} km², ${age})`,
        time: nowTime,
        detail: top
          ? `Top Suspect: ${top.vessel_name} (${top.culprit_probability_pct}% prob). Cleared ${cleared} innocent nearby/traffic vessel(s).`
          : 'Slick confirmed and hindcast origin ellipse computed; no AIS vessels found in origin window.',
      },
    ]);
  });
}
