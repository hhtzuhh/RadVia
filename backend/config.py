import os
from dotenv import load_dotenv

load_dotenv()

GCP_PROJECT          = os.environ["GCP_PROJECT"]
GCP_REGION           = os.environ["GCP_REGION"]
MEDGEMMA_ENDPOINT_ID = os.environ["MEDGEMMA_ENDPOINT_ID"]
