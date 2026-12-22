import type { BatteryCalculationResult, BatteryEvaluation, BatteryStatus } from '../types';

/**
 * Стандартний коефіцієнт корекції напруги для TX v6.0 з фізичним дільником 1:2 (2.0 / 2.2 ≈ 0.909091).
 */
export const BATTERY_CORRECTION = 2.0 / 2.2;

/**
 * Таймаут відсутності зв'язку для статусу батареї (15 хвилин).
 */
export const BATTERY_DISCONNECT_TIMEOUT_MS = 15 * 60 * 1000;

/**
 * Нелінійна консервативна таблиця розряду Li-Ion (3.30 В .. 4.20 В).
 */
export const BATTERY_VOLTAGE_TABLE: ReadonlyArray<{ volts: number; percent: number }> = [
  { volts: 4.20, percent: 100 },
  { volts: 4.10, percent: 90 },
  { volts: 4.00, percent: 80 },
  { volts: 3.90, percent: 60 },
  { volts: 3.80, percent: 40 },
  { volts: 3.70, percent: 20 },
  { volts: 3.60, percent: 10 },
  { volts: 3.50, percent: 5 },
  { volts: 3.40, percent: 2 },
  { volts: 3.30, percent: 0 },
];

/**
 * Розраховує заряд акумулятора (%) на основі некоригованої напруги з колонки Voltage (F)
 * із застосуванням коефіцієнта корекції та лінійною інтерполяцією по консервативній шкалі.
 */
export function calculateBattery(
  voltage: number | string | null | undefined,
  correction: number = BATTERY_CORRECTION
): BatteryCalculationResult | null {
  if (voltage == null || String(voltage).trim() === '') {
    return null;
  }

  const receivedVoltage = Number(String(voltage).replace(',', '.'));

  if (
    !Number.isFinite(receivedVoltage) ||
    receivedVoltage < 2.0 ||
    receivedVoltage > 4.8 ||
    !Number.isFinite(correction) ||
    correction <= 0
  ) {
    return null;
  }

  const v = receivedVoltage * correction;

  if (v < 2.0 || v > 4.3) {
    return null;
  }

  const volts = [3.30, 3.40, 3.50, 3.60, 3.70, 3.80, 3.90, 4.00, 4.10, 4.20];
  const percent = [0, 2, 5, 10, 20, 40, 60, 80, 90, 100];

  let battery = 0;

  if (v >= 4.20) {
    battery = 100;
  } else if (v <= 3.30) {
    battery = 0;
  } else {
    for (let i = 0; i < volts.length - 1; i++) {
      if (v <= volts[i + 1]) {
        const fraction = (v - volts[i]) / (volts[i + 1] - volts[i]);
        battery = Math.round(percent[i] + fraction * (percent[i + 1] - percent[i]));
        break;
      }
    }
  }

  return {
    receivedVoltage,
    correctedVoltage: v,
    battery,
  };
}

export function getBatteryStatusFromPercent(percent: number | null): {
  status: BatteryStatus;
  statusLabelUk: string;
} {
  if (percent === null || !Number.isFinite(percent)) {
    return { status: 'unknown', statusLabelUk: 'Невідомий' };
  }
  if (percent >= 51) {
    return { status: 'normal', statusLabelUk: 'Нормальний' };
  }
  if (percent >= 21) {
    return { status: 'sufficient', statusLabelUk: 'Достатній' };
  }
  if (percent >= 11) {
    return { status: 'low', statusLabelUk: 'Низький' };
  }
  return { status: 'critical', statusLabelUk: 'Критичний' };
}

/**
 * Повна оцінка стану акумулятора станції з урахуванням:
 * - статусу зв'язку (> 15 хв без даних -> «Немає зв'язку»);
 * - розрахунку з колонки F (Voltage) за коефіцієнтом корекції;
 * - зворотної сумісності зі старою колонкою E (Battery) з позначкою «Некалібрований».
 */
export function evaluateStationBattery(params: {
  voltage?: number | string | null;
  legacyBattery?: number | string | null;
  correction?: number;
  isDisconnected?: boolean;
}): BatteryEvaluation {
  const { voltage, legacyBattery, correction, isDisconnected = false } = params;
  const effectiveCorrection =
    typeof correction === 'number' && Number.isFinite(correction) && correction > 0
      ? correction
      : BATTERY_CORRECTION;

  const parsedLegacy =
    legacyBattery != null && String(legacyBattery).trim() !== ''
      ? Number(String(legacyBattery).replace(',', '.'))
      : null;
  const validLegacy =
    parsedLegacy !== null && Number.isFinite(parsedLegacy)
      ? Math.max(0, Math.min(100, Math.round(parsedLegacy)))
      : null;

  const calculated = calculateBattery(voltage, effectiveCorrection);

  if (isDisconnected) {
    return {
      percent: calculated ? calculated.battery : validLegacy,
      receivedVoltage: calculated ? calculated.receivedVoltage : null,
      correctedVoltage: calculated ? calculated.correctedVoltage : null,
      legacyBattery: validLegacy,
      correction: effectiveCorrection,
      status: 'disconnected',
      statusLabelUk: "Немає зв'язку",
      isUncalibrated: !calculated && validLegacy !== null,
      isDisconnected: true,
    };
  }

  if (calculated) {
    const { status, statusLabelUk } = getBatteryStatusFromPercent(calculated.battery);
    return {
      percent: calculated.battery,
      receivedVoltage: calculated.receivedVoltage,
      correctedVoltage: calculated.correctedVoltage,
      legacyBattery: validLegacy,
      correction: effectiveCorrection,
      status,
      statusLabelUk,
      isUncalibrated: false,
      isDisconnected: false,
    };
  }

  if (validLegacy !== null) {
    const { status, statusLabelUk } = getBatteryStatusFromPercent(validLegacy);
    return {
      percent: validLegacy,
      receivedVoltage: null,
      correctedVoltage: null,
      legacyBattery: validLegacy,
      correction: effectiveCorrection,
      status,
      statusLabelUk,
      isUncalibrated: true,
      isDisconnected: false,
    };
  }

  return {
    percent: null,
    receivedVoltage: null,
    correctedVoltage: null,
    legacyBattery: null,
    correction: effectiveCorrection,
    status: 'unknown',
    statusLabelUk: 'Невідомий',
    isUncalibrated: false,
    isDisconnected: false,
  };
}
