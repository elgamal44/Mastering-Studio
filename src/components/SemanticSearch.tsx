import React, { useState } from 'react';
import { Search, Compass, RefreshCw, AlertCircle, Sparkles, Check } from 'lucide-react';

interface SemanticSearchProps {
  onSelectPrompt?: (style: string) => void;
}

export const SemanticSearch: React.FC<SemanticSearchProps> = ({ onSelectPrompt }) => {
  const [searchQuery, setSearchQuery] = useState('driving darksynth with 80s gated snare and neon night drive atmosphere');
  const [isSearching, setIsSearching] = useState(false);
  const [rankedResults, setRankedResults] = useState<any[] | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Studio style library to search against
  const STUDIO_LIBRARY = [
    {
      id: 'synth-1',
      title: 'Neon Cyberpunk Highway',
      genre: 'Synthwave / Darksynth',
      bpm: 118,
      key: '7A / D minor',
      text: 'synthwave, 1980s retro darksynth, 118 bpm, huge gated reverb snare, warm vintage analog oberheim brass pads, driving arpeggiated bass, neon night city driving aesthetic',
    },
    {
      id: 'trap-1',
      title: 'Cairo Underground Bass',
      genre: 'Arabic Trap / Bass',
      bpm: 140,
      key: '4A / F minor',
      text: 'arabic trap, egyptian acoustic oud lead, deep distorted 808 sub bass, hypnotic ney flute melodies, crisp syncopated hi-hats, punchy snare, middle eastern scale, modern club master',
    },
    {
      id: 'techno-1',
      title: 'Berlin Industrial Warehouse',
      genre: 'Peak Time Techno',
      bpm: 132,
      key: '4A / F minor',
      text: 'peak time driving techno, 132 bpm, relentless warehouse kick drum, deep dark subterranean rumble bass, hypnotic acid 303 lead, industrial percussion, analog mastering, punchy transients',
    },
    {
      id: 'lofi-1',
      title: 'Rainy Tokyo Bedroom',
      genre: 'Lo-Fi Jazzhop',
      bpm: 82,
      key: '8B / C major',
      text: 'lo-fi hip hop, warm dusty rhodes electric piano chords, mellow upright bass, relaxed swing boom bap drums, crackling vinyl atmosphere, nostalgic cassette tape warmth, late night study vibe',
    },
    {
      id: 'afro-1',
      title: 'Sunset Sahara House',
      genre: 'Afro Melodic House',
      bpm: 122,
      key: '11B / A major',
      text: 'afro house, organic djembe and conga percussion, warm marimba plucks, deep sub pulse, spiritual melodic chords, sunset festival vibe, warm analog mixing',
    },
    {
      id: 'cinema-1',
      title: 'Interstellar Supernova',
      genre: 'Cinematic Orchestral',
      bpm: 90,
      key: '2A / D# minor',
      text: 'cinematic orchestral trailer, hybrid massive braam horns, thunderous taiko drums, rising suspense string ostinatos, epic heroic climax, hans zimmer style, blockbuster sound design',
    },
  ];

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/ai/embed-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: searchQuery,
          candidates: STUDIO_LIBRARY,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Search failed' }));
        throw new Error(err.error || 'Embedding search request failed');
      }

      const data = await res.json();
      setRankedResults(data.results);
    } catch (err: any) {
      setErrorMsg(err.message || 'Semantic search encountered an error.');
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="bg-[#12151c] border border-[#232938] rounded-2xl p-6 flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232938] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white">Gemini Embedding 2: Smart Semantic Style Search</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                gemini-embedding-2
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-0.5">
              Vector cosine similarity matching across studio acoustic styles, sound signatures, and Suno prompts
            </p>
          </div>
        </div>
      </div>

      {/* Query Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="Describe an acoustic vibe, groove, rhythm, or arrangement..."
            className="w-full bg-[#0a0c10] border border-[#232938] rounded-xl pl-9 pr-3 py-2.5 text-xs font-mono text-white focus:outline-none focus:border-amber-500"
          />
        </div>
        <button
          onClick={handleSearch}
          disabled={isSearching || !searchQuery.trim()}
          className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-semibold text-xs rounded-xl transition-all shadow-[0_0_12px_rgba(245,158,11,0.25)] disabled:opacity-40 flex items-center gap-2 whitespace-nowrap"
        >
          {isSearching ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" /> Vectorizing...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" /> Match Styles
            </>
          )}
        </button>
      </div>

      {errorMsg && (
        <div className="bg-red-500/10 border border-red-500/30 p-3 rounded-xl text-xs text-red-400 font-mono flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Results List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {(rankedResults || STUDIO_LIBRARY).map((item) => (
          <div
            key={item.id}
            className="bg-[#0a0c10] border border-[#232938] hover:border-neutral-600 rounded-xl p-4 flex flex-col gap-2.5 transition-colors"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-white">{item.title}</h4>
                <div className="text-[11px] font-mono text-neutral-400 mt-0.5">
                  {item.genre} · {item.bpm} BPM · {item.key}
                </div>
              </div>

              {item.similarityScore !== undefined && (
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  {Math.round(item.similarityScore * 100)}% Match
                </span>
              )}
            </div>

            <p className="text-[11px] text-neutral-300 font-mono line-clamp-2 leading-relaxed bg-[#12151c] p-2 rounded-lg border border-[#232938]">
              {item.text}
            </p>

            <div className="flex items-center justify-between pt-1 border-t border-[#181c26] mt-auto">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(item.text);
                  setCopiedId(item.id);
                  setTimeout(() => setCopiedId(null), 1500);
                }}
                className="text-[11px] font-mono text-neutral-400 hover:text-white flex items-center gap-1"
              >
                {copiedId === item.id ? <Check className="w-3 h-3 text-emerald-400" /> : null}
                {copiedId === item.id ? 'Copied' : 'Copy Prompt'}
              </button>

              {onSelectPrompt && (
                <button
                  onClick={() => onSelectPrompt(item.text)}
                  className="text-[11px] font-mono text-amber-400 hover:text-amber-300"
                >
                  Use in DAW
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
