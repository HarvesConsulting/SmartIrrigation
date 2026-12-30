import { describe, expect, it } from 'vitest';
import { buildVegetationTimelineModel } from './vegetationTimeline';
import { CROPS_DATABASE, NURSERY_STAGES } from '../constants/crops';
import { resolveStationAgronomics } from './waterBalance';
import type { SensorCalibration } from '../types';

describe('buildVegetationTimelineModel', () => {
  it('computes overall progress strictly as daysSincePlanting / vegetationDays (not intra-stage progress)', () => {
    const calibration: SensorCalibration = {
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'loam',
      agronomicSettings: {
        cropId: 'cucumber',
        cultivationType: 'open_field',
        plantingDate: '2027-05-01',
        vegetationDays: 70,
        autoStage: true,
      },
    };

    // 45 days after 2027-05-01 => 2027-06-15 => Day 46/70 (~66% overall vegetation, fruiting phase 50%..84%)
    const agro = resolveStationAgronomics(calibration, 70, {
      dailyEtcMm: null,
      weatherValid: false,
      referenceDate: new Date(2027, 5, 15),
    });

    const model = buildVegetationTimelineModel({
      cropId: agro.cropId,
      stageId: agro.stageId,
      stageName: agro.stageName,
      plantingDate: agro.plantingDate,
      vegetationDays: agro.vegetationDays,
      daysSincePlanting: agro.daysSincePlanting,
      stageProgressPct: agro.stageProgressPct,
      isAutoStage: agro.isAutoStage,
      isNurseryMode: agro.isNurseryMode,
      lang: 'ua',
    });

    expect(model).not.toBeNull();
    expect(model!.cropId).toBe('cucumber');
    expect(model!.stageId).toBe('fruiting');
    expect(model!.hasDateProgress).toBe(true);
    expect(model!.daysSincePlanting).toBe(46);
    expect(model!.totalDays).toBe(70);
    expect(model!.overallProgressPct).toBe(Math.round((46 / 70) * 100));
    expect(model!.markerPct).toBeCloseTo((46 / 70) * 100, 1);

    // 5 proportional segments summing to 100%
    expect(model!.segments).toHaveLength(5);
    const totalWidth = model!.segments.reduce((acc, seg) => acc + seg.widthPct, 0);
    expect(totalWidth).toBeCloseTo(100, 5);

    // Segment states: 0,1,2 past; 3 current; 4 future
    expect(model!.segments.map((s) => s.state)).toEqual([
      'past',
      'past',
      'past',
      'current',
      'future',
    ]);
    expect(model!.segments[3].elapsedWithinSegmentPct).toBeGreaterThan(0);
    expect(model!.segments[3].elapsedWithinSegmentPct).toBeLessThan(100);
  });

  it('handles manual stage mode without plantingDate without inventing days or percentages', () => {
    const calibration: SensorCalibration = {
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'loam',
      agronomicSettings: {
        cropId: 'pepper',
        stageId: 'flowering',
        cultivationType: 'open_field',
        autoStage: false,
      },
    };

    const agro = resolveStationAgronomics(calibration, 70);
    const model = buildVegetationTimelineModel({
      cropId: agro.cropId,
      stageId: agro.stageId,
      stageName: agro.stageName,
      plantingDate: agro.plantingDate,
      vegetationDays: agro.vegetationDays,
      daysSincePlanting: agro.daysSincePlanting,
      stageProgressPct: agro.stageProgressPct,
      isAutoStage: agro.isAutoStage,
      isNurseryMode: agro.isNurseryMode,
      lang: 'ua',
    });

    expect(model).not.toBeNull();
    expect(model!.isAutoStage).toBe(false);
    expect(model!.hasDateProgress).toBe(false);
    expect(model!.daysSincePlanting).toBeNull();
    expect(model!.overallProgressPct).toBeNull();
    expect(model!.markerPct).toBeNull();
    expect(model!.segments[2].state).toBe('current');
    expect(model!.segments[2].elapsedWithinSegmentPct).toBe(0);
    expect(model!.segments[2].startDay).toBeNull();
  });

  it('uses nursery stages exclusively in nursery mode and never mixes with open-field stages', () => {
    const calibration: SensorCalibration = {
      model: 'SEN0308',
      mode: 'agronomic',
      soilTypeId: 'peat_mix',
      agronomicSettings: {
        cropId: 'tomato',
        cultivationType: 'greenhouse',
        isNurseryMode: true,
        plantingDate: '2027-03-01',
        vegetationDays: 45,
        autoStage: true,
      },
    };

    const agro = resolveStationAgronomics(calibration, 75, {
      dailyEtcMm: null,
      weatherValid: false,
      referenceDate: new Date(2027, 2, 26), // Day 26/45 -> nursery_active
    });

    const model = buildVegetationTimelineModel({
      cropId: agro.cropId,
      stageId: agro.stageId,
      stageName: agro.stageName,
      plantingDate: agro.plantingDate,
      vegetationDays: agro.vegetationDays,
      daysSincePlanting: agro.daysSincePlanting,
      stageProgressPct: agro.stageProgressPct,
      isAutoStage: agro.isAutoStage,
      isNurseryMode: agro.isNurseryMode,
      lang: 'en',
    });

    expect(model).not.toBeNull();
    expect(model!.isNurseryMode).toBe(true);
    expect(model!.segments).toHaveLength(NURSERY_STAGES.length);
    expect(model!.segments.map((s) => s.id)).toEqual(NURSERY_STAGES.map((s) => s.id));
    expect(model!.stageId).toBe('nursery_active');
    expect(model!.daysSincePlanting).toBe(26);
    expect(model!.totalDays).toBe(45);
  });

  it('returns null when cropId or stageId is missing or invalid', () => {
    expect(buildVegetationTimelineModel({ lang: 'ua' })).toBeNull();
    expect(
      buildVegetationTimelineModel({ cropId: 'unknown_crop', stageId: 'flowering', lang: 'ua' })
    ).toBeNull();
    expect(
      buildVegetationTimelineModel({ cropId: 'tomato', stageId: 'nonexistent_stage', lang: 'ua' })
    ).toBeNull();
    // Mismatched nursery mode vs field stageId
    expect(
      buildVegetationTimelineModel({
        cropId: 'tomato',
        stageId: 'fruit_set',
        isNurseryMode: true,
        lang: 'ua',
      })
    ).toBeNull();
  });

  it('produces valid proportional timelines for every crop in CROPS_DATABASE in both UA and EN', () => {
    for (const crop of CROPS_DATABASE) {
      for (const lang of ['ua', 'en'] as const) {
        const midStage = crop.stages[2];
        const model = buildVegetationTimelineModel({
          cropId: crop.id,
          stageId: midStage.id,
          stageName: midStage.name,
          isAutoStage: false,
          isNurseryMode: false,
          lang,
        });
        expect(model).not.toBeNull();
        expect(model!.segments).toHaveLength(crop.stages.length);
        const sumWidth = model!.segments.reduce((s, seg) => s + seg.widthPct, 0);
        expect(sumWidth).toBeCloseTo(100, 4);
        expect(model!.segments.every((seg) => seg.shortLabel.length > 0)).toBe(true);
      }
    }
  });
});
