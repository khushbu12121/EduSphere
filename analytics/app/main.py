"""FastAPI surface. Internal service: every /v1 call needs the shared service token."""
import hmac
import os

from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException

from .analytics import CohortRequest, cohort_report
from .content import CertificateRequest, CsvRequest, FileMetaRequest, certificate_data, file_metadata, import_questions
from .grading import GradeRequest, RubricRequest, aggregate_rubric, grade_mcq

PRODUCTION = os.getenv("NODE_ENV") == "production"
SERVICE_TOKEN = os.getenv("SERVICE_TOKEN") or ("" if PRODUCTION else "dev-only-SERVICE_TOKEN")
if not SERVICE_TOKEN:
    raise RuntimeError("SERVICE_TOKEN must be set in production")


def require_service_token(x_service_token: str = Header(default="")) -> None:
    if not hmac.compare_digest(x_service_token.encode(), SERVICE_TOKEN.encode()):
        raise HTTPException(status_code=401, detail="Invalid service token")


app = FastAPI(title="EduSphere Analytics & Grading", version="1.0.0")
v1 = APIRouter(prefix="/v1", dependencies=[Depends(require_service_token)])


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@v1.post("/analytics/cohort")
def cohort(request: CohortRequest) -> dict:
    return cohort_report(request)


@v1.post("/grading/mcq")
def mcq(request: GradeRequest) -> dict:
    return grade_mcq(request)


@v1.post("/grading/rubric")
def rubric(request: RubricRequest) -> dict:
    return aggregate_rubric(request)


@v1.post("/content/import-questions")
def questions(request: CsvRequest) -> dict:
    return import_questions(request.csv)


@v1.post("/content/file-metadata")
def metadata(request: FileMetaRequest) -> dict:
    return file_metadata(request)


@v1.post("/content/certificate-data")
def certificate(request: CertificateRequest) -> dict:
    return certificate_data(request)


app.include_router(v1)
