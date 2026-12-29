import React, { useEffect, useRef, useState } from 'react';
import {
  CloudRain,
  Gauge,
  MapPin,
  Sun,
  Thermometer,
  Wind,
  X,
} from 'lucide-react';
import type { ETData } from '../services/weatherService';
import { useLanguage } from '../contexts/LanguageContext';
import { getLocalizedCityName } from '../utils/i18nHelpers';

export interface BottomWeatherWidgetProps {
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

const BottomWeatherWidget: React.FC<BottomWeatherWidgetProps> = ({
  etData,
  locationLabel,
  isDemoMode = false,
}) => {
  const { lang, locale, t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!etData) return null;

  const mmUnit = t('мм', 'mm');
  const localizedCity = getLocalizedCityName(locationLabel, lang);
  const todayForecast = etData.dailyForecast?.[0] ?? null;
  const currentWeather = etData.currentWeather ?? null;
  const weatherDesc = describeWeatherCode(currentWeather?.weatherCode, lang);

  const currentEt0 = etData.current ?? null;
  const tomorrowEt0 = etData.tomorrow ?? null;
  const et0Level = currentEt0 !== null ? getEtLevel(currentEt0, t) : null;

  const tempVal =
    currentWeather?.temperatureC !== null && currentWeather?.temperatureC !== undefined
      ? currentWeather.temperatureC
      : todayForecast?.tempMax !== null && todayForecast?.tempMax !== undefined
      ? todayForecast.tempMax
      : null;

  const tempCompact =
    tempVal !== null ? `${tempVal > 0 ? '+' : ''}${Math.round(tempVal)}°` : '—';
  const tempFull =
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
      : '—';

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
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label={t('Погода та ET₀', 'Weather and ET₀')}
        title={`${localizedCity}${weatherDesc ? ` · ${weatherDesc}` : ''} · ${tempFull} · ET₀ ${
          currentEt0 !== null ? `${formatNum(currentEt0, lang, 2)} ${mmUnit}` : '—'
        }`}
        className={`min-h-[38px] sm:min-h-[40px] px-2 sm:px-2.5 py-1.5 rounded-xl border inline-flex items-center gap-1.5 sm:gap-2 transition-all active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
          isOpen
            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
            : 'bg-gray-50 dark:bg-gray-900 border-gray-200/80 dark:border-gray-800 text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-800'
        }`}
      >
        <Sun
          className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
            isOpen ? 'text-white' : 'text-amber-500 dark:text-amber-400'
          }`}
        />
        <div className="flex items-center gap-1.5 sm:gap-2 tabular-nums leading-none">
          <span className="text-xs font-black">{tempCompact}</span>
          <span
            className={`h-3 w-px ${
              isOpen ? 'bg-white/30' : 'bg-gray-200 dark:bg-gray-700'
            }`}
            aria-hidden="true"
          />
          <div className="flex flex-col items-start">
            <span
              className={`text-[8px] font-black uppercase tracking-wider ${
                isOpen ? 'text-blue-100' : 'text-gray-400 dark:text-gray-500'
              }`}
            >
              ET₀
            </span>
            <span className="text-[11px] font-black">
              {currentEt0 !== null ? formatNum(currentEt0, lang, 1) : '—'}{' '}
              <span
                className={`text-[9px] font-bold ${
                  isOpen ? 'text-blue-100' : 'text-gray-400 dark:text-gray-500'
                }`}
              >
                {mmUnit}
              </span>
            </span>
          </div>
        </div>
      </button>

      {isOpen && (
        <div
          role="region"
          aria-label={t('Погода та прогноз ET₀', 'Weather and ET₀ forecast')}
          className="absolute bottom-full right-0 mb-3 w-[min(340px,calc(100vw-1rem))] max-h-[70dvh] overflow-y-auto bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-800 p-3.5 sm:p-4 z-50 space-y-3"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-gray-800 dark:text-gray-100">
                <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate">{localizedCity}</span>
              </div>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 truncate">
                {weatherDesc || t('Поточна погода', 'Current weather')}
                {et0Level ? ` · ET₀: ${et0Level.label}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label={t('Закрити', 'Close')}
              className="p-1 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 4 Weather Metrics */}
          <div className="grid grid-cols-2 gap-2 tabular-nums">
            <div className="rounded-xl bg-gray-50 dark:bg-gray-800/60 px-3 py-2">
              <div className="flex items-center gap-1 text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                <Sun className="w-3 h-3 text-amber-500 shrink-0" />
                <span>{t('ET₀ сьогодні', 'ET₀ today')}</span>
              </div>
              <div className="mt-1 text-sm font-black text-gray-900 dark:text-white">
                {currentEt0 !== null ? `${formatNum(currentEt0, lang, 2)} ${mmUnit}` : '—'}
              </div>
              {tomorrowEt0 !== null && (
                <div className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">
                  {t('Завтра', 'Tomorrow')}: {formatNum(tomorrowEt0, lang, 2)} {mmUnit}
                </div>
              )}
            </div>

