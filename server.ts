import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '60mb' }));
app.use(express.urlencoded({ extended: true, limit: '60mb' }));

// Shared Gemini clients:
// 1. Decisions API client (Mandatory apiVersion: "v1beta")
const decisionsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// 2. General Gemini client for multimodal, embeddings, chat, and Lyria music
const generalAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Helper: Cosine similarity for embeddings
function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// ---------------------------------------------------------------------------
// 1. Feature: Decisions API (gemini-decision-1)
// ---------------------------------------------------------------------------
app.post('/api/ai/decisions', async (req: Request, res: Response): Promise<void> => {
  try {
    const { trackData, customQuery } = req.body;
    if (!trackData) {
      res.status(400).json({ error: 'Track data is required.' });
      return;
    }

    const inputPayload = {
      title: trackData.title || trackData.file_name || 'Untitled Audio Master',
      genre: trackData.genre || 'Electronic',
      bpm: trackData.bpm,
      musical_key: trackData.musical_key,
      camelot_key: trackData.camelot_key,
      integrated_lufs: trackData.integrated_lufs,
      true_peak_dbtp: trackData.true_peak_dbtp,
      sample_rate: trackData.sample_rate,
      bit_depth: trackData.bit_depth,
      channels: trackData.channels,
      duration_sec: trackData.duration_sec,
      additional_notes: customQuery || '',
    };

    const criteriaRubric = [
      'Level 0: Severely distorted, digital clipping above 0 dBTP, unlistenable',
      'Level 1: Sub-optimal loudness, unbalanced dynamic range, noticeable pumping',
      'Level 2: Acceptable demo quality, needs minor EQ or ceiling adjustment',
      'Level 3: Radio and streaming compliant, punchy transients, clean headroom',
      'Level 4: Pristine reference master grade, optimal ITU-R BS.1770 match',
    ];

    const result = await decisionsAi.decisions.create({
      model: 'gemini-decision-1',
      input: [
        {
          type: 'text',
          text: `Mastering audit input payload:\n${JSON.stringify(inputPayload, null, 2)}`,
        },
      ],
      questions: {
        streaming_compliance: {
          type: 'noul',
          instructions:
            'Does this audio track strictly comply with modern streaming loudness and peak standards (target -14 to -16 LUFS and True Peak ceiling at or below -1.0 dBTP)?',
          criteria: {
            true_description:
              'Integrated LUFS is within -16.0 to -13.0 LUFS and True Peak is <= -1.0 dBTP.',
            false_description:
              'LUFS is louder than -13.0 LUFS, or True Peak exceeds -1.0 dBTP, or track is too quiet.',
          },
        },
        recommended_destination: {
          type: 'choice',
          instructions: 'What is the most suitable distribution platform for this master?',
          criteria: {
            streaming_dsp: 'Commercial digital streaming (Spotify, Apple Music, YouTube Music).',
            club_dj: 'High-energy club sound system / DJ festival set (-9 to -11 LUFS).',
            broadcast_ebu: 'Television, radio, and film broadcast EBU R128 (-23 LUFS).',
            audiophile_lossless: 'High-dynamic range audiophile archival master.',
          },
        },
        mastering_grade: {
          type: 'score',
          instructions: 'Rate the technical mastering grade and balance from 0 to 4.',
          criteria: criteriaRubric,
        },
        commercial_readiness: {
          type: 'noul',
          instructions: 'Is this track ready for commercial public distribution without re-mastering?',
        },
      },
    });

    res.json({
      answers: result.answers,
      inputPayload,
    });
  } catch (error: any) {
    console.error('Decisions API Error:', error);
    res.status(500).json({ error: error.message || 'Decisions evaluation failed.' });
  }
});

// ---------------------------------------------------------------------------
// 2. Feature: Analyze Docs & Files (gemini-4-hydrogen)
// ---------------------------------------------------------------------------
app.post('/api/ai/analyze-doc', async (req: Request, res: Response): Promise<void> => {
  try {
    const { base64Data, mimeType, fileName, userPrompt } = req.body;
    if (!base64Data || !mimeType) {
      res.status(400).json({ error: 'Document data and mimeType are required.' });
      return;
    }

    const defaultPrompt =
      'You are the Studio Documentation and Release Manager. Analyze this uploaded music document (cue sheet, contract, lyrics sheet, or metadata spreadsheet). ' +
      'Extract all structured information: Track titles, Artists, ISRC codes, Composers, Publishers, BPM, Musical Keys, and Album metadata. ' +
      'Summarize key obligations, royalty splits, or mastering notes in clean Markdown tables.';

    const promptText = userPrompt?.trim() ? `${defaultPrompt}\n\nUser specific question: ${userPrompt}` : defaultPrompt;

    const response = await generalAi.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              data: base64Data,
              mimeType,
            },
          },
          {
            text: promptText,
          },
        ],
      },
    });

    res.json({
      fileName: fileName || 'document',
      analysis: response.text || 'No text extracted from document.',
    });
  } catch (error: any) {
    console.error('Doc Analysis Error:', error);
    res.status(500).json({ error: error.message || 'Document analysis failed.' });
  }
});

