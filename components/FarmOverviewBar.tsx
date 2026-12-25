import React, { useMemo } from 'react';
import { CheckCircle2, Droplets, Radio, Waves, X } from 'lucide-react';
import type {
  IrrigationForecastResult,
  MoistureEvaluation,
  MultiSensorChartDataPoint,
  SensorCalibration,
  SparklinePoint,
} from '../types';
import { evaluateMoisture } from '../utils/moistureModel';
import {
  evaluateIrrigationDecision,
  formatFieldCardHeading,
  type FarmOverviewFilter,
} from '../utils/irrigationDecision';
import { useLanguage } from '../contexts/LanguageContext';

interface FarmOverviewBarProps {
  sensorColumns: string[];
  sensorLabels: Record<string, string>;
  sensorCalibrations: Record<string, SensorCalibration>;
  preIrrigationThresholds: Record<string, number>;
  latestDataPoint: MultiSensorChartDataPoint | null;
  forecastsBySensor: Record<string, IrrigationForecastResult>;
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

const FarmOverviewBar: React.FC<FarmOverviewBarProps> = ({
  sensorColumns,
  sensorLabels,
  sensorCalibrations,
  preIrrigationThresholds,
  latestDataPoint,
  forecastsBySensor,
  recent24hPointsBySensor,
  errorSensors,
  offlineSensors,
  activeFilter,
  onSelectFilter,
  isLoading,
}) => {
  const { lang, t } = useLanguage();

  const summary = useMemo(() => {
    const total = sensorColumns.length;
    const offlineNames: string[] = [];
    const delayedNames: string[] = [];
    const needsIrrigationNames: string[] = [];
    const irrigateNowCount = { count: 0 };
    const prepareCount = { count: 0 };
    const optimalNames: string[] = [];
    const overwetNames: string[] = [];

    if (total === 0 || !latestDataPoint) {
      return {
        total,
        online: 0,
        offlineNames,
        delayedNames,
        needsIrrigationNames,
        irrigateNowCount: 0,
        prepareCount: 0,
        optimalNames,
        overwetNames,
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
        evaluateMoisture(rawAdc, calibration, threshold);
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
        return;
      }
      if (isError) {
        delayedNames.push(shortSensorName);
      }

      const decision = evaluateIrrigationDecision({
        evaluation,
        forecast,
        threshold,
        recentPoints: recent24hPointsBySensor?.[sensor],
        isOffline,
        isError,
        lang,
      });

      if (decision.code === 'irrigate_now') {
        irrigateNowCount.count += 1;
        needsIrrigationNames.push(shortSensorName);
      } else if (decision.code === 'prepare') {
        prepareCount.count += 1;
        needsIrrigationNames.push(shortSensorName);
      } else if (decision.code === 'no_irrigation') {
        optimalNames.push(shortSensorName);
      } else if (decision.code === 'overwet') {
        overwetNames.push(shortSensorName);
      }
    });

    const online = Math.max(0, total - offlineNames.length);

    return {
      total,
      online,
      offlineNames,
      delayedNames,
      needsIrrigationNames,
      irrigateNowCount: irrigateNowCount.count,
      prepareCount: prepareCount.count,
      optimalNames,
      overwetNames,
    };
  }, [
    sensorColumns,
    sensorLabels,
    sensorCalibrations,
    preIrrigationThresholds,
    latestDataPoint,
    forecastsBySensor,
    recent24hPointsBySensor,
    errorSensors,
    offlineSensors,
    lang,
  ]);

