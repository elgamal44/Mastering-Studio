import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  SlidersHorizontal,
  Power,
  RotateCcw,
  Sparkles,
  Volume2,
  Maximize2,
  Minimize2,
  ChevronDown,
  Info,
} from 'lucide-react';
import { MasterEqSettings, EqBandConfig } from '../types/audio';
import {
  DEFAULT_MASTER_EQ,
  EQ_PRESETS,
  calculateMasterEqCurve,
  evaluateFilterResponse,
} from '../services/audioDsp';

interface ParametricMasterEQProps {
  settings: MasterEqSettings;
  onChange: (newSettings: MasterEqSettings) => void;
  analyserNode?: AnalyserNode | null;
  isPlaying?: boolean;
}

const MIN_FREQ = 20;
const MAX_FREQ = 20000;
const MIN_DB = -15;
const MAX_DB = 15;

// Convert frequency (Hz) to Canvas X coordinate (logarithmic scale)
function freqToX(freq: number, width: number): number {
  const minLog = Math.log10(MIN_FREQ);
  const maxLog = Math.log10(MAX_FREQ);
  const freqLog = Math.log10(Math.max(MIN_FREQ, Math.min(MAX_FREQ, freq)));
  return ((freqLog - minLog) / (maxLog - minLog)) * width;
}

// Convert Canvas X coordinate to frequency (Hz)
function xToFreq(x: number, width: number): number {
  const minLog = Math.log10(MIN_FREQ);
  const maxLog = Math.log10(MAX_FREQ);
  const frac = Math.max(0, Math.min(1, x / width));
  const freqLog = minLog + frac * (maxLog - minLog);
  return Math.round(Math.pow(10, freqLog) * 10) / 10;
}

// Convert Gain (dB) to Canvas Y coordinate (linear scale)
function dbToY(db: number, height: number): number {
  const clampedDb = Math.max(MIN_DB, Math.min(MAX_DB, db));
  return ((MAX_DB - clampedDb) / (MAX_DB - MIN_DB)) * height;
}

// Convert Canvas Y coordinate to Gain (dB)
function yToDb(y: number, height: number): number {
  const frac = Math.max(0, Math.min(1, y / height));
  const db = MAX_DB - frac * (MAX_DB - MIN_DB);
  return Math.round(db * 10) / 10;
}

