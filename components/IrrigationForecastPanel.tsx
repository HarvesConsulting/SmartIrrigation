import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
  ReferenceLine,
} from 'recharts';
import {
  CalendarClock,
  ChevronDown,
  Clock,
  Droplets,
  CloudRain,
  AlertTriangle,
  Settings,
  CheckCircle2,
  ThermometerSun,
  Sprout,
  FlaskConical,
  Calculator,
} from 'lucide-react';
import type {
  IrrigationForecastResult,
  IrrigationRecommendationResult,
  ForecastStatus,
  SectorIrrigationSummary,
  WaterBalanceDay,
} from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import { formatUnifiedRecommendationText } from '../utils/irrigationCalculator';
import { isOrchardCropId } from '../constants/orchardCrops';
import OrchardScientificInfo from './OrchardScientificInfo';

interface IrrigationForecastPanelProps {
  sensorName: string;
  sensorTitle: string;
  forecast: IrrigationForecastResult;
  irrigationRecommendation?: IrrigationRecommendationResult | null;
  sectorSummary?: SectorIrrigationSummary | null;
  availableSensors?: { id: string; title: string }[];
  onSelectSensor?: (sensorId: string) => void;
  onOpenConfig?: () => void;
  isDemoMode?: boolean;
  demoSimulatorSlot?: React.ReactNode;
}

const formatIsoToShort = (iso: string | null, locale: string): string => {
  if (!iso) return '';
  try {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    return dt.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
  } catch {
    return iso;
  }
};

const formatWeatherTime = (ts: number | null | undefined, locale: string): string | null => {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return null;
  try {
    return new Date(ts).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  } catch {
    return null;
  }
};

const getStatusAppearance = (status: ForecastStatus) => {
  switch (status) {
    case 'irrigate_now':
      return {
        dot: 'bg-red-500',
        text: 'text-red-600 dark:text-red-400',
        surface: 'bg-red-50/70 dark:bg-red-950/30 border-red-200 dark:border-red-900/50',
      };
    case 'irrigate_soon':
      return {
        dot: 'bg-amber-500',
        text: 'text-amber-700 dark:text-amber-400',
        surface: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/50',
      };
    case 'rain_expected':
      return {
        dot: 'bg-sky-500',
        text: 'text-sky-700 dark:text-sky-400',
        surface: 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-200 dark:border-sky-900/50',
      };
    case 'forecast_unavailable':
      return {
        dot: 'bg-slate-400',
        text: 'text-slate-600 dark:text-slate-300',
        surface: 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700',
      };
    case 'ok':
      return {
        dot: 'bg-emerald-500',
        text: 'text-emerald-700 dark:text-emerald-400',
        surface: 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/50',
      };
    default:
      return {
        dot: 'bg-gray-400',
        text: 'text-gray-600 dark:text-gray-400',
        surface: 'bg-gray-50 dark:bg-gray-800/50 border-gray-200 dark:border-gray-700',
      };
  }
};

