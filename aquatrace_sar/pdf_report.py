"""
aquatrace_sar.pdf_report
~~~~~~~~~~~~~~~~~~~~~~~~
Generates visual forensic PNG previews (base64) and a multi-page PDF report
showing:
  1. Verdict: CONFIRMED OIL SLICK vs. NO OIL / LOOK-ALIKE REJECTED (No False Alarm)
  2. 3-Position Oil Slick Trajectory Map with clear color-coded boundaries:
       - PREVIOUS POSITION (Hindcast Origin at t0)  -> Amber/Orange dashed boundary
       - CURRENT POSITION  (SAR Detected Slick)     -> Bold SOLID RED boundary
       - FUTURE POSITION   (+24h / +48h Forecast)   -> Cyan/Blue dashed boundary
  3. SAR Physics & Neeraksh U-Net Evidence (VV dB histogram + Probability distribution)
"""

from __future__ import annotations

import base64
import io
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Sequence, Tuple

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.patches as patches
from matplotlib.backends.backend_pdf import PdfPages
import numpy as np


def _fig_to_base64_png(fig: plt.Figure, dpi: int = 140) -> str:
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=dpi, bbox_inches="tight", facecolor="white")
    plt.close(fig)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _extract_polygon_ring(geojson_obj: Optional[Dict[str, Any]]) -> Optional[List[List[float]]]:
    if not geojson_obj:
        return None
    geom = geojson_obj.get("geometry", geojson_obj)
    if geom.get("type") == "Polygon":
        coords = geom.get("coordinates", [])
        if coords and len(coords[0]) >= 3:
            return coords[0]
    return None


def _extract_forecast_polygons_and_points(
    forecast_geojson: Optional[Dict[str, Any]],
) -> Tuple[List[Tuple[int, List[List[float]]]], List[Tuple[float, float, int]]]:
    """Return ([(hour, ring), ...], [(lon, lat, hour), ...]) from forecast FeatureCollection."""
    polys: List[Tuple[int, List[List[float]]]] = []
    pts: List[Tuple[float, float, int]] = []
    if not forecast_geojson:
        return polys, pts
    features = forecast_geojson.get("features", [])
    for feat in features:
        props = feat.get("properties") or {}
        geom = feat.get("geometry") or {}
        gtype = geom.get("type")
        hr = int(props.get("hour", props.get("step", props.get("lead_time_hours", 0))) or 0)
        if gtype == "Polygon":
            coords = geom.get("coordinates", [])
            if coords and len(coords[0]) >= 3:
                polys.append((hr, coords[0]))
        elif gtype == "Point":
            c = geom.get("coordinates", [])
            if len(c) >= 2:
                pts.append((float(c[0]), float(c[1]), hr))
        elif gtype == "LineString":
            for idx, c in enumerate(geom.get("coordinates", [])):
                if len(c) >= 2:
                    pts.append((float(c[0]), float(c[1]), idx))
    polys.sort(key=lambda x: x[0])
    pts.sort(key=lambda x: x[2])
    return polys, pts


