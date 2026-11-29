"""
aquatrace_sar.detector
~~~~~~~~~~~~~~~~~~~~~~
Neeraksh U-Net (ResNet34) Sentinel-1 SAR oil slick detector.
Loads goyalharshit18/Neeraksh-oil-detection, clips VV/VH dB to [-30, 0],
normalizes to [0, 1], runs segmentation (threshold 0.5), and extracts
GeoJSON polygon, area (km^2), centroid (lat, lon), elongation ratio, and confidence.
"""

from __future__ import annotations

import math
import os
from typing import Any, Dict, List, Optional, Sequence

import numpy as np

NEERAKSH_REPO_ID = "goyalharshit18/Neeraksh-oil-detection"
METERS_PER_DEG_LAT = 111_320.0
MIN_SLICK_AREA_KM2 = 0.05


def preprocess_sar_db(vv_vh_db: np.ndarray) -> np.ndarray:
    """
    Preprocess (H, W, 2) or (H, W) Sentinel-1 dB array:
    clip to [-30, 0] dB and normalize linearly to [0, 1].
    """
    arr = np.asarray(vv_vh_db, dtype=np.float32)
    if arr.ndim == 2:
        arr = np.stack([arr, arr], axis=-1)
    clipped = np.clip(arr, -30.0, 0.0)
    norm = (clipped + 30.0) / 30.0
    return np.clip(norm, 0.0, 1.0)


def _pixel_to_lonlat(row: float, col: float, height: int, width: int, bbox: Sequence[float]) -> List[float]:
    min_lon, min_lat, max_lon, max_lat = [float(x) for x in bbox]
    lon = min_lon + (col / max(width - 1, 1)) * (max_lon - min_lon)
    lat = max_lat - (row / max(height - 1, 1)) * (max_lat - min_lat)
    return [round(lon, 6), round(lat, 6)]


def _polygon_area_km2(coords_lonlat: List[List[float]]) -> float:
    if len(coords_lonlat) < 3:
        return 0.0
    lats = [c[1] for c in coords_lonlat]
    mean_lat = sum(lats) / len(lats)
    cos_lat = max(math.cos(math.radians(mean_lat)), 1e-6)
    xs = [c[0] * METERS_PER_DEG_LAT * cos_lat for c in coords_lonlat]
    ys = [c[1] * METERS_PER_DEG_LAT for c in coords_lonlat]
    area_m2 = 0.5 * abs(
        sum(xs[i] * ys[(i + 1) % len(xs)] - xs[(i + 1) % len(xs)] * ys[i] for i in range(len(xs)))
    )
    return area_m2 / 1_000_000.0


