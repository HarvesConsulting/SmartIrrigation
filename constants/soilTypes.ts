import { SoilType, SoilThresholds } from '../types';

/**
 * Дані базуються на таблиці Soil textural classes (FAO-56 / USDA):
 * SAT (Saturation) - Вологоємність при насиченні (% VWC)
 * FC (Field Capacity) - Польова вологоємність (% VWC)
 * PWP (Permanent Wilting Point) - Точка постійного в'янення (% VWC)
 */
export const SOIL_TYPES: SoilType[] = [
  { id: 'peat_mix', name: 'Торфосуміш (Peat mix)', thresholds: { pwp: 35, fc: 65, sat: 85 } },
  { id: 'sand', name: 'Пісок (Sand)', thresholds: { pwp: 6, fc: 13, sat: 36 } },
  { id: 'loamy_sand', name: 'Супісок (Loamy sand)', thresholds: { pwp: 8, fc: 16, sat: 38 } },
  { id: 'sandy_loam', name: 'Піщаний суглинок (Sandy loam)', thresholds: { pwp: 10, fc: 22, sat: 41 } },
  { id: 'loam', name: 'Суглинок (Loam)', thresholds: { pwp: 15, fc: 31, sat: 46 } },
  { id: 'silt_loam', name: 'Пилуватий суглинок (Silt loam)', thresholds: { pwp: 13, fc: 33, sat: 46 } },
  { id: 'silt', name: 'Пил (Silt)', thresholds: { pwp: 9, fc: 33, sat: 43 } },
  { id: 'sandy_clay_loam', name: 'Піщано-глинистий суглинок (Sandy clay loam)', thresholds: { pwp: 20, fc: 32, sat: 47 } },
  { id: 'clay_loam', name: 'Глинистий суглинок (Clay loam)', thresholds: { pwp: 23, fc: 39, sat: 50 } },
  { id: 'silty_clay_loam', name: 'Пилувато-глинистий суглинок (Silty clay loam)', thresholds: { pwp: 23, fc: 44, sat: 52 } },
  { id: 'sandy_clay', name: 'Піщана глина (Sandy clay)', thresholds: { pwp: 27, fc: 39, sat: 50 } },
  { id: 'silty_clay', name: 'Пилувата глина (Silty clay)', thresholds: { pwp: 32, fc: 50, sat: 54 } },
  { id: 'clay', name: 'Глина (Clay)', thresholds: { pwp: 39, fc: 54, sat: 55 } },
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
 * AW% = 100 * (VWC - PWP) / (FC - PWP)
 * Note: Values above 100% are preserved for saturation/drainage diagnostics.
 */
export const calculateAvailableWaterPct = (
  vwc: number,
  thresholds: Pick<SoilThresholds, 'pwp' | 'fc'>
): number => {
  const span = thresholds.fc - thresholds.pwp;
  if (span <= 0) return 0;
  const aw = (100 * (vwc - thresholds.pwp)) / span;
  return parseFloat(Math.max(0, aw).toFixed(1));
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
