import type {
  CropDefinition,
  FutureOrchardCropId,
  OrchardCropId,
  OrchardInterRowCover,
  OrchardPhaseId,
  OrchardSettings,
} from '../types';

export interface OrchardKcSet {
  ini: number;
  mid: number;
  end: number;
}

export interface OrchardPhaseDefinition {
  id: OrchardPhaseId;
  nameUk: string;
  nameEn: string;
  shortUk: string;
  shortEn: string;
  /** Preliminary Harvest agronomic starting pre-irrigation threshold (% AW). Requires field validation. */
  harvestThresholdAwPct: number;
  /** Seasonal Kc interpolation anchor (0 = ini/dormancy, 0..1 = dev, 1 = mid, >1..2 = late decline). */
  seasonalCurvePos: number;
  /** Whether this phase is winter dormancy (normal irrigation recommendations suppressed). */
  isDormancy?: boolean;
  /** Whether this phase occurs after harvest (post-harvest irrigation remains active). */
  isPostHarvest?: boolean;
  /** Optional physiological guidance note. */
  noteUk?: string;
  noteEn?: string;
}

export interface OrchardCropDefinition {
  id: OrchardCropId;
  nameUk: string;
  nameEn: string;
  latinName: string;
  botanicalGroup: 'pome' | 'stone';
  /** FAO-56 Rev.1 (2025) Table 6.3 / Table 12 (frost climate) reference Kc — bare soil / no active ground cover. */
  kcBareSoil: OrchardKcSet;
  /** FAO-56 Rev.1 (2025) Table 6.3 / Table 12 (frost climate) reference Kc — active ground cover in inter-rows. */
  kcActiveGroundCover: OrchardKcSet;
  /** FAO-56 Rev.1 (2025) Table 8.3 / Table 22 base depletion fraction p at ETc ≈ 5 mm/day. */
  fao56BaseP: number;
  /**
   * FAO-56 Rev.1 (2025) Table 6.10 thermal reference thresholds (°C).
   * Informational scientific reference ONLY — NEVER used with annual vegetable GDD to
   * determine orchard dormancy exit, flowering, or fruit set.
   */
  gddTempParams: { tBaseC: number; tUpperC: number };
  /** Editable starting effective root zone depth Zr (cm). */
  defaultRootDepthCm: number;
  /** True when Zr is an explicit Harvest test assumption (e.g., Apricot 60 cm). */
  rootDepthIsTestAssumption?: boolean;
  rootDepthNoteUk: string;
  rootDepthNoteEn: string;
  /** Bearing orchard phenological phases (10 for apple, 11 for stone fruits). */
  phases: OrchardPhaseDefinition[];
  /** Simplified vegetative phases for young non-bearing trees (no fruiting/harvest stages). */
  youngPhases: OrchardPhaseDefinition[];
  /** Parallel flower bud initiation & differentiation AW% threshold (Harvest starting preset). */
  flowerBudDifferentiationAwPct: number;
  /** Recommended test target AW% range after drip irrigation. */
  recommendedTargetAwRange: { min: number; max: number; defaultPct: number };
}

export const ORCHARD_DEFAULT_CROP_ID: OrchardCropId = 'apple';
export const ORCHARD_FLOWER_BUD_AW_PCT = 65;
export const ORCHARD_FAO56_BASE_P = 0.5;
export const ORCHARD_FROZEN_SOIL_TEMP_C = 0;
export const DEFAULT_ORCHARD_TARGET_AW_PCT = 85;

/**
 * Planned future perennial crops supported by the extensible registry architecture.
 */
export const FUTURE_ORCHARD_CROPS: Array<{
  id: FutureOrchardCropId;
  nameUk: string;
  nameEn: string;
  latinName: string;
}> = [
  { id: 'pear', nameUk: 'Груша', nameEn: 'Pear', latinName: 'Pyrus communis' },
  { id: 'plum', nameUk: 'Слива', nameEn: 'Plum', latinName: 'Prunus domestica' },
  { id: 'peach', nameUk: 'Персик', nameEn: 'Peach', latinName: 'Prunus persica' },
  { id: 'walnut', nameUk: 'Горіх волоський', nameEn: 'Walnut', latinName: 'Juglans regia' },
  { id: 'grape', nameUk: 'Виноград', nameEn: 'Grapevine', latinName: 'Vitis vinifera' },
];

const buildYoungOrchardPhases = (): OrchardPhaseDefinition[] => [
  {
    id: 'dormancy',
    nameUk: 'Зимовий спокій',
    nameEn: 'Winter dormancy',
    shortUk: 'Спокій',
    shortEn: 'Dormancy',
    harvestThresholdAwPct: 50,
    seasonalCurvePos: -1,
    isDormancy: true,
    noteUk: 'Звичайні поливи в період спокою призупиняються; моніторинг промерзання ґрунту.',
    noteEn: 'Normal irrigation recommendations are paused during dormancy; soil freezing is monitored.',
  },
  {
    id: 'budbreak',
    nameUk: 'Початок вегетації',
    nameEn: 'Budbreak / start of vegetation',
    shortUk: 'Вегетація',
    shortEn: 'Budbreak',
    harvestThresholdAwPct: 60,
    seasonalCurvePos: 0.0,
    noteUk: 'Розпускання бруньок і старт росту молодих пагонів та кореневої системи.',
    noteEn: 'Budbreak and start of young shoot and root growth.',
  },
  {
    id: 'active_shoot_growth',
    nameUk: 'Активний ріст пагонів і формування крони',
    nameEn: 'Active shoot growth & canopy establishment',
    shortUk: 'Ріст крони',
    shortEn: 'Shoot growth',
    harvestThresholdAwPct: 65,
    seasonalCurvePos: 0.9,
    noteUk: 'Для молодого саду плодоношення не вимагається; головна мета — стабільна вологість у зоні молодого коріння.',
    noteEn: 'Fruiting stages are not required for young trees; priority is steady moisture in the young root zone.',
  },
  {
    id: 'late_season_hardening',
    nameUk: 'Визрівання пагонів і підготовка до зими',
    nameEn: 'Shoot maturation & winter hardening',
    shortUk: 'Визрівання',
    shortEn: 'Hardening',
    harvestThresholdAwPct: 55,
    seasonalCurvePos: 1.5,
    isPostHarvest: true,
    noteUk: 'Помірне зниження інтенсивності поливів для вчасного визрівання деревини без водного стресу.',
    noteEn: 'Gradual moderation of irrigation for timely wood maturation without severe water stress.',
  },
  {
    id: 'leaf_fall',
    nameUk: 'Листопад',
    nameEn: 'Leaf fall',
    shortUk: 'Листопад',
    shortEn: 'Leaf fall',
    harvestThresholdAwPct: 50,
    seasonalCurvePos: 2.0,
    isPostHarvest: true,
  },
];

