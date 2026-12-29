import React, { useState, useMemo, useEffect } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceArea,
  ReferenceLine,
} from 'recharts';
import type {
  MultiSensorChartDataPoint,
  SensorCalibration,
  MoistureEvaluation,
  IrrigationForecastResult,
  WaterBalanceDay,
} from '../types';
import { UNIFIED_ZONES } from '../utils/moistureModel';
import { resolveStationAgronomics, type DynamicThresholdContext } from '../utils/waterBalance';
import { useLanguage } from '../contexts/LanguageContext';
import {
  formatLocalizedSensorShort,
  getLocalizedCropName,
  getLocalizedMoistureLabel,
  getLocalizedSoilName,
} from '../utils/i18nHelpers';

interface SoilMoistureChartProps {
  data: MultiSensorChartDataPoint[];
  selectedSensors: string[];
  zoomDomain: { x1: number; x2: number } | null;
  setZoomDomain: (domain: { x1: number; x2: number } | null) => void;
  colors: string[];
  sensorLabels: Record<string, string>;
  preIrrigationThresholds?: Record<string, number>;
  sensorCalibrations?: Record<string, SensorCalibration>;
  forecastsBySensor?: Record<string, IrrigationForecastResult>;
  dynamicContextBySensor?: Record<string, DynamicThresholdContext>;
  periodLabel?: string;
  disableForecastLine?: boolean;
  isLoadingPeriod?: boolean;
  onResetTimeRange?: () => void;
}

