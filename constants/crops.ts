import { CropDefinition, CropStage } from '../types';

/**
 * Агрономічний довідник овочевих культур та фаз розвитку (методика FAO-56).
 * Для кожної фази визначено:
 * - p: допустиме виснаження доступної вологи до початку стресу
 * - kc: коефіцієнт культури Kc (для розрахунку ETc = ET0 × Kc)
 * - rootDepthCm: глибина активної кореневої системи Zr (см)
 */
export const CROPS_DATABASE: CropDefinition[] = [
  {
    id: 'tomato',
    name: 'Томати',
    baseP: 0.4,
    defaultVegetationDays: 110,
    defaultNurseryDays: 45,
    stageFractions: [0.15, 0.36, 0.54, 0.84, 1.0],
    stages: [
      { id: 'establishment', name: 'Приживлення розсади', p: 0.25, kc: 0.6, rootDepthCm: 15 },
      { id: 'vegetative', name: 'Вегетативний розвиток', p: 0.4, kc: 0.85, rootDepthCm: 25 },
      { id: 'flowering', name: 'Цвітіння', p: 0.3, kc: 1.0, rootDepthCm: 35 },
      { id: 'fruit_set', name: 'Формування плодів', p: 0.3, kc: 1.15, rootDepthCm: 40 },
      { id: 'ripening', name: 'Дозрівання', p: 0.4, kc: 0.8, rootDepthCm: 40 },
    ],
  },
  {
    id: 'pepper',
    name: 'Перець',
    baseP: 0.3,
    defaultVegetationDays: 120,
    defaultNurseryDays: 55,
    stageFractions: [0.15, 0.38, 0.56, 0.85, 1.0],
    stages: [
      { id: 'establishment', name: 'Приживлення розсади', p: 0.2, kc: 0.6, rootDepthCm: 15 },
      { id: 'vegetative', name: 'Вегетативний розвиток', p: 0.3, kc: 0.8, rootDepthCm: 25 },
      { id: 'flowering', name: 'Цвітіння', p: 0.25, kc: 0.95, rootDepthCm: 30 },
      { id: 'fruit_set', name: 'Формування плодів', p: 0.25, kc: 1.05, rootDepthCm: 35 },
      { id: 'ripening', name: 'Дозрівання', p: 0.35, kc: 0.9, rootDepthCm: 35 },
    ],
  },
  {
    id: 'eggplant',
    name: 'Баклажан',
    baseP: 0.45,
    defaultVegetationDays: 115,
    defaultNurseryDays: 50,
    stageFractions: [0.15, 0.37, 0.55, 0.84, 1.0],
    stages: [
      { id: 'establishment', name: 'Приживлення розсади', p: 0.25, kc: 0.6, rootDepthCm: 15 },
      { id: 'vegetative', name: 'Вегетативний розвиток', p: 0.4, kc: 0.85, rootDepthCm: 25 },
      { id: 'flowering', name: 'Цвітіння', p: 0.35, kc: 1.0, rootDepthCm: 35 },
      { id: 'fruit_set', name: 'Формування плодів', p: 0.35, kc: 1.05, rootDepthCm: 40 },
      { id: 'ripening', name: 'Дозрівання', p: 0.45, kc: 0.9, rootDepthCm: 40 },
    ],
  },
  {
    id: 'cabbage',
    name: 'Капуста',
    baseP: 0.45,
    defaultVegetationDays: 100,
    defaultNurseryDays: 35,
    stageFractions: [0.16, 0.4, 0.62, 0.86, 1.0],
    stages: [
      { id: 'establishment', name: 'Приживлення розсади', p: 0.25, kc: 0.65, rootDepthCm: 15 },
      { id: 'rosette', name: 'Формування розетки', p: 0.4, kc: 0.85, rootDepthCm: 25 },
      { id: 'head_start', name: "Зав'язування головки", p: 0.35, kc: 1.0, rootDepthCm: 35 },
      { id: 'head_fill', name: 'Налив головки', p: 0.35, kc: 1.05, rootDepthCm: 40 },
      { id: 'maturity', name: 'Технічна стиглість', p: 0.45, kc: 0.95, rootDepthCm: 40 },
    ],
  },
  {
    id: 'broccoli',
    name: 'Броколі',
    baseP: 0.45,
    defaultVegetationDays: 75,
    defaultNurseryDays: 35,
    stageFractions: [0.18, 0.42, 0.64, 0.86, 1.0],
    stages: [
      { id: 'establishment', name: 'Приживлення розсади', p: 0.25, kc: 0.65, rootDepthCm: 15 },
      { id: 'vegetative', name: 'Вегетативний розвиток', p: 0.4, kc: 0.85, rootDepthCm: 25 },
      { id: 'head_init', name: 'Закладання суцвіття', p: 0.35, kc: 1.0, rootDepthCm: 30 },
      { id: 'head_fill', name: 'Формування головки', p: 0.35, kc: 1.05, rootDepthCm: 35 },
      { id: 'harvest', name: 'Збір урожаю', p: 0.45, kc: 0.95, rootDepthCm: 35 },
    ],
  },
  {
    id: 'cucumber',
    name: 'Огірок',
    baseP: 0.5,
    defaultVegetationDays: 70,
    defaultNurseryDays: 25,
    stageFractions: [0.14, 0.34, 0.5, 0.84, 1.0],
    stages: [
      { id: 'establishment', name: 'Сходи / приживлення', p: 0.25, kc: 0.6, rootDepthCm: 15 },
      { id: 'vegetative', name: 'Ріст батогів', p: 0.4, kc: 0.85, rootDepthCm: 20 },
      { id: 'flowering', name: 'Цвітіння', p: 0.3, kc: 0.95, rootDepthCm: 25 },
      { id: 'fruiting', name: 'Плодоношення', p: 0.3, kc: 1.05, rootDepthCm: 30 },
      { id: 'late', name: 'Пізній збір', p: 0.45, kc: 0.8, rootDepthCm: 30 },
    ],
  },
  {
    id: 'zucchini',
    name: 'Кабачок',
    baseP: 0.5,
    defaultVegetationDays: 60,
    defaultNurseryDays: 25,
    stageFractions: [0.15, 0.35, 0.52, 0.85, 1.0],
    stages: [
      { id: 'establishment', name: 'Сходи / приживлення', p: 0.3, kc: 0.55, rootDepthCm: 15 },
      { id: 'vegetative', name: 'Вегетативний розвиток', p: 0.45, kc: 0.8, rootDepthCm: 25 },
      { id: 'flowering', name: 'Цвітіння', p: 0.35, kc: 0.95, rootDepthCm: 35 },
      { id: 'fruiting', name: 'Плодоношення', p: 0.35, kc: 1.0, rootDepthCm: 40 },
      { id: 'late', name: 'Завершення збору', p: 0.5, kc: 0.75, rootDepthCm: 40 },
    ],
  },
  {
    id: 'onion',
    name: 'Цибуля',
    baseP: 0.3,
    defaultVegetationDays: 115,
    defaultNurseryDays: 45,
    stageFractions: [0.14, 0.42, 0.64, 0.86, 1.0],
    stages: [
      { id: 'establishment', name: 'Сходи / вкорінення', p: 0.2, kc: 0.65, rootDepthCm: 15 },
      { id: 'leaf_growth', name: 'Ріст пера', p: 0.3, kc: 0.9, rootDepthCm: 20 },
      { id: 'bulb_init', name: 'Формування цибулини', p: 0.25, kc: 1.05, rootDepthCm: 25 },
      { id: 'bulb_fill', name: 'Налив цибулини', p: 0.3, kc: 1.0, rootDepthCm: 25 },
      { id: 'ripening', name: 'Дозрівання / підсушування', p: 0.45, kc: 0.75, rootDepthCm: 25 },
    ],
  },
  {
    id: 'carrot',
    name: 'Морква',
    baseP: 0.35,
    defaultVegetationDays: 105,
    defaultNurseryDays: 30,
    stageFractions: [0.16, 0.4, 0.64, 0.86, 1.0],
    stages: [
      { id: 'emergence', name: 'Сходи', p: 0.2, kc: 0.7, rootDepthCm: 15 },
      { id: 'leaf_growth', name: 'Ріст гички', p: 0.35, kc: 0.9, rootDepthCm: 25 },
      { id: 'root_thickening', name: 'Потовщення коренеплоду', p: 0.3, kc: 1.05, rootDepthCm: 35 },
      { id: 'root_fill', name: 'Активний налив', p: 0.35, kc: 1.05, rootDepthCm: 40 },
      { id: 'maturity', name: 'Дозрівання', p: 0.45, kc: 0.95, rootDepthCm: 40 },
    ],
  },
  {
    id: 'watermelon',
    name: 'Кавун',
    baseP: 0.4,
    defaultVegetationDays: 85,
    defaultNurseryDays: 25,
    stageFractions: [0.14, 0.38, 0.56, 0.84, 1.0],
    stages: [
      { id: 'establishment', name: 'Сходи / приживлення', p: 0.3, kc: 0.45, rootDepthCm: 20 },
      { id: 'vine_growth', name: 'Ріст батогів', p: 0.4, kc: 0.8, rootDepthCm: 35 },
      { id: 'flowering', name: 'Цвітіння', p: 0.35, kc: 0.95, rootDepthCm: 45 },
      { id: 'fruit_fill', name: 'Налив плодів', p: 0.35, kc: 1.0, rootDepthCm: 50 },
      { id: 'ripening', name: 'Дозрівання', p: 0.5, kc: 0.75, rootDepthCm: 50 },
    ],
  },
  {
    id: 'celery',
    name: 'Селера',
    baseP: 0.2,
    defaultVegetationDays: 130,
    defaultNurseryDays: 60,
    stageFractions: [0.16, 0.4, 0.64, 0.88, 1.0],
    stages: [
      { id: 'establishment', name: 'Приживлення розсади', p: 0.15, kc: 0.7, rootDepthCm: 15 },
      { id: 'vegetative', name: 'Вегетативний розвиток', p: 0.2, kc: 0.95, rootDepthCm: 20 },
      { id: 'stalk_growth', name: 'Формування черешків / коренеплоду', p: 0.2, kc: 1.05, rootDepthCm: 25 },
      { id: 'bulk_fill', name: 'Налив маси', p: 0.2, kc: 1.05, rootDepthCm: 30 },
      { id: 'maturity', name: 'Передзбиральний період', p: 0.25, kc: 0.95, rootDepthCm: 30 },
    ],
  },
];

