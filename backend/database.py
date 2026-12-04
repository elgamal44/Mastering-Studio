from datetime import datetime, timezone
from enum import Enum
from pathlib import Path
from typing import Generator, Optional

from sqlmodel import Field, Session, SQLModel, create_engine

BASE_DIR = Path(__file__).resolve().parent
DATABASE_PATH = BASE_DIR / "eslam_audio_studio.db"
DATABASE_URL = f"sqlite:///{DATABASE_PATH.as_posix()}"

engine = create_engine(
    DATABASE_URL,
    echo=False,
    connect_args={"check_same_thread": False},
)


class PromptStatus(str, Enum):
    IDEA = "Idea"
    IN_PROGRESS = "In Progress"
    MASTERED = "Mastered"
    RELEASED = "Released"


class SunoPrompt(SQLModel, table=True):
    __tablename__ = "suno_prompts"

    id: Optional[int] = Field(default=None, primary_key=True)
    title: str = Field(index=True, max_length=255)
    genre: str = Field(default="", max_length=120)
    bpm: Optional[float] = Field(default=None)
    musical_key: str = Field(default="", max_length=50)
    instruments: str = Field(default="")
    style_prompt: str = Field(default="")
    lyrics_structure: str = Field(default="")
    status: PromptStatus = Field(default=PromptStatus.IDEA, index=True)
    created_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


class AnalysisHistory(SQLModel, table=True):
    __tablename__ = "analysis_history"

    id: Optional[int] = Field(default=None, primary_key=True)
    file_path: str = Field(index=True)
    file_name: str = Field(index=True)
    file_format: str = Field(max_length=20)
    duration_sec: float
    sample_rate: int
    channels: int
    bit_depth: Optional[int] = Field(default=None)
    bpm: float
    musical_key: str = Field(max_length=50)
    camelot_key: str = Field(max_length=10)
    integrated_lufs: float
    true_peak_dbtp: float
    analyzed_at: datetime = Field(
        default_factory=lambda: datetime.now(timezone.utc),
        nullable=False,
    )


def init_db() -> None:
    SQLModel.metadata.create_all(engine)


def get_session() -> Generator[Session, None, None]:
    with Session(engine) as session:
        yield session
