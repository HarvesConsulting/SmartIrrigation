import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Droplets,
  Flower2,
  Info,
  Layers,
  TreePine,
} from 'lucide-react';
import type {
  OrchardCropId,
  OrchardInterRowCover,
  OrchardPhaseId,
  OrchardSensorRole,
  OrchardSettings,
} from '../types';
import {
  DEFAULT_ORCHARD_TARGET_AW_PCT,
  FUTURE_ORCHARD_CROPS,
  ORCHARD_CROPS,
  calculateOrchardDensityAndTrees,
  calculateTreeAgeYears,
  getOrchardCropById,
  getOrchardPhasesForCrop,
  isOrchardCropId,
  resolveOrchardPhaseThresholdAw,
  resolveOrchardPhenologyPhase,
} from '../constants/orchardCrops';
import { useLanguage } from '../contexts/LanguageContext';

interface OrchardConfigSectionProps {
  section: 'passport_phenology' | 'root_sensor' | 'drip_irrigation';
  cropId?: string;
  onSelectOrchardCrop?: (cropId: OrchardCropId) => void;
  orchard: OrchardSettings;
  onChangeOrchard: (patch: Partial<OrchardSettings>) => void;
  /** Area in ha (used for live estimatedTreeCount & drip flow previews) */
  areaHa?: number;
  /** Effective root zone depth Zr (cm) stored in agronomicSettings.rootDepthCm */
  rootDepthCm?: number;
  onChangeRootDepthCm?: (val: number | undefined) => void;
  /** Wetted fraction fw (0.05..1.0) stored in irrigationSystem.wettedFraction */
  wettedFraction?: number;
  onChangeWettedFraction?: (val: number | undefined, confirmed: boolean) => void;
  /** Measured flowM3H from irrigationSystem (for priority badge) */
  measuredFlowM3H?: number;
  /** Compact mode for Quick Setup Wizard */
  compact?: boolean;
}

const parseNumInput = (raw: string): number | undefined => {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
};