/**
 * Спеціалізовані фази для тепличного режиму «Розсадник» (касети, стаканчики, розсадні гряди).
 * Поверхнева коренева система (5–10 см) та підвищена чутливість до пересихання субстрату (p = 0.15–0.25).
 */
export const NURSERY_STAGES: CropStage[] = [
  { id: 'nursery_germination', name: 'Проростання / сходи', p: 0.15, kc: 0.45, rootDepthCm: 5 },
  { id: 'nursery_cotyledon', name: "Сім'ядолі / пікірування", p: 0.15, kc: 0.55, rootDepthCm: 7 },
  { id: 'nursery_active', name: 'Активний ріст розсади', p: 0.2, kc: 0.7, rootDepthCm: 10 },
  { id: 'nursery_hardening', name: 'Загартування перед висадкою', p: 0.25, kc: 0.6, rootDepthCm: 10 },
];

export const NURSERY_STAGE_FRACTIONS: readonly number[] = [0.2, 0.45, 0.8, 1.0];

export const DEFAULT_CROP_ID = 'tomato';
export const DEFAULT_STAGE_ID = 'fruit_set';

export const getCropById = (cropId?: string): CropDefinition => {
  if (cropId) {
    const found = CROPS_DATABASE.find((c) => c.id === cropId);
    if (found) return found;
  }
  return CROPS_DATABASE[0];
};

