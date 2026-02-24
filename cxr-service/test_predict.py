"""
Quick smoke test for the CXR service.
Sends a real patient image and saves the heatmap overlay to test_output.png.

Run (while uvicorn main:app --port 8001 is running):
    python test_predict.py
"""

import base64
import io
import sys
import requests
from pathlib import Path
from PIL import Image
import numpy as np

CXR_URL    = "http://localhost:8001"
IMAGES_DIR = Path(__file__).parent.parent / "backend/static/images"
SUBJECT_ID = 17179313   # change to any real patient


def main():
    image_path = IMAGES_DIR / f"{SUBJECT_ID}.jpg"
    if not image_path.exists():
        print(f"Image not found: {image_path}")
        sys.exit(1)

    print(f"Sending {image_path.name} to {CXR_URL}/predict ...")
    with open(image_path, "rb") as f:
        resp = requests.post(f"{CXR_URL}/predict",
                             files={"file": ("image.jpg", f, "image/jpeg")},
                             timeout=120)

    if resp.status_code != 200:
        print(f"ERROR {resp.status_code}: {resp.text}")
        sys.exit(1)

    data = resp.json()

    # Print top 5 conditions
    probs = data["probabilities"]
    top5  = sorted(probs.items(), key=lambda x: x[1], reverse=True)[:5]
    print("\nTop conditions:")
    for cond, score in top5:
        bar = "█" * int(score * 30)
        print(f"  {cond:<30} {score:.3f}  {bar}")

    # Overlay heatmap on original and save
    heatmap_bytes = base64.b64decode(data["heatmap_b64"])
    heatmap       = Image.open(io.BytesIO(heatmap_bytes)).convert("RGBA")
    original      = Image.open(image_path).convert("RGBA")
    original      = original.resize(heatmap.size, Image.BICUBIC)

    composite = Image.alpha_composite(original, heatmap)
    out_path  = Path(__file__).parent / "test_output.png"
    composite.save(out_path)
    print(f"\nHeatmap overlay saved to: {out_path}")
    print("Open it to verify the heatmap looks correct.")


if __name__ == "__main__":
    main()
