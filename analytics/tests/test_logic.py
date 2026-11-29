import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.analytics import CohortRequest, cohort_report
from app.content import CertificateRequest, FileMetaRequest, certificate_data, file_metadata, import_questions
from app.grading import GradeRequest, RubricRequest, aggregate_rubric, grade_mcq

ROOT = Path(__file__).resolve().parents[2]
CASES = json.loads((ROOT / "shared/grading-cases.json").read_text())
SAMPLES = ROOT / "analytics/samples"


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_grading_matches_the_shared_cases(case):
    result = grade_mcq(GradeRequest(questions=case["questions"], answers=case["answers"], pass_percent=case["passPercent"]))
    expected = case["expected"]
    assert result == {"score": expected["score"], "max_score": expected["maxScore"], "percent": expected["percent"], "passed": expected["passed"]}


def test_rubric_aggregation_and_limits():
    ok = RubricRequest(scores=[{"criterion": "a", "points": 8, "max_points": 10}, {"criterion": "b", "points": 5, "max_points": 6}])
    assert aggregate_rubric(ok) == {"score": 13, "max_score": 16, "percent": 81}
    with pytest.raises(ValidationError):
        RubricRequest(scores=[{"criterion": "a", "points": 11, "max_points": 10}])
    with pytest.raises(ValidationError):
        RubricRequest(scores=[{"criterion": "a", "points": 1, "max_points": 10}] * 2)


def test_sample_cohort_matches_documented_output():
    request = CohortRequest(**json.loads((SAMPLES / "cohort.json").read_text()))
    assert cohort_report(request) == json.loads((SAMPLES / "cohort-output.json").read_text())


def test_risk_rules():
    report = cohort_report(CohortRequest(**json.loads((SAMPLES / "cohort.json").read_text())))
    assert [(x["learner_id"], x["risk"]) for x in report["learners"]] == [(3, "high"), (2, "medium"), (1, "low")]
    assert report["summary"]["completion_rate"] == 33


def test_empty_cohort_and_invalid_input():
    assert cohort_report(CohortRequest(learners=[]))["summary"]["average_score"] is None
    bad = {"learner_id": 1, "completed": False, "completed_lessons": 5, "total_lessons": 4, "days_inactive": 0}
    with pytest.raises(ValidationError):
        CohortRequest(learners=[bad])


def test_csv_import_accepts_the_sample():
    result = import_questions((SAMPLES / "questions.csv").read_text())
    assert result["errors"] == []
    assert [q["key"] for q in result["questions"]] == ["q1", "q2", "q3"]


def test_csv_import_is_all_or_nothing():
    text = (SAMPLES / "questions.csv").read_text() + "q1,Dup,single,x,y,,,a|b,0\n"
    result = import_questions(text)
    assert result["questions"] == []
    assert result["errors"][0]["row"] == 5
    assert "duplicate key" in result["errors"][0]["message"]


@pytest.mark.parametrize("text", ["wrong,header\n1,2", 'key,prompt,type,option_a,option_b,option_c,option_d,correct,points\n"unterminated'])
def test_csv_import_rejects_malformed_files(text):
    assert import_questions(text)["errors"]


def test_file_metadata_strips_paths():
    result = file_metadata(FileMetaRequest(filename="../../etc/My Report.PDF", size_bytes=10, content="two words"))
    assert result["filename"] == "My Report.PDF" and result["extension"] == ".pdf" and result["word_count"] == 2


def test_certificate_data():
    data = certificate_data(CertificateRequest(learner_name="  Lina   Learner ", course_title="Web", serial="EDU-ABC123", issued_at="2026-11-28T10:00:00Z"))
    assert data["statement"] == "Lina Learner completed Web on 28 November 2026."
