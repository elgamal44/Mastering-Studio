export type PromptStatus = 'Idea' | 'In Progress' | 'Mastered' | 'Released';

export interface SunoPrompt {
  id?: number;
  title: string;
  genre: string;
  bpm: number | null;
  musical_key: string;
  instruments: string;
  style_prompt: string;
  lyrics_structure: string;
  status: PromptStatus;
  created_at?: string;
}

export interface AudioTags {
  title: string;
  artist: string;
  album: string;
  genre: string;
  bpm: string;
  initialkey: string;
}

export interface TrackAnalysis {
  id: string;
  file_path: string;
  file_name: string;
  file_format: string;
  file_size_mb: number;
  duration_sec: number;
  sample_rate: number;
  channels: number;
  bit_depth: number | null;
  bitrate_kbps?: number | null;
  bpm: number;
  musical_key: string;
  camelot_key: string;
  key_confidence: number;
  integrated_lufs: number;
  true_peak_dbtp: number;
  tags: AudioTags;
  audioBuffer?: AudioBuffer;
  audioUrl?: string;
  analyzed_at?: string;
}

export interface TargetPreset {
  name: string;
  targetLufs: number;
  targetTruePeak: number;
  description: string;
}

export interface BatchConvertOptions {
  targetFormat: 'wav' | 'flac' | 'mp3';
  sampleRate: 44100 | 48000 | 96000;
  normalizeLufs: number | null;
  trimSilence: boolean;
  outputDir?: string;
}

export interface BatchProcessItem {
  id: string;
  trackId: string;
  fileName: string;
  originalPath?: string;
  format: 'wav' | 'flac' | 'mp3';
  sampleRate: number;
  normalizeLufs: number | null;
  trimSilence: boolean;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  progress: number;
  outputUrl?: string;
  downloadName?: string;
  error?: string;
}

export interface BackendHealth {
  status: 'ok' | 'offline';
  service?: string;
  ffmpeg_installed: boolean;
  details?: {
    ffmpeg: boolean;
    ffprobe: boolean;
    ffmpeg_path: string | null;
    ffprobe_path: string | null;
  };
}

export interface EqBandConfig {
  id: number;
  name: string;
  type: BiquadFilterType;
  frequency: number;
  gain: number;
  q: number;
  enabled: boolean;
  color: string;
}

export interface MasterEqSettings {
  bands: EqBandConfig[];
  bypass: boolean;
  preampGain: number;
  outputGain: number;
  stereoWidth: number;
}

