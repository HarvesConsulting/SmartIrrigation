import React, { useEffect, useState, useCallback } from 'react';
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
  getCropById,
  getCropStageById,
} from '../constants/crops';
import {
  evaluateMoisture,
  getDefaultDryWetAdc,
  getSensorModel,
  getSuggestedAgronomicPoints,
  extractStationId,
} from '../utils/moistureModel';
import { resolveStationAgronomics } from '../utils/waterBalance';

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
  onApplyConfig: (payload: ConfigSavePayload) => void;
  latestData: MultiSensorChartDataPoint | null;
}

interface StationCardProps {
  sensor: string;
  isSelected: boolean;
  label: string;
  threshold: number;
  calibration: SensorCalibration;
  liveAdc: number | null;
  wizardStep: 1 | 2 | 3;
  onSetWizardStep: (sensor: string, step: 1 | 2 | 3) => void;
  onToggleSelected: (sensor: string) => void;
  onLabelChange: (sensor: string, label: string) => void;
  onUpdateCalibration: (sensor: string, updater: (current: SensorCalibration) => SensorCalibration) => void;
  onResetCalibration: (sensor: string) => void;
  onThresholdWithDepletion: (sensor: string, thresholdAwPct: number) => void;
}

const ensureBaseCalibration = (sensor: string, existing?: SensorCalibration): SensorCalibration => ({
  stationId: existing?.stationId || extractStationId(sensor),
  model: getSensorModel(existing),
  mode: existing?.mode || 'relative',
  soilTypeId: existing?.soilTypeId || DEFAULT_SOIL_TYPE_ID,
  allowableDepletionPct: existing?.allowableDepletionPct ?? 30,
  ...existing,
});

