
import { SoilThresholds } from '../types';

interface ZoneInfo {
  name: string;
  color: string;
}

export const getZoneThresholds = (thresholds: SoilThresholds) => {
  const { pwp, fc, sat } = thresholds;
  // Визначаємо межу "Розриву капілярів" як середину між точкою в’янення та польовою вологоємністю
  const capillaryBreak = pwp + (fc - pwp) * 0.5;
  
  return {
    dry: pwp,
    stress: capillaryBreak,
    optimal: fc,
    max: sat
  };
};

export const getZoneInfo = (value: number, thresholds: SoilThresholds): ZoneInfo => {
  const { dry, stress, optimal, max } = getZoneThresholds(thresholds);

  if (value > max) {
    return { name: 'Перезвол.', color: 'text-blue-600 dark:text-blue-400' };
  }
  if (value <= dry) {
    return { name: 'Сухо', color: 'text-red-700 dark:text-red-500' };
  }
  if (value <= stress) {
    return { name: 'Вол. зав\'ядання', color: 'text-amber-600 dark:text-amber-400' };
  }
  if (value <= optimal) {
    return { name: 'Оптимум', color: 'text-green-600 dark:text-green-400' };
  }
  return { name: 'Волого', color: 'text-emerald-600 dark:text-emerald-400' };
};