def extract_slick_features(
    prob_map: np.ndarray,
    bbox: Sequence[float],
    threshold: float = 0.5,
    min_area_km2: float = MIN_SLICK_AREA_KM2,
) -> Dict[str, Any]:
    """
    Convert a (H, W) probability map into GeoJSON polygon + geometric metrics.
    Returns is_oil_slick=False cleanly if no valid slick exceeds threshold & min_area_km2.
    """
    from skimage import measure

    prob = np.asarray(prob_map, dtype=np.float32)
    mask = prob >= threshold
    if not np.any(mask):
        return {
            "is_oil_slick": False,
            "confidence": float(np.max(prob)) if prob.size else 0.0,
            "area_km2": 0.0,
            "centroid": None,
            "elongation_ratio": 1.0,
            "geojson": None,
            "reason": "No pixels above segmentation threshold",
        }

    labeled = measure.label(mask, connectivity=2)
    regions = measure.regionprops(labeled, intensity_image=prob)
    if not regions:
        return {
            "is_oil_slick": False,
            "confidence": 0.0,
            "area_km2": 0.0,
            "centroid": None,
            "elongation_ratio": 1.0,
            "geojson": None,
            "reason": "No connected components detected",
        }

    # Pick largest connected slick region
    largest = max(regions, key=lambda r: r.area)
    comp_mask = (labeled == largest.label).astype(np.uint8)
    contours = measure.find_contours(comp_mask, 0.5)
    if not contours:
        return {
            "is_oil_slick": False,
            "confidence": float(largest.intensity_mean),
            "area_km2": 0.0,
            "centroid": None,
            "elongation_ratio": 1.0,
            "geojson": None,
            "reason": "Unable to trace slick boundary contour",
        }

    main_contour = max(contours, key=len)
    h, w = prob.shape
    ring = [_pixel_to_lonlat(r, c, h, w, bbox) for r, c in main_contour[::max(1, len(main_contour) // 120)]]
    if ring[0] != ring[-1]:
        ring.append(ring[0])

    area_km2 = _polygon_area_km2(ring)
    confidence = float(largest.intensity_mean)
    cy, cx = largest.centroid
    centroid_lon, centroid_lat = _pixel_to_lonlat(cy, cx, h, w, bbox)

    minor_ax = max(float(largest.axis_minor_length), 1e-3)
    major_ax = max(float(largest.axis_major_length), minor_ax)
    elongation_ratio = round(major_ax / minor_ax, 3)

    if area_km2 < min_area_km2:
        return {
            "is_oil_slick": False,
            "confidence": round(confidence, 4),
            "area_km2": round(area_km2, 4),
            "centroid": {"lat": centroid_lat, "lon": centroid_lon},
            "elongation_ratio": elongation_ratio,
            "geojson": None,
            "reason": f"Detected region ({area_km2:.4f} km^2) below minimum slick area ({min_area_km2} km^2)",
        }

    geojson = {
        "type": "Feature",
        "properties": {
            "kind": "detected_oil_slick",
            "area_km2": round(area_km2, 4),
            "confidence": round(confidence, 4),
            "elongation_ratio": elongation_ratio,
            "centroid_lat": centroid_lat,
            "centroid_lon": centroid_lon,
        },
        "geometry": {
            "type": "Polygon",
            "coordinates": [ring],
        },
    }

    return {
        "is_oil_slick": True,
        "confidence": round(confidence, 4),
        "area_km2": round(area_km2, 4),
        "centroid": {"lat": centroid_lat, "lon": centroid_lon},
        "elongation_ratio": elongation_ratio,
        "geojson": geojson,
    }


class NeerakshDetector:
    """Wrapper around goyalharshit18/Neeraksh-oil-detection (U-Net ResNet34)."""

    def __init__(self, repo_id: str = NEERAKSH_REPO_ID, device: Optional[str] = None) -> None:
        self.repo_id = repo_id
        self.device = device
        self._model = None

    def _load_model(self) -> None:
        if self._model is not None:
            return
        import torch
        import segmentation_models_pytorch as smp
        from huggingface_hub import hf_hub_download, list_repo_files

        if self.device is None:
            self.device = "cuda" if torch.cuda.is_available() else "cpu"

        import glob
        weight_path = None
        # Fast offline-first check in local HuggingFace cache
        hf_cache_glob = os.path.join(
            os.path.expanduser("~"),
            ".cache",
            "huggingface",
            "hub",
            f"models--{self.repo_id.replace('/', '--')}",
            "snapshots",
            "*",
            "*.pth",
        )
        cached = glob.glob(hf_cache_glob)
        if cached:
            weight_path = cached[0]
        else:
            files = list_repo_files(self.repo_id)
            weight_candidates = [f for f in files if f.endswith((".pth", ".pt", ".bin", ".safetensors"))]
            if not weight_candidates:
                raise FileNotFoundError(f"No PyTorch weight file found in HuggingFace repo {self.repo_id}")
            weight_path = hf_hub_download(repo_id=self.repo_id, filename=weight_candidates[0])
        state = torch.load(weight_path, map_location=self.device)
        if isinstance(state, dict) and "state_dict" in state:
            state = state["state_dict"]
        elif isinstance(state, dict) and "model_state_dict" in state:
            state = state["model_state_dict"]

        # Detect input channel count (2 for VV+VH, 3 if RGB-adapted, 1 if VV-only)
        in_channels = 2
        if isinstance(state, dict):
            for k, v in state.items():
                if "conv1.weight" in k and hasattr(v, "shape") and len(v.shape) == 4:
                    in_channels = int(v.shape[1])
                    break

        model = smp.Unet(
            encoder_name="resnet34",
            encoder_weights=None,
            in_channels=in_channels,
            classes=1,
        )
        cleaned_state = {k.replace("module.", ""): v for k, v in state.items()} if isinstance(state, dict) else state
        model.load_state_dict(cleaned_state, strict=False)
        model.to(self.device)
        model.eval()
        self._model = model
        self._in_channels = in_channels

    def predict_with_prob_map(
        self,
        vv_vh_db: np.ndarray,
        bbox: Sequence[float],
        threshold: float = 0.5,
    ) -> tuple[Dict[str, Any], np.ndarray]:
        """Run Neeraksh inference on calibrated (H, W, 2) VV/VH dB array and return (features, prob_map)."""
        import torch

        self._load_model()
        norm = preprocess_sar_db(vv_vh_db)
        if self._in_channels == 1:
            x = norm[:, :, :1]
        elif self._in_channels == 3:
            ratio = np.clip(norm[:, :, 0:1] - norm[:, :, 1:2] + 0.5, 0.0, 1.0)
            x = np.concatenate([norm[:, :, :2], ratio], axis=-1)
        else:
            # goyalharshit18/Neeraksh-oil-detection expects [VH, VV] channel order
            x = norm[:, :, ::-1].copy()

        tensor = torch.from_numpy(np.transpose(x, (2, 0, 1))).unsqueeze(0).to(self.device)
        with torch.no_grad():
            logits = self._model(tensor)
            prob_map = torch.sigmoid(logits).squeeze().cpu().numpy()

        return extract_slick_features(prob_map, bbox=bbox, threshold=threshold), prob_map

    def predict_from_sar_db(
        self,
        vv_vh_db: np.ndarray,
        bbox: Sequence[float],
        threshold: float = 0.5,
    ) -> Dict[str, Any]:
        """Run Neeraksh inference on calibrated (H, W, 2) VV/VH dB array."""
        det, _ = self.predict_with_prob_map(vv_vh_db, bbox=bbox, threshold=threshold)
        return det