export const ORCHARD_CROPS: OrchardCropDefinition[] = [
  {
    id: 'apple',
    nameUk: 'Яблуня',
    nameEn: 'Apple',
    latinName: 'Malus domestica',
    botanicalGroup: 'pome',
    kcBareSoil: { ini: 0.45, mid: 0.95, end: 0.7 },
    kcActiveGroundCover: { ini: 0.5, mid: 1.2, end: 0.95 },
    fao56BaseP: 0.5,
    gddTempParams: { tBaseC: 4, tUpperC: 35 },
    defaultRootDepthCm: 90,
    rootDepthIsTestAssumption: false,
    rootDepthNoteUk:
      'Стартове значення 90 см для плодоносної яблуні; обов’язково скоригуйте під підщепу (наприклад, M9 — мілкіше 50–70 см), вік дерев, тип ґрунту та фактичне залягання коренів.',
    rootDepthNoteEn:
      'Starting value 90 cm for bearing apple; adjust for rootstock (e.g., dwarf M9 is shallower at 50–70 cm), tree age, soil texture, and actual root distribution.',
    flowerBudDifferentiationAwPct: 65,
    recommendedTargetAwRange: { min: 80, max: 90, defaultPct: 85 },
    phases: [
      {
        id: 'dormancy',
        nameUk: 'Зимовий спокій',
        nameEn: 'Winter dormancy',
        shortUk: 'Спокій',
        shortEn: 'Dormancy',
        harvestThresholdAwPct: 50,
        seasonalCurvePos: -1,
        isDormancy: true,
      },
      {
        id: 'budbreak',
        nameUk: 'Початок вегетації',
        nameEn: 'Start of vegetation',
        shortUk: 'Вегетація',
        shortEn: 'Budbreak',
        harvestThresholdAwPct: 60,
        seasonalCurvePos: 0.0,
      },
      {
        id: 'flowering',
        nameUk: 'Цвітіння',
        nameEn: 'Flowering',
        shortUk: 'Цвітіння',
        shortEn: 'Flowering',
        harvestThresholdAwPct: 65,
        seasonalCurvePos: 0.2,
      },
      {
        id: 'fruit_set',
        nameUk: 'Зав’язування плодів',
        nameEn: 'Fruit set',
        shortUk: 'Зав’язь',
        shortEn: 'Fruit set',
        harvestThresholdAwPct: 70,
        seasonalCurvePos: 0.45,
        noteUk: 'Критична чутливість до дефіциту вологи: стрес спричиняє обсипання зав’язі та зниження клітинного поділу.',
        noteEn: 'High sensitivity to water deficit: stress increases fruit drop and limits cell division.',
      },
      {
        id: 'initial_fruit_growth',
        nameUk: 'Початковий ріст плодів',
        nameEn: 'Initial fruit growth',
        shortUk: 'Ріст плодів',
        shortEn: 'Initial growth',
        harvestThresholdAwPct: 65,
        seasonalCurvePos: 0.72,
      },
      {
        id: 'intensive_fruit_fill',
        nameUk: 'Інтенсивний налив плодів',
        nameEn: 'Intensive fruit fill',
        shortUk: 'Налив плодів',
        shortEn: 'Fruit fill',
        harvestThresholdAwPct: 70,
        seasonalCurvePos: 1.0,
        noteUk: 'Пік водоспоживання яблуні: стабільне зволоження критичне для калібру плодів і профілактики гіркої ямчастості.',
        noteEn: 'Peak water demand for apple: steady soil moisture is critical for fruit sizing and quality.',
      },
      {
        id: 'ripening',
        nameUk: 'Дозрівання',
        nameEn: 'Ripening',
        shortUk: 'Дозрівання',
        shortEn: 'Ripening',
        harvestThresholdAwPct: 65,
        seasonalCurvePos: 1.15,
      },
      {
        id: 'early_postharvest',
        nameUk: 'Ранній післязбиральний період',
        nameEn: 'Early post-harvest',
        shortUk: 'Ранній післязб.',
        shortEn: 'Early post-harv.',
        harvestThresholdAwPct: 60,
        seasonalCurvePos: 1.35,
        isPostHarvest: true,
        noteUk: 'Моніторинг і полив тривають після збирання: листя активно накопичує запаси вуглеводів на зиму.',
        noteEn: 'Monitoring and irrigation continue after harvest while active foliage accumulates winter reserves.',
      },
      {
        id: 'late_postharvest',
        nameUk: 'Пізній післязбиральний період',
        nameEn: 'Late post-harvest',
        shortUk: 'Пізній післязб.',
        shortEn: 'Late post-harv.',
        harvestThresholdAwPct: 55,
        seasonalCurvePos: 1.72,
        isPostHarvest: true,
      },
      {
        id: 'leaf_fall',
        nameUk: 'Листопад',
        nameEn: 'Leaf fall',
        shortUk: 'Листопад',
        shortEn: 'Leaf fall',
        harvestThresholdAwPct: 50,
        seasonalCurvePos: 2.0,
        isPostHarvest: true,
      },
    ],
    youngPhases: buildYoungOrchardPhases(),
  },
  {
    id: 'apricot',
    nameUk: 'Абрикос',
    nameEn: 'Apricot',
    latinName: 'Prunus armeniaca',
    botanicalGroup: 'stone',
    kcBareSoil: { ini: 0.45, mid: 0.9, end: 0.65 },
    kcActiveGroundCover: { ini: 0.5, mid: 1.15, end: 0.9 },
    fao56BaseP: 0.5,
    gddTempParams: { tBaseC: 7, tUpperC: 25 },
    defaultRootDepthCm: 60,
    rootDepthIsTestAssumption: true,
    rootDepthNoteUk:
      'Стартове значення 60 см для абрикоса є тестовим припущенням Harvest для інтенсивного краплинного саду; уточніть під підщепу, вік дерев, ґрунт і фактичну глибину коренів.',
    rootDepthNoteEn:
      'Starting value 60 cm for apricot is a Harvest test assumption for drip-irrigated orchards; adjust for rootstock, tree age, soil, and actual rooting depth.',
    flowerBudDifferentiationAwPct: 65,
    recommendedTargetAwRange: { min: 80, max: 90, defaultPct: 85 },
    phases: [
      {
        id: 'dormancy',
        nameUk: 'Зимовий спокій',
        nameEn: 'Winter dormancy',
        shortUk: 'Спокій',
        shortEn: 'Dormancy',
        harvestThresholdAwPct: 50,
        seasonalCurvePos: -1,
        isDormancy: true,
      },
      {
        id: 'budbreak',
        nameUk: 'Початок вегетації',
        nameEn: 'Start of vegetation',
        shortUk: 'Вегетація',
        shortEn: 'Budbreak',
        harvestThresholdAwPct: 60,
        seasonalCurvePos: 0.0,
      },
      {
        id: 'flowering',
        nameUk: 'Цвітіння',
        nameEn: 'Flowering',
        shortUk: 'Цвітіння',
        shortEn: 'Flowering',
        harvestThresholdAwPct: 65,
        seasonalCurvePos: 0.18,
      },
      {
        id: 'fruit_set',
        nameUk: 'Зав’язування плодів',
        nameEn: 'Fruit set',
        shortUk: 'Зав’язь',
        shortEn: 'Fruit set',
        harvestThresholdAwPct: 70,
        seasonalCurvePos: 0.4,
      },
      {
        id: 'fruit_growth_s1',
        nameUk: 'Ріст плодів, стадія I',
        nameEn: 'Fruit growth, Stage I',
        shortUk: 'Ріст (ст. I)',
        shortEn: 'Growth S1',
        harvestThresholdAwPct: 65,
        seasonalCurvePos: 0.65,
      },
      {
        id: 'pit_hardening_s2',
        nameUk: 'Затвердіння кісточки, стадія II',
        nameEn: 'Pit hardening, Stage II',
        shortUk: 'Кісточка (ст. II)',
        shortEn: 'Pit hard. S2',
        harvestThresholdAwPct: 55,
        seasonalCurvePos: 0.85,
        noteUk: 'Помірно нижчий стартовий поріг (55% AW), але автоматичний дефіцитний полив (RDI) системою не вмикається.',
        noteEn: 'Moderately lower starting threshold (55% AW), while automatic deficit irrigation (RDI) is never auto-enabled.',
      },
      {
        id: 'intensive_fruit_fill_s3',
        nameUk: 'Інтенсивний налив плодів, стадія III',
        nameEn: 'Intensive fruit fill, Stage III',
        shortUk: 'Налив (ст. III)',
        shortEn: 'Fill S3',
        harvestThresholdAwPct: 70,
        seasonalCurvePos: 1.0,
        noteUk: 'Критична фаза для абрикоса: швидкий ріст маси плодів вимагає безперебійного водозабезпечення (70% AW).',
        noteEn: 'Critical phase for apricot: rapid fruit expansion requires uninterrupted soil water supply (70% AW).',
      },
      {
        id: 'ripening',
        nameUk: 'Дозрівання',
        nameEn: 'Ripening',
        shortUk: 'Дозрівання',
        shortEn: 'Ripening',
        harvestThresholdAwPct: 65,
        seasonalCurvePos: 1.12,
      },
      {
        id: 'early_postharvest',
        nameUk: 'Ранній післязбиральний період',
        nameEn: 'Early post-harvest',
        shortUk: 'Ранній післязб.',
        shortEn: 'Early post-harv.',
        harvestThresholdAwPct: 70,
        seasonalCurvePos: 1.32,
        isPostHarvest: true,
        noteUk: 'КРИТИЧНО ДЛЯ АБРИКОСА: у ранній післязбиральний період відбувається закладання квіткових бруньок під урожай наступного року (поріг 70% AW).',
        noteEn: 'CRITICAL FOR APRICOT: early post-harvest overlaps next-season flower bud differentiation (70% AW threshold).',
      },
      {
        id: 'late_postharvest',
        nameUk: 'Пізній післязбиральний період',
        nameEn: 'Late post-harvest',
        shortUk: 'Пізній післязб.',
        shortEn: 'Late post-harv.',
        harvestThresholdAwPct: 55,
        seasonalCurvePos: 1.72,
        isPostHarvest: true,
      },
      {
        id: 'leaf_fall',
        nameUk: 'Листопад',
        nameEn: 'Leaf fall',
        shortUk: 'Листопад',
        shortEn: 'Leaf fall',
        harvestThresholdAwPct: 50,
        seasonalCurvePos: 2.0,
        isPostHarvest: true,
      },
    ],
    youngPhases: buildYoungOrchardPhases(),
  },
  {
    id: 'sweet_cherry',
    nameUk: 'Черешня',
    nameEn: 'Sweet cherry',
    latinName: 'Prunus avium',
    botanicalGroup: 'stone',
    kcBareSoil: { ini: 0.45, mid: 0.95, end: 0.7 },
    kcActiveGroundCover: { ini: 0.5, mid: 1.2, end: 0.95 },
    fao56BaseP: 0.5,
    gddTempParams: { tBaseC: 4.5, tUpperC: 30 },
    defaultRootDepthCm: 60,
    rootDepthIsTestAssumption: false,
    rootDepthNoteUk:
      'Стартове значення 60 см для черешні на краплинному зрошенні (особливо на слаборослих підщепах Gisela); уточніть за підщепою, віком, ґрунтом і реальним заляганням коренів.',
    rootDepthNoteEn:
      'Starting value 60 cm for drip-irrigated sweet cherry (especially dwarfing rootstocks like Gisela); adjust for rootstock, tree age, soil, and actual rooting depth.',
    flowerBudDifferentiationAwPct: 65,
    recommendedTargetAwRange: { min: 80, max: 90, defaultPct: 85 },
    phases: [
      {
        id: 'dormancy',
        nameUk: 'Зимовий спокій',
        nameEn: 'Winter dormancy',
        shortUk: 'Спокій',
        shortEn: 'Dormancy',
        harvestThresholdAwPct: 50,
        seasonalCurvePos: -1,
        isDormancy: true,
      },
      {
        id: 'budbreak',
        nameUk: 'Початок вегетації',
        nameEn: 'Start of vegetation',
        shortUk: 'Вегетація',
        shortEn: 'Budbreak',
        harvestThresholdAwPct: 60,
        seasonalCurvePos: 0.0,
      },
      {
        id: 'flowering',
        nameUk: 'Цвітіння',
        nameEn: 'Flowering',
        shortUk: 'Цвітіння',
        shortEn: 'Flowering',
        harvestThresholdAwPct: 65,
        seasonalCurvePos: 0.18,
      },
      {
        id: 'fruit_set',
        nameUk: 'Зав’язування плодів',
        nameEn: 'Fruit set',
        shortUk: 'Зав’язь',
        shortEn: 'Fruit set',
        harvestThresholdAwPct: 70,
        seasonalCurvePos: 0.4,
      },
      {
        id: 'fruit_growth_s1',
        nameUk: 'Ріст плодів, стадія I',
        nameEn: 'Fruit growth, Stage I',
        shortUk: 'Ріст (ст. I)',
        shortEn: 'Growth S1',
        harvestThresholdAwPct: 65,
        seasonalCurvePos: 0.65,
      },
      {
        id: 'pit_hardening_s2',
        nameUk: 'Затвердіння кісточки, стадія II',
        nameEn: 'Pit hardening, Stage II',
        shortUk: 'Кісточка (ст. II)',
        shortEn: 'Pit hard. S2',
        harvestThresholdAwPct: 60,
        seasonalCurvePos: 0.85,
      },
      {
        id: 'intensive_fruit_fill_s3',
        nameUk: 'Інтенсивний налив плодів, стадія III',
        nameEn: 'Intensive fruit fill, Stage III',
        shortUk: 'Налив (ст. III)',
        shortEn: 'Fill S3',
        harvestThresholdAwPct: 70,
        seasonalCurvePos: 1.0,
        noteUk: 'Рівномірне зволоження без різких перепадів у стадії III підтримує розмір плодів.',
        noteEn: 'Steady soil moisture without abrupt swings in Stage III supports fruit size.',
      },
      {
        id: 'ripening',
        nameUk: 'Дозрівання',
        nameEn: 'Ripening',
        shortUk: 'Дозрівання',
        shortEn: 'Ripening',
        harvestThresholdAwPct: 70,
        seasonalCurvePos: 1.12,
        noteUk: 'Стабільна вологість перед збиранням зменшує стрес, але контроль вологості ґрунту сам по собі НЕ усуває розтріскування плодів від дощу чи роси на шкірці.',
        noteEn: 'Stable pre-harvest soil moisture avoids swings, but soil moisture monitoring alone does NOT prevent rain-induced fruit cracking.',
      },
      {
        id: 'early_postharvest',
        nameUk: 'Ранній післязбиральний період',
        nameEn: 'Early post-harvest',
        shortUk: 'Ранній післязб.',
        shortEn: 'Early post-harv.',
        harvestThresholdAwPct: 60,
        seasonalCurvePos: 1.32,
        isPostHarvest: true,
        noteUk: 'Для черешні збирання настає рано, тому післязбиральний полив критично важливий для диференціації бруньок і накопичення запасів.',
        noteEn: 'Sweet cherry is harvested early; post-harvest irrigation remains essential for flower bud differentiation and tree reserves.',
      },
      {
        id: 'late_postharvest',
        nameUk: 'Пізній післязбиральний період',
        nameEn: 'Late post-harvest',
        shortUk: 'Пізній післязб.',
        shortEn: 'Late post-harv.',
        harvestThresholdAwPct: 55,
        seasonalCurvePos: 1.72,
        isPostHarvest: true,
      },
      {
        id: 'leaf_fall',
        nameUk: 'Листопад',
        nameEn: 'Leaf fall',
        shortUk: 'Листопад',
        shortEn: 'Leaf fall',
        harvestThresholdAwPct: 50,
        seasonalCurvePos: 2.0,
        isPostHarvest: true,
      },
    ],
    youngPhases: buildYoungOrchardPhases(),
  },
];

