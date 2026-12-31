import React, { useMemo } from 'react';
import { CalendarClock, Droplets, X } from 'lucide-react';
import type {
  IrrigationRecommendationResult,
  SectorIrrigationSummary,
  SparklinePoint,
} from '../types';
import type { IrrigationDecisionCode } from '../utils/irrigationDecision';
import type { MoistureChangeRateInfo } from '../utils/moistureTrend';
import { useLanguage } from '../contexts/LanguageContext';

export interface HoveredGaugeMonitorPayload {
  sensorKey: string;
  title: string;
  sensorSubtitle: string;
  sensorColor: string;
  accentHex: string;
  currentValueLabel: string;
  thresholdDisplay: string;
  thresholdVwc: number | null;
  isAgronomic: boolean;
  isUnavailable: boolean;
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

interface TopBarMoistureMonitorProps {
  sensorColumns: string[];
  sparklineBySensor: Record<string, SparklinePoint[]>;
  sparklineWindowMs: { startMs: number; endMs: number } | null;
  colors: string[];
  activePeriodLabel: string;
  activeGauge: HoveredGaugeMonitorPayload | null;
  isPinned: boolean;
  onUnpin: () => void;
  onOpenFullChart?: () => void;
  compact?: boolean;
}

const formatDecimal = (value: number, lang: 'ua' | 'en', digits = 1): string => {
  const fixed = Number.isInteger(value) ? String(value) : value.toFixed(digits);
  return lang === 'ua' ? fixed.replace('.', ',') : fixed;
};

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

const SVG_W = 280;
const SVG_H = 40;
const PAD_X = 4;
const PAD_Y = 5;

const TopBarMoistureMonitor: React.FC<TopBarMoistureMonitorProps> = ({
  sensorColumns,
  sparklineBySensor,
  sparklineWindowMs,
  colors,
  activePeriodLabel,
  activeGauge,
  isPinned,
  onUnpin,
  onOpenFullChart,
  compact = false,
}) => {
  const { lang, t } = useLanguage();

  // Compute combined multi-sensor SVG geometry + time-binned farm average series
  const chartModel = useMemo(() => {
    const activeSeries: Array<{
      sensorKey: string;
      color: string;
      points: SparklinePoint[];
      latestValue: number;
    }> = [];

    let minTs = sparklineWindowMs?.startMs ?? Number.POSITIVE_INFINITY;
    let maxTs = sparklineWindowMs?.endMs ?? Number.NEGATIVE_INFINITY;
    let maxVal = 100;

    sensorColumns.forEach((sensorKey, idx) => {
      const pts = sparklineBySensor[sensorKey];
      if (!pts || pts.length === 0) return;
      activeSeries.push({
        sensorKey,
        color: colors[idx % colors.length],
        points: pts,
        latestValue: pts[pts.length - 1].value,
      });

      if (!sparklineWindowMs) {
        if (pts[0].timestamp < minTs) minTs = pts[0].timestamp;
        if (pts[pts.length - 1].timestamp > maxTs) maxTs = pts[pts.length - 1].timestamp;
      }
      for (let i = 0; i < pts.length; i++) {
        if (pts[i].value > maxVal) maxVal = pts[i].value;
      }
    });

    if (activeSeries.length === 0 || !Number.isFinite(minTs) || !Number.isFinite(maxTs)) {
      return null;
    }

    const spanMs = Math.max(1, maxTs - minTs);
    const yCeiling = Math.min(130, Math.max(100, Math.ceil(maxVal / 10) * 10));
    const plotW = SVG_W - PAD_X * 2;
    const plotH = SVG_H - PAD_Y * 2;

    const toX = (ts: number) =>
      PAD_X + Math.max(0, Math.min(1, (ts - minTs) / spanMs)) * plotW;
    const toY = (val: number) =>
      PAD_Y + (1 - Math.max(0, Math.min(yCeiling, val)) / yCeiling) * plotH;

    const individualPaths = activeSeries.map((series) => {
      const coords = series.points.map((pt) => `${toX(pt.timestamp).toFixed(1)},${toY(pt.value).toFixed(1)}`);
      return {
        sensorKey: series.sensorKey,
        color: series.color,
        polyline: coords.join(' '),
      };
    });

    // Build combined farm average curve across time bins
    const BINS = 40;
    const binSum = new Float64Array(BINS);
    const binCount = new Uint16Array(BINS);

    for (const series of activeSeries) {
      for (const pt of series.points) {
        const ratio = Math.max(0, Math.min(0.999999, (pt.timestamp - minTs) / spanMs));
        const b = Math.floor(ratio * BINS);
        binSum[b] += pt.value;
        binCount[b] += 1;
      }
    }

    const avgPoints: Array<{ x: number; y: number; value: number }> = [];
    for (let b = 0; b < BINS; b++) {
      if (binCount[b] === 0) continue;
      const avg = binSum[b] / binCount[b];
      const binTs = minTs + ((b + 0.5) / BINS) * spanMs;
      avgPoints.push({ x: toX(binTs), y: toY(avg), value: avg });
    }

    const avgPolyline = avgPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const avgAreaPath =
      avgPoints.length >= 2
        ? `M ${avgPoints[0].x.toFixed(1)} ${(SVG_H - PAD_Y).toFixed(1)} ` +
          avgPoints.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') +
          ` L ${avgPoints[avgPoints.length - 1].x.toFixed(1)} ${(SVG_H - PAD_Y).toFixed(1)} Z`
        : '';

    const latestAverage =
      activeSeries.reduce((sum, s) => sum + s.latestValue, 0) / activeSeries.length;

    const lastAvgPoint = avgPoints.length > 0 ? avgPoints[avgPoints.length - 1] : null;
    const ref50Y = toY(50);

    return {
      activeCount: activeSeries.length,
      totalCount: sensorColumns.length,
      latestAverage,
      individualPaths,
      avgPolyline,
      avgAreaPath,
      lastAvgPoint,
      ref50Y,
    };
  }, [sensorColumns, sparklineBySensor, sparklineWindowMs, colors]);

  // =========================================================================
  // ACTIVE GAUGE INSPECTOR MODE: Two large, high-contrast indicators (Date & Norm)
  // =========================================================================
  if (activeGauge) {
    const {
      whenLabel,
      nextIrrigationDate,
      isForecastDateUndetermined,
      forecastUnavailableReason,
      decisionCode,
      decisionSubtitle,
      irrRec,
      hasActiveUnifiedNorm,
      matchingSector,
    } = activeGauge;

    const formattedShortDate = nextIrrigationDate ? formatShortIsoDate(nextIrrigationDate, lang) : null;
    const showShortDateSuffix = Boolean(
      !isForecastDateUndetermined &&
        formattedShortDate &&
        whenLabel &&
        !whenLabel.includes(formattedShortDate)
    );

    const isUnavailableState = decisionCode === 'offline' || decisionCode === 'sensor_issue';

    const statusAccentBorder =
      decisionCode === 'irrigate_now'
        ? 'border-red-300 dark:border-red-800/80 bg-red-50/70 dark:bg-red-950/35'
        : decisionCode === 'prepare'
        ? 'border-amber-300 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/30'
        : decisionCode === 'overwet'
        ? 'border-sky-300 dark:border-sky-800/80 bg-sky-50/70 dark:bg-sky-950/30'
        : isUnavailableState
        ? 'border-gray-300 dark:border-gray-700 bg-gray-100/90 dark:bg-gray-900/95'
        : 'border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/60 dark:bg-emerald-950/30';

    const dateColorClass = isUnavailableState
      ? 'text-gray-600 dark:text-gray-300'
      : decisionCode === 'irrigate_now'
      ? 'text-red-700 dark:text-red-400'
      : decisionCode === 'prepare'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-gray-900 dark:text-white';

    const dateDisplay = isUnavailableState
      ? t('Немає даних', 'No data')
      : !isForecastDateUndetermined && whenLabel
      ? `${whenLabel}${showShortDateSuffix ? ` · ${formattedShortDate}` : ''}`
      : t('Не визначено', 'Undetermined');

    let normDisplay: string;
    let normColorClass: string;
    let normTitle: string | undefined;

    if (isUnavailableState) {
      normDisplay = '—';
      normColorClass = 'text-gray-500 dark:text-gray-400';
      normTitle = decisionSubtitle;
    } else if (matchingSector?.configurationConflict) {
      normDisplay = t('Перевірте сектор', 'Check sector');
      normColorClass = 'text-amber-700 dark:text-amber-300';
      normTitle = matchingSector.configurationWarningUk;
    } else if (hasActiveUnifiedNorm && irrRec && irrRec.irrigationM3Ha !== null) {
      normDisplay = `${formatDecimal(irrRec.irrigationM3Ha, lang)} ${t('м³/га', 'm³/ha')}`;
      normColorClass = 'text-red-700 dark:text-red-400';
      normTitle =
        irrRec.grossMm !== null
          ? `${normDisplay} (${formatDecimal(irrRec.grossMm, lang)} ${t('мм', 'mm')})`
          : normDisplay;
    } else if (decisionCode === 'irrigate_now') {
      normDisplay = t('Не визначено', 'Unavailable');
      normColorClass = 'text-red-700 dark:text-red-400';
      normTitle = irrRec?.reasonUk || undefined;
    } else {
      normDisplay = `0 ${t('м³/га', 'm³/ha')}`;
      normColorClass = 'text-emerald-700 dark:text-emerald-400';
    }

    return (
      <div
        role="status"
        aria-live="polite"
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${
          compact ? 'h-[50px] px-3' : 'h-[56px] px-4'
        } rounded-xl sm:rounded-2xl border shadow-inner transition-colors duration-150 flex items-center gap-3 sm:gap-4 overflow-hidden tabular-nums ${statusAccentBorder}`}
      >
        {/* Indicator 1: Forecasted Irrigation Date */}
        <div
          className="flex-1 min-w-0 flex flex-col justify-center"
          title={
            isUnavailableState
              ? decisionSubtitle
              : isForecastDateUndetermined
              ? forecastUnavailableReason
              : dateDisplay
          }
        >
          <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300 leading-none">
            <CalendarClock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">{t('Дата поливу', 'Irrigation date')}</span>
          </span>
          <span
            className={`mt-1 text-[15px] sm:text-[17px] font-black leading-none tracking-tight truncate ${dateColorClass}`}
          >
            {dateDisplay}
          </span>
        </div>

        <div
          className="w-px h-8 bg-gray-300/80 dark:bg-gray-700/80 shrink-0"
          aria-hidden="true"
        />

        {/* Indicator 2: Irrigation Norm */}
        <div className="flex-1 min-w-0 flex flex-col justify-center" title={normTitle}>
          <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300 leading-none">
            <Droplets className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="truncate">{t('Норма поливу', 'Irrigation norm')}</span>
          </span>
          <span
            className={`mt-1 text-[15px] sm:text-[17px] font-black leading-none tracking-tight truncate ${normColorClass}`}
          >
            {normDisplay}
          </span>
        </div>

        {isPinned && (
          <button
            type="button"
            onClick={onUnpin}
            className="p-1 rounded-lg text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0"
            title={t('Повернути сумарний графік', 'Return to combined chart')}
            aria-label={t('Закрити деталі датчика', 'Close sensor details')}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  }

  // =========================================================================
  // IDLE MODE: Combined Moisture Chart of All Sensors
  // =========================================================================
  const containerClasses = `w-full ${
    compact ? 'h-[50px] px-2.5' : 'h-[56px] px-3'
  } rounded-xl sm:rounded-2xl bg-slate-50/90 dark:bg-slate-950/85 border border-gray-200/90 dark:border-gray-700/80 shadow-inner flex items-center overflow-hidden text-left transition-colors ${
    onOpenFullChart
      ? 'hover:border-emerald-400/80 dark:hover:border-emerald-600/80 cursor-pointer group'
      : ''
  }`;

  const content = (
    <div className="w-full h-full flex items-center min-w-0">
      {chartModel ? (
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          preserveAspectRatio="none"
          className="w-full h-[38px] sm:h-[44px] overflow-visible"
            role="img"
            aria-label={t(
              `Сумарний графік вологості по всіх ${chartModel.activeCount} датчиках, середнє значення ${Math.round(
                chartModel.latestAverage
              )}%`,
              `Combined soil moisture chart across ${chartModel.activeCount} sensors, average ${Math.round(
                chartModel.latestAverage
              )}%`
            )}
          >
            <defs>
              <linearGradient id="topbar-combined-moisture-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Subtle 50% reference line */}
            <line
              x1={PAD_X}
              y1={chartModel.ref50Y}
              x2={SVG_W - PAD_X}
              y2={chartModel.ref50Y}
              stroke="currentColor"
              strokeWidth="0.75"
              strokeDasharray="2 3"
              className="text-gray-300 dark:text-gray-700"
            />

            {/* Combined average soft fill */}
            {chartModel.avgAreaPath && (
              <path d={chartModel.avgAreaPath} fill="url(#topbar-combined-moisture-fill)" />
            )}

            {/* Individual sensor traces in their assigned dashboard colors */}
            {chartModel.individualPaths.map((series) => (
              <polyline
                key={series.sensorKey}
                points={series.polyline}
                fill="none"
                stroke={series.color}
                strokeWidth={chartModel.individualPaths.length === 1 ? 1.8 : 1.15}
                strokeOpacity={chartModel.individualPaths.length === 1 ? 0.95 : 0.48}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}

            {/* Bold combined farm average moisture curve (when 2+ sensors) */}
            {chartModel.individualPaths.length > 1 && chartModel.avgPolyline && (
              <polyline
                points={chartModel.avgPolyline}
                fill="none"
                stroke="#10b981"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {/* Live endpoint marker */}
            {chartModel.lastAvgPoint && (
              <circle
                cx={chartModel.lastAvgPoint.x}
                cy={chartModel.lastAvgPoint.y}
                r="2.6"
                fill="#10b981"
                className="stroke-white dark:stroke-slate-950"
                strokeWidth="1.2"
              />
            )}
          </svg>
        ) : (
          <div className="w-full flex items-center justify-center text-[11px] font-medium text-gray-400 dark:text-gray-500">
            {t('Очікування даних вологості...', 'Waiting for moisture data...')}
          </div>
        )}
    </div>
  );

  if (onOpenFullChart) {
    return (
      <button
        type="button"
        onClick={onOpenFullChart}
        className={containerClasses}
        title={t(
          'Сумарний графік вологості всіх датчиків. Натисніть, щоб відкрити повний графік, або наведіть на спідометр картки для деталей.',
          'Combined soil moisture chart for all sensors. Click to open full chart, or hover any station gauge for details.'
        )}
      >
        {content}
      </button>
    );
  }

  return <div className={containerClasses}>{content}</div>;
};

export default TopBarMoistureMonitor;
