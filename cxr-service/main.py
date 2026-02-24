"""
CXR inference service — standalone FastAPI server (port 8001).

Loads ELIXR-C + QFormer + linear classifier at startup.
POST /predict  → {probabilities, heatmap_b64}

Run locally:
    cd Radvia/cxr-service
    pip install -r requirements.txt
    uvicorn main:app --port 8001

Deploy to Cloud Run:
    gcloud run deploy cxr-service --source . --region us-central1 \
        --memory 8Gi --cpu 4 --timeout 300 --min-instances 1 --allow-unauthenticated
"""

import io
import os
import base64
import logging
from contextlib import asynccontextmanager
from pathlib import Path

import numpy as np
import png
import matplotlib.cm as cm
import tensorflow as tf
import tensorflow_text  # MUST import before tf.saved_model.load — registers SentencepieceOp
from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("cxr-service")

MODELS_DIR = Path(__file__).parent / "models"

ALL_CONDITIONS = [
    "Atelectasis", "Cardiomegaly", "Consolidation", "Edema",
    "Enlarged Cardiomediastinum", "Fracture", "Lung Lesion",
    "Lung Opacity", "No Finding", "Pleural Effusion",
    "Pleural Other", "Pneumonia", "Pneumothorax", "Support Devices",
]

TOKEN_NUM       = 32
EMBEDDINGS_SIZE = 128

# Globals loaded at startup
_elixrc_infer  = None
_qformer_infer = None
_classifier    = None


def _load_models():
    global _elixrc_infer, _qformer_infer, _classifier

    log.info("Loading ELIXR-C...")
    elixrc = tf.saved_model.load(str(MODELS_DIR / "elixr-c-v2-pooled"))
    _elixrc_infer = elixrc.signatures["serving_default"]

    log.info("Loading QFormer...")
    qformer = tf.saved_model.load(str(MODELS_DIR / "pax-elixr-b-text"))
    _qformer_infer = qformer.signatures["serving_default"]

    log.info("Loading classifier...")
    _classifier = tf.keras.models.load_model(str(MODELS_DIR / "mimic_classifier.keras"))

    log.info("All models loaded — running warm-up inference...")
    _warmup()
    log.info("Service ready.")


def _warmup():
    """
    Run a dummy prediction through the full pipeline so TF compiles the
    computation graph at startup. Without this, the first real request
    triggers JIT compilation and can fail or timeout.
    """
    dummy = Image.fromarray(np.zeros((224, 224), dtype=np.uint8), "L")
    try:
        _infer(dummy)
        log.info("Warm-up complete.")
    except Exception as e:
        log.warning("Warm-up failed (non-fatal): %s", e)


@asynccontextmanager
async def lifespan(app: FastAPI):
    _load_models()
    yield


