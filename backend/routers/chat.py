"""
Chat endpoint — ADK-powered streaming SSE.
Gemini 3 Flash orchestrates tool calls to MedGemma, BigQuery, and CXR service.
"""

import json
import uuid
import logging

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from google.genai import types

from agent import runner, session_service

log = logging.getLogger("chat")
router = APIRouter()

TOOL_LABELS = {
    "medgemma_consult": "🧠 Consulting MedGemma...",
    "get_patient_labs": "🔬 Fetching labs from BigQuery...",
    "get_cxr_findings": "📊 Reading CXR findings...",
}


class ChatRequest(BaseModel):
    message: str
    session_id: str | None = None
    patient_context: dict | None = None


@router.post("/chat")
async def chat(req: ChatRequest):
    session_id = req.session_id or str(uuid.uuid4())

    # Ensure session exists (InMemorySessionService methods are async)
    session = await session_service.get_session(
        app_name="radvia", user_id="radiologist", session_id=session_id
    )
    if session is None:
        await session_service.create_session(
            app_name="radvia", user_id="radiologist", session_id=session_id
        )

    # Inject patient context into the message so tools can extract IDs
    user_text = req.message
    if req.patient_context:
        ctx = req.patient_context
        parts = [f"P-{ctx.get('subject_id', '?')}"]
        if ctx.get("unit"):                parts.append(f"Unit: {ctx['unit']}")
        if ctx.get("hadm_id"):             parts.append(f"hadm_id: {ctx['hadm_id']}")
        if ctx.get("xray_date"):           parts.append(f"xray_date: {ctx['xray_date']}")
        if ctx.get("priority_score") is not None:
            parts.append(f"Priority: {ctx['priority_score']}/10")
        if ctx.get("order_note"):          parts.append(f"Order: {ctx['order_note']}")
        user_text = f"[Active patient: {', '.join(parts)}]\n\n{req.message}"

    content = types.Content(
        role="user",
        parts=[types.Part(text=user_text)],
    )

    async def generate():
        try:
            async for event in runner.run_async(
                user_id="radiologist",
                session_id=session_id,
                new_message=content,
            ):
                if not event.content or not event.content.parts:
                    continue
                for part in event.content.parts:
                    # Tool being called → send progress label to frontend
                    if part.function_call:
                        label = TOOL_LABELS.get(
                            part.function_call.name,
                            f"🔧 {part.function_call.name}...",
                        )
                        yield f"data: {json.dumps({'tool': part.function_call.name, 'label': label})}\n\n"
                    # Text token → stream to client
                    elif part.text:
                        yield f"data: {json.dumps({'text': part.text, 'done': event.is_final_response()})}\n\n"

        except Exception as e:
            log.error("chat stream error: %s", e)
            yield f"data: {json.dumps({'error': str(e), 'done': True})}\n\n"

        # Always close the stream with session_id so frontend can reuse the session
        yield f"data: {json.dumps({'done': True, 'session_id': session_id})}\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
