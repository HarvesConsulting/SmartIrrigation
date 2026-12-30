import type { Language } from '../contexts/LanguageContext';
import {
  CROPS_DATABASE,
  computeStageDaySpans,
  getDefaultVegetationDaysForContext,
  getStageFractionsForContext,
  getStagesForContext,
} from '../constants/crops';
import { getLocalizedStageName } from './i18nHelpers';

export interface VegetationTimelineInput {
  cropId?: string;
  stageId?: string;
  stageName?: string;
  plantingDate?: string;
  vegetationDays?: number;
  daysSincePlanting?: number | null;
  stageProgressPct?: number | null;
  isAutoStage?: boolean;
  isNurseryMode?: boolean;
  lang: Language;
}

export type TimelineSegmentState = 'past' | 'current' | 'future';

export interface VegetationTimelineSegment {
  id: string;
  fullLabel: string;
  shortLabel: string;
  startPct: number;
  endPct: number;
  widthPct: number;
  state: TimelineSegmentState;
  /** Fraction [0..100] of THIS segment that is already elapsed (only > 0 for past or auto-current) */
  elapsedWithinSegmentPct: number;
  startDay: number | null;
  endDay: number | null;
}

export interface VegetationTimelineModel {
  cropId: string;
  stageId: string;
  currentStageLabel: string;
  currentStageIndex: number;
  isNurseryMode: boolean;
  isAutoStage: boolean;
  /** Whether day counters and overall progress are backed by an actual planting date */
  hasDateProgress: boolean;
  daysSincePlanting: number | null;
  totalDays: number;
  /** Overall vegetation progress (%) = clamp((daysSincePlanting / totalDays) * 100, 0, 100) */
  overallProgressPct: number | null;
  /** Horizontal marker position [0..100]% along the full timeline axis, or null when manual without calculated day */
  markerPct: number | null;
  isPrePlanting: boolean;
  isPastHarvest: boolean;
  segments: VegetationTimelineSegment[];
}

/**
 * Concise localized stage labels strictly for narrow timeline segments,
 * derived from existing stage IDs in constants/crops.ts (no duplicate crop definitions).
 */
const SHORT_STAGE_LABELS_UA: Record<string, string> = {
  establishment: 'Приживл.',
  emergence: 'Сходи',
  vegetative: 'Вегет.',
  vine_growth: 'Батоги',
  rosette: 'Розетка',
  leaf_growth: 'Листя',
  flowering: 'Цвітіння',
  head_start: 'Зав’язь',
  head_init: 'Суцвіття',
  bulb_init: 'Цибулина',
  root_thickening: 'Корінь',
  stalk_growth: 'Черешки',
  fruit_set: 'Плоди',
  fruiting: 'Плодонош.',
  fruit_fill: 'Налив',
  head_fill: 'Налив',
  bulb_fill: 'Налив',
  root_fill: 'Налив',
  bulk_fill: 'Налив',
  ripening: 'Дозрів.',
  maturity: 'Стигл.',
  harvest: 'Збір',
  late: 'Пізн. збір',
  nursery_germination: 'Сходи',
  nursery_cotyledon: 'Пікірув.',
  nursery_active: 'Ріст',
  nursery_hardening: 'Загарт.',
};

const SHORT_STAGE_LABELS_EN: Record<string, string> = {
  establishment: 'Establ.',
  emergence: 'Emerg.',
  vegetative: 'Veget.',
  vine_growth: 'Vines',
  rosette: 'Rosette',
  leaf_growth: 'Leaf',
  flowering: 'Bloom',
  head_start: 'Head init',
  head_init: 'Curd',
  bulb_init: 'Bulb',
  root_thickening: 'Root',
  stalk_growth: 'Stalk',
  fruit_set: 'Fruit',
  fruiting: 'Fruiting',
  fruit_fill: 'Fill',
  head_fill: 'Fill',
  bulb_fill: 'Fill',
  root_fill: 'Fill',
  bulk_fill: 'Fill',
  ripening: 'Ripen.',
  maturity: 'Mature',
  harvest: 'Harvest',
  late: 'Late',
  nursery_germination: 'Germ.',
  nursery_cotyledon: 'Cotyl.',
  nursery_active: 'Growth',
  nursery_hardening: 'Harden.',
};

