# RadVia

**AI-Orchestrated Radiology Triage, Clinical Synthesis, and Dictation**

Priority queue by CXR Foundation + MedGemma. Clinical briefing by MedGemma. Voice report by MedASR. One workflow, zero blank images.

Built for the [MedGemma Impact Challenge](https://www.kaggle.com/competitions/med-gemma-impact-challenge) on Kaggle.

[![RadVia Demo](https://img.youtube.com/vi/-B9KZ2RR1Jk/0.jpg)](https://youtu.be/-B9KZ2RR1Jk)


### Application interface

![RadVia Main App](assests/mainapp.png)
---

## What it does

RadVia replaces the manual, fragmented radiology reading workflow with a three-phase AI pipeline:

1. **Triage** — Each chest X-ray is scored by Google's CXR Foundation model (ELIXR-C + QFormer + linear classifier trained on 8k MIMIC-CXR images). Scores across 14 pathologies feed into MedGemma alongside the patient's lab results from BigQuery. MedGemma produces a clinical assessment and a priority score that reorders the worklist by urgency.

2. **Clinical Briefing** — Instead of a blank image, the radiologist sees a MedGemma-generated briefing, a spatial activation heatmap from CXR Foundation, and a MedGemma bounding box pointing to the region of concern.

3. **Voice-to-Report** — The radiologist dictates findings. MedASR transcribes. MedGemma formats the transcript into a structured ACR-style report.

A conversational assistant (Gemini orchestrator + MedGemma as a specialist tool via Google ADK) is available throughout the session for clinical questions and live lab lookups.

---

## Architecture

![RadVia Architecture](assests/radvia.jpg)


### CXR Classifier — ROC Curves (4k vs 8k Training)

![ROC Curves](assests/aoc.png)

**HAI-DEF models used:**
- [MedGemma](https://cloud.google.com/vertex-ai/docs/generative-ai/medgemma/overview) — clinical reasoning, priority scoring, report generation, bounding box
- [CXR Foundation (ELIXR-C + QFormer)](https://developers.google.com/health-ai-developer-foundations/cxr-foundation) — image embeddings, pathology scoring, spatial activation heatmap
- [MedASR](https://developers.google.com/health-ai-developer-foundations/medasr) — medical speech recognition

**Data:** [MIMIC-IV](https://physionet.org/content/mimiciv/) + [MIMIC-CXR-JPG 2.1.0](https://physionet.org/content/mimic-cxr-jpg/) via PhysioNet credentialed access.

---

## Project structure

```
Radvia/
├── backend/                  # FastAPI — orchestrates all services
│   ├── routers/
│   │   ├── analyze.py        # POST /analyze/batch — runs full pipeline
│   │   ├── bbox.py           # GET /cxr/bbox/{subject_id} — MedGemma bounding boxes
│   │   ├── chat.py           # GET /chat — ADK agent SSE stream
│   │   ├── heatmap.py        # GET /heatmap/{subject_id} — CXR activation map
│   │   └── transcribe.py     # POST /transcribe — MedASR + MedGemma report
│   ├── services/
│   │   ├── bigquery.py       # MIMIC-IV lab / vitals / diagnosis queries
│   │   ├── classifier.py     # CXR scores via cxr-service (with cache)
│   │   ├── medasr.py         # MedASR Vertex AI endpoint
│   │   └── medgemma.py       # MedGemma Vertex AI endpoint
│   ├── agent.py              # Google ADK agent definition
│   └── config.py             # Env vars
├── cxr-service/              # Standalone FastAPI — CXR Foundation inference
│   ├── main.py               # POST /predict — ELIXR-C + QFormer + classifier
│   └── models/               # elixr-c-v2-pooled, pax-elixr-b-text, mimic_classifier.keras
└── frontend/                 # React + Vite
    └── src/
        ├── components/
        │   ├── QueuePanel.jsx        # Worklist with urgency reordering
        │   ├── PatientWorkspace.jsx  # X-ray + heatmap + bbox + assessment + dictation
        │   ├── R4Panel.jsx           # Heatmap & bbox controls
        │   └── ChatDrawer.jsx        # ADK agent chat UI
        └── App.jsx
```

---

## Setup

### Prerequisites

- Python 3.10+
- Node.js 18+
- GCP project with Vertex AI enabled
- MedGemma deployed on Vertex AI (Model Garden → MedGemma → Deploy)
- MedASR deployed on Vertex AI
- PhysioNet credentialed access (for MIMIC-IV BigQuery + MIMIC-CXR GCS)
- `gcloud auth application-default login`

### 1. Backend

```bash
cd backend
cp .env.example .env
# fill in GCP_PROJECT, GCP_REGION, MEDGEMMA_ENDPOINT_ID, GOOGLE_API_KEY
uv sync
uv run uvicorn main:app --reload --port 8000
```

### 2. CXR Service

```bash
cd cxr-service
uv sync
uv run uvicorn main:app --port 8001
```

> The service loads ELIXR-C and QFormer from `cxr-service/models/` and the Keras classifier from `models/mimic_classifier.keras`. Models are not included in the repo — download separately.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

---

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `GCP_PROJECT` | Yes | GCP project ID |
| `GCP_REGION` | Yes | Vertex AI region (e.g. `us-central1`) |
| `MEDGEMMA_ENDPOINT_ID` | Yes | Vertex AI endpoint ID for MedGemma |
| `GOOGLE_API_KEY` | Yes | AI Studio key for ADK / Gemini orchestrator |
| `HF_TOKEN` | No | Hugging Face token (for MedASR model download) |
| `CXR_SERVICE_URL` | No | CXR service URL (default: `http://localhost:8001`) |

---

## CXR Classifier

The linear classifier was trained on 8,000 MIMIC-CXR images using CXR Foundation embeddings and CheXpert labels.

Training notebook: [`notebook/train_cxr_classifier.ipynb`](notebook/train_cxr_classifier.ipynb) — runs on Google Colab (T4 GPU, ~6 hours for 8k images).

| Condition | AUC (8k) |
|---|---|
| Pleural Effusion | 0.85 |
| Support Devices | 0.88 |
| Edema | 0.83 |
| Pneumothorax | 0.72 |
| Mean (14 classes) | 0.68 |

