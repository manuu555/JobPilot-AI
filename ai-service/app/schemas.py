from __future__ import annotations

from typing import Any, Optional
from pydantic import BaseModel, Field


class ResumeParseRequest(BaseModel):
    text: str = Field(..., min_length=10)


class EducationParsed(BaseModel):
    college: Optional[str] = None
    university: Optional[str] = None
    degree: Optional[str] = None
    branch: Optional[str] = None
    graduationYear: Optional[int] = None
    cgpa: Optional[float] = None


class ResumeParseResponse(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    education: Optional[EducationParsed] = None
    graduationYear: Optional[int] = None
    skills: list[str] = Field(default_factory=list)
    projects: list[dict[str, Any]] = Field(default_factory=list)
    experience: list[dict[str, Any]] = Field(default_factory=list)
    certifications: list[str] = Field(default_factory=list)
    githubUrl: Optional[str] = None
    linkedinUrl: Optional[str] = None
    qualityScore: int = 50
    recommendations: list[str] = Field(default_factory=list)
    parserMode: str = "fastapi-llm"
    warnings: list[str] = Field(default_factory=list)


class JobAnalyzeRequest(BaseModel):
    title: str
    description: str


class JobAnalyzeResponse(BaseModel):
    requiredSkills: list[str] = Field(default_factory=list)
    preferredSkills: list[str] = Field(default_factory=list)
    eligibleGraduationYears: list[int] = Field(default_factory=list)
    fresherFriendly: bool = True
    summary: str = ""


class JobMatchRequest(BaseModel):
    candidateSkills: list[str] = Field(default_factory=list)
    jobSkills: list[str] = Field(default_factory=list)
    candidateDegree: str = ""
    requiredDegree: Optional[str] = None
    candidateGraduationYear: Optional[int] = None
    eligibleGraduationYears: list[int] = Field(default_factory=list)
    minExperienceYears: float = 0
    estimatedCandidateExperience: float = 0


class JobMatchResponse(BaseModel):
    score: int
    eligible: bool
    matchingSkills: list[str]
    missingSkills: list[str]
    eligibilityFailures: list[str]
    explanation: str


class AnswerRequest(BaseModel):
    profile: dict[str, Any]
    job: dict[str, Any]
    question: str
    fieldType: str = "custom"


class AnswerResponse(BaseModel):
    answer: str
    warnings: list[str] = Field(default_factory=list)


class ResumeOptimizeRequest(BaseModel):
    resumeText: str
    jobTitle: str
    jobSkills: list[str] = Field(default_factory=list)


class ResumeOptimizeResponse(BaseModel):
    missingKeywords: list[str]
    suggestions: list[str]
    tailoredSummary: str


class InterviewRequest(BaseModel):
    company: str
    role: str
    skills: list[str] = Field(default_factory=list)
    description: str = ""


class InterviewResponse(BaseModel):
    technicalQuestions: list[dict[str, str]]
    hrQuestions: list[dict[str, str]]
    codingSuggestions: list[dict[str, str]]
    checklist: list[dict[str, Any]]
