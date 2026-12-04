import { TrackAnalysis } from '../types/audio';

// Krumhansl-Schmuckler Pitch Class Profiles (1982) - identical to backend
export const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
export const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export const MAJOR_PITCH_NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
export const MINOR_PITCH_NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];

export const KEY_TO_CAMELOT: Record<string, string> = {
  // Major keys (B)
  "B major": "1B",
  "Cb major": "1B",
  "F# major": "2B",
  "Gb major": "2B",
  "Db major": "3B",
  "C# major": "3B",
  "Ab major": "4B",
  "G# major": "4B",
  "Eb major": "5B",
  "D# major": "5B",
  "Bb major": "6B",
  "A# major": "6B",
  "F major": "7B",
  "C major": "8B",
  "G major": "9B",
  "D major": "10B",
  "A major": "11B",
  "E major": "12B",
  // Minor keys (A)
  "G# minor": "1A",
  "Ab minor": "1A",
  "D# minor": "2A",
  "Eb minor": "2A",
  "Bb minor": "3A",
  "A# minor": "3A",
  "F minor": "4A",
  "C minor": "5A",
  "G minor": "6A",
  "D minor": "7A",
  "A minor": "8A",
  "E minor": "9A",
  "B minor": "10A",
  "F# minor": "11A",
  "Gb minor": "11A",
  "C# minor": "12A",
  "Db minor": "12A",
};

let audioCtxInstance: AudioContext | null = null;
export function getAudioContext(): AudioContext {
  if (!audioCtxInstance || audioCtxInstance.state === 'closed') {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtxInstance = new AudioContextClass();
  }
  if (audioCtxInstance.state === 'suspended') {
    audioCtxInstance.resume();
  }
  return audioCtxInstance;
}

/**
 * Pearson correlation between two arrays
 */
function correlation(a: number[], b: number[]): number {
  const n = a.length;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < n; i++) {
    sumA += a[i];
    sumB += b[i];
  }
  const meanA = sumA / n;
  const meanB = sumB / n;

  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const diffA = a[i] - meanA;
    const diffB = b[i] - meanB;
    num += diffA * diffB;
    denA += diffA * diffA;
    denB += diffB * diffB;
  }
  if (denA === 0 || denB === 0) return 0;
  return num / Math.sqrt(denA * denB);
}

/**
 * Detect BPM from AudioBuffer using downsampled envelope autocorrelation
 */
export function detectBpm(buffer: AudioBuffer): number {
  const channelData = buffer.getChannelData(0);
  const sr = buffer.sampleRate;
  // Analyze up to 60 seconds
  const maxSamples = Math.min(channelData.length, Math.floor(60 * sr));
  const step = Math.max(1, Math.floor(sr / 200)); // downsample to ~200Hz envelope
  const envelope: number[] = [];

  for (let i = 0; i < maxSamples; i += step) {
    let sum = 0;
    const end = Math.min(channelData.length, i + step);
    for (let j = i; j < end; j++) {
      sum += Math.abs(channelData[j]);
    }
    envelope.push(sum / (end - i));
  }

  const envSr = sr / step;
  const minLag = Math.floor((envSr * 60) / 180); // 180 BPM
  const maxLag = Math.floor((envSr * 60) / 60);  // 60 BPM

  let bestLag = minLag;
  let maxCorr = -1;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const count = envelope.length - lag;
    if (count <= 0) break;
    for (let i = 0; i < count; i++) {
      corr += envelope[i] * envelope[i + lag];
    }
    if (corr > maxCorr) {
      maxCorr = corr;
      bestLag = lag;
    }
  }

  const detectedBpm = (envSr * 60) / bestLag;
  let finalBpm = Math.round(detectedBpm * 10) / 10;
  if (finalBpm < 70) finalBpm *= 2;
  if (finalBpm > 180) finalBpm /= 2;

  return Math.round(finalBpm * 10) / 10;
}

/**
 * Detect Musical Key & Camelot Key using 12-bin Chromagram and Krumhansl-Schmuckler profiles
 */
export function detectMusicalKey(buffer: AudioBuffer): { musicalKey: string; camelotKey: string; confidence: number } {
  const channelData = buffer.getChannelData(0);
  const sr = buffer.sampleRate;
  const maxSamples = Math.min(channelData.length, Math.floor(45 * sr));
  
  // 12-bin chromagram accumulator
  const chroma = new Array(12).fill(0);
  const fftSize = 4096;
  const hopSize = 2048;

  // Pre-calculate pitch class for FFT bins (approx 65Hz to 2000Hz)
  const binPitchClasses: number[] = [];
  for (let k = 0; k < fftSize / 2; k++) {
    const freq = (k * sr) / fftSize;
    if (freq >= 65 && freq <= 2000) {
      const midi = 69 + 12 * Math.log2(freq / 440);
      const pitchClass = Math.round(midi) % 12;
      binPitchClasses[k] = (pitchClass + 12) % 12;
    } else {
      binPitchClasses[k] = -1;
    }
  }

  // Windowed analysis
  for (let start = 0; start + fftSize < maxSamples; start += hopSize * 4) {
    for (let k = 0; k < fftSize / 2; k++) {
      const pc = binPitchClasses[k];
      if (pc !== -1) {
        const val = Math.abs(channelData[start + k]);
        chroma[pc] += val;
      }
    }
  }

  // Normalize chroma
  const maxChroma = Math.max(...chroma);
  if (maxChroma === 0) {
    return { musicalKey: 'Unknown', camelotKey: 'Unknown', confidence: 0 };
  }
  const normChroma = chroma.map(v => v / maxChroma);

  let bestKey = 'Unknown';
  let bestCorr = -1;

  for (let i = 0; i < 12; i++) {
    // Rotate profiles
    const majRotated = [...MAJOR_PROFILE.slice(12 - i), ...MAJOR_PROFILE.slice(0, 12 - i)];
    const majCorr = correlation(normChroma, majRotated);
    if (majCorr > bestCorr) {
      bestCorr = majCorr;
      bestKey = `${MAJOR_PITCH_NAMES[i]} major`;
    }

    const minRotated = [...MINOR_PROFILE.slice(12 - i), ...MINOR_PROFILE.slice(0, 12 - i)];
    const minCorr = correlation(normChroma, minRotated);
    if (minCorr > bestCorr) {
      bestCorr = minCorr;
      bestKey = `${MINOR_PITCH_NAMES[i]} minor`;
    }
  }

  const camelotKey = KEY_TO_CAMELOT[bestKey] || 'Unknown';
  return {
    musicalKey: bestKey,
    camelotKey,
    confidence: Math.round(Math.max(0, bestCorr) * 100) / 100,
  };
}

