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
    stages: [
      { id: 'establishment', name: 'Приживлення розсади', p: 0.15, kc: 0.7, rootDepthCm: 15 },
      { id: 'vegetative', name: 'Вегетативний розвиток', p: 0.2, kc: 0.95, rootDepthCm: 20 },
      { id: 'stalk_growth', name: 'Формування черешків / коренеплоду', p: 0.2, kc: 1.05, rootDepthCm: 25 },
      { id: 'bulk_fill', name: 'Налив маси', p: 0.2, kc: 1.05, rootDepthCm: 30 },
      { id: 'maturity', name: 'Передзбиральний період', p: 0.25, kc: 0.95, rootDepthCm: 30 },
    ],
  },
];

export const DEFAULT_CROP_ID = 'tomato';
export const DEFAULT_STAGE_ID = 'fruit_set';

export const getCropById = (cropId?: string): CropDefinition => {
  if (cropId) {
    const found = CROPS_DATABASE.find((c) => c.id === cropId);
    if (found) return found;
  }
  return CROPS_DATABASE[0];
};

export const getCropStageById = (crop: CropDefinition, stageId?: string): CropStage => {
  if (stageId) {
    const found = crop.stages.find((s) => s.id === stageId);
    if (found) return found;
  }
  return crop.stages[Math.min(3, crop.stages.length - 1)] || crop.stages[0];
};
