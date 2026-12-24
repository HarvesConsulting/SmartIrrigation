import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  X,
  Sliders,
  Droplets,
  RotateCcw,
  Crosshair,
  Building2,
  Sprout,
  Layers,
  CheckCircle2,
  FlaskConical,
  Sparkles,
  Check,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  HelpCircle,
  AlertTriangle,
  Info,
  MapPin,
  BatteryCharging,
  AlertCircle,
  Loader2,
  Cloud,
  Sun,
  Home,
  Calendar,
  Clock,
} from 'lucide-react';
import type {
  SensorCalibration,
  SensorModel,
  InterpretationMode,
  MultiSensorChartDataPoint,
  AgronomicCalibrationPoints,
  StationAgronomicSettings,
  CultivationType,
} from '../types';
import { PRE_IRRIGATION_LEVELS } from '../constants/irrigation';
import {
  SOIL_TYPES,
  getSoilTypeById,
  DEFAULT_SOIL_TYPE_ID,
} from '../constants/soilTypes';
import {
  CROPS_DATABASE,
  DEFAULT_CROP_ID,
  DEFAULT_STAGE_ID,
  computeAutoGrowthStage,
  computeStageDaySpans,
  getCropById,
  getCropStageById,
  getDefaultVegetationDaysForContext,
  getStagesForContext,
  getTodayIsoLocal,
} from '../constants/crops';
import {
  evaluateMoisture,
  getDefaultDryWetAdc,
  getSensorModel,
  getSuggestedAgronomicPoints,
  extractStationId,
} from '../utils/moistureModel';
import { resolveStationAgronomics } from '../utils/waterBalance';
import {
  SEN0308_EXPERIMENTAL_TABLE,
  SEN0308_EXPERIMENTAL_DEFAULT_AIR,
  getSen0308CurveLabelUk,
  getSen0308SoilCurveKey,
  shouldUseSen0308ExperimentalTable,
} from '../constants/sen0308CalibrationTable';
import {
  BATTERY_CORRECTION,
  BATTERY_VOLTAGE_TABLE,
  evaluateStationBattery,
} from '../utils/batteryUtils';
import { useLanguage, type Language } from '../contexts/LanguageContext';
import {
  getLocalizedSoilName,
  getLocalizedCropName,
  getLocalizedStageName,
  getLocalizedBatteryStatus,
  getLocalizedMoistureLabel,
  getLocalizedEnterpriseName,
} from '../utils/i18nHelpers';

export interface ConfigSavePayload {
  selectedSensors: string[];
  sensorLabels: Record<string, string>;
  preIrrigationThresholds: Record<string, number>;
  sensorCalibrations: Record<string, SensorCalibration>;
}

interface ConfigurationModalProps {
  isOpen: boolean;
  onClose: () => void;
  enterpriseName: string;
  onOpenEnterprises: () => void;
  sensorColumns: string[];
  selectedSensors: string[];
  sensorLabels: Record<string, string>;
  preIrrigationThresholds: Record<string, number>;
  sensorCalibrations: Record<string, SensorCalibration>;
  onApplyConfig: (payload: ConfigSavePayload) => Promise<void> | void;
  latestData: MultiSensorChartDataPoint | null;
  isDemoMode?: boolean;
}

type WizardStep = 1 | 2 | 3 | 4;

const CORE_SOIL_IDS = new Set(['sand', 'sandy_loam', 'loam', 'clay_loam', 'clay', 'peat_mix']);

const ensureBaseCalibration = (sensor: string, existing?: SensorCalibration): SensorCalibration => ({
  stationId: existing?.stationId || extractStationId(sensor),
  model: getSensorModel(existing),
  mode: existing?.mode || 'relative',
  soilTypeId: existing?.soilTypeId || DEFAULT_SOIL_TYPE_ID,
  allowableDepletionPct: existing?.allowableDepletionPct ?? 30,
  ...existing,
});

const getShortSensorName = (sensor: string, customLabel: string | undefined, lang: Language) => {
  if (customLabel?.trim()) return customLabel.trim();
  const match = sensor.match(/№\s*(\d+)/i) || sensor.match(/(\d+)/);
  return match ? (lang === 'en' ? `Sensor #${match[1]}` : `Датчик №${match[1]}`) : sensor;
};

const formatModelShortLabel = (model: SensorModel): string =>
  model === 'SEN0308' ? 'SEN0308' : 'V1.6.1';

const formatModelFullLabel = (model: SensorModel): string =>
  model === 'SEN0308' ? 'DFRobot SEN0308' : 'Capacitive V1.6.1';

const formatCloudSaveError = (
  err: unknown,
  t: (uk: string, en: string) => string
): string => {
  let rawMessage = err instanceof Error ? err.message : String(err ?? '');
  let code = '';
  try {
    const parsed = JSON.parse(rawMessage) as { error?: string; errorCode?: string };
    if (typeof parsed.error === 'string') rawMessage = parsed.error;
    if (typeof parsed.errorCode === 'string') code = parsed.errorCode;
  } catch {
    // Plain error message
  }
  const lower = `${code} ${rawMessage}`.toLowerCase();

  if (lower.includes('quota') || lower.includes('resource-exhausted')) {
    return t(
      'Досягнуто денний ліміт записів бази даних. Спробуйте пізніше або завтра (quota).',
      'Daily database write quota reached. Please try again later (quota).'
    );
  }
  if (lower.includes('unauthenticated') || lower.includes('auth/')) {
    return t(
      'Сесія входу завершилась. Оновіть сторінку та увійдіть у Google-акаунт ще раз (auth).',
      'Your sign-in session expired. Refresh the page and sign in with Google again (auth).'
    );
  }
  if (lower.includes('permission-denied') || lower.includes('insufficient permissions')) {
    return t(
      'Сервер відхилив збереження налаштувань (permission-denied). Оновіть сторінку та спробуйте ще раз.',
      'The server rejected saving settings (permission-denied). Refresh the page and try again.'
    );
  }
  if (lower.includes('unavailable') || lower.includes('offline') || lower.includes('network')) {
    return t(
      'Немає зв’язку з хмарою. Перевірте інтернет-з’єднання та спробуйте ще раз (offline).',
      'Cannot reach the cloud. Check your internet connection and try again (offline).'
    );
  }
  const tag = code ? ` (${code})` : '';
  return t(
    `Не вдалося зберегти налаштування у хмару${tag}. Перевірте інтернет-з’єднання та спробуйте ще раз.`,
    `Could not save settings to the cloud${tag}. Check your connection and try again.`
  );
};

interface HelpTipProps {
  text: string;
}

const HelpTip: React.FC<HelpTipProps> = ({ text }) => {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <div className="inline-flex items-center relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        onBlur={() => setOpen(false)}
        className="p-0.5 text-gray-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        aria-label={t('Показати підказку', 'Show hint')}
        title={text}
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      {open && (
        <div className="absolute left-0 sm:left-auto sm:right-0 top-6 z-40 w-64 p-2.5 rounded-xl bg-gray-900 dark:bg-gray-800 text-white text-[11px] font-medium leading-relaxed shadow-xl border border-gray-700">
          {text}
        </div>
      )}
    </div>
  );
};

