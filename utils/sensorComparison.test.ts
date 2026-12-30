import { describe, expect, it } from 'vitest';
import { buildSensorComparisonMatrix } from './sensorComparison';
import { createInitialDemoFarmBundle } from '../services/demoFarmService';
import type { SensorCalibration } from '../types';

describe('buildSensorComparisonMatrix', () => {
  it('compares multiple Harvest Demo Farm sensors and detects agronomic and irrigation differences', () => {
    const bundle = createInitialDemoFarmBundle();
    const matrix = buildSensorComparisonMatrix({
      sensorKeys: bundle.sensorColumns,
      selectedSensors: bundle.selectedSensors,
      sensorLabels: bundle.sensorLabels,
      preIrrigationThresholds: bundle.preIrrigationThresholds,
      sensorCalibrations: bundle.sensorCalibrations,
      lang: 'ua',
    });

    expect(matrix.sensors).toHaveLength(4);
    expect(matrix.sections.length).toBeGreaterThanOrEqual(4);
    expect(matrix.totalRows).toBeGreaterThan(10);
    expect(matrix.diffRows).toBeGreaterThan(0);

    const allRows = matrix.sections.flatMap((s) => s.rows);
    const cropRow = allRows.find((r) => r.id === 'crop');
    const soilRow = allRows.find((r) => r.id === 'soil_type');
    const methodRow = allRows.find((r) => r.id === 'irr_method');
    const areaRow = allRows.find((r) => r.id === 'area_ha');
    const visibilityRow = allRows.find((r) => r.id === 'visibility');

    expect(cropRow?.hasDiff).toBe(true);
    expect(soilRow?.hasDiff).toBe(true);
    expect(methodRow?.hasDiff).toBe(true);
    expect(areaRow?.hasDiff).toBe(true);
    expect(visibilityRow?.hasDiff).toBe(false);
  });

  it('reports zero differences when two sensors share identical settings', () => {
    const sharedCal: SensorCalibration = {
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'loam',
      allowableDepletionPct: 30,
      agronomicPoints: {
        useExperimentalCurve: true,
        verified: false,
      },
      agronomicSettings: {
        cropId: 'tomato',
        stageId: 'fruit_set',
        cultivationType: 'open_field',
        thresholdMode: 'dynamic',
        autoStage: false,
      },
      irrigationSystem: {
        method: 'drip',
        areaHa: 6,
        efficiency: 0.9,
        wettedFraction: 0.5,
        flowM3H: 24,
      },
    };

    const matrix = buildSensorComparisonMatrix({
      sensorKeys: ['Датчик №1', 'Датчик №2'],
      selectedSensors: ['Датчик №1', 'Датчик №2'],
      sensorLabels: { 'Датчик №1': 'Поле A', 'Датчик №2': 'Поле B' },
      preIrrigationThresholds: { 'Датчик №1': 70, 'Датчик №2': 70 },
      sensorCalibrations: { 'Датчик №1': sharedCal, 'Датчик №2': { ...sharedCal } },
      lang: 'en',
    });

    expect(matrix.sensors).toHaveLength(2);
    expect(matrix.diffRows).toBe(0);
    expect(matrix.sections.every((sec) => sec.diffCount === 0)).toBe(true);
  });

  it('handles mixed relative and agronomic sensors cleanly and surfaces mode differences', () => {
    const matrix = buildSensorComparisonMatrix({
      sensorKeys: ['Датчик №1', 'Датчик №2'],
      selectedSensors: ['Датчик №1'],
      sensorLabels: {},
      preIrrigationThresholds: { 'Датчик №1': 65, 'Датчик №2': 70 },
      sensorCalibrations: {
        'Датчик №1': {
          model: 'V1.2',
          mode: 'relative',
          useCustomRange: true,
          dryAdc: 780,
          wetAdc: 310,
          irrigationSystem: { method: 'sprinkler', areaHa: 12, manualNormM3Ha: 150 },
        },
        'Датчик №2': {
          model: 'SEN0308',
          mode: 'agronomic',
          soilTypeId: 'sandy_loam',
          agronomicSettings: {
            cropId: 'watermelon',
            stageId: 'fruit_fill',
            cultivationType: 'open_field',
            thresholdMode: 'static',
          },
          irrigationSystem: { method: 'drip', areaHa: 8, flowM3H: 20 },
        },
      },
      lang: 'ua',
    });

    const allRows = matrix.sections.flatMap((s) => s.rows);
    expect(allRows.find((r) => r.id === 'visibility')?.hasDiff).toBe(true);
    expect(allRows.find((r) => r.id === 'mode')?.hasDiff).toBe(true);
    expect(allRows.find((r) => r.id === 'model')?.hasDiff).toBe(true);
    expect(allRows.find((r) => r.id === 'manual_norm')?.hasDiff).toBe(true);
  });
});
