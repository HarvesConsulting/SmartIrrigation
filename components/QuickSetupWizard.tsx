import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Droplets,
  Info,
  Loader2,
  MapPin,
  Radio,
  Sliders,
  Sparkles,
  Sprout,
  Sun,
  TreePine,
  X,
} from 'lucide-react';
import type {
  CultivationType,
  IrrigationMethod,
  MultiSensorChartDataPoint,
  SensorCalibration,
  SharedFarmProfile,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import {
  CROPS_DATABASE,
  getAllCrops,
  computeAutoGrowthStage,
  getCropById,
  getCropStageById,
  getDefaultVegetationDaysForContext,
  getStagesForContext,
} from '../constants/crops';
import { getSoilTypeById } from '../constants/soilTypes';
import {
  DEFAULT_IRRIGATION_EFFICIENCY,
  calculateDripSystemFlow,
} from '../utils/irrigationCalculator';
import { extractStationId, getSensorModel } from '../utils/moistureModel';
import {
  getLocalizedCityName,
  getLocalizedCropName,
  getLocalizedSoilName,
  getLocalizedStageName,
} from '../utils/i18nHelpers';
import {
  OTHER_SOIL_OPTIONS,
  QUICK_SETUP_CITIES,
  applyQuickSetupToStationConfig,
  buildQuickSetupCapabilities,
  buildQuickSetupDraftFromStation,
  clearQuickSetupDraft,
  loadQuickSetupDraft,
  saveQuickSetupDraft,
  type QuickFlowInputMode,
  type QuickSetupDraft,
  type QuickSetupStep,
  type QuickSoilChoice,
  type StationConfigBundle,
} from '../utils/quickSetupHelper';
import type { ConfigSavePayload, WizardStep } from './ConfigurationModal';
import SharedFieldPicker, {
  type CreateSharedFieldRequest,
  type CreateSharedSeasonRequest,
} from './SharedFieldPicker';
import {
  mapSharedCropTypeToSmartCropId,
  mapSharedIrrigationTypeToSmartMethod,
  mapSharedSoilTypeToSmartSoilId,
} from '../utils/harvestFieldMapping';
import { CORE_QUICK_SOIL_IDS } from '../utils/quickSetupHelper';
import { isOrchardCropId } from '../constants/orchardCrops';
import OrchardConfigSection from './OrchardConfigSection';
import OrchardScientificInfo from './OrchardScientificInfo';

interface QuickSetupWizardProps {
  isOpen: boolean;
  onClose: () => void;
  enterpriseId: string;
  enterpriseName: string;
  enterpriseLocation: { lat: number; lon: number; label: string };
  onOpenEnterprises: () => void;
  sensorColumns: string[];
  selectedSensors: string[];
  sensorLabels: Record<string, string>;
  preIrrigationThresholds: Record<string, number>;
  sensorCalibrations: Record<string, SensorCalibration>;
  unconfiguredSensors: string[];
  initialSensor?: string | null;
  initialStep?: QuickSetupStep | null;
  resumeDraft?: QuickSetupDraft | null;
  latestData: MultiSensorChartDataPoint | null;
  onApplyConfig: (payload: ConfigSavePayload) => Promise<void> | void;
  onSwitchToPro: (mergedDraft: ConfigSavePayload, focusSensor: string, step?: WizardStep) => void;
  onCompleteRedirect?: () => void;
  isDemoMode?: boolean;
  sharedFarms?: SharedFarmProfile[];
  sharedFields?: SharedFieldPassport[];
  sharedSeasons?: SharedFieldSeason[];
  sharedSyncUnavailable?: boolean;
  preferredSharedFarmId?: string;
  onCreateSharedField?: (
    request: CreateSharedFieldRequest
  ) => Promise<{ field: SharedFieldPassport; season: SharedFieldSeason }>;
  onCreateSharedSeason?: (request: CreateSharedSeasonRequest) => Promise<SharedFieldSeason>;
}

const TOTAL_STEPS: QuickSetupStep = 6;

const SoilIllustration: React.FC<{ kind: QuickSoilChoice }> = ({ kind }) => {
  switch (kind) {
    case 'sand':
      return (
        <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
          <rect x="4" y="6" width="40" height="36" rx="10" className="fill-amber-100 dark:fill-amber-950/60 stroke-amber-400/70" strokeWidth="1.5" />
          <circle cx="14" cy="18" r="3" className="fill-amber-400 dark:fill-amber-500" />
          <circle cx="24" cy="15" r="2.6" className="fill-amber-500/80 dark:fill-amber-400" />
          <circle cx="34" cy="19" r="3" className="fill-amber-400 dark:fill-amber-500" />
          <circle cx="18" cy="29" r="2.8" className="fill-amber-500/80 dark:fill-amber-400" />
          <circle cx="30" cy="31" r="3" className="fill-amber-400 dark:fill-amber-500" />
          <path d="M24 22v12m0 0-3-3m3 3 3-3" className="stroke-sky-500" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </svg>
      );
    case 'sandy_loam':
      return (
        <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
          <rect x="4" y="6" width="40" height="36" rx="10" className="fill-orange-100 dark:fill-orange-950/50 stroke-orange-400/70" strokeWidth="1.5" />
          <circle cx="14" cy="17" r="2.3" className="fill-orange-500/80" />
          <circle cx="23" cy="20" r="1.8" className="fill-amber-700/70 dark:fill-amber-400" />
          <circle cx="33" cy="16" r="2.3" className="fill-orange-500/80" />
          <circle cx="17" cy="30" r="2" className="fill-amber-700/70 dark:fill-amber-400" />
          <circle cx="29" cy="29" r="2.4" className="fill-orange-500/80" />
          <path d="M12 36c6-3 18-3 24 0" className="stroke-sky-500" strokeWidth="2" strokeLinecap="round" fill="none" />
        </svg>
      );
    case 'loam':
      return (
        <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
          <rect x="4" y="6" width="40" height="36" rx="10" className="fill-emerald-50 dark:fill-emerald-950/50 stroke-emerald-500/60" strokeWidth="1.5" />
          <path d="M6 26c8-3 16 3 24 0 4-1.5 8-1.5 12 0v14a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V26z" className="fill-amber-800/75 dark:fill-amber-700/75" />
          <path d="M24 25V13m0 5c-4-4-8-3-8-3s0 4 4 6m4-3c4-4 8-3 8-3s0 4-4 6" className="stroke-emerald-600 dark:stroke-emerald-400" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </svg>
      );
    case 'clay_loam':
      return (
        <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
          <rect x="4" y="6" width="40" height="36" rx="10" className="fill-stone-200 dark:fill-stone-900 stroke-stone-400/70" strokeWidth="1.5" />
          <path d="M10 18h28M10 25h28M10 32h28" className="stroke-amber-900/55 dark:stroke-amber-400/55" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="18" cy="21.5" r="2" className="fill-sky-500" />
          <circle cx="30" cy="28.5" r="2" className="fill-sky-500" />
        </svg>
      );
    case 'clay':
      return (
        <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
          <rect x="4" y="6" width="40" height="36" rx="10" className="fill-slate-200 dark:fill-slate-800 stroke-slate-400/70" strokeWidth="1.5" />
          <rect x="9" y="16" width="30" height="6" rx="3" className="fill-stone-600/75 dark:fill-stone-500/80" />
          <rect x="9" y="25" width="30" height="6" rx="3" className="fill-stone-700/75 dark:fill-stone-400/70" />
          <path d="M14 12c4 1.5 16 1.5 20 0" className="stroke-sky-500" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        </svg>
      );
    case 'other':
      return (
        <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
          <rect x="4" y="6" width="40" height="36" rx="10" className="fill-purple-50 dark:fill-purple-950/40 stroke-purple-400/60" strokeWidth="1.5" />
          <path d="M13 20h22M13 28h14" className="stroke-purple-600 dark:stroke-purple-400" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="33" cy="28" r="3" className="fill-purple-500 dark:fill-purple-400" />
        </svg>
      );
    case 'unknown':
    default:
      return (
        <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
          <rect x="4" y="6" width="40" height="36" rx="10" className="fill-gray-100 dark:fill-gray-800 stroke-gray-300 dark:stroke-gray-600" strokeWidth="1.5" />
          <path d="M19.5 19a4.5 4.5 0 1 1 6.3 4.1c-1.1.5-1.8 1.4-1.8 2.6v1" className="stroke-gray-600 dark:stroke-gray-300" strokeWidth="2.4" strokeLinecap="round" fill="none" />
          <circle cx="24" cy="33" r="1.6" className="fill-gray-600 dark:fill-gray-300" />
        </svg>
      );
  }
};

const IrrigationMethodIllustration: React.FC<{ method: IrrigationMethod }> = ({ method }) => {
  if (method === 'drip') {
    return (
      <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
        <rect x="4" y="6" width="40" height="36" rx="10" className="fill-sky-50 dark:fill-sky-950/50 stroke-sky-400/60" strokeWidth="1.5" />
        <line x1="9" y1="18" x2="39" y2="18" className="stroke-gray-700 dark:stroke-gray-300" strokeWidth="3" strokeLinecap="round" />
        <path d="M16 23c0 2.5-2.5 4.5-2.5 6.2a2.5 2.5 0 0 0 5 0C18.5 27.5 16 25.5 16 23z" className="fill-sky-500" />
        <path d="M32 23c0 2.5-2.5 4.5-2.5 6.2a2.5 2.5 0 0 0 5 0C34.5 27.5 32 25.5 32 23z" className="fill-sky-500" />
      </svg>
    );
  }
  if (method === 'sprinkler') {
    return (
      <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
        <rect x="4" y="6" width="40" height="36" rx="10" className="fill-blue-50 dark:fill-blue-950/50 stroke-blue-400/60" strokeWidth="1.5" />
        <line x1="24" y1="36" x2="24" y2="21" className="stroke-gray-700 dark:stroke-gray-300" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M24 21c-4-5-10-6-13-3m13 3c4-5 10-6 13-3m-13 3c-2-6-6-9-9-8m9 8c2-6 6-9 9-8" className="stroke-blue-500" strokeWidth="2" strokeLinecap="round" fill="none" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" className="w-11 h-11 shrink-0" aria-hidden="true">
      <rect x="4" y="6" width="40" height="36" rx="10" className="fill-teal-50 dark:fill-teal-950/50 stroke-teal-400/60" strokeWidth="1.5" />
      <path d="M9 28c4-3 8 3 12 0s8 3 12 0 4 1.5 6 0" className="stroke-teal-500" strokeWidth="2.5" strokeLinecap="round" fill="none" />
      <path d="M9 34c4-3 8 3 12 0s8 3 12 0 4 1.5 6 0" className="stroke-teal-600/70 dark:stroke-teal-400/70" strokeWidth="2.2" strokeLinecap="round" fill="none" />
    </svg>
  );
};

const getShortSensorLabel = (sensor: string, label: string | undefined, lang: 'ua' | 'en'): string => {
  if (label?.trim()) return label.trim();
  const match = sensor.match(/№\s*(\d+)/i) || sensor.match(/(\d+)/);
  return match ? (lang === 'en' ? `Sensor #${match[1]}` : `Датчик №${match[1]}`) : sensor;
};

const QuickSetupWizard: React.FC<QuickSetupWizardProps> = ({
  isOpen,
  onClose,
  enterpriseId,
  enterpriseName,
  enterpriseLocation,
  onOpenEnterprises,
  sensorColumns,
  selectedSensors,
  sensorLabels,
  preIrrigationThresholds,
  sensorCalibrations,
  unconfiguredSensors,
  initialSensor = null,
  initialStep = null,
  resumeDraft = null,
  latestData,
  onApplyConfig,
  onSwitchToPro,
  onCompleteRedirect,
  isDemoMode = false,
  sharedFarms = [],
  sharedFields = [],
  sharedSeasons = [],
  sharedSyncUnavailable = false,
  preferredSharedFarmId,
  onCreateSharedField,
  onCreateSharedSeason,
}) => {
  const { lang, t } = useLanguage();
  const [draft, setDraft] = useState<QuickSetupDraft | null>(null);
  const [hasEdited, setHasEdited] = useState(false);
  const [showLocationEditor, setShowLocationEditor] = useState(false);
  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Initialize draft when opening wizard
  useEffect(() => {
    if (!isOpen) {
      document.body.style.overflow = 'unset';
      return;
    }
    document.body.style.overflow = 'hidden';
    setSaveError(null);
    setIsSaving(false);
    setGpsError(null);
    setShowLocationEditor(false);

    const targetSensor =
      (resumeDraft && sensorColumns.includes(resumeDraft.sensorKey) && resumeDraft.sensorKey) ||
      (initialSensor && sensorColumns.includes(initialSensor) && initialSensor) ||
      unconfiguredSensors[0] ||
      selectedSensors[0] ||
      sensorColumns[0] ||
      '';

    if (!targetSensor) {
      setDraft(null);
      return;
    }

    if (resumeDraft && resumeDraft.sensorKey === targetSensor) {
      setDraft(initialStep ? { ...resumeDraft, step: initialStep } : resumeDraft);
      setHasEdited(true);
      return;
    }

    const storedDraft = loadQuickSetupDraft(enterpriseId, targetSensor);
    if (storedDraft) {
      setDraft(initialStep ? { ...storedDraft, step: initialStep } : storedDraft);
      setHasEdited(true);
      return;
    }

    const initial = buildQuickSetupDraftFromStation({
      sensorKey: targetSensor,
      calibration: sensorCalibrations[targetSensor],
      label: sensorLabels[targetSensor],
      enterpriseLocation,
      isNewUnconfigured: unconfiguredSensors.includes(targetSensor),
    });
    setDraft(initialStep ? { ...initial, step: initialStep } : initial);
    setHasEdited(false);

    return () => {
      document.body.style.overflow = 'unset';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialSensor, initialStep, resumeDraft, enterpriseId]);

  const updateDraft = (updater: (prev: QuickSetupDraft) => QuickSetupDraft) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = { ...updater(prev), updatedAt: Date.now() };
      saveQuickSetupDraft(enterpriseId, next);
      return next;
    });
    setHasEdited(true);
    setSaveError(null);
  };

  const handleSelectDifferentStation = (nextSensorKey: string) => {
    if (!draft || nextSensorKey === draft.sensorKey) return;
    const savedForNext = loadQuickSetupDraft(enterpriseId, nextSensorKey);
    const nextDraft =
      savedForNext ||
      buildQuickSetupDraftFromStation({
        sensorKey: nextSensorKey,
        calibration: sensorCalibrations[nextSensorKey],
        label: sensorLabels[nextSensorKey],
        enterpriseLocation,
        isNewUnconfigured: unconfiguredSensors.includes(nextSensorKey),
      });
    setDraft({
      ...nextDraft,
      step: draft.step,
    });
    setShowLocationEditor(false);
    setGpsError(null);
    setSaveError(null);
  };

  const handleCloseModal = () => {
    if (draft && hasEdited) {
      saveQuickSetupDraft(enterpriseId, draft);
    }
    onClose();
  };

  const currentBundle: StationConfigBundle = useMemo(
    () => ({
      selectedSensors,
      sensorLabels,
      preIrrigationThresholds,
      sensorCalibrations,
    }),
    [selectedSensors, sensorLabels, preIrrigationThresholds, sensorCalibrations]
  );

  const handleSwitchModeToPro = (targetProStep?: WizardStep) => {
    if (!draft) {
      onSwitchToPro(currentBundle, sensorColumns[0] || '', targetProStep);
      return;
    }
    const merged = applyQuickSetupToStationConfig(draft, currentBundle);
    saveQuickSetupDraft(enterpriseId, draft);
    onSwitchToPro(merged, draft.sensorKey, targetProStep);
  };

  const handleFinishAndStart = async () => {
    if (!draft || isSaving) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const merged = applyQuickSetupToStationConfig(draft, currentBundle);
      await onApplyConfig(merged);
      clearQuickSetupDraft(enterpriseId, draft.sensorKey);
      onClose();
      onCompleteRedirect?.();
    } catch (err) {
      console.error('Quick setup save failed:', err);
      setSaveError(
        t(
          'Не вдалося зберегти налаштування. Перевірте інтернет-з’єднання та спробуйте ще раз.',
          'Could not save configuration. Please check your internet connection and try again.'
        )
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleRequestGps = () => {
    if (!navigator.geolocation) {
      setGpsError(
        t(
          'Ваш браузер не підтримує визначення геолокації. Оберіть місто або введіть координати.',
          'Geolocation is not supported in this browser. Pick a city or enter coordinates.'
        )
      );
      return;
    }
    setIsLocatingGps(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lon = Number(pos.coords.longitude.toFixed(5));
        updateDraft((prev) => ({
          ...prev,
          locationMode: 'gps',
          locationLat: lat,
          locationLon: lon,
          locationLabel: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
        }));
        setIsLocatingGps(false);
      },
      () => {
        setGpsError(
          t(
            'Не вдалося визначити координати. Дозвольте доступ до геолокації або оберіть населений пункт.',
            'Could not determine your location. Allow location access or choose a nearby city.'
          )
        );
        setIsLocatingGps(false);
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  const stepMeta: Array<{ step: QuickSetupStep; title: string }> = [
    { step: 1, title: t('Про поле', 'Field info') },
    { step: 2, title: t('Культура', 'Crop') },
    { step: 3, title: t('Тип ґрунту', 'Soil type') },
    { step: 4, title: t('Зрошення', 'Irrigation') },
    { step: 5, title: t('Станція', 'Station') },
    { step: 6, title: t('Підсумок', 'Summary') },
  ];

  const capabilities = useMemo(() => {
    if (!draft) return null;
    return buildQuickSetupCapabilities(draft, sensorCalibrations[draft.sensorKey], lang);
  }, [draft, sensorCalibrations, lang]);

  if (!isOpen) return null;

  const activeStep: QuickSetupStep = draft?.step ?? 1;
  const activeCrop = draft ? getCropById(draft.cropId) : CROPS_DATABASE[0];
  const isNursery = Boolean(draft && draft.cultivationType === 'greenhouse' && draft.isNurseryMode);
  const autoStage =
    draft && draft.plantingDate.trim()
      ? computeAutoGrowthStage({
          crop: activeCrop,
          isNurseryMode: isNursery,
          plantingDate: draft.plantingDate.trim(),
        })
      : null;
  const availableStages = getStagesForContext(activeCrop, isNursery);
  const defaultVegDays = getDefaultVegetationDaysForContext(activeCrop, isNursery);

  const selectedSoilRef =
    draft && draft.soilChoice !== 'unknown'
      ? getSoilTypeById(draft.soilChoice === 'other' ? draft.otherSoilId : draft.soilChoice)
      : null;

  const existingCalibrationForTarget = draft ? sensorCalibrations[draft.sensorKey] : undefined;
  const hasVerifiedCalibration = Boolean(existingCalibrationForTarget?.agronomicPoints?.verified);
  const effectiveAreaNum = draft
    ? Number(
        (draft.isSplitIntoSectors ? draft.sectorAreaHa || draft.fieldAreaHa : draft.fieldAreaHa)
          .trim()
          .replace(',', '.')
      )
    : NaN;
  const validAreaForCalc =
    Number.isFinite(effectiveAreaNum) && effectiveAreaNum > 0 ? effectiveAreaNum : undefined;

  const dripPreview =
    draft && draft.irrigationMethod === 'drip' && draft.flowInputMode === 'drip_tape'
      ? calculateDripSystemFlow(
          Number(draft.emitterFlowLh.replace(',', '.')),
          Number(draft.emitterSpacingM.replace(',', '.')),
          Number(draft.lineSpacingM.replace(',', '.')),
          validAreaForCalc
        )
      : { flowM3HaH: null, flowM3H: null };

  const currentStepTitle = stepMeta.find((s) => s.step === activeStep)?.title || '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('Швидке налаштування поля', 'Quick field setup')}
    >
      <div className="w-full sm:max-w-2xl max-h-[96dvh] sm:max-h-[92vh] bg-white dark:bg-gray-900 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-gray-200 dark:border-gray-800 flex flex-col overflow-hidden">
        {/* Top Header + Quick/Pro Mode Switcher */}
        <header className="shrink-0 px-4 sm:px-6 pt-4 pb-3 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-emerald-600 dark:bg-emerald-500 text-white flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-black text-gray-900 dark:text-white tracking-tight truncate">
                  {t('Налаштування поля', 'Field setup')}
                </h2>
                <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                  <span className="truncate">{enterpriseName}</span>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      handleCloseModal();
                      onOpenEnterprises();
                    }}
                    className="inline-flex items-center gap-1 font-bold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    <Building2 className="w-3 h-3" />
                    {t('Змінити таблицю', 'Switch sheet')}
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCloseModal}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-800 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors shrink-0"
              aria-label={t('Закрити', 'Close')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Segmented Mode Switcher: Quick vs Pro */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div
              className="inline-flex items-center p-1 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200/80 dark:border-gray-700/80 w-full sm:w-auto"
              role="tablist"
              aria-label={t('Режим налаштування', 'Setup mode')}
            >
              <button
                type="button"
                role="tab"
                aria-selected="true"
                className="flex-1 sm:flex-none min-h-[38px] px-3.5 py-1.5 rounded-lg bg-white dark:bg-gray-900 text-emerald-700 dark:text-emerald-400 font-bold text-xs shadow-sm whitespace-nowrap transition-colors"
              >
                {t('Швидке налаштування', 'Quick setup')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected="false"
                onClick={() => handleSwitchModeToPro()}
                className="flex-1 sm:flex-none min-h-[38px] px-3.5 py-1.5 rounded-lg text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white font-semibold text-xs whitespace-nowrap transition-colors inline-flex items-center justify-center gap-1.5"
              >
                <Sliders className="w-3.5 h-3.5" />
                {t('Професійне', 'Professional')}
              </button>
            </div>

            {draft && sensorColumns.length > 1 && (
              <div className="flex items-center gap-1.5 text-xs w-full sm:w-auto justify-between sm:justify-end">
                <span className="text-gray-500 dark:text-gray-400 font-semibold shrink-0">
                  {t('Станція:', 'Station:')}
                </span>
                <select
                  value={draft.sensorKey}
                  onChange={(e) => handleSelectDifferentStation(e.target.value)}
                  className="min-h-[38px] px-2.5 py-1 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40 max-w-[200px]"
                  aria-label={t('Обрати станцію', 'Select station')}
                >
                  {sensorColumns.map((s) => (
                    <option key={s} value={s}>
                      {getShortSensorLabel(s, sensorLabels[s], lang)}
                      {unconfiguredSensors.includes(s) ? ` (${t('нова', 'new')})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Step Progress Bar */}
          {draft && (
            <div className="space-y-1.5 pt-0.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-gray-900 dark:text-white">
                  {t(`Крок ${activeStep} із ${TOTAL_STEPS}`, `Step ${activeStep} of ${TOTAL_STEPS}`)}
                  <span className="text-gray-400 dark:text-gray-500 font-medium">
                    {' · '}
                    {currentStepTitle}
                  </span>
                </span>
                <span className="text-gray-500 dark:text-gray-400 font-semibold tabular-nums">
                  {Math.round((activeStep / TOTAL_STEPS) * 100)}%
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {stepMeta.map((item) => {
                  const isDone = item.step < activeStep;
                  const isCurrent = item.step === activeStep;
                  return (
                    <button
                      key={item.step}
                      type="button"
                      onClick={() => updateDraft((prev) => ({ ...prev, step: item.step }))}
                      className={`h-2 rounded-full transition-colors ${
                        isCurrent
                          ? 'bg-emerald-600 dark:bg-emerald-400'
                          : isDone
                            ? 'bg-emerald-400/70 dark:bg-emerald-600'
                            : 'bg-gray-200 dark:bg-gray-700'
                      }`}
                      title={`${item.step}. ${item.title}`}
                      aria-label={`${item.step}. ${item.title}`}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </header>

        {/* Scrollable Step Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
          {!draft || sensorColumns.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-gray-100 dark:bg-gray-800 text-gray-500 flex items-center justify-center">
                <Radio className="w-7 h-7" />
              </div>
              <p className="text-sm font-bold text-gray-800 dark:text-gray-200">
                {t(
                  'У підключеній Google Таблиці поки не знайдено станцій.',
                  'No stations found in the connected Google Sheet yet.'
                )}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm mx-auto">
                {t(
                  'Дочекайтеся перших показників датчиків або перевірте підключену таблицю господарства.',
                  'Wait for the first sensor readings or check your connected farm spreadsheet.'
                )}
              </p>
            </div>
          ) : (
            <>
              {/* ============================================================
                  STEP 1 — FIELD INFORMATION
              ============================================================ */}
              {activeStep === 1 && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-lg font-black text-gray-900 dark:text-white">
                      {t('Розкажіть про ваше поле', 'Tell us about your field')}
                    </h3>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                      {t(
                        'Оберіть наявне поле вашого господарства або створіть нове — усі збережені параметри підставляться автоматично.',
                        'Pick an existing farm field or create a new one — saved field details fill in automatically.'
                      )}
                    </p>
                  </div>

                  {/* Harvest Consulting Shared Field Picker */}
                  {onCreateSharedField && (
                    <SharedFieldPicker
                      isDemoMode={isDemoMode}
                      isUnavailable={sharedSyncUnavailable}
                      sharedFarms={sharedFarms}
                      sharedFields={sharedFields}
                      sharedSeasons={sharedSeasons}
                      activeLink={draft.sharedFieldLink}
                      preferredFarmId={preferredSharedFarmId}
                      defaultFarmName={enterpriseName}
                      allCalibrations={sensorCalibrations}
                      stationContext={{
                        sensorKey: draft.sensorKey,
                        stationLabel: draft.fieldName || sensorLabels[draft.sensorKey],
                        calibration: sensorCalibrations[draft.sensorKey],
                        areaHa: validAreaForCalc,
                        cropId: draft.cropId,
                        hybridName: draft.hybridName,
                        plantingDate: draft.plantingDate,
                        cultivationType: draft.cultivationType,
                        soilTypeId:
                          draft.soilChoice === 'unknown'
                            ? undefined
                            : draft.soilChoice === 'other'
                              ? draft.otherSoilId
                              : draft.soilChoice,
                        irrigationMethod: draft.irrigationMethod,
                        lat: draft.locationLat,
                        lon: draft.locationLon,
                        region: draft.locationLabel,
                      }}
                      onSelectExistingField={(field, season) => {
                        updateDraft((prev) => {
                          const mappedCrop = season
                            ? mapSharedCropTypeToSmartCropId(season.cropType).cropId
                            : prev.cropId;
                          const cropDef = getCropById(mappedCrop);
                          const nextCultivation: CultivationType =
                            field.cultivationType === 'greenhouse' ? 'greenhouse' : 'open_field';
                          const nextIsNursery =
                            nextCultivation === 'greenhouse' ? prev.isNurseryMode : false;
                          const nextPlanting = season?.plantingDate || prev.plantingDate;
                          const computedStage = nextPlanting
                            ? computeAutoGrowthStage({
                                crop: cropDef,
                                isNurseryMode: nextIsNursery,
                                plantingDate: nextPlanting,
                              })?.stage.id
                            : getCropStageById(cropDef, undefined, nextIsNursery).id;

                          const mappedSoil = mapSharedSoilTypeToSmartSoilId(field.soilType);
                          let nextSoilChoice = prev.soilChoice;
                          let nextOtherSoil = prev.otherSoilId;
                          if (mappedSoil) {
                            if ((CORE_QUICK_SOIL_IDS as readonly string[]).includes(mappedSoil)) {
                              nextSoilChoice = mappedSoil as QuickSoilChoice;
                            } else {
                              nextSoilChoice = 'other';
                              nextOtherSoil = mappedSoil;
                            }
                          }

                          const mappedMethod = mapSharedIrrigationTypeToSmartMethod(
                            field.irrigationType
                          );
                          const hasCoords =
                            typeof field.latitude === 'number' &&
                            typeof field.longitude === 'number';

                          return {
                            ...prev,
                            fieldName: field.fieldName,
                            fieldAreaHa:
                              field.areaHa > 0 ? String(field.areaHa) : prev.fieldAreaHa,
                            cultivationType: nextCultivation,
                            isNurseryMode: nextIsNursery,
                            ...(hasCoords
                              ? {
                                  locationMode: 'coords' as const,
                                  locationLat: field.latitude!,
                                  locationLon: field.longitude!,
                                  locationLabel: field.region || field.fieldName,
                                }
                              : {}),
                            cropId: mappedCrop,
                            hybridName: season?.hybridName || '',
                            seasonYear: season?.year || prev.seasonYear,
                            plantingDate: nextPlanting || '',
                            stageId: computedStage || prev.stageId,
                            soilChoice: nextSoilChoice,
                            otherSoilId: nextOtherSoil,
                            irrigationMethod: mappedMethod || prev.irrigationMethod,
                            sharedFieldLink: {
                              sharedFarmId: field.farmId,
                              sharedFieldId: field.id,
                              ...(season
                                ? {
                                    sharedSeasonId: season.seasonId,
                                    sharedSeasonYear: season.year,
                                  }
                                : {}),
                              ...(season?.hybridName ? { hybridName: season.hybridName } : {}),
                            },
                          };
                        });
                      }}
                      onCreateSharedField={onCreateSharedField}
                      onCreateSharedSeason={onCreateSharedSeason}
                      onUnlinkField={() =>
                        updateDraft((prev) => ({ ...prev, sharedFieldLink: undefined }))
                      }
                    />
                  )}

                  {/* Field Name & Area */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div className="sm:col-span-2 space-y-1.5">
                      <label
                        htmlFor="quick-field-name"
                        className="block text-sm font-bold text-gray-800 dark:text-gray-200"
                      >
                        {t('Назва поля', 'Field name')}
                      </label>
                      <input
                        id="quick-field-name"
                        type="text"
                        value={draft.fieldName}
                        onChange={(e) =>
                          updateDraft((prev) => ({ ...prev, fieldName: e.target.value }))
                        }
                        placeholder={getShortSensorLabel(draft.sensorKey, undefined, lang)}
                        className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border border-gray-300 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800 text-base font-bold text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="quick-field-area"
                        className="block text-sm font-bold text-gray-800 dark:text-gray-200"
                      >
                        {t('Площа, га', 'Area, ha')}
                      </label>
                      <input
                        id="quick-field-area"
                        type="number"
                        inputMode="decimal"
                        min="0.001"
                        max="10000"
                        step="0.1"
                        value={draft.fieldAreaHa}
                        onChange={(e) =>
                          updateDraft((prev) => ({ ...prev, fieldAreaHa: e.target.value }))
                        }
                        placeholder={t('напр. 2.5', 'e.g. 2.5')}
                        className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border border-gray-300 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800 text-base font-bold text-gray-900 dark:text-white tabular-nums placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  {/* Cultivation Type */}
                  <div className="space-y-2">
                    <span className="block text-sm font-bold text-gray-800 dark:text-gray-200">
                      {t('Де росте культура?', 'Where is the crop grown?')}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {(
                        [
                          {
                            id: 'open_field' as CultivationType,
                            title: t('Поле', 'Open field'),
                            desc: t(
                              'Відкритий ґрунт · враховуємо дощі та погоду',
                              'Outdoor field · includes rainfall and weather'
                            ),
                            icon: Sun,
                          },
                          {
                            id: 'greenhouse' as CultivationType,
                            title: t('Теплиця', 'Greenhouse'),
                            desc: t(
                              'Закритий ґрунт · без зовнішніх опадів',
                              'Covered structure · excludes outdoor rain'
                            ),
                            icon: Sprout,
                          },
                          {
                            id: 'orchard' as CultivationType,
                            title: t('Сад', 'Orchard'),
                            desc: t(
                              'Багаторічні плодові з крапельним поливом',
                              'Perennial fruit trees with drip irrigation'
                            ),
                            icon: TreePine,
                          },
                        ] as const
                      ).map((opt) => {
                        const active = draft.cultivationType === opt.id;
                        const Icon = opt.icon;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateDraft((prev) => ({
                                ...prev,
                                cultivationType: opt.id,
                                isNurseryMode: opt.id === 'greenhouse' ? prev.isNurseryMode : false,
                                cropId:
                                  opt.id === 'orchard'
                                    ? isOrchardCropId(prev.cropId)
                                      ? prev.cropId
                                      : 'apple'
                                    : isOrchardCropId(prev.cropId)
                                      ? CROPS_DATABASE[0].id
                                      : prev.cropId,
                                irrigationMethod:
                                  opt.id === 'orchard' ? 'drip' : prev.irrigationMethod,
                              }))
                            }
                            className={`min-h-[76px] p-4 rounded-2xl border-2 text-left flex items-start gap-3 transition-all active:scale-[0.99] ${
                              active
                                ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35'
                                : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50 hover:border-gray-300 dark:hover:border-gray-600'
                            }`}
                          >
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                active
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'
                              }`}
                            >
                              <Icon className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-black text-gray-900 dark:text-white">
                                {opt.title}
                              </div>
                              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 leading-snug">
                                {opt.desc}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {draft.cultivationType === 'greenhouse' && (
                      <label className="flex items-center gap-3 p-3.5 rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/50 cursor-pointer min-h-[48px]">
                        <input
                          type="checkbox"
                          checked={draft.isNurseryMode}
                          onChange={(e) =>
                            updateDraft((prev) => ({ ...prev, isNurseryMode: e.target.checked }))
                          }
                          className="w-5 h-5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                          {t(
                            'Це розсадник (касети / стаканчики для розсади)',
                            'This is a nursery (seedling trays / pots)'
                          )}
                        </span>
                      </label>
                    )}
                  </div>

                  {/* Field Location (Reuses existing location, progressive disclosure) */}
                  <div className="rounded-2xl border border-gray-200 dark:border-gray-700/90 bg-gray-50/70 dark:bg-gray-800/40 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <MapPin className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                            {t('Розташування для прогнозу погоди', 'Location for weather forecast')}
                          </div>
                          <div className="text-sm font-black text-gray-900 dark:text-white truncate">
                            {draft.locationMode === 'farm_default'
                              ? `${getLocalizedCityName(enterpriseLocation.label, lang)} (${t('господарство', 'farm')})`
                              : getLocalizedCityName(draft.locationLabel, lang)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowLocationEditor((v) => !v)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-700 dark:text-gray-200 hover:border-emerald-500 inline-flex items-center gap-1 shrink-0"
                      >
                        {showLocationEditor ? t('Готово', 'Done') : t('Змінити', 'Change')}
                        {showLocationEditor ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {showLocationEditor && (
                      <div className="pt-2 border-t border-gray-200/80 dark:border-gray-700/80 space-y-3">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((prev) => ({
                                ...prev,
                                locationMode: 'farm_default',
                                locationLat: enterpriseLocation.lat,
                                locationLon: enterpriseLocation.lon,
                                locationLabel: enterpriseLocation.label,
                              }))
                            }
                            className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                              draft.locationMode === 'farm_default'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-700'
                            }`}
                          >
                            {t('Як у господарства', 'Use farm location')}
                          </button>

                          <button
                            type="button"
                            disabled={isLocatingGps}
                            onClick={handleRequestGps}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 inline-flex items-center gap-1.5 disabled:opacity-60"
                          >
                            {isLocatingGps ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Crosshair className="w-3.5 h-3.5" />
                            )}
                            {t('Визначити по GPS', 'Use GPS')}
                          </button>
                        </div>

                        {gpsError && (
                          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                            {gpsError}
                          </p>
                        )}

                        <div className="space-y-1.5">
                          <span className="block text-xs font-semibold text-gray-500 dark:text-gray-400">
                            {t('Або оберіть найближче місто', 'Or pick a nearby city')}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_SETUP_CITIES.map((city) => {
                              const isSelected =
                                draft.locationMode === 'city' && draft.locationLabel === city.label;
                              return (
                                <button
                                  key={city.label}
                                  type="button"
                                  onClick={() =>
                                    updateDraft((prev) => ({
                                      ...prev,
                                      locationMode: 'city',
                                      locationLat: city.lat,
                                      locationLon: city.lon,
                                      locationLabel: city.label,
                                    }))
                                  }
                                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                                    isSelected
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-700 hover:border-emerald-400'
                                  }`}
                                >
                                  {getLocalizedCityName(city.label, lang)}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                              {t('Широта (Lat)', 'Latitude')}
                            </label>
                            <input
                              type="number"
                              inputMode="decimal"
                              step="0.0001"
                              value={draft.locationLat ?? ''}
                              onChange={(e) => {
                                const val = e.target.value === '' ? null : Number(e.target.value);
                                updateDraft((prev) => ({
                                  ...prev,
                                  locationMode: 'coords',
                                  locationLat: val,
                                  locationLabel:
                                    val !== null && prev.locationLon !== null
                                      ? `${val.toFixed(4)}, ${prev.locationLon.toFixed(4)}`
                                      : prev.locationLabel,
                                }));
                              }}
                              className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-bold tabular-nums text-gray-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-500 dark:text-gray-400 mb-1">
                              {t('Довгота (Lon)', 'Longitude')}
                            </label>
                            <input
                              type="number"
                              inputMode="decimal"
                              step="0.0001"
                              value={draft.locationLon ?? ''}
                              onChange={(e) => {
                                const val = e.target.value === '' ? null : Number(e.target.value);
                                updateDraft((prev) => ({
                                  ...prev,
                                  locationMode: 'coords',
                                  locationLon: val,
                                  locationLabel:
                                    prev.locationLat !== null && val !== null
                                      ? `${prev.locationLat.toFixed(4)}, ${val.toFixed(4)}`
                                      : prev.locationLabel,
                                }));
                              }}
                              className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-bold tabular-nums text-gray-900 dark:text-white"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ============================================================
                  STEP 2 — CROP & PLANTING DATE
              ============================================================ */}
              {activeStep === 2 && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-lg font-black text-gray-900 dark:text-white">
                      {t('Яку культуру вирощуєте?', 'Which crop are you growing?')}
                    </h3>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                      {t(
                        'Програма сама підставить стандартні норми водоспоживання та глибину коренів для обраної культури.',
                        'Standard water use and root depth parameters are filled automatically for your crop.'
                      )}
                    </p>
                  </div>

                  {draft.cultivationType === 'orchard' ? (
                    <OrchardConfigSection
                      section="passport_phenology"
                      compact
                      cropId={draft.cropId}
                      onSelectOrchardCrop={(nextCropId) =>
                        updateDraft((prev) => ({
                          ...prev,
                          cropId: nextCropId,
                          orchard: {
                            ...(prev.orchard || {}),
                            manualPhaseId: undefined,
                          },
                        }))
                      }
                      orchard={draft.orchard || {}}
                      onChangeOrchard={(patch) =>
                        updateDraft((prev) => ({
                          ...prev,
                          orchard: {
                            ...(prev.orchard || {}),
                            ...patch,
                          },
                        }))
                      }
                      areaHa={
                        Number.isFinite(Number((draft.isSplitIntoSectors ? draft.sectorAreaHa || draft.fieldAreaHa : draft.fieldAreaHa).replace(',', '.')))
                          ? Number((draft.isSplitIntoSectors ? draft.sectorAreaHa || draft.fieldAreaHa : draft.fieldAreaHa).replace(',', '.')) || undefined
                          : undefined
                      }
                    />
                  ) : (
                    <>
                      {/* Crop Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {getAllCrops().map((crop) => {
                          const active = draft.cropId === crop.id;
                          return (
                            <button
                              key={crop.id}
                              type="button"
                              onClick={() => {
                                const nextStage = getCropStageById(crop, undefined, isNursery).id;
                                updateDraft((prev) => ({
                                  ...prev,
                                  cropId: crop.id,
                                  stageId: nextStage,
                                }));
                              }}
                              className={`min-h-[54px] px-3.5 py-3 rounded-2xl border-2 text-left flex items-center justify-between gap-2 transition-all active:scale-[0.98] ${
                                active
                                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                                  : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50 text-gray-800 dark:text-gray-200 hover:border-gray-300 dark:hover:border-gray-600'
                              }`}
                            >
                              <span className="text-sm font-bold leading-tight">
                                {getLocalizedCropName(crop.id, lang)}
                              </span>
                              {active && (
                                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" strokeWidth={3} />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {/* Planting / Sowing Date */}
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="quick-planting-date"
                            className="text-sm font-bold text-gray-800 dark:text-gray-200"
                          >
                            {t('Дата висадки або посіву', 'Planting or sowing date')}
                          </label>
                          {draft.plantingDate && (
                            <button
                              type="button"
                              onClick={() => updateDraft((prev) => ({ ...prev, plantingDate: '' }))}
                              className="text-xs font-bold text-gray-500 hover:text-red-500"
                            >
                              {t('Очистити', 'Clear')}
                            </button>
                          )}
                        </div>

                        <input
                          id="quick-planting-date"
                          type="date"
                          value={draft.plantingDate}
                          onChange={(e) =>
                            updateDraft((prev) => ({ ...prev, plantingDate: e.target.value }))
                          }
                          className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border border-gray-300 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800 text-base font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                        />
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          {t(
                            'За датою система автоматично визначатиме фазу розвитку рослини.',
                            'The app automatically tracks the crop growth stage from this date.'
                          )}
                        </p>
                      </div>

                      {/* Automatic Stage Detection Feedback OR Optional Manual Stage */}
                      {autoStage ? (
                        <div className="p-4 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 space-y-1">
                          <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            {t('Фазу розвитку визначено автоматично', 'Growth stage detected automatically')}
                          </div>
                          <div className="text-sm font-black text-gray-900 dark:text-white">
                            {getLocalizedStageName(activeCrop.id, autoStage.stage.id, lang, isNursery)}
                          </div>
                          <p className="text-xs text-gray-600 dark:text-gray-300 tabular-nums">
                            {autoStage.isPrePlanting
                              ? t(
                                  `До висадки ще ${autoStage.daysUntilPlanting} дн. · стандартна вегетація ${autoStage.totalDays} дн.`,
                                  `${autoStage.daysUntilPlanting} days until planting · standard cycle ${autoStage.totalDays} days`
                                )
                              : t(
                                  `День ${autoStage.daysSincePlanting} із ${autoStage.totalDays} · стандартні параметри культури підставлено автоматично.`,
                                  `Day ${autoStage.daysSincePlanting} of ${autoStage.totalDays} · standard crop parameters applied automatically.`
                                )}
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <label
                            htmlFor="quick-stage-select"
                            className="block text-xs font-bold text-gray-600 dark:text-gray-300"
                          >
                            {t(
                              'Якщо дату висадки ще не знаєте — оберіть поточну фазу (необов’язково)',
                              'If planting date is unknown — select current stage (optional)'
                            )}
                          </label>
                          <select
                            id="quick-stage-select"
                            value={draft.stageId}
                            onChange={(e) =>
                              updateDraft((prev) => ({ ...prev, stageId: e.target.value }))
                            }
                            className="w-full min-h-[46px] px-3.5 py-2 rounded-2xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                          >
                            {availableStages.map((st) => (
                              <option key={st.id} value={st.id}>
                                {getLocalizedStageName(activeCrop.id, st.id, lang, isNursery)}
                              </option>
                            ))}
                          </select>
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            {t(
                              `Стандартна тривалість вегетації: ${defaultVegDays} днів. Агроном може уточнити всі коефіцієнти у професійних налаштуваннях.`,
                              `Standard cycle: ${defaultVegDays} days. An agronomist can customize all coefficients in Professional settings.`
                            )}
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* ============================================================
                  STEP 3 — SOIL TYPE
              ============================================================ */}
              {activeStep === 3 && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-lg font-black text-gray-900 dark:text-white">
                      {t('Який ґрунт на цьому полі?', 'What soil is in this field?')}
                    </h3>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                      {t(
                        'Від типу ґрунту залежить, скільки вологи він утримує після поливу.',
                        'Soil type determines how much usable water your field holds after irrigation.'
                      )}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        {
                          id: 'sand' as QuickSoilChoice,
                          title: t('Піщаний', 'Sandy'),
                          desc: t(
                            'Легкий, швидко пропускає воду і швидко підсихає',
                            'Light, drains fast and dries quickly'
                          ),
                        },
                        {
                          id: 'sandy_loam' as QuickSoilChoice,
                          title: t('Супіщаний', 'Sandy loam'),
                          desc: t(
                            'Легкий ґрунт із помірним запасом вологи',
                            'Light texture with moderate water retention'
                          ),
                        },
                        {
                          id: 'loam' as QuickSoilChoice,
                          title: t('Суглинковий', 'Loam'),
                          desc: t(
                            'Найпоширеніший, добре утримує воду і повітря',
                            'Balanced soil holding water and air well'
                          ),
                        },
                        {
                          id: 'clay_loam' as QuickSoilChoice,
                          title: t('Важкосуглинковий', 'Clay loam'),
                          desc: t(
                            'Щільніший ґрунт, повільніше віддає вологу',
                            'Denser soil that dries more slowly'
                          ),
                        },
                        {
                          id: 'clay' as QuickSoilChoice,
                          title: t('Глинистий', 'Clay'),
                          desc: t(
                            'Важкий, довго тримає воду, ризик перезволоження',
                            'Heavy soil holding lots of water, slower drainage'
                          ),
                        },
                        {
                          id: 'other' as QuickSoilChoice,
                          title: t('Інший тип ґрунту', 'Other soil type'),
                          desc: t(
                            'Торф’яний субстрат, пилуватий суглинок тощо',
                            'Peat mix, silt loam, or other substrate'
                          ),
                        },
                        {
                          id: 'unknown' as QuickSoilChoice,
                          title: t('Не знаю', "I don't know"),
                          desc: t(
                            'Працювати у відносному режимі без припущень щодо ґрунту',
                            'Start in relative mode without guessing soil type'
                          ),
                        },
                      ] as const
                    ).map((soil) => {
                      const active = draft.soilChoice === soil.id;
                      return (
                        <button
                          key={soil.id}
                          type="button"
                          onClick={() => {
                            const refObj =
                              soil.id === 'other'
                                ? getSoilTypeById(draft.otherSoilId)
                                : soil.id !== 'unknown'
                                  ? getSoilTypeById(soil.id)
                                  : null;
                            updateDraft((prev) => ({
                              ...prev,
                              soilChoice: soil.id,
                              interpretationMode:
                                soil.id === 'unknown' ? 'relative' : prev.interpretationMode,
                              ...(refObj && !prev.useLabSoilAnalysis
                                ? {
                                    labPwp: String(refObj.thresholds.pwp),
                                    labFc: String(refObj.thresholds.fc),
                                    labSat: String(refObj.thresholds.sat),
                                  }
                                : {}),
                            }));
                          }}
                          className={`min-h-[76px] p-3.5 rounded-2xl border-2 text-left flex items-center gap-3 transition-all active:scale-[0.99] ${
                            active
                              ? 'border-emerald-500 bg-emerald-50/75 dark:bg-emerald-950/35'
                              : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50 hover:border-gray-300 dark:hover:border-gray-600'
                          } ${soil.id === 'unknown' ? 'sm:col-span-2' : ''}`}
                        >
                          <SoilIllustration kind={soil.id} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-black text-gray-900 dark:text-white">
                                {soil.title}
                              </span>
                              {active && (
                                <Check
                                  className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                                  strokeWidth={3}
                                />
                              )}
                            </div>
                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 leading-snug">
                              {soil.desc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Other soil sub-selector */}
                  {draft.soilChoice === 'other' && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="quick-other-soil"
                        className="block text-xs font-bold text-gray-700 dark:text-gray-300"
                      >
                        {t('Оберіть конкретний тип із довідника', 'Select specific soil from catalog')}
                      </label>
                      <select
                        id="quick-other-soil"
                        value={draft.otherSoilId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          const refObj = getSoilTypeById(nextId);
                          updateDraft((prev) => ({
                            ...prev,
                            otherSoilId: nextId,
                            ...(!prev.useLabSoilAnalysis
                              ? {
                                  labPwp: String(refObj.thresholds.pwp),
                                  labFc: String(refObj.thresholds.fc),
                                  labSat: String(refObj.thresholds.sat),
                                }
                              : {}),
                          }));
                        }}
                        className="w-full min-h-[46px] px-3.5 py-2 rounded-2xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white"
                      >
                        {OTHER_SOIL_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {getLocalizedSoilName(opt.id, lang, true)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Unknown soil honest explanation */}
                  {draft.soilChoice === 'unknown' ? (
                    <div className="p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-start gap-3">
                      <Info className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1 leading-relaxed">
                        <p className="font-bold">
                          {t(
                            'Програма не буде вгадувати тип ґрунту замість вас.',
                            'The app will not guess your soil type silently.'
                          )}
                        </p>
                        <p>
                          {t(
                            'Ви зможете одразу контролювати вологість у відносному режимі (0–100), а уточнити тип ґрунту — у будь-який момент пізніше.',
                            'You can monitor moisture right away in relative mode (0–100) and specify your soil type anytime later.'
                          )}
                        </p>
                      </div>
                    </div>
                  ) : (
                    selectedSoilRef && (
                      <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40 p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                            <span className="font-bold text-gray-900 dark:text-white">
                              {draft.useLabSoilAnalysis
                                ? t('Власні дані аналізу ґрунту:', 'Custom soil analysis values:')
                                : t('Орієнтовні довідникові параметри:', 'Indicative reference parameters:')}
                            </span>{' '}
                            <span className="tabular-nums font-semibold">
                              FC {draft.useLabSoilAnalysis ? draft.labFc : selectedSoilRef.thresholds.fc}% · PWP{' '}
                              {draft.useLabSoilAnalysis ? draft.labPwp : selectedSoilRef.thresholds.pwp}% · SAT{' '}
                              {draft.useLabSoilAnalysis ? draft.labSat : selectedSoilRef.thresholds.sat}%
                            </span>
                            {!draft.useLabSoilAnalysis && (
                              <span className="block text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">
                                {t(
                                  'Значення є орієнтовними, поки не підтверджені лабораторним аналізом ґрунту.',
                                  'Values are indicative until confirmed by laboratory soil analysis.'
                                )}
                              </span>
                            )}
                          </div>
                        </div>

                        <label className="flex items-center gap-2.5 cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            checked={draft.useLabSoilAnalysis}
                            onChange={(e) =>
                              updateDraft((prev) => ({
                                ...prev,
                                useLabSoilAnalysis: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
                            {t(
                              'Ввести результати лабораторного аналізу (FC, PWP, SAT)',
                              'Enter laboratory soil analysis (FC, PWP, SAT)'
                            )}
                          </span>
                        </label>

                        {draft.useLabSoilAnalysis && (
                          <div className="grid grid-cols-3 gap-2.5 pt-1">
                            {[
                              { key: 'labPwp' as const, label: 'PWP (%)' },
                              { key: 'labFc' as const, label: 'FC (%)' },
                              { key: 'labSat' as const, label: 'SAT (%)' },
                            ].map((item) => (
                              <div key={item.key}>
                                <label className="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">
                                  {item.label}
                                </label>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min="0"
                                  max="100"
                                  step="0.5"
                                  value={draft[item.key]}
                                  onChange={(e) =>
                                    updateDraft((prev) => ({
                                      ...prev,
                                      [item.key]: e.target.value,
                                    }))
                                  }
                                  className="w-full min-h-[42px] px-3 py-1.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-bold tabular-nums text-gray-900 dark:text-white"
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  )}
                </div>
              )}

              {/* ============================================================
                  STEP 4 — IRRIGATION SYSTEM
              ============================================================ */}
              {activeStep === 4 && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-lg font-black text-gray-900 dark:text-white">
                      {t('Яка система поливу на полі?', 'What irrigation system do you use?')}
                    </h3>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                      {t(
                        'Це допоможе розрахувати точний об’єм води та тривалість поливу.',
                        'This helps calculate total water volume and watering duration.'
                      )}
                    </p>
                  </div>

                  {/* Method Selection */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(
                      [
                        {
                          id: 'drip' as IrrigationMethod,
                          title: t('Краплинне', 'Drip'),
                          sub: t('ефективність ~90%', 'efficiency ~90%'),
                        },
                        {
                          id: 'sprinkler' as IrrigationMethod,
                          title: t('Дощування', 'Sprinkler'),
                          sub: t('ефективність ~75%', 'efficiency ~75%'),
                        },
                        {
                          id: 'surface' as IrrigationMethod,
                          title: t('Поверхневе', 'Surface'),
                          sub: t('ефективність ~60%', 'efficiency ~60%'),
                        },
                      ] as const
                    ).map((m) => {
                      const active = draft.irrigationMethod === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            updateDraft((prev) => ({
                              ...prev,
                              irrigationMethod: m.id,
                              flowInputMode:
                                m.id !== 'drip' && prev.flowInputMode === 'drip_tape'
                                  ? 'skip'
                                  : prev.flowInputMode,
                            }))
                          }
                          className={`min-h-[84px] p-3.5 rounded-2xl border-2 text-left flex sm:flex-col items-center sm:items-start gap-3 sm:gap-2 transition-all active:scale-[0.99] ${
                            active
                              ? 'border-emerald-500 bg-emerald-50/75 dark:bg-emerald-950/35'
                              : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50 hover:border-gray-300 dark:hover:border-gray-600'
                          }`}
                        >
                          <IrrigationMethodIllustration method={m.id} />
                          <div className="min-w-0">
                            <div className="text-sm font-black text-gray-900 dark:text-white">
                              {m.title}
                            </div>
                            <div className="text-xs text-gray-500 dark:text-gray-400">
                              {m.sub}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Area Distinction: Do NOT re-ask field area if already entered! */}
                  <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40 p-4 space-y-3">
                    {draft.fieldAreaHa.trim() ? (
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="text-gray-600 dark:text-gray-300 font-semibold">
                          {t('Площа поля з Кроку 1:', 'Field area from Step 1:')}
                        </span>
                        <span className="font-black text-gray-900 dark:text-white tabular-nums">
                          {draft.fieldAreaHa} {t('га', 'ha')}
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="quick-step4-area"
                          className="block text-xs font-bold text-gray-700 dark:text-gray-300"
                        >
                          {t(
                            'Площа поливу, га (необов’язково — можна вказати пізніше)',
                            'Irrigated area, ha (optional — can be added later)'
                          )}
                        </label>
                        <input
                          id="quick-step4-area"
                          type="number"
                          inputMode="decimal"
                          min="0.001"
                          step="0.1"
                          value={draft.fieldAreaHa}
                          onChange={(e) =>
                            updateDraft((prev) => ({ ...prev, fieldAreaHa: e.target.value }))
                          }
                          placeholder={t('напр. 2.5', 'e.g. 2.5')}
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-bold tabular-nums text-gray-900 dark:text-white"
                        />
                      </div>
                    )}

                    <label className="flex items-center gap-2.5 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={draft.isSplitIntoSectors}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            isSplitIntoSectors: e.target.checked,
                            sectorAreaHa:
                              e.target.checked && !prev.sectorAreaHa
                                ? prev.fieldAreaHa
                                : prev.sectorAreaHa,
                          }))
                        }
                        className="w-4 h-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
                        {t(
                          'Поле поливається частинами (окремими секторами)',
                          'Field is irrigated in parts (separate sectors)'
                        )}
                      </span>
                    </label>

                    {draft.isSplitIntoSectors && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div>
                          <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                            {t('Площа цього сектора, га', 'This sector area, ha')}
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0.001"
                            step="0.1"
                            value={draft.sectorAreaHa}
                            onChange={(e) =>
                              updateDraft((prev) => ({ ...prev, sectorAreaHa: e.target.value }))
                            }
                            placeholder={t('напр. 1.0', 'e.g. 1.0')}
                            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-bold tabular-nums text-gray-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                            {t('Назва або номер сектора', 'Sector name or ID')}
                          </label>
                          <input
                            type="text"
                            value={draft.sectorId}
                            onChange={(e) =>
                              updateDraft((prev) => ({ ...prev, sectorId: e.target.value }))
                            }
                            placeholder={t('напр. Сектор 1', 'e.g. Sector 1')}
                            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-bold text-gray-900 dark:text-white"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Flow Rate (Optional, Drip Tape Calculator shown ONLY when chosen) */}
                  <div className="space-y-3">
                    <div>
                      <span className="block text-sm font-bold text-gray-800 dark:text-gray-200">
                        {t(
                          'Продуктивність системи поливу (необов’язково)',
                          'Irrigation sector flow rate (optional)'
                        )}
                      </span>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                        {t(
                          'Потрібна лише для підказки, скільки годин має працювати полив.',
                          'Needed only to calculate how long to run your irrigation system.'
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: 'skip' as QuickFlowInputMode, label: t('Поки не знаю', "Don't know yet") },
                          { id: 'measured' as QuickFlowInputMode, label: t('Знаю витрату (м³/год)', 'Enter m³/h') },
                          ...(draft.irrigationMethod === 'drip'
                            ? [
                                {
                                  id: 'drip_tape' as QuickFlowInputMode,
                                  label: t('Розрахувати за стрічкою', 'Calculate from drip tape'),
                                },
                              ]
                            : []),
                        ] as const
                      ).map((opt) => {
                        const active = draft.flowInputMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              updateDraft((prev) => ({ ...prev, flowInputMode: opt.id }))
                            }
                            className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                              active
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-700 hover:border-emerald-400'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {draft.flowInputMode === 'measured' && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="quick-flow-m3h"
                          className="block text-xs font-bold text-gray-700 dark:text-gray-300"
                        >
                          {t('Сумарна продуктивність сектора, м³/год', 'Total sector flow rate, m³/h')}
                        </label>
                        <input
                          id="quick-flow-m3h"
                          type="number"
                          inputMode="decimal"
                          min="0.01"
                          step="0.5"
                          value={draft.flowM3H}
                          onChange={(e) =>
                            updateDraft((prev) => ({ ...prev, flowM3H: e.target.value }))
                          }
                          placeholder={t('напр. 25', 'e.g. 25')}
                          className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-base font-bold tabular-nums text-gray-900 dark:text-white"
                        />
                      </div>
                    )}

                    {draft.flowInputMode === 'drip_tape' && draft.irrigationMethod === 'drip' && (
                      <div className="p-4 rounded-2xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/60 dark:bg-sky-950/25 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                              {t('Крапельниця, л/год', 'Emitter flow, L/h')}
                            </label>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0.1"
                              step="0.1"
                              value={draft.emitterFlowLh}
                              onChange={(e) =>
                                updateDraft((prev) => ({
                                  ...prev,
                                  emitterFlowLh: e.target.value,
                                }))
                              }
                              placeholder="1.0"
                              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-bold tabular-nums text-gray-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                              {t('Крок емітерів, м', 'Emitter spacing, m')}
                            </label>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0.05"
                              step="0.05"
                              value={draft.emitterSpacingM}
                              onChange={(e) =>
                                updateDraft((prev) => ({
                                  ...prev,
                                  emitterSpacingM: e.target.value,
                                }))
                              }
                              placeholder="0.2"
                              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-bold tabular-nums text-gray-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                              {t('Між стрічками, м', 'Line spacing, m')}
                            </label>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0.1"
                              step="0.1"
                              value={draft.lineSpacingM}
                              onChange={(e) =>
                                updateDraft((prev) => ({
                                  ...prev,
                                  lineSpacingM: e.target.value,
                                }))
                              }
                              placeholder="1.4"
                              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-bold tabular-nums text-gray-900 dark:text-white"
                            />
                          </div>
                        </div>

                        {dripPreview.flowM3HaH !== null && (
                          <div className="text-xs font-bold text-sky-900 dark:text-sky-200 tabular-nums">
                            {t('Розрахункова витрата:', 'Calculated flow:')}{' '}
                            <span>
                              {dripPreview.flowM3HaH} {t('м³/га·год', 'm³/ha·h')}
                            </span>
                            {dripPreview.flowM3H !== null && (
                              <span>
                                {' · '}
                                {dripPreview.flowM3H} {t('м³/год на сектор', 'm³/h for sector')}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {draft.flowInputMode === 'skip' && (
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {t(
                          'Без продуктивності система все одно покаже дату та норму поливу, а тривалість з’явиться після уточнення витрати.',
                          'Without flow rate, you still get irrigation timing and norm; watering duration unlocks once flow rate is added.'
                        )}
                      </p>
                    )}
                  </div>

                  {draft.cultivationType === 'orchard' && (
                    <div className="space-y-3.5 pt-1">
                      <OrchardConfigSection
                        section="root_sensor"
                        compact
                        cropId={draft.cropId}
                        orchard={draft.orchard || {}}
                        onChangeOrchard={(patch) =>
                          updateDraft((prev) => ({
                            ...prev,
                            orchard: {
                              ...(prev.orchard || {}),
                              ...patch,
                            },
                          }))
                        }
                        rootDepthCm={draft.orchardRootDepthCm}
                        onChangeRootDepthCm={(val) =>
                          updateDraft((prev) => ({ ...prev, orchardRootDepthCm: val }))
                        }
                      />
                      <OrchardConfigSection
                        section="drip_irrigation"
                        compact
                        cropId={draft.cropId}
                        orchard={draft.orchard || {}}
                        onChangeOrchard={(patch) =>
                          updateDraft((prev) => ({
                            ...prev,
                            orchard: {
                              ...(prev.orchard || {}),
                              ...patch,
                            },
                          }))
                        }
                        areaHa={
                          Number.isFinite(Number((draft.isSplitIntoSectors ? draft.sectorAreaHa || draft.fieldAreaHa : draft.fieldAreaHa).replace(',', '.')))
                            ? Number((draft.isSplitIntoSectors ? draft.sectorAreaHa || draft.fieldAreaHa : draft.fieldAreaHa).replace(',', '.')) || undefined
                            : undefined
                        }
                        wettedFraction={draft.orchardWettedFraction}
                        onChangeWettedFraction={(val, confirmed) =>
                          updateDraft((prev) => ({
                            ...prev,
                            orchardWettedFraction: val,
                            orchardWettedFractionConfirmed: confirmed,
                            orchard: {
                              ...(prev.orchard || {}),
                              wettedFractionConfirmed: confirmed,
                            },
                          }))
                        }
                        measuredFlowM3H={
                          draft.flowInputMode === 'measured' && Number(draft.flowM3H.replace(',', '.')) > 0
                            ? Number(draft.flowM3H.replace(',', '.'))
                            : undefined
                        }
                      />
                      <OrchardScientificInfo
                        cropId={isOrchardCropId(draft.cropId) ? draft.cropId : 'apple'}
                        compact
                      />
                    </div>
                  )}
                </div>
              )}

              {/* ============================================================
                  STEP 5 — STATION CONNECTION & CALIBRATION
              ============================================================ */}
              {activeStep === 5 && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-lg font-black text-gray-900 dark:text-white">
                      {t('Станція та режим вимірювання', 'Station & measurement mode')}
                    </h3>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                      {t(
                        'Оберіть підключену станцію для цього поля та зручний режим старту.',
                        'Pick the connected station for this field and choose how you want to start.'
                      )}
                    </p>
                  </div>

                  {/* Connected Stations List */}
                  <div className="space-y-2">
                    <span className="block text-xs font-bold text-gray-600 dark:text-gray-300">
                      {t('Підключені станції господарства', 'Connected farm stations')}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {sensorColumns.map((sensor) => {
                        const isSelected = sensor === draft.sensorKey;
                        const sCal = sensorCalibrations[sensor];
                        const rawVal = latestData ? latestData[`raw_${sensor}`] : undefined;
                        const hasLive =
                          rawVal !== undefined && rawVal !== null && !isNaN(Number(rawVal));
                        const isUnconf = unconfiguredSensors.includes(sensor);
                        return (
                          <button
                            key={sensor}
                            type="button"
                            onClick={() => handleSelectDifferentStation(sensor)}
                            className={`min-h-[60px] p-3 rounded-2xl border-2 text-left flex items-center justify-between gap-2 transition-all ${
                              isSelected
                                ? 'border-emerald-500 bg-emerald-50/75 dark:bg-emerald-950/35'
                                : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50 hover:border-gray-300 dark:hover:border-gray-600'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-black text-gray-900 dark:text-white truncate">
                                {getShortSensorLabel(sensor, sensorLabels[sensor], lang)}
                              </div>
                              <div className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
                                ID #{extractStationId(sensor)}
                                {' · '}
                                {getSensorModel(sCal) === 'SEN0308' ? 'SEN0308' : 'V1.6.1'}
                                {hasLive ? ` · ADC ${Math.round(Number(rawVal))}` : ''}
                              </div>
                            </div>
                            <span
                              className={`text-[11px] font-bold shrink-0 ${
                                isUnconf
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {isUnconf ? t('Нова', 'New') : t('Налаштована', 'Configured')}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Calibration notice for already calibrated station vs new station */}
                  {hasVerifiedCalibration ? (
                    <div className="p-4 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-3">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
                        <p className="font-bold">
                          {t(
                            'Індивідуальне калібрування станції збережено',
                            'Individual station calibration is preserved'
                          )}
                        </p>
                        <p className="mt-0.5">
                          {t(
                            'Ваші підтверджені калібрувальні точки залишаться без змін. За потреби їх можна відредагувати у професійних налаштуваннях.',
                            'Your verified calibration points will not be overwritten. You can edit them anytime in Professional settings.'
                          )}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <span className="block text-sm font-bold text-gray-800 dark:text-gray-200">
                        {t('Як запустити станцію зараз?', 'How should this station start?')}
                      </span>

                      <div className="space-y-2.5">
                        {/* Option A: Quick Start Relative Mode */}
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((prev) => ({ ...prev, interpretationMode: 'relative' }))
                          }
                          className={`w-full p-4 rounded-2xl border-2 text-left transition-all ${
                            draft.interpretationMode === 'relative' || draft.soilChoice === 'unknown'
                              ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35'
                              : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-black text-gray-900 dark:text-white">
                              {t(
                                'Швидкий старт у відносному режимі (рекомендовано без калібрування)',
                                'Quick start in relative mode (recommended before calibration)'
                              )}
                            </span>
                            {(draft.interpretationMode === 'relative' ||
                              draft.soilChoice === 'unknown') && (
                              <Check className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={3} />
                            )}
                          </div>
                          <p className="text-xs text-gray-600 dark:text-gray-300 mt-1 leading-relaxed">
                            {t(
                              'Показує зручний індекс вологості (0–100) одразу без польового калібрування. Для фізичного розрахунку запасу води та норми поливу (м³/га) агрономічний режим можна увімкнути пізніше.',
                              'Shows a clear moisture index (0–100) right away without field calibration. You can switch to agronomic mode later for exact water reserve and irrigation norm (m³/ha).'
                            )}
                          </p>
                        </button>

                        {/* Option B: Agronomic Indicative Mode */}
                        <button
                          type="button"
                          disabled={draft.soilChoice === 'unknown'}
                          onClick={() =>
                            updateDraft((prev) => ({ ...prev, interpretationMode: 'agronomic' }))
                          }
                          className={`w-full p-4 rounded-2xl border-2 text-left transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                            draft.interpretationMode === 'agronomic' && draft.soilChoice !== 'unknown'
                              ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/35'
                              : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-black text-gray-900 dark:text-white">
                              {t(
                                'Агрономічний режим (орієнтовний старт)',
                                'Agronomic mode (indicative start)'
                              )}
                            </span>
                            {draft.interpretationMode === 'agronomic' &&
                              draft.soilChoice !== 'unknown' && (
                                <Check className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={3} />
                              )}
                          </div>
                          <p className="text-xs text-gray-600 dark:text-gray-300 mt-1 leading-relaxed">
                            {draft.soilChoice === 'unknown'
                              ? t(
                                  'Щоб увімкнути агрономічний режим, оберіть тип ґрунту на Кроці 3.',
                                  'Select a soil type in Step 3 to enable agronomic mode.'
                                )
                              : t(
                                  'Увімкне орієнтовний прогноз поливу та розрахунок норми (м³/га) за стартовою кривою. У програмі буде позначено, що польове калібрування ще не підтверджене.',
                                  'Enables indicative irrigation forecasts and norms (m³/ha) using starter reference points. Clearly marked as unverified until field calibration is completed.'
                                )}
                          </p>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleSwitchModeToPro(4)}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline pt-1"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        {t(
                          'Ввести власні точки калібрування у професійному режимі',
                          'Enter custom calibration points in Professional mode'
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* ============================================================
                  STEP 6 — SUMMARY
              ============================================================ */}
              {activeStep === 6 && capabilities && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-lg font-black text-gray-900 dark:text-white">
                      {t('Перевірте налаштування поля', 'Review your field setup')}
                    </h3>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                      {t(
                        'Усе готово до запуску. Будь-який параметр можна змінити пізніше.',
                        'Everything is ready to start. You can update any setting later.'
                      )}
                    </p>
                  </div>

                  {/* Key Summary Grid */}
                  <div className="rounded-2xl border border-gray-200 dark:border-gray-700/90 divide-y divide-gray-100 dark:divide-gray-800 bg-gray-50/60 dark:bg-gray-800/40">
                    {[
                      {
                        label: draft.cultivationType === 'orchard' ? t('Сад', 'Orchard') : t('Поле', 'Field'),
                        value:
                          (draft.cultivationType === 'orchard' && draft.orchard?.orchardName?.trim()) ||
                          draft.fieldName.trim() ||
                          getShortSensorLabel(draft.sensorKey, undefined, lang),
                      },
                      {
                        label: t('Культура', 'Crop'),
                        value: `${capabilities.resolvedCropName}${
                          draft.cultivationType === 'orchard' && draft.orchard?.cultivar?.trim()
                            ? ` (${draft.orchard.cultivar.trim()})`
                            : ''
                        } · ${capabilities.resolvedStageName}`,
                      },
                      {
                        label: t('Площа', 'Area'),
                        value:
                          capabilities.resolvedAreaHa !== null
                            ? `${capabilities.resolvedAreaHa} ${t('га', 'ha')}${
                                draft.isSplitIntoSectors && draft.sectorId.trim()
                                  ? ` · ${draft.sectorId.trim()}`
                                  : ''
                              }`
                            : t('Не вказано', 'Not specified'),
                      },
                      {
                        label: t('Тип ґрунту', 'Soil type'),
                        value: `${capabilities.resolvedSoilName}${
                          capabilities.isIndicativeSoil
                            ? ` (${t('орієнтовно', 'indicative')})`
                            : draft.useLabSoilAnalysis && draft.soilChoice !== 'unknown'
                              ? ` (${t('лаб. аналіз', 'lab analysis')})`
                              : ''
                        }`,
                      },
                      {
                        label: t('Зрошення', 'Irrigation'),
                        value: `${
                          draft.irrigationMethod === 'drip'
                            ? t('Краплинне', 'Drip')
                            : draft.irrigationMethod === 'sprinkler'
                              ? t('Дощування', 'Sprinkler')
                              : t('Поверхневе', 'Surface')
                        } (${Math.round(DEFAULT_IRRIGATION_EFFICIENCY[draft.irrigationMethod] * 100)}%)${
                          capabilities.effectiveFlowM3H !== null
                            ? ` · ${capabilities.effectiveFlowM3H} ${t('м³/год', 'm³/h')}`
                            : ''
                        }`,
                      },
                      {
                        label: t('Станція', 'Station'),
                        value: `${getShortSensorLabel(draft.sensorKey, undefined, lang)} · ${
                          capabilities.isRelativeMode
                            ? t('Відносний режим', 'Relative mode')
                            : capabilities.isIndicativeCalibration
                              ? t('Агрономічний (орієнтовний)', 'Agronomic (indicative)')
                              : t('Агрономічний (відкалібровано)', 'Agronomic (verified)')
                        }`,
                      },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="px-4 py-3 flex items-baseline justify-between gap-4 text-sm"
                      >
                        <span className="text-gray-500 dark:text-gray-400 font-semibold shrink-0">
                          {row.label}
                        </span>
                        <span className="font-bold text-gray-900 dark:text-white text-right">
                          {row.value}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Available features */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-black text-emerald-700 dark:text-emerald-400 tracking-wide">
                      {t('Доступні функції одразу після запуску', 'Ready right away')}
                    </h4>
                    <ul className="space-y-1.5">
                      {capabilities.availableFeatures.map((feat, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-xs text-gray-700 dark:text-gray-200 leading-relaxed"
                        >
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Missing / Indicative items to refine later */}
                  {capabilities.missingToRefine.length > 0 && (
                    <div className="p-4 rounded-2xl bg-amber-50/75 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-2">
                      <h4 className="text-xs font-black text-amber-900 dark:text-amber-300">
                        {t(
                          'Що варто уточнити пізніше для максимальної точності',
                          'Recommended to refine later for full accuracy'
                        )}
                      </h4>
                      <ul className="space-y-1.5">
                        {capabilities.missingToRefine.map((item, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2 text-xs text-amber-900/90 dark:text-amber-200/90 leading-relaxed"
                          >
                            <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {isDemoMode && (
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {t(
                        'У демо-режимі зміни застосовуються локально для перегляду.',
                        'In demo mode, changes apply locally for preview.'
                      )}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky Bottom Footer */}
        <footer className="shrink-0 px-4 sm:px-6 py-3.5 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 space-y-2.5">
          {saveError && (
            <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-xs font-bold text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          {draft && sensorColumns.length > 0 ? (
            <div className="flex items-center justify-between gap-2.5">
              {activeStep > 1 ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      step: Math.max(1, prev.step - 1) as QuickSetupStep,
                    }))
                  }
                  className="min-h-[48px] px-4 py-2.5 rounded-2xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 font-bold text-sm inline-flex items-center gap-1.5 hover:bg-gray-50 dark:hover:bg-gray-700 active:scale-[0.98] transition-all"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {t('Назад', 'Back')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSwitchModeToPro()}
                  className="min-h-[48px] px-3.5 py-2.5 rounded-2xl text-xs font-bold text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
                >
                  {t('Профі-режим', 'Pro mode')}
                </button>
              )}

              {activeStep < TOTAL_STEPS ? (
                <button
                  type="button"
                  onClick={() =>
                    updateDraft((prev) => ({
                      ...prev,
                      step: Math.min(TOTAL_STEPS, prev.step + 1) as QuickSetupStep,
                    }))
                  }
                  className="flex-1 sm:flex-none sm:min-w-[170px] min-h-[48px] px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-lg shadow-emerald-600/20 inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
                >
                  {t('Далі', 'Next')}
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleFinishAndStart}
                  className="flex-1 sm:flex-none sm:min-w-[200px] min-h-[48px] px-6 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-lg shadow-emerald-600/25 inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-60"
                >
                  {isSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Droplets className="w-4 h-4" />
                  )}
                  {isSaving ? t('Збереження...', 'Saving...') : t('Почати роботу', 'Start working')}
                </button>
              )}
            </div>
          ) : (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleCloseModal}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 font-bold text-sm"
              >
                {t('Закрити', 'Close')}
              </button>
            </div>
          )}
        </footer>
      </div>
    </div>
  );
};

export default QuickSetupWizard;
