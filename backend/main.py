from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from routers import analyze, transcribe, heatmap, chat, bbox

app = FastAPI(title="Radvia — CXR Triage API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory="static"), name="static")

app.include_router(analyze.router)
app.include_router(transcribe.router)
app.include_router(heatmap.router)
app.include_router(chat.router)
app.include_router(bbox.router)


@app.get("/health")
def health():
    return {"status": "ok"}