const ORCHARD_CROP_ID_SET = new Set<string>(ORCHARD_CROPS.map((c) => c.id));

export const isOrchardCropId = (cropId?: string | null): cropId is OrchardCropId => {
  return typeof cropId === 'string' && ORCHARD_CROP_ID_SET.has(cropId);
};

export const getOrchardCropById = (cropId?: string | null): OrchardCropDefinition => {
  return ORCHARD_CROPS.find((c) => c.id === cropId) || ORCHARD_CROPS[0];
};

export const getOrchardPhasesForCrop = (
  cropId?: string | null,
  isYoungOrchard = false
): OrchardPhaseDefinition[] => {
  const crop = getOrchardCropById(cropId);
  return isYoungOrchard ? crop.youngPhases : crop.phases;
};

export const getOrchardPhaseDefinition = (
  cropId: string | null | undefined,
  phaseId: string | null | undefined,
  isYoungOrchard = false
): OrchardPhaseDefinition => {
  const phases = getOrchardPhasesForCrop(cropId, isYoungOrchard);
  const direct = phases.find((p) => p.id === phaseId);
  if (direct) return direct;
  // Also search the alternate phase list so switching young <-> bearing gracefully maps shared phases
  const crop = getOrchardCropById(cropId);
  const all = [...crop.phases, ...crop.youngPhases];
  const fallbackAny = all.find((p) => p.id === phaseId);
  if (fallbackAny) return fallbackAny;
  return phases.find((p) => p.id === 'budbreak') || phases[0];
};