export const getStagesForContext = (crop: CropDefinition, isNurseryMode: boolean): CropStage[] =>
  isNurseryMode ? NURSERY_STAGES : crop.stages;

export const getStageFractionsForContext = (
  crop: CropDefinition,
  isNurseryMode: boolean
): readonly number[] => (isNurseryMode ? NURSERY_STAGE_FRACTIONS : crop.stageFractions);

export const getCropStageById = (
  crop: CropDefinition,
  stageId?: string,
  isNurseryMode = false
): CropStage => {
  const stages = getStagesForContext(crop, isNurseryMode);
  if (stageId) {
    const found = stages.find((s) => s.id === stageId);
    if (found) return found;
  }
  if (isNurseryMode) {
    return stages[2] || stages[0];
  }
  return stages[Math.min(3, stages.length - 1)] || stages[0];
};

export const getDefaultVegetationDaysForContext = (
  crop: CropDefinition,
  isNurseryMode: boolean
): number => (isNurseryMode ? crop.defaultNurseryDays : crop.defaultVegetationDays);

export const parseIsoDateLocal = (isoDate?: string): Date | null => {
  if (!isoDate || typeof isoDate !== 'string') return null;
  const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return null;
  }
  return dt;
};

export const getTodayIsoLocal = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export interface StageDaySpan {
  stage: CropStage;
  startDay: number;
  endDay: number;
  sharePct: number;
}

