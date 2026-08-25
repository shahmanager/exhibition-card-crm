/**
 * Real Gemini smoke test for CardDesk.
 *
 * The generated card contains known text, so this verifies extraction accuracy rather
 * than merely proving that Gemini accepts an image payload. Audio is tested only when
 * AI_SMOKE_AUDIO_PATH points at a real recording; an empty WAV is not a valid test.
 */

import { existsSync, readFileSync } from 'node:fs';

import { extractCardImage } from '../src/lib/ai/card-extraction';
import { transcribeAudioNote } from '../src/lib/ai/conversation';
import { getModelId } from '../src/lib/ai/client';

if (!process.env.GEMINI_API_KEY) {
  console.error('ERROR: GEMINI_API_KEY is not set.');
  process.exit(1);
}

async function syntheticCard(): Promise<Buffer> {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="700">
      <rect width="1200" height="700" fill="white"/>
      <g font-family="Arial" fill="#111827">
        <text x="80" y="130" font-size="64" font-weight="700">RAHUL SHARMA</text>
        <text x="80" y="205" font-size="38">Sales Director</text>
        <text x="80" y="305" font-size="52" font-weight="700" fill="#3730a3">ACME PUMPS PVT LTD</text>
        <text x="80" y="400" font-size="34">+91 98765 43210 | rahul@acmepumps.in</text>
        <text x="80" y="465" font-size="34">www.acmepumps.in</text>
        <text x="80" y="530" font-size="32">Pune, Maharashtra, India</text>
        <text x="80" y="595" font-size="30">GSTIN: 27AAAAA0000A1Z5</text>
      </g>
    </svg>`;
  const packageName = 'sharp';
  const sharp = (await import(packageName)).default;
  return sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer();
}

async function main() {
  const modelId = getModelId();
  console.log(`CardDesk Gemini smoke test — ${modelId}`);

  const card = await extractCardImage('smoke-card', await syntheticCard(), 'image/jpeg');
  const cardPassed =
    card.fullName?.toLowerCase().includes('rahul sharma') === true &&
    card.companyName?.toLowerCase().includes('acme pumps') === true &&
    card.phones.includes('+919876543210') &&
    card.emails.includes('rahul@acmepumps.in') &&
    card.gstin === '27AAAAA0000A1Z5';
  console.log(`Card extraction: ${cardPassed ? 'PASS' : 'FAIL'}`);
  console.log(JSON.stringify(card, null, 2));
  if (!cardPassed) process.exitCode = 1;

  const audioPath = process.env.AI_SMOKE_AUDIO_PATH || process.argv[2];
  if (!audioPath) {
    console.log('Audio transcription: SKIPPED (set AI_SMOKE_AUDIO_PATH to a real WAV/MP3/WebM recording)');
    return;
  }
  if (!existsSync(audioPath)) throw new Error(`AI_SMOKE_AUDIO_PATH does not exist: ${audioPath}`);

  const extension = audioPath.split('.').pop()?.toLowerCase();
  const mimeType = extension === 'wav' ? 'audio/wav' : extension === 'mp3' ? 'audio/mpeg' : 'audio/webm';
  const transcript = await transcribeAudioNote('smoke-audio', readFileSync(audioPath), mimeType);
  const audioPassed = transcript.noteTranscript.trim().length > 0;
  console.log(`Audio transcription: ${audioPassed ? 'PASS' : 'FAIL'}`);
  console.log(JSON.stringify(transcript, null, 2));
  if (!audioPassed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
