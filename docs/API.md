# API guide

Base path `/api/v1`. Full reference: Swagger UI at `/api/docs` on the API, `openapi.json`, and `postman_collection.json` (set `accessToken` after signing in; replace sample ids).

Success: `{ "data": …, "meta": { "requestId" } }`. Errors: `{ "error": { "code", "message", "details", "requestId" } }`.

| Status | Meaning |
|---|---|
| 400 | Invalid input |
| 401 | Not signed in / bad signature |
| 402 | Payment required |
| 403 | Not allowed (role, ownership, locked lesson) |
| 404 | Not found, or hidden from you |
| 409 | Rule or concurrency conflict |
| 429 | Rate limited |

## Examples
Captured from the API pipeline running on freshly used demo data (through the verification harness, not Express). Arrays are shortened. Ids will differ.

### Sign in
`POST /auth/login` → **200**
```json
// request
{"email": "student4@edusphere.test", "password": "Demo@12345"}
```
```json
{
  "data": {
    "user": {
      "id": 9,
      "name": "Sample Student Four",
      "email": "student4@edusphere.test",
      "role": "learner"
    },
    "accessToken": "<token>"
  },
  "meta": {
    "requestId": "2ba51189-bde5-43d5-9086-65419994a139"
  }
}
```

### Enrol (already enrolled, so 200)
`POST /courses/1/enroll` → **200**
```json
{
  "data": {
    "id": 6,
    "user_id": 9,
    "course_id": 1,
    "status": "active",
    "enrolled_at": "2026-11-09T03:37:23.470Z",
    "completed_at": null,
    "created": false
  },
  "meta": {
    "requestId": "f4ed4031-e9ad-465a-a155-3e212102e349"
  }
}
```

### Course hierarchy
`GET /courses/1` → **200**
```json
{
  "data": {
    "id": 1,
    "title": "Full-Stack Web Foundations",
    "description": "Build and ship a small web application, from HTTP basics to a REST API.",
    "category": "Web Development",
    "level": "beginner",
    "status": "published",
    "price_cents": 0,
    "sequential": true,
    "instructor_id": 2,
    "version": 10,
    "created_at": "2026-11-29T03:37:23.288Z",
    "updated_at": "2026-11-29T03:37:23.371Z",
    "instructor": "Ishaan Instructor",
    "staff": false,
    "prerequisites": [],
    "assessments": [
      {
        "id": 1,
        "title": "Web foundations quiz",
        "max_attempts": 3,
        "pass_percent": 60,
        "time_limit_min": 15,
        "due_at": "2026-12-29T03:37:23.363Z",
        "is_required": true,
        "attempts_used": 0,
        "best_percent": null
      }
    ],
    "assignments": [
      {
        "id": 1,
        "title": "Design a to-do REST API",
        "due_at": "2026-12-20T03:37:23.371Z",
        "is_required": true,
        "my_status": null
      }
    ],
    "enrollment": {
      "status": "active",
      "progress": 0,
      "requirements": {
        "lessons": {
          "total": 4,
          "done": 0
        },
        "assessments": {
          "total": 1,
          "done": 0
        },
        "assignments": {
          "total": 1,
          "done": 0
        }
      }
    },
    "topics": [
      {
        "id": 1,
        "title": "How the web works",
        "position": 1,
        "lessons": [
          {
            "id": 1,
            "title": "Requests and responses",
            "type": "video",
            "duration_min": 6,
            "is_required": true,
            "completed": false,
            "locked": false
          },
          "\u2026"
        ]
      },
      "\u2026"
    ]
  },
  "meta": {
    "requestId": "362106c9-0176-4d37-bea6-5dc692fa0b4b"
  }
}
```

### Save progress
`PUT /lessons/1/progress` → **200**
```json
// request
{"positionSeconds": 360, "completed": true}
```
```json
{
  "data": {
    "progress": 25
  },
  "meta": {
    "requestId": "3197ee0e-7515-4f45-98e7-dbce8704a0d0"
  }
}
```

### Locked lesson
`GET /lessons/4` → **403**
```json
{
  "error": {
    "code": "LESSON_LOCKED",
    "message": "Complete the earlier required lessons first",
    "requestId": "06d14ac2-891d-440d-8114-d5a7e9508894"
  }
}
```