  if (isLoading && summary.total === 0) {
    return (
      <section
        aria-label={t('Загальна картина господарства', 'Farm overview')}
        className="w-full max-w-7xl mx-auto px-4 pt-4"
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-[88px] rounded-2xl bg-white/80 dark:bg-gray-900/80 border border-gray-200/80 dark:border-gray-800 animate-pulse"
            />
          ))}
        </div>
      </section>
    );
  }

  if (summary.total === 0) return null;

  const prefixSensors = (names: string[], fallback: string) => {
    if (names.length === 0) return fallback;
    const prefix =
      names.length === 1
        ? t('Датчик', 'Sensor')
        : t('Датчики', 'Sensors');
    return `${prefix} ${formatSensorList(names)}`;
  };

  const onlineSubtitle =
    summary.offlineNames.length === 0 && summary.delayedNames.length === 0
      ? t('Усі станції працюють', 'All stations active')
      : summary.offlineNames.length > 0
      ? `${t('Офлайн', 'Offline')}: ${formatSensorList(summary.offlineNames)}`
      : `${t('Затримка', 'Delayed')}: ${formatSensorList(summary.delayedNames)}`;

  const needsSubtitle =
    summary.needsIrrigationNames.length === 0
      ? t('За поточними статусами', 'Based on current statuses')
      : summary.irrigateNowCount > 0 && summary.prepareCount > 0
      ? t(
          `${summary.irrigateNowCount} зараз · ${summary.prepareCount} скоро`,
          `${summary.irrigateNowCount} now · ${summary.prepareCount} soon`
        )
      : prefixSensors(
          summary.needsIrrigationNames,
          t('За поточними статусами', 'Based on current statuses')
        );

  const optimalSubtitle = prefixSensors(
    summary.optimalNames,
    t('Немає станцій у нормі', 'No stations in range')
  );

  const overwetSubtitle = prefixSensors(
    summary.overwetNames,
    t('Перезволоження немає', 'No excess moisture')
  );

  const handleToggle = (target: FarmOverviewFilter) => {
    if (target === 'all') {
      onSelectFilter('all');
      return;
    }
    onSelectFilter(activeFilter === target ? 'all' : target);
  };

  const cards: {
    id: FarmOverviewFilter;
    label: string;
    value: string;
    subtitle: string;
    icon: React.ReactNode;
    valueClass: string;
    activeClass: string;
    hasAlert?: boolean;
  }[] = [
    {
      id: 'all',
      label: t('Станції онлайн', 'Stations online'),
      value: `${summary.online}/${summary.total}`,
      subtitle: onlineSubtitle,
      icon: (
        <Radio
          className={`w-4 h-4 shrink-0 ${
            summary.offlineNames.length > 0
              ? 'text-red-500'
              : summary.delayedNames.length > 0
              ? 'text-amber-500'
              : 'text-emerald-600 dark:text-emerald-400'
          }`}
        />
      ),
      valueClass:
        summary.offlineNames.length > 0
          ? 'text-red-600 dark:text-red-400'
          : 'text-gray-900 dark:text-white',
      activeClass: 'border-green-500 dark:border-green-500 ring-2 ring-green-500/20',
    },
    {
      id: 'needs_irrigation',
      label: t('Потребують поливу', 'Need irrigation'),
      value: String(summary.needsIrrigationNames.length),
      subtitle: needsSubtitle,
      icon: (
        <Droplets
          className={`w-4 h-4 shrink-0 ${
            summary.irrigateNowCount > 0
              ? 'text-red-500'
              : summary.prepareCount > 0
              ? 'text-amber-500'
              : 'text-gray-400 dark:text-gray-500'
          }`}
        />
      ),
      valueClass:
        summary.irrigateNowCount > 0
          ? 'text-red-600 dark:text-red-400'
          : summary.prepareCount > 0
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-gray-900 dark:text-white',
      activeClass: 'border-red-500 dark:border-red-500 ring-2 ring-red-500/20',
      hasAlert: summary.irrigateNowCount > 0,
    },
    {
      id: 'optimal',
      label: t('Оптимальна вологість', 'Optimal moisture'),
      value: String(summary.optimalNames.length),
      subtitle: optimalSubtitle,
      icon: <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />,
      valueClass: 'text-emerald-700 dark:text-emerald-400',
      activeClass: 'border-emerald-500 dark:border-emerald-500 ring-2 ring-emerald-500/20',
    },
    {
      id: 'overwet',
      label: t('Надлишок вологи', 'Excess moisture'),
      value: String(summary.overwetNames.length),
      subtitle: overwetSubtitle,
      icon: <Waves className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />,
      valueClass:
        summary.overwetNames.length > 0
          ? 'text-sky-700 dark:text-sky-400'
          : 'text-gray-900 dark:text-white',
      activeClass: 'border-sky-500 dark:border-sky-500 ring-2 ring-sky-500/20',
    },
  ];

  return (
    <section
      aria-label={t('Загальна картина господарства', 'Farm overview')}
      className="w-full max-w-7xl mx-auto px-4 pt-4"
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {cards.map((card) => {
          const isSelected = activeFilter === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleToggle(card.id)}
              aria-pressed={isSelected}
              className={`group flex flex-col justify-between text-left px-4 py-3 rounded-2xl bg-white dark:bg-gray-900 border transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600 cursor-pointer ${
                isSelected
                  ? card.activeClass
                  : 'border-gray-200/90 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
              }`}
              title={
                card.id === 'all'
                  ? t('Показати всі станції', 'Show all stations')
                  : isSelected
                  ? t('Скинути фільтр і показати всі станції', 'Clear filter and show all stations')
                  : t('Фільтрувати станції за цим статусом', 'Filter stations by this status')
              }
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 truncate">
                  {card.label}
                </span>
                {card.icon}
              </div>

              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <span
                  className={`text-2xl sm:text-[28px] font-black leading-none tracking-tight tabular-nums ${card.valueClass}`}
                >
                  {card.value}
                </span>
              </div>

              <span className="mt-1.5 text-[11px] font-medium text-gray-500 dark:text-gray-400 truncate w-full tabular-nums">
                {card.subtitle}
              </span>
            </button>
          );
        })}
      </div>

      {activeFilter !== 'all' && (
        <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-gray-600 dark:text-gray-400">
          <span>
            {t('Активний фільтр:', 'Active filter:')}{' '}
            <strong className="text-gray-900 dark:text-gray-100 font-semibold">
              {cards.find((c) => c.id === activeFilter)?.label}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => onSelectFilter('all')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 text-gray-700 dark:text-gray-200 font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>{t('Показати всі', 'Show all')}</span>
          </button>
        </div>
      )}
    </section>
  );
};

export default FarmOverviewBar;
