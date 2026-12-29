import React, { useState } from 'react';
import {
  ChevronDown,
  CloudRain,
  Gauge,
  MapPin,
  Sun,
  Thermometer,
  Wind,
} from 'lucide-react';
import type { ETData } from '../services/weatherService';
import { useLanguage } from '../contexts/LanguageContext';
import { getLocalizedCityName } from '../utils/i18nHelpers';

interface DashboardWeatherBarProps {
  etData: ETData | null;
  locationLabel: string;
  isDemoMode?: boolean;
}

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

const getEtLevel = (val: number, t: (ua: string, en: string) => string) => {
  if (val < 2) {
    return {
      label: t('Низька', 'Low'),
      textClass: 'text-sky-600 dark:text-sky-400',
      barClass: 'bg-sky-500',
    };
  }
  if (val < 4) {
    return {
      label: t('Помірна', 'Moderate'),
      textClass: 'text-emerald-600 dark:text-emerald-400',
      barClass: 'bg-emerald-500',
    };
  }
  if (val < 6) {
    return {
      label: t('Висока', 'High'),
      textClass: 'text-amber-600 dark:text-amber-400',
      barClass: 'bg-amber-500',
    };
  }
  return {
    label: t('Екстремальна', 'Extreme'),
    textClass: 'text-red-600 dark:text-red-400',
    barClass: 'bg-red-500',
  };
};