const ForecastTooltip: React.FC<any> = ({ active, payload }) => {
  const { locale, t } = useLanguage();
  if (!active || !payload || !payload.length) return null;
  const day: WaterBalanceDay | undefined = payload[0]?.payload;
  if (!day) return null;

  return (
    <div className="bg-white/95 dark:bg-gray-900/95 backdrop-blur-md p-2.5 sm:p-3 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl min-w-[185px] max-w-[min(260px,calc(100vw-2rem))] break-words text-xs tabular-nums">
      <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-gray-100 dark:border-gray-800">
        <span className="font-black text-gray-900 dark:text-gray-100">{day.labelUk}</span>
        <span className="text-[10px] font-semibold text-gray-400">{formatIsoToShort(day.date, locale)}</span>
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-3">
          <span className="text-gray-500 dark:text-gray-400">{t('Прогноз VWC:', 'Projected VWC:')}</span>
          <span className="font-black text-gray-900 dark:text-white">{day.projectedVwc.toFixed(1)}%</span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-gray-500 dark:text-gray-400">{t('Доступна вода:', 'Available water:')}</span>
          <span className="font-bold text-gray-700 dark:text-gray-200">{day.projectedAwPct.toFixed(0)}% AW</span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-gray-500 dark:text-gray-400">{t('Залишок до порогу:', 'Reserve to threshold:')}</span>
          <span
            className={`font-black ${
              day.waterRemainingMm <= 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {day.waterRemainingMm > 0 ? '+' : ''}
            {day.waterRemainingMm.toFixed(1)} {t('мм', 'mm')}
          </span>
        </div>
        {day.dayThresholdVwc !== undefined && day.dayThresholdAwPct !== undefined && (
          <div className="flex items-center justify-between gap-3 pt-1 border-t border-gray-100 dark:border-gray-800">
            <span className="text-gray-500 dark:text-gray-400">{t('Поріг дня:', 'Day threshold:')}</span>
            <span className="font-bold text-blue-600 dark:text-blue-400">
              {day.dayThresholdVwc.toFixed(1)}% VWC ({day.dayThresholdAwPct.toFixed(0)}% AW)
            </span>
          </div>
        )}
        {day.dayAdjustedP !== undefined && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-gray-500 dark:text-gray-400">{t('p_скор / ETc добова:', 'p_adj / Daily ETc:')}</span>
            <span className="font-semibold text-gray-700 dark:text-gray-300">
              {day.dayAdjustedP.toFixed(2)}
              {day.dailyEtcFull !== undefined && day.dailyEtcFull !== null
                ? ` · ${day.dailyEtcFull.toFixed(2)} ${t('мм', 'mm')}`
                : ''}
            </span>
          </div>
        )}
        {!day.isCurrentState && (
          <>
            {day.isLimited ? (
              <div className="pt-1 border-t border-gray-100 dark:border-gray-800 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                {t(
                  'Обмежений прогноз: відсутні погодинні дані на залишок доби',
                  'Limited forecast: hourly data for rest of today unavailable'
                )}
              </div>
            ) : (
              <>
                {day.effectiveEt0 !== undefined &&
                  day.effectiveEt0 !== null &&
                  day.et0 !== null &&
                  Math.abs(day.effectiveEt0 - day.et0) > 0.005 && (
                    <div className="flex items-center justify-between gap-3 pt-1 border-t border-gray-100 dark:border-gray-800">
                      <span className="text-gray-500 dark:text-gray-400">
                        {t('ET₀ тепл. / зовн.:', 'ET₀ indoor / ext.:')}
                      </span>
                      <span className="font-semibold text-gray-700 dark:text-gray-300">
                        {day.effectiveEt0.toFixed(2)} / {day.et0.toFixed(2)} {t('мм', 'mm')}
                      </span>
                    </div>
                  )}
                <div
                  className={`flex items-center justify-between gap-3 ${
                    day.effectiveEt0 === undefined ||
                    day.effectiveEt0 === null ||
                    day.et0 === null ||
                    Math.abs(day.effectiveEt0 - day.et0) <= 0.005
                      ? 'pt-1 border-t border-gray-100 dark:border-gray-800'
                      : ''
                  }`}
                >
                  <span className="text-gray-500 dark:text-gray-400">
                    {day.isTodayRemainder
                      ? t('Витрата ETc (зал.):', 'ETc loss (rem.):')
                      : t('Витрата ETc:', 'ETc loss:')}
                  </span>
                  <span className="font-bold text-orange-600 dark:text-orange-400">
                    {day.etc !== null ? `-${day.etc.toFixed(2)} ${t('мм', 'mm')}` : '—'}
                  </span>
                </div>
                {day.ks !== undefined && day.ks < 0.995 && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-gray-500 dark:text-gray-400">
                      {t('Стрес Ks / ET_факт:', 'Stress Ks / ET_act:')}
                    </span>
                    <span className="font-bold text-amber-600 dark:text-amber-400">
                      Ks {day.ks.toFixed(2)}
                      {day.etActual !== undefined && day.etActual !== null
                        ? ` · -${day.etActual.toFixed(2)} ${t('мм', 'mm')}`
                        : ''}
                    </span>
                  </div>
                )}
                {day.etLocal !== undefined &&
                  day.etLocal !== null &&
                  day.etc !== null &&
                  Math.abs(day.etLocal - (day.etActual ?? day.etc)) > 0.02 && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-gray-500 dark:text-gray-400">
                        {t('Локальний відбір ET_лок:', 'Local ET_local:')}
                      </span>
                      <span className="font-bold text-orange-700 dark:text-orange-300">
                        -{day.etLocal.toFixed(2)} {t('мм', 'mm')}
                      </span>
                    </div>
                  )}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-gray-500 dark:text-gray-400">{t('Ефект. опади:', 'Effective rain:')}</span>
                  <span className="font-bold text-sky-600 dark:text-sky-400">
                    {day.effectiveRain !== null
                      ? `+${day.effectiveRain.toFixed(1)} ${t('мм', 'mm')}${
                          day.precipitationRaw !== null && day.precipitationRaw > 0 && day.precipitationProb !== null
                            ? ` (${day.precipitationProb}%)`
                            : ''
                        }`
                      : '—'}
                  </span>
                </div>
                {day.drainageMm !== undefined && day.drainageMm > 0.05 && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-gray-500 dark:text-gray-400">{t('Дренаж > FC (DP):', 'Drainage > FC (DP):')}</span>
                    <span className="font-bold text-sky-700 dark:text-sky-300">
                      -{day.drainageMm.toFixed(1)} {t('мм', 'mm')}
                    </span>
                  </div>
                )}
              </>
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="text-gray-500 dark:text-gray-400">
                {day.greenhouseTempC !== undefined && day.greenhouseTempC !== null
                  ? t('Темп. (датчик):', 'Temp (sensor):')
                  : t('Температура:', 'Temperature:')}
              </span>
              <span className="font-semibold text-gray-700 dark:text-gray-300">
                {day.greenhouseTempC !== undefined && day.greenhouseTempC !== null
                  ? `${day.greenhouseTempC.toFixed(1)}°C${
                      day.tempMin !== null && day.tempMax !== null
                        ? ` (${t('зовн.', 'ext.')} ${day.tempMin}°/${day.tempMax}°)`
                        : ''
                    }`
                  : day.tempMin !== null && day.tempMax !== null
                  ? `${day.tempMin}° / ${day.tempMax}°C`
                  : '—'}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

const IrrigationForecastPanel: React.FC<IrrigationForecastPanelProps> = ({
  sensorName,
  sensorTitle,
  forecast,
  irrigationRecommendation = null,
  sectorSummary = null,
  availableSensors,
  onSelectSensor,
  onOpenConfig,
  isDemoMode = false,
  demoSimulatorSlot = null,
}) => {
  const { lang, locale, t } = useLanguage();
  const [showDetailedCalc, setShowDetailedCalc] = useState(false);
  const statusStyle = getStatusAppearance(forecast.status);

  const yAxisBounds = useMemo(() => {
    const values = [
      forecast.pwpVwc,
      forecast.thresholdVwc,
      forecast.fcVwc,
      ...(forecast.days.map((d) => d.projectedVwc) || []),
      ...(forecast.days
        .map((d) => d.dayThresholdVwc)
        .filter((v): v is number => typeof v === 'number' && !isNaN(v)) || []),
    ].filter((v) => typeof v === 'number' && !isNaN(v));

    const minV = values.length ? Math.min(...values) : 10;
    const maxV = values.length ? Math.max(...values) : 40;

    const minAxis = Math.max(0, Math.floor((minV - 3) / 5) * 5);
    const maxAxis = Math.ceil((maxV + 4) / 5) * 5;
    return { minAxis, maxAxis };
  }, [forecast]);

  const hasVaryingDynamicThreshold = useMemo(() => {
    if (forecast.thresholdMode !== 'dynamic') return false;
    const thresholds = forecast.days
      .map((d) => d.dayThresholdVwc)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    if (thresholds.length < 2) return false;
    return Math.max(...thresholds) - Math.min(...thresholds) >= 0.05;
  }, [forecast.days, forecast.thresholdMode]);

  const thresholdModeLabel =
    forecast.thresholdMode === 'dynamic'
      ? t('Динамічний FAO-56', 'Dynamic FAO-56')
      : forecast.thresholdMode === 'static'
      ? t('Статичний FAO-56', 'Static FAO-56')
      : t('Ручний', 'Manual');

  const isUnavailable = forecast.status === 'not_calibrated' || forecast.status === 'sensor_error';
  const isOrchard = forecast.cultivationType === 'orchard';
  const cultivationLabel =
    isOrchard
      ? `${t('Сад', 'Orchard')}${
          forecast.cultivar ? ` · ${forecast.cultivar}` : ''
        }${
          forecast.sensorRole === 'deep_percolation'
            ? ` · ${t('Глибинний датчик', 'Deep sensor')}`
            : ''
        }`
      : forecast.cultivationType === 'greenhouse'
      ? `${forecast.isNurseryMode ? t('Теплиця · Розсадник', 'Greenhouse · Nursery') : t('Теплиця', 'Greenhouse')}${
          forecast.sensorTempC !== undefined && forecast.sensorTempC !== null
            ? ` · ${t('T_датч', 'T_sens')} ${forecast.sensorTempC.toFixed(1)}°C`
            : ''
        } · ${t('K_тепл', 'K_gh')} ${forecast.greenhouseFactor.toFixed(2)}`
      : t('Поле', 'Open field');

  const stageWithDayLabel =
    forecast.isAutoStage &&
    forecast.daysSincePlanting !== undefined &&
    forecast.daysSincePlanting !== null &&
    forecast.daysSincePlanting > 0 &&
    forecast.vegetationDays
      ? `${forecast.stageName} (${t('день', 'day')} ${forecast.daysSincePlanting}/${forecast.vegetationDays})`
      : forecast.stageName;

  const sourceLabel =
    forecast.forecastSource === 'manual_etc'
      ? t('Ручна добова ETc', 'Manual daily ETc')
      : isDemoMode &&
        (forecast.forecastSource === 'open_meteo_hourly_daily' ||
          forecast.forecastSource === 'open_meteo_daily')
      ? t('Модельна погода (Липень 2027, погодинно + 7 дн.)', 'Modeled weather (July 2027, hourly + 7d)')
      : forecast.forecastSource === 'open_meteo_hourly_daily'
      ? t('Open-Meteo (погодинний + добовий)', 'Open-Meteo (hourly + daily)')
      : forecast.forecastSource === 'open_meteo_daily'
      ? t('Open-Meteo (добовий, сьогодні обмеж.)', 'Open-Meteo (daily, today limited)')
      : forecast.forecastSource === 'sensor_dynamics'
      ? t('Резерв: динаміка датчика (24 год)', 'Fallback: 24h sensor dynamics')
      : forecast.forecastSource === 'sensor_only'
      ? t('За поточним показником датчика', 'Current sensor reading')
      : t('Немає валідного джерела', 'No valid forecast source');

  const confidenceLabel =
    forecast.forecastConfidence === 'high'
      ? t('висока', 'high')
      : forecast.forecastConfidence === 'medium'
      ? forecast.isIndicativeForecast
        ? t('середня (орієнтовний)', 'medium (indicative)')
        : t('середня', 'medium')
      : forecast.forecastConfidence === 'low'
      ? t('низька (орієнтовно)', 'low (approximate)')
      : t('відсутня', 'none');

  const spatialModelLabel =
    forecast.spatialModel === 'local_wetted_zone'
      ? t(
          `Спрощена локальна модель краплинного зволоження (fw ${Math.round(
            (forecast.wettedFraction ?? 0.5) * 100
          )}%, α ${Math.round((forecast.localEtShareAlpha ?? forecast.wettedFraction ?? 0.5) * 100)}%)`,
          `Simplified local drip model (fw ${Math.round(
            (forecast.wettedFraction ?? 0.5) * 100
          )}%, α ${Math.round((forecast.localEtShareAlpha ?? forecast.wettedFraction ?? 0.5) * 100)}%)`
        )
      : t('Загальнопольова модель (FAO-56)', 'Field-wide model (FAO-56)');

  const weatherStateLabel =
    forecast.weatherState === 'fresh'
      ? t('актуальна', 'fresh')
      : forecast.weatherState === 'cached'
      ? t('збережена', 'cached')
      : forecast.weatherState === 'stale'
      ? t('застаріла', 'stale')
      : t('недоступна', 'unavailable');

  const weatherTimeLabel = formatWeatherTime(forecast.weatherUpdatedAt, locale);

  return (
    <div className="w-full h-full overflow-y-auto px-1 sm:px-2 pt-1 pb-6 space-y-4">
      {/* 1. Compact Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-gray-200 dark:border-gray-800">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-black text-gray-900 dark:text-white tracking-tight">
              {sensorTitle}
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold border ${statusStyle.surface} ${statusStyle.text}`}
            >
              <span className={`w-2 h-2 rounded-full ${statusStyle.dot}`} />
              {forecast.statusLabelUk}
            </span>
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-400 font-medium leading-snug">
            {forecast.cropName}
            {forecast.cultivar ? ` (${forecast.cultivar})` : ''} · {stageWithDayLabel} ·{' '}
            {forecast.soilName} ·{' '}
            {isOrchard
              ? t('Сад', 'Orchard')
              : forecast.cultivationType === 'greenhouse'
              ? forecast.isNurseryMode
                ? t('Теплиця · Розсадник', 'Greenhouse · Nursery')
                : t('Теплиця', 'Greenhouse')
              : t('Відкритий ґрунт', 'Open field')}
            {forecast.sensorDepthCm ? ` · ${t('Датчик', 'Sensor')} ${forecast.sensorDepthCm} ${t('см', 'cm')}` : ''}
          </p>

          {!isOrchard &&
            (forecast.stageSourceLabelUk ||
              forecast.nextStageDate ||
              forecast.experimentalFao2025Active) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] tabular-nums">
                {forecast.stageSourceLabelUk && (
                  <span className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 font-semibold">
                    {t('Фаза:', 'Stage:')} {forecast.stageSourceLabelUk}
                  </span>
                )}
                {forecast.experimentalFao2025Active && (
                  <span className="px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 font-bold">
                    {forecast.kcCurveMode === 'smooth_fao2025'
                      ? t(`FAO-56 (2025) · Плавний Kc ${forecast.kc.toFixed(2)}`, `FAO-56 (2025) · Smooth Kc ${forecast.kc.toFixed(2)}`)
                      : t('FAO-56 (2025) експерим.', 'FAO-56 (2025) exp.')}
                  </span>
                )}
                {forecast.gddAccumulated !== undefined &&
                  forecast.gddAccumulated !== null &&
                  forecast.gddSeasonTotal !== undefined &&
                  forecast.gddSeasonTotal !== null && (
                    <span className="px-2 py-0.5 rounded-md bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-200 font-semibold">
                      GDD {Math.round(forecast.gddAccumulated)} / {forecast.gddSeasonTotal}
                    </span>
                  )}
                {forecast.nextStageDate && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 font-semibold">
                    {t('Наст. фаза:', 'Next stage:')} {forecast.nextStageDate}
                    {forecast.nextStageNameUk ? ` (${forecast.nextStageNameUk})` : ''}
                  </span>
                )}
              </div>
            )}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap w-full sm:w-auto">
          {availableSensors && availableSensors.length > 1 && onSelectSensor && (
            <select
              value={sensorName}
              onChange={(e) => onSelectSensor(e.target.value)}
              className="min-h-[40px] flex-1 sm:flex-none min-w-0 max-w-full text-xs font-bold bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-100 rounded-xl px-2.5 sm:px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              aria-label={t('Обрати станцію для прогнозу', 'Select station for forecast')}
            >
              {availableSensors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          )}
          {onOpenConfig && (
            <button
              type="button"
              onClick={onOpenConfig}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-bold transition-colors shrink-0"
            >
              <Settings className="w-3.5 h-3.5" />
              {t('Налаштування', 'Settings')}
            </button>
          )}
        </div>
      </div>

      {/* Empty / Setup Required / Sensor Error State */}
      {isUnavailable ? (
        <div className={`rounded-2xl border p-4 sm:p-6 space-y-4 ${statusStyle.surface}`}>
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5 min-w-0">
              <h3 className="text-sm font-black text-gray-900 dark:text-white">
                {forecast.status === 'not_calibrated'
                  ? t('Станція працює у відносному режимі', 'Station is running in relative mode')
                  : t(
                      'Неможливо побудувати прогноз без актуальних даних датчика',
                      'Cannot build a forecast without valid sensor readings'
                    )}
              </h3>
              <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                {forecast.recommendationUk}
              </p>
            </div>
          </div>

          {forecast.status === 'not_calibrated' &&
            irrigationRecommendation?.status === 'manual_norm' &&
            irrigationRecommendation.irrigationM3Ha !== null && (
              <div className="rounded-xl bg-white/90 dark:bg-gray-900/80 border border-blue-200/80 dark:border-blue-900/50 p-3.5 space-y-2 text-xs tabular-nums">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-black text-gray-900 dark:text-white">
                    {t('Ручна норма поливу (задана користувачем)', 'User-defined manual irrigation norm')}
                  </span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
                    {irrigationRecommendation.confidenceLabelUk}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-gray-700 dark:text-gray-200">
                  <div>
                    <span className="text-gray-500 dark:text-gray-400">{t('Норма поливу:', 'Irrigation norm:')} </span>
                    <strong className="text-base text-gray-900 dark:text-white">
                      {irrigationRecommendation.irrigationM3Ha.toFixed(1)} {t('м³/га', 'm³/ha')}
                    </strong>
                  </div>
                  <div>
                    <span className="text-gray-500 dark:text-gray-400">{t('Об’єм води:', 'Water volume:')} </span>
                    <strong className="text-base text-gray-900 dark:text-white">
                      {irrigationRecommendation.totalVolumeM3 !== null
                        ? `${irrigationRecommendation.totalVolumeM3.toFixed(1)} ${t('м³', 'm³')}`
                        : '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-gray-500 dark:text-gray-400">{t('Тривалість:', 'Duration:')} </span>
                    <strong className="text-base text-blue-700 dark:text-blue-400">
                      {irrigationRecommendation.durationFormattedUk ?? '—'}
                    </strong>
                  </div>
                </div>
              </div>
            )}

          {onOpenConfig && (
            <div>
              <button
                type="button"
                onClick={onOpenConfig}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black transition-colors"
              >
                <Settings className="w-4 h-4" />
                {t('Налаштувати станцію', 'Configure station')}
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* 2. TOP HERO: Farmer Decision + Recommended Norm, Volume, Duration & Next Date */}
          <div className="space-y-3">
            {/* Plain-language Agronomic Decision Banner */}
            <div className={`rounded-2xl border p-3 sm:p-4 space-y-2 ${statusStyle.surface}`}>
              <div className="flex flex-wrap items-center sm:items-start justify-between gap-2">
                <div className="flex items-center sm:items-start gap-2.5 min-w-0 flex-1">
                  {forecast.status === 'ok' ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 sm:mt-0.5" />
                  ) : forecast.status === 'rain_expected' ? (
                    <CloudRain className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 sm:mt-0.5" />
                  ) : forecast.status === 'irrigate_now' ? (
                    <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 sm:mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 sm:mt-0.5" />
                  )}
                  <div className="space-y-1 min-w-0">
                    <div className={`text-sm sm:text-base font-black leading-tight ${statusStyle.text}`}>
                      {forecast.statusLabelUk}
                    </div>
                    <p
                      className={`${
                        forecast.status === 'irrigate_now' ? 'hidden sm:block' : 'block'
                      } text-xs sm:text-sm text-gray-800 dark:text-gray-100 font-medium leading-relaxed`}
                    >
                      {formatUnifiedRecommendationText(forecast, irrigationRecommendation, lang)}
                    </p>
                  </div>
                </div>

                {irrigationRecommendation?.isIndicative && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200 shrink-0">
                    <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">
                      {t('Орієнтовно (калібрування не підтв.)', 'Indicative (unverified calibration)')}
                    </span>
                    <span className="sm:hidden">{t('Орієнтовно', 'Indicative')}</span>
                  </span>
                )}
              </div>

              {sectorSummary?.configurationConflict && (
                <p className="text-xs font-bold text-amber-800 dark:text-amber-300 pt-1" role="alert">
                  {sectorSummary.configurationWarningUk}
                </p>
              )}

              {isOrchard && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                  {forecast.flowerBudDifferentiationActive && (
                    <span className="px-2 py-0.5 rounded-lg bg-rose-100 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 font-bold">
                      {t('Закладання квіткових бруньок (≥65% AW)', 'Flower bud differentiation (≥65% AW)')}
                    </span>
                  )}
                  {forecast.isDormancy && (
                    <span className="px-2 py-0.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold">
                      {t('Зимовий спокій — полив не планується', 'Winter dormancy — irrigation paused')}
                    </span>
                  )}
                  {forecast.isFrozenSoil && (
                    <span className="px-2 py-0.5 rounded-lg bg-sky-100 dark:bg-sky-950/50 text-sky-900 dark:text-sky-200 font-bold">
                      {t('Промерзлий ґрунт (≤ 0°C)', 'Frozen soil (≤ 0°C)')}
                    </span>
                  )}
                  {forecast.youngOrchardKcNeedsConfirmation && (
                    <span className="px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 font-bold">
                      {t('Молодий сад: підтвердіть Kc за кронами', 'Young orchard: confirm canopy-adjusted Kc')}
                    </span>
                  )}
                  {forecast.sensorRole === 'deep_percolation' && (
                    <span className="px-2 py-0.5 rounded-lg bg-indigo-100 dark:bg-indigo-950/50 text-indigo-900 dark:text-indigo-200 font-bold">
                      {t('Глибинний датчик (контроль просочування)', 'Deep sensor (percolation control)')}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Mandatory fw clarification callout for orchards */}
            {irrigationRecommendation?.needsIrrigationParamsClarification && (
              <div className="rounded-2xl border border-amber-300 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/35 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="text-xs sm:text-sm font-black text-amber-950 dark:text-amber-100">
                      {t('Потрібне уточнення параметрів зрошення', 'Irrigation parameters clarification required')}
                    </div>
                    <p className="text-xs text-amber-900/90 dark:text-amber-200/90">
                      {irrigationRecommendation.reasonUk}
                    </p>
                  </div>
                </div>
                {onOpenConfig && (
                  <button
                    type="button"
                    onClick={onOpenConfig}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-black shrink-0 transition-colors"
                  >
                    {t('Уточнити fw', 'Set fw')}
                  </button>
                )}
              </div>
            )}

            {/* 4 Primary Farmer Action Cards: When / How Much (Norm) / Total Volume / Duration */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 tabular-nums">
              {/* When to irrigate */}
              <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/75 dark:bg-gray-800/40 p-2.5 sm:p-3.5 space-y-1 min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-gray-500 dark:text-gray-400">
                  <CalendarClock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{t('Коли поливати', 'When to irrigate')}</span>
                </div>
                <div className={`text-base sm:text-2xl font-black tracking-tight leading-tight break-words ${statusStyle.text}`}>
                  {forecast.nextIrrigationLabelUk}
                </div>
                <div className="text-[10px] sm:text-[11px] text-gray-500 dark:text-gray-400 font-medium leading-snug">
                  {forecast.nextIrrigationDate
                    ? `${t('Орієнтовна дата', 'Approx. date')}: ${formatIsoToShort(forecast.nextIrrigationDate, locale)}`
                    : forecast.forecastSource === 'sensor_dynamics'
                    ? t('Орієнтовна оцінка за останні 24 год', 'Approximate 24h trend estimate')
                    : forecast.forecastHorizonEndDate
                    ? `${t('Без поливу щонайменше до', 'No irrigation at least until')} ${formatIsoToShort(
                        forecast.forecastHorizonEndDate,
                        locale
                      )}`
                    : forecast.weatherState === 'stale'
                    ? t('Погодні дані застаріли', 'Weather data is stale')
                    : t('Прогноз погоди недоступний', 'Weather forecast unavailable')}
                </div>
              </div>

              {/* Recommended Irrigation Norm */}
              <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/75 dark:bg-gray-800/40 p-2.5 sm:p-3.5 space-y-1 min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-gray-500 dark:text-gray-400">
                  <Droplets className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">{t('Норма поливу', 'Irrigation norm')}</span>
                </div>
                <div className="text-base sm:text-2xl font-black tracking-tight leading-tight text-gray-900 dark:text-white break-words">
                  {sectorSummary?.configurationConflict || !irrigationRecommendation || irrigationRecommendation.status === 'unavailable'
                    ? '—'
                    : irrigationRecommendation.irrigationM3Ha !== null
                    ? `${irrigationRecommendation.irrigationM3Ha.toFixed(isOrchard ? 2 : 1)} ${t('м³/га', 'm³/ha')}`
                    : '—'}
                </div>
                <div className="text-[10px] sm:text-[11px] text-gray-500 dark:text-gray-400 font-medium leading-snug">
                  {irrigationRecommendation && irrigationRecommendation.status !== 'unavailable' && irrigationRecommendation.grossMm !== null ? (
                    <>
                      {`${t('Шар поливу', 'Water depth')}: ${irrigationRecommendation.grossMm > 0 ? irrigationRecommendation.grossMm.toFixed(isOrchard ? 2 : 1) : '0.0'} ${t('мм', 'mm')}`}
                      {irrigationRecommendation.litersPerTree !== null &&
                        irrigationRecommendation.litersPerTree !== undefined && (
                          <span className="block font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                            {irrigationRecommendation.litersPerTree} {t('л/дерево', 'L/tree')}
                          </span>
                        )}
                    </>
                  ) : (
                    irrigationRecommendation?.reasonUk || t('Недоступно', 'Unavailable')
                  )}
                </div>
              </div>

              {/* Total Sector Water Volume */}
              <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/75 dark:bg-gray-800/40 p-2.5 sm:p-3.5 space-y-1 min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-gray-500 dark:text-gray-400">
                  <Sprout className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span className="truncate">
                    {sectorSummary?.isSharedSector
                      ? t('Об’єм на сектор', 'Sector volume')
                      : t('Об’єм води', 'Water volume')}
                  </span>
                </div>
                <div className="text-base sm:text-2xl font-black tracking-tight leading-tight text-gray-900 dark:text-white break-words">
                  {sectorSummary?.configurationConflict || !irrigationRecommendation || irrigationRecommendation.status === 'unavailable'
                    ? '—'
                    : irrigationRecommendation.totalVolumeM3 !== null
                    ? `${irrigationRecommendation.totalVolumeM3.toFixed(1)} ${t('м³', 'm³')}`
                    : '—'}
                </div>
                <div className="text-[10px] sm:text-[11px] text-gray-500 dark:text-gray-400 font-medium leading-snug">
                  {irrigationRecommendation?.areaHa !== null && irrigationRecommendation?.areaHa !== undefined
                    ? `${t('Площа сектора', 'Sector area')}: ${irrigationRecommendation.areaHa} ${t('га', 'ha')}`
                    : t('Вкажіть площу в налаштуваннях', 'Set sector area in settings')}
                </div>
              </div>

              {/* Irrigation Duration */}
              <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/75 dark:bg-gray-800/40 p-2.5 sm:p-3.5 space-y-1 min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-gray-500 dark:text-gray-400">
                  <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{t('Тривалість поливу', 'Irrigation duration')}</span>
                </div>
                <div className="text-base sm:text-2xl font-black tracking-tight leading-tight text-blue-700 dark:text-blue-400 break-words">
                  {sectorSummary?.configurationConflict || !irrigationRecommendation || irrigationRecommendation.status === 'unavailable'
                    ? '—'
                    : irrigationRecommendation.durationFormattedUk ?? '—'}
                </div>
                <div className="text-[10px] sm:text-[11px] text-gray-500 dark:text-gray-400 font-medium leading-snug">
                  {irrigationRecommendation?.flowM3H !== null && irrigationRecommendation?.flowM3H !== undefined
                    ? `${t('Витрата системи', 'System flow')}: ${irrigationRecommendation.flowM3H} ${t('м³/год', 'm³/h')}`
                    : t('Вкажіть витрату в налаштуваннях', 'Set flow rate in settings')}
                </div>
              </div>
            </div>

            {/* Helpful Operational Notices: Split Applications, Shared Sector, Forecast Rain */}
            {irrigationRecommendation && irrigationRecommendation.status !== 'unavailable' && (
              <div className="space-y-2">
                {irrigationRecommendation.splitApplications > 1 && (
                  <div className="rounded-xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60 px-3.5 py-2.5 text-xs font-bold text-blue-900 dark:text-blue-200 tabular-nums">
                    {t(
                      `Рекомендовано розбити на ${irrigationRecommendation.splitApplications} поливи по ${irrigationRecommendation.perApplicationM3Ha?.toFixed(1)} м³/га (${irrigationRecommendation.perApplicationGrossMm?.toFixed(1)} мм)`,
                      `Recommended split: ${irrigationRecommendation.splitApplications} applications × ${irrigationRecommendation.perApplicationM3Ha?.toFixed(1)} m³/ha (${irrigationRecommendation.perApplicationGrossMm?.toFixed(1)} mm)`
                    )}
                    {irrigationRecommendation.perApplicationLitersPerTree !== null &&
                      irrigationRecommendation.perApplicationLitersPerTree !== undefined
                      ? ` · ${irrigationRecommendation.perApplicationLitersPerTree} ${t('л/дерево', 'L/tree')}`
                      : ''}
                    {irrigationRecommendation.perApplicationVolumeM3 !== null
                      ? ` · ${irrigationRecommendation.perApplicationVolumeM3.toFixed(1)} ${t('м³', 'm³')}`
                      : ''}
                    {irrigationRecommendation.perApplicationDurationFormattedUk
                      ? ` · ${irrigationRecommendation.perApplicationDurationFormattedUk}`
                      : ''}
                  </div>
                )}

                {sectorSummary?.isSharedSector && (
                  <div className="rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700/70 px-3.5 py-2 text-xs text-gray-700 dark:text-gray-300 tabular-nums">
                    {t(
                      `Спільний поливний сектор «${sectorSummary.sectorName}» (${sectorSummary.sensorKeys.length} станції): узагальнений об’єм на весь сектор — ${
                        sectorSummary.recommendedVolumeM3 !== null
                          ? `${sectorSummary.recommendedVolumeM3.toFixed(1)} м³`
                          : '—'
                      } (без дублювання між датчиками).`,
                      `Shared sector "${sectorSummary.sectorName}" (${sectorSummary.sensorKeys.length} stations): consolidated sector volume is ${
                        sectorSummary.recommendedVolumeM3 !== null
                          ? `${sectorSummary.recommendedVolumeM3.toFixed(1)} m³`
                          : '—'
                      } (not duplicated across sensors).`
                    )}
                  </div>
                )}

                {irrigationRecommendation.forecastRainNoteUk && (
                  <div className="flex items-start gap-2 rounded-xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800/50 px-3.5 py-2 text-xs font-medium text-sky-900 dark:text-sky-200">
                    <CloudRain className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <span>{irrigationRecommendation.forecastRainNoteUk}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {demoSimulatorSlot}

          {/* 3. MIDDLE: Moisture Forecast Chart + Compact Weather Forecast Strip */}
          <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3.5 sm:p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-black text-gray-900 dark:text-white">
                  {t('Прогноз вологості ґрунту без поливу', 'Soil moisture forecast without irrigation')}
                </h3>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">
                  {t(
                    'Синя пунктирна лінія показує поріг, коли потрібно вмикати полив',
                    'Dashed blue line marks the threshold when irrigation is needed'
                  )}
                </p>
              </div>
              <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 tabular-nums">
                {forecast.currentVwc !== null ? `${t('Зараз', 'Now')}: ${forecast.currentVwc.toFixed(1)}% VWC` : ''}{' '}
                {forecast.forecastDays.length > 0
                  ? `· ${forecast.forecastDays.length} ${t('дн.', 'd')}`
                  : ''}
              </span>
            </div>

            <div className="h-[220px] sm:h-[270px] w-full touch-pan-y">
              {forecast.forecastDays.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={forecast.days} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.1} />
                    <XAxis
                      dataKey="labelUk"
                      minTickGap={22}
                      tick={{ fill: '#64748b', fontSize: 10, fontWeight: 700 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: string) => v.replace(/\s*\(.+\)/, '')}
                    />
                    <YAxis
                      width={36}
                      domain={[yAxisBounds.minAxis, yAxisBounds.maxAxis]}
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fill: '#64748b', fontSize: 10, fontWeight: 700 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip allowEscapeViewBox={{ x: false, y: false }} content={<ForecastTooltip />} />

                    <ReferenceArea
                      y1={yAxisBounds.minAxis}
                      y2={forecast.thresholdVwc}
                      fill="#fde68a"
                      fillOpacity={0.22}
                    />
                    <ReferenceArea
                      y1={forecast.thresholdVwc}
                      y2={forecast.fcVwc}
                      fill="#bbf7d0"
                      fillOpacity={0.26}
                    />
                    {yAxisBounds.maxAxis > forecast.fcVwc && (
                      <ReferenceArea
                        y1={forecast.fcVwc}
                        y2={yAxisBounds.maxAxis}
                        fill="#bae6fd"
                        fillOpacity={0.25}
                      />
                    )}

                    <ReferenceLine
                      y={forecast.fcVwc}
                      stroke="#0284c7"
                      strokeDasharray="3 3"
                      strokeWidth={1.5}
                      label={{
                        value: `FC ${forecast.fcVwc}%`,
                        position: 'insideTopRight',
                        fill: '#0369a1',
                        fontSize: 9,
                        fontWeight: 800,
                      }}
                    />
                    {!hasVaryingDynamicThreshold && (
                      <ReferenceLine
                        y={forecast.thresholdVwc}
                        stroke="#2563eb"
                        strokeDasharray="6 4"
                        strokeWidth={2}
                        label={{
                          value: `${t('Поріг', 'Threshold')} ${forecast.thresholdVwc.toFixed(1)}%`,
                          position: 'insideBottomRight',
                          fill: '#1d4ed8',
                          fontSize: 9,
                          fontWeight: 800,
                        }}
                      />
                    )}

                    {hasVaryingDynamicThreshold && (
                      <Line
                        type="stepAfter"
                        dataKey="dayThresholdVwc"
                        name={t('Динамічний поріг VWC', 'Dynamic threshold VWC')}
                        stroke="#2563eb"
                        strokeDasharray="6 4"
                        strokeWidth={2}
                        dot={{ r: 2.5, fill: '#2563eb', stroke: '#ffffff', strokeWidth: 1.2 }}
                        activeDot={{ r: 4.5, fill: '#2563eb', stroke: '#ffffff', strokeWidth: 1.5 }}
                        isAnimationActive={false}
                      />
                    )}

                    <Line
                      type="monotone"
                      dataKey="projectedVwc"
                      stroke="#0f766e"
                      strokeWidth={2.75}
                      dot={{ r: 4, fill: '#0f766e', stroke: '#ffffff', strokeWidth: 2 }}
                      activeDot={{ r: 6, stroke: '#ffffff', strokeWidth: 2 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-gray-400 font-medium text-center px-4">
                  {t(
                    'Дані прогнозу погоди наразі недоступні — графік прогнозу з’явиться після оновлення погоди.',
                    'Weather forecast data is currently unavailable — the forecast chart will appear once weather updates.'
                  )}
                </div>
              )}
            </div>

            {/* Compact Farmer Weather Forecast Strip (Temperatures, Rain & Daily Water Use) */}
            {forecast.forecastDays.length > 0 && (
              <div className="pt-2.5 border-t border-gray-100 dark:border-gray-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-gray-700 dark:text-gray-200 inline-flex items-center gap-1.5">
                    <ThermometerSun className="w-3.5 h-3.5 text-amber-500" />
                    {t('Прогноз погоди та водоспоживання', 'Weather & daily water use forecast')}
                  </span>
                  <span className="text-[11px] text-gray-400 dark:text-gray-500 tabular-nums">
                    {isDemoMode
                      ? t('Модельна погода · 15.07.2027', 'Modeled weather · 15.07.2027')
                      : weatherTimeLabel
                      ? `${t('Оновлено', 'Updated')} ${weatherTimeLabel}`
                      : ''}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 tabular-nums">
                  {forecast.forecastDays.slice(0, 7).map((day) => {
                    const isTriggerDay = forecast.daysUntilIrrigation === day.dayIndex;
                    return (
                      <div
                        key={`weather-${day.date}-${day.dayIndex}`}
                        className={`rounded-xl border px-2.5 py-2 text-xs space-y-1 ${
                          isTriggerDay
                            ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-300/80 dark:border-amber-800/60'
                            : 'bg-gray-50/70 dark:bg-gray-800/40 border-gray-100 dark:border-gray-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-gray-800 dark:text-gray-100 truncate">
                            {day.labelUk.replace(/\s*\(.+\)/, '')}
                          </span>
                          <span className="text-[10px] text-gray-400">{formatIsoToShort(day.date, locale)}</span>
                        </div>
                        <div className="text-[11px] font-semibold text-gray-700 dark:text-gray-300">
                          {day.tempMin !== null && day.tempMax !== null
                            ? `${Math.round(day.tempMin)}° / ${Math.round(day.tempMax)}°C`
                            : day.greenhouseTempC !== undefined && day.greenhouseTempC !== null
                            ? `${day.greenhouseTempC.toFixed(1)}°C`
                            : '—'}
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[10px]">
                          <span className="text-sky-700 dark:text-sky-400 font-semibold">
                            {day.effectiveRain !== null && day.effectiveRain > 0
                              ? `+${day.effectiveRain.toFixed(1)} ${t('мм', 'mm')}`
                              : t('Без опадів', 'Dry')}
                          </span>
                          <span className="text-gray-500 dark:text-gray-400">
                            {day.etc !== null ? `-${day.etc.toFixed(1)}` : '—'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 4. COLLAPSIBLE "ДЕТАЛЬНИЙ РОЗРАХУНОК" (Collapsed by default for farmers) */}
          <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/70 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowDetailedCalc((prev) => !prev)}
              aria-expanded={showDetailedCalc}
              className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-gray-100/80 dark:hover:bg-gray-800/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Calculator className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-black text-gray-900 dark:text-white">
                    {t('Детальний розрахунок', 'Detailed calculation')}
                  </div>
                  <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400 truncate">
                    {t(
                      'Таблиця водного балансу, формули, агрономічні коефіцієнти та параметри порогу',
                      'Daily water balance table, formulas, agronomic coefficients & threshold parameters'
                    )}
                  </div>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-gray-500 shrink-0 transition-transform duration-200 ${
                  showDetailedCalc ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showDetailedCalc && (
              <div className="px-3.5 sm:px-4 pb-4 pt-2 border-t border-gray-200/80 dark:border-gray-800 space-y-4">
                {/* Technical Soil, FAO-56, Spatial Model & Source Summary */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs tabular-nums">
                  <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200/80 dark:border-gray-800 p-3 space-y-0.5">
                    <div className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                      {t('Поточна VWC / Поріг', 'Current VWC / Threshold')}
                    </div>
                    <div className="text-sm font-black text-gray-900 dark:text-white">
                      {forecast.currentVwc !== null ? `${forecast.currentVwc.toFixed(1)}%` : '—'} /{' '}
                      <span className="text-blue-600 dark:text-blue-400">{forecast.thresholdVwc.toFixed(1)}%</span>
                    </div>
                    <div className="text-[10px] text-gray-500 dark:text-gray-400">
                      FC {forecast.fcVwc}% · PWP {forecast.pwpVwc}%
                    </div>
                  </div>

                  <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200/80 dark:border-gray-800 p-3 space-y-0.5">
                    <div className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                      {forecast.spatialModel === 'local_wetted_zone'
                        ? t('Локальний запас до порогу', 'Local reserve to threshold')
                        : t('Запас води до порогу', 'Reserve to threshold')}
                    </div>
                    <div className="text-sm font-black text-gray-900 dark:text-white">
                      {forecast.waterReserveMm !== null ? `${forecast.waterReserveMm.toFixed(1)} ${t('мм', 'mm')}` : '—'}
                    </div>
                    <div className="text-[10px] text-gray-500 dark:text-gray-400">
                      {forecast.waterReserveM3Ha !== null ? `${forecast.waterReserveM3Ha} ${t('м³/га', 'm³/ha')}` : '—'}
                      {forecast.remainingEtcToday !== null
                        ? ` · ETc ${t('зал.', 'rem.')} ${forecast.remainingEtcToday.toFixed(1)}`
                        : ''}
                    </div>
                  </div>

                  <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200/80 dark:border-gray-800 p-3 space-y-0.5">
                    <div className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                      {t('Агрономічні коефіцієнти', 'Agronomic coefficients')}
                    </div>
                    <div className="text-sm font-black text-gray-900 dark:text-white">
                      Kc {forecast.kc.toFixed(2)} · Zr {forecast.rootDepthCm} {t('см', 'cm')}
                    </div>
                    <div className="text-[10px] text-gray-500 dark:text-gray-400">
                      p: {forecast.baseP !== undefined ? `${forecast.baseP.toFixed(2)}→` : ''}
                      {forecast.adjustedP.toFixed(2)} · {cultivationLabel}
                    </div>
                  </div>

                  <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200/80 dark:border-gray-800 p-3 space-y-0.5">
                    <div className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                      {t('Параметри системи поливу', 'Irrigation system params')}
                    </div>
                    <div className="text-sm font-black text-gray-900 dark:text-white">
                      {irrigationRecommendation
                        ? `η ${Math.round(irrigationRecommendation.efficiency * 100)}% · ${
                            irrigationRecommendation.vwcCoverageBasis === 'local_wetted_zone'
                              ? `fw ${Math.round(irrigationRecommendation.wettedFraction * 100)}%`
                              : t('вся площа', 'full area')
                          }`
                        : '—'}
                    </div>
                    <div className="text-[10px] text-gray-500 dark:text-gray-400">
                      {irrigationRecommendation && irrigationRecommendation.fieldNetMm !== null
                        ? `${t('Чиста:', 'Net:')} ${irrigationRecommendation.fieldNetMm.toFixed(1)} ${t('мм', 'mm')}${
                            irrigationRecommendation.localDeficitMm !== null
                              ? ` · ${t('лок.', 'loc.')} ${irrigationRecommendation.localDeficitMm.toFixed(1)}`
                              : ''
                          }`
                        : spatialModelLabel}
                    </div>
                  </div>
                </div>

                {/* Spatial Model, Source & Confidence Metadata */}
                <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200/80 dark:border-gray-800 px-3.5 py-2.5 text-[11px] text-gray-600 dark:text-gray-300 space-y-1 tabular-nums">
                  <div>
                    <strong className="text-gray-800 dark:text-gray-100">{t('Просторова модель:', 'Spatial model:')}</strong>{' '}
                    {spatialModelLabel}
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>
                      <strong>{t('Джерело:', 'Source:')}</strong> {sourceLabel}
                    </span>
                    <span>
                      <strong>{t('Достовірність:', 'Confidence:')}</strong> {confidenceLabel}
                    </span>
                    <span>
                      <strong>{t('Погода:', 'Weather:')}</strong> {weatherStateLabel}
                      {weatherTimeLabel ? ` (${weatherTimeLabel})` : ''}
                    </span>
                  </div>
                  {irrigationRecommendation?.status === 'no_deficit' &&
                    (irrigationRecommendation.potentialGrossMm ?? 0) > 0 && (
                      <div className="text-gray-500 dark:text-gray-400 pt-0.5">
                        {t('Потенційне поповнення до цілі (полив ще не потрібен):', 'Potential replenishment to target (not needed yet):')}{' '}
                        {t('лок.', 'local')} {(irrigationRecommendation.potentialNetMm ?? 0).toFixed(1)} ·{' '}
                        {t('по полю', 'field')} {(irrigationRecommendation.potentialFieldNetMm ?? 0).toFixed(1)} ·{' '}
                        {t('подача', 'gross')} {(irrigationRecommendation.potentialGrossMm ?? 0).toFixed(2)} {t('мм', 'mm')} (
                        {(irrigationRecommendation.potentialIrrigationM3Ha ?? 0).toFixed(1)} {t('м³/га', 'm³/ha')})
                      </div>
                    )}
                </div>

                {/* Daily Water Balance Table */}
                <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 sm:p-3.5 overflow-x-auto">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <h4 className="text-xs font-black uppercase tracking-wide text-gray-700 dark:text-gray-200">
                      {t('Водний баланс по днях', 'Daily water balance')}
                    </h4>
                    <span className="text-[10px] sm:text-[11px] font-semibold text-gray-500 dark:text-gray-400 font-mono">
                      {forecast.cultivationType === 'greenhouse'
                        ? forecast.usingManualEtc
                          ? t('Ручне ETc · P_eff = 0', 'Manual ETc · P_eff = 0')
                          : forecast.kcIncludesGreenhouseAdjustment
                          ? 'ETc = ET₀ × Kc · P_eff = 0'
                          : `ETc = ET₀ × Kc × Kgh (${forecast.effectiveGreenhouseFactor.toFixed(2)}) · P_eff = 0`
                        : forecast.spatialModel === 'local_wetted_zone'
                        ? `ET_лок = ETc·Ks·(α/fw) · ×${(forecast.localEtMultiplier ?? 1).toFixed(2)}`
                        : 'Wᵢ = Wᵢ₋₁ + P_eff − ETc·Ks − DP'}
                    </span>
                  </div>
                  <p className="sm:hidden text-[10px] font-semibold text-gray-400 dark:text-gray-500 mb-1.5">
                    {t('← Прокрутіть таблицю горизонтально →', '← Scroll table horizontally →')}
                  </p>

                  {forecast.forecastDays.length > 0 ? (
                    <table className="w-full min-w-[480px] text-left border-collapse text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-gray-200 dark:border-gray-800 text-[10px] font-bold uppercase text-gray-400">
                          <th className="py-1.5 pr-2">{t('День', 'Day')}</th>
                          <th className="py-1.5 px-1.5 text-right">{t('ETc, мм', 'ETc, mm')}</th>
                          <th className="py-1.5 px-1.5 text-right">{t('Опади, мм', 'Rain, mm')}</th>
                          <th className="py-1.5 px-1.5 text-right">{t('Поріг', 'Thr.')}</th>
                          <th className="py-1.5 px-1.5 text-right">{t('Залишок', 'Reserve')}</th>
                          <th className="py-1.5 px-1.5 text-right">VWC</th>
                          <th className="py-1.5 pl-1.5 text-right">{t('Полив', 'Irrigate')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-gray-800/80">
                        {forecast.forecastDays.map((day) => {
                          const isTriggerDay = forecast.daysUntilIrrigation === day.dayIndex;
                          const showLocalEtHint =
                            day.etLocal !== undefined &&
                            day.etLocal !== null &&
                            day.etc !== null &&
                            Math.abs(day.etLocal - day.etc) > 0.05;
                          const showKsHint = day.ks !== undefined && day.ks < 0.995;
                          const showDrainageHint = day.drainageMm !== undefined && day.drainageMm > 0.05;
                          return (
                            <tr
                              key={`${day.date}-${day.dayIndex}`}
                              className={
                                isTriggerDay
                                  ? 'bg-amber-50/70 dark:bg-amber-950/25 font-bold'
                                  : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'
                              }
                            >
                              <td className="py-2 pr-2 font-semibold text-gray-800 dark:text-gray-200 whitespace-nowrap">
                                <span>{day.labelUk}</span>
                                {day.isLimited && (
                                  <span
                                    className="ml-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400"
                                    title={t(
                                      'Погодинні дані на залишок доби відсутні',
                                      'Hourly data for rest of today unavailable'
                                    )}
                                  >
                                    ({t('обмеж.', 'lim.')})
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-1.5 text-right text-gray-700 dark:text-gray-300 whitespace-nowrap">
                                <div>{day.etc !== null ? day.etc.toFixed(1) : '—'}</div>
                                {(showLocalEtHint || showKsHint) && (
                                  <div className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 leading-tight">
                                    {showLocalEtHint ? `${t('лок.', 'loc.')} ${day.etLocal!.toFixed(1)}` : ''}
                                    {showLocalEtHint && showKsHint ? ' · ' : ''}
                                    {showKsHint ? `Ks ${day.ks!.toFixed(2)}` : ''}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-1.5 text-right text-sky-700 dark:text-sky-400 whitespace-nowrap">
                                <div>
                                  {day.effectiveRain !== null
                                    ? day.effectiveRain > 0
                                      ? `+${day.effectiveRain.toFixed(1)}`
                                      : '0.0'
                                    : '—'}
                                </div>
                                {showDrainageHint && (
                                  <div className="text-[10px] font-semibold text-sky-500 dark:text-sky-300 leading-tight">
                                    DP -{day.drainageMm!.toFixed(1)}
                                  </div>
                                )}
                              </td>
                              <td
                                className="py-2 px-1.5 text-right text-blue-700 dark:text-blue-400 whitespace-nowrap"
                                title={
                                  day.dayThresholdAwPct !== undefined && day.dayAdjustedP !== undefined
                                    ? `${day.dayThresholdAwPct.toFixed(0)}% AW · p=${day.dayAdjustedP.toFixed(2)}`
                                    : undefined
                                }
                              >
                                {day.dayThresholdVwc !== undefined
                                  ? `${day.dayThresholdVwc.toFixed(1)}%`
                                  : `${forecast.thresholdVwc.toFixed(1)}%`}
                              </td>
                              <td
                                className={`py-2 px-1.5 text-right font-bold ${
                                  day.waterRemainingMm <= 0
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-gray-900 dark:text-gray-100'
                                }`}
                              >
                                {day.waterRemainingMm.toFixed(1)} {t('мм', 'mm')}
                              </td>
                              <td className="py-2 px-1.5 text-right text-gray-700 dark:text-gray-300">
                                {day.projectedVwc.toFixed(1)}%
                              </td>
                              <td className="py-2 pl-1.5 text-right whitespace-nowrap">
                                {day.needsIrrigation ? (
                                  <span className="font-black text-red-600 dark:text-red-400">{t('Так', 'Yes')}</span>
                                ) : (
                                  <span className="text-gray-400 font-medium">{t('Ні', 'No')}</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <div className="py-8 text-center text-xs text-gray-400 font-medium">
                      {t('Дані прогнозу погоди наразі недоступні.', 'Weather forecast data is currently unavailable.')}
                    </div>
                  )}
                </div>

                {/* Threshold Breakdown Strip */}
                <div
                  className={`rounded-xl border px-3.5 py-2.5 space-y-1.5 text-xs tabular-nums ${
                    forecast.thresholdFallbackToStatic
                      ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-900/50'
                      : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wide text-gray-700 dark:text-gray-200">
                      {t('Параметри порогу', 'Threshold parameters')} · {thresholdModeLabel}
                    </span>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400">
                      {t('Прогнозна добова ETc:', 'Projected daily ETc:')}{' '}
                      <strong className="text-gray-900 dark:text-white">
                        {forecast.dailyEtcToday !== null
                          ? `${forecast.dailyEtcToday.toFixed(2)} ${t('мм/д', 'mm/d')}`
                          : '—'}
                      </strong>
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div>
                      <span className="text-gray-500 dark:text-gray-400">{t('Базовий поріг AW:', 'Base AW threshold:')} </span>
                      <strong className="text-gray-900 dark:text-white">
                        {forecast.baseThresholdAwPct !== undefined ? `${forecast.baseThresholdAwPct.toFixed(0)}%` : '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500 dark:text-gray-400">{t('Скоригований AW:', 'Adjusted AW:')} </span>
                      <strong className="text-blue-700 dark:text-blue-400">
                        {forecast.thresholdAwPct !== undefined ? `${forecast.thresholdAwPct.toFixed(0)}%` : '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500 dark:text-gray-400">{t('Базовий p:', 'Base p:')} </span>
                      <strong className="text-gray-900 dark:text-white">
                        {forecast.baseP !== undefined ? forecast.baseP.toFixed(2) : '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500 dark:text-gray-400">{t('Скоригований p:', 'Adjusted p:')} </span>
                      <strong className="text-blue-700 dark:text-blue-400">
                        {forecast.adjustedP.toFixed(2)}
                      </strong>
                    </div>
                  </div>
                  {forecast.thresholdAdjustmentReasonUk && (
                    <p
                      className={`text-[11px] leading-snug ${
                        forecast.thresholdFallbackToStatic
                          ? 'text-amber-800 dark:text-amber-300 font-semibold'
                          : 'text-gray-600 dark:text-gray-400'
                      }`}
                    >
                      {t('Причина:', 'Reason:')} {forecast.thresholdAdjustmentReasonUk}
                    </p>
                  )}
                </div>

                {/* Technical Alerts & Irrigation Warnings */}
                {(forecast.alerts.length > 0 || (irrigationRecommendation && irrigationRecommendation.warnings.length > 0)) && (
                  <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 px-3.5 py-2.5 space-y-1.5">
                    <div className="text-[11px] font-black uppercase tracking-wide text-gray-700 dark:text-gray-200">
                      {t('Агрономічні примітки та попередження', 'Agronomic notes & warnings')}
                    </div>
                    {forecast.alerts.map((alert, idx) => (
                      <p key={`alert-${idx}`} className="text-[11px] font-medium text-gray-600 dark:text-gray-300">
                        • {alert}
                      </p>
                    ))}
                    {irrigationRecommendation?.warnings.map((w, idx) => (
                      <p
                        key={`warn-${idx}`}
                        className="text-[11px] font-medium text-amber-800 dark:text-amber-300 flex items-start gap-1.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {isOrchard && (
            <div className="space-y-2.5">
              <p className="text-[11px] text-gray-500 dark:text-gray-400 px-1">
                {t(
                  'Примітка: датчик відображає вологість у локальній точці кореневої зони (1/3 або 2/3 Zr), а не середню вологість по всьому саду.',
                  'Note: the sensor reflects moisture at a local root-zone point (1/3 or 2/3 Zr), not the spatial average of the entire orchard.'
                )}
              </p>
              <OrchardScientificInfo
                cropId={isOrchardCropId(forecast.orchardCropId) ? forecast.orchardCropId : 'apple'}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default IrrigationForecastPanel;
