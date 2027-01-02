/**
 * Scientific Reference Tables & Experimental Configuration aligned with:
 *
 *   Pereira, L.S., Allen, R.G., Paredes, P. et al. 2025.
 *   Crop evapotranspiration — Guidelines for computing crop water requirements.
 *   Second edition, revised 2025. FAO Irrigation and Drainage Paper No. 56 Rev.1.
 *   https://doi.org/10.4060/cd6621en
 *
 * Architectural boundaries:
 * - Does NOT overwrite existing Harvest Smart Irrigation 5-stage vegetable `p` or `rootDepthCm`
 *   defaults in `constants/crops.ts`.
 * - Separates four distinct depletion concepts:
 *     1. `fao2025BaseP` (FAO 56 Rev.1 Table 8.1 / 8.3 reference at ETc ≈ 5 mm/day)
 *     2. `stage.p` (Harvest phase-specific agronomic allowable depletion)
 *     3. `p_base = stage.p × K_soil` (soil-adjusted base depletion, applied ONCE)
 *     4. `p_dynamic = clamp(p_base + 0.04 × (5 − ETc), 0.10, 0.80)` (ETc-adjusted)
 * - Clearly distinguishes Table 6.11 (field-measured GDD) vs Table 6.12 (climate-estimated GDD)
 *   vs crops without reliable GDD data (calendar/manual only — never invented).
 * - Preserves separate orchard phenology (never uses vegetable GDD for orchard dormancy/flowering).
 */

export const FAO_2025_CITATION = {
  shortUk: 'FAO-56 Rev.1 (2025)',
  shortEn: 'FAO-56 Rev.1 (2025)',
  full:
    'Pereira, L.S., Allen, R.G., Paredes, P. et al. 2025. Crop evapotranspiration — Guidelines for computing crop water requirements. Second edition, revised 2025. FAO Irrigation and Drainage Paper No. 56 Rev.1.',
  doi: 'https://doi.org/10.4060/cd6621en',
  year: 2025,
} as const;

export type Fao2025GddSource = 'table_6_11_field' | 'table_6_12_estimated' | 'none';

export type Fao4StageId = 'initial' | 'development' | 'mid_season' | 'late_season';

/**
 * FAO 56 Rev.1 (2025) Table 6.1 & Table 8.1 single-crop reference entry.
 */
export interface Fao2025CropReference {
  id: string;
  /** Linked Harvest built-in cropId in CROPS_DATABASE (null if extended reference crop not yet in built-in selector). */
  linkedCropId: string | null;
  nameUk: string;
  nameEn: string;
  /** Table 6.1 initial crop coefficient Kc_ini */
  kcIni: number;
  /** Table 6.1 mid-season crop coefficient Kc_mid */
  kcMid: number;
  /** Table 6.1 end-of-season crop coefficient Kc_end */
  kcEnd: number;
  /** Table 8.1 reference soil water depletion fraction p at ETc ≈ 5 mm/day */
  baseP: number;
  /** Reference maximum root depth range from Table 8.1 (m) — informational only, NEVER overwrites user Zr */
  maxRootDepthRangeM: [number, number];
  /** Default FAO 4-stage calendar length proportions [ini, dev, mid, late] summing to 1.0 */
  calendarStageShares: [number, number, number, number];
  /** Audit note documenting relation to Harvest phase-specific drip `p` (Section 7 — avoids double correction) */
  dripDepletionNoteUk: string;
  dripDepletionNoteEn: string;
}

/**
 * FAO 56 Rev.1 (2025) Table 6.10 base and upper temperature thresholds (°C) for GDD Eq. 6.23:
 *   Tmean = (Tmax + Tmin) / 2
 *   GDD_daily = max(0, min(Tmean, Tupper) - Tbase)
 */
export interface Fao2025ThermalParams {
  cropKey: string;
  category: 'vegetable' | 'orchard';
  nameUk: string;
  nameEn: string;
  tBaseC: number;
  tUpperC: number;
  /** True only for annual vegetables; orchards NEVER use vegetable GDD for dormancy/bloom transitions */
  eligibleForVegetableGdd: boolean;
}

/**
 * FAO 56 Rev.1 (2025) Table 6.11 (field-measured) & Table 6.12 (climate-estimated)
 * GDD stage INCREMENTS (NOT cumulative totals!).
 * Cumulative thresholds are computed strictly by summing increments sequentially.
 */
export interface Fao2025GddProfile {
  profileId: string;
  /** Linked FAO 2025 crop reference ID */
  referenceId: string;
  /** Linked Harvest built-in cropId (or extended crop key) */
  linkedCropId: string;
  nameUk: string;
  nameEn: string;
  source: Exclude<Fao2025GddSource, 'none'>;
  sourceLabelUk: string;
  sourceLabelEn: string;
  tBaseC: number;
  tUpperC: number;
  /** Stage INCREMENTS in °C·d (sum sequentially to obtain cumulative thresholds) */
  stageIncrementsGdd: {
    initial: number;
    development: number;
    midSeason: number;
    lateSeason: number;
  };
  /**
   * Explicit mapping between FAO 4-stage Kc curve and Harvest's 5 agronomic stages.
   * When `mappingVerifiedForThreshold` is false, GDD serves ONLY as an auxiliary development
   * indicator and smooth Kc driver without automatically altering the pre-irrigation threshold `p`.
   */
  mappingVerifiedForThreshold: boolean;
  /** Maps FAO 4-stage progress (0..1 within each stage) to approximate Harvest 5-stage index (0..4) for display */
  harvestStageGuidance: {
    initial: number;
    developmentEarly: number;
    developmentLate: number;
    midSeason: number;
    lateSeason: number;
  };
  noteUk: string;
  noteEn: string;
}

