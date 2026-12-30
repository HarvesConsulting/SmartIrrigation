import React, { useEffect, useId, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  Battery,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudRain,
  Compass,
  Droplets,
  EyeOff,
  FlaskConical,
  Settings,
  SlidersHorizontal,
  Timer,
  Waves,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type {
  BatteryEvaluation,
  IrrigationForecastResult,
  IrrigationRecommendationResult,
  MoistureEvaluation,
  MoistureState,
  MultiSensorChartDataPoint,
  SectorIrrigationSummary,
  SensorCalibration,
  SparklinePoint,
} from '../types';
import { evaluateMoisture, getDefaultDryWetAdc } from '../utils/moistureModel';
import { BATTERY_CORRECTION, evaluateStationBattery } from '../utils/batteryUtils';
import { useLanguage } from '../contexts/LanguageContext';
import {
  getLocalizedBatteryStatus,
  getLocalizedSoilName,
  getLocalizedStageName,
} from '../utils/i18nHelpers';
import {
  detectRecentIrrigationReaction,
  evaluateIrrigationDecision,
  formatFieldCardHeading,
  getFarmerStatusLabel,
  type IrrigationDecisionCode,
  type IrrigationDecisionSummary,
  type StationSortMode,
} from '../utils/irrigationDecision';
import {
  classifyMoistureChangeRate,
  type MoistureChangeRateInfo,
} from '../utils/moistureTrend';

const EXTENDED_DATA_STORAGE_KEY = 'smart_irrigation_extended_data_v1';

interface CurrentStatusProps {
  lastUpdated: Date | null;
  latestDataPoint: MultiSensorChartDataPoint | null;
  lastPoints: MultiSensorChartDataPoint[];
  activeSensors: string[];
  displaySensors: string[];
  totalSensorCount?: number;
  colors: string[];
  preIrrigationThresholds?: Record<string, number>;
  sensorLabels: Record<string, string>;
  sensorCalibrations?: Record<string, SensorCalibration>;
  forecastsBySensor?: Record<string, IrrigationForecastResult>;
  irrigationRecommendationsBySensor?: Record<string, IrrigationRecommendationResult>;
  sectorIrrigationSummary?: {
    sectors: SectorIrrigationSummary[];
    totalFarmVolumeM3: number | null;
    sharedSectorCount: number;
  };
  sparkline24hBySensor?: Record<string, SparklinePoint[]>;
  recent24hPointsBySensor?: Record<string, SparklinePoint[]>;
  sparklinePeriodLabel?: string;
  sparklineWindowMs?: { startMs: number; endMs: number } | null;
  errorSensors?: Set<string>;
  offlineSensors?: Set<string>;
  batteryDisconnectedSensors?: Set<string>;
  sortMode?: StationSortMode;
  onToggleSortMode?: () => void;
  onOpenSensorConfig?: (sensorName: string) => void;
  onSensorFocus?: (sensorName: string) => void;
  onResetView?: () => void;
  onClearFilter?: () => void;
  onStartGuide?: () => void;
  isGrid?: boolean;
  isDemoMode?: boolean;
}

const formatDecimal = (value: number, lang: 'ua' | 'en', digits = 1): string => {
  const fixed = value.toFixed(digits);
  return lang === 'ua' ? fixed.replace('.', ',') : fixed;
};

const BatteryCompact: React.FC<{ info: BatteryEvaluation }> = ({ info }) => {
  const { lang, t } = useLanguage();
  const { percent, status, correctedVoltage, receivedVoltage, legacyBattery, isUncalibrated } = info;
  const localizedStatus = getLocalizedBatteryStatus(status, lang);

  const getTextClass = () => {
    switch (status) {
      case 'normal':
        return 'text-emerald-700 dark:text-emerald-400';
      case 'sufficient':
        return 'text-green-700 dark:text-green-400';
      case 'low':
        return 'text-amber-700 dark:text-amber-400';
      case 'critical':
        return 'text-red-600 dark:text-red-400';
      default:
        return 'text-gray-400 dark:text-gray-500';
    }
  };

  const getBatteryIcon = () => {
    if (status === 'disconnected' || status === 'unknown' || percent === null) {
      return <Battery className="w-3.5 h-3.5 text-gray-400 shrink-0" />;
    }
    if (status === 'normal') return <BatteryFull className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    if (status === 'sufficient') return <BatteryMedium className="w-3.5 h-3.5 text-green-600 dark:text-green-400 shrink-0" />;
    if (status === 'low') return <BatteryLow className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />;
    return <Battery className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />;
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
        isUncalibrated ? t(' (Некалібрований)', ' (Uncalibrated)') : ''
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
      className="inline-flex items-center gap-1 tabular-nums shrink-0"
      title={tooltipLines.join('\n')}
    >
      {getBatteryIcon()}
      {percent !== null && status !== 'disconnected' && status !== 'unknown' ? (
        <span className={`text-xs font-bold whitespace-nowrap ${getTextClass()}`}>
          {percent}%
        </span>
      ) : (
        <span className="text-[11px] font-semibold text-gray-400 dark:text-gray-500 whitespace-nowrap">
          —
        </span>
      )}
    </div>
  );
};

const TempTrendArrow: React.FC<{ current: number; previous: number | undefined }> = ({
  current,
  previous,
}) => {
  if (previous === undefined || isNaN(previous)) return null;
  const diff = current - previous;
  const absDiff = Math.abs(diff);
  if (absDiff < 0.1) return null;

  const isUp = diff > 0;
  return (
    <svg
      viewBox="0 0 24 24"
      className={`w-3.5 h-3.5 shrink-0 ${isUp ? 'text-orange-500' : 'text-sky-500 rotate-180'}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="3.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m18 15-6-6-6 6" />
    </svg>
  );
};

const DecisionIcon: React.FC<{ code: IrrigationDecisionCode }> = ({ code }) => {
  switch (code) {
    case 'irrigate_now':
      return <Droplets className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />;
    case 'prepare':
      return <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
    case 'overwet':
      return <Waves className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
    case 'no_irrigation':
      return <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    case 'offline':
      return <EyeOff className="w-4 h-4 text-gray-500 dark:text-gray-400 shrink-0" />;
    case 'sensor_issue':
    default:
      return <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
  }
};

const getSparklineStrokeColor = (code: IrrigationDecisionCode) => {
  switch (code) {
    case 'irrigate_now':
      return '#dc2626';
    case 'prepare':
      return '#d97706';
    case 'no_irrigation':
      return '#16a34a';
    case 'overwet':
      return '#0284c7';
    default:
      return '#9ca3af';
  }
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

/**
 * 4-zone semicircular speedometer moisture gauge
 * (Сухо 25% | Нестача 25% | Оптимум: світло-зелена 15% + темно-зелена 15% | Надлишок 20%)
 * with a rotating speedometer needle for current moisture and a radial threshold divider +
 * pointer & hover tooltip placed at the exact midpoint of the optimal green zone (65%).
 */
const THRESHOLD_MARKER_PCT = 65; // Exact midpoint of the 50%..80% optimal green zone

const GAUGE_CX = 110;
const GAUGE_CY = 104;
const GAUGE_R = 74;
const GAUGE_STROKE = 14;

const polarToCartesian = (cx: number, cy: number, r: number, angleDeg: number) => {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy - r * Math.sin(rad),
  };
};

const describeSpeedometerArc = (startPct: number, endPct: number, r: number = GAUGE_R): string => {
  const startAngle = 180 - (startPct / 100) * 180;
  const endAngle = 180 - (endPct / 100) * 180;
  const start = polarToCartesian(GAUGE_CX, GAUGE_CY, r, startAngle);
  const end = polarToCartesian(GAUGE_CX, GAUGE_CY, r, endAngle);
  const largeArc = endPct - startPct > 50 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
};

interface GaugeForecastTooltipData {
  trend: MoistureChangeRateInfo;
  whenLabel: string | null;
  nextIrrigationDate: string | null;
  isForecastDateUndetermined: boolean;
  forecastUnavailableReason: string;
  decisionCode: IrrigationDecisionCode;
  decisionSubtitle: string;
  irrRec: IrrigationRecommendationResult | null;
  hasActiveUnifiedNorm: boolean;
  missingAreaOrFlow: boolean;
  matchingSector?: SectorIrrigationSummary;
  forecastEffectiveRainMm: number;
  onOpenSensorConfig?: () => void;
}

const formatShortIsoDate = (isoDate: string, lang: 'ua' | 'en'): string | null => {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [, y, mo, d] = m;
  if (lang === 'en') {
    try {
      return new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d))).toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        timeZone: 'UTC',
      });
    } catch {
      return `${d}.${mo}`;
    }
  }
  return `${d}.${mo}`;
};

const MoistureRateGlyph: React.FC<{
  kind: MoistureChangeRateInfo['kind'];
  decisionCode: IrrigationDecisionCode;
  clipId: string;
  compact?: boolean;
}> = ({ kind, decisionCode, clipId, compact = false }) => {
  const prefersReducedMotion = useReducedMotion();

  if (kind === 'unavailable') return null;

  if (kind === 'rising_fast') {
    return (
      <svg
        viewBox="0 0 36 22"
        className={`${compact ? 'w-4 h-4' : 'w-8 h-5'} text-sky-600 dark:text-sky-400 overflow-visible shrink-0`}
        aria-hidden="true"
      >
        <motion.g
          animate={
            prefersReducedMotion
              ? undefined
              : { y: [2.5, -2.5, 2.5], opacity: [0.45, 1, 0.45] }
          }
          transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path
            d="M11 11.5 L18 4.5 L25 11.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </motion.g>
        <motion.g
          animate={
            prefersReducedMotion
              ? undefined
              : { y: [3.5, -1.5, 3.5], opacity: [0.25, 0.85, 0.25] }
          }
          transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut', delay: 0.2 }}
        >
          <path
            d="M13 17.5 L18 12.5 L23 17.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </motion.g>
      </svg>
    );
  }

  if (kind === 'falling_fast') {
    const colorClass =
      decisionCode === 'irrigate_now'
        ? 'text-red-600 dark:text-red-400'
        : 'text-amber-600 dark:text-amber-400';

    return (
      <svg
        viewBox="0 0 36 22"
        className={`${compact ? 'w-4 h-4' : 'w-8 h-5'} ${colorClass} overflow-visible shrink-0`}
        aria-hidden="true"
      >
        <motion.g
          animate={
            prefersReducedMotion
              ? undefined
              : { y: [-3.5, 1.5, -3.5], opacity: [0.25, 0.85, 0.25] }
          }
          transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
        >
          <path
            d="M13 4.5 L18 9.5 L23 4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </motion.g>
        <motion.g
          animate={
            prefersReducedMotion
              ? undefined
              : { y: [-2.5, 2.5, -2.5], opacity: [0.45, 1, 0.45] }
          }
          transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut', delay: 0.2 }}
        >
          <path
            d="M11 10.5 L18 17.5 L25 10.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </motion.g>
      </svg>
    );
  }

  // 'slow' — smooth animated horizontal sine wave
  const waveColorClass =
    decisionCode === 'overwet'
      ? 'text-sky-600 dark:text-sky-400'
      : 'text-emerald-600 dark:text-emerald-400';

  return (
    <svg
      viewBox="0 0 40 20"
      className={`${compact ? 'w-5 h-3.5' : 'w-10 h-5'} ${waveColorClass} overflow-hidden shrink-0`}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="2" y="0" width="36" height="20" rx="4" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <motion.path
          d="M -18 10 Q -13.5 4.5 -9 10 T 0 10 T 9 10 T 18 10 T 27 10 T 36 10 T 45 10 T 54 10"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          animate={prefersReducedMotion ? undefined : { x: [0, 18] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'linear' }}
        />
      </g>
    </svg>
  );
};

const MoistureZoneScale: React.FC<{
  sensorKey: string;
  evaluation: MoistureEvaluation;
  decision: IrrigationDecisionSummary;
  preIrrAw: number;
  currentValueLabel: string;
  isUnavailable: boolean;
  tooltipData: GaugeForecastTooltipData;
}> = ({
  sensorKey,
  evaluation,
  decision,
  preIrrAw,
  currentValueLabel,
  isUnavailable,
  tooltipData,
}) => {
  const { lang, t } = useLanguage();
  const [isHovered, setIsHovered] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const isAgronomic = evaluation.mode === 'agronomic';
  const showTooltip = isHovered || isPinned;

  useEffect(() => {
    if (!isPinned) return;
    const handleDismiss = (e: KeyboardEvent | MouseEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === 'Escape') setIsPinned(false);
      } else {
        setIsPinned(false);
      }
    };
    window.addEventListener('keydown', handleDismiss);
    window.addEventListener('click', handleDismiss);
    return () => {
      window.removeEventListener('keydown', handleDismiss);
      window.removeEventListener('click', handleDismiss);
    };
  }, [isPinned]);

  const computePointerPct = (): number | null => {
    if (isUnavailable) return null;

    // 4 zones along 0..100%:
    // [0..25] Red (Dry), [25..50] Amber (Wilting), [50..80] Emerald (Optimal, midpoint 65% = pre-irrigation threshold), [80..100] Sky (Excess)
    if (isAgronomic) {
      const aw = evaluation.awPercent;
      if (aw === null) return null;
      const thr = Math.max(15, Math.min(92, preIrrAw));

      if (decision.code === 'overwet') {
        if (evaluation.vwc !== null && evaluation.soilThresholds) {
          const span = Math.max(1, evaluation.soilThresholds.sat - evaluation.soilThresholds.fc);
          const ratio = Math.max(0.1, Math.min(1, (evaluation.vwc - evaluation.soilThresholds.fc) / span));
          return 81 + ratio * 17;
        }
        return 90;
      }

      if (aw >= thr) {
        const ratio = Math.max(0, Math.min(1, (aw - thr) / Math.max(1, 100 - thr)));
        return THRESHOLD_MARKER_PCT + ratio * (79.5 - THRESHOLD_MARKER_PCT);
      }

      if (aw <= 15) {
        const ratio = Math.max(0, Math.min(1, aw / 15));
        return 2 + ratio * 22.5;
      }

      if (thr > 50) {
        if (aw <= 50) {
          const ratio = (aw - 15) / 35;
          return 25 + ratio * 24.5;
        }
        const ratio = (aw - 50) / Math.max(1, thr - 50);
        return 50 + ratio * (THRESHOLD_MARKER_PCT - 50.5);
      }

      const ratio = (aw - 15) / Math.max(1, thr - 15);
      return 25 + ratio * (THRESHOLD_MARKER_PCT - 25.5);
    }

    // Relative mode (0..100 index)
    const idx = evaluation.index;
    if (idx === null) return null;
    const relThr = Math.max(15, Math.min(80, decision.relativeThreshold ?? 70));

    if (decision.code === 'overwet' || idx > 80) {
      const ratio = Math.max(0, Math.min(1, (idx - 80) / 20));
      return 81 + ratio * 17;
    }

    if (idx >= relThr) {
      const upperOpt = Math.max(relThr + 5, 80);
      const ratio = Math.max(0, Math.min(1, (idx - relThr) / (upperOpt - relThr)));
      return THRESHOLD_MARKER_PCT + ratio * (79.5 - THRESHOLD_MARKER_PCT);
    }

    if (idx <= 25) {
      const ratio = Math.max(0, Math.min(1, idx / 25));
      return 2 + ratio * 22.5;
    }

    if (relThr > 50) {
      if (idx <= 50) {
        const ratio = (idx - 25) / 25;
        return 25 + ratio * 24.5;
      }
      const ratio = (idx - 50) / Math.max(1, relThr - 50);
      return 50 + ratio * (THRESHOLD_MARKER_PCT - 50.5);
    }

    const ratio = (idx - 25) / Math.max(1, relThr - 25);
    return 25 + ratio * (THRESHOLD_MARKER_PCT - 25.5);
  };

  const pointerPct = computePointerPct();
  const needleRotationDeg = pointerPct !== null ? -90 + (pointerPct / 100) * 180 : -90;

  const accentHex = isUnavailable
    ? '#9ca3af'
    : decision.code === 'irrigate_now'
    ? '#dc2626'
    : decision.code === 'prepare'
    ? '#d97706'
    : decision.code === 'overwet'
    ? '#0284c7'
    : '#10b981';

  const thresholdDisplay = isAgronomic
    ? `${Math.round(preIrrAw)}%`
    : String(decision.relativeThreshold ?? 70);

  const currentTooltipText = `${t('Поточна вологість', 'Current moisture')}: ${currentValueLabel}`;

  const reactId = useId();
  const safeId = `${sensorKey.replace(/[^a-zA-Z0-9_-]/g, '_')}-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const maskId = `speedo-mask-${safeId}`;
  const waveClipId = `wave-clip-${safeId}`;
  const waveClipCompactId = `wave-clip-sm-${safeId}`;

  // Threshold marker geometry at 65% (63 deg from +X axis)
  const thrAngle = 180 - (THRESHOLD_MARKER_PCT / 100) * 180;
  const thrInner = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R - GAUGE_STROKE / 2 - 2.5, thrAngle);
  const thrOuter = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R + GAUGE_STROKE / 2 + 2.5, thrAngle);

  // Small inward-pointing triangle right outside the arc at 65%
  const tipPt = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R + GAUGE_STROKE / 2 + 3.5, thrAngle);
  const baseLeftPt = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R + GAUGE_STROKE / 2 + 10.5, thrAngle + 3.2);
  const baseRightPt = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R + GAUGE_STROKE / 2 + 10.5, thrAngle - 3.2);
  const labelPt = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R + GAUGE_STROKE / 2 + 19.5, thrAngle);

  // Subtle dial ticks at zone boundaries
  const tickPcts = [0, 25, 50, 80, 100];

  // Full 180-degree mask path (two 90-deg arcs to avoid 180-deg SVG ambiguity)
  const fullMaskPath = `M ${GAUGE_CX - GAUGE_R} ${GAUGE_CY} A ${GAUGE_R} ${GAUGE_R} 0 0 1 ${GAUGE_CX} ${
    GAUGE_CY - GAUGE_R
  } A ${GAUGE_R} ${GAUGE_R} 0 0 1 ${GAUGE_CX + GAUGE_R} ${GAUGE_CY}`;

  const {
    trend,
    whenLabel,
    nextIrrigationDate,
    isForecastDateUndetermined,
    forecastUnavailableReason,
    decisionCode,
    decisionSubtitle,
    irrRec,
    hasActiveUnifiedNorm,
    missingAreaOrFlow,
    matchingSector,
    forecastEffectiveRainMm,
    onOpenSensorConfig,
  } = tooltipData;

  const formattedShortDate = nextIrrigationDate
    ? formatShortIsoDate(nextIrrigationDate, lang)
    : null;
  const showShortDateSuffix = Boolean(
    formattedShortDate &&
      whenLabel &&
      !whenLabel.includes(formattedShortDate) &&
      decisionCode !== 'irrigate_now'
  );

  const handleToggleTooltip = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsPinned((prev) => !prev);
  };

  return (
    <div
      className={`relative w-full flex flex-col items-center select-none pt-0.5 ${
        isUnavailable ? 'opacity-45' : ''
      }`}
      aria-label={t('Шкала рівня вологості ґрунту у вигляді спідометра', 'Soil moisture speedometer gauge')}
    >
      <div
        className="relative w-full max-w-[232px] flex flex-col items-center"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* Animated Moisture Change-Rate Indicator directly above the speedometer needle */}
        {trend.kind !== 'unavailable' && (
          <button
            type="button"
            onClick={handleToggleTooltip}
            onFocus={() => setIsHovered(true)}
            onBlur={() => setIsHovered(false)}
            aria-expanded={showTooltip}
            aria-label={`${trend.title}. ${t(
              'Наведіть або натисніть для прогнозу дати та норми поливу',
              'Hover or tap for forecasted irrigation date and norm'
            )}`}
            className="relative z-10 -mb-2.5 inline-flex items-center justify-center min-w-[44px] min-h-[28px] px-2 py-0.5 rounded-lg hover:bg-gray-100/90 dark:hover:bg-gray-800/80 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 cursor-pointer"
          >
            <MoistureRateGlyph
              kind={trend.kind}
              decisionCode={decisionCode}
              clipId={waveClipId}
            />
          </button>
        )}

        <svg
          viewBox="0 0 220 118"
          className="w-full h-auto block overflow-visible"
          role="img"
          aria-label={currentTooltipText}
        >
          <defs>
            <mask id={maskId}>
              <path
                d={fullMaskPath}
                fill="none"
                stroke="white"
                strokeWidth={GAUGE_STROKE}
                strokeLinecap="round"
              />
            </mask>
          </defs>

          {/* Subtle base track */}
          <path
            d={fullMaskPath}
            fill="none"
            strokeWidth={GAUGE_STROKE}
            strokeLinecap="round"
            className="stroke-gray-200 dark:stroke-gray-800"
          />

          {/* 5 color zones masked with rounded outer caps and razor-sharp internal joins */}
          <g mask={`url(#${maskId})`}>
            {/* 0..25% Red (Dry) — extended slightly past 0% to fill the rounded left cap */}
            <path
              d={describeSpeedometerArc(-6, 25.4)}
              fill="none"
              stroke="#ef4444"
              strokeWidth={GAUGE_STROKE + 1}
              strokeLinecap="butt"
              opacity={0.92}
            />
            {/* 25..50% Amber (Deficit) */}
            <path
              d={describeSpeedometerArc(25, 50.4)}
              fill="none"
              stroke="#fbbf24"
              strokeWidth={GAUGE_STROKE + 1}
              strokeLinecap="butt"
              opacity={0.95}
            />
            {/* 50..65% Lighter Emerald (Optimal left of threshold) */}
            <path
              d={describeSpeedometerArc(50, 65.4)}
              fill="none"
              stroke="#6ee7b7"
              strokeWidth={GAUGE_STROKE + 1}
              strokeLinecap="butt"
            />
            {/* 65..80% Darker Emerald (Optimal right of threshold) */}
            <path
              d={describeSpeedometerArc(65, 80.4)}
              fill="none"
              stroke="#10b981"
              strokeWidth={GAUGE_STROKE + 1}
              strokeLinecap="butt"
              opacity={0.95}
            />
            {/* 80..100% Sky Blue (Overwet) — extended slightly past 100% to fill the rounded right cap */}
            <path
              d={describeSpeedometerArc(80, 106)}
              fill="none"
              stroke="#0ea5e9"
              strokeWidth={GAUGE_STROKE + 1}
              strokeLinecap="butt"
              opacity={0.92}
            />
          </g>

          {/* Subtle inner dial graduation ticks */}
          <g className="stroke-gray-400/55 dark:stroke-gray-500/60" strokeWidth={1.25} strokeLinecap="round">
            {tickPcts.map((pct) => {
              const ang = 180 - (pct / 100) * 180;
              const p1 = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R - GAUGE_STROKE / 2 - 3.5, ang);
              const p2 = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R - GAUGE_STROKE / 2 - 7.5, ang);
              return (
                <line
                  key={pct}
                  x1={p1.x.toFixed(2)}
                  y1={p1.y.toFixed(2)}
                  x2={p2.x.toFixed(2)}
                  y2={p2.y.toFixed(2)}
                />
              );
            })}
          </g>

          {/* Pre-irrigation threshold radial divider at 65% (midpoint of green zone) */}
          <g className="cursor-pointer" onClick={handleToggleTooltip}>
            {/* Contrasting casing */}
            <line
              x1={thrInner.x.toFixed(2)}
              y1={thrInner.y.toFixed(2)}
              x2={thrOuter.x.toFixed(2)}
              y2={thrOuter.y.toFixed(2)}
              strokeWidth={4}
              strokeLinecap="round"
              className="stroke-white dark:stroke-gray-900"
            />
            {/* Crisp dividing line */}
            <line
              x1={thrInner.x.toFixed(2)}
              y1={thrInner.y.toFixed(2)}
              x2={thrOuter.x.toFixed(2)}
              y2={thrOuter.y.toFixed(2)}
              strokeWidth={2}
              strokeLinecap="round"
              className="stroke-gray-900 dark:stroke-white"
            />
            {/* Inward-pointing arrow on outer rim */}
            <polygon
              points={`${tipPt.x.toFixed(1)},${tipPt.y.toFixed(1)} ${baseLeftPt.x.toFixed(1)},${baseLeftPt.y.toFixed(1)} ${baseRightPt.x.toFixed(1)},${baseRightPt.y.toFixed(1)}`}
              className="fill-gray-800 dark:fill-gray-200"
            />
            {/* Threshold numeric value */}
            <text
              x={labelPt.x.toFixed(1)}
              y={labelPt.y.toFixed(1)}
              textAnchor="start"
              dominantBaseline="central"
              className="fill-gray-700 dark:fill-gray-300 text-[10.5px] font-bold"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {thresholdDisplay}
            </text>
          </g>

          {/* Rotating speedometer needle */}
          {pointerPct !== null && (
            <g
              className="cursor-pointer"
              onClick={handleToggleTooltip}
              style={{
                transformOrigin: `${GAUGE_CX}px ${GAUGE_CY}px`,
                transform: `rotate(${needleRotationDeg.toFixed(2)}deg)`,
                transition: 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              {/* Soft needle shadow / casing for legibility across colored segments */}
              <polygon
                points={`${GAUGE_CX},${GAUGE_CY - (GAUGE_R - 4)} ${GAUGE_CX - 3.6},${GAUGE_CY + 7} ${GAUGE_CX + 3.6},${GAUGE_CY + 7}`}
                className="fill-gray-900 dark:fill-white stroke-white dark:stroke-gray-900"
                strokeWidth={1.2}
                strokeLinejoin="round"
              />
            </g>
          )}

          {/* Central pivot hub */}
          <circle
            cx={GAUGE_CX}
            cy={GAUGE_CY}
            r={8}
            className="fill-gray-900 dark:fill-white stroke-white dark:stroke-gray-900"
            strokeWidth={2}
          />
          <circle cx={GAUGE_CX} cy={GAUGE_CY} r={3.5} fill={accentHex} />
        </svg>

        {/* Rich Hover / Tap Popover: Dynamics, Forecasted Irrigation Date, Norm, Volume & Duration */}
        {showTooltip && (
          <div
            role="tooltip"
            onClick={(e) => e.stopPropagation()}
            className="absolute top-[30px] left-1/2 -translate-x-1/2 z-40 w-[264px] max-w-[calc(100vw-2.5rem)] rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-xl p-3 text-left text-xs space-y-2 tabular-nums"
          >
            {/* Dynamics Header */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <MoistureRateGlyph
                  kind={trend.kind}
                  decisionCode={decisionCode}
                  clipId={waveClipCompactId}
                  compact
                />
                <span className="font-bold text-gray-900 dark:text-white leading-tight">
                  {trend.title}
                </span>
              </div>
              {trend.deltaDisplay && (
                <span className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 whitespace-nowrap shrink-0">
                  {trend.deltaDisplay}
                </span>
              )}
            </div>

            {decisionCode === 'offline' || decisionCode === 'sensor_issue' ? (
              <p className="text-[11px] text-gray-600 dark:text-gray-400 leading-snug pt-1.5 border-t border-gray-100 dark:border-gray-800">
                {decisionSubtitle}
              </p>
            ) : (
              <>
                {/* Forecasted Irrigation Date */}
                <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400">
                      <CalendarClock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      {t('Прогноз поливу', 'Forecasted irrigation')}
                    </span>
                    <span
                      className={`font-black text-right ${
                        decisionCode === 'irrigate_now'
                          ? 'text-red-600 dark:text-red-400'
                          : decisionCode === 'prepare'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-gray-900 dark:text-white'
                      }`}
                    >
                      {!isForecastDateUndetermined && whenLabel
                        ? whenLabel
                        : t('Не визначено', 'Undetermined')}
                      {showShortDateSuffix && (
                        <span className="font-semibold text-gray-500 dark:text-gray-400">
                          {' '}· {formattedShortDate}
                        </span>
                      )}
                    </span>
                  </div>
                  {isForecastDateUndetermined && (
                    <p className="text-[10px] text-gray-500 dark:text-gray-400 leading-snug">
                      {forecastUnavailableReason}
                    </p>
                  )}
                </div>

                {/* Recommended Irrigation Norm, Volume & Duration (Single Source of Truth) */}
                <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-1.5">
                  {matchingSector?.configurationConflict ? (
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 leading-snug">
                        {matchingSector.configurationWarningUk}
                      </p>
                      {onOpenSensorConfig && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsPinned(false);
                            onOpenSensorConfig();
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          <Settings className="w-3 h-3" />
                          {t('Виправити налаштування', 'Fix settings')}
                        </button>
                      )}
                    </div>
                  ) : hasActiveUnifiedNorm && irrRec ? (
                    <>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] text-gray-500 dark:text-gray-400">
                          {irrRec.status === 'manual_norm'
                            ? t('Ручна норма', 'Manual norm')
                            : t('Норма поливу', 'Irrigation norm')}
                        </span>
                        <span className="font-black text-red-700 dark:text-red-400">
                          {formatDecimal(irrRec.irrigationM3Ha!, lang)} {t('м³/га', 'm³/ha')}
                          {irrRec.grossMm !== null && (
                            <span className="font-semibold text-gray-500 dark:text-gray-400">
                              {' '}({formatDecimal(irrRec.grossMm, lang)} {t('мм', 'mm')})
                            </span>
                          )}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div>
                          <div className="text-[10px] text-gray-500 dark:text-gray-400">
                            {matchingSector?.isSharedSector
                              ? t('Об’єм сектора', 'Sector volume')
                              : t('Об’єм води', 'Water volume')}
                          </div>
                          <div className="font-bold text-gray-900 dark:text-white">
                            {irrRec.totalVolumeM3 !== null
                              ? `${formatDecimal(irrRec.totalVolumeM3, lang)} ${t('м³', 'm³')}`
                              : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-gray-500 dark:text-gray-400">
                            {t('Тривалість', 'Duration')}
                          </div>
                          <div className="font-bold text-blue-700 dark:text-blue-400">
                            {irrRec.durationFormattedUk ?? '—'}
                          </div>
                        </div>
                      </div>

                      {irrRec.isIndicative && (
                        <p className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 dark:text-amber-300 leading-snug">
                          <FlaskConical className="w-3 h-3 shrink-0" />
                          {t('Орієнтовно: калібрування не підтверджено', 'Indicative: calibration unverified')}
                        </p>
                      )}

                      {missingAreaOrFlow && onOpenSensorConfig && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsPinned(false);
                            onOpenSensorConfig();
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          <Settings className="w-3 h-3" />
                          {t('Вказати площу та витрату', 'Set area & flow rate')}
                        </button>
                      )}
                    </>
                  ) : irrRec?.status === 'no_deficit' ? (
                    <div className="space-y-0.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] text-gray-500 dark:text-gray-400">
                          {t('Норма поливу', 'Irrigation norm')}
                        </span>
                        <span className="font-black text-emerald-700 dark:text-emerald-400">
                          0 {t('м³/га', 'm³/ha')}
                        </span>
                      </div>
                      {(irrRec.potentialIrrigationM3Ha ?? 0) > 0 && (
                        <p className="text-[10px] text-gray-500 dark:text-gray-400 leading-snug">
                          {t('Потенційно до FC:', 'Potential to FC:')}{' '}
                          {formatDecimal(irrRec.potentialIrrigationM3Ha ?? 0, lang)} {t('м³/га', 'm³/ha')}
                        </p>
                      )}
                    </div>
                  ) : decisionCode === 'irrigate_now' ? (
                    <div className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] text-gray-500 dark:text-gray-400">
                          {t('Норма поливу', 'Irrigation norm')}
                        </span>
                        <span className="font-bold text-red-700 dark:text-red-400">
                          {t('Не визначено', 'Unavailable')}
                        </span>
                      </div>
                      {irrRec?.reasonUk && (
                        <p className="text-[10px] text-gray-500 dark:text-gray-400 leading-snug">
                          {irrRec.reasonUk}
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>

                {/* Threshold & Forecast Effective Rain */}
                <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-1 text-[10px] text-gray-500 dark:text-gray-400">
                  <div className="flex items-center justify-between gap-2">
                    <span>{t('Передполивний поріг', 'Pre-irrigation threshold')}</span>
                    <strong className="text-gray-800 dark:text-gray-200">
                      {thresholdDisplay}
                      {isAgronomic && evaluation.thresholdVwc != null
                        ? ` (${formatDecimal(evaluation.thresholdVwc, lang)}% VWC)`
                        : ''}
                    </strong>
                  </div>
                  {forecastEffectiveRainMm > 0 && (
                    <div className="flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-300">
                      <CloudRain className="w-3 h-3 shrink-0" />
                      <span>
                        {t(
                          `Ефективні опади за прогнозом: +${formatDecimal(forecastEffectiveRainMm, lang)} мм`,
                          `Forecast effective rain: +${formatDecimal(forecastEffectiveRainMm, lang)} mm`
                        )}
                      </span>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Always-visible moisture & threshold caption so mobile users never rely on hover */}
      <div className="mt-0.5 flex items-center justify-center gap-2 text-[11px] font-medium text-gray-500 dark:text-gray-400 tabular-nums">
        <span>
          {isAgronomic ? t('Доступна вода', 'Available water') : t('Індекс вологості', 'Moisture index')}:{' '}
          <strong className="font-black text-gray-900 dark:text-white">{currentValueLabel}</strong>
        </span>
        <span aria-hidden="true" className="text-gray-300 dark:text-gray-700">·</span>
        <span>
          {t('Поріг', 'Thr.')}:{' '}
          <strong className="font-bold text-gray-700 dark:text-gray-200">{thresholdDisplay}</strong>
        </span>
      </div>
    </div>
  );
};

const CompactSparkline: React.FC<{
  sensorKey: string;
  points: SparklinePoint[];
  decisionCode: IrrigationDecisionCode;
  isAgronomic: boolean;
  threshold?: number | null;
  windowMs?: { startMs: number; endMs: number } | null;
}> = ({ sensorKey, points, decisionCode, isAgronomic, threshold, windowMs }) => {
  const { t } = useLanguage();
  const strokeColor = getSparklineStrokeColor(decisionCode);
  const gradientId = `spark-card-${sensorKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

  if (points.length < 2) {
    return (
      <div className="h-9 w-full rounded-xl bg-gray-50/80 dark:bg-gray-800/40 border border-gray-100 dark:border-gray-800/80 flex items-center justify-center">
        <span className="text-[10px] font-medium text-gray-400 dark:text-gray-500">
          {t('Недостатньо точок за період', 'Not enough points for period')}
        </span>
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
  const H = 36;
  const padX = 4;
  const padY = 4;
  const plotW = W - padX * 2;
  const plotH = H - padY * 2;

  const toX = (ts: number) =>
    padX + Math.max(0, Math.min(1, (ts - windowStart) / timeSpan)) * plotW;
  const toY = (val: number) =>
    padY + (1 - Math.max(0, Math.min(1, (val - domainMin) / ySpan))) * plotH;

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

  return (
    <div className="relative h-9 w-full rounded-xl bg-gray-50/90 dark:bg-gray-800/45 border border-gray-100 dark:border-gray-800/80 overflow-hidden">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-full block">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.2" />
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
            strokeOpacity={0.5}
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
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>

      <span
        className="absolute w-2 h-2 rounded-full ring-2 ring-white dark:ring-gray-900 pointer-events-none -translate-x-1/2 -translate-y-1/2"
        style={{
          left: `${lastXPct}%`,
          top: `${lastYPct}%`,
          backgroundColor: strokeColor,
        }}
      />
    </div>
  );
};

const CurrentStatus: React.FC<CurrentStatusProps> = ({
  latestDataPoint,
  lastPoints,
  activeSensors,
  displaySensors,
  totalSensorCount,
  preIrrigationThresholds,
  sensorLabels,
  sensorCalibrations,
  forecastsBySensor,
  irrigationRecommendationsBySensor,
  sectorIrrigationSummary,
  sparkline24hBySensor,
  recent24hPointsBySensor,
  sparklinePeriodLabel,
  sparklineWindowMs,
  errorSensors,
  offlineSensors,
  batteryDisconnectedSensors,
  sortMode = 'priority',
  onToggleSortMode,
  onOpenSensorConfig,
  onSensorFocus,
  onResetView,
  onClearFilter,
  onStartGuide,
  isGrid = false,
  isDemoMode = false,
}) => {
  const { lang, t } = useLanguage();
  const locale = lang === 'en' ? 'en-US' : 'uk-UA';
  const [showExtendedData, setShowExtendedData] = useState<boolean>(() => {
    try {
      return localStorage.getItem(EXTENDED_DATA_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(EXTENDED_DATA_STORAGE_KEY, showExtendedData ? 'true' : 'false');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [showExtendedData]);

  if (!latestDataPoint) return null;

  const allSelected = activeSensors.length === displaySensors.length;
  const prevDataPoint = lastPoints.length >= 2 ? lastPoints[lastPoints.length - 2] : undefined;
  const prevPrevDataPoint = lastPoints.length >= 3 ? lastPoints[lastPoints.length - 3] : undefined;

  const renderCard = (sensor: string, index: number) => {
    const rawVal = latestDataPoint[sensor];
    const rawAdc = Number(latestDataPoint[`raw_${sensor}`] ?? rawVal);

    const isMissing = isNaN(rawAdc);
    const isOffline = Boolean(isMissing || offlineSensors?.has(sensor));
    const isError = Boolean(!isOffline && errorSensors?.has(sensor));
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

    const isActive = activeSensors.includes(sensor);
    const isAgronomic = evaluation.mode === 'agronomic';
    const soilName = getLocalizedSoilName(evaluation.soilId || calibration?.soilTypeId, lang);
    const localizedStage = getLocalizedStageName(
      evaluation.cropId,
      evaluation.stageId,
      lang,
      Boolean(evaluation.isNurseryMode)
    );
    const forecast = forecastsBySensor?.[sensor];
    const irrRec = irrigationRecommendationsBySensor?.[sensor] ?? null;
    const matchingSector = sectorIrrigationSummary?.sectors.find((sec) =>
      sec.sensorKeys.includes(sensor)
    );

    const live24hPoints = recent24hPointsBySensor?.[sensor] ?? sparkline24hBySensor?.[sensor];

    const decision = evaluateIrrigationDecision({
      evaluation,
      forecast,
      irrigationRecommendation: irrRec,
      threshold,
      recentPoints: live24hPoints,
      isOffline,
      isError,
      lang,
    });

    const farmerStatusTitle = getFarmerStatusLabel(decision.code, lang);

    const { primaryTitle, sensorSubtitle } = formatFieldCardHeading({
      sensor,
      customLabel: sensorLabels[sensor],
      calibration,
      evaluation,
      lang,
    });

    const fieldAreaHa =
      typeof calibration?.irrigationSystem?.areaHa === 'number' &&
      Number.isFinite(calibration.irrigationSystem.areaHa) &&
      calibration.irrigationSystem.areaHa > 0
        ? calibration.irrigationSystem.areaHa
        : null;

    const tempValue = Number(latestDataPoint[`temp_${sensor}`]);
    const hasTemp =
      latestDataPoint[`temp_${sensor}`] !== undefined &&
      latestDataPoint[`temp_${sensor}`] !== null &&
      !isNaN(tempValue);
    const tempPrevValue = prevDataPoint ? Number(prevDataPoint[`temp_${sensor}`]) : undefined;
    const tempPrevPrevValue = prevPrevDataPoint ? Number(prevPrevDataPoint[`temp_${sensor}`]) : undefined;
    const isTempCold = !isOffline && !isError && hasTemp && tempValue < 8;

    let effectiveTempPrevValue = tempPrevValue;
    if (tempPrevValue !== undefined && tempPrevPrevValue !== undefined) {
      const diff1 = tempValue - tempPrevValue;
      const diff2 = tempValue - tempPrevPrevValue;
      if (Math.abs(diff1) < 0.2 && Math.abs(diff2) >= 0.2) {
        effectiveTempPrevValue = tempPrevPrevValue;
      }
    }

    // Sparkline points & 24h/period min–max range
    const sparkPoints = sparkline24hBySensor?.[sensor] || [];
    let rangeDisplay = '—';
    if (sparkPoints.length >= 2) {
      let minV = sparkPoints[0].value;
      let maxV = sparkPoints[0].value;
      for (let i = 1; i < sparkPoints.length; i++) {
        const v = sparkPoints[i].value;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
      const suffix = isAgronomic ? (showExtendedData ? '% VWC' : '%') : '';
      rangeDisplay = `${formatDecimal(minV, lang)}–${formatDecimal(maxV, lang)}${suffix}`;
    }

    const recentReaction =
      !isOffline && !isError && evaluation.state !== 'AIR' && evaluation.state !== 'OUT_OF_RANGE'
        ? detectRecentIrrigationReaction(sparkPoints, isAgronomic, lang)
        : null;

    const awPercent = evaluation.awPercent;
    const preIrrAw = evaluation.preIrrigationAwPct ?? threshold ?? 70;
    const awBarWidth = awPercent !== null ? Math.max(0, Math.min(100, awPercent)) : 0;
    const excessAboveFcVwc =
      evaluation.vwc !== null && evaluation.soilThresholds
        ? parseFloat((evaluation.vwc - evaluation.soilThresholds.fc).toFixed(1))
        : 0;
    const isAboveFc = excessAboveFcVwc > 0.05;

    const stationStatusText = isOffline
      ? t('Офлайн', 'Offline')
      : isError
      ? t('Затримка', 'Delayed')
      : t('Онлайн', 'Online');

    const stationStatusDotClass = isOffline
      ? 'bg-gray-400'
      : isError
      ? 'bg-amber-500'
      : 'bg-emerald-500';

    const stationStatusClass = isOffline
      ? 'text-gray-500 dark:text-gray-400'
      : isError
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-emerald-700 dark:text-emerald-400';

    const compactPeriodLabel =
      !sparklinePeriodLabel || sparklinePeriodLabel === '24 год' || sparklinePeriodLabel === '24h'
        ? t('24 год', '24h')
        : sparklinePeriodLabel;

    // Primary moisture value display (strictly distinguishes Agronomic % AW vs Relative 0-100 index)
    const isReadingUnavailable =
      isOffline || isError || evaluation.state === 'AIR' || evaluation.state === 'OUT_OF_RANGE';
    const moisturePrimaryValue = isReadingUnavailable
      ? '—'
      : isAgronomic
      ? awPercent !== null
        ? `${formatDecimal(awPercent, lang)}%`
        : '—'
      : evaluation.index !== null
      ? formatDecimal(evaluation.index, lang)
      : '—';

    const moistureMetricLabel = isAgronomic
      ? t('Доступна вода', 'Available water')
      : t('Індекс вологості', 'Moisture index');

    // Effective forecast rain sum (from existing model forecastDays — zero independent calculation)
    const forecastEffectiveRainMm =
      isAgronomic && forecast && forecast.forecastDays.length > 0
        ? parseFloat(
            forecast.forecastDays
              .reduce((acc, d) => acc + (typeof d.effectiveRain === 'number' && d.effectiveRain > 0 ? d.effectiveRain : 0), 0)
              .toFixed(1)
          )
        : 0;

    // Today's ET0 & ETc from existing forecast
    const todayEt0Mm =
      isAgronomic && forecast && forecast.forecastDays.length > 0
        ? forecast.forecastDays[0].et0
        : null;
    const todayEtcMm =
      isAgronomic && forecast?.dailyEtcToday !== undefined && forecast?.dailyEtcToday !== null
        ? forecast.dailyEtcToday
        : evaluation.forecastDailyEtcMm ?? null;

    // Forecast availability reason (when no exact/approx next irrigation date can be given)
    const isForecastDateUndetermined =
      !decision.whenLabel ||
      decision.whenLabel === 'Дата поливу невизначена' ||
      decision.whenLabel === 'Irrigation date undetermined';

    const forecastUnavailableReason = (() => {
      if (!isAgronomic) {
        return t(
          'Відносний режим — перемкніть на агрономічний для прогнозу дати',
          'Relative mode — switch to agronomic mode for date forecast'
        );
      }
      if (forecast?.weatherState === 'stale') {
        return t('Погодні дані застаріли — оновіть прогноз', 'Weather data is stale — refresh forecast');
      }
      if (forecast?.weatherState === 'unavailable' || !forecast?.weatherForecastAvailable) {
        return t('Прогноз погоди тимчасово недоступний', 'Weather forecast temporarily unavailable');
      }
      return t('Недостатньо даних для прогнозу дати', 'Insufficient data to predict date');
    })();

    const missingAreaOrFlow =
      irrRec &&
      irrRec.status !== 'unavailable' &&
      (irrRec.areaHa === null || irrRec.flowM3H === null);

    // Unified norm / volume / duration details strictly from computeIrrigationRecommendation
    const hasActiveUnifiedNorm =
      decision.code === 'irrigate_now' &&
      !matchingSector?.configurationConflict &&
      irrRec !== null &&
      irrRec.status !== 'unavailable' &&
      irrRec.irrigationM3Ha !== null &&
      irrRec.irrigationM3Ha > 0;

    const moistureTrend = classifyMoistureChangeRate({
      decisionCode: decision.code,
      forecast,
      recentPoints: live24hPoints,
      isAgronomic,
      isUnavailable: isReadingUnavailable,
      lang,
    });

    const handleCardKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSensorFocus?.(sensor);
      }
    };

    return (
      <motion.div
        key={sensor}
        data-guide={isGrid && index === 0 ? 'first-field-card' : undefined}
        role="button"
        tabIndex={0}
        layout
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        onClick={() => onSensorFocus?.(sensor)}
        onKeyDown={handleCardKeyDown}
        className={`group relative hover:z-30 focus-within:z-30 flex flex-col gap-3 p-4 sm:p-5 rounded-2xl transition-all duration-150 border text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600 ${
          isGrid
            ? 'w-full min-h-[340px] bg-white dark:bg-gray-900 border-gray-200/90 dark:border-gray-800 hover:border-green-400/80 dark:hover:border-green-700 shadow-sm hover:shadow-md'
            : `flex-shrink-0 snap-center min-w-[270px] sm:min-w-[310px] ${
                isActive
                  ? 'bg-white dark:bg-gray-800 shadow-md border-green-400 dark:border-green-700 z-20'
                  : 'bg-white/75 dark:bg-gray-800/75 opacity-70 hover:opacity-100 border-gray-200 dark:border-gray-700'
              }`
        }`}
      >
        {/* 1. Header: Field & Crop, Area, Connection Status, Battery */}
        <div className="flex items-start justify-between gap-2 w-full">
          <div className="min-w-0 flex-1">
            <h2
              className={`text-[15px] sm:text-base font-bold leading-snug tracking-tight line-clamp-2 break-words ${
                isOffline ? 'text-gray-500 dark:text-gray-400' : 'text-gray-900 dark:text-white'
              }`}
              title={primaryTitle}
            >
              {primaryTitle}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-medium text-gray-500 dark:text-gray-400 tabular-nums">
              <span className="truncate">{sensorSubtitle}</span>
              <span aria-hidden="true" className="text-gray-300 dark:text-gray-600">·</span>
              <span className="truncate">{soilName}</span>
              {fieldAreaHa !== null && (
                <>
                  <span aria-hidden="true" className="text-gray-300 dark:text-gray-600">·</span>
                  <span className="font-semibold text-gray-700 dark:text-gray-200 whitespace-nowrap">
                    {formatDecimal(fieldAreaHa, lang, fieldAreaHa < 10 ? 2 : 1)} {t('га', 'ha')}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-1 shrink-0">
            <span className={`inline-flex items-center gap-1 text-[11px] font-bold whitespace-nowrap ${stationStatusClass}`}>
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${stationStatusDotClass}`} />
              {stationStatusText}
            </span>
            <BatteryCompact info={batteryInfo} />
          </div>
        </div>

        {/* 2. Primary Agronomic Status Banner */}
        <div className={`w-full rounded-xl px-3 py-2.5 ${decision.surfaceClass}`}>
          <div className="flex items-center gap-2 min-w-0">
            <DecisionIcon code={decision.code} />
            <p className={`text-sm sm:text-[15px] font-black leading-tight ${decision.titleClass}`}>
              {farmerStatusTitle}
            </p>
          </div>
        </div>

        {/* 3. Speedometer Moisture Gauge with Animated Rate-of-Change Indicator & Forecast Tooltip */}
        <div data-guide={isGrid && index === 0 ? 'speedometer-area' : undefined} className="w-full">
          <MoistureZoneScale
            sensorKey={sensor}
            evaluation={evaluation}
            decision={decision}
            preIrrAw={preIrrAw}
            currentValueLabel={moisturePrimaryValue}
            isUnavailable={isReadingUnavailable}
            tooltipData={{
              trend: moistureTrend,
              whenLabel: decision.whenLabel,
              nextIrrigationDate: forecast?.nextIrrigationDate ?? null,
              isForecastDateUndetermined,
              forecastUnavailableReason,
              decisionCode: decision.code,
              decisionSubtitle: decision.subtitle,
              irrRec,
              hasActiveUnifiedNorm,
              missingAreaOrFlow: Boolean(missingAreaOrFlow),
              matchingSector,
              forecastEffectiveRainMm,
              onOpenSensorConfig: onOpenSensorConfig
                ? () => onOpenSensorConfig(sensor)
                : undefined,
            }}
          />
        </div>

        {/* 5. Simplified Farmer Metrics Row: Available Water / Index + Soil Temperature + Daily Water Use */}
        <div className="grid grid-cols-2 gap-3 w-full pt-0.5">
          {/* Moisture Metric */}
          <div className="min-w-0 pr-2 border-r border-gray-100 dark:border-gray-800">
            <div className="text-xs font-medium text-gray-500 dark:text-gray-400 truncate">
              {moistureMetricLabel}
            </div>
            <div
              className={`mt-1 text-xl sm:text-2xl font-black leading-none tracking-tight tabular-nums ${
                isReadingUnavailable
                  ? 'text-gray-400 dark:text-gray-500'
                  : 'text-gray-900 dark:text-white'
              }`}
            >
              {moisturePrimaryValue}
            </div>
            <div className="mt-1 text-[11px] font-medium text-gray-500 dark:text-gray-400 truncate">
              {isAgronomic
                ? todayEtcMm !== null && !isReadingUnavailable
                  ? `${t('Витрата за добу', 'Daily use')}: ${formatDecimal(todayEtcMm, lang)} ${t('мм', 'mm')}`
                  : t('Запас у кореневій зоні', 'Root zone reserve')
                : t('Шкала 0–100', '0–100 scale')}
            </div>
          </div>

          {/* Soil Temperature */}
          <div className="min-w-0 pl-1">
            <div className="text-xs font-medium text-gray-500 dark:text-gray-400 truncate">
              {t('Температура ґрунту', 'Soil temperature')}
            </div>
            <div className="mt-1 flex items-center gap-1">
              {!isOffline && !isError && hasTemp ? (
                <>
                  <TempTrendArrow current={tempValue} previous={effectiveTempPrevValue} />
                  <span
                    className={`text-xl sm:text-2xl font-black leading-none tracking-tight tabular-nums ${
                      isTempCold
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-gray-900 dark:text-white'
                    }`}
                  >
                    {formatDecimal(tempValue, lang)} °C
                  </span>
                </>
              ) : (
                <span className="text-xl sm:text-2xl font-black leading-none text-gray-300 dark:text-gray-600 tabular-nums">
                  —
                </span>
              )}
            </div>
            {isTempCold ? (
              <div className="mt-1 text-[11px] font-semibold text-red-600 dark:text-red-400 truncate">
                {t('Холодний ґрунт (< 8 °C)', 'Cold soil (< 8 °C)')}
              </div>
            ) : !isOffline && !isError && hasTemp ? (
              <div className="mt-1 text-[11px] font-medium text-gray-400 dark:text-gray-500 truncate">
                {t('У зоні коренів', 'In root zone')}
              </div>
            ) : null}
          </div>
        </div>

        {/* 6. Extended Technical Data Mode ("Розширені дані") — Complete Agronomic & System Parameters */}
        {showExtendedData && (
          <div className="w-full pt-3 border-t border-gray-100 dark:border-gray-800 space-y-2.5">
            {/* Growth Stage & Wetting Response */}
            <div className="space-y-1 text-[11px] leading-snug">
              {isAgronomic && localizedStage && !isOffline && !isError && (
                <p className="text-gray-500 dark:text-gray-400">
                  {t('Фаза розвитку', 'Growth stage')}:{' '}
                  <span className="font-semibold text-gray-700 dark:text-gray-200">
                    {localizedStage}
                  </span>
                </p>
              )}
              {recentReaction && (
                <p className="font-medium text-sky-700 dark:text-sky-400 tabular-nums">
                  {recentReaction.label}
                </p>
              )}
            </div>

            {!isOffline && !isError && (
              isAgronomic &&
              evaluation.state !== 'AIR' &&
              evaluation.state !== 'OUT_OF_RANGE' &&
              awPercent !== null ? (
                <>
                  {/* Calibration Status + RAW ADC */}
                  <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      {evaluation.calibrationVerified ? (
                        <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <FlaskConical className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                      )}
                      {evaluation.calibrationVerified
                        ? t('Калібрування підтверджено', 'Calibration verified')
                        : t('Таблична модель (не підтв.)', 'Reference model (unverified)')}
                    </span>
                    <span className="font-mono text-[10px] font-semibold tabular-nums">
                      ADC {rawAdc}
                    </span>
                  </div>

                  {/* 0% PWP -> 100% FC Progress Bar */}
                  <div className="space-y-1">
                    <div className="relative h-2 w-full rounded-full bg-gray-100 dark:bg-gray-800 overflow-visible">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${getBarFillClass(
                          evaluation.state
                        )}`}
                        style={{ width: `${awBarWidth}%` }}
                      />
                      <div
                        className="absolute top-1/2 -translate-y-1/2 w-0.5 h-3.5 bg-blue-600 dark:bg-blue-400 rounded-full z-10"
                        style={{ left: `${Math.max(0, Math.min(100, preIrrAw))}%` }}
                        title={`${t('Передполивний поріг', 'Pre-irrigation threshold')}: ${preIrrAw}% AW`}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-medium text-gray-500 dark:text-gray-400 tabular-nums">
                      <span>0% PWP</span>
                      {isAboveFc ? (
                        <span className="text-sky-700 dark:text-sky-400 font-semibold">
                          +{formatDecimal(excessAboveFcVwc, lang)}% VWC {t('вище FC', 'above FC')}
                        </span>
                      ) : (
                        <span>
                          AW {formatDecimal(awPercent, lang)}% · {t('Поріг', 'Thr.')} {Math.round(preIrrAw)}%
                        </span>
                      )}
                      <span>100% FC</span>
                    </div>
                  </div>

                  {/* Technical Soil & FAO-56 Metrics Grid */}
                  <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] tabular-nums">
                    <div>
                      <div className="text-[10px] text-gray-400 dark:text-gray-500">VWC / {t('Поріг', 'Thr.')}</div>
                      <div className="font-bold text-gray-800 dark:text-gray-100">
                        {evaluation.vwc !== null ? `${formatDecimal(evaluation.vwc, lang)}%` : '—'}
                        <span className="text-gray-400 font-medium">
                          /{evaluation.thresholdVwc != null ? `${formatDecimal(evaluation.thresholdVwc, lang)}%` : '—'}
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-gray-400 dark:text-gray-500">
                        {t('Запас / Дефіцит', 'Reserve / Deficit')}
                      </div>
                      <div className="font-bold text-gray-800 dark:text-gray-100">
                        {evaluation.waterReserveMm != null
                          ? `${formatDecimal(evaluation.waterReserveMm, lang)}`
                          : '—'}
                        <span className="text-gray-400 font-medium">
                          /{irrRec?.localDeficitMm != null ? `${formatDecimal(irrRec.localDeficitMm, lang)}` : '0,0'} {t('мм', 'mm')}
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-gray-400 dark:text-gray-500">Kc / p / Zr</div>
                      <div className="font-bold text-gray-800 dark:text-gray-100">
                        {evaluation.kc !== undefined ? evaluation.kc.toFixed(2) : '—'}/
                        {evaluation.adjustedP !== undefined ? evaluation.adjustedP.toFixed(2) : '—'}/
                        {evaluation.rootDepthCm ?? '—'}
                      </div>
                    </div>
                  </div>

                  {/* ET0, ETc & Pre-Irrigation Threshold Details */}
                  {(() => {
                    const thrMode = forecast?.thresholdMode ?? evaluation.thresholdMode ?? 'static';
                    const baseAw = forecast?.baseThresholdAwPct ?? evaluation.baseThresholdAwPct;
                    const adjAw = forecast?.thresholdAwPct ?? evaluation.preIrrigationAwPct ?? preIrrAw;
                    const basePVal = forecast?.baseP ?? evaluation.baseP;
                    const adjPVal = forecast?.adjustedP ?? evaluation.adjustedP;
                    const reasonText =
                      forecast?.thresholdAdjustmentReasonUk ?? evaluation.thresholdAdjustmentReasonUk;
                    const isFallbackStatic = Boolean(
                      forecast?.thresholdFallbackToStatic ?? evaluation.thresholdFallbackToStatic
                    );
                    const modeLabel =
                      thrMode === 'dynamic'
                        ? t('Динамічний FAO-56', 'Dynamic FAO-56')
                        : thrMode === 'static'
                        ? t('Статичний FAO-56', 'Static FAO-56')
                        : t('Ручний поріг', 'Manual threshold');

                    return (
                      <div
                        className={`rounded-lg px-2.5 py-2 text-[10px] space-y-1 tabular-nums border ${
                          isFallbackStatic
                            ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-900/50'
                            : 'bg-gray-50/80 dark:bg-gray-800/50 border-gray-200/70 dark:border-gray-700/60'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-bold text-gray-700 dark:text-gray-200">
                            {modeLabel}
                          </span>
                          <span className="font-semibold text-gray-500 dark:text-gray-400">
                            ET₀:{' '}
                            <strong className="text-gray-800 dark:text-gray-100">
                              {todayEt0Mm !== null ? formatDecimal(todayEt0Mm, lang) : '—'}
                            </strong>
                            {' · '}ETc:{' '}
                            <strong className="text-gray-800 dark:text-gray-100">
                              {todayEtcMm !== null ? `${formatDecimal(todayEtcMm, lang)} ${t('мм/д', 'mm/d')}` : '—'}
                            </strong>
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-gray-600 dark:text-gray-300">
                          <span>
                            AW: <strong className="text-gray-800 dark:text-gray-100">{baseAw !== undefined ? `${Math.round(baseAw)}%` : '—'} → {Math.round(adjAw)}%</strong>
                          </span>
                          <span>
                            p: <strong className="text-gray-800 dark:text-gray-100">{basePVal !== undefined ? basePVal.toFixed(2) : '—'} → {adjPVal !== undefined ? adjPVal.toFixed(2) : '—'}</strong>
                          </span>
                        </div>
                        {reasonText && (
                          <p
                            className={`leading-snug ${
                              isFallbackStatic
                                ? 'text-amber-800 dark:text-amber-300 font-semibold'
                                : 'text-gray-500 dark:text-gray-400'
                            }`}
                          >
                            {reasonText}
                          </p>
                        )}
                      </div>
                    );
                  })()}

                  {/* Soil Hydraulic Constants & Hardware */}
                  <div className="text-[10px] text-gray-500 dark:text-gray-400 space-y-0.5 tabular-nums pt-1 border-t border-gray-100 dark:border-gray-800/80">
                    <div className="flex flex-wrap items-center justify-between gap-2">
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
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {evaluation.model} · {t('K_ґр', 'K_soil')}{' '}
                        <strong className="text-gray-700 dark:text-gray-200">
                          {evaluation.soilFactor !== undefined ? evaluation.soilFactor.toFixed(2) : '—'}
                        </strong>
                        {evaluation.cultivationType === 'greenhouse' && forecast?.greenhouseFactor !== undefined
                          ? ` · ${t('K_тепл', 'K_gh')} ${forecast.greenhouseFactor.toFixed(2)}`
                          : ''}
                      </span>
                      {batteryInfo.correctedVoltage !== null && (
                        <span>
                          {t('АКБ', 'Bat.')}{' '}
                          <strong className="text-gray-700 dark:text-gray-200">
                            {batteryInfo.correctedVoltage.toFixed(2)} {t('В', 'V')}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                (() => {
                  const defaultAdc = getDefaultDryWetAdc(evaluation.model);
                  const dryAdc = calibration?.useCustomRange ? calibration.dryAdc ?? defaultAdc.dryAdc : defaultAdc.dryAdc;
                  const wetAdc = calibration?.useCustomRange ? calibration.wetAdc ?? defaultAdc.wetAdc : defaultAdc.wetAdc;
                  const airAdc = calibration?.useCustomRange ? calibration.airAdc ?? defaultAdc.airAdc : defaultAdc.airAdc;
                  return (
                    <div className="space-y-2 text-[11px] tabular-nums">
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <div className="text-[10px] text-gray-400 dark:text-gray-500">RAW ADC</div>
                          <div className="font-bold text-gray-800 dark:text-gray-100">{rawAdc}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-gray-400 dark:text-gray-500">{t('Поріг поливу', 'Threshold')}</div>
                          <div className="font-bold text-gray-800 dark:text-gray-100">
                            {decision.relativeThreshold ?? threshold ?? 70}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-gray-400 dark:text-gray-500">{t('Датчик', 'Sensor')}</div>
                          <div className="font-bold text-gray-800 dark:text-gray-100">{evaluation.model}</div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-gray-500 dark:text-gray-400 pt-1 border-t border-gray-100 dark:border-gray-800/80">
                        <span>
                          Dry <strong className="text-gray-700 dark:text-gray-200">{dryAdc}</strong> · Wet{' '}
                          <strong className="text-gray-700 dark:text-gray-200">{wetAdc}</strong> · Air{' '}
                          <strong className="text-gray-700 dark:text-gray-200">{airAdc}</strong>
                        </span>
                        {batteryInfo.correctedVoltage !== null && (
                          <span>
                            {t('АКБ', 'Bat.')}{' '}
                            <strong className="text-gray-700 dark:text-gray-200">
                              {batteryInfo.correctedVoltage.toFixed(2)} {t('В', 'V')}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()
              )
            )}

            {/* Irrigation System Technical Breakdown (Efficiency, Wetted Fraction, Gross/Net, Confidence) */}
            {irrRec && (
              <div className="rounded-lg px-2.5 py-2 text-[10px] space-y-1.5 tabular-nums border bg-blue-50/40 dark:bg-blue-950/20 border-blue-200/70 dark:border-blue-900/50">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-bold text-gray-800 dark:text-gray-100 inline-flex items-center gap-1">
                    <Timer className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                    {t('Система зрошення та розрахунок', 'Irrigation system & breakdown')}
                  </span>
                  <span className="font-semibold text-gray-600 dark:text-gray-300">
                    η {Math.round(irrRec.efficiency * 100)}% ·{' '}
                    {irrRec.vwcCoverageBasis === 'local_wetted_zone'
                      ? `fw ${Math.round(irrRec.wettedFraction * 100)}%`
                      : t('вся площа', 'full area')}
                  </span>
                </div>

                {matchingSector?.configurationConflict ? (
                  <p className="font-semibold text-amber-700 dark:text-amber-300" role="alert">
                    {matchingSector.configurationWarningUk}
                  </p>
                ) : irrRec.status === 'unavailable' ? (
                  <p className="text-gray-600 dark:text-gray-400 leading-snug">
                    {irrRec.reasonUk || irrRec.confidenceLabelUk}
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                      <div>
                        <span className="text-gray-500 dark:text-gray-400">{t('Подача (брутто):', 'Gross depth:')} </span>
                        <strong className="text-gray-900 dark:text-white">
                          {irrRec.grossMm !== null
                            ? `${formatDecimal(irrRec.grossMm, lang, irrRec.grossMm > 0 ? 2 : 1)} ${t('мм', 'mm')}`
                            : '—'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-gray-500 dark:text-gray-400">{t('Норма:', 'Norm:')} </span>
                        <strong className="text-gray-900 dark:text-white">
                          {irrRec.irrigationM3Ha !== null
                            ? `${formatDecimal(irrRec.irrigationM3Ha, lang)} ${t('м³/га', 'm³/ha')}`
                            : '—'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-gray-500 dark:text-gray-400">{t('Чиста по полю:', 'Field net:')} </span>
                        <strong className="text-gray-800 dark:text-gray-100">
                          {irrRec.fieldNetMm !== null ? `${formatDecimal(irrRec.fieldNetMm, lang)} ${t('мм', 'mm')}` : '—'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-gray-500 dark:text-gray-400">{t('Лок. дефіцит:', 'Local deficit:')} </span>
                        <strong className="text-gray-800 dark:text-gray-100">
                          {irrRec.localDeficitMm !== null ? `${formatDecimal(irrRec.localDeficitMm, lang)} ${t('мм', 'mm')}` : '—'}
                        </strong>
                      </div>
                    </div>

                    {irrRec.status === 'no_deficit' && (irrRec.potentialGrossMm ?? 0) > 0 && (
                      <div className="text-gray-500 dark:text-gray-400 leading-snug">
                        {t('Потенційне поповнення (полив ще не потрібен):', 'Potential replenishment (not needed yet):')}{' '}
                        {formatDecimal(irrRec.potentialGrossMm ?? 0, lang, 2)} {t('мм', 'mm')} (
                        {formatDecimal(irrRec.potentialIrrigationM3Ha ?? 0, lang)} {t('м³/га', 'm³/ha')})
                      </div>
                    )}

                    {irrRec.splitApplications > 1 && (
                      <div className="text-blue-800 dark:text-blue-300 font-semibold leading-snug">
                        {t(
                          `Розбиття: ${irrRec.splitApplications} поливи по ${formatDecimal(irrRec.perApplicationGrossMm ?? 0, lang)} мм`,
                          `Split: ${irrRec.splitApplications} × ${formatDecimal(irrRec.perApplicationGrossMm ?? 0, lang)} mm`
                        )}
                        {irrRec.perApplicationDurationFormattedUk
                          ? ` (${irrRec.perApplicationDurationFormattedUk})`
                          : ''}
                      </div>
                    )}

                    {irrRec.warnings.length > 0 && (
                      <div className="text-amber-700 dark:text-amber-300 leading-snug">
                        {irrRec.warnings[0]}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Forecast Source, Quality & Confidence (Moved from basic footer into Extended Mode) */}
            {!isReadingUnavailable && isAgronomic && forecast && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-gray-500 dark:text-gray-400 tabular-nums pt-1 border-t border-gray-100 dark:border-gray-800/80">
                <span className="truncate">
                  {t('Прогноз:', 'Forecast:')}{' '}
                  <strong className="text-gray-700 dark:text-gray-200">
                    {isDemoMode &&
                    (forecast.forecastSource === 'open_meteo_hourly_daily' ||
                      forecast.forecastSource === 'open_meteo_daily')
                      ? t('Модельна погода', 'Modeled weather')
                      : forecast.forecastSource === 'open_meteo_hourly_daily'
                      ? 'Open-Meteo'
                      : forecast.forecastSource === 'open_meteo_daily'
                      ? t('Open-Meteo (обмеж.)', 'Open-Meteo (lim.)')
                      : forecast.forecastSource === 'sensor_dynamics'
                      ? t('Динаміка 24 год', '24h trend')
                      : forecast.forecastSource === 'manual_etc'
                      ? t('Ручна ETc', 'Manual ETc')
                      : t('За датчиком', 'Sensor only')}
                  </strong>
                  {' · '}
                  {t('достов.', 'conf.')}{' '}
                  <strong className="text-gray-700 dark:text-gray-200">
                    {forecast.forecastConfidence === 'high'
                      ? t('висока', 'high')
                      : forecast.forecastConfidence === 'medium'
                      ? t('середня', 'medium')
                      : forecast.forecastConfidence === 'low'
                      ? t('низька', 'low')
                      : t('немає', 'none')}
                  </strong>
                </span>
                <span
                  className={`shrink-0 ${
                    forecast.weatherState === 'stale' || forecast.weatherState === 'unavailable'
                      ? 'text-amber-600/90 dark:text-amber-400/90 font-semibold'
                      : ''
                  }`}
                >
                  {forecast.weatherState === 'stale'
                    ? t('Погода застаріла', 'Weather stale')
                    : forecast.weatherState === 'unavailable'
                    ? t('Погода недоступна', 'Weather unavailable')
                    : forecast.weatherUpdatedAt
                    ? `${t('Погода', 'Weather')} ${new Date(forecast.weatherUpdatedAt).toLocaleTimeString(locale, {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : t('Погода актуальна', 'Weather OK')}
                </span>
              </div>
            )}
          </div>
        )}

        {/* 7. Compact Footer: Period Trend Sparkline */}
        <div className="w-full pt-2.5 mt-auto border-t border-gray-100 dark:border-gray-800 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
            <span className="text-gray-500 dark:text-gray-400 truncate">
              {t('Динаміка за', 'Trend')} {compactPeriodLabel}:{' '}
              <strong className="font-bold text-gray-700 dark:text-gray-200">{rangeDisplay}</strong>
            </span>
            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0 group-hover:underline">
              {t('Детальніше →', 'Details →')}
            </span>
          </div>

          <CompactSparkline
            sensorKey={sensor}
            points={sparkPoints}
            decisionCode={decision.code}
            isAgronomic={isAgronomic}
            threshold={
              isAgronomic
                ? evaluation.thresholdVwc
                : decision.relativeThreshold ?? threshold ?? 70
            }
            windowMs={sparklineWindowMs}
          />
        </div>
      </motion.div>
    );
  };

  if (isGrid) {
    return (
      <div className="w-full space-y-3">
        {/* Toolbar: Animated Guide Trigger (+ active filter pill) | Priority Sort + Extended Data */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {onStartGuide && (
              <button
                type="button"
                onClick={onStartGuide}
                className="group inline-flex items-center gap-2 min-h-[40px] sm:min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-gray-900 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/80 hover:border-emerald-500 dark:hover:border-emerald-500 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/40 shadow-sm transition-all whitespace-nowrap shrink-0 active:scale-95"
                title={t('Запустити анімований гід по дашборду', 'Launch animated dashboard guide')}
              >
                <span className="relative flex items-center justify-center w-5 h-5 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 shrink-0">
                  <Compass className="w-3.5 h-3.5 transition-transform duration-300 group-hover:rotate-45" />
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 animate-ping opacity-75"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500"
                  />
                </span>
                <span>{t('Гід', 'Guide')}</span>
              </button>
            )}

            {totalSensorCount !== undefined && totalSensorCount !== displaySensors.length && (
              <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 text-xs font-semibold text-emerald-800 dark:text-emerald-200 tabular-nums">
                <span>
                  {t(
                    `Показано ${displaySensors.length} з ${totalSensorCount}`,
                    `Showing ${displaySensors.length} of ${totalSensorCount}`
                  )}
                </span>
                {onClearFilter && (
                  <button
                    type="button"
                    onClick={onClearFilter}
                    className="text-[11px] font-black underline underline-offset-2 hover:text-emerald-950 dark:hover:text-white"
                  >
                    {t('Скинути', 'Reset')}
                  </button>
                )}
              </div>
            )}
          </div>

          <div data-guide="dashboard-toolbar" className="flex flex-wrap items-center gap-2">
            {onToggleSortMode && (
              <button
                type="button"
                onClick={onToggleSortMode}
                aria-pressed={sortMode === 'priority'}
                className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border transition-all whitespace-nowrap shrink-0 active:scale-95 ${
                  sortMode === 'priority'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800'
                    : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-800 hover:border-emerald-500 dark:hover:border-emerald-600'
                }`}
                title={t(
                  'Перемкнути сортування: поля, що потребують уваги, спочатку або звичайний порядок',
                  'Toggle sorting: fields needing attention first vs default order'
                )}
              >
                <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {sortMode === 'priority'
                    ? t('Спочатку важливі', 'Priority first')
                    : t('Звичайний порядок', 'Default order')}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowExtendedData((prev) => !prev)}
              aria-pressed={showExtendedData}
              className={`inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-all whitespace-nowrap shrink-0 active:scale-95 ${
                showExtendedData
                  ? 'bg-green-700 text-white border-green-700 shadow-sm'
                  : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-800 hover:border-green-500 dark:hover:border-green-600'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>{t('Розширені дані', 'Extended data')}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 shrink-0 ${
                  showExtendedData ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {/* Deduplicated Sector Water Volume Summary when Extended Data is open */}
        {showExtendedData &&
          sectorIrrigationSummary &&
          (sectorIrrigationSummary.totalFarmVolumeM3 !== null ||
            sectorIrrigationSummary.sectors.some((sec) => sec.configurationConflict)) && (
            <div className="rounded-xl bg-white dark:bg-gray-900 border border-blue-200/80 dark:border-blue-900/50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
              <div className="flex items-center gap-2 min-w-0">
                <Droplets className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="font-bold text-gray-800 dark:text-gray-100">
                  {t('Сумарний об’єм поливу по секторах:', 'Total deduplicated sector volume:')}{' '}
                  <strong className="text-blue-700 dark:text-blue-400">
                    {sectorIrrigationSummary.totalFarmVolumeM3 === null
                      ? t('Недоступно: конфлікт налаштувань', 'Unavailable: settings conflict')
                      : `${formatDecimal(sectorIrrigationSummary.totalFarmVolumeM3, lang)} ${t('м³', 'm³')}`}
                  </strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                {sectorIrrigationSummary.sectors
                  .filter((sec) => sec.recommendedVolumeM3 !== null)
                  .map((sec) => (
                    <span
                      key={sec.sectorKey}
                      className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 font-semibold text-gray-700 dark:text-gray-300"
                    >
                      {sec.sectorName}: {formatDecimal(sec.recommendedVolumeM3 ?? 0, lang)} {t('м³', 'm³')}
                      {sec.isSharedSector
                        ? ` (${sec.sensorKeys.length} ${t('датч.', 'sens.')})`
                        : ''}
                    </span>
                  ))}
              </div>
            </div>
          )}

        {displaySensors.length === 0 ? (
          <div className="w-full rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-8 text-center space-y-3">
            <div className="w-10 h-10 mx-auto rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 flex items-center justify-center">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-gray-900 dark:text-white">
                {t('Немає станцій за обраним статусом', 'No stations match this status')}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {t(
                  'Скиньте фільтр у нижній панелі, щоб побачити всі поля господарства.',
                  'Reset the filter in the bottom panel to view all farm stations.'
                )}
              </p>
            </div>
            {onClearFilter && (
              <button
                type="button"
                onClick={onClearFilter}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-green-700 hover:bg-green-800 text-white text-xs font-bold transition-colors"
              >
                {t('Показати всі станції', 'Show all stations')}
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-4 w-full">
            {displaySensors.map(renderCard)}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full relative group">
      <div className="absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-gray-50 dark:from-gray-950 to-transparent z-10 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity" />
      <div className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-gray-50 dark:from-gray-950 to-transparent z-10 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity" />

      <div className="w-full flex items-center gap-2.5 px-4 overflow-x-auto no-scrollbar py-3.5 snap-x snap-mandatory">
        {!allSelected && (
          <button
            onClick={onResetView}
            className="flex-shrink-0 p-2.5 rounded-xl bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400 hover:bg-green-700 hover:text-white transition-all shadow-sm active:scale-95"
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
        <div className="flex-shrink-0 w-6 h-full" />
      </div>
    </div>
  );
};

export default CurrentStatus;