export const ParametricMasterEQ: React.FC<ParametricMasterEQProps> = ({
  settings,
  onChange,
  analyserNode,
  isPlaying = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedBandId, setSelectedBandId] = useState<number>(2); // Default selected Band 2 (Bass)
  const [isDraggingNode, setIsDraggingNode] = useState<number | null>(null);
  const [hoveredBandId, setHoveredBandId] = useState<number | null>(null);
  const [soloBandId, setSoloBandId] = useState<number | null>(null);
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const animFrameRef = useRef<number | null>(null);

  // Precomputed evaluation frequencies for canvas curve (320 logarithmic points)
  const evalFreqs = useRef<Float32Array>(
    (() => {
      const points = 320;
      const arr = new Float32Array(points);
      const minLog = Math.log10(MIN_FREQ);
      const maxLog = Math.log10(MAX_FREQ);
      for (let i = 0; i < points; i++) {
        const frac = i / (points - 1);
        arr[i] = Math.pow(10, minLog + frac * (maxLog - minLog));
      }
      return arr;
    })()
  ).current;

  // Selected band config
  const selectedBand = settings.bands.find((b) => b.id === selectedBandId) || settings.bands[0];

  // Update single band property
  const handleUpdateBand = (bandId: number, updates: Partial<EqBandConfig>) => {
    const newBands = settings.bands.map((b) => {
      if (b.id !== bandId) return b;
      return { ...b, ...updates };
    });
    onChange({ ...settings, bands: newBands });
  };

  // Preset selector
  const handleApplyPreset = (presetId: string) => {
    const preset = EQ_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      onChange({
        ...preset.settings,
        bands: preset.settings.bands.map((b) => ({ ...b })),
      });
    }
  };

  // Reset to Flat
  const handleResetFlat = () => {
    handleApplyPreset('flat');
  };

  // Toggle Solo for a band
  const handleToggleSolo = (bandId: number) => {
    if (soloBandId === bandId) {
      // Unsolo: re-enable all
      setSoloBandId(null);
      const restored = settings.bands.map((b) => ({ ...b, enabled: true }));
      onChange({ ...settings, bands: restored });
    } else {
      // Solo this band: mute other bands
      setSoloBandId(bandId);
      const soloed = settings.bands.map((b) => ({ ...b, enabled: b.id === bandId }));
      onChange({ ...settings, bands: soloed });
    }
  };

  // Mouse drag handlers on canvas
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    // Check hit test for nodes
    const hitRadius = 14;
    for (const band of settings.bands) {
      const nodeX = freqToX(band.frequency, canvas.width);
      const nodeY = dbToY(band.gain, canvas.height);
      const dist = Math.hypot(mouseX - nodeX, mouseY - nodeY);
      if (dist <= hitRadius) {
        setIsDraggingNode(band.id);
        setSelectedBandId(band.id);
        return;
      }
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    if (isDraggingNode !== null) {
      // Update dragged node position
      const targetBand = settings.bands.find((b) => b.id === isDraggingNode);
      if (!targetBand) return;

      const newFreq = xToFreq(mouseX, canvas.width);
      // For highpass / lowpass, gain might be fixed at 0dB or adjustable
      const newGain =
        targetBand.type === 'highpass' || targetBand.type === 'lowpass'
          ? 0
          : yToDb(mouseY, canvas.height);

      handleUpdateBand(isDraggingNode, {
        frequency: Math.min(MAX_FREQ, Math.max(MIN_FREQ, newFreq)),
        gain: Math.min(MAX_DB, Math.max(MIN_DB, newGain)),
      });
    } else {
      // Check hover
      const hitRadius = 14;
      let found: number | null = null;
      for (const band of settings.bands) {
        const nodeX = freqToX(band.frequency, canvas.width);
        const nodeY = dbToY(band.gain, canvas.height);
        if (Math.hypot(mouseX - nodeX, mouseY - nodeY) <= hitRadius) {
          found = band.id;
          break;
        }
      }
      setHoveredBandId(found);
    }
  };

  const handleCanvasMouseUp = () => {
    setIsDraggingNode(null);
  };

  // Wheel adjusts Q of hovered/selected node
  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const targetId = hoveredBandId || selectedBandId;
    const band = settings.bands.find((b) => b.id === targetId);
    if (!band) return;

    // Delta determines increase / decrease Q
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    const newQ = Math.max(0.2, Math.min(10.0, Math.round((band.q + delta) * 100) / 100));
    handleUpdateBand(targetId, { q: newQ });
  };

  // Real-time canvas render loop
  const drawEq = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    // 1. Draw Grid lines
    // Background fill
    ctx.fillStyle = '#0a0d14';
    ctx.fillRect(0, 0, width, height);

    // Vertical Frequency Grid Lines
    const freqGrid = [
      { f: 20, label: '20' },
      { f: 50, label: '50' },
      { f: 100, label: '100' },
      { f: 200, label: '200' },
      { f: 500, label: '500' },
      { f: 1000, label: '1k' },
      { f: 2000, label: '2k' },
      { f: 5000, label: '5k' },
      { f: 10000, label: '10k' },
      { f: 20000, label: '20k' },
    ];

    ctx.lineWidth = 1;
    ctx.font = '9px monospace';
    ctx.textAlign = 'center';

    for (const grid of freqGrid) {
      const x = freqToX(grid.f, width);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.fillText(grid.label, x, height - 6);
    }

    // Horizontal dB Grid Lines
    const dbGrid = [12, 6, 0, -6, -12];
    ctx.textAlign = 'right';

    for (const db of dbGrid) {
      const y = dbToY(db, height);
      if (db === 0) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)'; // Highlight 0dB reference
        ctx.setLineDash([4, 4]);
      } else {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = db === 0 ? 'rgba(245, 158, 11, 0.7)' : 'rgba(255, 255, 255, 0.3)';
      ctx.fillText(`${db > 0 ? '+' : ''}${db}dB`, width - 6, y + 3);
    }

    // 2. Real-time Live Spectrum Analyzer Overlay (if audio playing)
    if (analyserNode && isPlaying) {
      const binCount = analyserNode.frequencyBinCount;
      const freqData = new Uint8Array(binCount);
      analyserNode.getByteFrequencyData(freqData);

      ctx.beginPath();
      ctx.moveTo(0, height);

      const numBinsToSample = 128;
      for (let i = 0; i < numBinsToSample; i++) {
        // Logarithmic mapping to FFT bin index
        const frac = i / (numBinsToSample - 1);
        const freq = MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, frac);
        const binIdx = Math.min(
          binCount - 1,
          Math.floor((freq / (44100 / 2)) * binCount)
        );
        const val = freqData[binIdx] || 0;
        const normalized = val / 255;
        const specX = freqToX(freq, width);
        const specY = height - normalized * height * 0.85;

        if (i === 0) {
          ctx.lineTo(specX, specY);
        } else {
          ctx.lineTo(specX, specY);
        }
      }
      ctx.lineTo(width, height);
      ctx.closePath();

      const specGrad = ctx.createLinearGradient(0, 0, 0, height);
      specGrad.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
      specGrad.addColorStop(1, 'rgba(14, 165, 233, 0.02)');
      ctx.fillStyle = specGrad;
      ctx.fill();
    }

    // 3. Draw Individual Band Subtle Preview Curves
    for (const band of settings.bands) {
      if (!band.enabled || settings.bypass) continue;
      const singleDb = evaluateFilterResponse(
        band.type,
        band.frequency,
        band.gain,
        band.q,
        evalFreqs,
        44100
      );

      ctx.beginPath();
      for (let i = 0; i < evalFreqs.length; i++) {
        const x = freqToX(evalFreqs[i], width);
        const y = dbToY(singleDb[i], height);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `${band.color}33`; // 20% opacity
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // 4. Draw Combined Master EQ Curve
    const combinedDb = calculateMasterEqCurve(settings, evalFreqs, 44100);

    // Area fill under combined curve
    ctx.beginPath();
    const zeroY = dbToY(0, height);
    ctx.moveTo(0, zeroY);

    for (let i = 0; i < evalFreqs.length; i++) {
      const x = freqToX(evalFreqs[i], width);
      const y = dbToY(combinedDb[i], height);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, zeroY);
    ctx.closePath();

    const curveFillGrad = ctx.createLinearGradient(0, 0, 0, height);
    if (settings.bypass) {
      curveFillGrad.addColorStop(0, 'rgba(115, 115, 115, 0.05)');
      curveFillGrad.addColorStop(1, 'rgba(115, 115, 115, 0.0)');
    } else {
      curveFillGrad.addColorStop(0, 'rgba(245, 158, 11, 0.25)');
      curveFillGrad.addColorStop(0.5, 'rgba(245, 158, 11, 0.08)');
      curveFillGrad.addColorStop(1, 'rgba(245, 158, 11, 0.0)');
    }
    ctx.fillStyle = curveFillGrad;
    ctx.fill();

    // Main Curve Stroke Line
    ctx.beginPath();
    for (let i = 0; i < evalFreqs.length; i++) {
      const x = freqToX(evalFreqs[i], width);
      const y = dbToY(combinedDb[i], height);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = settings.bypass ? '#525252' : '#f59e0b';
    ctx.lineWidth = settings.bypass ? 1.5 : 2.5;
    ctx.shadowColor = settings.bypass ? 'transparent' : 'rgba(245, 158, 11, 0.5)';
    ctx.shadowBlur = settings.bypass ? 0 : 8;
    ctx.stroke();
    ctx.shadowBlur = 0; // reset

    // 5. Draw Interactive Nodes for each Band
    for (const band of settings.bands) {
      const nodeX = freqToX(band.frequency, width);
      const nodeY = dbToY(band.gain, height);
      const isSelected = band.id === selectedBandId;
      const isHovered = band.id === hoveredBandId;

      // Vertical guide line for active/hovered node
      if (isSelected || isHovered) {
        ctx.strokeStyle = `${band.color}55`;
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(nodeX, 0);
        ctx.lineTo(nodeX, height);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Outer Halo Ring
      ctx.beginPath();
      ctx.arc(nodeX, nodeY, isSelected ? 13 : isHovered ? 11 : 9, 0, Math.PI * 2);
      ctx.fillStyle = band.enabled ? `${band.color}22` : 'rgba(255, 255, 255, 0.05)';
      ctx.fill();
      ctx.strokeStyle = band.enabled ? band.color : '#525252';
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      ctx.stroke();

      // Inner Core Circle
      ctx.beginPath();
      ctx.arc(nodeX, nodeY, isSelected ? 6 : 4, 0, Math.PI * 2);
      ctx.fillStyle = band.enabled ? (isSelected ? '#ffffff' : band.color) : '#333333';
      ctx.fill();

      // Band Number Label
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(band.id), nodeX, nodeY - 14);

      // Tooltip above node if selected or hovered
      if (isSelected || isHovered) {
        const freqText =
          band.frequency >= 1000
            ? `${(band.frequency / 1000).toFixed(2)}kHz`
            : `${Math.round(band.frequency)}Hz`;
        const gainText = `${band.gain > 0 ? '+' : ''}${band.gain.toFixed(1)}dB`;
        const tag = `${freqText} | ${gainText} | Q:${band.q.toFixed(2)}`;

        ctx.font = '9px monospace';
        const tagWidth = ctx.measureText(tag).width + 12;
        const tagX = Math.max(tagWidth / 2 + 4, Math.min(width - tagWidth / 2 - 4, nodeX));
        const tagY = Math.max(22, nodeY - 26);

        ctx.fillStyle = 'rgba(13, 16, 23, 0.92)';
        ctx.strokeStyle = band.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(tagX - tagWidth / 2, tagY - 12, tagWidth, 18, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.fillText(tag, tagX, tagY + 1);
      }
    }
  }, [settings, selectedBandId, hoveredBandId, analyserNode, isPlaying, evalFreqs]);

  // Request Animation Frame loop for drawing
  useEffect(() => {
    drawEq();
    if (isPlaying) {
      const renderLoop = () => {
        drawEq();
        animFrameRef.current = requestAnimationFrame(renderLoop);
      };
      animFrameRef.current = requestAnimationFrame(renderLoop);
    }
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [drawEq, isPlaying]);

  return (
    <div className="bg-[#12151c] border border-[#232938] rounded-2xl p-5 flex flex-col gap-5">
      {/* 1. EQ Rack Header & Master Status */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
            <SlidersHorizontal className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white tracking-tight">
                Parametric Master Equalizer
              </h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 uppercase">
                6-Band Linear Phase DSP
              </span>
            </div>
            <p className="text-xs text-neutral-400">
              Interactive frequency response curve, surgical Q, Mid/Side stereo width & studio mastering presets
            </p>
          </div>
        </div>

        {/* Global EQ Controls: Bypass / Presets / Reset */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Preset Selector */}
          <div className="relative">
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) handleApplyPreset(e.target.value);
              }}
              className="bg-[#181c26] border border-[#232938] hover:border-neutral-500 text-neutral-200 text-xs rounded-lg px-3 py-2 pr-8 font-medium cursor-pointer transition-colors appearance-none"
            >
              <option value="" disabled>
                Load Studio Preset...
              </option>
              {EQ_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name} ({preset.category})
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-neutral-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          {/* Reset Flat */}
          <button
            onClick={handleResetFlat}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-neutral-300 hover:text-white bg-[#181c26] hover:bg-[#232938] border border-[#232938] rounded-lg transition-colors"
            title="Reset all EQ bands to 0 dB Flat"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Flat Reset
          </button>

          {/* Master Bypass Toggle */}
          <button
            onClick={() => onChange({ ...settings, bypass: !settings.bypass })}
            className={`flex items-center gap-2 px-3.5 py-2 text-xs font-bold rounded-lg transition-all border ${
              settings.bypass
                ? 'bg-red-500/20 text-red-400 border-red-500/40 hover:bg-red-500/30'
                : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/30'
            }`}
            title="A/B Compare Master EQ Bypass"
          >
            <Power className="w-3.5 h-3.5" />
            {settings.bypass ? 'EQ BYPASSED' : 'EQ ACTIVE'}
          </button>

          {/* Expand/Collapse Toggle */}
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-2 text-neutral-400 hover:text-white bg-[#181c26] border border-[#232938] rounded-lg transition-colors"
            title={isExpanded ? 'Collapse Precision Rack' : 'Expand Precision Rack'}
          >
            {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* 2. Interactive Canvas Frequency Response Visualizer */}
      <div className="relative bg-[#0a0d14] border border-[#232938] rounded-xl overflow-hidden shadow-inner">
        <canvas
          ref={canvasRef}
          width={960}
          height={260}
          className="w-full h-[260px] block cursor-crosshair select-none"
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleCanvasMouseMove}
          onMouseUp={handleCanvasMouseUp}
          onMouseLeave={handleCanvasMouseUp}
          onWheel={handleCanvasWheel}
        />

        {/* Overlay Badges */}
        <div className="absolute top-3 left-4 flex items-center gap-2 pointer-events-none">
          <span className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider bg-[#12151c]/90 px-2 py-0.5 rounded border border-[#232938]">
            Interactive Canvas: Drag Nodes (Freq/Gain) · Scroll Wheel (Q Bandwidth)
          </span>
        </div>

        {/* Bypass Watermark */}
        {settings.bypass && (
          <div className="absolute inset-0 bg-[#0a0d14]/75 backdrop-blur-[1px] flex items-center justify-center pointer-events-none">
            <div className="px-4 py-2 rounded-xl bg-red-950/80 border border-red-500/50 text-red-400 font-mono text-sm font-bold tracking-widest uppercase">
              EQ Bypassed (Auditioning Clean Raw Audio)
            </div>
          </div>
        )}
      </div>

      {/* 3. Global Master Gain & Stereo Width Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-[#0e1118] border border-[#232938] p-4 rounded-xl">
        {/* Preamp Input Gain */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-neutral-400 uppercase">Preamp Gain (Input)</span>
            <span
              className={`font-bold ${
                settings.preampGain > 0
                  ? 'text-amber-400'
                  : settings.preampGain < 0
                  ? 'text-cyan-400'
                  : 'text-neutral-300'
              }`}
            >
              {settings.preampGain > 0 ? '+' : ''}
              {settings.preampGain.toFixed(1)} dB
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min="-12"
              max="12"
              step="0.1"
              value={settings.preampGain}
              onChange={(e) =>
                onChange({ ...settings, preampGain: parseFloat(e.target.value) })
              }
              className="w-full h-1.5 bg-[#181c26] rounded-lg appearance-none cursor-pointer accent-amber-500"
            />
            <button
              onClick={() => onChange({ ...settings, preampGain: 0 })}
              className="text-[10px] font-mono text-neutral-500 hover:text-white px-1.5 py-0.5 bg-[#181c26] rounded border border-[#232938]"
              title="Reset Preamp Gain to 0 dB"
            >
              0dB
            </button>
          </div>
        </div>

        {/* Master Output Gain */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-neutral-400 uppercase">Output Gain (Makeup)</span>
            <span
              className={`font-bold ${
                settings.outputGain > 0
                  ? 'text-amber-400'
                  : settings.outputGain < 0
                  ? 'text-cyan-400'
                  : 'text-neutral-300'
              }`}
            >
              {settings.outputGain > 0 ? '+' : ''}
              {settings.outputGain.toFixed(1)} dB
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min="-12"
              max="12"
              step="0.1"
              value={settings.outputGain}
              onChange={(e) =>
                onChange({ ...settings, outputGain: parseFloat(e.target.value) })
              }
              className="w-full h-1.5 bg-[#181c26] rounded-lg appearance-none cursor-pointer accent-amber-500"
            />
            <button
              onClick={() => onChange({ ...settings, outputGain: 0 })}
              className="text-[10px] font-mono text-neutral-500 hover:text-white px-1.5 py-0.5 bg-[#181c26] rounded border border-[#232938]"
              title="Reset Output Gain to 0 dB"
            >
              0dB
            </button>
          </div>
        </div>

        {/* Stereo Width (Mid/Side Matrix) */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-neutral-400 uppercase">Stereo Width (M/S)</span>
            <span className="text-amber-400 font-bold">{settings.stereoWidth}%</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min="0"
              max="200"
              step="5"
              value={settings.stereoWidth}
              onChange={(e) =>
                onChange({ ...settings, stereoWidth: parseInt(e.target.value, 10) })
              }
              className="w-full h-1.5 bg-[#181c26] rounded-lg appearance-none cursor-pointer accent-amber-500"
            />
            <button
              onClick={() => onChange({ ...settings, stereoWidth: 100 })}
              className="text-[10px] font-mono text-neutral-500 hover:text-white px-1.5 py-0.5 bg-[#181c26] rounded border border-[#232938]"
              title="Reset Stereo Width to Normal (100%)"
            >
              100%
            </button>
          </div>
        </div>
      </div>

      {/* 4. Precision Indicators & Knobs Rack (6 Band Strips) */}
      {isExpanded && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono font-semibold text-neutral-300 uppercase tracking-wider flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              6-Band Precision Frequency & Gain Channel Strips (مؤشرات ضبط التردد والقيم)
            </span>
            <span className="text-[11px] font-mono text-neutral-400">
              Select band to fine-tune or click numbers directly
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            {settings.bands.map((band) => {
              const isSelected = band.id === selectedBandId;
              const isSolo = soloBandId === band.id;

              return (
                <div
                  key={band.id}
                  onClick={() => setSelectedBandId(band.id)}
                  className={`bg-[#0e1118] border rounded-xl p-3 flex flex-col gap-3 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.15)] ring-1 ring-amber-500/40'
                      : 'border-[#232938] hover:border-neutral-500'
                  }`}
                >
                  {/* Band Header: Power / Name / Solo */}
                  <div className="flex items-center justify-between pb-2 border-b border-[#232938]">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleUpdateBand(band.id, { enabled: !band.enabled });
                        }}
                        className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                          band.enabled
                            ? 'bg-amber-500 text-neutral-950 shadow-[0_0_8px_rgba(245,158,11,0.5)]'
                            : 'bg-[#181c26] text-neutral-500 hover:text-white'
                        }`}
                        title={band.enabled ? 'Mute Band' : 'Enable Band'}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                      <div className="flex flex-col">
                        <span className="text-[11px] font-bold text-white leading-tight">
                          {band.name}
                        </span>
                        <span className="text-[9px] font-mono uppercase" style={{ color: band.color }}>
                          Band {band.id}
                        </span>
                      </div>
                    </div>

                    {/* Solo Button */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSolo(band.id);
                      }}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase transition-colors ${
                        isSolo
                          ? 'bg-yellow-400 text-neutral-950'
                          : 'bg-[#181c26] text-neutral-400 hover:text-white border border-[#232938]'
                      }`}
                      title={isSolo ? 'Turn off Solo' : 'Solo this frequency band'}
                    >
                      S
                    </button>
                  </div>

                  {/* Filter Type Selector */}
                  <div className="flex flex-col gap-1">
                    <span className="text-[9px] font-mono uppercase text-neutral-400">Filter Type</span>
                    <select
                      value={band.type}
                      onChange={(e) =>
                        handleUpdateBand(band.id, {
                          type: e.target.value as BiquadFilterType,
                        })
                      }
                      className="bg-[#181c26] border border-[#232938] text-[11px] font-mono text-neutral-200 rounded px-2 py-1 outline-none cursor-pointer"
                    >
                      <option value="peaking">Bell (Peaking)</option>
                      <option value="highpass">Highpass (Low Cut)</option>
                      <option value="lowpass">Lowpass (High Cut)</option>
                      <option value="lowshelf">Low Shelf</option>
                      <option value="highshelf">High Shelf</option>
                      <option value="notch">Notch</option>
                    </select>
                  </div>

                  {/* Frequency Control (Slider & Direct Input) */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-neutral-400 uppercase">Frequency (Hz)</span>
                      <span className="font-bold text-white">
                        {band.frequency >= 1000
                          ? `${(band.frequency / 1000).toFixed(2)}k`
                          : `${Math.round(band.frequency)}`}
                      </span>
                    </div>

                    <input
                      type="range"
                      min={Math.log10(MIN_FREQ)}
                      max={Math.log10(MAX_FREQ)}
                      step="0.005"
                      value={Math.log10(band.frequency)}
                      onChange={(e) => {
                        const freq = Math.round(Math.pow(10, parseFloat(e.target.value)));
                        handleUpdateBand(band.id, { frequency: freq });
                      }}
                      className="w-full h-1 bg-[#181c26] rounded appearance-none cursor-pointer accent-amber-500"
                    />

                    {/* Numeric Direct Entry Box */}
                    <div className="flex items-center gap-1 mt-0.5">
                      <input
                        type="number"
                        min={MIN_FREQ}
                        max={MAX_FREQ}
                        value={Math.round(band.frequency)}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!isNaN(val)) {
                            handleUpdateBand(band.id, {
                              frequency: Math.min(MAX_FREQ, Math.max(MIN_FREQ, val)),
                            });
                          }
                        }}
                        className="w-full bg-[#181c26] border border-[#232938] text-[11px] font-mono text-center text-neutral-200 rounded py-0.5"
                      />
                      <span className="text-[10px] font-mono text-neutral-500">Hz</span>
                    </div>
                  </div>

                  {/* Gain Control (Slider & Direct Input) */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-neutral-400 uppercase">Gain (dB)</span>
                      <span
                        className={`font-bold ${
                          band.gain > 0
                            ? 'text-amber-400'
                            : band.gain < 0
                            ? 'text-cyan-400'
                            : 'text-neutral-400'
                        }`}
                      >
                        {band.gain > 0 ? '+' : ''}
                        {band.gain.toFixed(1)} dB
                      </span>
                    </div>

                    <input
                      type="range"
                      min={MIN_DB}
                      max={MAX_DB}
                      step="0.1"
                      disabled={band.type === 'highpass' || band.type === 'lowpass'}
                      value={band.gain}
                      onChange={(e) =>
                        handleUpdateBand(band.id, { gain: parseFloat(e.target.value) })
                      }
                      className="w-full h-1 bg-[#181c26] rounded appearance-none cursor-pointer accent-amber-500 disabled:opacity-30"
                    />

                    <div className="flex items-center gap-1 mt-0.5">
                      <input
                        type="number"
                        min={MIN_DB}
                        max={MAX_DB}
                        step="0.1"
                        disabled={band.type === 'highpass' || band.type === 'lowpass'}
                        value={band.gain}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!isNaN(val)) {
                            handleUpdateBand(band.id, {
                              gain: Math.min(MAX_DB, Math.max(MIN_DB, val)),
                            });
                          }
                        }}
                        className="w-full bg-[#181c26] border border-[#232938] text-[11px] font-mono text-center text-neutral-200 rounded py-0.5 disabled:opacity-30"
                      />
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleUpdateBand(band.id, { gain: 0 });
                        }}
                        className="text-[10px] font-mono text-neutral-500 hover:text-white px-1 py-0.5 bg-[#181c26] rounded border border-[#232938]"
                        title="Reset Gain to 0 dB"
                      >
                        0
                      </button>
                    </div>
                  </div>

                  {/* Q / Bandwidth Factor */}
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-neutral-400 uppercase">Q (Bandwidth)</span>
                      <span className="font-bold text-white">{band.q.toFixed(2)}</span>
                    </div>

                    <input
                      type="range"
                      min="0.2"
                      max="10.0"
                      step="0.05"
                      value={band.q}
                      onChange={(e) =>
                        handleUpdateBand(band.id, { q: parseFloat(e.target.value) })
                      }
                      className="w-full h-1 bg-[#181c26] rounded appearance-none cursor-pointer accent-amber-500"
                    />

                    <div className="flex items-center gap-1 mt-0.5">
                      <input
                        type="number"
                        min="0.2"
                        max="10.0"
                        step="0.05"
                        value={band.q}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!isNaN(val)) {
                            handleUpdateBand(band.id, {
                              q: Math.min(10.0, Math.max(0.2, val)),
                            });
                          }
                        }}
                        className="w-full bg-[#181c26] border border-[#232938] text-[11px] font-mono text-center text-neutral-200 rounded py-0.5"
                      />
                      <span className="text-[10px] font-mono text-neutral-500">Q</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
