from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_resume_parser_no_fabrication():
    res = client.post(
        "/resume-parser",
        json={"text": "Priya Nair\npriya@example.com\nB.Tech CSE 2026\nSkills: Python, SQL, React"},
    )
    assert res.status_code == 200
    data = res.json()
    assert "Python" in data["skills"]
    assert data["graduationYear"] == 2026


def test_job_matcher_eligibility_gate():
    res = client.post(
        "/job-matcher",
        json={
            "candidateSkills": ["Java", "Spring Boot"],
            "jobSkills": ["Java", "Spring Boot"],
            "candidateGraduationYear": 2026,
            "eligibleGraduationYears": [2024],
            "minExperienceYears": 2,
            "estimatedCandidateExperience": 0,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["eligible"] is False
    assert len(data["eligibilityFailures"]) >= 1