const DashboardWeatherBar: React.FC<DashboardWeatherBarProps> = ({
  etData,
  locationLabel,
  isDemoMode = false,
}) => {
  const { lang, locale, t } = useLanguage();
  const [isWeeklyOpen, setIsWeeklyOpen] = useState(false);

  const mmUnit = t('мм', 'mm');
  const localizedCity = getLocalizedCityName(locationLabel, lang);
  const todayForecast = etData?.dailyForecast?.[0] ?? null;
  const currentWeather = etData?.currentWeather ?? null;
  const weatherDesc = describeWeatherCode(currentWeather?.weatherCode, lang);

  const currentEt0 = etData?.current ?? null;
  const tomorrowEt0 = etData?.tomorrow ?? null;
  const et0Level = currentEt0 !== null ? getEtLevel(currentEt0, t) : null;

  const temperatureDisplay =
    currentWeather?.temperatureC !== null && currentWeather?.temperatureC !== undefined
      ? `${currentWeather.temperatureC > 0 ? '+' : ''}${formatNum(currentWeather.temperatureC, lang, 1)}°C`
      : todayForecast?.tempMax !== null && todayForecast?.tempMax !== undefined
      ? `${todayForecast.tempMax > 0 ? '+' : ''}${formatNum(todayForecast.tempMax, lang, 0)}°C`
      : '—';

  const humidityDisplay =
    currentWeather?.relativeHumidityPct !== null &&
    currentWeather?.relativeHumidityPct !== undefined
      ? `${Math.round(currentWeather.relativeHumidityPct)}%`
      : '—';

  const windDisplay =
    currentWeather?.windSpeedKmh !== null && currentWeather?.windSpeedKmh !== undefined
      ? `${formatNum(currentWeather.windSpeedKmh, lang, 0)} ${t('км/год', 'km/h')}`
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

  const formatDayShort = (dateStr: string) => {
    try {
      return new Date(`${dateStr}T12:00:00`).toLocaleDateString(locale, { weekday: 'short' });
    } catch {
      return '';
    }
  };

  return (
    <section
      aria-label={t('Евапотранспірація ET₀ та погода', 'Evapotranspiration ET₀ and weather')}
      className="w-full rounded-2xl bg-white dark:bg-gray-900 border border-gray-200/90 dark:border-gray-800 shadow-sm px-3.5 sm:px-4 py-2.5 sm:py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        {/* Location & ET0 Primary Metric */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Sun className="w-4 h-4" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-black uppercase tracking-wider text-gray-400 dark:text-gray-500">
                  ET₀
                </span>
                <span className="text-base sm:text-lg font-black text-gray-900 dark:text-white tabular-nums">
                  {currentEt0 !== null ? `${formatNum(currentEt0, lang, 2)} ${mmUnit}` : '—'}
                </span>
                {et0Level && (
                  <span className={`text-[11px] font-bold ${et0Level.textClass}`}>
                    · {et0Level.label}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500 dark:text-gray-400 truncate">
                <MapPin className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="font-semibold text-gray-700 dark:text-gray-200 truncate">
                  {localizedCity}
                </span>
                {weatherDesc && <span className="truncate">· {weatherDesc}</span>}
                {tomorrowEt0 !== null && (
                  <span className="hidden sm:inline tabular-nums">
                    · {t('Завтра', 'Tomorrow')}:{' '}
                    <strong className="text-gray-700 dark:text-gray-200">
                      {formatNum(tomorrowEt0, lang, 2)} {mmUnit}
                    </strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Secondary Weather Indicators */}
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs tabular-nums text-gray-600 dark:text-gray-300 sm:pl-3 sm:border-l sm:border-gray-100 dark:sm:border-gray-800">
            <span
              className="inline-flex items-center gap-1"
              title={t('Температура повітря', 'Air temperature')}
            >
              <Thermometer className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              <strong className="font-bold text-gray-900 dark:text-white">{temperatureDisplay}</strong>
            </span>
            <span
              className="inline-flex items-center gap-1"
              title={t('Вологість повітря', 'Air humidity')}
            >
              <Gauge className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              <strong className="font-bold text-gray-900 dark:text-white">{humidityDisplay}</strong>
            </span>
            <span
              className="inline-flex items-center gap-1"
              title={t('Опади сьогодні', 'Rain today')}
            >
              <CloudRain className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              <strong className="font-bold text-gray-900 dark:text-white">
                {precipToday !== null ? `${formatNum(precipToday, lang, 1)} ${mmUnit}` : '—'}
              </strong>
              {precipProb !== null && (
                <span className="text-[11px] text-gray-400">({Math.round(precipProb)}%)</span>
              )}
            </span>
            {windDisplay && (
              <span
                className="hidden md:inline-flex items-center gap-1 text-gray-500 dark:text-gray-400"
                title={t('Швидкість вітру', 'Wind speed')}
              >
                <Wind className="w-3.5 h-3.5 shrink-0" />
                <span>{windDisplay}</span>
              </span>
            )}
          </div>
        </div>

        {/* 7-day ET0 Forecast Toggle */}
        {etData && etData.weekly.length > 0 && (
          <button
            type="button"
            onClick={() => setIsWeeklyOpen((prev) => !prev)}
            aria-expanded={isWeeklyOpen}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-gray-50 dark:bg-gray-800/80 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-200/80 dark:border-gray-700/80 text-xs font-bold text-gray-700 dark:text-gray-200 transition-all active:scale-95 whitespace-nowrap shrink-0"
          >
            <span>{t('Прогноз ET₀ на 7 днів', '7-day ET₀ forecast')}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-gray-400 transition-transform duration-150 ${
                isWeeklyOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        )}
      </div>

      {/* Expandable 7-Day ET0 Bar Chart */}
      {isWeeklyOpen && etData && etData.weekly.length > 0 && (
        <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-800">
          <div className="flex items-end justify-between gap-2 sm:gap-3 h-24 pt-2 px-1 tabular-nums">
            {etData.weekly.slice(0, 7).map((day, idx) => {
              const val = day.value;
              const level = val !== null ? getEtLevel(val, t) : null;
              const barHeight = val !== null ? Math.max(6, Math.min(val * 10, 52)) : 6;
              return (
                <div key={day.date} className="flex flex-col items-center flex-1 min-w-0">
                  <span
                    className={`text-[11px] font-black leading-none mb-1.5 ${
                      level ? level.textClass : 'text-gray-400'
                    }`}
                  >
                    {val !== null ? formatNum(val, lang, 1) : '—'}
                  </span>
                  <div
                    className={`w-full max-w-[28px] rounded-t-lg transition-all ${
                      level ? level.barClass : 'bg-gray-300 dark:bg-gray-700'
                    }`}
                    style={{ height: `${barHeight}px` }}
                  />
                  <span className="text-[10px] font-bold uppercase text-gray-400 dark:text-gray-500 mt-1.5 truncate">
                    {idx === 0 ? t('Сьог', 'Today') : formatDayShort(day.date)}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between text-[10px] font-semibold text-gray-400 dark:text-gray-500">
            <span>
              {tomorrowEt0 !== null
                ? `${t('Завтра ET₀', 'Tomorrow ET₀')}: ${formatNum(tomorrowEt0, lang, 2)} ${mmUnit}`
                : ''}
            </span>
            <span>
              {isDemoMode
                ? t('Модельна погода · Липень 2027 (FAO ET₀)', 'Modeled weather · July 2027 (FAO ET₀)')
                : t('Дані: Open-Meteo FAO ET₀', 'Data: Open-Meteo FAO ET₀')}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};

export default DashboardWeatherBar;
