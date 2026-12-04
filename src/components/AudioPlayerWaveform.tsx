import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Play, Pause, RotateCcw, Volume2, VolumeX, ZoomIn, ZoomOut, Repeat, UploadCloud } from 'lucide-react';
import { getAudioContext, createLiveEqFilterChain, LiveEqFilterChain } from '../services/audioDsp';
import { MasterEqSettings } from '../types/audio';

interface AudioPlayerWaveformProps {
  audioBuffer?: AudioBuffer;
  audioUrl?: string;
  fileName: string;
  bpm?: number;
  duration: number;
  onUploadClick?: () => void;
  masterEq?: MasterEqSettings;
  onAnalyserCreated?: (analyser: AnalyserNode | null) => void;
  onPlaybackStateChange?: (isPlaying: boolean) => void;
}

export const AudioPlayerWaveform: React.FC<AudioPlayerWaveformProps> = ({
  audioBuffer,
  fileName,
  bpm,
  duration,
  onUploadClick,
  masterEq,
  onAnalyserCreated,
  onPlaybackStateChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spectrumRef = useRef<HTMLCanvasElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [isLooping, setIsLooping] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1.0);

  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const eqChainRef = useRef<LiveEqFilterChain | null>(null);
  const startTimeRef = useRef<number>(0);
  const pauseOffsetRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);

  // Sync isPlaying with parent callback
  useEffect(() => {
    onPlaybackStateChange?.(isPlaying);
  }, [isPlaying, onPlaybackStateChange]);

  // Dynamically update EQ parameters while playing
  useEffect(() => {
    if (eqChainRef.current && masterEq) {
      eqChainRef.current.updateSettings(masterEq);
    }
  }, [masterEq]);

  // Clean teardown helper
  const teardownAudioGraph = useCallback(() => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
      } catch {}
      sourceNodeRef.current = null;
    }
    if (eqChainRef.current) {
      eqChainRef.current.destroy();
      eqChainRef.current = null;
    }
    analyserRef.current = null;
    onAnalyserCreated?.(null);
  }, [onAnalyserCreated]);

  // Stop playback when buffer changes
  useEffect(() => {
    teardownAudioGraph();
    setIsPlaying(false);
    setCurrentTime(0);
    pauseOffsetRef.current = 0;
  }, [audioBuffer, teardownAudioGraph]);

  // Draw main static/scrolling waveform
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    if (!audioBuffer) {
      // Draw professional standby DAW timeline grid
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      for (let x = 0; x < width; x += 60) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.2)';
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();
      return;
    }

    const channelData = audioBuffer.getChannelData(0);
    const totalSamples = channelData.length;
    const samplesPerPixel = Math.max(1, Math.floor(totalSamples / (width * zoomLevel)));

    // Grid lines for beats if BPM available
    if (bpm && bpm > 0) {
      const beatInterval = 60 / bpm;
      const totalBeats = Math.floor(duration / beatInterval);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      for (let b = 0; b <= totalBeats; b++) {
        const beatX = ((b * beatInterval) / duration) * width;
        ctx.beginPath();
        ctx.moveTo(beatX, 0);
        ctx.lineTo(beatX, height);
        ctx.stroke();
      }
    }

    // Center guideline
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    // Waveform gradient
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#f59e0b');
    grad.addColorStop(0.5, '#fbbf24');
    grad.addColorStop(1, '#d97706');

    ctx.fillStyle = grad;

    for (let x = 0; x < width; x++) {
      const start = Math.floor(x * samplesPerPixel);
      const end = Math.min(totalSamples, start + samplesPerPixel);
      let min = 1.0;
      let max = -1.0;

      for (let s = start; s < end; s += Math.max(1, Math.floor(samplesPerPixel / 30))) {
        const val = channelData[s] || 0;
        if (val < min) min = val;
        if (val > max) max = val;
      }

      if (max < min) {
        min = 0;
        max = 0;
      }

      const yTop = ((1 - max) / 2) * height;
      const yBottom = ((1 - min) / 2) * height;
      const barHeight = Math.max(2, yBottom - yTop);

      ctx.fillRect(x, yTop, 1.2, barHeight);
    }
  }, [audioBuffer, duration, zoomLevel, bpm]);

  // Real-time animation loop for playhead & spectrum analyzer
  const updatePlaybackView = useCallback(() => {
    if (!isPlaying || !audioBuffer) return;

    const audioCtx = getAudioContext();
    const elapsed = (audioCtx.currentTime - startTimeRef.current) * playbackRate + pauseOffsetRef.current;
    
    if (elapsed >= duration) {
      if (isLooping) {
        startTimeRef.current = audioCtx.currentTime;
        pauseOffsetRef.current = 0;
        setCurrentTime(0);
      } else {
        setIsPlaying(false);
        setCurrentTime(duration);
        pauseOffsetRef.current = 0;
        return;
      }
    } else {
      setCurrentTime(elapsed);
    }

    // Draw real-time FFT spectrum
    if (analyserRef.current && spectrumRef.current) {
      const specCanvas = spectrumRef.current;
      const sCtx = specCanvas.getContext('2d');
      if (sCtx) {
        const binCount = analyserRef.current.frequencyBinCount;
        const freqData = new Uint8Array(binCount);
        analyserRef.current.getByteFrequencyData(freqData);

        sCtx.clearRect(0, 0, specCanvas.width, specCanvas.height);
        const barWidth = (specCanvas.width / 48) - 1.5;

        for (let i = 0; i < 48; i++) {
          const freqIndex = Math.floor(Math.pow(i / 48, 1.8) * (binCount / 3));
          const val = freqData[freqIndex] || 0;
          const barHeight = (val / 255) * specCanvas.height;

          // Color zone based on frequency (Sub/Bass = Amber, Mid = Orange, High = Cyan)
          if (i < 12) {
            sCtx.fillStyle = '#f59e0b'; // Lows
          } else if (i < 32) {
            sCtx.fillStyle = '#fb923c'; // Mids
          } else {
            sCtx.fillStyle = '#38bdf8'; // Highs
          }

          sCtx.fillRect(
            i * (barWidth + 1.5),
            specCanvas.height - barHeight,
            barWidth,
            barHeight
          );
        }
      }
    }

    animFrameRef.current = requestAnimationFrame(updatePlaybackView);
  }, [isPlaying, audioBuffer, duration, isLooping, playbackRate]);

  useEffect(() => {
    if (isPlaying) {
      animFrameRef.current = requestAnimationFrame(updatePlaybackView);
    } else if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
    }
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [isPlaying, updatePlaybackView]);

  // Helper to start or resume playback routing through live EQ filter chain
  const startPlaybackGraph = (offset: number) => {
    if (!audioBuffer) return;
    const audioCtx = getAudioContext();

    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
      } catch {}
      sourceNodeRef.current = null;
    }
    if (eqChainRef.current) {
      eqChainRef.current.destroy();
      eqChainRef.current = null;
    }

    const source = audioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = playbackRate;
    source.loop = isLooping;

    // Build hardware-modeled EQ filter chain
    const eqChain = masterEq ? createLiveEqFilterChain(audioCtx, masterEq) : null;
    eqChainRef.current = eqChain;

    const gain = audioCtx.createGain();
    gain.gain.value = isMuted ? 0 : volume;

    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.8;

    if (eqChain) {
      source.connect(eqChain.inputNode);
      eqChain.outputNode.connect(gain);
    } else {
      source.connect(gain);
    }

    gain.connect(analyser);
    analyser.connect(audioCtx.destination);

    sourceNodeRef.current = source;
    gainNodeRef.current = gain;
    analyserRef.current = analyser;
    onAnalyserCreated?.(analyser);

    const safeOffset = Math.max(0, Math.min(duration, offset));
    startTimeRef.current = audioCtx.currentTime;
    source.start(0, safeOffset >= duration ? 0 : safeOffset);
    setIsPlaying(true);
  };

  // Transport toggle
  const togglePlay = () => {
    if (!audioBuffer) return;

    if (isPlaying) {
      teardownAudioGraph();
      pauseOffsetRef.current = currentTime;
      setIsPlaying(false);
    } else {
      const startOffset = pauseOffsetRef.current >= duration ? 0 : pauseOffsetRef.current;
      startPlaybackGraph(startOffset);
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!audioBuffer || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const seekFrac = Math.max(0, Math.min(1, clickX / rect.width));
    const seekTime = seekFrac * duration;

    pauseOffsetRef.current = seekTime;
    setCurrentTime(seekTime);

    if (isPlaying) {
      startPlaybackGraph(seekTime);
    }
  };

  const handleRestart = () => {
    pauseOffsetRef.current = 0;
    setCurrentTime(0);
    if (isPlaying) {
      startPlaybackGraph(0);
    }
  };

  const handleVolumeChange = (newVol: number) => {
    setVolume(newVol);
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = isMuted ? 0 : newVol;
    }
  };

  const toggleMute = () => {
    const nextMute = !isMuted;
    setIsMuted(nextMute);
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = nextMute ? 0 : volume;
    }
  };

  const formatTime = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const s = (sec % 60).toFixed(1);
    return `${mins.toString().padStart(2, '0')}:${parseFloat(s) < 10 ? '0' : ''}${s}`;
  };

  const playheadPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div className="bg-[#12151c] border border-[#232938] rounded-xl p-5 flex flex-col gap-4">
      {/* Track Header & Status */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-3">
        <div className="min-w-0">
          <div className="text-xs font-mono text-amber-400 tracking-wider uppercase mb-1">
            DAW Transport & Waveform
          </div>
          <div className="text-base font-semibold text-white truncate max-w-md" title={fileName}>
            {fileName || 'No track loaded'}
          </div>
        </div>

        {/* Real-time Spectrum Mini Display & Original / Mastered A/B Toggle */}
        <div className="flex items-center gap-4">
          {/* Original vs Mastered A/B Switch */}
          {masterEq && (
            <div className="flex items-center bg-[#0a0c10] border border-[#232938] rounded-lg p-1">
              <button
                onClick={() => {
                  // Temporarily bypass EQ for A/B comparison
                  masterEq.bypass = false;
                }}
                className={`px-2.5 py-1 text-xs font-mono font-bold rounded transition-all ${
                  !masterEq.bypass
                    ? 'bg-amber-500 text-neutral-950 shadow-[0_0_10px_rgba(245,158,11,0.4)]'
                    : 'text-neutral-400 hover:text-white'
                }`}
                title="Listen to Mastered Audio (EQ & Processing Enabled)"
              >
                MASTERED
              </button>
              <button
                onClick={() => {
                  masterEq.bypass = true;
                }}
                className={`px-2.5 py-1 text-xs font-mono font-bold rounded transition-all ${
                  masterEq.bypass
                    ? 'bg-red-500 text-white shadow-[0_0_10px_rgba(239,68,68,0.4)]'
                    : 'text-neutral-400 hover:text-white'
                }`}
                title="Listen to Original Raw Unprocessed Audio (Bypass EQ)"
              >
                ORIGINAL
              </button>
            </div>
          )}

          <div className="flex items-center gap-3">
            <div className="flex flex-col items-end">
              <span className="text-[10px] uppercase font-mono text-neutral-400">FFT Spectrum</span>
              <span className="text-xs font-mono text-neutral-300">20Hz - 20kHz</span>
            </div>
            <div className="bg-[#0a0c10] border border-[#232938] p-1.5 rounded-lg">
              <canvas ref={spectrumRef} width={120} height={28} className="block w-[120px] h-[28px]" />
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Waveform Container */}
      <div
        className="relative bg-[#0a0c10] border border-[#232938] rounded-lg h-32 overflow-hidden cursor-pointer select-none group"
        onClick={(e) => {
          if (!audioBuffer) {
            onUploadClick?.();
          } else {
            handleSeek(e);
          }
        }}
      >
        <canvas ref={canvasRef} width={960} height={128} className="w-full h-full block" />

        {/* Empty Standby Overlay */}
        {!audioBuffer && (
          <div
            onClick={onUploadClick}
            className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-[#0a0c10]/70 hover:bg-[#0a0c10]/50 transition-colors"
          >
            <div className="w-9 h-9 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 group-hover:scale-110 transition-transform">
              <UploadCloud className="w-4 h-4" />
            </div>
            <div className="text-xs font-semibold text-white">Click or Drop Audio Track to Load Waveform</div>
            <div className="text-[10px] font-mono text-neutral-400">Supports WAV, MP3, FLAC, AIFF (up to 32-bit float / 192kHz)</div>
          </div>
        )}

        {/* Playhead line */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-amber-400 pointer-events-none transition-all duration-75 shadow-[0_0_8px_rgba(245,158,11,0.8)]"
          style={{ left: `${playheadPercent}%` }}
        >
          <div className="absolute -top-1 -translate-x-1/2 w-2.5 h-2.5 bg-amber-400 rotate-45" />
        </div>

        {/* Time code pill overlay */}
        <div className="absolute top-2 left-3 bg-[#12151c]/90 border border-[#232938] px-2 py-1 rounded text-xs font-mono text-amber-300">
          {formatTime(currentTime)} / {formatTime(duration)}
        </div>

        {/* Zoom indicator */}
        {zoomLevel > 1 && (
          <div className="absolute top-2 right-3 bg-[#12151c]/90 border border-[#232938] px-2 py-0.5 rounded text-[11px] font-mono text-neutral-400">
            {zoomLevel}x Zoom
          </div>
        )}
      </div>

      {/* Transport Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
        {/* Play / Pause / Restart / Loop */}
        <div className="flex items-center gap-2">
          <button
            onClick={togglePlay}
            disabled={!audioBuffer}
            className={`flex items-center justify-center w-11 h-11 rounded-lg font-medium transition-all ${
              isPlaying
                ? 'bg-amber-500 text-neutral-950 shadow-[0_0_15px_rgba(245,158,11,0.5)]'
                : 'bg-amber-500/20 text-amber-400 hover:bg-amber-500 hover:text-neutral-950 border border-amber-500/40'
            } disabled:opacity-30 disabled:pointer-events-none`}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          >
            {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
          </button>

          <button
            onClick={handleRestart}
            disabled={!audioBuffer}
            className="p-2.5 rounded-lg bg-[#181c26] text-neutral-300 hover:text-white hover:bg-[#232938] border border-[#232938] transition-colors disabled:opacity-30"
            title="Return to start"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            onClick={() => setIsLooping(!isLooping)}
            className={`p-2.5 rounded-lg border transition-colors ${
              isLooping
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-400'
                : 'bg-[#181c26] border-[#232938] text-neutral-400 hover:text-white'
            }`}
            title="Toggle Seamless Loop"
          >
            <Repeat className="w-4 h-4" />
          </button>

          {/* Playback speed toggle */}
          <div className="flex items-center bg-[#181c26] border border-[#232938] rounded-lg p-0.5 ml-2">
            {[0.75, 1.0, 1.25].map(rate => (
              <button
                key={rate}
                onClick={() => setPlaybackRate(rate)}
                className={`px-2 py-1 text-xs font-mono rounded transition-colors ${
                  playbackRate === rate ? 'bg-amber-500 text-neutral-950 font-semibold' : 'text-neutral-400 hover:text-white'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>

        {/* Zoom & Volume */}
        <div className="flex items-center gap-4">
          {/* Zoom buttons */}
          <div className="flex items-center gap-1 bg-[#181c26] border border-[#232938] rounded-lg p-1">
            <button
              onClick={() => setZoomLevel(Math.max(1, zoomLevel - 0.5))}
              disabled={zoomLevel <= 1}
              className="p-1 text-neutral-400 hover:text-white disabled:opacity-30"
              title="Zoom out waveform"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono text-neutral-300 px-1">{zoomLevel}x</span>
            <button
              onClick={() => setZoomLevel(Math.min(4, zoomLevel + 0.5))}
              disabled={zoomLevel >= 4}
              className="p-1 text-neutral-400 hover:text-white disabled:opacity-30"
              title="Zoom in waveform"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Volume Slider */}
          <div className="flex items-center gap-2">
            <button
              onClick={toggleMute}
              className="text-neutral-400 hover:text-white transition-colors"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={isMuted ? 0 : volume}
              onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
              className="w-20 h-1.5 bg-[#0a0c10] rounded-lg cursor-pointer"
            />
            <span className="text-xs font-mono text-neutral-400 w-8 text-right tabular-nums">
              {Math.round((isMuted ? 0 : volume) * 100)}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
