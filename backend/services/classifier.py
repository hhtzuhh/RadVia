"""
CXR classifier service.

Calls the cxr-service (port 8001) for live inference + heatmap when an image
exists for the patient. Falls back to demo_scores.json for mock/extra patients.
"""

import json
import os
import logging

import requests as http

from config import CXR_SERVICE_URL

log = logging.getLogger("classifier")

_SCORES_PATH = os.path.join(os.path.dirname(__file__), '..', 'demo_scores.json')
_IMAGES_DIR  = os.path.join(os.path.dirname(__file__), '..', 'static', 'images')

with open(_SCORES_PATH) as f:
    _raw = json.load(f)

DEMO_SCORES: dict[int, dict[str, float]] = {int(k): v for k, v in _raw.items()}

# In-memory cache — populated on first call (e.g. during /analyze/batch),
# reused by subsequent calls (e.g. /cxr/bbox) to avoid redundant inference.
_cache: dict[int, tuple[dict[str, float], str | None]] = {}


def get_cxr_scores(subject_id: int) -> tuple[dict[str, float], str | None]:
    """
    Returns (cxr_scores_dict, heatmap_b64_or_None).

    If a real image exists and cxr-service is reachable, runs live inference.
    Otherwise falls back to demo_scores.json with no heatmap.
    Results are cached in-memory so repeated calls (e.g. bbox) are instant.
    """
    if subject_id in _cache:
        log.debug("cache hit for subject_id=%s", subject_id)
        return _cache[subject_id]

    image_path = os.path.join(_IMAGES_DIR, f"{subject_id}.jpg")

    if os.path.exists(image_path):
        try:
            with open(image_path, "rb") as f:
                resp = http.post(
                    f"{CXR_SERVICE_URL}/predict",
                    files={"file": ("image.jpg", f, "image/jpeg")},
                    timeout=60,
                )
            if resp.status_code == 200:
                data = resp.json()
                result = data["probabilities"], data.get("heatmap_b64")
                _cache[subject_id] = result
                return result
            log.warning("cxr-service returned %s", resp.status_code)
        except Exception as e:
            log.warning("cxr-service unreachable (%s) — using demo_scores.json", e)

    result = DEMO_SCORES.get(subject_id, {}), None
    _cache[subject_id] = result
    return result
