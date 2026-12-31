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
  buildFarmSummaryAudioSegment,
  buildTechnicalFindingAudioSegment,
  buildTechnicalReportAudioSegments,
  buildMorningReportAudioSegments,
  collectUniquePhraseIds,
  decimalToUkPhraseIds,
  integerToUkPhraseIds,
  numberWithUnitToUkPhraseIds,
  renderAudioSequenceToText,
} from './ukAudioSequencer';
import { TECHNICAL_VOICE_MESSAGE_CATALOG } from './technicalVoiceCatalog';
import type { TechnicalDiagnosticFinding, VoiceTechnicalDiagnosticsReport } from './voiceTechnicalDiagnostics';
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

  it('includes all 239 complete natural recordings and retains the 366 previous phrase IDs', () => {
    const natural = UK_AUDIO_PHRASES.filter(p => p.category === 'natural');
    expect(natural).toHaveLength(239);
    expect(UK_AUDIO_PHRASES).toHaveLength(605);
    for (const p of natural) {
      expect(fs.existsSync(path.resolve('public', p.path.slice(1)))).toBe(true);
    }
    for (let n = 1; n <= 30; n++) expect(UK_AUDIO_PHRASE_BY_ID.has(`natural_station_${n}`)).toBe(true);
    for (let n = 1; n <= 30; n++) expect(UK_AUDIO_PHRASE_BY_ID.has(`natural_in_days_${n}`)).toBe(true);
    for (let n = 0; n <= 100; n++) expect(UK_AUDIO_PHRASE_BY_ID.has(`natural_aw_${n}`)).toBe(true);
    for (let n = -10; n <= 50; n++) {
      const id = n < 0 ? `natural_temp_neg_${-n}` : `natural_temp_${n}`;
      expect(UK_AUDIO_PHRASE_BY_ID.has(id)).toBe(true);
    }
  });

  it('keeps public/audio/uk/manifest.json, audio_phrases.csv, and category folders synced, allowing generated MP3 files', () => {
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
      for (const file of audioFiles) {
        expect(file.endsWith('.mp3')).toBe(true);
        expect(UK_AUDIO_PHRASE_BY_ID.has(path.basename(file, '.mp3'))).toBe(true);
        const bytes = fs.readFileSync(path.join(dir, file));
        expect(bytes.length).toBeGreaterThan(128);
        const id3 = bytes.subarray(0, 3).toString() === 'ID3';
        const mpegFrame = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
        expect(id3 || mpegFrame).toBe(true);
      }
    }
  });
});