export const getShortStageLabel = (
  cropId: string,
  stageId: string,
  fullLocalizedName: string,
  lang: Language
): string => {
  // Crop-specific precision where stageId is shared across crops with distinct Ukrainian names
  if (lang === 'ua') {
    if (cropId === 'cucumber' && stageId === 'vegetative') return 'Батоги';
    if (cropId === 'onion' && stageId === 'leaf_growth') return 'Перо';
    if (cropId === 'carrot' && stageId === 'leaf_growth') return 'Гичка';
    if (cropId === 'broccoli' && stageId === 'head_fill') return 'Головка';
    if (cropId === 'celery' && stageId === 'maturity') return 'Збір';
    if (SHORT_STAGE_LABELS_UA[stageId]) return SHORT_STAGE_LABELS_UA[stageId];
  } else {
    if (cropId === 'cucumber' && stageId === 'vegetative') return 'Vines';
    if (cropId === 'broccoli' && stageId === 'head_fill') return 'Head';
    if (SHORT_STAGE_LABELS_EN[stageId]) return SHORT_STAGE_LABELS_EN[stageId];
  }

  const firstWord = fullLocalizedName.split(/[\s/]+/)[0] || fullLocalizedName;
  return firstWord.length > 9 ? `${firstWord.slice(0, 8)}.` : firstWord;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const buildVegetationTimelineModel = (
  input: VegetationTimelineInput
): VegetationTimelineModel | null => {
  if (!input.cropId || !input.stageId) return null;

  const crop = CROPS_DATABASE.find((c) => c.id === input.cropId);
  if (!crop) return null;

  const isNurseryMode = Boolean(input.isNurseryMode);
  const stages = getStagesForContext(crop, isNurseryMode);
  const fractions = getStageFractionsForContext(crop, isNurseryMode);

  if (stages.length === 0) return null;

  const currentStageIndex = stages.findIndex((s) => s.id === input.stageId);
  if (currentStageIndex === -1) return null;

  const totalDays =
    typeof input.vegetationDays === 'number' &&
    Number.isFinite(input.vegetationDays) &&
    input.vegetationDays > 0
      ? Math.max(7, Math.min(365, Math.round(input.vegetationDays)))
      : getDefaultVegetationDaysForContext(crop, isNurseryMode);

  const isAutoStage = Boolean(input.isAutoStage);
  const hasPlantingDate = Boolean(input.plantingDate && input.plantingDate.trim());
  const hasNumericDays =
    typeof input.daysSincePlanting === 'number' && Number.isFinite(input.daysSincePlanting);
  const hasDateProgress = isAutoStage && hasPlantingDate && hasNumericDays;

  const daysSincePlanting = hasDateProgress ? Math.round(input.daysSincePlanting as number) : null;
  const isPrePlanting = hasDateProgress && (daysSincePlanting as number) <= 0;
  const isPastHarvest = hasDateProgress && (daysSincePlanting as number) > totalDays;

  // Overall vegetation progress = days from start / total vegetation duration (NOT intra-stage progress)
  const overallProgressPct = hasDateProgress
    ? isPrePlanting
      ? 0
      : clamp(Math.round(((daysSincePlanting as number) / totalDays) * 100), 0, 100)
    : null;

  const currentStartFraction = currentStageIndex === 0 ? 0 : fractions[currentStageIndex - 1] ?? 0;
  const currentEndFraction = fractions[currentStageIndex] ?? 1;
  const currentStartPct = currentStartFraction * 100;
  const currentEndPct = currentEndFraction * 100;

  let markerPct: number | null;
  if (hasDateProgress) {
    if (isPrePlanting) {
      markerPct = 0;
    } else if (isPastHarvest) {
      markerPct = 100;
    } else {
      const exactRatioPct = clamp(((daysSincePlanting as number) / totalDays) * 100, 0, 100);
      // Keep marker strictly consistent with the resolved stage segment at day-boundary rounding
      markerPct = clamp(exactRatioPct, currentStartPct, currentEndPct);
    }
  } else {
    // Manual mode without calculated day: highlight current segment only, no invented marker
    markerPct = null;
  }

  const stageSpans = hasDateProgress
    ? computeStageDaySpans(crop, isNurseryMode, totalDays)
    : null;

  const segments: VegetationTimelineSegment[] = stages.map((stage, idx) => {
    const startFraction = idx === 0 ? 0 : fractions[idx - 1] ?? 0;
    const endFraction = fractions[idx] ?? 1;
    const startPct = startFraction * 100;
    const endPct = endFraction * 100;
    const widthPct = Math.max(0, endPct - startPct);

    const state: TimelineSegmentState =
      idx < currentStageIndex
        ? 'past'
        : idx === currentStageIndex
        ? 'current'
        : 'future';

    let elapsedWithinSegmentPct = 0;
    if (state === 'past') {
      elapsedWithinSegmentPct = 100;
    } else if (state === 'current' && hasDateProgress && markerPct !== null && widthPct > 0) {
      elapsedWithinSegmentPct = clamp(((markerPct - startPct) / widthPct) * 100, 0, 100);
    }

    const fullLabel = getLocalizedStageName(crop.id, stage.id, input.lang, isNurseryMode);
    const shortLabel = getShortStageLabel(crop.id, stage.id, fullLabel, input.lang);
    const span = stageSpans?.[idx];

    return {
      id: stage.id,
      fullLabel,
      shortLabel,
      startPct,
      endPct,
      widthPct,
      state,
      elapsedWithinSegmentPct,
      startDay: span ? span.startDay : null,
      endDay: span ? span.endDay : null,
    };
  });

  const resolvedCurrentLabel =
    segments[currentStageIndex]?.fullLabel ||
    input.stageName ||
    getLocalizedStageName(crop.id, input.stageId, input.lang, isNurseryMode);

  return {
    cropId: crop.id,
    stageId: input.stageId,
    currentStageLabel: resolvedCurrentLabel,
    currentStageIndex,
    isNurseryMode,
    isAutoStage,
    hasDateProgress,
    daysSincePlanting,
    totalDays,
    overallProgressPct,
    markerPct,
    isPrePlanting,
    isPastHarvest,
    segments,
  };
};
