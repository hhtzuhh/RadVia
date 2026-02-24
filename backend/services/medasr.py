"""
MedASR service — Google's medical speech recognition model.

Model : google/medasr (Conformer, 105M params)
Input : 16kHz mono float32 audio
Output: transcribed text

Model is loaded once on first request and cached for the process lifetime.
"""

import io
import numpy as np
import soundfile as sf
from transformers import pipeline

from config import HF_TOKEN

_pipe = None


def _get_pipeline():
    global _pipe
    if _pipe is None:
        _pipe = pipeline(
            "automatic-speech-recognition",
            model="google/medasr",
            token=HF_TOKEN or None,
        )
    return _pipe


def transcribe(audio_bytes: bytes) -> str:
    """
    Accept raw audio bytes (WAV, 16kHz mono) and return transcribed text.
    Frontend sends a manually encoded 16kHz mono WAV so no resampling needed.
    """
    pipe = _get_pipeline()

    buf = io.BytesIO(audio_bytes)
    audio, sr = sf.read(buf, dtype="float32")

    # Ensure mono
    if audio.ndim > 1:
        audio = audio.mean(axis=1)

    # Resample if browser sent a different rate (fallback)
    if sr != 16000:
        import librosa
        audio = librosa.resample(audio, orig_sr=sr, target_sr=16000)

    result = pipe(
        {"array": audio, "sampling_rate": 16000},
        chunk_length_s=20,
        stride_length_s=2,
    )
    text = result["text"].strip()
    # Strip EOS tokens the model sometimes appends
    text = text.replace("</s>", "").replace("<s>", "").strip()
    return text
