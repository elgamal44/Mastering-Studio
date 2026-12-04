import React, { useState } from 'react';
import { TargetPreset } from '../types/audio';
import { AlertCircle, CheckCircle2, Sliders } from 'lucide-react';

interface LoudnessMeterProps {
  integratedLufs: number;
  truePeakDbtp: number;
}

const PRESETS: TargetPreset[] = [
  { name: 'Spotify / YouTube', targetLufs: -14.0, targetTruePeak: -1.0, description: 'Standard streaming target with -1.0 dBTP limiter' },
  { name: 'Apple Music', targetLufs: -16.0, targetTruePeak: -1.0, description: 'Apple Digital Masters optimal dynamic range' },
  { name: 'Club / DJ Master', targetLufs: -9.0, targetTruePeak: -0.1, description: 'High density peak-time club & festival playback' },
  { name: 'Broadcast EBU R128', targetLufs: -23.0, targetTruePeak: -1.0, description: 'European television & radio transmission standard' },
  { name: 'CD / Digital Promo', targetLufs: -11.0, targetTruePeak: -0.3, description: 'Commercial CD master with punchy loud transients' },
];

export const LoudnessMeter: React.FC<LoudnessMeterProps> = ({
  integratedLufs,
  truePeakDbtp,
}) => {
  const [selectedPreset, setSelectedPreset] = useState<TargetPreset>(PRESETS[0]);

  // Delta calculations
  const lufsDelta = integratedLufs > -70 ? Math.round((integratedLufs - selectedPreset.targetLufs) * 10) / 10 : 0;
  const isLufsCompliant = Math.abs(lufsDelta) <= 1.0;
  const isPeakCompliant = truePeakDbtp <= selectedPreset.targetTruePeak;

  // Percentage for LUFS meter bar (-36 LUFS to 0 LUFS)
  const lufsMin = -36;
  const lufsMax = 0;
  const lufsClamped = Math.max(lufsMin, Math.min(lufsMax, integratedLufs));
  const lufsPercent = ((lufsClamped - lufsMin) / (lufsMax - lufsMin)) * 100;
  const targetLufsPercent = ((selectedPreset.targetLufs - lufsMin) / (lufsMax - lufsMin)) * 100;

  // Percentage for True Peak meter (-30 dBTP to +3 dBTP)
  const peakMin = -30;
  const peakMax = 3;
  const peakClamped = Math.max(peakMin, Math.min(peakMax, truePeakDbtp));
  const peakPercent = ((peakClamped - peakMin) / (peakMax - peakMin)) * 100;
  const targetPeakPercent = ((selectedPreset.targetTruePeak - peakMin) / (peakMax - peakMin)) * 100;

  return (
    <div className="bg-[#12151c] border border-[#232938] rounded-xl p-5 flex flex-col gap-5">
      {/* Header & Preset Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232938] pb-3">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-white">EBU R128 Loudness & True Peak</h3>
        </div>

        {/* Preset Selector */}
        <select
          value={selectedPreset.name}
          onChange={(e) => {
            const found = PRESETS.find(p => p.name === e.target.value);
            if (found) setSelectedPreset(found);
          }}
          className="bg-[#0a0c10] border border-[#232938] text-neutral-300 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-amber-500 font-mono"
        >
          {PRESETS.map(p => (
            <option key={p.name} value={p.name}>
              {p.name} ({p.targetLufs} LUFS)
            </option>
          ))}
        </select>
      </div>

      {/* Meter Gauges */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Integrated LUFS Meter */}
        <div className="bg-[#0a0c10] border border-[#232938] rounded-lg p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase text-neutral-400">Integrated Loudness</span>
            <span className="text-xs font-mono text-neutral-400">Target: {selectedPreset.targetLufs} LUFS</span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-mono font-bold text-white tabular-nums">
              {integratedLufs > -70 ? integratedLufs.toFixed(1) : '-inf'}
            </span>
            <span className="text-xs font-mono text-neutral-400">LUFS</span>

            {integratedLufs > -70 && (
              <span
                className={`ml-auto text-xs font-mono font-semibold px-2 py-0.5 rounded ${
                  isLufsCompliant
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : lufsDelta > 0
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                    : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                }`}
              >
                {lufsDelta > 0 ? `+${lufsDelta}` : lufsDelta} LU
              </span>
            )}
          </div>

          {/* Bar Scale */}
          <div className="relative w-full h-3 bg-neutral-900 rounded-sm overflow-hidden border border-[#232938]">
            {/* Target Marker */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-cyan-400 z-10 shadow-[0_0_6px_rgba(34,211,238,0.8)]"
              style={{ left: `${targetLufsPercent}%` }}
              title={`Target: ${selectedPreset.targetLufs} LUFS`}
            />

            {/* Level Fill */}
            <div
              className={`h-full transition-all duration-300 ${
                integratedLufs > selectedPreset.targetLufs + 2
                  ? 'bg-gradient-to-r from-emerald-500 via-amber-500 to-red-500'
                  : 'bg-gradient-to-r from-emerald-600 via-emerald-500 to-amber-500'
              }`}
              style={{ width: `${lufsPercent}%` }}
            />
          </div>

          {/* Scale labels */}
          <div className="flex justify-between text-[10px] font-mono text-neutral-500">
            <span>-36</span>
            <span>-24</span>
            <span>-16</span>
            <span>-14</span>
            <span>-9</span>
            <span>0 LUFS</span>
          </div>
        </div>

        {/* True Peak (dBTP) Meter */}
        <div className="bg-[#0a0c10] border border-[#232938] rounded-lg p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase text-neutral-400">4x Oversampled True Peak</span>
            <span className="text-xs font-mono text-neutral-400">Ceiling: {selectedPreset.targetTruePeak} dBTP</span>
          </div>

          <div className="flex items-baseline gap-2">
            <span
              className={`text-3xl font-mono font-bold tabular-nums ${
                truePeakDbtp > selectedPreset.targetTruePeak
                  ? 'text-red-400'
                  : 'text-white'
              }`}
            >
              {truePeakDbtp > -90 ? truePeakDbtp.toFixed(1) : '-inf'}
            </span>
            <span className="text-xs font-mono text-neutral-400">dBTP</span>

            {truePeakDbtp > -90 && (
              <span
                className={`ml-auto text-xs font-mono font-semibold px-2 py-0.5 rounded ${
                  isPeakCompliant
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : 'bg-red-500/20 text-red-400 border border-red-500/30'
                }`}
              >
                {isPeakCompliant ? 'Clean Headroom' : 'Inter-sample Clip'}
              </span>
            )}
          </div>

          {/* Bar Scale */}
          <div className="relative w-full h-3 bg-neutral-900 rounded-sm overflow-hidden border border-[#232938]">
            {/* Target Peak Marker */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-cyan-400 z-10 shadow-[0_0_6px_rgba(34,211,238,0.8)]"
              style={{ left: `${targetPeakPercent}%` }}
              title={`Ceiling: ${selectedPreset.targetTruePeak} dBTP`}
            />

            {/* Level Fill */}
            <div
              className={`h-full transition-all duration-300 ${
                truePeakDbtp > 0
                  ? 'bg-gradient-to-r from-emerald-500 via-amber-500 to-red-600'
                  : 'bg-gradient-to-r from-emerald-600 via-emerald-500 to-amber-500'
              }`}
              style={{ width: `${peakPercent}%` }}
            />
          </div>

          {/* Scale labels */}
          <div className="flex justify-between text-[10px] font-mono text-neutral-500">
            <span>-30</span>
            <span>-18</span>
            <span>-6</span>
            <span>-1</span>
            <span>0</span>
            <span>+3 dBTP</span>
          </div>
        </div>
      </div>

      {/* Target Feedback Advice */}
      <div className="bg-[#181c26] border border-[#232938] rounded-lg p-3 text-xs flex items-start gap-2.5">
        {isLufsCompliant && isPeakCompliant ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        ) : (
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        )}
        <div className="text-neutral-300 leading-relaxed">
          <span className="font-semibold text-white">{selectedPreset.name}: </span>
          {isLufsCompliant && isPeakCompliant ? (
            <span>Optimal volume and dynamic headroom match. Audio will stream without normalization penalties or clipping.</span>
          ) : lufsDelta > 1 ? (
            <span>
              Track is <strong className="text-amber-300">{lufsDelta} LU louder</strong> than target. Streaming platforms will apply automated downward gain scaling. Consider normalizing to {selectedPreset.targetLufs} LUFS in the batch processor.
            </span>
          ) : lufsDelta < -1 ? (
            <span>
              Track has <strong className="text-blue-300">{Math.abs(lufsDelta)} LU available headroom</strong>. You can safely increase limiter output gain by ~{Math.abs(lufsDelta)} dB.
            </span>
          ) : (
            <span>
              Peak exceeds ceiling ({truePeakDbtp} dBTP &gt; {selectedPreset.targetTruePeak} dBTP). Set mastering true-peak ceiling to -1.0 dBTP to avoid lossy transcoding distortion.
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
