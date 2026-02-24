from fastapi import APIRouter, UploadFile, File, HTTPException
from pydantic import BaseModel

from services.medasr import transcribe

router = APIRouter(prefix="/transcribe", tags=["transcribe"])


class TranscribeResult(BaseModel):
    text: str


@router.post("", response_model=TranscribeResult)
async def transcribe_audio(audio: UploadFile = File(...)):
    if not audio.content_type or not audio.content_type.startswith("audio/"):
        raise HTTPException(status_code=400, detail="File must be audio")
    audio_bytes = await audio.read()
    text = transcribe(audio_bytes)
    return TranscribeResult(text=text)
