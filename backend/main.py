import asyncio
import mimetypes
import os
import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field as PydanticField
from sqlmodel import Session, select

from audio_engine import (
    SUPPORTED_EXTENSIONS,
    analyze_track,
    check_ffmpeg,
    process_audio,
    rename_track,
    update_metadata,
)
from database import AnalysisHistory, PromptStatus, SunoPrompt, get_session, init_db


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Eslam Audio Studio Hub API",
    description="Local Audio Engineering, Mastering, Metadata & Suno Prompt Management Backend",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Range", "Accept-Ranges", "Content-Length"],
)


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------
class ScanFolderRequest(BaseModel):
    folder_path: str = PydanticField(..., min_length=1)


class BatchConvertRequest(BaseModel):
    file_paths: List[str] = PydanticField(..., min_length=1)
    output_dir: str = PydanticField(..., min_length=1)
    target_format: str = PydanticField(..., pattern=r"^(wav|flac|mp3)$")
    sample_rate: int = PydanticField(default=44100, ge=8000, le=192000)
    normalize_lufs: Optional[float] = PydanticField(default=None, ge=-40.0, le=-1.0)
    trim_silence: bool = False


class TrackMetadataUpdateItem(BaseModel):
    file_path: str = PydanticField(..., min_length=1)
    title: Optional[str] = None
    artist: Optional[str] = None
    album: Optional[str] = None
    genre: Optional[str] = None
    bpm: Optional[str] = None
    key: Optional[str] = None
    camelot: Optional[str] = None
    rename_template: Optional[str] = None


class BulkMetadataUpdateRequest(BaseModel):
    tracks: List[TrackMetadataUpdateItem] = PydanticField(..., min_length=1)
    global_rename_template: Optional[str] = None


class SunoPromptCreate(BaseModel):
    title: str = PydanticField(..., min_length=1, max_length=255)
    genre: str = ""
    bpm: Optional[float] = None
    musical_key: str = ""
    instruments: str = ""
    style_prompt: str = ""
    lyrics_structure: str = ""
    status: PromptStatus = PromptStatus.IDEA


class SunoPromptUpdate(BaseModel):
    title: Optional[str] = PydanticField(default=None, min_length=1, max_length=255)
    genre: Optional[str] = None
    bpm: Optional[float] = None
    musical_key: Optional[str] = None
    instruments: Optional[str] = None
    style_prompt: Optional[str] = None
    lyrics_structure: Optional[str] = None
    status: Optional[PromptStatus] = None


# ---------------------------------------------------------------------------
# System & Health
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health_check() -> Dict[str, Any]:
    ffmpeg_status = check_ffmpeg()
    return {
        "status": "ok",
        "service": "Eslam Audio Studio Hub",
        "ffmpeg_installed": ffmpeg_status["ffmpeg_installed"],
        "details": ffmpeg_status,
    }


# ---------------------------------------------------------------------------
# Folder Scanning & Analysis
# ---------------------------------------------------------------------------
@app.post("/api/scan-folder")
async def scan_folder(
    payload: ScanFolderRequest,
    session: Session = Depends(get_session),
) -> Dict[str, Any]:
    root = Path(payload.folder_path)
    if not root.exists() or not root.is_dir():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Folder does not exist or is not a directory: {payload.folder_path}",
        )

    audio_files: List[Path] = sorted(
        p for p in root.rglob("*") if p.is_file() and p.suffix.lower() in SUPPORTED_EXTENSIONS
    )

    tracks: List[Dict[str, Any]] = []
    errors: List[Dict[str, str]] = []

    for file_path in audio_files:
        try:
            analysis = await asyncio.to_thread(analyze_track, file_path)
            tracks.append(analysis)

            history_record = AnalysisHistory(
                file_path=analysis["file_path"],
                file_name=analysis["file_name"],
                file_format=analysis["file_format"],
                duration_sec=analysis["duration_sec"],
                sample_rate=analysis["sample_rate"],
                channels=analysis["channels"],
                bit_depth=analysis["bit_depth"],
                bpm=analysis["bpm"],
                musical_key=analysis["musical_key"],
                camelot_key=analysis["camelot_key"],
                integrated_lufs=analysis["integrated_lufs"],
                true_peak_dbtp=analysis["true_peak_dbtp"],
            )
            session.add(history_record)
        except Exception as exc:
            errors.append({"file_path": str(file_path), "error": str(exc)})

    session.commit()

    return {
        "folder_path": str(root.resolve()),
        "total_found": len(audio_files),
        "analyzed_count": len(tracks),
        "error_count": len(errors),
        "tracks": tracks,
        "errors": errors,
    }


