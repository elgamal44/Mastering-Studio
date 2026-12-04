import React, { useState } from 'react';
import { Tag, FileText, Check, Copy } from 'lucide-react';
import { TrackAnalysis } from '../types/audio';
import { api } from '../services/apiClient';

interface MetadataRenamerProps {
  tracks: TrackAnalysis[];
  onUpdateTrackTags: (trackId: string, updatedTags: Partial<TrackAnalysis['tags']>) => void;
  isBackendConnected: boolean;
  onUploadClick?: () => void;
}

export const MetadataRenamer: React.FC<MetadataRenamerProps> = ({
  tracks,
  onUpdateTrackTags,
  isBackendConnected,
  onUploadClick,
}) => {
  const [template, setTemplate] = useState('{camelot} - {bpm} - {artist} - {title}');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [applySuccess, setApplySuccess] = useState(false);

  const TEMPLATES = [
    '{camelot} - {bpm} - {artist} - {title}',
    '{bpm} - {key} - {title}',
    '{artist} - {title} [{camelot}]',
    '{camelot}_{bpm}BPM_{title}',
  ];

  const renderFilename = (track: TrackAnalysis) => {
    const replacements: Record<string, string> = {
      '{bpm}': track.bpm > 0 ? Math.round(track.bpm).toString() : '0',
      '{camelot}': track.camelot_key || 'Unknown',
      '{key}': track.musical_key || 'Unknown',
      '{artist}': track.tags.artist || 'Unknown Artist',
      '{title}': track.tags.title || track.file_name.replace(/\.[^/.]+$/, ""),
    };

    let rendered = template;
    for (const [placeholder, val] of Object.entries(replacements)) {
      rendered = rendered.split(placeholder).join(val);
    }
    // Clean forbidden characters
    rendered = rendered.replace(/[<>:"/\\|?*]/g, '_').trim();
    return `${rendered}.${track.file_format}`;
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleApplyMetadata = async () => {
    setIsApplying(true);
    setApplySuccess(false);

    if (isBackendConnected) {
      try {
        await api.updateMetadata({
          tracks: tracks.map(t => ({
            file_path: t.file_path,
            title: t.tags.title,
            artist: t.tags.artist,
            album: t.tags.album,
            genre: t.tags.genre,
            bpm: t.tags.bpm || t.bpm.toString(),
            key: t.tags.initialkey || t.musical_key,
            camelot: t.camelot_key,
          })),
          global_rename_template: template,
        });
        setApplySuccess(true);
        setTimeout(() => setApplySuccess(false), 3000);
      } catch (err) {
        console.error(err);
      }
    } else {
      // Local simulation
      setApplySuccess(true);
      setTimeout(() => setApplySuccess(false), 3000);
    }
    setIsApplying(false);
  };

  return (
    <div className="bg-[#12151c] border border-[#232938] rounded-xl p-5 flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232938] pb-3">
        <div className="flex items-center gap-2">
          <Tag className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-white">ID3 Metadata & Smart Batch Renamer</h3>
        </div>

        {/* Template Quick Presets */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-mono text-neutral-400 mr-1">Patterns:</span>
          {TEMPLATES.map(tmpl => (
            <button
              key={tmpl}
              onClick={() => setTemplate(tmpl)}
              className={`px-2 py-1 text-[11px] font-mono rounded border transition-colors ${
                template === tmpl
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-[#181c26] text-neutral-400 border-[#232938] hover:text-white'
              }`}
            >
              {tmpl}
            </button>
          ))}
        </div>
      </div>

      {/* Template Pattern Input */}
      <div className="bg-[#0a0c10] border border-[#232938] p-3.5 rounded-lg flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs font-mono text-neutral-400">
          <span>Active Rename Template</span>
          <span>Tokens: &#123;bpm&#125; &#123;camelot&#125; &#123;key&#125; &#123;artist&#125; &#123;title&#125;</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            className="flex-1 bg-[#12151c] border border-[#232938] rounded-lg px-3 py-2 text-xs font-mono text-amber-300 focus:outline-none focus:border-amber-500"
          />
          <button
            onClick={handleApplyMetadata}
            disabled={isApplying || tracks.length === 0}
            className="px-4 py-2 bg-amber-500 text-neutral-950 font-semibold text-xs rounded-lg hover:bg-amber-400 transition-all disabled:opacity-40 whitespace-nowrap shadow-[0_0_12px_rgba(245,158,11,0.25)] flex items-center gap-1.5"
          >
            {applySuccess ? (
              <>
                <Check className="w-3.5 h-3.5 text-neutral-950" />
                Tags Applied!
              </>
            ) : (
              <>
                <FileText className="w-3.5 h-3.5" />
                Apply Tags & Names ({tracks.length})
              </>
            )}
          </button>
        </div>
      </div>

      {/* Tracks Editable Table */}
      <div className="border border-[#232938] rounded-lg overflow-x-auto bg-[#0a0c10]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#232938] bg-[#181c26]/60 text-neutral-400 font-mono text-[11px] uppercase">
              <th className="py-2.5 px-3">Original File</th>
              <th className="py-2.5 px-3">Title Tag</th>
              <th className="py-2.5 px-3">Artist</th>
              <th className="py-2.5 px-3">Key / Camelot</th>
              <th className="py-2.5 px-3">BPM</th>
              <th className="py-2.5 px-3">Generated Name Preview</th>
              <th className="py-2.5 px-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#232938]/60 font-mono">
            {tracks.map(t => {
              const previewName = renderFilename(t);
              return (
                <tr key={t.id} className="hover:bg-[#12151c] transition-colors">
                  <td className="py-2.5 px-3 text-neutral-400 truncate max-w-[140px]" title={t.file_name}>
                    {t.file_name}
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="text"
                      value={t.tags.title}
                      onChange={(e) => onUpdateTrackTags(t.id, { title: e.target.value })}
                      className="bg-[#12151c] border border-[#232938] rounded px-2 py-1 text-white w-32 focus:outline-none focus:border-amber-500"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <input
                      type="text"
                      value={t.tags.artist}
                      onChange={(e) => onUpdateTrackTags(t.id, { artist: e.target.value })}
                      className="bg-[#12151c] border border-[#232938] rounded px-2 py-1 text-neutral-200 w-28 focus:outline-none focus:border-amber-500"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="text-amber-400 font-bold">{t.camelot_key}</span>
                    <span className="text-neutral-500 text-[10px] ml-1">({t.musical_key})</span>
                  </td>
                  <td className="py-2.5 px-3 text-neutral-300 tabular-nums">
                    {t.bpm > 0 ? t.bpm.toFixed(1) : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-emerald-400 truncate max-w-[220px]" title={previewName}>
                    {previewName}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      onClick={() => copyToClipboard(previewName, t.id)}
                      className="p-1 text-neutral-400 hover:text-white rounded hover:bg-[#181c26] transition-colors"
                      title="Copy filename"
                    >
                      {copiedId === t.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </td>
                </tr>
              );
            })}
            {tracks.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-neutral-500">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <p>No audio tracks loaded for tag editing.</p>
                    {onUploadClick && (
                      <button
                        onClick={onUploadClick}
                        className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-semibold text-xs rounded transition-colors"
                      >
                        Upload Audio Tracks
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
