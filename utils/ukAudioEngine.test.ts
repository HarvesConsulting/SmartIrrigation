import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CROPS_DATABASE, NURSERY_STAGES } from '../constants/crops';
import { SOIL_TYPES } from '../constants/soilTypes';
import { createInitialDemoFarmBundle } from '../services/demoFarmService';
import type {
  IrrigationForecastResult,
  IrrigationRecommendationResult,
  MoistureEvaluation,
  MultiSensorChartDataPoint,
  SensorCalibration,
} from '../types';
import { evaluateMoisture } from './moistureModel';
import { computeIrrigationForecast } from './waterBalance';
import { computeIrrigationRecommendation } from './irrigationCalculator';
import {
  UK_AUDIO_CATEGORIES,
  UK_AUDIO_PHRASES,
  UK_AUDIO_PHRASE_BY_ID,
  buildUkAudioManifest,
  buildUkAudioPhrasesCsv,
  resolveCropPhraseId,
  resolveGrowthStagePhraseId,
  resolveSoilPhraseId,
} from './ukAudioManifest';
import {
  buildStationAudioSegment,
  collectUniquePhraseIds,
  decimalToUkPhraseIds,
  integerToUkPhraseIds,
  numberWithUnitToUkPhraseIds,
  renderAudioSequenceToText,
} from './ukAudioSequencer';
import { buildVoiceStationSnapshots, generateFarmReport } from './voiceAgronomistReport';
import { AudioLibraryCache, extractValidatedAudioBlob } from './audioLibraryCache';
import { VoiceAgronomistPlayer } from './audioFragmentPlayer';

describe('Ukrainian HolosTTS Audio Library Catalog & Files', () => {
  it('covers 0..100 numbers, all crops, all growth & nursery stages, and all soil types', () => {
    // Unique IDs and valid category/path structure
    const seen = new Set<string>();
    for (const p of UK_AUDIO_PHRASES) {
      expect(seen.has(p.id)).toBe(false);
      seen.add(p.id);
      expect(UK_AUDIO_CATEGORIES).toContain(p.category);
      expect(p.filename).toBe(`${p.category}/${p.id}.mp3`);
      expect(p.path).toBe(`/audio/uk/${p.category}/${p.id}.mp3`);
      expect(p.text.trim().length).toBeGreaterThan(0);
    }

    // All integers 0..100
    for (let n = 0; n <= 100; n++) {
      expect(UK_AUDIO_PHRASE_BY_ID.has(`num_${n}`)).toBe(true);
    }

    // All crops & all crop stages
    for (const crop of CROPS_DATABASE) {
      const cropId = resolveCropPhraseId(crop.id);
      expect(cropId, `missing crop phrase for ${crop.id}`).not.toBeNull();
      expect(UK_AUDIO_PHRASE_BY_ID.has(cropId!)).toBe(true);

      for (const stage of crop.stages) {
        const stagePhraseId = resolveGrowthStagePhraseId(crop.id, stage.id, false);
        expect(stagePhraseId, `missing stage phrase for ${crop.id}/${stage.id}`).not.toBeNull();
        expect(UK_AUDIO_PHRASE_BY_ID.has(stagePhraseId!)).toBe(true);
      }
    }

    // All nursery stages
    for (const stage of NURSERY_STAGES) {
      const stagePhraseId = resolveGrowthStagePhraseId('tomato', stage.id, true);
      expect(stagePhraseId, `missing nursery phrase for ${stage.id}`).not.toBeNull();
      expect(UK_AUDIO_PHRASE_BY_ID.has(stagePhraseId!)).toBe(true);
    }

    // All soil types
    for (const soil of SOIL_TYPES) {
      const soilPhraseId = resolveSoilPhraseId(soil.id);
      expect(soilPhraseId, `missing soil phrase for ${soil.id}`).not.toBeNull();
      expect(UK_AUDIO_PHRASE_BY_ID.has(soilPhraseId!)).toBe(true);
    }
  });

  it('keeps public/audio/uk/manifest.json, audio_phrases.csv, and empty category folders synced without fake audio files', () => {
    const manifestPath = path.resolve('public/audio/uk/manifest.json');
    const csvPath = path.resolve('audio_phrases.csv');

    expect(fs.existsSync(manifestPath)).toBe(true);
    expect(fs.existsSync(csvPath)).toBe(true);

    const diskManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(diskManifest).toEqual(buildUkAudioManifest());

    const diskCsv = fs.readFileSync(csvPath, 'utf8');
    expect(diskCsv).toBe(buildUkAudioPhrasesCsv());
    expect(diskCsv.startsWith('id,category,filename,text\n')).toBe(true);

    for (const category of UK_AUDIO_CATEGORIES) {
      const dir = path.resolve('public/audio/uk', category);
      expect(fs.existsSync(dir)).toBe(true);
      const files = fs.readdirSync(dir);
      const audioFiles = files.filter((f) => /\.(mp3|wav|ogg|m4a)$/i.test(f));
      expect(audioFiles).toHaveLength(0);
    }
  });
});

