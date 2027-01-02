import React, { useEffect, useMemo, useState } from 'react';
import {
  Beaker,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  Info,
  RefreshCw,
  Thermometer,
} from 'lucide-react';
import type {
  DailyAirTempRecord,
  DailyWeatherForecast,
  HourlyWeatherForecast,
  KcCurveMode,
  MoistureEvaluation,
  SensorCalibration,
  StageDeterminationMethod,
  StationAgronomicSettings,
  WeatherForecastState,
} from '../types';
import {
  FAO_2025_CITATION,
  FAO_2025_GDD_PROFILES,
  getFao2025ReferencesForCrop,
} from '../constants/fao2025Reference';
import { getTodayIsoLocal } from '../constants/crops';
import {
  compareCurrentVsExperimentalModel,
  evaluateExperimentalFao2025,
} from '../utils/fao2025Model';
import { computeIrrigationForecast } from '../utils/waterBalance';
import { computeIrrigationRecommendation } from '../utils/irrigationCalculator';
import {
  fetchHistoricalDailyAirTemps,
  type HistoricalAirTempData,
} from '../services/weatherService';
import { useLanguage } from '../contexts/LanguageContext';

interface Fao2025ExperimentalPanelProps {
  calibration: SensorCalibration;
  agroSettings: StationAgronomicSettings;
  onUpdateAgroSettings: (patch: Partial<StationAgronomicSettings>) => void;
  evaluation: MoistureEvaluation | null;
  dailyForecast: DailyWeatherForecast[];
  hourlyForecast: HourlyWeatherForecast[];
  weatherState: WeatherForecastState;
  weatherUpdatedAt: number | null;
  timeZone: string | null;
  utcOffsetSeconds: number | null;
  manualThresholdAwPct: number;
  cachedObservedAirTemps?: DailyAirTempRecord[];
  lat: number | null;
  lon: number | null;
  isDemoMode?: boolean;
}