@app.get("/api/analysis-history", response_model=List[AnalysisHistory])
def get_analysis_history(
    limit: int = Query(default=100, ge=1, le=500),
    session: Session = Depends(get_session),
) -> List[AnalysisHistory]:
    statement = select(AnalysisHistory).order_by(AnalysisHistory.analyzed_at.desc()).limit(limit)
    return list(session.exec(statement).all())


@app.delete("/api/analysis-history/{record_id}")
def delete_analysis_history(
    record_id: int,
    session: Session = Depends(get_session),
) -> Dict[str, Any]:
    record = session.get(AnalysisHistory, record_id)
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Analysis record not found.")
    session.delete(record)
    session.commit()
    return {"deleted": True, "id": record_id}


# ---------------------------------------------------------------------------
# FFmpeg Batch Processor
# ---------------------------------------------------------------------------
@app.post("/api/batch-convert")
async def batch_convert(payload: BatchConvertRequest) -> Dict[str, Any]:
    ffmpeg_status = check_ffmpeg()
    if not ffmpeg_status["ffmpeg_installed"]:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="FFmpeg/FFprobe not found in system PATH.",
        )

    results: List[Dict[str, Any]] = []
    errors: List[Dict[str, str]] = []

    for file_path in payload.file_paths:
        try:
            res = await asyncio.to_thread(
                process_audio,
                file_path,
                payload.output_dir,
                payload.target_format,
                payload.sample_rate,
                payload.normalize_lufs,
                payload.trim_silence,
            )
            results.append(res)
        except Exception as exc:
            errors.append({"input_path": file_path, "error": str(exc)})

    return {
        "total": len(payload.file_paths),
        "succeeded": len(results),
        "failed": len(errors),
        "results": results,
        "errors": errors,
    }


# ---------------------------------------------------------------------------
# Metadata & Auto-Renamer
# ---------------------------------------------------------------------------
@app.post("/api/update-metadata")
async def bulk_update_metadata(payload: BulkMetadataUpdateRequest) -> Dict[str, Any]:
    updated: List[Dict[str, Any]] = []
    errors: List[Dict[str, str]] = []

    for item in payload.tracks:
        try:
            tags_dict = {
                "title": item.title,
                "artist": item.artist,
                "album": item.album,
                "genre": item.genre,
                "bpm": item.bpm,
                "key": item.key,
            }
            new_tags = await asyncio.to_thread(update_metadata, item.file_path, tags_dict)

            final_path = str(Path(item.file_path).resolve())
            template = item.rename_template or payload.global_rename_template
            if template:
                override_vals = {
                    "title": item.title,
                    "artist": item.artist,
                    "bpm": item.bpm,
                    "key": item.key,
                    "camelot": item.camelot,
                }
                final_path = await asyncio.to_thread(
                    rename_track,
                    item.file_path,
                    template,
                    override_vals,
                )

            updated.append(
                {
                    "original_path": item.file_path,
                    "current_path": final_path,
                    "renamed": Path(final_path).resolve() != Path(item.file_path).resolve(),
                    "tags": new_tags,
                }
            )
        except Exception as exc:
            errors.append({"file_path": item.file_path, "error": str(exc)})

    return {
        "total": len(payload.tracks),
        "succeeded": len(updated),
        "failed": len(errors),
        "updated": updated,
        "errors": errors,
    }


# ---------------------------------------------------------------------------
# Audio Streaming with HTTP Range Support
# ---------------------------------------------------------------------------
def _audio_media_type(path: Path) -> str:
    ext = path.suffix.lower()
    explicit = {
        ".mp3": "audio/mpeg",
        ".wav": "audio/wav",
        ".flac": "audio/flac",
        ".aiff": "audio/aiff",
        ".aif": "audio/aiff",
    }
    if ext in explicit:
        return explicit[ext]
    guessed, _ = mimetypes.guess_type(str(path))
    return guessed or "application/octet-stream"


def _iter_file_range(path: Path, start: int, end: int, chunk_size: int = 65536):
    with open(path, "rb") as f:
        f.seek(start)
        remaining = end - start + 1
        while remaining > 0:
            read_size = min(chunk_size, remaining)
            data = f.read(read_size)
            if not data:
                break
            remaining -= len(data)
            yield data


