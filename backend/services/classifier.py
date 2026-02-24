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


def get_cxr_scores(subject_id: int) -> tuple[dict[str, float], str | None]:
    """
    Returns (cxr_scores_dict, heatmap_b64_or_None).

    If a real image exists and cxr-service is reachable, runs live inference.
    Otherwise falls back to demo_scores.json with no heatmap.
    """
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
                return data["probabilities"], data.get("heatmap_b64")
            log.warning("cxr-service returned %s", resp.status_code)
        except Exception as e:
            log.warning("cxr-service unreachable (%s) — using demo_scores.json", e)

    return DEMO_SCORES.get(subject_id, {}), None
