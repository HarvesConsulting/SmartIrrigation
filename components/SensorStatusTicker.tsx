import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BatteryWarning,
  CheckCircle2,
  Droplets,
  Pause,
  Play,
  Thermometer,
  TrendingDown,
  TrendingUp,
  WifiOff,
} from 'lucide-react';
import type {
  BatteryEvaluation,
  IrrigationForecastResult,
  MoistureEvaluation,
  MultiSensorChartDataPoint,
  SensorCalibration,
} from '../types';
import { evaluateMoisture } from '../utils/moistureModel';
import { useLanguage } from '../contexts/LanguageContext';
import { formatLocalizedSensorShort } from '../utils/i18nHelpers';

interface SensorStatusTickerProps {
  sensorColumns: string[];
  sensorLabels: Record<string, string>;
  sensorCalibrations: Record<string, SensorCalibration>;
  preIrrigationThresholds: Record<string, number>;
  baseChartData: MultiSensorChartDataPoint[];
  latestEvaluatedPoints: MultiSensorChartDataPoint[];
  forecastsBySensor: Record<string, IrrigationForecastResult>;
  errorSensors: Set<string>;
  offlineSensors: Set<string>;
  batteryDisconnectedSensors: Set<string>;
  isLoading?: boolean;
  onFocusSensor?: (sensorName: string) => void;
}

type TickerSeverity = 'critical' | 'warning' | 'info' | 'ok';

interface TickerItem {
  id: string;
  severity: TickerSeverity;
  text: string;
  sensorName?: string;
  icon: 'ok' | 'offline' | 'alert' | 'rise' | 'drop' | 'temp' | 'water' | 'battery';
}

const SHARP_CHANGE_WINDOW_MS = 3 * 60 * 60 * 1000; // 3 hours
const SHARP_CHANGE_MIN_GAP_MS = 15 * 60 * 1000;    // at least 15 minutes between compared points
const SHARP_MOISTURE_RISE_THRESHOLD = 12;          // +12% AW or index
const SHARP_MOISTURE_DROP_THRESHOLD = -10;         // -10% AW or index
const SHARP_TEMP_DELTA_THRESHOLD = 4.0;            // ±4.0°C soil temp swing

const formatDurationShort = (ms: number, isEn: boolean): string => {
  const mins = Math.max(15, Math.round(ms / 60000));
  if (mins < 60) {
    return isEn ? `${mins}m` : `${mins} хв`;
  }
  const hours = mins / 60;
  const rounded = hours >= 2.5 ? Math.round(hours) : Math.round(hours * 10) / 10;
  return isEn ? `${rounded}h` : `${rounded} год`;
};

