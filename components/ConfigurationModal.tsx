import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import type {
  SensorCalibration,
  SensorModel,
  InterpretationMode,
  MultiSensorChartDataPoint,
  AgronomicCalibrationPoints,
} from '../types';
import { PRE_IRRIGATION_LEVELS } from '../constants/irrigation';
import { SOIL_TYPES, getSoilTypeById, calculateThresholdVwc, DEFAULT_SOIL_TYPE_ID } from '../constants/soilTypes';
import {
  evaluateMoisture,
  getDefaultDryWetAdc,
  getSensorModel,
  getSuggestedAgronomicPoints,
  extractStationId,
} from '../utils/moistureModel';

interface ConfigurationModalProps {
  isOpen: boolean;
  onClose: () => void;
  enterpriseName: string;
  onOpenEnterprises: () => void;
  sensorColumns: string[];
  selectedSensors: string[];
  onSensorToggle: (sensor: string) => void;
  onSelectAllSensors: () => void;
  onClearSensors: () => void;
  sensorLabels: Record<string, string>;
  onSensorLabelChange: (sensor: string, label: string) => void;
  preIrrigationThresholds: Record<string, number>;
  onPreIrrigationThresholdChange: (sensor: string, threshold: number) => void;
  sensorCalibrations: Record<string, SensorCalibration>;
  onSensorCalibrationChange: (sensor: string, calibration: SensorCalibration) => void;
  onSensorCalibrationReset: (sensor: string) => void;
  latestData: MultiSensorChartDataPoint | null;
}

