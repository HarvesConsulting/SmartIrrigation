import { SoilType, SoilThresholds } from '../types';

/**
 * Довідник типів ґрунтів із коефіцієнтом ґрунту K_soil (Harvest Smart Irrigation):
 * - FC (Field Capacity): польова вологоємність (% VWC)
 * - PWP (Permanent Wilting Point): точка постійного в'янення (% VWC)
 * - SAT (Saturation): повна вологоємність при насиченні (% VWC)
 * - soilFactor (K_soil): коригуючий коефіцієнт для p_base = p_stage × K_soil
 *
 * Відповідно до FAO 56 Rev.1 (2025), с. 256–257 (Pereira et al., 2025, doi:10.4060/cd6621en),
 * для легких ґрунтів допускається збільшення табличного p на 5–10%, а для важких — зменшення на 5–10%.
 * Конкретні проміжні значення K_soil (1.10 → 0.90) є чинними налаштуваннями Harvest Smart Irrigation,
 * узгодженими із загальними рекомендаціями FAO, і застосовуються ЛИШЕ ОДИН РАЗ (без подвійної корекції).
 *
 * Значення FC/PWP — стартові орієнтири. Індивідуальне калібрування станції має пріоритет.
 */
export const SOIL_TYPES: SoilType[] = [
  {
    id: 'sand',
    name: 'Піщаний',
    soilFactor: 1.1,
    thresholds: { pwp: 6, fc: 15, sat: 36 },
  },
  {
    id: 'sandy_loam',
    name: 'Супіщаний',
    soilFactor: 1.05,
    thresholds: { pwp: 10, fc: 22, sat: 41 },
  },
  {
    id: 'loam',
    name: 'Суглинковий',
    soilFactor: 1.0,
    thresholds: { pwp: 15, fc: 30, sat: 46 },
  },
  {
    id: 'clay_loam',
    name: 'Важкосуглинковий',
    soilFactor: 0.95,
    thresholds: { pwp: 20, fc: 35, sat: 49 },
  },
  {
    id: 'clay',
    name: 'Глинистий',
    soilFactor: 0.9,
    thresholds: { pwp: 25, fc: 40, sat: 52 },
  },
  {
    id: 'peat_mix',
    name: "Торф'яний (індивідуальний)",
    soilFactor: 1.0,
    isIndividual: true,
    thresholds: { pwp: 35, fc: 65, sat: 85 },
  },
  // Додаткові класи для зворотної сумісності зі збереженими налаштуваннями
  {
    id: 'loamy_sand',
    name: 'Супісок легкий (Loamy sand)',
    soilFactor: 1.07,
    thresholds: { pwp: 8, fc: 18, sat: 38 },
  },
  {
    id: 'silt_loam',
    name: 'Пилуватий суглинок (Silt loam)',
    soilFactor: 1.0,
    thresholds: { pwp: 13, fc: 33, sat: 46 },
  },
  {
    id: 'sandy_clay_loam',
    name: 'Піщано-глинистий суглинок',
    soilFactor: 0.97,
    thresholds: { pwp: 20, fc: 32, sat: 47 },
  },
  {
    id: 'silty_clay_loam',
    name: 'Пилувато-глинистий суглинок',
    soilFactor: 0.95,
    thresholds: { pwp: 23, fc: 44, sat: 52 },
  },
];

export const DEFAULT_SOIL_TYPE_ID = 'loam';

export const getSoilTypeById = (soilId?: string): SoilType => {
  if (soilId) {
    const found = SOIL_TYPES.find((s) => s.id === soilId);
    if (found) return found;
  }
  return SOIL_TYPES.find((s) => s.id === DEFAULT_SOIL_TYPE_ID) || SOIL_TYPES[0];
};

/**
 * FAO-56 Available Water (%) relative to FC and PWP:
 *   AW% = 100 * (VWC - PWP) / (FC - PWP), clamped to [0, 100].
 * Water above FC is gravitational (drainable) water, tracked via VWC% up to SAT.
 */
export const calculateAvailableWaterPct = (
  vwc: number,
  thresholds: Pick<SoilThresholds, 'pwp' | 'fc'>
): number => {
  const span = thresholds.fc - thresholds.pwp;
  if (span <= 0) return 0;
  const aw = (100 * (vwc - thresholds.pwp)) / span;
  return parseFloat(Math.max(0, Math.min(100, aw)).toFixed(1));
};

/**
 * Calculates equivalent VWC (%) for a given pre-irrigation threshold in AW%.
 * VWC_threshold = PWP + (preIrrigationAwPct / 100) * (FC - PWP)
 */
export const calculateThresholdVwc = (
  thresholds: Pick<SoilThresholds, 'pwp' | 'fc'>,
  preIrrigationAwPct: number
): number => {
  const vwc = thresholds.pwp + (preIrrigationAwPct / 100) * (thresholds.fc - thresholds.pwp);
  return parseFloat(vwc.toFixed(1));
};

/**
 * FAO-56 pre-irrigation threshold calculation:
 *   p_скор = p_фази × K_ґрунту
 *   θ_пп = FC - p_скор × (FC - PWP)
 */
export const calculateAgronomicThresholdVwc = (
  thresholds: Pick<SoilThresholds, 'pwp' | 'fc'>,
  stageP: number,
  soilFactor: number
): { adjustedP: number; thresholdVwc: number; preIrrigationAwPct: number } => {
  const adjustedP = parseFloat(Math.max(0.05, Math.min(0.85, stageP * soilFactor)).toFixed(3));
  const span = Math.max(0, thresholds.fc - thresholds.pwp);
  const thresholdVwc = parseFloat((thresholds.fc - adjustedP * span).toFixed(1));
  const preIrrigationAwPct = parseFloat(((1 - adjustedP) * 100).toFixed(1));
  return { adjustedP, thresholdVwc, preIrrigationAwPct };
};