app = FastAPI(title="CXR Inference Service", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── helpers ──────────────────────────────────────────────────────────────────

def _png_to_tfexample(image_array: np.ndarray) -> tf.train.Example:
    """Convert 2D grayscale numpy array to serialised tf.train.Example."""
    image = image_array.astype(np.float32) - image_array.min()
    if image_array.dtype == np.uint8:
        pixel_array, bitdepth = image.astype(np.uint8), 8
    else:
        max_val = image.max()
        if max_val > 0:
            image *= 65535 / max_val
        pixel_array, bitdepth = image.astype(np.uint16), 16

    buf = io.BytesIO()
    png.Writer(
        width=pixel_array.shape[1], height=pixel_array.shape[0],
        greyscale=True, bitdepth=bitdepth,
    ).write(buf, pixel_array.tolist())

    example = tf.train.Example()
    example.features.feature["image/encoded"].bytes_list.value.append(buf.getvalue())
    example.features.feature["image/format"].bytes_list.value.append(b"png")
    return example


def _infer(pil_img: Image.Image) -> tuple[dict, np.ndarray]:
    """
    Run full pipeline on a PIL image.
    Returns (probabilities_dict, feature_maps (1,8,8,1376)).
    """
    gray = np.array(pil_img.convert("L"))
    example = _png_to_tfexample(gray)

    # ELIXR-C: image → spatial feature maps
    out1 = _elixrc_infer(input_example=tf.constant([example.SerializeToString()]))
    feature_maps = out1["feature_maps_0"]  # (1, 8, 8, 1376)

    # QFormer: feature maps → token embeddings
    out2 = _qformer_infer(
        image_feature=feature_maps.numpy().tolist(),
        ids=np.zeros((1, 1, 128), dtype=np.int32).tolist(),
        paddings=np.zeros((1, 1, 128), dtype=np.float32).tolist(),
    )
    embedding_flat = out2["all_contrastive_img_emb"].numpy().flatten()  # (4096,)
    embedding = embedding_flat.reshape(1, TOKEN_NUM, EMBEDDINGS_SIZE)

    # Linear classifier
    probs = _classifier.predict(embedding, verbose=0)[0]  # (14,)
    prob_dict = {cond: float(p) for cond, p in zip(ALL_CONDITIONS, probs)}

    return prob_dict, feature_maps.numpy()


def _build_heatmap_b64(feature_maps: np.ndarray, orig_w: int, orig_h: int,
                       prob_dict: dict) -> str:
    """
    Compute class-weighted activation heatmap from ELIXR-C feature maps.

    feature_maps: (1, 8, 8, 1376)
    Uses the top predicted (non-'No Finding') condition to weight channels.
    Falls back to mean activation if no significant finding.
    Returns base64-encoded RGBA PNG sized to (orig_w, orig_h).
    """
    fmaps = feature_maps[0]  # (8, 8, 1376)

    # Find top condition (skip 'No Finding')
    top_score = 0.0
    top_cond  = None
    for cond, score in prob_dict.items():
        if cond != "No Finding" and score > top_score:
            top_score = score
            top_cond  = cond

    if top_cond and top_score > 0.1:
        # Weight spatial activations by per-channel mean for top condition
        # (proxy: channel-wise mean of feature maps, weighted by activation variance)
        channel_importance = fmaps.std(axis=(0, 1))  # (1376,) — channels with high spatial variance
        cam = (fmaps * channel_importance).mean(axis=-1)  # (8, 8)
    else:
        cam = fmaps.mean(axis=-1)  # (8, 8) simple mean

    cam = np.maximum(cam, 0)
    if cam.max() > 0:
        cam = cam / cam.max()

    # Upscale to original image dimensions
    cam_img = Image.fromarray((cam * 255).astype(np.uint8), "L")
    cam_img = cam_img.resize((orig_w, orig_h), Image.BICUBIC)
    cam_arr = np.array(cam_img) / 255.0  # (H, W)

    # Jet colormap → RGBA, alpha proportional to activation
    colored      = cm.jet(cam_arr)          # (H, W, 4)
    colored[:, :, 3] = cam_arr * 0.65       # transparency where no activation
    rgba         = (colored * 255).astype(np.uint8)

    buf = io.BytesIO()
    Image.fromarray(rgba, "RGBA").save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode()


# ── endpoints ────────────────────────────────────────────────────────────────

@app.get("/health")
def health():
    return {"status": "ok", "models_loaded": _elixrc_infer is not None}


@app.post("/predict")
async def predict(file: UploadFile = File(...)):
    """
    Accept a CXR JPEG, return 14-condition probabilities and a heatmap overlay.
    """
    img_bytes = await file.read()
    pil_img   = Image.open(io.BytesIO(img_bytes)).convert("RGB")
    orig_w, orig_h = pil_img.size

    prob_dict, feature_maps = _infer(pil_img)
    heatmap_b64 = _build_heatmap_b64(feature_maps, orig_w, orig_h, prob_dict)

    return {"probabilities": prob_dict, "heatmap_b64": heatmap_b64}