const OrchardConfigSection: React.FC<OrchardConfigSectionProps> = ({
  section,
  cropId,
  onSelectOrchardCrop,
  orchard,
  onChangeOrchard,
  areaHa,
  rootDepthCm,
  onChangeRootDepthCm,
  wettedFraction,
  onChangeWettedFraction,
  measuredFlowM3H,
  compact = false,
}) => {
  const { lang, t } = useLanguage();
  const [showCalendarDates, setShowCalendarDates] = useState(false);

  const syncedFwPctStr =
    typeof wettedFraction === 'number' && Number.isFinite(wettedFraction)
      ? String(Math.round(wettedFraction * 100))
      : '';
  const [fwInput, setFwInput] = useState<string>(syncedFwPctStr);
  useEffect(() => {
    setFwInput(syncedFwPctStr);
  }, [syncedFwPctStr]);

  const syncedTargetAwStr =
    typeof orchard.targetAwPct === 'number' && Number.isFinite(orchard.targetAwPct)
      ? String(orchard.targetAwPct)
      : '';
  const [targetAwInput, setTargetAwInput] = useState<string>(syncedTargetAwStr);
  useEffect(() => {
    setTargetAwInput(syncedTargetAwStr);
  }, [syncedTargetAwStr]);

  const activeCropId: OrchardCropId = isOrchardCropId(cropId) ? cropId : 'apple';
  const cropDef = getOrchardCropById(activeCropId);
  const isYoung = orchard.isYoungOrchard === true;
  const phases = getOrchardPhasesForCrop(activeCropId, isYoung);
  const treeAgeYears = calculateTreeAgeYears(orchard.plantingYear);
  const density = calculateOrchardDensityAndTrees({
    rowSpacingM: orchard.rowSpacingM,
    treeSpacingM: orchard.treeSpacingM,
    areaHa,
    actualTreeCount: orchard.actualTreeCount,
  });

  const activePhaseRes = resolveOrchardPhenologyPhase({
    cropId: activeCropId,
    orchard,
  });
  const activeThresholdRes = resolveOrchardPhaseThresholdAw({
    cropId: activeCropId,
    phaseId: activePhaseRes.phase.id,
    isYoungOrchard: isYoung,
    flowerBudDifferentiationActive: activePhaseRes.flowerBudDifferentiationActive,
  });

  const inputClass =
    'w-full min-h-[42px] px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500';
  const labelClass = 'block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1';

  // =========================================================================
  // SECTION 1: PASSPORT, CANOPY GEOMETRY & PHENOLOGY
  // =========================================================================
  if (section === 'passport_phenology') {
    const dates = orchard.phenologyDates || {};
    const updateDates = (patch: Partial<NonNullable<OrchardSettings['phenologyDates']>>) => {
      onChangeOrchard({
        phenologyDates: {
          ...dates,
          ...patch,
        },
      });
    };

    return (
      <div className="space-y-4">
        {/* Orchard Crop Selector */}
        {onSelectOrchardCrop && (
          <div className="space-y-2">
            <span className="block text-xs font-black uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
              {t('Плодова культура (багаторічні насадження)', 'Perennial orchard crop')}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {ORCHARD_CROPS.map((crop) => {
                const active = crop.id === activeCropId;
                return (
                  <button
                    key={crop.id}
                    type="button"
                    onClick={() => onSelectOrchardCrop(crop.id)}
                    className={`min-h-[64px] p-3 rounded-2xl border-2 text-left flex items-start justify-between gap-2 transition-all active:scale-[0.99] ${
                      active
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40'
                        : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50 hover:border-gray-300 dark:hover:border-gray-600'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-black text-gray-900 dark:text-white leading-tight">
                        {lang === 'en' ? crop.nameEn : crop.nameUk}
                      </div>
                      <div className="text-[11px] italic text-gray-500 dark:text-gray-400 mt-0.5 truncate">
                        {crop.latinName}
                      </div>
                      <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                        Zr {crop.defaultRootDepthCm} {t('см', 'cm')} · Kc {crop.kcBareSoil.mid}
                      </div>
                    </div>
                    {active && (
                      <Check
                        className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                        strokeWidth={3}
                      />
                    )}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              {t(
                `Архітектура готова до розширення: ${FUTURE_ORCHARD_CROPS.map((c) => c.nameUk.toLowerCase()).join(', ')}.`,
                `Extensible architecture prepared for: ${FUTURE_ORCHARD_CROPS.map((c) => c.nameEn.toLowerCase()).join(', ')}.`
              )}
            </p>
          </div>
        )}

        {/* Orchard Passport */}
        <div className="rounded-2xl border border-gray-200 dark:border-gray-700/80 bg-gray-50/70 dark:bg-gray-800/40 p-3.5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-black text-gray-800 dark:text-gray-100">
            <TreePine className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {t('Паспорт саду та сектор зрошення', 'Orchard passport & irrigation sector')}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>{t('Назва саду', 'Orchard name')}</label>
              <input
                type="text"
                value={orchard.orchardName ?? ''}
                onChange={(e) => onChangeOrchard({ orchardName: e.target.value })}
                placeholder={t('напр. Яблуневий сад Північ', 'e.g. North Apple Orchard')}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>
                {t('Назва / ID сектора зрошення', 'Irrigation sector name / ID')}
              </label>
              <input
                type="text"
                value={orchard.sectorName ?? ''}
                onChange={(e) => onChangeOrchard({ sectorName: e.target.value })}
                placeholder={t('напр. Сектор А1', 'e.g. Sector A1')}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>{t('Сорт', 'Cultivar')}</label>
              <input
                type="text"
                value={orchard.cultivar ?? ''}
                onChange={(e) => onChangeOrchard({ cultivar: e.target.value })}
                placeholder={
                  activeCropId === 'apple'
                    ? t('напр. Гала, Голден', 'e.g. Gala, Golden')
                    : activeCropId === 'apricot'
                    ? t('напр. Цунамі, Кіото', 'e.g. Tsunami, Kioto')
                    : t('напр. Регіна, Кордія', 'e.g. Regina, Kordia')
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>{t('Підщепа', 'Rootstock')}</label>
              <input
                type="text"
                value={orchard.rootstock ?? ''}
                onChange={(e) => onChangeOrchard({ rootstock: e.target.value })}
                placeholder={
                  activeCropId === 'apple'
                    ? 'M9 / M26 / MM106'
                    : activeCropId === 'sweet_cherry'
                    ? 'Gisela 5 / Gisela 6 / Colt'
                    : t('напр. Жердель, Пуміселект', 'e.g. Myrobalan, Pumiselect')
                }
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className={labelClass}>{t('Рік посадки', 'Planting year')}</label>
              <input
                type="number"
                inputMode="numeric"
                min={1950}
                max={2100}
                value={orchard.plantingYear ?? ''}
                onChange={(e) => {
                  const val = parseNumInput(e.target.value);
                  onChangeOrchard({ plantingYear: val !== undefined ? Math.round(val) : undefined });
                }}
                placeholder="2020"
                className={`${inputClass} tabular-nums`}
              />
            </div>

            <div className="px-3 py-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 min-h-[42px] flex flex-col justify-center">
              <span className="text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400">
                {t('Вік дерев (авто)', 'Tree age (auto)')}
              </span>
              <span className="text-sm font-black text-gray-900 dark:text-white tabular-nums">
                {treeAgeYears !== null
                  ? t(`${treeAgeYears} р.`, `${treeAgeYears} yrs`)
                  : '—'}
              </span>
            </div>

            <div>
              <span className={labelClass}>{t('Стан насадження', 'Bearing status')}</span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeOrchard({ isYoungOrchard: false })}
                  className={`min-h-[42px] px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    !isYoung
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-700'
                  }`}
                >
                  {t('Плодоносний', 'Bearing')}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeOrchard({ isYoungOrchard: true })}
                  className={`min-h-[42px] px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    isYoung
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-700'
                  }`}
                >
                  {t('Молодий', 'Young')}
                </button>
              </div>
            </div>
          </div>

          {isYoung && (
            <div className="p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 space-y-2">
              <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {t(
                    'Молодий сад: фази плодоношення вимкнено, а Kc дорослих дерев не застосовується автоматично. Вкажіть фактичну частку покриття кронами (%) та підтвердіть скоригований Kc.',
                    'Young orchard: fruiting phases are hidden and mature-tree Kc is not applied automatically. Enter actual canopy cover (%) and confirm the adjusted Kc.'
                  )}
                </span>
              </div>
              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-amber-950 dark:text-amber-100">
                <input
                  type="checkbox"
                  checked={Boolean(orchard.youngOrchardKcConfirmed)}
                  onChange={(e) =>
                    onChangeOrchard({ youngOrchardKcConfirmed: e.target.checked })
                  }
                  className="w-4 h-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                />
                {t(
                  'Підтверджую скоригований Kc для молодого саду (за кронами / ручним Kc)',
                  'I confirm the adjusted Kc for this young orchard (by canopy cover / custom Kc)'
                )}
              </label>
            </div>
          )}
        </div>

        {/* Planting Geometry & Canopy */}
        <div className="rounded-2xl border border-gray-200 dark:border-gray-700/80 bg-gray-50/70 dark:bg-gray-800/40 p-3.5 space-y-3">
          <div className="text-xs font-black text-gray-800 dark:text-gray-100">
            {t('Схема посадки, крона та міжряддя', 'Planting geometry, canopy & inter-row cover')}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className={labelClass}>{t('Міжряддя, м', 'Row spacing, m')}</label>
              <input
                type="number"
                inputMode="decimal"
                min={0.5}
                max={20}
                step={0.1}
                value={orchard.rowSpacingM ?? ''}
                onChange={(e) => onChangeOrchard({ rowSpacingM: parseNumInput(e.target.value) })}
                placeholder="4.0"
                className={`${inputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>{t('Між деревами, м', 'Tree spacing, m')}</label>
              <input
                type="number"
                inputMode="decimal"
                min={0.3}
                max={20}
                step={0.1}
                value={orchard.treeSpacingM ?? ''}
                onChange={(e) => onChangeOrchard({ treeSpacingM: parseNumInput(e.target.value) })}
                placeholder="1.5"
                className={`${inputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>{t('Висота дерев, м', 'Tree height, m')}</label>
              <input
                type="number"
                inputMode="decimal"
                min={0.5}
                max={12}
                step={0.1}
                value={orchard.treeHeightM ?? ''}
                onChange={(e) => onChangeOrchard({ treeHeightM: parseNumInput(e.target.value) })}
                placeholder="3.2"
                className={`${inputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>{t('Крони, % площі', 'Canopy cover, %')}</label>
              <input
                type="number"
                inputMode="decimal"
                min={5}
                max={100}
                step={5}
                value={orchard.canopyCoverPct ?? ''}
                onChange={(e) => onChangeOrchard({ canopyCoverPct: parseNumInput(e.target.value) })}
                placeholder={isYoung ? '25' : '65'}
                className={`${inputClass} tabular-nums`}
              />
            </div>
          </div>

          {/* Live Planting Density + Actual Tree Count Override */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
            <div className="px-3 py-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 min-h-[42px] flex flex-col justify-center">
              <span className="text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400">
                {t('Густота посадки', 'Planting density')}
              </span>
              <span className="text-sm font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                {density.treesPerHa !== null
                  ? `${density.treesPerHa} ${t('дер./га', 'trees/ha')}`
                  : '—'}
              </span>
            </div>

            <div className="px-3 py-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 min-h-[42px] flex flex-col justify-center">
              <span className="text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400">
                {t('Розрах. дерев у секторі', 'Est. trees in sector')}
              </span>
              <span className="text-sm font-black text-gray-900 dark:text-white tabular-nums">
                {density.estimatedTreeCount !== null ? density.estimatedTreeCount : '—'}
              </span>
            </div>

            <div>
              <label className={labelClass}>
                {t('Фактична к-сть дерев (пріоритет)', 'Actual tree count (priority)')}
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={1000000}
                step={1}
                value={orchard.actualTreeCount ?? ''}
                onChange={(e) => {
                  const val = parseNumInput(e.target.value);
                  onChangeOrchard({
                    actualTreeCount: val !== undefined ? Math.round(val) : undefined,
                  });
                }}
                placeholder={
                  density.estimatedTreeCount !== null
                    ? String(density.estimatedTreeCount)
                    : t('напр. 1600', 'e.g. 1600')
                }
                className={`${inputClass} tabular-nums`}
              />
            </div>
          </div>

          {/* Inter-row cover */}
          <div>
            <span className={labelClass}>
              {t('Стан міжрядь (впливає на Kc за FAO-56)', 'Inter-row cover (affects FAO-56 Kc)')}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  {
                    id: 'bare_soil' as OrchardInterRowCover,
                    title: t('Без травостою (чорний пар / гербіцид)', 'Bare soil / no ground cover'),
                    kcHint: `Kc: ${cropDef.kcBareSoil.ini} → ${cropDef.kcBareSoil.mid} → ${cropDef.kcBareSoil.end}`,
                  },
                  {
                    id: 'active_ground_cover' as OrchardInterRowCover,
                    title: t('Активний травостій (задерніння)', 'Active ground cover (grass/cover crop)'),
                    kcHint: `Kc: ${cropDef.kcActiveGroundCover.ini} → ${cropDef.kcActiveGroundCover.mid} → ${cropDef.kcActiveGroundCover.end}`,
                  },
                ] as const
              ).map((opt) => {
                const active = (orchard.interRowCover || 'bare_soil') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeOrchard({ interRowCover: opt.id })}
                    className={`p-2.5 rounded-xl border-2 text-left transition-all ${
                      active
                        ? 'border-emerald-500 bg-emerald-50/75 dark:bg-emerald-950/35'
                        : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900'
                    }`}
                  >
                    <div className="text-xs font-bold text-gray-900 dark:text-white">
                      {opt.title}
                    </div>
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums mt-0.5">
                      {opt.kcHint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Phenological Phase Selection + Parallel Flower Bud Differentiation + Calendar */}
        <div className="rounded-2xl border border-gray-200 dark:border-gray-700/80 bg-gray-50/70 dark:bg-gray-800/40 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-xs font-black text-gray-800 dark:text-gray-100">
              <Flower2 className="w-4 h-4 text-rose-500 shrink-0" />
              {t('Фенологічна фаза саду', 'Orchard phenological phase')}
            </div>
            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {t('Стартовий поріг Harvest:', 'Harvest starting threshold:')} {activeThresholdRes.thresholdAwPct}% AW
            </span>
          </div>

          <div>
            <label className={labelClass}>
              {t('Поточна фенофаза (ручний вибір має найвищий пріоритет)', 'Current phenological phase (manual selection has highest priority)')}
            </label>
            <select
              value={orchard.manualPhaseId ?? ''}
              onChange={(e) =>
                onChangeOrchard({
                  manualPhaseId: e.target.value ? (e.target.value as OrchardPhaseId) : undefined,
                })
              }
              className={inputClass}
            >
              <option value="">
                {t(
                  'Автоматично за календарем дат (якщо заповнено)',
                  'Automatic from seasonal phenology dates (if set)'
                )}
              </option>
              {phases.map((ph, idx) => (
                <option key={ph.id} value={ph.id}>
                  {idx + 1}. {lang === 'en' ? ph.nameEn : ph.nameUk} ({ph.harvestThresholdAwPct}% AW)
                </option>
              ))}
            </select>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
              {t(
                'Пороги AW% є стартовими орієнтовними налаштуваннями Harvest і можуть бути змінені агрономом.',
                'Pre-irrigation AW% thresholds are preliminary Harvest starting presets and can be edited by the agronomist.'
              )}
            </p>
          </div>

          {/* Parallel Flower Bud Differentiation Toggle */}
          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(orchard.flowerBudDifferentiationActive)}
              onChange={(e) =>
                onChangeOrchard({ flowerBudDifferentiationActive: e.target.checked })
              }
              className="w-4 h-4 mt-0.5 rounded border-gray-300 text-rose-600 focus:ring-rose-500"
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-gray-900 dark:text-white">
                {t(
                  'Паралельний процес: закладання квіткових бруньок (≥ 65% AW)',
                  'Parallel process: flower bud differentiation (≥ 65% AW)'
                )}
              </div>
              <div className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug">
                {t(
                  'При накладанні з основною фенофазою автоматично обирається вищий (жорсткіший) поріг AW%.',
                  'When overlapping with the primary phase, the higher (stricter) AW% threshold is selected automatically.'
                )}
              </div>
            </div>
          </label>

          {/* Collapsible Seasonal Calendar Dates */}
          {!compact && (
            <div className="border-t border-gray-200/80 dark:border-gray-700/80 pt-2">
              <button
                type="button"
                onClick={() => setShowCalendarDates((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-bold text-blue-600 dark:text-blue-400 py-1"
              >
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  {t(
                    'Календар сезонних фенодат (необов’язково, для автопереходу фаз)',
                    'Seasonal phenology dates calendar (optional, for automatic phase transitions)'
                  )}
                </span>
                {showCalendarDates ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showCalendarDates && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2.5">
                  {[
                    { key: 'budbreakDate' as const, label: t('Початок вегетації', 'Budbreak') },
                    { key: 'bloomDate' as const, label: t('Цвітіння', 'Bloom') },
                    { key: 'fruitSetDate' as const, label: t('Зав’язування', 'Fruit set') },
                    ...(activeCropId !== 'apple'
                      ? [{ key: 'pitHardeningDate' as const, label: t('Затвердіння кісточки', 'Pit hardening') }]
                      : []),
                    { key: 'harvestDate' as const, label: t('Дата збору врожаю', 'Harvest date') },
                    { key: 'postHarvestEndDate' as const, label: t('Кінець раннього післязбір.', 'Early post-harvest end') },
                    { key: 'leafFallDate' as const, label: t('Листопад', 'Leaf fall') },
                    { key: 'dormancyStartDate' as const, label: t('Зимовий спокій', 'Dormancy start') },
                  ].map((item) => (
                    <div key={item.key}>
                      <label className="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">
                        {item.label}
                      </label>
                      <input
                        type="date"
                        value={dates[item.key] ?? ''}
                        onChange={(e) =>
                          updateDates({ [item.key]: e.target.value || undefined })
                        }
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-bold text-gray-900 dark:text-white"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SECTION 2: ROOT ZONE DEPTH (Zr) VS SENSOR INSTALLATION DEPTH & ROLE
  // =========================================================================
  if (section === 'root_sensor') {
    const sensorRole: OrchardSensorRole =
      orchard.sensorRole === 'deep_percolation' ? 'deep_percolation' : 'primary_timing';
    const effectiveZr = rootDepthCm ?? cropDef.defaultRootDepthCm;

    return (
      <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-black text-indigo-950 dark:text-indigo-200">
          <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          {t(
            'Коренева зона саду (Zr) та глибина датчика (окремі параметри)',
            'Orchard root zone (Zr) vs sensor installation depth (separate fields)'
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {onChangeRootDepthCm && (
            <div>
              <label className={labelClass}>
                {t('Ефективна коренева зона Zr, см', 'Effective root zone Zr, cm')}
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={15}
                max={250}
                step={5}
                value={rootDepthCm ?? ''}
                onChange={(e) => {
                  const val = parseNumInput(e.target.value);
                  onChangeRootDepthCm(val !== undefined ? Math.round(val) : undefined);
                }}
                placeholder={String(cropDef.defaultRootDepthCm)}
                className={`${inputClass} tabular-nums`}
              />
              <span className="block text-[10px] text-gray-500 dark:text-gray-400 mt-1">
                {t(
                  `Типово для ${cropDef.nameUk.toLowerCase()}: ${cropDef.defaultRootDepthCm} см (залежить від підщепи, віку та ґрунту)`,
                  `Default for ${cropDef.nameEn.toLowerCase()}: ${cropDef.defaultRootDepthCm} cm (varies by rootstock, age & soil)`
                )}
              </span>
            </div>
          )}

          <div>
            <label className={labelClass}>
              {t('Глибина встановлення датчика, см', 'Sensor installation depth, cm')}
            </label>
            <input
              type="number"
              inputMode="numeric"
              min={5}
              max={200}
              step={5}
              value={orchard.sensorDepthCm ?? ''}
              onChange={(e) => {
                const val = parseNumInput(e.target.value);
                onChangeOrchard({ sensorDepthCm: val !== undefined ? Math.round(val) : undefined });
              }}
              placeholder={String(Math.round(effectiveZr / 3))}
              className={`${inputClass} tabular-nums`}
            />
            <span className="block text-[10px] text-gray-500 dark:text-gray-400 mt-1">
              {t(
                `Реком.: ~${Math.round(effectiveZr / 3)} см (1/3 Zr) або ~${Math.round((effectiveZr * 2) / 3)} см (2/3 Zr)`,
                `Rec.: ~${Math.round(effectiveZr / 3)} cm (1/3 Zr) or ~${Math.round((effectiveZr * 2) / 3)} cm (2/3 Zr)`
              )}
            </span>
          </div>

          <div>
            <label className={labelClass}>
              {t('Товщина шару датчика, см (опц.)', 'Representative layer, cm (opt.)')}
            </label>
            <input
              type="number"
              inputMode="numeric"
              min={5}
              max={200}
              step={5}
              value={orchard.layerThicknessCm ?? ''}
              onChange={(e) => {
                const val = parseNumInput(e.target.value);
                onChangeOrchard({
                  layerThicknessCm: val !== undefined ? Math.round(val) : undefined,
                });
              }}
              placeholder={String(Math.round(effectiveZr / 2))}
              className={`${inputClass} tabular-nums`}
            />
          </div>
        </div>

        {/* Sensor Role */}
        <div>
          <span className={labelClass}>{t('Роль цього датчика в секторі саду', 'Sensor role in orchard sector')}</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                {
                  id: 'primary_timing' as OrchardSensorRole,
                  title: t('Основний датчик запуску поливу (~1/3 Zr)', 'Primary irrigation timing sensor (~1/3 Zr)'),
                  desc: t('Визначає момент старту поливу у верхній активній зоні коренів', 'Triggers irrigation timing in the upper active root zone'),
                },
                {
                  id: 'deep_percolation' as OrchardSensorRole,
                  title: t('Глибинний датчик контролю просочування (~2/3 Zr)', 'Deep moisture / percolation sensor (~2/3 Zr)'),
                  desc: t('Контролює глибину змочування та втрати води нижче коренів', 'Monitors wetting front depth and deep percolation losses'),
                },
              ] as const
            ).map((role) => {
              const active = sensorRole === role.id;
              return (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => onChangeOrchard({ sensorRole: role.id })}
                  className={`p-2.5 rounded-xl border-2 text-left transition-all ${
                    active
                      ? 'border-indigo-500 bg-white dark:bg-gray-900'
                      : 'border-gray-200 dark:border-gray-700 bg-white/60 dark:bg-gray-900/40'
                  }`}
                >
                  <div className="text-xs font-bold text-gray-900 dark:text-white">{role.title}</div>
                  <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 leading-snug">
                    {role.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {cropDef.rootDepthIsTestAssumption && (
          <div className="flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 rounded-xl p-2.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              {t(
                'Для абрикоса стартова глибина 60 см є тестовим припущенням і потребує уточнення під фактичну підщепу, вік дерев та глибину ґрунту.',
                'For apricot, the 60 cm starting root depth is a test assumption and should be adjusted for your rootstock, tree age, and soil depth.'
              )}
            </span>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // SECTION 3: ORCHARD DRIP IRRIGATION PARAMETERS (fw, target AW%, emitters/dripline)
  // =========================================================================
  const fwConfirmed =
    orchard.wettedFractionConfirmed !== false &&
    typeof wettedFraction === 'number' &&
    wettedFraction > 0;

  const emitterFlowCalc =
    density.effectiveTreeCount && orchard.emittersPerTree && orchard.emitterFlowLh
      ? Math.round(((density.effectiveTreeCount * orchard.emittersPerTree * orchard.emitterFlowLh) / 1000) * 100) / 100
      : null;

  const driplineFlowCalc =
    orchard.dripLineFlowLhm && orchard.rowSpacingM && areaHa
      ? Math.round(
          (((orchard.dripLinesPerRow || 1) * (10000 / orchard.rowSpacingM) * areaHa * orchard.dripLineFlowLhm) /
            1000) *
            100
        ) / 100
      : null;

  return (
    <div className="rounded-2xl border border-sky-200/80 dark:border-sky-800/60 bg-sky-50/40 dark:bg-sky-950/20 p-3.5 space-y-3.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-xs font-black text-sky-950 dark:text-sky-200">
          <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
          {t('Параметри крапельного зрошення саду', 'Orchard drip irrigation parameters')}
        </div>
        {measuredFlowM3H && measuredFlowM3H > 0 && (
          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
            {t(`Пріоритет: фактична витрата ${measuredFlowM3H} м³/год`, `Priority: measured flow ${measuredFlowM3H} m³/h`)}
          </span>
        )}
      </div>

      {/* Mandatory fw confirmation + Target AW% (80-90%) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {onChangeWettedFraction && (
          <div>
            <label className={labelClass}>
              {t('Частка зволоженої площі fw, % (обов’язково для саду)', 'Wetted area fraction fw, % (required for orchard)')}
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={fwInput}
              onChange={(e) => {
                const raw = e.target.value;
                setFwInput(raw);
                const trimmed = raw.trim();
                if (!trimmed) {
                  onChangeWettedFraction(undefined, false);
                  return;
                }
                const pct = Number(trimmed.replace(',', '.'));
                if (Number.isFinite(pct) && pct >= 5 && pct <= 100) {
                  onChangeWettedFraction(pct / 100, true);
                }
              }}
              onBlur={() => {
                const trimmed = fwInput.trim();
                if (!trimmed) {
                  onChangeWettedFraction(undefined, false);
                  return;
                }
                const pct = Number(trimmed.replace(',', '.'));
                if (!Number.isFinite(pct)) {
                  setFwInput(syncedFwPctStr);
                  return;
                }
                const clamped = Math.max(5, Math.min(100, pct));
                setFwInput(String(Math.round(clamped)));
                onChangeWettedFraction(clamped / 100, true);
              }}
              placeholder={t('напр. 35', 'e.g. 35')}
              className={`${inputClass} tabular-nums`}
            />
            {!fwConfirmed ? (
              <span className="block text-[11px] font-bold text-amber-700 dark:text-amber-300 mt-1">
                {t(
                  'Уточніть фактичне fw саду (система не вигадує універсальне значення).',
                  'Specify actual orchard fw (no universal default is fabricated).'
                )}
              </span>
            ) : (
              <span className="block text-[10px] text-gray-500 dark:text-gray-400 mt-1">
                {t(
                  'Застосовується 1 раз до глибини зволоження (D_net = D_local × fw); ETc на fw не множиться.',
                  'Applied once to irrigation depth (D_net = D_local × fw); ETc is never multiplied by fw.'
                )}
              </span>
            )}
          </div>
        )}

        <div>
          <label className={labelClass}>
            {t('Цільова вологість після поливу, % AW (80–90%)', 'Target post-irrigation moisture, % AW (80–90%)')}
          </label>
          <input
            type="text"
            inputMode="decimal"
            value={targetAwInput}
            onChange={(e) => {
              const raw = e.target.value;
              setTargetAwInput(raw);
              const trimmed = raw.trim();
              if (!trimmed) {
                onChangeOrchard({ targetAwPct: undefined });
                return;
              }
              const val = Number(trimmed.replace(',', '.'));
              if (Number.isFinite(val) && val >= 50 && val <= 100) {
                onChangeOrchard({ targetAwPct: val });
              }
            }}
            onBlur={() => {
              const trimmed = targetAwInput.trim();
              if (!trimmed) {
                onChangeOrchard({ targetAwPct: undefined });
                return;
              }
              const val = Number(trimmed.replace(',', '.'));
              if (!Number.isFinite(val)) {
                setTargetAwInput(syncedTargetAwStr);
                return;
              }
              const clamped = Math.max(50, Math.min(100, val));
              setTargetAwInput(String(clamped));
              onChangeOrchard({ targetAwPct: clamped });
            }}
            placeholder={String(DEFAULT_ORCHARD_TARGET_AW_PCT)}
            className={`${inputClass} tabular-nums`}
          />
          <span className="block text-[10px] text-gray-500 dark:text-gray-400 mt-1">
            {t(
              'Стартовий діапазон 80–90% AW (за замовч. 85%, ніколи вище НВ / FC).',
              'Starting test range 80–90% AW (default 85%, capped at Field Capacity FC).'
            )}
          </span>
        </div>
      </div>

      {/* Emitters per tree OR Drip line per row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div>
          <label className={labelClass}>{t('Крапельниць / дерево', 'Emitters / tree')}</label>
          <input
            type="number"
            inputMode="decimal"
            min={1}
            max={20}
            step={1}
            value={orchard.emittersPerTree ?? ''}
            onChange={(e) => onChangeOrchard({ emittersPerTree: parseNumInput(e.target.value) })}
            placeholder="2"
            className={`${inputClass} tabular-nums`}
          />
        </div>
        <div>
          <label className={labelClass}>{t('Вилив крапельниці, л/год', 'Emitter flow, L/h')}</label>
          <input
            type="number"
            inputMode="decimal"
            min={0.1}
            max={50}
            step={0.1}
            value={orchard.emitterFlowLh ?? ''}
            onChange={(e) => onChangeOrchard({ emitterFlowLh: parseNumInput(e.target.value) })}
            placeholder="2.0"
            className={`${inputClass} tabular-nums`}
          />
        </div>
        <div>
          <label className={labelClass}>{t('Ліній на ряд', 'Drip lines / row')}</label>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={4}
            step={1}
            value={orchard.dripLinesPerRow ?? ''}
            onChange={(e) => {
              const val = parseNumInput(e.target.value);
              onChangeOrchard({ dripLinesPerRow: val !== undefined ? Math.round(val) : undefined });
            }}
            placeholder="1"
            className={`${inputClass} tabular-nums`}
          />
        </div>
        <div>
          <label className={labelClass}>{t('Вилив лінії, л/(год·м)', 'Line flow, L/(h·m)')}</label>
          <input
            type="number"
            inputMode="decimal"
            min={0.1}
            max={50}
            step={0.1}
            value={orchard.dripLineFlowLhm ?? ''}
            onChange={(e) => onChangeOrchard({ dripLineFlowLhm: parseNumInput(e.target.value) })}
            placeholder="3.2"
            className={`${inputClass} tabular-nums`}
          />
        </div>
      </div>

      {(emitterFlowCalc !== null || driplineFlowCalc !== null) && (
        <div className="px-3 py-2 rounded-xl bg-white dark:bg-gray-900 border border-sky-200 dark:border-sky-800/60 text-xs font-bold text-sky-900 dark:text-sky-200 tabular-nums flex flex-wrap gap-x-4 gap-y-1">
          {emitterFlowCalc !== null && (
            <span>
              {t('За крапельницями:', 'By emitters:')} {emitterFlowCalc} {t('м³/год', 'm³/h')}
              {density.effectiveTreeCount ? ` (${density.effectiveTreeCount} ${t('дер.', 'trees')})` : ''}
            </span>
          )}
          {driplineFlowCalc !== null && (
            <span>
              {t('За крап. лінією:', 'By drip line:')} {driplineFlowCalc} {t('м³/год', 'm³/h')}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default OrchardConfigSection;