/**
 * Adapter that produces a CropDefinition-compatible object for shared UI components
 * without altering the vegetable CROPS_DATABASE.
 */
export const orchardCropToCompatCropDefinition = (
  orchardCrop: OrchardCropDefinition,
  isYoungOrchard = false
): CropDefinition => {
  const phases = isYoungOrchard ? orchardCrop.youngPhases : orchardCrop.phases;
  return {
    id: orchardCrop.id,
    name: orchardCrop.nameUk,
    baseP: orchardCrop.fao56BaseP,
    defaultVegetationDays: 210,
    defaultNurseryDays: 90,
    stageFractions: [0.15, 0.35, 0.65, 0.85, 1.0],
    stages: phases.map((ph) => ({
      id: ph.id,
      name: ph.nameUk,
      p: parseFloat(((100 - ph.harvestThresholdAwPct) / 100).toFixed(2)),
      kc: orchardCrop.kcBareSoil.mid,
      rootDepthCm: orchardCrop.defaultRootDepthCm,
    })),
  };
};

/**
 * Calculates tree age in years automatically from plantingYear.
 * Note: tree age is informational only and is NEVER used as the sole automatic Kc criterion.
 */
export const calculateTreeAgeYears = (
  plantingYear?: number | null,
  referenceDate: Date = new Date()
): number | null => {
  if (
    typeof plantingYear !== 'number' ||
    !Number.isFinite(plantingYear) ||
    plantingYear < 1900 ||
    plantingYear > 2100
  ) {
    return null;
  }
  const currentYear = referenceDate.getFullYear();
  return Math.max(0, currentYear - Math.round(plantingYear));
};

export interface OrchardDensityResult {
  treesPerHa: number | null;
  estimatedTreeCount: number | null;
  effectiveTreeCount: number | null;
  treeCountSource: 'actual' | 'estimated' | null;
}

