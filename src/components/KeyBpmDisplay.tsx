import React, { useState, useRef } from 'react';
import { Disc3, Music2, Sparkles, Activity } from 'lucide-react';
import { getHarmonicKeys } from '../services/audioDsp';

interface KeyBpmDisplayProps {
  bpm: number;
  musicalKey: string;
  camelotKey: string;
  confidence: number;
  onBpmChange?: (newBpm: number) => void;
  onKeyChange?: (newKey: string, newCamelot: string) => void;
}

export const KeyBpmDisplay: React.FC<KeyBpmDisplayProps> = ({
  bpm,
  musicalKey,
  camelotKey,
  confidence,
  onBpmChange,
}) => {
  const [tapTimes, setTapTimes] = useState<number[]>([]);
  const tapTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const harmonics = getHarmonicKeys(camelotKey);

  // Tap tempo handler
  const handleTap = () => {
    const now = performance.now();
    if (tapTimeoutRef.current) clearTimeout(tapTimeoutRef.current);

    setTapTimes(prev => {
      const updated = [...prev, now].filter(t => now - t < 3000);
      if (updated.length >= 3) {
        let totalDiff = 0;
        for (let i = 1; i < updated.length; i++) {
          totalDiff += updated[i] - updated[i - 1];
        }
        const avgIntervalMs = totalDiff / (updated.length - 1);
        const calculatedBpm = Math.round((60000 / avgIntervalMs) * 10) / 10;
        if (onBpmChange && calculatedBpm >= 40 && calculatedBpm <= 220) {
          onBpmChange(calculatedBpm);
        }
      }
      return updated;
    });

    tapTimeoutRef.current = setTimeout(() => {
      setTapTimes([]);
    }, 2500);
  };

  return (
    <div className="bg-[#12151c] border border-[#232938] rounded-xl p-5 flex flex-col gap-4">
      <div className="flex items-center justify-between border-b border-[#232938] pb-3">
        <div className="flex items-center gap-2">
          <Music2 className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-white">Harmonic Key & Tempo Engine</h3>
        </div>
        <span className="text-[11px] font-mono text-neutral-400">
          Confidence: {Math.round(confidence * 100)}%
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Musical Key & Camelot */}
        <div className="bg-[#0a0c10] border border-[#232938] rounded-lg p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase text-neutral-400">Harmonic Wheel</span>
            <span className="text-[11px] font-mono text-amber-400/90 flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Camelot Mixed
            </span>
          </div>

          <div className="flex items-baseline gap-3">
            {/* Camelot Badge */}
            <div className="bg-amber-500 text-neutral-950 font-mono font-bold text-2xl px-3 py-1 rounded-md shadow-[0_0_12px_rgba(245,158,11,0.35)]">
              {camelotKey || '—'}
            </div>
            {/* Standard Key Name */}
            <div>
              <div className="text-xl font-bold text-white tracking-tight">
                {musicalKey || 'Analyzing...'}
              </div>
              <div className="text-[11px] font-mono text-neutral-400">
                Krumhansl-Schmuckler Profile
              </div>
            </div>
          </div>

          {/* Compatible Harmonic Transitions */}
          {camelotKey && camelotKey !== 'Unknown' && (
            <div className="border-t border-[#181c26] pt-2.5 mt-1">
              <div className="text-[10px] font-mono text-neutral-500 uppercase mb-2">
                DJ Harmonic Compatibility:
              </div>
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="bg-[#181c26] p-1.5 rounded border border-[#232938]">
                  <div className="text-[10px] text-neutral-400">Energy +1</div>
                  <div className="font-mono text-xs font-bold text-emerald-400">{harmonics.energyUp}</div>
                </div>
                <div className="bg-[#181c26] p-1.5 rounded border border-[#232938]">
                  <div className="text-[10px] text-neutral-400">Energy -1</div>
                  <div className="font-mono text-xs font-bold text-blue-400">{harmonics.energyDown}</div>
                </div>
                <div className="bg-[#181c26] p-1.5 rounded border border-[#232938]">
                  <div className="text-[10px] text-neutral-400">Relative</div>
                  <div className="font-mono text-xs font-bold text-amber-300">{harmonics.relativeMode}</div>
                </div>
                <div className="bg-[#181c26] p-1.5 rounded border border-[#232938]">
                  <div className="text-[10px] text-neutral-400">Boost</div>
                  <div className="font-mono text-xs font-bold text-purple-400">{harmonics.energyBoost}</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* BPM & Rhythm Counter */}
        <div className="bg-[#0a0c10] border border-[#232938] rounded-lg p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase text-neutral-400">Tempo / BPM</span>
            <div className="flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
              <span className="text-[11px] font-mono text-neutral-300">Beat Track</span>
            </div>
          </div>

          <div className="flex items-baseline gap-3">
            <span className="text-4xl font-mono font-bold text-white tabular-nums">
              {bpm > 0 ? bpm.toFixed(1) : '—'}
            </span>
            <span className="text-xs font-mono text-neutral-400">BPM</span>

            {/* Quick Half / Double time */}
            <div className="ml-auto flex items-center gap-1 bg-[#181c26] border border-[#232938] p-0.5 rounded-lg">
              <button
                onClick={() => onBpmChange && onBpmChange(Math.round((bpm / 2) * 10) / 10)}
                disabled={bpm <= 0}
                className="px-2 py-1 text-xs font-mono text-neutral-400 hover:text-white rounded hover:bg-[#232938] disabled:opacity-30"
                title="Halve BPM (/2)"
              >
                / 2
              </button>
              <button
                onClick={() => onBpmChange && onBpmChange(Math.round((bpm * 2) * 10) / 10)}
                disabled={bpm <= 0}
                className="px-2 py-1 text-xs font-mono text-neutral-400 hover:text-white rounded hover:bg-[#232938] disabled:opacity-30"
                title="Double BPM (x2)"
              >
                x 2
              </button>
            </div>
          </div>

          {/* Interactive Tap-Tempo Button */}
          <div className="border-t border-[#181c26] pt-2.5 mt-1 flex items-center gap-3">
            <button
              onClick={handleTap}
              className="flex-1 py-2 px-3 rounded-lg bg-[#181c26] hover:bg-[#232938] border border-[#232938] text-xs font-mono font-medium text-amber-300 flex items-center justify-center gap-2 active:scale-95 transition-all"
            >
              <Disc3 className="w-3.5 h-3.5" />
              Tap Tempo {tapTimes.length > 0 ? `(${tapTimes.length})` : ''}
            </button>
            <span className="text-[11px] font-mono text-neutral-500">
              {tapTimes.length >= 3 ? 'BPM calculated' : 'Tap 3+ times to set tempo'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
