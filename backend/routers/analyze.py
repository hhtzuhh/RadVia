import heapq
from typing import Any, Optional
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from config import GCP_PROJECT
from services.bigquery import (
    get_client, fetch_admission_type, fetch_labs, compress_labs,
    fetch_vitals, fetch_microbiology,
)
from services.classifier import get_cxr_scores
from services.medgemma import analyze_patient

router = APIRouter(prefix="/analyze", tags=["analyze"])


class PatientRequest(BaseModel):
    subject_id: int
    hadm_id: int
    xray_date: str        # "YYYY-MM-DD HH:MM:SS"
    unit: str
    order_note: str


class AnalysisResult(BaseModel):
    subject_id: int
    priority_score: int
    clinical_assessment: Any          # structured dict or str fallback
    rank: int
    heatmap_b64: Optional[str] = None # base64 PNG heatmap from cxr-service


def _run_patient(p: PatientRequest, bq) -> dict:
    patient = p.model_dump()
    sid, hid, xdate = p.subject_id, p.hadm_id, p.xray_date

    admit_type = fetch_admission_type(bq, hid)
    lab_rows   = fetch_labs(bq, hid, xdate)
    lab_trends = compress_labs(lab_rows)
    vitals     = fetch_vitals(bq, sid, hid, xdate)
    microbio   = fetch_microbiology(bq, sid, hid, xdate)

    cxr_scores, heatmap_b64 = get_cxr_scores(sid)

    result = analyze_patient(patient, cxr_scores, admit_type, lab_trends, vitals, microbio)
    result["heatmap_b64"] = heatmap_b64
    return result


@router.post("/batch", response_model=list[AnalysisResult])
def analyze_batch(patients: list[PatientRequest]):
    if not patients:
        raise HTTPException(status_code=400, detail="No patients provided")

    bq    = get_client(GCP_PROJECT)
    queue = []

    for p in patients:
        result = _run_patient(p, bq)
        score  = result.get("priority_score", 5)
        heapq.heappush(queue, (-score, p.subject_id, result))

    sorted_results, rank = [], 1
    while queue:
        neg_score, sid, result = heapq.heappop(queue)
        sorted_results.append(AnalysisResult(
            subject_id=sid,
            priority_score=-neg_score,
            clinical_assessment=result.get("clinical_assessment", ""),
            rank=rank,
            heatmap_b64=result.get("heatmap_b64"),
        ))
        rank += 1

    return sorted_results


@router.post("/patient", response_model=AnalysisResult)
def analyze_single(patient: PatientRequest):
    bq     = get_client(GCP_PROJECT)
    result = _run_patient(patient, bq)
    return AnalysisResult(
        subject_id=patient.subject_id,
        priority_score=result.get("priority_score", 5),
        clinical_assessment=result.get("clinical_assessment", ""),
        rank=1,
        heatmap_b64=result.get("heatmap_b64"),
    )