const Fao2025ExperimentalPanel: React.FC<Fao2025ExperimentalPanelProps> = ({
  calibration,
  agroSettings,
  onUpdateAgroSettings,
  evaluation,
  dailyForecast,
  hourlyForecast,
  weatherState,
  weatherUpdatedAt,
  timeZone,
  utcOffsetSeconds,
  manualThresholdAwPct,
  cachedObservedAirTemps,
  lat,
  lon,
  isDemoMode = false,
}) => {
  const { lang, t } = useLanguage();
  const enabled = Boolean(agroSettings.experimentalFao2025Enabled);
  const [expanded, setExpanded] = useState<boolean>(enabled);
  const [localHist, setLocalHist] = useState<HistoricalAirTempData | null>(null);
  const [loadingHist, setLoadingHist] = useState(false);

  const cultivationType = agroSettings.cultivationType || 'open_field';
  const cropId = agroSettings.cropId || 'tomato';
  const gddStartDate = agroSettings.gddStartDate || agroSettings.plantingDate || '';
  const todayIso = getTodayIsoLocal();

  // Fetch historical daily air temps on-demand inside modal if user expands/enables experimental mode
  useEffect(() => {
    if (!expanded && !enabled) return;
    if (isDemoMode || cultivationType === 'greenhouse' || cultivationType === 'orchard') return;
    if (cachedObservedAirTemps && cachedObservedAirTemps.length > 0) return;
    if (!gddStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(gddStartDate) || gddStartDate > todayIso) return;
    if (lat === null || lon === null || !Number.isFinite(lat) || !Number.isFinite(lon)) return;

    let cancelled = false;
    setLoadingHist(true);
    fetchHistoricalDailyAirTemps(lat, lon, gddStartDate, todayIso)
      .then((res) => {
        if (!cancelled && res) {
          setLocalHist(res);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingHist(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    expanded,
    enabled,
    isDemoMode,
    cultivationType,
    cachedObservedAirTemps,
    gddStartDate,
    todayIso,
    lat,
    lon,
  ]);

  const observedAirTemps = useMemo<DailyAirTempRecord[]>(() => {
    if (cachedObservedAirTemps && cachedObservedAirTemps.length > 0) {
      return cachedObservedAirTemps;
    }
    return localHist?.records ?? [];
  }, [cachedObservedAirTemps, localHist]);

  const forecastAirTemps = useMemo<DailyAirTempRecord[]>(
    () =>
      dailyForecast.map((d) => ({
        date: d.date,
        tempMax: d.tempMax,
        tempMin: d.tempMin,
        source: 'forecast',
      })),
    [dailyForecast]
  );

  const cropRefs = useMemo(() => getFao2025ReferencesForCrop(cropId), [cropId]);
  const gddProfilesForCrop = useMemo(
    () => FAO_2025_GDD_PROFILES.filter((p) => p.linkedCropId === cropId),
    [cropId]
  );

  const previewEval = useMemo(
    () =>
      evaluateExperimentalFao2025({
        calibration: {
          ...calibration,
          agronomicSettings: {
            ...agroSettings,
            experimentalFao2025Enabled: true,
            kcCurveMode: agroSettings.kcCurveMode || 'smooth_fao2025',
            stageDeterminationMethod: agroSettings.stageDeterminationMethod || 'hybrid_gdd',
          },
        },
        observedAirTemps,
        forecastAirTemps,
      }),
    [calibration, agroSettings, observedAirTemps, forecastAirTemps]
  );

  const comparison = useMemo(() => {
    if (!expanded && !enabled) return null;
    return compareCurrentVsExperimentalModel({
      calibration,
      evaluation,
      dailyForecast,
      hourlyForecast,
      observedAirTemps,
      weatherState,
      manualThresholdAwPct,
      lang,
      computeForecast: (calVariant, obsTemps) =>
        computeIrrigationForecast({
          evaluation,
          calibration: calVariant,
          dailyForecast,
          hourlyForecast,
          weatherState,
          weatherUpdatedAt,
          timeZone,
          utcOffsetSeconds,
          manualThresholdAwPct,
          lang,
          observedAirTemps: obsTemps,
        }),
      computeNorm: (calVariant) => {
        const rec = computeIrrigationRecommendation({
          evaluation,
          calibration: calVariant,
          manualThresholdAwPct,
          lang,
        });
        return {
          grossMm: rec.grossMm,
          irrigationM3Ha: rec.irrigationM3Ha,
        };
      },
    });
  }, [
    expanded,
    enabled,
    calibration,
    evaluation,
    dailyForecast,
    hourlyForecast,
    observedAirTemps,
    weatherState,
    weatherUpdatedAt,
    timeZone,
    utcOffsetSeconds,
    manualThresholdAwPct,
    lang,
  ]);

  const method: StageDeterminationMethod =
    agroSettings.stageDeterminationMethod || (agroSettings.autoStage === false ? 'manual' : 'calendar');
  const kcCurveMode: KcCurveMode = agroSettings.kcCurveMode || 'stepped_phase';

  const handleToggleEnabled = (next: boolean) => {
    if (next) {
      setExpanded(true);
      onUpdateAgroSettings({
        experimentalFao2025Enabled: true,
        kcCurveMode: agroSettings.kcCurveMode || 'smooth_fao2025',
        stageDeterminationMethod: agroSettings.stageDeterminationMethod || 'hybrid_gdd',
        gddStartDate: agroSettings.gddStartDate || agroSettings.plantingDate,
      });
    } else {
      onUpdateAgroSettings({
        experimentalFao2025Enabled: false,
      });
    }
  };

  return (
    <div className="rounded-2xl border border-indigo-200/90 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/15 overflow-hidden">
      {/* Header / Toggle Strip */}
      <div className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-xl bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0 mt-0.5">
            <Beaker className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-black text-gray-900 dark:text-white">
                {t('Експериментальна модель FAO-56 Rev.1 (2025) + GDD', 'Experimental FAO-56 Rev.1 (2025) + GDD')}
              </span>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                  enabled
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-300'
                }`}
              >
                {enabled ? t('Активно', 'Active') : t('Вимкнено (за замовч.)', 'Off (default)')}
              </span>
            </div>
            <p className="text-[11px] text-gray-600 dark:text-gray-400 leading-snug mt-0.5">
              {t(
                'Плавна крива Kc, теплові суми GDD (рівняння 6.23) та порівняння з чинною моделлю без зміни датчиків.',
                'Smooth Kc curve, thermal GDD (Eq. 6.23), and side-by-side comparison with the current model.'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => handleToggleEnabled(e.target.checked)}
              className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="text-[11px] font-bold text-gray-700 dark:text-gray-200">
              {t('Увімкнути', 'Enable')}
            </span>
          </label>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-colors"
          >
            {expanded ? t('Згорнути', 'Hide') : t('Порівняти', 'Compare')}
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="px-3.5 pb-4 pt-2 border-t border-indigo-200/70 dark:border-indigo-900/50 space-y-3.5">
          {/* Principle notice */}
          <div className="flex items-start gap-2 p-2.5 rounded-xl bg-white/80 dark:bg-gray-900/70 border border-indigo-100 dark:border-indigo-900/40 text-[11px] text-gray-600 dark:text-gray-300 leading-relaxed">
            <Info className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
            <span>
              {t(
                'Джерело: ',
                'Reference: '
              )}
              <strong className="text-gray-800 dark:text-gray-100">
                {lang === 'en' ? FAO_2025_CITATION.shortEn : FAO_2025_CITATION.shortUk}
              </strong>{' '}
              ({FAO_2025_CITATION.doi}).{' '}
              {t(
                'Основним джерелом рішення про полив залишаються фактичні вимірювання датчика вологості; GDD слугує допоміжним індикатором розвитку і не змінює 5-етапний поріг p без підтвердження.',
                'Live soil moisture readings remain the primary irrigation decision basis; GDD is an auxiliary development indicator and never alters the 5-stage p threshold automatically.'
              )}
            </span>
          </div>

          {/* Controls Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Stage Determination Method */}
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-gray-700 dark:text-gray-200">
                {t('Метод визначення фази розвитку', 'Growth stage determination method')}
              </label>
              <select
                value={method}
                onChange={(e) => {
                  const next = e.target.value as StageDeterminationMethod;
                  onUpdateAgroSettings({
                    stageDeterminationMethod: next,
                    autoStage: next !== 'manual',
                  });
                }}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white"
              >
                <option value="calendar">
                  {t('Календарний (дні від посадки)', 'Calendar (days since planting)')}
                </option>
                <option value="hybrid_gdd">
                  {t('Гібридний (Календар + GDD повітря)', 'Hybrid (Calendar + air GDD)')}
                </option>
                <option value="manual">{t('Ручний вибір фази', 'Manual stage selection')}</option>
              </select>
            </div>

            {/* Kc Curve Mode */}
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-gray-700 dark:text-gray-200">
                {t('Режим кривої Kc', 'Kc curve mode')}
              </label>
              <select
                value={kcCurveMode}
                onChange={(e) =>
                  onUpdateAgroSettings({ kcCurveMode: e.target.value as KcCurveMode })
                }
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white"
              >
                <option value="stepped_phase">
                  {t('Ступінчастий по фазах (чинний)', 'Stepped per stage (current)')}
                </option>
                <option value="smooth_fao2025">
                  {t('Плавна крива FAO-56 (2025)', 'Smooth FAO-56 (2025) curve')}
                </option>
              </select>
            </div>

            {/* GDD Start Date */}
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-gray-700 dark:text-gray-200">
                {t('Дата старту накопичення GDD', 'GDD accumulation start date')}
              </label>
              <input
                type="date"
                value={gddStartDate}
                onChange={(e) =>
                  onUpdateAgroSettings({
                    gddStartDate: e.target.value || undefined,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white"
              />
            </div>

            {/* FAO-2025 Crop Reference Profile */}
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-gray-700 dark:text-gray-200">
                {t('Профіль FAO-56 Rev.1 (2025)', 'FAO-56 Rev.1 (2025) crop profile')}
              </label>
              <select
                value={agroSettings.fao2025ProfileId || ''}
                onChange={(e) =>
                  onUpdateAgroSettings({
                    fao2025ProfileId: e.target.value || undefined,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white"
              >
                <option value="">
                  {t('Автовибір за культурою', 'Auto-select by crop')}
                </option>
                {cropRefs.map((ref) => (
                  <option key={ref.id} value={ref.id}>
                    {lang === 'en' ? ref.nameEn : ref.nameUk} (Kc {ref.kcIni}/{ref.kcMid}/{ref.kcEnd})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Greenhouse indoor air temp note & optional input */}
          {cultivationType === 'greenhouse' && (
            <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/50 p-3 space-y-2">
              <div className="flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                <Thermometer className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {t(
                    'Для теплиць зовнішня температура повітря Open-Meteo не підставляється у GDD. Залиште поле порожнім для календарного режиму або вкажіть середньодобову температуру повітря всередині теплиці.',
                    'Outdoor Open-Meteo air temperature is never substituted for greenhouse GDD. Leave blank for calendar mode or enter average indoor air temperature.'
                  )}
                </span>
              </div>
              <div className="max-w-xs">
                <label className="block text-[11px] font-bold text-amber-900 dark:text-amber-200 mb-1">
                  {t('Середня темп. повітря в теплиці (°C, опц.)', 'Mean indoor air temp (°C, optional)')}
                </label>
                <input
                  type="number"
                  min={-5}
                  max={50}
                  step={0.5}
                  value={agroSettings.manualGreenhouseAirTempC ?? ''}
                  placeholder={t('Напр. 22.5', 'e.g. 22.5')}
                  onChange={(e) =>
                    onUpdateAgroSettings({
                      manualGreenhouseAirTempC:
                        e.target.value === '' ? undefined : Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-gray-900 text-xs font-bold text-gray-900 dark:text-white"
                />
              </div>
            </div>
          )}

          {/* GDD Telemetry & Calendar vs Thermal Progress */}
          <div className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-gray-900 dark:text-white">
                <Flame className="w-3.5 h-3.5 text-orange-500" />
                {t('Статус GDD та прогрес розвитку', 'GDD status & development progress')}
                {loadingHist && (
                  <RefreshCw className="w-3 h-3 animate-spin text-indigo-500 ml-1" />
                )}
              </div>
              {previewEval.gddProfile ? (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                    previewEval.gddProfile.source === 'table_6_11_field'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                  }`}
                >
                  {previewEval.gddProfile.source === 'table_6_11_field'
                    ? t('Табл. 6.11 · Польові дані', 'Table 6.11 · Field measured')
                    : t('Табл. 6.12 · Кліматична оцінка', 'Table 6.12 · Climate estimated')}
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400">
                  {t('Немає GDD-таблиці — календарний режим', 'No GDD table — calendar only')}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] tabular-nums">
              <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-800/60">
                <div className="text-gray-500 dark:text-gray-400">{t('Факт. GDD', 'Observed GDD')}</div>
                <div className="font-black text-gray-900 dark:text-white text-sm">
                  {previewEval.gddProfile && previewEval.cumulativeThresholds
                    ? `${Math.round(previewEval.gdd.observedGdd)} / ${previewEval.cumulativeThresholds.totalSeason}`
                    : '—'}
                </div>
                {previewEval.gddProfile && (
                  <div className="text-[10px] text-gray-500 dark:text-gray-400">
                    Tbase {previewEval.gddProfile.tBaseC}° / Tupper {previewEval.gddProfile.tUpperC}°
                  </div>
                )}
              </div>

              <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-800/60">
                <div className="text-gray-500 dark:text-gray-400">{t('Календар', 'Calendar')}</div>
                <div className="font-black text-gray-900 dark:text-white text-sm">
                  {previewEval.calendarProgressPct !== null ? `${previewEval.calendarProgressPct}%` : '—'}
                </div>
                <div className="text-[10px] text-gray-500 dark:text-gray-400">
                  {t('за днями вегетації', 'by vegetation days')}
                </div>
              </div>

              <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-800/60">
                <div className="text-gray-500 dark:text-gray-400">{t('Тепловий GDD', 'Thermal GDD')}</div>
                <div className="font-black text-indigo-700 dark:text-indigo-300 text-sm">
                  {previewEval.gddProgressPct !== null ? `${previewEval.gddProgressPct}%` : '—'}
                </div>
                <div className="text-[10px] text-gray-500 dark:text-gray-400">
                  {lang === 'en' ? previewEval.gdd.sourceLabelEn : previewEval.gdd.sourceLabelUk}
                </div>
              </div>

              <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-800/60">
                <div className="text-gray-500 dark:text-gray-400 flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {t('Наст. фаза', 'Next stage')}
                </div>
                <div className="font-black text-gray-900 dark:text-white text-xs mt-0.5">
                  {previewEval.nextStageDate || '—'}
                </div>
                <div className="text-[10px] text-gray-500 dark:text-gray-400 truncate">
                  {(lang === 'en' ? previewEval.nextStageNameEn : previewEval.nextStageNameUk) || '—'}
                </div>
              </div>
            </div>

            {previewEval.fallbackToCalendar && (previewEval.fallbackReasonUk || previewEval.fallbackReasonEn) && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-snug">
                {lang === 'en' ? previewEval.fallbackReasonEn : previewEval.fallbackReasonUk}
              </p>
            )}

            {/* Confirm actual phenological stage button */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-100 dark:border-gray-800">
              <div className="text-[11px] text-gray-600 dark:text-gray-400">
                {agroSettings.manualStageConfirmed ? (
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t('Фактичну фазу підтверджено', 'Actual stage confirmed')}
                    {agroSettings.manualStageConfirmedDate
                      ? ` (${agroSettings.manualStageConfirmedDate})`
                      : ''}
                  </span>
                ) : (
                  t(
                    'Агроном може вручну підтвердити фактичну фазу в полі.',
                    'Agronomist can manually confirm the actual field growth stage.'
                  )
                )}
              </div>
              <div className="flex items-center gap-2">
                {agroSettings.manualStageConfirmed ? (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAgroSettings({
                        manualStageConfirmed: false,
                        manualStageConfirmedDate: undefined,
                      })
                    }
                    className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-[11px] font-bold text-gray-700 dark:text-gray-200 transition-colors"
                  >
                    {t('Скинути підтвердження', 'Clear confirmation')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAgroSettings({
                        manualStageConfirmed: true,
                        manualStageConfirmedDate: todayIso,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-[11px] font-bold text-white transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t('Підтвердити фактичну фазу', 'Confirm actual stage')}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Side-by-Side Comparison Table: Current vs Experimental FAO-56 Rev.1 (2025) */}
          {comparison && (
            <div className="rounded-xl bg-white dark:bg-gray-900 border border-indigo-200/80 dark:border-indigo-900/50 overflow-hidden">
              <div className="px-3 py-2 bg-indigo-50/70 dark:bg-indigo-950/40 border-b border-indigo-100 dark:border-indigo-900/50 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-black text-indigo-900 dark:text-indigo-200">
                  {t(
                    'Порівняння: Чинна модель vs FAO-56 Rev.1 (2025)',
                    'Comparison: Current model vs FAO-56 Rev.1 (2025)'
                  )}
                </span>
                {gddProfilesForCrop.length > 0 && (
                  <span className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                    {comparison.experimental.kcModeLabel}
                  </span>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-[11px] tabular-nums">
                  <thead>
                    <tr className="border-b border-gray-100 dark:border-gray-800 text-gray-500 dark:text-gray-400">
                      <th className="text-left py-1.5 px-3 font-bold">{t('Показник', 'Metric')}</th>
                      <th className="text-right py-1.5 px-2.5 font-bold">{t('Чинна', 'Current')}</th>
                      <th className="text-right py-1.5 px-2.5 font-bold text-indigo-700 dark:text-indigo-300">
                        FAO-56 (2025)
                      </th>
                      <th className="text-right py-1.5 px-3 font-bold">Δ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800/80">
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-gray-700 dark:text-gray-300">
                        {t('Коефіцієнт Kc', 'Crop coefficient Kc')}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-gray-900 dark:text-white">
                        {comparison.current.kc.toFixed(2)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-indigo-700 dark:text-indigo-300">
                        {comparison.experimental.kc.toFixed(2)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-bold text-gray-600 dark:text-gray-300">
                        {comparison.deltas.kcDelta >= 0 ? '+' : ''}
                        {comparison.deltas.kcDelta.toFixed(2)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-gray-700 dark:text-gray-300">
                        {t('p базовий / дин.', 'p base / dyn.')}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-gray-900 dark:text-white">
                        {comparison.current.pBase.toFixed(2)} / {comparison.current.pDynamic.toFixed(2)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-indigo-700 dark:text-indigo-300">
                        {comparison.experimental.pBase.toFixed(2)} / {comparison.experimental.pDynamic.toFixed(2)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-bold text-gray-600 dark:text-gray-300">
                        {comparison.deltas.pDynamicDelta >= 0 ? '+' : ''}
                        {comparison.deltas.pDynamicDelta.toFixed(3)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-gray-700 dark:text-gray-300">
                        {t('Поріг (AW% / VWC%)', 'Threshold (AW% / VWC%)')}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-gray-900 dark:text-white">
                        {comparison.current.thresholdAwPct.toFixed(0)}% / {comparison.current.thresholdVwc.toFixed(1)}%
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-indigo-700 dark:text-indigo-300">
                        {comparison.experimental.thresholdAwPct.toFixed(0)}% / {comparison.experimental.thresholdVwc.toFixed(1)}%
                      </td>
                      <td className="py-1.5 px-3 text-right font-bold text-gray-600 dark:text-gray-300">
                        {comparison.deltas.thresholdAwDelta >= 0 ? '+' : ''}
                        {comparison.deltas.thresholdAwDelta.toFixed(1)}%
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-gray-700 dark:text-gray-300">
                        {t('Прогнозна ETc (мм/д)', 'Daily ETc (mm/d)')}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-gray-900 dark:text-white">
                        {comparison.current.dailyEtcMm !== null ? comparison.current.dailyEtcMm.toFixed(2) : '—'}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-indigo-700 dark:text-indigo-300">
                        {comparison.experimental.dailyEtcMm !== null ? comparison.experimental.dailyEtcMm.toFixed(2) : '—'}
                      </td>
                      <td className="py-1.5 px-3 text-right font-bold text-gray-600 dark:text-gray-300">
                        {comparison.deltas.dailyEtcDeltaMm !== null
                          ? `${comparison.deltas.dailyEtcDeltaMm >= 0 ? '+' : ''}${comparison.deltas.dailyEtcDeltaMm.toFixed(2)}`
                          : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-gray-700 dark:text-gray-300">
                        {t('Наступний полив', 'Next irrigation')}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-gray-900 dark:text-white">
                        {comparison.current.nextIrrigationDate || '—'}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-indigo-700 dark:text-indigo-300">
                        {comparison.experimental.nextIrrigationDate || '—'}
                      </td>
                      <td className="py-1.5 px-3 text-right font-bold text-gray-600 dark:text-gray-300">
                        {comparison.deltas.daysUntilIrrigationDelta !== null
                          ? `${comparison.deltas.daysUntilIrrigationDelta >= 0 ? '+' : ''}${comparison.deltas.daysUntilIrrigationDelta}${t('д', 'd')}`
                          : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1.5 px-3 font-semibold text-gray-700 dark:text-gray-300">
                        {t('Норма поливу (м³/га)', 'Irrigation norm (m³/ha)')}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-gray-900 dark:text-white">
                        {comparison.current.irrigationM3Ha !== null
                          ? comparison.current.irrigationM3Ha.toFixed(1)
                          : '—'}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-indigo-700 dark:text-indigo-300">
                        {comparison.experimental.irrigationM3Ha !== null
                          ? comparison.experimental.irrigationM3Ha.toFixed(1)
                          : '—'}
                      </td>
                      <td className="py-1.5 px-3 text-right font-bold text-gray-600 dark:text-gray-300">
                        {comparison.deltas.irrigationM3HaDelta !== null
                          ? `${comparison.deltas.irrigationM3HaDelta >= 0 ? '+' : ''}${comparison.deltas.irrigationM3HaDelta.toFixed(1)}`
                          : '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="px-3 py-2 bg-gray-50 dark:bg-gray-800/50 border-t border-gray-100 dark:border-gray-800 text-[11px] text-gray-600 dark:text-gray-300">
                {lang === 'en' ? comparison.summaryEn : comparison.summaryUk}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Fao2025ExperimentalPanel;
