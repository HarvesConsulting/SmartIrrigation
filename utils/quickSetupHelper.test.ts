import { describe, expect, it } from 'vitest';
import type { SensorCalibration } from '../types';
import {
  applyQuickSetupToStationConfig,
  buildQuickSetupCapabilities,
  buildQuickSetupDraftFromStation,
  detectUnconfiguredStations,
  type StationConfigBundle,
} from './quickSetupHelper';

const FARM_LOC = { lat: 51.6578, lon: 24.5264, label: 'Ратне' };

describe('Stage 5 Quick Setup Helper', () => {
  it('detects only truly unconfigured stations and skips demo or already saved stations', () => {
    const columns = ['Датчик вологості №1', 'Датчик вологості №2', 'Датчик вологості №3'];
    const existingDocIds = new Set(['st_1']);
    const calibrations: Record<string, SensorCalibration> = {
      'Датчик вологості №1': { mode: 'agronomic', soilTypeId: 'loam' },
      'Датчик вологості №2': { mode: 'relative' },
      'Датчик вологості №3': { mode: 'relative', agronomicSettings: { cropId: 'tomato' } },
    };
    const labels: Record<string, string> = {};

    expect(detectUnconfiguredStations(columns, calibrations, labels, existingDocIds, false)).toEqual([
      'Датчик вологості №2',
    ]);

    // Never triggers on demo farms
    expect(detectUnconfiguredStations(columns, calibrations, labels, new Set(), true)).toEqual([]);
  });

  it('handles "unknown" soil safely without silently guessing soil or enabling agronomic mode', () => {
    const sensor = 'Датчик вологості №2';
    const baseBundle: StationConfigBundle = {
      selectedSensors: [],
      sensorLabels: {},
      preIrrigationThresholds: {},
      sensorCalibrations: {},
    };

    const draft = buildQuickSetupDraftFromStation({
      sensorKey: sensor,
      enterpriseLocation: FARM_LOC,
      isNewUnconfigured: true,
    });
    draft.fieldName = 'Нове поле Південь';
    draft.cropId = 'cucumber';
    draft.soilChoice = 'unknown';
    draft.interpretationMode = 'agronomic'; // Even if toggled, unknown soil must force relative mode

    const merged = applyQuickSetupToStationConfig(draft, baseBundle);
    const savedCal = merged.sensorCalibrations[sensor];

    expect(merged.selectedSensors).toEqual([sensor]);
    expect(merged.sensorLabels[sensor]).toBe('Нове поле Південь');
    expect(savedCal.mode).toBe('relative');
    expect(savedCal.soilTypeId).toBeUndefined();
    expect(savedCal.agronomicPoints?.verified).not.toBe(true);

    const caps = buildQuickSetupCapabilities(draft, undefined, 'ua');
    expect(caps.isRelativeMode).toBe(true);
    expect(caps.missingToRefine.some((m) => m.includes('ґрунт'))).toBe(true);
    expect(caps.missingToRefine.some((m) => m.includes('калібрування'))).toBe(true);
  });

  it('preserves existing verified calibration, custom pro parameters, and other stations without duplicates', () => {
    const sensor1 = 'Датчик вологості №1';
    const sensor2 = 'Датчик вологості №2';
    const existingCal1: SensorCalibration = {
      stationId: '1',
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'loam',
      batteryCorrection: 0.925,
      allowableDepletionPct: 35,
      agronomicPoints: {
        useExperimentalCurve: false,
        rawSat: 620,
        rawFc: 880,
        rawPwp: 1750,
        rawAir: 2950,
        verified: true,
      },
      agronomicSettings: {
        cropId: 'tomato',
        stageId: 'flowering',
        cultivationType: 'open_field',
        customKc: 1.08,
        customP: 0.33,
        rootDepthCm: 42,
        thresholdMode: 'dynamic',
        autoThreshold: true,
      },
      irrigationSystem: {
        method: 'drip',
        areaHa: 3.5,
        efficiency: 0.88,
        wettedFraction: 0.45,
        maxSingleDoseMm: 22,
        localEtShareAlpha: 0.52,
        localEtShareCalibrated: true,
      },
    };

    const existingBundle: StationConfigBundle = {
      selectedSensors: [sensor1, sensor2],
      sensorLabels: { [sensor1]: 'Поле 1', [sensor2]: 'Теплиця 2' },
      preIrrigationThresholds: { [sensor1]: 68, [sensor2]: 72 },
      sensorCalibrations: {
        [sensor1]: existingCal1,
        [sensor2]: { stationId: '2', mode: 'relative' },
      },
    };

    const draft = buildQuickSetupDraftFromStation({
      sensorKey: sensor1,
      calibration: existingCal1,
      label: 'Поле 1',
      enterpriseLocation: FARM_LOC,
    });

    // Only edit the field name; leave crop, soil, and irrigation method unchanged
    draft.fieldName = 'Поле 1 — Оновлене';

    const merged = applyQuickSetupToStationConfig(draft, existingBundle);

    // Zero duplicates and untouched second station
    expect(merged.selectedSensors).toEqual([sensor1, sensor2]);
    expect(merged.sensorLabels[sensor2]).toBe('Теплиця 2');
    expect(merged.preIrrigationThresholds[sensor1]).toBe(68);
    expect(merged.preIrrigationThresholds[sensor2]).toBe(72);

    // All verified calibration & pro settings preserved intact
    const updated1 = merged.sensorCalibrations[sensor1];
    expect(updated1.agronomicPoints).toEqual(existingCal1.agronomicPoints);
    expect(updated1.batteryCorrection).toBe(0.925);
    expect(updated1.agronomicSettings?.customKc).toBe(1.08);
    expect(updated1.agronomicSettings?.customP).toBe(0.33);
    expect(updated1.agronomicSettings?.rootDepthCm).toBe(42);
    expect(updated1.irrigationSystem?.efficiency).toBe(0.88);
    expect(updated1.irrigationSystem?.wettedFraction).toBe(0.45);
    expect(updated1.irrigationSystem?.maxSingleDoseMm).toBe(22);
    expect(updated1.irrigationSystem?.localEtShareAlpha).toBe(0.52);
    expect(updated1.irrigationSystem?.localEtShareCalibrated).toBe(true);
  });

  it('supports incomplete irrigation parameters and calculates drip tape flow when chosen', () => {
    const sensor = 'Датчик вологості №4';
    const emptyBundle: StationConfigBundle = {
      selectedSensors: [],
      sensorLabels: {},
      preIrrigationThresholds: {},
      sensorCalibrations: {},
    };

    // Case A: Incomplete data (no area, no flow) — completes cleanly with honest summary
    const incompleteDraft = buildQuickSetupDraftFromStation({
      sensorKey: sensor,
      enterpriseLocation: FARM_LOC,
      isNewUnconfigured: true,
    });
    incompleteDraft.soilChoice = 'loam';
    incompleteDraft.interpretationMode = 'agronomic';
    incompleteDraft.flowInputMode = 'skip';

    const mergedIncomplete = applyQuickSetupToStationConfig(incompleteDraft, emptyBundle);
    expect(mergedIncomplete.sensorCalibrations[sensor].irrigationSystem?.areaHa).toBeUndefined();
    expect(mergedIncomplete.sensorCalibrations[sensor].irrigationSystem?.flowM3H).toBeUndefined();
    expect(mergedIncomplete.sensorCalibrations[sensor].agronomicPoints?.verified).toBe(false);
    expect(mergedIncomplete.sensorCalibrations[sensor].agronomicPoints?.useExperimentalCurve).toBe(true);

    const capsIncomplete = buildQuickSetupCapabilities(incompleteDraft, undefined, 'ua');
    expect(capsIncomplete.isIndicativeSoil).toBe(true);
    expect(capsIncomplete.isIndicativeCalibration).toBe(true);
    expect(capsIncomplete.effectiveFlowM3H).toBeNull();
    expect(capsIncomplete.missingToRefine.some((m) => m.includes('продуктивність'))).toBe(true);

    // Case B: Split field into sector + drip tape calculator
    const dripDraft = buildQuickSetupDraftFromStation({
      sensorKey: sensor,
      enterpriseLocation: FARM_LOC,
      isNewUnconfigured: true,
    });
    dripDraft.fieldAreaHa = '10';
    dripDraft.isSplitIntoSectors = true;
    dripDraft.sectorAreaHa = '2.5';
    dripDraft.sectorId = 'Сектор А';
    dripDraft.soilChoice = 'sandy_loam';
    dripDraft.interpretationMode = 'agronomic';
    dripDraft.irrigationMethod = 'drip';
    dripDraft.flowInputMode = 'drip_tape';
    dripDraft.emitterFlowLh = '1.0';
    dripDraft.emitterSpacingM = '0.2';
    dripDraft.lineSpacingM = '1.5';

    const mergedDrip = applyQuickSetupToStationConfig(dripDraft, emptyBundle);
    const irr = mergedDrip.sensorCalibrations[sensor].irrigationSystem;
    expect(irr?.areaHa).toBe(2.5);
    expect(irr?.sectorId).toBe('Сектор А');
    expect(irr?.flowM3H).toBeUndefined(); // Calculated from tape, not fake measured flow
    expect(irr?.emitterFlowLh).toBe(1.0);
    expect(irr?.emitterSpacingM).toBe(0.2);
    expect(irr?.lineSpacingM).toBe(1.5);

    const capsDrip = buildQuickSetupCapabilities(dripDraft, undefined, 'ua');
    // 10 * 1.0 / (0.2 * 1.5) = 33.333 m3/ha/h -> * 2.5 ha = 83.333 m3/h
    expect(capsDrip.calculatedFlowM3HaH).toBeCloseTo(33.333, 2);
    expect(capsDrip.effectiveFlowM3H).toBeCloseTo(83.333, 2);
  });

  it('auto-detects growth stage from planting date and sets autoStage without manual Kc/p/Zr', () => {
    const sensor = 'Датчик вологості №5';
    const draft = buildQuickSetupDraftFromStation({
      sensorKey: sensor,
      enterpriseLocation: FARM_LOC,
      isNewUnconfigured: true,
    });
    const fortyDaysAgo = new Date(Date.now() - 40 * 86400000);
    const iso = `${fortyDaysAgo.getFullYear()}-${String(fortyDaysAgo.getMonth() + 1).padStart(2, '0')}-${String(fortyDaysAgo.getDate()).padStart(2, '0')}`;
    draft.cropId = 'tomato';
    draft.plantingDate = iso;
    draft.soilChoice = 'loam';

    const merged = applyQuickSetupToStationConfig(draft, {
      selectedSensors: [],
      sensorLabels: {},
      preIrrigationThresholds: {},
      sensorCalibrations: {},
    });

    const agro = merged.sensorCalibrations[sensor].agronomicSettings;
    expect(agro?.cropId).toBe('tomato');
    expect(agro?.autoStage).toBe(true);
    expect(agro?.plantingDate).toBe(iso);
    expect(agro?.stageId).toBeTruthy();
    expect(agro?.customKc).toBeUndefined();
    expect(agro?.customP).toBeUndefined();
    expect(agro?.rootDepthCm).toBeUndefined();
  });
});