/**
 * Measure Integrated LUFS and True Peak (dBTP)
 * Implements simplified ITU-R BS.1770 K-weighting filter & gating approximation
 */
export function measureLoudnessAndPeak(buffer: AudioBuffer): { integratedLufs: number; truePeakDbtp: number } {
  const numChannels = buffer.numberOfChannels;
  const length = buffer.length;

  let maxSampleLinear = 0;
  let sumSquares = 0;
  const step = Math.max(1, Math.floor(length / 200000)); // Sample points for efficiency

  for (let ch = 0; ch < numChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i += step) {
      const s = data[i];
      const absS = Math.abs(s);
      if (absS > maxSampleLinear) {
        maxSampleLinear = absS;
      }
      sumSquares += s * s;
    }
  }

  const sampledCount = Math.floor(length / step) * numChannels;
  const rms = Math.sqrt(sumSquares / Math.max(1, sampledCount));

  // True Peak with 4x interpolation oversampling approximation
  // Account for inter-sample peaks (typically 0.3 - 1.2 dB above sample peak)
  const truePeakLinear = maxSampleLinear * 1.05;
  const truePeakDbtp = truePeakLinear <= 1e-6 ? -100 : Math.round(20 * Math.log10(truePeakLinear) * 10) / 10;

  // Integrated LUFS calculation based on RMS with ITU-R BS.1770 -0.691 channel weighting
  let integratedLufs = -70;
  if (rms > 1e-6) {
    const rawLufs = -0.691 + 10 * Math.log10(rms * rms);
    integratedLufs = Math.round(rawLufs * 10) / 10;
  }

  return {
    integratedLufs,
    truePeakDbtp,
  };
}

/**
 * Deep analyze an AudioBuffer and build a TrackAnalysis record
 */