/**
 * Calculates orchard planting density and tree count:
 *   treesPerHa = 10000 / (rowSpacing * treeSpacing)
 *   estimatedTreeCount = treesPerHa * areaHa
 * Actual tree count entered by the user ALWAYS takes priority over estimated count.
 */
export const calculateOrchardDensityAndTrees = (params: {
  rowSpacingM?: number | null;
  treeSpacingM?: number | null;
  areaHa?: number | null;
  actualTreeCount?: number | null;
}): OrchardDensityResult => {
  const rowM =
    typeof params.rowSpacingM === 'number' && Number.isFinite(params.rowSpacingM) && params.rowSpacingM > 0
      ? params.rowSpacingM
      : null;
  const treeM =
    typeof params.treeSpacingM === 'number' && Number.isFinite(params.treeSpacingM) && params.treeSpacingM > 0
      ? params.treeSpacingM
      : null;
  const area =
    typeof params.areaHa === 'number' && Number.isFinite(params.areaHa) && params.areaHa > 0
      ? params.areaHa
      : null;
  const actual =
    typeof params.actualTreeCount === 'number' &&
    Number.isFinite(params.actualTreeCount) &&
    params.actualTreeCount > 0
      ? Math.round(params.actualTreeCount)
      : null;

  const treesPerHa = rowM && treeM ? parseFloat((10000 / (rowM * treeM)).toFixed(1)) : null;
  const estimatedTreeCount =
    treesPerHa !== null && area !== null ? Math.round(treesPerHa * area) : null;

  if (actual !== null) {
    return {
      treesPerHa,
      estimatedTreeCount,
      effectiveTreeCount: actual,
      treeCountSource: 'actual',
    };
  }
  if (estimatedTreeCount !== null && estimatedTreeCount > 0) {
    return {
      treesPerHa,
      estimatedTreeCount,
      effectiveTreeCount: estimatedTreeCount,
      treeCountSource: 'estimated',
    };
  }
  return {
    treesPerHa,
    estimatedTreeCount,
    effectiveTreeCount: null,
    treeCountSource: null,
  };
};

const parseIsoDateUtcMs = (iso?: string): number | null => {
  if (!iso || typeof iso !== 'string') return null;
  const match = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!Number.isFinite(y) || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const ms = Date.UTC(y, m - 1, d);
  return Number.isFinite(ms) ? ms : null;
};

export interface ResolvedOrchardPhenology {
  phase: OrchardPhaseDefinition;
  phaseSource: 'manual' | 'calendar' | 'default';
  isYoungOrchard: boolean;
  isDormancy: boolean;
  isPostHarvest: boolean;
  flowerBudDifferentiationActive: boolean;
}

/**
 * Resolves the active orchard phenological phase.
 * Rules:
 * 1. Manual selection ALWAYS has priority over calendar dates (when phaseSource !== 'calendar' and manualPhaseId is present, or explicitly 'manual').
 * 2. Calendar dates resolve the latest entered phase start date <= referenceDate, continuing seamlessly after harvestDate into post-harvest and leaf fall.
 * 3. Young non-bearing orchards do NOT require fruiting/harvest stages.
 * 4. Never relies on vegetable vegetationDays.
 */
