import React, { useState } from 'react';
import { X, Server, CheckCircle2, AlertCircle, RefreshCw, FolderSearch, Copy, Check, Terminal } from 'lucide-react';
import { BackendHealth } from '../types/audio';
import { api } from '../services/apiClient';

interface BackendConnectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  health: BackendHealth;
  onRefreshHealth: () => void;
  onFolderScanned?: (tracks: any[]) => void;
}

export const BackendConnectorModal: React.FC<BackendConnectorModalProps> = ({
  isOpen,
  onClose,
  health,
  onRefreshHealth,
  onFolderScanned,
}) => {
  const [folderPath, setFolderPath] = useState('C:\\EslamStudio\\AudioProjects');
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<{ total: number; success: number } | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);

  if (!isOpen) return null;

  const isConnected = health.status === 'ok';

  const copyCode = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSnippet(id);
    setTimeout(() => setCopiedSnippet(null), 1600);
  };

  const handleScanFolder = async () => {
    if (!isConnected) return;
    setIsScanning(true);
    setScanResult(null);
    setScanError(null);

    try {
      const data = await api.scanFolder(folderPath);
      setScanResult({
        total: data.total_found,
        success: data.analyzed_count,
      });
      if (onFolderScanned && data.tracks) {
        onFolderScanned(data.tracks);
      }
    } catch (err: any) {
      setScanError(err.message || 'Failed to scan folder');
    }
    setIsScanning(false);
  };

  const powershellCommand = `cd backend
.\\.venv\\Scripts\\Activate.ps1
uvicorn main:app --host 127.0.0.1 --port 8000 --reload`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div className="bg-[#12151c] border border-[#232938] rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-5 border-b border-[#232938]">
          <div className="flex items-center gap-2.5">
            <Server className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-base font-bold text-white">FastAPI Local Engine Connector</h2>
              <p className="text-xs text-neutral-400">
                Direct IPC to local python worker at http://127.0.0.1:8000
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

        {/* Modal Content */}
        <div className="p-5 flex-1 overflow-y-auto flex flex-col gap-5">
          {/* Status Badge Strip */}
          <div className="bg-[#0a0c10] border border-[#232938] p-4 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className={`w-3.5 h-3.5 rounded-full ${
                  isConnected ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.8)]' : 'bg-red-500'
                }`}
              />
              <div>
                <div className="text-xs font-mono font-bold text-white uppercase">
                  {isConnected ? 'Connected · FastAPI 1.0.0 Online' : 'Local Backend Offline'}
                </div>
                <div className="text-[11px] text-neutral-400 font-mono">
                  {isConnected
                    ? `FFmpeg: ${health.ffmpeg_installed ? 'Installed & Ready' : 'Missing in PATH'}`
                    : 'Web Audio DSP engine is currently running in-browser'}
                </div>
              </div>
            </div>

            <button
              onClick={onRefreshHealth}
              className="p-2 bg-[#181c26] hover:bg-[#232938] border border-[#232938] text-neutral-300 rounded-lg text-xs font-mono flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Re-Check
            </button>
          </div>

          {/* Folder Scanner section */}
          {isConnected ? (
            <div className="bg-[#181c26]/60 border border-[#232938] p-4 rounded-xl flex flex-col gap-3">
              <div className="flex items-center gap-2 text-xs font-mono uppercase text-amber-400 font-semibold">
                <FolderSearch className="w-4 h-4" />
                Scan Local Audio Project Directory
              </div>
              <p className="text-xs text-neutral-300">
                Scans all WAV, MP3, FLAC, and AIFF files in your local folder and extracts DSP metadata into SQLite.
              </p>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={folderPath}
                  onChange={(e) => setFolderPath(e.target.value)}
                  placeholder="e.g. C:\Music\Stems or D:\Projects\Tracks"
                  className="flex-1 bg-[#0a0c10] border border-[#232938] px-3 py-2 rounded-lg text-xs font-mono text-white focus:outline-none focus:border-amber-500"
                />
                <button
                  onClick={handleScanFolder}
                  disabled={isScanning || !folderPath.trim()}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-semibold text-xs rounded-lg transition-all disabled:opacity-40 flex items-center gap-1.5 whitespace-nowrap shadow-[0_0_12px_rgba(245,158,11,0.25)]"
                >
                  {isScanning ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Scanning...
                    </>
                  ) : (
                    'Scan & Analyze'
                  )}
                </button>
              </div>

              {scanResult && (
                <div className="bg-emerald-500/10 border border-emerald-500/30 p-2.5 rounded-lg text-xs text-emerald-400 font-mono flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  Successfully analyzed {scanResult.success} of {scanResult.total} tracks!
                </div>
              )}

              {scanError && (
                <div className="bg-red-500/10 border border-red-500/30 p-2.5 rounded-lg text-xs text-red-400 font-mono flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" />
                  {scanError}
                </div>
              )}
            </div>
          ) : (
            /* Setup Instructions */
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2 text-xs font-mono uppercase text-amber-400 font-semibold">
                <Terminal className="w-4 h-4" />
                Windows Quick-Start Instructions
              </div>
              <p className="text-xs text-neutral-300 leading-relaxed">
                Run the backend locally to unlock native 64-bit librosa audio processing and multi-threaded FFmpeg conversions:
              </p>

              <div className="bg-[#0a0c10] border border-[#232938] rounded-lg p-3 font-mono text-xs text-neutral-300 relative group">
                <button
                  onClick={() => copyCode(powershellCommand, 'ps')}
                  className="absolute right-2 top-2 p-1.5 bg-[#181c26] hover:bg-[#232938] rounded border border-[#232938] text-neutral-300 transition-colors"
                  title="Copy PowerShell snippet"
                >
                  {copiedSnippet === 'ps' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                <div className="text-neutral-500 mb-1"># PowerShell / CMD</div>
                <pre className="text-amber-300 overflow-x-auto whitespace-pre">{powershellCommand}</pre>
              </div>

              <div className="text-[11px] text-neutral-400 leading-relaxed">
                Tip: The browser interface will seamlessly auto-connect as soon as Uvicorn starts on port 8000. In the meantime, full real-time audio playback, loudness metering, and Suno prompt curation work in-browser.
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-[#232938] bg-[#0d0f15] flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium bg-[#181c26] text-white hover:bg-[#232938] rounded-lg border border-[#232938] transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