const CustomTooltip: React.FC<any> = ({
  active,
  payload,
  label,
  sensorLabels,
  sensorCalibrations,
  displayUnit,
}) => {
  const { lang, locale, t } = useLanguage();
  if (!active || !payload || !payload.length) return null;

  const isForecastPoint = Boolean(payload[0]?.payload?.__isForecast);
  const forecastDay = payload[0]?.payload?.__forecastDay as WaterBalanceDay | undefined;

  const formattedDate =
    isForecastPoint && forecastDay
      ? `${forecastDay.labelUk} · ${t('Прогноз без поливу', 'Forecast without irrigation')}`
      : new Date(label).toLocaleString(locale, {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        });

  return (
    <div className="bg-white/95 dark:bg-gray-800/95 backdrop-blur-md p-2.5 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl min-w-[185px] max-w-[min(270px,calc(100vw-2rem))] break-words tabular-nums">
      <p className="font-black text-gray-900 dark:text-gray-100 mb-1.5 border-b pb-1 border-gray-100 dark:border-gray-700 text-[10px]">
        {formattedDate}
      </p>

      {isForecastPoint && forecastDay ? (
        <div className="space-y-1 text-[11px]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-gray-500 dark:text-gray-400 font-bold">{t('Прогноз VWC:', 'Projected VWC:')}</span>
            <span className="font-black text-teal-700 dark:text-teal-400">
              {forecastDay.projectedVwc.toFixed(1)}%
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-gray-500 dark:text-gray-400 font-bold">{t('Доступна вода:', 'Available water:')}</span>
            <span className="font-bold text-gray-800 dark:text-gray-200">
              {forecastDay.projectedAwPct.toFixed(0)}% AW
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-gray-500 dark:text-gray-400 font-bold">
              {t('Залишок до порогу:', 'Reserve to threshold:')}
            </span>
            <span
              className={`font-black ${
                forecastDay.waterRemainingMm <= 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {forecastDay.waterRemainingMm > 0 ? '+' : ''}
              {forecastDay.waterRemainingMm.toFixed(1)} {t('мм', 'mm')}
            </span>
          </div>
          {forecastDay.dayThresholdVwc !== undefined && forecastDay.dayThresholdAwPct !== undefined && (
            <div className="flex items-center justify-between gap-3 text-[10px]">
              <span className="text-gray-500 dark:text-gray-400 font-bold">
                {t('Поріг дня:', 'Day threshold:')}
              </span>
              <span className="font-bold text-blue-600 dark:text-blue-400">
                {forecastDay.dayThresholdVwc.toFixed(1)}% VWC ({forecastDay.dayThresholdAwPct.toFixed(0)}% AW)
              </span>
            </div>
          )}
          {!forecastDay.isCurrentState && (
            <div className="flex items-center justify-between gap-3 text-[10px] pt-1 border-t border-gray-100 dark:border-gray-700 text-gray-500 dark:text-gray-400">
              {forecastDay.isLimited ? (
                <span className="text-amber-600 dark:text-amber-400 font-medium">
                  {t('Обмежений прогноз на залишок доби', 'Limited forecast for rest of today')}
                </span>
              ) : (
                <>
                  <span>
                    ETc: {forecastDay.etc !== null ? `-${forecastDay.etc.toFixed(1)} ${t('мм', 'mm')}` : '—'}
                  </span>
                  <span>
                    {t('Опади', 'Rain')}:{' '}
                    {forecastDay.effectiveRain !== null
                      ? `+${forecastDay.effectiveRain.toFixed(1)} ${t('мм', 'mm')}`
                      : '—'}
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          {payload
            .filter((pld: any) => !String(pld.dataKey).startsWith('forecast_'))
            .map((pld: any, index: number) => {
              const rawKey = String(pld.dataKey);
              const sensorId = rawKey.startsWith('vwc_') ? rawKey.slice(4) : rawKey;
              const labelText = formatLocalizedSensorShort(sensorId, sensorLabels?.[sensorId], lang);
              const cal = sensorCalibrations?.[sensorId] as SensorCalibration | undefined;
              const rawVal = pld.payload[`raw_${sensorId}`];
              const stateVal = pld.payload[`state_${sensorId}`];
              const evalObj = pld.payload[`eval_${sensorId}`] as MoistureEvaluation | undefined;
              const numVal = pld.value;
              const isAgronomic = evalObj?.mode === 'agronomic';

              let valueDisplay = '—';
              if (stateVal === 'AIR') {
                valueDisplay = t('ПОВІТРЯ (AIR)', 'AIR');
              } else if (stateVal === 'OUT_OF_RANGE') {
                valueDisplay = evalObj ? getLocalizedMoistureLabel(evalObj, lang) : 'OUT OF RANGE';
              } else if (numVal !== null && numVal !== undefined && !isNaN(Number(numVal))) {
                valueDisplay = isAgronomic
                  ? displayUnit === 'vwc'
                    ? `${Number(numVal).toFixed(1)}% VWC`
                    : `${Number(numVal).toFixed(1)}% AW`
                  : `${Number(numVal).toFixed(1)} / 100`;
              }

              const cropId = cal?.agronomicSettings?.cropId || evalObj?.cropId;
              const localizedCrop =
                cropId || cal?.cropName || evalObj?.cropName
                  ? getLocalizedCropName(cropId, lang, cal?.cropName || evalObj?.cropName)
                  : undefined;
              const soilId = cal?.soilTypeId || evalObj?.soilId;
              const localizedSoil = soilId
                ? getLocalizedSoilName(soilId, lang)
                : evalObj?.soilName;

              return (
                <div
                  key={`tooltip-${index}`}
                  className="flex flex-col gap-0.5 text-[11px] border-l-2 pl-2"
                  style={{ borderColor: pld.stroke }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-gray-500 dark:text-gray-400 font-bold">{labelText}:</span>
                    <span className="font-black text-gray-900 dark:text-gray-100">{valueDisplay}</span>
                  </div>

                  {isAgronomic && evalObj && evalObj.vwc !== null && (
                    <div className="flex items-center justify-between gap-2 text-[9px]">
                      <span className={`font-black uppercase ${evalObj.colorClass}`}>
                        {getLocalizedMoistureLabel(evalObj, lang)}
                      </span>
                      <span className="font-bold text-gray-600 dark:text-gray-300">
                        {displayUnit === 'vwc'
                          ? `${evalObj.awPercent?.toFixed(0) ?? '—'}% AW`
                          : `VWC: ${evalObj.vwc.toFixed(1)}%`}
                      </span>
                    </div>
                  )}

                  {isAgronomic && localizedSoil && evalObj?.soilThresholds && (
                    <div className="text-[9px] text-gray-400 font-medium">
                      {localizedCrop ? `${localizedCrop} · ` : ''}
                      {localizedSoil} · FC {evalObj.soilThresholds.fc}% / PWP {evalObj.soilThresholds.pwp}%
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[9px] opacity-80">
                    {rawVal !== undefined && rawVal !== null && (
                      <span className="text-gray-400 font-medium">
                        ADC: {rawVal} {!isAgronomic ? t('· відн.', '· rel.') : ''}
                      </span>
                    )}
                    {pld.payload[`temp_${sensorId}`] !== undefined &&
                      pld.payload[`temp_${sensorId}`] !== null && (
                        <span className="font-bold text-orange-600 dark:text-orange-400">
                          t: {Number(pld.payload[`temp_${sensorId}`]).toFixed(1)}°C
                        </span>
                      )}
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
};

const SoilMoistureChart: React.FC<SoilMoistureChartProps> = ({
  data,
  selectedSensors,
  zoomDomain,
  setZoomDomain,
  colors,
  sensorLabels,
  preIrrigationThresholds = {},
  sensorCalibrations = {},
  forecastsBySensor = {},
  dynamicContextBySensor = {},
  periodLabel,
  disableForecastLine = false,
  isLoadingPeriod = false,
  onResetTimeRange,
}) => {
  const { lang, locale, t } = useLanguage();
  const [refAreaLeft, setRefAreaLeft] = useState<number | null>(null);
  const [refAreaRight, setRefAreaRight] = useState<number | null>(null);
  const [agronomicMetric, setAgronomicMetric] = useState<'vwc' | 'aw'>('vwc');
  const [showForecastLine, setShowForecastLine] = useState<boolean>(true);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const handleChange = () => setIsMobileViewport(mq.matches);
    handleChange();
    if (mq.addEventListener) {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, []);

  const [forecastDays, setForecastDays] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('soil_chart_forecast_days'));
      if (Number.isInteger(saved) && saved >= 1 && saved <= 7) return saved;
    } catch {
      // ignore storage errors
    }
    return 1;
  });

  const modeSummary = useMemo(() => {
    let agronomicCount = 0;
    selectedSensors.forEach((s) => {
      if ((sensorCalibrations[s]?.mode || 'relative') === 'agronomic') {
        agronomicCount += 1;
      }
    });
    const hasAgronomic = agronomicCount > 0;
    const allAgronomic = selectedSensors.length > 0 && agronomicCount === selectedSensors.length;
    const isMixed = hasAgronomic && !allAgronomic;
    return { hasAgronomic, allAgronomic, isMixed };
  }, [selectedSensors, sensorCalibrations]);

  const effectiveUnit: 'vwc' | 'aw' | 'relative' = modeSummary.allAgronomic
    ? agronomicMetric
    : modeSummary.hasAgronomic
    ? 'aw'
    : 'relative';

  // Primary focused station for dynamic VWC zones and forecast projection
  const primarySensor = selectedSensors[0];
  const primaryAgro = useMemo(() => {
    if (!primarySensor || !modeSummary.allAgronomic) return null;
    return resolveStationAgronomics(
      sensorCalibrations[primarySensor],
      preIrrigationThresholds[primarySensor],
      dynamicContextBySensor[primarySensor]
    );
  }, [primarySensor, modeSummary.allAgronomic, sensorCalibrations, preIrrigationThresholds, dynamicContextBySensor]);

  const singleSensorForecast = useMemo(() => {
    if (disableForecastLine || selectedSensors.length !== 1 || !modeSummary.allAgronomic) return null;
    const f = forecastsBySensor[selectedSensors[0]];
    if (
      !f ||
      f.status === 'not_calibrated' ||
      f.status === 'sensor_error' ||
      f.status === 'forecast_unavailable' ||
      !f.weatherForecastAvailable ||
      f.forecastDays.length === 0
    ) {
      return null;
    }
    return f;
  }, [disableForecastLine, selectedSensors, modeSummary.allAgronomic, forecastsBySensor]);

  const maxAvailableForecastDays = singleSensorForecast
    ? Math.min(7, Math.max(1, singleSensorForecast.forecastDays.length))
    : 7;
  const effectiveForecastDays = Math.min(forecastDays, maxAvailableForecastDays);

  const handleToggleForecastLine = () => {
    setShowForecastLine((prev) => !prev);
    if (zoomDomain) setZoomDomain(null);
  };

  const handleSelectForecastDays = (days: number) => {
    const clamped = Math.max(1, Math.min(maxAvailableForecastDays, days));
    setForecastDays(clamped);
    setShowForecastLine(true);
    if (zoomDomain) setZoomDomain(null);
    try {
      localStorage.setItem('soil_chart_forecast_days', String(clamped));
    } catch {
      // ignore storage errors
    }
  };

  // Build chart data with VWC series keys + optional 1–7 day forecast points
  const chartData = useMemo(() => {
    if (!data.length) return [];

    const mapped = data.map((point) => {
      if (effectiveUnit !== 'vwc') return point;
      const enriched: MultiSensorChartDataPoint = { ...point };
      selectedSensors.forEach((sensor) => {
        const evalObj = point[`eval_${sensor}`] as MoistureEvaluation | undefined;
        enriched[`vwc_${sensor}`] = evalObj?.vwc ?? null;
      });
      return enriched;
    });

    if (showForecastLine && singleSensorForecast && primarySensor && mapped.length > 0) {
      const lastPoint = mapped[mapped.length - 1];
      const lastTs = lastPoint.timestamp;
      const forecastKey = `forecast_${primarySensor}`;
      const anchorState = singleSensorForecast.currentState ?? singleSensorForecast.days[0];

      // Bridge live curve to forecast line at the last live timestamp
      const bridgedLast: MultiSensorChartDataPoint = {
        ...lastPoint,
        [forecastKey]:
          effectiveUnit === 'vwc'
            ? anchorState.projectedVwc
            : anchorState.projectedAwPct,
      };

      const extended: MultiSensorChartDataPoint[] = [...mapped.slice(0, -1), bridgedLast];
      let prevTs = lastTs;

      singleSensorForecast.forecastDays.slice(0, effectiveForecastDays).forEach((day) => {
        const candidateTs =
          typeof day.targetTimestampMs === 'number' && Number.isFinite(day.targetTimestampMs)
            ? day.targetTimestampMs
            : lastTs + (day.dayIndex + 1) * 86_400_000;
        const ts = Math.max(prevTs + 60_000, candidateTs);
        prevTs = ts;
        extended.push({
          date: day.labelUk,
          timestamp: ts,
          __isForecast: true,
          __forecastDay: day,
          [forecastKey]: effectiveUnit === 'vwc' ? day.projectedVwc : day.projectedAwPct,
        });
      });

      return extended;
    }

    return mapped;
  }, [
    data,
    selectedSensors,
    effectiveUnit,
    showForecastLine,
    singleSensorForecast,
    primarySensor,
    effectiveForecastDays,
  ]);

  const lastLiveTimestamp = useMemo(() => {
    return data.length > 0 ? data[data.length - 1].timestamp : null;
  }, [data]);

  // Dynamic Y axis bounds depending on mode (VWC% vs AW% vs Relative 0..100)
  const { minAxisY, maxAxisY, sortedTicks } = useMemo(() => {
    if (effectiveUnit === 'relative') {
      return {
        minAxisY: 0,
        maxAxisY: 100,
        sortedTicks: [0, 25, 50, 80, 100],
      };
    }

    if (effectiveUnit === 'vwc' && primaryAgro) {
      let minVal = Math.max(0, primaryAgro.soilThresholds.pwp - 4);
      let maxVal = primaryAgro.soilThresholds.sat + 2;

      chartData.forEach((point) => {
        selectedSensors.forEach((sensor) => {
          const v = point[`vwc_${sensor}`];
          if (typeof v === 'number' && !isNaN(v)) {
            if (v < minVal) minVal = v;
            if (v > maxVal) maxVal = v;
          }
          const fv = point[`forecast_${sensor}`];
          if (typeof fv === 'number' && !isNaN(fv)) {
            if (fv < minVal) minVal = fv;
            if (fv > maxVal) maxVal = fv;
          }
        });
      });

      const computedMin = Math.max(0, Math.floor(minVal / 5) * 5);
      const computedMax = Math.ceil((maxVal + 2) / 5) * 5;
      const step = computedMax - computedMin > 45 ? 10 : 5;
      const ticks: number[] = [];
      for (let t = computedMin; t <= computedMax; t += step) {
        ticks.push(t);
      }
      if (!ticks.includes(computedMax)) ticks.push(computedMax);

      return {
        minAxisY: computedMin,
        maxAxisY: computedMax,
        sortedTicks: ticks,
      };
    }

    // AW% mode (strictly 0..100% between PWP and FC)
    return {
      minAxisY: 0,
      maxAxisY: 100,
      sortedTicks: [0, 20, 40, 60, 80, 100],
    };
  }, [chartData, selectedSensors, effectiveUnit, primaryAgro]);

  // Pre-irrigation threshold lines
  const activeThresholds = useMemo(() => {
    const list: { sensor: string; value: number; label: string }[] = [];
    const seenKeys = new Set<string>();

    selectedSensors.forEach((sensor) => {
      const cal = sensorCalibrations[sensor];
      const isAgronomic = (cal?.mode || 'relative') === 'agronomic';
      const shortName = formatLocalizedSensorShort(sensor, sensorLabels?.[sensor], lang);

      if (isAgronomic) {
        const agro = resolveStationAgronomics(
          cal,
          preIrrigationThresholds[sensor],
          dynamicContextBySensor[sensor]
        );
        const value = effectiveUnit === 'vwc' ? agro.thresholdVwc : agro.preIrrigationAwPct;
        const modeTag = agro.thresholdDynamicApplied
          ? t(' · дин.', ' · dyn.')
          : agro.thresholdMode === 'manual'
          ? t(' · ручн.', ' · man.')
          : '';
        const label =
          effectiveUnit === 'vwc'
            ? selectedSensors.length === 1
              ? `${t('Поріг', 'Threshold')}: ${agro.thresholdVwc.toFixed(1)}% VWC (p=${agro.adjustedP.toFixed(2)}${modeTag})`
              : `${t('Поріг', 'Threshold')} ${agro.thresholdVwc.toFixed(1)}% (${shortName})`
            : selectedSensors.length === 1
            ? `${t('Поріг', 'Threshold')}: ${agro.preIrrigationAwPct.toFixed(0)}% AW (${agro.thresholdVwc.toFixed(1)}% VWC${modeTag})`
            : `${t('Поріг', 'Threshold')} ${agro.preIrrigationAwPct.toFixed(0)}% AW (${shortName})`;

        const key = `${value}-ag-${effectiveUnit}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          list.push({ sensor, value, label });
        }
      } else {
        const thr = preIrrigationThresholds[sensor] ?? 70;
        const label =
          selectedSensors.length === 1
            ? `${t('Передполивний поріг', 'Pre-irrigation threshold')} (${thr})`
            : `${t('Поріг', 'Threshold')} ${thr} (${shortName})`;
        const key = `${thr}-rel`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          list.push({ sensor, value: thr, label });
        }
      }
    });
    return list;
  }, [selectedSensors, preIrrigationThresholds, sensorCalibrations, sensorLabels, dynamicContextBySensor, effectiveUnit, lang, t]);

  const primaryAgronomicAwThreshold = useMemo(() => {
    if (!modeSummary.allAgronomic || !primaryAgro) return 60;
    return primaryAgro.preIrrigationAwPct;
  }, [modeSummary.allAgronomic, primaryAgro]);

  const zoom = () => {
    if (refAreaLeft === refAreaRight || refAreaRight === null || refAreaLeft === null) {
      setRefAreaLeft(null);
      setRefAreaRight(null);
      return;
    }
    let left = refAreaLeft;
    let right = refAreaRight;
    if (left > right) [left, right] = [right, left];
    setZoomDomain({ x1: left, x2: right });
    setRefAreaLeft(null);
    setRefAreaRight(null);
  };

  const labelProps = (color: string) => ({
    position: 'insideRight' as const,
    fill: color,
    fontWeight: 800,
    fontSize: isMobileViewport ? 8 : 9,
    offset: isMobileViewport ? 4 : 8,
    className: 'drop-shadow-sm',
  });

  return (
    <div className="w-full h-full relative flex flex-col gap-1 sm:gap-1.5" style={{ userSelect: 'none' }}>
      {/* Dedicated Header Toolbar (single-row horizontally scrollable on mobile — maximizes chart plot height) */}
      <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap px-0.5 sm:px-1 py-0.5">
        <div
          className={`px-2 sm:px-2.5 py-1 bg-gray-50/90 dark:bg-gray-800/90 rounded-xl border shrink-0 whitespace-nowrap ${
            modeSummary.allAgronomic
              ? 'border-emerald-200 dark:border-emerald-900/40'
              : modeSummary.isMixed
              ? 'border-indigo-200 dark:border-indigo-900/40'
              : 'border-blue-100 dark:border-blue-900/30'
          }`}
        >
          <p
            className={`text-[10px] font-black uppercase tracking-[0.05em] whitespace-nowrap ${
              modeSummary.allAgronomic
                ? 'text-emerald-700 dark:text-emerald-400'
                : modeSummary.isMixed
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-blue-600 dark:text-blue-400'
            }`}
          >
            {effectiveUnit === 'vwc'
              ? `${isMobileViewport ? '% VWC' : `${t('Вологість', 'Moisture')} (% VWC`} · ${
                  primarySensor
                    ? getLocalizedCropName(
                        sensorCalibrations[primarySensor]?.agronomicSettings?.cropId || primaryAgro?.cropId,
                        lang,
                        sensorCalibrations[primarySensor]?.cropName || primaryAgro?.cropName
                      )
                    : primaryAgro?.cropName || 'FAO-56'
                }${isMobileViewport ? '' : ')'}`
              : modeSummary.allAgronomic
              ? isMobileViewport
                ? '% AW · FC/PWP'
                : t('Доступна вода (% AW · FC/PWP)', 'Available water (% AW · FC/PWP)')
              : modeSummary.isMixed
              ? t('Вологість (% AW / Відн.)', 'Moisture (% AW / Rel.)')
              : isMobileViewport
              ? t('Індекс (0–100)', 'Index (0–100)')
              : t('Відносний індекс вологості (0–100)', 'Relative moisture index (0–100)')}
          </p>
        </div>

        {modeSummary.allAgronomic && (
          <div className="flex items-center p-0.5 rounded-xl bg-gray-100/95 dark:bg-gray-800/95 border border-gray-200 dark:border-gray-700 shadow-sm shrink-0">
            <button
              type="button"
              onClick={() => setAgronomicMetric('vwc')}
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black whitespace-nowrap transition-all ${
                agronomicMetric === 'vwc'
                  ? 'bg-white dark:bg-gray-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
              }`}
            >
              % VWC
            </button>
            <button
              type="button"
              onClick={() => setAgronomicMetric('aw')}
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black whitespace-nowrap transition-all ${
                agronomicMetric === 'aw'
                  ? 'bg-white dark:bg-gray-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
              }`}
            >
              % AW
            </button>
          </div>
        )}

        {singleSensorForecast && (
          <div className="flex items-center p-0.5 rounded-xl bg-gray-100/95 dark:bg-gray-800/95 border border-gray-200 dark:border-gray-700 shadow-sm shrink-0">
            <button
              type="button"
              onClick={handleToggleForecastLine}
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black whitespace-nowrap transition-all ${
                showForecastLine
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
              }`}
              title={t(
                'Показати або приховати лінію прогнозу вологості без поливу',
                'Show or hide the soil moisture forecast line without irrigation'
              )}
            >
              {t('Прогноз', 'Forecast')}
            </button>
            <div className="h-3 w-px bg-gray-300 dark:bg-gray-700 mx-0.5" />
            <div
              className="flex items-center gap-0.5"
              role="group"
              aria-label={t('Період прогнозу в днях', 'Forecast horizon in days')}
            >
              {[1, 2, 3, 4, 5, 6, 7].map((day) => {
                const isDisabled = day > maxAvailableForecastDays;
                const isActive = showForecastLine && effectiveForecastDays === day;
                return (
                  <button
                    key={day}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleSelectForecastDays(day)}
                    className={`px-1.5 py-0.5 rounded-lg text-[10px] font-black tabular-nums transition-all ${
                      isActive
                        ? 'bg-white dark:bg-gray-900 text-teal-700 dark:text-teal-300 shadow-sm ring-1 ring-teal-300/80 dark:ring-teal-700/80'
                        : isDisabled
                        ? 'text-gray-300 dark:text-gray-600 cursor-not-allowed'
                        : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 hover:bg-white/60 dark:hover:bg-gray-700/60'
                    }`}
                    title={
                      lang === 'en'
                        ? `Show ${day}-${day === 1 ? 'day' : 'day'} forecast`
                        : `Показати прогноз на ${day} ${day === 1 ? 'день' : day <= 4 ? 'дні' : 'днів'}`
                    }
                  >
                    {day}
                    {t('д', 'd')}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="flex-1 min-h-[200px] sm:min-h-[220px] [@media(orientation:landscape)_and_(max-height:500px)]:min-h-[150px] w-full touch-pan-y">
        {isLoadingPeriod ? (
          <div className="w-full h-full flex flex-col items-center justify-center text-center px-6 py-12 gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-blue-200 dark:border-blue-900 border-t-blue-600 dark:border-t-blue-400 animate-spin" />
            <p className="text-sm font-bold text-gray-800 dark:text-gray-100">
              {t('Завантаження даних із таблиці...', 'Loading data from spreadsheet...')}
            </p>
            {periodLabel && (
              <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                {t('Обраний період:', 'Selected period:')} {periodLabel}
              </p>
            )}
          </div>
        ) : chartData.length === 0 ? (
          <div className="w-full h-full flex flex-col items-center justify-center text-center px-6 py-12 gap-3">
            <p className="text-sm font-bold text-gray-800 dark:text-gray-100">
              {t('Немає даних за обраний період', 'No data for the selected period')}
              {periodLabel ? ` (${periodLabel})` : ''}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm">
              {t(
                'Оберіть інший діапазон дат або перегляньте всю доступну історію вимірювань.',
                'Choose another date range or view the full available measurement history.'
              )}
            </p>
            {onResetTimeRange && (
              <button
                type="button"
                onClick={onResetTimeRange}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                {t('Показати весь час', 'Show all time')}
              </button>
            )}
          </div>
        ) : (
        <ResponsiveContainer width="100%" height="100%" minHeight={150}>
          <LineChart
            data={chartData}
            margin={isMobileViewport ? { top: 8, right: 8, left: 0, bottom: 2 } : { top: 10, right: 16, left: 4, bottom: 4 }}
            onMouseDown={(e: any) => e && setRefAreaLeft(e.activeLabel)}
            onMouseMove={(e: any) => e && refAreaLeft && setRefAreaRight(e.activeLabel)}
            onMouseUp={zoom}
          >
            <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.08} />
            <XAxis
              allowDataOverflow
              dataKey="timestamp"
              type="number"
              scale="time"
              domain={zoomDomain ? [zoomDomain.x1, zoomDomain.x2] : ['auto', 'auto']}
              tickFormatter={(ts) => {
                if (!ts || isNaN(ts)) return '';
                try {
                  return new Date(ts).toLocaleString(locale, {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                  });
                } catch {
                  return '';
                }
              }}
              height={22}
              minTickGap={isMobileViewport ? 56 : 44}
              tick={{ fill: '#64748b', fontSize: isMobileViewport ? 9 : 10, fontWeight: 700 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              width={isMobileViewport ? 36 : 44}
              domain={[minAxisY, maxAxisY]}
              ticks={sortedTicks}
              tickFormatter={(v) => (modeSummary.allAgronomic ? `${v}%` : `${v}`)}
              tick={{ fill: '#64748b', fontSize: isMobileViewport ? 9 : 10, fontWeight: 800 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              allowEscapeViewBox={{ x: false, y: false }}
              content={
                <CustomTooltip
                  sensorLabels={sensorLabels}
                  sensorCalibrations={sensorCalibrations}
                  displayUnit={effectiveUnit}
                />
              }
            />

            {/* Background Zones: Dynamic FAO-56 % VWC | Agronomic % AW | Mixed | Relative */}
            {effectiveUnit === 'vwc' && primaryAgro ? (
              <>
                {/* Below PWP (critical) */}
                {primaryAgro.soilThresholds.pwp > minAxisY && (
                  <ReferenceArea
                    y1={minAxisY}
                    y2={primaryAgro.soilThresholds.pwp}
                    fill="#fecaca"
                    fillOpacity={0.24}
                  />
                )}
                {/* Irrigation needed zone (PWP .. θ_пп) */}
                <ReferenceArea
                  y1={Math.max(minAxisY, primaryAgro.soilThresholds.pwp)}
                  y2={primaryAgro.thresholdVwc}
                  fill="#fde68a"
                  fillOpacity={0.24}
                />
                {/* Optimal FAO-56 zone (θ_пп .. FC) */}
                <ReferenceArea
                  y1={primaryAgro.thresholdVwc}
                  y2={primaryAgro.soilThresholds.fc}
                  fill="#bbf7d0"
                  fillOpacity={0.28}
                />
                {/* Excess moisture above FC */}
                {maxAxisY > primaryAgro.soilThresholds.fc && (
                  <ReferenceArea
                    y1={primaryAgro.soilThresholds.fc}
                    y2={maxAxisY}
                    fill="#bae6fd"
                    fillOpacity={0.28}
                  />
                )}

                <ReferenceLine
                  y={primaryAgro.soilThresholds.fc}
                  stroke="#0284c7"
                  strokeWidth={1.6}
                  strokeDasharray="3 3"
                  opacity={0.7}
                />
                <ReferenceLine
                  y={primaryAgro.soilThresholds.pwp}
                  stroke="#dc2626"
                  strokeWidth={1.3}
                  opacity={0.45}
                />

                {maxAxisY > primaryAgro.soilThresholds.fc && (
                  <ReferenceLine
                    y={primaryAgro.soilThresholds.fc + (maxAxisY - primaryAgro.soilThresholds.fc) / 2}
                    stroke="none"
                    label={{
                      ...labelProps('#0369a1'),
                      value: isMobileViewport
                        ? `${t('НАДЛИШОК', 'EXCESS')}`
                        : `${t('НАДЛИШОК', 'EXCESS')} (>FC ${primaryAgro.soilThresholds.fc}%)`,
                    }}
                  />
                )}
                <ReferenceLine
                  y={
                    primaryAgro.thresholdVwc +
                    (primaryAgro.soilThresholds.fc - primaryAgro.thresholdVwc) / 2
                  }
                  stroke="none"
                  label={{
                    ...labelProps('#065f46'),
                    value: isMobileViewport ? t('ОПТИМУМ', 'OPTIMAL') : t('ОПТИМАЛЬНА ЗОНА', 'OPTIMAL ZONE'),
                  }}
                />
                <ReferenceLine
                  y={
                    Math.max(minAxisY, primaryAgro.soilThresholds.pwp) +
                    Math.max(1, (primaryAgro.thresholdVwc - Math.max(minAxisY, primaryAgro.soilThresholds.pwp)) / 2)
                  }
                  stroke="none"
                  label={{
                    ...labelProps('#92400e'),
                    value: isMobileViewport ? t('ПОЛИВ', 'IRRIGATE') : t('ПОТРІБЕН ПОЛИВ', 'NEEDS IRRIGATION'),
                  }}
                />
                {primaryAgro.soilThresholds.pwp > minAxisY + 1 && (
                  <ReferenceLine
                    y={minAxisY + (primaryAgro.soilThresholds.pwp - minAxisY) / 2}
                    stroke="none"
                    label={{ ...labelProps('#991b1b'), value: `PWP (${primaryAgro.soilThresholds.pwp}%)` }}
                  />
                )}
              </>
            ) : modeSummary.allAgronomic ? (
              <>
                <ReferenceArea y1={0} y2={15} fill="#fecaca" fillOpacity={0.22} />
                <ReferenceArea
                  y1={15}
                  y2={primaryAgronomicAwThreshold}
                  fill="#fde68a"
                  fillOpacity={0.22}
                />
                <ReferenceArea
                  y1={primaryAgronomicAwThreshold}
                  y2={100}
                  fill="#bbf7d0"
                  fillOpacity={0.26}
                />

                <ReferenceLine y={100} stroke="#0284c7" strokeWidth={1.8} strokeDasharray="3 3" opacity={0.65} />
                <ReferenceLine y={0} stroke="#dc2626" strokeWidth={1.5} opacity={0.45} />

                <ReferenceLine
                  y={primaryAgronomicAwThreshold + (100 - primaryAgronomicAwThreshold) / 2}
                  stroke="none"
                  label={{ ...labelProps('#065f46'), value: t('ОПТИМАЛЬНА ЗОНА', 'OPTIMAL ZONE') }}
                />
                <ReferenceLine
                  y={15 + Math.max(5, (primaryAgronomicAwThreshold - 15) / 2)}
                  stroke="none"
                  label={{ ...labelProps('#92400e'), value: t('ПОЛИВ', 'IRRIGATE') }}
                />
                <ReferenceLine
                  y={7.5}
                  stroke="none"
                  label={{ ...labelProps('#991b1b'), value: '0% · PWP' }}
                />
              </>
            ) : modeSummary.isMixed ? (
              <>
                <ReferenceLine y={100} stroke="#0284c7" strokeWidth={1.5} strokeDasharray="3 3" opacity={0.6} />
              </>
            ) : (
              <>
                <ReferenceArea y1={0} y2={25} fill={UNIFIED_ZONES.dry.color} fillOpacity={0.25} />
                <ReferenceArea y1={25} y2={50} fill={UNIFIED_ZONES.wilting.color} fillOpacity={0.25} />
                <ReferenceArea y1={50} y2={80} fill={UNIFIED_ZONES.optimal.color} fillOpacity={0.25} />
                <ReferenceArea y1={80} y2={100} fill={UNIFIED_ZONES.overwet.color} fillOpacity={0.25} />

                <ReferenceLine y={80} stroke={UNIFIED_ZONES.overwet.stroke} strokeWidth={1.5} opacity={0.3} />
                <ReferenceLine y={50} stroke={UNIFIED_ZONES.optimal.stroke} strokeWidth={1.5} opacity={0.3} />
                <ReferenceLine y={25} stroke={UNIFIED_ZONES.dry.stroke} strokeWidth={1.5} opacity={0.3} />

                <ReferenceLine
                  y={90}
                  stroke="none"
                  label={{ ...labelProps('#1e40af'), value: t('ПЕРЕЗВОЛ. (80-100)', 'OVERWET (80-100)') }}
                />
                <ReferenceLine
                  y={65}
                  stroke="none"
                  label={{ ...labelProps('#065f46'), value: t('ОПТИМУМ (50-80)', 'OPTIMAL (50-80)') }}
                />
                <ReferenceLine
                  y={37.5}
                  stroke="none"
                  label={{ ...labelProps('#92400e'), value: t("В'ЯНЕННЯ (25-50)", 'WILTING (25-50)') }}
                />
                <ReferenceLine
                  y={12.5}
                  stroke="none"
                  label={{ ...labelProps('#991b1b'), value: t('СУХО (0-25)', 'DRY (0-25)') }}
                />
              </>
            )}

            {/* Vertical "Now" separator when forecast trajectory is shown */}
            {showForecastLine && singleSensorForecast && lastLiveTimestamp && (
              <ReferenceLine
                x={lastLiveTimestamp}
                stroke="#0f766e"
                strokeDasharray="4 4"
                strokeWidth={1.5}
                label={{
                  value: isMobileViewport
                    ? `${t('Прогноз', 'Forecast')} ${effectiveForecastDays}${t('д', 'd')}`
                    : `${t('Зараз → Прогноз', 'Now → Forecast')} (${effectiveForecastDays}${t('д', 'd')})`,
                  position: 'insideTopRight',
                  fill: '#0f766e',
                  fontSize: isMobileViewport ? 8 : 9,
                  fontWeight: 900,
                }}
              />
            )}

            {/* Blue dashed pre-irrigation threshold lines */}
            {activeThresholds.map((item) => (
              <ReferenceLine
                key={`pre-irrigation-${item.sensor}-${item.value}`}
                y={item.value}
                stroke="#2563eb"
                strokeDasharray="6 4"
                strokeWidth={2.2}
                label={{
                  position: 'insideTopLeft',
                  value: isMobileViewport
                    ? `${t('Поріг', 'Thr.')} ${Number(item.value).toFixed(1)}${modeSummary.allAgronomic ? '%' : ''}`
                    : item.label,
                  fill: '#1d4ed8',
                  fontWeight: 800,
                  fontSize: isMobileViewport ? 9 : 10,
                  offset: isMobileViewport ? 4 : 6,
                  className:
                    'drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)] dark:drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]',
                }}
              />
            ))}

            {/* Live historical lines */}
            {selectedSensors.map((sensor, index) => (
              <Line
                key={sensor}
                type="monotone"
                dataKey={effectiveUnit === 'vwc' ? `vwc_${sensor}` : sensor}
                stroke={colors[index % colors.length]}
                strokeWidth={3}
                dot={false}
                activeDot={{ r: 6, stroke: '#fff', strokeWidth: 3 }}
                connectNulls
                animationDuration={500}
              />
            ))}

            {/* 7-day dashed forecast line for focused agronomic station */}
            {showForecastLine && singleSensorForecast && primarySensor && (
              <Line
                type="monotone"
                dataKey={`forecast_${primarySensor}`}
                stroke="#0f766e"
                strokeWidth={2.5}
                strokeDasharray="6 4"
                dot={{ r: 3.5, fill: '#0f766e', stroke: '#ffffff', strokeWidth: 1.5 }}
                activeDot={{ r: 6, fill: '#0f766e', stroke: '#ffffff', strokeWidth: 2 }}
                connectNulls
                animationDuration={500}
              />
            )}

            {refAreaLeft && refAreaRight && (
              <ReferenceArea x1={refAreaLeft} x2={refAreaRight} fill="#3b82f6" fillOpacity={0.2} />
            )}
          </LineChart>
        </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};

export default SoilMoistureChart;