describe('Ukrainian Numeral Grammar & Agronomic Report Sequencer', () => {
  it('declines integers, compound numbers >100, feminine counts, and decimals naturally in Ukrainian', () => {
    const speakIds = (ids: string[]) =>
      ids.map((id) => UK_AUDIO_PHRASE_BY_ID.get(id)?.text ?? '').join(' ');

    expect(speakIds(numberWithUnitToUkPhraseIds(78, 'percent'))).toBe('сімдесят вісім відсотків.');
    expect(speakIds(numberWithUnitToUkPhraseIds(1, 'percent'))).toBe('один відсоток.');
    expect(speakIds(numberWithUnitToUkPhraseIds(22, 'percent'))).toBe('двадцять два відсотки.');
    expect(speakIds(numberWithUnitToUkPhraseIds(1, 'station'))).toBe('одна станція.');
    expect(speakIds(numberWithUnitToUkPhraseIds(2, 'station'))).toBe('дві станції.');
    expect(speakIds(numberWithUnitToUkPhraseIds(21, 'hour'))).toBe('двадцять одна година');
    expect(speakIds(numberWithUnitToUkPhraseIds(1, 'hour_acc'))).toBe('одну годину.');

    // Compound > 100 and thousands
    expect(speakIds(numberWithUnitToUkPhraseIds(125, 'm3_ha'))).toBe(
      "сто двадцять п'ять кубометрів на гектар."
    );
    expect(speakIds(integerToUkPhraseIds(1450, 'masc'))).toBe("тисяча чотириста п'ятдесят");
    expect(speakIds(integerToUkPhraseIds(2300, 'masc'))).toBe('дві тисячі триста');

    // Decimals
    expect(speakIds(numberWithUnitToUkPhraseIds(19.8, 'degree', true))).toBe(
      "дев'ятнадцять цілих вісім десятих градуса Цельсія."
    );
    expect(speakIds(numberWithUnitToUkPhraseIds(21.4, 'degree', true))).toBe(
      'двадцять одна ціла чотири десятих градуса Цельсія.'
    );
    expect(speakIds(numberWithUnitToUkPhraseIds(4.1, 'mm_day', true))).toBe(
      'чотири цілих одна десята міліметра на добу.'
    );
    expect(speakIds(numberWithUnitToUkPhraseIds(20.0, 'degree', true))).toBe(
      'двадцять градусів Цельсія.'
    );
    expect(decimalToUkPhraseIds(-1.5).phraseIds[0]).toBe('num_minus');
  });

  it('announces station number instead of arbitrary plot name and sequences cucumber vine-growth report cleanly', () => {
    const sensorKey = 'Датчик вологості №3';
    const evalObj: MoistureEvaluation = {
      mode: 'agronomic',
      state: 'OPTIMAL',
      index: 78,
      vwc: 26.8,
      awPercent: 78,
      preIrrigationAwPct: 60,
      allowableDepletionPct: 40,
      thresholdVwc: 23.0,
      satAwPercent: 145,
      soilId: 'loam',
      soilName: 'Суглинковий',
      soilThresholds: { pwp: 15, fc: 30, sat: 46 },
      cropId: 'cucumber',
      cropName: 'Огірок',
      stageId: 'vegetative',
      stageName: 'Ріст батогів',
      cultivationType: 'open_field',
      isNurseryMode: false,
      daysSincePlanting: 22,
      vegetationDays: 70,
      calibrationVerified: true,
      rawAdc: 740,
      model: 'SEN0308',
      modelName: 'DFRobot SEN0308',
      labelUk: 'У НОРМІ',
      colorClass: 'text-emerald-600',
      badgeBgClass: 'bg-emerald-50',
      descriptionUk: 'Вологість у нормі',
      needsWatering: false,
    };

    const latest: MultiSensorChartDataPoint = {
      timestamp: Date.now(),
      date: '15.07 12:00',
      [sensorKey]: 740,
      [`raw_${sensorKey}`]: 740,
      [`eval_${sensorKey}`]: evalObj,
      [`temp_${sensorKey}`]: 21.4,
      [`voltage_${sensorKey}`]: 4.3,
    };

    const [snapshot] = buildVoiceStationSnapshots({
      sensorColumns: [sensorKey],
      latestDataPoint: latest,
      sensorLabels: { [sensorKey]: 'Південна ділянка за посадкою' },
      sensorCalibrations: {
        [sensorKey]: {
          mode: 'agronomic',
          model: 'SEN0308',
          soilTypeId: 'loam',
          agronomicSettings: { cropId: 'cucumber', stageId: 'vegetative' },
        },
      },
      lang: 'ua',
    });

    const detailedSeg = buildStationAudioSegment(snapshot, 'detailed');
    const spoken = renderAudioSequenceToText(detailedSeg.items);

    expect(spoken).toContain('Станція номер три');
    expect(spoken).toContain('Огірок.');
    expect(spoken).toContain('Фаза росту батогів.');
    expect(spoken).toContain('Запас доступної води становить сімдесят вісім відсотків.');
    expect(spoken).toContain('Полив наразі не потрібен.');
    expect(spoken).not.toContain('Південна ділянка за посадкою');

    // Full custom name remains in the text report
    const farmReport = generateFarmReport({
      enterpriseName: 'АгроТест',
      snapshots: [snapshot],
      mode: 'detailed',
      lang: 'ua',
    });
    expect(farmReport.stationReports[0].title).toContain('Південна ділянка за посадкою');
    expect(farmReport.audioSegments).toHaveLength(2);
  });

  it('produces only registered manifest phrase IDs across the entire Harvest Demo Farm (short & detailed)', () => {
    const demo = createInitialDemoFarmBundle();
    const latestRaw = demo.rows[demo.rows.length - 1];
    const latestPoint: MultiSensorChartDataPoint = {
      timestamp: Date.now(),
      date: '15.07 12:00',
    };

    const forecasts: Record<string, IrrigationForecastResult> = {};
    const recommendations: Record<string, IrrigationRecommendationResult> = {};

    for (const sensor of demo.sensorColumns) {
      const cal: SensorCalibration | undefined = demo.sensorCalibrations[sensor];
      const threshold = demo.preIrrigationThresholds[sensor];
      const rawAdc = Number(latestRaw[sensor]);
      const evaluation = evaluateMoisture(rawAdc, cal, threshold);
      latestPoint[sensor] = rawAdc;
      latestPoint[`raw_${sensor}`] = rawAdc;
      latestPoint[`eval_${sensor}`] = evaluation;
      if (latestRaw[`temp_${sensor}`] !== undefined) {
        latestPoint[`temp_${sensor}`] = Number(latestRaw[`temp_${sensor}`]);
      }
      if (latestRaw[`voltage_${sensor}`] !== undefined) {
        latestPoint[`voltage_${sensor}`] = Number(latestRaw[`voltage_${sensor}`]);
      }

      const forecast = computeIrrigationForecast({
        evaluation,
        calibration: cal,
        dailyForecast: demo.weather.dailyForecast,
        hourlyForecast: demo.weather.hourlyForecast,
        weatherState: 'fresh',
        weatherUpdatedAt: demo.weather.fetchedAt,
        nowMs: demo.referenceNowMs,
        measurementTimestamp: demo.referenceNowMs,
        timeZone: demo.weather.timezone,
        utcOffsetSeconds: demo.weather.utcOffsetSeconds,
        manualThresholdAwPct: threshold,
      });
      forecasts[sensor] = forecast;
      recommendations[sensor] = computeIrrigationRecommendation({
        evaluation,
        calibration: cal,
        forecast,
      });
    }

    const snapshots = buildVoiceStationSnapshots({
      sensorColumns: demo.sensorColumns,
      latestDataPoint: latestPoint,
      sensorLabels: demo.sensorLabels,
      sensorCalibrations: demo.sensorCalibrations,
      preIrrigationThresholds: demo.preIrrigationThresholds,
      forecastsBySensor: forecasts,
      irrigationRecommendationsBySensor: recommendations,
      lang: 'ua',
    });

    for (const mode of ['short', 'detailed'] as const) {
      const report = generateFarmReport({
        enterpriseName: demo.enterprise.name,
        snapshots,
        mode,
        lang: 'ua',
      });

      expect(report.audioSegments).toHaveLength(5); // summary + 4 stations
      const uniqueIds = collectUniquePhraseIds(report.audioSegments);
      expect(uniqueIds.length).toBeGreaterThan(10);
      for (const id of uniqueIds) {
        expect(UK_AUDIO_PHRASE_BY_ID.has(id), `unregistered phrase id: ${id}`).toBe(true);
      }
    }
  });
});

