import React, { useState } from 'react';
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
  SlidersHorizontal,
  ChevronDown,
} from 'lucide-react';
import { motion } from 'motion/react';
import type {
  MultiSensorChartDataPoint,
  MoistureState,
  MoistureEvaluation,
  SensorCalibration,
  IrrigationForecastResult,
  BatteryEvaluation,
  SparklinePoint,
} from '../types';
import { evaluateMoisture, getDefaultDryWetAdc } from '../utils/moistureModel';
import { BATTERY_CORRECTION, evaluateStationBattery } from '../utils/batteryUtils';
import { useLanguage } from '../contexts/LanguageContext';
import {
  formatLocalizedSensorTitle,
  getLocalizedBatteryStatus,
  getLocalizedCropName,
  getLocalizedMoistureLabel,
  getLocalizedSoilName,
  getLocalizedStageName,
} from '../utils/i18nHelpers';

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
  sparkline24hBySensor?: Record<string, SparklinePoint[]>;
  sparklinePeriodLabel?: string;
  sparklineWindowMs?: { startMs: number; endMs: number } | null;
  errorSensors?: Set<string>;
  offlineSensors?: Set<string>;
  batteryDisconnectedSensors?: Set<string>;
  onSensorFocus?: (sensorName: string) => void;
  onResetView?: () => void;
  isGrid?: boolean;
}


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
  const { lang, t } = useLanguage();
  const { percent, status, correctedVoltage, receivedVoltage, legacyBattery, isUncalibrated } = info;
  const localizedStatus = getLocalizedBatteryStatus(status, lang);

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

  const vUnit = t('В', 'V');
  const tooltipLines: string[] = [];
  if (status === 'disconnected') {
    tooltipLines.push(t("Акумулятор: Немає зв'язку (> 15 хв без даних)", 'Battery: No signal (> 15 min without data)'));
    if (percent !== null) {
      tooltipLines.push(`${t('Останній відомий заряд', 'Last known charge')}: ${percent}%`);
    }
  } else if (status === 'unknown') {
    tooltipLines.push(t('Акумулятор: Невідомий (немає даних напруги)', 'Battery: Unknown (no voltage data)'));
  } else {
    tooltipLines.push(
      `${t('Акумулятор', 'Battery')}: ${percent}% — ${localizedStatus}${
        isUncalibrated ? t(' (Некалібрований, кол. Battery)', ' (Uncalibrated, Battery col.)') : ''
      }`
    );
  }
  if (correctedVoltage !== null && receivedVoltage !== null) {
    tooltipLines.push(
      `${t('Напруга', 'Voltage')}: ${correctedVoltage.toFixed(2)} ${vUnit} (${t('отрим.', 'raw')} ${receivedVoltage.toFixed(2)} ${vUnit} × ${info.correction.toFixed(3)})`
    );
  }
  if (legacyBattery !== null && !isUncalibrated) {
    tooltipLines.push(`${t('Стара колонка Battery (E)', 'Legacy Battery col. (E)')}: ${legacyBattery}%`);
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
          {localizedStatus}
        </span>
      ) : status === 'unknown' || percent === null ? (
        <span className="text-[9px] font-black text-gray-400 whitespace-nowrap">
          {localizedStatus}
        </span>
      ) : (
        <span className={`text-[10px] font-black whitespace-nowrap ${getTextClass()}`}>
          {percent}%
          {isUncalibrated && (
            <span className="ml-1 text-[8px] font-bold text-gray-400 uppercase">{t('Некалібр.', 'Uncal.')}</span>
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
  const { t } = useLanguage();
  if (state === 'AIR') {
    return (
      <div
        className="flex flex-col items-center justify-center w-5 h-11 bg-red-50 dark:bg-red-900/20 rounded-lg shrink-0 border border-red-200 dark:border-red-800/50 cursor-help"
        title={t('Датчик у повітрі / Втрата контакту з ґрунтом', 'Sensor in air / Lost soil contact')}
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
        title={t('Показник стабільний (зміна < 0.5)', 'Reading is stable (change < 0.5)')}
      >
        <div className="w-1.5 h-10 rounded-full bg-emerald-500/60 shadow-sm"></div>
      </div>
    );
  }

  const isUp = diff > 0;
  const isDouble = absDiff >= 2.0;

  const tooltipText = isUp
    ? isDouble
      ? t('Інтенсивне зволоження (ріст > 2)', 'Rapid wetting (rise > 2)')
      : t('Плавне зволоження', 'Gradual wetting')
    : isDouble
    ? t('Швидке висихання (падіння > 2)', 'Rapid drying (drop > 2)')
    : t('Плавне зниження', 'Gradual drying');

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

const getSparklineStrokeColor = (
  state: MoistureState,
  isOfflineOrError: boolean,
  isAgronomic: boolean
) => {
  if (isOfflineOrError || state === 'AIR' || state === 'OUT_OF_RANGE') return '#9ca3af';
  switch (state) {
    case 'DRY':
      return '#ef4444';
    case 'WILTING':
      return '#f59e0b';
    case 'OPTIMAL':
      return '#10b981';
    case 'SATURATED':
      return '#0ea5e9';
    case 'OVERWET':
      return '#2563eb';
    default:
      return isAgronomic ? '#10b981' : '#3b82f6';
  }
};

const MoistureSparkline24h: React.FC<{
  sensorKey: string;
  points: SparklinePoint[];
  state: MoistureState;
  isOfflineOrError: boolean;
  isAgronomic: boolean;
  threshold?: number | null;
  periodLabel?: string;
  windowMs?: { startMs: number; endMs: number } | null;
}> = ({
  sensorKey,
  points,
  state,
  isOfflineOrError,
  isAgronomic,
  threshold,
  periodLabel,
  windowMs,
}) => {
  const { t } = useLanguage();
  const strokeColor = getSparklineStrokeColor(state, isOfflineOrError, isAgronomic);
  const gradientId = `spark-24h-${sensorKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const effectiveLabel = periodLabel || t('24 год', '24h');

  if (points.length < 2) {
    return (
      <div className="w-full pt-2 mt-auto border-t border-gray-100 dark:border-gray-800 space-y-1">
        <div className="flex items-center justify-between text-[9px] font-black uppercase tracking-wider text-gray-400">
          <span className="tabular-nums">{effectiveLabel}</span>
          <span className="font-bold normal-case tracking-normal text-gray-400">—</span>
        </div>
        <div className="h-11 w-full rounded-xl bg-gray-50/80 dark:bg-gray-800/40 border border-gray-100 dark:border-gray-800/80 flex items-center justify-center">
          <span className="text-[9px] font-bold text-gray-400 dark:text-gray-500">
            {t('Недостатньо даних за обраний період', 'Not enough data for selected period')}
          </span>
        </div>
      </div>
    );
  }

  let dataMin = points[0].value;
  let dataMax = points[0].value;
  for (let i = 1; i < points.length; i++) {
    const v = points[i].value;
    if (v < dataMin) dataMin = v;
    if (v > dataMax) dataMax = v;
  }

  const firstPoint = points[0];
  const lastPoint = points[points.length - 1];
  const windowEnd = windowMs ? Math.max(windowMs.endMs, lastPoint.timestamp) : Math.max(Date.now(), lastPoint.timestamp);
  const windowStart = windowMs ? Math.min(windowMs.startMs, firstPoint.timestamp) : windowEnd - 86400000;
  const timeSpan = Math.max(1, windowEnd - windowStart);

  // Include pre-irrigation threshold inside Y-range when it's reasonably close to observed data
  let yMin = dataMin;
  let yMax = dataMax;
  const hasThreshold = threshold !== undefined && threshold !== null && !isNaN(threshold);
  const maxThresholdPad = isAgronomic ? 18 : 35;
  if (
    hasThreshold &&
    threshold! >= dataMin - maxThresholdPad &&
    threshold! <= dataMax + maxThresholdPad
  ) {
    if (threshold! < yMin) yMin = threshold!;
    if (threshold! > yMax) yMax = threshold!;
  }

  const minSpan = isAgronomic ? 4 : 8;
  if (yMax - yMin < minSpan) {
    const mid = (yMin + yMax) / 2;
    yMin = mid - minSpan / 2;
    yMax = mid + minSpan / 2;
  }

  const yPad = (yMax - yMin) * 0.14;
  const domainMin = Math.max(0, yMin - yPad);
  const domainMax = yMax + yPad;
  const ySpan = Math.max(0.001, domainMax - domainMin);

  const W = 240;
  const H = 44;
  const padX = 4;
  const padY = 4;
  const plotW = W - padX * 2;
  const plotH = H - padY * 2;

  const toX = (ts: number) =>
    padX + Math.max(0, Math.min(1, (ts - windowStart) / timeSpan)) * plotW;
  const toY = (val: number) =>
    padY + (1 - Math.max(0, Math.min(1, (val - domainMin) / ySpan))) * plotH;

  // Split curve across large offline gaps scaled to the selected window so longer windows stay readable
  const GAP_MS = Math.max(2 * 60 * 60 * 1000, Math.min(24 * 60 * 60 * 1000, timeSpan * 0.08));
  const segments: { x: number; y: number }[][] = [];
  let currentSeg: { x: number; y: number }[] = [];

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (i > 0 && pt.timestamp - points[i - 1].timestamp > GAP_MS && currentSeg.length > 0) {
      segments.push(currentSeg);
      currentSeg = [];
    }
    currentSeg.push({ x: toX(pt.timestamp), y: toY(pt.value) });
  }
  if (currentSeg.length > 0) segments.push(currentSeg);

  const linePaths = segments
    .filter((seg) => seg.length >= 2)
    .map((seg) =>
      seg
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' ')
    );

  const areaPaths = segments
    .filter((seg) => seg.length >= 2)
    .map((seg) => {
      const top = seg
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' ');
      const firstX = seg[0].x.toFixed(1);
      const lastX = seg[seg.length - 1].x.toFixed(1);
      return `${top} L${lastX},${H} L${firstX},${H} Z`;
    });

  const lastX = toX(lastPoint.timestamp);
  const lastY = toY(lastPoint.value);
  const lastXPct = (lastX / W) * 100;
  const lastYPct = (lastY / H) * 100;

  const showThresholdLine =
    hasThreshold && threshold! >= domainMin && threshold! <= domainMax;
  const thresholdY = showThresholdLine ? toY(threshold!) : null;

  const unitSuffix = isAgronomic ? '% VWC' : '';
  const rangeText = `${dataMin.toFixed(1)}–${dataMax.toFixed(1)}${unitSuffix}`;
  const tooltipText = t(
    `Вологість (${effectiveLabel}): мін ${dataMin.toFixed(1)}${unitSuffix}, макс ${dataMax.toFixed(1)}${unitSuffix}, кінець ${lastPoint.value.toFixed(1)}${unitSuffix}${
      hasThreshold ? ` · Поріг: ${threshold!.toFixed(1)}${unitSuffix}` : ''
    }`,
    `Moisture (${effectiveLabel}): min ${dataMin.toFixed(1)}${unitSuffix}, max ${dataMax.toFixed(1)}${unitSuffix}, end ${lastPoint.value.toFixed(1)}${unitSuffix}${
      hasThreshold ? ` · Threshold: ${threshold!.toFixed(1)}${unitSuffix}` : ''
    }`
  );

  return (
    <div
      className="w-full pt-2 mt-auto border-t border-gray-100 dark:border-gray-800 space-y-1"
      title={tooltipText}
    >
      <div className="flex items-center justify-between gap-2 text-[9px] tabular-nums">
        <span className="font-black uppercase tracking-wider text-gray-400 truncate">
          {t('Вологість', 'Moisture')} · {effectiveLabel}
        </span>
        <span className="font-bold text-gray-500 dark:text-gray-400 whitespace-nowrap">
          {rangeText}
        </span>
      </div>

      <div className="relative h-11 w-full rounded-xl bg-gray-50/90 dark:bg-gray-800/45 border border-gray-100 dark:border-gray-800/80 overflow-hidden">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="w-full h-full block"
          aria-label={tooltipText}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.24" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {thresholdY !== null && (
            <line
              x1={0}
              x2={W}
              y1={thresholdY}
              y2={thresholdY}
              stroke="#3b82f6"
              strokeWidth={1.2}
              strokeDasharray="4 3"
              strokeOpacity={0.55}
              vectorEffect="non-scaling-stroke"
            />
          )}

          {areaPaths.map((d, idx) => (
            <path key={`area-${idx}`} d={d} fill={`url(#${gradientId})`} />
          ))}

          {linePaths.map((d, idx) => (
            <path
              key={`line-${idx}`}
              d={d}
              fill="none"
              stroke={strokeColor}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>

        {/* Crisp non-stretched indicator dot on the latest reading */}
        <span
          className="absolute w-2 h-2 rounded-full ring-2 ring-white dark:ring-gray-900 pointer-events-none -translate-x-1/2 -translate-y-1/2 shadow-sm"
          style={{
            left: `${lastXPct}%`,
            top: `${lastYPct}%`,
            backgroundColor: strokeColor,
          }}
        />
      </div>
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
  sparkline24hBySensor,
  sparklinePeriodLabel,
  sparklineWindowMs,
  errorSensors,
  offlineSensors,
  batteryDisconnectedSensors,
  onSensorFocus,
  onResetView,
  isGrid = false,
}) => {
  const { lang, t } = useLanguage();
  const [showExtendedData, setShowExtendedData] = useState(false);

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
    const soilName = getLocalizedSoilName(evaluation.soilId || calibration?.soilTypeId, lang);
    const localizedCrop = getLocalizedCropName(evaluation.cropId, lang, calibration?.cropName);
    const localizedStage = getLocalizedStageName(
      evaluation.cropId,
      evaluation.stageId,
      lang,
      Boolean(evaluation.isNurseryMode)
    );
    const localizedMoistureLabel = getLocalizedMoistureLabel(evaluation, lang);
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
                {formatLocalizedSensorTitle(sensor, sensorLabels[sensor], lang)}
              </span>

              {showExtendedData &&
                (isAgronomic ? (
                  <span
                    className={`inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded-md uppercase tracking-tight ${
                      evaluation.calibrationVerified
                        ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300'
                    }`}
                    title={
                      evaluation.calibrationVerified
                        ? t('Фізичне калібрування підтверджено (FAO-56 AW%)', 'Physical calibration verified (FAO-56 AW%)')
                        : t('Агрономічний режим за табличними/попередніми точками — перевірте калібрування станції', 'Agronomic mode using reference table/default points — verify station calibration')
                    }
                  >
                    {evaluation.calibrationVerified ? (
                      <CheckCircle2 className="w-2.5 h-2.5" />
                    ) : (
                      <FlaskConical className="w-2.5 h-2.5" />
                    )}
                    {evaluation.calibrationVerified ? 'AW%' : t('AW% · модель', 'AW% · model')}
                  </span>
                ) : (
                  <span
                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md uppercase tracking-tight ${
                      calibration?.useCustomRange
                        ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400'
                        : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'
                    }`}
                    title={t('Відносний індекс (некалібрований під ґрунт)', 'Relative index (uncalibrated for soil)')}
                  >
                    {calibration?.useCustomRange
                      ? t('Відн. · ручне', 'Rel. · manual')
                      : `${t('Відн.', 'Rel.')} · ${evaluation.model}`}
                  </span>
                ))}
            </div>

            <div className="flex gap-1 items-center shrink-0">
              <BatteryIndicator info={batteryInfo} />
            </div>
          </div>

          <div
            className="flex items-center gap-1.5 text-[10px] font-bold text-gray-500 dark:text-gray-400 min-w-0"
            title={`${t('Тип ґрунту', 'Soil type')}: ${soilName}`}
          >
            <Layers className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="truncate">
              {t('Ґрунт', 'Soil')}:{' '}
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
                  {isAgronomic ? t('Доступна вода', 'Available Water') : t('Відносний індекс', 'Relative Index')}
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
                        {t('ПОВІТРЯ', 'NO CONTACT')}
                      </span>
                    </div>
                  </div>
                ) : evaluation.state === 'OUT_OF_RANGE' ? (
                  <span className="text-base font-black text-purple-600 uppercase tracking-tight">
                    {localizedMoistureLabel}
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
                        {localizedMoistureLabel}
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
                        {localizedMoistureLabel}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {showExtendedData && !isOffline && !isError && !isAgronomic && (
                <div className="text-[10px] text-gray-400 font-medium mt-0.5 flex items-center gap-2 tabular-nums">
                  <span>ADC: {rawAdc}</span>
                  {threshold !== undefined && <span>· {t('Поріг', 'Threshold')}: {threshold}</span>}
                </div>
              )}

              {!isOffline && !isError && isAgronomic && (
                showExtendedData ? (
                  <div className="text-[10px] text-gray-500 dark:text-gray-400 font-semibold mt-0.5 truncate max-w-full tabular-nums">
                    {t('Поріг', 'Threshold')}:{' '}
                    <span className="font-black text-blue-600 dark:text-blue-400">
                      {evaluation.thresholdVwc !== null && evaluation.thresholdVwc !== undefined
                        ? `${evaluation.thresholdVwc.toFixed(1)}% VWC`
                        : `${preIrrAw}% AW`}
                    </span>
                    {localizedCrop ? ` · ${localizedCrop}` : ''}
                  </div>
                ) : localizedCrop ? (
                  <div className="text-[10px] text-gray-500 dark:text-gray-400 font-semibold mt-0.5 truncate max-w-full">
                    {localizedCrop}
                  </div>
                ) : null
              )}
            </div>
          </div>

          {/* Right: Temperature */}
          <div className="flex-[0.65] flex flex-col items-end pl-2 shrink-0">
            <div className="flex items-center gap-1 mb-1">
              <Thermometer className="w-3 h-3 text-orange-500" />
              <span className="text-[10px] font-black text-orange-500 dark:text-orange-400 uppercase tracking-widest">
                {t('Темп.', 'Temp.')}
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

        {/* Extended Technical Data (FC, PWP, ADC, coefficients & calibration parameters) */}
        {showExtendedData && !isOffline && !isError && (
          <div className="w-full pt-2 border-t border-gray-100 dark:border-gray-800 space-y-2">
            {isAgronomic &&
            evaluation.state !== 'AIR' &&
            evaluation.state !== 'OUT_OF_RANGE' &&
            awPercent !== null ? (
              <>
                {/* 0% PWP -> 100% FC Progress Bar with Pre-Irrigation Threshold Marker */}
                <div className="space-y-1">
                  <div className="relative h-2 w-full rounded-full bg-gray-100 dark:bg-gray-800 overflow-visible">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${getBarFillClass(
                        evaluation.state
                      )}`}
                      style={{ width: `${awBarWidth}%` }}
                    />
                    <div
                      className="absolute top-1/2 -translate-y-1/2 w-0.5 h-3.5 bg-blue-600 dark:bg-blue-400 rounded-full shadow-sm z-10"
                      style={{ left: `${Math.max(0, Math.min(100, preIrrAw))}%` }}
                      title={`${t('Передполивний поріг', 'Pre-irrigation threshold')}: ${preIrrAw}% AW`}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[9px] font-bold text-gray-400 tabular-nums">
                    <span>0% · PWP</span>
                    {isAboveFc ? (
                      <span className="text-sky-600 dark:text-sky-400 font-black">
                        +{excessAboveFcVwc.toFixed(1)}% VWC {t('вище FC', 'above FC')}
                      </span>
                    ) : (
                      <span className="text-gray-500 dark:text-gray-400">
                        {t('Поріг', 'Threshold')}: {preIrrAw}% AW
                      </span>
                    )}
                    <span>100% · FC</span>
                  </div>
                </div>

                {/* Agronomic Metrics Strip: VWC, Water Reserve, p_adj & ADC */}
                <div className="grid grid-cols-3 gap-1.5 text-[10px] tabular-nums">
                  <div className="px-2 py-1 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800">
                    <div className="text-[8px] font-bold text-gray-400 uppercase">{t('VWC / Поріг', 'VWC / Thr.')}</div>
                    <div className="font-black text-gray-800 dark:text-gray-100 whitespace-nowrap">
                      {evaluation.vwc !== null ? evaluation.vwc.toFixed(1) : '—'}
                      <span className="text-gray-400 font-bold">
                        /
                        {evaluation.thresholdVwc !== null && evaluation.thresholdVwc !== undefined
                          ? `${evaluation.thresholdVwc.toFixed(0)}%`
                          : '—'}
                      </span>
                    </div>
                  </div>
                  <div className="px-2 py-1 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800">
                    <div className="text-[8px] font-bold text-gray-400 uppercase">
                      {t('Запас', 'Reserve')} · FC {evaluation.soilThresholds?.fc ?? '—'}%
                    </div>
                    <div className="font-black text-gray-800 dark:text-gray-100 whitespace-nowrap">
                      {evaluation.waterReserveMm !== null && evaluation.waterReserveMm !== undefined
                        ? `${evaluation.waterReserveMm.toFixed(1)} ${t('мм', 'mm')}`
                        : '—'}
                    </div>
                  </div>
                  <div className="px-2 py-1 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800">
                    <div className="text-[8px] font-bold text-gray-400 uppercase">{t('p_скор / ADC', 'p_adj / ADC')}</div>
                    <div className="font-black text-gray-800 dark:text-gray-100 whitespace-nowrap">
                      {evaluation.adjustedP !== undefined
                        ? evaluation.adjustedP.toFixed(2)
                        : `${evaluation.allowableDepletionPct}%`}{' '}
                      · {rawAdc}
                    </div>
                  </div>
                </div>

                {/* Soil Constants, Coefficients & Calibration Parameters */}
                <div className="px-2.5 py-1.5 rounded-xl bg-gray-50/90 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800 space-y-1 text-[9px] text-gray-500 dark:text-gray-400 tabular-nums">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                    <span>
                      FC <strong className="text-gray-700 dark:text-gray-200">{evaluation.soilThresholds?.fc ?? '—'}%</strong> · PWP{' '}
                      <strong className="text-gray-700 dark:text-gray-200">{evaluation.soilThresholds?.pwp ?? '—'}%</strong> · SAT{' '}
                      <strong className="text-gray-700 dark:text-gray-200">{evaluation.soilThresholds?.sat ?? '—'}%</strong>
                    </span>
                    {evaluation.rootDepthCm !== undefined && (
                      <span>
                        Zr <strong className="text-gray-700 dark:text-gray-200">{evaluation.rootDepthCm} {t('см', 'cm')}</strong>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                    <span>
                      Kc <strong className="text-gray-700 dark:text-gray-200">{evaluation.kc !== undefined ? evaluation.kc.toFixed(2) : '—'}</strong> · {t('K_ґр', 'K_soil')}{' '}
                      <strong className="text-gray-700 dark:text-gray-200">{evaluation.soilFactor !== undefined ? evaluation.soilFactor.toFixed(2) : '—'}</strong>
                      {evaluation.cultivationType === 'greenhouse' && forecast?.greenhouseFactor !== undefined && (
                        <>
                          {' '}· {t('K_тепл', 'K_gh')}{' '}
                          <strong className="text-gray-700 dark:text-gray-200">{forecast.greenhouseFactor.toFixed(2)}</strong>
                        </>
                      )}
                    </span>
                    <span>
                      {evaluation.model} ·{' '}
                      <strong className="text-gray-700 dark:text-gray-200">
                        {calibration?.agronomicPoints?.useExperimentalCurve !== false && evaluation.model === 'SEN0308'
                          ? t('Таблиця', 'Table')
                          : evaluation.calibrationVerified
                          ? t('3-точк. фіз.', '3-pt phys.')
                          : t('Модель', 'Model')}
                      </strong>
                    </span>
                  </div>
                  {batteryInfo.correctedVoltage !== null && (
                    <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-gray-200/60 dark:border-gray-700/50">
                      <span>
                        {t('АКБ', 'Bat.')}: <strong className="text-gray-700 dark:text-gray-200">{batteryInfo.correctedVoltage.toFixed(2)} {t('В', 'V')}</strong>
                      </span>
                      <span>
                        {t('K_бат', 'K_bat')} <strong className="text-gray-700 dark:text-gray-200">{batteryInfo.correction.toFixed(3)}</strong>
                      </span>
                    </div>
                  )}
                </div>
              </>
            ) : (
              (() => {
                const defaultAdc = getDefaultDryWetAdc(evaluation.model);
                const dryAdc = calibration?.useCustomRange ? calibration.dryAdc ?? defaultAdc.dryAdc : defaultAdc.dryAdc;
                const wetAdc = calibration?.useCustomRange ? calibration.wetAdc ?? defaultAdc.wetAdc : defaultAdc.wetAdc;
                const airAdc = calibration?.useCustomRange ? calibration.airAdc ?? defaultAdc.airAdc : defaultAdc.airAdc;
                return (
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-3 gap-1.5 text-[10px] tabular-nums">
                      <div className="px-2 py-1 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800">
                        <div className="text-[8px] font-bold text-gray-400 uppercase">ADC</div>
                        <div className="font-black text-gray-800 dark:text-gray-100 whitespace-nowrap">
                          {rawAdc}
                        </div>
                      </div>
                      <div className="px-2 py-1 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800">
                        <div className="text-[8px] font-bold text-gray-400 uppercase">{t('Поріг', 'Threshold')}</div>
                        <div className="font-black text-gray-800 dark:text-gray-100 whitespace-nowrap">
                          {threshold ?? 70}
                        </div>
                      </div>
                      <div className="px-2 py-1 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800">
                        <div className="text-[8px] font-bold text-gray-400 uppercase">{t('Датчик', 'Sensor')}</div>
                        <div className="font-black text-gray-800 dark:text-gray-100 whitespace-nowrap">
                          {evaluation.model}
                        </div>
                      </div>
                    </div>

                    <div className="px-2.5 py-1.5 rounded-xl bg-gray-50/90 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800 space-y-1 text-[9px] text-gray-500 dark:text-gray-400 tabular-nums">
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                        <span>
                          Dry <strong className="text-gray-700 dark:text-gray-200">{dryAdc}</strong> · Wet{' '}
                          <strong className="text-gray-700 dark:text-gray-200">{wetAdc}</strong> · Air{' '}
                          <strong className="text-gray-700 dark:text-gray-200">{airAdc}</strong>
                        </span>
                        <span className="font-bold text-gray-600 dark:text-gray-300">
                          {calibration?.useCustomRange ? t('Ручне', 'Manual') : t('Стандарт', 'Default')}
                        </span>
                      </div>
                      {batteryInfo.correctedVoltage !== null && (
                        <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-gray-200/60 dark:border-gray-700/50">
                          <span>
                            {t('АКБ', 'Bat.')}: <strong className="text-gray-700 dark:text-gray-200">{batteryInfo.correctedVoltage.toFixed(2)} {t('В', 'V')}</strong>
                          </span>
                          <span>
                            {t('K_бат', 'K_bat')} <strong className="text-gray-700 dark:text-gray-200">{batteryInfo.correction.toFixed(3)}</strong>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        )}

        {/* Compact 1-line FAO-56 Forecast Summary (Always Visible for Agronomic Stations) */}
        {isAgronomic &&
          !isOffline &&
          !isError &&
          evaluation.state !== 'AIR' &&
          evaluation.state !== 'OUT_OF_RANGE' &&
          forecast &&
          forecast.status !== 'not_calibrated' &&
          forecast.status !== 'sensor_error' && (
            <div className="w-full flex items-center justify-between gap-2 pt-2 border-t border-gray-100 dark:border-gray-800 text-[10px] tabular-nums">
              <span className="truncate text-gray-500 dark:text-gray-400 font-semibold">
                {localizedStage || soilName}
                {evaluation.isAutoStage &&
                evaluation.daysSincePlanting !== undefined &&
                evaluation.daysSincePlanting !== null &&
                evaluation.daysSincePlanting > 0 &&
                evaluation.vegetationDays
                  ? ` (${t('д.', 'd.')} ${evaluation.daysSincePlanting}/${evaluation.vegetationDays})`
                  : ''}
                {evaluation.cultivationType === 'greenhouse'
                  ? evaluation.isNurseryMode
                    ? t(' · Розсадник', ' · Nursery')
                    : t(' · Теплиця', ' · Greenhouse')
                  : ''}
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
                {t('Полив', 'Irrigation')}: {forecast.nextIrrigationLabelUk}
              </span>
            </div>
          )}

        {/* Moisture Dynamics Mini-Chart at the Bottom of Every Card */}
        <MoistureSparkline24h
          sensorKey={sensor}
          points={sparkline24hBySensor?.[sensor] || []}
          state={evaluation.state}
          isOfflineOrError={Boolean(isOffline || isError)}
          isAgronomic={isAgronomic}
          threshold={isAgronomic ? evaluation.thresholdVwc : threshold ?? 70}
          periodLabel={sparklinePeriodLabel}
          windowMs={sparklineWindowMs}
        />
      </motion.button>
    );
  };

  if (isGrid) {
    return (
      <div className="w-full space-y-3">
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => setShowExtendedData((prev) => !prev)}
            aria-pressed={showExtendedData}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-black border shadow-sm transition-all active:scale-95 ${
              showExtendedData
                ? 'bg-blue-600 text-white border-blue-600 shadow-blue-600/20'
                : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-800 hover:border-blue-400 dark:hover:border-blue-600'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{t('Розширені дані', 'Extended data')}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                showExtendedData ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>

        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            displaySensors.length === 3 ? 'lg:grid-cols-3' : 'xl:grid-cols-4'
          } gap-4 w-full`}
        >
          {displaySensors.map(renderCard)}
        </div>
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
