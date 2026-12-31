import { AgronomicCalibrationPoints, SensorModel, SoilThresholds } from '../types';

export interface Sen0308TableRow {
  raw: number;
  voltage: number;
  sandVwc: number; // Піщаний ґрунт, %
  loamVwc: number; // Суглинковий ґрунт, %
  clayVwc: number; // Глинистий ґрунт, %
}

/**
 * Експериментальна калібрувальна таблиця DFRobot SEN0308 (RAW ADC → % VWC)
 * для піщаного, суглинкового та глинистого ґрунтів.
 */
export const SEN0308_EXPERIMENTAL_TABLE: Sen0308TableRow[] = [
  { raw: 0, voltage: 0.0, sandVwc: 20.26, loamVwc: 45.57, clayVwc: 38.24 },
  { raw: 100, voltage: 0.081, sandVwc: 19.7, loamVwc: 43.38, clayVwc: 36.78 },
  { raw: 200, voltage: 0.161, sandVwc: 19.15, loamVwc: 41.26, clayVwc: 35.36 },
  { raw: 275, voltage: 0.222, sandVwc: 18.75, loamVwc: 39.7, clayVwc: 34.32 },
  { raw: 300, voltage: 0.242, sandVwc: 18.61, loamVwc: 39.19, clayVwc: 33.97 },
  { raw: 400, voltage: 0.322, sandVwc: 18.08, loamVwc: 37.2, clayVwc: 32.62 },
  { raw: 500, voltage: 0.403, sandVwc: 17.56, loamVwc: 35.26, clayVwc: 31.29 },
  { raw: 750, voltage: 0.604, sandVwc: 16.29, loamVwc: 30.7, clayVwc: 28.12 },
  { raw: 1000, voltage: 0.806, sandVwc: 15.07, loamVwc: 26.54, clayVwc: 25.16 },
  { raw: 1100, voltage: 0.886, sandVwc: 14.6, loamVwc: 24.99, clayVwc: 24.03 },
  { raw: 1250, voltage: 1.007, sandVwc: 13.91, loamVwc: 22.78, clayVwc: 22.4 },
  { raw: 1500, voltage: 1.209, sandVwc: 12.8, loamVwc: 19.42, clayVwc: 19.85 },
  { raw: 1750, voltage: 1.41, sandVwc: 11.74, loamVwc: 16.45, clayVwc: 17.5 },
  { raw: 2000, voltage: 1.612, sandVwc: 10.74, loamVwc: 13.88, clayVwc: 15.36 },
  { raw: 2250, voltage: 1.813, sandVwc: 9.79, loamVwc: 11.71, clayVwc: 13.42 },
  { raw: 2500, voltage: 2.015, sandVwc: 8.9, loamVwc: 9.93, clayVwc: 11.68 },
  { raw: 2750, voltage: 2.216, sandVwc: 8.06, loamVwc: 8.56, clayVwc: 10.15 },
  { raw: 3000, voltage: 2.418, sandVwc: 7.27, loamVwc: 7.58, clayVwc: 8.82 },
  { raw: 3100, voltage: 2.498, sandVwc: 6.97, loamVwc: 7.3, clayVwc: 8.35 },
];

export const SEN0308_EXPERIMENTAL_DEFAULT_AIR = 3150;

export type Sen0308SoilCurveKey = 'sand' | 'sandy_loam' | 'loam' | 'clay_loam' | 'clay';

export const getSen0308SoilCurveKey = (soilTypeId?: string): Sen0308SoilCurveKey => {
  switch (soilTypeId) {
    case 'sand':
    case 'loamy_sand':
      return 'sand';
    case 'sandy_loam':
      return 'sandy_loam';
    case 'clay':
      return 'clay';
    case 'clay_loam':
    case 'sandy_clay_loam':
    case 'silty_clay_loam':
      return 'clay_loam';
    case 'loam':
    case 'silt_loam':
    case 'peat_mix':
    default:
      return 'loam';
  }
};

export const getSen0308CurveLabelUk = (soilTypeId?: string): string => {
  const key = getSen0308SoilCurveKey(soilTypeId);
  switch (key) {
    case 'sand':
      return 'Піщаний ґрунт';
    case 'sandy_loam':
      return 'Супіщаний (пісок + суглинок)';
    case 'clay':
      return 'Глинистий ґрунт';
    case 'clay_loam':
      return 'Важкосуглинковий (суглинок + глина)';
    case 'loam':
    default:
      return 'Суглинковий ґрунт';
  }
};

const getRowVwc = (row: Sen0308TableRow, curveKey: Sen0308SoilCurveKey): number => {
  switch (curveKey) {
    case 'sand':
      return row.sandVwc;
    case 'sandy_loam':
      return (row.sandVwc + row.loamVwc) / 2;
    case 'clay':
      return row.clayVwc;
    case 'clay_loam':
      return (row.loamVwc + row.clayVwc) / 2;
    case 'loam':
    default:
      return row.loamVwc;
  }
};

/**
 * Piecewise-linear interpolation of % VWC from the experimental SEN0308 table.
 */
