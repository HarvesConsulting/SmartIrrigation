import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Plus,
  RotateCcw,
  Sprout,
  X,
} from 'lucide-react';
import type { CropDefinition, CropStage } from '../types';
import {
  CROPS_DATABASE,
  createCustomCropDraftFromTemplate,
  getAllCrops,
  sanitizeCustomCropDefinition,
} from '../constants/crops';
import { useLanguage } from '../contexts/LanguageContext';
import { getLocalizedCropName } from '../utils/i18nHelpers';

interface CustomCropEditorPanelProps {
  /** Existing custom crop when editing, or null when creating a new crop */
  editingCrop: CropDefinition | null;
  /** Currently selected crop ID to suggest as initial template when creating */
  initialTemplateId?: string;
  onSave: (crop: Partial<CropDefinition>) => Promise<CropDefinition>;
  onCancel: () => void;
}

const CustomCropEditorPanel: React.FC<CustomCropEditorPanelProps> = ({
  editingCrop,
  initialTemplateId,
  onSave,
  onCancel,
}) => {
  const { lang, t } = useLanguage();
  const isEditing = Boolean(editingCrop);

  const initialDraft = useMemo(() => {
    if (editingCrop) {
      return {
        name: editingCrop.name,
        baseP: editingCrop.baseP,
        defaultVegetationDays: editingCrop.defaultVegetationDays,
        defaultNurseryDays: editingCrop.defaultNurseryDays,
        stageFractions: [...editingCrop.stageFractions] as [number, number, number, number, number],
        stages: editingCrop.stages.map((s) => ({ ...s })),
      };
    }
    return createCustomCropDraftFromTemplate('__universal__');
  }, [editingCrop]);

  const [templateId, setTemplateId] = useState<string>(
    initialTemplateId && !editingCrop ? '__universal__' : '__universal__'
  );
  const [name, setName] = useState<string>(initialDraft.name);
  const [vegDaysStr, setVegDaysStr] = useState<string>(String(initialDraft.defaultVegetationDays));
  const [nurseryDaysStr, setNurseryDaysStr] = useState<string>(String(initialDraft.defaultNurseryDays));
  const [basePStr, setBasePStr] = useState<string>(initialDraft.baseP.toFixed(2));
  const [stageFractions, setStageFractions] = useState<[number, number, number, number, number]>(
    initialDraft.stageFractions
  );
  const [stages, setStages] = useState<CropStage[]>(initialDraft.stages);
  const [showStagesEditor, setShowStagesEditor] = useState<boolean>(isEditing);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const allCrops = getAllCrops();

  const handleApplyTemplate = (nextTemplateId: string) => {
    setTemplateId(nextTemplateId);
    const tpl = createCustomCropDraftFromTemplate(nextTemplateId);
    setVegDaysStr(String(tpl.defaultVegetationDays));
    setNurseryDaysStr(String(tpl.defaultNurseryDays));
    setBasePStr(tpl.baseP.toFixed(2));
    setStageFractions(tpl.stageFractions);
    setStages(tpl.stages);
    setErrorMsg(null);
  };

  const handleStageChange = (
    idx: number,
    field: keyof CropStage,
    rawValue: string
  ) => {
    setStages((prev) =>
      prev.map((st, i) => {
        if (i !== idx) return st;
        if (field === 'name') {
          return { ...st, name: rawValue.slice(0, 80) };
        }
        const parsed = Number(rawValue);
        if (!Number.isFinite(parsed)) return st;
        return { ...st, [field]: parsed };
      })
    );
  };

  const stageSummary = useMemo(() => {
    const pVals = stages.map((s) => s.p);
    const kcVals = stages.map((s) => s.kc);
    const zrVals = stages.map((s) => s.rootDepthCm);
    const minP = Math.min(...pVals).toFixed(2);
    const maxP = Math.max(...pVals).toFixed(2);
    const minKc = Math.min(...kcVals).toFixed(2);
    const maxKc = Math.max(...kcVals).toFixed(2);
    const minZr = Math.min(...zrVals);
    const maxZr = Math.max(...zrVals);
    return `p ${minP}–${maxP} · Kc ${minKc}–${maxKc} · Zr ${minZr}–${maxZr} ${t('см', 'cm')}`;
  }, [stages, t]);

  const parsedBaseP = Number(basePStr);
  const previewThresholdAw = Number.isFinite(parsedBaseP)
    ? Math.round(100 - Math.min(0.8, Math.max(0.1, parsedBaseP)) * 100)
    : 65;

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg(t('Введіть назву культури', 'Please enter a crop name'));
      return;
    }

    // Prevent exact duplicate name with a different existing crop
    const duplicate = allCrops.find(
      (c) =>
        c.id !== editingCrop?.id &&
        c.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      setErrorMsg(
        t(
          `Культура «${duplicate.name}» вже є в списку`,
          `Crop "${duplicate.name}" already exists`
        )
      );
      return;
    }

    const vegDays = Number(vegDaysStr);
    if (!Number.isFinite(vegDays) || vegDays < 7 || vegDays > 365) {
      setErrorMsg(
        t('Період вегетації має бути від 7 до 365 днів', 'Vegetation period must be 7–365 days')
      );
      return;
    }

    const nurseryDays = Number(nurseryDaysStr);
    if (!Number.isFinite(nurseryDays) || nurseryDays < 7 || nurseryDays > 180) {
      setErrorMsg(
        t('Термін розсади має бути від 7 до 180 днів', 'Nursery period must be 7–180 days')
      );
      return;
    }

    const baseP = Number(basePStr);
    if (!Number.isFinite(baseP) || baseP < 0.1 || baseP > 0.8) {
      setErrorMsg(
        t('Базовий коефіцієнт p має бути від 0.10 до 0.80', 'Base depletion p must be 0.10–0.80')
      );
      return;
    }

    const candidate = sanitizeCustomCropDefinition({
      ...(editingCrop?.id ? { id: editingCrop.id } : {}),
      name: trimmedName,
      baseP,
      defaultVegetationDays: Math.round(vegDays),
      defaultNurseryDays: Math.round(nurseryDays),
      stageFractions,
      stages,
      isCustom: true,
    });

    if (!candidate) {
      setErrorMsg(t('Перевірте коректність параметрів культури', 'Check crop parameter values'));
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      await onSave(candidate);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t('Не вдалося зберегти культуру', 'Failed to save crop')
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="region"
      aria-label={isEditing ? t('Редагувати культуру', 'Edit crop') : t('Нова культура', 'New crop')}
      className="rounded-2xl border-2 border-emerald-500/40 dark:border-emerald-700/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-4"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            {isEditing ? <Sprout className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-black text-gray-900 dark:text-white leading-tight">
              {isEditing
                ? t(`Редагувати культуру: ${editingCrop?.name}`, `Edit crop: ${editingCrop?.name}`)
                : t('Додати нову культуру (FAO-56)', 'Add new crop (FAO-56)')}
            </h4>
            <p className="text-[11px] text-gray-600 dark:text-gray-400 mt-0.5">
              {t(
                'Зберігається у вашому профілі та доступна для всіх станцій і підприємств',
                'Saved to your profile and available across all stations and farms'
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          disabled={isSaving}
          aria-label={t('Закрити форму культури', 'Close crop form')}
          className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-200/60 dark:hover:bg-gray-800 transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Template selector (Create mode) */}
      {!isEditing && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-xl bg-white/80 dark:bg-gray-900/70 border border-emerald-200/70 dark:border-emerald-900/60">
          <label
            htmlFor="custom-crop-template"
            className="text-[11px] font-bold text-gray-600 dark:text-gray-300 whitespace-nowrap"
          >
            {t('Взяти параметри за основу:', 'Start from template:')}
          </label>
          <select
            id="custom-crop-template"
            value={templateId}
            onChange={(e) => handleApplyTemplate(e.target.value)}
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          >
            <option value="__universal__">
              {t('Універсальна овочева (95 дн., p = 0.35)', 'Universal vegetable (95 d, p = 0.35)')}
            </option>
            {CROPS_DATABASE.map((c) => (
              <option key={c.id} value={c.id}>
                {getLocalizedCropName(c.id, lang)} ({c.defaultVegetationDays} {t('дн.', 'd')}, p ={' '}
                {c.baseP.toFixed(2)})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Core fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="sm:col-span-2 lg:col-span-1 space-y-1">
          <label
            htmlFor="custom-crop-name"
            className="block text-[11px] font-bold text-gray-700 dark:text-gray-200"
          >
            {t('Назва культури *', 'Crop name *')}
          </label>
          <input
            id="custom-crop-name"
            type="text"
            maxLength={80}
            autoFocus
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder={t('Напр. Полуниця, Лохина, Картопля', 'e.g. Strawberry, Potato')}
            className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white placeholder:font-normal placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="custom-crop-veg-days"
            className="block text-[11px] font-bold text-gray-700 dark:text-gray-200"
          >
            {t('Вегетація (днів)', 'Vegetation (days)')}
          </label>
          <input
            id="custom-crop-veg-days"
            type="number"
            min={7}
            max={365}
            step={1}
            value={vegDaysStr}
            onChange={(e) => setVegDaysStr(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          <p className="text-[10px] text-gray-500 dark:text-gray-400">7–365 {t('днів', 'days')}</p>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="custom-crop-nursery-days"
            className="block text-[11px] font-bold text-gray-700 dark:text-gray-200"
          >
            {t('Розсада (днів)', 'Nursery (days)')}
          </label>
          <input
            id="custom-crop-nursery-days"
            type="number"
            min={7}
            max={180}
            step={1}
            value={nurseryDaysStr}
            onChange={(e) => setNurseryDaysStr(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          <p className="text-[10px] text-gray-500 dark:text-gray-400">
            {t('Для режиму «Розсадник»', 'For Nursery mode')}
          </p>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="custom-crop-base-p"
            className="block text-[11px] font-bold text-gray-700 dark:text-gray-200"
          >
            {t('Базовий коеф. p', 'Base depletion p')}
          </label>
          <input
            id="custom-crop-base-p"
            type="number"
            min={0.1}
            max={0.8}
            step={0.05}
            value={basePStr}
            onChange={(e) => setBasePStr(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          <p className="text-[10px] text-gray-500 dark:text-gray-400">
            {t('Поріг ≈', 'Threshold ≈')}{' '}
            <strong className="text-emerald-700 dark:text-emerald-400">
              {previewThresholdAw}% AW
            </strong>
          </p>
        </div>
      </div>

      {/* Collapsible 5-Stage FAO-56 Parameters */}
      <div className="rounded-xl border border-gray-200/90 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowStagesEditor((v) => !v)}
          className="w-full flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
        >
          <div className="min-w-0">
            <span className="text-xs font-bold text-gray-800 dark:text-gray-100">
              {t('Параметри 5 фаз розвитку (p, Kc, Zr)', '5 Growth Stages Parameters (p, Kc, Zr)')}
            </span>
            <span className="block sm:inline sm:ml-2 text-[11px] font-medium text-gray-500 dark:text-gray-400 tabular-nums">
              {stageSummary}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
            {showStagesEditor ? t('Згорнути', 'Hide') : t('Налаштувати фази', 'Customize stages')}
            {showStagesEditor ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </span>
        </button>

        {showStagesEditor && (
          <div className="px-3.5 pb-3.5 pt-1 border-t border-gray-100 dark:border-gray-800 space-y-2.5">
            <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-[10px] font-bold uppercase tracking-wider text-gray-400 pt-1">
              <div className="col-span-5">{t('Фаза розвитку', 'Growth stage')}</div>
              <div className="col-span-2 text-right">{t('p (0.1–0.8)', 'p (0.1–0.8)')}</div>
              <div className="col-span-2 text-right">{t('Kc (0.1–2.5)', 'Kc (0.1–2.5)')}</div>
              <div className="col-span-3 text-right">{t('Корінь Zr (см)', 'Root Zr (cm)')}</div>
            </div>

            {stages.map((st, idx) => (
              <div
                key={`${st.id}_${idx}`}
                className="grid grid-cols-12 gap-2 items-center tabular-nums"
              >
                <div className="col-span-12 sm:col-span-5 flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[10px] font-black flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    maxLength={80}
                    value={st.name}
                    onChange={(e) => handleStageChange(idx, 'name', e.target.value)}
                    aria-label={`${t('Назва фази', 'Stage name')} ${idx + 1}`}
                    className="w-full px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800 text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>

                <div className="col-span-4 sm:col-span-2">
                  <label className="sm:hidden block text-[10px] text-gray-400 mb-0.5">p</label>
                  <input
                    type="number"
                    min={0.1}
                    max={0.8}
                    step={0.05}
                    value={st.p}
                    onChange={(e) => handleStageChange(idx, 'p', e.target.value)}
                    aria-label={`p ${t('фаза', 'stage')} ${idx + 1}`}
                    className="w-full px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-right text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>

                <div className="col-span-4 sm:col-span-2">
                  <label className="sm:hidden block text-[10px] text-gray-400 mb-0.5">Kc</label>
                  <input
                    type="number"
                    min={0.1}
                    max={2.5}
                    step={0.05}
                    value={st.kc}
                    onChange={(e) => handleStageChange(idx, 'kc', e.target.value)}
                    aria-label={`Kc ${t('фаза', 'stage')} ${idx + 1}`}
                    className="w-full px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-right text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>

                <div className="col-span-4 sm:col-span-3">
                  <label className="sm:hidden block text-[10px] text-gray-400 mb-0.5">
                    {t('Zr (см)', 'Zr (cm)')}
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={200}
                    step={5}
                    value={st.rootDepthCm}
                    onChange={(e) => handleStageChange(idx, 'rootDepthCm', e.target.value)}
                    aria-label={`Zr ${t('фаза', 'stage')} ${idx + 1}`}
                    className="w-full px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-right text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>
              </div>
            ))}

            {!isEditing && (
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => handleApplyTemplate(templateId)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                >
                  <RotateCcw className="w-3 h-3" />
                  {t('Скинути фази до шаблону', 'Reset stages to template')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Validation / save error */}
      {errorMsg && (
        <div
          role="alert"
          className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-xs font-semibold text-red-700 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          disabled={isSaving}
          className="px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
        >
          {t('Скасувати', 'Cancel')}
        </button>
        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={isSaving}
          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-sm"
        >
          {isSaving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Check className="w-3.5 h-3.5" />
          )}
          {isEditing
            ? t('Зберегти зміни', 'Save changes')
            : t('Зберегти та обрати', 'Save & select')}
        </button>
      </div>
    </div>
  );
};

export default CustomCropEditorPanel;
