import React, { useMemo } from 'react';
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
  Droplets,
  CloudRain,
  AlertTriangle,
  Settings,
  CheckCircle2,
  ThermometerSun,
  Sprout,
} from 'lucide-react';
import type { IrrigationForecastResult, ForecastStatus, WaterBalanceDay } from '../types';
import { useLanguage } from '../contexts/LanguageContext';

interface IrrigationForecastPanelProps {
  sensorName: string;
  sensorTitle: string;
  forecast: IrrigationForecastResult;
  availableSensors?: { id: string; title: string }[];
  onSelectSensor?: (sensorId: string) => void;
  onOpenConfig?: () => void;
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
    <div className="bg-white/95 dark:bg-gray-900/95 backdrop-blur-md p-3 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl min-w-[205px] text-xs tabular-nums">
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
        {day.dayIndex > 0 && (
          <>
            {day.effectiveEt0 !== undefined && Math.abs(day.effectiveEt0 - day.et0) > 0.005 && (
              <div className="flex items-center justify-between gap-3 pt-1 border-t border-gray-100 dark:border-gray-800">
                <span className="text-gray-500 dark:text-gray-400">{t('ET₀ тепл. / зовн.:', 'ET₀ indoor / ext.:')}</span>
                <span className="font-semibold text-gray-700 dark:text-gray-300">
                  {day.effectiveEt0.toFixed(2)} / {day.et0.toFixed(2)} {t('мм', 'mm')}
                </span>
              </div>
            )}
            <div
              className={`flex items-center justify-between gap-3 ${
                day.effectiveEt0 === undefined || Math.abs(day.effectiveEt0 - day.et0) <= 0.005
                  ? 'pt-1 border-t border-gray-100 dark:border-gray-800'
                  : ''
              }`}
            >
              <span className="text-gray-500 dark:text-gray-400">{t('Витрата ETc:', 'ETc loss:')}</span>
              <span className="font-bold text-orange-600 dark:text-orange-400">
                -{day.etc.toFixed(2)} {t('мм', 'mm')}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-gray-500 dark:text-gray-400">{t('Ефект. опади:', 'Effective rain:')}</span>
              <span className="font-bold text-sky-600 dark:text-sky-400">
                +{day.effectiveRain.toFixed(1)} {t('мм', 'mm')}
                {day.precipitationRaw > 0 ? ` (${day.precipitationProb}%)` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-gray-500 dark:text-gray-400">
                {day.greenhouseTempC !== undefined && day.greenhouseTempC !== null
                  ? t('Темп. (датчик):', 'Temp (sensor):')
                  : t('Температура:', 'Temperature:')}
              </span>
              <span className="font-semibold text-gray-700 dark:text-gray-300">
                {day.greenhouseTempC !== undefined && day.greenhouseTempC !== null
                  ? `${day.greenhouseTempC.toFixed(1)}°C (${t('зовн.', 'ext.')} ${day.tempMin}°/${day.tempMax}°)`
                  : `${day.tempMin}° / ${day.tempMax}°C`}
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
  availableSensors,
  onSelectSensor,
  onOpenConfig,
}) => {
  const { locale, t } = useLanguage();
  const statusStyle = getStatusAppearance(forecast.status);

  const yAxisBounds = useMemo(() => {
    const values = [
      forecast.pwpVwc,
      forecast.thresholdVwc,
      forecast.fcVwc,
      ...(forecast.days.map((d) => d.projectedVwc) || []),
    ].filter((v) => typeof v === 'number' && !isNaN(v));

    const minV = values.length ? Math.min(...values) : 10;
    const maxV = values.length ? Math.max(...values) : 40;

    const minAxis = Math.max(0, Math.floor((minV - 3) / 5) * 5);
    const maxAxis = Math.ceil((maxV + 4) / 5) * 5;
    return { minAxis, maxAxis };
  }, [forecast]);

  const isUnavailable = forecast.status === 'not_calibrated' || forecast.status === 'sensor_error';
  const cultivationLabel =
    forecast.cultivationType === 'greenhouse'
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

  return (
    <div className="w-full h-full overflow-y-auto px-1 sm:px-2 pt-1 pb-4 space-y-4">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-gray-200 dark:border-gray-800">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-black text-gray-900 dark:text-white tracking-tight">
              {t('Прогноз поливу', 'Irrigation Forecast')} · {sensorTitle}
            </h2>
            <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${statusStyle.text}`}>
              <span className={`w-2 h-2 rounded-full ${statusStyle.dot}`} />
              {forecast.statusLabelUk}
            </span>
          </div>

          <p className="text-xs text-gray-500 dark:text-gray-400 font-medium leading-relaxed tabular-nums">
            {forecast.cropName} · {stageWithDayLabel} · {forecast.soilName} · {cultivationLabel} · Zr{' '}
            {forecast.rootDepthCm} {t('см', 'cm')} · Kc {forecast.kc.toFixed(2)} · {t('p_скор', 'p_adj')}{' '}
            {forecast.adjustedP.toFixed(2)}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {availableSensors && availableSensors.length > 1 && onSelectSensor && (
            <select
              value={sensorName}
              onChange={(e) => onSelectSensor(e.target.value)}
              className="text-xs font-bold bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-100 rounded-xl px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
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
              onClick={onOpenConfig}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-bold transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
              {t('Агропараметри', 'Agro parameters')}
            </button>
          )}
        </div>
      </div>

      {/* Empty / Setup Required / Sensor Error State */}
      {isUnavailable ? (
        <div className={`rounded-2xl border p-5 sm:p-6 space-y-4 ${statusStyle.surface}`}>
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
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

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-gray-200/70 dark:border-gray-700/70 tabular-nums">
            <div>
              <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                {t('Передполивний поріг', 'Pre-irrigation threshold')}
              </div>
              <div className="text-sm font-black text-gray-900 dark:text-white">
                {forecast.thresholdVwc.toFixed(1)}% VWC
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                {t('FC / PWP ґрунту', 'Soil FC / PWP')}
              </div>
              <div className="text-sm font-black text-gray-900 dark:text-white">
                {forecast.fcVwc}% / {forecast.pwpVwc}%
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                {t('Прогноз ETc сьогодні', "Today's ETc forecast")}
              </div>
              <div className="text-sm font-black text-gray-900 dark:text-white">
                {forecast.dailyEtcToday !== null ? `${forecast.dailyEtcToday.toFixed(1)} ${t('мм', 'mm')}` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                {t('Коренева зона Zr', 'Root zone depth Zr')}
              </div>
              <div className="text-sm font-black text-gray-900 dark:text-white">
                {forecast.rootDepthCm} {t('см', 'cm')}
              </div>
            </div>
          </div>

          {onOpenConfig && (
            <div>
              <button
                onClick={onOpenConfig}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black transition-colors"
              >
                <Settings className="w-3.5 h-3.5" />
                {t('Налаштувати станцію', 'Configure station')}
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* 4-Column KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
            <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-800/40 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                <CalendarClock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>{t('Наступний полив', 'Next irrigation')}</span>
              </div>
              <div className={`text-lg sm:text-xl font-black tracking-tight ${statusStyle.text}`}>
                {forecast.nextIrrigationLabelUk}
              </div>
              <div className="text-[11px] text-gray-500 dark:text-gray-400 font-medium">
                {forecast.nextIrrigationDate
                  ? `${t('Орієнтовно', 'Approx.')} ${formatIsoToShort(forecast.nextIrrigationDate, locale)}`
                  : t('Без поливу найближчі 7 днів', 'No irrigation needed for 7 days')}
              </div>
            </div>

            <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-800/40 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                <Droplets className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{t('Запас води до порогу', 'Water reserve to threshold')}</span>
              </div>
              <div className="text-lg sm:text-xl font-black tracking-tight text-gray-900 dark:text-white">
                {forecast.waterReserveMm !== null ? `${forecast.waterReserveMm.toFixed(1)} ${t('мм', 'mm')}` : '—'}
              </div>
              <div className="text-[11px] text-gray-500 dark:text-gray-400 font-medium">
                {forecast.waterReserveM3Ha !== null ? `${forecast.waterReserveM3Ha} ${t('м³/га', 'm³/ha')}` : '—'}
                {forecast.dailyEtcToday !== null
                  ? ` · ETc ${forecast.dailyEtcToday.toFixed(1)} ${t('мм/д', 'mm/d')}`
                  : ''}
              </div>
            </div>

            <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-800/40 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                <Sprout className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>{t('Поточна вологість', 'Current moisture')}</span>
              </div>
              <div className="text-lg sm:text-xl font-black tracking-tight text-gray-900 dark:text-white">
                {forecast.currentVwc !== null ? `${forecast.currentVwc.toFixed(1)}% VWC` : '—'}
              </div>
              <div className="text-[11px] text-gray-500 dark:text-gray-400 font-medium">
                FC {forecast.fcVwc}% · PWP {forecast.pwpVwc}%
              </div>
            </div>

            <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-800/40 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                <ThermometerSun className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>{t('Передполивний поріг', 'Pre-irrigation threshold')}</span>
              </div>
              <div className="text-lg sm:text-xl font-black tracking-tight text-blue-600 dark:text-blue-400">
                {forecast.thresholdVwc.toFixed(1)}% VWC
              </div>
              <div className="text-[11px] text-gray-500 dark:text-gray-400 font-medium">
                {t('p_скор', 'p_adj')} {forecast.adjustedP.toFixed(2)} · {(100 - forecast.adjustedP * 100).toFixed(0)}% AW
              </div>
            </div>
          </div>

          {/* Recommendation + Alerts */}
          <div className={`rounded-2xl border p-3.5 sm:p-4 space-y-2 ${statusStyle.surface}`}>
            <div className="flex items-start gap-2.5">
              {forecast.status === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : forecast.status === 'rain_expected' ? (
                <CloudRain className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-black uppercase tracking-wide text-gray-900 dark:text-white">
                  {t('Рекомендація', 'Recommendation')}
                </div>
                <p className="text-xs sm:text-sm text-gray-700 dark:text-gray-200 leading-relaxed">
                  {forecast.recommendationUk}
                </p>
              </div>
            </div>

            {forecast.alerts.length > 0 && (
              <div className="pt-2 border-t border-gray-200/70 dark:border-gray-700/60 space-y-1">
                {forecast.alerts.map((alert, idx) => (
                  <p key={idx} className="text-[11px] font-medium text-gray-600 dark:text-gray-300">
                    • {alert}
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* Chart + 7-Day Water Balance Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Projected Soil Moisture Chart */}
            <div className="lg:col-span-6 rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3.5 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h3 className="text-xs font-black uppercase tracking-wide text-gray-700 dark:text-gray-200">
                  {t('Прогноз вологості ґрунту без поливу', 'Soil moisture forecast without irrigation')}
                </h3>
                <span className="text-[11px] font-semibold text-gray-400 tabular-nums">
                  % VWC · {t('7 днів', '7 days')}
                </span>
              </div>

              <div className="h-[220px] sm:h-[250px] w-full">
                {forecast.days.length > 1 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={forecast.days} margin={{ top: 10, right: 14, left: 2, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.1} />
                      <XAxis
                        dataKey="labelUk"
                        tick={{ fill: '#64748b', fontSize: 10, fontWeight: 700 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v: string) => v.replace(/\s*\(.+\)/, '')}
                      />
                      <YAxis
                        width={42}
                        domain={[yAxisBounds.minAxis, yAxisBounds.maxAxis]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fill: '#64748b', fontSize: 10, fontWeight: 700 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<ForecastTooltip />} />

                      {/* Irrigation-needed zone */}
                      <ReferenceArea
                        y1={yAxisBounds.minAxis}
                        y2={forecast.thresholdVwc}
                        fill="#fde68a"
                        fillOpacity={0.22}
                      />
                      {/* Optimal FAO-56 zone */}
                      <ReferenceArea
                        y1={forecast.thresholdVwc}
                        y2={forecast.fcVwc}
                        fill="#bbf7d0"
                        fillOpacity={0.26}
                      />
                      {/* Excess moisture above FC */}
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
                  <div className="h-full flex items-center justify-center text-xs text-gray-400 font-medium">
                    {t(
                      'Очікуємо завантаження 7-денного прогнозу погоди Open-Meteo…',
                      'Waiting for Open-Meteo 7-day weather forecast…'
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* 7-Day Water Balance Table */}
            <div className="lg:col-span-6 rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3.5 overflow-x-auto">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h3 className="text-xs font-black uppercase tracking-wide text-gray-700 dark:text-gray-200">
                  {t('Водний баланс по днях', 'Daily water balance')}
                </h3>
                <span className="text-[11px] font-semibold text-gray-400">
                  {forecast.cultivationType === 'greenhouse'
                    ? `ETc(${t('T_датч', 'T_sens')}${
                        forecast.sensorTempC !== undefined && forecast.sensorTempC !== null
                          ? ` ${forecast.sensorTempC.toFixed(1)}°C`
                          : ''
                      }, R_s, ${t('K_тепл', 'K_gh')} ${forecast.greenhouseFactor.toFixed(2)}) · P_eff = 0`
                    : 'Wᵢ = Wᵢ₋₁ − ETc + P_eff'}
                </span>
              </div>

              {forecast.days.length > 1 ? (
                <table className="w-full text-left border-collapse text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-800 text-[10px] font-bold uppercase text-gray-400">
                      <th className="py-1.5 pr-2">{t('День', 'Day')}</th>
                      <th className="py-1.5 px-1.5 text-right">{t('ETc, мм', 'ETc, mm')}</th>
                      <th className="py-1.5 px-1.5 text-right">{t('Опади, мм', 'Rain, mm')}</th>
                      <th className="py-1.5 px-1.5 text-right">{t('Залишок', 'Reserve')}</th>
                      <th className="py-1.5 px-1.5 text-right">VWC</th>
                      <th className="py-1.5 pl-1.5 text-right">{t('Полив', 'Irrigate')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800/80">
                    {forecast.days.slice(1).map((day) => {
                      const isTriggerDay = forecast.daysUntilIrrigation === day.dayIndex;
                      return (
                        <tr
                          key={day.dayIndex}
                          className={
                            isTriggerDay
                              ? 'bg-amber-50/70 dark:bg-amber-950/25 font-bold'
                              : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'
                          }
                        >
                          <td className="py-2 pr-2 font-semibold text-gray-800 dark:text-gray-200 whitespace-nowrap">
                            {day.labelUk}
                          </td>
                          <td className="py-2 px-1.5 text-right text-gray-700 dark:text-gray-300">
                            {day.etc.toFixed(1)}
                          </td>
                          <td className="py-2 px-1.5 text-right text-sky-700 dark:text-sky-400">
                            {day.effectiveRain > 0 ? `+${day.effectiveRain.toFixed(1)}` : '0.0'}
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
                <div className="py-12 text-center text-xs text-gray-400 font-medium">
                  {t('Дані прогнозу погоди ще завантажуються.', 'Weather forecast data is still loading.')}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default IrrigationForecastPanel;
