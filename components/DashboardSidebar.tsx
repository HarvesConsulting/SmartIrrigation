import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudRain,
  Droplets,
  Gauge,
  MapPin,
  Radio,
  Sun,
  Thermometer,
  Waves,
  Wind,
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
import type { ETData } from '../services/weatherService';
import type { LocationState } from '../App';
import { evaluateMoisture } from '../utils/moistureModel';
import {
  classifyStationOverviewCategory,
  evaluateIrrigationDecision,
  formatFieldCardHeading,
  type FarmOverviewFilter,
} from '../utils/irrigationDecision';
import { useLanguage } from '../contexts/LanguageContext';
import { getLocalizedCityName } from '../utils/i18nHelpers';

interface DashboardSidebarProps {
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
  etData: ETData | null;
  location: LocationState;
  onLocationChange: (loc: LocationState) => void;
  isLoading: boolean;
  isDemoMode?: boolean;
}

const UKRAINE_CITIES: LocationState[] = [
  { label: 'Київ', lat: 50.4501, lon: 30.5234 },
  { label: 'Ратне', lat: 51.6578, lon: 24.5264 },
  { label: 'Одеса', lat: 46.4825, lon: 30.7233 },
  { label: 'Дніпро', lat: 48.4647, lon: 35.0462 },
  { label: 'Львів', lat: 49.8397, lon: 24.0297 },
  { label: 'Черкаси', lat: 49.4444, lon: 32.0597 },
  { label: 'Харків', lat: 49.9935, lon: 36.2304 },
];

const formatSensorList = (names: string[], maxVisible = 3): string => {
  if (names.length === 0) return '';
  if (names.length <= maxVisible) return names.join(', ');
  return `${names.slice(0, maxVisible).join(', ')} +${names.length - maxVisible}`;
};

const formatNum = (val: number, lang: 'ua' | 'en', digits = 1): string => {
  const fixed = val.toFixed(digits);
  return lang === 'ua' ? fixed.replace('.', ',') : fixed;
};

const describeWeatherCode = (code: number | null | undefined, lang: 'ua' | 'en'): string => {
  if (code === null || code === undefined || !Number.isFinite(code)) return '';
  if (code === 0) return lang === 'ua' ? 'Ясно' : 'Clear';
  if (code <= 3) return lang === 'ua' ? 'Мінлива хмарність' : 'Partly cloudy';
  if (code === 45 || code === 48) return lang === 'ua' ? 'Туман' : 'Fog';
  if (code >= 51 && code <= 57) return lang === 'ua' ? 'Мряка' : 'Drizzle';
  if (code >= 61 && code <= 67) return lang === 'ua' ? 'Дощ' : 'Rain';
  if (code >= 71 && code <= 77) return lang === 'ua' ? 'Сніг' : 'Snow';
  if (code >= 80 && code <= 82) return lang === 'ua' ? 'Зливи' : 'Showers';
  if (code >= 85 && code <= 86) return lang === 'ua' ? 'Снігопад' : 'Snow showers';
  if (code >= 95) return lang === 'ua' ? 'Гроза' : 'Thunderstorm';
  return '';
};