export interface CumulativeGddThresholds {
  endInitial: number;
  endDevelopment: number;
  endMidSeason: number;
  totalSeason: number;
}

/**
 * Computes sequential cumulative GDD thresholds strictly from stage increments.
 */
export const computeCumulativeGddThresholds = (
  increments: Fao2025GddProfile['stageIncrementsGdd']
): CumulativeGddThresholds => {
  const endInitial = increments.initial;
  const endDevelopment = endInitial + increments.development;
  const endMidSeason = endDevelopment + increments.midSeason;
  const totalSeason = endMidSeason + increments.lateSeason;
  return { endInitial, endDevelopment, endMidSeason, totalSeason };
};

/**
 * FAO 56 Rev.1 (2025) Table 6.1 & Table 8.1 — 20 vegetable reference profiles.
 */
export const FAO_2025_VEGETABLE_REFERENCES: Fao2025CropReference[] = [
  {
    id: 'tomato_processing',
    linkedCropId: 'tomato',
    nameUk: 'Томат переробний',
    nameEn: 'Tomato (processing)',
    kcIni: 0.45,
    kcMid: 1.15,
    kcEnd: 0.7,
    baseP: 0.4,
    maxRootDepthRangeM: [0.7, 1.5],
    calendarStageShares: [0.2, 0.28, 0.32, 0.2],
    dripDepletionNoteUk:
      'Фазові значення p у Harvest (0.30–0.40) вже враховують чутливість томата на краплинному поливі; додаткове зниження p не застосовується.',
    dripDepletionNoteEn:
      'Harvest phase p values (0.30–0.40) already reflect drip-irrigated tomato sensitivity; no extra downward p multiplier is applied.',
  },
  {
    id: 'tomato_fresh',
    linkedCropId: 'tomato',
    nameUk: 'Томат свіжого ринку',
    nameEn: 'Tomato (fresh market)',
    kcIni: 0.45,
    kcMid: 1.15,
    kcEnd: 0.8,
    baseP: 0.4,
    maxRootDepthRangeM: [0.7, 1.5],
    calendarStageShares: [0.2, 0.27, 0.33, 0.2],
    dripDepletionNoteUk:
      'Фазові значення p у Harvest (0.30–0.40) вже адаптовані до частого краплинного зрошення.',
    dripDepletionNoteEn:
      'Harvest phase p values (0.30–0.40) already account for frequent drip irrigation.',
  },
  {
    id: 'tomato_trellised',
    linkedCropId: 'tomato',
    nameUk: 'Томат на шпалері / індетермінантний',
    nameEn: 'Tomato (trellised / staked)',
    kcIni: 0.45,
    kcMid: 1.25,
    kcEnd: 0.85,
    baseP: 0.4,
    maxRootDepthRangeM: [0.7, 1.5],
    calendarStageShares: [0.18, 0.27, 0.35, 0.2],
    dripDepletionNoteUk:
      'Підвищений Kc_mid = 1.25 відображає високу шпалерну крону; фазові p збережено без подвійної корекції.',
    dripDepletionNoteEn:
      'Higher Kc_mid = 1.25 reflects tall trellised canopy; phase p values are preserved without double adjustment.',
  },
  {
    id: 'pepper',
    linkedCropId: 'pepper',
    nameUk: 'Перець солодкий',
    nameEn: 'Sweet pepper',
    kcIni: 0.5,
    kcMid: 1.05,
    kcEnd: 0.9,
    baseP: 0.3,
    maxRootDepthRangeM: [0.5, 1.0],
    calendarStageShares: [0.2, 0.28, 0.35, 0.17],
    dripDepletionNoteUk:
      'Табличне p = 0.30 узгоджується з фазовими порогами Harvest (0.25–0.35) для краплинного перцю.',
    dripDepletionNoteEn:
      'Table 8.1 p = 0.30 aligns closely with Harvest drip pepper stage thresholds (0.25–0.35).',
  },
  {
    id: 'eggplant',
    linkedCropId: 'eggplant',
    nameUk: 'Баклажан',
    nameEn: 'Eggplant',
    kcIni: 0.5,
    kcMid: 1.05,
    kcEnd: 0.9,
    baseP: 0.45,
    maxRootDepthRangeM: [0.7, 1.2],
    calendarStageShares: [0.2, 0.3, 0.33, 0.17],
    dripDepletionNoteUk:
      'У Harvest для фаз цвітіння/плодоношення баклажана вже закладено суворіше p (0.35–0.40) порівняно із середньосезонним FAO 0.45.',
    dripDepletionNoteEn:
      'Harvest already uses tighter phase p (0.35–0.40) for flowering/fruiting eggplant compared to FAO season-average 0.45.',
  },
  {
    id: 'cabbage',
    linkedCropId: 'cabbage',
    nameUk: 'Капуста білоголова',
    nameEn: 'Cabbage',
    kcIni: 0.5,
    kcMid: 1.05,
    kcEnd: 0.95,
    baseP: 0.45,
    maxRootDepthRangeM: [0.5, 0.8],
    calendarStageShares: [0.2, 0.32, 0.33, 0.15],
    dripDepletionNoteUk:
      'Фазові p у Harvest (0.30–0.45) вже відображають підвищену чутливість зав’язування та наливу головки.',
    dripDepletionNoteEn:
      'Harvest phase p (0.30–0.45) already captures head formation sensitivity under drip irrigation.',
  },
  {
    id: 'broccoli',
    linkedCropId: 'broccoli',
    nameUk: 'Броколі',
    nameEn: 'Broccoli',
    kcIni: 0.5,
    kcMid: 1.05,
    kcEnd: 0.95,
    baseP: 0.45,
    maxRootDepthRangeM: [0.4, 0.6],
    calendarStageShares: [0.2, 0.32, 0.33, 0.15],
    dripDepletionNoteUk:
      'У Harvest фазові p (0.30–0.40) вже адаптовані до неглибокої кореневої системи броколі.',
    dripDepletionNoteEn:
      'Harvest stage p values (0.30–0.40) already account for broccoli’s shallow root zone.',
  },
  {
    id: 'cauliflower',
    linkedCropId: null,
    nameUk: 'Цвітна капуста',
    nameEn: 'Cauliflower',
    kcIni: 0.5,
    kcMid: 1.05,
    kcEnd: 0.95,
    baseP: 0.45,
    maxRootDepthRangeM: [0.4, 0.7],
    calendarStageShares: [0.22, 0.33, 0.3, 0.15],
    dripDepletionNoteUk:
      'Довідковий профіль FAO-56 Rev.1 (2025); для використання на станції можна створити власну культуру на базі Броколі/Капусти.',
    dripDepletionNoteEn:
      'FAO-56 Rev.1 (2025) reference profile; can be added as a custom crop based on Broccoli/Cabbage.',
  },
  {
    id: 'cucumber_processing',
    linkedCropId: 'cucumber',
    nameUk: 'Огірок переробний / корнішон',
    nameEn: 'Cucumber (processing / pickling)',
    kcIni: 0.5,
    kcMid: 1.0,
    kcEnd: 0.9,
    baseP: 0.5,
    maxRootDepthRangeM: [0.7, 1.2],
    calendarStageShares: [0.18, 0.27, 0.38, 0.17],
    dripDepletionNoteUk:
      'Фазові значення p у Harvest (0.30–0.40) вже значно обережніші за середньосезонне FAO 0.50 для частого краплинного зрошення.',
    dripDepletionNoteEn:
      'Harvest stage p values (0.30–0.40) are already stricter than FAO season-average 0.50 for frequent drip.',
  },
  {
    id: 'cucumber_fresh',
    linkedCropId: 'cucumber',
    nameUk: 'Огірок свіжого ринку',
    nameEn: 'Cucumber (fresh market)',
    kcIni: 0.5,
    kcMid: 1.0,
    kcEnd: 0.75,
    baseP: 0.5,
    maxRootDepthRangeM: [0.7, 1.2],
    calendarStageShares: [0.18, 0.27, 0.38, 0.17],
    dripDepletionNoteUk:
      'Фазові значення p у Harvest (0.30–0.40) збережено без додаткового заниження.',
    dripDepletionNoteEn:
      'Harvest stage p values (0.30–0.40) are preserved with no extra downward factor.',
  },
  {
    id: 'zucchini',
    linkedCropId: 'zucchini',
    nameUk: 'Кабачок',
    nameEn: 'Zucchini / Courgette',
    kcIni: 0.5,
    kcMid: 0.95,
    kcEnd: 0.75,
    baseP: 0.5,
    maxRootDepthRangeM: [0.6, 1.0],
    calendarStageShares: [0.2, 0.3, 0.33, 0.17],
    dripDepletionNoteUk:
      'У Harvest для кабачка вже використовуються фазові p (0.35–0.45), що враховують інтенсивний краплинний полив.',
    dripDepletionNoteEn:
      'Harvest already uses phase p (0.35–0.45) suited to intensive drip irrigation.',
  },
  {
    id: 'onion_dry',
    linkedCropId: 'onion',
    nameUk: 'Цибуля ріпчаста (суха)',
    nameEn: 'Onion (dry bulb)',
    kcIni: 0.5,
    kcMid: 1.05,
    kcEnd: 0.8,
    baseP: 0.3,
    maxRootDepthRangeM: [0.3, 0.6],
    calendarStageShares: [0.15, 0.25, 0.38, 0.22],
    dripDepletionNoteUk:
      'Низьке p = 0.30 відповідає поверхневій кореневій системі цибулі та узгоджується з Harvest (0.25–0.35).',
    dripDepletionNoteEn:
      'Low p = 0.30 reflects shallow onion roots and aligns with Harvest (0.25–0.35).',
  },
  {
    id: 'leek',
    linkedCropId: null,
    nameUk: 'Цибуля-порей',
    nameEn: 'Leek',
    kcIni: 0.5,
    kcMid: 1.05,
    kcEnd: 1.0,
    baseP: 0.3,
    maxRootDepthRangeM: [0.3, 0.6],
    calendarStageShares: [0.15, 0.3, 0.4, 0.15],
    dripDepletionNoteUk:
      'Довідковий профіль FAO-56 Rev.1 (2025) без надійної GDD-таблиці (календарний/ручний режим).',
    dripDepletionNoteEn:
      'FAO-56 Rev.1 (2025) reference profile without reliable GDD data (calendar/manual only).',
  },
  {
    id: 'garlic',
    linkedCropId: null,
    nameUk: 'Часник',
    nameEn: 'Garlic',
    kcIni: 0.5,
    kcMid: 1.05,
    kcEnd: 0.7,
    baseP: 0.3,
    maxRootDepthRangeM: [0.3, 0.5],
    calendarStageShares: [0.15, 0.28, 0.37, 0.2],
    dripDepletionNoteUk:
      'Довідковий профіль FAO-56 Rev.1 (2025) без надійної GDD-таблиці (календарний/ручний режим).',
    dripDepletionNoteEn:
      'FAO-56 Rev.1 (2025) reference profile without reliable GDD data (calendar/manual only).',
  },
  {
    id: 'carrot',
    linkedCropId: 'carrot',
    nameUk: 'Морква',
    nameEn: 'Carrot',
    kcIni: 0.5,
    kcMid: 1.05,
    kcEnd: 0.95,
    baseP: 0.35,
    maxRootDepthRangeM: [0.5, 1.0],
    calendarStageShares: [0.2, 0.3, 0.33, 0.17],
    dripDepletionNoteUk:
      'Табличне p = 0.35 повністю узгоджується з фазовими порогами Harvest (0.30–0.40).',
    dripDepletionNoteEn:
      'Table 8.1 p = 0.35 matches Harvest phase thresholds (0.30–0.40).',
  },
  {
    id: 'watermelon',
    linkedCropId: 'watermelon',
    nameUk: 'Кавун',
    nameEn: 'Watermelon',
    kcIni: 0.4,
    kcMid: 1.0,
    kcEnd: 0.75,
    baseP: 0.4,
    maxRootDepthRangeM: [0.8, 1.5],
    calendarStageShares: [0.2, 0.28, 0.32, 0.2],
    dripDepletionNoteUk:
      'Немає підтвердженої таблиці GDD у FAO 56 Rev.1 — використовується календарний/ручний режим фаз.',
    dripDepletionNoteEn:
      'No verified GDD stage table in FAO 56 Rev.1 — remains calendar/manual mode.',
  },
  {
    id: 'melon',
    linkedCropId: null,
    nameUk: 'Диня',
    nameEn: 'Melon / Cantaloupe',
    kcIni: 0.4,
    kcMid: 1.05,
    kcEnd: 0.75,
    baseP: 0.4,
    maxRootDepthRangeM: [0.8, 1.5],
    calendarStageShares: [0.2, 0.28, 0.32, 0.2],
    dripDepletionNoteUk:
      'Довідковий профіль FAO-56 Rev.1 (2025) без таблиці GDD (календарний/ручний режим).',
    dripDepletionNoteEn:
      'FAO-56 Rev.1 (2025) reference profile without GDD table (calendar/manual only).',
  },
  {
    id: 'celery_stalk',
    linkedCropId: 'celery',
    nameUk: 'Селера черешкова',
    nameEn: 'Celery (stalk)',
    kcIni: 0.5,
    kcMid: 1.05,
    kcEnd: 1.0,
    baseP: 0.2,
    maxRootDepthRangeM: [0.3, 0.5],
    calendarStageShares: [0.2, 0.3, 0.38, 0.12],
    dripDepletionNoteUk:
      'Чутлива вологолюбна культура (p = 0.20); у Harvest збережено фазові значення без додаткового заниження.',
    dripDepletionNoteEn:
      'Moisture-sensitive crop (p = 0.20); Harvest phase values preserved without further reduction.',
  },
  {
    id: 'celery_root',
    linkedCropId: 'celery',
    nameUk: 'Селера коренева',
    nameEn: 'Celeriac (root celery)',
    kcIni: 0.5,
    kcMid: 1.05,
    kcEnd: 0.95,
    baseP: 0.25,
    maxRootDepthRangeM: [0.3, 0.5],
    calendarStageShares: [0.2, 0.3, 0.35, 0.15],
    dripDepletionNoteUk:
      'Коренева селера (p = 0.25) не має табличних GDD-порогів — календарний/ручний режим.',
    dripDepletionNoteEn:
      'Root celery (p = 0.25) has no tabular GDD thresholds — calendar/manual mode.',
  },
  {
    id: 'strawberry',
    linkedCropId: null,
    nameUk: 'Суниця садова',
    nameEn: 'Strawberry',
    kcIni: 0.4,
    kcMid: 0.85,
    kcEnd: 0.75,
    baseP: 0.2,
    maxRootDepthRangeM: [0.2, 0.3],
    calendarStageShares: [0.2, 0.25, 0.4, 0.15],
    dripDepletionNoteUk:
      'Довідковий профіль FAO-56 Rev.1 (2025) з дуже неглибоким корінням і p = 0.20.',
    dripDepletionNoteEn:
      'FAO-56 Rev.1 (2025) reference profile with very shallow roots and p = 0.20.',
  },
];

