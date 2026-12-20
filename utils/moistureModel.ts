import { MoistureState, SensorModel, MoistureEvaluation, SensorCalibration } from '../types';

export interface SensorCharacteristic {
  model: SensorModel;
  displayName: string;
  outOfRangeHigh: number;
  airMax: number;
  airMin: number;
  dryMax: number;
  dryMin: number;
  wiltingMax: number;
  wiltingMin: number;
  optimalMax: number;
  optimalMin: number;
  overwetMax: number;
  overwetMin: number;
  outOfRangeLow: number;
}

export const SENSOR_CHARACTERISTICS: Record<SensorModel, SensorCharacteristic> = {
  'V1.2': {
    model: 'V1.2',
    displayName: 'Capacitive V1.2',
    outOfRangeHigh: 2900,
    airMax: 2900,
    airMin: 2500,
    dryMax: 2500,
    dryMin: 1300,
    wiltingMax: 1300,
    wiltingMin: 1200,
    optimalMax: 1200,
    optimalMin: 900,
    overwetMax: 900,
    overwetMin: 0,
    outOfRangeLow: 0,
  },
  'SEN0308': {
    model: 'SEN0308',
    displayName: 'DFRobot SEN0308',
    outOfRangeHigh: 4096,
    airMax: 4096,
    airMin: 3000,
    dryMax: 3000,
    dryMin: 1000,
    wiltingMax: 1000,
    wiltingMin: 900,
    optimalMax: 900,
    optimalMin: 600,
    overwetMax: 600,
    overwetMin: 0,
    outOfRangeLow: 0,
  },
};

export const UNIFIED_ZONES = {
  dry: { min: 0, max: 25, name: 'Сухо', label: 'СУХО', color: '#fecaca', stroke: '#dc2626' },
  wilting: { min: 25, max: 50, name: "Зона в'янення", label: "В'ЯНЕННЯ", color: '#fde68a', stroke: '#d97706' },
  optimal: { min: 50, max: 80, name: 'Оптимум', label: 'ОПТИМУМ', color: '#bbf7d0', stroke: '#16a34a' },
  overwet: { min: 80, max: 100, name: 'Перезволоження', label: 'ПЕРЕЗВОЛ.', color: '#93c5fd', stroke: '#2563eb' },
};

export const getSensorModel = (sensorIdOrName: string, calibration?: SensorCalibration): SensorModel => {
  if (calibration?.model) {
    return calibration.model;
  }
  const normalized = sensorIdOrName.toLowerCase();
  if (normalized.includes('3') || normalized.includes('№3')) {
    return 'V1.2';
  }
  // Sensors 1, 4 and 5 (and default) are SEN0308
  return 'SEN0308';
};

export const getDefaultDryWetAdc = (model: SensorModel): { dryAdc: number; wetAdc: number } => {
  const char = SENSOR_CHARACTERISTICS[model] || SENSOR_CHARACTERISTICS['SEN0308'];
  return {
    dryAdc: char.dryMax,
    wetAdc: char.overwetMax,
  };
};

/**
 * Multi-tier Moisture Evaluation:
 * 1. ADC Sensor Value
 * 2. Sensor Characteristic (V1.2, SEN0308, or custom manual Dry/Wet ADC range)
 * 3. Unified Soil Moisture State (AIR, DRY, WILTING, OPTIMAL, OVERWET, OUT_OF_RANGE)
 * 4. Normalized Moisture Index (0...100)
 * 5. Irrigation Control Logic
 */