def render_sar_triptych_b64(
    sar_db: np.ndarray,
    prob_map: np.ndarray,
    detection: Dict[str, Any],
    title: str = "SAR Oil Slick Inspection",
) -> str:
    """Render Raw SAR -> Probability Heatmap -> Red Boundary Overlay as base64 PNG."""
    vv = np.clip(sar_db[:, :, 0], -30.0, 0.0)
    mask = prob_map >= 0.5
    is_oil = bool(detection.get("is_oil_slick"))

    fig, axes = plt.subplots(1, 3, figsize=(12.6, 3.9), dpi=130)
    fig.patch.set_facecolor("white")

    axes[0].imshow(vv, cmap="gray", vmin=-28, vmax=-5)
    axes[0].set_title("1. Input Satellite SAR (VV dB)", fontsize=9.5, fontweight="bold", color="#0B2545")
    axes[0].axis("off")

    im = axes[1].imshow(prob_map, cmap="inferno", vmin=0.0, vmax=1.0)
    axes[1].set_title(
        f"2. Neeraksh U-Net Probability\nMax p = {float(np.max(prob_map)):.3f} (Gate >= 0.50)",
        fontsize=9.5,
        fontweight="bold",
        color="#0B2545",
    )
    axes[1].axis("off")
    cbar = fig.colorbar(im, ax=axes[1], fraction=0.046, pad=0.03)
    cbar.ax.tick_params(labelsize=7.5)

    axes[2].imshow(vv, cmap="gray", vmin=-28, vmax=-5)
    if is_oil and np.any(mask):
        overlay = np.zeros((*mask.shape, 4), dtype=np.float32)
        overlay[mask] = [0.95, 0.12, 0.12, 0.42]
        axes[2].imshow(overlay)
        axes[2].contour(mask.astype(float), levels=[0.5], colors=["#FF0000"], linewidths=1.8)
        axes[2].set_title(
            f"3. CURRENT SLICK (RED BOUNDARY)\nArea: {detection.get('area_km2', 0):.2f} km² | Conf: {detection.get('confidence', 0):.1%}",
            fontsize=9.2,
            fontweight="bold",
            color="#B91C1C",
        )
    else:
        axes[2].set_title(
            "3. NO OIL — LOOK-ALIKE REJECTED\n0 False Alarms (All pixels p < 0.50)",
            fontsize=9.2,
            fontweight="bold",
            color="#15803D",
        )
    axes[2].axis("off")

    fig.suptitle(title, fontsize=11, fontweight="bold", color="#0B2545", y=1.01)
    plt.tight_layout()
    return _fig_to_base64_png(fig, dpi=130)


