"""
GET /heatmap/{subject_id}
Fetches the activation heatmap from cxr-service for a given patient.
Works regardless of MOCK_MODE — just needs the image in static/images/.
"""

import os
import requests as http
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from config import CXR_SERVICE_URL

router = APIRouter(prefix="/heatmap", tags=["heatmap"])

_IMAGES_DIR = os.path.join(os.path.dirname(__file__), '..', 'static', 'images')


class HeatmapResponse(BaseModel):
    subject_id: int
    heatmap_b64: str


@router.get("/{subject_id}", response_model=HeatmapResponse)
def get_heatmap(subject_id: int):
    image_path = os.path.join(_IMAGES_DIR, f"{subject_id}.jpg")

    if not os.path.exists(image_path):
        raise HTTPException(status_code=404, detail=f"No image for subject {subject_id}")

    try:
        with open(image_path, "rb") as f:
            resp = http.post(
                f"{CXR_SERVICE_URL}/predict",
                files={"file": ("image.jpg", f, "image/jpeg")},
                timeout=60,
            )
        if resp.status_code != 200:
            raise HTTPException(status_code=502, detail="cxr-service error")

        data = resp.json()
        return HeatmapResponse(subject_id=subject_id, heatmap_b64=data["heatmap_b64"])

    except http.exceptions.ConnectionError:
        raise HTTPException(status_code=503, detail="cxr-service unavailable")