/**
 * FAO 56 Rev.1 (2025) Table 6.10 — Base (Tbase) and Upper (Tupper) temperature thresholds (°C).
 * Includes 15 vegetable crops + 3 deciduous orchard species (orchard entries are informational only).
 */
export const FAO_2025_THERMAL_PARAMS: Fao2025ThermalParams[] = [
  // 15 Vegetable crops (Table 6.10)
  { cropKey: 'tomato', category: 'vegetable', nameUk: 'Томат', nameEn: 'Tomato', tBaseC: 7, tUpperC: 28, eligibleForVegetableGdd: true },
  { cropKey: 'pepper', category: 'vegetable', nameUk: 'Перець солодкий', nameEn: 'Sweet pepper', tBaseC: 10, tUpperC: 32, eligibleForVegetableGdd: true },
  { cropKey: 'eggplant', category: 'vegetable', nameUk: 'Баклажан', nameEn: 'Eggplant', tBaseC: 10, tUpperC: 32, eligibleForVegetableGdd: true },
  { cropKey: 'cabbage', category: 'vegetable', nameUk: 'Капуста білоголова', nameEn: 'Cabbage', tBaseC: 4, tUpperC: 25, eligibleForVegetableGdd: true },
  { cropKey: 'broccoli', category: 'vegetable', nameUk: 'Броколі', nameEn: 'Broccoli', tBaseC: 4, tUpperC: 25, eligibleForVegetableGdd: true },
  { cropKey: 'cauliflower', category: 'vegetable', nameUk: 'Цвітна капуста', nameEn: 'Cauliflower', tBaseC: 4, tUpperC: 25, eligibleForVegetableGdd: true },
  { cropKey: 'cucumber', category: 'vegetable', nameUk: 'Огірок', nameEn: 'Cucumber', tBaseC: 10, tUpperC: 32, eligibleForVegetableGdd: true },
  { cropKey: 'zucchini', category: 'vegetable', nameUk: 'Кабачок', nameEn: 'Zucchini', tBaseC: 10, tUpperC: 32, eligibleForVegetableGdd: true },
  { cropKey: 'onion', category: 'vegetable', nameUk: 'Цибуля ріпчаста', nameEn: 'Onion', tBaseC: 5, tUpperC: 30, eligibleForVegetableGdd: true },
  { cropKey: 'leek', category: 'vegetable', nameUk: 'Цибуля-порей', nameEn: 'Leek', tBaseC: 5, tUpperC: 30, eligibleForVegetableGdd: false },
  { cropKey: 'garlic', category: 'vegetable', nameUk: 'Часник', nameEn: 'Garlic', tBaseC: 4, tUpperC: 28, eligibleForVegetableGdd: false },
  { cropKey: 'carrot', category: 'vegetable', nameUk: 'Морква', nameEn: 'Carrot', tBaseC: 4, tUpperC: 25, eligibleForVegetableGdd: true },
  { cropKey: 'watermelon', category: 'vegetable', nameUk: 'Кавун', nameEn: 'Watermelon', tBaseC: 10, tUpperC: 35, eligibleForVegetableGdd: false },
  { cropKey: 'melon', category: 'vegetable', nameUk: 'Диня', nameEn: 'Melon', tBaseC: 10, tUpperC: 35, eligibleForVegetableGdd: false },
  { cropKey: 'celery', category: 'vegetable', nameUk: 'Селера', nameEn: 'Celery', tBaseC: 4, tUpperC: 25, eligibleForVegetableGdd: false },

  // 3 Perennial Orchard species (Table 6.10 — scientific reference ONLY; never drives dormancy/bloom)
  { cropKey: 'apple', category: 'orchard', nameUk: 'Яблуня', nameEn: 'Apple', tBaseC: 4, tUpperC: 35, eligibleForVegetableGdd: false },
  { cropKey: 'apricot', category: 'orchard', nameUk: 'Абрикос', nameEn: 'Apricot', tBaseC: 7, tUpperC: 25, eligibleForVegetableGdd: false },
  { cropKey: 'sweet_cherry', category: 'orchard', nameUk: 'Черешня', nameEn: 'Sweet cherry', tBaseC: 4.5, tUpperC: 30, eligibleForVegetableGdd: false },
];