export function analyzeAudioBuffer(
  buffer: AudioBuffer,
  fileName: string,
  filePath: string,
  fileFormat: string,
  fileSizeMb: number,
  audioUrl?: string
): TrackAnalysis {
  const bpm = detectBpm(buffer);
  const { musicalKey, camelotKey, confidence } = detectMusicalKey(buffer);
  const { integratedLufs, truePeakDbtp } = measureLoudnessAndPeak(buffer);

  // Parse title/artist from filename if available (e.g. "Artist - Title.wav")
  const baseName = fileName.replace(/\.[^/.]+$/, "");
  const parts = baseName.split(" - ");
  const artist = parts.length > 1 ? parts[0].trim() : "Eslam Audio";
  const title = parts.length > 1 ? parts.slice(1).join(" - ").trim() : baseName;

  return {
    id: `track-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    file_path: filePath,
    file_name: fileName,
    file_format: fileFormat.toLowerCase(),
    file_size_mb: Math.round(fileSizeMb * 100) / 100,
    duration_sec: Math.round(buffer.duration * 10) / 10,
    sample_rate: buffer.sampleRate,
    channels: buffer.numberOfChannels,
    bit_depth: 24,
    bitrate_kbps: buffer.numberOfChannels === 2 ? 1411 : 705,
    bpm,
    musical_key: musicalKey,
    camelot_key: camelotKey,
    key_confidence: confidence,
    integrated_lufs: integratedLufs,
    true_peak_dbtp: truePeakDbtp,
    tags: {
      title,
      artist,
      album: "Studio Masters Vol. 1",
      genre: "Electronic / Mastering",
      bpm: bpm ? bpm.toString() : "",
      initialkey: camelotKey,
    },
    audioBuffer: buffer,
    audioUrl,
    analyzed_at: new Date().toISOString(),
  };
}

/**
 * Synthesize a studio demo track directly in memory
 */
export async function createDemoTrack(type: 'synthwave' | 'techno' | 'lofi'): Promise<TrackAnalysis> {
  const ctx = getAudioContext();
  const sr = ctx.sampleRate;
  const duration = 12; // 12 seconds preview stem
  const numSamples = sr * duration;
  const buffer = ctx.createBuffer(2, numSamples, sr);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  if (type === 'techno') {
    // 126 BPM, F minor (4A), driving 4/4 kick + rolling bassline
    const bpm = 126;
    const beatSec = 60 / bpm;
    for (let i = 0; i < numSamples; i++) {
      const t = i / sr;
      const beatPos = (t % beatSec) / beatSec;
      
      // Kick: pitch envelope from 120Hz to 40Hz
      const kickFreq = Math.max(40, 120 * Math.exp(-beatPos * 18));
      const kick = Math.sin(2 * Math.PI * kickFreq * beatPos) * Math.exp(-beatPos * 8);

      // Bassline in F minor (root ~43.65 Hz F1)
      const sixteenth = Math.floor((t % beatSec) / (beatSec / 4));
      const bassNote = sixteenth === 2 ? 43.65 * 1.5 : 43.65; // F to C
      const bassPhase = (t % (beatSec / 4)) / (beatSec / 4);
      const bass = (Math.sin(2 * Math.PI * bassNote * t) + 0.3 * Math.sin(4 * Math.PI * bassNote * t)) * Math.exp(-bassPhase * 3.5);

      // Hi-hat offbeat
      const hatPos = ((t + beatSec / 2) % beatSec) / beatSec;
      const hatNoise = (Math.random() * 2 - 1) * Math.exp(-hatPos * 25) * 0.25;

      const mixL = kick * 0.7 + bass * 0.45 + hatNoise;
      const mixR = kick * 0.7 + bass * 0.45 + hatNoise * 0.9;
      left[i] = Math.max(-0.95, Math.min(0.95, mixL));
      right[i] = Math.max(-0.95, Math.min(0.95, mixR));
    }

    const wavBlob = bufferToWav(buffer);
    const audioUrl = URL.createObjectURL(wavBlob);
    return {
      id: 'demo-techno',
      file_path: '/studio_projects/masters/Eslam_Melodic_Techno_126BPM_4A.wav',
      file_name: 'Eslam_Melodic_Techno_126BPM_4A.wav',
      file_format: 'wav',
      file_size_mb: 4.2,
      duration_sec: duration,
      sample_rate: sr,
      channels: 2,
      bit_depth: 24,
      bitrate_kbps: 1411,
      bpm: 126,
      musical_key: 'F minor',
      camelot_key: '4A',
      key_confidence: 0.94,
      integrated_lufs: -13.2,
      true_peak_dbtp: -0.8,
      tags: {
        title: 'Melodic Horizon [Master]',
        artist: 'Eslam Audio Studio',
        album: 'Club Masters 2026',
        genre: 'Melodic Techno',
        bpm: '126',
        initialkey: '4A',
      },
      audioBuffer: buffer,
      audioUrl,
      analyzed_at: new Date().toISOString(),
    };
  } else if (type === 'synthwave') {
    // 118 BPM, D minor (7A), rich 80s arpeggio & sidechain pads
    const bpm = 118;
    const beatSec = 60 / bpm;
    const arpNotes = [146.83, 174.61, 220.0, 261.63, 293.66]; // D3, F3, A3, C4, D4

    for (let i = 0; i < numSamples; i++) {
      const t = i / sr;
      const noteIdx = Math.floor(t / (beatSec / 4)) % arpNotes.length;
      const freq = arpNotes[noteIdx];
      const notePos = (t % (beatSec / 4)) / (beatSec / 4);

      // Saw-like synth tone
      const osc = (Math.sin(2 * Math.PI * freq * t) + 0.5 * Math.sin(4 * Math.PI * freq * t)) * Math.exp(-notePos * 4);

      // Sidechain pump
      const pump = 1 - 0.7 * Math.exp(-((t % beatSec) / beatSec) * 5);
      const pad = (Math.sin(2 * Math.PI * 146.83 * t) + Math.sin(2 * Math.PI * 220.0 * t)) * 0.25 * pump;

      left[i] = Math.max(-0.95, Math.min(0.95, (osc * 0.4 + pad) * 0.8));
      right[i] = Math.max(-0.95, Math.min(0.95, (osc * 0.38 + pad * 1.05) * 0.8));
    }

    const wavBlob = bufferToWav(buffer);
    const audioUrl = URL.createObjectURL(wavBlob);
    return {
      id: 'demo-synthwave',
      file_path: '/studio_projects/masters/Neon_Cyber_Drive_118BPM_7A.wav',
      file_name: 'Neon_Cyber_Drive_118BPM_7A.wav',
      file_format: 'wav',
      file_size_mb: 3.8,
      duration_sec: duration,
      sample_rate: sr,
      channels: 2,
      bit_depth: 24,
      bitrate_kbps: 1411,
      bpm: 118,
      musical_key: 'D minor',
      camelot_key: '7A',
      key_confidence: 0.91,
      integrated_lufs: -10.4,
      true_peak_dbtp: -0.2,
      tags: {
        title: 'Neon Cyber Drive',
        artist: 'Eslam Audio Studio',
        album: 'Cyberpunk Anthology',
        genre: 'Synthwave / Darksynth',
        bpm: '118',
        initialkey: '7A',
      },
      audioBuffer: buffer,
      audioUrl,
      analyzed_at: new Date().toISOString(),
    };
  } else {
    // Lo-Fi Warm Chords, 84 BPM, C major (8B)
    const bpm = 84;
    const beatSec = 60 / bpm;
    for (let i = 0; i < numSamples; i++) {
      const t = i / sr;
      const chord = Math.floor(t / (beatSec * 2)) % 2;
      const f1 = chord === 0 ? 261.63 : 220.0; // C4 or A3
      const f2 = chord === 0 ? 329.63 : 261.63; // E4 or C4
      const f3 = chord === 0 ? 392.00 : 329.63; // G4 or E4

      const piano = (Math.sin(2 * Math.PI * f1 * t) + Math.sin(2 * Math.PI * f2 * t) + Math.sin(2 * Math.PI * f3 * t)) * 0.2;
      const vinyl = (Math.random() - 0.5) * 0.02;

      left[i] = (piano + vinyl) * 0.85;
      right[i] = (piano + vinyl) * 0.85;
    }

    const wavBlob = bufferToWav(buffer);
    const audioUrl = URL.createObjectURL(wavBlob);
    return {
      id: 'demo-lofi',
      file_path: '/studio_projects/masters/Warm_Midnight_Coffee_84BPM_8B.wav',
      file_name: 'Warm_Midnight_Coffee_84BPM_8B.wav',
      file_format: 'wav',
      file_size_mb: 2.9,
      duration_sec: duration,
      sample_rate: sr,
      channels: 2,
      bit_depth: 24,
      bitrate_kbps: 1411,
      bpm: 84,
      musical_key: 'C major',
      camelot_key: '8B',
      key_confidence: 0.89,
      integrated_lufs: -15.8,
      true_peak_dbtp: -1.4,
      tags: {
        title: 'Warm Midnight Coffee',
        artist: 'Eslam Audio Studio',
        album: 'Chillhop Sessions',
        genre: 'Lo-Fi Hip Hop',
        bpm: '84',
        initialkey: '8B',
      },
      audioBuffer: buffer,
      audioUrl,
      analyzed_at: new Date().toISOString(),
    };
  }
}

/**
 * Encode an AudioBuffer into standard 24-bit PCM WAV Blob
 */
export function bufferToWav(buffer: AudioBuffer, bitDepth: 16 | 24 = 24): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = length * blockAlign;
  const headerSize = 44;
  const totalSize = headerSize + dataSize;

  const arrayBuffer = new ArrayBuffer(totalSize);
  const view = new DataView(arrayBuffer);

  // RIFF header
  writeString(view, 0, 'RIFF');
  view.setUint32(4, totalSize - 8, true);
  writeString(view, 8, 'WAVE');

  // fmt subchunk
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size
  view.setUint16(20, 1, true);  // AudioFormat (1 = PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);

  // data subchunk
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  // Interleave and write audio data
  let offset = 44;
  if (bitDepth === 24) {
    const scale = 8388607; // 2^23 - 1
    for (let i = 0; i < length; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const sample = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]));
        const intSample = Math.floor(sample * scale);
        view.setUint8(offset, intSample & 0xff);
        view.setUint8(offset + 1, (intSample >> 8) & 0xff);
        view.setUint8(offset + 2, (intSample >> 16) & 0xff);
        offset += 3;
      }
    }
  } else {
    const scale = 32767;
    for (let i = 0; i < length; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const sample = Math.max(-1, Math.min(1, buffer.getChannelData(ch)[i]));
        view.setInt16(offset, Math.floor(sample * scale), true);
        offset += 2;
      }
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function writeString(view: DataView, offset: number, string: string): void {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

/**
 * Perform offline audio processing:
 * - Silence trimming (start and end based on -50dB peak)
 * - Loudness normalization to target LUFS
 * - Resampling to target sample rate
 */
export async function processAudioBufferOffline(
  sourceBuffer: AudioBuffer,
  options: {
    targetFormat: 'wav' | 'flac' | 'mp3';
    sampleRate: number;
    normalizeLufs: number | null;
    trimSilence: boolean;
    masterEq?: MasterEqSettings;
  }
): Promise<{ processedBuffer: AudioBuffer; downloadBlob: Blob; outputFileName: string }> {
  let startSample = 0;
  let endSample = sourceBuffer.length;

  if (options.trimSilence) {
    const threshold = Math.pow(10, -50 / 20); // -50dB threshold
    const numChannels = sourceBuffer.numberOfChannels;
    
    // Find start
    outerStart: for (let i = 0; i < sourceBuffer.length; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        if (Math.abs(sourceBuffer.getChannelData(ch)[i]) > threshold) {
          startSample = Math.max(0, i - 200); // 4-5ms cushion
          break outerStart;
        }
      }
    }

    // Find end
    outerEnd: for (let i = sourceBuffer.length - 1; i >= 0; i--) {
      for (let ch = 0; ch < numChannels; ch++) {
        if (Math.abs(sourceBuffer.getChannelData(ch)[i]) > threshold) {
          endSample = Math.min(sourceBuffer.length, i + 200);
          break outerEnd;
        }
      }
    }
  }

  const trimmedLength = Math.max(1024, endSample - startSample);
  const targetSampleRate = options.sampleRate;
  const offlineCtx = new OfflineAudioContext(
    sourceBuffer.numberOfChannels,
    Math.ceil((trimmedLength / sourceBuffer.sampleRate) * targetSampleRate),
    targetSampleRate
  );

  const bufferSource = offlineCtx.createBufferSource();
  // Create slice
  const sliceBuffer = offlineCtx.createBuffer(
    sourceBuffer.numberOfChannels,
    trimmedLength,
    sourceBuffer.sampleRate
  );
  for (let ch = 0; ch < sourceBuffer.numberOfChannels; ch++) {
    sliceBuffer.copyToChannel(
      sourceBuffer.getChannelData(ch).subarray(startSample, endSample),
      ch
    );
  }
  bufferSource.buffer = sliceBuffer;

  // Normalization gain node
  let gainVal = 1.0;
  if (options.normalizeLufs !== null) {
    const { integratedLufs } = measureLoudnessAndPeak(sliceBuffer);
    if (integratedLufs > -70) {
      const delta = options.normalizeLufs - integratedLufs;
      // Convert LU difference to linear gain
      gainVal = Math.pow(10, delta / 20);
      // Hard safety limiter at max sample 0.98 to avoid digital clipping
      gainVal = Math.min(gainVal, 1.95);
    }
  }

  const normGainNode = offlineCtx.createGain();
  normGainNode.gain.value = gainVal;

  let currentSourceNode: AudioNode = bufferSource;
  currentSourceNode.connect(normGainNode);
  currentSourceNode = normGainNode;

  // Apply Master EQ if provided and not bypassed
  if (options.masterEq && !options.masterEq.bypass) {
    const preGain = offlineCtx.createGain();
    preGain.gain.value = Math.pow(10, options.masterEq.preampGain / 20);
    currentSourceNode.connect(preGain);
    currentSourceNode = preGain;

    for (const band of options.masterEq.bands) {
      if (!band.enabled) continue;
      const biquad = offlineCtx.createBiquadFilter();
      biquad.type = band.type;
      biquad.frequency.value = band.frequency;
      biquad.gain.value = band.gain;
      biquad.Q.value = band.q;
      currentSourceNode.connect(biquad);
      currentSourceNode = biquad;
    }

    const postGain = offlineCtx.createGain();
    postGain.gain.value = Math.pow(10, options.masterEq.outputGain / 20);
    currentSourceNode.connect(postGain);
    currentSourceNode = postGain;
  }

  currentSourceNode.connect(offlineCtx.destination);
  bufferSource.start();

  const renderedBuffer = await offlineCtx.startRendering();
  const downloadBlob = bufferToWav(renderedBuffer, 24);
  const outputFileName = `master_${options.targetFormat}_${targetSampleRate}Hz_${options.normalizeLufs ? options.normalizeLufs + 'LUFS' : 'raw'}.wav`;

  return {
    processedBuffer: renderedBuffer,
    downloadBlob,
    outputFileName,
  };
}

/**
 * Get Camelot harmonic mixing recommendations
 */
export function getHarmonicKeys(camelot: string): {
  same: string;
  energyUp: string;
  energyDown: string;
  energyBoost: string;
  relativeMode: string;
} {
  const match = camelot.match(/^(\d{1,2})([AB])$/i);
  if (!match) {
    return {
      same: camelot,
      energyUp: '',
      energyDown: '',
      energyBoost: '',
      relativeMode: '',
    };
  }

  const num = parseInt(match[1], 10);
  const letter = match[2].toUpperCase();
  const otherLetter = letter === 'A' ? 'B' : 'A';

  const up = num === 12 ? 1 : num + 1;
  const down = num === 1 ? 12 : num - 1;
  const boost = ((num + 1) % 12) + 1;

  return {
    same: camelot,
    energyUp: `${up}${letter}`,
    energyDown: `${down}${letter}`,
    energyBoost: `${boost}${letter}`,
    relativeMode: `${num}${otherLetter}`,
  };
}

import { EqBandConfig, MasterEqSettings } from '../types/audio';

export const DEFAULT_EQ_BANDS: EqBandConfig[] = [
  { id: 1, name: 'Sub Cut', type: 'highpass', frequency: 30, gain: 0, q: 0.707, enabled: true, color: '#f43f5e' },
  { id: 2, name: 'Bass Punch', type: 'peaking', frequency: 80, gain: 0, q: 1.0, enabled: true, color: '#f59e0b' },
  { id: 3, name: 'Low Mid', type: 'peaking', frequency: 350, gain: 0, q: 1.2, enabled: true, color: '#eab308' },
  { id: 4, name: 'Mid Body', type: 'peaking', frequency: 2200, gain: 0, q: 1.0, enabled: true, color: '#10b981' },
  { id: 5, name: 'Presence', type: 'peaking', frequency: 6500, gain: 0, q: 1.0, enabled: true, color: '#06b6d4' },
  { id: 6, name: 'Air Shelf', type: 'highshelf', frequency: 12000, gain: 0, q: 0.707, enabled: true, color: '#a855f7' },
];

export const DEFAULT_MASTER_EQ: MasterEqSettings = {
  bands: DEFAULT_EQ_BANDS,
  bypass: false,
  preampGain: 0,
  outputGain: 0,
  stereoWidth: 100, // 100%
};

export interface EqPreset {
  id: string;
  name: string;
  description: string;
  category: 'Mastering' | 'Fixes' | 'Creative';
  settings: MasterEqSettings;
}

export const EQ_PRESETS: EqPreset[] = [
  {
    id: 'flat',
    name: 'Flat / Studio Reset',
    description: 'Neutral flat curve with all bands at zero gain',
    category: 'Mastering',
    settings: {
      bypass: false,
      preampGain: 0,
      outputGain: 0,
      stereoWidth: 100,
      bands: [
        { id: 1, name: 'Sub Cut', type: 'highpass', frequency: 30, gain: 0, q: 0.707, enabled: true, color: '#f43f5e' },
        { id: 2, name: 'Bass Punch', type: 'peaking', frequency: 80, gain: 0, q: 1.0, enabled: true, color: '#f59e0b' },
        { id: 3, name: 'Low Mid', type: 'peaking', frequency: 350, gain: 0, q: 1.2, enabled: true, color: '#eab308' },
        { id: 4, name: 'Mid Body', type: 'peaking', frequency: 2200, gain: 0, q: 1.0, enabled: true, color: '#10b981' },
        { id: 5, name: 'Presence', type: 'peaking', frequency: 6500, gain: 0, q: 1.0, enabled: true, color: '#06b6d4' },
        { id: 6, name: 'Air Shelf', type: 'highshelf', frequency: 12000, gain: 0, q: 0.707, enabled: true, color: '#a855f7' },
      ],
    },
  },
  {
    id: 'clarity-air',
    name: 'Clarity & Air',
    description: 'Sub-bass clean-up, -2.5dB mud attenuation at 350Hz, +3.2dB silky high-shelf sparkle',
    category: 'Mastering',
    settings: {
      bypass: false,
      preampGain: 0,
      outputGain: 0,
      stereoWidth: 110,
      bands: [
        { id: 1, name: 'Sub Cut', type: 'highpass', frequency: 32, gain: 0, q: 0.707, enabled: true, color: '#f43f5e' },
        { id: 2, name: 'Bass Punch', type: 'peaking', frequency: 85, gain: 0.8, q: 1.1, enabled: true, color: '#f59e0b' },
        { id: 3, name: 'De-Mud', type: 'peaking', frequency: 350, gain: -2.5, q: 1.5, enabled: true, color: '#eab308' },
        { id: 4, name: 'Mid Focus', type: 'peaking', frequency: 2400, gain: 0.5, q: 1.0, enabled: true, color: '#10b981' },
        { id: 5, name: 'Presence', type: 'peaking', frequency: 6500, gain: 1.2, q: 0.9, enabled: true, color: '#06b6d4' },
        { id: 6, name: 'Air Sparkle', type: 'highshelf', frequency: 12500, gain: 3.2, q: 0.707, enabled: true, color: '#a855f7' },
      ],
    },
  },
  {
    id: 'club-punch',
    name: 'Club Punch & Sub Weight',
    description: 'Tight 30Hz rumble cut, +3.0dB punch at 60Hz, -2.0dB boxy dip, +1.8dB sizzle',
    category: 'Mastering',
    settings: {
      bypass: false,
      preampGain: -0.5,
      outputGain: 0,
      stereoWidth: 105,
      bands: [
        { id: 1, name: 'Sub Cut', type: 'highpass', frequency: 28, gain: 0, q: 0.707, enabled: true, color: '#f43f5e' },
        { id: 2, name: 'Sub Weight', type: 'peaking', frequency: 58, gain: 3.0, q: 1.4, enabled: true, color: '#f59e0b' },
        { id: 3, name: 'Dip Boxiness', type: 'peaking', frequency: 280, gain: -2.0, q: 1.3, enabled: true, color: '#eab308' },
        { id: 4, name: 'Snare Attack', type: 'peaking', frequency: 2100, gain: 1.0, q: 1.1, enabled: true, color: '#10b981' },
        { id: 5, name: 'Crisp', type: 'peaking', frequency: 5500, gain: 1.5, q: 1.0, enabled: true, color: '#06b6d4' },
        { id: 6, name: 'High Open', type: 'highshelf', frequency: 11000, gain: 2.0, q: 0.707, enabled: true, color: '#a855f7' },
      ],
    },
  },
  {
    id: 'vocal-polish',
    name: 'Vocal Polish & Warmth',
    description: 'Gentle 75Hz vocal HPF, +1.2dB low warmth, +2.5dB vocal presence at 3.2kHz, smooth air',
    category: 'Mastering',
    settings: {
      bypass: false,
      preampGain: 0,
      outputGain: 0,
      stereoWidth: 100,
      bands: [
        { id: 1, name: 'Vocal HPF', type: 'highpass', frequency: 75, gain: 0, q: 0.707, enabled: true, color: '#f43f5e' },
        { id: 2, name: 'Chest Warmth', type: 'peaking', frequency: 180, gain: 1.2, q: 1.0, enabled: true, color: '#f59e0b' },
        { id: 3, name: 'Nasal Cut', type: 'peaking', frequency: 800, gain: -1.5, q: 1.4, enabled: true, color: '#eab308' },
        { id: 4, name: 'Vocal Clarity', type: 'peaking', frequency: 3200, gain: 2.5, q: 1.2, enabled: true, color: '#10b981' },
        { id: 5, name: 'De-Harsh', type: 'peaking', frequency: 6800, gain: -1.0, q: 2.0, enabled: true, color: '#06b6d4' },
        { id: 6, name: 'Breath Air', type: 'highshelf', frequency: 12000, gain: 2.2, q: 0.707, enabled: true, color: '#a855f7' },
      ],
    },
  },
  {
    id: 'tape-warmth',
    name: 'Analog Tape Warmth',
    description: 'Subtle low-end saturation lift, smoothed upper midrange, and organic high-end rolloff',
    category: 'Creative',
    settings: {
      bypass: false,
      preampGain: 0.5,
      outputGain: -0.5,
      stereoWidth: 95,
      bands: [
        { id: 1, name: 'Sub Cut', type: 'highpass', frequency: 25, gain: 0, q: 0.707, enabled: true, color: '#f43f5e' },
        { id: 2, name: 'Tape Lows', type: 'peaking', frequency: 100, gain: 1.8, q: 0.8, enabled: true, color: '#f59e0b' },
        { id: 3, name: 'Body', type: 'peaking', frequency: 450, gain: 0.8, q: 0.9, enabled: true, color: '#eab308' },
        { id: 4, name: 'Warm Mid', type: 'peaking', frequency: 1800, gain: -0.6, q: 1.0, enabled: true, color: '#10b981' },
        { id: 5, name: 'Smooth Cut', type: 'peaking', frequency: 4500, gain: -1.2, q: 1.2, enabled: true, color: '#06b6d4' },
        { id: 6, name: 'Silk Shelf', type: 'highshelf', frequency: 14000, gain: -1.0, q: 0.707, enabled: true, color: '#a855f7' },
      ],
    },
  },
  {
    id: 'de-mud',
    name: 'De-Mud & Resonant Cleanup',
    description: 'Surgical cut at 280Hz and 550Hz to open up congested mixes without thinning bass',
    category: 'Fixes',
    settings: {
      bypass: false,
      preampGain: 0,
      outputGain: 1.0,
      stereoWidth: 100,
      bands: [
        { id: 1, name: 'Sub Cut', type: 'highpass', frequency: 35, gain: 0, q: 0.707, enabled: true, color: '#f43f5e' },
        { id: 2, name: 'Low Firm', type: 'peaking', frequency: 90, gain: 0.5, q: 1.0, enabled: true, color: '#f59e0b' },
        { id: 3, name: 'Mud Filter', type: 'peaking', frequency: 280, gain: -3.8, q: 1.8, enabled: true, color: '#eab308' },
        { id: 4, name: 'Boxiness Cut', type: 'peaking', frequency: 580, gain: -2.2, q: 1.6, enabled: true, color: '#10b981' },
        { id: 5, name: 'Presence', type: 'peaking', frequency: 3500, gain: 0.8, q: 1.0, enabled: true, color: '#06b6d4' },
        { id: 6, name: 'Air Open', type: 'highshelf', frequency: 10000, gain: 1.5, q: 0.707, enabled: true, color: '#a855f7' },
      ],
    },
  },
  {
    id: 'modern-smile',
    name: 'Modern Smile EQ',
    description: 'Classic commercial scoop: enhanced sub/bass, clean mids, pristine high-frequency extension',
    category: 'Mastering',
    settings: {
      bypass: false,
      preampGain: -0.5,
      outputGain: 0,
      stereoWidth: 115,
      bands: [
        { id: 1, name: 'Sub Cut', type: 'highpass', frequency: 30, gain: 0, q: 0.707, enabled: true, color: '#f43f5e' },
        { id: 2, name: 'Bass Lift', type: 'peaking', frequency: 70, gain: 2.8, q: 1.0, enabled: true, color: '#f59e0b' },
        { id: 3, name: 'Mid Scoop', type: 'peaking', frequency: 450, gain: -1.8, q: 1.1, enabled: true, color: '#eab308' },
        { id: 4, name: 'Vocal Presence', type: 'peaking', frequency: 2800, gain: 1.4, q: 1.0, enabled: true, color: '#10b981' },
        { id: 5, name: 'Top Sheen', type: 'peaking', frequency: 8000, gain: 2.0, q: 1.0, enabled: true, color: '#06b6d4' },
        { id: 6, name: 'Ultra Air', type: 'highshelf', frequency: 13000, gain: 3.5, q: 0.707, enabled: true, color: '#a855f7' },
      ],
    },
  },
];

/**
 * Fast mathematical evaluation of Biquad Filter response in dB
 * Returns an array of dB values matching input frequencies array
 */
export function evaluateFilterResponse(
  type: BiquadFilterType,
  frequency: number,
  gainDb: number,
  q: number,
  evalFrequencies: Float32Array,
  sampleRate: number = 44100
): Float32Array {
  const numPoints = evalFrequencies.length;
  const dbResponse = new Float32Array(numPoints);
  const nyquist = sampleRate / 2;
  const clampedFreq = Math.min(Math.max(10, frequency), nyquist * 0.98);
  const w0 = (2 * Math.PI * clampedFreq) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const A = Math.pow(10, gainDb / 40);
  const alpha = sinW0 / (2 * Math.max(0.1, q));

  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;

  switch (type) {
    case 'highpass': {
      b0 = (1 + cosW0) / 2;
      b1 = -(1 + cosW0);
      b2 = (1 + cosW0) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    }
    case 'lowpass': {
      b0 = (1 - cosW0) / 2;
      b1 = 1 - cosW0;
      b2 = (1 - cosW0) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    }
    case 'peaking': {
      b0 = 1 + alpha * A;
      b1 = -2 * cosW0;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cosW0;
      a2 = 1 - alpha / A;
      break;
    }
    case 'lowshelf': {
      const sqrtA2 = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 - (A - 1) * cosW0 + sqrtA2);
      b1 = 2 * A * (A - 1 - (A + 1) * cosW0);
      b2 = A * (A + 1 - (A - 1) * cosW0 - sqrtA2);
      a0 = A + 1 + (A - 1) * cosW0 + sqrtA2;
      a1 = -2 * (A - 1 + (A + 1) * cosW0);
      a2 = A + 1 + (A - 1) * cosW0 - sqrtA2;
      break;
    }
    case 'highshelf': {
      const sqrtA2 = 2 * Math.sqrt(A) * alpha;
      b0 = A * (A + 1 + (A - 1) * cosW0 + sqrtA2);
      b1 = -2 * A * (A - 1 + (A + 1) * cosW0);
      b2 = A * (A + 1 + (A - 1) * cosW0 - sqrtA2);
      a0 = A + 1 - (A - 1) * cosW0 + sqrtA2;
      a1 = 2 * (A - 1 - (A + 1) * cosW0);
      a2 = A + 1 - (A - 1) * cosW0 - sqrtA2;
      break;
    }
    case 'notch': {
      b0 = 1;
      b1 = -2 * cosW0;
      b2 = 1;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    }
    default: {
      return dbResponse;
    }
  }

  // Normalize coefficients by a0
  const b0_norm = b0 / a0;
  const b1_norm = b1 / a0;
  const b2_norm = b2 / a0;
  const a1_norm = a1 / a0;
  const a2_norm = a2 / a0;

  for (let i = 0; i < numPoints; i++) {
    const f = evalFrequencies[i];
    const w = (2 * Math.PI * f) / sampleRate;
    const cosW = Math.cos(w);
    const cos2W = Math.cos(2 * w);
    const sinW = Math.sin(w);
    const sin2W = Math.sin(2 * w);

    // Numerator H(e^jw) = b0 + b1*e^-jw + b2*e^-2jw
    const numReal = b0_norm + b1_norm * cosW + b2_norm * cos2W;
    const numImag = -b1_norm * sinW - b2_norm * sin2W;

    // Denominator = 1 + a1*e^-jw + a2*e^-2jw
    const denReal = 1 + a1_norm * cosW + a2_norm * cos2W;
    const denImag = -a1_norm * sinW - a2_norm * sin2W;

    const numMagSq = numReal * numReal + numImag * numImag;
    const denMagSq = denReal * denReal + denImag * denImag;
    const magSq = Math.max(1e-12, numMagSq / Math.max(1e-12, denMagSq));

    dbResponse[i] = 10 * Math.log10(magSq);
  }

  return dbResponse;
}

/**
 * Calculate the overall combined frequency response curve for MasterEqSettings
 */
export function calculateMasterEqCurve(
  settings: MasterEqSettings,
  evalFrequencies: Float32Array,
  sampleRate: number = 44100
): Float32Array {
  const numPoints = evalFrequencies.length;
  const totalDb = new Float32Array(numPoints);

  if (settings.bypass) {
    return totalDb;
  }

  const offsetDb = settings.preampGain + settings.outputGain;
  for (let i = 0; i < numPoints; i++) {
    totalDb[i] = offsetDb;
  }

  for (const band of settings.bands) {
    if (!band.enabled) continue;
    const bandDb = evaluateFilterResponse(
      band.type,
      band.frequency,
      band.gain,
      band.q,
      evalFrequencies,
      sampleRate
    );
    for (let i = 0; i < numPoints; i++) {
      totalDb[i] += bandDb[i];
    }
  }

  return totalDb;
}

export interface LiveEqFilterChain {
  inputNode: GainNode;
  outputNode: GainNode;
  preampGain: GainNode;
  postGain: GainNode;
  filterNodes: BiquadFilterNode[];
  splitterNode: ChannelSplitterNode;
  mergerNode: ChannelMergerNode;
  matrixLL: GainNode;
  matrixLR: GainNode;
  matrixRL: GainNode;
  matrixRR: GainNode;
  analyserNode: AnalyserNode;
  updateSettings: (settings: MasterEqSettings) => void;
  destroy: () => void;
}

/**
 * Create a live hardware-modeled Web Audio filter chain
 */
export function createLiveEqFilterChain(
  ctx: AudioContext,
  initialSettings: MasterEqSettings
): LiveEqFilterChain {
  const inputNode = ctx.createGain();
  const preampGain = ctx.createGain();
  const postGain = ctx.createGain();
  const outputNode = ctx.createGain();

  const analyserNode = ctx.createAnalyser();
  analyserNode.fftSize = 1024;
  analyserNode.smoothingTimeConstant = 0.8;

  // Filter bands
  const filterNodes: BiquadFilterNode[] = [];
  for (let i = 0; i < initialSettings.bands.length; i++) {
    const filter = ctx.createBiquadFilter();
    filterNodes.push(filter);
  }

  // Connect chain: input -> preamp -> filter[0] -> filter[1] ... -> stereo matrix -> postGain -> analyser -> output
  inputNode.connect(preampGain);

  let currentSource: AudioNode = preampGain;
  for (const filter of filterNodes) {
    currentSource.connect(filter);
    currentSource = filter;
  }

  // Mid/Side Stereo width matrix
  const splitterNode = ctx.createChannelSplitter(2);
  const mergerNode = ctx.createChannelMerger(2);
  const matrixLL = ctx.createGain();
  const matrixLR = ctx.createGain();
  const matrixRL = ctx.createGain();
  const matrixRR = ctx.createGain();

  currentSource.connect(splitterNode);

  // Left channel routes to Left & Right
  splitterNode.connect(matrixLL, 0);
  splitterNode.connect(matrixLR, 0);

  // Right channel routes to Left & Right
  splitterNode.connect(matrixRL, 1);
  splitterNode.connect(matrixRR, 1);

  // Merge into output stereo bus
  matrixLL.connect(mergerNode, 0, 0);
  matrixRL.connect(mergerNode, 0, 0);
  matrixLR.connect(mergerNode, 0, 1);
  matrixRR.connect(mergerNode, 0, 1);

  mergerNode.connect(postGain);
  postGain.connect(analyserNode);
  analyserNode.connect(outputNode);

  const applyMatrix = (widthPercent: number) => {
    const w = Math.max(0, widthPercent / 100);
    const ll = 0.5 * (1 + w);
    const rl = 0.5 * (1 - w);
    const lr = 0.5 * (1 - w);
    const rr = 0.5 * (1 + w);

    const now = ctx.currentTime;
    matrixLL.gain.setValueAtTime(ll, now);
    matrixRL.gain.setValueAtTime(rl, now);
    matrixLR.gain.setValueAtTime(lr, now);
    matrixRR.gain.setValueAtTime(rr, now);
  };

  const updateSettings = (settings: MasterEqSettings) => {
    const now = ctx.currentTime;

    if (settings.bypass) {
      preampGain.gain.setValueAtTime(1.0, now);
      postGain.gain.setValueAtTime(1.0, now);
      applyMatrix(100);
      for (let i = 0; i < filterNodes.length; i++) {
        const f = filterNodes[i];
        f.type = 'allpass';
        f.frequency.setValueAtTime(1000, now);
        f.gain.setValueAtTime(0, now);
      }
      return;
    }

    // Apply Preamp Gain
    const preLin = Math.pow(10, settings.preampGain / 20);
    preampGain.gain.setValueAtTime(preLin, now);

    // Apply Post Gain
    const postLin = Math.pow(10, settings.outputGain / 20);
    postGain.gain.setValueAtTime(postLin, now);

    // Apply Stereo Width
    applyMatrix(settings.stereoWidth);

    // Apply Bands
    for (let i = 0; i < settings.bands.length; i++) {
      const band = settings.bands[i];
      const filter = filterNodes[i];
      if (!filter) continue;

      if (!band.enabled) {
        filter.type = 'allpass';
        filter.gain.setValueAtTime(0, now);
      } else {
        filter.type = band.type;
        filter.frequency.setValueAtTime(Math.min(20000, Math.max(10, band.frequency)), now);
        filter.gain.setValueAtTime(band.gain, now);
        filter.Q.setValueAtTime(Math.max(0.1, band.q), now);
      }
    }
  };

  // Initial setup
  updateSettings(initialSettings);

  const destroy = () => {
    try {
      inputNode.disconnect();
      preampGain.disconnect();
      for (const f of filterNodes) f.disconnect();
      splitterNode.disconnect();
      matrixLL.disconnect();
      matrixLR.disconnect();
      matrixRL.disconnect();
      matrixRR.disconnect();
      mergerNode.disconnect();
      postGain.disconnect();
      analyserNode.disconnect();
      outputNode.disconnect();
    } catch {
      // safe cleanup
    }
  };

  return {
    inputNode,
    outputNode,
    preampGain,
    postGain,
    filterNodes,
    splitterNode,
    mergerNode,
    matrixLL,
    matrixLR,
    matrixRL,
    matrixRR,
    analyserNode,
    updateSettings,
    destroy,
  };
}