### Start an attempt
`POST /assessments/1/attempts` → **200**
```json
{
  "data": {
    "id": 4,
    "attempt_no": 1,
    "status": "in_progress",
    "expires_at": "2026-11-29T03:55:28.916Z",
    "server_now": "2026-11-29T03:40:28.918Z",
    "questions": [
      {
        "key": "q1",
        "prompt": "Which status code means a resource was created?",
        "type": "single",
        "options": [
          {
            "id": "a",
            "text": "200"
          },
          "\u2026"
        ],
        "points": 1
      },
      "\u2026"
    ]
  },
  "meta": {
    "requestId": "e9e9f911-2ed5-493c-ba8c-b88e94fb870c"
  }
}
```

### Submit an attempt
`POST /attempts/4/submit` → **200**
```json
// request
{"answers": {"q1": ["b"], "q2": ["a", "c"], "q3": ["b"]}}
```
```json
{
  "data": {
    "id": 4,
    "status": "graded",
    "score": 4,
    "max_score": 4,
    "percent": 100,
    "passed": true
  },
  "meta": {
    "requestId": "ac7f07f6-f9fd-4a04-a66b-5e39027fd05b"
  }
}
```

### Submit an assignment
`POST /assignments/1/submissions` → **201**
```json
// request
{"body": "Routes, validation and one trade-off."}
```
```json
{
  "data": {
    "id": 4,
    "assignment_id": 1,
    "user_id": 9,
    "revision": 1,
    "body": "Routes, validation and one trade-off.",
    "file_id": null,
    "is_late": false,
    "status": "submitted",
    "idempotency_key": "example-key-0001",
    "request_hash": "2d0e53e297980964893c0b47a5dc90de5e207284f4a8d9738277e4ad49d3db2c",
    "submitted_at": "2026-11-29T03:40:28.931Z",
    "replayed": false
  },
  "meta": {
    "requestId": "c6ad7f7d-a63d-420a-8e72-08557a133a83"
  }
}
```

### Grade with feedback
`PUT /submissions/4/grade` → **200**
```json
// request
{"scores": [{"criterionId": 1, "points": 10}, {"criterionId": 2, "points": 6}, {"criterionId": 3, "points": 4}], "feedback": "Well done.", "action": "grade", "expectedVersion": 0}
```
```json
{
  "data": {
    "id": 3,
    "submission_id": 4,
    "grader_id": 4,
    "score": 20,
    "max_score": 20,
    "feedback": "Well done.",
    "version": 1,
    "graded_at": "2026-11-29T03:40:28.986Z",
    "status": "graded"
  },
  "meta": {
    "requestId": "ba2aa3e2-3e8a-4782-a057-65c531686796"
  }
}
```

### Certificate before all lessons are complete
`POST /courses/1/certificate` → **409**
```json
{
  "error": {
    "code": "NOT_ELIGIBLE",
    "message": "Certificate requirements are not complete",
    "requestId": "6113993b-972d-457a-b7ff-efdf53c1a8a8"
  }
}
```

### Certificate
`POST /courses/1/certificate` → **200**
```json
{
  "data": {
    "id": 3,
    "enrollment_id": 6,
    "serial": "EDU-5U25MCGZ5YJD",
    "learner_name": "Sample Student Four",
    "course_title": "Full-Stack Web Foundations",
    "issued_at": "2026-11-29T03:40:29.062Z",
    "revoked_at": null,
    "revoke_reason": null
  },
  "meta": {
    "requestId": "6f2a9090-26f1-40ef-80c7-6fa87201235b"
  }
}
```

### Public verification
`GET /certificates/verify/EDU-5U25MCGZ5YJD` → **200**
```json
{
  "data": {
    "serial": "EDU-5U25MCGZ5YJD",
    "learner_name": "Sample Student Four",
    "course_title": "Full-Stack Web Foundations",
    "issued_at": "2026-11-29T03:40:29.062Z",
    "revoked_at": null,
    "valid": true
  },
  "meta": {
    "requestId": "35de17bb-e3f7-494b-a2fe-dcd51654670c"
  }
}
```