const DashboardSidebar: React.FC<DashboardSidebarProps> = ({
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
  etData,
  location,
  onLocationChange,
  isLoading,
  isDemoMode = false,
}) => {
  const { lang, locale, t } = useLanguage();
  const [isCityPickerOpen, setIsCityPickerOpen] = useState(false);
  const [isWeeklyOpen, setIsWeeklyOpen] = useState(false);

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

      // Strictly mutually exclusive classification (zero double-counting, zero hidden stations)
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

  const etcSummary = useMemo(() => {
    const values: number[] = [];
    sensorColumns.forEach((sensor) => {
      const ctxVal = todayDynamicContextBySensor[sensor]?.dailyEtcMm;
      const forecastVal = forecastsBySensor[sensor]?.forecastDays?.[0]?.etc;
      const candidate =
        typeof ctxVal === 'number' && Number.isFinite(ctxVal)
          ? ctxVal
          : typeof forecastVal === 'number' && Number.isFinite(forecastVal)
          ? forecastVal
          : null;
      if (candidate !== null) {
        values.push(candidate);
      }
    });

    if (values.length === 0) {
      return {
        hasEtc: false,
        display: etData?.current !== null && etData?.current !== undefined ? formatNum(etData.current, lang, 2) : '—',
        isFallbackEt0: etData?.current !== null && etData?.current !== undefined,
        min: null as number | null,
        max: null as number | null,
        avg: null as number | null,
        count: 0,
      };
    }

    const min = Math.min(...values);
    const max = Math.max(...values);
    const avg = values.reduce((acc, v) => acc + v, 0) / values.length;
    const isRange = max - min >= 0.08;
    const display = isRange
      ? `${formatNum(min, lang, 1)}–${formatNum(max, lang, 1)}`
      : formatNum(avg, lang, 2);

    return {
      hasEtc: true,
      display,
      isFallbackEt0: false,
      min,
      max,
      avg,
      count: values.length,
    };
  }, [sensorColumns, todayDynamicContextBySensor, forecastsBySensor, etData?.current, lang]);

  const todayForecast = etData?.dailyForecast?.[0] ?? null;
  const currentWeather = etData?.currentWeather ?? null;
  const weatherDesc = describeWeatherCode(currentWeather?.weatherCode, lang);

  const temperatureDisplay =
    currentWeather?.temperatureC !== null && currentWeather?.temperatureC !== undefined
      ? `${currentWeather.temperatureC > 0 ? '+' : ''}${formatNum(currentWeather.temperatureC, lang, 1)}°`
      : todayForecast?.tempMax !== null && todayForecast?.tempMax !== undefined
      ? `${todayForecast.tempMax > 0 ? '+' : ''}${formatNum(todayForecast.tempMax, lang, 0)}°`
      : '—';

  const tempRangeDisplay =
    todayForecast &&
    todayForecast.tempMin !== null &&
    todayForecast.tempMax !== null
      ? `${Math.round(todayForecast.tempMin)}° / ${Math.round(todayForecast.tempMax)}°`
      : null;

  const humidityDisplay =
    currentWeather?.relativeHumidityPct !== null &&
    currentWeather?.relativeHumidityPct !== undefined
      ? `${Math.round(currentWeather.relativeHumidityPct)}%`
      : '—';

  const windDisplay =
    currentWeather?.windSpeedKmh !== null && currentWeather?.windSpeedKmh !== undefined
      ? `${formatNum(currentWeather.windSpeedKmh, lang, 0)} ${t('км/год', 'km/h')}`
      : null;

  const et0TodayDisplay =
    etData?.current !== null && etData?.current !== undefined
      ? `${formatNum(etData.current, lang, 2)} ${t('мм', 'mm')}`
      : '—';

  const et0TomorrowDisplay =
    etData?.tomorrow !== null && etData?.tomorrow !== undefined
      ? `${formatNum(etData.tomorrow, lang, 2)} ${t('мм', 'mm')}`
      : null;

  const precipToday =
    todayForecast?.precipitationSum !== null && todayForecast?.precipitationSum !== undefined
      ? todayForecast.precipitationSum
      : null;
  const precipProb =
    todayForecast?.precipitationProbabilityMax !== null &&
    todayForecast?.precipitationProbabilityMax !== undefined
      ? todayForecast.precipitationProbabilityMax
      : null;

  const prefixSensors = (names: string[], fallback: string) => {
    if (names.length === 0) return fallback;
    const prefix = names.length === 1 ? t('Датчик', 'Sensor') : t('Датчики', 'Sensors');
    return `${prefix} ${formatSensorList(names, 2)}`;
  };

  const onlineSubtitle =
    summary.offlineNames.length === 0 && summary.delayedNames.length === 0
      ? t('Усі станції на зв’язку', 'All stations online')
      : summary.offlineNames.length > 0
      ? `${t('Не на зв’язку', 'Offline')}: ${formatSensorList(summary.offlineNames, 2)}`
      : `${t('Затримка', 'Delayed')}: ${formatSensorList(summary.delayedNames, 2)}`;

  const irrigateNowSubtitle = prefixSensors(
    summary.irrigateNowNames,
    t('Немає полів для поливу сьогодні', 'No fields needing irrigation today')
  );

  const prepareSubtitle = prefixSensors(
    summary.prepareNames,
    t('Немає полів на черзі', 'No fields approaching threshold')
  );

  const noIrrigationSubtitle = prefixSensors(
    summary.noIrrigationNames,
    t('Немає станцій у нормі', 'No stations in range')
  );

  const overwetSubtitle = prefixSensors(
    summary.overwetNames,
    t('Перезволоження немає', 'No excess moisture')
  );

  const noDataSubtitle = prefixSensors(
    summary.noDataNames,
    t('Усі дані актуальні', 'All readings up to date')
  );

  const handleToggle = (target: FarmOverviewFilter) => {
    if (target === 'all') {
      onSelectFilter('all');
      return;
    }
    onSelectFilter(activeFilter === target ? 'all' : target);
  };

  const categoryItems: {
    id: FarmOverviewFilter;
    label: string;
    value: string;
    subtitle: string;
    icon: React.ReactNode;
    valueClass: string;
    activeClass: string;
  }[] = [
    {
      id: 'irrigate_now',
      label: t('Потрібен полив', 'Irrigation needed'),
      value: String(summary.irrigateNowNames.length),
      subtitle: irrigateNowSubtitle,
      icon: (
        <Droplets
          className={`w-4 h-4 shrink-0 ${
            summary.irrigateNowNames.length > 0
              ? 'text-red-600 dark:text-red-400'
              : 'text-gray-400 dark:text-gray-500'
          }`}
        />
      ),
      valueClass:
        summary.irrigateNowNames.length > 0
          ? 'text-red-600 dark:text-red-400'
          : 'text-gray-900 dark:text-white',
      activeClass:
        'bg-red-50/90 dark:bg-red-950/35 border-red-300/90 dark:border-red-700/70',
    },
    {
      id: 'prepare',
      label: t('Скоро потрібен полив', 'Irrigate soon'),
      value: String(summary.prepareNames.length),
      subtitle: prepareSubtitle,
      icon: (
        <Clock
          className={`w-4 h-4 shrink-0 ${
            summary.prepareNames.length > 0
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-gray-400 dark:text-gray-500'
          }`}
        />
      ),
      valueClass:
        summary.prepareNames.length > 0
          ? 'text-amber-700 dark:text-amber-400'
          : 'text-gray-900 dark:text-white',
      activeClass:
        'bg-amber-50/90 dark:bg-amber-950/35 border-amber-300/90 dark:border-amber-700/70',
    },
    {
      id: 'no_irrigation',
      label: t('Полив не потрібен', 'No irrigation needed'),
      value: String(summary.noIrrigationNames.length),
      subtitle: noIrrigationSubtitle,
      icon: <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />,
      valueClass: 'text-emerald-700 dark:text-emerald-400',
      activeClass:
        'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-300/90 dark:border-emerald-700/70',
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
      activeClass:
        'bg-sky-50/90 dark:bg-sky-950/35 border-sky-300/90 dark:border-sky-700/70',
    },
    {
      id: 'no_data',
      label: t('Немає актуальних даних', 'No current data'),
      value: String(summary.noDataNames.length),
      subtitle: noDataSubtitle,
      icon: (
        <AlertTriangle
          className={`w-4 h-4 shrink-0 ${
            summary.noDataNames.length > 0
              ? 'text-gray-600 dark:text-gray-300'
              : 'text-gray-400 dark:text-gray-500'
          }`}
        />
      ),
      valueClass:
        summary.noDataNames.length > 0
          ? 'text-gray-800 dark:text-gray-200'
          : 'text-gray-500 dark:text-gray-400',
      activeClass:
        'bg-gray-100/95 dark:bg-gray-800 border-gray-300 dark:border-gray-600',
    },
  ];

  const getEtBarColor = (val: number) => {
    if (val < 2) return 'bg-sky-500';
    if (val < 4) return 'bg-emerald-500';
    if (val < 6) return 'bg-amber-500';
    return 'bg-red-500';
  };

  const formatDayShort = (dateStr: string) => {
    try {
      return new Date(`${dateStr}T12:00:00`).toLocaleDateString(locale, { weekday: 'short' });
    } catch {
      return '';
    }
  };

  const weatherUpdatedLabel =
    etData?.fetchedAt && Number.isFinite(etData.fetchedAt)
      ? new Date(etData.fetchedAt).toLocaleTimeString(locale, {
          hour: '2-digit',
          minute: '2-digit',
        })
      : null;

  return (
    <aside
      aria-label={t('Стан датчиків та погода', 'Sensor status and weather')}
      className="w-full lg:w-[292px] xl:w-[312px] shrink-0 lg:sticky lg:top-[76px] lg:self-start lg:max-h-[calc(100vh-156px)] lg:overflow-y-auto custom-scrollbar"
    >
      <div className="rounded-2xl bg-white dark:bg-gray-900 border border-gray-200/90 dark:border-gray-800 shadow-sm overflow-hidden">
        {/* Section 1: Sensor Status */}
        <section className="p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-bold text-gray-900 dark:text-white tracking-tight">
              {t('Стан датчиків', 'Sensor status')}
            </h2>
            {activeFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => onSelectFilter('all')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-md px-1.5 py-0.5"
              >
                <X className="w-3.5 h-3.5" />
                <span>{t('Скинути', 'Reset')}</span>
              </button>
            ) : summary.total > 0 ? (
              <span className="text-xs font-medium text-gray-400 dark:text-gray-500 tabular-nums">
                {summary.online}/{summary.total} {t('онлайн', 'online')}
              </span>
            ) : null}
          </div>

          {isLoading && summary.total === 0 ? (
            <div className="space-y-2">
              {[0, 1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-[54px] rounded-xl bg-gray-100/80 dark:bg-gray-800/70 animate-pulse"
                />
              ))}
            </div>
          ) : summary.total === 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400 py-2">
              {t('Датчики ще не підключено.', 'No sensors connected yet.')}
            </p>
          ) : (
            <div className="space-y-2">
              {/* Online Summary / Reset to All Button */}
              <button
                type="button"
                onClick={() => handleToggle('all')}
                aria-pressed={activeFilter === 'all'}
                className={`w-full min-h-[48px] text-left px-3 py-2.5 rounded-xl border transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 cursor-pointer ${
                  activeFilter === 'all'
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-300/90 dark:border-emerald-700/70'
                    : 'border-gray-200/70 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-800/45 hover:bg-gray-100/90 dark:hover:bg-gray-800/80'
                }`}
                title={t('Показати всі станції господарства', 'Show all farm stations')}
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
                    className={`text-base font-black leading-none tracking-tight tabular-nums shrink-0 ${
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

              {/* 5 Mutually Exclusive Farmer-Priority Categories */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5">
                {categoryItems.map((item) => {
                  const isSelected = activeFilter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleToggle(item.id)}
                      aria-pressed={isSelected}
                      className={`w-full min-h-[48px] text-left px-3 py-2 rounded-xl border transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 cursor-pointer ${
                        isSelected
                          ? item.activeClass
                          : 'border-transparent bg-gray-50/80 dark:bg-gray-800/45 hover:bg-gray-100/90 dark:hover:bg-gray-800/80'
                      }`}
                      title={
                        isSelected
                          ? t('Скинути фільтр і показати всі станції', 'Clear filter and show all stations')
                          : t('Фільтрувати станції за цим статусом', 'Filter stations by this status')
                      }
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {item.icon}
                          <span className="text-xs font-semibold text-gray-700 dark:text-gray-200 truncate">
                            {item.label}
                          </span>
                        </div>
                        <span
                          className={`text-base font-black leading-none tracking-tight tabular-nums shrink-0 ${item.valueClass}`}
                        >
                          {item.value}
                        </span>
                      </div>
                      <p className="mt-0.5 pl-6 text-[11px] font-medium text-gray-500 dark:text-gray-400 truncate tabular-nums">
                        {item.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Hairline Divider */}
        <div className="border-t border-gray-100 dark:border-gray-800" />

        {/* Section 2: Weather (ETc, Temperature, Humidity) */}
        <section className="p-4" aria-label={t('Погодні умови та ETc', 'Weather and ETc')}>
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-gray-900 dark:text-white tracking-tight">
                {isDemoMode ? t('Модельна погода', 'Modeled weather') : t('Погода', 'Weather')}
              </h2>
              {isDemoMode ? (
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400 truncate">
                  {t('Липень 2027 · 15.07 · ', 'July 2027 · 15.07 · ')}
                  {weatherDesc || t('Сонячно', 'Sunny')}
                </p>
              ) : (
                weatherDesc && (
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                    {weatherDesc}
                  </p>
                )
              )}
            </div>

            {isDemoMode ? (
              <span
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800/70 whitespace-nowrap shrink-0"
                title={t('Фіксована локація демо-господарства', 'Fixed demo farm location')}
              >
                <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="max-w-[105px] truncate">
                  {getLocalizedCityName(location.label, lang)}
                </span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setIsCityPickerOpen((prev) => !prev)}
                aria-expanded={isCityPickerOpen}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800/70 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                title={t('Змінити локацію погоди', 'Change weather location')}
              >
                <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="max-w-[105px] truncate">
                  {getLocalizedCityName(location.label, lang)}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-gray-400 transition-transform duration-150 ${
                    isCityPickerOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            )}
          </div>

          {!isDemoMode && isCityPickerOpen && (
            <div className="mb-3 pb-3 border-b border-gray-100 dark:border-gray-800 grid grid-cols-2 gap-1.5">
              {UKRAINE_CITIES.map((city) => {
                const isCurrent = location.label === city.label;
                return (
                  <button
                    key={city.label}
                    type="button"
                    onClick={() => {
                      onLocationChange(city);
                      setIsCityPickerOpen(false);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold text-left truncate transition-colors ${
                      isCurrent
                        ? 'bg-emerald-600 text-white'
                        : 'bg-gray-50 dark:bg-gray-800/70 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
                    }`}
                  >
                    {getLocalizedCityName(city.label, lang)}
                  </button>
                );
              })}
            </div>
          )}

          {/* 3 Primary Weather Metrics: ETc, Temperature, Humidity */}
          <div className="grid grid-cols-3 gap-2">
            {/* ETc */}
            <div
              className="rounded-xl bg-gray-50/90 dark:bg-gray-800/50 px-2.5 py-2.5 flex flex-col justify-between min-w-0"
              title={
                etcSummary.hasEtc
                  ? t(
                      `Добова евапотранспірація культури ETc (по ${etcSummary.count} станціях) · Базова ET₀: ${et0TodayDisplay}`,
                      `Daily crop evapotranspiration ETc (across ${etcSummary.count} stations) · Reference ET₀: ${et0TodayDisplay}`
                    )
                  : t(
                      'Базова еталонна евапотранспірація ET₀ (для розрахунку ETc увімкніть агрономічний режим)',
                      'Reference evapotranspiration ET₀ (enable agronomic mode for crop-specific ETc)'
                    )
              }
            >
              <div className="flex items-center gap-1 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="truncate">
                  {etcSummary.hasEtc ? t('Витрата/д', 'Daily use') : t('Випар./д', 'Evap./d')}
                </span>
              </div>
              <div className="mt-1.5 flex items-baseline gap-0.5 min-w-0">
                <span className="text-base font-black text-gray-900 dark:text-white leading-none tabular-nums truncate">
                  {etcSummary.display}
                </span>
              </div>
              <span className="mt-1 text-[10px] font-medium text-gray-500 dark:text-gray-400 truncate tabular-nums">
                {etcSummary.hasEtc
                  ? `${t('мм/д', 'mm/d')} · ETc`
                  : `${t('мм/д', 'mm/d')} · ET₀`}
              </span>
            </div>

            {/* Temperature */}
            <div
              className="rounded-xl bg-gray-50/90 dark:bg-gray-800/50 px-2.5 py-2.5 flex flex-col justify-between min-w-0"
              title={
                isDemoMode
                  ? t('Модельна температура повітря (Липень 2027)', 'Modeled air temperature (July 2027)')
                  : t('Поточна температура повітря (Open-Meteo)', 'Current air temperature (Open-Meteo)')
              }
            >
              <div className="flex items-center gap-1 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                <Thermometer className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                <span className="truncate">{t('Темп.', 'Temp.')}</span>
              </div>
              <div className="mt-1.5">
                <span className="text-base font-black text-gray-900 dark:text-white leading-none tabular-nums">
                  {temperatureDisplay}
                </span>
              </div>
              <span className="mt-1 text-[10px] font-medium text-gray-500 dark:text-gray-400 truncate tabular-nums">
                {tempRangeDisplay ?? t('Повітря', 'Air')}
              </span>
            </div>

            {/* Air Humidity */}
            <div
              className="rounded-xl bg-gray-50/90 dark:bg-gray-800/50 px-2.5 py-2.5 flex flex-col justify-between min-w-0"
              title={
                isDemoMode
                  ? t('Модельна вологість повітря (Липень 2027)', 'Modeled air humidity (July 2027)')
                  : t('Відносна вологість повітря (Open-Meteo)', 'Relative air humidity (Open-Meteo)')
              }
            >
              <div className="flex items-center gap-1 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                <Gauge className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span className="truncate">{t('Волог.', 'Humid.')}</span>
              </div>
              <div className="mt-1.5">
                <span className="text-base font-black text-gray-900 dark:text-white leading-none tabular-nums">
                  {humidityDisplay}
                </span>
              </div>
              <span className="mt-1 text-[10px] font-medium text-gray-500 dark:text-gray-400 truncate tabular-nums">
                {windDisplay ? windDisplay : t('Повітря', 'Air')}
              </span>
            </div>
          </div>

          {/* Quiet Unboxed Secondary Weather Metadata */}
          <div className="mt-3 pt-2.5 border-t border-gray-100 dark:border-gray-800 space-y-1.5 text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                <CloudRain className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span className="truncate">
                  {t('Опади сьогодні', 'Rain today')}:{' '}
                  <strong className="font-semibold text-gray-800 dark:text-gray-200">
                    {precipToday !== null ? `${formatNum(precipToday, lang, 1)} ${t('мм', 'mm')}` : '—'}
                  </strong>
                  {precipProb !== null ? ` (${Math.round(precipProb)}%)` : ''}
                </span>
              </span>
              {et0TomorrowDisplay && (
                <span className="shrink-0">
                  {t('Завтра ET₀', 'Tmrw ET₀')}:{' '}
                  <strong className="font-semibold text-gray-800 dark:text-gray-200">
                    {et0TomorrowDisplay}
                  </strong>
                </span>
              )}
            </div>

            {windDisplay && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400 dark:text-gray-500">
                <span className="inline-flex items-center gap-1.5">
                  <Wind className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {t('Вітер', 'Wind')}: {windDisplay}
                  </span>
                </span>
                {weatherUpdatedLabel && (
                  <span>
                    {isDemoMode
                      ? t('Модель · 15.07', 'Modeled · 15.07')
                      : `${
                          etData?.weatherState === 'stale'
                            ? t('Застар.', 'Stale')
                            : t('Оновл.', 'Upd.')
                        } ${weatherUpdatedLabel}`}
                  </span>
                )}
              </div>
            )}

            {!etData && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                {isDemoMode
                  ? t('Підготовка модельних погодних даних…', 'Preparing modeled weather data…')
                  : t('Очікування метеоданих Open-Meteo…', 'Loading Open-Meteo weather…')}
              </p>
            )}
          </div>

          {/* Expandable 7-day ET0 Forecast */}
          {etData && etData.weekly.length > 0 && (
            <div className="mt-2.5 pt-2.5 border-t border-gray-100 dark:border-gray-800">
              <button
                type="button"
                onClick={() => setIsWeeklyOpen((prev) => !prev)}
                aria-expanded={isWeeklyOpen}
                className="w-full flex items-center justify-between gap-2 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-colors py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-md"
              >
                <span>{t('Прогноз ET₀ на 7 днів', '7-day ET₀ forecast')}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-gray-400 transition-transform duration-150 ${
                    isWeeklyOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isWeeklyOpen && (
                <div className="mt-2.5 flex items-end justify-between gap-1.5 h-24 pt-3 px-0.5 tabular-nums">
                  {etData.weekly.slice(0, 7).map((day, idx) => {
                    const val = day.value;
                    const barHeight = val !== null ? Math.max(4, Math.min(val * 10, 52)) : 4;
                    return (
                      <div key={day.date} className="flex flex-col items-center flex-1 min-w-0">
                        <span className="text-[10px] font-bold text-gray-700 dark:text-gray-200 leading-none mb-1">
                          {val !== null ? formatNum(val, lang, 1) : '—'}
                        </span>
                        <div
                          className={`w-full max-w-[18px] rounded-t-md ${
                            val !== null ? getEtBarColor(val) : 'bg-gray-300 dark:bg-gray-700'
                          }`}
                          style={{ height: `${barHeight}px` }}
                        />
                        <span className="text-[10px] font-medium text-gray-400 dark:text-gray-500 mt-1 truncate">
                          {idx === 0 ? t('Сьог', 'Now') : formatDayShort(day.date)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
};

export default DashboardSidebar;