const ConfigurationModal: React.FC<ConfigurationModalProps> = ({
  isOpen,
  onClose,
  enterpriseName,
  onOpenEnterprises,
  sensorColumns,
  selectedSensors,
  onSensorToggle,
  onSelectAllSensors,
  onClearSensors,
  sensorLabels,
  onSensorLabelChange,
  preIrrigationThresholds,
  onPreIrrigationThresholdChange,
  sensorCalibrations,
  onSensorCalibrationChange,
  onSensorCalibrationReset,
  latestData,
}) => {
  const [wizardStepBySensor, setWizardStepBySensor] = useState<Record<string, 1 | 2 | 3>>({});

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const getWizardStep = (sensor: string): 1 | 2 | 3 => wizardStepBySensor[sensor] || 1;
  const setWizardStep = (sensor: string, step: 1 | 2 | 3) =>
    setWizardStepBySensor((prev) => ({ ...prev, [sensor]: step }));

  const ensureBaseCal = (sensor: string): SensorCalibration => {
    const existing = sensorCalibrations[sensor];
    return {
      stationId: existing?.stationId || extractStationId(sensor),
      model: getSensorModel(existing),
      mode: existing?.mode || 'relative',
      soilTypeId: existing?.soilTypeId || DEFAULT_SOIL_TYPE_ID,
      allowableDepletionPct: existing?.allowableDepletionPct ?? 30,
      ...existing,
    };
  };

  const handleModeChange = (sensor: string, newMode: InterpretationMode) => {
    const current = ensureBaseCal(sensor);
    const model = getSensorModel(current);
    const next: SensorCalibration = {
      ...current,
      mode: newMode,
      soilTypeId: current.soilTypeId || DEFAULT_SOIL_TYPE_ID,
      agronomicPoints: current.agronomicPoints || getSuggestedAgronomicPoints(model),
    };
    onSensorCalibrationChange(sensor, next);
  };

  const handleModelChange = (sensor: string, newModel: SensorModel) => {
    const current = ensureBaseCal(sensor);
    const defaults = getDefaultDryWetAdc(newModel);
    onSensorCalibrationChange(sensor, {
      ...current,
      model: newModel,
      useCustomRange: false,
      dryAdc: defaults.dryAdc,
      wetAdc: defaults.wetAdc,
    });
  };

  const handleRelativeAdcChange = (sensor: string, field: 'dryAdc' | 'wetAdc', rawValue: string) => {
    const current = ensureBaseCal(sensor);
    const model = getSensorModel(current);
    const defaults = getDefaultDryWetAdc(model);
    const parsed = rawValue === '' ? undefined : Number(rawValue);

    onSensorCalibrationChange(sensor, {
      ...current,
      model,
      useCustomRange: true,
      dryAdc: field === 'dryAdc' ? parsed : (current.dryAdc ?? defaults.dryAdc),
      wetAdc: field === 'wetAdc' ? parsed : (current.wetAdc ?? defaults.wetAdc),
    });
  };

  const handleCaptureRelativeAdc = (sensor: string, field: 'dryAdc' | 'wetAdc', liveAdc: number) => {
    const current = ensureBaseCal(sensor);
    const model = getSensorModel(current);
    const defaults = getDefaultDryWetAdc(model);

    onSensorCalibrationChange(sensor, {
      ...current,
      model,
      useCustomRange: true,
      dryAdc: field === 'dryAdc' ? Math.round(liveAdc) : (current.dryAdc ?? defaults.dryAdc),
      wetAdc: field === 'wetAdc' ? Math.round(liveAdc) : (current.wetAdc ?? defaults.wetAdc),
    });
  };

  const handleAgronomicPointChange = (
    sensor: string,
    field: keyof Omit<AgronomicCalibrationPoints, 'verified'>,
    rawValue: string
  ) => {
    const current = ensureBaseCal(sensor);
    const model = getSensorModel(current);
    const basePoints = current.agronomicPoints || getSuggestedAgronomicPoints(model);
    const parsed = rawValue === '' ? undefined : Number(rawValue);

    onSensorCalibrationChange(sensor, {
      ...current,
      mode: 'agronomic',
      agronomicPoints: {
        ...basePoints,
        [field]: parsed,
      },
    });
  };

  const handleCaptureAgronomicAdc = (
    sensor: string,
    field: keyof Omit<AgronomicCalibrationPoints, 'verified'>,
    liveAdc: number
  ) => {
    const current = ensureBaseCal(sensor);
    const model = getSensorModel(current);
    const basePoints = current.agronomicPoints || getSuggestedAgronomicPoints(model);

    onSensorCalibrationChange(sensor, {
      ...current,
      mode: 'agronomic',
      agronomicPoints: {
        ...basePoints,
        [field]: Math.round(liveAdc),
      },
    });
  };

  const handleApplySuggestedAgronomic = (sensor: string) => {
    const current = ensureBaseCal(sensor);
    const model = getSensorModel(current);
    onSensorCalibrationChange(sensor, {
      ...current,
      mode: 'agronomic',
      agronomicPoints: getSuggestedAgronomicPoints(model),
    });
  };

  const handleToggleVerified = (sensor: string) => {
    const current = ensureBaseCal(sensor);
    const model = getSensorModel(current);
    const basePoints = current.agronomicPoints || getSuggestedAgronomicPoints(model);
    onSensorCalibrationChange(sensor, {
      ...current,
      agronomicPoints: {
        ...basePoints,
        verified: !basePoints.verified,
      },
    });
  };

  const handleSoilChange = (sensor: string, soilTypeId: string) => {
    const current = ensureBaseCal(sensor);
    onSensorCalibrationChange(sensor, {
      ...current,
      soilTypeId,
    });
  };

  const handleCropChange = (sensor: string, cropName: string) => {
    const current = ensureBaseCal(sensor);
    onSensorCalibrationChange(sensor, {
      ...current,
      cropName,
    });
  };

  const handleThresholdWithDepletion = (sensor: string, thresholdAwPct: number) => {
    onPreIrrigationThresholdChange(sensor, thresholdAwPct);
    const current = ensureBaseCal(sensor);
    onSensorCalibrationChange(sensor, {
      ...current,
      allowableDepletionPct: 100 - thresholdAwPct,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[9998] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-6 animate-in fade-in duration-200"
      onClick={onClose}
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
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all shrink-0"
            aria-label="Закрити"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-toolbar: Enterprise + Bulk Selection */}
        <div className="px-5 sm:px-7 py-3 bg-gray-50/80 dark:bg-gray-950/50 border-b border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => {
              onClose();
              onOpenEnterprises();
            }}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:border-blue-400 text-xs font-black text-gray-700 dark:text-gray-200 transition-all shadow-sm"
          >
            <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span className="truncate max-w-[180px] sm:max-w-[260px]">{enterpriseName}</span>
            <span className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase ml-1">Змінити</span>
          </button>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
              Активні станції ({selectedSensors.length}/{sensorColumns.length}):
            </span>
            <button
              onClick={onSelectAllSensors}
              className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 text-[10px] font-black uppercase hover:bg-blue-600 hover:text-white transition-all"
            >
              Обрати всі
            </button>
            <button
              onClick={onClearSensors}
              className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 text-[10px] font-black uppercase hover:text-red-500 transition-all"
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
                const isSelected = selectedSensors.includes(sensor);
                const currentThreshold = preIrrigationThresholds[sensor] || 70;
                const calibration = ensureBaseCal(sensor);
                const stationId = calibration.stationId || extractStationId(sensor);
                const effectiveModel = getSensorModel(calibration);
                const mode = calibration.mode || 'relative';
                const defaults = getDefaultDryWetAdc(effectiveModel);
                const dryValue = calibration.dryAdc ?? defaults.dryAdc;
                const wetValue = calibration.wetAdc ?? defaults.wetAdc;
                const isCustomRelative = Boolean(calibration.useCustomRange);

                const soilType = getSoilTypeById(calibration.soilTypeId);
                const agroPoints = calibration.agronomicPoints || getSuggestedAgronomicPoints(effectiveModel);
                const depletionPct = 100 - currentThreshold;
                const thresholdVwc = calculateThresholdVwc(soilType.thresholds, currentThreshold);
                const wizardStep = getWizardStep(sensor);

                const rawAdcRaw = latestData ? latestData[`raw_${sensor}`] : undefined;
                const liveAdc =
                  rawAdcRaw !== undefined && rawAdcRaw !== null && !isNaN(Number(rawAdcRaw))
                    ? Number(rawAdcRaw)
                    : null;

                const previewEval =
                  liveAdc !== null ? evaluateMoisture(liveAdc, calibration, currentThreshold) : null;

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

                return (
                  <div
                    key={sensor}
                    className={`rounded-3xl p-4 sm:p-5 border transition-all flex flex-col gap-4 ${
                      isSelected
                        ? 'bg-white dark:bg-gray-800/70 border-gray-200 dark:border-gray-700 shadow-sm'
                        : 'bg-gray-50/70 dark:bg-gray-900/50 border-gray-100 dark:border-gray-800 opacity-75'
                    }`}
                  >
                    {/* Header Row: Checkbox + Station Name + Station ID + Live ADC */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 flex-grow min-w-0">
                        <button
                          onClick={() => onSensorToggle(sensor)}
                          className={`mt-0.5 w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all shrink-0 ${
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
                            value={sensorLabels[sensor] || ''}
                            placeholder={sensor}
                            onChange={(e) => onSensorLabelChange(sensor, e.target.value)}
                            className="w-full text-sm font-black text-gray-900 dark:text-white bg-transparent border-b border-transparent hover:border-gray-200 dark:hover:border-gray-700 focus:border-blue-500 focus:outline-none pb-0.5 placeholder:text-gray-700 dark:placeholder:text-gray-200"
                          />
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className="text-[10px] font-black text-gray-400 uppercase tracking-tight">
                              ID станції: #{stationId}
                            </span>
                            <span className="text-gray-300 dark:text-gray-700">•</span>
                            <span className="text-[10px] font-bold text-gray-400">
                              {effectiveModel}
                            </span>
                          </div>
                        </div>
                      </div>

                      {liveAdc !== null && (
                        <div className="text-right shrink-0 bg-gray-50 dark:bg-gray-900 px-2.5 py-1 rounded-xl border border-gray-100 dark:border-gray-700">
                          <div className="text-[9px] font-black uppercase text-gray-400">RAW ADC</div>
                          <div className="text-xs font-black text-gray-900 dark:text-white tabular-nums">
                            {liveAdc}
                            {previewEval && previewEval.index !== null && (
                              <span className={`ml-1.5 ${previewEval.colorClass}`}>
                                ({previewEval.index.toFixed(1)}
                                {previewEval.mode === 'agronomic' ? '% AW' : ''})
                              </span>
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
                          onClick={() => handleModeChange(sensor, 'relative')}
                          className={`py-2 px-2.5 rounded-xl text-[11px] font-black transition-all flex items-center justify-center gap-1.5 ${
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
                          onClick={() => handleModeChange(sensor, 'agronomic')}
                          className={`py-2 px-2.5 rounded-xl text-[11px] font-black transition-all flex items-center justify-center gap-1.5 ${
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
                      /* =================== RELATIVE MODE (Uncalibrated Station) =================== */
                      <div className="space-y-3.5">
                        {/* Explicit Model Selector */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
                              Модель датчика (явно за ID)
                            </span>
                            {isCustomRelative ? (
                              <button
                                onClick={() => onSensorCalibrationReset(sensor)}
                                className="flex items-center gap-1 text-[10px] font-black text-amber-600 dark:text-amber-400 hover:underline uppercase"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Скинути ручні
                              </button>
                            ) : (
                              <span className="text-[10px] font-bold text-gray-400">
                                Базова характеристика
                              </span>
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
                                  onClick={() => handleModelChange(sensor, modelOpt)}
                                  className={`py-1.5 px-2 rounded-lg text-[11px] font-black transition-all ${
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

                        {/* 2-Point Manual Dry/Wet Override */}
                        <div className="p-3 rounded-2xl bg-gray-50 dark:bg-gray-900/70 border border-gray-100 dark:border-gray-700/60 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 tracking-wider">
                              Ручне калібрування (Сухий / Мокрий ADC)
                            </span>
                            {isCustomRelative && (
                              <span className="px-1.5 py-0.5 rounded-md bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-[9px] font-black uppercase">
                                Активне
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="text-[10px] font-black text-amber-600 dark:text-amber-400 uppercase">
                                  Сухий (0)
                                </label>
                                {liveAdc !== null && (
                                  <button
                                    type="button"
                                    onClick={() => handleCaptureRelativeAdc(sensor, 'dryAdc', liveAdc)}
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
                                onChange={(e) => handleRelativeAdcChange(sensor, 'dryAdc', e.target.value)}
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
                                    onClick={() => handleCaptureRelativeAdc(sensor, 'wetAdc', liveAdc)}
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
                                onChange={(e) => handleRelativeAdcChange(sensor, 'wetAdc', e.target.value)}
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

                        {/* Pre-irrigation Threshold */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1 text-[10px] font-black uppercase text-gray-400 tracking-wider">
                              <Droplets className="w-3 h-3 text-blue-500" />
                              Передполивний поріг (індекс)
                            </span>
                            <span className="text-xs font-black text-blue-600 dark:text-blue-400">
                              {currentThreshold}%
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5">
                            {PRE_IRRIGATION_LEVELS.map((level) => (
                              <button
                                key={level}
                                type="button"
                                onClick={() => handleThresholdWithDepletion(sensor, level)}
                                className={`py-1.5 px-1 text-center text-[11px] font-black rounded-xl transition-all ${
                                  currentThreshold === level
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
                      /* =================== AGRONOMIC 3-LEVEL CALIBRATION WIZARD (FAO-56) =================== */
                      <div className="space-y-3">
                        {/* 3-Step Wizard Tabs */}
                        <div className="grid grid-cols-3 gap-1 bg-emerald-50/70 dark:bg-emerald-950/30 p-1 rounded-2xl border border-emerald-100 dark:border-emerald-900/40">
                          {[
                            { step: 1 as const, label: '1. Датчик', icon: FlaskConical },
                            { step: 2 as const, label: '2. Ґрунт', icon: Layers },
                            { step: 3 as const, label: '3. Полив', icon: Sprout },
                          ].map(({ step, label, icon: Icon }) => (
                            <button
                              key={step}
                              type="button"
                              onClick={() => setWizardStep(sensor, step)}
                              className={`py-1.5 px-2 rounded-xl text-[10px] font-black uppercase tracking-tight flex items-center justify-center gap-1 transition-all ${
                                wizardStep === step
                                  ? 'bg-white dark:bg-gray-800 text-emerald-700 dark:text-emerald-400 shadow-sm'
                                  : 'text-gray-500 dark:text-gray-400 hover:text-emerald-700 dark:hover:text-emerald-300'
                              }`}
                            >
                              <Icon className="w-3 h-3" />
                              {label}
                            </button>
                          ))}
                        </div>

                        {/* STEP 1: Sensor 3-Point RAW Calibration */}
                        {wizardStep === 1 && (
                          <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-900/70 border border-gray-100 dark:border-gray-700/60 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 tracking-wider">
                                Опорні точки станції (RAW ADC)
                              </span>
                              <button
                                type="button"
                                onClick={() => handleApplySuggestedAgronomic(sensor)}
                                className="flex items-center gap-1 text-[10px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                                title="Підставити орієнтовні стартові значення для обраної моделі"
                              >
                                <Sparkles className="w-3 h-3" />
                                Орієнтовні ({effectiveModel})
                              </button>
                            </div>

                            {/* Explicit model choice inside wizard */}
                            <div className="grid grid-cols-2 gap-1.5 bg-white dark:bg-gray-800 p-1 rounded-xl border border-gray-100 dark:border-gray-700">
                              {(['SEN0308', 'V1.2'] as SensorModel[]).map((modelOpt) => (
                                <button
                                  key={modelOpt}
                                  type="button"
                                  onClick={() => handleModelChange(sensor, modelOpt)}
                                  className={`py-1 px-2 rounded-lg text-[10px] font-black transition-all ${
                                    effectiveModel === modelOpt
                                      ? 'bg-blue-600 text-white shadow-sm'
                                      : 'text-gray-500 dark:text-gray-400 hover:text-gray-800'
                                  }`}
                                >
                                  {modelOpt === 'SEN0308' ? 'DFRobot SEN0308' : 'Capacitive V1.2'}
                                </button>
                              ))}
                            </div>

                            {/* 3 Main Physical Points: RAW PWP, RAW FC, RAW SAT + optional RAW AIR */}
                            <div className="grid grid-cols-2 gap-2.5">
                              {/* RAW PWP */}
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="text-[10px] font-black text-red-600 dark:text-red-400 uppercase">
                                    RAW PWP (0% AW)
                                  </label>
                                  {liveAdc !== null && (
                                    <button
                                      type="button"
                                      onClick={() => handleCaptureAgronomicAdc(sensor, 'rawPwp', liveAdc)}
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
                                  onChange={(e) => handleAgronomicPointChange(sensor, 'rawPwp', e.target.value)}
                                  placeholder="1000"
                                  className="w-full px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-red-500"
                                />
                              </div>

                              {/* RAW FC */}
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase">
                                    RAW FC (100% AW)
                                  </label>
                                  {liveAdc !== null && (
                                    <button
                                      type="button"
                                      onClick={() => handleCaptureAgronomicAdc(sensor, 'rawFc', liveAdc)}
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
                                  onChange={(e) => handleAgronomicPointChange(sensor, 'rawFc', e.target.value)}
                                  placeholder="600"
                                  className="w-full px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                              </div>

                              {/* RAW SAT */}
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase">
                                    RAW SAT (Насич.)
                                  </label>
                                  {liveAdc !== null && (
                                    <button
                                      type="button"
                                      onClick={() => handleCaptureAgronomicAdc(sensor, 'rawSat', liveAdc)}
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
                                  onChange={(e) => handleAgronomicPointChange(sensor, 'rawSat', e.target.value)}
                                  placeholder="350"
                                  className="w-full px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500"
                                />
                              </div>

                              {/* RAW AIR (Optional) */}
                              <div>
                                <div className="flex items-center justify-between mb-1">
                                  <label className="text-[10px] font-black text-gray-500 dark:text-gray-400 uppercase">
                                    RAW AIR (Повітря)
                                  </label>
                                  {liveAdc !== null && (
                                    <button
                                      type="button"
                                      onClick={() => handleCaptureAgronomicAdc(sensor, 'rawAir', liveAdc)}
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
                                  onChange={(e) => handleAgronomicPointChange(sensor, 'rawAir', e.target.value)}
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

                            {/* Verified Calibration Checkbox */}
                            <button
                              type="button"
                              onClick={() => handleToggleVerified(sensor)}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-all ${
                                agroPoints.verified
                                  ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400'
                              }`}
                            >
                              <span className="flex items-center gap-2 text-[11px] font-black">
                                <CheckCircle2
                                  className={`w-4 h-4 ${
                                    agroPoints.verified ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-300 dark:text-gray-600'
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

                        {/* STEP 2: Soil Parameters from SOIL_TYPES */}
                        {wizardStep === 2 && (
                          <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-900/70 border border-gray-100 dark:border-gray-700/60 space-y-3">
                            <div>
                              <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 tracking-wider mb-1.5">
                                Тип ґрунту станції (табличні SAT / FC / PWP)
                              </label>
                              <select
                                value={soilType.id}
                                onChange={(e) => handleSoilChange(sensor, e.target.value)}
                                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              >
                                {SOIL_TYPES.map((soil) => (
                                  <option key={soil.id} value={soil.id}>
                                    {soil.name} — PWP {soil.thresholds.pwp}% · FC {soil.thresholds.fc}% · SAT {soil.thresholds.sat}%
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                              <div className="p-2.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-center">
                                <div className="text-[9px] font-black uppercase text-red-500">PWP (0% AW)</div>
                                <div className="text-base font-black text-gray-900 dark:text-white tabular-nums">
                                  {soilType.thresholds.pwp}%
                                </div>
                              </div>
                              <div className="p-2.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-center">
                                <div className="text-[9px] font-black uppercase text-emerald-600">FC (100% AW)</div>
                                <div className="text-base font-black text-gray-900 dark:text-white tabular-nums">
                                  {soilType.thresholds.fc}%
                                </div>
                              </div>
                              <div className="p-2.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 text-center">
                                <div className="text-[9px] font-black uppercase text-blue-600">SAT (Насич.)</div>
                                <div className="text-base font-black text-gray-900 dark:text-white tabular-nums">
                                  {soilType.thresholds.sat}%
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-between text-[11px] font-bold text-gray-500 dark:text-gray-400 px-1">
                              <span>Запас доступної води (FC − PWP):</span>
                              <span className="font-black text-emerald-600 dark:text-emerald-400">
                                {(soilType.thresholds.fc - soilType.thresholds.pwp).toFixed(0)}% VWC
                              </span>
                            </div>
                          </div>
                        )}

                        {/* STEP 3: Agronomy — Crop + Allowable Depletion (MAD) */}
                        {wizardStep === 3 && (
                          <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-900/70 border border-gray-100 dark:border-gray-700/60 space-y-3">
                            <div>
                              <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 tracking-wider mb-1">
                                Культура та фаза розвитку (необов&apos;язково)
                              </label>
                              <input
                                type="text"
                                value={calibration.cropName || ''}
                                onChange={(e) => handleCropChange(sensor, e.target.value)}
                                placeholder="Напр.: Лохина · плодоношення або Огірок · теплиця"
                                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-bold text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              />
                            </div>

                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between flex-wrap gap-1">
                                <span className="flex items-center gap-1 text-[10px] font-black uppercase text-gray-500 dark:text-gray-400">
                                  <Droplets className="w-3 h-3 text-blue-500" />
                                  Передполивний поріг (AW%)
                                </span>
                                <span className="text-[11px] font-black text-blue-600 dark:text-blue-400">
                                  {currentThreshold}% AW · MAD {depletionPct}% · {thresholdVwc}% VWC
                                </span>
                              </div>
                              <div className="grid grid-cols-4 gap-1.5">
                                {PRE_IRRIGATION_LEVELS.map((level) => (
                                  <button
                                    key={level}
                                    type="button"
                                    onClick={() => handleThresholdWithDepletion(sensor, level)}
                                    className={`py-1.5 px-1 text-center text-[11px] font-black rounded-xl transition-all ${
                                      currentThreshold === level
                                        ? 'text-white bg-blue-600 shadow-md shadow-blue-500/25'
                                        : 'text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 border border-gray-100 dark:border-gray-700'
                                    }`}
                                  >
                                    {level}%
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Live Agronomic Preview Strip */}
                        <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-black text-gray-700 dark:text-gray-200">
                              {soilType.name.split(' (')[0]}
                            </span>
                            <span className="text-gray-400">·</span>
                            <span className="font-bold text-gray-600 dark:text-gray-300">
                              Поріг: <strong className="text-blue-600 dark:text-blue-400">{currentThreshold}% AW</strong> ({thresholdVwc}% VWC)
                            </span>
                          </div>
                          {previewEval && (
                            <div className="flex items-center gap-1.5 font-black">
                              {previewEval.awPercent !== null ? (
                                <>
                                  <span className={previewEval.colorClass}>
                                    {previewEval.awPercent.toFixed(1)}% AW
                                  </span>
                                  <span className="text-gray-400">·</span>
                                  <span className="text-gray-600 dark:text-gray-300">
                                    VWC {previewEval.vwc?.toFixed(1)}%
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
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-7 py-4 border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/60 flex items-center justify-between gap-3">
          <p className="text-[11px] font-medium text-gray-400 hidden sm:block">
            Сирі значення RAW зберігаються без змін — історія на графіку перераховується автоматично.
          </p>
          <button
            onClick={onClose}
            className="w-full sm:w-auto px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-widest rounded-2xl shadow-lg shadow-blue-600/25 active:scale-95 transition-all"
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfigurationModal;
