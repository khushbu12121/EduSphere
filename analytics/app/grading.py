"""Deterministic MCQ grading and rubric aggregation.

Express is the authority for live grades. This module mirrors the rule for audits and bulk checks;
shared/grading-cases.json is run by both test suites so the two cannot silently diverge.
"""
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class Question(BaseModel):
    key: str = Field(min_length=1, max_length=40)
    type: Literal["single", "multiple"]
    correct: list[str] = Field(min_length=1)
    points: int = Field(ge=1, le=100)


class GradeRequest(BaseModel):
    questions: list[Question] = Field(min_length=1, max_length=200)
    answers: dict[str, list[str]]
    pass_percent: int = Field(ge=0, le=100)


def grade_mcq(request: GradeRequest) -> dict:
    max_score = sum(q.points for q in request.questions)
    score = sum(q.points for q in request.questions if set(request.answers.get(q.key, [])) == set(q.correct))
    percent = score * 100 // max_score  # integer maths, rounds down
    return {"score": score, "max_score": max_score, "percent": percent, "passed": percent >= request.pass_percent}


class RubricScore(BaseModel):
    criterion: str = Field(min_length=1)
    points: int = Field(ge=0)
    max_points: int = Field(ge=1)

    @model_validator(mode="after")
    def within_maximum(self):
        if self.points > self.max_points:
            raise ValueError(f"points for '{self.criterion}' exceed the maximum")
        return self


class RubricRequest(BaseModel):
    scores: list[RubricScore] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def unique_criteria(self):
        if len({s.criterion for s in self.scores}) != len(self.scores):
            raise ValueError("each criterion may be scored only once")
        return self


def aggregate_rubric(request: RubricRequest) -> dict:
    score = sum(s.points for s in request.scores)
    max_score = sum(s.max_points for s in request.scores)
    return {"score": score, "max_score": max_score, "percent": score * 100 // max_score}
