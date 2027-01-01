import type { Language } from '../contexts/LanguageContext';
import type { BatteryStatus, MoistureEvaluation } from '../types';
import { getSoilTypeById } from '../constants/soilTypes';
import { getCropById, getCropStageById } from '../constants/crops';
import {
  getOrchardPhaseDefinition,
  isOrchardCropId,
} from '../constants/orchardCrops';

export const SOIL_NAMES_EN: Record<string, string> = {
  sand: 'Sandy',
  sandy_loam: 'Sandy Loam',
  loam: 'Loam',
  clay_loam: 'Clay Loam',
  clay: 'Clay',
  peat_mix: 'Peat Mix (Custom)',
  loamy_sand: 'Loamy Sand',
  silt_loam: 'Silt Loam',
  sandy_clay_loam: 'Sandy Clay Loam',
  silty_clay_loam: 'Silty Clay Loam',
};

export const CROP_NAMES_EN: Record<string, string> = {
  tomato: 'Tomatoes',
  pepper: 'Bell Pepper',
  eggplant: 'Eggplant',
  cabbage: 'Cabbage',
  broccoli: 'Broccoli',
  cucumber: 'Cucumber',
  zucchini: 'Zucchini',
  onion: 'Onion',
  carrot: 'Carrot',
  watermelon: 'Watermelon',
  celery: 'Celery',
  apple: 'Apple',
  apricot: 'Apricot',
  sweet_cherry: 'Sweet Cherry',
};

export const CROP_STAGE_NAMES_EN: Record<string, Record<string, string>> = {
  tomato: {
    establishment: 'Transplant Establishment',
    vegetative: 'Vegetative Growth',
    flowering: 'Flowering',
    fruit_set: 'Fruit Development',
    ripening: 'Ripening',
  },
  pepper: {
    establishment: 'Transplant Establishment',
    vegetative: 'Vegetative Growth',
    flowering: 'Flowering',
    fruit_set: 'Fruit Development',
    ripening: 'Ripening',
  },
  eggplant: {
    establishment: 'Transplant Establishment',
    vegetative: 'Vegetative Growth',
    flowering: 'Flowering',
    fruit_set: 'Fruit Development',
    ripening: 'Ripening',
  },
  cabbage: {
    establishment: 'Transplant Establishment',
    rosette: 'Rosette Formation',
    head_start: 'Head Initiation',
    head_fill: 'Head Filling',
    maturity: 'Harvest Maturity',
  },
  broccoli: {
    establishment: 'Transplant Establishment',
    vegetative: 'Vegetative Growth',
    head_init: 'Curd Initiation',
    head_fill: 'Head Formation',
    harvest: 'Harvest',
  },
  cucumber: {
    establishment: 'Emergence / Establishment',
    vegetative: 'Vine Growth',
    flowering: 'Flowering',
    fruiting: 'Fruiting',
    late: 'Late Harvest',
  },
  zucchini: {
    establishment: 'Emergence / Establishment',
    vegetative: 'Vegetative Growth',
    flowering: 'Flowering',
    fruiting: 'Fruiting',
    late: 'Late Harvest',
  },
  onion: {
    establishment: 'Emergence / Rooting',
    leaf_growth: 'Leaf Growth',
    bulb_init: 'Bulb Initiation',
    bulb_fill: 'Bulb Filling',
    ripening: 'Maturation / Curing',
  },
  carrot: {
    emergence: 'Emergence',
    leaf_growth: 'Foliage Growth',
    root_thickening: 'Root Thickening',
    root_fill: 'Active Root Filling',
    maturity: 'Maturity',
  },
  watermelon: {
    establishment: 'Emergence / Establishment',
    vine_growth: 'Vine Growth',
    flowering: 'Flowering',
    fruit_fill: 'Fruit Filling',
    ripening: 'Ripening',
  },
  celery: {
    establishment: 'Transplant Establishment',
    vegetative: 'Vegetative Growth',
    stalk_growth: 'Stalk / Root Formation',
    bulk_fill: 'Bulk Filling',
    maturity: 'Pre-Harvest',
  },
};

export const NURSERY_STAGE_NAMES_EN: Record<string, string> = {
  nursery_germination: 'Germination / Emergence',
  nursery_cotyledon: 'Cotyledons / Pricking',
  nursery_active: 'Active Seedling Growth',
  nursery_hardening: 'Pre-Transplant Hardening',
};