def _plot_three_position_map(
    ax: plt.Axes,
    sar_db: np.ndarray,
    prob_map: np.ndarray,
    bbox: Sequence[float],
    detection: Dict[str, Any],
    hindcast: Optional[Dict[str, Any]],
    forecast_geojson: Optional[Dict[str, Any]],
    spill_age: Optional[Dict[str, Any]],
) -> None:
    """Plot Previous (Hindcast Origin), Current (Bold Red Boundary), and Future (+48h Forecast)."""
    min_lon, min_lat, max_lon, max_lat = [float(x) for x in bbox]
    vv = np.clip(sar_db[:, :, 0], -30.0, 0.0)
    mask = prob_map >= 0.5

    # Draw SAR background georeferenced to bbox
    ax.imshow(
        vv,
        cmap="gray",
        vmin=-28,
        vmax=-5,
        extent=[min_lon, max_lon, min_lat, max_lat],
        origin="upper",
        aspect="auto",
        alpha=0.88,
        zorder=1,
    )

    all_lons = [min_lon, max_lon]
    all_lats = [min_lat, max_lat]
    labels: List[Dict[str, Any]] = []

    # 1) CURRENT POSITION — BOLD RED BOUNDARY
    cur_ring = _extract_polygon_ring(detection.get("geojson"))
    cur_centroid = detection.get("centroid")
    if cur_ring:
        clons = [p[0] for p in cur_ring]
        clats = [p[1] for p in cur_ring]
        ax.fill(clons, clats, facecolor="#EF4444", alpha=0.32, zorder=4)
        ax.plot(
            clons,
            clats,
            color="#DC2626",
            linewidth=2.8,
            label="CURRENT POSITION — SAR Oil Slick (Red Boundary)",
            zorder=5,
        )
        all_lons.extend(clons)
        all_lats.extend(clats)

    if cur_centroid:
        cx, cy = float(cur_centroid["lon"]), float(cur_centroid["lat"])
        ax.scatter([cx], [cy], color="#DC2626", edgecolor="white", s=70, zorder=8)
        labels.append(dict(
            x=cx, y=cy, flip=False,
            text=f"CURRENT POSITION\n({cy:.3f}°, {cx:.3f}°)\nArea: {detection.get('area_km2', 0):.2f} km²",
            color="#FFFFFF",
            bbox=dict(boxstyle="round,pad=0.35", facecolor="#DC2626", edgecolor="#7F1D1D", lw=1.4),
            arrow="#DC2626",
        ))

    # 2) PREVIOUS POSITION — HINDCAST ORIGIN ELLIPSE (AMBER/ORANGE DASHED)
    if hindcast:
        orig_ring = _extract_polygon_ring(hindcast.get("origin_ellipse_geojson"))
        if orig_ring:
            olons = [p[0] for p in orig_ring]
            olats = [p[1] for p in orig_ring]
            ax.fill(olons, olats, facecolor="#F59E0B", alpha=0.25, zorder=3)
            ax.plot(
                olons,
                olats,
                color="#D97706",
                linestyle="--",
                linewidth=2.3,
                label="PREVIOUS POSITION — Backtracked Origin (95% Ellipse)",
                zorder=6,
            )
            all_lons.extend(olons)
            all_lats.extend(olats)

        bpath = hindcast.get("backtrack_path") or hindcast.get("centroids") or []
        if bpath:
            blons = [float(p["lon"]) for p in bpath]
            blats = [float(p["lat"]) for p in bpath]
            ax.plot(blons, blats, color="#F59E0B", linestyle=":", linewidth=2.0, zorder=5)
            ox, oy = blons[-1], blats[-1]
            ax.scatter([ox], [oy], color="#F59E0B", edgecolor="#111111", marker="D", s=65, zorder=8)
            age_h = float((spill_age or {}).get("estimated_age_hours", 0.0))
            t0_str = str(hindcast.get("probable_discharge_time", ""))[:16].replace("T", " ")
            labels.append(dict(
                x=ox, y=oy, flip=False,
                text=f"PREVIOUS POSITION (Origin t0)\n~{age_h:.1f}h earlier | {t0_str} UTC\n({oy:.3f}°, {ox:.3f}°)",
                color="#111111",
                bbox=dict(boxstyle="round,pad=0.35", facecolor="#FEF3C7", edgecolor="#D97706", lw=1.4),
                arrow="#D97706",
            ))
            all_lons.extend(blons)
            all_lats.extend(blats)

    # 3) FUTURE POSITION — +24h / +48h FORECAST ELLIPSES (CYAN/BLUE DASHED)
    f_polys, f_pts = _extract_forecast_polygons_and_points(forecast_geojson)
    if f_polys:
        # Plot intermediate (+12h/+24h) lightly and final (+48h) boldly
        for idx, (hr, ring) in enumerate(f_polys):
            flons = [p[0] for p in ring]
            flats = [p[1] for p in ring]
            is_final = idx == len(f_polys) - 1
            if is_final or idx == len(f_polys) // 2:
                ax.fill(flons, flats, facecolor="#0EA5E9", alpha=0.22 if is_final else 0.12, zorder=3)
                ax.plot(
                    flons,
                    flats,
                    color="#0284C7" if is_final else "#38BDF8",
                    linestyle="-." if is_final else ":",
                    linewidth=2.4 if is_final else 1.4,
                    label=(f"FUTURE POSITION — +{hr}h Forecast Drift" if is_final else None),
                    zorder=6,
                )
            all_lons.extend(flons)
            all_lats.extend(flats)

        final_hr, final_ring = f_polys[-1]
        fx = float(np.mean([p[0] for p in final_ring]))
        fy = float(np.mean([p[1] for p in final_ring]))
        if cur_centroid:
            ax.annotate(
                "",
                xy=(fx, fy),
                xytext=(float(cur_centroid["lon"]), float(cur_centroid["lat"])),
                arrowprops=dict(arrowstyle="->", color="#0284C7", lw=2.0, ls="--"),
                zorder=7,
            )
        ax.scatter([fx], [fy], color="#0284C7", edgecolor="white", marker="^", s=75, zorder=8)
        labels.append(dict(
            x=fx, y=fy, flip=True,
            text=f"FUTURE POSITION (+{final_hr}h)\n({fy:.3f}°, {fx:.3f}°)",
            color="#FFFFFF",
            bbox=dict(boxstyle="round,pad=0.35", facecolor="#0284C7", edgecolor="#0C4A6E", lw=1.4),
            arrow="#0284C7",
        ))

    pad_lon = max((max(all_lons) - min(all_lons)) * 0.22, 0.05)
    pad_lat = max((max(all_lats) - min(all_lats)) * 0.22, 0.05)
    x0, x1 = min(all_lons) - pad_lon, max(all_lons) + pad_lon
    y0, y1 = min(all_lats) - pad_lat, max(all_lats) + pad_lat
    ax.set_xlim(x0, x1)
    ax.set_ylim(y0, y1)

    # Place each label pointing toward the plot centre so it never spills off the axes
    for lb in labels:
        fx_rel = (lb["x"] - x0) / max(x1 - x0, 1e-9)
        fy_rel = (lb["y"] - y0) / max(y1 - y0, 1e-9)
        right = fx_rel < 0.5
        up = fy_rel < 0.5
        if lb["flip"]:
            up = not up
        ax.annotate(
            lb["text"],
            xy=(lb["x"], lb["y"]),
            xytext=(18 if right else -18, 22 if up else -22),
            textcoords="offset points",
            ha="left" if right else "right",
            va="bottom" if up else "top",
            fontsize=7.8,
            fontweight="bold",
            color=lb["color"],
            bbox=lb["bbox"],
            arrowprops=dict(arrowstyle="->", color=lb["arrow"], lw=1.6),
            annotation_clip=False,
            zorder=10,
        )
    ax.set_xlabel("Longitude (°E)", fontsize=9, fontweight="bold", color="#0B2545")
    ax.set_ylabel("Latitude (°N)", fontsize=9, fontweight="bold", color="#0B2545")
    ax.set_title(
        "Oil Slick 3-Position Forensic Map: PREVIOUS (Origin) → CURRENT (Red Boundary) → FUTURE (+48h)",
        fontsize=10.5,
        fontweight="bold",
        color="#0B2545",
        pad=10,
    )
    ax.grid(True, linestyle="--", alpha=0.35, color="#94A3B8")
    # Legend sits BELOW the map so it never collides with position labels
    ax.legend(
        loc="upper center",
        bbox_to_anchor=(0.5, -0.11),
        ncol=1,
        fontsize=7.6,
        frameon=True,
        facecolor="white",
        edgecolor="#1E293B",
    )


