import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { CROPS_DATABASE, NURSERY_STAGES } from '../constants/crops';
import { SOIL_TYPES } from '../constants/soilTypes';
import {
  VOICE_DICTIONARY_CATEGORIES,
  buildUkrainianVoiceDictionary,
  serializeUkrainianVoiceDictionary,
} from './voiceDictionaryUk';

describe('Ukrainian Voice Agronomist Dictionary (voice_dictionary_uk.json)', () => {
  const dict = buildUkrainianVoiceDictionary();

  it('includes all 15 required categories and every category is non-empty', () => {
    expect(VOICE_DICTIONARY_CATEGORIES).toEqual([
      'greetings',
      'overview',
      'fields',
      'crops',
      'growth_stages',
      'moisture',
      'irrigation',
      'forecast',
      'trends',
      'technical',
      'warnings',
      'recovery',
      'numbers',
      'units',
      'summary',
    ]);

    for (const category of VOICE_DICTIONARY_CATEGORIES) {
      expect(dict.categoryCounts[category]).toBeGreaterThan(0);
    }

    const sum = Object.values(dict.categoryCounts).reduce((acc, n) => acc + n, 0);
    expect(sum).toBe(dict.totalPhrases);
    expect(dict.phrases.length).toBe(dict.totalPhrases);
  });

  it('contains zero duplicate ids, filenames, or normalized phrase texts', () => {
    const ids = new Set<string>();
    const filenames = new Set<string>();
    const texts = new Set<string>();

    for (const entry of dict.phrases) {
      expect(entry.id).toMatch(/^[a-z0-9_]+$/);
      expect(VOICE_DICTIONARY_CATEGORIES).toContain(entry.category);
      expect(entry.text.trim().length).toBeGreaterThan(0);
      expect(entry.filename).toBe(`${entry.category}/${entry.id}.mp3`);
      expect(Array.isArray(entry.variables)).toBe(true);

      const normalized = entry.text
        .trim()
        .toLowerCase()
        .replace(/[’'`]/g, "'")
        .replace(/[—–-]/g, '-')
        .replace(/\s+/g, ' ');

      expect(ids.has(entry.id), `Duplicate id: ${entry.id}`).toBe(false);
      expect(filenames.has(entry.filename), `Duplicate filename: ${entry.filename}`).toBe(false);
      expect(texts.has(normalized), `Duplicate text: ${entry.text}`).toBe(false);

      ids.add(entry.id);
      filenames.add(entry.filename);
      texts.add(normalized);
    }
  });

  it('contains no raw technical abbreviations or code tokens in spoken text', () => {
    for (const entry of dict.phrases) {
      expect(entry.text).not.toMatch(/flash_ready|clock_valid|time_quality|dBm|dB|°C|м³\/га|мм\/д|\bVWC\b|\bAW%\b|\bETc\b/);
    }
  });

  it('covers all supported crops, growth stages, nursery stages, and soil types', () => {
    const cropTexts = new Set(dict.phrases.filter((p) => p.category === 'crops').map((p) => p.text));
    for (const crop of CROPS_DATABASE) {
      expect(cropTexts.has(crop.name), `Missing crop: ${crop.name}`).toBe(true);
    }

    const stageTexts = new Set(
      dict.phrases.filter((p) => p.category === 'growth_stages').map((p) => p.text)
    );
    for (const crop of CROPS_DATABASE) {
      for (const stage of crop.stages) {
        const spoken = stage.name
          .replace(/\s*\([^)]*\)/g, '')
          .replace(/\s*\/\s*/g, ' або ')
          .replace(/\s+/g, ' ')
          .trim();
        expect(stageTexts.has(spoken), `Missing crop stage: ${spoken}`).toBe(true);
      }
    }
    for (const stage of NURSERY_STAGES) {
      const spoken = stage.name
        .replace(/\s*\([^)]*\)/g, '')
        .replace(/\s*\/\s*/g, ' або ')
        .replace(/\s+/g, ' ')
        .trim();
      expect(stageTexts.has(spoken), `Missing nursery stage: ${spoken}`).toBe(true);
    }

    const moistureTexts = new Set(
      dict.phrases.filter((p) => p.category === 'moisture').map((p) => p.text)
    );
    for (const soil of SOIL_TYPES) {
      const spoken = soil.name
        .replace(/\s*\([^)]*\)/g, '')
        .replace(/'/g, '’')
        .replace(/\s+/g, ' ')
        .trim();
      expect(moistureTexts.has(spoken), `Missing soil type: ${spoken}`).toBe(true);
    }
  });

  it('keeps /voice_dictionary_uk.json on disk strictly synchronized with the generator', () => {
    const diskPath = path.resolve(process.cwd(), 'voice_dictionary_uk.json');
    expect(fs.existsSync(diskPath)).toBe(true);
    const diskContent = fs.readFileSync(diskPath, 'utf-8');
    expect(diskContent).toBe(serializeUkrainianVoiceDictionary());
  });
});
