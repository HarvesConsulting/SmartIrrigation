import React, { useEffect } from 'react';
import { X, Sliders, Droplets, RotateCcw, Crosshair, Building2 } from 'lucide-react';
import type { SensorCalibration, SensorModel, MultiSensorChartDataPoint } from '../types';
import { PRE_IRRIGATION_LEVELS } from '../constants/irrigation';
import { evaluateMoisture, getDefaultDryWetAdc, getSensorModel } from '../utils/moistureModel';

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

  const handleModelChange = (sensor: string, newModel: SensorModel) => {
    const current = sensorCalibrations[sensor] || {};
    const defaults = getDefaultDryWetAdc(newModel);
    onSensorCalibrationChange(sensor, {
      ...current,
      model: newModel,
      useCustomRange: false,
      dryAdc: defaults.dryAdc,
      wetAdc: defaults.wetAdc,
    });
  };

  const handleAdcInputChange = (sensor: string, field: 'dryAdc' | 'wetAdc', rawValue: string) => {
    const current = sensorCalibrations[sensor] || {};
    const effectiveModel = getSensorModel(sensor, current);
    const defaults = getDefaultDryWetAdc(effectiveModel);
    const parsed = rawValue === '' ? undefined : Number(rawValue);

    const nextDry = field === 'dryAdc' ? parsed : (current.dryAdc ?? defaults.dryAdc);
    const nextWet = field === 'wetAdc' ? parsed : (current.wetAdc ?? defaults.wetAdc);

    onSensorCalibrationChange(sensor, {
      ...current,
      model: effectiveModel,
      useCustomRange: true,
      dryAdc: nextDry,
      wetAdc: nextWet,
    });
  };

  const handleCaptureLiveAdc = (sensor: string, field: 'dryAdc' | 'wetAdc', liveAdc: number) => {
    const current = sensorCalibrations[sensor] || {};
    const effectiveModel = getSensorModel(sensor, current);
    const defaults = getDefaultDryWetAdc(effectiveModel);

    onSensorCalibrationChange(sensor, {
      ...current,
      model: effectiveModel,
      useCustomRange: true,
      dryAdc: field === 'dryAdc' ? Math.round(liveAdc) : (current.dryAdc ?? defaults.dryAdc),
      wetAdc: field === 'wetAdc' ? Math.round(liveAdc) : (current.wetAdc ?? defaults.wetAdc),
    });
  };

  return (
    <div
      className="fixed inset-0 z-[9998] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-6 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white dark:bg-gray-900 rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden flex flex-col max-h-[92vh]"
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
                Конфігурація датчиків
              </h2>
              <p className="text-[11px] font-bold text-gray-400 truncate">
                Базові налаштування, ручне калібрування (сухий / мокрий ADC) та передполивні пороги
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
              Активні ({selectedSensors.length}/{sensorColumns.length}):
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

        {/* Scrollable Sensor Settings Grid */}
        <div className="flex-grow overflow-y-auto custom-scrollbar p-4 sm:p-6">
          {sensorColumns.length === 0 ? (
            <div className="py-12 text-center text-gray-400 text-sm font-bold">
              У підключеній таблиці поки не знайдено датчиків.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {sensorColumns.map((sensor) => {
                const isSelected = selectedSensors.includes(sensor);
                const currentThreshold = preIrrigationThresholds[sensor] || 70;
                const calibration = sensorCalibrations[sensor];
                const effectiveModel = getSensorModel(sensor, calibration);
                const defaults = getDefaultDryWetAdc(effectiveModel);
                const dryValue = calibration?.dryAdc ?? defaults.dryAdc;
                const wetValue = calibration?.wetAdc ?? defaults.wetAdc;
                const isCustom = Boolean(calibration?.useCustomRange);

                const rawAdcRaw = latestData ? latestData[`raw_${sensor}`] : undefined;
                const liveAdc = rawAdcRaw !== undefined && rawAdcRaw !== null && !isNaN(Number(rawAdcRaw))
                  ? Number(rawAdcRaw)
                  : null;

                const previewEval = liveAdc !== null
                  ? evaluateMoisture(liveAdc, effectiveModel, calibration)
                  : null;

                const hasInvalidRange =
                  isCustom &&
                  (calibration?.dryAdc === undefined ||
                    calibration?.wetAdc === undefined ||
                    calibration.dryAdc === calibration.wetAdc);

                return (
                  <div
                    key={sensor}
                    className={`rounded-3xl p-4 sm:p-5 border transition-all flex flex-col gap-4 ${
                      isSelected
                        ? 'bg-white dark:bg-gray-800/70 border-gray-200 dark:border-gray-700 shadow-sm'
                        : 'bg-gray-50/70 dark:bg-gray-900/50 border-gray-100 dark:border-gray-800 opacity-75'
                    }`}
                  >
                    {/* Top row: Toggle + Name + Live ADC */}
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
                          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-tight block mt-0.5">
                            {sensor}
                          </span>
                        </div>
                      </div>

                      {liveAdc !== null && (
                        <div className="text-right shrink-0 bg-gray-50 dark:bg-gray-900 px-2.5 py-1 rounded-xl border border-gray-100 dark:border-gray-700">
                          <div className="text-[9px] font-black uppercase text-gray-400">Поточний ADC</div>
                          <div className="text-xs font-black text-gray-900 dark:text-white tabular-nums">
                            {liveAdc}
                            {previewEval && previewEval.index !== null && (
                              <span className={`ml-1.5 ${previewEval.colorClass}`}>
                                ({previewEval.index.toFixed(0)}%)
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Base Sensor Model Selector */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase text-gray-400 tracking-wider">
                          Базова модель датчика
                        </span>
                        {isCustom ? (
                          <button
                            onClick={() => onSensorCalibrationReset(sensor)}
                            className="flex items-center gap-1 text-[10px] font-black text-amber-600 dark:text-amber-400 hover:underline uppercase"
                            title="Повернутися до базової кривої моделі"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Скинути ручні
                          </button>
                        ) : (
                          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                            Базова крива
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 bg-gray-100 dark:bg-gray-900 p-1 rounded-xl">
                        {(['SEN0308', 'V1.2'] as SensorModel[]).map((modelOpt) => {
                          const active = effectiveModel === modelOpt && !isCustom;
                          const selectedModelOnly = effectiveModel === modelOpt && isCustom;
                          return (
                            <button
                              key={modelOpt}
                              onClick={() => handleModelChange(sensor, modelOpt)}
                              className={`py-1.5 px-2 rounded-lg text-[11px] font-black transition-all ${
                                active
                                  ? 'bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 shadow-sm'
                                  : selectedModelOnly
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

                    {/* Manual Dry / Wet ADC Inputs */}
                    <div className="p-3 rounded-2xl bg-gray-50 dark:bg-gray-900/70 border border-gray-100 dark:border-gray-700/60 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 tracking-wider">
                          Ручне калібрування (ADC)
                        </span>
                        {isCustom && (
                          <span className="px-1.5 py-0.5 rounded-md bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-[9px] font-black uppercase">
                            Активне
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        {/* Dry ADC */}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] font-black text-amber-600 dark:text-amber-400 uppercase">
                              Сухий (0%)
                            </label>
                            {liveAdc !== null && (
                              <button
                                type="button"
                                onClick={() => handleCaptureLiveAdc(sensor, 'dryAdc', liveAdc)}
                                className="flex items-center gap-0.5 text-[9px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                                title={`Встановити поточний показник ADC (${liveAdc}) як сухий`}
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
                            value={calibration?.dryAdc !== undefined ? calibration.dryAdc : (isCustom ? '' : dryValue)}
                            onChange={(e) => handleAdcInputChange(sensor, 'dryAdc', e.target.value)}
                            placeholder={String(defaults.dryAdc)}
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>

                        {/* Wet ADC */}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase">
                              Мокрий (100%)
                            </label>
                            {liveAdc !== null && (
                              <button
                                type="button"
                                onClick={() => handleCaptureLiveAdc(sensor, 'wetAdc', liveAdc)}
                                className="flex items-center gap-0.5 text-[9px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                                title={`Встановити поточний показник ADC (${liveAdc}) як мокрий`}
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
                            value={calibration?.wetAdc !== undefined ? calibration.wetAdc : (isCustom ? '' : wetValue)}
                            onChange={(e) => handleAdcInputChange(sensor, 'wetAdc', e.target.value)}
                            placeholder={String(defaults.wetAdc)}
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white font-black text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      {hasInvalidRange && (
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
                          Передполивна вологість
                        </span>
                        <span className="text-xs font-black text-blue-600 dark:text-blue-400">
                          {currentThreshold}%
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {PRE_IRRIGATION_LEVELS.map((level) => (
                          <button
                            key={level}
                            onClick={() => onPreIrrigationThresholdChange(sensor, level)}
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
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-7 py-4 border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/60 flex justify-end">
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
