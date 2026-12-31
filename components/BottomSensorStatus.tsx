import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronUp,
  Clock,
  Droplets,
  Radio,
  Waves,
  X,
} from 'lucide-react';
import type {
  IrrigationForecastResult,
  IrrigationRecommendationResult,
  MoistureEvaluation,
  MultiSensorChartDataPoint,
  SensorCalibration,
  SparklinePoint,
} from '../types';
import type { DynamicThresholdContext } from '../utils/waterBalance';
import { evaluateMoisture } from '../utils/moistureModel';
import {
  classifyStationOverviewCategory,
  evaluateIrrigationDecision,
  formatFieldCardHeading,
  type FarmOverviewFilter,
} from '../utils/irrigationDecision';
import { useLanguage } from '../contexts/LanguageContext';

export interface BottomSensorStatusProps {
  sensorColumns: string[];
  sensorLabels: Record<string, string>;
  sensorCalibrations: Record<string, SensorCalibration>;
  preIrrigationThresholds: Record<string, number>;
  latestDataPoint: MultiSensorChartDataPoint | null;
  forecastsBySensor: Record<string, IrrigationForecastResult>;
  irrigationRecommendationsBySensor?: Record<string, IrrigationRecommendationResult>;
  todayDynamicContextBySensor: Record<string, DynamicThresholdContext>;
  recent24hPointsBySensor?: Record<string, SparklinePoint[]>;
  errorSensors: Set<string>;
  offlineSensors: Set<string>;
  activeFilter: FarmOverviewFilter;
  onSelectFilter: (filter: FarmOverviewFilter) => void;
  isLoading: boolean;
}

const formatSensorList = (names: string[], maxVisible = 3): string => {
  if (names.length === 0) return '';
  if (names.length <= maxVisible) return names.join(', ');
  return `${names.slice(0, maxVisible).join(', ')} +${names.length - maxVisible}`;
};