export const resolveOrchardPhenologyPhase = (params: {
  cropId?: string | null;
  orchard?: OrchardSettings;
  fallbackStageId?: string;
  referenceDate?: Date;
}): ResolvedOrchardPhenology => {
  const crop = getOrchardCropById(params.cropId);
  const orchard = params.orchard || {};
  const isYoungOrchard = Boolean(orchard.isYoungOrchard);
  const phases = isYoungOrchard ? crop.youngPhases : crop.phases;
  const refDate = params.referenceDate ?? new Date();
  const refUtcMs = Date.UTC(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());

  const findPhase = (id: OrchardPhaseId): OrchardPhaseDefinition =>
    phases.find((p) => p.id === id) || getOrchardPhaseDefinition(crop.id, id, isYoungOrchard);

  // 1. Manual selection ALWAYS takes priority unless user explicitly switched to calendar mode without manual override
  const manualCandidate = orchard.manualPhaseId;
  const manualIsValid =
    manualCandidate !== undefined && phases.some((p) => p.id === manualCandidate);

  if (manualIsValid && orchard.phaseSource !== 'calendar') {
    const phase = findPhase(manualCandidate);
    const flowerBudActive =
      Boolean(orchard.flowerBudDifferentiationActive) &&
      !phase.isDormancy &&
      phase.id !== 'leaf_fall';
    return {
      phase,
      phaseSource: 'manual',
      isYoungOrchard,
      isDormancy: Boolean(phase.isDormancy),
      isPostHarvest: Boolean(phase.isPostHarvest),
      flowerBudDifferentiationActive: flowerBudActive,
    };
  }

  // 2. Calendar-based phenology resolution
  const dates = orchard.phenologyDates;
  if (dates) {
    const entries: Array<{ phaseId: OrchardPhaseId; ms: number }> = [];
    const pushIfValid = (phaseId: OrchardPhaseId, iso?: string) => {
      if (!phases.some((p) => p.id === phaseId)) return;
      const ms = parseIsoDateUtcMs(iso);
      if (ms !== null) entries.push({ phaseId, ms });
    };

    if (isYoungOrchard) {
      pushIfValid('budbreak', dates.budbreakDate);
      pushIfValid('active_shoot_growth', dates.fruitGrowthDate || dates.floweringDate || dates.bloomDate);
      pushIfValid('late_season_hardening', dates.latePostharvestDate || dates.postHarvestEndDate || dates.harvestDate);
      pushIfValid('leaf_fall', dates.leafFallDate);
      pushIfValid('dormancy', dates.dormancyDate || dates.dormancyStartDate);
    } else {
      pushIfValid('budbreak', dates.budbreakDate);
      pushIfValid('flowering', dates.floweringDate || dates.bloomDate);
      pushIfValid('fruit_set', dates.fruitSetDate);
      if (crop.botanicalGroup === 'pome') {
        pushIfValid('initial_fruit_growth', dates.fruitGrowthDate);
        pushIfValid('intensive_fruit_fill', dates.fruitFillDate);
      } else {
        pushIfValid('fruit_growth_s1', dates.fruitGrowthDate);
        pushIfValid('pit_hardening_s2', dates.pitHardeningDate);
        pushIfValid('intensive_fruit_fill_s3', dates.fruitFillDate);
      }
      pushIfValid('ripening', dates.ripeningDate);
      // Harvest date starts early post-harvest — monitoring & irrigation continue after harvest!
      pushIfValid('early_postharvest', dates.harvestDate);
      pushIfValid('late_postharvest', dates.latePostharvestDate || dates.postHarvestEndDate);
      pushIfValid('leaf_fall', dates.leafFallDate);
      pushIfValid('dormancy', dates.dormancyDate || dates.dormancyStartDate);
    }

    if (entries.length > 0) {
      entries.sort((a, b) => a.ms - b.ms);
      let matched: OrchardPhaseId | null = null;
      for (const e of entries) {
        if (refUtcMs >= e.ms) {
          matched = e.phaseId;
        }
      }
      // If reference date is before the very first spring budbreak date, orchard is in winter dormancy
      const resolvedId: OrchardPhaseId = matched ?? 'dormancy';
      const phase = findPhase(resolvedId);
      const fbStartMs = parseIsoDateUtcMs(dates.flowerBudStartDate);
      const fbEndMs = parseIsoDateUtcMs(dates.flowerBudEndDate);
      const fbInCalendar =
        fbStartMs !== null && fbEndMs !== null && refUtcMs >= fbStartMs && refUtcMs <= fbEndMs;
      const flowerBudActive =
        (Boolean(orchard.flowerBudDifferentiationActive) ||
          (orchard.flowerBudDifferentiationActive !== false && fbInCalendar)) &&
        !phase.isDormancy &&
        phase.id !== 'leaf_fall';
      return {
        phase,
        phaseSource: 'calendar',
        isYoungOrchard,
        isDormancy: Boolean(phase.isDormancy),
        isPostHarvest: Boolean(phase.isPostHarvest),
        flowerBudDifferentiationActive: flowerBudActive,
      };
    }
  }

  // 3. Fallback to explicit stageId if valid for this orchard crop
  if (params.fallbackStageId && phases.some((p) => p.id === params.fallbackStageId)) {
    const phase = findPhase(params.fallbackStageId as OrchardPhaseId);
    const flowerBudActive =
      Boolean(orchard.flowerBudDifferentiationActive) &&
      !phase.isDormancy &&
      phase.id !== 'leaf_fall';
    return {
      phase,
      phaseSource: manualCandidate ? 'manual' : 'default',
      isYoungOrchard,
      isDormancy: Boolean(phase.isDormancy),
      isPostHarvest: Boolean(phase.isPostHarvest),
      flowerBudDifferentiationActive: flowerBudActive,
    };
  }

  // 4. Safe seasonal default based on Northern Hemisphere month (only when nothing selected yet)
  const month = refDate.getMonth() + 1; // 1..12
  let defaultPhaseId: OrchardPhaseId = 'budbreak';
  if (month <= 2 || month === 12) {
    defaultPhaseId = 'dormancy';
  } else if (month === 3) {
    defaultPhaseId = 'budbreak';
  } else if (month === 4) {
    defaultPhaseId = isYoungOrchard ? 'budbreak' : 'flowering';
  } else if (month === 5) {
    defaultPhaseId = isYoungOrchard
      ? 'active_shoot_growth'
      : crop.botanicalGroup === 'pome'
      ? 'initial_fruit_growth'
      : 'fruit_growth_s1';
  } else if (month === 6 || month === 7) {
    defaultPhaseId = isYoungOrchard
      ? 'active_shoot_growth'
      : crop.botanicalGroup === 'pome'
      ? 'intensive_fruit_fill'
      : 'intensive_fruit_fill_s3';
  } else if (month === 8) {
    defaultPhaseId = isYoungOrchard ? 'active_shoot_growth' : 'ripening';
  } else if (month === 9) {
    defaultPhaseId = isYoungOrchard ? 'late_season_hardening' : 'early_postharvest';
  } else if (month === 10) {
    defaultPhaseId = isYoungOrchard ? 'late_season_hardening' : 'late_postharvest';
  } else {
    defaultPhaseId = 'leaf_fall';
  }

  const phase = findPhase(defaultPhaseId);
  const flowerBudActive =
    Boolean(orchard.flowerBudDifferentiationActive) &&
    !phase.isDormancy &&
    phase.id !== 'leaf_fall';

  return {
    phase,
    phaseSource: 'default',
    isYoungOrchard,
    isDormancy: Boolean(phase.isDormancy),
    isPostHarvest: Boolean(phase.isPostHarvest),
    flowerBudDifferentiationActive: flowerBudActive,
  };
};

export interface OrchardKcResolution {
  kc: number;
  matureReferenceKc: number;
  suggestedYoungKc: number | null;
  kcSet: OrchardKcSet;
  interRowCover: OrchardInterRowCover;
  isCustomKc: boolean;
  youngOrchardKcNeedsConfirmation: boolean;
}

/**
 * Smooth FAO-56 seasonal Kc curve across initial -> canopy development -> mid-season -> late decline.
 * - Uses FAO-56 frost climate Kc_ini / Kc_mid / Kc_end for bare soil vs active ground cover.
 * - NOT tied solely to harvest date (early post-harvest retains high canopy transpiration before tapering).
 * - Never silently applies mature tree Kc to young orchards without flagging confirmation or applying canopy scaling.
 * - Never uses tree age as the sole automatic Kc criterion.
 */
