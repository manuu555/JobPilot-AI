from __future__ import annotations

import os
import re
from typing import Optional
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .llm_provider import LLMProvider
from .schemas import (
    AnswerRequest,
    AnswerResponse,
    EducationParsed,
    InterviewRequest,
    InterviewResponse,
    JobAnalyzeRequest,
    JobAnalyzeResponse,
    JobMatchRequest,
    JobMatchResponse,
    ResumeOptimizeRequest,
    ResumeOptimizeResponse,
    ResumeParseRequest,
    ResumeParseResponse,
)

load_dotenv()

app = FastAPI(
    title="JobPilot AI Microservice",
    version="1.0.0",
    description="Structured JSON AI service for resume parsing, job matching, answer generation, optimization, and interview prep.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

llm = LLMProvider()

KNOWN_SKILLS = [
    "JavaScript", "TypeScript", "Python", "Java", "C++", "C", "Go", "SQL",
    "React", "Next.js", "Angular", "Vue.js", "Node.js", "Express.js", "Tailwind CSS",
    "Django", "Flask", "FastAPI", "Spring Boot", "GraphQL", "REST API",
    "MongoDB", "PostgreSQL", "MySQL", "Redis", "Docker", "Kubernetes", "AWS", "Azure", "GCP",
    "Git", "Linux", "CI/CD", "Pandas", "NumPy", "Scikit-learn", "TensorFlow", "PyTorch",
    "Machine Learning", "NLP", "Power BI", "Tableau", "Excel", "Selenium", "Playwright", "Postman", "DSA",
]


def verify_api_key(x_api_key: Optional[str] = Header(default=None)) -> None:
    expected = os.getenv("AI_SERVICE_API_KEY", "")
    if expected and x_api_key != expected:
        raise HTTPException(status_code=401, detail="Invalid AI service API key")


def extract_skills(text: str) -> list[str]:
    found: list[str] = []
    for skill in KNOWN_SKILLS:
        pat = re.escape(skill)
        if re.search(rf"(^|[^A-Za-z0-9]){pat}([^A-Za-z0-9]|$)", text, re.IGNORECASE):
            found.append(skill)
    return found


@app.get("/health")
async def health() -> dict[str, object]:
    return {
        "status": "ok",
        "service": "jobpilot-ai-service",
        "llmProvider": llm.provider,
        "liveLlmConfigured": llm.is_live_configured(),
    }


@app.post("/resume-parser", response_model=ResumeParseResponse, dependencies=[Depends(verify_api_key)])
async def resume_parser(payload: ResumeParseRequest) -> ResumeParseResponse:
    system_prompt = (
        "You are a truthful resume extraction engine for Indian freshers. "
        "NEVER invent skills, degrees, experience, or contact info. Return strict JSON."
    )
    user_prompt = f"Extract name, email, phone, education (college, university, degree, branch, graduationYear, cgpa), skills, projects, experience, certifications, githubUrl, linkedinUrl, qualityScore (0-100), recommendations from:\n\n{payload.text[:12000]}"

    ai_json = await llm.complete_json(system_prompt, user_prompt)
    if ai_json:
        try:
            ai_json.setdefault("parserMode", f"fastapi-{llm.provider}")
            return ResumeParseResponse.model_validate(ai_json)
        except Exception:
            pass

    text = payload.text
    email_m = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", text)
    phone_m = re.search(r"(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}", text)
    gh_m = re.search(r"(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9_.-]+", text, re.I)
    li_m = re.search(r"(?:https?://)?(?:www\.)?linkedin\.com/in/[A-Za-z0-9_.-]+", text, re.I)
    grad_m = re.search(r"(202[0-9]|2030)", text)
    cgpa_m = re.search(r"cgpa[:\s-]*(\d(?:\.\d{1,2})?)", text, re.I)
    skills = extract_skills(text)
    degree = None
    for rx, label in [(r"\bb\.?\s?tech\b", "B.Tech"), (r"\bb\.?\s?e\.?\b", "B.E"), (r"\bmca\b", "MCA"), (r"\bbca\b", "BCA"), (r"\bb\.?\s?sc\b", "B.Sc")]:
        if re.search(rx, text, re.I):
            degree = label
            break

    lines = [l.strip() for l in text.splitlines() if l.strip()]
    name = next((l for l in lines[:4] if "@" not in l and "http" not in l and 3 <= len(l) <= 45), None)
    recs: list[str] = []
    if not gh_m:
        recs.append("Add your GitHub profile URL.")
    if not li_m:
        recs.append("Add your LinkedIn profile URL.")
    if len(skills) < 6:
        recs.append("Include at least 6 concrete technical skills.")

    return ResumeParseResponse(
        name=name,
        email=email_m.group(0) if email_m else None,
        phone=phone_m.group(0) if phone_m else None,
        education=EducationParsed(
            degree=degree,
            graduationYear=int(grad_m.group(1)) if grad_m else None,
            cgpa=float(cgpa_m.group(1)) if cgpa_m else None,
        ),
        graduationYear=int(grad_m.group(1)) if grad_m else None,
        skills=skills,
        githubUrl=gh_m.group(0) if gh_m else None,
        linkedinUrl=li_m.group(0) if li_m else None,
        qualityScore=min(100, 35 + len(skills) * 4 + (10 if gh_m else 0) + (10 if email_m else 0)),
        recommendations=recs,
        parserMode="fastapi-deterministic-fallback",
        warnings=[] if llm.is_live_configured() else ["Running without live LLM key; deterministic extraction applied."],
    )


@app.post("/job-description-analyzer", response_model=JobAnalyzeResponse, dependencies=[Depends(verify_api_key)])
async def analyze_job(payload: JobAnalyzeRequest) -> JobAnalyzeResponse:
    ai_json = await llm.complete_json(
        "Analyze this job description for Indian freshers. Return strict JSON.",
        f"Title: {payload.title}\nDescription:\n{payload.description[:8000]}",
    )
    if ai_json:
        try:
            return JobAnalyzeResponse.model_validate(ai_json)
        except Exception:
            pass

    skills = extract_skills(f"{payload.title}\n{payload.description}")
    batches = sorted({int(b) for b in re.findall(r"\b(2025|2026|2027|2028)\b", payload.description)})
    fresher = bool(re.search(r"fresher|intern|0\s*[-–to]+\s*1\s*year|trainee|entry[\s-]level", f"{payload.title} {payload.description}", re.I))
    return JobAnalyzeResponse(
        requiredSkills=skills,
        preferredSkills=[],
        eligibleGraduationYears=batches,
        fresherFriendly=fresher,
        summary=f"Detected {len(skills)} skills for {payload.title}. Fresher-friendly: {'Yes' if fresher else 'Check requirements'}.",
    )


@app.post("/job-matcher", response_model=JobMatchResponse, dependencies=[Depends(verify_api_key)])
async def match_job(payload: JobMatchRequest) -> JobMatchResponse:
    cset = {s.lower().strip() for s in payload.candidateSkills}
    matching = [s for s in payload.jobSkills if s.lower().strip() in cset]
    missing = [s for s in payload.jobSkills if s.lower().strip() not in cset]
    failures: list[str] = []

    if payload.minExperienceYears > 1 and payload.estimatedCandidateExperience < payload.minExperienceYears:
        failures.append(f"Requires {payload.minExperienceYears}+ years experience.")
    if payload.eligibleGraduationYears and payload.candidateGraduationYear and payload.candidateGraduationYear not in payload.eligibleGraduationYears:
        failures.append(f"Eligible batches: {payload.eligibleGraduationYears}.")

    ratio = len(matching) / max(1, len(payload.jobSkills))
    score = int(round(ratio * 70 + (30 if not failures else 10)))
    return JobMatchResponse(
        score=min(100, score),
        eligible=len(failures) == 0,
        matchingSkills=matching,
        missingSkills=missing,
        eligibilityFailures=failures,
        explanation="Eligible match." if not failures else f"Not eligible: {failures[0]}",
    )


@app.post("/application-answer-generator", response_model=AnswerResponse, dependencies=[Depends(verify_api_key)])
async def generate_answer(payload: AnswerRequest) -> AnswerResponse:
    ai_json = await llm.complete_json(
        "Draft a concise, strictly truthful application answer using ONLY provided candidate facts. Never fabricate experience. Return JSON with key 'answer'.",
        f"FieldType: {payload.fieldType}\nQuestion: {payload.question}\nProfile: {payload.profile}\nJob: {payload.job}",
    )
    if ai_json and isinstance(ai_json.get("answer"), str):
        return AnswerResponse(answer=ai_json["answer"])

    name = payload.profile.get("fullName", "Candidate")
    skills = ", ".join((payload.profile.get("technicalSkills") or [])[:6]) or "software fundamentals"
    title = payload.job.get("title", "this role")
    company = payload.job.get("company", "your team")
    answer = (
        f"I am {name}, applying for {title} at {company}. "
        f"My verified background includes {skills}. "
        f"Please review and personalize this draft before submission."
    )
    return AnswerResponse(answer=answer, warnings=["Generated via truthful fallback template (no LLM key configured)."])


@app.post("/resume-optimizer", response_model=ResumeOptimizeResponse, dependencies=[Depends(verify_api_key)])
async def optimize_resume(payload: ResumeOptimizeRequest) -> ResumeOptimizeResponse:
    present = {s.lower() for s in extract_skills(payload.resumeText)}
    missing = [s for s in payload.jobSkills if s.lower() not in present]
    suggestions = [
        f"Add truthful project evidence for: {', '.join(missing[:4])}." if missing else "Your resume already mentions the core listed keywords.",
        "Quantify outcomes in project bullets (metrics, latency, test coverage, or user count).",
        "Keep layout clean, single-column, and ATS-selectable (no text baked into images).",
    ]
    return ResumeOptimizeResponse(
        missingKeywords=missing,
        suggestions=suggestions,
        tailoredSummary=f"Early-career candidate targeting {payload.jobTitle} roles with verified strengths aligned to ATS keyword expectations.",
    )


@app.post("/interview-generator", response_model=InterviewResponse, dependencies=[Depends(verify_api_key)])
async def generate_interview(payload: InterviewRequest) -> InterviewResponse:
    skills = payload.skills[:4] if payload.skills else ["JavaScript", "SQL", "DSA"]
    tech = [
        {
            "topic": s,
            "question": f"How have you applied {s} in a project, and what challenges did you solve?",
            "sampleAnswer": f"Describe a real project using {s}, the constraint you hit, the trade-off you chose, and the verified result.",
        }
        for s in skills
    ]
    hr = [
        {
            "question": f"Why are you interested in {payload.company} for the {payload.role} role?",
            "sampleAnswer": f"Connect your real skills ({', '.join(skills)}) to the role's responsibilities and growth path at {payload.company}.",
        },
        {
            "question": "Tell me about a time you learned a new technology quickly.",
            "sampleAnswer": "Explain the context, structured learning approach, working deliverable built, and feedback received.",
        },
    ]
    coding = [
        {"title": "Two Sum", "difficulty": "Easy", "topic": "Arrays & Hash Map"},
        {"title": "Valid Parentheses", "difficulty": "Easy", "topic": "Stack"},
        {"title": "Merge Intervals", "difficulty": "Medium", "topic": "Sorting"},
    ]
    checklist = [
        {"item": f"Review {payload.role} requirements and top 2 projects", "done": False},
        {"item": "Prepare 60-second truthful self-introduction", "done": False},
        {"item": "Test webcam, audio, and internet before the call", "done": False},
    ]
    return InterviewResponse(
        technicalQuestions=tech,
        hrQuestions=hr,
        codingSuggestions=coding,
        checklist=checklist,
    )
