import React, { useEffect, useState } from 'react';
import { CheckCircle2, Droplets, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type {
  IrrigationForecastResult,
  IrrigationRecommendationResult,
  SensorCalibration,
} from '../types';
import type { DemoSimulatedIrrigationEvent } from '../services/demoFarmService';
import { useLanguage } from '../contexts/LanguageContext';

interface DemoIrrigationSimulatorProps {
  sensorKey: string;
  sensorTitle: string;
  calibration?: SensorCalibration;
  forecast: IrrigationForecastResult;
  recommendation?: IrrigationRecommendationResult | null;
  lastEventForSensor?: DemoSimulatedIrrigationEvent | null;
  hasAnyDemoChanges: boolean;
  onSimulateIrrigation: (sensorKey: string, appliedM3Ha: number) => void;
  onResetDemo: () => void;
}

const formatNum = (val: number, lang: 'ua' | 'en', digits = 1): string => {
  const fixed = val.toFixed(digits);
  return lang === 'ua' ? fixed.replace('.', ',') : fixed;
};

const DemoIrrigationSimulator: React.FC<DemoIrrigationSimulatorProps> = ({
  sensorKey,
  sensorTitle,
  calibration,
  forecast,
  recommendation,
  lastEventForSensor,
  hasAnyDemoChanges,
  onSimulateIrrigation,
  onResetDemo,
}) => {
  const { lang, t } = useLanguage();

  const recommendedM3Ha =
    recommendation &&
    recommendation.irrigationM3Ha !== null &&
    recommendation.irrigationM3Ha > 0
      ? Math.round(recommendation.irrigationM3Ha)
      : recommendation?.potentialIrrigationM3Ha && recommendation.potentialIrrigationM3Ha > 0
      ? Math.round(recommendation.potentialIrrigationM3Ha)
      : 110;

  const [inputM3Ha, setInputM3Ha] = useState<string>(String(recommendedM3Ha));

  // Sync default input when switching between fields
  useEffect(() => {
    setInputM3Ha(String(recommendedM3Ha));
  }, [sensorKey, recommendedM3Ha]);

  const parsedM3Ha = Number(String(inputM3Ha).replace(',', '.'));
  const isValidVolume = Number.isFinite(parsedM3Ha) && parsedM3Ha >= 10 && parsedM3Ha <= 1200;

  const areaHa =
    typeof calibration?.irrigationSystem?.areaHa === 'number' &&
    calibration.irrigationSystem.areaHa > 0
      ? calibration.irrigationSystem.areaHa
      : null;

  const totalVolumePreview =
    isValidVolume && areaHa !== null ? Math.round(parsedM3Ha * areaHa) : null;
  const grossMmPreview = isValidVolume ? parsedM3Ha / 10 : null;

  const presets = [
    ...(recommendation &&
    recommendation.irrigationM3Ha !== null &&
    recommendation.irrigationM3Ha > 0
      ? [
          {
            label: `${t('Рекоменд.', 'Rec.')} ${Math.round(recommendation.irrigationM3Ha)}`,
            value: Math.round(recommendation.irrigationM3Ha),
          },
        ]
      : []),
    { label: '80', value: 80 },
    { label: '120', value: 120 },
    { label: '180', value: 180 },
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidVolume) return;
    onSimulateIrrigation(sensorKey, parsedM3Ha);
  };

  return (
    <section
      aria-label={t('Інтерактивна симуляція поливу', 'Interactive irrigation simulation')}
      className="rounded-2xl bg-sky-50/75 dark:bg-sky-950/25 border border-sky-200/90 dark:border-sky-800/60 p-3.5 sm:p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <h3 className="text-xs sm:text-sm font-black text-gray-900 dark:text-white tracking-tight">
              {t('Симуляція поливу (демо)', 'Irrigation simulation (demo)')}
            </h3>
          </div>
          <p className="text-[11px] font-medium text-gray-600 dark:text-gray-300 mt-0.5 leading-relaxed">
            {t(
              `Задайте модельний обсяг води для «${sensorTitle}», щоб побачити, як зміниться вологість ґрунту та дата наступного поливу.`,
              `Enter a modeled water volume for "${sensorTitle}" to see how soil moisture and the next irrigation date recalculate.`
            )}
          </p>
        </div>

        {hasAnyDemoChanges && (
          <button
            type="button"
            onClick={onResetDemo}
            className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 text-[11px] font-bold transition-all active:scale-95 shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t('Відновити демонстрацію', 'Reset demo')}
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row sm:items-end gap-2.5">
        <div className="flex-1 min-w-0">
          <label
            htmlFor={`demo-sim-input-${sensorKey}`}
            className="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1"
          >
            {t('Модельна норма поливу, м³/га', 'Modeled irrigation norm, m³/ha')}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id={`demo-sim-input-${sensorKey}`}
              type="number"
              min={10}
              max={1200}
              step={5}
              value={inputM3Ha}
              onChange={(e) => setInputM3Ha(e.target.value)}
              className="w-24 sm:w-32 min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-gray-900 border border-sky-300/90 dark:border-sky-700 text-sm font-black text-gray-900 dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              {presets.map((preset) => (
                <button
                  key={`${preset.label}-${preset.value}`}
                  type="button"
                  onClick={() => setInputM3Ha(String(preset.value))}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white/90 dark:bg-gray-900/90 border border-sky-200 dark:border-sky-800 hover:border-sky-400 text-[11px] font-bold text-sky-900 dark:text-sky-200 tabular-nums transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          {isValidVolume && (
            <p className="mt-1 text-[11px] font-medium text-gray-500 dark:text-gray-400 tabular-nums">
              {t('Еквівалент:', 'Equivalent:')}{' '}
              <strong className="font-bold text-gray-700 dark:text-gray-200">
                {formatNum(grossMmPreview ?? 0, lang, 1)} {t('мм', 'mm')}
              </strong>
              {totalVolumePreview !== null && areaHa !== null && (
                <>
                  {' · '}
                  <strong className="font-bold text-gray-700 dark:text-gray-200">
                    {totalVolumePreview.toLocaleString(lang === 'ua' ? 'uk-UA' : 'en-US')}{' '}
                    {t('м³', 'm³')}
                  </strong>{' '}
                  {t(`на ${formatNum(areaHa, lang, areaHa % 1 === 0 ? 0 : 1)} га`, `for ${areaHa} ha`)}
                </>
              )}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={!isValidVolume}
          className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black tracking-tight shadow-sm transition-all active:scale-95 disabled:opacity-50 shrink-0"
        >
          <Droplets className="w-4 h-4" />
          <span>{t('Змоделювати полив', 'Simulate irrigation')}</span>
        </button>
      </form>

      {lastEventForSensor && (
        <div className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/60 px-3 py-2 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-[11px] font-semibold text-emerald-950 dark:text-emerald-100 leading-relaxed tabular-nums">
            {t(
              `Змодельовано полив ${formatNum(lastEventForSensor.appliedM3Ha, lang, 0)} м³/га${
                lastEventForSensor.appliedTotalM3 !== null
                  ? ` (${Math.round(lastEventForSensor.appliedTotalM3)} м³)`
                  : ''
              }: вологість зросла з ${formatNum(lastEventForSensor.previousVwc, lang, 1)}% до ${formatNum(
                lastEventForSensor.resultingVwc,
                lang,
                1
              )}% VWC. Наступний полив за прогнозом: ${forecast.nextIrrigationLabelUk}.`,
              `Simulated ${formatNum(lastEventForSensor.appliedM3Ha, lang, 0)} m³/ha${
                lastEventForSensor.appliedTotalM3 !== null
                  ? ` (${Math.round(lastEventForSensor.appliedTotalM3)} m³)`
                  : ''
              }: moisture rose from ${formatNum(lastEventForSensor.previousVwc, lang, 1)}% to ${formatNum(
                lastEventForSensor.resultingVwc,
                lang,
                1
              )}% VWC. Updated next irrigation: ${forecast.nextIrrigationLabelUk}.`
            )}
          </p>
        </div>
      )}
    </section>
  );
};

export default DemoIrrigationSimulator;
