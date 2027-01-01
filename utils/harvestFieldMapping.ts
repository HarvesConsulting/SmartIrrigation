import type {
  CultivationType,
  IrrigationMethod,
  SaveSharedFieldPassportInput,
  SaveSharedFieldSeasonInput,
  SensorCalibration,
  SharedFieldLink,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../types';
import {
  getAllCrops,
  DEFAULT_CROP_ID,
  computeAutoGrowthStage,
  getCropById,
  getCropStageById,
  getDefaultVegetationDaysForContext,
} from '../constants/crops';
import { SOIL_TYPES } from '../constants/soilTypes';

// ============================================================================
// Bidirectional Mapping: Crop Protection (Pesticides2) <-> Smart Irrigation
// ============================================================================

/**
 * Canonical Ukrainian crop names used in Crop Protection (`Pesticides2` enum CropType).
 * Kept as plain strings to support both standard Harvest Consulting crops and custom crops.
 */
const SMART_CROP_TO_SHARED_CROP: Record<string, string> = {
  tomato: 'Томат',
  pepper: 'Перець',
  eggplant: 'Баклажан',
  cabbage: 'Капуста',
  broccoli: 'Броколі',
  cucumber: 'Огірок',
  zucchini: 'Кабачок',
  onion: 'Цибуля',
  carrot: 'Морква',
  watermelon: 'Кавун',
  celery: 'Селера',
  apple: 'Яблуня',
  apricot: 'Абрикос',
  sweet_cherry: 'Черешня',
};

const SHARED_CROP_MATCHERS: Array<{ cropId: string; keywords: string[] }> = [
  { cropId: 'tomato', keywords: ['томат', 'помідор', 'tomato'] },
  { cropId: 'pepper', keywords: ['перець', 'перц', 'pepper'] },
  { cropId: 'eggplant', keywords: ['баклажан', 'eggplant', 'aubergine'] },
  { cropId: 'broccoli', keywords: ['броколі', 'брокколі', 'broccoli', 'цвітн'] },
  { cropId: 'cabbage', keywords: ['капуст', 'cabbage'] },
  { cropId: 'cucumber', keywords: ['огір', 'cucumber'] },
  { cropId: 'zucchini', keywords: ['кабач', 'цукіні', 'zucchini', 'гарбуз', 'pumpkin', 'squash'] },
  { cropId: 'onion', keywords: ['цибул', 'порей', 'часник', 'onion', 'leek', 'garlic'] },
  { cropId: 'carrot', keywords: ['моркв', 'буряк', 'дайкон', 'carrot', 'beet'] },
  { cropId: 'watermelon', keywords: ['кавун', 'дин', 'watermelon', 'melon'] },
  { cropId: 'celery', keywords: ['селер', 'салат', 'celery', 'lettuce'] },
  { cropId: 'apple', keywords: ['яблун', 'яблук', 'apple', 'malus'] },
  { cropId: 'apricot', keywords: ['абрикос', 'apricot', 'armeniaca'] },
  { cropId: 'sweet_cherry', keywords: ['черешн', 'sweet cherry', 'cherry', 'prunus avium'] },
];

/**
 * Maps a Smart Irrigation `cropId` (e.g. `'tomato'`) to the canonical Harvest Consulting
 * shared `cropType` string (e.g. `'Томат'`).
 */
export function mapSmartCropIdToSharedCropType(cropId?: string, fallbackName?: string): string {
  if (cropId && SMART_CROP_TO_SHARED_CROP[cropId]) {
    return SMART_CROP_TO_SHARED_CROP[cropId];
  }
  const trimmedFallback = fallbackName?.trim();
  if (trimmedFallback) return trimmedFallback.slice(0, 80);
  const found = getAllCrops().find((c) => c.id === cropId);
  return found ? found.name : 'Томат';
}

/**
 * Maps a shared `field_seasons.cropType` string (e.g. `'Томат'`, `'Перець'`, `'Tomato'`)
 * to the closest Smart Irrigation FAO-56 `cropId`. Returns `{ cropId, exactMatch }`.
 */
export function mapSharedCropTypeToSmartCropId(
  sharedCropType?: string
): { cropId: string; exactMatch: boolean } {
  const normalized = (sharedCropType || '').trim().toLowerCase();
  if (!normalized) {
    return { cropId: DEFAULT_CROP_ID, exactMatch: false };
  }
  // Exact Smart Irrigation ID or custom crop name match
  const allCrops = getAllCrops();
  const direct = allCrops.find(
    (c) => c.id === normalized || c.name.trim().toLowerCase() === normalized
  );
  if (direct) return { cropId: direct.id, exactMatch: true };

  for (const matcher of SHARED_CROP_MATCHERS) {
    if (matcher.keywords.some((kw) => normalized.includes(kw))) {
      return { cropId: matcher.cropId, exactMatch: true };
    }
  }
  return { cropId: DEFAULT_CROP_ID, exactMatch: false };
}

const SMART_SOIL_TO_SHARED_LABEL: Record<string, string> = {
  sand: 'Піщаний',
  sandy_loam: 'Супіщаний',
  loam: 'Суглинковий',
  clay_loam: 'Важкосуглинковий',
  clay: 'Глинистий',
  peat_mix: 'Торф’яний',
  loamy_sand: 'Супісок легкий',
  silt_loam: 'Пилуватий суглинок',
  sandy_clay_loam: 'Піщано-глинистий суглинок',
  silty_clay_loam: 'Пилувато-глинистий суглинок',
};

const SHARED_SOIL_MATCHERS: Array<{ soilTypeId: string; keywords: string[] }> = [
  { soilTypeId: 'peat_mix', keywords: ['торф', 'субстрат', 'кокос', 'peat', 'substrate'] },
  { soilTypeId: 'sandy_loam', keywords: ['супіщ', 'супісок', 'sandy_loam', 'sandy loam'] },
  { soilTypeId: 'loamy_sand', keywords: ['loamy_sand', 'loamy sand'] },
  { soilTypeId: 'sand', keywords: ['піщ', 'пісок', 'sand'] },
  { soilTypeId: 'clay_loam', keywords: ['важкосугл', 'важкий сугл', 'чорнозем важк', 'clay_loam', 'clay loam'] },
  { soilTypeId: 'silty_clay_loam', keywords: ['пилувато-глин', 'silty_clay'] },
  { soilTypeId: 'sandy_clay_loam', keywords: ['піщано-глин', 'sandy_clay'] },
  { soilTypeId: 'silt_loam', keywords: ['пилуват', 'silt_loam', 'silt loam'] },
  { soilTypeId: 'loam', keywords: ['сугл', 'чорнозем', 'середн', 'loam', 'chernozem'] },
  { soilTypeId: 'clay', keywords: ['глин', 'clay'] },
];

export function mapSmartSoilIdToSharedSoilType(soilTypeId?: string): string | undefined {
  if (!soilTypeId) return undefined;
  if (SMART_SOIL_TO_SHARED_LABEL[soilTypeId]) {
    return SMART_SOIL_TO_SHARED_LABEL[soilTypeId];
  }
  const found = SOIL_TYPES.find((s) => s.id === soilTypeId);
  return found?.name || soilTypeId.slice(0, 100);
}

export function mapSharedSoilTypeToSmartSoilId(sharedSoilType?: string): string | undefined {
  const normalized = (sharedSoilType || '').trim().toLowerCase();
  if (!normalized) return undefined;
  const direct = SOIL_TYPES.find((s) => s.id === normalized);
  if (direct) return direct.id;

  for (const matcher of SHARED_SOIL_MATCHERS) {
    if (matcher.keywords.some((kw) => normalized.includes(kw))) {
      return matcher.soilTypeId;
    }
  }
  return undefined;
}

const SMART_IRRIGATION_TO_SHARED_LABEL: Record<IrrigationMethod, string> = {
  drip: 'Краплинне зрошення',
  sprinkler: 'Дощування',
  surface: 'Поверхневий полив',
};

export function mapSmartIrrigationMethodToSharedType(method?: IrrigationMethod): string | undefined {
  if (!method) return undefined;
  return SMART_IRRIGATION_TO_SHARED_LABEL[method];
}

export function mapSharedIrrigationTypeToSmartMethod(
  sharedIrrigationType?: string
): IrrigationMethod | undefined {
  const normalized = (sharedIrrigationType || '').trim().toLowerCase();
  if (!normalized) return undefined;
  if (normalized.includes('крап') || normalized.includes('drip') || normalized.includes('фертиг')) {
    return 'drip';
  }
  if (
    normalized.includes('дощ') ||
    normalized.includes('спринк') ||
    normalized.includes('sprink') ||
    normalized.includes('pivot') ||
    normalized.includes('фрегат')
  ) {
    return 'sprinkler';
  }
  if (normalized.includes('поверх') || normalized.includes('борозн') || normalized.includes('surface') || normalized.includes('furrow')) {
    return 'surface';
  }
  return undefined;
}

// ============================================================================
// Season Selection Helper
// ============================================================================

export function sortSharedFieldSeasonsDesc(seasons: SharedFieldSeason[]): SharedFieldSeason[] {
  return [...seasons].sort((a, b) => {
    if (b.year !== a.year) return b.year - a.year;
    return (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0);
  });
}

export function pickPreferredSeasonForField(
  seasons: SharedFieldSeason[],
  preferredSeasonId?: string,
  currentYear: number = new Date().getFullYear()
): SharedFieldSeason | undefined {
  if (!seasons.length) return undefined;
  if (preferredSeasonId) {
    const exact = seasons.find((s) => s.seasonId === preferredSeasonId);
    if (exact) return exact;
  }
  const sorted = sortSharedFieldSeasonsDesc(seasons);
  const currentYearSeason = sorted.find((s) => s.year === currentYear);
  return currentYearSeason || sorted[0];
}

// ============================================================================
// Non-Destructive Sync: Shared Field Passport -> Smart Irrigation Station
// ============================================================================

export interface ApplySharedFieldToStationResult {
  label: string;
  calibration: SensorCalibration;
  changed: boolean;
}

/**
 * Applies shared field passport & season attributes onto a Smart Irrigation station config.
 *
 * SAFETY INVARIANTS:
 * - NEVER modifies SEN0308 / V1.2 ADC calibrations (`agronomicPoints`, `dryAdc`, `wetAdc`, `airAdc`, `useCustomRange`).
 * - NEVER modifies irrigation sector hydraulic parameters (`sectorId`, `flowM3H`, `emitterFlowLh`,
 *   `emitterSpacingM`, `lineSpacingM`, `wettedFraction`, `efficiency`, `maxSingleDoseMm`, `localEtShareAlpha`).
 * - If the station belongs to a specific irrigation sector (`sectorId` is set and sector `areaHa` is set),
 *   preserves the sector's own area while syncing the field-level passport for unsplit fields.
 */
export function applySharedFieldToStationConfig(params: {
  field: SharedFieldPassport;
  season?: SharedFieldSeason;
  existingCalibration?: SensorCalibration;
  existingLabel?: string;
  /** If true, force-overwrite field name & irrigation method/area defaults (used when user explicitly picks a field) */
  isExplicitSelection?: boolean;
}): ApplySharedFieldToStationResult {
  const { field, season, existingCalibration, existingLabel, isExplicitSelection = false } = params;
  const prevCal: SensorCalibration = existingCalibration ? { ...existingCalibration } : {};
  const prevAgro = prevCal.agronomicSettings ? { ...prevCal.agronomicSettings } : {};
  const prevIrr = prevCal.irrigationSystem ? { ...prevCal.irrigationSystem } : {};

  // Build shared link pointer
  const nextLink: SharedFieldLink = {
    sharedFarmId: field.farmId,
    sharedFieldId: field.id,
    ...(season ? { sharedSeasonId: season.seasonId, sharedSeasonYear: season.year } : {}),
    ...(season?.hybridName ? { hybridName: season.hybridName } : {}),
  };

  // Resolve cultivation type (preserve 'orchard' if already configured or shared field is orchard)
  const nextCultivation: CultivationType =
    field.cultivationType === 'orchard'
      ? 'orchard'
      : field.cultivationType === 'greenhouse'
      ? 'greenhouse'
      : prevAgro.cultivationType === 'orchard'
      ? 'orchard'
      : 'open_field';
  const nextIsNursery = nextCultivation === 'greenhouse' ? Boolean(prevAgro.isNurseryMode) : false;

  // Resolve crop & stage from season (if present)
  let nextCropId = prevAgro.cropId;
  let nextCropName = prevCal.cropName;
  let nextPlantingDate = prevAgro.plantingDate;
  let nextStageId = prevAgro.stageId;
  let nextAutoStage = prevAgro.autoStage;
  let nextVegDays = prevAgro.vegetationDays;

  if (season) {
    const mappedCrop = mapSharedCropTypeToSmartCropId(season.cropType);
    const cropChanged = nextCropId !== undefined && nextCropId !== mappedCrop.cropId;
    nextCropId = mappedCrop.cropId;
    nextCropName = season.hybridName
      ? `${season.cropType} (${season.hybridName})`.slice(0, 80)
      : season.cropType.slice(0, 80);

    if (season.plantingDate && /^\d{4}-\d{2}-\d{2}$/.test(season.plantingDate)) {
      nextPlantingDate = season.plantingDate;
      nextAutoStage = true;
    } else if (isExplicitSelection) {
      nextPlantingDate = undefined;
    }

    const cropDef = getCropById(nextCropId);
    if (cropChanged || !nextVegDays) {
      nextVegDays = getDefaultVegetationDaysForContext(cropDef, nextIsNursery);
    }

    if (nextPlantingDate) {
      const autoStage = computeAutoGrowthStage({
        crop: cropDef,
        isNurseryMode: nextIsNursery,
        plantingDate: nextPlantingDate,
        vegetationDays: nextVegDays,
      });
      if (autoStage) {
        nextStageId = autoStage.stage.id;
      }
    } else if (cropChanged || !nextStageId) {
      nextStageId = getCropStageById(cropDef, undefined, nextIsNursery).id;
    }
  }

  // Resolve soil type from shared field (without touching customSoilThresholds or ADC points)
  const mappedSoilId = mapSharedSoilTypeToSmartSoilId(field.soilType);
  const nextSoilTypeId = mappedSoilId ?? prevCal.soilTypeId;

  // Resolve coordinates from shared field
  const hasSharedCoords =
    typeof field.latitude === 'number' &&
    typeof field.longitude === 'number' &&
    Number.isFinite(field.latitude) &&
    Number.isFinite(field.longitude);
  const nextFieldCoords = hasSharedCoords
    ? {
        lat: Number(field.latitude!.toFixed(5)),
        lon: Number(field.longitude!.toFixed(5)),
        label: field.region || field.fieldName,
      }
    : prevAgro.fieldCoords;

  // Resolve irrigation defaults ONLY without overwriting sector-specific hydraulics
  const mappedMethod = mapSharedIrrigationTypeToSmartMethod(field.irrigationType);
  const hasSectorSplit = Boolean(prevIrr.sectorId && prevIrr.sectorId.trim().length > 0);
  const nextAreaHa =
    hasSectorSplit && typeof prevIrr.areaHa === 'number' && prevIrr.areaHa > 0
      ? prevIrr.areaHa
      : field.areaHa > 0
        ? field.areaHa
        : prevIrr.areaHa;

  const nextMethod =
    isExplicitSelection && mappedMethod
      ? mappedMethod
      : prevIrr.method ?? mappedMethod;

  // Resolve label: preserve custom sector suffix when station is part of a sector, otherwise mirror fieldName
  const nextLabel =
    hasSectorSplit && existingLabel?.trim() && !isExplicitSelection
      ? existingLabel.trim()
      : field.fieldName.trim().slice(0, 80);

  const nextAgro = {
    ...prevAgro,
    ...(nextCropId ? { cropId: nextCropId } : {}),
    ...(nextStageId ? { stageId: nextStageId } : {}),
    cultivationType: nextCultivation,
    isNurseryMode: nextIsNursery,
    ...(nextPlantingDate ? { plantingDate: nextPlantingDate } : { plantingDate: undefined }),
    ...(nextVegDays ? { vegetationDays: nextVegDays } : {}),
    ...(nextAutoStage !== undefined ? { autoStage: nextAutoStage } : {}),
    ...(nextFieldCoords ? { fieldCoords: nextFieldCoords } : {}),
  };

  const nextIrr = {
    ...prevIrr,
    ...(nextMethod ? { method: nextMethod } : {}),
    ...(typeof nextAreaHa === 'number' && nextAreaHa > 0 ? { areaHa: nextAreaHa } : {}),
  };

  const nextCalibration: SensorCalibration = {
    ...prevCal,
    ...(nextSoilTypeId ? { soilTypeId: nextSoilTypeId } : {}),
    ...(nextCropName ? { cropName: nextCropName } : {}),
    agronomicSettings: nextAgro,
    irrigationSystem: Object.keys(nextIrr).length > 0 ? nextIrr : prevCal.irrigationSystem,
    sharedFieldLink: nextLink,
  };

  const changed =
    nextLabel !== (existingLabel || '') ||
    JSON.stringify(nextCalibration) !== JSON.stringify(prevCal);

  return {
    label: nextLabel,
    calibration: nextCalibration,
    changed,
  };
}

// ============================================================================
// Sync Outbound: Smart Irrigation Station Edits -> Shared Field & Season Payloads
// ============================================================================

export function extractSharedUpdatesFromStation(params: {
  existingField: SharedFieldPassport;
  existingSeason?: SharedFieldSeason;
  stationLabel?: string;
  calibration: SensorCalibration;
  hybridNameOverride?: string;
  seasonYearOverride?: number;
}): {
  fieldPatch: SaveSharedFieldPassportInput | null;
  seasonPatch: SaveSharedFieldSeasonInput | null;
} {
  const { existingField, existingSeason, stationLabel, calibration, hybridNameOverride, seasonYearOverride } =
    params;
  const agro = calibration.agronomicSettings;
  const irr = calibration.irrigationSystem;
  const hasSectorSplit = Boolean(irr?.sectorId && irr.sectorId.trim().length > 0);

  // Field-level attributes
  const nextFieldName =
    !hasSectorSplit && stationLabel?.trim()
      ? stationLabel.trim().slice(0, 120)
      : existingField.fieldName;

  // Never overwrite whole-field areaHa with a sub-sector areaHa!
  const nextAreaHa =
    !hasSectorSplit && typeof irr?.areaHa === 'number' && irr.areaHa > 0
      ? Math.round(irr.areaHa * 1000) / 1000
      : existingField.areaHa;

  const nextCultivation: CultivationType =
    agro?.cultivationType === 'orchard'
      ? 'orchard'
      : agro?.cultivationType === 'greenhouse'
      ? 'greenhouse'
      : agro?.cultivationType === 'open_field'
      ? 'open_field'
      : existingField.cultivationType;

  const nextSoilType =
    calibration.soilTypeId
      ? mapSmartSoilIdToSharedSoilType(calibration.soilTypeId)
      : existingField.soilType;

  const nextIrrigationType =
    irr?.method
      ? mapSmartIrrigationMethodToSharedType(irr.method)
      : existingField.irrigationType;

  const hasCoords =
    typeof agro?.fieldCoords?.lat === 'number' &&
    typeof agro?.fieldCoords?.lon === 'number' &&
    Number.isFinite(agro.fieldCoords.lat) &&
    Number.isFinite(agro.fieldCoords.lon);

  const nextLat = hasCoords ? Number(agro!.fieldCoords!.lat.toFixed(6)) : existingField.latitude;
  const nextLng = hasCoords ? Number(agro!.fieldCoords!.lon.toFixed(6)) : existingField.longitude;

  const fieldChanged =
    nextFieldName !== existingField.fieldName ||
    Math.abs(nextAreaHa - existingField.areaHa) > 0.0005 ||
    nextCultivation !== existingField.cultivationType ||
    (nextSoilType || '') !== (existingField.soilType || '') ||
    (nextIrrigationType || '') !== (existingField.irrigationType || '') ||
    nextLat !== existingField.latitude ||
    nextLng !== existingField.longitude;

  const fieldPatch: SaveSharedFieldPassportInput | null = fieldChanged
    ? {
        farmId: existingField.farmId,
        fieldName: nextFieldName,
        areaHa: nextAreaHa,
        country: existingField.country || 'Україна',
        region: existingField.region,
        latitude: nextLat,
        longitude: nextLng,
        timezone: existingField.timezone,
        cultivationType: nextCultivation,
        soilType: nextSoilType,
        irrigationType: nextIrrigationType,
      }
    : null;

  // Season-level attributes
  const resolvedCropType = agro?.cropId
    ? mapSmartCropIdToSharedCropType(agro.cropId, existingSeason?.cropType)
    : existingSeason?.cropType;

  const nextPlantingDate =
    agro?.plantingDate && /^\d{4}-\d{2}-\d{2}$/.test(agro.plantingDate)
      ? agro.plantingDate
      : existingSeason?.plantingDate;

  const resolvedHybrid =
    hybridNameOverride !== undefined
      ? hybridNameOverride.trim() || undefined
      : calibration.sharedFieldLink?.hybridName ?? existingSeason?.hybridName;

  const resolvedYear =
    seasonYearOverride ??
    calibration.sharedFieldLink?.sharedSeasonYear ??
    existingSeason?.year ??
    (nextPlantingDate ? parseInt(nextPlantingDate.slice(0, 4), 10) : new Date().getFullYear());

  let seasonPatch: SaveSharedFieldSeasonInput | null = null;
  if (resolvedCropType) {
    const seasonChanged =
      !existingSeason ||
      resolvedYear !== existingSeason.year ||
      resolvedCropType !== existingSeason.cropType ||
      (resolvedHybrid || '') !== (existingSeason.hybridName || '') ||
      (nextPlantingDate || '') !== (existingSeason.plantingDate || '');

    if (seasonChanged) {
      seasonPatch = {
        fieldId: existingField.id,
        year: resolvedYear,
        cropType: resolvedCropType,
        hybridName: resolvedHybrid,
        plantingDate: nextPlantingDate,
        harvestDate: existingSeason?.harvestDate,
        cropStage: existingSeason?.cropStage,
        rowSpacingCm: existingSeason?.rowSpacingCm,
        plantSpacingCm: existingSeason?.plantSpacingCm,
        plantDensity: existingSeason?.plantDensity,
      };
    }
  }

  return { fieldPatch, seasonPatch };
}

// ============================================================================
// Safe Legacy Field Deduplication & Matching
// ============================================================================

export interface SharedFieldMatchCandidate {
  field: SharedFieldPassport;
  season?: SharedFieldSeason;
  score: number;
  reasons: string[];
}

const normalizeForCompare = (value: string | undefined): string =>
  (value || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const approxDistanceKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const dLat = (lat2 - lat1) * 111;
  const dLon = (lon2 - lon1) * 111 * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  return Math.sqrt(dLat * dLat + dLon * dLon);
};

/**
 * Finds existing shared Harvest Consulting fields that likely correspond to a legacy
 * Smart Irrigation station so the user can safely link them without creating duplicates.
 */
export function findMatchingSharedFieldCandidates(params: {
  stationLabel?: string;
  calibration?: SensorCalibration;
  fields: SharedFieldPassport[];
  seasonsByFieldId: Record<string, SharedFieldSeason[]>;
  preferredFarmId?: string;
}): SharedFieldMatchCandidate[] {
  const { stationLabel, calibration, fields, seasonsByFieldId, preferredFarmId } = params;
  if (!fields.length) return [];

  const normLabel = normalizeForCompare(stationLabel);
  const stationCropId = calibration?.agronomicSettings?.cropId;
  const stationCoords = calibration?.agronomicSettings?.fieldCoords;
  const stationArea = calibration?.irrigationSystem?.areaHa;
  const stationCultivation = calibration?.agronomicSettings?.cultivationType;

  const candidates: SharedFieldMatchCandidate[] = [];

  for (const field of fields) {
    let score = 0;
    const reasons: string[] = [];
    const season = pickPreferredSeasonForField(seasonsByFieldId[field.id] || []);

    const normFieldName = normalizeForCompare(field.fieldName);
    if (normLabel && normFieldName) {
      if (normLabel === normFieldName) {
        score += 60;
        reasons.push('exact_name');
      } else if (normFieldName.includes(normLabel) || normLabel.includes(normFieldName)) {
        score += 35;
        reasons.push('partial_name');
      }
    }

    if (
      stationCoords &&
      typeof field.latitude === 'number' &&
      typeof field.longitude === 'number'
    ) {
      const distKm = approxDistanceKm(
        stationCoords.lat,
        stationCoords.lon,
        field.latitude,
        field.longitude
      );
      if (distKm <= 1.5) {
        score += 40;
        reasons.push('coords_close');
      }
    }

    if (stationCropId && season) {
      const mapped = mapSharedCropTypeToSmartCropId(season.cropType);
      if (mapped.exactMatch && mapped.cropId === stationCropId) {
        score += 20;
        reasons.push('same_crop');
      }
    }

    if (
      typeof stationArea === 'number' &&
      stationArea > 0 &&
      field.areaHa > 0 &&
      Math.abs(stationArea - field.areaHa) / Math.max(stationArea, field.areaHa) <= 0.1
    ) {
      score += 15;
      reasons.push('same_area');
    }

    if (stationCultivation && stationCultivation === field.cultivationType) {
      score += 5;
    }

    if (preferredFarmId && field.farmId === preferredFarmId) {
      score += 5;
    }

    // Require meaningful signal (at least name match or close coordinates + crop/area)
    if (score >= 35) {
      candidates.push({ field, season, score, reasons });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 3);
}
