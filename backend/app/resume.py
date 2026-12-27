from pathlib import Path

from pydantic import BaseModel, ConfigDict


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Education(_Model):
    degree: str
    institution: str
    location: str
    start: str
    end: str
    expected: bool


class SkillGroup(_Model):
    category: str
    items: list[str]


class Hackathon(_Model):
    name: str
    date: str
    venue: str
    contributions: list[str]


class Project(_Model):
    id: str
    name: str
    tagline: str | None
    summary: str
    tech: list[str]
    highlights: list[str]


class Resume(_Model):
    name: str
    role: str
    location: str
    education: list[Education]
    skills: list[SkillGroup]
    hackathons: list[Hackathon]
    projects: list[Project]


def load_resume(path: Path) -> Resume:
    return Resume.model_validate_json(path.read_text(encoding="utf-8"))