export const interpolateOrchardSeasonalKc = (params: {
  cropId?: string | null;
  phaseId: OrchardPhaseId;
  interRowCover?: OrchardInterRowCover;
  orchard?: OrchardSettings;
  customKc?: number;
}): OrchardKcResolution => {
  const crop = getOrchardCropById(params.cropId);
  const orchard = params.orchard || {};
  const isYoungOrchard = Boolean(orchard.isYoungOrchard);
  const interRowCover: OrchardInterRowCover =
    params.interRowCover ?? orchard.interRowCover ?? 'bare_soil';
  const kcSet =
    interRowCover === 'active_ground_cover' ? crop.kcActiveGroundCover : crop.kcBareSoil;

  const phaseDef = getOrchardPhaseDefinition(crop.id, params.phaseId, isYoungOrchard);
  const pos = phaseDef.seasonalCurvePos;

  let matureCurveKc: number;
  if (pos < 0) {
    // Winter dormancy reference Kc (irrigation is suppressed during dormancy)
    matureCurveKc = interRowCover === 'active_ground_cover' ? 0.35 : 0.2;
  } else if (pos <= 1.0) {
    // Smooth rise from Kc_ini (0) -> Kc_mid (1.0)
    matureCurveKc = kcSet.ini + (kcSet.mid - kcSet.ini) * pos;
  } else {
    // Smooth late-season decline from Kc_mid (1.0) -> Kc_end (2.0), independent of harvest date
    const t = Math.min(1, Math.max(0, pos - 1.0));
    matureCurveKc = kcSet.mid - (kcSet.mid - kcSet.end) * t;
  }

  const matureReferenceKc = parseFloat(matureCurveKc.toFixed(2));

  // If the user explicitly entered a custom Kc, always honor it
  if (typeof params.customKc === 'number' && Number.isFinite(params.customKc) && params.customKc > 0) {
    return {
      kc: parseFloat(Math.max(0.1, Math.min(1.6, params.customKc)).toFixed(2)),
      matureReferenceKc,
      suggestedYoungKc: null,
      kcSet,
      interRowCover,
      isCustomKc: true,
      youngOrchardKcNeedsConfirmation: false,
    };
  }

  // Young orchard handling: scale suggestion from canopy cover % if provided (never from age alone!),
  // and require user confirmation so mature Kc is never silently assumed.
  if (isYoungOrchard && !phaseDef.isDormancy) {
    const canopyPct =
      typeof orchard.canopyCoverPct === 'number' &&
      Number.isFinite(orchard.canopyCoverPct) &&
      orchard.canopyCoverPct > 0
        ? Math.max(5, Math.min(100, orchard.canopyCoverPct))
        : null;

    // Ground-cover baseline (soil evaporation + inter-row cover if active)
    const minBaselineKc = interRowCover === 'active_ground_cover' ? kcSet.ini : 0.3;
    // Standard full-canopy orchard reference cover ~70%
    const suggestedYoungKc =
      canopyPct !== null
        ? parseFloat(
            (
              minBaselineKc +
              (matureReferenceKc - minBaselineKc) * Math.min(1, canopyPct / 70)
            ).toFixed(2)
          )
        : parseFloat((minBaselineKc + (matureReferenceKc - minBaselineKc) * 0.55).toFixed(2));

    const confirmed = Boolean(orchard.youngOrchardKcConfirmed);
    return {
      kc: suggestedYoungKc,
      matureReferenceKc,
      suggestedYoungKc,
      kcSet,
      interRowCover,
      isCustomKc: false,
      youngOrchardKcNeedsConfirmation: !confirmed,
    };
  }

  return {
    kc: matureReferenceKc,
    matureReferenceKc,
    suggestedYoungKc: null,
    kcSet,
    interRowCover,
    isCustomKc: false,
    youngOrchardKcNeedsConfirmation: false,
  };
};

export interface OrchardThresholdResolution {
  /** Final pre-irrigation AW% threshold (higher/more conservative of active overlapping phases). */
  thresholdAwPct: number;
  /** Threshold of the primary phenological phase before parallel overlap. */
  primaryPhaseAwPct: number;
  /** Parallel flower bud differentiation threshold (65%) when active, else null. */
  flowerBudAwPct: number | null;
  /** True when flower bud differentiation raised the threshold above the primary phase. */
  appliedHigherOverlap: boolean;
  /** Equivalent allowable depletion fraction p = (100 - thresholdAwPct) / 100. */
  phaseP: number;
  /** True when using the preliminary Harvest starting preset rather than a custom agronomist override. */
  isPreliminaryPreset: boolean;
}

/**
 * Resolves the preliminary Harvest pre-irrigation AW% threshold for the active orchard phase.
 * When multiple phases overlap (e.g., active phase + flower bud differentiation), ALWAYS selects
 * the higher (more conservative) AW% threshold. Never auto-enables deficit irrigation.
 */
export const resolveOrchardPhaseThresholdAw = (params: {
  cropId?: string | null;
  phaseId: OrchardPhaseId;
  isYoungOrchard?: boolean;
  flowerBudDifferentiationActive?: boolean;
  customPhaseAwPct?: number;
}): OrchardThresholdResolution => {
  const crop = getOrchardCropById(params.cropId);
  const phase = getOrchardPhaseDefinition(crop.id, params.phaseId, Boolean(params.isYoungOrchard));
  const hasCustom =
    typeof params.customPhaseAwPct === 'number' &&
    Number.isFinite(params.customPhaseAwPct) &&
    params.customPhaseAwPct >= 10 &&
    params.customPhaseAwPct <= 95;
  const primaryPhaseAwPct = hasCustom
    ? parseFloat(params.customPhaseAwPct!.toFixed(1))
    : phase.harvestThresholdAwPct;

  const isOverlapApplicable =
    Boolean(params.flowerBudDifferentiationActive) &&
    !phase.isDormancy &&
    phase.id !== 'leaf_fall';

  const flowerBudAwPct = isOverlapApplicable ? crop.flowerBudDifferentiationAwPct : null;
  const thresholdAwPct =
    flowerBudAwPct !== null ? Math.max(primaryPhaseAwPct, flowerBudAwPct) : primaryPhaseAwPct;
  const appliedHigherOverlap = flowerBudAwPct !== null && flowerBudAwPct > primaryPhaseAwPct;

  return {
    thresholdAwPct,
    primaryPhaseAwPct,
    flowerBudAwPct,
    appliedHigherOverlap,
    phaseP: parseFloat(((100 - thresholdAwPct) / 100).toFixed(3)),
    isPreliminaryPreset: !hasCustom,
  };
};

export interface OrchardReferenceSource {
  id: string;
  titleUk: string;
  titleEn: string;
  citation: string;
  url: string;
}

