import React, { useState } from 'react';
import { Music, Play, Pause, Sparkles, RefreshCw, AlertCircle, Download, Check, ArrowRight } from 'lucide-react';
import { TrackAnalysis } from '../types/audio';
import { analyzeAudioBuffer, getAudioContext } from '../services/audioDsp';

interface MusicGeneratorProps {
  onLoadIntoDaw?: (track: TrackAnalysis) => void;
}

export const MusicGenerator: React.FC<MusicGeneratorProps> = ({ onLoadIntoDaw }) => {
  const [prompt, setPrompt] = useState('126 BPM melodic techno track with driving rolling sub bass, punchy 909 kick, and hypnotic modular synth lead');
  const [modelType, setModelType] = useState<'clip' | 'pro'>('clip');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedAudioUrl, setGeneratedAudioUrl] = useState<string | null>(null);
  const [generatedLyrics, setGeneratedLyrics] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoadedIntoDaw, setIsLoadedIntoDaw] = useState(false);

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    setIsGenerating(true);
    setErrorMsg(null);
    setGeneratedAudioUrl(null);
    setGeneratedLyrics(null);
    setIsLoadedIntoDaw(false);

    try {
      const res = await fetch('/api/ai/generate-music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          modelType,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Music generation failed' }));
        throw new Error(err.error || 'Music generation request failed');
      }

      const data = await res.json();
      setGeneratedAudioUrl(data.audioDataUrl);
      setGeneratedLyrics(data.lyrics || null);

      const audio = new Audio(data.audioDataUrl);
      audio.onended = () => setIsPlaying(false);
      setAudioElement(audio);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to generate music with Lyria.');
    } finally {
      setIsGenerating(false);
    }
  };

  const togglePlayback = () => {
    if (!audioElement) return;
    if (isPlaying) {
      audioElement.pause();
      setIsPlaying(false);
    } else {
      audioElement.play();
      setIsPlaying(true);
    }
  };

  const loadTrackIntoDaw = async () => {
    if (!generatedAudioUrl || !onLoadIntoDaw) return;

    try {
      const response = await fetch(generatedAudioUrl);
      const arrayBuf = await response.arrayBuffer();
      const ctx = getAudioContext();
      const audioBuf = await ctx.decodeAudioData(arrayBuf);

      const track = analyzeAudioBuffer(
        audioBuf,
        `Lyria_${modelType === 'pro' ? 'Pro' : 'Clip'}_Generated_${Date.now()}.mp3`,
        `/generated/lyria_${Date.now()}.mp3`,
        'mp3',
        arrayBuf.byteLength / (1024 * 1024),
        generatedAudioUrl
      );

      onLoadIntoDaw(track);
      setIsLoadedIntoDaw(true);
    } catch (err) {
      console.error('Failed to decode generated audio into DAW:', err);
    }
  };

  return (
    <div className="bg-[#12151c] border border-[#232938] rounded-2xl p-6 flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Music className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white">Google Lyria 3: AI Music Generation</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                {modelType === 'clip' ? 'lyria-3-clip-preview (30s)' : 'lyria-3-pro-preview (Full)'}
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-0.5">
              Generate broadcast-quality audio tracks directly from text descriptions and immediately master them in the DAW
            </p>
          </div>
        </div>

        {/* Model Switcher */}
        <div className="flex items-center gap-1 bg-[#0a0c10] border border-[#232938] p-1 rounded-xl">
          <button
            onClick={() => setModelType('clip')}
            className={`px-3 py-1.5 text-xs font-mono rounded-lg transition-colors ${
              modelType === 'clip'
                ? 'bg-amber-500 text-neutral-950 font-bold'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            Lyria Clip (30s)
          </button>
          <button
            onClick={() => setModelType('pro')}
            className={`px-3 py-1.5 text-xs font-mono rounded-lg transition-colors ${
              modelType === 'pro'
                ? 'bg-amber-500 text-neutral-950 font-bold'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            Lyria Pro (Full)
          </button>
        </div>
      </div>

      {/* Input controls */}
      <div className="flex flex-col gap-2">
        <label className="text-xs font-mono uppercase text-neutral-400">Music Generation Prompt</label>
        <div className="flex flex-col sm:flex-row gap-2">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={2}
            placeholder="Describe genre, tempo, instruments, mood, rhythm, and arrangement..."
            className="flex-1 bg-[#0a0c10] border border-[#232938] text-xs font-mono text-white p-3 rounded-xl focus:outline-none focus:border-amber-500 resize-none"
          />
          <button
            onClick={handleGenerate}
            disabled={isGenerating || !prompt.trim()}
            className="px-6 py-3 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs rounded-xl transition-all shadow-[0_0_15px_rgba(245,158,11,0.3)] disabled:opacity-40 flex items-center justify-center gap-2 whitespace-nowrap self-stretch sm:self-auto"
          >
            {isGenerating ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" /> Synthesizing with Lyria...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" /> Generate Audio Track
              </>
            )}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-red-500/10 border border-red-500/30 p-3 rounded-xl text-xs text-red-400 font-mono flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Generated Audio Card */}
      {generatedAudioUrl && (
        <div className="bg-[#0a0c10] border border-[#232938] rounded-xl p-4 flex flex-col gap-3 animate-fade-in">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-amber-400 font-semibold uppercase">Generated Track Ready</span>
            <span className="text-[11px] font-mono text-neutral-400">{modelType === 'pro' ? 'Lyria Pro' : 'Lyria 30s Clip'}</span>
          </div>

          <div className="flex items-center gap-3 bg-[#12151c] p-3 rounded-lg border border-[#232938]">
            <button
              onClick={togglePlayback}
              className="w-10 h-10 rounded-full bg-amber-500 text-neutral-950 flex items-center justify-center hover:bg-amber-400 transition-colors shadow-[0_0_10px_rgba(245,158,11,0.4)]"
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>

            <div className="flex-1 text-xs font-mono text-neutral-300 truncate">
              {prompt}
            </div>

            <a
              href={generatedAudioUrl}
              download={`Lyria_${Date.now()}.mp3`}
              className="p-2 bg-[#181c26] hover:bg-[#232938] text-neutral-300 rounded-lg border border-[#232938] transition-colors"
              title="Download MP3"
            >
              <Download className="w-4 h-4" />
            </a>

            {onLoadIntoDaw && (
              <button
                onClick={loadTrackIntoDaw}
                disabled={isLoadedIntoDaw}
                className="px-3 py-2 bg-emerald-500 hover:bg-emerald-400 text-neutral-950 font-semibold text-xs rounded-lg transition-all flex items-center gap-1.5 shadow-[0_0_10px_rgba(16,185,129,0.3)] disabled:opacity-50"
              >
                {isLoadedIntoDaw ? (
                  <>
                    <Check className="w-3.5 h-3.5" /> Loaded in Console
                  </>
                ) : (
                  <>
                    <ArrowRight className="w-3.5 h-3.5" /> Send to DAW Console
                  </>
                )}
              </button>
            )}
          </div>

          {generatedLyrics && (
            <div className="bg-[#12151c] p-3 rounded-lg border border-[#232938] text-xs font-mono text-neutral-300 whitespace-pre-wrap">
              <div className="text-[10px] text-neutral-500 uppercase mb-1 font-bold">Generated Lyrics & Structure</div>
              {generatedLyrics}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