describe('Ukrainian Numeral Grammar & Agronomic Report Sequencer', () => {
  it('plays complete phrases for exactly two stations and two stations in each report category', () => {
    const empty = { totalStations: 2, urgentCount: 0, overwetCount: 0, prepareCount: 0, optimalCount: 0, unavailableCount: 0, lowBatteryCount: 0 };
    for (const mode of ['short', 'detailed', 'morning'] as const) {
      const two = buildFarmSummaryAudioSegment({ ...empty, urgentCount: 1, optimalCount: 1 }, mode);
      expect(collectUniquePhraseIds([two])).toContain('natural_count_stations_2');
      expect(collectUniquePhraseIds([two])).not.toContain('num_2_fem');
      expect(renderAudioSequenceToText(two.items)).toContain('У системі дві станції.');
      for (const category of ['urgent', 'overwet', 'prepare', 'optimal', 'unavailable'] as const) {
        const other = category === 'urgent' ? 'optimal' : 'urgent';
        const stats = { ...empty, totalStations: 4, [`${category}Count`]: 2, [`${other}Count`]: 2 };
        const segment = buildFarmSummaryAudioSegment(stats, mode);
        const ids = collectUniquePhraseIds([segment]);
        expect(ids).toContain(`natural_summary_${category}_2`);
        expect(ids).not.toContain('num_2_fem');
      }
      const many = buildFarmSummaryAudioSegment({ ...empty, totalStations: 22, urgentCount: 22 }, mode);
      expect(collectUniquePhraseIds([many])).toContain('num_20');
      expect(collectUniquePhraseIds([many])).toContain('num_2_fem');
      expect(collectUniquePhraseIds([many])).not.toContain('natural_count_stations_2');
      expect(collectUniquePhraseIds([many])).not.toContain('natural_summary_urgent_2');
    }
    expect(integerToUkPhraseIds(2, 'masc')).toEqual(['num_2']);
    expect(integerToUkPhraseIds(2, 'fem')).toEqual(['num_2_fem']);
  });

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
      'двадцять одна ціла чотири десяті градуса Цельсія.'
    );
    expect(speakIds(numberWithUnitToUkPhraseIds(4.1, 'mm_day', true))).toBe(
      'чотири цілі одна десята міліметра на добу.'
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
    expect(spoken).toContain('Культура огірок.');
    expect(spoken).toContain('Фаза росту батогів.');
    expect(spoken).toContain('Запас доступної води становить сімдесят вісім відсотків.');
    expect(spoken).toContain('Полив наразі не потрібен.');
    expect(spoken).not.toContain('Південна ділянка за посадкою');

    // Complete sentences are selected for supported values, without rounding
    // fractional temperatures to fit the recordings.
    expect(collectUniquePhraseIds([detailedSeg])).toEqual(expect.arrayContaining([
      'natural_station_3', 'natural_crop_cucumber', 'natural_aw_78', 'common_soil_temp_is',
    ]));
    const ids = (patch: Partial<typeof snapshot>) =>
      collectUniquePhraseIds([buildStationAudioSegment({ ...snapshot, ...patch }, 'detailed')]);
    expect(ids({ soilTempC: 20 })).toContain('natural_temp_20');
    expect(ids({ soilTempC: -1 })).toContain('natural_temp_neg_1');
    expect(ids({ soilTempC: 19.8 })).toContain('common_soil_temp_is');
    expect(ids({ soilTempC: 51 })).toContain('common_soil_temp_is');
    expect(ids({ stationNumber: 31 })).toContain('common_station_number');
    expect(ids({ evaluation: { ...snapshot.evaluation, awPercent: 120 } })).toContain('common_aw_is');

    // Both weather forecasts and sensor-dynamics estimates use one complete day
    // recording, rather than stitching together "через", a number and a day unit.
    const weatherForecast = (days: number) => ({
      weatherForecastAvailable: true, forecastSource: 'open_meteo_daily',
      daysUntilIrrigation: days,
    } as IrrigationForecastResult);
    const dynamicsForecast = (hours: number) => ({
      forecastSource: 'sensor_dynamics', fallbackHoursToThreshold: hours,
    } as IrrigationForecastResult);
    for (const mode of ['short', 'detailed', 'morning'] as const) {
      const forecastIds = (forecast: IrrigationForecastResult) =>
        collectUniquePhraseIds([buildStationAudioSegment({
          ...snapshot, isAgronomic: true,
          decision: { ...snapshot.decision, code: 'no_irrigation' }, forecast,
        }, mode)]);
      for (let days = 3; days <= 30; days++) {
        const direct = forecastIds(weatherForecast(days));
        expect(direct).toContain(`natural_in_days_${days}`);
        expect(direct).not.toContain('common_in_time');
        expect(direct.some(id => id.startsWith('unit_day_'))).toBe(false);
      }
      for (let days = 1; days <= 30; days++) {
        const estimated = forecastIds(dynamicsForecast(days * 24));
        expect(estimated).toContain(`natural_in_days_${days}`);
        expect(estimated).toContain('common_approx');
        expect(estimated).not.toContain('common_in_time');
      }
      expect(forecastIds(weatherForecast(0))).toContain('common_today');
      expect(forecastIds(weatherForecast(1))).toContain('common_tomorrow');
      expect(forecastIds(weatherForecast(2))).toContain('common_day_after_tomorrow');
      expect(forecastIds(weatherForecast(31))).toEqual(expect.arrayContaining([
        'common_in_time', 'num_31', 'unit_day_one',
      ]));
      expect(forecastIds(dynamicsForecast(12))).toEqual(expect.arrayContaining([
        'common_in_time', 'num_12', 'unit_hour_many',
      ]));
      expect(forecastIds(dynamicsForecast(31 * 24))).toEqual(expect.arrayContaining([
        'common_approx', 'common_in_time', 'num_31', 'unit_day_one',
      ]));
      const relative = collectUniquePhraseIds([buildStationAudioSegment({
        ...snapshot, isAgronomic: false,
        decision: { ...snapshot.decision, code: 'no_irrigation', relativeHoursToThreshold: 72 },
      }, mode)]);
      expect(relative).toContain('natural_in_days_3');
      expect(relative).toContain('common_approx');
      expect(relative).not.toContain('common_in_time');
    }
    expect(UK_AUDIO_PHRASE_BY_ID.get('natural_in_days_3')?.text).toBe('через три дні.');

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


describe('Offline technical and morning audio', () => {
  const finding: TechnicalDiagnosticFinding = {
    id: 'rx-warning', code: 'receiver_flash_not_ready', priority: 'critical',
    targetType: 'receiver', targetId: 'RX-01', targetLabel: 'RX-01',
    affectsAgronomicReliability: true, isRecovery: false, title: 'Пам’ять',
    confirmedFact: 'Пам’ять недоступна', probableCause: null, recommendedAction: null,
    displayText: 'Пам’ять недоступна', speechText: 'Пам’ять недоступна',
    messageIds: ['tech_diag_flash_not_ready_fact', 'tech_diag_flash_not_ready_action'],
  };
  const diagnostics: VoiceTechnicalDiagnosticsReport = {
    overallPriority: 'critical', hasDetailedTelemetry: true, hasReceiverTelemetry: true,
    hasDataProtectionTelemetry: true, period: '24h',
    counts: { critical: 1, attention: 0, info: 0, recovery: 0 },
    summaryDisplayText: 'Проблема', summarySpeechText: 'Проблема',
    findings: [finding], morningFindings: [finding], recoveryFindings: [],
    stationReliabilityNotes: {}, messageIds: finding.messageIds,
  };
  const stats = { totalStations: 21, urgentCount: 21, overwetCount: 0, prepareCount: 0, optimalCount: 0, unavailableCount: 0, lowBatteryCount: 0 };

  it('registers every structured diagnostic phrase and preserves segment IDs', () => {
    for (const id of Object.keys(TECHNICAL_VOICE_MESSAGE_CATALOG)) {
      expect(UK_AUDIO_PHRASE_BY_ID.has(id)).toBe(true);
    }
    const segment = buildTechnicalFindingAudioSegment(finding, []);
    expect(segment.id).toBe(finding.id);
    expect(renderAudioSequenceToText(segment.items)).toContain('Приймач номер один');
    expect(renderAudioSequenceToText(segment.items)).toContain('захист від втрати');
    const report = buildTechnicalReportAudioSegments(diagnostics, []);
    expect(report.map(s => s.id)).toEqual(['summary', finding.id]);
    expect(report[1].items.length).toBeGreaterThan(1);
    const morning = buildMorningReportAudioSegments([], stats, [finding]);
    expect(morning.map(s => s.id)).toEqual(['summary', finding.id]);
    expect(collectUniquePhraseIds(morning)).toContain('tech_diag_flash_not_ready_fact');
    expect(renderAudioSequenceToText(buildFarmSummaryAudioSegment(stats, 'morning').items)).toContain('двадцять одна ділянка потребує');
  });

  it('does not report normal operation without diagnostic data', () => {
    const result = buildTechnicalReportAudioSegments(null, []);
    expect(renderAudioSequenceToText(result[0].items)).toContain('недоступні');
    expect(collectUniquePhraseIds(result)).not.toContain('tech_diag_system_normal');
  });

  it('uses an explicit screen-details fallback for unregistered messages', () => {
    const segment = buildTechnicalFindingAudioSegment({ ...finding, targetId: 'custom-gateway', messageIds: [] }, []);
    expect(collectUniquePhraseIds([segment])).toContain('tech_target_receiver_generic');
    expect(collectUniquePhraseIds([segment])).toContain('tech_details_on_screen');
  });
});
