"""Small performance and correctness benchmark: python benchmark.py"""
import time

from app.analytics import CohortRequest, cohort_report
from app.grading import GradeRequest, grade_mcq

learners = [{"learner_id": i, "completed": i % 4 == 0, "completed_lessons": i % 11, "total_lessons": 10,
             "average_score": i % 101, "days_inactive": i % 30} for i in range(1, 10_001)]
start = time.perf_counter()
report = cohort_report(CohortRequest(learners=learners))
print(f"cohort of 10,000 learners: {(time.perf_counter() - start) * 1000:.1f} ms")
assert sum(report["summary"]["progress_distribution"].values()) == 10_000

request = GradeRequest(questions=[{"key": f"q{i}", "type": "single", "correct": ["a"], "points": 1} for i in range(100)],
                       answers={f"q{i}": ["a"] for i in range(0, 100, 2)}, pass_percent=50)
start = time.perf_counter()
for _ in range(2_000):
    result = grade_mcq(request)
print(f"2,000 gradings of 100 questions: {(time.perf_counter() - start) * 1000:.1f} ms")
assert result["percent"] == 50