export const CITY_NAMES_EN: Record<string, string> = {
  Київ: 'Kyiv',
  Ратне: 'Ratne',
  'Біла Церква': 'Bila Tserkva',
  Вінниця: 'Vinnytsia',
  Дніпро: 'Dnipro',
  Житомир: 'Zhytomyr',
  Запоріжжя: 'Zaporizhzhia',
  'Івано-Франківськ': 'Ivano-Frankivsk',
  Ізмаїл: 'Izmail',
  'Кам’янець-Подільський': 'Kamianets-Podilskyi',
  Каховка: 'Kakhovka',
  Кременчук: 'Kremenchuk',
  'Кривий Ріг': 'Kryvyi Rih',
  Кропивницький: 'Kropyvnytskyi',
  Луцьк: 'Lutsk',
  Львів: 'Lviv',
  Мелітополь: 'Melitopol',
  Миколаїв: 'Mykolaiv',
  Мукачево: 'Mukachevo',
  Одеса: 'Odesa',
  Полтава: 'Poltava',
  Рівне: 'Rivne',
  Суми: 'Sumy',
  Тернопіль: 'Ternopil',
  Ужгород: 'Uzhhorod',
  Умань: 'Uman',
  Харків: 'Kharkiv',
  Херсон: 'Kherson',
  Хмельницький: 'Khmelnytskyi',
  Черкаси: 'Cherkasy',
  Чернівці: 'Chernivtsi',
  Чернігів: 'Chernihiv',
};

export const getLocalizedSoilName = (soilId: string | undefined, lang: Language, full = false): string => {
  const soil = getSoilTypeById(soilId);
  if (lang === 'en') {
    const enName = SOIL_NAMES_EN[soil.id] || soil.name;
    return full ? enName : enName.split(' (')[0];
  }
  return full ? soil.name : soil.name.split(' (')[0];
};

export const getLocalizedCropName = (
  cropId: string | undefined,
  lang: Language,
  customCropName?: string
): string => {
  const crop = getCropById(cropId);
  const trimmedCustom = customCropName?.trim();
  // If user didn't set a custom override (or it's identical to the default Ukrainian name), localize it
  if (trimmedCustom && trimmedCustom !== crop.name) {
    return trimmedCustom;
  }
  if (lang === 'en') {
    return CROP_NAMES_EN[crop.id] || crop.name;
  }
  return crop.name;
};

const DEFAULT_CUSTOM_STAGE_NAMES_EN: Record<string, { ua: string; en: string }> = {
  establishment: { ua: 'Приживлення / сходи', en: 'Establishment / Emergence' },
  vegetative: { ua: 'Вегетативний розвиток', en: 'Vegetative Growth' },
  flowering: { ua: "Цвітіння / зав'язування", en: 'Flowering / Fruit Set' },
  fruit_set: { ua: 'Налив / плодоношення', en: 'Fruit Fill / Fruiting' },
  ripening: { ua: 'Дозрівання / збір', en: 'Ripening / Harvest' },
};

export const getLocalizedStageName = (
  cropId: string | undefined,
  stageId: string | undefined,
  lang: Language,
  isNurseryMode = false
): string => {
  if (isOrchardCropId(cropId)) {
    const phase = getOrchardPhaseDefinition(cropId, stageId, false);
    return lang === 'en' ? phase.nameEn : phase.nameUk;
  }
  const isNurseryStage = isNurseryMode || Boolean(stageId && stageId.startsWith('nursery_'));
  const crop = getCropById(cropId);
  const stage = getCropStageById(crop, stageId, isNurseryStage);
  if (lang === 'en') {
    if (isNurseryStage) {
      return NURSERY_STAGE_NAMES_EN[stage.id] || stage.name;
    }
    const mapped = CROP_STAGE_NAMES_EN[crop.id]?.[stage.id];
    if (mapped) return mapped;
    const defaultCustom = DEFAULT_CUSTOM_STAGE_NAMES_EN[stage.id];
    if (defaultCustom && stage.name === defaultCustom.ua) {
      return defaultCustom.en;
    }
    return stage.name;
  }
  return stage.name;
};

export const getLocalizedCityName = (label: string, lang: Language): string => {
  if (lang === 'en') {
    return CITY_NAMES_EN[label] || label;
  }
  return label;
};