const SensorStatusTicker: React.FC<SensorStatusTickerProps> = ({
  sensorColumns,
  sensorLabels,
  sensorCalibrations,
  preIrrigationThresholds,
  baseChartData,
  latestEvaluatedPoints,
  forecastsBySensor,
  errorSensors,
  offlineSensors,
  isLoading = false,
  onFocusSensor,
}) => {
  const { lang, isEn, t } = useLanguage();
  const [isPaused, setIsPaused] = useState(false);

  const items = useMemo<TickerItem[]>(() => {
    if (sensorColumns.length === 0) {
      return [
        {
          id: 'loading-or-empty',
          severity: 'info',
          icon: 'ok',
          text: isLoading
            ? t('Оновлюємо телеметрію станцій...', 'Updating station telemetry...')
            : t('Очікуємо дані від датчиків станцій', 'Waiting for station sensor readings'),
        },
      ];
    }

    const result: TickerItem[] = [];
    const latestPoint = latestEvaluatedPoints[latestEvaluatedPoints.length - 1] || null;
    const total = sensorColumns.length;

    const getName = (sensor: string) =>
      formatLocalizedSensorShort(sensor, sensorLabels[sensor], lang);

    const offlineList = sensorColumns.filter((s) => offlineSensors.has(s));
    const delayedList = sensorColumns.filter((s) => !offlineSensors.has(s) && errorSensors.has(s));
    const onlineCount = total - offlineList.length;

    // 1. Overall station connectivity ("чи всі працюють")
    if (offlineList.length === 0 && delayedList.length === 0) {
      result.push({
        id: 'fleet-ok',
        severity: 'ok',
        icon: 'ok',
        text: isEn
          ? `All stations online (${onlineCount}/${total} active)`
          : `Усі станції працюють (${onlineCount}/${total} онлайн)`,
      });
    } else {
      if (offlineList.length > 0) {
        const names = offlineList.map(getName).join(', ');
        result.push({
          id: 'fleet-offline',
          severity: 'critical',
          icon: 'offline',
          sensorName: offlineList[0],
          text: isEn
            ? `Offline >90m (${offlineList.length}/${total}): ${names}`
            : `Немає зв’язку >90 хв (${offlineList.length}/${total}): ${names}`,
        });
      }
      if (delayedList.length > 0) {
        const names = delayedList.map(getName).join(', ');
        result.push({
          id: 'fleet-delayed',
          severity: 'warning',
          icon: 'alert',
          sensorName: delayedList[0],
          text: isEn
            ? `Delayed signal 30–90m: ${names}`
            : `Затримка сигналу 30–90 хв: ${names}`,
        });
      }
      if (onlineCount > 0 && offlineList.length > 0) {
        result.push({
          id: 'fleet-online-partial',
          severity: 'info',
          icon: 'ok',
          text: isEn
            ? `Online stations: ${onlineCount}/${total}`
            : `Активні станції: ${onlineCount}/${total}`,
        });
      }
    }

    let sharpChangeCount = 0;
    const moistureSamples: number[] = [];
    const tempSamples: number[] = [];

    // 2. Per-sensor health, AIR contact, sharp changes, moisture stress, and battery
    sensorColumns.forEach((sensor) => {
      const name = getName(sensor);
      const isOffline = offlineSensors.has(sensor);
      const calibration = sensorCalibrations[sensor];
      const threshold = preIrrigationThresholds[sensor];
      const evalObj = latestPoint?.[`eval_${sensor}`] as MoistureEvaluation | undefined;
      const battEval = latestPoint?.[`batt_eval_${sensor}`] as BatteryEvaluation | undefined;
      const forecast = forecastsBySensor[sensor];

      // Probe contact / range issues
      if (!isOffline && evalObj) {
        if (evalObj.state === 'AIR') {
          result.push({
            id: `air-${sensor}`,
            severity: 'critical',
            icon: 'alert',
            sensorName: sensor,
            text: isEn
              ? `Soil contact lost (AIR): ${name}`
              : `Втрата контакту з ґрунтом (AIR): ${name}`,
          });
        } else if (evalObj.state === 'OUT_OF_RANGE') {
          result.push({
            id: `oor-${sensor}`,
            severity: 'warning',
            icon: 'alert',
            sensorName: sensor,
            text: isEn
              ? `Signal out of range: ${name} — check calibration`
              : `Показник поза межами діапазону: ${name} — перевірте калібрування`,
          });
        } else {
          const metricVal =
            evalObj.mode === 'agronomic' ? evalObj.awPercent : evalObj.index;
          if (typeof metricVal === 'number' && Number.isFinite(metricVal)) {
            moistureSamples.push(metricVal);
          }

          // Urgent dryness or overwatering
          if (
            evalObj.state === 'WILTING' ||
            evalObj.state === 'DRY' ||
            (evalObj.mode === 'agronomic' &&
              forecast &&
              (forecast.status === 'irrigate_now' || forecast.daysUntilIrrigation === 0))
          ) {
            const valText =
              evalObj.mode === 'agronomic' && evalObj.awPercent !== null
                ? `${Math.round(evalObj.awPercent)}% AW`
                : evalObj.index !== null
                ? `${Math.round(evalObj.index)}/100`
                : '';
            result.push({
              id: `dry-${sensor}`,
              severity: evalObj.state === 'WILTING' ? 'critical' : 'warning',
              icon: 'water',
              sensorName: sensor,
              text: isEn
                ? `Irrigation needed: ${name}${valText ? ` (${valText})` : ''}`
                : `Потрібен полив: ${name}${valText ? ` (${valText})` : ''}`,
            });
          } else if (evalObj.state === 'OVERWET') {
            const valText =
              evalObj.mode === 'agronomic' && evalObj.awPercent !== null
                ? `${Math.round(evalObj.awPercent)}% AW`
                : evalObj.index !== null
                ? `${Math.round(evalObj.index)}/100`
                : '';
            result.push({
              id: `wet-${sensor}`,
              severity: 'info',
              icon: 'water',
              sensorName: sensor,
              text: isEn
                ? `Overwatered soil: ${name}${valText ? ` (${valText})` : ''}`
                : `Перезволоження ґрунту: ${name}${valText ? ` (${valText})` : ''}`,
            });
          }
        }
      }

      // Battery alerts
      if (!isOffline && battEval && (battEval.status === 'critical' || battEval.status === 'low')) {
        const pctStr = battEval.percent !== null ? `${battEval.percent}%` : '';
        const voltStr =
          battEval.correctedVoltage !== null
            ? `${battEval.correctedVoltage.toFixed(2)} ${isEn ? 'V' : 'В'}`
            : '';
        const details = [pctStr, voltStr].filter(Boolean).join(' · ');
        result.push({
          id: `batt-${sensor}`,
          severity: battEval.status === 'critical' ? 'critical' : 'warning',
          icon: 'battery',
          sensorName: sensor,
          text: isEn
            ? `${battEval.status === 'critical' ? 'Critical' : 'Low'} battery: ${name}${details ? ` (${details})` : ''}`
            : `${battEval.status === 'critical' ? 'Критичний' : 'Низький'} заряд АКБ: ${name}${details ? ` (${details})` : ''}`,
        });
      }

      // Collect latest temperature
      const latestTempRaw = latestPoint?.[`temp_${sensor}`];
      const latestTemp =
        latestTempRaw !== undefined && latestTempRaw !== null && latestTempRaw !== '' && !isNaN(Number(latestTempRaw))
          ? Number(latestTempRaw)
          : null;
      if (!isOffline && latestTemp !== null) {
        tempSamples.push(latestTemp);
      }

      // 3. Sharp moisture & temperature changes in the last 3 hours
      if (!isOffline && baseChartData.length >= 2) {
        let endIdx = -1;
        let endTs = 0;
        let endMetric: number | null = null;
        let endTemp: number | null = null;

        for (let i = baseChartData.length - 1; i >= Math.max(0, baseChartData.length - 40); i--) {
          const pt = baseChartData[i];
          const rawVal = Number(pt[sensor]);
          if (isNaN(rawVal)) continue;
          const ev = evaluateMoisture(rawVal, calibration, threshold);
          if (ev.state === 'AIR' || ev.state === 'OUT_OF_RANGE') continue;
          const metric = ev.mode === 'agronomic' ? ev.awPercent : ev.index;
          if (metric === null || isNaN(metric)) continue;

          endIdx = i;
          endTs = pt.timestamp;
          endMetric = metric;
          const tRaw = pt[`temp_${sensor}`];
          if (tRaw !== undefined && tRaw !== null && tRaw !== '' && !isNaN(Number(tRaw))) {
            endTemp = Number(tRaw);
          }
          break;
        }

        if (endIdx > 0 && endMetric !== null) {
          const windowStart = endTs - SHARP_CHANGE_WINDOW_MS;
          let baselineTs = 0;
          let baselineMetric: number | null = null;
          let baselineTemp: number | null = null;
          let baselineTempTs = 0;

          // Scan backward within 3h window to find the earliest valid baseline point (>=15m ago)
          for (let i = endIdx - 1; i >= 0; i--) {
            const pt = baseChartData[i];
            if (pt.timestamp < windowStart) break;
            if (endTs - pt.timestamp < SHARP_CHANGE_MIN_GAP_MS) continue;

            const rawVal = Number(pt[sensor]);
            if (!isNaN(rawVal)) {
              const ev = evaluateMoisture(rawVal, calibration, threshold);
              if (ev.state !== 'AIR' && ev.state !== 'OUT_OF_RANGE') {
                const metric = ev.mode === 'agronomic' ? ev.awPercent : ev.index;
                if (metric !== null && !isNaN(metric)) {
                  baselineMetric = metric;
                  baselineTs = pt.timestamp;
                }
              }
            }

            if (endTemp !== null) {
              const tRaw = pt[`temp_${sensor}`];
              if (tRaw !== undefined && tRaw !== null && tRaw !== '' && !isNaN(Number(tRaw))) {
                baselineTemp = Number(tRaw);
                baselineTempTs = pt.timestamp;
              }
            }
          }

          if (baselineMetric !== null && baselineTs > 0) {
            const delta = endMetric - baselineMetric;
            const spanLabel = formatDurationShort(endTs - baselineTs, isEn);
            const unit = (calibration?.mode || 'relative') === 'agronomic' ? '% AW' : '%';

            if (delta >= SHARP_MOISTURE_RISE_THRESHOLD) {
              sharpChangeCount++;
              result.push({
                id: `rise-${sensor}`,
                severity: 'info',
                icon: 'rise',
                sensorName: sensor,
                text: isEn
                  ? `Sharp moisture rise: ${name} (+${Math.round(delta)}${unit} in ${spanLabel} · likely irrigation or rain)`
                  : `Різке зростання вологості: ${name} (+${Math.round(delta)}${unit} за ${spanLabel} · ймовірний полив або дощ)`,
              });
            } else if (delta <= SHARP_MOISTURE_DROP_THRESHOLD) {
              sharpChangeCount++;
              result.push({
                id: `drop-${sensor}`,
                severity: 'warning',
                icon: 'drop',
                sensorName: sensor,
                text: isEn
                  ? `Sharp moisture drop: ${name} (${Math.round(delta)}${unit} in ${spanLabel} · rapid drying or probe shift)`
                  : `Різке падіння вологості: ${name} (${Math.round(delta)}${unit} за ${spanLabel} · швидке підсихання або зсув датчика)`,
              });
            }
          }

          if (endTemp !== null && baselineTemp !== null && baselineTempTs > 0) {
            const deltaT = endTemp - baselineTemp;
            if (Math.abs(deltaT) >= SHARP_TEMP_DELTA_THRESHOLD) {
              sharpChangeCount++;
              const spanLabel = formatDurationShort(endTs - baselineTempTs, isEn);
              const sign = deltaT > 0 ? '+' : '';
              result.push({
                id: `temp-${sensor}`,
                severity: 'warning',
                icon: 'temp',
                sensorName: sensor,
                text: isEn
                  ? `Sharp soil temp shift: ${name} (${sign}${deltaT.toFixed(1)}°C in ${spanLabel})`
                  : `Різкий стрибок температури ґрунту: ${name} (${sign}${deltaT.toFixed(1)}°C за ${spanLabel})`,
              });
            }
          }
        }
      }
    });

    // 4. Add calm stability & average summary metrics
    if (sharpChangeCount === 0 && onlineCount > 0) {
      result.push({
        id: 'stability-ok',
        severity: 'ok',
        icon: 'ok',
        text: isEn
          ? 'No sharp moisture or temperature spikes in the last 3h'
          : 'Різких змін вологості й температури за останні 3 год не виявлено',
      });
    }

    if (moistureSamples.length > 0 || tempSamples.length > 0) {
      const parts: string[] = [];
      if (moistureSamples.length > 0) {
        const avgM = moistureSamples.reduce((a, b) => a + b, 0) / moistureSamples.length;
        parts.push(
          isEn ? `Avg moisture: ${Math.round(avgM)}%` : `Середня вологість: ${Math.round(avgM)}%`
        );
      }
      if (tempSamples.length > 0) {
        const avgT = tempSamples.reduce((a, b) => a + b, 0) / tempSamples.length;
        parts.push(
          isEn ? `Soil temp: ${avgT.toFixed(1)}°C` : `Температура ґрунту: ${avgT.toFixed(1)}°C`
        );
      }
      if (parts.length > 0) {
        result.push({
          id: 'fleet-summary',
          severity: 'info',
          icon: 'water',
          text: parts.join(' · '),
        });
      }
    }

    // Sort so critical alerts surface first right after overall connectivity status
    const severityRank: Record<TickerSeverity, number> = {
      critical: 0,
      warning: 1,
      info: 2,
      ok: 3,
    };

    const [first, ...rest] = result;
    rest.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
    return first ? [first, ...rest] : result;
  }, [
    sensorColumns,
    sensorLabels,
    sensorCalibrations,
    preIrrigationThresholds,
    baseChartData,
    latestEvaluatedPoints,
    forecastsBySensor,
    errorSensors,
    offlineSensors,
    isLoading,
    lang,
    isEn,
    t,
  ]);

  const durationSec = useMemo(() => {
    const totalChars = items.reduce((sum, item) => sum + item.text.length + 8, 0);
    return Math.max(24, Math.min(72, Math.round(totalChars * 0.24)));
  }, [items]);

  const renderIcon = (icon: TickerItem['icon'], severity: TickerSeverity) => {
    const colorClass =
      severity === 'critical'
        ? 'text-red-600 dark:text-red-400'
        : severity === 'warning'
        ? 'text-amber-600 dark:text-amber-400'
        : severity === 'ok'
        ? 'text-emerald-700 dark:text-emerald-400'
        : 'text-sky-700 dark:text-sky-400';

    const cls = `w-3.5 h-3.5 shrink-0 ${colorClass}`;
    switch (icon) {
      case 'offline':
        return <WifiOff className={cls} />;
      case 'alert':
        return <AlertTriangle className={cls} />;
      case 'rise':
        return <TrendingUp className={cls} />;
      case 'drop':
        return <TrendingDown className={cls} />;
      case 'temp':
        return <Thermometer className={cls} />;
      case 'water':
        return <Droplets className={cls} />;
      case 'battery':
        return <BatteryWarning className={cls} />;
      case 'ok':
      default:
        return <CheckCircle2 className={cls} />;
    }
  };

  const renderTrackItems = (duplicateKey: string) =>
    items.map((item, idx) => {
      const textColor =
        item.severity === 'critical'
          ? 'text-red-800 dark:text-red-300 font-bold'
          : item.severity === 'warning'
          ? 'text-amber-900 dark:text-amber-200 font-bold'
          : item.severity === 'ok'
          ? 'text-green-950 dark:text-green-100 font-semibold'
          : 'text-gray-800 dark:text-gray-200 font-semibold';

      const content = (
        <span className={`inline-flex items-center gap-1.5 text-xs tabular-nums whitespace-nowrap ${textColor}`}>
          {renderIcon(item.icon, item.severity)}
          <span>{item.text}</span>
        </span>
      );

      return (
        <React.Fragment key={`${duplicateKey}-${item.id}-${idx}`}>
          {item.sensorName && onFocusSensor ? (
            <button
              type="button"
              onClick={() => onFocusSensor(item.sensorName!)}
              className="inline-flex items-center hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600 rounded px-1 py-0.5 transition-colors cursor-pointer"
              title={t('Перейти до графіка цієї станції', 'Open chart for this station')}
            >
              {content}
            </button>
          ) : (
            <span className="inline-flex items-center px-1 py-0.5">{content}</span>
          )}
          <span
            aria-hidden="true"
            className="mx-3.5 text-green-500/70 dark:text-green-700 select-none font-bold"
          >
            ·
          </span>
        </React.Fragment>
      );
    });

  return (
    <div
      role="region"
      aria-label={t('Аналіз стану датчиків', 'Sensor status analysis')}
      className="w-full bg-green-50/95 dark:bg-green-950/55 border-b border-green-200/90 dark:border-green-900/70 text-green-950 dark:text-green-100"
    >
      <div className="w-full max-w-7xl mx-auto px-4 h-9 flex items-center gap-3">
        {/* Static Left Label */}
        <div className="inline-flex items-center gap-1.5 text-[11px] font-black text-green-900 dark:text-green-300 whitespace-nowrap shrink-0 pr-3 border-r border-green-200/95 dark:border-green-800/80">
          <Activity className="w-3.5 h-3.5 text-green-700 dark:text-green-400 shrink-0" />
          <span className="hidden sm:inline">{t('Аналіз датчиків', 'Sensor analysis')}</span>
          <span className="sm:hidden">{t('Стан', 'Status')}</span>
        </div>

        {/* Seamless Scrolling Viewport */}
        <div className="relative flex-grow overflow-hidden group">
          <div
            className="sensor-ticker-track flex items-center w-max"
            style={{
              animationDuration: `${durationSec}s`,
              animationPlayState: isPaused ? 'paused' : 'running',
            }}
          >
            <div className="flex items-center shrink-0">{renderTrackItems('a')}</div>
            <div className="flex items-center shrink-0" aria-hidden="true">
              {renderTrackItems('b')}
            </div>
          </div>
        </div>

        {/* Pause / Play Control */}
        <button
          type="button"
          onClick={() => setIsPaused((prev) => !prev)}
          className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-green-800 dark:text-green-300 hover:bg-green-200/75 dark:hover:bg-green-900/60 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600"
          title={isPaused ? t('Продовжити рядок', 'Resume ticker') : t('Призупинити рядок', 'Pause ticker')}
          aria-label={isPaused ? t('Продовжити рядок', 'Resume ticker') : t('Призупинити рядок', 'Pause ticker')}
        >
          {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
};

export default SensorStatusTicker;
