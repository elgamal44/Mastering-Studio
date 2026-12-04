import React, { useState } from 'react';
import { X, Layers, Download, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { BatchProcessItem, TrackAnalysis, MasterEqSettings } from '../types/audio';
import { processAudioBufferOffline } from '../services/audioDsp';
import { api } from '../services/apiClient';

interface BatchProcessorModalProps {
  isOpen: boolean;
  onClose: () => void;
  tracks: TrackAnalysis[];
  isBackendConnected: boolean;
  masterEq?: MasterEqSettings;
}

export const BatchProcessorModal: React.FC<BatchProcessorModalProps> = ({
  isOpen,
  onClose,
  tracks,
  isBackendConnected,
  masterEq,
}) => {
  const [targetFormat, setTargetFormat] = useState<'wav' | 'flac' | 'mp3'>('wav');
  const [sampleRate, setSampleRate] = useState<44100 | 48000 | 96000>(44100);
  const [normalizeLufs, setNormalizeLufs] = useState<number | null>(-14.0);
  const [trimSilence, setTrimSilence] = useState(true);
  const [applyMasterEq, setApplyMasterEq] = useState(true);
  const [outputDir, setOutputDir] = useState('C:\\EslamStudio\\Mastered_Outputs');
  const [isProcessing, setIsProcessing] = useState(false);
  const [jobs, setJobs] = useState<BatchProcessItem[]>([]);

  if (!isOpen) return null;

  const startBatchProcess = async () => {
    if (tracks.length === 0) return;
    setIsProcessing(true);

    const initialJobs: BatchProcessItem[] = tracks.map(t => ({
      id: `job-${t.id}-${Date.now()}`,
      trackId: t.id,
      fileName: t.file_name,
      originalPath: t.file_path,
      format: targetFormat,
      sampleRate,
      normalizeLufs,
      trimSilence,
      status: 'pending',
      progress: 0,
    }));
    setJobs(initialJobs);

    if (isBackendConnected) {
      // Use Python FastAPI backend with FFmpeg 2-pass EBU R128
      try {
        const filePaths = tracks.map(t => t.file_path);
        const res = await api.batchConvert({
          file_paths: filePaths,
          output_dir: outputDir,
          target_format: targetFormat,
          sample_rate: sampleRate,
          normalize_lufs: normalizeLufs,
          trim_silence: trimSilence,
        });

        setJobs(prev =>
          prev.map((job, idx) => {
            const result = res.results?.[idx];
            return {
              ...job,
              status: result ? 'completed' : 'failed',
              progress: 100,
              downloadName: result?.output_path || `${job.fileName}.${targetFormat}`,
            };
          })
        );
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : 'Backend processing failed';
        setJobs(prev => prev.map(j => ({ ...j, status: 'failed', error: errorMsg })));
      }
    } else {
      // In-browser Web Audio DSP Offline Processor
      for (let i = 0; i < tracks.length; i++) {
        const track = tracks[i];
        setJobs(prev =>
          prev.map((j, idx) => (idx === i ? { ...j, status: 'processing', progress: 30 } : j))
        );

        try {
          if (!track.audioBuffer) {
            throw new Error('AudioBuffer not loaded for track');
          }

          const res = await processAudioBufferOffline(track.audioBuffer, {
            targetFormat,
            sampleRate,
            normalizeLufs,
            trimSilence,
            masterEq: applyMasterEq ? masterEq : undefined,
          });

          const downloadUrl = URL.createObjectURL(res.downloadBlob);
          const stemName = track.file_name.replace(/\.[^/.]+$/, "");
          const lufsTag = normalizeLufs !== null ? `_${normalizeLufs}LUFS` : '';
          const outName = `${stemName}_Mastered_${sampleRate}Hz${lufsTag}.${targetFormat}`;

          setJobs(prev =>
            prev.map((j, idx) =>
              idx === i
                ? {
                    ...j,
                    status: 'completed',
                    progress: 100,
                    outputUrl: downloadUrl,
                    downloadName: outName,
                  }
                : j
            )
          );
        } catch (err: unknown) {
          const errorMsg = err instanceof Error ? err.message : 'DSP render failed';
          setJobs(prev =>
            prev.map((j, idx) => (idx === i ? { ...j, status: 'failed', error: errorMsg } : j))
          );
        }
      }
    }

    setIsProcessing(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-[#12151c] border border-[#232938] rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-5 border-b border-[#232938]">
          <div className="flex items-center gap-2.5">
            <Layers className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-base font-bold text-white">Batch Audio Mastering & Converter</h2>
              <p className="text-xs text-neutral-400">
                {tracks.length} track{tracks.length === 1 ? '' : 's'} queued for processing
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-[#181c26] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body / Settings */}
        <div className="p-5 flex-1 overflow-y-auto flex flex-col gap-5">
          {/* Engine indicator */}
          <div className="bg-[#0a0c10] border border-[#232938] p-3 rounded-lg flex items-center justify-between text-xs">
            <span className="text-neutral-400 font-mono">Processing Engine:</span>
            <span
              className={`font-mono font-semibold px-2 py-0.5 rounded ${
                isBackendConnected
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
              }`}
            >
              {isBackendConnected ? 'FastAPI + 64-bit librosa/FFmpeg' : 'High-Precision Web Audio DSP'}
            </span>
          </div>

          {/* Format & Sample Rate Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Target Format */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-mono uppercase text-neutral-400">Target Format</label>
              <div className="grid grid-cols-3 gap-2">
                {(['wav', 'flac', 'mp3'] as const).map(fmt => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setTargetFormat(fmt)}
                    className={`py-2 text-xs font-mono uppercase rounded-lg border transition-all ${
                      targetFormat === fmt
                        ? 'bg-amber-500 text-neutral-950 font-bold border-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.3)]'
                        : 'bg-[#181c26] text-neutral-300 border-[#232938] hover:border-neutral-600'
                    }`}
                  >
                    {fmt === 'wav' ? 'WAV 24b' : fmt === 'mp3' ? 'MP3 320k' : 'FLAC 24b'}
                  </button>
                ))}
              </div>
            </div>

            {/* Target Sample Rate */}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-mono uppercase text-neutral-400">Sample Rate</label>
              <div className="grid grid-cols-3 gap-2">
                {([44100, 48000, 96000] as const).map(sr => (
                  <button
                    key={sr}
                    type="button"
                    onClick={() => setSampleRate(sr)}
                    className={`py-2 text-xs font-mono rounded-lg border transition-all ${
                      sampleRate === sr
                        ? 'bg-amber-500 text-neutral-950 font-bold border-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.3)]'
                        : 'bg-[#181c26] text-neutral-300 border-[#232938] hover:border-neutral-600'
                    }`}
                  >
                    {sr === 44100 ? '44.1 kHz' : sr === 48000 ? '48.0 kHz' : '96.0 kHz'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Loudness Target Normalization */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-mono uppercase text-neutral-400">
              Loudness Normalization (EBU R128 ITU-R BS.1770)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { label: 'Spotify (-14)', val: -14.0 },
                { label: 'Apple (-16)', val: -16.0 },
                { label: 'Club DJ (-9)', val: -9.0 },
                { label: 'Bypass Raw', val: null },
              ].map(opt => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setNormalizeLufs(opt.val)}
                  className={`py-2 px-2 text-xs font-mono rounded-lg border transition-all ${
                    normalizeLufs === opt.val
                      ? 'bg-amber-500 text-neutral-950 font-bold border-amber-400'
                      : 'bg-[#181c26] text-neutral-300 border-[#232938] hover:border-neutral-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Silence Trimming Toggle */}
          <div className="flex items-center justify-between p-3 bg-[#181c26] border border-[#232938] rounded-lg">
            <div>
              <div className="text-xs font-semibold text-white">Auto-Trim Head & Tail Silence</div>
              <div className="text-[11px] text-neutral-400">
                Removes empty pre-roll and trailing silence below -50dB
              </div>
            </div>
            <button
              type="button"
              onClick={() => setTrimSilence(!trimSilence)}
              className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${
                trimSilence ? 'bg-amber-500' : 'bg-neutral-800'
              }`}
            >
              <div
                className={`bg-neutral-950 w-4 h-4 rounded-full transition-transform ${
                  trimSilence ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Master EQ Render Toggle */}
          {masterEq && !masterEq.bypass && (
            <div className="flex items-center justify-between p-3 bg-[#181c26] border border-[#232938] rounded-lg">
              <div>
                <div className="text-xs font-semibold text-amber-400">Apply Master EQ Curve to Stems</div>
                <div className="text-[11px] text-neutral-400">
                  Bake active 6-band parametric EQ and stereo width directly into exported files
                </div>
              </div>
              <button
                type="button"
                onClick={() => setApplyMasterEq(!applyMasterEq)}
                className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${
                  applyMasterEq ? 'bg-amber-500' : 'bg-neutral-800'
                }`}
              >
                <div
                  className={`bg-neutral-950 w-4 h-4 rounded-full transition-transform ${
                    applyMasterEq ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          )}

          {/* Output directory for local python engine */}
          {isBackendConnected && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-mono uppercase text-neutral-400">Local Output Folder</label>
              <input
                type="text"
                value={outputDir}
                onChange={(e) => setOutputDir(e.target.value)}
                className="bg-[#0a0c10] border border-[#232938] text-xs font-mono text-neutral-200 px-3 py-2 rounded-lg focus:outline-none focus:border-amber-500"
              />
            </div>
          )}

          {/* Job Queue List */}
          {jobs.length > 0 && (
            <div className="border border-[#232938] rounded-lg p-3 bg-[#0a0c10] flex flex-col gap-2">
              <div className="text-xs font-mono text-neutral-400 uppercase">Process Queue</div>
              <div className="flex flex-col gap-2 max-h-48 overflow-y-auto">
                {jobs.map(job => (
                  <div
                    key={job.id}
                    className="flex items-center justify-between p-2 rounded bg-[#12151c] border border-[#232938] text-xs"
                  >
                    <div className="truncate max-w-[240px] text-neutral-200 font-mono">
                      {job.fileName}
                    </div>

                    <div className="flex items-center gap-3">
                      {job.status === 'processing' && (
                        <span className="flex items-center gap-1.5 text-amber-400 font-mono">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Rendering
                        </span>
                      )}
                      {job.status === 'completed' && (
                        <span className="flex items-center gap-1.5 text-emerald-400 font-mono">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Done
                        </span>
                      )}
                      {job.status === 'failed' && (
                        <span className="flex items-center gap-1.5 text-red-400 font-mono" title={job.error}>
                          <AlertCircle className="w-3.5 h-3.5" /> Failed
                        </span>
                      )}

                      {/* Download Link if in-browser */}
                      {job.outputUrl && (
                        <a
                          href={job.outputUrl}
                          download={job.downloadName || 'master.wav'}
                          className="flex items-center gap-1 px-2.5 py-1 bg-amber-500 text-neutral-950 font-semibold rounded hover:bg-amber-400 transition-colors"
                        >
                          <Download className="w-3 h-3" /> Save
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-5 border-t border-[#232938] bg-[#0d0f15] flex items-center justify-between">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-neutral-400 hover:text-white transition-colors"
          >
            Close
          </button>

          <button
            onClick={startBatchProcess}
            disabled={isProcessing || tracks.length === 0}
            className="px-6 py-2.5 bg-amber-500 text-neutral-950 font-semibold text-xs rounded-lg hover:bg-amber-400 transition-all shadow-[0_0_15px_rgba(245,158,11,0.3)] disabled:opacity-40 flex items-center gap-2"
          >
            {isProcessing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Processing {tracks.length} Tracks...
              </>
            ) : (
              <>
                <Layers className="w-4 h-4" />
                Start Batch Mastering ({tracks.length})
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
