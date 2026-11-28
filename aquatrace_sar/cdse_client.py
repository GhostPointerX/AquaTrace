"""
aquatrace_sar.cdse_client
~~~~~~~~~~~~~~~~~~~~~~~~~
Copernicus Data Space Ecosystem (CDSE) OAuth2 + Sentinel Hub Process API client
for fetching calibrated Sentinel-1 GRD (VV + VH in dB) for any (bbox, date window).
"""

from __future__ import annotations

import io
import os
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
import requests
from dotenv import load_dotenv

load_dotenv()

CDSE_TOKEN_URL = (
    "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
)
CDSE_CATALOG_URL = "https://sh.dataspace.copernicus.eu/api/v1/catalog/1.0.0/search"
CDSE_PROCESS_URL = "https://sh.dataspace.copernicus.eu/api/v1/process"

# Evalscript returning 2-band float32 GeoTIFF: Band 1 = VV (dB), Band 2 = VH (dB)
S1_DB_EVALSCRIPT = """//VERSION=3
function setup() {
  return {
    input: [{ bands: ["VV", "VH"], units: "LINEAR_POWER" }],
    output: { bands: 2, sampleType: "FLOAT32" }
  };
}
function toDb(val) {
  if (val <= 1e-6) return -30.0;
  return Math.max(-35.0, Math.min(5.0, 10.0 * Math.log10(val)));
}
function evaluatePixel(sample) {
  return [toDb(sample.VV), toDb(sample.VH)];
}
"""


class CDSEClient:
    """OAuth2 client for CDSE Sentinel-1 GRD imagery."""

    def __init__(
        self,
        client_id: Optional[str] = None,
        client_secret: Optional[str] = None,
        timeout: int = 60,
    ) -> None:
        self.client_id = client_id or os.getenv("CDSE_CLIENT_ID", "")
        self.client_secret = client_secret or os.getenv("CDSE_CLIENT_SECRET", "")
        self.timeout = timeout
        self._access_token: Optional[str] = None
        self._token_expires_at: float = 0.0

        if not self.client_id or not self.client_secret:
            raise ValueError(
                "CDSE_CLIENT_ID and CDSE_CLIENT_SECRET must be set in environment or .env"
            )

    def authenticate(self, force_refresh: bool = False) -> str:
        """Obtain or reuse a CDSE OAuth2 bearer token."""
        now = time.time()
        if not force_refresh and self._access_token and now < self._token_expires_at - 30:
            return self._access_token

        resp = requests.post(
            CDSE_TOKEN_URL,
            data={
                "grant_type": "client_credentials",
                "client_id": self.client_id,
                "client_secret": self.client_secret,
            },
            timeout=self.timeout,
        )
        resp.raise_for_status()
        payload = resp.json()
        self._access_token = payload["access_token"]
        self._token_expires_at = now + float(payload.get("expires_in", 600))
        return self._access_token

    def search_sentinel1_scenes(
        self,
        bbox: Sequence[float],
        start_date: str,
        end_date: str,
        limit: int = 5,
    ) -> List[Dict[str, Any]]:
        """Query CDSE STAC catalog for available Sentinel-1 GRD scenes."""
        token = self.authenticate()
        body = {
            "bbox": [float(x) for x in bbox],
            "datetime": f"{start_date}/{end_date}",
            "collections": ["sentinel-1-grd"],
            "limit": limit,
        }
        resp = requests.post(
            CDSE_CATALOG_URL,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            json=body,
            timeout=self.timeout,
        )
        resp.raise_for_status()
        features = resp.json().get("features", [])
        return [
            {
                "id": f.get("id"),
                "datetime": f.get("properties", {}).get("datetime"),
                "bbox": f.get("bbox"),
            }
            for f in features
        ]

    def fetch_sentinel1_grd_db(
        self,
        bbox: Sequence[float],
        start_date: str,
        end_date: str,
        width: int = 512,
        height: int = 512,
    ) -> Tuple[np.ndarray, Dict[str, Any]]:
        """
        Fetch calibrated Sentinel-1 GRD (VV, VH in dB) for any [min_lon, min_lat, max_lon, max_lat]
        and ISO date/time window.

        Returns:
            (array of shape (height, width, 2) float32 in dB, metadata dict)
        """
        import tifffile

        token = self.authenticate()
        bbox_list = [float(x) for x in bbox]
        if len(bbox_list) != 4:
            raise ValueError("bbox must be [min_lon, min_lat, max_lon, max_lat]")

        scenes = self.search_sentinel1_scenes(bbox_list, start_date, end_date, limit=3)
        acquisition_time = scenes[0]["datetime"] if scenes else end_date

        payload = {
            "input": {
                "bounds": {
                    "bbox": bbox_list,
                    "properties": {"crs": "http://www.opengis.net/def/crs/EPSG/0/4326"},
                },
                "data": [
                    {
                        "type": "sentinel-1-grd",
                        "dataFilter": {
                            "timeRange": {"from": start_date, "to": end_date},
                            "acquisitionMode": "IW",
                            "polarization": "DV",
                            "mosaickingOrder": "mostRecent",
                        },
                        "processing": {
                            "backCoeff": "SIGMA0_ELLIPSOID",
                            "orthorectify": True,
                        },
                    }
                ],
            },
            "output": {
                "width": int(width),
                "height": int(height),
                "responses": [{"identifier": "default", "format": {"type": "image/tiff"}}],
            },
            "evalscript": S1_DB_EVALSCRIPT,
        }

        resp = requests.post(
            CDSE_PROCESS_URL,
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
                "Accept": "image/tiff",
            },
            json=payload,
            timeout=self.timeout,
        )
        resp.raise_for_status()

        arr = tifffile.imread(io.BytesIO(resp.content)).astype(np.float32)
        if arr.ndim == 2:
            arr = np.stack([arr, arr], axis=-1)
        elif arr.ndim == 3 and arr.shape[0] == 2 and arr.shape[-1] != 2:
            arr = np.transpose(arr, (1, 2, 0))

        meta = {
            "bbox": bbox_list,
            "start_date": start_date,
            "end_date": end_date,
            "acquisition_time": acquisition_time,
            "scene_id": scenes[0]["id"] if scenes else None,
            "width": int(arr.shape[1]),
            "height": int(arr.shape[0]),
            "bands": ["VV_dB", "VH_dB"],
        }
        return arr, meta