export const evaluateMoisture = (
  rawAdc: number,
  model: SensorModel = 'SEN0308',
  calibration?: SensorCalibration
): MoistureEvaluation => {
  const effectiveModel = calibration?.model || model;

  if (rawAdc === undefined || rawAdc === null || isNaN(rawAdc)) {
    return {
      state: 'OUT_OF_RANGE',
      index: null,
      rawAdc: 0,
      model: effectiveModel,
      modelName: SENSOR_CHARACTERISTICS[effectiveModel]?.displayName || effectiveModel,
      labelUk: 'НЕМАЄ ДАНИХ',
      colorClass: 'text-gray-400',
      badgeBgClass: 'bg-gray-100 dark:bg-gray-800',
      descriptionUk: 'Дані відсутні або некоректні',
      needsWatering: false,
    };
  }

  const char = SENSOR_CHARACTERISTICS[effectiveModel] || SENSOR_CHARACTERISTICS['SEN0308'];
  let state: MoistureState = 'OUT_OF_RANGE';
  let index: number | null = null;

  const hasCustomRange =
    Boolean(calibration?.useCustomRange) &&
    typeof calibration?.dryAdc === 'number' &&
    typeof calibration?.wetAdc === 'number' &&
    !isNaN(calibration.dryAdc) &&
    !isNaN(calibration.wetAdc) &&
    calibration.dryAdc !== calibration.wetAdc;

  if (hasCustomRange && calibration?.dryAdc !== undefined && calibration?.wetAdc !== undefined) {
    const dryAdc = calibration.dryAdc;
    const wetAdc = calibration.wetAdc;
    const ratio = (dryAdc - rawAdc) / (dryAdc - wetAdc);
    index = Math.max(0, Math.min(100, ratio * 100));

    if (index < 25) {
      state = 'DRY';
    } else if (index < 50) {
      state = 'WILTING';
    } else if (index < 80) {
      state = 'OPTIMAL';
    } else {
      state = 'OVERWET';
    }
  } else if (effectiveModel === 'V1.2') {
    if (rawAdc > char.outOfRangeHigh) {
      state = 'OUT_OF_RANGE';
      index = null;
    } else if (rawAdc >= char.airMin) {
      // 2500 - 2900
      state = 'AIR';
      index = null;
    } else if (rawAdc >= char.dryMin) {
      // 1300 - 2500 -> DRY (Index 0..25)
      state = 'DRY';
      const ratio = (char.dryMax - rawAdc) / (char.dryMax - char.dryMin);
      index = 0 + 25 * ratio;
    } else if (rawAdc >= char.wiltingMin) {
      // 1200 - 1300 -> WILTING (Index 25..50)
      state = 'WILTING';
      const ratio = (char.wiltingMax - rawAdc) / (char.wiltingMax - char.wiltingMin);
      index = 25 + 25 * ratio;
    } else if (rawAdc >= char.optimalMin) {
      // 900 - 1200 -> OPTIMAL (Index 50..80)
      state = 'OPTIMAL';
      const ratio = (char.optimalMax - rawAdc) / (char.optimalMax - char.optimalMin);
      index = 50 + 30 * ratio;
    } else {
      // 900 - 0 -> OVERWET (Index 80..100)
      state = 'OVERWET';
      const ratio = (char.overwetMax - Math.max(0, rawAdc)) / (char.overwetMax - (char.overwetMin || 0));
      index = 80 + 20 * ratio;
    }
  } else {
    // SEN0308 (Датчик №1, №4, №5)
    if (rawAdc >= char.airMin) {
      // >= 3000 -> AIR (Повітря / втрата контакту)
      state = 'AIR';
      index = null;
    } else if (rawAdc >= char.dryMin) {
      // 1000 - 3000 -> DRY (Index 0..25)
      state = 'DRY';
      const ratio = (char.dryMax - rawAdc) / (char.dryMax - char.dryMin);
      index = 0 + 25 * ratio;
    } else if (rawAdc >= char.wiltingMin) {
      // 900 - 1000 -> WILTING (Index 25..50)
      state = 'WILTING';
      const ratio = (char.wiltingMax - rawAdc) / (char.wiltingMax - char.wiltingMin);
      index = 25 + 25 * ratio;
    } else if (rawAdc >= char.optimalMin) {
      // 600 - 900 -> OPTIMAL (Index 50..80)
      state = 'OPTIMAL';
      const ratio = (char.optimalMax - rawAdc) / (char.optimalMax - char.optimalMin);
      index = 50 + 30 * ratio;
    } else {
      // 600 - 0 -> OVERWET (Index 80..100)
      state = 'OVERWET';
      const ratio = (char.overwetMax - Math.max(0, rawAdc)) / (char.overwetMax - (char.overwetMin || 0));
      index = 80 + 20 * ratio;
    }
  }

  if (index !== null) {
    index = Math.max(0, Math.min(100, index));
  }

  let labelUk = '';
  let colorClass = '';
  let badgeBgClass = '';
  let descriptionUk = '';
  let needsWatering = false;

  switch (state) {
    case 'AIR':
      labelUk = 'ПОВІТРЯ';
      colorClass = 'text-red-500 dark:text-red-400';
      badgeBgClass = 'bg-red-50 dark:bg-red-900/20';
      descriptionUk = 'Датчик у повітрі або немає контакту з ґрунтом';
      needsWatering = false;
      break;
    case 'DRY':
      labelUk = 'СУХО';
      colorClass = 'text-red-700 dark:text-red-500';
      badgeBgClass = 'bg-red-50 dark:bg-red-900/20';
      descriptionUk = 'Критично сухий ґрунт (терміновий полив)';
      needsWatering = true;
      break;
    case 'WILTING':
      labelUk = "В'ЯНЕННЯ";
      colorClass = 'text-amber-600 dark:text-amber-400';
      badgeBgClass = 'bg-amber-50 dark:bg-amber-900/20';
      descriptionUk = "Зона в'янення (необхідний полив)";
      needsWatering = true;
      break;
    case 'OPTIMAL':
      labelUk = 'ОПТИМУМ';
      colorClass = 'text-green-600 dark:text-green-400';
      badgeBgClass = 'bg-green-50 dark:bg-green-900/20';
      descriptionUk = 'Оптимальний рівень вологості';
      needsWatering = false;
      break;
    case 'OVERWET':
      labelUk = 'ПЕРЕЗВОЛ.';
      colorClass = 'text-blue-700 dark:text-blue-400';
      badgeBgClass = 'bg-blue-50 dark:bg-blue-900/20';
      descriptionUk = 'Перезволоження (полив призупинено)';
      needsWatering = false;
      break;
    case 'OUT_OF_RANGE':
    default:
      labelUk = 'OUT OF RANGE';
      colorClass = 'text-purple-600 dark:text-purple-400';
      badgeBgClass = 'bg-purple-50 dark:bg-purple-900/20';
      descriptionUk = 'Значення ADC виходить за допустимі межі';
      needsWatering = false;
      break;
  }

  return {
    state,
    index,
    rawAdc,
    model: effectiveModel,
    modelName: hasCustomRange ? 'Ручне калібрування' : char.displayName,
    labelUk,
    colorClass,
    badgeBgClass,
    descriptionUk,
    needsWatering,
  };
};