const ConfigurationModal: React.FC<ConfigurationModalProps> = ({
  isOpen,
  onClose,
  enterpriseName,
  onOpenEnterprises,
  sensorColumns,
  selectedSensors,
  sensorLabels,
  preIrrigationThresholds,
  sensorCalibrations,
  onApplyConfig,
  latestData,
  isDemoMode = false,
}) => {
  const { lang, t } = useLanguage();
  const [activeSensor, setActiveSensor] = useState<string>(sensorColumns[0] || '');
  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [calibrationTab, setCalibrationTab] = useState<'sensor' | 'battery'>('sensor');
  const [showAdvancedAgro, setShowAdvancedAgro] = useState(false);
  const [showSen0308Table, setShowSen0308Table] = useState(false);
  const [showBatteryTable, setShowBatteryTable] = useState(false);
  const [batteryPreviewVoltageBySensor, setBatteryPreviewVoltageBySensor] = useState<Record<string, string>>({});

  const [draftSelected, setDraftSelected] = useState<string[]>(selectedSensors);
  const [draftLabels, setDraftLabels] = useState<Record<string, string>>(sensorLabels);
  const [draftThresholds, setDraftThresholds] = useState<Record<string, number>>(preIrrigationThresholds);
  const [draftCalibrations, setDraftCalibrations] = useState<Record<string, SensorCalibration>>(sensorCalibrations);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Sync draft state only when modal opens so typing & wizard edits remain instant
  useEffect(() => {
    if (isOpen) {
      setDraftSelected(selectedSensors);
      setDraftLabels(sensorLabels);
      setDraftThresholds(preIrrigationThresholds);
      setDraftCalibrations(sensorCalibrations);
      setIsDirty(false);
      setIsSaving(false);
      setSaveError(null);
      setActiveSensor((prev) =>
        prev && sensorColumns.includes(prev) ? prev : selectedSensors[0] || sensorColumns[0] || ''
      );
      setWizardStep(1);
      setCalibrationTab('sensor');
      setShowAdvancedAgro(false);
      setShowBatteryTable(false);
      setBatteryPreviewVoltageBySensor({});
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const currentSensor = useMemo(() => {
    if (activeSensor && sensorColumns.includes(activeSensor)) return activeSensor;
    return sensorColumns[0] || '';
  }, [activeSensor, sensorColumns]);

  const handleSelectStation = useCallback((sensor: string) => {
    setActiveSensor(sensor);
    setWizardStep(1);
    setCalibrationTab('sensor');
    setShowAdvancedAgro(false);
    setShowBatteryTable(false);
  }, []);

  const handleToggleSelected = useCallback((sensor: string) => {
    setDraftSelected((prev) =>
      prev.includes(sensor) ? prev.filter((s) => s !== sensor) : [...prev, sensor]
    );
    setIsDirty(true);
  }, []);

  const handleLabelChange = useCallback((sensor: string, label: string) => {
    setDraftLabels((prev) => ({ ...prev, [sensor]: label }));
    setIsDirty(true);
  }, []);

  const handleUpdateCalibration = useCallback(
    (sensor: string, updater: (current: SensorCalibration) => SensorCalibration) => {
      setDraftCalibrations((prev) => {
        const base = ensureBaseCalibration(sensor, prev[sensor]);
        return { ...prev, [sensor]: updater(base) };
      });
      setIsDirty(true);
    },
    []
  );

  const handleResetRelativeCalibration = useCallback((sensor: string) => {
    setDraftCalibrations((prev) => {
      const current = prev[sensor];
      if (!current) return prev;
      return {
        ...prev,
        [sensor]: {
          ...current,
          useCustomRange: false,
          airAdc: undefined,
          dryAdc: undefined,
          wetAdc: undefined,
        },
      };
    });
    setIsDirty(true);
  }, []);

  const handleThresholdWithDepletion = useCallback((sensor: string, thresholdAwPct: number) => {
    setDraftThresholds((prev) => ({ ...prev, [sensor]: thresholdAwPct }));
    setDraftCalibrations((prev) => {
      const base = ensureBaseCalibration(sensor, prev[sensor]);
      return {
        ...prev,
        [sensor]: {
          ...base,
          allowableDepletionPct: 100 - thresholdAwPct,
        },
      };
    });
    setIsDirty(true);
  }, []);

  const handleSaveAndClose = useCallback(async () => {
    if (isSaving) return;
    if (isDirty) {
      setIsSaving(true);
      setSaveError(null);
      try {
        await onApplyConfig({
          selectedSensors: draftSelected,
          sensorLabels: draftLabels,
          preIrrigationThresholds: draftThresholds,
          sensorCalibrations: draftCalibrations,
        });
        setIsDirty(false);
        onClose();
      } catch (err) {
        console.error('Failed to save sensor configuration:', err);
        setSaveError(formatCloudSaveError(err, t));
      } finally {
        setIsSaving(false);
      }
      return;
    }
    onClose();
  }, [isDirty, isSaving, onApplyConfig, draftSelected, draftLabels, draftThresholds, draftCalibrations, onClose, t]);

  if (!isOpen) return null;

  // Derived data for the active station
  const calibration = ensureBaseCalibration(currentSensor, draftCalibrations[currentSensor]);
  const threshold = draftThresholds[currentSensor] ?? 70;
  const label = draftLabels[currentSensor] || '';
  const isSensorSelected = draftSelected.includes(currentSensor);
  const stationId = calibration.stationId || extractStationId(currentSensor);
  const effectiveModel = getSensorModel(calibration);
  const mode = calibration.mode || 'relative';
  const defaults = getDefaultDryWetAdc(effectiveModel);
  const isCustomRelative = Boolean(calibration.useCustomRange);
  const hasCustomAir = typeof calibration.airAdc === 'number' && !isNaN(calibration.airAdc);
  const hasAnyCustomRelative = isCustomRelative || hasCustomAir;

  const rawAdcRaw = latestData && currentSensor ? latestData[`raw_${currentSensor}`] : undefined;
  const liveAdc =
    rawAdcRaw !== undefined && rawAdcRaw !== null && !isNaN(Number(rawAdcRaw))
      ? Number(rawAdcRaw)
      : null;

  const liveVoltageRaw =
    latestData && currentSensor ? latestData[`voltage_${currentSensor}`] : undefined;
  const liveVoltageNum =
    liveVoltageRaw !== undefined &&
    liveVoltageRaw !== null &&
    String(liveVoltageRaw).trim() !== '' &&
    !isNaN(Number(String(liveVoltageRaw).replace(',', '.')))
      ? Number(String(liveVoltageRaw).replace(',', '.'))
      : null;
  const liveLegacyBatteryRaw =
    latestData && currentSensor
      ? latestData[`batt_legacy_${currentSensor}`] ?? latestData[`batt_${currentSensor}`]
      : undefined;

  const effectiveBatteryCorrection =
    typeof calibration.batteryCorrection === 'number' &&
    Number.isFinite(calibration.batteryCorrection) &&
    calibration.batteryCorrection > 0
      ? calibration.batteryCorrection
      : BATTERY_CORRECTION;

  const isCustomBatteryCorrection =
    typeof calibration.batteryCorrection === 'number' &&
    Math.abs(calibration.batteryCorrection - BATTERY_CORRECTION) > 0.0001;

  const batteryVoltageInputValue =
    batteryPreviewVoltageBySensor[currentSensor] !== undefined
      ? batteryPreviewVoltageBySensor[currentSensor]
      : liveVoltageNum !== null
      ? liveVoltageNum.toFixed(2)
      : '';

  const batteryPreviewEval = evaluateStationBattery({
    voltage: batteryVoltageInputValue !== '' ? batteryVoltageInputValue : liveVoltageRaw,
    legacyBattery: liveLegacyBatteryRaw,
    correction: effectiveBatteryCorrection,
    isDisconnected: false,
  });

  const soilType = getSoilTypeById(calibration.soilTypeId);
  const agroPoints = calibration.agronomicPoints || getSuggestedAgronomicPoints(effectiveModel);
  const resolvedAgro = resolveStationAgronomics(calibration, threshold);
  const selectedCrop = getCropById(resolvedAgro.cropId);
  const activeStageList = getStagesForContext(selectedCrop, resolvedAgro.isNurseryMode);
  const selectedStage = getCropStageById(
    selectedCrop,
    resolvedAgro.stageId,
    resolvedAgro.isNurseryMode
  );
  const agroSettings = calibration.agronomicSettings || {};
  const defaultDaysForContext = getDefaultVegetationDaysForContext(
    selectedCrop,
    resolvedAgro.isNurseryMode
  );
  const autoStageCalc = resolvedAgro.plantingDate
    ? computeAutoGrowthStage({
        crop: selectedCrop,
        isNurseryMode: resolvedAgro.isNurseryMode,
        plantingDate: resolvedAgro.plantingDate,
        vegetationDays: resolvedAgro.vegetationDays,
      })
    : null;
  const stageDaySpans = autoStageCalc
    ? autoStageCalc.stageSpans
    : computeStageDaySpans(selectedCrop, resolvedAgro.isNurseryMode, resolvedAgro.vegetationDays);
  const isCustomSoil = Boolean(calibration.customSoilThresholds) || Boolean(soilType.isIndividual);
  const effectiveSoilThresholds = resolvedAgro.soilThresholds;

  const previewEval =
    currentSensor && liveAdc !== null ? evaluateMoisture(liveAdc, calibration, threshold) : null;

  const useSen0308Experimental = shouldUseSen0308ExperimentalTable(
    effectiveModel,
    calibration.agronomicPoints
  );
  const activeSen0308CurveKey = getSen0308SoilCurveKey(soilType.id);

  const hasInvalidRelative =
    isCustomRelative &&
    (calibration.dryAdc === undefined ||
      calibration.wetAdc === undefined ||
      calibration.dryAdc === calibration.wetAdc);

  const hasInvalidAgro =
    mode === 'agronomic' &&
    !useSen0308Experimental &&
    (agroPoints.rawPwp === undefined ||
      agroPoints.rawFc === undefined ||
      agroPoints.rawPwp === agroPoints.rawFc);

  const hasInvertedAgroOrder =
    !useSen0308Experimental &&
    !hasInvalidAgro &&
    agroPoints.rawPwp !== undefined &&
    agroPoints.rawFc !== undefined &&
    agroPoints.rawSat !== undefined &&
    agroPoints.rawPwp > agroPoints.rawFc &&
    (agroPoints.rawFc > 0 ? agroPoints.rawSat >= agroPoints.rawFc : agroPoints.rawSat > agroPoints.rawFc);

  const isLiveBelowSat =
    !useSen0308Experimental &&
    !hasInvalidAgro &&
    liveAdc !== null &&
    agroPoints.rawPwp !== undefined &&
    agroPoints.rawFc !== undefined &&
    agroPoints.rawSat !== undefined &&
    agroPoints.rawPwp > agroPoints.rawFc &&
    liveAdc < agroPoints.rawSat;

  const hasCustomAdvancedAgro =
    agroSettings.rootDepthCm !== undefined ||
    agroSettings.customP !== undefined ||
    agroSettings.customKc !== undefined ||
    agroSettings.fieldCoords !== undefined;

  const coreSoils = SOIL_TYPES.filter((s) => CORE_SOIL_IDS.has(s.id));
  const extraSoils = SOIL_TYPES.filter((s) => !CORE_SOIL_IDS.has(s.id));

  // Handlers for active station
  const handleModeChange = (newMode: InterpretationMode) => {
    handleUpdateCalibration(currentSensor, (current) => {
      const model = getSensorModel(current);
      return {
        ...current,
        mode: newMode,
        soilTypeId: current.soilTypeId || DEFAULT_SOIL_TYPE_ID,
        agronomicPoints: current.agronomicPoints || getSuggestedAgronomicPoints(model),
        agronomicSettings: current.agronomicSettings || {
          cropId: DEFAULT_CROP_ID,
          stageId: DEFAULT_STAGE_ID,
          cultivationType: 'open_field',
          autoThreshold: true,
        },
      };
    });
  };

  const handleModelChange = (newModel: SensorModel) => {
    handleUpdateCalibration(currentSensor, (current) => ({
      ...current,
      model: newModel,
      useCustomRange: false,
      airAdc: undefined,
      dryAdc: undefined,
      wetAdc: undefined,
      agronomicPoints:
        current.agronomicPoints && current.agronomicPoints.verified
          ? {
              ...current.agronomicPoints,
              useExperimentalCurve:
                newModel === 'SEN0308' ? current.agronomicPoints.useExperimentalCurve : false,
            }
          : getSuggestedAgronomicPoints(newModel),
    }));
  };

  const handleAirAdcChange = (rawValue: string) => {
    const parsed = rawValue === '' ? undefined : Number(rawValue);
    handleUpdateCalibration(currentSensor, (current) => ({ ...current, airAdc: parsed }));
  };

  const handleRelativeAdcChange = (field: 'dryAdc' | 'wetAdc', rawValue: string) => {
    const parsed = rawValue === '' ? undefined : Number(rawValue);
    handleUpdateCalibration(currentSensor, (current) => {
      const model = getSensorModel(current);
      const modelDefaults = getDefaultDryWetAdc(model);
      return {
        ...current,
        model,
        useCustomRange: true,
        dryAdc: field === 'dryAdc' ? parsed : (current.dryAdc ?? modelDefaults.dryAdc),
        wetAdc: field === 'wetAdc' ? parsed : (current.wetAdc ?? modelDefaults.wetAdc),
      };
    });
  };

  const handleAgronomicPointChange = (
    field: keyof Omit<AgronomicCalibrationPoints, 'verified' | 'useExperimentalCurve'>,
    rawValue: string
  ) => {
    const parsed = rawValue === '' ? undefined : Number(rawValue);
    handleUpdateCalibration(currentSensor, (current) => {
      const model = getSensorModel(current);
      const basePoints = current.agronomicPoints || getSuggestedAgronomicPoints(model);
      const keepExperimental =
        field === 'rawAir' && shouldUseSen0308ExperimentalTable(model, current.agronomicPoints);
      return {
        ...current,
        mode: 'agronomic',
        agronomicPoints: {
          ...basePoints,
          useExperimentalCurve: keepExperimental ? true : false,
          [field]: parsed,
        },
      };
    });
  };

  const handleToggleSen0308Source = (useExperimental: boolean) => {
    handleUpdateCalibration(currentSensor, (current) => {
      if (useExperimental) {
        return {
          ...current,
          mode: 'agronomic',
          agronomicPoints: {
            ...(current.agronomicPoints || getSuggestedAgronomicPoints('SEN0308')),
            useExperimentalCurve: true,
            rawAir: current.agronomicPoints?.rawAir ?? SEN0308_EXPERIMENTAL_DEFAULT_AIR,
          },
        };
      }
      const defaults = getSuggestedAgronomicPoints('SEN0308');
      return {
        ...current,
        mode: 'agronomic',
        agronomicPoints: {
          ...defaults,
          rawAir: current.agronomicPoints?.rawAir ?? defaults.rawAir,
        },
      };
    });
  };

  const handleSoilChange = (soilTypeId: string) => {
    const nextSoil = getSoilTypeById(soilTypeId);
    handleUpdateCalibration(currentSensor, (current) => ({
      ...current,
      soilTypeId,
      customSoilThresholds: nextSoil.isIndividual ? { ...nextSoil.thresholds } : undefined,
      agronomicSettings: {
        ...(current.agronomicSettings || {
          cropId: DEFAULT_CROP_ID,
          stageId: DEFAULT_STAGE_ID,
          cultivationType: 'open_field',
          autoThreshold: true,
        }),
        customSoilFactor: undefined,
      },
    }));
  };

  const handleCustomSoilField = (field: 'pwp' | 'fc' | 'sat', rawVal: string) => {
    const parsed = Number(rawVal);
    if (isNaN(parsed)) return;
    handleUpdateCalibration(currentSensor, (current) => {
      const baseSoil = getSoilTypeById(current.soilTypeId);
      const prev = current.customSoilThresholds || { ...baseSoil.thresholds };
      return {
        ...current,
        customSoilThresholds: {
          ...prev,
          [field]: parsed,
        },
      };
    });
  };

  const updateAgroSettings = (patch: Partial<StationAgronomicSettings>) => {
    handleUpdateCalibration(currentSensor, (current) => ({
      ...current,
      agronomicSettings: {
        cropId: DEFAULT_CROP_ID,
        stageId: DEFAULT_STAGE_ID,
        cultivationType: 'open_field',
        autoThreshold: true,
        ...(current.agronomicSettings || {}),
        ...patch,
      },
    }));
  };

  const handleCropSelect = (cropId: string) => {
    const nextCrop = getCropById(cropId);
    handleUpdateCalibration(currentSensor, (current) => {
      const prevSettings = current.agronomicSettings || {
        cultivationType: 'open_field' as CultivationType,
        autoThreshold: true,
      };
      const isNursery =
        prevSettings.cultivationType === 'greenhouse' && Boolean(prevSettings.isNurseryMode);
      const prevCrop = getCropById(prevSettings.cropId || DEFAULT_CROP_ID);
      const prevDefaultDays = getDefaultVegetationDaysForContext(prevCrop, isNursery);
      const nextDefaultDays = getDefaultVegetationDaysForContext(nextCrop, isNursery);
      const shouldUpdateDays =
        prevSettings.vegetationDays === undefined ||
        prevSettings.vegetationDays === prevDefaultDays;
      const defaultStage = getCropStageById(nextCrop, undefined, isNursery);

      return {
        ...current,
        cropName: nextCrop.name,
        agronomicSettings: {
          ...prevSettings,
          cropId: nextCrop.id,
          stageId: defaultStage.id,
          vegetationDays: shouldUpdateDays ? nextDefaultDays : prevSettings.vegetationDays,
          rootDepthCm: undefined,
          customP: undefined,
          customKc: undefined,
          autoThreshold: true,
        },
      };
    });
  };

  const handleCultivationTypeChange = (nextType: CultivationType) => {
    handleUpdateCalibration(currentSensor, (current) => {
      const prevSettings = current.agronomicSettings || {
        cropId: DEFAULT_CROP_ID,
        stageId: DEFAULT_STAGE_ID,
        cultivationType: 'open_field' as CultivationType,
        autoThreshold: true,
      };
      const crop = getCropById(prevSettings.cropId || DEFAULT_CROP_ID);
      const wasNursery =
        prevSettings.cultivationType === 'greenhouse' && Boolean(prevSettings.isNurseryMode);
      const nextIsNursery = nextType === 'greenhouse' ? Boolean(prevSettings.isNurseryMode) : false;

      const patch: Partial<StationAgronomicSettings> = {
        cultivationType: nextType,
        isNurseryMode: nextIsNursery,
      };

      if (wasNursery && !nextIsNursery) {
        const prevDefaultDays = getDefaultVegetationDaysForContext(crop, true);
        const nextDefaultDays = getDefaultVegetationDaysForContext(crop, false);
        if (
          prevSettings.vegetationDays === undefined ||
          prevSettings.vegetationDays === prevDefaultDays
        ) {
          patch.vegetationDays = nextDefaultDays;
        }
        patch.stageId = getCropStageById(crop, undefined, false).id;
        patch.rootDepthCm = undefined;
        patch.customP = undefined;
        patch.customKc = undefined;
      }

      return {
        ...current,
        agronomicSettings: {
          cropId: DEFAULT_CROP_ID,
          stageId: DEFAULT_STAGE_ID,
          autoThreshold: true,
          ...prevSettings,
          ...patch,
        },
      };
    });
  };

  const handleNurseryModeChange = (nextNursery: boolean) => {
    handleUpdateCalibration(currentSensor, (current) => {
      const prevSettings = current.agronomicSettings || {
        cropId: DEFAULT_CROP_ID,
        stageId: DEFAULT_STAGE_ID,
        cultivationType: 'greenhouse' as CultivationType,
        autoThreshold: true,
      };
      const crop = getCropById(prevSettings.cropId || DEFAULT_CROP_ID);
      const prevNursery = Boolean(prevSettings.isNurseryMode);
      const prevDefaultDays = getDefaultVegetationDaysForContext(crop, prevNursery);
      const nextDefaultDays = getDefaultVegetationDaysForContext(crop, nextNursery);
      const shouldUpdateDays =
        prevSettings.vegetationDays === undefined ||
        prevSettings.vegetationDays === prevDefaultDays;

      return {
        ...current,
        agronomicSettings: {
          cropId: DEFAULT_CROP_ID,
          autoThreshold: true,
          ...prevSettings,
          cultivationType: 'greenhouse',
          isNurseryMode: nextNursery,
          vegetationDays: shouldUpdateDays ? nextDefaultDays : prevSettings.vegetationDays,
          stageId: getCropStageById(crop, undefined, nextNursery).id,
          rootDepthCm: undefined,
          customP: undefined,
          customKc: undefined,
        },
      };
    });
  };

  const handlePlantingDateChange = (rawDate: string) => {
    const trimmed = rawDate.trim();
    if (!trimmed) {
      updateAgroSettings({
        plantingDate: undefined,
        autoStage: false,
      });
      return;
    }
    updateAgroSettings({
      plantingDate: trimmed,
      autoStage: true,
      vegetationDays: agroSettings.vegetationDays ?? defaultDaysForContext,
      rootDepthCm: undefined,
      customP: undefined,
      customKc: undefined,
    });
  };

  const handleVegetationDaysChange = (rawVal: string) => {
    if (rawVal === '') {
      updateAgroSettings({ vegetationDays: undefined });
      return;
    }
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed)) return;
    updateAgroSettings({
      vegetationDays: Math.max(1, Math.min(365, Math.round(parsed))),
    });
  };

  const handleFieldCoordChange = (axis: 'lat' | 'lon', rawVal: string) => {
    const parsed = rawVal === '' ? undefined : Number(rawVal);
    handleUpdateCalibration(currentSensor, (current) => {
      const prevSettings = current.agronomicSettings || {};
      const prevCoords = prevSettings.fieldCoords;
      if (parsed === undefined && ((axis === 'lat' && !prevCoords?.lon) || (axis === 'lon' && !prevCoords?.lat))) {
        return {
          ...current,
          agronomicSettings: {
            ...prevSettings,
            fieldCoords: undefined,
          },
        };
      }
      return {
        ...current,
        agronomicSettings: {
          ...prevSettings,
          fieldCoords: {
            lat: axis === 'lat' ? (parsed ?? 0) : (prevCoords?.lat ?? 51.6578),
            lon: axis === 'lon' ? (parsed ?? 0) : (prevCoords?.lon ?? 24.5264),
          },
        },
      };
    });
  };

  const currentSensorIdx = sensorColumns.indexOf(currentSensor);
  const nextSensor =
    currentSensorIdx >= 0 && currentSensorIdx < sensorColumns.length - 1
      ? sensorColumns[currentSensorIdx + 1]
      : null;

  const stationSteps: { id: WizardStep; title: string; short: string; icon: React.FC<any> }[] = [
    { id: 1, title: t('1. Культура', '1. Crop'), short: t('Культура', 'Crop'), icon: Sprout },
    { id: 2, title: t('2. Ґрунт', '2. Soil'), short: t('Ґрунт', 'Soil'), icon: Layers },
    { id: 3, title: t('3. Режим розрахунку', '3. Mode'), short: t('Режим', 'Mode'), icon: Sliders },
    { id: 4, title: t('4. Калібрування', '4. Calibration'), short: t('Калібрування', 'Calibration'), icon: FlaskConical },
  ];

  const localizedSen0308CurveLabel =
    lang === 'en' ? getLocalizedSoilName(activeSen0308CurveKey, 'en') : getSen0308CurveLabelUk(soilType.id);

  return (
    <div
      className="fixed inset-0 z-[9998] bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 lg:p-6"
      onClick={handleSaveAndClose}
    >
      <div
        className="w-full max-w-5xl bg-white dark:bg-gray-900 rounded-t-[1.75rem] sm:rounded-[1.75rem] shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden flex flex-col h-[92vh] sm:h-[86vh] max-h-[820px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <header className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Sliders className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-gray-900 dark:text-white tracking-tight truncate">
                {t('Налаштування станцій', 'Station Configuration')}
              </h2>
              <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                <span className="truncate max-w-[180px] sm:max-w-[260px] font-medium">
                  {getLocalizedEnterpriseName(enterpriseName, lang)}
                </span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={async () => {
                    if (isSaving) return;
                    if (isDirty) {
                      setIsSaving(true);
                      setSaveError(null);
                      try {
                        await onApplyConfig({
                          selectedSensors: draftSelected,
                          sensorLabels: draftLabels,
                          preIrrigationThresholds: draftThresholds,
                          sensorCalibrations: draftCalibrations,
                        });
                      } catch (err) {
                        console.error('Failed to save sensor configuration before switching sheet:', err);
                        setSaveError(formatCloudSaveError(err, t));
                        setIsSaving(false);
                        return;
                      }
                      setIsSaving(false);
                    }
                    onClose();
                    onOpenEnterprises();
                  }}
                  className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-bold hover:underline whitespace-nowrap shrink-0"
                >
                  <Building2 className="w-3 h-3" />
                  {t('Змінити таблицю', 'Switch sheet')}
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 flex items-center justify-center text-gray-400 hover:text-gray-800 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-colors shrink-0"
            aria-label={t('Закрити без збереження', 'Close without saving')}
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Body: Master-Detail Split */}
        {sensorColumns.length === 0 ? (
          <div className="flex-grow flex flex-col items-center justify-center p-8 text-center space-y-2">
            <p className="text-sm font-bold text-gray-600 dark:text-gray-300">
              {t(
                'У підключеній Google Таблиці поки не знайдено станцій.',
                'No stations found in the connected Google Sheet yet.'
              )}
            </p>
            <p className="text-xs text-gray-400 max-w-sm">
              {t(
                'Перевірте підключене підприємство або дочекайтеся перших даних від датчиків.',
                'Check the connected enterprise or wait for the first sensor readings.'
              )}
            </p>
          </div>
        ) : (
          <div className="flex-grow flex flex-col lg:flex-row min-h-0 overflow-hidden">
            {/* Left Sidebar (Desktop) / Top Horizontal Station Selector (Mobile) */}
            <aside className="lg:w-[270px] shrink-0 border-b lg:border-b-0 lg:border-r border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-950/60 flex flex-col min-h-0">
              <div className="px-4 py-3 border-b border-gray-200/80 dark:border-gray-800/80 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-gray-600 dark:text-gray-300 tabular-nums">
                  {t('Станції', 'Stations')} ({draftSelected.length}/{sensorColumns.length})
                </span>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setDraftSelected([...sensorColumns]);
                      setIsDirty(true);
                    }}
                    className="font-bold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    {t('Всі', 'All')}
                  </button>
                  <span className="text-gray-300 dark:text-gray-700" aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftSelected([]);
                      setIsDirty(true);
                    }}
                    className="font-semibold text-gray-500 dark:text-gray-400 hover:text-red-500 whitespace-nowrap"
                  >
                    {t('Приховати', 'Hide')}
                  </button>
                </div>
              </div>

              <div className="flex lg:flex-col gap-1.5 p-2.5 overflow-x-auto lg:overflow-y-auto custom-scrollbar">
                {sensorColumns.map((sensor) => {
                  const sCal = ensureBaseCalibration(sensor, draftCalibrations[sensor]);
                  const sActive = sensor === currentSensor;
                  const sChecked = draftSelected.includes(sensor);
                  const sTitle = getShortSensorName(sensor, draftLabels[sensor], lang);
                  const sMode = sCal.mode || 'relative';
                  const sAgro = sMode === 'agronomic' ? resolveStationAgronomics(sCal, draftThresholds[sensor]) : null;
                  const sCropName = sAgro ? getLocalizedCropName(sAgro.cropId, lang, sCal.cropName) : '';
                  const sRaw = latestData ? latestData[`raw_${sensor}`] : undefined;
                  const sLive = sRaw !== undefined && sRaw !== null && !isNaN(Number(sRaw)) ? Number(sRaw) : null;

                  return (
                    <div
                      key={sensor}
                      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border transition-colors shrink-0 lg:shrink cursor-pointer min-w-[185px] lg:min-w-0 ${
                        sActive
                          ? 'bg-white dark:bg-gray-900 border-blue-500/70 dark:border-blue-500/70 shadow-sm'
                          : 'bg-transparent border-transparent hover:bg-white/70 dark:hover:bg-gray-900/60 hover:border-gray-200 dark:hover:border-gray-800'
                      }`}
                      onClick={() => handleSelectStation(sensor)}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleSelected(sensor);
                        }}
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          sChecked
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800'
                        }`}
                        title={
                          sChecked
                            ? t('Приховати станцію на графіку', 'Hide station on chart')
                            : t('Показувати станцію на графіку', 'Show station on chart')
                        }
                        aria-label={`${t('Перемкнути видимість', 'Toggle visibility')} ${sTitle}`}
                      >
                        {sChecked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                      </button>

                      <div className="min-w-0 flex-grow">
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className={`text-xs font-bold truncate ${
                              sActive
                                ? 'text-gray-900 dark:text-white'
                                : 'text-gray-700 dark:text-gray-300'
                            }`}
                          >
                            {sTitle}
                          </span>
                          {sLive !== null && (
                            <span className="text-[11px] font-semibold text-gray-400 tabular-nums shrink-0">
                              {sLive}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate mt-0.5">
                          {sMode === 'agronomic' && sAgro
                            ? `${
                                sAgro.cultivationType === 'greenhouse'
                                  ? sAgro.isNurseryMode
                                    ? t('Розсадник', 'Nursery')
                                    : t('Теплиця', 'Greenhouse')
                                  : t('Поле', 'Field')
                              } · ${sCropName}`
                            : `${t('Відносний', 'Relative')} · ${formatModelShortLabel(getSensorModel(sCal))}`}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </aside>

            {/* Right Main Station Workspace */}
            <div className="flex-grow overflow-y-auto custom-scrollbar px-5 sm:px-7 py-5 space-y-6 bg-white dark:bg-gray-900">
              {/* 1. Station Title + Live Calculation Strip */}
              <section className="space-y-4 pb-5 border-b border-gray-200 dark:border-gray-800">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="flex-grow min-w-0 max-w-md space-y-1">
                    <label
                      htmlFor="station-display-name"
                      className="block text-xs font-semibold text-gray-500 dark:text-gray-400"
                    >
                      {t('Назва станції', 'Station name')} · ID #{stationId}
                    </label>
                    <input
                      id="station-display-name"
                      type="text"
                      value={label}
                      placeholder={getShortSensorName(currentSensor, undefined, lang)}
                      onChange={(e) => handleLabelChange(currentSensor, e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/70 text-sm font-bold text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
                    />
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300 cursor-pointer select-none py-2">
                    <input
                      type="checkbox"
                      checked={isSensorSelected}
                      onChange={() => handleToggleSelected(currentSensor)}
                      className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    {t('Показувати на графіку', 'Show on chart')}
                  </label>
                </div>

                {/* Live Calculation Preview Bar */}
                <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-4 py-3 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200/80 dark:border-gray-800 text-xs tabular-nums">
                  <div className="flex items-center gap-2 flex-wrap text-gray-600 dark:text-gray-300">
                    <span className="font-semibold text-gray-500 dark:text-gray-400">
                      {t('Поточні дані:', 'Live reading:')}
                    </span>
                    <span className="font-bold text-gray-900 dark:text-white">
                      ADC {liveAdc !== null ? liveAdc : '—'}
                    </span>
                    {previewEval && (
                      <>
                        <span className="text-gray-300 dark:text-gray-600" aria-hidden="true">→</span>
                        {previewEval.mode === 'agronomic' ? (
                          previewEval.vwc !== null && previewEval.awPercent !== null ? (
                            <>
                              <span className="font-black text-gray-900 dark:text-white">
                                {previewEval.vwc.toFixed(1)}% VWC
                              </span>
                              <span className="text-gray-300 dark:text-gray-600" aria-hidden="true">·</span>
                              <span className={`font-black ${previewEval.colorClass}`}>
                                {previewEval.awPercent.toFixed(0)}% AW
                              </span>
                              <span className="text-gray-300 dark:text-gray-600" aria-hidden="true">·</span>
                              <span className={`font-bold ${previewEval.colorClass}`}>
                                {getLocalizedMoistureLabel(previewEval, lang)}
                              </span>
                            </>
                          ) : (
                            <span className={`font-bold ${previewEval.colorClass}`}>
                              {getLocalizedMoistureLabel(previewEval, lang)}
                            </span>
                          )
                        ) : previewEval.index !== null ? (
                          <>
                            <span className={`font-black ${previewEval.colorClass}`}>
                              {previewEval.index.toFixed(1)} / 100
                            </span>
                            <span className="text-gray-300 dark:text-gray-600" aria-hidden="true">·</span>
                            <span className={`font-bold ${previewEval.colorClass}`}>
                              {getLocalizedMoistureLabel(previewEval, lang)}
                            </span>
                          </>
                        ) : (
                          <span className={`font-bold ${previewEval.colorClass}`}>
                            {getLocalizedMoistureLabel(previewEval, lang)}
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  {mode === 'agronomic' && (
                    <div className="text-gray-500 dark:text-gray-400 font-semibold">
                      {t('Поріг:', 'Threshold:')}{' '}
                      <span className="font-black text-blue-600 dark:text-blue-400">
                        {resolvedAgro.thresholdVwc.toFixed(1)}% VWC
                      </span>
                      {previewEval?.waterReserveMm !== null && previewEval?.waterReserveMm !== undefined && (
                        <>
                          {' '}· {t('Запас', 'Reserve')}{' '}
                          <span className="font-bold text-gray-900 dark:text-white">
                            {previewEval.waterReserveMm.toFixed(1)} {t('мм', 'mm')}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </section>

              {/* 2. Structured 4-Section Station Settings */}
              <section className="space-y-5">
                {/* Clean 4-Section Horizontal Stepper */}
                <nav
                  aria-label={t('Розділи налаштування станції', 'Station settings sections')}
                  className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-gray-100 dark:bg-gray-800/80"
                >
                  {stationSteps.map((st) => {
                    const Icon = st.icon;
                    const isActiveStep = wizardStep === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setWizardStep(st.id)}
                        className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                          isActiveStep
                            ? 'bg-white dark:bg-gray-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                            : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden sm:inline">{st.title}</span>
                        <span className="sm:hidden">{st.id}. {st.short}</span>
                      </button>
                    );
                  })}
                </nav>

                {/* ================= STEP 4: CALIBRATION (SENSOR & BATTERY) ================= */}
                {wizardStep === 4 && (
                  <div className="space-y-5">
                    {/* Sub-tabs: Sensor | Battery */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-200 dark:border-gray-800">
                      <div
                        role="tablist"
                        aria-label={t('Підрозділи калібрування', 'Calibration subsections')}
                        className="inline-flex p-1 rounded-xl bg-gray-100 dark:bg-gray-800 self-start"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={calibrationTab === 'sensor'}
                          onClick={() => setCalibrationTab('sensor')}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                            calibrationTab === 'sensor'
                              ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm'
                              : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                          }`}
                        >
                          <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                          {t('Датчик', 'Sensor')}
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={calibrationTab === 'battery'}
                          onClick={() => setCalibrationTab('battery')}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                            calibrationTab === 'battery'
                              ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm'
                              : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                          }`}
                        >
                          <BatteryCharging className="w-3.5 h-3.5 shrink-0" />
                          {t('Акумулятор', 'Battery')}
                        </button>
                      </div>

                      {calibrationTab === 'sensor' && (
                        <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                          <span>
                            {t('Активний режим:', 'Active mode:')}{' '}
                            <strong className="text-gray-800 dark:text-gray-100">
                              {mode === 'agronomic'
                                ? t('Агрономічний AW%', 'Agronomic AW%')
                                : t('Відносний (0–100)', 'Relative (0–100)')}
                            </strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => setWizardStep(3)}
                            className="font-bold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                          >
                            {t('Змінити режим', 'Switch mode')}
                          </button>
                        </div>
                      )}
                    </div>

                    {calibrationTab === 'sensor' ? (
                      mode === 'agronomic' ? (
                        <div className="space-y-5">
                          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-800 text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                            <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                            <div>
                              <strong className="text-gray-900 dark:text-white">
                                {t('Калібрування датчика (Агрономічний режим).', 'Sensor calibration (Agronomic mode).')}
                              </strong>{' '}
                              {effectiveModel === 'SEN0308'
                                ? t(
                                    'Для SEN0308 за замовчуванням зафіксовані стартові точки: верхня межа зволоження (RAW FC) = 0, точка в’янення (RAW PWP) = 850. За потреби ви можете змінити їх або увімкнути експериментальну таблицю.',
                                    'By default, SEN0308 uses fixed starting points: upper moisture limit (RAW FC) = 0, wilting point (RAW PWP) = 850. You can refine them or switch to the experimental lookup table.'
                                  )
                                : t(
                                    'Для V1.6.1 за замовчуванням зафіксовані стартові точки: верхня межа зволоження (RAW FC) = 900, точка в’янення (RAW PWP) = 1100. Кнопка «Зараз» підставить поточне значення з датчика.',
                                    'By default, V1.6.1 uses fixed starting points: upper moisture limit (RAW FC) = 900, wilting point (RAW PWP) = 1100. Click "Now" to insert the current live reading.'
                                  )}
                            </div>
                          </div>

                      {/* Sensor Model Selector */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <span className="text-xs font-bold text-gray-700 dark:text-gray-200 block">
                            {t('Модель фізичного датчика', 'Physical sensor model')}
                          </span>
                          <span className="text-xs text-gray-500 dark:text-gray-400">
                            {t('Оберіть тип сенсора, встановленого на станції', 'Select the sensor probe installed on this station')}
                          </span>
                        </div>

                        <div className="inline-flex p-1 rounded-xl bg-gray-100 dark:bg-gray-800 self-start sm:self-auto">
                          {(['SEN0308', 'V1.2'] as SensorModel[]).map((modelOpt) => (
                            <button
                              key={modelOpt}
                              type="button"
                              onClick={() => handleModelChange(modelOpt)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                                effectiveModel === modelOpt
                                  ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm'
                                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                              }`}
                            >
                              {formatModelFullLabel(modelOpt)}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Calibration Source Switcher for SEN0308 */}
                      {effectiveModel === 'SEN0308' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => handleToggleSen0308Source(false)}
                            className={`text-left p-3 rounded-xl border transition-colors ${
                              !useSen0308Experimental
                                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-500 dark:border-emerald-600'
                                : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-black text-gray-900 dark:text-white">
                                {t('Опорні точки (PWP / FC / SAT)', 'Reference points (PWP / FC / SAT)')}
                              </span>
                              {!useSen0308Experimental && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                              {t(
                                'За замовчуванням · верхня межа 0, PWP 850 (можна підкоригувати вручну)',
                                'Default · upper limit 0, PWP 850 (can be refined manually)'
                              )}
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleSen0308Source(true)}
                            className={`text-left p-3 rounded-xl border transition-colors ${
                              useSen0308Experimental
                                ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-500 dark:border-blue-600'
                                : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-black text-gray-900 dark:text-white">
                                {t('Експериментальна таблиця SEN0308', 'SEN0308 experimental table')}
                              </span>
                              {useSen0308Experimental && (
                                <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                              {t(
                                'Опційно · 19 точок (0–3100 RAW) під піщаний, суглинковий і глинистий ґрунти',
                                'Optional · 19 points (0–3100 RAW) for sandy, loam, and clay soils'
                              )}
                            </p>
                          </button>
                        </div>
                      )}

                      {useSen0308Experimental ? (
                        /* Experimental SEN0308 Active View */
                        <div className="space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 p-4 rounded-xl bg-gray-50/80 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-800">
                            <div className="space-y-1">
                              <div className="text-xs font-bold text-gray-900 dark:text-white">
                                {t('Активна крива експерименту:', 'Active experimental curve:')} {localizedSen0308CurveLabel}
                              </div>
                              <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed max-w-md">
                                {t(
                                  'Крива автоматично підлаштовується під тип ґрунту, обраний на Кроці 2. Нижче можна уточнити поріг повітря (AIR).',
                                  'The curve automatically adapts to the soil type selected in Step 2. You can fine-tune the AIR threshold below.'
                                )}
                              </p>
                            </div>

                            <div className="w-full sm:w-48 space-y-1 shrink-0 tabular-nums">
                              <div className="flex items-center justify-between gap-2">
                                <label className="text-[11px] font-bold text-gray-700 dark:text-gray-300">
                                  {t('Поріг повітря (RAW AIR)', 'Air threshold (RAW AIR)')}
                                </label>
                                {liveAdc !== null && (
                                  <button
                                    type="button"
                                    onClick={() => handleAgronomicPointChange('rawAir', String(Math.round(liveAdc)))}
                                    className="inline-flex items-center gap-0.5 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                                  >
                                    <Crosshair className="w-3 h-3" />
                                    {t('Зараз', 'Now')}
                                  </button>
                                )}
                              </div>
                              <input
                                type="number"
                                min={0}
                                max={4095}
                                value={agroPoints.rawAir ?? SEN0308_EXPERIMENTAL_DEFAULT_AIR}
                                onChange={(e) => handleAgronomicPointChange('rawAir', e.target.value)}
                                placeholder={String(SEN0308_EXPERIMENTAL_DEFAULT_AIR)}
                                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-bold text-gray-900 dark:text-white"
                              />
                            </div>
                          </div>

                          {/* Expandable Experimental Reference Table */}
                          <div className="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setShowSen0308Table((prev) => !prev)}
                              className="w-full flex items-center justify-between px-4 py-2.5 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800/60 text-xs font-bold text-gray-700 dark:text-gray-200 transition-colors"
                            >
                              <span>
                                {t(
                                  'Таблиця експерименту SEN0308 (19 точок · 0–3100 RAW)',
                                  'SEN0308 experimental table (19 points · 0–3100 RAW)'
                                )}
                              </span>
                              <ChevronDown
                                className={`w-4 h-4 text-gray-400 transition-transform ${
                                  showSen0308Table ? 'rotate-180' : ''
                                }`}
                              />
                            </button>

                            {showSen0308Table && (
                              <div className="max-h-56 overflow-y-auto border-t border-gray-200 dark:border-gray-800 custom-scrollbar">
                                <table className="w-full text-left border-collapse text-xs tabular-nums">
                                  <thead className="sticky top-0 bg-gray-50 dark:bg-gray-800 text-[10px] font-bold uppercase text-gray-500 dark:text-gray-400">
                                    <tr>
                                      <th className="py-2 px-3">RAW</th>
                                      <th className="py-2 px-2 text-right">{t('Напруга, В', 'Voltage, V')}</th>
                                      <th
                                        className={`py-2 px-2 text-right ${
                                          activeSen0308CurveKey === 'sand'
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : ''
                                        }`}
                                      >
                                        {t('Піщаний, %', 'Sandy, %')}
                                      </th>
                                      <th
                                        className={`py-2 px-2 text-right ${
                                          activeSen0308CurveKey === 'loam' ||
                                          activeSen0308CurveKey === 'sandy_loam' ||
                                          activeSen0308CurveKey === 'clay_loam'
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : ''
                                        }`}
                                      >
                                        {t('Суглинковий, %', 'Loam, %')}
                                      </th>
                                      <th
                                        className={`py-2 px-3 text-right ${
                                          activeSen0308CurveKey === 'clay'
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : ''
                                        }`}
                                      >
                                        {t('Глинистий, %', 'Clay, %')}
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800 text-gray-700 dark:text-gray-300">
                                    {SEN0308_EXPERIMENTAL_TABLE.map((row, idx) => {
                                      const nextRow = SEN0308_EXPERIMENTAL_TABLE[idx + 1];
                                      const isNearLive =
                                        liveAdc !== null &&
                                        ((liveAdc >= row.raw && nextRow && liveAdc < nextRow.raw) ||
                                          (idx === SEN0308_EXPERIMENTAL_TABLE.length - 1 && liveAdc >= row.raw));
                                      return (
                                        <tr
                                          key={row.raw}
                                          className={
                                            isNearLive
                                              ? 'bg-emerald-50/80 dark:bg-emerald-950/30 font-bold'
                                              : 'hover:bg-gray-50 dark:hover:bg-gray-800/40'
                                          }
                                        >
                                          <td className="py-1.5 px-3 font-bold text-gray-900 dark:text-white">
                                            {row.raw}
                                          </td>
                                          <td className="py-1.5 px-2 text-right text-gray-500 dark:text-gray-400">
                                            {row.voltage.toFixed(3)}
                                          </td>
                                          <td
                                            className={`py-1.5 px-2 text-right ${
                                              activeSen0308CurveKey === 'sand'
                                                ? 'font-black text-emerald-700 dark:text-emerald-400'
                                                : ''
                                            }`}
                                          >
                                            {row.sandVwc.toFixed(2)}
                                          </td>
                                          <td
                                            className={`py-1.5 px-2 text-right ${
                                              activeSen0308CurveKey === 'loam'
                                                ? 'font-black text-emerald-700 dark:text-emerald-400'
                                                : ''
                                            }`}
                                          >
                                            {row.loamVwc.toFixed(2)}
                                          </td>
                                          <td
                                            className={`py-1.5 px-3 text-right ${
                                              activeSen0308CurveKey === 'clay'
                                                ? 'font-black text-emerald-700 dark:text-emerald-400'
                                                : ''
                                            }`}
                                          >
                                            {row.clayVwc.toFixed(2)}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        /* Manual 3-Point Calibration Inputs */
                        <div className="space-y-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-gray-700 dark:text-gray-200">
                              {t('Опорні точки станції (RAW ADC)', 'Station reference points (RAW ADC)')}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCalibration(currentSensor, (current) => ({
                                  ...current,
                                  mode: 'agronomic',
                                  agronomicPoints: getSuggestedAgronomicPoints(effectiveModel),
                                }))
                              }
                              className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              {t('Підставити стартові точки', 'Fill suggested points')}
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {[
                              {
                                key: 'rawPwp' as const,
                                label: t("RAW PWP · Точка в'янення (0% AW)", 'RAW PWP · Wilting point (0% AW)'),
                                hint: t(
                                  'Сигнал у майже сухому ґрунті (не в повітрі!). Нижня межа доступної вологи.',
                                  'Reading in nearly dry soil (not air!). Lower bound of plant-available water.'
                                ),
                                placeholder: effectiveModel === 'V1.2' ? '1100' : '850',
                                accent: 'text-red-600 dark:text-red-400',
                              },
                              {
                                key: 'rawFc' as const,
                                label: t(
                                  'RAW FC · Верхня межа зволоження (100% AW)',
                                  'RAW FC · Upper moisture limit (100% AW)'
                                ),
                                hint: t(
                                  'Ключова точка: польова вологоємність (верхня межа доступної вологи, 100% AW).',
                                  'Key point: field capacity (upper limit of available moisture, 100% AW).'
                                ),
                                placeholder: effectiveModel === 'V1.2' ? '900' : '0',
                                accent: 'text-emerald-600 dark:text-emerald-400',
                              },
                              {
                                key: 'rawSat' as const,
                                label: t('RAW SAT · Повне насичення', 'RAW SAT · Full saturation'),
                                hint: t(
                                  'Найнижчий ADC одразу після повного заливання ґрунту водою (заповнені всі пори).',
                                  'Lowest ADC immediately after saturating soil with water (all pores filled).'
                                ),
                                placeholder: effectiveModel === 'V1.2' ? '750' : '0',
                                accent: 'text-sky-600 dark:text-sky-400',
                              },
                              {
                                key: 'rawAir' as const,
                                label: t('RAW AIR · Повітря (втрата контакту)', 'RAW AIR · Air (contact lost)'),
                                hint: t(
                                  'Сухий датчик у повітрі. Вище цього ADC система показує статус AIR.',
                                  'Dry probe in open air. Readings above this ADC trigger the AIR status.'
                                ),
                                placeholder: effectiveModel === 'V1.2' ? '2500' : '3150',
                                accent: 'text-gray-600 dark:text-gray-300',
                              },
                            ].map((field) => (
                              <div key={field.key} className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <label className={`text-xs font-bold ${field.accent}`}>
                                    {field.label}
                                  </label>
                                  {liveAdc !== null && (
                                    <button
                                      type="button"
                                      onClick={() => handleAgronomicPointChange(field.key, String(Math.round(liveAdc)))}
                                      className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                                    >
                                      <Crosshair className="w-3 h-3" />
                                      {t('Зараз', 'Now')} ({liveAdc})
                                    </button>
                                  )}
                                </div>
                                <input
                                  type="number"
                                  min={0}
                                  max={4095}
                                  value={agroPoints[field.key] ?? ''}
                                  onChange={(e) => handleAgronomicPointChange(field.key, e.target.value)}
                                  placeholder={field.placeholder}
                                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
                                />
                                <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug">
                                  {field.hint}
                                </p>
                              </div>
                            ))}
                          </div>

                          {hasInvalidAgro && (
                            <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs font-semibold text-red-700 dark:text-red-300">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              {t(
                                'Задайте різні числові значення для RAW PWP та RAW FC, інакше неможливо обчислити VWC% і AW%.',
                                'Enter distinct numeric values for RAW PWP and RAW FC to compute VWC% and AW%.'
                              )}
                            </div>
                          )}

                          {hasInvertedAgroOrder && (
                            <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs font-semibold text-amber-800 dark:text-amber-300">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              {t(
                                'Перевірте порядок точок: для ємнісного датчика RAW SAT має бути нижчим за RAW FC, а RAW FC нижчим за RAW PWP.',
                                'Check point order: for capacitive probes, RAW SAT must be lower than RAW FC, and RAW FC lower than RAW PWP.'
                              )}
                            </div>
                          )}

                          {isLiveBelowSat && (
                            <div className="flex items-start gap-2 p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/50 text-xs text-sky-800 dark:text-sky-300 leading-relaxed">
                              <Info className="w-4 h-4 shrink-0 mt-0.5" />
                              <span>
                                {lang === 'en' ? (
                                  <>
                                    Live ADC (<strong>{liveAdc}</strong>) is below RAW SAT (<strong>{agroPoints.rawSat}</strong>), so moisture is clamped to full saturation <strong>{effectiveSoilThresholds.sat}% VWC</strong>. If the soil is not flooded, refine RAW SAT and RAW FC.
                                  </>
                                ) : (
                                  <>
                                    Поточний ADC (<strong>{liveAdc}</strong>) нижчий за введений RAW SAT (<strong>{agroPoints.rawSat}</strong>), тому вологість зараз обмежена на рівні повного насичення <strong>{effectiveSoilThresholds.sat}% VWC</strong>. Якщо ґрунт насправді не затоплений — уточніть RAW SAT та RAW FC.
                                  </>
                                )}
                              </span>
                            </div>
                          )}

                          <label className="flex items-start gap-3 p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/30 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={Boolean(agroPoints.verified)}
                              onChange={() =>
                                handleUpdateCalibration(currentSensor, (current) => {
                                  const basePoints =
                                    current.agronomicPoints || getSuggestedAgronomicPoints(getSensorModel(current));
                                  return {
                                    ...current,
                                    agronomicPoints: { ...basePoints, verified: !basePoints.verified },
                                  };
                                })
                              }
                              className="mt-0.5 w-4 h-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                            />
                            <div className="space-y-0.5">
                              <div className="text-xs font-bold text-gray-900 dark:text-white">
                                {t('Точки підтверджено польовим вимірюванням', 'Points confirmed by field measurement')}
                              </div>
                              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                                {t(
                                  'Якщо ви залишили орієнтовні значення, зніміть позначку — на картці залишиться нагадування «AW% · модель».',
                                  'If you kept default estimates, uncheck this — the card will display an "AW% · model" reminder.'
                                )}
                              </p>
                            </div>
                          </label>
                        </div>
                      )}
                        </div>
                      ) : (
                        /* Relative Mode Sensor Calibration */
                        <div className="space-y-5">
                          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-800 text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                            <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                            <div>
                              {lang === 'en' ? (
                                <>
                                  <strong className="text-gray-900 dark:text-white">Sensor calibration (Relative index 0–100).</strong> Choose a sensor model or set custom <strong>Air</strong>, <strong>Dry (0%)</strong>, and <strong>Wet (100%)</strong> ADC points. If left blank, the factory curve is used.
                                </>
                              ) : (
                                <>
                                  <strong className="text-gray-900 dark:text-white">Калібрування датчика (Відносний індекс 0–100).</strong> Оберіть модель датчика або задайте власні точки ADC: <strong>Повітря</strong>, <strong>Сухий (0%)</strong> і <strong>Мокрий (100%)</strong>. Якщо поля порожні, діє заводська характеристика моделі.
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="space-y-0.5">
                              <span className="text-xs font-bold text-gray-700 dark:text-gray-200 block">
                                {t('Модель фізичного датчика', 'Physical sensor model')}
                              </span>
                              <span className="text-xs text-gray-500 dark:text-gray-400">
                                {t('Оберіть тип сенсора, встановленого на станції', 'Select the sensor probe installed on this station')}
                              </span>
                            </div>

                            <div className="flex items-center gap-3 flex-wrap">
                              <div className="inline-flex p-1 rounded-xl bg-gray-100 dark:bg-gray-800">
                                {(['SEN0308', 'V1.2'] as SensorModel[]).map((modelOpt) => (
                                  <button
                                    key={modelOpt}
                                    type="button"
                                    onClick={() => handleModelChange(modelOpt)}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                                      effectiveModel === modelOpt
                                        ? 'bg-white dark:bg-gray-900 text-blue-600 dark:text-blue-400 shadow-sm'
                                        : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                                    }`}
                                  >
                                    {formatModelFullLabel(modelOpt)}
                                  </button>
                                ))}
                              </div>

                              {hasAnyCustomRelative && (
                                <button
                                  type="button"
                                  onClick={() => handleResetRelativeCalibration(currentSensor)}
                                  className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  {t('Скинути ручні точки', 'Reset manual points')}
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 tabular-nums">
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <label className="text-xs font-bold text-red-600 dark:text-red-400">
                                  {t('Повітря (AIR)', 'Air (AIR)')}
                                </label>
                                {liveAdc !== null && (
                                  <button
                                    type="button"
                                    onClick={() => handleAirAdcChange(String(Math.round(liveAdc)))}
                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                                  >
                                    <Crosshair className="w-3 h-3" />
                                    {t('Зараз', 'Now')}
                                  </button>
                                )}
                              </div>
                              <input
                                type="number"
                                min={0}
                                max={4095}
                                value={calibration.airAdc ?? ''}
                                onChange={(e) => handleAirAdcChange(e.target.value)}
                                placeholder={String(defaults.airAdc)}
                                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white placeholder:text-gray-400"
                              />
                              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                                {t('Вище цього ADC — датчик у повітрі', 'Above this ADC — probe is in air')}
                              </p>
                            </div>

                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <label className="text-xs font-bold text-amber-600 dark:text-amber-400">
                                  {t('Сухий (0%)', 'Dry (0%)')}
                                </label>
                                {liveAdc !== null && (
                                  <button
                                    type="button"
                                    onClick={() => handleRelativeAdcChange('dryAdc', String(Math.round(liveAdc)))}
                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                                  >
                                    <Crosshair className="w-3 h-3" />
                                    {t('Зараз', 'Now')}
                                  </button>
                                )}
                              </div>
                              <input
                                type="number"
                                min={0}
                                max={4095}
                                value={calibration.dryAdc !== undefined ? calibration.dryAdc : ''}
                                onChange={(e) => handleRelativeAdcChange('dryAdc', e.target.value)}
                                placeholder={String(defaults.dryAdc)}
                                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white placeholder:text-gray-400"
                              />
                              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                                {t('Показник у сухому ґрунті', 'Reading in dry soil')}
                              </p>
                            </div>

                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <label className="text-xs font-bold text-blue-600 dark:text-blue-400">
                                  {t('Мокрий (100%)', 'Wet (100%)')}
                                </label>
                                {liveAdc !== null && (
                                  <button
                                    type="button"
                                    onClick={() => handleRelativeAdcChange('wetAdc', String(Math.round(liveAdc)))}
                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                                  >
                                    <Crosshair className="w-3 h-3" />
                                    {t('Зараз', 'Now')}
                                  </button>
                                )}
                              </div>
                              <input
                                type="number"
                                min={0}
                                max={4095}
                                value={calibration.wetAdc !== undefined ? calibration.wetAdc : ''}
                                onChange={(e) => handleRelativeAdcChange('wetAdc', e.target.value)}
                                placeholder={String(defaults.wetAdc)}
                                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white placeholder:text-gray-400"
                              />
                              <p className="text-[11px] text-gray-500 dark:text-gray-400">
                                {t('Показник у вологому ґрунті', 'Reading in wet soil')}
                              </p>
                            </div>
                          </div>

                          {hasInvalidRelative && (
                            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs font-semibold text-red-700 dark:text-red-300">
                              <AlertTriangle className="w-4 h-4 shrink-0" />
                              {t(
                                'Показники «Сухий» та «Мокрий» мають відрізнятися.',
                                '"Dry" and "Wet" readings must be different.'
                              )}
                            </div>
                          )}
                        </div>
                      )
                    ) : (
                      /* Battery Calibration Sub-tab */
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <BatteryCharging className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <div>
                              <h3 className="text-sm font-black text-gray-900 dark:text-white leading-tight">
                                {t('Калібрування акумулятора', 'Battery Calibration')}
                              </h3>
                              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                                {t(
                                  'Розрахунок заряду за напругою з колонки Voltage (F) із коефіцієнтом корекції дільника',
                                  'Charge calculation from Voltage column (F) using voltage divider correction factor'
                                )}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateCalibration(currentSensor, (current) => ({
                                ...current,
                                batteryCorrection: undefined,
                              }))
                            }
                            disabled={!isCustomBatteryCorrection}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-[11px] font-bold text-gray-700 dark:text-gray-200 hover:border-blue-400 disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {t('Відновити стандартний коефіцієнт', 'Restore default factor')}
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 tabular-nums">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label className="text-xs font-bold text-gray-700 dark:text-gray-200">
                                {t('Отримана напруга, В', 'Received voltage, V')}
                              </label>
                              {liveVoltageNum !== null &&
                                batteryPreviewVoltageBySensor[currentSensor] !== undefined && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setBatteryPreviewVoltageBySensor((prev) => {
                                        const next = { ...prev };
                                        delete next[currentSensor];
                                        return next;
                                      })
                                    }
                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                                  >
                                    <Crosshair className="w-3 h-3" />
                                    {t('Зі станції', 'From station')} ({liveVoltageNum.toFixed(2)} {t('В', 'V')})
                                  </button>
                                )}
                            </div>
                            <input
                              type="number"
                              min={2.0}
                              max={4.8}
                              step={0.01}
                              value={batteryVoltageInputValue}
                              onChange={(e) =>
                                setBatteryPreviewVoltageBySensor((prev) => ({
                                  ...prev,
                                  [currentSensor]: e.target.value,
                                }))
                              }
                              placeholder={t('Напр. 3.80', 'e.g. 3.80')}
                              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
                            />
                            <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug">
                              {liveVoltageNum !== null
                                ? lang === 'en'
                                  ? `Raw value from station column F: ${liveVoltageNum.toFixed(2)} V (you can type a test value to preview).`
                                  : `Сире значення з колонки F станції: ${liveVoltageNum.toFixed(2)} В (можна ввести тестове для перевірки).`
                                : t(
                                    'Станція ще не передала напругу в колонку F — введіть тестове значення (2.0–4.8 В) для перевірки формули.',
                                    'Station has not reported Voltage in column F yet — enter a test value (2.0–4.8 V) to preview the formula.'
                                  )}
                            </p>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label className="text-xs font-bold text-gray-700 dark:text-gray-200">
                                {t('Коефіцієнт корекції', 'Correction factor')}
                              </label>
                              <span className="text-[11px] font-semibold text-gray-400">
                                {t('Стандарт:', 'Default:')} {BATTERY_CORRECTION.toFixed(6)} (2.0 / 2.2)
                              </span>
                            </div>
                            <input
                              type="number"
                              min={0.5}
                              max={1.5}
                              step={0.001}
                              value={
                                calibration.batteryCorrection !== undefined
                                  ? calibration.batteryCorrection
                                  : Number(BATTERY_CORRECTION.toFixed(6))
                              }
                              onChange={(e) => {
                                const raw = e.target.value;
                                const parsed = raw === '' ? undefined : Number(raw);
                                handleUpdateCalibration(currentSensor, (current) => ({
                                  ...current,
                                  batteryCorrection:
                                    parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined,
                                }));
                              }}
                              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
                            />
                            <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug">
                              {t(
                                'Формула: V_скор = V_отрим × коефіцієнт. Для TX v6.0 (дільник 1:2) стандартно 2.0 / 2.2.',
                                'Formula: V_corr = V_raw × factor. For TX v6.0 (1:2 divider), default is 2.0 / 2.2.'
                              )}
                            </p>
                          </div>
                        </div>

                        {/* Live Calculation Preview */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
                          <div className="p-3.5 rounded-xl bg-gray-50/70 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-800 flex items-center justify-between gap-3">
                            <div>
                              <div className="text-[11px] font-bold text-gray-500 dark:text-gray-400">
                                {t('Скоригована напруга', 'Corrected voltage')}
                              </div>
                              <div className="text-2xl font-black text-gray-900 dark:text-white mt-0.5 tracking-tight">
                                {batteryPreviewEval.correctedVoltage !== null
                                  ? `${batteryPreviewEval.correctedVoltage.toFixed(2)} ${t('В', 'V')}`
                                  : '—'}
                              </div>
                            </div>
                            {batteryPreviewEval.receivedVoltage !== null && (
                              <div className="text-right text-[11px] text-gray-400 font-semibold">
                                <div>
                                  {batteryPreviewEval.receivedVoltage.toFixed(2)} {t('В', 'V')}
                                </div>
                                <div>× {effectiveBatteryCorrection.toFixed(4)}</div>
                              </div>
                            )}
                          </div>

                          <div className="p-3.5 rounded-xl bg-gray-50/70 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-800 flex items-center justify-between gap-3">
                            <div>
                              <div className="text-[11px] font-bold text-gray-500 dark:text-gray-400">
                                {t('Розрахунковий заряд', 'Estimated charge')}
                              </div>
                              <div className="flex items-baseline gap-2 mt-0.5">
                                <span
                                  className={`text-2xl font-black tracking-tight ${
                                    batteryPreviewEval.status === 'normal'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : batteryPreviewEval.status === 'sufficient'
                                      ? 'text-lime-600 dark:text-lime-400'
                                      : batteryPreviewEval.status === 'low'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : batteryPreviewEval.status === 'critical'
                                      ? 'text-red-600 dark:text-red-400'
                                      : 'text-gray-400'
                                  }`}
                                >
                                  {batteryPreviewEval.percent !== null
                                    ? `${batteryPreviewEval.percent}%`
                                    : '—'}
                                </span>
                                <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400">
                                  {batteryPreviewEval.isUncalibrated
                                    ? t('Некалібрований (кол. E)', 'Uncalibrated (col. E)')
                                    : getLocalizedBatteryStatus(batteryPreviewEval.status, lang)}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Collapsible Discharge Curve Reference */}
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => setShowBatteryTable((v) => !v)}
                            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition-colors"
                          >
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform ${
                                showBatteryTable ? 'rotate-180' : ''
                              }`}
                            />
                            {t('Шкала розряду акумулятора (3.30–4.20 В)', 'Battery discharge scale (3.30–4.20 V)')}
                            {batteryPreviewEval.legacyBattery !== null && (
                              <span className="text-gray-400 font-semibold">
                                · {t('Колонка E:', 'Column E:')} {batteryPreviewEval.legacyBattery}%
                              </span>
                            )}
                          </button>

                          {showBatteryTable && (
                            <div className="mt-2 grid grid-cols-5 sm:grid-cols-10 gap-1 text-center tabular-nums">
                              {BATTERY_VOLTAGE_TABLE.map((row) => (
                                <div
                                  key={row.volts}
                                  className="px-1.5 py-1.5 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700"
                                >
                                  <div className="text-[10px] font-bold text-gray-500 dark:text-gray-400">
                                    {row.volts.toFixed(2)} {t('В', 'V')}
                                  </div>
                                  <div className="text-[11px] font-black text-gray-900 dark:text-white">
                                    {row.percent}%
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                  {/* ================= STEP 2: SOIL TYPE ================= */}
                  {wizardStep === 2 && (
                    <div className="space-y-5">
                      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-800 text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                        <Info className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div>
                          <strong className="text-gray-900 dark:text-white">
                            {t('Крок 2. Тип ґрунту ділянки.', 'Step 2. Plot soil type.')}
                          </strong>{' '}
                          {lang === 'en' ? (
                            <>
                              Soil texture defines Permanent Wilting Point (<strong>PWP</strong>), Field Capacity (<strong>FC</strong>), saturation (<strong>SAT</strong>), and the soil factor (<strong>K_soil</strong>).
                            </>
                          ) : (
                            <>
                              Ґрунт визначає об&apos;ємну вологість при в&apos;яненні (<strong>PWP</strong>), польову вологоємність (<strong>FC</strong>), повне насичення (<strong>SAT</strong>) та коефіцієнт ґрунту (<strong>K_ґрунту</strong>).
                            </>
                          )}
                        </div>
                      </div>

                      {/* 6 Core FAO-56 Soil Cards */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {coreSoils.map((soil) => {
                          const active = soilType.id === soil.id;
                          return (
                            <button
                              key={soil.id}
                              type="button"
                              onClick={() => handleSoilChange(soil.id)}
                              className={`text-left p-3 rounded-xl border transition-colors tabular-nums ${
                                active
                                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-500 dark:border-emerald-600'
                                  : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
                              }`}
                            >
                              <div className="text-xs font-black text-gray-900 dark:text-white">
                                {getLocalizedSoilName(soil.id, lang)}
                              </div>
                              <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                                {soil.isIndividual
                                  ? t('Індивід. FC / PWP', 'Custom FC / PWP')
                                  : `FC ${soil.thresholds.fc}% · PWP ${soil.thresholds.pwp}%`}
                              </div>
                              <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                                {t('K_ґрунту', 'K_soil')}: {soil.soilFactor.toFixed(2)}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Extended Soil Types Selector */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                        <label htmlFor="extra-soil-select" className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                          {t('Інші класи ґрунтів (за потреби):', 'Other soil classes (optional):')}
                        </label>
                        <select
                          id="extra-soil-select"
                          value={CORE_SOIL_IDS.has(soilType.id) ? '' : soilType.id}
                          onChange={(e) => e.target.value && handleSoilChange(e.target.value)}
                          className="sm:w-72 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                        >
                          <option value="">{t('Обрати додатковий клас…', 'Select extra soil class…')}</option>
                          {extraSoils.map((soil) => (
                            <option key={soil.id} value={soil.id}>
                              {getLocalizedSoilName(soil.id, lang, true)} (FC {soil.thresholds.fc}% / PWP {soil.thresholds.pwp}%)
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Soil Parameters View / Custom Override */}
                      <div className="pt-4 border-t border-gray-200 dark:border-gray-800 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-gray-800 dark:text-gray-100">
                              {t('Фізичні межі обраного ґрунту', 'Physical limits of selected soil')}
                            </span>
                            <HelpTip
                              text={t(
                                'FC — скільки води ґрунт утримує після дренажу; PWP — коли рослина вже не може брати воду; SAT — усі пори заповнені водою.',
                                'FC — water retained after drainage; PWP — point where plants can no longer extract water; SAT — all soil pores filled with water.'
                              )}
                            />
                          </div>

                          {isCustomSoil && !soilType.isIndividual ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCalibration(currentSensor, (current) => ({
                                  ...current,
                                  customSoilThresholds: undefined,
                                  agronomicSettings: {
                                    ...(current.agronomicSettings || {}),
                                    customSoilFactor: undefined,
                                  },
                                }))
                              }
                              className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline"
                            >
                              <RotateCcw className="w-3 h-3" />
                              {t('Повернути з довідника', 'Reset to defaults')}
                            </button>
                          ) : !soilType.isIndividual ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCalibration(currentSensor, (current) => ({
                                  ...current,
                                  customSoilThresholds: { ...soilType.thresholds },
                                }))
                              }
                              className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              {t('Уточнити вручну', 'Refine manually')}
                            </button>
                          ) : (
                            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              {t('Індивідуальні значення', 'Custom values')}
                            </span>
                          )}
                        </div>

                        {isCustomSoil ? (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                            <div>
                              <label className="block text-[11px] font-bold text-red-600 dark:text-red-400 mb-1">
                                PWP (% VWC)
                              </label>
                              <input
                                type="number"
                                step={0.5}
                                min={1}
                                max={80}
                                value={effectiveSoilThresholds.pwp}
                                onChange={(e) => handleCustomSoilField('pwp', e.target.value)}
                                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mb-1">
                                FC (% VWC)
                              </label>
                              <input
                                type="number"
                                step={0.5}
                                min={5}
                                max={95}
                                value={effectiveSoilThresholds.fc}
                                onChange={(e) => handleCustomSoilField('fc', e.target.value)}
                                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-sky-600 dark:text-sky-400 mb-1">
                                SAT (% VWC)
                              </label>
                              <input
                                type="number"
                                step={0.5}
                                min={10}
                                max={100}
                                value={effectiveSoilThresholds.sat}
                                onChange={(e) => handleCustomSoilField('sat', e.target.value)}
                                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">
                                {t('K_ґрунту', 'K_soil')}
                              </label>
                              <input
                                type="number"
                                step={0.05}
                                min={0.7}
                                max={1.3}
                                value={agroSettings.customSoilFactor ?? resolvedAgro.soilFactor}
                                onChange={(e) =>
                                  updateAgroSettings({
                                    customSoilFactor: e.target.value === '' ? undefined : Number(e.target.value),
                                  })
                                }
                                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-4 gap-3 text-center tabular-nums">
                            <div className="py-2.5 px-2 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200/70 dark:border-gray-800">
                              <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">PWP</div>
                              <div className="text-base font-black text-red-600 dark:text-red-400">
                                {effectiveSoilThresholds.pwp}%
                              </div>
                            </div>
                            <div className="py-2.5 px-2 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200/70 dark:border-gray-800">
                              <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">FC</div>
                              <div className="text-base font-black text-emerald-600 dark:text-emerald-400">
                                {effectiveSoilThresholds.fc}%
                              </div>
                            </div>
                            <div className="py-2.5 px-2 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200/70 dark:border-gray-800">
                              <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">SAT</div>
                              <div className="text-base font-black text-sky-600 dark:text-sky-400">
                                {effectiveSoilThresholds.sat}%
                              </div>
                            </div>
                            <div className="py-2.5 px-2 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200/70 dark:border-gray-800">
                              <div className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                                {t('K_ґрунту', 'K_soil')}
                              </div>
                              <div className="text-base font-black text-gray-900 dark:text-white">
                                {resolvedAgro.soilFactor.toFixed(2)}
                              </div>
                            </div>
                          </div>
                        )}

                        <p className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
                          {t('Діапазон доступної води (FC − PWP):', 'Available water range (FC − PWP):')}{' '}
                          <strong className="text-gray-900 dark:text-white">
                            {(effectiveSoilThresholds.fc - effectiveSoilThresholds.pwp).toFixed(1)}% VWC
                          </strong>
                        </p>
                      </div>
                    </div>
                  )}

                  {/* ================= STEP 1: FIELD / GREENHOUSE (+ NURSERY), CROP, PLANTING DATE & AUTO STAGE ================= */}
                  {wizardStep === 1 && (
                    <div className="space-y-5">
                      {/* 1. Primary Choice: Field vs Greenhouse */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-gray-800 dark:text-gray-100">
                            {t('1. Оберіть тип ділянки', '1. Choose cultivation environment')}
                          </span>
                          <span className="text-[11px] text-gray-400">
                            {t('Поле або Теплиця', 'Field or Greenhouse')}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {(
                            [
                              {
                                value: 'open_field' as CultivationType,
                                icon: Sun,
                                title: t('Поле (Відкритий ґрунт)', 'Field (Open ground)'),
                                desc: t(
                                  'Культура під відкритим небом · прогноз поливу враховує ефективні опади та зовнішній ET₀',
                                  'Open-ground crop · forecast includes effective rainfall and outdoor ET₀'
                                ),
                              },
                              {
                                value: 'greenhouse' as CultivationType,
                                icon: Home,
                                title: t('Теплиця', 'Greenhouse'),
                                desc: t(
                                  'Закритий ґрунт (+ режим «Розсадник» для розсади) · опади не враховуються, діє K_тепл',
                                  'Protected cultivation (+ Nursery mode for seedlings) · rain excluded, uses K_gh'
                                ),
                              },
                            ] as const
                          ).map((opt) => {
                            const Icon = opt.icon;
                            const active = resolvedAgro.cultivationType === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => handleCultivationTypeChange(opt.value)}
                                className={`text-left p-3.5 rounded-xl border transition-all ${
                                  active
                                    ? 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-500 dark:border-emerald-600 shadow-sm'
                                    : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-2 text-sm font-black text-gray-900 dark:text-white">
                                    <Icon
                                      className={`w-4 h-4 ${
                                        active
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : 'text-gray-400'
                                      }`}
                                    />
                                    {opt.title}
                                  </span>
                                  {active && (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  )}
                                </div>
                                <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
                                  {opt.desc}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 1b. Greenhouse-only Sub-mode: Main Crop vs Nursery (Розсадник) + Microclimate */}
                      {resolvedAgro.cultivationType === 'greenhouse' && (
                        <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-900/50 space-y-3.5">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-gray-800 dark:text-gray-100">
                                {t('Режим вирощування в теплиці', 'Greenhouse cultivation mode')}
                              </span>
                              {resolvedAgro.isNurseryMode && (
                                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                                  {t('Касети / розсада · Zr 5–10 см', 'Trays / seedlings · Zr 5–10 cm')}
                                </span>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <button
                                type="button"
                                onClick={() => handleNurseryModeChange(false)}
                                className={`text-left p-3 rounded-xl border transition-colors ${
                                  !resolvedAgro.isNurseryMode
                                    ? 'bg-white dark:bg-gray-900 border-emerald-500 dark:border-emerald-500 shadow-sm'
                                    : 'bg-white/60 dark:bg-gray-900/50 border-gray-200 dark:border-gray-800 hover:border-emerald-300'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-black text-gray-900 dark:text-white">
                                    {t('Основна культура', 'Main crop')}
                                  </span>
                                  {!resolvedAgro.isNurseryMode && (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  )}
                                </div>
                                <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 leading-snug">
                                  {t(
                                    'Повний цикл вегетації в теплиці (від висадки до плодоношення)',
                                    'Full greenhouse growth cycle (from transplanting to harvest)'
                                  )}
                                </p>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleNurseryModeChange(true)}
                                className={`text-left p-3 rounded-xl border transition-colors ${
                                  resolvedAgro.isNurseryMode
                                    ? 'bg-white dark:bg-gray-900 border-emerald-500 dark:border-emerald-500 shadow-sm'
                                    : 'bg-white/60 dark:bg-gray-900/50 border-gray-200 dark:border-gray-800 hover:border-emerald-300'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-gray-900 dark:text-white">
                                    <Sprout className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    {t('Розсадник (для розсади)', 'Nursery (for seedlings)')}
                                  </span>
                                  {resolvedAgro.isNurseryMode && (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  )}
                                </div>
                                <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 leading-snug">
                                  {t(
                                    'Для касет і стаканчиків: 4 фази розсади, неглибоке коріння (5–10 см) і суворіший контроль вологи',
                                    'For trays & pots: 4 seedling stages, shallow roots (5–10 cm), and tighter moisture control'
                                  )}
                                </p>
                              </button>
                            </div>
                          </div>

                          {/* Greenhouse Microclimate K_тепл */}
                          <div className="pt-3 border-t border-emerald-200/70 dark:border-emerald-900/50 space-y-2 tabular-nums">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-gray-800 dark:text-gray-100">
                                  {t('Коефіцієнт мікроклімату теплиці (K_тепл)', 'Greenhouse microclimate factor (K_gh)')}
                                </span>
                                <HelpTip
                                  text={t(
                                    'Поправка до зовнішнього ET₀ (FAO-217): у теплиці немає вітру, а покриття поглинає 20–35% сонячної радіації. Формула: ETc = ET₀ × K_тепл × Kc.',
                                    'Adjustment for greenhouse conditions (FAO-217): no wind inside and glazing absorbs 20–35% of solar radiation. Formula: ETc = ET₀ × K_gh × Kc.'
                                  )}
                                />
                              </div>
                              <input
                                type="number"
                                min={0.4}
                                max={1.5}
                                step={0.05}
                                value={agroSettings.greenhouseFactor ?? resolvedAgro.greenhouseFactor}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  updateAgroSettings({
                                    greenhouseFactor: raw === '' ? undefined : Number(raw),
                                  });
                                }}
                                className="w-20 px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-gray-900 text-xs font-black text-emerald-700 dark:text-emerald-300 text-right focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                              />
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                              {[
                                { val: 0.65, label: t('Притінення', 'Shaded'), sub: '0.65' },
                                { val: 0.75, label: t('Плівка / ПК', 'Film / PC'), sub: t('0.75 · баз.', '0.75 · default') },
                                { val: 0.8, label: t('Скло', 'Glass'), sub: '0.80' },
                                { val: 0.95, label: t('Опалювана', 'Heated'), sub: '0.95' },
                              ].map((preset) => {
                                const isPresetActive =
                                  Math.abs(resolvedAgro.greenhouseFactor - preset.val) < 0.005;
                                return (
                                  <button
                                    key={preset.val}
                                    type="button"
                                    onClick={() => updateAgroSettings({ greenhouseFactor: preset.val })}
                                    className={`px-2.5 py-1.5 rounded-lg border text-left transition-colors ${
                                      isPresetActive
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-800 hover:border-emerald-400'
                                    }`}
                                  >
                                    <div className="text-[11px] font-black leading-tight">{preset.label}</div>
                                    <div
                                      className={`text-[10px] font-semibold ${
                                        isPresetActive ? 'text-emerald-100' : 'text-gray-400'
                                      }`}
                                    >
                                      {preset.sub}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* 2. Crop, Planting Date & Vegetation Period */}
                      <div className="space-y-2.5 pt-1">
                        <span className="block text-xs font-bold text-gray-800 dark:text-gray-100">
                          {resolvedAgro.isNurseryMode
                            ? t(
                                '2. Культура, дата посіву та термін вирощування розсади',
                                '2. Crop, sowing date & nursery period'
                              )
                            : t(
                                '2. Культура, дата висадки та період вегетації',
                                '2. Crop, planting date & vegetation period'
                              )}
                        </span>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 tabular-nums">
                          {/* Crop Select */}
                          <div className="space-y-1.5">
                            <label
                              htmlFor="crop-select"
                              className="block text-xs font-bold text-gray-700 dark:text-gray-200"
                            >
                              {t('Культура', 'Crop')}
                            </label>
                            <select
                              id="crop-select"
                              value={selectedCrop.id}
                              onChange={(e) => handleCropSelect(e.target.value)}
                              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                            >
                              {CROPS_DATABASE.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {getLocalizedCropName(c.id, lang)} (
                                  {resolvedAgro.isNurseryMode
                                    ? `${c.defaultNurseryDays} ${t('дн.', 'd')}`
                                    : `${c.defaultVegetationDays} ${t('дн.', 'd')}`}
                                  )
                                </option>
                              ))}
                            </select>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400">
                              {t('Базовий коефіцієнт стресу', 'Base stress factor')} p ={' '}
                              <strong className="text-gray-700 dark:text-gray-200">
                                {selectedCrop.baseP.toFixed(2)}
                              </strong>
                            </p>
                          </div>

                          {/* Planting / Sowing Date */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor="planting-date-input"
                                className="inline-flex items-center gap-1 text-xs font-bold text-gray-700 dark:text-gray-200"
                              >
                                <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                {resolvedAgro.isNurseryMode
                                  ? t('Дата посіву / висадки', 'Sowing / planting date')
                                  : t('Дата висадки', 'Planting date')}
                              </label>
                              <button
                                type="button"
                                onClick={() => handlePlantingDateChange(getTodayIsoLocal())}
                                className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                {t('Сьогодні', 'Today')}
                              </button>
                            </div>
                            <input
                              id="planting-date-input"
                              type="date"
                              value={agroSettings.plantingDate || ''}
                              onChange={(e) => handlePlantingDateChange(e.target.value)}
                              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                            />
                            <p className="text-[11px] text-gray-500 dark:text-gray-400">
                              {t(
                                'Для автоматичного визначення фази щодня',
                                'Used to auto-compute growth stage daily'
                              )}
                            </p>
                          </div>

                          {/* Vegetation Period in Days */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor="vegetation-days-input"
                                className="inline-flex items-center gap-1 text-xs font-bold text-gray-700 dark:text-gray-200"
                              >
                                <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                {resolvedAgro.isNurseryMode
                                  ? t('Термін розсади (днів)', 'Nursery period (days)')
                                  : t('Період вегетації (днів)', 'Vegetation period (days)')}
                              </label>
                              {agroSettings.vegetationDays !== undefined &&
                                agroSettings.vegetationDays !== defaultDaysForContext && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateAgroSettings({ vegetationDays: defaultDaysForContext })
                                    }
                                    className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                                  >
                                    {defaultDaysForContext} {t('дн.', 'd')}
                                  </button>
                                )}
                            </div>
                            <input
                              id="vegetation-days-input"
                              type="number"
                              min={7}
                              max={365}
                              step={1}
                              value={agroSettings.vegetationDays ?? defaultDaysForContext}
                              onChange={(e) => handleVegetationDaysChange(e.target.value)}
                              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                            />
                            <p className="text-[11px] text-gray-500 dark:text-gray-400">
                              {t('Стандарт для культури:', 'Crop standard:')}{' '}
                              <strong className="text-gray-700 dark:text-gray-200">
                                {defaultDaysForContext} {t('днів', 'days')}
                              </strong>
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* 3. Automatic Growth Stage Panel & Visual Timeline */}
                      <div className="p-4 rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-800/40 space-y-3.5 tabular-nums">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span className="text-xs font-bold text-gray-800 dark:text-gray-100">
                              {t('Фаза розвитку культури', 'Crop growth stage')}
                            </span>
                            {resolvedAgro.isAutoStage && autoStageCalc && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold">
                                {autoStageCalc.isPrePlanting
                                  ? t(
                                      `До висадки: ${autoStageCalc.daysUntilPlanting} дн.`,
                                      `In ${autoStageCalc.daysUntilPlanting} d`
                                    )
                                  : autoStageCalc.isPastHarvest
                                  ? t(
                                      `День ${autoStageCalc.daysSincePlanting} із ${autoStageCalc.totalDays} (завершення)`,
                                      `Day ${autoStageCalc.daysSincePlanting} of ${autoStageCalc.totalDays} (late)`
                                    )
                                  : t(
                                      `Авто · День ${autoStageCalc.daysSincePlanting} із ${autoStageCalc.totalDays} (${autoStageCalc.progressPct}%)`,
                                      `Auto · Day ${autoStageCalc.daysSincePlanting} of ${autoStageCalc.totalDays} (${autoStageCalc.progressPct}%)`
                                    )}
                              </span>
                            )}
                          </div>

                          <div className="inline-flex p-0.5 rounded-xl bg-gray-200/80 dark:bg-gray-800">
                            <button
                              type="button"
                              onClick={() => {
                                if (!agroSettings.plantingDate) {
                                  handlePlantingDateChange(getTodayIsoLocal());
                                } else {
                                  updateAgroSettings({
                                    autoStage: true,
                                    rootDepthCm: undefined,
                                    customP: undefined,
                                    customKc: undefined,
                                  });
                                }
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                                resolvedAgro.isAutoStage
                                  ? 'bg-white dark:bg-gray-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                                  : 'text-gray-500 dark:text-gray-400'
                              }`}
                            >
                              {t('Авто за датою', 'Auto by date')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateAgroSettings({
                                  autoStage: false,
                                  stageId: resolvedAgro.stageId,
                                })
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                                !resolvedAgro.isAutoStage
                                  ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm'
                                  : 'text-gray-500 dark:text-gray-400'
                              }`}
                            >
                              {t('Вручну', 'Manual')}
                            </button>
                          </div>
                        </div>

                        {resolvedAgro.isAutoStage && autoStageCalc ? (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <div>
                                <div className="text-sm font-black text-gray-900 dark:text-white">
                                  {getLocalizedStageName(
                                    selectedCrop.id,
                                    resolvedAgro.stageId,
                                    lang,
                                    resolvedAgro.isNurseryMode
                                  )}
                                </div>
                                <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                                  {t(
                                    'Розраховано автоматично за датою висадки й тривалістю вегетації (оновлюється щодня)',
                                    'Computed automatically from planting date & vegetation period (updates daily)'
                                  )}
                                </div>
                              </div>
                              <div className="text-xs font-bold text-gray-700 dark:text-gray-200">
                                p = {resolvedAgro.stageP.toFixed(2)} · Kc = {resolvedAgro.kc.toFixed(2)} · Zr ={' '}
                                {resolvedAgro.rootDepthCm} {t('см', 'cm')}
                              </div>
                            </div>

                            {/* Segmented Vegetation Timeline */}
                            <div className="space-y-1.5">
                              <div className="flex w-full h-2.5 rounded-full overflow-hidden bg-gray-200 dark:bg-gray-700 gap-0.5">
                                {stageDaySpans.map((span, idx) => {
                                  const isCompleted =
                                    !autoStageCalc.isPrePlanting && idx < autoStageCalc.stageIndex;
                                  const isCurrent = idx === autoStageCalc.stageIndex;
                                  return (
                                    <div
                                      key={span.stage.id}
                                      style={{ width: `${Math.max(10, span.sharePct)}%` }}
                                      title={`${getLocalizedStageName(
                                        selectedCrop.id,
                                        span.stage.id,
                                        lang,
                                        resolvedAgro.isNurseryMode
                                      )}: ${t('Дні', 'Days')} ${span.startDay}–${span.endDay}`}
                                      className={`h-full transition-colors ${
                                        isCurrent
                                          ? 'bg-emerald-500 dark:bg-emerald-400'
                                          : isCompleted
                                          ? 'bg-emerald-300 dark:bg-emerald-700'
                                          : 'bg-gray-300/80 dark:bg-gray-700'
                                      }`}
                                    />
                                  );
                                })}
                              </div>

                              <div
                                className={`grid gap-1.5 ${
                                  stageDaySpans.length === 4
                                    ? 'grid-cols-2 sm:grid-cols-4'
                                    : 'grid-cols-2 sm:grid-cols-5'
                                }`}
                              >
                                {stageDaySpans.map((span, idx) => {
                                  const isCurrent = idx === autoStageCalc.stageIndex;
                                  return (
                                    <div
                                      key={span.stage.id}
                                      className={`px-2 py-1.5 rounded-lg border text-[10px] leading-tight ${
                                        isCurrent
                                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 dark:border-emerald-600 text-emerald-900 dark:text-emerald-200 font-bold'
                                          : 'bg-white/70 dark:bg-gray-900/50 border-gray-200/70 dark:border-gray-800 text-gray-500 dark:text-gray-400'
                                      }`}
                                    >
                                      <div className="truncate font-bold">
                                        {getLocalizedStageName(
                                          selectedCrop.id,
                                          span.stage.id,
                                          lang,
                                          resolvedAgro.isNurseryMode
                                        )}
                                      </div>
                                      <div className="mt-0.5 opacity-80">
                                        {t('Дн.', 'D.')} {span.startDay}–{span.endDay} · p {span.stage.p}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {!agroSettings.plantingDate && (
                              <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug">
                                {t(
                                  'Вкажіть дату висадки вище, щоб фаза визначалася автоматично, або оберіть поточну фазу вручну:',
                                  'Enter a planting date above for automatic daily stage updates, or pick a stage manually:'
                                )}
                              </p>
                            )}
                            <select
                              id="stage-select"
                              value={selectedStage.id}
                              onChange={(e) =>
                                updateAgroSettings({
                                  autoStage: false,
                                  stageId: e.target.value,
                                  rootDepthCm: undefined,
                                  customP: undefined,
                                  customKc: undefined,
                                })
                              }
                              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                            >
                              {activeStageList.map((st, idx) => {
                                const span = stageDaySpans[idx];
                                return (
                                  <option key={st.id} value={st.id}>
                                    {getLocalizedStageName(
                                      selectedCrop.id,
                                      st.id,
                                      lang,
                                      resolvedAgro.isNurseryMode
                                    )}{' '}
                                    ({span ? `${t('дн.', 'd.')} ${span.startDay}–${span.endDay} · ` : ''}
                                    Zr {st.rootDepthCm} {t('см', 'cm')} · Kc {st.kc} · p {st.p})
                                  </option>
                                );
                              })}
                            </select>
                          </div>
                        )}
                      </div>

                      {/* Collapsible Advanced Agronomic Overrides & Field Coordinates */}
                      <div className="pt-2 border-t border-gray-200 dark:border-gray-800">
                        <button
                          type="button"
                          onClick={() => setShowAdvancedAgro((prev) => !prev)}
                          className="w-full flex items-center justify-between py-2 text-xs font-bold text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-gray-400" />
                            {t(
                              'Додаткові параметри (ручні Zr, p, Kc та координати поля)',
                              'Advanced parameters (custom Zr, p, Kc & field coordinates)'
                            )}
                            {hasCustomAdvancedAgro && (
                              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                · {t('змінено', 'modified')}
                              </span>
                            )}
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 text-gray-400 transition-transform ${
                              showAdvancedAgro || hasCustomAdvancedAgro ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        {(showAdvancedAgro || hasCustomAdvancedAgro) && (
                          <div className="pt-3 space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                              <div className="space-y-1">
                                <label className="block text-[11px] font-bold text-gray-600 dark:text-gray-300">
                                  {t('Глибина коренів Zr (см)', 'Root depth Zr (cm)')}
                                </label>
                                <input
                                  type="number"
                                  min={5}
                                  max={150}
                                  step={5}
                                  value={agroSettings.rootDepthCm ?? ''}
                                  placeholder={String(selectedStage.rootDepthCm)}
                                  onChange={(e) =>
                                    updateAgroSettings({
                                      rootDepthCm: e.target.value === '' ? undefined : Number(e.target.value),
                                    })
                                  }
                                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white placeholder:text-gray-400"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="block text-[11px] font-bold text-gray-600 dark:text-gray-300">
                                  {t('Коеф. p фази (0.10–0.75)', 'Stage p factor (0.10–0.75)')}
                                </label>
                                <input
                                  type="number"
                                  min={0.1}
                                  max={0.75}
                                  step={0.05}
                                  value={agroSettings.customP ?? ''}
                                  placeholder={selectedStage.p.toFixed(2)}
                                  onChange={(e) =>
                                    updateAgroSettings({
                                      customP: e.target.value === '' ? undefined : Number(e.target.value),
                                    })
                                  }
                                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white placeholder:text-gray-400"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="block text-[11px] font-bold text-gray-600 dark:text-gray-300">
                                  {t('Коеф. Kc (0.20–1.50)', 'Crop Kc factor (0.20–1.50)')}
                                </label>
                                <input
                                  type="number"
                                  min={0.2}
                                  max={1.5}
                                  step={0.05}
                                  value={agroSettings.customKc ?? ''}
                                  placeholder={selectedStage.kc.toFixed(2)}
                                  onChange={(e) =>
                                    updateAgroSettings({
                                      customKc: e.target.value === '' ? undefined : Number(e.target.value),
                                    })
                                  }
                                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-bold text-gray-900 dark:text-white placeholder:text-gray-400"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 tabular-nums">
                              <div className="space-y-1">
                                <label className="block text-[11px] font-bold text-gray-600 dark:text-gray-300">
                                  {t("Широта поля (необов'язково)", 'Field latitude (optional)')}
                                </label>
                                <input
                                  type="number"
                                  step={0.0001}
                                  value={agroSettings.fieldCoords?.lat ?? ''}
                                  placeholder={t('Використовується загальна локація', 'Uses shared location')}
                                  onChange={(e) => handleFieldCoordChange('lat', e.target.value)}
                                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white placeholder:text-gray-400"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="block text-[11px] font-bold text-gray-600 dark:text-gray-300">
                                  {t("Довгота поля (необов'язково)", 'Field longitude (optional)')}
                                </label>
                                <input
                                  type="number"
                                  step={0.0001}
                                  value={agroSettings.fieldCoords?.lon ?? ''}
                                  placeholder={t('Використовується загальна локація', 'Uses shared location')}
                                  onChange={(e) => handleFieldCoordChange('lon', e.target.value)}
                                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white placeholder:text-gray-400"
                                />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                {/* ================= STEP 3: MOISTURE CALCULATION MODE & THRESHOLD ================= */}
                {wizardStep === 3 && (
                  <div className="space-y-5">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-bold text-gray-800 dark:text-gray-100">
                          {t('Режим розрахунку вологості', 'Moisture calculation mode')}
                        </h3>
                        <span className="text-[11px] text-gray-400">
                          {t('Оберіть підхід для цієї станції', 'Choose an approach for this station')}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => handleModeChange('agronomic')}
                          className={`text-left p-3.5 rounded-xl border transition-colors ${
                            mode === 'agronomic'
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-500 dark:border-emerald-600'
                              : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-sm font-black text-gray-900 dark:text-white">
                              <Sprout className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              {t('Агрономічний AW% (FAO-56)', 'Agronomic AW% (FAO-56)')}
                            </span>
                            {mode === 'agronomic' && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">
                            {t(
                              'Розрахунок % VWC, доступної води (0–100% AW), автопорогу під культуру й ґрунт та 7-денного прогнозу поливу.',
                              'Calculates % VWC, available water (0–100% AW), auto threshold by crop & soil, and 7-day irrigation forecast.'
                            )}
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleModeChange('relative')}
                          className={`text-left p-3.5 rounded-xl border transition-colors ${
                            mode === 'relative'
                              ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-500 dark:border-blue-600'
                              : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-sm font-black text-gray-900 dark:text-white">
                              <Sliders className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                              {t('Відносний індекс (0–100)', 'Relative index (0–100)')}
                            </span>
                            {mode === 'relative' && (
                              <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">
                            {t(
                              'Швидкий старт без калібрування під ґрунт: базова крива датчика або ручні точки Повітря / Сухий / Мокрий.',
                              'Quick start without soil calibration: factory sensor curve or manual Air / Dry / Wet points.'
                            )}
                          </p>
                        </button>
                      </div>
                    </div>

                    {/* Pre-Irrigation Threshold for the Selected Mode */}
                    {mode === 'agronomic' ? (
                      <div className="pt-4 border-t border-gray-200 dark:border-gray-800 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Droplets className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                            <span className="text-xs font-bold text-gray-800 dark:text-gray-100">
                              {t('Передполивний поріг (θ_пп)', 'Pre-irrigation threshold (θ_thr)')}
                            </span>
                            <HelpTip
                              text={t(
                                'Вологість, при зниженні до якої потрібно запускати полив, щоб не допустити водного стресу.',
                                'Moisture level at which irrigation should start to prevent crop water stress.'
                              )}
                            />
                          </div>

                          <div className="inline-flex p-0.5 rounded-xl bg-gray-100 dark:bg-gray-800">
                            <button
                              type="button"
                              onClick={() => updateAgroSettings({ autoThreshold: true })}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                                resolvedAgro.autoThreshold
                                  ? 'bg-white dark:bg-gray-900 text-blue-600 dark:text-blue-400 shadow-sm'
                                  : 'text-gray-500 dark:text-gray-400'
                              }`}
                            >
                              {t('Авто FAO-56', 'Auto FAO-56')}
                            </button>
                            <button
                              type="button"
                              onClick={() => updateAgroSettings({ autoThreshold: false })}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                                !resolvedAgro.autoThreshold
                                  ? 'bg-white dark:bg-gray-900 text-blue-600 dark:text-blue-400 shadow-sm'
                                  : 'text-gray-500 dark:text-gray-400'
                              }`}
                            >
                              {t('Вручну (% AW)', 'Manual (% AW)')}
                            </button>
                          </div>
                        </div>

                        {resolvedAgro.autoThreshold ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/50 tabular-nums">
                            <div className="text-xs text-gray-700 dark:text-gray-300">
                              {t('Авторозрахунок:', 'Auto-calculated:')}{' '}
                              <span className="font-bold">
                                {t('p_скор', 'p_adj')} = {resolvedAgro.adjustedP.toFixed(2)}
                              </span>{' '}
                              <span className="text-gray-400">·</span>{' '}
                              <span className="font-bold">
                                Zr = {resolvedAgro.rootDepthCm} {t('см', 'cm')}
                              </span>{' '}
                              <span className="text-gray-400">·</span>{' '}
                              <span className="font-bold">Kc = {resolvedAgro.kc.toFixed(2)}</span>
                            </div>
                            <div className="text-sm font-black text-blue-700 dark:text-blue-400">
                              {resolvedAgro.thresholdVwc.toFixed(1)}% VWC ({resolvedAgro.preIrrigationAwPct.toFixed(0)}% AW)
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                            {PRE_IRRIGATION_LEVELS.map((level) => (
                              <button
                                key={level}
                                type="button"
                                onClick={() => handleThresholdWithDepletion(currentSensor, level)}
                                className={`py-2 px-1 text-center text-xs font-bold rounded-xl border transition-colors tabular-nums ${
                                  threshold === level
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-blue-400'
                                }`}
                              >
                                {level}%
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="pt-4 border-t border-gray-200 dark:border-gray-800 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-bold text-gray-800 dark:text-gray-100">
                              {t('Лінія передполивного порогу на графіку', 'Pre-irrigation threshold line on chart')}
                            </h4>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                              {t(
                                'Візуальний орієнтир, нижче якого варто планувати полив',
                                'Visual guide below which irrigation should be scheduled'
                              )}
                            </p>
                          </div>
                          <span className="text-sm font-black text-blue-600 dark:text-blue-400 tabular-nums">
                            {threshold} / 100
                          </span>
                        </div>

                        <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                          {PRE_IRRIGATION_LEVELS.map((level) => (
                            <button
                              key={level}
                              type="button"
                              onClick={() => handleThresholdWithDepletion(currentSensor, level)}
                              className={`py-2 px-1 text-center text-xs font-bold rounded-xl border transition-colors tabular-nums ${
                                threshold === level
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-blue-400'
                              }`}
                            >
                              {level}%
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Compact Station Configuration Overview */}
                    <div className="pt-4 border-t border-gray-200 dark:border-gray-800 space-y-2.5">
                      <span className="block text-xs font-bold text-gray-800 dark:text-gray-100">
                        {t('Підсумок параметрів станції', 'Station configuration overview')}
                      </span>

                      <div className="divide-y divide-gray-200 dark:divide-gray-800 border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden text-xs tabular-nums">
                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <div className="min-w-0">
                            <div className="text-[11px] text-gray-500 dark:text-gray-400">
                              {t('1. Культура та умови', '1. Crop & environment')}
                            </div>
                            <div className="font-bold text-gray-900 dark:text-white mt-0.5 truncate">
                              {resolvedAgro.cultivationType === 'greenhouse'
                                ? `${t('Теплиця', 'Greenhouse')}${
                                    resolvedAgro.isNurseryMode
                                      ? ` · ${t('Розсадник', 'Nursery')}`
                                      : ''
                                  } (${t('K_тепл', 'K_gh')} ${resolvedAgro.greenhouseFactor.toFixed(2)})`
                                : t('Поле', 'Field')}{' '}
                              · {getLocalizedCropName(resolvedAgro.cropId, lang, calibration.cropName)} ·{' '}
                              {getLocalizedStageName(
                                resolvedAgro.cropId,
                                resolvedAgro.stageId,
                                lang,
                                resolvedAgro.isNurseryMode
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setWizardStep(1)}
                            className="text-blue-600 dark:text-blue-400 font-bold hover:underline shrink-0"
                          >
                            {t('Змінити', 'Edit')}
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <div className="min-w-0">
                            <div className="text-[11px] text-gray-500 dark:text-gray-400">
                              {t('2. Ґрунт', '2. Soil')}
                            </div>
                            <div className="font-bold text-gray-900 dark:text-white mt-0.5 truncate">
                              {getLocalizedSoilName(soilType.id, lang)} · PWP {effectiveSoilThresholds.pwp}% · FC {effectiveSoilThresholds.fc}% · SAT {effectiveSoilThresholds.sat}%
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setWizardStep(2)}
                            className="text-blue-600 dark:text-blue-400 font-bold hover:underline shrink-0"
                          >
                            {t('Змінити', 'Edit')}
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <div className="min-w-0">
                            <div className="text-[11px] text-gray-500 dark:text-gray-400">
                              {t('4. Калібрування · Датчик', '4. Calibration · Sensor')}
                            </div>
                            <div className="font-bold text-gray-900 dark:text-white mt-0.5 truncate">
                              {mode === 'agronomic'
                                ? useSen0308Experimental
                                  ? `SEN0308 · ${t('Експериментальна таблиця', 'Experimental table')} (${localizedSen0308CurveLabel})`
                                  : `${formatModelShortLabel(effectiveModel)} · PWP ${agroPoints.rawPwp ?? '—'} · FC ${agroPoints.rawFc ?? '—'} · SAT ${agroPoints.rawSat ?? '—'}`
                                : `${formatModelShortLabel(effectiveModel)} · ${
                                    hasAnyCustomRelative
                                      ? `${t('Сухий', 'Dry')} ${calibration.dryAdc ?? defaults.dryAdc} · ${t('Мокрий', 'Wet')} ${calibration.wetAdc ?? defaults.wetAdc}`
                                      : t('Заводська крива', 'Factory curve')
                                  }`}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setCalibrationTab('sensor');
                              setWizardStep(4);
                            }}
                            className="text-blue-600 dark:text-blue-400 font-bold hover:underline shrink-0"
                          >
                            {t('Змінити', 'Edit')}
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                          <div className="min-w-0">
                            <div className="text-[11px] text-gray-500 dark:text-gray-400">
                              {t('4. Калібрування · Акумулятор', '4. Calibration · Battery')}
                            </div>
                            <div className="font-bold text-gray-900 dark:text-white mt-0.5 truncate">
                              {t('Коефіцієнт', 'Factor')}: {effectiveBatteryCorrection.toFixed(4)}
                              {batteryPreviewEval.correctedVoltage !== null
                                ? ` · ${batteryPreviewEval.correctedVoltage.toFixed(2)} ${t('В', 'V')}${
                                    batteryPreviewEval.percent !== null ? ` (${batteryPreviewEval.percent}%)` : ''
                                  }`
                                : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setCalibrationTab('battery');
                              setWizardStep(4);
                            }}
                            className="text-blue-600 dark:text-blue-400 font-bold hover:underline shrink-0"
                          >
                            {t('Змінити', 'Edit')}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Sequential Step Footer Navigation */}
                <div className="flex items-center justify-between pt-3 border-t border-gray-200 dark:border-gray-800">
                  <button
                    type="button"
                    disabled={wizardStep === 1}
                    onClick={() => setWizardStep((prev) => Math.max(1, prev - 1) as WizardStep)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-35 disabled:pointer-events-none transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    {t('Назад', 'Back')}
                  </button>

                  <div className="flex items-center gap-2">
                    {wizardStep < 4 ? (
                      <button
                        type="button"
                        onClick={() => setWizardStep((prev) => Math.min(4, prev + 1) as WizardStep)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gray-900 dark:bg-white text-white dark:text-gray-900 hover:opacity-90 text-xs font-bold transition-opacity whitespace-nowrap"
                      >
                        {t('Далі:', 'Next:')} {stationSteps[wizardStep].short}
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    ) : nextSensor ? (
                      <button
                        type="button"
                        onClick={() => handleSelectStation(nextSensor)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 text-xs font-bold transition-colors whitespace-nowrap"
                      >
                        {t('Наступна станція', 'Next station')} ({getShortSensorName(nextSensor, draftLabels[nextSensor], lang)})
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    ) : null}
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* Sticky Footer */}
        <footer className="px-5 sm:px-6 py-3.5 border-t border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/70 space-y-2 shrink-0">
          {saveError && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-900/25 border border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-300 text-xs font-bold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-gray-500 dark:text-gray-400 hidden sm:flex items-center gap-1.5">
              <Cloud className={`w-3.5 h-3.5 shrink-0 ${isDemoMode ? 'text-amber-500' : 'text-emerald-500'}`} />
              <span>
                {isDemoMode
                  ? t(
                      'Демо-режим: зміни тимчасові. Увійдіть через Google для збереження між браузерами.',
                      'Demo mode: changes are temporary. Sign in with Google to sync across browsers.'
                    )
                  : isDirty
                  ? t(
                      'Зміни збережуться у вашому хмарному профілі та будуть доступні з будь-якого браузера.',
                      'Changes will be saved to your cloud profile and synced across all browsers.'
                    )
                  : t(
                      'Усі налаштування датчиків зберігаються в хмарі незалежно від браузера й пристрою.',
                      'All sensor settings are saved in the cloud independently of browser or device.'
                    )}
              </span>
            </p>

            <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
              {isDirty && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={onClose}
                  className="px-4 py-2.5 bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 text-xs font-bold rounded-xl transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {t('Скасувати', 'Cancel')}
                </button>
              )}
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveAndClose}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black rounded-xl transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t('Збереження...', 'Saving...')}
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" strokeWidth={2.5} />
                    {isDirty ? t('Зберегти зміни', 'Save changes') : t('Готово', 'Done')}
                  </>
                )}
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
};

export default ConfigurationModal;