export const interpolateSen0308ExperimentalVwc = (
  rawAdc: number,
  soilTypeId?: string,
  maxSatVwc?: number
): number => {
  const curveKey = getSen0308SoilCurveKey(soilTypeId);
  const table = SEN0308_EXPERIMENTAL_TABLE;
  const first = table[0];
  const last = table[table.length - 1];

  let vwc: number;
  if (rawAdc <= first.raw) {
    vwc = getRowVwc(first, curveKey);
  } else if (rawAdc >= last.raw) {
    // Gentle linear continuation past 3100 down toward 0%
    const prev = table[table.length - 2];
    const slope = (getRowVwc(last, curveKey) - getRowVwc(prev, curveKey)) / (last.raw - prev.raw);
    vwc = getRowVwc(last, curveKey) + slope * (rawAdc - last.raw);
  } else {
    vwc = getRowVwc(last, curveKey);
    for (let i = 0; i < table.length - 1; i++) {
      const a = table[i];
      const b = table[i + 1];
      if (rawAdc >= a.raw && rawAdc <= b.raw) {
        const t = (rawAdc - a.raw) / (b.raw - a.raw);
        vwc = getRowVwc(a, curveKey) + t * (getRowVwc(b, curveKey) - getRowVwc(a, curveKey));
        break;
      }
    }
  }

  const upperBound = maxSatVwc !== undefined && maxSatVwc > 0 ? Math.min(100, maxSatVwc) : 100;
  return parseFloat(Math.max(0, Math.min(upperBound, vwc)).toFixed(1));
};

/**
 * Inverse lookup: finds the RAW ADC value in the experimental SEN0308 table
 * that corresponds to a target % VWC (used to pre-fill manual PWP/FC/SAT points).
 */
export const findRawAdcForTargetVwc = (targetVwc: number, soilTypeId?: string): number => {
  const curveKey = getSen0308SoilCurveKey(soilTypeId);
  const table = SEN0308_EXPERIMENTAL_TABLE;
  const maxTableVwc = getRowVwc(table[0], curveKey);
  const minTableVwc = getRowVwc(table[table.length - 1], curveKey);

  if (targetVwc >= maxTableVwc) return table[0].raw;
  if (targetVwc <= minTableVwc) return table[table.length - 1].raw;

  for (let i = 0; i < table.length - 1; i++) {
    const aVwc = getRowVwc(table[i], curveKey);
    const bVwc = getRowVwc(table[i + 1], curveKey);
    if (targetVwc <= aVwc && targetVwc >= bVwc) {
      const span = aVwc - bVwc;
      const t = span > 0 ? (aVwc - targetVwc) / span : 0;
      return Math.round(table[i].raw + t * (table[i + 1].raw - table[i].raw));
    }
  }
  return table[table.length - 1].raw;
};

/**
 * Generates default manual 3-point RAW ADC seeds from the experimental SEN0308 table
 * when a user chooses to switch from the default table to manual calibration.
 */
export const getSen0308DerivedManualPoints = (
  soilTypeId?: string,
  thresholds?: Pick<SoilThresholds, 'pwp' | 'fc' | 'sat'>,
  existingAir?: number
): AgronomicCalibrationPoints => {
  const pwp = thresholds?.pwp ?? 15;
  const fc = thresholds?.fc ?? 30;
  const sat = thresholds?.sat ?? 46;

  let rawPwp = findRawAdcForTargetVwc(pwp, soilTypeId);
  let rawFc = findRawAdcForTargetVwc(fc, soilTypeId);
  let rawSat = findRawAdcForTargetVwc(sat, soilTypeId);

  // Ensure strictly decreasing capacitive order RAW PWP > RAW FC >= RAW SAT
  if (rawFc >= rawPwp) {
    rawFc = Math.max(100, rawPwp - 400);
  }
  if (rawSat >= rawFc) {
    rawSat = Math.max(0, rawFc - 250);
  }

  return {
    useExperimentalCurve: false,
    rawPwp,
    rawFc,
    rawSat,
    rawAir: existingAir ?? SEN0308_EXPERIMENTAL_DEFAULT_AIR,
    verified: false,
  };
};

/**
 * Determines whether a station should use the built-in experimental SEN0308 curve.
 * Default is TRUE for SEN0308 so newly configured stations use the 19-point experimental table
 * unless the user explicitly switches to manual 3-point calibration (`useExperimentalCurve === false`)
 * or already has explicit manual PWP/FC points saved without the boolean flag.
 */
export const shouldUseSen0308ExperimentalTable = (
  model: SensorModel,
  points?: AgronomicCalibrationPoints
): boolean => {
  if (model !== 'SEN0308') return false;
  if (typeof points?.useExperimentalCurve === 'boolean') {
    return points.useExperimentalCurve;
  }
  const hasExplicitManualPoints =
    typeof points?.rawPwp === 'number' &&
    !isNaN(points.rawPwp) &&
    typeof points?.rawFc === 'number' &&
    !isNaN(points.rawFc) &&
    points.rawPwp !== points.rawFc;
  return !hasExplicitManualPoints;
};
