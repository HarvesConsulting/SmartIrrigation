import { describe, expect, it } from 'vitest';
import type {
  SensorCalibration,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../types';
import {
  applySharedFieldToStationConfig,
  extractSharedUpdatesFromStation,
  findMatchingSharedFieldCandidates,
  mapSharedCropTypeToSmartCropId,
  mapSharedIrrigationTypeToSmartMethod,
  mapSharedSoilTypeToSmartSoilId,
  mapSmartCropIdToSharedCropType,
  mapSmartIrrigationMethodToSharedType,
  mapSmartSoilIdToSharedSoilType,
  pickPreferredSeasonForField,
} from './harvestFieldMapping';
import {
  sanitizeSharedFarmInput,
  sanitizeSharedFieldInput,
  sanitizeSharedSeasonInput,
} from '../services/harvestSharedFieldsService';
import { buildSmartIrrigationExchangeSnapshot } from '../types/ecosystemExchange';

const sampleField: SharedFieldPassport = {
  id: 'field_south_1',
  ownerId: 'user_abc',
  farmId: 'farm_default_user_abc',
  fieldName: 'Південне поле №1',
  areaHa: 12.5,
  country: 'Україна',
  region: 'Херсонська обл.',
  latitude: 46.6354,
  longitude: 32.6169,
  timezone: 'Europe/Kyiv',
  cultivationType: 'open_field',
  soilType: 'Суглинковий',
  irrigationType: 'Краплинне зрошення',
};

const sampleSeason2025: SharedFieldSeason = {
  seasonId: 'season_2025_pepper',
  fieldId: 'field_south_1',
  ownerId: 'user_abc',
  year: 2025,
  cropType: 'Перець',
  hybridName: 'Геркулес F1',
  plantingDate: '2025-05-05',
};

const sampleSeason2026: SharedFieldSeason = {
  seasonId: 'season_2026_tomato',
  fieldId: 'field_south_1',
  ownerId: 'user_abc',
  year: 2026,
  cropType: 'Томат',
  hybridName: 'Бобкат F1',
  plantingDate: '2026-05-10',
};

describe('Harvest Consulting shared field passport mapping & sync', () => {
  it('maps crop, soil, and irrigation types bidirectionally between Crop Protection and Smart Irrigation', () => {
    expect(mapSharedCropTypeToSmartCropId('Томат')).toEqual({ cropId: 'tomato', exactMatch: true });
    expect(mapSharedCropTypeToSmartCropId('Перець')).toEqual({ cropId: 'pepper', exactMatch: true });
    expect(mapSharedCropTypeToSmartCropId('Капуста')).toEqual({ cropId: 'cabbage', exactMatch: true });
    expect(mapSmartCropIdToSharedCropType('tomato')).toBe('Томат');
    expect(mapSmartCropIdToSharedCropType('pepper')).toBe('Перець');

    expect(mapSharedSoilTypeToSmartSoilId('Суглинковий')).toBe('loam');
    expect(mapSharedSoilTypeToSmartSoilId('Супіщаний')).toBe('sandy_loam');
    expect(mapSharedSoilTypeToSmartSoilId('Торф’яний субстрат')).toBe('peat_mix');
    expect(mapSmartSoilIdToSharedSoilType('loam')).toBe('Суглинковий');

    expect(mapSharedIrrigationTypeToSmartMethod('Краплинне зрошення')).toBe('drip');
    expect(mapSharedIrrigationTypeToSmartMethod('Дощування (Pivot)')).toBe('sprinkler');
    expect(mapSharedIrrigationTypeToSmartMethod('Поверхневий полив')).toBe('surface');
    expect(mapSmartIrrigationMethodToSharedType('drip')).toBe('Краплинне зрошення');
  });

  it('auto-populates all shared field & season parameters while preserving SEN0308 ADC calibration and hydraulics', () => {
    const existingStation: SensorCalibration = {
      stationId: '4',
      model: 'SEN0308',
      mode: 'agronomic',
      dryAdc: 2850,
      wetAdc: 1120,
      airAdc: 3100,
      agronomicPoints: {
        useExperimentalCurve: false,
        rawSat: 1050,
        rawFc: 1420,
        rawPwp: 2450,
        rawAir: 3100,
        verified: true,
      },
      irrigationSystem: {
        method: 'drip',
        flowM3H: 24,
        wettedFraction: 0.45,
        efficiency: 0.92,
        localEtShareAlpha: 0.55,
        localEtShareCalibrated: true,
      },
    };

    const result = applySharedFieldToStationConfig({
      field: sampleField,
      season: sampleSeason2026,
      existingCalibration: existingStation,
      existingLabel: 'Датчик №4',
      isExplicitSelection: true,
    });

    expect(result.label).toBe('Південне поле №1');
    expect(result.calibration.sharedFieldLink).toEqual({
      sharedFarmId: 'farm_default_user_abc',
      sharedFieldId: 'field_south_1',
      sharedSeasonId: 'season_2026_tomato',
      sharedSeasonYear: 2026,
      hybridName: 'Бобкат F1',
    });
    expect(result.calibration.agronomicSettings?.cropId).toBe('tomato');
    expect(result.calibration.agronomicSettings?.plantingDate).toBe('2026-05-10');
    expect(result.calibration.agronomicSettings?.fieldCoords).toEqual({
      lat: 46.6354,
      lon: 32.6169,
      label: 'Херсонська обл.',
    });
    expect(result.calibration.soilTypeId).toBe('loam');
    expect(result.calibration.irrigationSystem?.areaHa).toBe(12.5);

    // Critical invariants: SEN0308 calibration & hydraulic params MUST remain untouched
    expect(result.calibration.agronomicPoints).toEqual(existingStation.agronomicPoints);
    expect(result.calibration.dryAdc).toBe(2850);
    expect(result.calibration.wetAdc).toBe(1120);
    expect(result.calibration.irrigationSystem?.flowM3H).toBe(24);
    expect(result.calibration.irrigationSystem?.wettedFraction).toBe(0.45);
    expect(result.calibration.irrigationSystem?.efficiency).toBe(0.92);
    expect(result.calibration.irrigationSystem?.localEtShareAlpha).toBe(0.55);
  });

  it('supports multiple stations & sectors bound to one shared field without overwriting sector areas', () => {
    const sector1Cal: SensorCalibration = {
      stationId: '1',
      model: 'SEN0308',
      mode: 'agronomic',
      irrigationSystem: {
        sectorId: 'Сектор А',
        areaHa: 4.0,
        flowM3H: 18,
        method: 'drip',
      },
    };
    const sector2Cal: SensorCalibration = {
      stationId: '2',
      model: 'SEN0308',
      mode: 'agronomic',
      irrigationSystem: {
        sectorId: 'Сектор Б',
        areaHa: 8.5,
        flowM3H: 36,
        method: 'drip',
      },
    };

    const res1 = applySharedFieldToStationConfig({
      field: sampleField,
      season: sampleSeason2026,
      existingCalibration: sector1Cal,
      existingLabel: 'Південне — Сектор А',
      isExplicitSelection: false,
    });
    const res2 = applySharedFieldToStationConfig({
      field: sampleField,
      season: sampleSeason2026,
      existingCalibration: sector2Cal,
      existingLabel: 'Південне — Сектор Б',
      isExplicitSelection: false,
    });

    // Both stations share the exact same sharedFieldId & sharedSeasonId
    expect(res1.calibration.sharedFieldLink?.sharedFieldId).toBe('field_south_1');
    expect(res2.calibration.sharedFieldLink?.sharedFieldId).toBe('field_south_1');

    // Sector-specific areas, labels, and flows remain independent
    expect(res1.calibration.irrigationSystem?.areaHa).toBe(4.0);
    expect(res2.calibration.irrigationSystem?.areaHa).toBe(8.5);
    expect(res1.label).toBe('Південне — Сектор А');
    expect(res2.label).toBe('Південне — Сектор Б');

    // Outbound sync from a sector station must NOT overwrite whole-field area (12.5 ha) with sector area (4.0 ha)
    const outbound = extractSharedUpdatesFromStation({
      existingField: sampleField,
      existingSeason: sampleSeason2026,
      stationLabel: res1.label,
      calibration: res1.calibration,
    });
    expect(outbound.fieldPatch).toBeNull();
  });

  it('extracts outbound field & season updates when shared parameters are edited in Smart Irrigation', () => {
    const editedCalibration: SensorCalibration = {
      soilTypeId: 'sandy_loam',
      agronomicSettings: {
        cropId: 'pepper',
        cultivationType: 'open_field',
        plantingDate: '2026-05-18',
        fieldCoords: { lat: 46.64, lon: 32.62, label: 'Херсонська обл.' },
      },
      irrigationSystem: {
        method: 'drip',
        areaHa: 14.0,
      },
      sharedFieldLink: {
        sharedFarmId: 'farm_default_user_abc',
        sharedFieldId: 'field_south_1',
        sharedSeasonId: 'season_2026_tomato',
        sharedSeasonYear: 2026,
        hybridName: 'Клаудіо F1',
      },
    };

    const { fieldPatch, seasonPatch } = extractSharedUpdatesFromStation({
      existingField: sampleField,
      existingSeason: sampleSeason2026,
      stationLabel: 'Південне поле №1 (розширене)',
      calibration: editedCalibration,
    });

    expect(fieldPatch).not.toBeNull();
    expect(fieldPatch?.fieldName).toBe('Південне поле №1 (розширене)');
    expect(fieldPatch?.areaHa).toBe(14.0);
    expect(fieldPatch?.soilType).toBe('Супіщаний');

    expect(seasonPatch).not.toBeNull();
    expect(seasonPatch?.cropType).toBe('Перець');
    expect(seasonPatch?.hybridName).toBe('Клаудіо F1');
    expect(seasonPatch?.plantingDate).toBe('2026-05-18');
  });

  it('separates seasons by year without losing historical season records', () => {
    const picked2026 = pickPreferredSeasonForField(
      [sampleSeason2025, sampleSeason2026],
      undefined,
      2026
    );
    expect(picked2026?.seasonId).toBe('season_2026_tomato');

    const pickedExplicit2025 = pickPreferredSeasonForField(
      [sampleSeason2025, sampleSeason2026],
      'season_2025_pepper',
      2026
    );
    expect(pickedExplicit2025?.seasonId).toBe('season_2025_pepper');
    expect(pickedExplicit2025?.cropType).toBe('Перець');
  });

  it('finds matching existing shared fields for safe legacy linking without duplicates', () => {
    const candidates = findMatchingSharedFieldCandidates({
      stationLabel: 'Південне поле №1',
      calibration: {
        agronomicSettings: {
          cropId: 'tomato',
          cultivationType: 'open_field',
          fieldCoords: { lat: 46.635, lon: 32.617 },
        },
        irrigationSystem: { areaHa: 12.4 },
      },
      fields: [sampleField],
      seasonsByFieldId: { [sampleField.id]: [sampleSeason2026] },
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0].field.id).toBe('field_south_1');
    expect(candidates[0].reasons).toContain('exact_name');
    expect(candidates[0].reasons).toContain('coords_close');
  });

  it('sanitizes farm, field, and season payloads strictly according to Harvest Consulting Firestore rules', () => {
    const farm = sanitizeSharedFarmInput({
      farmName: '  ФГ Світанок  ',
      region: 'Волинська обл.',
      defaultPlotType: 'field',
      defaultAreaUnit: 'га',
    });
    expect(farm.farmName).toBe('ФГ Світанок');

    const field = sanitizeSharedFieldInput({
      farmId: 'farm_default_user_abc',
      fieldName: 'Поле №3',
      areaHa: 5.25,
      latitude: 50.4501,
      longitude: 30.5234,
      cultivationType: 'open_field',
      soilType: 'Суглинковий',
    });
    expect(field.country).toBe('Україна');
    expect(field.areaHa).toBe(5.25);

    expect(() =>
      sanitizeSharedFieldInput({
        farmId: 'invalid id with spaces!',
        fieldName: 'Test',
        areaHa: 2,
      })
    ).toThrow();

    const season = sanitizeSharedSeasonInput({
      fieldId: 'field_south_1',
      year: 2026,
      cropType: 'Томат',
      hybridName: 'Бобкат F1',
      plantingDate: '2026-05-10',
    });
    expect(season.year).toBe(2026);
    expect(season.plantingDate).toBe('2026-05-10');
  });

  it('builds read-only ecosystem exchange snapshot with explicit non-leaf-wetness guard', () => {
    const snapshot = buildSmartIrrigationExchangeSnapshot({
      ownerId: 'user_abc',
      farmId: 'farm_default_user_abc',
      fieldId: 'field_south_1',
      seasonId: 'season_2026_tomato',
      seasonYear: 2026,
      cultivationType: 'open_field',
      cropId: 'tomato',
      hybridName: 'Бобкат F1',
      stations: [
        {
          sensorKey: 'Датчик вологості №1',
          stationId: '1',
          calibration: {
            agronomicPoints: { verified: true },
            irrigationSystem: { sectorId: 'Сектор А', method: 'drip' },
          },
          soilTempC: 21.4,
          measuredAtMs: Date.UTC(2026, 5, 1, 10, 0),
        },
      ],
    });

    expect(snapshot.module).toBe('smart_irrigation');
    expect(snapshot.fieldKey.fieldId).toBe('field_south_1');
    expect(snapshot.soilMoistureStations).toHaveLength(1);
    expect(snapshot.soilMoistureStations[0].isLeafWetnessProxy).toBe(false);
    expect(snapshot.soilMoistureStations[0].calibrationVerified).toBe(true);
  });
});
