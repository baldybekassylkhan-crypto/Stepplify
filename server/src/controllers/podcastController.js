import prisma from '../db.js';
import axios from 'axios';
import crypto from 'crypto';
import { fileExists, saveFile, serveFile } from '../storage.js';

export const PRESET_VOICES = {
  adam: { id: 'pNInz6obpgDQGcFmaJgB', name: 'Адам (Adam)', desc: 'Классический глубокий мужской голос' },
};

export const getPresetVoices = (req, res) => {
  return res.json({
    success: true,
    default: 'adam',
    voices: PRESET_VOICES,
  });
};

// Clean and prepare text for pleasant natural narration
function cleanTextForSpeech(text) {
  return text
    // Sources and photo credits at the end aren't part of the story. Both
    // headings are required, because "Источники" can also be about springs.
    .replace(/\r?\n\s*Источники[ \t]*\r?\n[^\n]*\n\s*Фотографии[ \t]*\r?\n[\s\S]*$/, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[*#`_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Bump when the TTS engine/settings change so previously cached MP3s are regenerated.
const PODCAST_ENGINE_VERSION = 'v3';

// ElevenLabs models in order of preference. eleven_v3 is the most human-sounding
// (natural pauses, intonation, emotion) and supports both Russian and Kazakh.
// eleven_multilingual_v2 is the fallback if v3 is unavailable.
const ELEVEN_MODELS = [
  {
    id: 'eleven_v3',
    // v3 only accepts stability 0.0 (Creative), 0.5 (Natural) or 1.0 (Robust)
    settings: { stability: 0.5, similarity_boost: 0.75 },
  },
  {
    id: 'eleven_multilingual_v2',
    // Lower stability + some style = livelier, less monotone delivery
    settings: { stability: 0.45, similarity_boost: 0.75, style: 0.25, use_speaker_boost: true },
  },
];

// ElevenLabs TTS generator — tries the most natural model first
async function generateElevenLabsAudio(text, apiKey, voiceId = 'pNInz6obpgDQGcFmaJgB') {
  let lastErr;
  for (const model of ELEVEN_MODELS) {
    try {
      const audio = await generateElevenLabsWithModel(text, apiKey, voiceId, model);
      console.log(`[Podcast] ElevenLabs model used: ${model.id}`);
      return audio;
    } catch (err) {
      lastErr = err;
      const msg = err.response?.data ? Buffer.from(err.response.data).toString('utf8').slice(0, 200) : err.message;
      console.warn(`[Podcast] ElevenLabs model ${model.id} failed: ${msg}`);
    }
  }
  throw lastErr;
}

async function generateElevenLabsWithModel(text, apiKey, voiceId, model) {
  // v3 caps a single request at a lower character count than v2
  const maxLen = model.id === 'eleven_v3' ? 3000 : 4500;
  const chunks = [];
  if (text.length <= maxLen) {
    chunks.push(text);
  } else {
    const sentences = text.match(/[^.!?\n]+[.!?\n]+|[^.!?\n]+$/g) || [text];
    let curr = '';
    for (const s of sentences) {
      if ((curr + ' ' + s).trim().length <= maxLen) {
        curr = (curr ? curr + ' ' : '') + s.trim();
      } else {
        if (curr) chunks.push(curr);
        curr = s.trim();
      }
    }
    if (curr) chunks.push(curr);
  }

  const buffers = [];
  for (const chunk of chunks) {
    const response = await axios.post(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
      {
        text: chunk,
        model_id: model.id,
        voice_settings: model.settings,
      },
      {
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          'Accept': 'audio/mpeg',
        },
        responseType: 'arraybuffer',
        timeout: 90000,
      }
    );
    buffers.push(Buffer.from(response.data));
  }

  return Buffer.concat(buffers);
}

// Fallback Google TTS (with Kazakh character phonetic normalization for Cyrillic engine)
function normalizeKazakhForFallback(text) {
  const map = {
    'ә': 'а', 'Ә': 'А',
    'і': 'и', 'І': 'И',
    'ң': 'нг', 'Ң': 'Нг',
    'ғ': 'г', 'Ғ': 'Г',
    'ү': 'у', 'Ү': 'У',
    'ұ': 'у', 'Ұ': 'У',
    'қ': 'к', 'Қ': 'К',
    'ө': 'о', 'Ө': 'О',
    'һ': 'х', 'Һ': 'Х',
  };
  return text.replace(/[әіңғүұқөһӘІҢҒҮҰҚӨҺ]/g, (ch) => map[ch] || ch);
}

function splitTextForGoogleTts(text, maxLen = 180) {
  const clean = normalizeKazakhForFallback(text);
  const sentences = clean.match(/[^.!?\n]+[.!?\n]+|[^.!?\n]+$/g) || [clean];
  const chunks = [];
  for (let s of sentences) {
    s = s.trim();
    if (!s) continue;
    if (s.length <= maxLen) {
      chunks.push(s);
    } else {
      const words = s.split(/\s+/);
      let curr = '';
      for (const w of words) {
        if ((curr + ' ' + w).trim().length <= maxLen) {
          curr = (curr ? curr + ' ' : '') + w;
        } else {
          if (curr) chunks.push(curr);
          curr = w;
        }
      }
      if (curr) chunks.push(curr);
    }
  }
  return chunks;
}

async function fetchGoogleTtsChunk(text, attempts = 3) {
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text)}&tl=ru&client=tw-ob`;
  try {
    const res = await axios.get(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
      responseType: 'arraybuffer',
      timeout: 10000,
    });
    return Buffer.from(res.data);
  } catch (err) {
    if (attempts <= 1) throw err;
    return fetchGoogleTtsChunk(text, attempts - 1);
  }
}

async function generateGoogleTtsAudio(text) {
  const chunks = splitTextForGoogleTts(text);
  const buffers = [];
  const batchSize = 3;
  for (let i = 0; i < chunks.length; i += batchSize) {
    const slice = chunks.slice(i, i + batchSize);
    const batchResults = await Promise.all(slice.map((chunk) => fetchGoogleTtsChunk(chunk)));
    buffers.push(...batchResults);
  }
  return Buffer.concat(buffers);
}

// Deep natural male voice generator (Russian Dmitry / Kazakh Daulet)
async function generateEdgeTtsAudio(text) {
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
  const tts = new MsEdgeTTS();
  const isKazakh = /[әіңғүұқөһӘІҢҒҮҰҚӨҺ]/.test(text);
  const voice = isKazakh ? 'kk-KZ-DauletNeural' : 'ru-RU-DmitryNeural';
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

  return new Promise((resolve, reject) => {
    try {
      const { audioStream } = tts.toStream(text);
      const chunks = [];
      const timer = setTimeout(() => {
        reject(new Error('Edge TTS timeout'));
      }, 35000);

      audioStream.on('data', (c) => chunks.push(c));
      audioStream.on('end', () => {
        clearTimeout(timer);
        resolve(Buffer.concat(chunks));
      });
      audioStream.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    } catch (err) {
      reject(err);
    }
  });
}

const activeGenerations = new Map();

export const getArticlePodcastAudio = async (req, res) => {
  try {
    const { id } = req.params;
    const articleId = parseInt(id, 10);
    if (!articleId) {
      return res.status(400).json({ error: 'Некорректный ID публикации' });
    }

    const article = await prisma.article.findUnique({
      where: { id: articleId },
      include: { author: { select: { fullName: true } } },
    });

    if (!article) {
      return res.status(404).json({ error: 'Публикация не найдена' });
    }

    // Determine voice choice
    const requestedVoice = (req.query.voice || '').toLowerCase();
    const voiceKey = PRESET_VOICES[requestedVoice] ? requestedVoice : 'adam';
    const voiceInfo = PRESET_VOICES[voiceKey];
    const elevenVoiceId = voiceInfo.id;

    const authorName = article.author?.fullName ? `Автор: ${article.author.fullName}. ` : '';
    const cleanContent = cleanTextForSpeech(article.content);
    const fullSpeechText = `${article.title}. ${authorName}${cleanContent}`;

    if (!cleanContent) {
      return res.status(400).json({ error: 'Нет текста для озвучивания' });
    }

    // The name depends on the spoken text, so audio is regenerated only when
    // the text changes. Don't use updatedAt: every page view changes it.
    const textHash = crypto.createHash('sha256').update(fullSpeechText).digest('hex').slice(0, 16);
    const fileName = `podcasts/article_${article.id}_${voiceKey}_${PODCAST_ENGINE_VERSION}_${textHash}.mp3`;
    // Backup voices get their own file, so a temporary ElevenLabs failure
    // doesn't replace the natural voice for good.
    const fallbackName = fileName.replace(/\.mp3$/, '_fallback.mp3');
    const lockKey = fileName;

    if (await serveFile(res, fileName)) return;

    // Wait if generation is already in progress for this article & voice
    if (activeGenerations.has(lockKey)) {
      const readyName = await activeGenerations.get(lockKey);
      if (await serveFile(res, readyName)) return;
    }

    const elevenKey = process.env.ELEVENLABS_API_KEY;

    const genPromise = (async () => {
      let finalMp3 = null;

      // 1. Try ElevenLabs first with Adam
      if (elevenKey) {
        try {
          console.log(`[Podcast] Generating audio via ElevenLabs (${voiceInfo.name}, id: ${elevenVoiceId}) for article #${articleId}...`);
          finalMp3 = await generateElevenLabsAudio(fullSpeechText, elevenKey, elevenVoiceId);
          console.log(`[Podcast] ElevenLabs audio generated successfully (${finalMp3.length} bytes)`);
        } catch (elevenErr) {
          const errMsg = elevenErr.response?.data ? Buffer.from(elevenErr.response.data).toString('utf8') : elevenErr.message;
          console.warn('[Podcast] ElevenLabs unavailable/exhausted, switching to deep male Neural voice:', errMsg);
        }
      }

      if (finalMp3) {
        await saveFile(fileName, finalMp3, 'audio/mpeg');
        return fileName;
      }
      if (await fileExists(fallbackName)) return fallbackName;

      // 2. High-quality deep male neural voice fallback (Dmitry / Daulet)
      if (!finalMp3) {
        try {
          console.log(`[Podcast] Generating deep male audio via Neural Voice for article #${articleId}...`);
          finalMp3 = await generateEdgeTtsAudio(fullSpeechText);
          console.log(`[Podcast] Neural male audio generated successfully (${finalMp3.length} bytes)`);
        } catch (edgeErr) {
          console.warn('[Podcast] Neural Male TTS error, falling back to Google TTS:', edgeErr.message);
        }
      }

      // 3. Fallback to Google TTS only as absolute last resort
      if (!finalMp3) {
        console.log(`[Podcast] Generating audio via Google TTS for article #${articleId}...`);
        finalMp3 = await generateGoogleTtsAudio(fullSpeechText);
      }

      await saveFile(fallbackName, finalMp3, 'audio/mpeg');
      return fallbackName;
    })();

    activeGenerations.set(lockKey, genPromise);

    let readyName;
    try {
      readyName = await genPromise;
    } finally {
      activeGenerations.delete(lockKey);
    }

    if (!(await serveFile(res, readyName))) throw new Error('Generated podcast was not saved');
  } catch (err) {
    console.error('[Podcast] Audio generation error:', err.message);
    return res.status(500).json({
      error: 'Не удалось сгенерировать аудиоподкаст.',
      details: err.message,
    });
  }
};
