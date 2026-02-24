"""
MedGemma service — calls Vertex AI dedicated endpoint.
"""

import re
from google.cloud import aiplatform
from config import GCP_PROJECT, GCP_REGION, MEDGEMMA_ENDPOINT_ID

SYSTEM_PROMPT = (
    "You are a clinical triage AI assisting radiologists. "
    "You receive chest X-ray classifier scores and patient clinical context. "
    "Your job is to assess urgency and help the radiologist prioritize their reading queue. "
    "Write clearly and concisely in clinical language. "
    "Always respond using exactly the labeled format requested — no extra text before or after."
)

_endpoint = None


def _get_endpoint():
    global _endpoint
    if _endpoint is None:
        aiplatform.init(project=GCP_PROJECT, location=GCP_REGION)
        _endpoint = aiplatform.Endpoint(endpoint_name=MEDGEMMA_ENDPOINT_ID)
    return _endpoint


def build_user_prompt(patient: dict, cxr_scores: dict, admit_type: str,
                      lab_trends: list[str], vitals: list[str], microbio: list[str]) -> str:
    cxr_top = sorted(
        [(k, v) for k, v in cxr_scores.items() if v >= 0.15],
        key=lambda x: x[1], reverse=True
    )
    cxr_str   = "\n".join(f"  {k}: {v:.2f}" for k, v in cxr_top) or "  No significant findings"
    lab_str   = "\n".join(lab_trends) if lab_trends else "  No abnormal labs"
    vital_str = "\n".join(vitals) if vitals else "  Not available"
    micro_str = "\n".join(microbio) if microbio else "  No cultures"

    return f"""PATIENT REQUEST
Unit: {patient['unit']}
Order note: {patient['order_note']}
Admission type: {admit_type}

CXR AI CLASSIFIER (probabilities >= 0.15)
{cxr_str}

LAB TRENDS (abnormal tests, values in time order)
{lab_str}

VITALS (most recent)
{vital_str}

MICROBIOLOGY
{micro_str}

Respond in exactly this format. Use plain text only — no markdown, no asterisks, no bullet symbols:

ASSESSMENT: <2-3 sentence clinical summary of the most important findings>
KEY FINDINGS: <comma-separated list of top 3-5 concerns>
PRIORITY: <single integer 1-10, where 10 is most urgent>
RATIONALE: <1-2 sentence justification for the priority score>
RECOMMENDATION: <1-2 sentence guidance for the radiologist on what to look for>"""


def parse_response(text: str) -> dict:
    # Strip model artifacts
    clean = text.split("<unused95>")[-1].strip() if "<unused95>" in text else text.strip()
    clean = re.sub(r"^Output:\s*", "", clean, flags=re.IGNORECASE).strip()

    # Lookahead on section names — works whether MedGemma uses newlines or not
    BOUNDARY = r"(?=ASSESSMENT:|KEY FINDINGS:|PRIORITY:|RATIONALE:|RECOMMENDATION:|$)"

    def extract(key: str) -> str:
        m = re.search(rf"{re.escape(key)}:\s*(.+?){BOUNDARY}", clean, re.DOTALL | re.IGNORECASE)
        return m.group(1).strip() if m else ""

    assessment     = extract("ASSESSMENT")
    key_findings   = extract("KEY FINDINGS")
    rationale      = extract("RATIONALE")
    recommendation = extract("RECOMMENDATION")
    priority_raw   = extract("PRIORITY")

    # Score: try extracted section first, then scan full text
    score = 5
    for src in [priority_raw, clean]:
        for pattern in [r"(\d+)\s*/\s*10", r"(\d+)"]:
            m = re.search(pattern, src, re.IGNORECASE)
            if m:
                candidate = int(m.group(1))
                if 1 <= candidate <= 10:
                    score = candidate
                    break
        if score != 5:
            break

    # Fallback: if nothing parsed, return raw text in assessment
    if not assessment:
        assessment = clean

    return {
        "priority_score": score,
        "clinical_assessment": {
            "assessment":     assessment,
            "key_findings":   key_findings,
            "rationale":      rationale,
            "recommendation": recommendation,
        },
    }


def call_medgemma(user_prompt: str) -> str:
    endpoint = _get_endpoint()

    prompt = (
        f"<start_of_turn>user\n"
        f"{SYSTEM_PROMPT}\n\n"
        f"{user_prompt}<end_of_turn>\n"
        f"<start_of_turn>model\n"
    )

    instances = [{
        "prompt": prompt,
        "max_tokens": 1024,
        "temperature": 0.0,
    }]
    response = endpoint.predict(instances=instances)

    raw = response.predictions[0]
    if isinstance(raw, str):
        marker = "<start_of_turn>model\n"
        return raw.split(marker)[-1].strip()
    if isinstance(raw, dict):
        return raw.get("choices", [{}])[0].get("message", {}).get("content", str(raw))
    return str(raw)


def analyze_patient(patient: dict, cxr_scores: dict, admit_type: str,
                    lab_trends: list[str], vitals: list[str], microbio: list[str]) -> dict:
    user_prompt = build_user_prompt(patient, cxr_scores, admit_type, lab_trends, vitals, microbio)
    raw = call_medgemma(user_prompt)
    result = parse_response(raw)
    result["subject_id"] = patient["subject_id"]
    return result
