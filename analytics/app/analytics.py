"""Transparent, rule-based cohort analytics. Stateless: Express owns all data."""
from statistics import mean

from pydantic import BaseModel, Field, model_validator

INACTIVE_DAYS = 14
LOW_SCORE = 50
LOW_PROGRESS = 25

RULES = {
    "inactive": f"No learning activity for {INACTIVE_DAYS} days or more",
    "low_score": f"Average best assessment score below {LOW_SCORE}%",
    "low_progress": f"Progress below {LOW_PROGRESS}% after 7 days of inactivity",
    "risk_level": "high = two or more reasons, medium = one, low = none. Completed learners are never at risk.",
}


class Learner(BaseModel):
    learner_id: int = Field(ge=1)
    completed: bool
    completed_lessons: int = Field(ge=0)
    total_lessons: int = Field(ge=0)
    average_score: int | None = Field(default=None, ge=0, le=100)
    days_inactive: int = Field(ge=0)

    @model_validator(mode="after")
    def consistent_counts(self):
        if self.completed_lessons > self.total_lessons:
            raise ValueError("completed_lessons cannot exceed total_lessons")
        return self


class CohortRequest(BaseModel):
    learners: list[Learner] = Field(max_length=10_000)

    @model_validator(mode="after")
    def unique_ids(self):
        if len({x.learner_id for x in self.learners}) != len(self.learners):
            raise ValueError("learner_id values must be unique")
        return self


def assess_learner(learner: Learner) -> dict:
    progress = learner.completed_lessons * 100 // learner.total_lessons if learner.total_lessons else 0
    reasons = []
    if not learner.completed:
        if learner.days_inactive >= INACTIVE_DAYS:
            reasons.append("inactive")
        if learner.average_score is not None and learner.average_score < LOW_SCORE:
            reasons.append("low_score")
        if progress < LOW_PROGRESS and learner.days_inactive >= 7:
            reasons.append("low_progress")
    risk = "high" if len(reasons) >= 2 else "medium" if reasons else "low"
    return {"learner_id": learner.learner_id, "progress": progress, "average_score": learner.average_score,
            "completed": learner.completed, "days_inactive": learner.days_inactive, "risk": risk, "reasons": reasons}


def cohort_report(request: CohortRequest) -> dict:
    learners = [assess_learner(x) for x in request.learners]
    scores = [x["average_score"] for x in learners if x["average_score"] is not None]
    count = len(learners)
    completed = sum(x["completed"] for x in learners)
    distribution = {"0-24": 0, "25-49": 0, "50-74": 0, "75-100": 0}
    for item in learners:
        band = "0-24" if item["progress"] < 25 else "25-49" if item["progress"] < 50 else "50-74" if item["progress"] < 75 else "75-100"
        distribution[band] += 1
    order = {"high": 0, "medium": 1, "low": 2}
    return {
        "summary": {
            "learners": count, "completed": completed,
            "completion_rate": round(completed * 100 / count) if count else 0,
            "average_progress": round(mean(x["progress"] for x in learners)) if count else 0,
            "average_score": round(mean(scores)) if scores else None,
            "at_risk": sum(x["risk"] != "low" for x in learners),
            "progress_distribution": distribution,
        },
        "learners": sorted(learners, key=lambda x: (order[x["risk"]], x["learner_id"])),
        "rules": RULES,
    }