// ---------------------------------------------------------------------------
// 3. Feature: Smart Search & Match (gemini-embedding-2)
// ---------------------------------------------------------------------------
app.post('/api/ai/embed-search', async (req: Request, res: Response): Promise<void> => {
  try {
    const { query, candidates } = req.body;
    if (!query || !candidates || !Array.isArray(candidates) || candidates.length === 0) {
      res.status(400).json({ error: 'Query and candidates array are required.' });
      return;
    }

    // Embed query
    const queryEmbedResult = await generalAi.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [query],
    });

    const queryVector = queryEmbedResult.embeddings?.[0]?.values;
    if (!queryVector) {
      res.status(500).json({ error: 'Failed to compute query embedding.' });
      return;
    }

    // Embed candidates in batch
    const candidateTexts = candidates.map((c: any) => c.text || c.title || '');
    const candidateEmbedResult = await generalAi.models.embedContent({
      model: 'gemini-embedding-2',
      contents: candidateTexts,
    });

    const candidateVectors = candidateEmbedResult.embeddings || [];

    const scored = candidates.map((candidate: any, index: number) => {
      const vector = candidateVectors[index]?.values;
      const score = vector ? cosineSimilarity(queryVector, vector) : 0;
      return {
        ...candidate,
        similarityScore: Math.round(score * 1000) / 1000,
      };
    });

    scored.sort((a, b) => b.similarityScore - a.similarityScore);

    res.json({
      query,
      results: scored,
    });
  } catch (error: any) {
    console.error('Embeddings Search Error:', error);
    res.status(500).json({ error: error.message || 'Semantic search failed.' });
  }
});

// ---------------------------------------------------------------------------
// 4. Feature: Generate Music (lyria-3-clip-preview & lyria-3-pro-preview)
// ---------------------------------------------------------------------------
app.post('/api/ai/generate-music', async (req: Request, res: Response): Promise<void> => {
  try {
    const { prompt, modelType, imageBase64, imageMime } = req.body;
    if (!prompt?.trim()) {
      res.status(400).json({ error: 'Music generation prompt is required.' });
      return;
    }

    const selectedModel = modelType === 'pro' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';

    let contentsPayload: any;
    if (imageBase64 && imageMime) {
      contentsPayload = {
        parts: [
          { text: prompt },
          { inlineData: { data: imageBase64, mimeType: imageMime } },
        ],
      };
    } else {
      contentsPayload = prompt;
    }

    const responseStream = await generalAi.models.generateContentStream({
      model: selectedModel,
      contents: contentsPayload,
    });

    const audioChunks: Buffer[] = [];
    let lyrics = '';
    let mimeType = 'audio/mpeg';

    for await (const chunk of responseStream) {
      const parts = chunk.candidates?.[0]?.content?.parts;
      if (!parts) continue;
      for (const part of parts) {
        if (part.inlineData?.data) {
          if (audioChunks.length === 0 && part.inlineData.mimeType) {
            mimeType = part.inlineData.mimeType;
          }
          audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
        }
        if (part.text) {
          lyrics += part.text;
        }
      }
    }

    if (audioChunks.length === 0) {
      res.status(500).json({ error: 'Lyria model did not return audio data.' });
      return;
    }

    const audioBase64 = Buffer.concat(audioChunks).toString('base64');
    const audioDataUrl = `data:${mimeType};base64,${audioBase64}`;

    res.json({
      audioDataUrl,
      lyrics,
      mimeType,
      model: selectedModel,
    });
  } catch (error: any) {
    console.error('Music Generation Error:', error);
    res.status(500).json({ error: error.message || 'Music generation failed.' });
  }
});

// ---------------------------------------------------------------------------
// 5. Feature: Gemini Studio Chatbot (gemini-4-carbon / neon / hydrogen / lite)
// ---------------------------------------------------------------------------
app.post('/api/ai/chat', async (req: Request, res: Response): Promise<void> => {
  try {
    const { messages, modelChoice } = req.body;
    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages history is required.' });
      return;
    }

    const validModels = ['gemini-4-carbon', 'gemini-4-neon', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
    const model = validModels.includes(modelChoice) ? modelChoice : 'gemini-4-hydrogen';

    const systemInstruction =
      'You are the Chief Audio Mastering Engineer, Sound Designer, and Acoustic Consultant for Eslam Audio Studio Hub. ' +
      'You provide rigorous, domain-expert answers about: ' +
      '1. ITU-R BS.1770 and EBU R128 loudness standards, integrated LUFS, short-term dynamics, and 4x True Peak limiting (-1.0 dBTP ceiling). ' +
      '2. Harmonic mixing using the Camelot Wheel (+1, -1, relative major/minor) and Krumhansl-Schmuckler pitch profiles. ' +
      '3. Dynamic EQ, multiband compression, stereo imaging, phase correlation, and acoustic treatment. ' +
      '4. Suno AI prompt architecture, music structure tags ([Intro], [Build], [Drop]), and instrument matrices. ' +
      'Be clear, concise, actionable, and professional. Format technical numbers with explicit units.';

    const chat = generalAi.chats.create({
      model,
      config: {
        systemInstruction,
      },
    });

    // Feed conversation history except the last message
    for (let i = 0; i < messages.length - 1; i++) {
      const msg = messages[i];
      if (msg.role === 'user') {
        await chat.sendMessage({ message: msg.text });
      }
    }

    const lastMessage = messages[messages.length - 1];
    const response = await chat.sendMessage({ message: lastMessage.text });

    res.json({
      reply: response.text || '',
      modelUsed: model,
    });
  } catch (error: any) {
    console.error('Chatbot API Error:', error);
    res.status(500).json({ error: error.message || 'Chatbot request failed.' });
  }
});

// ---------------------------------------------------------------------------
// Full-Stack Server Integration (Vite Middleware in Dev / Static in Prod)
// ---------------------------------------------------------------------------
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Eslam Audio Studio Hub Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