            <div className="rounded-xl bg-gray-50 dark:bg-gray-800/60 px-3 py-2">
              <div className="flex items-center gap-1 text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                <Thermometer className="w-3 h-3 text-orange-500 shrink-0" />
                <span>{t('Температура', 'Temperature')}</span>
              </div>
              <div className="mt-1 text-sm font-black text-gray-900 dark:text-white">
                {tempFull}
              </div>
              <div className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5 inline-flex items-center gap-1">
                <Gauge className="w-3 h-3 text-sky-500 shrink-0" />
                <span>{t('Волог.', 'Hum.')}: {humidityDisplay}</span>
              </div>
            </div>

            <div className="rounded-xl bg-gray-50 dark:bg-gray-800/60 px-3 py-2">
              <div className="flex items-center gap-1 text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                <CloudRain className="w-3 h-3 text-blue-500 shrink-0" />
                <span>{t('Опади сьогодні', 'Rain today')}</span>
              </div>
              <div className="mt-1 text-sm font-black text-gray-900 dark:text-white">
                {precipToday !== null ? `${formatNum(precipToday, lang, 1)} ${mmUnit}` : '—'}
                {precipProb !== null && (
                  <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 ml-1">
                    ({Math.round(precipProb)}%)
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-gray-50 dark:bg-gray-800/60 px-3 py-2">
              <div className="flex items-center gap-1 text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                <Wind className="w-3 h-3 text-gray-500 shrink-0" />
                <span>{t('Вітер', 'Wind')}</span>
              </div>
              <div className="mt-1 text-sm font-black text-gray-900 dark:text-white">
                {windDisplay}
              </div>
            </div>
          </div>

          {/* 7-day ET0 Forecast */}
          {etData.weekly.length > 0 && (
            <div className="pt-2.5 border-t border-gray-100 dark:border-gray-800">
              <p className="text-[10px] font-black uppercase tracking-wider text-gray-400 dark:text-gray-500 mb-2">
                {t('Прогноз ET₀ на 7 днів', '7-day ET₀ forecast')}
              </p>
              <div className="flex items-end justify-between gap-1.5 h-24 pt-2 tabular-nums">
                {etData.weekly.slice(0, 7).map((day, idx) => {
                  const val = day.value;
                  const level = val !== null ? getEtLevel(val, t) : null;
                  const barHeight = val !== null ? Math.max(6, Math.min(val * 9, 48)) : 6;
                  return (
                    <div key={day.date} className="flex flex-col items-center flex-1 min-w-0">
                      <span
                        className={`text-[10px] font-black leading-none mb-1 ${
                          level ? level.textClass : 'text-gray-400'
                        }`}
                      >
                        {val !== null ? formatNum(val, lang, 1) : '—'}
                      </span>
                      <div
                        className={`w-full max-w-[22px] rounded-t-md ${
                          level ? level.barClass : 'bg-gray-300 dark:bg-gray-700'
                        }`}
                        style={{ height: `${barHeight}px` }}
                      />
                      <span className="text-[9px] font-bold uppercase text-gray-400 dark:text-gray-500 mt-1 truncate">
                        {idx === 0 ? t('Сьог', 'Now') : formatDayShort(day.date)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <p className="text-[9px] text-center font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 pt-1 border-t border-gray-100 dark:border-gray-800">
            {isDemoMode
              ? t('Модельна погода · Липень 2027 (FAO ET₀)', 'Modeled weather · July 2027 (FAO ET₀)')
              : t('Дані: Open-Meteo FAO ET₀', 'Data: Open-Meteo FAO ET₀')}
          </p>
        </div>
      )}
    </div>
  );
};

export default BottomWeatherWidget;
