import React from 'react';
import {
  EyeOff,
  AlertTriangle,
  Droplets,
  Thermometer,
  AlertCircle,
  Battery,
  BatteryLow,
  BatteryMedium,
  BatteryFull,
  CheckCircle2,
  FlaskConical,
  Layers,
} from 'lucide-react';
import { motion } from 'motion/react';
import type {
  MultiSensorChartDataPoint,
  MoistureState,
  MoistureEvaluation,
  SensorCalibration,
  IrrigationForecastResult,
  BatteryEvaluation,
} from '../types';
import { evaluateMoisture } from '../utils/moistureModel';
import { getSoilTypeById } from '../constants/soilTypes';
import { BATTERY_CORRECTION, evaluateStationBattery } from '../utils/batteryUtils';

interface CurrentStatusProps {
  lastUpdated: Date | null;
  latestDataPoint: MultiSensorChartDataPoint | null;
  lastPoints: MultiSensorChartDataPoint[];
  activeSensors: string[];
  displaySensors: string[];
  colors: string[];
  preIrrigationThresholds?: Record<string, number>;
  sensorLabels: Record<string, string>;
  sensorCalibrations?: Record<string, SensorCalibration>;
  forecastsBySensor?: Record<string, IrrigationForecastResult>;
  errorSensors?: Set<string>;
  offlineSensors?: Set<string>;
  batteryDisconnectedSensors?: Set<string>;
  onSensorFocus?: (sensorName: string) => void;
  onResetView?: () => void;
  isGrid?: boolean;
}

const formatSensorTitle = (sensor: string, customLabel?: string) => {
  if (
    customLabel &&
    !customLabel.toLowerCase().includes('тепляк') &&
    !customLabel.toLowerCase().includes('четверта')
  ) {
    return customLabel;
  }
  const match = sensor.match(/№\s*(\d+)/i) || sensor.match(/(\d+)/);
  if (match) {
    return `Датчик №${match[1]}`;
  }
  return sensor;
};

const AlertIcon = () => (
  <div className="absolute -top-1 -right-1 w-6 h-6 bg-amber-400 rounded-full flex items-center justify-center shadow-lg border-2 border-white dark:border-gray-900 z-30">
    <AlertCircle className="text-white w-3.5 h-3.5" strokeWidth={3} />
  </div>
);

const ErrorIcon = () => (
  <div className="absolute -top-1 -right-1 w-6 h-6 bg-red-500 rounded-full flex items-center justify-center shadow-lg border-2 border-white dark:border-gray-900 z-30">
    <AlertTriangle className="text-white w-3.5 h-3.5" strokeWidth={3} />
  </div>
);

const OfflineIcon = () => (
  <div className="absolute -top-1 -right-1 w-6 h-6 bg-gray-400 rounded-full flex items-center justify-center shadow-lg border-2 border-white dark:border-gray-900 z-30">
    <EyeOff className="text-white w-3.5 h-3.5" strokeWidth={3} />
  </div>
);

