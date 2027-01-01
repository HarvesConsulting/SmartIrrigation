import type {
  CultivationType,
  InterpretationMode,
  IrrigationMethod,
  IrrigationSystemSettings,
  OrchardCropId,
  OrchardSettings,
  SensorCalibration,
  SharedFieldLink,
  StationAgronomicSettings,
  ThresholdMode,
} from '../types';
import type { Language } from '../contexts/LanguageContext';
import {
  CROPS_DATABASE,
  DEFAULT_CROP_ID,
  computeAutoGrowthStage,
  getCropById,
  getCropStageById,
  getDefaultVegetationDaysForContext,
} from '../constants/crops';
import {
  isOrchardCropId,
  resolveOrchardPhenologyPhase,
} from '../constants/orchardCrops';
import {
  DEFAULT_SOIL_TYPE_ID,
  SOIL_TYPES,
  getSoilTypeById,
} from '../constants/soilTypes';
import { DEFAULT_PRE_IRRIGATION_LEVEL } from '../constants/irrigation';
import {
  DEFAULT_COVERAGE_BASIS_BY_METHOD,
  DEFAULT_IRRIGATION_EFFICIENCY,
  DEFAULT_WETTED_FRACTION_BY_METHOD,
  calculateDripSystemFlow,
  resolveSectorFlowRate,
} from './irrigationCalculator';
import {
  extractStationId,
  getSensorModel,
  getSuggestedAgronomicPoints,
} from './moistureModel';
import { toStationDocId } from '../services/userFirestoreService';
import {
  getLocalizedCropName,
  getLocalizedSoilName,
  getLocalizedStageName,
} from './i18nHelpers';

export type QuickSetupStep = 1 | 2 | 3 | 4 | 5 | 6;

export type QuickSoilChoice =
  | 'sand'
  | 'sandy_loam'
  | 'loam'
  | 'clay_loam'
  | 'clay'
  | 'other'
  | 'unknown';

export type QuickFlowInputMode = 'skip' | 'measured' | 'drip_tape';

export type QuickLocationMode = 'farm_default' | 'city' | 'gps' | 'coords';

export interface QuickSetupCityPreset {
  label: string;
  lat: number;
  lon: number;
}

export const QUICK_SETUP_CITIES: QuickSetupCityPreset[] = [
  { label: 'Київ', lat: 50.4501, lon: 30.5234 },
  { label: 'Ратне', lat: 51.6578, lon: 24.5264 },
  { label: 'Одеса', lat: 46.4825, lon: 30.7233 },
  { label: 'Дніпро', lat: 48.4647, lon: 35.0462 },
  { label: 'Львів', lat: 49.8397, lon: 24.0297 },
  { label: 'Черкаси', lat: 49.4444, lon: 32.0597 },
  { label: 'Харків', lat: 49.9935, lon: 36.2304 },
];

export const CORE_QUICK_SOIL_IDS = [
  'sand',
  'sandy_loam',
  'loam',
  'clay_loam',
  'clay',
] as const;

export const OTHER_SOIL_OPTIONS = SOIL_TYPES.filter(
  (s) => !(CORE_QUICK_SOIL_IDS as readonly string[]).includes(s.id)
);

export interface QuickSetupDraft {
  /** Target station column key in the spreadsheet */
  sensorKey: string;
  /** Current wizard step (1..6) for unfinished setup resumption */
  step: QuickSetupStep;

  // Step 1 — Field Info
  fieldName: string;
  fieldAreaHa: string;
  cultivationType: CultivationType;
  isNurseryMode: boolean;
  locationMode: QuickLocationMode;
  locationLat: number | null;
  locationLon: number | null;
  locationLabel: string;

  // Step 2 — Crop
  cropId: string;
  hybridName?: string;
  seasonYear?: number;
  plantingDate: string; // YYYY-MM-DD or ''
  stageId: string;

  /** Optional link to Harvest Consulting shared field passport & season */
  sharedFieldLink?: SharedFieldLink;

  // Step 3 — Soil
  soilChoice: QuickSoilChoice;
  otherSoilId: string; // e.g. 'peat_mix' | 'silt_loam' | ...
  useLabSoilAnalysis: boolean;
  labPwp: string;
  labFc: string;
  labSat: string;

  // Step 4 — Irrigation System
  irrigationMethod: IrrigationMethod;
  isSplitIntoSectors: boolean;
  sectorAreaHa: string;
  sectorId: string;
  flowInputMode: QuickFlowInputMode;
  flowM3H: string;
  emitterFlowLh: string;
  emitterSpacingM: string;
  lineSpacingM: string;

  // Step 5 — Station & Calibration
  interpretationMode: InterpretationMode;

  // Perennial orchard settings (used only when cultivationType === 'orchard')
  orchard?: OrchardSettings;
  orchardRootDepthCm?: number;
  orchardWettedFraction?: number;
  orchardWettedFractionConfirmed?: boolean;

  // Baseline tracking so we never overwrite individual pro settings unintentionally
  baseline: {
    cropId?: string;
    soilChoice: QuickSoilChoice;
    otherSoilId: string;
    irrigationMethod?: IrrigationMethod;
    hadCustomLabThresholds: boolean;
    hadVerifiedCalibration: boolean;
    hadExistingCalibration: boolean;
  };