export interface AutoGrowthStageResult {
  stage: CropStage;
  stageIndex: number;
  totalStages: number;
  /** 1-indexed day of vegetation when planted today or earlier (<= 0 when future planting date) */
  daysSincePlanting: number;
  totalDays: number;
  progressPct: number;
  isPrePlanting: boolean;
  isPastHarvest: boolean;
  daysUntilPlanting: number;
  stageSpans: StageDaySpan[];
}

export const computeStageDaySpans = (
  crop: CropDefinition,
  isNurseryMode: boolean,
  vegetationDays: number
): StageDaySpan[] => {
  const safeTotal = Math.max(7, Math.min(365, Math.round(vegetationDays)));
  const stages = getStagesForContext(crop, isNurseryMode);
  const fractions = getStageFractionsForContext(crop, isNurseryMode);

  let prevEnd = 0;
  let prevFraction = 0;
  return stages.map((stage, idx) => {
    const frac = fractions[idx] ?? 1;
    const isLast = idx === stages.length - 1;
    const endDay = isLast ? safeTotal : Math.max(prevEnd + 1, Math.round(safeTotal * frac));
    const startDay = prevEnd + 1;
    const sharePct = Math.round((frac - prevFraction) * 100);
    prevEnd = endDay;
    prevFraction = frac;
    return {
      stage,
      startDay: Math.min(startDay, safeTotal),
      endDay: Math.min(endDay, safeTotal),
      sharePct,
    };
  });
};

export const computeAutoGrowthStage = ({
  crop,
  isNurseryMode,
  plantingDate,
  vegetationDays,
  referenceDate,
}: {
  crop: CropDefinition;
  isNurseryMode: boolean;
  plantingDate: string;
  vegetationDays?: number;
  referenceDate?: Date;
}): AutoGrowthStageResult | null => {
  const plantDt = parseIsoDateLocal(plantingDate);
  if (!plantDt) return null;

  const totalDays = Math.max(
    7,
    Math.min(
      365,
      Math.round(
        vegetationDays !== undefined && Number.isFinite(vegetationDays)
          ? vegetationDays
          : getDefaultVegetationDaysForContext(crop, isNurseryMode)
      )
    )
  );

  const ref = referenceDate ? new Date(referenceDate) : new Date();
  const refMidnight = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const elapsedRaw = Math.round((refMidnight.getTime() - plantDt.getTime()) / 86400000);

  const stages = getStagesForContext(crop, isNurseryMode);
  const fractions = getStageFractionsForContext(crop, isNurseryMode);
  const stageSpans = computeStageDaySpans(crop, isNurseryMode, totalDays);

  if (elapsedRaw < 0) {
    return {
      stage: stages[0],
      stageIndex: 0,
      totalStages: stages.length,
      daysSincePlanting: 0,
      totalDays,
      progressPct: 0,
      isPrePlanting: true,
      isPastHarvest: false,
      daysUntilPlanting: Math.abs(elapsedRaw),
      stageSpans,
    };
  }

  const dayNumber = elapsedRaw + 1; // Planting day = Day 1
  const isPastHarvest = dayNumber > totalDays;
  const ratio = Math.min(1, Math.max(0, elapsedRaw / totalDays));
  const progressPct = Math.min(100, Math.max(0, Math.round((dayNumber / totalDays) * 100)));

  let stageIndex = stages.length - 1;
  for (let i = 0; i < fractions.length; i++) {
    if (ratio < fractions[i]) {
      stageIndex = i;
      break;
    }
  }

  return {
    stage: stages[stageIndex] || stages[0],
    stageIndex,
    totalStages: stages.length,
    daysSincePlanting: dayNumber,
    totalDays,
    progressPct,
    isPrePlanting: false,
    isPastHarvest,
    daysUntilPlanting: 0,
    stageSpans,
  };
};