const BatteryIndicator: React.FC<{ info: BatteryEvaluation }> = ({ info }) => {
  const { percent, status, statusLabelUk, correctedVoltage, receivedVoltage, legacyBattery, isUncalibrated } = info;

  const getDotClass = () => {
    switch (status) {
      case 'normal':
        return 'bg-emerald-500';
      case 'sufficient':
        return 'bg-lime-500';
      case 'low':
        return 'bg-yellow-400';
      case 'critical':
        return 'bg-red-500 animate-pulse';
      case 'disconnected':
      case 'unknown':
      default:
        return 'bg-gray-400';
    }
  };

  const getTextClass = () => {
    switch (status) {
      case 'normal':
        return 'text-emerald-600 dark:text-emerald-400';
      case 'sufficient':
        return 'text-lime-600 dark:text-lime-400';
      case 'low':
        return 'text-amber-600 dark:text-amber-400';
      case 'critical':
        return 'text-red-600 dark:text-red-400';
      case 'disconnected':
      case 'unknown':
      default:
        return 'text-gray-500 dark:text-gray-400';
    }
  };

  const getBatteryIcon = () => {
    if (status === 'disconnected' || status === 'unknown' || percent === null) {
      return <Battery className="w-3 h-3 text-gray-400 shrink-0" />;
    }
    if (status === 'normal') return <BatteryFull className="w-3 h-3 text-emerald-500 shrink-0" />;
    if (status === 'sufficient') return <BatteryMedium className="w-3 h-3 text-lime-500 shrink-0" />;
    if (status === 'low') return <BatteryLow className="w-3 h-3 text-amber-500 shrink-0" />;
    return <Battery className="w-3 h-3 text-red-500 animate-pulse shrink-0" />;
  };

  const tooltipLines: string[] = [];
  if (status === 'disconnected') {
    tooltipLines.push("Акумулятор: Немає зв'язку (> 15 хв без даних)");
    if (percent !== null) {
      tooltipLines.push(`Останній відомий заряд: ${percent}%`);
    }
  } else if (status === 'unknown') {
    tooltipLines.push('Акумулятор: Невідомий (немає даних напруги)');
  } else {
    tooltipLines.push(
      `Акумулятор: ${percent}% — ${statusLabelUk}${isUncalibrated ? ' (Некалібрований, кол. Battery)' : ''}`
    );
  }
  if (correctedVoltage !== null && receivedVoltage !== null) {
    tooltipLines.push(
      `Напруга: ${correctedVoltage.toFixed(2)} В (отрим. ${receivedVoltage.toFixed(2)} В × ${info.correction.toFixed(3)})`
    );
  }
  if (legacyBattery !== null && !isUncalibrated) {
    tooltipLines.push(`Стара колонка Battery (E): ${legacyBattery}%`);
  }

  return (
    <div
      className="flex items-center gap-1 bg-gray-50 dark:bg-gray-800/50 px-1.5 py-0.5 rounded-md border border-gray-100 dark:border-gray-700/50 tabular-nums"
      title={tooltipLines.join('\n')}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${getDotClass()}`} />
      {getBatteryIcon()}
      {status === 'disconnected' ? (
        <span className="text-[9px] font-black text-gray-500 dark:text-gray-400 whitespace-nowrap">
          Немає зв'язку
        </span>
      ) : status === 'unknown' || percent === null ? (
        <span className="text-[9px] font-black text-gray-400 whitespace-nowrap">
          Невідомий
        </span>
      ) : (
        <span className={`text-[10px] font-black whitespace-nowrap ${getTextClass()}`}>
          {percent}%
          {isUncalibrated && (
            <span className="ml-1 text-[8px] font-bold text-gray-400 uppercase">Некалібр.</span>
          )}
        </span>
      )}
    </div>
  );
};

const TrendIndicator: React.FC<{
  current: number | null;
  previous: number | null | undefined;
  state: MoistureState;
}> = ({ current, previous, state }) => {
  if (state === 'AIR') {
    return (
      <div
        className="flex flex-col items-center justify-center w-5 h-11 bg-red-50 dark:bg-red-900/20 rounded-lg shrink-0 border border-red-200 dark:border-red-800/50 cursor-help"
        title="Датчик у повітрі / Втрата контакту з ґрунтом"
      >
        <span className="text-[16px] animate-pulse">💨</span>
      </div>
    );
  }

  if (state === 'OUT_OF_RANGE' || current === null) {
    return (
      <div className="flex flex-col items-center justify-center w-5 h-11 shrink-0 opacity-20">
        <div className="w-1.5 h-6 rounded-full bg-gray-300"></div>
      </div>
    );
  }

  if (previous === undefined || previous === null) {
    return (
      <div className="flex flex-col items-center justify-center w-5 h-11 shrink-0 opacity-30">
        <div className="w-1.5 h-8 rounded-full bg-gray-300"></div>
      </div>
    );
  }

  const diff = current - previous;
  const absDiff = Math.abs(diff);

  if (absDiff < 0.5) {
    return (
      <div
        className="flex flex-col items-center justify-center w-5 h-11 shrink-0 cursor-help"
        title="Показник стабільний (зміна < 0.5)"
      >
        <div className="w-1.5 h-10 rounded-full bg-emerald-500/60 shadow-sm"></div>
      </div>
    );
  }

  const isUp = diff > 0;
  const isDouble = absDiff >= 2.0;

  const tooltipText = isUp
    ? isDouble
      ? 'Інтенсивне зволоження (ріст > 2)'
      : 'Плавне зволоження'
    : isDouble
    ? 'Швидке висихання (падіння > 2)'
    : 'Плавне зниження';

  const textColorClass = isUp ? 'text-blue-600 dark:text-blue-400' : 'text-amber-600 dark:text-amber-400';

  return (
    <div
      className="flex flex-col items-center justify-center w-5 h-11 shrink-0 cursor-help animate-pulse"
      style={{ animationDuration: '2s' }}
      title={tooltipText}
    >
      <div className="flex flex-col items-center -space-y-3.5">
        <svg
          viewBox="0 0 24 24"
          className={`w-5 h-5 transition-all duration-500 ${textColorClass} ${!isUp ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m18 15-6-6-6 6" />
        </svg>
        {isDouble && (
          <svg
            viewBox="0 0 24 24"
            className={`w-5 h-5 transition-all duration-500 ${textColorClass} ${!isUp ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m18 15-6-6-6 6" />
          </svg>
        )}
      </div>
    </div>
  );
};

const TempTrendArrow: React.FC<{ current: number; previous: number | undefined }> = ({
  current,
  previous,
}) => {
  if (previous === undefined) return null;
  const diff = current - previous;
  const absDiff = Math.abs(diff);

  if (absDiff < 0.1) return null;

  const isUp = diff > 0;
  const isDouble = absDiff >= 0.5;

  return (
    <div className={`flex items-center -space-x-2.5 ${isUp ? 'text-orange-500' : 'text-blue-500'} mr-0.5`}>
      <svg
        viewBox="0 0 24 24"
        className={`w-3.5 h-3.5 ${!isUp ? 'rotate-180' : ''}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m18 15-6-6-6 6" />
      </svg>
      {isDouble && (
        <svg
          viewBox="0 0 24 24"
          className={`w-3.5 h-3.5 ${!isUp ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m18 15-6-6-6 6" />
        </svg>
      )}
    </div>
  );
};

const getBarFillClass = (state: MoistureState) => {
  switch (state) {
    case 'DRY':
      return 'bg-red-500';
    case 'WILTING':
      return 'bg-amber-500';
    case 'OPTIMAL':
      return 'bg-emerald-500';
    case 'SATURATED':
      return 'bg-sky-500';
    case 'OVERWET':
      return 'bg-blue-600';
    default:
      return 'bg-gray-400';
  }
};

const CurrentStatus: React.FC<CurrentStatusProps> = ({
  latestDataPoint,
  lastPoints,
  activeSensors,
  displaySensors,
  preIrrigationThresholds,
  sensorLabels,
  sensorCalibrations,
  forecastsBySensor,
  errorSensors,
  offlineSensors,
  batteryDisconnectedSensors,
  onSensorFocus,
  onResetView,
  isGrid = false,
}) => {
  if (!latestDataPoint) return null;

  const allSelected = activeSensors.length === displaySensors.length;
  const prevDataPoint = lastPoints.length >= 2 ? lastPoints[lastPoints.length - 2] : undefined;
  const prevPrevDataPoint = lastPoints.length >= 3 ? lastPoints[lastPoints.length - 3] : undefined;

  const renderCard = (sensor: string) => {
    const rawVal = latestDataPoint[sensor];
    const rawAdc = Number(latestDataPoint[`raw_${sensor}`] ?? rawVal);
    const prevRawAdc = prevDataPoint
      ? Number(prevDataPoint[`raw_${sensor}`] ?? prevDataPoint[sensor])
      : undefined;

    const isMissing = isNaN(rawAdc);
    const isOffline = isMissing || offlineSensors?.has(sensor);
    const isError = errorSensors?.has(sensor);
    const isBatteryDisconnected = Boolean(batteryDisconnectedSensors?.has(sensor));

    const calibration = sensorCalibrations?.[sensor];
    const threshold = preIrrigationThresholds?.[sensor];

    const batteryInfo = evaluateStationBattery({
      voltage: latestDataPoint[`voltage_${sensor}`],
      legacyBattery: latestDataPoint[`batt_legacy_${sensor}`] ?? latestDataPoint[`batt_${sensor}`],
      correction: calibration?.batteryCorrection ?? BATTERY_CORRECTION,
      isDisconnected: isBatteryDisconnected,
    });

    const evaluation: MoistureEvaluation =
      (latestDataPoint[`eval_${sensor}`] as MoistureEvaluation | undefined) ??
      evaluateMoisture(rawAdc, calibration, threshold);

    const prevEvaluation: MoistureEvaluation | undefined = prevDataPoint
      ? (prevDataPoint[`eval_${sensor}`] as MoistureEvaluation | undefined) ??
        (prevRawAdc !== undefined && !isNaN(prevRawAdc)
          ? evaluateMoisture(prevRawAdc, calibration, threshold)
          : undefined)
      : undefined;

    const isActive = activeSensors.includes(sensor);
    const isCritical = evaluation.needsWatering;
    const isAgronomic = evaluation.mode === 'agronomic';
    const soilName =
      evaluation.soilName || getSoilTypeById(calibration?.soilTypeId).name.split(' (')[0];
    const forecast = forecastsBySensor?.[sensor];

    const tempValue = Number(latestDataPoint[`temp_${sensor}`]);
    const tempPrevValue = prevDataPoint ? Number(prevDataPoint[`temp_${sensor}`]) : undefined;
    const tempPrevPrevValue = prevPrevDataPoint ? Number(prevPrevDataPoint[`temp_${sensor}`]) : undefined;
    const isTempCritical = !isOffline && !isError && !isNaN(tempValue) && tempValue < 8;

    let effectiveTempPrevValue = tempPrevValue;
    if (tempPrevValue !== undefined && tempPrevPrevValue !== undefined) {
      const diff1 = tempValue - tempPrevValue;
      const diff2 = tempValue - tempPrevPrevValue;
      if (Math.abs(diff1) < 0.2 && Math.abs(diff2) >= 0.2) {
        effectiveTempPrevValue = tempPrevPrevValue;
      }
    }

    const awPercent = evaluation.awPercent;
    const preIrrAw = evaluation.preIrrigationAwPct ?? threshold ?? 70;
    const awBarWidth = awPercent !== null ? Math.max(0, Math.min(100, awPercent)) : 0;
    const excessAboveFcVwc =
      evaluation.vwc !== null && evaluation.soilThresholds
        ? parseFloat((evaluation.vwc - evaluation.soilThresholds.fc).toFixed(1))
        : 0;
    const isAboveFc = excessAboveFcVwc > 0.05;

    return (
      <motion.button
        key={sensor}
        layout
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        onClick={() => onSensorFocus?.(sensor)}
        className={`relative flex flex-col gap-2.5 px-4 py-4 rounded-[2rem] transition-all duration-500 border text-left ${
          isGrid
            ? 'w-full bg-white dark:bg-gray-900 shadow-2xl hover:scale-[1.015] hover:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.3)] border-gray-300 dark:border-gray-800'
            : `flex-shrink-0 snap-center min-w-[240px] sm:min-w-[280px] rounded-[1.25rem] ${
                isActive
                  ? 'bg-white dark:bg-gray-800 shadow-[0_20px_40px_-10px_rgba(0,0,0,0.2)] border-blue-200 dark:border-gray-700 scale-105 z-20'
                  : 'bg-white/60 dark:bg-gray-800/60 opacity-60 hover:opacity-100 border-gray-200 dark:border-gray-700'
              }`
        }`}
      >
        {/* Top Section: Sensor Name, Mode Tag, Soil Type and Battery */}
        <div className="flex flex-col gap-1 w-full border-b border-gray-100 dark:border-gray-800 pb-2">
          <div className="flex items-center justify-between w-full gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              {(isActive || isGrid) &&
                (isError ? (
                  <ErrorIcon />
                ) : isOffline ? (
                  <OfflineIcon />
                ) : isCritical ? (
                  <AlertIcon />
                ) : null)}

              <span
                className={`text-[13px] sm:text-[15px] font-black uppercase tracking-tight truncate ${
                  isOffline || isError ? 'text-gray-400' : 'text-gray-800 dark:text-gray-100'
                }`}
              >
                {formatSensorTitle(sensor, sensorLabels[sensor])}
              </span>

              {isAgronomic ? (
                <span
                  className={`inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded-md uppercase tracking-tight ${
                    evaluation.calibrationVerified
                      ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300'
                  }`}
                  title={
                    evaluation.calibrationVerified
                      ? 'Фізичне калібрування підтверджено (FAO-56 AW%)'
                      : 'Агрономічний режим за табличними/попередніми точками — перевірте калібрування станції'
                  }
                >
                  {evaluation.calibrationVerified ? (
                    <CheckCircle2 className="w-2.5 h-2.5" />
                  ) : (
                    <FlaskConical className="w-2.5 h-2.5" />
                  )}
                  {evaluation.calibrationVerified ? 'AW%' : 'AW% · модель'}
                </span>
              ) : (
                <span
                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md uppercase tracking-tight ${
                    calibration?.useCustomRange
                      ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400'
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'
                  }`}
                  title="Відносний індекс (некалібрований під ґрунт)"
                >
                  {calibration?.useCustomRange ? 'Відн. · ручне' : `Відн. · ${evaluation.model}`}
                </span>
              )}
            </div>

            <div className="flex gap-1 items-center shrink-0">
              <BatteryIndicator info={batteryInfo} />
            </div>
          </div>

          <div
            className="flex items-center gap-1.5 text-[10px] font-bold text-gray-500 dark:text-gray-400 min-w-0"
            title={`Тип ґрунту: ${soilName}`}
          >
            <Layers className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="truncate">
              Ґрунт:{' '}
              <span className="text-gray-700 dark:text-gray-200 font-extrabold">
                {soilName}
              </span>
            </span>
          </div>
        </div>

        {/* Main Content Section: Moisture Metric and Temperature split */}
        <div className="flex items-center justify-between w-full min-h-[4.75rem]">
          {/* Left: Moisture Metric & State */}
          <div className="flex-[1.35] flex items-center gap-2 border-r border-gray-100 dark:border-gray-800 pr-2.5 min-w-0">
            {!isOffline && !isError ? (
              <TrendIndicator
                current={evaluation.index}
                previous={prevEvaluation?.index}
                state={evaluation.state}
              />
            ) : (
              <div className="w-1 h-8 rounded-full bg-gray-400 animate-pulse shrink-0"></div>
            )}

            <div className="flex flex-col items-start min-w-0">
              <div className="flex items-center gap-1 mb-0.5">
                <Droplets className={`w-3 h-3 shrink-0 ${isAgronomic ? 'text-emerald-500' : 'text-blue-500'}`} />
                <span
                  className={`text-[10px] font-black uppercase tracking-wider truncate ${
                    isAgronomic
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-blue-500 dark:text-blue-400'
                  }`}
                >
                  {isAgronomic ? 'Доступна вода' : 'Відносний індекс'}
                </span>
              </div>

              <div className="flex items-baseline gap-1.5 flex-wrap">
                {isOffline ? (
                  <span className="text-xl font-black text-gray-400 uppercase tracking-tighter">
                    OFFLINE
                  </span>
                ) : isError ? (
                  <span className="text-xl font-black text-red-400 uppercase tracking-tighter">
                    ERROR
                  </span>
                ) : evaluation.state === 'AIR' ? (
                  <div className="flex items-center gap-1.5">
                    <span className="text-2xl sm:text-3xl font-black text-red-500 uppercase tracking-tighter">
                      AIR
                    </span>
                    <div className="px-1.5 py-0.5 rounded-md bg-red-50 dark:bg-red-900/20">
                      <span className="text-[9px] font-black text-red-600 dark:text-red-400 uppercase">
                        ПОВІТРЯ
                      </span>
                    </div>
                  </div>
                ) : evaluation.state === 'OUT_OF_RANGE' ? (
                  <span className="text-base font-black text-purple-600 uppercase tracking-tight">
                    {evaluation.labelUk}
                  </span>
                ) : isAgronomic ? (
                  <>
                    <div className="flex items-baseline gap-1">
                      <span
                        className={`text-3xl sm:text-4xl font-black leading-none tracking-tighter ${
                          evaluation.colorClass
                        } ${isCritical ? 'animate-pulse-text-critical' : ''}`}
                      >
                        {awPercent !== null ? `${awPercent.toFixed(1)}%` : '—'}
                      </span>
                      <span className="text-[11px] font-black text-gray-400 uppercase">AW</span>
                    </div>
                    <div className={`px-2 py-0.5 rounded-md ${evaluation.badgeBgClass} whitespace-nowrap`}>
                      <span
                        className={`text-[9px] sm:text-[10px] font-black uppercase tracking-tight ${evaluation.colorClass}`}
                      >
                        {evaluation.labelUk}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <span
                      className={`text-4xl sm:text-5xl font-black leading-none tracking-tighter ${
                        evaluation.colorClass
                      } ${isCritical ? 'animate-pulse-text-critical' : ''}`}
                    >
                      {evaluation.index !== null ? evaluation.index.toFixed(1) : '—'}
                    </span>
                    <div className={`px-2 py-0.5 rounded-md ${evaluation.badgeBgClass} whitespace-nowrap`}>
                      <span
                        className={`text-[10px] sm:text-[11px] font-black uppercase tracking-tight ${evaluation.colorClass}`}
                      >
                        {evaluation.labelUk}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {!isOffline && !isError && !isAgronomic && (
                <div className="text-[10px] text-gray-400 font-medium mt-0.5 flex items-center gap-2">
                  <span>ADC: {rawAdc}</span>
                  {threshold !== undefined && <span>· Поріг: {threshold}</span>}
                </div>
              )}

              {!isOffline && !isError && isAgronomic && (
                <div className="text-[10px] text-gray-500 dark:text-gray-400 font-semibold mt-0.5 truncate max-w-full tabular-nums">
                  Поріг:{' '}
                  <span className="font-black text-blue-600 dark:text-blue-400">
                    {evaluation.thresholdVwc !== null && evaluation.thresholdVwc !== undefined
                      ? `${evaluation.thresholdVwc.toFixed(1)}% VWC`
                      : `${preIrrAw}% AW`}
                  </span>
                  {evaluation.cropName ? ` · ${evaluation.cropName}` : ''}
                </div>
              )}
            </div>
          </div>

          {/* Right: Temperature */}
          <div className="flex-[0.65] flex flex-col items-end pl-2 shrink-0">
            <div className="flex items-center gap-1 mb-1">
              <Thermometer className="w-3 h-3 text-orange-500" />
              <span className="text-[10px] font-black text-orange-500 dark:text-orange-400 uppercase tracking-widest">
                Темп.
              </span>
            </div>
            <div className="flex items-baseline gap-0.5">
              {isOffline ? (
                <span className="text-lg font-black text-gray-400 uppercase tracking-tighter">OFFLINE</span>
              ) : isError ? (
                <span className="text-lg font-black text-red-400 uppercase tracking-tighter">ERROR</span>
              ) : (
                <div className="flex items-center">
                  {latestDataPoint[`temp_${sensor}`] !== undefined &&
                  latestDataPoint[`temp_${sensor}`] !== null ? (
                    <>
                      <TempTrendArrow current={tempValue} previous={effectiveTempPrevValue} />
                      <span
                        className={`text-3xl sm:text-4xl font-black leading-none tracking-tighter ${
                          isTempCritical
                            ? 'text-red-600 dark:text-red-500 animate-pulse-text-critical'
                            : 'text-black dark:text-white'
                        }`}
                      >
                        {tempValue.toFixed(1)}
                      </span>
                      <span
                        className={`text-base font-black ${
                          isTempCritical
                            ? 'text-red-600 dark:text-red-500 animate-pulse-text-critical'
                            : 'text-black dark:text-white'
                        }`}
                      >
                        °
                      </span>
                    </>
                  ) : (
                    <span className="text-xs font-black text-gray-300 dark:text-gray-600 uppercase">
                      N/A
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Agronomic Mode Footer: FC/PWP Gauge + FAO-56 Soil Specs */}
        {isAgronomic &&
          !isOffline &&
          !isError &&
          evaluation.state !== 'AIR' &&
          evaluation.state !== 'OUT_OF_RANGE' &&
          awPercent !== null && (
            <div className="w-full pt-2 border-t border-gray-100 dark:border-gray-800 space-y-2">
              {/* 0% PWP -> 100% FC Progress Bar with Pre-Irrigation Threshold Marker */}
              <div className="space-y-1">
                <div className="relative h-2 w-full rounded-full bg-gray-100 dark:bg-gray-800 overflow-visible">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${getBarFillClass(
                      evaluation.state
                    )}`}
                    style={{ width: `${awBarWidth}%` }}
                  />
                  {/* Threshold Marker */}
                  <div
                    className="absolute top-1/2 -translate-y-1/2 w-0.5 h-3.5 bg-blue-600 dark:bg-blue-400 rounded-full shadow-sm z-10"
                    style={{ left: `${Math.max(0, Math.min(100, preIrrAw))}%` }}
                    title={`Передполивний поріг: ${preIrrAw}% AW`}
                  />
                </div>
                <div className="flex items-center justify-between text-[9px] font-bold text-gray-400 tabular-nums">
                  <span>0% · PWP</span>
                  {isAboveFc ? (
                    <span className="text-sky-600 dark:text-sky-400 font-black">
                      +{excessAboveFcVwc.toFixed(1)}% VWC вище FC
                    </span>
                  ) : (
                    <span className="text-gray-500 dark:text-gray-400">
                      Поріг: {preIrrAw}% AW
                    </span>
                  )}
                  <span>100% · FC</span>
                </div>
              </div>

              {/* Compact Agronomic Metrics Strip */}
              <div className="grid grid-cols-3 gap-1.5 text-[10px] tabular-nums">
                <div className="px-2 py-1 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800">
                  <div className="text-[8px] font-bold text-gray-400 uppercase">VWC / Поріг</div>
                  <div className="font-black text-gray-800 dark:text-gray-100 whitespace-nowrap">
                    {evaluation.vwc !== null ? evaluation.vwc.toFixed(1) : '—'}
                    <span className="text-gray-400 font-bold">
                      /{evaluation.thresholdVwc !== null && evaluation.thresholdVwc !== undefined ? `${evaluation.thresholdVwc.toFixed(0)}%` : '—'}
                    </span>
                  </div>
                </div>
                <div className="px-2 py-1 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800">
                  <div className="text-[8px] font-bold text-gray-400 uppercase">
                    Запас · FC {evaluation.soilThresholds?.fc ?? '—'}%
                  </div>
                  <div className="font-black text-gray-800 dark:text-gray-100 whitespace-nowrap">
                    {evaluation.waterReserveMm !== null && evaluation.waterReserveMm !== undefined
                      ? `${evaluation.waterReserveMm.toFixed(1)} мм`
                      : '—'}
                  </div>
                </div>
                <div className="px-2 py-1 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800">
                  <div className="text-[8px] font-bold text-gray-400 uppercase">p_скор / ADC</div>
                  <div className="font-black text-gray-800 dark:text-gray-100 whitespace-nowrap">
                    {evaluation.adjustedP !== undefined ? evaluation.adjustedP.toFixed(2) : `${evaluation.allowableDepletionPct}%`} · {rawAdc}
                  </div>
                </div>
              </div>

              {/* Compact 1-line FAO-56 Forecast Summary */}
              {forecast && forecast.status !== 'not_calibrated' && forecast.status !== 'sensor_error' && (
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-gray-100 dark:border-gray-800 text-[10px] tabular-nums">
                  <span className="truncate text-gray-500 dark:text-gray-400 font-semibold">
                    {evaluation.stageName || evaluation.soilName}
                    {evaluation.cultivationType === 'greenhouse' ? ' · Теплиця' : ''}
                  </span>
                  <span
                    className={`font-black shrink-0 ${
                      forecast.status === 'irrigate_now'
                        ? 'text-red-600 dark:text-red-400'
                        : forecast.status === 'irrigate_soon'
                        ? 'text-amber-600 dark:text-amber-400'
                        : forecast.status === 'rain_expected'
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    Полив: {forecast.nextIrrigationLabelUk}
                  </span>
                </div>
              )}
            </div>
          )}
      </motion.button>
    );
  };

  if (isGrid) {
    return (
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          displaySensors.length === 3 ? 'lg:grid-cols-3' : 'xl:grid-cols-4'
        } gap-4 w-full`}
      >
        {displaySensors.map(renderCard)}
      </div>
    );
  }

  return (
    <div className="w-full relative group">
      <div className="absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-gray-50 dark:from-gray-950 to-transparent z-10 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity"></div>
      <div className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-gray-50 dark:from-gray-950 to-transparent z-10 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity"></div>

      <div className="w-full flex items-center gap-2 px-4 overflow-x-auto no-scrollbar py-3.5 snap-x snap-mandatory">
        {!allSelected && (
          <button
            onClick={onResetView}
            className="flex-shrink-0 p-2.5 rounded-xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white transition-all shadow-md active:scale-90"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>
        )}

        {displaySensors.map(renderCard)}
        <div className="flex-shrink-0 w-6 h-full"></div>
      </div>
    </div>
  );
};

export default CurrentStatus;
