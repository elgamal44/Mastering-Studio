import { BackendHealth, SunoPrompt } from '../types/audio';

const BACKEND_BASE = 'http://127.0.0.1:8000';

const DEFAULT_PROMPTS: SunoPrompt[] = [
  {
    id: 1,
    title: "Desert Mirage (Oud Trap Fusion)",
    genre: "Arabic Trap / Melodic Bass",
    bpm: 140,
    musical_key: "D minor",
    instruments: "Oud, Ney flute, 808 sub bass, crisp trap hi-hats, vocal chops",
    style_prompt: "arabic trap, melodic bass, acoustic egyptian oud lead, hypnotic ney flute, deep 808 sub, hard-hitting punchy kick, cinematic middle eastern textures, 140 bpm, modern club master",
    lyrics_structure: "[Intro - Ney solo & subtle sub]\n[Verse 1 - Acoustic Oud melody & rolling 808s]\n[Build-Up - Rapid snare rolls & Arabic vocal chants]\n[Drop - Massive distorted 808 & aggressive rhythm]\n[Outro - Fading oud echoes]",
    status: "Mastered",
    created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    id: 2,
    title: "Berlin Vault (Peak-Time Techno)",
    genre: "Peak Time / Driving Techno",
    bpm: 132,
    musical_key: "F minor",
    instruments: "Analog 909 kick, industrial rumble sub, modular synth bleeps, metallic ride cymbal",
    style_prompt: "peak time driving techno, 132 bpm, relentless warehouse kick drum, deep dark subterranean rumble bass, hypnotic acid 303 lead, industrial percussion, analog mastering, punchy transients",
    lyrics_structure: "[Intro - Heavy 4/4 kick & industrial reverb atmosphere]\n[Build - Rising resonance filter & 16th hats]\n[Drop - Full low-end impact & driving acid stab]\n[Breakdown - Atmospheric pad & filtered percussion]\n[Climax - Peak energy drop with modular shrieks]",
    status: "In Progress",
    created_at: new Date(Date.now() - 86400000 * 5).toISOString(),
  },
  {
    id: 3,
    title: "Neon Overdrive (Synthwave)",
    genre: "Synthwave / Darksynth",
    bpm: 118,
    musical_key: "A minor",
    instruments: "Analog poly synth, gated reverb snare, arpeggiated bass, electric guitar lead",
    style_prompt: "synthwave, 1984 retro darksynth, 118 bpm, huge gated snare, warm analog oberheim pads, fast running sequencer bassline, nostalgic 80s tape warmth, neon highway driving vibe",
    lyrics_structure: "[Verse 1]\nNeon signs reflecting on the wet asphalt\nSpeeding past the shadows of the skyline\n\n[Chorus]\nWe are electric in the midnight haze\nChasing the horizon through the laser maze",
    status: "Idea",
    created_at: new Date(Date.now() - 86400000 * 8).toISOString(),
  },
  {
    id: 4,
    title: "Midnight Tokyo Rain (Lo-Fi Jazzhop)",
    genre: "Lo-Fi Hip Hop / Chillhop",
    bpm: 82,
    musical_key: "Eb major",
    instruments: "Fender Rhodes electric piano, vinyl crackle, laid-back boom bap drum kit, upright bass",
    style_prompt: "lo-fi hip hop, warm mellow rhodes chords, dusty vinyl crackle, swing 82 bpm boom bap drum loop, deep upright double bass, rain ambiance in background, study chill beats, tape saturation",
    lyrics_structure: "[Intro - Gentle rain sounds & rhodes progression]\n[Main Groove - Boom bap drums enter with subtle bassline]\n[Bridge - Jazz saxophone solo with warm tape delay]\n[Outro - Slow fading vinyl crackle]",
    status: "Released",
    created_at: new Date(Date.now() - 86400000 * 14).toISOString(),
  },
];

class ApiClient {
  private localPrompts: SunoPrompt[] = [];