def render_three_position_map_b64(
    sar_db: np.ndarray,
    prob_map: np.ndarray,
    bbox: Sequence[float],
    detection: Dict[str, Any],
    hindcast: Optional[Dict[str, Any]],
    forecast_geojson: Optional[Dict[str, Any]],
    spill_age: Optional[Dict[str, Any]],
) -> str:
    """Render the 3-position trajectory map as a standalone base64 PNG for the web UI."""
    fig, ax = plt.subplots(figsize=(8.6, 5.8), dpi=140)
    fig.patch.set_facecolor("white")
    _plot_three_position_map(ax, sar_db, prob_map, bbox, detection, hindcast, forecast_geojson, spill_age)
    plt.tight_layout()
    return _fig_to_base64_png(fig, dpi=140)


def generate_forensic_pdf_bytes(
    case_name: str,
    sar_db: np.ndarray,
    prob_map: np.ndarray,
    bbox: Sequence[float],
    detect_time: str,
    detection: Dict[str, Any],
    spill_age: Optional[Dict[str, Any]] = None,
    hindcast: Optional[Dict[str, Any]] = None,
    forecast_geojson: Optional[Dict[str, Any]] = None,
    weather_summary: Optional[Dict[str, Any]] = None,
) -> bytes:
    """Build a 2-page Forensic Oil Spill Inspection PDF and return raw PDF bytes."""
    buf = io.BytesIO()
    is_oil = bool(detection.get("is_oil_slick"))
    vv = np.clip(sar_db[:, :, 0], -30.0, 0.0)
    mask = prob_map >= 0.5
    gen_ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    with PdfPages(buf) as pdf:
        # ══════════════════════════════════════════════════════════════════════
        # PAGE 1: VERDICT + 3-POSITION MAP (PREVIOUS / CURRENT / FUTURE) + TABLE
        # ══════════════════════════════════════════════════════════════════════
        fig = plt.figure(figsize=(8.5, 11.0), dpi=160)
        fig.patch.set_facecolor("white")

        # Header banner
        banner_color = "#991B1B" if is_oil else "#166534"
        verdict_text = (
            "VERDICT: CONFIRMED OIL SLICK — 3-POSITION FORENSIC TRACKING"
            if is_oil
            else "VERDICT: NO OIL SLICK — LOOK-ALIKE / CLEAN SEA REJECTED (NO FALSE ALARM)"
        )
        fig.text(
            0.05, 0.962,
            "AQUATRACE — SATELLITE SAR OIL SPILL FORENSIC REPORT",
            fontsize=14, fontweight="bold", color="#0B2545",
        )
        fig.text(
            0.05, 0.942,
            f"Case / Input: {case_name}   |   SAR Time: {str(detect_time)[:19]} UTC   |   Generated: {gen_ts}",
            fontsize=8.3, color="#475569",
        )
        fig.text(
            0.05, 0.908,
            f"  {verdict_text}  ",
            fontsize=9.5, fontweight="bold", color="white",
            bbox=dict(boxstyle="round,pad=0.4", facecolor=banner_color, edgecolor="none"),
        )

        if is_oil:
            ax_map = fig.add_axes([0.10, 0.42, 0.84, 0.44])
            _plot_three_position_map(ax_map, sar_db, prob_map, bbox, detection, hindcast, forecast_geojson, spill_age)

            # 3-Position Summary Table
            cur_c = detection.get("centroid") or {}
            orig = (hindcast or {}).get("origin_ellipse") or (hindcast or {}).get("origin_ellipse_params") or {}
            bpath = (hindcast or {}).get("backtrack_path") or (hindcast or {}).get("centroids") or []
            prev_lat = orig.get("center_lat", bpath[-1]["lat"] if bpath else None)
            prev_lon = orig.get("center_lon", bpath[-1]["lon"] if bpath else None)
            t0_str = str((hindcast or {}).get("probable_discharge_time", "N/A"))[:16].replace("T", " ")
            age_h = float((spill_age or {}).get("estimated_age_hours", 0.0))

            f_polys, _ = _extract_forecast_polygons_and_points(forecast_geojson)
            if f_polys:
                f_hr, f_ring = f_polys[-1]
                fut_lat = float(np.mean([p[1] for p in f_ring]))
                fut_lon = float(np.mean([p[0] for p in f_ring]))
                fut_label = f"+{f_hr}h Forecast"
                fut_coords = f"{fut_lat:.4f}°N, {fut_lon:.4f}°E"
            else:
                fut_label = "+48h Forecast"
                fut_coords = "N/A"

            sea_k = int((weather_summary or {}).get("initial_state_k", orig.get("sea_state_k", 1)))
            wind_ms = (weather_summary or {}).get("wind_speed_ms", "N/A")

            ax_tbl = fig.add_axes([0.05, 0.03, 0.90, 0.22])
            ax_tbl.axis("off")
            col_labels = ["Stage / Boundary Color", "Position (Lat, Lon)", "Timestamp / Horizon", "Key Metrics"]
            rows = [
                [
                    "1. PREVIOUS POSITION\n(Amber Dashed Ellipse)",
                    f"{prev_lat:.4f}°N, {prev_lon:.4f}°E" if prev_lat is not None else "N/A",
                    f"{t0_str} UTC\n(−{age_h:.1f} hrs before SAR)",
                    f"95% Origin Ellipse\nSea State k = {sea_k}",
                ],
                [
                    "2. CURRENT POSITION\n(BOLD RED BOUNDARY)",
                    f"{cur_c.get('lat', 0):.4f}°N, {cur_c.get('lon', 0):.4f}°E",
                    f"{str(detect_time)[:16].replace('T', ' ')} UTC\n(SAR Detection t_detect)",
                    f"Area: {detection.get('area_km2', 0):.2f} km² | Conf: {detection.get('confidence', 0):.1%}\nElongation: {detection.get('elongation_ratio', 1.0):.2f}",
                ],
                [
                    "3. FUTURE POSITION\n(Blue Dash-Dot Ellipse)",
                    fut_coords,
                    f"{fut_label}\n(Dąbrowska Semi-Markov)",
                    f"Wind forcing: {wind_ms} m/s\nForward 95% dispersion zone",
                ],
            ]
            tbl = ax_tbl.table(cellText=rows, colLabels=col_labels, loc="center", cellLoc="left")
            tbl.auto_set_font_size(False)
            tbl.set_fontsize(8.2)
            tbl.scale(1.0, 2.25)
            for (r, c), cell in tbl.get_celld().items():
                cell.set_edgecolor("#CBD5E1")
                if r == 0:
                    cell.set_facecolor("#0B2545")
                    cell.set_text_props(color="white", weight="bold")
                elif r == 2:
                    cell.set_facecolor("#FEF2F2")
                    if c == 0:
                        cell.set_text_props(color="#B91C1C", weight="bold")
                elif r == 1:
                    cell.set_facecolor("#FFFBEB")
                else:
                    cell.set_facecolor("#F0F9FF")
        else:
            # NO OIL / LOOK-ALIKE REJECTED VIEW
            ax_l = fig.add_axes([0.06, 0.42, 0.42, 0.42])
            ax_l.imshow(vv, cmap="gray", vmin=-28, vmax=-5)
            ax_l.set_title("Input SAR Image (No Oil Boundary Drawn)", fontsize=9.5, fontweight="bold", color="#0B2545")
            ax_l.axis("off")

            ax_r = fig.add_axes([0.52, 0.42, 0.42, 0.42])
            im = ax_r.imshow(prob_map, cmap="inferno", vmin=0.0, vmax=1.0)
            ax_r.set_title(
                f"Neeraksh U-Net Probability Map\nMax p = {float(np.max(prob_map)):.4f} < 0.50 Threshold",
                fontsize=9.5, fontweight="bold", color="#166534",
            )
            ax_r.axis("off")
            fig.colorbar(im, ax=ax_r, fraction=0.046, pad=0.03)

            ax_box = fig.add_axes([0.06, 0.10, 0.88, 0.25])
            ax_box.axis("off")
            reason = detection.get("reason", "No pixels exceeded the 0.50 oil-slick probability threshold.")
            summary_txt = (
                "FALSE-ALARM REJECTION SUMMARY\n\n"
                f"• Detection Status:  NO OIL SLICK CONFIRMED (is_oil_slick = False)\n"
                f"• Maximum Pixel Oil Probability:  {float(np.max(prob_map)):.4f}  (Required Threshold: >= 0.5000)\n"
                f"• Mean Scene Oil Probability:  {float(np.mean(prob_map)):.5f}\n"
                f"• Mean VV Backscatter:  {float(np.mean(vv)):.2f} dB\n"
                f"• Decision Reason:  {reason}\n\n"
                "Result: Drift hindcast/forecast and vessel attribution were safely bypassed — ZERO false alarms triggered."
            )
            ax_box.text(
                0.03, 0.5, summary_txt,
                va="center", ha="left", fontsize=9.3, color="#0F172A",
                bbox=dict(boxstyle="round,pad=0.8", facecolor="#F0FDF4", edgecolor="#16A34A", lw=1.8),
            )

        pdf.savefig(fig)
        plt.close(fig)

        # ══════════════════════════════════════════════════════════════════════
        # PAGE 2: HOW AQUATRACE VERIFIED IT — SAR PHYSICS & PROBABILITY GRAPHS
        # ══════════════════════════════════════════════════════════════════════
        fig2 = plt.figure(figsize=(8.5, 11.0), dpi=160)
        fig2.patch.set_facecolor("white")
        fig2.text(
            0.05, 0.96,
            "PAGE 2 — HOW AQUATRACE DETERMINED THE VERDICT (SAR + DEEP LEARNING EVIDENCE)",
            fontsize=11.5, fontweight="bold", color="#0B2545",
        )
        fig2.text(
            0.05, 0.938,
            "Model: Neeraksh U-Net (ResNet-34 Encoder) | Dual-Polarization Sentinel-1 SAR ([-30, 0] dB -> [0, 1]) | Threshold p >= 0.50",
            fontsize=8.2, color="#475569",
        )

        # Top row: 3-panel SAR triptych
        a1 = fig2.add_axes([0.05, 0.58, 0.28, 0.30])
        a2 = fig2.add_axes([0.36, 0.58, 0.28, 0.30])
        a3 = fig2.add_axes([0.68, 0.58, 0.28, 0.30])

        a1.imshow(vv, cmap="gray", vmin=-28, vmax=-5)
        a1.set_title("1. Calibrated SAR (VV dB)", fontsize=8.8, fontweight="bold")
        a1.axis("off")

        im2 = a2.imshow(prob_map, cmap="inferno", vmin=0.0, vmax=1.0)
        a2.set_title("2. Oil Probability Map", fontsize=8.8, fontweight="bold")
        a2.axis("off")
        fig2.colorbar(im2, ax=a2, fraction=0.046, pad=0.02)

        a3.imshow(vv, cmap="gray", vmin=-28, vmax=-5)
        if is_oil and np.any(mask):
            ov = np.zeros((*mask.shape, 4), dtype=np.float32)
            ov[mask] = [0.95, 0.12, 0.12, 0.45]
            a3.imshow(ov)
            a3.contour(mask.astype(float), levels=[0.5], colors=["#FF0000"], linewidths=1.6)
            a3.set_title("3. Red Boundary Mask", fontsize=8.8, fontweight="bold", color="#B91C1C")
        else:
            a3.set_title("3. Clean / Rejected", fontsize=8.8, fontweight="bold", color="#166534")
        a3.axis("off")

        # Bottom row: 2 quantitative graphs
        g1 = fig2.add_axes([0.08, 0.14, 0.39, 0.34])
        bins = np.linspace(-30, -2, 50)
        ocean_vals = vv[~mask].ravel()
        oil_vals = vv[mask].ravel()
        g1.hist(ocean_vals, bins=bins, density=True, alpha=0.55, color="#0284C7", label=f"Ocean / Bg (mean={np.mean(ocean_vals):.1f} dB)")
        if oil_vals.size > 10:
            g1.hist(oil_vals, bins=bins, density=True, alpha=0.70, color="#DC2626", label=f"Detected Oil (mean={np.mean(oil_vals):.1f} dB)")
            g1.axvline(np.mean(oil_vals), color="#991B1B", ls="--", lw=1.5)
        g1.axvline(np.mean(ocean_vals), color="#0369A1", ls="--", lw=1.5)
        g1.set_title("A. SAR VV Backscatter Damping (dB)", fontsize=9.5, fontweight="bold", color="#0B2545")
        g1.set_xlabel("VV Backscatter σ⁰ (dB)", fontsize=8.5)
        g1.set_ylabel("Density", fontsize=8.5)
        g1.legend(fontsize=7.5)
        g1.grid(alpha=0.25)

        g2 = fig2.add_axes([0.55, 0.14, 0.40, 0.34])
        g2.hist(prob_map.ravel(), bins=45, range=(0, 1), color="#334155", alpha=0.82, log=True)
        g2.axvline(0.5, color="#DC2626", lw=2.0, label="Oil Decision Gate (p = 0.50)")
        g2.axvspan(0.5, 1.0, color="#FCA5A5", alpha=0.25, label="Oil Region")
        g2.axvspan(0.0, 0.5, color="#BAE6FD", alpha=0.20, label="Ocean / Look-Alike")
        g2.set_title("B. Neeraksh U-Net Probability Gate", fontsize=9.5, fontweight="bold", color="#0B2545")
        g2.set_xlabel("Pixel Oil Probability p(x, y)", fontsize=8.5)
        g2.set_ylabel("Pixel Count (log)", fontsize=8.5)
        g2.legend(fontsize=7.5)
        g2.grid(alpha=0.25)

        fig2.text(
            0.05, 0.04,
            "AquaTrace Maritime Oil-Spill Forensics  |  Pipeline: Sentinel-1 SAR -> Neeraksh U-Net -> Dąbrowska (2024) Semi-Markov Drift -> XGBoost + TreeSHAP",
            fontsize=7.8, color="#64748B",
        )
        pdf.savefig(fig2)
        plt.close(fig2)

    return buf.getvalue()
