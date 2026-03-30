/**
 * Generate Scene & Pose Selector Assets
 *
 * One-time script that uses Google Gemini image generation to produce:
 *   - 20 scene thumbnail images (photorealistic environments)
 *   - 12 anime fashion-sketch pose illustrations
 *
 * Usage:
 *   node scripts/generate-selector-assets.js [--scenes-only] [--poses-only] [--missing-only]
 *
 * Reads EXPO_PUBLIC_GEMINI_API_KEY (or EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY) from .env
 */

const { GoogleGenAI } = require('@google/genai');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

// --------------- Config ---------------

const GEMINI_MODEL = 'gemini-2.0-flash-exp-image-generation';

const SCENE_DIR = path.join(__dirname, '..', 'assets', 'scenes');
const POSE_DIR = path.join(__dirname, '..', 'assets', 'poses');

const DELAY_MS = 3000;

// --------------- Scene & Pose Lists ---------------

const SCENES = [
  'Neutral Studio',
  'Sunlit Loft Apartment',
  'Chic Boutique Fitting Room',
  'Misty Mountain Morning',
  'Urban Street',
  'Lush Garden',
  'Beach at Sunset',
  'Modern Cafe',
  'Rooftop Overlooking City',
  'Cozy Library',
  'Neon-lit Alleyway',
  'Minimalist Art Gallery',
  'Ancient Ruins',
  'Futuristic Cityscape',
  'Quaint European Village',
  'Snowy Mountain Peak',
  'Rainy Downtown Street at Night',
  'Grand Staircase in a Parisian Building',
  'Sun-drenched Moroccan Riad',
  'Brutalist Concrete Architecture',
];

const POSES = [
  'Standing, hands on hips',
  'Walking towards camera',
  'Leaning against a wall',
  'Sitting on a stool',
  'Jumping in the air',
  'Side profile view',
  'Arms crossed',
  'Hand in pocket, casual stance',
  'Looking over shoulder',
  'Dynamic contrapposto pose',
  'Power stance, feet shoulder-width apart',
  'Candid laughing, looking away from camera',
];

// --------------- Helpers ---------------

function toKebab(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function extractImageBase64(response) {
  for (const candidate of response.candidates ?? []) {
    const imagePart = (candidate.content?.parts ?? []).find((p) => p.inlineData);
    if (imagePart?.inlineData) {
      return imagePart.inlineData.data;
    }
  }
  return null;
}

// --------------- Generation ---------------

async function generateImage(ai, prompt) {
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      responseModalities: ['IMAGE', 'TEXT'],
    },
  });

  const base64 = extractImageBase64(response);
  if (!base64) {
    const text = response.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text;
    throw new Error(text || 'No image returned by model');
  }
  return base64;
}

async function generateScenes(ai, missingOnly) {
  console.log('\n--- Generating Scene Thumbnails ---\n');
  fs.mkdirSync(SCENE_DIR, { recursive: true });

  for (let i = 0; i < SCENES.length; i++) {
    const scene = SCENES[i];
    const filename = `${toKebab(scene)}.png`;
    const filepath = path.join(SCENE_DIR, filename);

    if (missingOnly && fs.existsSync(filepath)) {
      console.log(`  [${i + 1}/${SCENES.length}] SKIP (exists): ${filename}`);
      continue;
    }

    const prompt =
      `Generate a beautiful wide-angle photograph of: ${scene}. ` +
      `Cinematic lighting, landscape orientation (16:9 aspect ratio), ` +
      `suitable as a small thumbnail preview card for a mobile app scene selector. ` +
      `No people, no text overlays — just the environment. Photorealistic, vibrant colors.`;

    try {
      console.log(`  [${i + 1}/${SCENES.length}] Generating: ${scene}...`);
      const base64 = await generateImage(ai, prompt);
      fs.writeFileSync(filepath, Buffer.from(base64, 'base64'));
      console.log(`    -> Saved ${filename} (${(fs.statSync(filepath).size / 1024).toFixed(0)} KB)`);
    } catch (err) {
      console.error(`    !! FAILED: ${scene} — ${err.message}`);
    }

    if (i < SCENES.length - 1) await sleep(DELAY_MS);
  }
}

async function generatePoses(ai, missingOnly) {
  console.log('\n--- Generating Anime Pose Illustrations ---\n');
  fs.mkdirSync(POSE_DIR, { recursive: true });

  for (let i = 0; i < POSES.length; i++) {
    const pose = POSES[i];
    const filename = `${toKebab(pose)}.png`;
    const filepath = path.join(POSE_DIR, filename);

    if (missingOnly && fs.existsSync(filepath)) {
      console.log(`  [${i + 1}/${POSES.length}] SKIP (exists): ${filename}`);
      continue;
    }

    const prompt =
      `A simple solid dark gray human silhouette figure in the following pose: ${pose}. ` +
      `Clean white background, no facial details, no clothing texture, no shading gradients. ` +
      `Flat minimalist icon style, like a fitness app or fashion app pose selector icon. ` +
      `Single solid color figure, centered, full-body. No text, no extra elements.`;

    try {
      console.log(`  [${i + 1}/${POSES.length}] Generating: ${pose}...`);
      const base64 = await generateImage(ai, prompt);
      fs.writeFileSync(filepath, Buffer.from(base64, 'base64'));
      console.log(`    -> Saved ${filename} (${(fs.statSync(filepath).size / 1024).toFixed(0)} KB)`);
    } catch (err) {
      console.error(`    !! FAILED: ${pose} — ${err.message}`);
    }

    if (i < POSES.length - 1) await sleep(DELAY_MS);
  }
}

// --------------- Main ---------------

async function main() {
  const apiKey =
    process.env.EXPO_PUBLIC_GEMINI_API_KEY ||
    process.env.EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY;

  if (!apiKey) {
    console.error('ERROR: No Gemini API key found. Set EXPO_PUBLIC_GEMINI_API_KEY or EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY in .env');
    process.exit(1);
  }

  const ai = new GoogleGenAI({ apiKey });

  const args = process.argv.slice(2);
  const scenesOnly = args.includes('--scenes-only');
  const posesOnly = args.includes('--poses-only');
  const missingOnly = args.includes('--missing-only');
  const doAll = !scenesOnly && !posesOnly;

  console.log('=== Scene & Pose Asset Generator ===');
  console.log(`Model: ${GEMINI_MODEL}`);
  console.log(`Delay between calls: ${DELAY_MS}ms`);
  if (missingOnly) console.log('Mode: missing-only (skipping existing files)');

  if (doAll || scenesOnly) {
    await generateScenes(ai, missingOnly);
  }

  if (doAll || posesOnly) {
    await generatePoses(ai, missingOnly);
  }

  // Summary
  const sceneCount = fs.existsSync(SCENE_DIR)
    ? fs.readdirSync(SCENE_DIR).filter((f) => f.endsWith('.png')).length
    : 0;
  const poseCount = fs.existsSync(POSE_DIR)
    ? fs.readdirSync(POSE_DIR).filter((f) => f.endsWith('.png')).length
    : 0;

  console.log(`\n=== Done ===`);
  console.log(`  Scenes: ${sceneCount}/${SCENES.length}`);
  console.log(`  Poses:  ${poseCount}/${POSES.length}`);

  if (sceneCount < SCENES.length || poseCount < POSES.length) {
    console.log('\nSome images are missing. Re-run with --missing-only to retry failures.');
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
