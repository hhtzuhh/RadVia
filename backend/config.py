import os
from dotenv import load_dotenv

load_dotenv()

GCP_PROJECT          = os.environ["GCP_PROJECT"]
GCP_REGION           = os.environ["GCP_REGION"]
MEDGEMMA_ENDPOINT_ID = os.environ["MEDGEMMA_ENDPOINT_ID"]
HF_TOKEN             = os.environ.get("HF_TOKEN", "")
CXR_SERVICE_URL      = os.environ.get("CXR_SERVICE_URL", "http://localhost:8001")
GOOGLE_API_KEY       = os.environ.get("GOOGLE_API_KEY", "")  # AI Studio key for ADK/Gemini 3
