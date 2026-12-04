import React, { useState, useEffect } from 'react';
import { Sparkles, Plus, Search, Copy, Check, Trash2, Edit3, Wand2, X } from 'lucide-react';
import { PromptStatus, SunoPrompt } from '../types/audio';
import { api } from '../services/apiClient';

interface SunoPromptsHubProps {
  initialBpm?: number;
  initialKey?: string;
}

export const SunoPromptsHub: React.FC<SunoPromptsHubProps> = ({
  initialBpm,
  initialKey,
}) => {
  const [prompts, setPrompts] = useState<SunoPrompt[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Editor Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState<SunoPrompt | null>(null);

  // Generator Helper state
  const [isGeneratorOpen, setIsGeneratorOpen] = useState(false);
  const [genGenre, setGenGenre] = useState('Arabic Trap');
  const [genMood, setGenMood] = useState('Hypnotic & Driving');
  const [genVocal, setGenVocal] = useState('Instrumental with vocal chops');

  // Load prompts
  const loadPrompts = async () => {
    try {
      const data = await api.getPrompts(statusFilter, searchQuery);
      setPrompts(data);
    } catch (err) {
      console.error('Failed to load prompts:', err);
    }
  };

  useEffect(() => {
    loadPrompts();
  }, [statusFilter, searchQuery]);

  const copyText = (text: string, identifier: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(identifier);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleSavePrompt = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);

    const title = formData.get('title') as string;
    const genre = formData.get('genre') as string;
    const bpmStr = formData.get('bpm') as string;
    const bpm = bpmStr ? parseFloat(bpmStr) : null;
    const musical_key = formData.get('musical_key') as string;
    const instruments = formData.get('instruments') as string;
    const style_prompt = formData.get('style_prompt') as string;
    const lyrics_structure = formData.get('lyrics_structure') as string;
    const status = formData.get('status') as PromptStatus;

    if (editingPrompt?.id) {
      await api.updatePrompt(editingPrompt.id, {
        title,
        genre,
        bpm,
        musical_key,
        instruments,
        style_prompt,
        lyrics_structure,
        status,
      });
    } else {
      await api.createPrompt({
        title,
        genre,
        bpm,
        musical_key,
        instruments,
        style_prompt,
        lyrics_structure,
        status,
      });
    }

    setIsModalOpen(false);
    setEditingPrompt(null);
    loadPrompts();
  };

  const handleDelete = async (id?: number) => {
    if (!id) return;
    if (confirm('Delete this Suno prompt template?')) {
      await api.deletePrompt(id);
      loadPrompts();
    }
  };

  const openNewPromptModal = () => {
    setEditingPrompt({
      title: '',
      genre: 'Melodic Techno',
      bpm: initialBpm ? Math.round(initialBpm) : 126,
      musical_key: initialKey || 'F minor',
      instruments: 'Analog bass synth, punchy 909 kick, modular arpeggiator',
      style_prompt: '',
      lyrics_structure: '[Intro]\n[Verse 1]\n[Build-Up]\n[Drop]\n[Outro]',
      status: 'Idea',
    });
    setIsModalOpen(true);
  };

  const generateStylePrompt = () => {
    const templates: Record<string, string> = {
      'Arabic Trap': 'arabic trap, egyptian acoustic oud lead, deep distorted 808 sub bass, hypnotic ney flute melodies, crisp syncopated hi-hats, punchy snare, middle eastern scale, modern club master',
      'Melodic Techno': 'melodic techno, 126 bpm, deep driving warehouse kick, analog saw bassline, hypnotic rolling arpeggios, atmospheric lush reverb pads, subtle tape saturation, club sound system master',
      'Cyberpunk Synthwave': 'synthwave, 1980s retro darksynth, 118 bpm, huge gated reverb snare, warm vintage analog oberheim brass pads, driving arpeggiated bass, neon night city driving aesthetic',
      'Lo-Fi Hip Hop': 'lo-fi hip hop, warm dusty rhodes electric piano chords, mellow upright bass, relaxed swing boom bap drums, crackling vinyl atmosphere, nostalgic cassette tape warmth, late night study vibe',
      'Cinematic Trailer': 'cinematic orchestral trailer, hybrid massive braam horns, thunderous taiko drums, rising suspense string ostinatos, epic heroic climax, hans zimmer style, blockbuster sound design',
    };

    const base = templates[genGenre] || `${genGenre.toLowerCase()}, atmospheric production, modern master`;
    const combined = `${base}, ${genMood.toLowerCase()}, ${genVocal.toLowerCase()}, high fidelity audio`;

    if (editingPrompt) {
      setEditingPrompt({
        ...editingPrompt,
        style_prompt: combined,
        genre: genGenre,
      });
    }
    setIsGeneratorOpen(false);
  };

  return (
    <div className="bg-[#12151c] border border-[#232938] rounded-xl p-5 flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-bold text-white">Suno AI Pro Prompts & Production Hub</h2>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Structured style prompts, BPM & key tags, instrument matrices, and lyrics arrangements for Suno v3/v4
          </p>
        </div>

        <button
          onClick={openNewPromptModal}
          className="flex items-center gap-2 px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-semibold text-xs rounded-lg transition-all shadow-[0_0_12px_rgba(245,158,11,0.25)]"
        >
          <Plus className="w-4 h-4" /> New Suno Prompt
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Status Tabs */}
        <div className="flex items-center gap-1 bg-[#0a0c10] border border-[#232938] p-1 rounded-lg">
          {['All', 'Idea', 'In Progress', 'Mastered', 'Released'].map(status => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === status
                  ? 'bg-[#232938] text-amber-300 shadow-sm'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        {/* Search Input */}
        <div className="relative min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search genre, title, keywords..."
            className="w-full bg-[#0a0c10] border border-[#232938] rounded-lg pl-8 pr-3 py-1.5 text-xs text-neutral-200 focus:outline-none focus:border-amber-500"
          />
        </div>
      </div>

      {/* Prompts Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {prompts.map(prompt => (
          <div
            key={prompt.id}
            className="bg-[#0a0c10] border border-[#232938] hover:border-neutral-600 rounded-xl p-4 flex flex-col gap-3 transition-colors group"
          >
            {/* Title & Status */}
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white tracking-tight">{prompt.title}</h3>
                <div className="flex items-center gap-2 text-xs text-neutral-400 mt-1 font-mono">
                  <span>{prompt.genre || 'Electronic'}</span>
                  <span>·</span>
                  <span>{prompt.bpm ? `${prompt.bpm} BPM` : 'Variable BPM'}</span>
                  {prompt.musical_key && (
                    <>
                      <span>·</span>
                      <span className="text-amber-400 font-semibold">{prompt.musical_key}</span>
                    </>
                  )}
                </div>
              </div>

              {/* Status Indicator */}
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                  prompt.status === 'Mastered'
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : prompt.status === 'In Progress'
                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                    : prompt.status === 'Released'
                    ? 'bg-purple-500/10 text-purple-400 border-purple-500/30'
                    : 'bg-neutral-800 text-neutral-400 border-neutral-700'
                }`}
              >
                {prompt.status}
              </span>
            </div>

            {/* Style Prompt Box */}
            <div className="bg-[#12151c] border border-[#232938] rounded-lg p-2.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400">
                <span className="text-amber-400/90 font-semibold uppercase">Style of Music (Prompt)</span>
                <button
                  onClick={() => copyText(prompt.style_prompt, `style-${prompt.id}`)}
                  className="flex items-center gap-1 text-[11px] text-neutral-400 hover:text-amber-300 transition-colors"
                >
                  {copiedId === `style-${prompt.id}` ? (
                    <span className="text-emerald-400 flex items-center gap-1">
                      <Check className="w-3 h-3" /> Copied!
                    </span>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" /> Copy Style
                    </>
                  )}
                </button>
              </div>
              <p className="text-xs text-neutral-200 font-mono leading-relaxed line-clamp-3">
                {prompt.style_prompt || 'No style prompt defined.'}
              </p>
            </div>

            {/* Instruments & Lyrics Preview */}
            {prompt.instruments && (
              <div className="text-[11px] text-neutral-400">
                <span className="text-neutral-500 font-mono">Instruments: </span>
                {prompt.instruments}
              </div>
            )}

            {/* Actions Bar */}
            <div className="flex items-center justify-between pt-2 border-t border-[#181c26] mt-auto">
              {/* Copy Full Suno Block */}
              <button
                onClick={() => {
                  const full = `[Title]: ${prompt.title}\n[Style]: ${prompt.style_prompt}\n[BPM]: ${prompt.bpm || ''} | [Key]: ${prompt.musical_key || ''}\n\n${prompt.lyrics_structure || ''}`;
                  copyText(full, `full-${prompt.id}`);
                }}
                className="text-xs font-mono text-amber-400 hover:text-amber-300 flex items-center gap-1.5"
              >
                {copiedId === `full-${prompt.id}` ? (
                  <span className="text-emerald-400 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" /> Full Block Copied!
                  </span>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy Full for Suno
                  </>
                )}
              </button>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => {
                    setEditingPrompt(prompt);
                    setIsModalOpen(true);
                  }}
                  className="p-1.5 text-neutral-400 hover:text-white rounded hover:bg-[#181c26] transition-colors"
                  title="Edit prompt"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDelete(prompt.id)}
                  className="p-1.5 text-neutral-400 hover:text-red-400 rounded hover:bg-[#181c26] transition-colors"
                  title="Delete prompt"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {prompts.length === 0 && (
        <div className="text-center py-12 border border-dashed border-[#232938] rounded-xl">
          <p className="text-sm text-neutral-400">No Suno prompts found for this filter.</p>
          <button
            onClick={openNewPromptModal}
            className="mt-3 px-4 py-2 bg-amber-500 text-neutral-950 font-semibold text-xs rounded-lg hover:bg-amber-400"
          >
            Create Your First Prompt
          </button>
        </div>
      )}

      {/* Editor / Creator Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#12151c] border border-[#232938] rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-fade-in">
            <div className="flex items-center justify-between p-5 border-b border-[#232938]">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white">
                  {editingPrompt?.id ? 'Edit Suno Prompt Template' : 'Create New Suno Prompt'}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-[#181c26]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePrompt} className="p-5 flex-1 overflow-y-auto flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-mono text-neutral-400">Track Title</label>
                  <input
                    name="title"
                    required
                    defaultValue={editingPrompt?.title}
                    placeholder="e.g. Desert Mirage"
                    className="bg-[#0a0c10] border border-[#232938] text-xs text-white px-3 py-2 rounded-lg focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-mono text-neutral-400">Genre / Subgenre</label>
                  <input
                    name="genre"
                    defaultValue={editingPrompt?.genre}
                    placeholder="e.g. Arabic Trap / Melodic Bass"
                    className="bg-[#0a0c10] border border-[#232938] text-xs text-white px-3 py-2 rounded-lg focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-mono text-neutral-400">BPM</label>
                  <input
                    type="number"
                    step="0.1"
                    name="bpm"
                    defaultValue={editingPrompt?.bpm ?? ''}
                    placeholder="126"
                    className="bg-[#0a0c10] border border-[#232938] text-xs text-white px-3 py-2 rounded-lg focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-mono text-neutral-400">Key (Camelot)</label>
                  <input
                    name="musical_key"
                    defaultValue={editingPrompt?.musical_key}
                    placeholder="e.g. 4A / F minor"
                    className="bg-[#0a0c10] border border-[#232938] text-xs text-white px-3 py-2 rounded-lg focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-mono text-neutral-400">Status</label>
                  <select
                    name="status"
                    defaultValue={editingPrompt?.status || 'Idea'}
                    className="bg-[#0a0c10] border border-[#232938] text-xs text-white px-2.5 py-2 rounded-lg focus:outline-none focus:border-amber-500"
                  >
                    <option value="Idea">Idea</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Mastered">Mastered</option>
                    <option value="Released">Released</option>
                  </select>
                </div>
              </div>

              {/* Style Prompt with Magic Generator Button */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-mono text-neutral-400">Suno Style Prompt (Tags)</label>
                  <button
                    type="button"
                    onClick={() => setIsGeneratorOpen(true)}
                    className="text-xs text-amber-400 hover:text-amber-300 font-mono flex items-center gap-1"
                  >
                    <Wand2 className="w-3.5 h-3.5" /> Prompt Generator
                  </button>
                </div>
                <textarea
                  name="style_prompt"
                  rows={3}
                  value={editingPrompt?.style_prompt}
                  onChange={(e) =>
                    setEditingPrompt(prev => (prev ? { ...prev, style_prompt: e.target.value } : null))
                  }
                  placeholder="e.g. arabic trap, melodic bass, acoustic oud lead, 140 bpm, punchy 808..."
                  className="bg-[#0a0c10] border border-[#232938] text-xs font-mono text-white p-3 rounded-lg focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Instruments Matrix */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-mono text-neutral-400">Key Instruments & Hardware</label>
                <input
                  name="instruments"
                  defaultValue={editingPrompt?.instruments}
                  placeholder="e.g. Oud, Moog Subsequent 37 bass, Roland TR-909"
                  className="bg-[#0a0c10] border border-[#232938] text-xs text-white px-3 py-2 rounded-lg focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Lyrics / Structure */}
              <div className="flex flex-col gap-1">
                <label className="text-xs font-mono text-neutral-400">Structure & Lyrics</label>
                <textarea
                  name="lyrics_structure"
                  rows={4}
                  defaultValue={editingPrompt?.lyrics_structure}
                  placeholder="[Intro]\n[Verse 1]\n[Build-Up]\n[Drop]\n[Outro]"
                  className="bg-[#0a0c10] border border-[#232938] text-xs font-mono text-white p-3 rounded-lg focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#232938]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-neutral-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-amber-500 text-neutral-950 font-semibold text-xs rounded-lg hover:bg-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.25)]"
                >
                  Save Prompt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Style Prompt Generator Dialog */}
      {isGeneratorOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
          <div className="bg-[#12151c] border border-amber-500/40 rounded-xl p-5 w-full max-w-md shadow-2xl flex flex-col gap-4 animate-fade-in">
            <div className="flex items-center justify-between border-b border-[#232938] pb-3">
              <div className="flex items-center gap-2">
                <Wand2 className="w-4 h-4 text-amber-400" />
                <h4 className="text-sm font-bold text-white">Suno Pro Style Prompt Builder</h4>
              </div>
              <button
                onClick={() => setIsGeneratorOpen(false)}
                className="text-neutral-400 hover:text-white text-xs"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3 text-xs">
              <div>
                <label className="text-neutral-400 font-mono block mb-1">Target Genre</label>
                <select
                  value={genGenre}
                  onChange={(e) => setGenGenre(e.target.value)}
                  className="w-full bg-[#0a0c10] border border-[#232938] text-white p-2 rounded-lg"
                >
                  <option value="Arabic Trap">Arabic Trap / Bass</option>
                  <option value="Melodic Techno">Melodic Techno</option>
                  <option value="Cyberpunk Synthwave">Cyberpunk Synthwave</option>
                  <option value="Lo-Fi Hip Hop">Lo-Fi Hip Hop</option>
                  <option value="Cinematic Trailer">Cinematic Trailer</option>
                </select>
              </div>

              <div>
                <label className="text-neutral-400 font-mono block mb-1">Mood & Vibe</label>
                <select
                  value={genMood}
                  onChange={(e) => setGenMood(e.target.value)}
                  className="w-full bg-[#0a0c10] border border-[#232938] text-white p-2 rounded-lg"
                >
                  <option value="Hypnotic & Driving">Hypnotic & Driving</option>
                  <option value="Dark & Aggressive">Dark & Aggressive</option>
                  <option value="Euphoric & Emotional">Euphoric & Emotional</option>
                  <option value="Chill & Nostalgic">Chill & Nostalgic</option>
                </select>
              </div>

              <div>
                <label className="text-neutral-400 font-mono block mb-1">Vocal Trait</label>
                <select
                  value={genVocal}
                  onChange={(e) => setGenVocal(e.target.value)}
                  className="w-full bg-[#0a0c10] border border-[#232938] text-white p-2 rounded-lg"
                >
                  <option value="Instrumental with vocal chops">Instrumental with vocal chops</option>
                  <option value="Soulful male baritone">Soulful male baritone</option>
                  <option value="Ethereal female vocal chants">Ethereal female vocal chants</option>
                  <option value="Pure instrumental club mix">Pure instrumental club mix</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#232938]">
              <button
                onClick={() => setIsGeneratorOpen(false)}
                className="px-3 py-1.5 text-xs text-neutral-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={generateStylePrompt}
                className="px-4 py-2 bg-amber-500 text-neutral-950 font-semibold text-xs rounded-lg hover:bg-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.25)]"
              >
                Apply Style Prompt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
