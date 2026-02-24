"""
GET /heatmap/{subject_id}
Returns the activation heatmap for a patient.
Uses get_cxr_scores() so results are cached — no redundant cxr-service inference.
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from services.classifier import get_cxr_scores

router = APIRouter(prefix="/heatmap", tags=["heatmap"])


class HeatmapResponse(BaseModel):
    subject_id: int
    heatmap_b64: str


@router.get("/{subject_id}", response_model=HeatmapResponse)
def get_heatmap(subject_id: int):
    _, heatmap_b64 = get_cxr_scores(subject_id)

    if not heatmap_b64:
        raise HTTPException(status_code=404, detail=f"No heatmap available for subject {subject_id}")

    return HeatmapResponse(subject_id=subject_id, heatmap_b64=heatmap_b64)
