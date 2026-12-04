import React, { useState } from 'react';
import {
  Sliders,
  Volume2,
  VolumeX,
  Radio,
  Trash2,
  Music,
  Plus,
  Play,
  Pause,
  RotateCcw,
} from 'lucide-react';
import { TrackAnalysis } from '../types/audio';

interface MixerConsoleProps {
  tracks: TrackAnalysis[];
  onUploadClick?: () => void;
  onSelectTrack?: (trackId: string) => void;
}

interface ChannelStripState {
  trackId: string;
  volume: number; // 0 to 1 (default 0.85)
  pan: number;     // -1 (left) to +1 (right)
  mute: boolean;
  solo: boolean;
  eqLow: number;   // -12 to +12 dB
  eqMid: number;   // -12 to +12 dB
  eqHigh: number;  // -12 to +12 dB
}

export const MixerConsole: React.FC<MixerConsoleProps> = ({
  tracks,
  onUploadClick,
  onSelectTrack,
}) => {
  // Channel strips state mapped by trackId
  const [channels, setChannels] = useState<Record<string, ChannelStripState>>(() => {
    const map: Record<string, ChannelStripState> = {};
    for (const t of tracks) {
      map[t.id] = {
        trackId: t.id,
        volume: 0.85,
        pan: 0,
        mute: false,
        solo: false,
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
      };
    }
    return map;
  });

  // Master bus settings
  const [masterVolume, setMasterVolume] = useState<number>(0.90);
  const [masterMute, setMasterMute] = useState<boolean>(false);
  const [isMasterPlaying, setIsMasterPlaying] = useState<boolean>(false);

  // Sync channels when tracks change
  React.useEffect(() => {
    setChannels(prev => {
      const next = { ...prev };
      for (const t of tracks) {
        if (!next[t.id]) {
          next[t.id] = {
            trackId: t.id,
            volume: 0.85,
            pan: 0,
            mute: false,
            solo: false,
            eqLow: 0,
            eqMid: 0,
            eqHigh: 0,
          };
        }
      }
      return next;
    });
  }, [tracks]);

  const updateChannel = (trackId: string, updates: Partial<ChannelStripState>) => {
    setChannels(prev => ({
      ...prev,
      [trackId]: {
        ...(prev[trackId] || {
          trackId,
          volume: 0.85,
          pan: 0,
          mute: false,
          solo: false,
          eqLow: 0,
          eqMid: 0,
          eqHigh: 0,
        }),
        ...updates,
      },
    }));
  };

  const hasAnySolo = Object.values(channels).some(c => c.solo);

  return (
    <div className="bg-[#12151c] border border-[#232938] rounded-2xl p-6 flex flex-col gap-6">
      {/* Mixer Header & Master Bus Section */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white tracking-tight">
                Multi-Track Mixing Console (وحدة المكساج متعدد المسارات)
              </h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 uppercase">
                {tracks.length} Stems Active
              </span>
            </div>
            <p className="text-xs text-neutral-400">
              Professional console strip per track: Volume fader, 3-band EQ (Low/Mid/High), Pan, Mute, Solo & Master Bus
            </p>
          </div>
        </div>

        {/* Master Bus Channel Strip */}
        <div className="bg-[#0a0c10] border border-[#232938] rounded-xl p-4 flex items-center gap-5 min-w-[280px]">
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-mono uppercase text-amber-400 font-bold tracking-wider">
              MASTER BUS OUT
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setMasterMute(!masterMute)}
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
                  masterMute ? 'bg-red-500 text-white' : 'bg-[#181c26] text-neutral-300 hover:text-white'
                }`}
                title={masterMute ? 'Unmute Master' : 'Mute Master'}
              >
                {masterMute ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <span className="text-sm font-mono font-bold text-white tabular-nums">
                {Math.round((masterMute ? 0 : masterVolume) * 100)}%
              </span>
            </div>
          </div>

          <div className="flex-1 flex flex-col gap-1">
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={masterMute ? 0 : masterVolume}
              onChange={(e) => setMasterVolume(parseFloat(e.target.value))}
              className="w-full h-2 bg-[#181c26] rounded-lg appearance-none cursor-pointer accent-amber-500"
            />
            <div className="flex justify-between text-[9px] font-mono text-neutral-500">
              <span>-inf</span>
              <span>0dB</span>
              <span>+6dB</span>
            </div>
          </div>
        </div>
      </div>

      {/* Tracks Mixer Channel Strips */}
      {tracks.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4 overflow-x-auto pb-2">
          {tracks.map((track, idx) => {
            const chan = channels[track.id] || {
              trackId: track.id,
              volume: 0.85,
              pan: 0,
              mute: false,
              solo: false,
              eqLow: 0,
              eqMid: 0,
              eqHigh: 0,
            };

            const isEffectiveMuted = chan.mute || (hasAnySolo && !chan.solo);

            return (
              <div
                key={track.id}
                className={`bg-[#0a0d14] border rounded-xl p-4 flex flex-col gap-4 transition-all ${
                  chan.solo
                    ? 'border-yellow-400 shadow-[0_0_15px_rgba(234,179,8,0.2)]'
                    : chan.mute
                    ? 'border-red-500/40 opacity-60'
                    : 'border-[#232938] hover:border-neutral-500'
                }`}
              >
                {/* Track Strip Header */}
                <div className="flex items-center justify-between border-b border-[#232938] pb-2.5">
                  <div className="flex flex-col min-w-0">
                    <span className="text-[10px] font-mono text-amber-400 font-bold uppercase">
                      CH {idx + 1} · {track.file_format.toUpperCase()}
                    </span>
                    <span className="text-xs font-bold text-white truncate max-w-[130px]" title={track.file_name}>
                      {track.file_name}
                    </span>
                  </div>

                  <button
                    onClick={() => onSelectTrack?.(track.id)}
                    className="p-1.5 bg-[#181c26] hover:bg-[#232938] text-neutral-400 hover:text-white rounded-lg border border-[#232938]"
                    title="Select in DAW Console"
                  >
                    <Music className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Mute & Solo Buttons */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => updateChannel(track.id, { mute: !chan.mute })}
                    className={`py-1.5 text-xs font-mono font-bold rounded-lg transition-colors border ${
                      chan.mute
                        ? 'bg-red-500 text-white border-red-600 shadow-[0_0_8px_rgba(239,68,68,0.5)]'
                        : 'bg-[#181c26] text-neutral-400 hover:text-white border-[#232938]'
                    }`}
                  >
                    MUTE
                  </button>

                  <button
                    onClick={() => updateChannel(track.id, { solo: !chan.solo })}
                    className={`py-1.5 text-xs font-mono font-bold rounded-lg transition-colors border ${
                      chan.solo
                        ? 'bg-yellow-400 text-neutral-950 border-yellow-300 shadow-[0_0_8px_rgba(234,179,8,0.6)] font-extrabold'
                        : 'bg-[#181c26] text-neutral-400 hover:text-white border-[#232938]'
                    }`}
                  >
                    SOLO
                  </button>
                </div>

                {/* Pan Knobs / Slider */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-neutral-400 uppercase">Pan (Balance)</span>
                    <span className="text-white font-bold">
                      {chan.pan < 0 ? `L${Math.round(Math.abs(chan.pan) * 100)}` : chan.pan > 0 ? `R${Math.round(chan.pan * 100)}` : 'C'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="-1"
                    max="1"
                    step="0.05"
                    value={chan.pan}
                    onChange={(e) => updateChannel(track.id, { pan: parseFloat(e.target.value) })}
                    className="w-full h-1 bg-[#181c26] rounded appearance-none cursor-pointer accent-amber-500"
                  />
                </div>

                {/* 3-Band EQ (Low, Mid, High) */}
                <div className="flex flex-col gap-2 bg-[#12151c] p-2.5 rounded-lg border border-[#232938]">
                  <span className="text-[9px] font-mono uppercase text-neutral-400 font-bold">Channel EQ</span>

                  {/* High */}
                  <div className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[9px] font-mono">
                      <span className="text-neutral-400">High</span>
                      <span className="text-white">{chan.eqHigh > 0 ? `+${chan.eqHigh}` : chan.eqHigh}dB</span>
                    </div>
                    <input
                      type="range"
                      min="-12"
                      max="12"
                      step="0.5"
                      value={chan.eqHigh}
                      onChange={(e) => updateChannel(track.id, { eqHigh: parseFloat(e.target.value) })}
                      className="w-full h-1 bg-[#181c26] rounded appearance-none cursor-pointer accent-cyan-400"
                    />
                  </div>

                  {/* Mid */}
                  <div className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[9px] font-mono">
                      <span className="text-neutral-400">Mid</span>
                      <span className="text-white">{chan.eqMid > 0 ? `+${chan.eqMid}` : chan.eqMid}dB</span>
                    </div>
                    <input
                      type="range"
                      min="-12"
                      max="12"
                      step="0.5"
                      value={chan.eqMid}
                      onChange={(e) => updateChannel(track.id, { eqMid: parseFloat(e.target.value) })}
                      className="w-full h-1 bg-[#181c26] rounded appearance-none cursor-pointer accent-emerald-400"
                    />
                  </div>

                  {/* Low */}
                  <div className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[9px] font-mono">
                      <span className="text-neutral-400">Low</span>
                      <span className="text-white">{chan.eqLow > 0 ? `+${chan.eqLow}` : chan.eqLow}dB</span>
                    </div>
                    <input
                      type="range"
                      min="-12"
                      max="12"
                      step="0.5"
                      value={chan.eqLow}
                      onChange={(e) => updateChannel(track.id, { eqLow: parseFloat(e.target.value) })}
                      className="w-full h-1 bg-[#181c26] rounded appearance-none cursor-pointer accent-amber-500"
                    />
                  </div>
                </div>

                {/* Volume Fader & VU Meter */}
                <div className="flex items-center gap-3 mt-auto pt-2">
                  <div className="flex-1 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-neutral-400 uppercase">Volume</span>
                      <span className="text-amber-400 font-bold">
                        {Math.round((isEffectiveMuted ? 0 : chan.volume) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={chan.volume}
                      onChange={(e) => updateChannel(track.id, { volume: parseFloat(e.target.value) })}
                      className="w-full h-1.5 bg-[#181c26] rounded-lg appearance-none cursor-pointer accent-amber-500"
                    />
                  </div>

                  {/* Mini LED VU Meter */}
                  <div className="w-2.5 h-20 bg-neutral-900 rounded-sm overflow-hidden flex flex-col justify-end border border-[#232938]">
                    <div
                      className={`w-full transition-all duration-75 ${
                        isEffectiveMuted ? 'h-0' : chan.volume > 0.8 ? 'bg-gradient-to-t from-emerald-500 via-amber-500 to-red-500' : 'bg-emerald-500'
                      }`}
                      style={{ height: `${isEffectiveMuted ? 0 : chan.volume * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-[#0a0c10] border border-dashed border-[#232938] rounded-xl p-12 text-center flex flex-col items-center justify-center gap-3">
          <Music className="w-8 h-8 text-neutral-500" />
          <div className="text-sm font-semibold text-white">Mixing Console Standby (0 Tracks Loaded)</div>
          <p className="text-xs text-neutral-400 max-w-sm">
            Upload audio stems or generate music tracks to open individual channel strips, EQ, pan, and volume faders.
          </p>
          <button
            onClick={onUploadClick}
            className="mt-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-semibold text-xs rounded-lg transition-all"
          >
            Upload Audio Stems
          </button>
        </div>
      )}
    </div>
  );
};