const BottomSensorStatus: React.FC<BottomSensorStatusProps> = ({
  sensorColumns,
  sensorLabels,
  sensorCalibrations,
  preIrrigationThresholds,
  latestDataPoint,
  forecastsBySensor,
  irrigationRecommendationsBySensor,
  todayDynamicContextBySensor,
  recent24hPointsBySensor,
  errorSensors,
  offlineSensors,
  activeFilter,
  onSelectFilter,
  isLoading,
}) => {
  const { lang, t } = useLanguage();
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isDetailsOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsDetailsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsDetailsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDetailsOpen]);

  const summary = useMemo(() => {
    const total = sensorColumns.length;
    const offlineNames: string[] = [];
    const delayedNames: string[] = [];
    const irrigateNowNames: string[] = [];
    const prepareNames: string[] = [];
    const noIrrigationNames: string[] = [];
    const overwetNames: string[] = [];
    const noDataNames: string[] = [];

    if (total === 0 || !latestDataPoint) {
      return {
        total,
        online: 0,
        offlineNames,
        delayedNames,
        irrigateNowNames,
        prepareNames,
        noIrrigationNames,
        overwetNames,
        noDataNames,
      };
    }

    sensorColumns.forEach((sensor) => {
      const rawAdc = Number(latestDataPoint[`raw_${sensor}`] ?? latestDataPoint[sensor]);
      const isMissing = isNaN(rawAdc);
      const isOffline = isMissing || offlineSensors.has(sensor);
      const isError = !isOffline && errorSensors.has(sensor);

      const calibration = sensorCalibrations[sensor];
      const threshold = preIrrigationThresholds[sensor];
      const evaluation: MoistureEvaluation =
        (latestDataPoint[`eval_${sensor}`] as MoistureEvaluation | undefined) ??
        evaluateMoisture(rawAdc, calibration, threshold, todayDynamicContextBySensor[sensor]);
      const forecast = forecastsBySensor[sensor];

      const { shortSensorName } = formatFieldCardHeading({
        sensor,
        customLabel: sensorLabels[sensor],
        calibration,
        evaluation,
        lang,
      });

      if (isOffline) {
        offlineNames.push(shortSensorName);
      } else if (isError) {
        delayedNames.push(shortSensorName);
      }

      const decision = evaluateIrrigationDecision({
        evaluation,
        forecast,
        irrigationRecommendation: irrigationRecommendationsBySensor?.[sensor] ?? null,
        threshold,
        recentPoints: recent24hPointsBySensor?.[sensor],
        isOffline,
        isError,
        lang,
      });

      const category = classifyStationOverviewCategory(decision.code);
      switch (category) {
        case 'irrigate_now':
          irrigateNowNames.push(shortSensorName);
          break;
        case 'prepare':
          prepareNames.push(shortSensorName);
          break;
        case 'no_irrigation':
          noIrrigationNames.push(shortSensorName);
          break;
        case 'overwet':
          overwetNames.push(shortSensorName);
          break;
        case 'no_data':
          noDataNames.push(shortSensorName);
          break;
      }
    });

    const online = Math.max(0, total - offlineNames.length);

    return {
      total,
      online,
      offlineNames,
      delayedNames,
      irrigateNowNames,
      prepareNames,
      noIrrigationNames,
      overwetNames,
      noDataNames,
    };
  }, [
    sensorColumns,
    sensorLabels,
    sensorCalibrations,
    preIrrigationThresholds,
    latestDataPoint,
    forecastsBySensor,
    irrigationRecommendationsBySensor,
    todayDynamicContextBySensor,
    recent24hPointsBySensor,
    errorSensors,
    offlineSensors,
    lang,
  ]);

  if (summary.total === 0) {
    if (isLoading) {
      return (
        <div
          className="w-full h-[48px] sm:h-[54px] rounded-xl sm:rounded-2xl bg-slate-50/90 dark:bg-slate-950/85 border border-gray-200/90 dark:border-gray-700/80 shadow-inner px-3 flex items-center justify-between gap-3"
          aria-hidden="true"
        >
          <div className="h-5 flex-1 rounded-md bg-gray-200/70 dark:bg-gray-800/80 animate-pulse" />
          <div className="h-5 flex-1 rounded-md bg-gray-200/70 dark:bg-gray-800/80 animate-pulse" />
          <div className="h-5 flex-1 rounded-md bg-gray-200/70 dark:bg-gray-800/80 animate-pulse" />
          <div className="h-5 flex-1 rounded-md bg-gray-200/70 dark:bg-gray-800/80 animate-pulse" />
        </div>
      );
    }
    return null;
  }

  const prefixSensors = (names: string[], fallback: string) => {
    if (names.length === 0) return fallback;
    const prefix = names.length === 1 ? t('Датчик', 'Sensor') : t('Датчики', 'Sensors');
    return `${prefix} ${formatSensorList(names, 3)}`;
  };

  const onlineSubtitle =
    summary.offlineNames.length === 0 && summary.delayedNames.length === 0
      ? t('Усі станції на зв’язку', 'All stations online')
      : summary.offlineNames.length > 0
      ? `${t('Не на зв’язку', 'Offline')}: ${formatSensorList(summary.offlineNames, 3)}`
      : `${t('Затримка', 'Delayed')}: ${formatSensorList(summary.delayedNames, 3)}`;

  const handleToggle = (target: FarmOverviewFilter, closePopover = false) => {
    if (target === 'all') {
      onSelectFilter('all');
    } else {
      onSelectFilter(activeFilter === target ? 'all' : target);
    }
    if (closePopover) setIsDetailsOpen(false);
  };

  const categories: {
    id: FarmOverviewFilter;
    label: string;
    shortLabel: string;
    count: number;
    subtitle: string;
    icon: React.ReactNode;
    valueClass: string;
    activeBgClass: string;
    activeBarClass: string;
    rowActiveClass: string;
  }[] = [
    {
      id: 'irrigate_now',
      label: t('Потрібен полив', 'Irrigation needed'),
      shortLabel: t('Полив', 'Irrigate'),
      count: summary.irrigateNowNames.length,
      subtitle: prefixSensors(
        summary.irrigateNowNames,
        t('Немає полів для поливу сьогодні', 'No fields needing irrigation today')
      ),
      icon: (
        <Droplets
          className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 ${
            summary.irrigateNowNames.length > 0
              ? 'text-red-600 dark:text-red-400'
              : 'text-gray-400 dark:text-gray-500'
          }`}
        />
      ),
      valueClass:
        summary.irrigateNowNames.length > 0
          ? 'text-red-600 dark:text-red-400'
          : 'text-gray-400 dark:text-gray-600',
      activeBgClass: 'bg-red-500/[0.08] dark:bg-red-400/[0.12]',
      activeBarClass: 'bg-red-500 dark:bg-red-400',
      rowActiveClass:
        'bg-red-50/90 dark:bg-red-950/35 border-red-300/90 dark:border-red-700/70',
    },
    {
      id: 'prepare',
      label: t('Скоро потрібен полив', 'Irrigate soon'),
      shortLabel: t('Скоро', 'Soon'),
      count: summary.prepareNames.length,
      subtitle: prefixSensors(
        summary.prepareNames,
        t('Немає полів на черзі', 'No fields approaching threshold')
      ),
      icon: (
        <Clock
          className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 ${
            summary.prepareNames.length > 0
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-gray-400 dark:text-gray-500'
          }`}
        />
      ),
      valueClass:
        summary.prepareNames.length > 0
          ? 'text-amber-700 dark:text-amber-400'
          : 'text-gray-400 dark:text-gray-600',
      activeBgClass: 'bg-amber-500/[0.09] dark:bg-amber-400/[0.12]',
      activeBarClass: 'bg-amber-500 dark:bg-amber-400',
      rowActiveClass:
        'bg-amber-50/90 dark:bg-amber-950/35 border-amber-300/90 dark:border-amber-700/70',
    },
    {
      id: 'no_irrigation',
      label: t('Полив не потрібен', 'No irrigation needed'),
      shortLabel: t('Норма', 'OK'),
      count: summary.noIrrigationNames.length,
      subtitle: prefixSensors(
        summary.noIrrigationNames,
        t('Немає станцій у нормі', 'No stations in range')
      ),
      icon: (
        <CheckCircle2
          className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 ${
            summary.noIrrigationNames.length > 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-gray-400 dark:text-gray-500'
          }`}
        />
      ),
      valueClass:
        summary.noIrrigationNames.length > 0
          ? 'text-emerald-700 dark:text-emerald-400'
          : 'text-gray-400 dark:text-gray-600',
      activeBgClass: 'bg-emerald-500/[0.08] dark:bg-emerald-400/[0.12]',
      activeBarClass: 'bg-emerald-600 dark:bg-emerald-400',
      rowActiveClass:
        'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-300/90 dark:border-emerald-700/70',
    },
    {
      id: 'overwet',
      label: t('Надлишок вологи', 'Excess moisture'),
      shortLabel: t('Надлишок', 'Excess'),
      count: summary.overwetNames.length,
      subtitle: prefixSensors(
        summary.overwetNames,
        t('Перезволоження немає', 'No excess moisture')
      ),
      icon: (
        <Waves
          className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 ${
            summary.overwetNames.length > 0
              ? 'text-sky-600 dark:text-sky-400'
              : 'text-gray-400 dark:text-gray-500'
          }`}
        />
      ),
      valueClass:
        summary.overwetNames.length > 0
          ? 'text-sky-700 dark:text-sky-400'
          : 'text-gray-400 dark:text-gray-600',
      activeBgClass: 'bg-sky-500/[0.09] dark:bg-sky-400/[0.12]',
      activeBarClass: 'bg-sky-500 dark:bg-sky-400',
      rowActiveClass:
        'bg-sky-50/90 dark:bg-sky-950/35 border-sky-300/90 dark:border-sky-700/70',
    },
    {
      id: 'no_data',
      label: t('Немає актуальних даних', 'No current data'),
      shortLabel: t('Без даних', 'No data'),
      count: summary.noDataNames.length,
      subtitle: prefixSensors(
        summary.noDataNames,
        t('Усі дані актуальні', 'All readings up to date')
      ),
      icon: (
        <AlertTriangle
          className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 ${
            summary.noDataNames.length > 0
              ? 'text-gray-700 dark:text-gray-200'
              : 'text-gray-400 dark:text-gray-500'
          }`}
        />
      ),
      valueClass:
        summary.noDataNames.length > 0
          ? 'text-gray-800 dark:text-gray-100'
          : 'text-gray-400 dark:text-gray-600',
      activeBgClass: 'bg-gray-500/[0.1] dark:bg-gray-300/[0.1]',
      activeBarClass: 'bg-gray-600 dark:bg-gray-300',
      rowActiveClass:
        'bg-gray-100/95 dark:bg-gray-800 border-gray-300 dark:border-gray-600',
    },
  ];

  return (
    <div
      ref={containerRef}
      className="relative flex items-center w-full"
      aria-label={t('Монітор стану станцій', 'Station status monitor')}
    >
      {/* Embedded Bottom Station Monitor (Paired with TopBarMoistureMonitor) */}
      <div className="w-full h-[48px] sm:h-[54px] rounded-xl sm:rounded-2xl bg-slate-50/90 dark:bg-slate-950/85 border border-gray-200/90 dark:border-gray-700/80 shadow-inner flex items-stretch overflow-hidden">
        {/* Scrollable Multi-Channel Telemetry Readout Strip */}
        <div className="flex-1 flex items-stretch divide-x divide-gray-200/85 dark:divide-gray-800/90 overflow-x-auto no-scrollbar min-w-0">
          {/* Channel 1: Stations Online */}
          <button
            type="button"
            onClick={() => handleToggle('all')}
            aria-pressed={activeFilter === 'all'}
            title={`${t('Станції онлайн', 'Stations online')}: ${summary.online}/${summary.total} (${onlineSubtitle})`}
            className={`relative flex-1 min-w-[66px] sm:min-w-[92px] px-2 sm:px-3 py-1 flex flex-col items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 ${
              activeFilter === 'all'
                ? 'bg-emerald-500/[0.06] dark:bg-emerald-400/[0.08]'
                : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
            }`}
          >
            <span className="inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 leading-none whitespace-nowrap">
              <Radio
                className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 ${
                  summary.offlineNames.length > 0
                    ? 'text-red-500'
                    : summary.delayedNames.length > 0
                    ? 'text-amber-500'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              />
              <span>{t('Онлайн', 'Online')}</span>
            </span>
            <span
              className={`mt-1 text-[14px] sm:text-[16px] font-black tabular-nums leading-none tracking-tight ${
                summary.offlineNames.length > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-gray-900 dark:text-white'
              }`}
            >
              {summary.online}/{summary.total}
            </span>
            {activeFilter === 'all' && (
              <span
                className="absolute bottom-0 inset-x-2 h-[2.5px] rounded-t-full bg-emerald-500 dark:bg-emerald-400"
                aria-hidden="true"
              />
            )}
          </button>

          {/* Channels 2–6: Mutually Exclusive Agronomic Status Readouts */}
          {categories.map((cat) => {
            const isSelected = activeFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleToggle(cat.id)}
                aria-pressed={isSelected}
                aria-label={`${cat.label}: ${cat.count}`}
                title={`${cat.label} (${cat.count}) — ${cat.subtitle}`}
                className={`relative flex-1 min-w-[58px] sm:min-w-[82px] px-1.5 sm:px-2.5 py-1 flex flex-col items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 ${
                  isSelected
                    ? cat.activeBgClass
                    : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                }`}
              >
                <span className="inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 leading-none whitespace-nowrap">
                  {cat.icon}
                  <span className="truncate max-w-[56px] sm:max-w-none">{cat.shortLabel}</span>
                </span>
                <span
                  className={`mt-1 text-[14px] sm:text-[16px] font-black tabular-nums leading-none tracking-tight ${cat.valueClass}`}
                >
                  {cat.count}
                </span>
                {isSelected && (
                  <span
                    className={`absolute bottom-0 inset-x-2 h-[2.5px] rounded-t-full ${cat.activeBarClass}`}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Right Monitor Controls: Quick Filter Reset + Detailed List Toggle */}
        <div className="flex items-stretch border-l border-gray-200/85 dark:border-gray-800/90 shrink-0">
          {activeFilter !== 'all' && (
            <button
              type="button"
              onClick={() => onSelectFilter('all')}
              title={t('Скинути фільтр стану датчиків', 'Clear sensor status filter')}
              aria-label={t('Скинути фільтр', 'Clear filter')}
              className="px-2 sm:px-2.5 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] border-r border-gray-200/85 dark:border-gray-800/90 transition-colors"
            >
              <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsDetailsOpen((prev) => !prev)}
            aria-expanded={isDetailsOpen}
            aria-label={t('Детальний стан датчиків', 'Detailed sensor status')}
            title={t('Детальний стан датчиків', 'Detailed sensor status')}
            className={`px-2.5 sm:px-3 flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 ${
              isDetailsOpen
                ? 'bg-emerald-600 text-white'
                : 'text-gray-600 dark:text-gray-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
            }`}
          >
            <ChevronUp
              className={`w-4 h-4 transition-transform duration-150 ${
                isDetailsOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* Detailed Upward Popover ("Стан датчиків") */}
      {isDetailsOpen && (
        <div
          role="region"
          aria-label={t('Детальний стан датчиків', 'Detailed sensor status')}
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 w-[min(340px,calc(100vw-1.25rem))] bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-800 p-3.5 z-50"
        >
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <h2 className="text-sm font-bold text-gray-900 dark:text-white tracking-tight">
              {t('Стан датчиків', 'Sensor status')}
            </h2>
            <div className="flex items-center gap-2">
              {activeFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => handleToggle('all', true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-colors rounded-md px-1.5 py-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{t('Скинути', 'Reset')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsDetailsOpen(false)}
                aria-label={t('Закрити', 'Close')}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="space-y-1.5 max-h-[60vh] overflow-y-auto custom-scrollbar">
            {/* Online Summary / All Stations Row */}
            <button
              type="button"
              onClick={() => handleToggle('all', true)}
              aria-pressed={activeFilter === 'all'}
              className={`w-full text-left px-3 py-2 rounded-xl border transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                activeFilter === 'all'
                  ? 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-300/90 dark:border-emerald-700/70'
                  : 'border-gray-200/70 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-800/45 hover:bg-gray-100/90 dark:hover:bg-gray-800/80'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Radio
                    className={`w-4 h-4 shrink-0 ${
                      summary.offlineNames.length > 0
                        ? 'text-red-500'
                        : summary.delayedNames.length > 0
                        ? 'text-amber-500'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  />
                  <span className="text-xs font-bold text-gray-800 dark:text-gray-100 truncate">
                    {t('Станції онлайн', 'Stations online')}
                  </span>
                </div>
                <span
                  className={`text-sm font-black leading-none tabular-nums shrink-0 ${
                    summary.offlineNames.length > 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-gray-900 dark:text-white'
                  }`}
                >
                  {summary.online}/{summary.total}
                </span>
              </div>
              <p className="mt-1 pl-6 text-[11px] font-medium text-gray-500 dark:text-gray-400 truncate tabular-nums">
                {onlineSubtitle}
              </p>
            </button>

            {/* 5 Status Category Rows */}
            {categories.map((cat) => {
              const isSelected = activeFilter === cat.id;
              return (
                <button
                  key={`detail-${cat.id}`}
                  type="button"
                  onClick={() => handleToggle(cat.id, true)}
                  aria-pressed={isSelected}
                  className={`w-full text-left px-3 py-2 rounded-xl border transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                    isSelected
                      ? cat.rowActiveClass
                      : 'border-transparent bg-gray-50/80 dark:bg-gray-800/45 hover:bg-gray-100/90 dark:hover:bg-gray-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {cat.icon}
                      <span className="text-xs font-semibold text-gray-700 dark:text-gray-200 truncate">
                        {cat.label}
                      </span>
                    </div>
                    <span
                      className={`text-sm font-black leading-none tabular-nums shrink-0 ${
                        cat.count > 0 ? cat.valueClass : 'text-gray-900 dark:text-white'
                      }`}
                    >
                      {cat.count}
                    </span>
                  </div>
                  <p className="mt-0.5 pl-6 text-[11px] font-medium text-gray-500 dark:text-gray-400 truncate tabular-nums">
                    {cat.subtitle}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default BottomSensorStatus;