export const getLocalizedEnterpriseName = (name: string, lang: Language): string => {
  if (lang === 'en' && name === 'Основне підприємство') {
    return 'Main Farm';
  }
  return name;
};

export const formatLocalizedSensorTitle = (
  sensor: string,
  customLabel: string | undefined,
  lang: Language
): string => {
  if (
    customLabel &&
    !customLabel.toLowerCase().includes('тепляк') &&
    !customLabel.toLowerCase().includes('четверта')
  ) {
    return customLabel;
  }
  const match = sensor.match(/№\s*(\d+)/i) || sensor.match(/(\d+)/);
  if (match) {
    return lang === 'en' ? `Sensor #${match[1]}` : `Датчик №${match[1]}`;
  }
  return sensor;
};

export const formatLocalizedSensorShort = (
  sensorId: string,
  customLabel: string | undefined,
  lang: Language
): string => {
  if (
    customLabel &&
    !customLabel.toLowerCase().includes('тепляк') &&
    !customLabel.toLowerCase().includes('четверта')
  ) {
    return customLabel;
  }
  const match = sensorId.match(/№\s*(\d+)/i) || sensorId.match(/(\d+)/);
  if (match) {
    return lang === 'en' ? `#${match[1]}` : `№${match[1]}`;
  }
  return sensorId.replace('Датчик вологості ', '');
};

export const getLocalizedBatteryStatus = (status: BatteryStatus, lang: Language): string => {
  if (lang === 'ua') {
    switch (status) {
      case 'normal':
        return 'Нормальний';
      case 'sufficient':
        return 'Достатній';
      case 'low':
        return 'Низький';
      case 'critical':
        return 'Критичний';
      case 'disconnected':
        return "Немає зв'язку";
      case 'unknown':
      default:
        return 'Невідомий';
    }
  }
  switch (status) {
    case 'normal':
      return 'Normal';
    case 'sufficient':
      return 'Sufficient';
    case 'low':
      return 'Low';
    case 'critical':
      return 'Critical';
    case 'disconnected':
      return 'No signal';
    case 'unknown':
    default:
      return 'Unknown';
  }
};

export const getLocalizedMoistureLabel = (
  evaluation: Pick<MoistureEvaluation, 'mode' | 'state' | 'labelUk'>,
  lang: Language
): string => {
  if (lang === 'ua') return evaluation.labelUk;
  if (evaluation.labelUk === 'НЕМАЄ ДАНИХ') return 'NO DATA';
  if (evaluation.labelUk === 'ПОТРІБНА КАЛІБР.') return 'CALIBRATION REQ.';

  if (evaluation.mode === 'agronomic') {
    switch (evaluation.state) {
      case 'AIR':
        return 'AIR';
      case 'DRY':
        return 'CRITICALLY DRY';
      case 'WILTING':
        return 'NEEDS IRRIGATION';
      case 'OPTIMAL':
        return 'ON TARGET';
      case 'SATURATED':
        return 'ABOVE FC (DRAINAGE)';
      case 'OVERWET':
        return 'SATURATED (SAT)';
      case 'OUT_OF_RANGE':
      default:
        return 'OUT OF RANGE';
    }
  }

  switch (evaluation.state) {
    case 'AIR':
      return 'AIR';
    case 'DRY':
      return 'DRY';
    case 'WILTING':
      return 'WILTING';
    case 'OPTIMAL':
      return 'OPTIMAL';
    case 'OVERWET':
    case 'SATURATED':
      return 'OVERWET';
    case 'OUT_OF_RANGE':
    default:
      return 'OUT OF RANGE';
  }
};

export const translateAppError = (message: string, lang: Language): string => {
  if (lang === 'ua') return message;
  if (message.includes('не містить даних')) {
    return 'The table contains no data or the sheet name is incorrect.';
  }
  if (message.includes('Не вдалося знайти колонку дати')) {
    return 'Could not find a Date/Timestamp column in the table.';
  }
  if (message.includes('Не вдалося знайти колонки з даними датчиків')) {
    return 'Could not find any sensor data columns in the table.';
  }
  if (message.includes('Помилка завантаження Google Таблиці')) {
    return 'Failed to load Google Sheet. Check the Sheet ID, sheet name, and make sure link sharing is enabled.';
  }
  return message;
};