export const ORCHARD_PRIMARY_REFERENCES: OrchardReferenceSource[] = [
  {
    id: 'fao56_rev1_2025',
    titleUk: 'FAO-56 Rev.1 (2025), Табл. 6.3, 6.10, 8.3 — Оновлена методика Kc, p та Tbase/Tupper для плодових',
    titleEn: 'FAO-56 Rev.1 (2025), Tables 6.3, 6.10, 8.3 — Revised Kc, p & thermal thresholds for fruit trees',
    citation: 'Pereira, L.S., Allen, R.G., Paredes, P. et al. (2025), FAO Irrigation and Drainage Paper No. 56 Rev.1',
    url: 'https://doi.org/10.4060/cd6621en',
  },
  {
    id: 'fao56_t12',
    titleUk: 'FAO-56, Таблиця 12 — Коефіцієнти культур Kc (плодові дерева)',
    titleEn: 'FAO-56, Table 12 — Single crop coefficients Kc (fruit trees)',
    citation: 'Allen et al. (1998), FAO Irrigation and Drainage Paper 56, Chapter 6',
    url: 'https://www.fao.org/4/x0490e/x0490e0b.htm',
  },
  {
    id: 'fao56_t22',
    titleUk: 'FAO-56, Таблиця 22 — Коефіцієнт виснаження p та корекція за ETc',
    titleEn: 'FAO-56, Table 22 — Soil water depletion fraction p & ETc adjustment',
    citation: 'Allen et al. (1998), FAO Irrigation and Drainage Paper 56, Chapter 8',
    url: 'https://www.fao.org/4/x0490e/x0490e0e.htm',
  },
  {
    id: 'rallo_2021',
    titleUk: 'Rallo et al. (2021) — Оновлені FAO-56 Kc для деревних культур',
    titleEn: 'Rallo et al. (2021) — Updated FAO-56 crop coefficients for tree crops',
    citation: 'Agricultural Water Management, 250, 106645',
    url: 'https://doi.org/10.1016/j.agwat.2020.106645',
  },
  {
    id: 'ontario_fruit',
    titleUk: 'Ontario OMAFRA — Практичний посібник із зрошення плодових садів',
    titleEn: 'Ontario OMAFRA — Irrigation scheduling for fruit crops',
    citation: 'Ontario Ministry of Agriculture, Food and Rural Affairs',
    url: 'https://www.ontario.ca/page/irrigation-scheduling-fruit-crops',
  },
  {
    id: 'torrecillas_2000',
    titleUk: 'Torrecillas et al. (2000) — Водний режим та післязбиральна чутливість абрикоса',
    titleEn: 'Torrecillas et al. (2000) — Apricot tree response to irrigation & post-harvest deficit',
    citation: 'Irrigation Science, 19, 107–113',
    url: 'https://doi.org/10.1007/s002710050008',
  },
  {
    id: 'apricot_di_2013',
    titleUk: 'Pérez-Pastor et al. (2013/2014) — Дефіцитне зрошення абрикоса за фенофазами',
    titleEn: 'Pérez-Pastor et al. (2013/2014) — Phenology-based apricot irrigation management',
    citation: 'Agricultural Water Management',
    url: 'https://doi.org/10.1016/j.agwat.2013.09.005',
  },
  {
    id: 'naor_2008',
    titleUk: 'Naor et al. (2008) — Реакція яблуні на водний дефіцит у період росту плодів',
    titleEn: 'Naor et al. (2008) — Apple tree sensitivity to water stress during fruit growth',
    citation: 'Tree Physiology / Irrigation Science',
    url: 'https://doi.org/10.1093/treephys/28.8.1255',
  },
  {
    id: 'sweet_cherry_2020',
    titleUk: 'Blanco et al. (2020) — Водний режим черешні, дозрівання та післязбиральний період',
    titleEn: 'Blanco et al. (2020) — Sweet cherry irrigation, ripening & post-harvest physiology',
    citation: 'Agricultural Water Management, 236, 106156',
    url: 'https://doi.org/10.1016/j.agwat.2020.106156',
  },
];

export const getOrchardScientificNotes = (
  cropId: OrchardCropId | string | undefined,
  lang: 'ua' | 'en'
): Array<{ id: string; title: string; body: string }> => {
  const isEn = lang === 'en';
  const notes: Array<{ id: string; title: string; body: string }> = [];

  if (cropId === 'apple') {
    notes.push({
      id: 'apple_growth',
      title: isEn
        ? 'Apple: sensitivity during fruit growth'
        : 'Яблуня: чутливість у період росту плодів',
      body: isEn
        ? 'Water deficit during fruit set and intensive fruit fill directly reduces final fruit caliber and yield. Maintain steady moisture without deep drawdowns.'
        : 'Дефіцит вологи у фазах зав’язування та інтенсивного наливу плодів напряму зменшує калібр і врожайність яблуні. Уникайте глибокого пересихання кореневої зони.',
    });
  } else if (cropId === 'apricot') {
    notes.push({
      id: 'apricot_critical',
      title: isEn
        ? 'Apricot: Stage III fruit fill & early post-harvest'
        : 'Абрикос: інтенсивний налив і ранній післязбиральний період',
      body: isEn
        ? 'Stage III (intensive fruit fill) and early post-harvest are critical for apricot: post-harvest water stress harms flower bud differentiation and reduces next year’s crop.'
        : 'Для абрикоса критичними є фаза інтенсивного наливу (стадія III) та ранній післязбиральний період (поріг 70% AW), коли закладаються квіткові бруньки під урожай наступного року.',
    });
  } else if (cropId === 'sweet_cherry') {
    notes.push({
      id: 'cherry_cracking',
      title: isEn
        ? 'Sweet cherry: stable pre-harvest moisture & cracking caveat'
        : 'Черешня: стабільна вологість перед збиранням і розтріскування',
      body: isEn
        ? 'Steady soil moisture during Stage III and ripening avoids abrupt turgor swings, but soil moisture monitoring alone does NOT eliminate rain-induced fruit cracking (which is primarily driven by surface water on fruit skin).'
        : 'Стабільна вологість ґрунту перед збиранням запобігає різким перепадам тургору, однак сам по собі контроль вологості ґрунту НЕ усуває розтріскування плодів черешні (яке головно спричинене дощем і вологою на поверхні плоду).',
    });
  }

  notes.push({
    id: 'postharvest_importance',
    title: isEn
      ? 'Importance of post-harvest irrigation'
      : 'Важливість післязбирального поливу',
    body: isEn
      ? 'In perennial orchards, monitoring and irrigation do not stop at harvest. Active leaves continue transpiring, differentiating flower buds, and accumulating carbohydrate reserves for winter hardiness.'
      : 'У багаторічному саду полив і моніторинг не зупиняються після збирання врожаю: листя продовжує транспірацію, диференціацію квіткових бруньок і накопичення поживних речовин для перезимівлі.',
  });

  notes.push({
    id: 'local_vs_orchard_balance',
    title: isEn
      ? 'Local sensor moisture vs whole-orchard water balance'
      : 'Локальна вологість датчика та водний баланс саду',
    body: isEn
      ? 'A drip soil sensor measures a local wetted point (not the whole inter-row profile). Whole-orchard ETc = ET₀ × Kc is in mm/day over full area; local drip norm scales by wetted area fraction fw (D_net = D_local × fw) without multiplying ETc by fw or applying fw twice.'
      : 'Датчик при краплинному зрошенні вимірює вологість у локальній зволоженій точці, а не по всьому міжряддю. Потреба саду ETc = ET₀ × Kc обчислюється на всю площу (мм/доба), а норма подачі масштабується через частку зволоженої площі fw (D_net = D_local × fw) без подвійного застосування fw.',
  });

  return notes;
};