describe('AudioLibraryCache & Missing-Library Fallback', () => {
  it('rejects SPA HTML fallbacks and 404 responses, and accepts valid binary audio blobs', async () => {
    const htmlResp = new Response('<!DOCTYPE html><html><body>SPA</body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
    expect(await extractValidatedAudioBlob(htmlResp)).toBeNull();

    const notFoundResp = new Response('Not Found', { status: 404 });
    expect(await extractValidatedAudioBlob(notFoundResp)).toBeNull();

    const fakeBytes = new Uint8Array(256);
    fakeBytes[0] = 0x49; // 'I'
    fakeBytes[1] = 0x44; // 'D'
    fakeBytes[2] = 0x33; // '3' (ID3 MP3 header)
    const audioResp = new Response(fakeBytes, {
      status: 200,
      headers: { 'content-type': 'audio/mpeg' },
    });
    const blob = await extractValidatedAudioBlob(audioResp);
    expect(blob).not.toBeNull();
    expect(blob!.size).toBe(256);
  });

  it('falls back cleanly to Ukrainian browser voice or text-only mode when static audio files are absent', async () => {
    const origFetch = globalThis.fetch;
    const origWindow = (globalThis as Record<string, unknown>).window;
    const origUtterance = (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;

    let fetchCount = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      fetchCount += 1;
      const url = String(input);
      if (url.endsWith('manifest.json')) {
        return new Response(JSON.stringify(buildUkAudioManifest()), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      // Simulate Vite SPA HTML fallback for missing .mp3
      return new Response('<!DOCTYPE html><html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    }) as typeof fetch;

    const spoken: string[] = [];
    let voices: SpeechSynthesisVoice[] = [
      {
        name: 'Google Deutsch',
        lang: 'de-DE',
        default: true,
        localService: false,
        voiceURI: 'de-DE',
      } as SpeechSynthesisVoice,
    ];

    class MockUtterance {
      text: string;
      lang = '';
      rate = 1;
      pitch = 1;
      voice: SpeechSynthesisVoice | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    (globalThis as Record<string, unknown>).window = {
      speechSynthesis: {
        speaking: false,
        paused: false,
        getVoices: () => voices,
        speak: (u: MockUtterance) => spoken.push(u.text),
        cancel: () => {},
        pause: () => {},
        resume: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
      },
    };
    (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = MockUtterance;

    try {
      const cache = new AudioLibraryCache();
      const player = new VoiceAgronomistPlayer({}, cache);

      // 1. Missing static audio + only German system voice -> MUST land in text_only mode (never German!)
      const startedTextOnly = await player.play({
        lang: 'ua',
        audioSegments: [
          {
            id: 'summary',
            items: [
              { type: 'phrase', phraseId: 'common_intro_short' },
              { type: 'phrase', phraseId: 'common_all_optimal' },
            ],
          },
        ],
        speechSegments: [{ id: 'summary', text: 'Короткий звіт.' }],
      });

      expect(startedTextOnly).toBe(false);
      expect(player.getLibraryStatus()).toBe('missing');
      expect(player.getActiveEngine()).toBe('text_only');
      expect(spoken).toHaveLength(0);
      // Fast-fail: manifest.json + only 1 probe request for common_intro_short
      expect(fetchCount).toBe(2);

      // 2. When a Ukrainian browser voice IS available, missing static audio seamlessly falls back to web_speech
      voices = [
        ...voices,
        {
          name: 'Lesya',
          lang: 'uk-UA',
          default: false,
          localService: true,
          voiceURI: 'uk-UA-Lesya',
        } as SpeechSynthesisVoice,
      ];

      const startedFallback = await player.play({
        lang: 'ua',
        audioSegments: [
          {
            id: 'summary',
            items: [{ type: 'phrase', phraseId: 'common_intro_short' }],
          },
        ],
        speechSegments: [{ id: 'summary', text: 'Короткий звіт.' }],
      });

      expect(startedFallback).toBe(true);
      expect(player.getActiveEngine()).toBe('web_speech');
      expect(spoken).toEqual(['Короткий звіт.']);

      player.dispose();
      cache.dispose();
    } finally {
      globalThis.fetch = origFetch;
      if (origWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = origWindow;
      }
      if (origUtterance === undefined) {
        delete (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;
      } else {
        (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = origUtterance;
      }
    }
  });
});