/**
 * FAO 56 Rev.1 (2025) Table 6.11 (field-measured) & Table 6.12 (climate-estimated)
 * GDD stage INCREMENTS (°C·d).
 *
 * IMPORTANT:
 * - Table 6.11 profiles are derived from field-measured observations.
 * - Table 6.12 profiles are climate-estimated approximations and clearly marked as such.
 * - Crops without reliable GDD data (watermelon, melon, celery, leek, garlic, strawberry, custom)
 *   are intentionally omitted and remain in calendar/manual mode.
 */
export const FAO_2025_GDD_PROFILES: Fao2025GddProfile[] = [
  // ===== TABLE 6.11 — FIELD-MEASURED GDD INCREMENTS (7 profiles) =====
  {
    profileId: 'tomato_processing',
    referenceId: 'tomato_processing',
    linkedCropId: 'tomato',
    nameUk: 'Томат переробний (Табл. 6.11 · польові дані)',
    nameEn: 'Processing tomato (Table 6.11 · field-measured)',
    source: 'table_6_11_field',
    sourceLabelUk: 'Табл. 6.11 FAO-56 (польові вимірювання)',
    sourceLabelEn: 'FAO-56 Table 6.11 (field-measured)',
    tBaseC: 7,
    tUpperC: 28,
    stageIncrementsGdd: { initial: 240, development: 480, midSeason: 680, lateSeason: 360 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Польові прирости GDD (Табл. 6.11): Initial 240 → Dev +480 → Mid +680 → Late +360 (разом 1760 °C·д).',
    noteEn: 'Field-measured GDD increments (Table 6.11): Initial 240 → Dev +480 → Mid +680 → Late +360 (total 1760 °C·d).',
  },
  {
    profileId: 'tomato_fresh',
    referenceId: 'tomato_fresh',
    linkedCropId: 'tomato',
    nameUk: 'Томат свіжого ринку (Табл. 6.11 · польові дані)',
    nameEn: 'Fresh market tomato (Table 6.11 · field-measured)',
    source: 'table_6_11_field',
    sourceLabelUk: 'Табл. 6.11 FAO-56 (польові вимірювання)',
    sourceLabelEn: 'FAO-56 Table 6.11 (field-measured)',
    tBaseC: 7,
    tUpperC: 28,
    stageIncrementsGdd: { initial: 220, development: 440, midSeason: 640, lateSeason: 320 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Польові прирости GDD (Табл. 6.11): Initial 220 → Dev +440 → Mid +640 → Late +320 (разом 1620 °C·д).',
    noteEn: 'Field-measured GDD increments (Table 6.11): Initial 220 → Dev +440 → Mid +640 → Late +320 (total 1620 °C·d).',
  },
  {
    profileId: 'pepper',
    referenceId: 'pepper',
    linkedCropId: 'pepper',
    nameUk: 'Перець солодкий (Табл. 6.11 · польові дані)',
    nameEn: 'Sweet pepper (Table 6.11 · field-measured)',
    source: 'table_6_11_field',
    sourceLabelUk: 'Табл. 6.11 FAO-56 (польові вимірювання)',
    sourceLabelEn: 'FAO-56 Table 6.11 (field-measured)',
    tBaseC: 10,
    tUpperC: 32,
    stageIncrementsGdd: { initial: 230, development: 390, midSeason: 630, lateSeason: 260 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Польові прирости GDD (Табл. 6.11): Initial 230 → Dev +390 → Mid +630 → Late +260 (разом 1510 °C·д).',
    noteEn: 'Field-measured GDD increments (Table 6.11): Initial 230 → Dev +390 → Mid +630 → Late +260 (total 1510 °C·d).',
  },
  {
    profileId: 'broccoli_early',
    referenceId: 'broccoli',
    linkedCropId: 'broccoli',
    nameUk: 'Броколі ранній цикл (Табл. 6.11 · польові дані)',
    nameEn: 'Broccoli — early cycle (Table 6.11 · field-measured)',
    source: 'table_6_11_field',
    sourceLabelUk: 'Табл. 6.11 FAO-56 (польові вимірювання)',
    sourceLabelEn: 'FAO-56 Table 6.11 (field-measured)',
    tBaseC: 4,
    tUpperC: 25,
    stageIncrementsGdd: { initial: 250, development: 430, midSeason: 380, lateSeason: 160 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Польові прирости GDD (Табл. 6.11): Initial 250 → Dev +430 → Mid +380 → Late +160 (разом 1220 °C·д).',
    noteEn: 'Field-measured GDD increments (Table 6.11): Initial 250 → Dev +430 → Mid +380 → Late +160 (total 1220 °C·d).',
  },
  {
    profileId: 'broccoli_late',
    referenceId: 'broccoli',
    linkedCropId: 'broccoli',
    nameUk: 'Броколі пізній цикл (Табл. 6.11 · польові дані)',
    nameEn: 'Broccoli — late cycle (Table 6.11 · field-measured)',
    source: 'table_6_11_field',
    sourceLabelUk: 'Табл. 6.11 FAO-56 (польові вимірювання)',
    sourceLabelEn: 'FAO-56 Table 6.11 (field-measured)',
    tBaseC: 4,
    tUpperC: 25,
    stageIncrementsGdd: { initial: 320, development: 520, midSeason: 490, lateSeason: 210 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Польові прирости GDD (Табл. 6.11): Initial 320 → Dev +520 → Mid +490 → Late +210 (разом 1540 °C·д).',
    noteEn: 'Field-measured GDD increments (Table 6.11): Initial 320 → Dev +520 → Mid +490 → Late +210 (total 1540 °C·d).',
  },
  {
    profileId: 'carrot',
    referenceId: 'carrot',
    linkedCropId: 'carrot',
    nameUk: 'Морква (Табл. 6.11 · польові дані)',
    nameEn: 'Carrot (Table 6.11 · field-measured)',
    source: 'table_6_11_field',
    sourceLabelUk: 'Табл. 6.11 FAO-56 (польові вимірювання)',
    sourceLabelEn: 'FAO-56 Table 6.11 (field-measured)',
    tBaseC: 4,
    tUpperC: 25,
    stageIncrementsGdd: { initial: 280, development: 470, midSeason: 680, lateSeason: 310 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Польові прирости GDD (Табл. 6.11): Initial 280 → Dev +470 → Mid +680 → Late +310 (разом 1740 °C·д).',
    noteEn: 'Field-measured GDD increments (Table 6.11): Initial 280 → Dev +470 → Mid +680 → Late +310 (total 1740 °C·d).',
  },
  {
    profileId: 'onion_dry',
    referenceId: 'onion_dry',
    linkedCropId: 'onion',
    nameUk: 'Цибуля ріпчаста суха (Табл. 6.11 · польові дані)',
    nameEn: 'Dry bulb onion (Table 6.11 · field-measured)',
    source: 'table_6_11_field',
    sourceLabelUk: 'Табл. 6.11 FAO-56 (польові вимірювання)',
    sourceLabelEn: 'FAO-56 Table 6.11 (field-measured)',
    tBaseC: 5,
    tUpperC: 30,
    stageIncrementsGdd: { initial: 210, development: 410, midSeason: 720, lateSeason: 390 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Польові прирости GDD (Табл. 6.11): Initial 210 → Dev +410 → Mid +720 → Late +390 (разом 1730 °C·д).',
    noteEn: 'Field-measured GDD increments (Table 6.11): Initial 210 → Dev +410 → Mid +720 → Late +390 (total 1730 °C·d).',
  },

  // ===== TABLE 6.12 — CLIMATE-ESTIMATED GDD INCREMENTS (8 profiles) =====
  {
    profileId: 'cabbage',
    referenceId: 'cabbage',
    linkedCropId: 'cabbage',
    nameUk: 'Капуста білоголова (Табл. 6.12 · клімат. оцінка)',
    nameEn: 'Cabbage (Table 6.12 · climate-estimated)',
    source: 'table_6_12_estimated',
    sourceLabelUk: 'Табл. 6.12 FAO-56 (кліматична оцінка)',
    sourceLabelEn: 'FAO-56 Table 6.12 (climate-estimated)',
    tBaseC: 4,
    tUpperC: 25,
    stageIncrementsGdd: { initial: 320, development: 620, midSeason: 680, lateSeason: 240 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Кліматична оцінка GDD (Табл. 6.12): нижча точність, ніж польові вимірювання Табл. 6.11; рекомендовано ручне підтвердження фаз.',
    noteEn: 'Climate-estimated GDD (Table 6.12): lower certainty than Table 6.11 field data; manual phase confirmation recommended.',
  },
  {
    profileId: 'cucumber_short',
    referenceId: 'cucumber_fresh',
    linkedCropId: 'cucumber',
    nameUk: 'Огірок короткий цикл (Табл. 6.12 · клімат. оцінка)',
    nameEn: 'Cucumber — short cycle (Table 6.12 · climate-estimated)',
    source: 'table_6_12_estimated',
    sourceLabelUk: 'Табл. 6.12 FAO-56 (кліматична оцінка)',
    sourceLabelEn: 'FAO-56 Table 6.12 (climate-estimated)',
    tBaseC: 10,
    tUpperC: 32,
    stageIncrementsGdd: { initial: 180, development: 290, midSeason: 420, lateSeason: 170 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Кліматична оцінка GDD (Табл. 6.12) для короткого циклу огірка (~1060 °C·д).',
    noteEn: 'Climate-estimated GDD (Table 6.12) for short-cycle cucumber (~1060 °C·d).',
  },
  {
    profileId: 'cucumber_long',
    referenceId: 'cucumber_processing',
    linkedCropId: 'cucumber',
    nameUk: 'Огірок подовжений цикл (Табл. 6.12 · клімат. оцінка)',
    nameEn: 'Cucumber — long cycle (Table 6.12 · climate-estimated)',
    source: 'table_6_12_estimated',
    sourceLabelUk: 'Табл. 6.12 FAO-56 (кліматична оцінка)',
    sourceLabelEn: 'FAO-56 Table 6.12 (climate-estimated)',
    tBaseC: 10,
    tUpperC: 32,
    stageIncrementsGdd: { initial: 220, development: 360, midSeason: 560, lateSeason: 220 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Кліматична оцінка GDD (Табл. 6.12) для подовженого циклу огірка (~1360 °C·д).',
    noteEn: 'Climate-estimated GDD (Table 6.12) for long-cycle cucumber (~1360 °C·d).',
  },
  {
    profileId: 'eggplant_short',
    referenceId: 'eggplant',
    linkedCropId: 'eggplant',
    nameUk: 'Баклажан короткий цикл (Табл. 6.12 · клімат. оцінка)',
    nameEn: 'Eggplant — short cycle (Table 6.12 · climate-estimated)',
    source: 'table_6_12_estimated',
    sourceLabelUk: 'Табл. 6.12 FAO-56 (кліматична оцінка)',
    sourceLabelEn: 'FAO-56 Table 6.12 (climate-estimated)',
    tBaseC: 10,
    tUpperC: 32,
    stageIncrementsGdd: { initial: 250, development: 390, midSeason: 460, lateSeason: 210 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Кліматична оцінка GDD (Табл. 6.12) для короткого циклу баклажана (~1310 °C·д).',
    noteEn: 'Climate-estimated GDD (Table 6.12) for short-cycle eggplant (~1310 °C·d).',
  },
  {
    profileId: 'eggplant_long',
    referenceId: 'eggplant',
    linkedCropId: 'eggplant',
    nameUk: 'Баклажан подовжений цикл (Табл. 6.12 · клімат. оцінка)',
    nameEn: 'Eggplant — long cycle (Table 6.12 · climate-estimated)',
    source: 'table_6_12_estimated',
    sourceLabelUk: 'Табл. 6.12 FAO-56 (кліматична оцінка)',
    sourceLabelEn: 'FAO-56 Table 6.12 (climate-estimated)',
    tBaseC: 10,
    tUpperC: 32,
    stageIncrementsGdd: { initial: 290, development: 470, midSeason: 590, lateSeason: 260 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Кліматична оцінка GDD (Табл. 6.12) для подовженого циклу баклажана (~1610 °C·д).',
    noteEn: 'Climate-estimated GDD (Table 6.12) for long-cycle eggplant (~1610 °C·d).',
  },
  {
    profileId: 'zucchini_short',
    referenceId: 'zucchini',
    linkedCropId: 'zucchini',
    nameUk: 'Кабачок короткий цикл (Табл. 6.12 · клімат. оцінка)',
    nameEn: 'Zucchini — short cycle (Table 6.12 · climate-estimated)',
    source: 'table_6_12_estimated',
    sourceLabelUk: 'Табл. 6.12 FAO-56 (кліматична оцінка)',
    sourceLabelEn: 'FAO-56 Table 6.12 (climate-estimated)',
    tBaseC: 10,
    tUpperC: 32,
    stageIncrementsGdd: { initial: 180, development: 270, midSeason: 310, lateSeason: 150 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Кліматична оцінка GDD (Табл. 6.12) для раннього кабачка (~910 °C·д).',
    noteEn: 'Climate-estimated GDD (Table 6.12) for short-cycle zucchini (~910 °C·d).',
  },
  {
    profileId: 'zucchini_long',
    referenceId: 'zucchini',
    linkedCropId: 'zucchini',
    nameUk: 'Кабачок подовжений цикл (Табл. 6.12 · клімат. оцінка)',
    nameEn: 'Zucchini — long cycle (Table 6.12 · climate-estimated)',
    source: 'table_6_12_estimated',
    sourceLabelUk: 'Табл. 6.12 FAO-56 (кліматична оцінка)',
    sourceLabelEn: 'FAO-56 Table 6.12 (climate-estimated)',
    tBaseC: 10,
    tUpperC: 32,
    stageIncrementsGdd: { initial: 210, development: 340, midSeason: 430, lateSeason: 190 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Кліматична оцінка GDD (Табл. 6.12) для подовженого збирання кабачка (~1170 °C·д).',
    noteEn: 'Climate-estimated GDD (Table 6.12) for long-cycle zucchini (~1170 °C·d).',
  },
  {
    profileId: 'cauliflower',
    referenceId: 'cauliflower',
    linkedCropId: 'cauliflower',
    nameUk: 'Цвітна капуста (Табл. 6.12 · клімат. оцінка)',
    nameEn: 'Cauliflower (Table 6.12 · climate-estimated)',
    source: 'table_6_12_estimated',
    sourceLabelUk: 'Табл. 6.12 FAO-56 (кліматична оцінка)',
    sourceLabelEn: 'FAO-56 Table 6.12 (climate-estimated)',
    tBaseC: 4,
    tUpperC: 25,
    stageIncrementsGdd: { initial: 310, development: 560, midSeason: 470, lateSeason: 210 },
    mappingVerifiedForThreshold: false,
    harvestStageGuidance: { initial: 0, developmentEarly: 1, developmentLate: 2, midSeason: 3, lateSeason: 4 },
    noteUk: 'Кліматична оцінка GDD (Табл. 6.12) для цвітної капусти (~1550 °C·д).',
    noteEn: 'Climate-estimated GDD (Table 6.12) for cauliflower (~1550 °C·d).',
  },
];

export const getFao2025ReferencesForCrop = (cropId?: string | null): Fao2025CropReference[] => {
  if (!cropId) return [];
  return FAO_2025_VEGETABLE_REFERENCES.filter((r) => r.linkedCropId === cropId);
};

export const getFao2025ReferenceById = (refId?: string | null): Fao2025CropReference | null => {
  if (!refId) return null;
  return FAO_2025_VEGETABLE_REFERENCES.find((r) => r.id === refId) || null;
};

export const getDefaultFao2025ReferenceForCrop = (cropId?: string | null): Fao2025CropReference | null => {
  if (!cropId) return null;
  const matches = getFao2025ReferencesForCrop(cropId);
  if (matches.length === 0) return null;
  // Prefer fresh-market variants as general default where multiple exist
  const fresh = matches.find((m) => m.id.endsWith('_fresh'));
  return fresh || matches[0];
};

export const getFao2025GddProfilesForCrop = (cropId?: string | null): Fao2025GddProfile[] => {
  if (!cropId) return [];
  return FAO_2025_GDD_PROFILES.filter((p) => p.linkedCropId === cropId);
};

export const getFao2025GddProfileById = (profileId?: string | null): Fao2025GddProfile | null => {
  if (!profileId) return null;
  return FAO_2025_GDD_PROFILES.find((p) => p.profileId === profileId) || null;
};

export const resolveFao2025GddProfile = (
  cropId?: string | null,
  preferredProfileId?: string | null
): Fao2025GddProfile | null => {
  if (preferredProfileId) {
    const direct = getFao2025GddProfileById(preferredProfileId);
    if (direct && (!cropId || direct.linkedCropId === cropId)) {
      return direct;
    }
  }
  const byCrop = getFao2025GddProfilesForCrop(cropId);
  if (byCrop.length === 0) return null;
  return byCrop.find((p) => p.profileId.endsWith('_fresh')) || byCrop[0];
};

export const getFao2025ThermalParams = (cropKey?: string | null): Fao2025ThermalParams | null => {
  if (!cropKey) return null;
  return FAO_2025_THERMAL_PARAMS.find((p) => p.cropKey === cropKey) || null;
};
