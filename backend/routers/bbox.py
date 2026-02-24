"""
BBox router — GET /cxr/bbox/{subject_id}

1. Fetch ELIXR-C scores via get_cxr_scores()
2. Filter top 3 findings with prob > 0.5 (fallback: top 1)
3. Pad image to square, base64-encode
4. Call MedGemma 1.5-4B IT vision endpoint (chat completions format)
5. Parse + normalize bbox JSON → return [{label, prob, box_2d}]
"""

import base64
import io
import json
import logging
import re

import numpy as np
import skimage.color
import skimage.util
from fastapi import APIRouter, HTTPException
from pathlib import Path
from PIL import Image

from google.cloud import aiplatform
from config import GCP_PROJECT, GCP_REGION, MEDGEMMA_ENDPOINT_ID
from services.classifier import get_cxr_scores

log = logging.getLogger("bbox")
router = APIRouter()

IMAGES_DIR = Path(__file__).parent.parent / "static" / "images"

_endpoint = None


def _get_endpoint():
    global _endpoint
    if _endpoint is None:
        aiplatform.init(project=GCP_PROJECT, location=GCP_REGION)
        _endpoint = aiplatform.Endpoint(endpoint_name=MEDGEMMA_ENDPOINT_ID)
    return _endpoint


def pad_to_square(pil_image: Image.Image) -> Image.Image:
    arr = skimage.util.img_as_ubyte(np.array(pil_image))
    if arr.ndim == 2:
        arr = skimage.color.gray2rgb(arr)
    if arr.shape[2] == 4:
        arr = skimage.color.rgba2rgb(arr)
    h, w = arr.shape[:2]
    if h < w:
        dh = w - h
        arr = np.pad(arr, ((dh // 2, dh - dh // 2), (0, 0), (0, 0)))
    elif w < h:
        dw = h - w
        arr = np.pad(arr, ((0, 0), (dw // 2, dw - dw // 2), (0, 0)))
    return Image.fromarray(arr)


def _build_prompt(findings_str: str) -> str:
    return (
        "Instructions:\n"
        "The following user query will require outputting bounding boxes. "
        "The format of bounding boxes coordinates is [y0, x0, y1, x1] where (y0, x0) must be "
        "top-left corner and (y1, x1) the bottom-right corner. This implies that x0 < x1 and y0 < y1. "
        "Always normalize the x and y coordinates the range [0, 1000], meaning that a bounding box "
        "starting at 15% of the image width would be associated with an x coordinate of 150. "
        'You MUST output a single parseable json list of objects enclosed into ```json...``` brackets, '
        'for instance ```json[{"box_2d": [800, 3, 840, 471], "label": "car"}, '
        '{"box_2d": [400, 22, 600, 73], "label": "dog"}]``` is a valid output. '
        "Now answer to the user query.\n\n"
        'Remember "left" refers to the patient\'s left side where the heart is and '
        "sometimes underneath an L in the upper right corner of the image.\n\n"
        "Query:\n"
        f"The AI classifier detected these findings with the following probabilities: {findings_str}.\n"
        "Where is each finding? Provide a separate bounding box for each one.\n"
        'Don\'t give a final answer without reasoning. Output the final answer in the format '
        '"Final Answer: X" where X is a JSON list of objects. '
        'Each object needs a "box_2d" and "label" key. Answer:'
    )


def _parse_bboxes(raw: str) -> list[dict]:
    json_match = re.search(r"```json\s*(.+?)\s*```", raw, re.DOTALL)
    if json_match:
        try:
            return json.loads(json_match.group(1))
        except json.JSONDecodeError:
            pass
    fa_match = re.search(r"Final Answer:\s*(\[.+?\])", raw, re.DOTALL)
    if fa_match:
        try:
            return json.loads(fa_match.group(1))
        except json.JSONDecodeError:
            pass
    return []


def _extract_thinking(raw: str) -> str:
    """
    Extract the clinical reasoning from the MedGemma response.
    Strips coordinate calculation steps (Determine bounding boxes, Normalize,
    Format the output, Final check) — keeps only the clinical analysis.
    Returns clean markdown text.
    """
    # Get everything before Final Answer
    parts = re.split(r"Final Answer\s*:", raw, maxsplit=1, flags=re.IGNORECASE)
    thinking = parts[0].strip() if len(parts) > 1 else raw.strip()

    # Remove bbox coordinate calculation steps and everything after them
    thinking = re.split(
        r"\d+\.\s*\*{0,2}(Determine bounding|Normalize coord|Format the output|Final check)",
        thinking, maxsplit=1, flags=re.IGNORECASE
    )[0].strip()

    # Strip leading "thought" artifact
    thinking = re.sub(r"^thought\s*", "", thinking, flags=re.IGNORECASE).strip()

    # Convert "1.**Step title:**" or "1.Step title:" → "\n\n**Step title**\n\n"
    # Using **bold** is more reliable than ### (doesn't need strict line-start rules)
    thinking = re.sub(
        r"\d+\.\s*\*{0,2}([^*\n:]{3,60}?)\*{0,2}:\s*",
        r"\n\n**\1**\n\n",
        thinking
    )

    # Remove any leftover stray asterisks (not part of **...**)
    thinking = re.sub(r"(?<!\*)\*(?!\*)", "", thinking)

    # Collapse excessive blank lines
    thinking = re.sub(r"\n{3,}", "\n\n", thinking)

    return thinking.strip()


@router.get("/cxr/bbox/{subject_id}")
def get_bbox(subject_id: int):
    # 1. Get classifier scores
    prob_dict, _ = get_cxr_scores(subject_id)
    if not prob_dict:
        raise HTTPException(status_code=404, detail="No classifier scores available")

    # 2. Filter: top 3 where prob > 0.5; fallback to top 1
    sorted_findings = sorted(prob_dict.items(), key=lambda x: x[1], reverse=True)
    top_findings = [(k, v) for k, v in sorted_findings if v > 0.5][:3]
    if not top_findings:
        top_findings = sorted_findings[:1]

    # 3. Load + pad image
    image_path = IMAGES_DIR / f"{subject_id}.jpg"
    if not image_path.exists():
        raise HTTPException(status_code=404, detail=f"Image not found for {subject_id}")

    raw_img = Image.open(image_path)
    square_img = pad_to_square(raw_img)
    buf = io.BytesIO()
    square_img.save(buf, format="JPEG", quality=95)
    b64_image = base64.b64encode(buf.getvalue()).decode()

    # 4. Call MedGemma vision endpoint
    findings_str = ", ".join(f"{name} ({prob:.2f})" for name, prob in top_findings)
    prompt = _build_prompt(findings_str)

    instances = [{
        "@requestFormat": "chatCompletions",
        "messages": [
            {"role": "system", "content": [{"type": "text", "text": "You are an expert radiologist."}]},
            {"role": "user", "content": [
                {"type": "text", "text": prompt},
                {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64_image}"}},
            ]},
        ],
        "max_tokens": 2000,
        "temperature": 0,
    }]

    try:
        endpoint = _get_endpoint()
        response_obj = endpoint.predict(instances=instances, use_dedicated_endpoint=True)
        raw_response = response_obj.predictions["choices"][0]["message"]["content"]
    except Exception as e:
        log.error("MedGemma bbox call failed: %s", e)
        raise HTTPException(status_code=502, detail=f"MedGemma call failed: {e}")

    # 5. Parse + normalize to 0-1000
    bbox_data = _parse_bboxes(raw_response)
    if not bbox_data:
        raise HTTPException(status_code=422, detail="Could not parse bbox from MedGemma response")

    prob_lookup = {k.lower(): v for k, v in top_findings}
    findings = []
    for item in bbox_data:
        box = item.get("box_2d", [])
        label = item.get("label", "")
        if len(box) != 4:
            continue
        prob = prob_lookup.get(label.lower())
        if prob is None:
            # MedGemma hallucinated a finding we didn't ask for — skip it
            continue
        scale = 1000.0 if max(box) > 1.5 else 1.0
        findings.append({
            "label": label,
            "prob": prob,
            "box_2d": [round(v / scale * 1000) for v in box],
        })
    # Cap at top 3 (already filtered by top_findings, but MedGemma can duplicate)
    findings = findings[:3]

    thinking = _extract_thinking(raw_response)
    return {"findings": findings, "thinking": thinking}