const StationConfigCard: React.FC<StationCardProps> = React.memo(
  ({
    sensor,
    isSelected,
    label,
    threshold,
    calibration,
    liveAdc,
    wizardStep,
    onSetWizardStep,
    onToggleSelected,
    onLabelChange,
    onUpdateCalibration,
    onResetCalibration,
    onThresholdWithDepletion,
  }) => {
    const stationId = calibration.stationId || extractStationId(sensor);
    const effectiveModel = getSensorModel(calibration);
    const mode = calibration.mode || 'relative';
    const defaults = getDefaultDryWetAdc(effectiveModel);
    const dryValue = calibration.dryAdc ?? defaults.dryAdc;
    const wetValue = calibration.wetAdc ?? defaults.wetAdc;
    const isCustomRelative = Boolean(calibration.useCustomRange);
    const hasCustomAir =
      typeof calibration.airAdc === 'number' && !isNaN(calibration.airAdc);
    const hasAnyCustomRelative = isCustomRelative || hasCustomAir;

    const soilType = getSoilTypeById(calibration.soilTypeId);
    const agroPoints = calibration.agronomicPoints || getSuggestedAgronomicPoints(effectiveModel);
    const resolvedAgro = resolveStationAgronomics(calibration, threshold);
    const selectedCrop = getCropById(resolvedAgro.cropId);
    const selectedStage = getCropStageById(selectedCrop, resolvedAgro.stageId);
    const agroSettings = calibration.agronomicSettings || {};
    const isCustomSoil = Boolean(calibration.customSoilThresholds) || Boolean(soilType.isIndividual);
    const effectiveSoilThresholds = resolvedAgro.soilThresholds;

    const previewEval =
      liveAdc !== null ? evaluateMoisture(liveAdc, calibration, threshold) : null;

    const hasInvalidRelative =
      isCustomRelative &&
      (calibration.dryAdc === undefined ||
        calibration.wetAdc === undefined ||
        calibration.dryAdc === calibration.wetAdc);

    const hasInvalidAgro =
      mode === 'agronomic' &&
      (agroPoints.rawPwp === undefined ||
        agroPoints.rawFc === undefined ||
        agroPoints.rawPwp === agroPoints.rawFc);

    const handleModeChange = (newMode: InterpretationMode) => {
      onUpdateCalibration(sensor, (current) => {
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
      onUpdateCalibration(sensor, (current) => {
        const modelDefaults = getDefaultDryWetAdc(newModel);
        return {
          ...current,
          model: newModel,
          useCustomRange: false,
          airAdc: undefined,
          dryAdc: modelDefaults.dryAdc,
          wetAdc: modelDefaults.wetAdc,
        };
      });
    };

    const handleAirAdcChange = (rawValue: string) => {
      const parsed = rawValue === '' ? undefined : Number(rawValue);
      onUpdateCalibration(sensor, (current) => ({
        ...current,
        airAdc: parsed,
      }));
    };

    const handleCaptureAirAdc = (adcVal: number) => {
      onUpdateCalibration(sensor, (current) => ({
        ...current,
        airAdc: Math.round(adcVal),
      }));
    };

    const handleRelativeAdcChange = (field: 'dryAdc' | 'wetAdc', rawValue: string) => {
      const parsed = rawValue === '' ? undefined : Number(rawValue);
      onUpdateCalibration(sensor, (current) => {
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

    const handleCaptureRelativeAdc = (field: 'dryAdc' | 'wetAdc', adcVal: number) => {
      onUpdateCalibration(sensor, (current) => {
        const model = getSensorModel(current);
        const modelDefaults = getDefaultDryWetAdc(model);
        return {
          ...current,
          model,
          useCustomRange: true,
          dryAdc: field === 'dryAdc' ? Math.round(adcVal) : (current.dryAdc ?? modelDefaults.dryAdc),
          wetAdc: field === 'wetAdc' ? Math.round(adcVal) : (current.wetAdc ?? modelDefaults.wetAdc),
        };
      });
    };

    const handleAgronomicPointChange = (
      field: keyof Omit<AgronomicCalibrationPoints, 'verified'>,
      rawValue: string
    ) => {
      const parsed = rawValue === '' ? undefined : Number(rawValue);
      onUpdateCalibration(sensor, (current) => {
        const model = getSensorModel(current);
        const basePoints = current.agronomicPoints || getSuggestedAgronomicPoints(model);
        return {
          ...current,
          mode: 'agronomic',
          agronomicPoints: {
            ...basePoints,
            [field]: parsed,
          },
        };
      });
    };

    const handleCaptureAgronomicAdc = (
      field: keyof Omit<AgronomicCalibrationPoints, 'verified'>,
      adcVal: number
    ) => {
      onUpdateCalibration(sensor, (current) => {
        const model = getSensorModel(current);
        const basePoints = current.agronomicPoints || getSuggestedAgronomicPoints(model);
        return {
          ...current,
          mode: 'agronomic',
          agronomicPoints: {
            ...basePoints,
            [field]: Math.round(adcVal),
          },
        };
      });
    };

    const handleApplySuggestedAgronomic = () => {
      onUpdateCalibration(sensor, (current) => {
        const model = getSensorModel(current);
        return {
          ...current,
          mode: 'agronomic',
          agronomicPoints: getSuggestedAgronomicPoints(model),
        };
      });
    };

    const handleToggleVerified = () => {
      onUpdateCalibration(sensor, (current) => {
        const model = getSensorModel(current);
        const basePoints = current.agronomicPoints || getSuggestedAgronomicPoints(model);
        return {
          ...current,
          agronomicPoints: {
            ...basePoints,
            verified: !basePoints.verified,
          },
        };
      });
    };

    const handleSoilChange = (soilTypeId: string) => {
      const nextSoil = getSoilTypeById(soilTypeId);
      onUpdateCalibration(sensor, (current) => ({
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
      onUpdateCalibration(sensor, (current) => {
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

    const handleResetSoilCustom = () => {
      onUpdateCalibration(sensor, (current) => ({
        ...current,
        customSoilThresholds: undefined,
        agronomicSettings: {
          ...(current.agronomicSettings || {}),
          customSoilFactor: undefined,
        },
      }));
    };

    const updateAgroSettings = (patch: Partial<StationAgronomicSettings>) => {
      onUpdateCalibration(sensor, (current) => ({
        ...current,
        mode: 'agronomic',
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
      const crop = getCropById(cropId);
      const defaultStage = crop.stages[Math.min(3, crop.stages.length - 1)] || crop.stages[0];
      onUpdateCalibration(sensor, (current) => ({
        ...current,
        mode: 'agronomic',
        cropName: crop.name,
        agronomicSettings: {
          ...(current.agronomicSettings || { cultivationType: 'open_field', autoThreshold: true }),
          cropId: crop.id,
          stageId: defaultStage.id,
          rootDepthCm: undefined,
          customP: undefined,
          customKc: undefined,
          autoThreshold: true,
        },
      }));
    };

    const handleStageSelect = (stageId: string) => {
      updateAgroSettings({
        stageId,
        rootDepthCm: undefined,
        customP: undefined,
        customKc: undefined,
      });
    };

    const handleCultivationChange = (cultivationType: CultivationType) => {
      updateAgroSettings({ cultivationType });
    };

    const handleFieldCoordChange = (axis: 'lat' | 'lon', rawVal: string) => {
      const parsed = rawVal === '' ? undefined : Number(rawVal);
      onUpdateCalibration(sensor, (current) => {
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

    return (
      <div
        className={`rounded-3xl p-4 sm:p-5 border flex flex-col gap-4 ${
          isSelected
            ? 'bg-white dark:bg-gray-800/70 border-gray-200 dark:border-gray-700 shadow-sm'
            : 'bg-gray-50/70 dark:bg-gray-900/50 border-gray-100 dark:border-gray-800 opacity-75'
        }`}
      >
        {/* Header Row: Checkbox + Station Name + Station ID + Live ADC */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 flex-grow min-w-0">
            <button
              type="button"
              onClick={() => onToggleSelected(sensor)}
              className={`mt-0.5 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 ${
                isSelected
                  ? 'bg-blue-600 border-blue-600 shadow-sm shadow-blue-500/20'
                  : 'border-gray-300 dark:border-gray-600'
              }`}
              title={isSelected ? 'Приховати на графіку' : 'Показати на графіку'}
            >
              {isSelected && <div className="w-2 h-2 bg-white rounded-full" />}
            </button>
            <div className="min-w-0 flex-grow">
              <input
                type="text"
                value={label}
                placeholder={sensor}
                onChange={(e) => onLabelChange(sensor, e.target.value)}
                className="w-full text-sm font-black text-gray-900 dark:text-white bg-transparent border-b border-transparent hover:border-gray-200 dark:hover:border-gray-700 focus:border-blue-500 focus:outline-none pb-0.5 placeholder:text-gray-700 dark:placeholder:text-gray-200"
              />
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span className="text-[10px] font-black text-gray-400 uppercase tracking-tight">
                  ID станції: #{stationId}
                </span>
                <span className="text-gray-300 dark:text-gray-700">•</span>
                <span className="text-[10px] font-bold text-gray-400">{effectiveModel}</span>
              </div>
            </div>
          </div>

          {liveAdc !== null && (
            <div className="text-right shrink-0 bg-gray-50 dark:bg-gray-900 px-2.5 py-1 rounded-xl border border-gray-100 dark:border-gray-700">
              <div className="text-[9px] font-black uppercase text-gray-400">RAW ADC</div>
              <div className="text-xs font-black text-gray-900 dark:text-white tabular-nums">
                {liveAdc}
                {previewEval && (
                  previewEval.index !== null ? (
                    <span className={`ml-1.5 ${previewEval.colorClass}`}>
                      ({previewEval.index.toFixed(1)}
                      {previewEval.mode === 'agronomic' ? '% AW' : ''})
                    </span>
                  ) : (
                    <span className={`ml-1.5 ${previewEval.colorClass}`}>
                      ({previewEval.state === 'AIR' ? 'AIR' : previewEval.labelUk})
                    </span>
                  )
                )}
              </div>
            </div>
          )}
        </div>

        {/* Interpretation Mode Switcher */}
        <div className="space-y-1.5">
          <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider block">
            Режим інтерпретації
          </span>
          <div className="grid grid-cols-2 gap-1.5 bg-gray-100 dark:bg-gray-900 p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => handleModeChange('relative')}
              className={`py-2 px-2.5 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 ${
                mode === 'relative'
                  ? 'bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Відносний індекс
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('agronomic')}
              className={`py-2 px-2.5 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 ${
                mode === 'agronomic'
                  ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/25'
                  : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
              }`}
            >
              <Sprout className="w-3.5 h-3.5" />
              Агрономічний AW%
            </button>
          </div>
        </div>

        {mode === 'relative' ? (
          /* =================== RELATIVE MODE =================== */
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
                  Модель датчика (явно за ID)
                </span>
                {hasAnyCustomRelative ? (
                  <button
                    type="button"
                    onClick={() => onResetCalibration(sensor)}
                    className="flex items-center gap-1 text-[10px] font-black text-amber-600 dark:text-amber-400 hover:underline uppercase"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Скинути ручні
                  </button>
                ) : (
                  <span className="text-[10px] font-bold text-gray-400">Базова характеристика</span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5 bg-gray-100 dark:bg-gray-900 p-1 rounded-xl">
                {(['SEN0308', 'V1.2'] as SensorModel[]).map((modelOpt) => {
                  const active = effectiveModel === modelOpt && !isCustomRelative;
                  const selectedOnly = effectiveModel === modelOpt && isCustomRelative;
                  return (
                    <button
                      key={modelOpt}
                      type="button"
                      onClick={() => handleModelChange(modelOpt)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-black ${
                        active
                          ? 'bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 shadow-sm'
                          : selectedOnly
                          ? 'bg-white/60 dark:bg-gray-800/60 text-gray-700 dark:text-gray-300'
                          : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                      }`}
                    >
                      {modelOpt === 'SEN0308' ? 'DFRobot SEN0308' : 'Capacitive V1.2'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-gray-50 dark:bg-gray-900/70 border border-gray-100 dark:border-gray-700/60 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 tracking-wider">
                  Ручне калібрування (Повітря / Сухий / Мокрий ADC)
                </span>
                {hasAnyCustomRelative && (
                  <span className="px-1.5 py-0.5 rounded-md bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-[9px] font-black uppercase">
                    Активне
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] font-black text-red-500 dark:text-red-400 uppercase">
                      Повітря (AIR)
                    </label>
                    {liveAdc !== null && (
                      <button
                        type="button"
                        onClick={() => handleCaptureAirAdc(liveAdc)}
                        className="flex items-center gap-0.5 text-[9px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <Crosshair className="w-2.5 h-2.5" />
                        Зараз
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={4095}
                    step={1}
                    value={calibration.airAdc ?? ''}
                    onChange={(e) => handleAirAdcChange(e.target.value)}
                    placeholder={String(defaults.airAdc)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500 placeholder:text-gray-400"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] font-black text-amber-600 dark:text-amber-400 uppercase">
                      Сухий (0)
                    </label>
                    {liveAdc !== null && (
                      <button
                        type="button"
                        onClick={() => handleCaptureRelativeAdc('dryAdc', liveAdc)}
                        className="flex items-center gap-0.5 text-[9px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <Crosshair className="w-2.5 h-2.5" />
                        Зараз
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={4095}
                    step={1}
                    value={calibration.dryAdc !== undefined ? calibration.dryAdc : isCustomRelative ? '' : dryValue}
                    onChange={(e) => handleRelativeAdcChange('dryAdc', e.target.value)}
                    placeholder={String(defaults.dryAdc)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase">
                      Мокрий (100)
                    </label>
                    {liveAdc !== null && (
                      <button
                        type="button"
                        onClick={() => handleCaptureRelativeAdc('wetAdc', liveAdc)}
                        className="flex items-center gap-0.5 text-[9px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        <Crosshair className="w-2.5 h-2.5" />
                        Зараз
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={4095}
                    step={1}
                    value={calibration.wetAdc !== undefined ? calibration.wetAdc : isCustomRelative ? '' : wetValue}
                    onChange={(e) => handleRelativeAdcChange('wetAdc', e.target.value)}
                    placeholder={String(defaults.wetAdc)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {hasInvalidRelative && (
                <p className="text-[10px] font-bold text-red-500">
                  Показники сухого та мокрого датчика мають відрізнятися.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1 text-[10px] font-black uppercase text-gray-400 tracking-wider">
                  <Droplets className="w-3 h-3 text-blue-500" />
                  Передполивний поріг (індекс)
                </span>
                <span className="text-xs font-black text-blue-600 dark:text-blue-400">
                  {threshold}%
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {PRE_IRRIGATION_LEVELS.map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => onThresholdWithDepletion(sensor, level)}
                    className={`py-1.5 px-1 text-center text-[11px] font-black rounded-xl ${
                      threshold === level
                        ? 'text-white bg-blue-600 shadow-md shadow-blue-500/25'
                        : 'text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-900 hover:bg-blue-50 dark:hover:bg-blue-900/30'
                    }`}
                  >
                    {level}%
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* =================== AGRONOMIC 3-LEVEL CALIBRATION WIZARD =================== */
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1 bg-emerald-50/70 dark:bg-emerald-950/30 p-1 rounded-2xl border border-emerald-100 dark:border-emerald-900/40">
              {[
                { step: 1 as const, label: '1. Датчик', icon: FlaskConical },
                { step: 2 as const, label: '2. Ґрунт', icon: Layers },
                { step: 3 as const, label: '3. Полив', icon: Sprout },
              ].map(({ step, label: stepLabel, icon: Icon }) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => onSetWizardStep(sensor, step)}
                  className={`py-1.5 px-2 rounded-xl text-[10px] font-black uppercase tracking-tight flex items-center justify-center gap-1 ${
                    wizardStep === step
                      ? 'bg-white dark:bg-gray-800 text-emerald-700 dark:text-emerald-400 shadow-sm'
                      : 'text-gray-500 dark:text-gray-400 hover:text-emerald-700 dark:hover:text-emerald-300'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  {stepLabel}
                </button>
              ))}
            </div>

            {wizardStep === 1 && (
              <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-900/70 border border-gray-100 dark:border-gray-700/60 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 tracking-wider">
                    Опорні точки станції (RAW ADC)
                  </span>
                  <button
                    type="button"
                    onClick={handleApplySuggestedAgronomic}
                    className="flex items-center gap-1 text-[10px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                    title="Підставити орієнтовні стартові значення для обраної моделі"
                  >
                    <Sparkles className="w-3 h-3" />
                    Орієнтовні ({effectiveModel})
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5 bg-white dark:bg-gray-800 p-1 rounded-xl border border-gray-100 dark:border-gray-700">
                  {(['SEN0308', 'V1.2'] as SensorModel[]).map((modelOpt) => (
                    <button
                      key={modelOpt}
                      type="button"
                      onClick={() => handleModelChange(modelOpt)}
                      className={`py-1 px-2 rounded-lg text-[10px] font-black ${
                        effectiveModel === modelOpt
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
                      }`}
                    >
                      {modelOpt === 'SEN0308' ? 'DFRobot SEN0308' : 'Capacitive V1.2'}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-black text-red-600 dark:text-red-400 uppercase">
                        RAW PWP (0% AW)
                      </label>
                      {liveAdc !== null && (
                        <button
                          type="button"
                          onClick={() => handleCaptureAgronomicAdc('rawPwp', liveAdc)}
                          className="flex items-center gap-0.5 text-[9px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          <Crosshair className="w-2.5 h-2.5" />
                          Зараз
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={4095}
                      value={agroPoints.rawPwp ?? ''}
                      onChange={(e) => handleAgronomicPointChange('rawPwp', e.target.value)}
                      placeholder="1000"
                      className="w-full px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase">
                        RAW FC (100% AW)
                      </label>
                      {liveAdc !== null && (
                        <button
                          type="button"
                          onClick={() => handleCaptureAgronomicAdc('rawFc', liveAdc)}
                          className="flex items-center gap-0.5 text-[9px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          <Crosshair className="w-2.5 h-2.5" />
                          Зараз
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={4095}
                      value={agroPoints.rawFc ?? ''}
                      onChange={(e) => handleAgronomicPointChange('rawFc', e.target.value)}
                      placeholder="600"
                      className="w-full px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase">
                        RAW SAT (Насич.)
                      </label>
                      {liveAdc !== null && (
                        <button
                          type="button"
                          onClick={() => handleCaptureAgronomicAdc('rawSat', liveAdc)}
                          className="flex items-center gap-0.5 text-[9px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          <Crosshair className="w-2.5 h-2.5" />
                          Зараз
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={4095}
                      value={agroPoints.rawSat ?? ''}
                      onChange={(e) => handleAgronomicPointChange('rawSat', e.target.value)}
                      placeholder="350"
                      className="w-full px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-black text-gray-500 dark:text-gray-400 uppercase">
                        RAW AIR (Повітря)
                      </label>
                      {liveAdc !== null && (
                        <button
                          type="button"
                          onClick={() => handleCaptureAgronomicAdc('rawAir', liveAdc)}
                          className="flex items-center gap-0.5 text-[9px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          <Crosshair className="w-2.5 h-2.5" />
                          Зараз
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={4095}
                      value={agroPoints.rawAir ?? ''}
                      onChange={(e) => handleAgronomicPointChange('rawAir', e.target.value)}
                      placeholder="3000"
                      className="w-full px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-gray-400"
                    />
                  </div>
                </div>

                {hasInvalidAgro && (
                  <p className="text-[10px] font-bold text-red-500">
                    Задайте різні значення RAW PWP та RAW FC для розрахунку VWC і AW%.
                  </p>
                )}

                <button
                  type="button"
                  onClick={handleToggleVerified}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left ${
                    agroPoints.verified
                      ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400'
                  }`}
                >
                  <span className="flex items-center gap-2 text-[11px] font-black">
                    <CheckCircle2
                      className={`w-4 h-4 ${
                        agroPoints.verified
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-gray-300 dark:text-gray-600'
                      }`}
                    />
                    Калібрування підтверджено вимірюванням
                  </span>
                  <span className="text-[9px] font-black uppercase">
                    {agroPoints.verified ? 'Так' : 'Орієнтовно'}
                  </span>
                </button>
              </div>
            )}

            {wizardStep === 2 && (
              <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-900/70 border border-gray-100 dark:border-gray-700/60 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 tracking-wider">
                    Тип ґрунту станції (FAO-56)
                  </label>
                  {isCustomSoil && !soilType.isIndividual ? (
                    <button
                      type="button"
                      onClick={handleResetSoilCustom}
                      className="flex items-center gap-1 text-[10px] font-black text-amber-600 dark:text-amber-400 hover:underline uppercase"
                    >
                      <RotateCcw className="w-3 h-3" />
                      З довідника
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCalibration(sensor, (current) => ({
                          ...current,
                          customSoilThresholds: { ...soilType.thresholds },
                        }))
                      }
                      className="text-[10px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Уточнити FC/PWP
                    </button>
                  )}
                </div>

                <select
                  value={soilType.id}
                  onChange={(e) => handleSoilChange(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {SOIL_TYPES.map((soil) => (
                    <option key={soil.id} value={soil.id}>
                      {soil.name} — FC {soil.thresholds.fc}% · PWP {soil.thresholds.pwp}% · K={soil.soilFactor.toFixed(2)}
                    </option>
                  ))}
                </select>

                {isCustomSoil ? (
                  <div className="grid grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[9px] font-black uppercase text-red-500 mb-1">PWP %</label>
                      <input
                        type="number"
                        step={0.5}
                        min={1}
                        max={80}
                        value={effectiveSoilThresholds.pwp}
                        onChange={(e) => handleCustomSoilField('pwp', e.target.value)}
                        className="w-full px-2 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-black uppercase text-emerald-600 mb-1">FC %</label>
                      <input
                        type="number"
                        step={0.5}
                        min={5}
                        max={95}
                        value={effectiveSoilThresholds.fc}
                        onChange={(e) => handleCustomSoilField('fc', e.target.value)}
                        className="w-full px-2 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-black uppercase text-blue-600 mb-1">SAT %</label>
                      <input
                        type="number"
                        step={0.5}
                        min={10}
                        max={100}
                        value={effectiveSoilThresholds.sat}
                        onChange={(e) => handleCustomSoilField('sat', e.target.value)}
                        className="w-full px-2 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-black uppercase text-gray-500 mb-1">K ґрунту</label>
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
                        className="w-full px-2 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-xs tabular-nums"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-2">
                    <div className="p-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-center">
                      <div className="text-[9px] font-black uppercase text-red-500">PWP</div>
                      <div className="text-sm font-black text-gray-900 dark:text-white tabular-nums">
                        {effectiveSoilThresholds.pwp}%
                      </div>
                    </div>
                    <div className="p-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-center">
                      <div className="text-[9px] font-black uppercase text-emerald-600">FC</div>
                      <div className="text-sm font-black text-gray-900 dark:text-white tabular-nums">
                        {effectiveSoilThresholds.fc}%
                      </div>
                    </div>
                    <div className="p-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-center">
                      <div className="text-[9px] font-black uppercase text-blue-600">SAT</div>
                      <div className="text-sm font-black text-gray-900 dark:text-white tabular-nums">
                        {effectiveSoilThresholds.sat}%
                      </div>
                    </div>
                    <div className="p-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-center">
                      <div className="text-[9px] font-black uppercase text-gray-400">K ґр.</div>
                      <div className="text-sm font-black text-gray-900 dark:text-white tabular-nums">
                        {resolvedAgro.soilFactor.toFixed(2)}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] font-bold text-gray-500 dark:text-gray-400 px-1">
                  <span>Доступний діапазон (FC − PWP):</span>
                  <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {(effectiveSoilThresholds.fc - effectiveSoilThresholds.pwp).toFixed(1)}% VWC
                  </span>
                </div>
              </div>
            )}

            {wizardStep === 3 && (
              <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-900/70 border border-gray-100 dark:border-gray-700/60 space-y-3">
                {/* Crop & Stage */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 tracking-wider mb-1">
                      Культура (FAO-56)
                    </label>
                    <select
                      value={selectedCrop.id}
                      onChange={(e) => handleCropSelect(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      {CROPS_DATABASE.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} (базовий p = {c.baseP.toFixed(2)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 tracking-wider mb-1">
                      Фаза розвитку
                    </label>
                    <select
                      value={selectedStage.id}
                      onChange={(e) => handleStageSelect(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      {selectedCrop.stages.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name} (p={st.p}, Kc={st.kc}, {st.rootDepthCm} см)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Cultivation Type */}
                <div className="grid grid-cols-2 gap-1.5 bg-white dark:bg-gray-800 p-1 rounded-xl border border-gray-200 dark:border-gray-700">
                  <button
                    type="button"
                    onClick={() => handleCultivationChange('open_field')}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-black ${
                      resolvedAgro.cultivationType === 'open_field'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
                    }`}
                  >
                    Відкритий ґрунт
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCultivationChange('greenhouse')}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-black ${
                      resolvedAgro.cultivationType === 'greenhouse'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
                    }`}
                  >
                    Теплиця (без опадів)
                  </button>
                </div>

                {/* Editable Agronomic Coefficients: Zr, p, Kc */}
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[9px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1">
                      Корені Zr (см)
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
                      className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-xs tabular-nums placeholder:text-gray-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1">
                      Коеф. p фази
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
                      className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-xs tabular-nums placeholder:text-gray-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1">
                      Коеф. Kc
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
                      className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-xs tabular-nums placeholder:text-gray-400"
                    />
                  </div>
                </div>

                {/* Threshold Mode: Auto FAO-56 vs Manual AW% */}
                <div className="space-y-2 pt-1 border-t border-gray-200/70 dark:border-gray-700/60">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="flex items-center gap-1 text-[10px] font-black uppercase text-gray-500 dark:text-gray-400">
                      <Droplets className="w-3 h-3 text-blue-500" />
                      Передполивний поріг
                    </span>
                    <div className="flex items-center gap-1 bg-white dark:bg-gray-800 p-0.5 rounded-lg border border-gray-200 dark:border-gray-700">
                      <button
                        type="button"
                        onClick={() => updateAgroSettings({ autoThreshold: true })}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                          resolvedAgro.autoThreshold
                            ? 'bg-blue-600 text-white'
                            : 'text-gray-500 dark:text-gray-400'
                        }`}
                      >
                        Авто FAO-56
                      </button>
                      <button
                        type="button"
                        onClick={() => updateAgroSettings({ autoThreshold: false })}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                          !resolvedAgro.autoThreshold
                            ? 'bg-blue-600 text-white'
                            : 'text-gray-500 dark:text-gray-400'
                        }`}
                      >
                        Вручну
                      </button>
                    </div>
                  </div>

                  {resolvedAgro.autoThreshold ? (
                    <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/60 dark:border-blue-900/50 text-[11px]">
                      <span className="font-bold text-gray-600 dark:text-gray-300">
                        p<sub>скор</sub> = {resolvedAgro.adjustedP.toFixed(2)} · θ<sub>пп</sub>
                      </span>
                      <span className="font-black text-blue-700 dark:text-blue-400 tabular-nums">
                        {resolvedAgro.thresholdVwc.toFixed(1)}% VWC ({resolvedAgro.preIrrigationAwPct.toFixed(0)}% AW)
                      </span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 gap-1.5">
                      {PRE_IRRIGATION_LEVELS.map((level) => (
                        <button
                          key={level}
                          type="button"
                          onClick={() => onThresholdWithDepletion(sensor, level)}
                          className={`py-1.5 px-1 text-center text-[11px] font-black rounded-xl ${
                            threshold === level
                              ? 'text-white bg-blue-600 shadow-md shadow-blue-500/25'
                              : 'text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 border border-gray-100 dark:border-gray-700'
                          }`}
                        >
                          {level}%
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Optional Field Coordinates per Station */}
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-gray-200/70 dark:border-gray-700/60">
                  <div>
                    <label className="block text-[9px] font-black uppercase text-gray-400 mb-1">
                      Широта поля (необов&apos;язк.)
                    </label>
                    <input
                      type="number"
                      step={0.0001}
                      value={agroSettings.fieldCoords?.lat ?? ''}
                      placeholder="За замовч. локація"
                      onChange={(e) => handleFieldCoordChange('lat', e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-[11px] tabular-nums placeholder:text-gray-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[9px] font-black uppercase text-gray-400 mb-1">
                      Довгота поля (необов&apos;язк.)
                    </label>
                    <input
                      type="number"
                      step={0.0001}
                      value={agroSettings.fieldCoords?.lon ?? ''}
                      placeholder="За замовч. локація"
                      onChange={(e) => handleFieldCoordChange('lon', e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-[11px] tabular-nums placeholder:text-gray-400"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Live Agronomic Preview Strip */}
            <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-black text-gray-800 dark:text-gray-100">
                  {resolvedAgro.cropName}
                </span>
                <span className="text-gray-400">·</span>
                <span className="font-bold text-gray-600 dark:text-gray-300">
                  {resolvedAgro.soilName}
                </span>
                <span className="text-gray-400">·</span>
                <span className="font-bold text-gray-600 dark:text-gray-300 tabular-nums">
                  Поріг: <strong className="text-blue-600 dark:text-blue-400">{resolvedAgro.thresholdVwc.toFixed(1)}% VWC</strong>
                </span>
              </div>
              {previewEval && (
                <div className="flex items-center gap-1.5 font-black tabular-nums">
                  {previewEval.vwc !== null && previewEval.awPercent !== null ? (
                    <>
                      <span className={previewEval.colorClass}>
                        {previewEval.vwc.toFixed(1)}% VWC
                      </span>
                      <span className="text-gray-400">·</span>
                      <span className="text-gray-600 dark:text-gray-300">
                        {previewEval.awPercent.toFixed(0)}% AW
                      </span>
                    </>
                  ) : (
                    <span className={previewEval.colorClass}>{previewEval.labelUk}</span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
);

StationConfigCard.displayName = 'StationConfigCard';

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
}) => {
  const [wizardStepBySensor, setWizardStepBySensor] = useState<Record<string, 1 | 2 | 3>>({});
  const [draftSelected, setDraftSelected] = useState<string[]>(selectedSensors);
  const [draftLabels, setDraftLabels] = useState<Record<string, string>>(sensorLabels);
  const [draftThresholds, setDraftThresholds] = useState<Record<string, number>>(preIrrigationThresholds);
  const [draftCalibrations, setDraftCalibrations] = useState<Record<string, SensorCalibration>>(sensorCalibrations);
  const [isDirty, setIsDirty] = useState(false);

  // Sync draft state only when modal opens so typing & wizard edits never trigger App recalculation
  useEffect(() => {
    if (isOpen) {
      setDraftSelected(selectedSensors);
      setDraftLabels(sensorLabels);
      setDraftThresholds(preIrrigationThresholds);
      setDraftCalibrations(sensorCalibrations);
      setIsDirty(false);
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
    // Intentionally sync only when isOpen changes to true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleSetWizardStep = useCallback((sensor: string, step: 1 | 2 | 3) => {
    setWizardStepBySensor((prev) => ({ ...prev, [sensor]: step }));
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

  const handleResetCalibration = useCallback((sensor: string) => {
    setDraftCalibrations((prev) => {
      const current = prev[sensor];
      if (!current) return prev;
      return {
        ...prev,
        [sensor]: {
          stationId: current.stationId || extractStationId(sensor),
          model: current.model || 'SEN0308',
          mode: current.mode || 'relative',
          soilTypeId: current.soilTypeId,
          allowableDepletionPct: current.allowableDepletionPct,
          cropName: current.cropName,
          useCustomRange: false,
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

  const handleSaveAndClose = useCallback(() => {
    if (isDirty) {
      onApplyConfig({
        selectedSensors: draftSelected,
        sensorLabels: draftLabels,
        preIrrigationThresholds: draftThresholds,
        sensorCalibrations: draftCalibrations,
      });
    }
    onClose();
  }, [isDirty, onApplyConfig, draftSelected, draftLabels, draftThresholds, draftCalibrations, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[9998] bg-black/60 flex items-end sm:items-center justify-center sm:p-6"
      onClick={handleSaveAndClose}
    >
      <div
        className="w-full max-w-5xl bg-white dark:bg-gray-900 rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-7 py-4 sm:py-5 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-blue-600 text-white rounded-2xl shadow-lg shadow-blue-500/25 shrink-0">
              <Sliders className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-black text-gray-900 dark:text-white tracking-tight truncate">
                Конфігурація та майстер калібрування станцій
              </h2>
              <p className="text-[11px] font-bold text-gray-400 truncate">
                Вибір режиму (Відносний індекс / Агрономічний AW% FAO-56), калібрування SAT/FC/PWP та пороги поливу
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl shrink-0"
            aria-label="Закрити без збереження"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-toolbar: Enterprise + Bulk Selection */}
        <div className="px-5 sm:px-7 py-3 bg-gray-50/80 dark:bg-gray-950/50 border-b border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (isDirty) {
                onApplyConfig({
                  selectedSensors: draftSelected,
                  sensorLabels: draftLabels,
                  preIrrigationThresholds: draftThresholds,
                  sensorCalibrations: draftCalibrations,
                });
              }
              onClose();
              onOpenEnterprises();
            }}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:border-blue-400 text-xs font-black text-gray-700 dark:text-gray-200 shadow-sm"
          >
            <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span className="truncate max-w-[180px] sm:max-w-[260px]">{enterpriseName}</span>
            <span className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase ml-1">
              Змінити
            </span>
          </button>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
              Активні станції ({draftSelected.length}/{sensorColumns.length}):
            </span>
            <button
              type="button"
              onClick={() => {
                setDraftSelected([...sensorColumns]);
                setIsDirty(true);
              }}
              className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-[10px] font-black uppercase hover:bg-blue-600 hover:text-white"
            >
              Обрати всі
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftSelected([]);
                setIsDirty(true);
              }}
              className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 text-[10px] font-black uppercase hover:text-red-500"
            >
              Скинути
            </button>
          </div>
        </div>

        {/* Scrollable Station Cards */}
        <div className="flex-grow overflow-y-auto custom-scrollbar p-4 sm:p-6">
          {sensorColumns.length === 0 ? (
            <div className="py-12 text-center text-gray-400 text-sm font-bold">
              У підключеній таблиці поки не знайдено датчиків.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {sensorColumns.map((sensor) => {
                const rawAdcRaw = latestData ? latestData[`raw_${sensor}`] : undefined;
                const liveAdc =
                  rawAdcRaw !== undefined && rawAdcRaw !== null && !isNaN(Number(rawAdcRaw))
                    ? Number(rawAdcRaw)
                    : null;

                return (
                  <StationConfigCard
                    key={sensor}
                    sensor={sensor}
                    isSelected={draftSelected.includes(sensor)}
                    label={draftLabels[sensor] || ''}
                    threshold={draftThresholds[sensor] || 70}
                    calibration={ensureBaseCalibration(sensor, draftCalibrations[sensor])}
                    liveAdc={liveAdc}
                    wizardStep={wizardStepBySensor[sensor] || 1}
                    onSetWizardStep={handleSetWizardStep}
                    onToggleSelected={handleToggleSelected}
                    onLabelChange={handleLabelChange}
                    onUpdateCalibration={handleUpdateCalibration}
                    onResetCalibration={handleResetCalibration}
                    onThresholdWithDepletion={handleThresholdWithDepletion}
                  />
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-7 py-4 border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/60 flex items-center justify-between gap-3">
          <p className="text-[11px] font-medium text-gray-400 hidden sm:block">
            Сирі значення RAW зберігаються без змін — історія на графіку перераховується після збереження.
          </p>
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            {isDirty && (
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-3 bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 text-xs font-black uppercase tracking-wider rounded-2xl active:scale-95"
              >
                Скасувати
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveAndClose}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-widest rounded-2xl shadow-lg shadow-blue-600/25 active:scale-95"
            >
              <Check className="w-4 h-4" strokeWidth={3} />
              {isDirty ? 'Зберегти' : 'Готово'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ConfigurationModal;