@app.get("/api/stream-audio")
def stream_audio(
    request: Request,
    file_path: str = Query(..., description="Absolute local path to the audio file"),
):
    path = Path(file_path)
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Audio file not found.")
    if path.suffix.lower() not in SUPPORTED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported audio format: {path.suffix}",
        )

    file_size = os.path.getsize(path)
    media_type = _audio_media_type(path)
    range_header = request.headers.get("range")

    if range_header:
        match = re.match(r"bytes=(\d*)-(\d*)", range_header.strip())
        if not match:
            raise HTTPException(
                status_code=status.HTTP_416_REQUESTED_RANGE_NOT_SATISFIABLE,
                detail="Invalid Range header.",
            )

        start_str, end_str = match.groups()
        if start_str == "" and end_str == "":
            raise HTTPException(
                status_code=status.HTTP_416_REQUESTED_RANGE_NOT_SATISFIABLE,
                detail="Empty Range header.",
            )

        if start_str == "":
            suffix_length = int(end_str)
            start = max(0, file_size - suffix_length)
            end = file_size - 1
        else:
            start = int(start_str)
            end = int(end_str) if end_str else file_size - 1

        if start >= file_size or end < start:
            raise HTTPException(
                status_code=status.HTTP_416_REQUESTED_RANGE_NOT_SATISFIABLE,
                detail="Requested range out of bounds.",
                headers={"Content-Range": f"bytes */{file_size}"},
            )

        end = min(end, file_size - 1)
        content_length = end - start + 1
        headers = {
            "Content-Range": f"bytes {start}-{end}/{file_size}",
            "Accept-Ranges": "bytes",
            "Content-Length": str(content_length),
        }
        return StreamingResponse(
            _iter_file_range(path, start, end),
            status_code=status.HTTP_206_PARTIAL_CONTENT,
            media_type=media_type,
            headers=headers,
        )

    headers = {
        "Accept-Ranges": "bytes",
        "Content-Length": str(file_size),
    }
    return StreamingResponse(
        _iter_file_range(path, 0, file_size - 1),
        status_code=status.HTTP_200_OK,
        media_type=media_type,
        headers=headers,
    )


# ---------------------------------------------------------------------------
# Suno Pro Prompts CRUD
# ---------------------------------------------------------------------------
@app.get("/api/prompts", response_model=List[SunoPrompt])
def list_prompts(
    prompt_status: Optional[PromptStatus] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    session: Session = Depends(get_session),
) -> List[SunoPrompt]:
    statement = select(SunoPrompt)
    if prompt_status is not None:
        statement = statement.where(SunoPrompt.status == prompt_status)
    if search:
        like_pattern = f"%{search.strip()}%"
        statement = statement.where(
            (SunoPrompt.title.ilike(like_pattern))
            | (SunoPrompt.genre.ilike(like_pattern))
            | (SunoPrompt.style_prompt.ilike(like_pattern))
        )
    statement = statement.order_by(SunoPrompt.created_at.desc())
    return list(session.exec(statement).all())


@app.get("/api/prompts/{prompt_id}", response_model=SunoPrompt)
def get_prompt(
    prompt_id: int,
    session: Session = Depends(get_session),
) -> SunoPrompt:
    prompt = session.get(SunoPrompt, prompt_id)
    if not prompt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prompt not found.")
    return prompt


@app.post("/api/prompts", response_model=SunoPrompt, status_code=status.HTTP_201_CREATED)
def create_prompt(
    payload: SunoPromptCreate,
    session: Session = Depends(get_session),
) -> SunoPrompt:
    prompt = SunoPrompt(**payload.model_dump())
    session.add(prompt)
    session.commit()
    session.refresh(prompt)
    return prompt


@app.put("/api/prompts/{prompt_id}", response_model=SunoPrompt)
def update_prompt(
    prompt_id: int,
    payload: SunoPromptUpdate,
    session: Session = Depends(get_session),
) -> SunoPrompt:
    prompt = session.get(SunoPrompt, prompt_id)
    if not prompt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prompt not found.")

    update_data = payload.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(prompt, key, value)

    session.add(prompt)
    session.commit()
    session.refresh(prompt)
    return prompt


@app.delete("/api/prompts/{prompt_id}")
def delete_prompt(
    prompt_id: int,
    session: Session = Depends(get_session),
) -> Dict[str, Any]:
    prompt = session.get(SunoPrompt, prompt_id)
    if not prompt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prompt not found.")

    session.delete(prompt)
    session.commit()
    return {"deleted": True, "id": prompt_id}