  constructor() {
    const saved = localStorage.getItem('eslam_studio_prompts');
    if (saved) {
      try {
        this.localPrompts = JSON.parse(saved);
      } catch {
        this.localPrompts = [...DEFAULT_PROMPTS];
      }
    } else {
      this.localPrompts = [...DEFAULT_PROMPTS];
      this.saveLocalPrompts();
    }
  }

  private saveLocalPrompts() {
    localStorage.setItem('eslam_studio_prompts', JSON.stringify(this.localPrompts));
  }

  async checkHealth(): Promise<BackendHealth> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${BACKEND_BASE}/api/health`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        return {
          status: 'ok',
          service: data.service,
          ffmpeg_installed: Boolean(data.ffmpeg_installed),
          details: data.details,
        };
      }
    } catch {
      // Backend is offline or unreachable
    }
    return {
      status: 'offline',
      ffmpeg_installed: false,
    };
  }

  async scanFolder(folderPath: string) {
    const res = await fetch(`${BACKEND_BASE}/api/scan-folder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder_path: folderPath }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to scan folder' }));
      throw new Error(err.detail || 'Scan failed');
    }
    return res.json();
  }

  async batchConvert(payload: {
    file_paths: string[];
    output_dir: string;
    target_format: 'wav' | 'flac' | 'mp3';
    sample_rate: number;
    normalize_lufs: number | null;
    trim_silence: boolean;
  }) {
    const res = await fetch(`${BACKEND_BASE}/api/batch-convert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Batch conversion failed' }));
      throw new Error(err.detail || 'Conversion failed');
    }
    return res.json();
  }

  async updateMetadata(payload: {
    tracks: Array<{
      file_path: string;
      title?: string;
      artist?: string;
      album?: string;
      genre?: string;
      bpm?: string;
      key?: string;
      camelot?: string;
      rename_template?: string;
    }>;
    global_rename_template?: string;
  }) {
    const res = await fetch(`${BACKEND_BASE}/api/update-metadata`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Metadata update failed' }));
      throw new Error(err.detail || 'Update failed');
    }
    return res.json();
  }

  async getPrompts(status?: string, search?: string): Promise<SunoPrompt[]> {
    try {
      const url = new URL(`${BACKEND_BASE}/api/prompts`);
      if (status && status !== 'All') url.searchParams.set('status', status);
      if (search) url.searchParams.set('search', search);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1800);
      const res = await fetch(url.toString(), { signal: controller.signal });
      clearTimeout(timeoutId);
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // Fallback to local storage
    }

    let filtered = [...this.localPrompts];
    if (status && status !== 'All') {
      filtered = filtered.filter(p => p.status === status);
    }
    if (search) {
      const s = search.toLowerCase();
      filtered = filtered.filter(
        p =>
          p.title.toLowerCase().includes(s) ||
          p.genre.toLowerCase().includes(s) ||
          p.style_prompt.toLowerCase().includes(s)
      );
    }
    return filtered;
  }

  async createPrompt(payload: Omit<SunoPrompt, 'id' | 'created_at'>): Promise<SunoPrompt> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${BACKEND_BASE}/api/prompts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // Fallback to local
    }

    const newPrompt: SunoPrompt = {
      ...payload,
      id: Date.now(),
      created_at: new Date().toISOString(),
    };
    this.localPrompts.unshift(newPrompt);
    this.saveLocalPrompts();
    return newPrompt;
  }

  async updatePrompt(promptId: number, payload: Partial<SunoPrompt>): Promise<SunoPrompt> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${BACKEND_BASE}/api/prompts/${promptId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // Fallback to local
    }

    const idx = this.localPrompts.findIndex(p => p.id === promptId);
    if (idx !== -1) {
      this.localPrompts[idx] = { ...this.localPrompts[idx], ...payload };
      this.saveLocalPrompts();
      return this.localPrompts[idx];
    }
    throw new Error('Prompt not found');
  }

  async deletePrompt(promptId: number): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${BACKEND_BASE}/api/prompts/${promptId}`, {
        method: 'DELETE',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        return true;
      }
    } catch {
      // Fallback to local
    }

    this.localPrompts = this.localPrompts.filter(p => p.id !== promptId);
    this.saveLocalPrompts();
    return true;
  }
}

export const api = new ApiClient();
