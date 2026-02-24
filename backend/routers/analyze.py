import heapq
from typing import Any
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
    clinical_assessment: Any   # dict with structured sections, or str fallback
    rank: int


@router.post("/batch", response_model=list[AnalysisResult])
def analyze_batch(patients: list[PatientRequest]):
    """
    Accept a list of patients, run the full pipeline for each,
    and return them sorted by priority (highest first).
    """
    if not patients:
        raise HTTPException(status_code=400, detail="No patients provided")

    bq = get_client(GCP_PROJECT)
    queue = []

    for p in patients:
        patient = p.model_dump()
        sid, hid, xdate = p.subject_id, p.hadm_id, p.xray_date

        admit_type = fetch_admission_type(bq, hid)
        lab_rows   = fetch_labs(bq, hid, xdate)
        lab_trends = compress_labs(lab_rows)
        vitals     = fetch_vitals(bq, sid, hid, xdate)
        microbio   = fetch_microbiology(bq, sid, hid, xdate)
        cxr_scores = get_cxr_scores(sid)

        result = analyze_patient(patient, cxr_scores, admit_type, lab_trends, vitals, microbio)
        score  = result.get("priority_score", 5)
        heapq.heappush(queue, (-score, sid, result))

    sorted_results = []
    rank = 1
    while queue:
        neg_score, sid, result = heapq.heappop(queue)
        sorted_results.append(AnalysisResult(
            subject_id=sid,
            priority_score=-neg_score,
            clinical_assessment=result.get("clinical_assessment", ""),
            rank=rank,
        ))
        rank += 1

    return sorted_results


@router.post("/patient", response_model=AnalysisResult)
def analyze_single(patient: PatientRequest):
    """Run pipeline for a single patient (no queue sorting)."""
    bq = get_client(GCP_PROJECT)
    p  = patient
    sid, hid, xdate = p.subject_id, p.hadm_id, p.xray_date

    admit_type = fetch_admission_type(bq, hid)
    lab_rows   = fetch_labs(bq, hid, xdate)
    lab_trends = compress_labs(lab_rows)
    vitals     = fetch_vitals(bq, sid, hid, xdate)
    microbio   = fetch_microbiology(bq, sid, hid, xdate)
    cxr_scores = get_cxr_scores(sid)

    result = analyze_patient(
        patient.model_dump(), cxr_scores, admit_type, lab_trends, vitals, microbio
    )
    return AnalysisResult(
        subject_id=sid,
        priority_score=result.get("priority_score", 5),
        clinical_assessment=result.get("clinical_assessment", ""),
        rank=1,
    )
