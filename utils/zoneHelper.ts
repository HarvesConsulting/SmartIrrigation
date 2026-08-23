import { UNIFIED_ZONES } from './moistureModel';

export interface ZoneInfo {
  name: string;
  color: string;
}

export const getUnifiedZoneThresholds = () => {
  return {
    dry: UNIFIED_ZONES.dry.max,       // 25
    stress: UNIFIED_ZONES.wilting.max, // 50
    optimal: UNIFIED_ZONES.optimal.max, // 80
    max: UNIFIED_ZONES.overwet.max,    // 100
  };
};

export const getZoneThresholds = (_thresholds?: any) => {
  return getUnifiedZoneThresholds();
};

export const getZoneInfo = (moistureIndex: number | null, _thresholds?: any): ZoneInfo => {
  if (moistureIndex === null || isNaN(moistureIndex)) {
    return { name: 'Немає даних', color: 'text-gray-400 dark:text-gray-500' };
  }

  if (moistureIndex > 80) {
    return { name: 'Перезвол.', color: 'text-blue-700 dark:text-blue-400' };
  }
  if (moistureIndex <= 25) {
    return { name: 'Сухо', color: 'text-red-700 dark:text-red-500' };
  }
  if (moistureIndex <= 50) {
    return { name: "В'янення", color: 'text-amber-600 dark:text-amber-400' };
  }
  return { name: 'Оптимум', color: 'text-green-600 dark:text-green-400' };
};