  updatedAt: number;
}

export interface StationConfigBundle {
  selectedSensors: string[];
  sensorLabels: Record<string, string>;
  preIrrigationThresholds: Record<string, number>;
  sensorCalibrations: Record<string, SensorCalibration>;
}

export interface QuickSetupCapabilities {
  availableFeatures: string[];
  missingToRefine: string[];
  resolvedCropName: string;
  resolvedStageName: string;
  resolvedSoilName: string;
  resolvedAreaHa: number | null;
  effectiveFlowM3H: number | null;
  calculatedFlowM3HaH: number | null;
  isIndicativeSoil: boolean;
  isIndicativeCalibration: boolean;
  isRelativeMode: boolean;
}

const parsePositiveNumber = (raw: string | undefined): number | undefined => {
  if (!raw || !raw.trim()) return undefined;
  const normalized = raw.trim().replace(',', '.');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

const parseBoundedNumber = (
  raw: string | undefined,
  min: number,
  max: number
): number | undefined => {
  if (!raw || !raw.trim()) return undefined;
  const normalized = raw.trim().replace(',', '.');
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return undefined;
  if (parsed < min || parsed > max) return undefined;
  return parsed;
};

/**
 * Determines whether a station already has meaningful user/saved configuration.
 * Existing Firestore documents or pre-configured demo stations are treated as configured
 * so existing users are never forced through onboarding.
 */
export const isStationConfigured = (
  sensorKey: string,
  calibration: SensorCalibration | undefined,
  label: string | undefined,
  existingStationDocIds: ReadonlySet<string>,
  isDefaultDemo = false
): boolean => {
  if (isDefaultDemo) return true;
  if (existingStationDocIds.has(toStationDocId(sensorKey))) return true;
  if (label && label.trim().length > 0) return true;
  if (!calibration) return false;
  if (calibration.mode === 'agronomic') return true;
  if (calibration.agronomicSettings?.cropId) return true;
  if (calibration.agronomicSettings?.plantingDate) return true;
  if (calibration.agronomicSettings?.fieldCoords) return true;
  if (calibration.irrigationSystem?.areaHa) return true;
  if (calibration.irrigationSystem?.method) return true;
  if (calibration.useCustomRange) return true;
  if (calibration.agronomicPoints?.verified) return true;
  return false;
};

/**
 * Returns only stations that do not yet have saved configuration.
 */
export const detectUnconfiguredStations = (
  sensorColumns: string[],
  calibrations: Record<string, SensorCalibration>,
  labels: Record<string, string>,
  existingStationDocIds: ReadonlySet<string>,
  isDefaultDemo = false
): string[] => {
  if (isDefaultDemo || sensorColumns.length === 0) return [];
  return sensorColumns.filter(
    (sensor) =>
      !isStationConfigured(
        sensor,
        calibrations[sensor],
        labels[sensor],
        existingStationDocIds,
        isDefaultDemo
      )
  );
};

/**
 * Builds an initial QuickSetupDraft pre-populated from already saved enterprise/station data.
 * Never forces re-entry of existing values.
 */
export const buildQuickSetupDraftFromStation = ({
  sensorKey,
  calibration,
  label,
  enterpriseLocation,
  isNewUnconfigured = false,
}: {
  sensorKey: string;
  calibration?: SensorCalibration;
  label?: string;
  enterpriseLocation: { lat: number; lon: number; label: string };
  isNewUnconfigured?: boolean;
}): QuickSetupDraft => {
  const agro = calibration?.agronomicSettings;
  const irr = calibration?.irrigationSystem;
  const hasExistingCal = Boolean(
    !isNewUnconfigured &&
      (calibration?.mode === 'agronomic' ||
        agro?.cropId ||
        agro?.cultivationType === 'orchard' ||
        calibration?.orchard?.orchardName ||
        irr?.areaHa ||
        irr?.method ||
        calibration?.agronomicPoints?.verified ||
        label?.trim())
  );

  // Step 1 — Field Info
  const fieldName = label?.trim() || '';
  const existingArea =
    typeof irr?.areaHa === 'number' && Number.isFinite(irr.areaHa) && irr.areaHa > 0
      ? String(irr.areaHa)
      : '';
  const cultivationType: CultivationType =
    agro?.cultivationType === 'orchard'
      ? 'orchard'
      : agro?.cultivationType === 'greenhouse'
        ? 'greenhouse'
        : 'open_field';
  const isNurseryMode = cultivationType === 'greenhouse' && Boolean(agro?.isNurseryMode);

  const hasFieldCoords =
    typeof agro?.fieldCoords?.lat === 'number' && typeof agro?.fieldCoords?.lon === 'number';
  const locationMode: QuickLocationMode = hasFieldCoords ? 'coords' : 'farm_default';
  const locationLat = hasFieldCoords ? agro!.fieldCoords!.lat : enterpriseLocation.lat;
  const locationLon = hasFieldCoords ? agro!.fieldCoords!.lon : enterpriseLocation.lon;
  const locationLabel = hasFieldCoords
    ? agro!.fieldCoords!.label ||
      `${agro!.fieldCoords!.lat.toFixed(4)}, ${agro!.fieldCoords!.lon.toFixed(4)}`
    : enterpriseLocation.label;

  // Step 2 — Crop
  const cropId =
    cultivationType === 'orchard'
      ? isOrchardCropId(agro?.cropId)
        ? agro!.cropId
        : 'apple'
      : agro?.cropId || DEFAULT_CROP_ID;
  const crop = getCropById(cropId);
  const plantingDate = cultivationType === 'orchard' ? '' : agro?.plantingDate || '';
  const stageId = agro?.stageId || getCropStageById(crop, undefined, isNurseryMode).id;
  const orchardSettings: OrchardSettings = calibration?.orchard ? { ...calibration.orchard } : {};
  const orchardFwConfirmed =
    cultivationType === 'orchard' &&
    orchardSettings.wettedFractionConfirmed !== false &&
    typeof irr?.wettedFraction === 'number' &&
    Number.isFinite(irr.wettedFraction) &&
    irr.wettedFraction > 0;
  const orchardWettedFraction = orchardFwConfirmed ? irr!.wettedFraction : undefined;

  // Step 3 — Soil
  let soilChoice: QuickSoilChoice = 'unknown';
  let otherSoilId = 'peat_mix';
  const rawSoilId = calibration?.soilTypeId;
  if (rawSoilId && hasExistingCal) {
    if ((CORE_QUICK_SOIL_IDS as readonly string[]).includes(rawSoilId)) {
      soilChoice = rawSoilId as QuickSoilChoice;
    } else if (SOIL_TYPES.some((s) => s.id === rawSoilId)) {
      soilChoice = 'other';
      otherSoilId = rawSoilId;
    }
  } else if (rawSoilId && !isNewUnconfigured && calibration?.mode === 'agronomic') {
    if ((CORE_QUICK_SOIL_IDS as readonly string[]).includes(rawSoilId)) {
      soilChoice = rawSoilId as QuickSoilChoice;
    } else if (SOIL_TYPES.some((s) => s.id === rawSoilId)) {
      soilChoice = 'other';
      otherSoilId = rawSoilId;
    }
  }

  const hasCustomLab = Boolean(
    calibration?.customSoilThresholds &&
      typeof calibration.customSoilThresholds.pwp === 'number' &&
      typeof calibration.customSoilThresholds.fc === 'number' &&
      typeof calibration.customSoilThresholds.sat === 'number'
  );
  const resolvedSoilForLab =
    soilChoice === 'other'
      ? getSoilTypeById(otherSoilId)
      : soilChoice !== 'unknown'
        ? getSoilTypeById(soilChoice)
        : getSoilTypeById(DEFAULT_SOIL_TYPE_ID);

  // Step 4 — Irrigation System
  const irrigationMethod: IrrigationMethod =
    irr?.method === 'sprinkler' || irr?.method === 'surface' ? irr.method : 'drip';
  const isSplitIntoSectors = Boolean(irr?.sectorId && irr.sectorId.trim().length > 0);
  const sectorId = irr?.sectorId || '';
  const sectorAreaHa = isSplitIntoSectors ? existingArea : '';

  const hasMeasuredFlow =
    typeof irr?.flowM3H === 'number' && Number.isFinite(irr.flowM3H) && irr.flowM3H > 0;
  const hasDripParams = Boolean(
    irrigationMethod === 'drip' &&
      irr?.emitterFlowLh &&
      irr?.emitterSpacingM &&
      irr?.lineSpacingM
  );
  const flowInputMode: QuickFlowInputMode = hasMeasuredFlow
    ? 'measured'
    : hasDripParams
      ? 'drip_tape'
      : 'skip';

  // Step 5 — Station & Calibration
  const hadVerifiedCalibration = Boolean(calibration?.agronomicPoints?.verified);
  const interpretationMode: InterpretationMode =
    calibration?.mode === 'agronomic' && soilChoice !== 'unknown'
      ? 'agronomic'
      : 'relative';

  return {
    sensorKey,
    step: 1,
    fieldName,
    fieldAreaHa: existingArea,
    cultivationType,
    isNurseryMode,
    locationMode,
    locationLat,
    locationLon,
    locationLabel,
    cropId,
    hybridName: calibration?.sharedFieldLink?.hybridName || '',
    seasonYear:
      calibration?.sharedFieldLink?.sharedSeasonYear ||
      (plantingDate ? parseInt(plantingDate.slice(0, 4), 10) : new Date().getFullYear()),
    plantingDate,
    stageId,
    sharedFieldLink: calibration?.sharedFieldLink ? { ...calibration.sharedFieldLink } : undefined,
    soilChoice,
    otherSoilId,
    useLabSoilAnalysis: hasCustomLab,
    labPwp: String(
      hasCustomLab ? calibration!.customSoilThresholds!.pwp : resolvedSoilForLab.thresholds.pwp
    ),
    labFc: String(
      hasCustomLab ? calibration!.customSoilThresholds!.fc : resolvedSoilForLab.thresholds.fc
    ),
    labSat: String(
      hasCustomLab ? calibration!.customSoilThresholds!.sat : resolvedSoilForLab.thresholds.sat
    ),
    irrigationMethod,
    isSplitIntoSectors,
    sectorAreaHa,
    sectorId,
    flowInputMode,
    flowM3H: hasMeasuredFlow ? String(irr!.flowM3H) : '',
    emitterFlowLh: irr?.emitterFlowLh ? String(irr.emitterFlowLh) : '',
    emitterSpacingM: irr?.emitterSpacingM ? String(irr.emitterSpacingM) : '',
    lineSpacingM: irr?.lineSpacingM ? String(irr.lineSpacingM) : '',
    interpretationMode,
    orchard: orchardSettings,
    orchardRootDepthCm:
      typeof agro?.rootDepthCm === 'number' && Number.isFinite(agro.rootDepthCm)
        ? agro.rootDepthCm
        : undefined,
    orchardWettedFraction,
    orchardWettedFractionConfirmed: orchardFwConfirmed,
    baseline: {
      cropId: agro?.cropId,
      soilChoice,
      otherSoilId,
      irrigationMethod: irr?.method,
      hadCustomLabThresholds: hasCustomLab,
      hadVerifiedCalibration,
      hadExistingCalibration: hasExistingCal,
    },
    updatedAt: Date.now(),
  };
};

/**
 * Resolves the effective soilTypeId from a QuickSetupDraft (returns undefined for 'unknown').
 */
export const resolveSoilTypeIdFromDraft = (draft: QuickSetupDraft): string | undefined => {
  if (draft.soilChoice === 'unknown') return undefined;
  if (draft.soilChoice === 'other') return draft.otherSoilId || 'peat_mix';
  return draft.soilChoice;
};

/**
 * Non-destructively merges QuickSetupDraft into the existing enterprise station bundle.
 * Rules enforced:
 * - Never deletes or modifies other stations.
 * - Never creates duplicate entries in selectedSensors.
 * - Never overwrites verified individual calibration points or custom agronomic overrides
 *   unless the user explicitly changed that category.
 * - If soilChoice === 'unknown', forces safe 'relative' mode and does NOT silently mark a soil as verified.
 * - Never marks suggested default calibration points as verified=true.
 */
export const applyQuickSetupToStationConfig = (
  draft: QuickSetupDraft,
  existing: StationConfigBundle
): StationConfigBundle => {
  const sensorKey = draft.sensorKey;
  const prevCal = existing.sensorCalibrations[sensorKey];
  const prevAgro: StationAgronomicSettings = prevCal?.agronomicSettings || {};
  const prevIrr: IrrigationSystemSettings = prevCal?.irrigationSystem || {};
  const model = getSensorModel(prevCal);

  // 1. Selected sensors (deduplicated, ensures configured station is visible)
  const nextSelected = existing.selectedSensors.includes(sensorKey)
    ? [...existing.selectedSensors]
    : [...existing.selectedSensors, sensorKey];

  // 2. Label (field name)
  const nextLabels: Record<string, string> = { ...existing.sensorLabels };
  const trimmedName = draft.fieldName.trim();
  if (trimmedName) {
    nextLabels[sensorKey] = trimmedName;
  } else if (sensorKey in nextLabels && !trimmedName) {
    // Keep empty if user explicitly cleared it
    nextLabels[sensorKey] = '';
  }

  // 3. Thresholds (preserve existing per-station manual threshold)
  const nextThresholds: Record<string, number> = {
    ...existing.preIrrigationThresholds,
    [sensorKey]: existing.preIrrigationThresholds[sensorKey] ?? DEFAULT_PRE_IRRIGATION_LEVEL,
  };

  // 4. Crop & stage (preserve custom overrides if crop was NOT changed by user)
  const isOrchard = draft.cultivationType === 'orchard';
  const effectiveCropId = isOrchard
    ? isOrchardCropId(draft.cropId)
      ? draft.cropId
      : 'apple'
    : draft.cropId;
  const crop = getCropById(effectiveCropId);
  const cropChanged =
    draft.baseline.cropId !== undefined && draft.baseline.cropId !== effectiveCropId;
  const isNursery = draft.cultivationType === 'greenhouse' && draft.isNurseryMode;
  const trimmedPlantingDate = isOrchard ? '' : draft.plantingDate.trim();
  const autoStageRes =
    !isOrchard && trimmedPlantingDate
      ? computeAutoGrowthStage({
          crop,
          isNurseryMode: isNursery,
          plantingDate: trimmedPlantingDate,
          vegetationDays: cropChanged ? undefined : prevAgro.vegetationDays,
        })
      : null;

  const orchardDraft: OrchardSettings = isOrchard
    ? {
        ...(prevCal?.orchard || {}),
        ...(draft.orchard || {}),
        wettedFractionConfirmed: Boolean(
          draft.orchardWettedFractionConfirmed &&
            typeof draft.orchardWettedFraction === 'number' &&
            Number.isFinite(draft.orchardWettedFraction) &&
            draft.orchardWettedFraction > 0
        ),
      }
    : {};

  const orchardPhaseRes = isOrchard
    ? resolveOrchardPhenologyPhase({
        cropId: effectiveCropId as OrchardCropId,
        orchard: orchardDraft,
      })
    : null;

  const resolvedStageId = isOrchard
    ? orchardPhaseRes!.phase.id
    : autoStageRes
      ? autoStageRes.stage.id
      : draft.stageId || getCropStageById(crop, prevAgro.stageId, isNursery).id;

  const resolvedVegetationDays = isOrchard
    ? prevAgro.vegetationDays
    : cropChanged
      ? getDefaultVegetationDaysForContext(crop, isNursery)
      : prevAgro.vegetationDays ?? getDefaultVegetationDaysForContext(crop, isNursery);

  // Preserve custom thresholdMode if already set; otherwise follow existing app convention
  const nextThresholdMode: ThresholdMode =
    prevAgro.thresholdMode ??
    (draft.cultivationType === 'greenhouse' ? 'static' : 'dynamic');

  // Location: only store fieldCoords when user selected specific field coordinates/city/GPS
  const nextFieldCoords =
    draft.locationMode !== 'farm_default' &&
    draft.locationLat !== null &&
    draft.locationLon !== null &&
    Number.isFinite(draft.locationLat) &&
    Number.isFinite(draft.locationLon)
      ? {
          lat: Number(draft.locationLat.toFixed(5)),
          lon: Number(draft.locationLon.toFixed(5)),
          label: draft.locationLabel.trim() || undefined,
        }
      : draft.locationMode === 'farm_default'
        ? undefined
        : prevAgro.fieldCoords;

  const nextAgro: StationAgronomicSettings = {
    ...prevAgro,
    cropId: crop.id,
    stageId: resolvedStageId,
    cultivationType: draft.cultivationType,
    isNurseryMode: isNursery,
    plantingDate: isOrchard ? undefined : trimmedPlantingDate || undefined,
    vegetationDays: resolvedVegetationDays,
    autoStage: isOrchard ? false : Boolean(trimmedPlantingDate),
    thresholdMode: nextThresholdMode,
    autoThreshold: nextThresholdMode !== 'manual',
    fieldCoords: nextFieldCoords,
    // Reset custom Kc/p/Zr ONLY if user explicitly switched to a different crop
    ...(cropChanged
      ? {
          rootDepthCm: isOrchard ? draft.orchardRootDepthCm : undefined,
          customP: undefined,
          customKc: undefined,
        }
      : isOrchard
        ? {
            rootDepthCm: draft.orchardRootDepthCm ?? prevAgro.rootDepthCm,
          }
        : {}),
  };

  // 5. Soil & Lab thresholds
  const resolvedSoilId = resolveSoilTypeIdFromDraft(draft);
  const soilChoiceChanged =
    draft.soilChoice !== draft.baseline.soilChoice ||
    (draft.soilChoice === 'other' && draft.otherSoilId !== draft.baseline.otherSoilId);

  let nextCustomSoilThresholds = prevCal?.customSoilThresholds;
  if (draft.soilChoice === 'unknown') {
    nextCustomSoilThresholds = undefined;
  } else if (draft.useLabSoilAnalysis) {
    const pwp = parseBoundedNumber(draft.labPwp, 0, 95);
    const fc = parseBoundedNumber(draft.labFc, 1, 98);
    const sat = parseBoundedNumber(draft.labSat, 2, 100);
    if (pwp !== undefined && fc !== undefined && sat !== undefined && pwp < fc && fc <= sat) {
      nextCustomSoilThresholds = { pwp, fc, sat };
    }
  } else if (soilChoiceChanged || draft.baseline.hadCustomLabThresholds) {
    // User explicitly switched soil or unchecked lab analysis -> use standard reference values
    const soilObj = resolvedSoilId ? getSoilTypeById(resolvedSoilId) : undefined;
    nextCustomSoilThresholds = soilObj?.isIndividual ? { ...soilObj.thresholds } : undefined;
  }

  if (soilChoiceChanged) {
    nextAgro.customSoilFactor = undefined;
  }

  // 6. Irrigation System (preserve pro settings like efficiency, wettedFraction, maxSingleDoseMm, alpha!)
  const methodChanged =
    draft.baseline.irrigationMethod !== undefined &&
    draft.baseline.irrigationMethod !== draft.irrigationMethod;

  const prevMethod: IrrigationMethod =
    prevIrr.method === 'sprinkler' || prevIrr.method === 'surface' ? prevIrr.method : 'drip';
  const prevDefEff = DEFAULT_IRRIGATION_EFFICIENCY[prevMethod];
  const prevDefWetted = DEFAULT_WETTED_FRACTION_BY_METHOD[prevMethod];
  const prevDefBasis = DEFAULT_COVERAGE_BASIS_BY_METHOD[prevMethod];

  const effectiveAreaHa = draft.isSplitIntoSectors
    ? parsePositiveNumber(draft.sectorAreaHa) ?? parsePositiveNumber(draft.fieldAreaHa)
    : parsePositiveNumber(draft.fieldAreaHa);

  const nextSectorId = draft.isSplitIntoSectors
    ? draft.sectorId.trim() || orchardDraft.sectorName?.trim() || prevIrr.sectorId || undefined
    : isOrchard && orchardDraft.sectorName?.trim()
      ? orchardDraft.sectorName.trim()
      : undefined;

  let nextFlowM3H = prevIrr.flowM3H;
  let nextEmitterFlowLh = prevIrr.emitterFlowLh;
  let nextEmitterSpacingM = prevIrr.emitterSpacingM;
  let nextLineSpacingM = prevIrr.lineSpacingM;

  if (draft.flowInputMode === 'measured') {
    nextFlowM3H = parsePositiveNumber(draft.flowM3H);
  } else if (draft.flowInputMode === 'drip_tape' && draft.irrigationMethod === 'drip') {
    nextFlowM3H = undefined;
    nextEmitterFlowLh = parsePositiveNumber(draft.emitterFlowLh);
    nextEmitterSpacingM = parsePositiveNumber(draft.emitterSpacingM);
    nextLineSpacingM = parsePositiveNumber(draft.lineSpacingM);
  } else {
    // 'skip' — clear flow only if user explicitly chose to skip; never fabricate a number
    nextFlowM3H = undefined;
    if (draft.irrigationMethod !== 'drip') {
      nextEmitterFlowLh = undefined;
      nextEmitterSpacingM = undefined;
    }
  }

  const nextEfficiency =
    prevIrr.efficiency === undefined ||
    (methodChanged && Math.abs(prevIrr.efficiency - prevDefEff) < 0.001)
      ? DEFAULT_IRRIGATION_EFFICIENCY[draft.irrigationMethod]
      : prevIrr.efficiency;

  // CRITICAL FOR ORCHARDS: never silently invent a universal fw default (like 0.5).
  // Only store wettedFraction when the user explicitly entered/confirmed it.
  const nextWettedFraction = isOrchard
    ? orchardDraft.wettedFractionConfirmed &&
      typeof draft.orchardWettedFraction === 'number' &&
      Number.isFinite(draft.orchardWettedFraction) &&
      draft.orchardWettedFraction > 0
      ? draft.orchardWettedFraction
      : undefined
    : prevIrr.wettedFraction === undefined ||
        (methodChanged && Math.abs(prevIrr.wettedFraction - prevDefWetted) < 0.001)
      ? DEFAULT_WETTED_FRACTION_BY_METHOD[draft.irrigationMethod]
      : prevIrr.wettedFraction;

  const nextCoverageBasis =
    prevIrr.vwcCoverageBasis === undefined ||
    (methodChanged && prevIrr.vwcCoverageBasis === prevDefBasis)
      ? DEFAULT_COVERAGE_BASIS_BY_METHOD[draft.irrigationMethod]
      : prevIrr.vwcCoverageBasis;

  const nextIrrigationSystem: IrrigationSystemSettings = {
    ...prevIrr,
    method: draft.irrigationMethod,
    areaHa: effectiveAreaHa,
    sectorId: nextSectorId,
    efficiency: nextEfficiency,
    wettedFraction: nextWettedFraction,
    vwcCoverageBasis: nextCoverageBasis,
    flowM3H: nextFlowM3H,
    emitterFlowLh: nextEmitterFlowLh,
    emitterSpacingM: nextEmitterSpacingM,
    lineSpacingM: nextLineSpacingM,
  };

  // 7. Station interpretation mode & calibration preservation
  // If user chose 'unknown' soil, NEVER silently force agronomic mode!
  const nextMode: InterpretationMode =
    draft.soilChoice === 'unknown' ? 'relative' : draft.interpretationMode;

  // NEVER overwrite existing individual calibration points, and NEVER mark suggested points as verified!
  const nextAgronomicPoints = prevCal?.agronomicPoints
    ? { ...prevCal.agronomicPoints }
    : nextMode === 'agronomic'
      ? { ...getSuggestedAgronomicPoints(model), verified: false }
      : undefined;

  const nextSharedFieldLink: SharedFieldLink | undefined = draft.sharedFieldLink
    ? {
        ...draft.sharedFieldLink,
        ...(draft.seasonYear ? { sharedSeasonYear: draft.seasonYear } : {}),
        ...(draft.hybridName?.trim()
          ? { hybridName: draft.hybridName.trim().slice(0, 120) }
          : { hybridName: undefined }),
      }
    : undefined;

  const nextCalibration: SensorCalibration = {
    ...prevCal,
    stationId: prevCal?.stationId || extractStationId(sensorKey),
    model,
    mode: nextMode,
    soilTypeId: resolvedSoilId ?? prevCal?.soilTypeId,
    customSoilThresholds: nextCustomSoilThresholds,
    agronomicPoints: nextAgronomicPoints,
    agronomicSettings: nextAgro,
    irrigationSystem: nextIrrigationSystem,
    orchard: isOrchard ? orchardDraft : prevCal?.orchard,
    allowableDepletionPct: prevCal?.allowableDepletionPct ?? 30,
    sharedFieldLink: nextSharedFieldLink,
  };

  return {
    selectedSensors: nextSelected,
    sensorLabels: nextLabels,
    preIrrigationThresholds: nextThresholds,
    sensorCalibrations: {
      ...existing.sensorCalibrations,
      [sensorKey]: nextCalibration,
    },
  };
};

/**
 * Computes human-readable summary capabilities and missing items to refine
 * for Step 6 of the Quick Setup Wizard.
 */
export const buildQuickSetupCapabilities = (
  draft: QuickSetupDraft,
  existingCalibration: SensorCalibration | undefined,
  lang: Language
): QuickSetupCapabilities => {
  const isEn = lang === 'en';
  const isOrchard = draft.cultivationType === 'orchard';
  const effectiveCropId = isOrchard
    ? isOrchardCropId(draft.cropId)
      ? draft.cropId
      : 'apple'
    : draft.cropId;
  const crop = getCropById(effectiveCropId);
  const isNursery = draft.cultivationType === 'greenhouse' && draft.isNurseryMode;
  const autoStage =
    !isOrchard && draft.plantingDate.trim()
      ? computeAutoGrowthStage({
          crop,
          isNurseryMode: isNursery,
          plantingDate: draft.plantingDate.trim(),
        })
      : null;
  const stageId = isOrchard
    ? resolveOrchardPhenologyPhase({
        cropId: effectiveCropId as OrchardCropId,
        orchard: draft.orchard,
      }).phase.id
    : autoStage
      ? autoStage.stage.id
      : draft.stageId;

  const resolvedCropName = getLocalizedCropName(crop.id, lang);
  const resolvedStageName = getLocalizedStageName(crop.id, stageId, lang, isNursery);

  const soilTypeId = resolveSoilTypeIdFromDraft(draft);
  const resolvedSoilName =
    draft.soilChoice === 'unknown'
      ? isEn
        ? 'Not specified (relative mode)'
        : 'Не вказано (відносний режим)'
      : getLocalizedSoilName(soilTypeId, lang, false);

  const resolvedAreaHa = draft.isSplitIntoSectors
    ? parsePositiveNumber(draft.sectorAreaHa) ?? parsePositiveNumber(draft.fieldAreaHa) ?? null
    : parsePositiveNumber(draft.fieldAreaHa) ?? null;

  const measuredFlow =
    draft.flowInputMode === 'measured' ? parsePositiveNumber(draft.flowM3H) ?? null : null;

  const dripCalc =
    draft.flowInputMode === 'drip_tape' && draft.irrigationMethod === 'drip'
      ? calculateDripSystemFlow(
          parsePositiveNumber(draft.emitterFlowLh),
          parsePositiveNumber(draft.emitterSpacingM),
          parsePositiveNumber(draft.lineSpacingM),
          resolvedAreaHa ?? undefined
        )
      : { flowM3HaH: null, flowM3H: null };

  const orchardFlow = isOrchard
    ? resolveSectorFlowRate(
        {
          method: draft.irrigationMethod,
          areaHa: resolvedAreaHa ?? undefined,
          flowM3H: measuredFlow ?? undefined,
        },
        draft.irrigationMethod,
        draft.orchard
      ).flowM3H
    : null;

  const effectiveFlowM3H = measuredFlow ?? orchardFlow ?? dripCalc.flowM3H ?? null;
  const isRelativeMode = draft.soilChoice === 'unknown' || draft.interpretationMode === 'relative';
  const isIndicativeSoil = draft.soilChoice !== 'unknown' && !draft.useLabSoilAnalysis;
  const isVerifiedCal = Boolean(existingCalibration?.agronomicPoints?.verified);
  const isIndicativeCalibration = !isRelativeMode && !isVerifiedCal;

  const availableFeatures: string[] = [
    isEn
      ? 'Real-time soil moisture & soil temperature monitoring'
      : 'Контроль вологості та температури ґрунту в реальному часі',
    isEn
      ? 'Moisture change charts and station connection alerts'
      : 'Графіки зміни вологості та контроль зв’язку станції',
    isEn
      ? 'Local weather forecast & daily crop water consumption (ETc)'
      : 'Прогноз погоди та добова витрата вологи культурою',
  ];

  const missingToRefine: string[] = [];

  if (isRelativeMode) {
    availableFeatures.push(
      isEn
        ? 'Relative moisture index (0–100) and wetting-response tracking'
        : 'Відносний індекс вологості (0–100) та відстеження реакції на полив'
    );
    if (draft.soilChoice === 'unknown') {
      missingToRefine.push(
        isEn
          ? 'Specify soil type to unlock agronomic water reserve and irrigation norm'
          : 'Уточнити тип ґрунту, щоб розблокувати розрахунок запасу вологи та норми поливу'
      );
    }
    missingToRefine.push(
      isEn
        ? 'Calibrate the sensor in field soil (agronomic mode) for exact water reserve (mm) and irrigation norm (m³/ha)'
        : 'Виконати польове калібрування станції (агрономічний режим) для точного запасу води та норми поливу в м³/га'
    );
  } else {
    availableFeatures.push(
      isIndicativeCalibration
        ? isEn
            ? 'Indicative irrigation schedule and norm (m³/ha) using reference parameters'
            : 'Орієнтовний прогноз дати поливу та норми (м³/га) за довідниковими параметрами'
        : isEn
            ? 'Full agronomic irrigation forecast and norm (m³/ha)'
            : 'Повноцінний агрономічний прогноз поливу та розрахунок норми (м³/га)'
    );

    if (isIndicativeCalibration) {
      missingToRefine.push(
        isEn
          ? 'Confirm field sensor calibration (FC / PWP points) to upgrade from indicative to verified accuracy'
          : 'Підтвердити польове калібрування датчика, щоб перейти від орієнтовних до точних розрахунків'
      );
    }

    if (isIndicativeSoil) {
      missingToRefine.push(
        isEn
          ? 'Optionally enter laboratory soil analysis (FC, PWP, SAT) if available'
          : 'За наявності додати результати лабораторного аналізу ґрунту (FC, PWP, SAT)'
      );
    }
  }

  if (resolvedAreaHa !== null) {
    if (!isRelativeMode) {
      availableFeatures.push(
        isEn
          ? `Total sector water volume calculation (m³ for ${resolvedAreaHa} ha)`
          : `Розрахунок загального об’єму води (м³ на ${resolvedAreaHa} га)`
      );
    }
  } else {
    missingToRefine.push(
      isEn
        ? 'Specify field or sector area (ha) to calculate total water volume in m³'
        : 'Вказати площу поля або поливного сектора (га) для розрахунку загального об’єму води в м³'
    );
  }

  if (effectiveFlowM3H !== null && resolvedAreaHa !== null && !isRelativeMode) {
    availableFeatures.push(
      isEn
        ? `Irrigation duration calculation (${effectiveFlowM3H} m³/h)`
        : `Розрахунок тривалості роботи системи поливу (${effectiveFlowM3H} м³/год)`
    );
  } else if (effectiveFlowM3H === null) {
    missingToRefine.push(
      isEn
        ? 'Enter irrigation sector flow rate (m³/h) or drip tape parameters to calculate watering duration'
        : 'Уточнити продуктивність поливного сектора (м³/год) або параметри краплинної стрічки для розрахунку тривалості поливу'
    );
  }

  if (isOrchard) {
    if (!draft.orchardWettedFractionConfirmed) {
      missingToRefine.push(
        isEn
          ? 'Confirm orchard wetted area fraction fw (%) to calculate irrigation norm and liters per tree'
          : 'Уточнити частку зволоженої площі саду fw (%) для розрахунку норми поливу та л/дерево'
      );
    }
    if (draft.orchard?.isYoungOrchard && !draft.orchard?.youngOrchardKcConfirmed) {
      missingToRefine.push(
        isEn
          ? 'Confirm adjusted Kc for young non-bearing orchard based on actual canopy cover (%)'
          : 'Підтвердити скоригований Kc для молодого саду з урахуванням покриття кронами (%)'
      );
    }
  } else if (!draft.plantingDate.trim()) {
    missingToRefine.push(
      isEn
        ? 'Add planting/sowing date for automatic crop growth stage tracking'
        : 'Додати дату висадки або посіву для автоматичного оновлення фази розвитку культури'
    );
  }

  return {
    availableFeatures,
    missingToRefine,
    resolvedCropName,
    resolvedStageName,
    resolvedSoilName,
    resolvedAreaHa,
    effectiveFlowM3H,
    calculatedFlowM3HaH: dripCalc.flowM3HaH,
    isIndicativeSoil,
    isIndicativeCalibration,
    isRelativeMode,
  };
};

// ============================================================================
// LocalStorage Draft & Auto-Prompt Persistence (Resume Unfinished Setup)
// ============================================================================
const QUICK_DRAFT_PREFIX = 'smart_irrigation_quick_draft_v1';
const AUTO_SETUP_DISMISSED_PREFIX = 'smart_irrigation_auto_setup_dismissed_v1';

const buildDraftStorageKey = (enterpriseId: string, sensorKey: string): string =>
  `${QUICK_DRAFT_PREFIX}:${enterpriseId}:${toStationDocId(sensorKey)}`;

const buildDismissedStorageKey = (enterpriseId: string): string =>
  `${AUTO_SETUP_DISMISSED_PREFIX}:${enterpriseId}`;

export const saveQuickSetupDraft = (enterpriseId: string, draft: QuickSetupDraft): void => {
  if (!enterpriseId || !draft.sensorKey) return;
  try {
    localStorage.setItem(
      buildDraftStorageKey(enterpriseId, draft.sensorKey),
      JSON.stringify({ ...draft, updatedAt: Date.now() })
    );
  } catch {
    // Ignore private mode / quota errors
  }
};

export const loadQuickSetupDraft = (
  enterpriseId: string,
  sensorKey: string
): QuickSetupDraft | null => {
  if (!enterpriseId || !sensorKey) return null;
  try {
    const raw = localStorage.getItem(buildDraftStorageKey(enterpriseId, sensorKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as QuickSetupDraft;
    if (!parsed || parsed.sensorKey !== sensorKey || typeof parsed.step !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

export const findAnyUnfinishedDraftForEnterprise = (
  enterpriseId: string,
  sensorColumns: string[]
): QuickSetupDraft | null => {
  if (!enterpriseId || sensorColumns.length === 0) return null;
  let latest: QuickSetupDraft | null = null;
  for (const sensor of sensorColumns) {
    const draft = loadQuickSetupDraft(enterpriseId, sensor);
    if (draft && (!latest || draft.updatedAt > latest.updatedAt)) {
      latest = draft;
    }
  }
  return latest;
};

export const clearQuickSetupDraft = (enterpriseId: string, sensorKey: string): void => {
  if (!enterpriseId || !sensorKey) return;
  try {
    localStorage.removeItem(buildDraftStorageKey(enterpriseId, sensorKey));
  } catch {
    // Ignore storage errors
  }
};

export const markAutoSetupDismissed = (enterpriseId: string): void => {
  if (!enterpriseId) return;
  try {
    localStorage.setItem(buildDismissedStorageKey(enterpriseId), '1');
  } catch {
    // Ignore storage errors
  }
};

export const isAutoSetupDismissed = (enterpriseId: string): boolean => {
  if (!enterpriseId) return false;
  try {
    return localStorage.getItem(buildDismissedStorageKey(enterpriseId)) === '1';
  } catch {
    return false;
  }
};

export { CROPS_DATABASE };
