import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import librosa
import numpy as np
import pyloudnorm as pyln
import soundfile as sf
from mutagen import File as MutagenFile
from mutagen.aiff import AIFF
from mutagen.flac import FLAC
from mutagen.id3 import TALB, TBPM, TCON, TIT2, TKEY, TPE1
from mutagen.mp3 import MP3
from mutagen.wave import WAVE
from scipy.signal import resample_poly

SUPPORTED_EXTENSIONS = {".wav", ".mp3", ".flac", ".aiff", ".aif"}

# Krumhansl-Schmuckler pitch-class profiles (1982)
MAJOR_PROFILE = np.array(
    [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    dtype=np.float64,
)
MINOR_PROFILE = np.array(
    [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
    dtype=np.float64,
)

MAJOR_PITCH_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
MINOR_PITCH_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"]

KEY_TO_CAMELOT: Dict[str, str] = {
    # Major keys (B)
    "B major": "1B",
    "Cb major": "1B",
    "F# major": "2B",
    "Gb major": "2B",
    "Db major": "3B",
    "C# major": "3B",
    "Ab major": "4B",
    "G# major": "4B",
    "Eb major": "5B",
    "D# major": "5B",
    "Bb major": "6B",
    "A# major": "6B",
    "F major": "7B",
    "C major": "8B",
    "G major": "9B",
    "D major": "10B",
    "A major": "11B",
    "E major": "12B",
    # Minor keys (A)
    "G# minor": "1A",
    "Ab minor": "1A",
    "D# minor": "2A",
    "Eb minor": "2A",
    "Bb minor": "3A",
    "A# minor": "3A",
    "F minor": "4A",
    "C minor": "5A",
    "G minor": "6A",
    "D minor": "7A",
    "A minor": "8A",
    "E minor": "9A",
    "B minor": "10A",
    "F# minor": "11A",
    "Gb minor": "11A",
    "C# minor": "12A",
    "Db minor": "12A",
}


def check_ffmpeg() -> Dict[str, Any]:
    """Verify if ffmpeg and ffprobe are installed and accessible in system PATH."""
    ffmpeg_path = shutil.which("ffmpeg")
    ffprobe_path = shutil.which("ffprobe")

    ffmpeg_ok = False
    ffprobe_ok = False

    if ffmpeg_path:
        try:
            proc = subprocess.run(
                [ffmpeg_path, "-version"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=5,
            )
            ffmpeg_ok = proc.returncode == 0
        except (OSError, subprocess.SubprocessError):
            ffmpeg_ok = False

    if ffprobe_path:
        try:
            proc = subprocess.run(
                [ffprobe_path, "-version"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=5,
            )
            ffprobe_ok = proc.returncode == 0
        except (OSError, subprocess.SubprocessError):
            ffprobe_ok = False

    return {
        "ffmpeg_installed": ffmpeg_ok and ffprobe_ok,
        "ffmpeg": ffmpeg_ok,
        "ffprobe": ffprobe_ok,
        "ffmpeg_path": ffmpeg_path,
        "ffprobe_path": ffprobe_path,
    }


def _probe_with_ffprobe(file_path: Path) -> Dict[str, Any]:
    """Extract technical audio stream properties using ffprobe."""
    ffprobe_path = shutil.which("ffprobe")
    if not ffprobe_path:
        return {}

    cmd = [
        ffprobe_path,
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(file_path),
    ]
    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=15,
        )
        if proc.returncode != 0 or not proc.stdout:
            return {}
        data = json.loads(proc.stdout)
    except (OSError, subprocess.SubprocessError, json.JSONDecodeError):
        return {}

    audio_stream = next(
        (s for s in data.get("streams", []) if s.get("codec_type") == "audio"),
        {},
    )
    fmt = data.get("format", {})

    duration = audio_stream.get("duration") or fmt.get("duration")
    sample_rate = audio_stream.get("sample_rate")
    channels = audio_stream.get("channels")
    bits = audio_stream.get("bits_per_raw_sample") or audio_stream.get("bits_per_sample")
    bitrate = audio_stream.get("bit_rate") or fmt.get("bit_rate")

    bit_depth: Optional[int] = None
    if bits is not None:
        try:
            parsed_bits = int(bits)
            if parsed_bits > 0:
                bit_depth = parsed_bits
        except (TypeError, ValueError):
            pass

    return {
        "duration_sec": float(duration) if duration else None,
        "sample_rate": int(sample_rate) if sample_rate else None,
        "channels": int(channels) if channels else None,
        "bit_depth": bit_depth,
        "bitrate_kbps": round(int(bitrate) / 1000, 1) if bitrate else None,
        "codec": audio_stream.get("codec_name"),
    }


def _subtype_to_bit_depth(subtype: Optional[str]) -> Optional[int]:
    if not subtype:
        return None
    mapping = {
        "PCM_U8": 8,
        "PCM_S8": 8,
        "PCM_16": 16,
        "PCM_24": 24,
        "PCM_32": 32,
        "FLOAT": 32,
        "DOUBLE": 64,
    }
    return mapping.get(subtype.upper())


def _load_audio_float64(file_path: Path) -> Tuple[np.ndarray, int]:
    """Load audio as float64 ndarray of shape (samples, channels) with FFmpeg fallback."""
    try:
        audio, sr = sf.read(str(file_path), dtype="float64", always_2d=True)
        return audio, int(sr)
    except Exception:
        ffmpeg_path = shutil.which("ffmpeg")
        if not ffmpeg_path:
            raise RuntimeError(f"Unable to decode audio file '{file_path}' and ffmpeg is unavailable.")

        probe = _probe_with_ffprobe(file_path)
        sr = probe.get("sample_rate") or 44100
        channels = probe.get("channels") or 2

        cmd = [
            ffmpeg_path,
            "-v",
            "error",
            "-i",
            str(file_path),
            "-f",
            "f64le",
            "-acodec",
            "pcm_f64le",
            "-ar",
            str(sr),
            "-ac",
            str(channels),
            "pipe:1",
        ]
        proc = subprocess.run(cmd, capture_output=True, timeout=60)
        if proc.returncode != 0 or not proc.stdout:
            stderr_msg = proc.stderr.decode("utf-8", errors="replace")
            raise RuntimeError(f"FFmpeg decode failed for '{file_path}': {stderr_msg}")

        audio = np.frombuffer(proc.stdout, dtype=np.float64)
        usable = (len(audio) // channels) * channels
        audio = audio[:usable].reshape((-1, channels))
        return audio, int(sr)


def _detect_bpm_and_key(y_mono: np.ndarray, sr: int) -> Tuple[float, str, str, float]:
    """Detect BPM and Musical Key (Standard + Camelot) using up to the first 90 seconds."""
    if len(y_mono) == 0 or np.max(np.abs(y_mono)) < 1e-6:
        return 0.0, "Unknown", "Unknown", 0.0

    max_samples = min(len(y_mono), int(90 * sr))
    y_slice = y_mono[:max_samples].astype(np.float32)

    # Resample to 22050 Hz for fast, reliable librosa analysis
    target_sr = 22050
    if sr != target_sr:
        y_analysis = librosa.resample(y_slice, orig_sr=sr, target_sr=target_sr)
    else:
        y_analysis = y_slice

    if len(y_analysis) < target_sr * 0.5:
        return 0.0, "Unknown", "Unknown", 0.0

    # BPM detection
    tempo, _ = librosa.beat.beat_track(y=y_analysis, sr=target_sr)
    bpm_val = round(float(np.atleast_1d(tempo)[0]), 2)

    # Harmonic separation + CQT Chroma for Krumhansl-Schmuckler Key detection
    y_harmonic = librosa.effects.harmonic(y_analysis, margin=3.0)
    chroma = librosa.feature.chroma_cqt(y=y_harmonic, sr=target_sr)
    chroma_vector = np.mean(chroma, axis=1)

    if np.std(chroma_vector) < 1e-9:
        return bpm_val, "Unknown", "Unknown", 0.0

    best_corr = -1.0
    best_key = "Unknown"

    for i in range(12):
        maj_rotated = np.roll(MAJOR_PROFILE, i)
        maj_corr = float(np.corrcoef(chroma_vector, maj_rotated)[0, 1])
        if not np.isnan(maj_corr) and maj_corr > best_corr:
            best_corr = maj_corr
            best_key = f"{MAJOR_PITCH_NAMES[i]} major"

        min_rotated = np.roll(MINOR_PROFILE, i)
        min_corr = float(np.corrcoef(chroma_vector, min_rotated)[0, 1])
        if not np.isnan(min_corr) and min_corr > best_corr:
            best_corr = min_corr
            best_key = f"{MINOR_PITCH_NAMES[i]} minor"

    camelot = KEY_TO_CAMELOT.get(best_key, "Unknown")
    confidence = round(max(0.0, best_corr), 3)
    return bpm_val, best_key, camelot, confidence


def _measure_loudness_and_true_peak(audio: np.ndarray, sr: int) -> Tuple[float, float]:
    """Measure Integrated LUFS (ITU-R BS.1770) and 4x oversampled True Peak (dBTP)."""
    if len(audio) == 0 or np.max(np.abs(audio)) < 1e-9:
        return -70.0, -100.0

    # pyloudnorm requires minimum 0.4s block size; pad short clips if necessary
    min_samples = int(0.45 * sr)
    loudness_audio = audio
    if len(loudness_audio) < min_samples:
        pad_width = min_samples - len(loudness_audio)
        loudness_audio = np.pad(loudness_audio, ((0, pad_width), (0, 0)), mode="constant")

    if loudness_audio.shape[1] == 1:
        loudness_input = loudness_audio[:, 0]
    else:
        loudness_input = loudness_audio

    meter = pyln.Meter(sr)
    integrated_lufs = float(meter.integrated_loudness(loudness_input))
    if np.isnan(integrated_lufs) or np.isinf(integrated_lufs):
        integrated_lufs = -70.0

    # 4x oversampled True Peak (dBTP)
    oversampled = resample_poly(audio, up=4, down=1, axis=0)
    true_peak_linear = float(np.max(np.abs(oversampled)))
    if true_peak_linear <= 1e-10:
        true_peak_dbtp = -100.0
    else:
        true_peak_dbtp = float(20.0 * np.log10(true_peak_linear))

    return round(integrated_lufs, 2), round(true_peak_dbtp, 2)


def _normalize_key_to_camelot(key_str: str) -> str:
    """Resolve standard key strings (including shorthand like 'Cm', 'F#m', 'D') to Camelot."""
    cleaned = key_str.strip()
    if not cleaned:
        return ""
    if re.fullmatch(r"(1[0-2]|[1-9])[AB]", cleaned, re.IGNORECASE):
        return cleaned.upper()

    # Exact match (case-insensitive)
    for k, v in KEY_TO_CAMELOT.items():
        if k.lower() == cleaned.lower():
            return v

    # Shorthand like "Cm", "C min", "C#m", "D maj"
    m = re.fullmatch(r"([A-Ga-g][#b]?)\s*(maj|major|min|minor|m)?", cleaned, re.IGNORECASE)
    if m:
        root = m.group(1)[0].upper() + (m.group(1)[1:] if len(m.group(1)) > 1 else "")
        quality = (m.group(2) or "major").lower()
        mode = "minor" if quality in {"m", "min", "minor"} else "major"
        return KEY_TO_CAMELOT.get(f"{root} {mode}", "")

    return ""


def read_metadata(file_path: str | Path) -> Dict[str, str]:
    """Read existing ID3 / Vorbis tags from an audio file."""
    path = Path(file_path)
    tags: Dict[str, str] = {
        "title": "",
        "artist": "",
        "album": "",
        "genre": "",
        "bpm": "",
        "initialkey": "",
    }

    try:
        audio = MutagenFile(str(path))
    except Exception:
        return tags

    if audio is None or audio.tags is None:
        return tags

    ext = path.suffix.lower()

    if ext == ".flac":
        def _get_vorbis(key: str) -> str:
            vals = audio.tags.get(key)
            if vals:
                return str(vals[0]).strip()
            return ""

        tags["title"] = _get_vorbis("title")
        tags["artist"] = _get_vorbis("artist")
        tags["album"] = _get_vorbis("album")
        tags["genre"] = _get_vorbis("genre")
        tags["bpm"] = _get_vorbis("bpm") or _get_vorbis("tempo")
        tags["initialkey"] = _get_vorbis("initialkey") or _get_vorbis("key")
    else:
        # MP3, WAVE, AIFF all use ID3 frames
        def _get_id3(frame_id: str) -> str:
            frame = audio.tags.get(frame_id)
            if frame is not None and getattr(frame, "text", None):
                return str(frame.text[0]).strip()
            return ""

        tags["title"] = _get_id3("TIT2")
        tags["artist"] = _get_id3("TPE1")
        tags["album"] = _get_id3("TALB")
        tags["genre"] = _get_id3("TCON")
        tags["bpm"] = _get_id3("TBPM")
        tags["initialkey"] = _get_id3("TKEY")

    return tags


def analyze_track(file_path: str | Path) -> Dict[str, Any]:
    """Perform deep technical, DSP, loudness, and metadata analysis on an audio track."""
    path = Path(file_path)
    if not path.is_file():
        raise FileNotFoundError(f"Audio file not found: {path}")

    # Technical file metadata via soundfile + ffprobe
    sf_duration: Optional[float] = None
    sf_sr: Optional[int] = None
    sf_channels: Optional[int] = None
    sf_bit_depth: Optional[int] = None

    try:
        info = sf.info(str(path))
        sf_duration = float(info.duration)
        sf_sr = int(info.samplerate)
        sf_channels = int(info.channels)
        sf_bit_depth = _subtype_to_bit_depth(info.subtype)
    except Exception:
        pass

    probe = _probe_with_ffprobe(path)

    # Load audio samples for DSP analysis
    audio, sr = _load_audio_float64(path)
    channels = sf_channels or probe.get("channels") or audio.shape[1]
    sample_rate = sf_sr or probe.get("sample_rate") or sr
    duration_sec = round(sf_duration or probe.get("duration_sec") or (len(audio) / sr), 3)
    bit_depth = sf_bit_depth if sf_bit_depth is not None else probe.get("bit_depth")

    y_mono = np.mean(audio, axis=1)
    bpm, musical_key, camelot_key, key_confidence = _detect_bpm_and_key(y_mono, sr)
    integrated_lufs, true_peak_dbtp = _measure_loudness_and_true_peak(audio, sr)
    existing_tags = read_metadata(path)

    return {
        "file_path": str(path.resolve()),
        "file_name": path.name,
        "file_format": path.suffix.lower().lstrip("."),
        "file_size_mb": round(path.stat().st_size / (1024 * 1024), 2),
        "duration_sec": duration_sec,
        "sample_rate": sample_rate,
        "channels": channels,
        "bit_depth": bit_depth,
        "bitrate_kbps": probe.get("bitrate_kbps"),
        "bpm": bpm,
        "musical_key": musical_key,
        "camelot_key": camelot_key,
        "key_confidence": key_confidence,
        "integrated_lufs": integrated_lufs,
        "true_peak_dbtp": true_peak_dbtp,
        "tags": existing_tags,
    }


def _extract_loudnorm_stats(stderr_text: str) -> Optional[Dict[str, Any]]:
    """Parse JSON measurement block printed by FFmpeg loudnorm first pass."""
    matches = re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", stderr_text, flags=re.DOTALL)
    if not matches:
        return None
    try:
        return json.loads(matches[-1])
    except json.JSONDecodeError:
        return None


def process_audio(
    input_path: str | Path,
    output_dir: str | Path,
    target_format: str,
    sample_rate: int,
    normalize_lufs: Optional[float] = None,
    trim_silence: bool = False,
) -> Dict[str, Any]:
    """
    Convert audio to wav (24-bit), flac, or mp3 (320k) using FFmpeg,
    with optional silence trimming and two-pass EBU R128 loudness normalization.
    """
    ffmpeg_path = shutil.which("ffmpeg")
    if not ffmpeg_path:
        raise RuntimeError("FFmpeg is not installed or not accessible in system PATH.")

    src = Path(input_path)
    if not src.is_file():
        raise FileNotFoundError(f"Input file not found: {src}")

    fmt = target_format.strip().lower().lstrip(".")
    if fmt not in {"wav", "flac", "mp3"}:
        raise ValueError(f"Unsupported target format '{target_format}'. Allowed: wav, flac, mp3.")

    out_dir = Path(output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    out_path = out_dir / f"{src.stem}.{fmt}"
    if out_path.resolve() == src.resolve():
        out_path = out_dir / f"{src.stem}_processed.{fmt}"

    filters: List[str] = []
    if trim_silence:
        filters.append(
            "silenceremove=start_periods=1:start_duration=0.05:start_threshold=-50dB:detection=peak,"
            "areverse,"
            "silenceremove=start_periods=1:start_duration=0.05:start_threshold=-50dB:detection=peak,"
            "areverse"
        )

    loudnorm_applied = False
    measured_stats: Optional[Dict[str, Any]] = None

    if normalize_lufs is not None:
        pass1_filters = filters + [f"loudnorm=I={normalize_lufs}:TP=-1.0:LRA=11:print_format=json"]
        pass1_cmd = [
            ffmpeg_path,
            "-y",
            "-hide_banner",
            "-i",
            str(src),
            "-af",
            ",".join(pass1_filters),
            "-f",
            "null",
            "-",
        ]
        pass1_proc = subprocess.run(
            pass1_cmd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=300,
        )
        if pass1_proc.returncode != 0:
            raise RuntimeError(f"FFmpeg loudnorm pass 1 failed: {pass1_proc.stderr}")

        stats = _extract_loudnorm_stats(pass1_proc.stderr)
        if stats and str(stats.get("input_i", "-inf")).lower() != "-inf":
            measured_stats = stats
            filters.append(
                "loudnorm="
                f"I={normalize_lufs}:TP=-1.0:LRA=11:"
                f"measured_I={stats['input_i']}:"
                f"measured_TP={stats['input_tp']}:"
                f"measured_LRA={stats['input_lra']}:"
                f"measured_thresh={stats['input_thresh']}:"
                f"offset={stats['target_offset']}:"
                "linear=true:print_format=summary"
            )
            loudnorm_applied = True
        else:
            # Fallback to single-pass if track is silent or stats could not be parsed
            filters.append(f"loudnorm=I={normalize_lufs}:TP=-1.0:LRA=11")
            loudnorm_applied = True

    codec_args: List[str]
    if fmt == "wav":
        codec_args = ["-c:a", "pcm_s24le"]
    elif fmt == "flac":
        codec_args = ["-c:a", "flac", "-compression_level", "8"]
    else:  # mp3
        codec_args = ["-c:a", "libmp3lame", "-b:a", "320k", "-id3v2_version", "3"]

    cmd: List[str] = [
        ffmpeg_path,
        "-y",
        "-hide_banner",
        "-i",
        str(src),
        "-map",
        "0:a:0",
        "-map_metadata",
        "0",
    ]
    if filters:
        cmd.extend(["-af", ",".join(filters)])
    cmd.extend(["-ar", str(int(sample_rate))])
    cmd.extend(codec_args)
    cmd.append(str(out_path))

    proc = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=300,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg conversion failed for '{src.name}': {proc.stderr}")

    return {
        "input_path": str(src.resolve()),
        "output_path": str(out_path.resolve()),
        "format": fmt,
        "sample_rate": int(sample_rate),
        "trim_silence": trim_silence,
        "normalize_lufs": normalize_lufs if loudnorm_applied else None,
        "measured_input_lufs": measured_stats.get("input_i") if measured_stats else None,
        "status": "success",
    }


def update_metadata(file_path: str | Path, tags_dict: Dict[str, Any]) -> Dict[str, str]:
    """Write Title, Artist, Album, Genre, BPM, and Key metadata into WAV, MP3, FLAC, or AIFF."""
    path = Path(file_path)
    if not path.is_file():
        raise FileNotFoundError(f"Audio file not found: {path}")

    ext = path.suffix.lower()

    if ext == ".flac":
        audio = FLAC(str(path))
        if audio.tags is None:
            audio.add_tags()
        vorbis_map = {
            "title": "title",
            "artist": "artist",
            "album": "album",
            "genre": "genre",
            "bpm": "bpm",
            "key": "initialkey",
            "initialkey": "initialkey",
        }
        for src_key, vorbis_key in vorbis_map.items():
            val = tags_dict.get(src_key)
            if val is not None and str(val).strip() != "":
                audio.tags[vorbis_key] = [str(val).strip()]
        audio.save()
    else:
        if ext == ".mp3":
            audio = MP3(str(path))
        elif ext == ".wav":
            audio = WAVE(str(path))
        elif ext in {".aiff", ".aif"}:
            audio = AIFF(str(path))
        else:
            raise ValueError(f"Unsupported file format for metadata update: {ext}")

        if audio.tags is None:
            audio.add_tags()

        frame_builders = {
            "title": ("TIT2", TIT2),
            "artist": ("TPE1", TPE1),
            "album": ("TALB", TALB),
            "genre": ("TCON", TCON),
            "bpm": ("TBPM", TBPM),
            "key": ("TKEY", TKEY),
            "initialkey": ("TKEY", TKEY),
        }

        for src_key, (frame_id, frame_cls) in frame_builders.items():
            val = tags_dict.get(src_key)
            if val is not None and str(val).strip() != "":
                audio.tags.delall(frame_id)
                audio.tags.add(frame_cls(encoding=3, text=str(val).strip()))

        audio.save()

    return read_metadata(path)


def _sanitize_filename(name: str) -> str:
    """Strip Windows/POSIX forbidden filename characters and collapse extra whitespace."""
    sanitized = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name)
    sanitized = re.sub(r"\s+", " ", sanitized).strip(" .")
    return sanitized or "untitled_track"


def rename_track(
    file_path: str | Path,
    template: str,
    override_values: Optional[Dict[str, Any]] = None,
) -> str:
    """
    Rename an audio track using placeholders: {bpm}, {camelot}, {key}, {artist}, {title}.
    Returns the new absolute file path as a string.
    """
    path = Path(file_path)
    if not path.is_file():
        raise FileNotFoundError(f"Audio file not found: {path}")

    tags = read_metadata(path)
    overrides = override_values or {}

    title = str(overrides.get("title") or tags.get("title") or path.stem).strip()
    artist = str(overrides.get("artist") or tags.get("artist") or "Unknown Artist").strip()
    raw_bpm = overrides.get("bpm") or tags.get("bpm") or ""
    raw_key = str(overrides.get("key") or overrides.get("initialkey") or tags.get("initialkey") or "").strip()
    raw_camelot = str(overrides.get("camelot") or "").strip()

    needs_dsp_bpm = "{bpm}" in template and not str(raw_bpm).strip()
    needs_dsp_key = ("{key}" in template or "{camelot}" in template) and not raw_key

    if needs_dsp_bpm or needs_dsp_key:
        audio, sr = _load_audio_float64(path)
        y_mono = np.mean(audio, axis=1)
        det_bpm, det_key, det_camelot, _ = _detect_bpm_and_key(y_mono, sr)
        if needs_dsp_bpm and det_bpm > 0:
            raw_bpm = str(int(round(det_bpm)))
        if needs_dsp_key and det_key != "Unknown":
            raw_key = det_key
            if not raw_camelot:
                raw_camelot = det_camelot

    if not raw_camelot and raw_key:
        raw_camelot = _normalize_key_to_camelot(raw_key) or raw_key

    bpm_str = str(raw_bpm).strip() or "0"
    try:
        bpm_num = float(bpm_str)
        bpm_formatted = str(int(round(bpm_num))) if bpm_num.is_integer() else f"{bpm_num:.1f}"
    except ValueError:
        bpm_formatted = bpm_str

    replacements = {
        "{bpm}": bpm_formatted,
        "{camelot}": raw_camelot or "Unknown",
        "{key}": raw_key or "Unknown",
        "{artist}": artist,
        "{title}": title,
    }

    rendered = template
    for placeholder, value in replacements.items():
        rendered = rendered.replace(placeholder, str(value))

    safe_stem = _sanitize_filename(rendered)
    target_path = path.with_name(f"{safe_stem}{path.suffix.lower()}")

    if target_path.resolve() == path.resolve():
        return str(path.resolve())

    # Prevent accidental overwrite if another file already uses the generated name
    counter = 1
    while target_path.exists():
        target_path = path.with_name(f"{safe_stem} ({counter}){path.suffix.lower()}")
        counter += 1

    os.replace(path, target_path)
    return str(target_path.resolve())
