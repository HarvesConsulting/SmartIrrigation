import { afterEach, describe, expect, it } from 'vitest';
import {
  CROPS_DATABASE,
  buildCustomCropId,
  createCustomCropDraftFromTemplate,
  getAllCrops,
  getCropById,
  getCustomCrops,
  isCustomCropId,
  sanitizeCustomCropDefinition,
  setCustomCrops,
} from './crops';
import { resolveStationAgronomics } from '../utils/waterBalance';
import { buildVegetationTimelineModel } from '../utils/vegetationTimeline';
import { getLocalizedCropName, getLocalizedStageName } from '../utils/i18nHelpers';
import { mapSharedCropTypeToSmartCropId, mapSmartCropIdToSharedCropType } from '../utils/harvestFieldMapping';

describe('Custom Crops Registry & Agronomic Integration', () => {
  afterEach(() => {
    setCustomCrops([]);
  });

  it('generates Firestore-safe ASCII IDs from Ukrainian crop names', () => {
    const id = buildCustomCropId('Полуниця садова');
    expect(id).toMatch(/^[a-zA-Z0-9_-]+$/);
    expect(id.length).toBeLessThanOrEqual(64);
    expect(id.startsWith('custom_polunytsya')).toBe(true);
  });

  it('sanitizes custom crop bounds, 5 stages, monotonic fractions, and rejects empty names', () => {
    expect(sanitizeCustomCropDefinition({ name: '   ' })).toBeNull();

    const clean = sanitizeCustomCropDefinition({
      id: 'tomato', // collides with built-in ID -> must be regenerated
      name: 'Лохина',
      baseP: 0.99,
      defaultVegetationDays: 500,
      defaultNurseryDays: 2,
      stageFractions: [0.5, 0.3, 0.2, 0.99, 0.8],
      stages: [
        { id: 'establishment', name: 'Старт', p: 0.01, kc: 5, rootDepthCm: 1 },
        { id: 'vegetative', name: 'Ріст', p: 0.3, kc: 0.85, rootDepthCm: 25 },
        { id: 'flowering', name: 'Цвітіння', p: 0.25, kc: 1.0, rootDepthCm: 30 },
        { id: 'fruit_set', name: 'Ягода', p: 0.25, kc: 1.15, rootDepthCm: 35 },
        { id: 'ripening', name: 'Збір', p: 0.35, kc: 0.8, rootDepthCm: 35 },
      ],
    });

    expect(clean).not.toBeNull();
    expect(clean!.id).not.toBe('tomato');
    expect(clean!.isCustom).toBe(true);
    expect(clean!.baseP).toBe(0.8);
    expect(clean!.defaultVegetationDays).toBe(365);
    expect(clean!.defaultNurseryDays).toBe(7);
    expect(clean!.stages).toHaveLength(5);
    expect(clean!.stages[0].p).toBe(0.1);
    expect(clean!.stages[0].kc).toBe(2.5);
    expect(clean!.stages[0].rootDepthCm).toBe(5);
    expect(clean!.stageFractions).toHaveLength(5);
    expect(clean!.stageFractions[4]).toBe(1);
    for (let i = 1; i < 5; i++) {
      expect(clean!.stageFractions[i]).toBeGreaterThan(clean!.stageFractions[i - 1]);
    }
  });

  it('integrates custom crops across getCropById, waterBalance, timeline, i18n, and shared field mapping', () => {
    const draft = createCustomCropDraftFromTemplate('pepper');
    const strawberry = sanitizeCustomCropDefinition({
      ...draft,
      id: 'custom_strawberry_test',
      name: 'Полуниця',
      defaultVegetationDays: 90,
      baseP: 0.25,
    })!;

    setCustomCrops([strawberry]);

    expect(getCustomCrops()).toHaveLength(1);
    expect(getAllCrops()).toHaveLength(CROPS_DATABASE.length + 1);
    expect(isCustomCropId('custom_strawberry_test')).toBe(true);
    expect(getCropById('custom_strawberry_test').name).toBe('Полуниця');

    // Localization
    expect(getLocalizedCropName('custom_strawberry_test', 'ua')).toBe('Полуниця');
    expect(getLocalizedCropName('custom_strawberry_test', 'en')).toBe('Полуниця');
    expect(getLocalizedStageName('custom_strawberry_test', 'flowering', 'ua')).toBe('Цвітіння');

    // Agronomic resolution
    const agro = resolveStationAgronomics({
      mode: 'agronomic',
      model: 'SEN0308',
      soilTypeId: 'loam',
      agronomicSettings: {
        cropId: 'custom_strawberry_test',
        stageId: 'flowering',
        cultivationType: 'open_field',
      },
    });
    expect(agro.cropId).toBe('custom_strawberry_test');
    expect(agro.cropName).toBe('Полуниця');
    expect(agro.kc).toBeGreaterThan(0.5);

    // Vegetation timeline
    const timeline = buildVegetationTimelineModel({
      cropId: 'custom_strawberry_test',
      stageId: 'flowering',
      vegetationDays: 90,
      lang: 'ua',
    });
    expect(timeline).not.toBeNull();
    expect(timeline!.segments).toHaveLength(5);

    // Shared field mapping
    expect(mapSmartCropIdToSharedCropType('custom_strawberry_test')).toBe('Полуниця');
    expect(mapSharedCropTypeToSmartCropId('Полуниця')).toEqual({
      cropId: 'custom_strawberry_test',
      exactMatch: true,
    });
  });
});
