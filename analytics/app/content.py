"""CSV question import, assignment file metadata and certificate data preparation."""
import csv
import hashlib
import io
import re
from datetime import datetime
from pathlib import PurePosixPath

from pydantic import BaseModel, Field

COLUMNS = ["key", "prompt", "type", "option_a", "option_b", "option_c", "option_d", "correct", "points"]
MAX_ROWS = 100


class CsvRequest(BaseModel):
    csv: str = Field(min_length=1, max_length=200_000)


def import_questions(text: str) -> dict:
    """All-or-nothing: if any row is invalid, no questions are returned."""
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")), strict=True)
    try:
        if reader.fieldnames is None or [f.strip() for f in reader.fieldnames] != COLUMNS:
            return {"questions": [], "errors": [{"row": 1, "message": f"Header must be: {','.join(COLUMNS)}"}]}
        rows = list(reader)
    except csv.Error as exc:
        return {"questions": [], "errors": [{"row": reader.line_num, "message": f"Malformed CSV: {exc}"}]}

    if not rows or len(rows) > MAX_ROWS:
        return {"questions": [], "errors": [{"row": 1, "message": f"Provide between 1 and {MAX_ROWS} questions"}]}

    questions, errors, seen = [], [], set()
    for number, raw in enumerate(rows, start=2):
        row = {k.strip(): (v or "").strip() for k, v in raw.items() if k is not None}
        problems = []
        if None in raw:
            problems.append("too many columns")
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", row["key"]):
            problems.append("invalid key")
        elif row["key"] in seen:
            problems.append("duplicate key")
        seen.add(row["key"])
        if not row["prompt"] or len(row["prompt"]) > 1000:
            problems.append("prompt is required (max 1000 characters)")
        if row["type"] not in ("single", "multiple"):
            problems.append("type must be single or multiple")
        options = [{"id": letter, "text": row[f"option_{letter}"]} for letter in "abcd" if row[f"option_{letter}"]]
        if len(options) < 2:
            problems.append("at least two options are required")
        correct = [c.strip().lower() for c in row["correct"].split("|") if c.strip()]
        if not correct or len(set(correct)) != len(correct) or not set(correct) <= {o["id"] for o in options}:
            problems.append("correct must list existing options, for example a|c")
        elif row["type"] == "single" and len(correct) != 1:
            problems.append("single choice needs exactly one correct option")
        if not row["points"].isdecimal() or not 1 <= int(row["points"]) <= 100:
            problems.append("points must be a whole number from 1 to 100")
        if problems:
            errors.append({"row": number, "message": "; ".join(problems)})
        else:
            questions.append({"key": row["key"], "prompt": row["prompt"], "type": row["type"],
                              "options": options, "correct": correct, "points": int(row["points"])})
    return {"questions": [] if errors else questions, "errors": errors}


class FileMetaRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    size_bytes: int = Field(ge=1, le=2 * 1024 * 1024)
    content: str = Field(default="", max_length=100_000)


def file_metadata(request: FileMetaRequest) -> dict:
    name = PurePosixPath(request.filename.replace("\\", "/")).name
    safe = re.sub(r"[^\w. -]", "_", name)
    return {"filename": safe, "extension": PurePosixPath(safe).suffix.lower(), "size_bytes": request.size_bytes,
            "word_count": len(request.content.split()), "sha256": hashlib.sha256(request.content.encode()).hexdigest()}


class CertificateRequest(BaseModel):
    learner_name: str = Field(min_length=1, max_length=100)
    course_title: str = Field(min_length=1, max_length=150)
    serial: str = Field(pattern=r"^EDU-[A-Z0-9_-]{6,40}$")
    issued_at: datetime


def certificate_data(request: CertificateRequest) -> dict:
    """Formats already-authorised certificate data. It never decides eligibility."""
    learner = " ".join(request.learner_name.split())
    issued = request.issued_at.strftime("%d %B %Y")
    return {"learner_name": learner, "course_title": request.course_title.strip(), "serial": request.serial,
            "issued_on": issued, "statement": f"{learner} completed {request.course_title.strip()} on {issued}.",
            "verification_path": f"/certificates/verify/{request.serial}"}
