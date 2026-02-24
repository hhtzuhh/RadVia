"""
ADK orchestrator agent for RadVia chat assistant.

Gemini 3 Flash routes medical questions to MedGemma and data requests
to BigQuery / CXR classifier service.
"""

import os
import logging

from google.adk.agents import LlmAgent
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService

from config import GCP_PROJECT, GCP_REGION, GOOGLE_API_KEY
from services import bigquery as bq_service
from services.classifier import get_cxr_scores
from services.medgemma import _get_endpoint

log = logging.getLogger("agent")

# ── Auth: prefer AI Studio API key, fall back to Vertex AI ADC ───────────────
if GOOGLE_API_KEY:
    os.environ["GOOGLE_API_KEY"] = GOOGLE_API_KEY
else:
    os.environ.setdefault("GOOGLE_GENAI_USE_VERTEXAI", "1")
    os.environ.setdefault("GOOGLE_CLOUD_PROJECT", GCP_PROJECT)
    os.environ.setdefault("GOOGLE_CLOUD_LOCATION", GCP_REGION)

_bq_client = None


def _get_bq():
    global _bq_client
    if _bq_client is None:
        _bq_client = bq_service.get_client(GCP_PROJECT)
    return _bq_client


# ── Tool 1: MedGemma clinical consult ────────────────────────────────────────

def medgemma_consult(question: str, patient_context: str) -> str:
    """
    Call MedGemma (specialized medical AI) for any clinical question about a patient.
    Use for: CXR interpretation, diagnosis, treatment implications, risk assessment,
    clinical decision support, and any medical or radiological question.

    Args:
        question: The specific clinical question to ask MedGemma.
        patient_context: Patient info string (unit, order note, priority score, findings).
    """
    try:
        endpoint = _get_endpoint()
        prompt = (
            "<start_of_turn>user\n"
            "You are a clinical AI assistant helping a radiologist. "
            "Answer the question concisely in clinical language. "
            "Be specific and actionable.\n\n"
            f"Patient context:\n{patient_context}\n\n"
            f"Question: {question}<end_of_turn>\n"
            "<start_of_turn>model\n"
        )
        instances = [{"prompt": prompt, "max_tokens": 512, "temperature": 0.2}]
        response = endpoint.predict(instances=instances)
        raw = response.predictions[0]
        if isinstance(raw, str):
            marker = "<start_of_turn>model\n"
            return raw.split(marker)[-1].strip()
        if isinstance(raw, dict):
            return raw.get("choices", [{}])[0].get("message", {}).get("content", str(raw))
        return str(raw)
    except Exception as e:
        log.error("medgemma_consult failed: %s", e)
        return f"MedGemma unavailable: {e}"


# ── Tool 2: BigQuery labs ─────────────────────────────────────────────────────

def get_patient_labs(subject_id: int, hadm_id: int, xray_date: str) -> str:
    """
    Fetch real patient lab results and vitals from BigQuery (MIMIC-IV database).
    Use when asked about lab values, blood work, test results, or vital signs.

    Args:
        subject_id: Patient subject ID (e.g. 10813665).
        hadm_id: Hospital admission ID (e.g. 26936609).
        xray_date: X-ray datetime string (e.g. '2174-08-08 23:59:59').
    """
    try:
        bq = _get_bq()
        rows = bq_service.fetch_labs(bq, hadm_id, xray_date)
        labs = bq_service.compress_labs(rows)
        vitals = bq_service.fetch_vitals(bq, subject_id, hadm_id, xray_date)
        if not labs and not vitals:
            return f"No abnormal labs or vitals found for patient {subject_id}."
        parts = []
        if labs:
            parts.append("Abnormal labs:\n" + "\n".join(labs))
        if vitals:
            parts.append("Recent vitals:\n" + "\n".join(vitals))
        return "\n\n".join(parts)
    except Exception as e:
        log.error("get_patient_labs failed: %s", e)
        return f"Could not fetch labs: {e}"


# ── Tool 3: CXR classifier findings ──────────────────────────────────────────

def get_cxr_findings(subject_id: int) -> str:
    """
    Get CXR AI classifier findings (probabilities) from the ELIXR-C foundation model.
    Use when asked about X-ray findings, CXR scores, or radiological probabilities.

    Args:
        subject_id: Patient subject ID.
    """
    try:
        scores, _ = get_cxr_scores(subject_id)
        if not scores:
            return f"No CXR scores available for patient {subject_id}."
        top = sorted(
            [(k, v) for k, v in scores.items() if v >= 0.10],
            key=lambda x: x[1], reverse=True,
        )
        if not top:
            return "CXR shows no significant findings (all probabilities < 0.10)."
        lines = [f"  {k}: {v:.2f}" for k, v in top[:8]]
        return "CXR classifier findings (ELIXR-C, prob ≥ 0.10):\n" + "\n".join(lines)
    except Exception as e:
        log.error("get_cxr_findings failed: %s", e)
        return f"Could not fetch CXR findings: {e}"


# ── ADK agent ─────────────────────────────────────────────────────────────────

root_agent = LlmAgent(
    model="gemini-3-flash-preview",
    name="radvia_assistant",
    description="RadVia radiology triage assistant with MedGemma, BigQuery, and CXR analysis.",
    instruction="""You are RadVia Assistant — a clinical AI for radiologists in a chest X-ray triage system.

You have three tools:
- medgemma_consult: Call MedGemma for any clinical, medical, or radiological question
- get_patient_labs: Pull real lab results and vitals from BigQuery (MIMIC-IV)
- get_cxr_findings: Get CXR AI classifier probabilities from ELIXR-C foundation model

When to use tools:
- Any clinical question, interpretation, or medical reasoning → medgemma_consult
- Questions about lab values, blood tests, or vitals → get_patient_labs
- Questions about X-ray findings or classifier scores → get_cxr_findings
- Chain multiple tools when relevant (e.g. labs + medgemma for full picture)

Style:
- Concise and clinical
- Cite which data source you used (MedGemma / BigQuery / CXR classifier)
- When the user mentions a patient, use the subject_id, hadm_id, xray_date from their context""",
    tools=[medgemma_consult, get_patient_labs, get_cxr_findings],
)

# ── Runner ────────────────────────────────────────────────────────────────────

session_service = InMemorySessionService()
runner = Runner(
    agent=root_agent,
    app_name="radvia",
    session_service=session_service,
)
