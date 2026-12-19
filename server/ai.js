import fs from 'fs';
import path from 'path';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Transcribe & time-align a Burmese/Pali chanting MP3 using Gemini 2.5 Flash
 */
export async function transcribeAudioWithGemini(audioPath, apiKey, hintText = '') {
  if (!apiKey) throw new Error('GEMINI_API_KEY is not set. Please add it in Settings.');

  const audioBytes = fs.readFileSync(audioPath);
  const ext = path.extname(audioPath).toLowerCase();
  const mimeType =
    ext === '.wav' ? 'audio/wav' : ext === '.m4a' ? 'audio/mp4' : ext === '.ogg' ? 'audio/ogg' : 'audio/mpeg';

  // For files <= 18MB, inline_data is fast and reliable
  const base64Audio = audioBytes.toString('base64');

  const prompt = `You are an expert Myanmar Buddhist Pali & Burmese transcription specialist.
Listen carefully to this chanting/Dhamma audio and transcribe EVERY chanted phrase in exact order with accurate start and end timestamps in seconds.
${hintText ? `\nReference Sutta/Context: ${hintText}\n` : ''}
CRITICAL RULES:
1. Transcribe the EXACT words spoken/chanted in the audio (do NOT skip intro/nidan like ယဿာနုဘာဝတော if chanted, and do NOT invent verses that are not in the audio).
2. Use clean, standard Myanmar Unicode (Pyidaungsu / UTF-8).
3. Break into readable 1-line subtitle phrases (around 3 to 7 seconds each).
4. Provide an accurate English translation for each line (for YouTube CC).
5. Return ONLY a valid JSON array with no markdown fences, in this exact format:
[
  { "start": 0.5, "end": 5.2, "pali": "...", "en": "..." }
]`;

  const url = `${GEMINI_BASE}/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { inline_data: { mime_type: mimeType, data: base64Audio } },
            { text: prompt },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Gemini Transcribe Error (${resp.status}): ${errText.slice(0, 400)}`);
  }

  const data = await resp.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
  const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
  const parsed = JSON.parse(cleaned);
  if (!Array.isArray(parsed)) throw new Error('Gemini returned unexpected non-array JSON.');

  return parsed.map((item, idx) => ({
    id: `ai-${Date.now()}-${idx}`,
    start: Number(Number(item.start || 0).toFixed(2)),
    end: Number(Number(item.end || (Number(item.start || 0) + 4)).toFixed(2)),
    pali: String(item.pali || '').trim(),
    en: String(item.en || '').trim(),
  }));
}

/**
 * Generate a 16:9 serene Buddha scene image (Imagen 3) or video loop (Veo 2) via Gemini API
 */
export async function generateVisualWithGemini({ prompt, mode = 'video', apiKey, outDir }) {
  if (!apiKey) throw new Error('GEMINI_API_KEY is not set. Please add it in Settings.');

  if (mode === 'video') {
    // Call Veo 2 long-running operation via Gemini API
    const startUrl = `${GEMINI_BASE}/models/veo-2.0-generate-001:predictLongRunning?key=${encodeURIComponent(apiKey)}`;
    const startResp = await fetch(startUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instances: [{ prompt }],
        parameters: {
          aspectRatio: '16:9',
          durationSeconds: 8,
          personGeneration: 'dont_allow',
        },
      }),
    });

    if (!startResp.ok) {
      const errText = await startResp.text().catch(() => '');
      throw new Error(
        `Veo Video API (${startResp.status}): ${errText.slice(0, 350)}. (Note: Veo requires a billing-enabled Gemini API key; you can try "Image" mode or upload a Muse AI MP4 clip.)`
      );
    }

    const op = await startResp.json();
    const opName = op.name;
    if (!opName) throw new Error('Veo did not return an operation name.');

    // Poll up to 4 minutes
    const deadline = Date.now() + 240_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 6000));
      const pollResp = await fetch(`${GEMINI_BASE}/${opName}?key=${encodeURIComponent(apiKey)}`);
      if (!pollResp.ok) continue;
      const status = await pollResp.json();
      if (status.done) {
        if (status.error) throw new Error(status.error.message || 'Veo generation failed');
        const videoUri =
          status?.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri;
        if (!videoUri) throw new Error('Veo completed but returned no video URI.');

        const dlUrl = videoUri.includes('?')
          ? `${videoUri}&key=${encodeURIComponent(apiKey)}`
          : `${videoUri}?key=${encodeURIComponent(apiKey)}`;
        const vidResp = await fetch(dlUrl);
        if (!vidResp.ok) throw new Error(`Failed to download generated video (${vidResp.status})`);
        const buf = Buffer.from(await vidResp.arrayBuffer());
        const filename = `ai-veo-${Date.now()}.mp4`;
        fs.writeFileSync(path.join(outDir, filename), buf);
        return { filename, mediaType: 'video' };
      }
    }
    throw new Error('Veo video generation timed out.');
  }

  // Image mode: Imagen 3 via Gemini API
  const imgUrl = `${GEMINI_BASE}/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(apiKey)}`;
  const imgResp = await fetch(imgUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instances: [{ prompt }],
      parameters: { sampleCount: 1, aspectRatio: '16:9' },
    }),
  });

  if (!imgResp.ok) {
    const errText = await imgResp.text().catch(() => '');
    throw new Error(`Imagen API (${imgResp.status}): ${errText.slice(0, 350)}`);
  }

  const data = await imgResp.json();
  const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
  if (!b64) throw new Error('Imagen returned no image data.');
  const filename = `ai-imagen-${Date.now()}.png`;
  fs.writeFileSync(path.join(outDir, filename), Buffer.from(b64, 'base64'));
  return { filename, mediaType: 'image' };
}
