import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Columns3,
  Droplets,
  Filter,
  FlaskConical,
  Layers,
  Sliders,
  Sprout,
  X,
} from 'lucide-react';
import type {
  SensorCalibration,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../types';
import { useLanguage } from '../contexts/LanguageContext';
import {
  buildSensorComparisonMatrix,
  type ComparisonCellTone,
  type ComparisonSectionId,
} from '../utils/sensorComparison';
import { extractStationId } from '../utils/moistureModel';

interface SensorComparisonViewProps {
  sensorColumns: string[];
  selectedForCompare: string[];
  onChangeSelectedForCompare: (sensors: string[]) => void;
  selectedSensors: string[];
  sensorLabels: Record<string, string>;
  preIrrigationThresholds: Record<string, number>;
  sensorCalibrations: Record<string, SensorCalibration>;
  sharedFields?: SharedFieldPassport[];
  sharedSeasons?: SharedFieldSeason[];
  onEditSensor: (sensorKey: string) => void;
  onBackToSettings: () => void;
}

const getShortChipLabel = (
  sensor: string,
  customLabel: string | undefined,
  lang: 'ua' | 'en'
): string => {
  if (customLabel?.trim()) return customLabel.trim();
  const match = sensor.match(/№\s*(\d+)/i) || sensor.match(/(\d+)/);
  return match ? (lang === 'en' ? `Sensor #${match[1]}` : `Датчик №${match[1]}`) : sensor;
};

const getSectionIcon = (id: ComparisonSectionId) => {
  switch (id) {
    case 'general':
      return <Sliders className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />;
    case 'agronomy':
      return <Sprout className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    case 'soil_threshold':
      return <Layers className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />;
    case 'irrigation':
      return <Droplets className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />;
    case 'calibration':
      return <FlaskConical className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />;
  }
};

const getCellToneClass = (tone: ComparisonCellTone | undefined): string => {
  switch (tone) {
    case 'emerald':
      return 'text-emerald-700 dark:text-emerald-400 font-bold';
    case 'accent':
      return 'text-blue-700 dark:text-blue-400 font-bold';
    case 'warn':
      return 'text-amber-700 dark:text-amber-400 font-semibold';
    case 'muted':
      return 'text-gray-400 dark:text-gray-500 font-medium';
    default:
      return 'text-gray-900 dark:text-gray-100 font-semibold';
  }
};

const SensorComparisonView: React.FC<SensorComparisonViewProps> = ({
  sensorColumns,
  selectedForCompare,
  onChangeSelectedForCompare,
  selectedSensors,
  sensorLabels,
  preIrrigationThresholds,
  sensorCalibrations,
  sharedFields,
  sharedSeasons,
  onEditSensor,
  onBackToSettings,
}) => {
  const { lang, t } = useLanguage();
  const [onlyDifferences, setOnlyDifferences] = useState(false);

  // Preserve sensorColumns order while filtering to user selection
  const orderedCompareKeys = useMemo(() => {
    const set = new Set(selectedForCompare);
    return sensorColumns.filter((key) => set.has(key));
  }, [sensorColumns, selectedForCompare]);

  const toggleSensor = (sensorKey: string) => {
    if (selectedForCompare.includes(sensorKey)) {
      onChangeSelectedForCompare(selectedForCompare.filter((s) => s !== sensorKey));
    } else {
      onChangeSelectedForCompare([...selectedForCompare, sensorKey]);
    }
  };

  const matrix = useMemo(() => {
    if (orderedCompareKeys.length < 2) return null;
    return buildSensorComparisonMatrix({
      sensorKeys: orderedCompareKeys,
      selectedSensors,
      sensorLabels,
      preIrrigationThresholds,
      sensorCalibrations,
      sharedFields,
      sharedSeasons,
      lang,
    });
  }, [
    orderedCompareKeys,
    selectedSensors,
    sensorLabels,
    preIrrigationThresholds,
    sensorCalibrations,
    sharedFields,
    sharedSeasons,
    lang,
  ]);

  const visibleSections = useMemo(() => {
    if (!matrix) return [];
    if (!onlyDifferences) return matrix.sections;
    return matrix.sections
      .map((sec) => ({
        ...sec,
        rows: sec.rows.filter((row) => row.hasDiff),
      }))
      .filter((sec) => sec.rows.length > 0);
  }, [matrix, onlyDifferences]);

  const allSelected = orderedCompareKeys.length === sensorColumns.length;

  return (
    <div className="flex-grow flex flex-col min-h-0 overflow-hidden bg-white dark:bg-gray-900">
      {/* Top Sensor Picker & Filter Bar */}
      <div className="px-4 sm:px-6 py-3 border-b border-gray-200 dark:border-gray-800 bg-gray-50/90 dark:bg-gray-950/70 space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBackToSettings}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-700 dark:text-gray-200 hover:border-blue-500 dark:hover:border-blue-500 transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t('До налаштувань', 'Back to settings')}</span>
            </button>

            <div className="hidden sm:flex items-center gap-1.5 text-xs font-bold text-gray-600 dark:text-gray-300">
              <Columns3 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>
                {t(
                  `Обрано датчиків: ${orderedCompareKeys.length} з ${sensorColumns.length}`,
                  `Selected sensors: ${orderedCompareKeys.length} of ${sensorColumns.length}`
                )}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onChangeSelectedForCompare(allSelected ? [] : [...sensorColumns])
              }
              className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline px-1.5 py-1"
            >
              {allSelected
                ? t('Зняти вибір', 'Clear all')
                : t('Обрати всі', 'Select all')}
            </button>

            {matrix && (
              <button
                type="button"
                onClick={() => setOnlyDifferences((prev) => !prev)}
                aria-pressed={onlyDifferences}
                className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold border transition-all whitespace-nowrap ${
                  onlyDifferences
                    ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                    : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-700 hover:border-amber-400 dark:hover:border-amber-600'
                }`}
              >
                <Filter className="w-3.5 h-3.5 shrink-0" />
                <span>{t('Тільки відмінності', 'Differences only')}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10px] font-black tabular-nums ${
                    onlyDifferences
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200'
                  }`}
                >
                  {matrix.diffRows}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Selectable Sensor Chips */}
        <div
          className="flex flex-wrap items-center gap-1.5 max-h-[96px] overflow-y-auto custom-scrollbar pr-1"
          role="group"
          aria-label={t('Вибір датчиків для порівняння', 'Choose sensors to compare')}
        >
          {sensorColumns.map((sensorKey) => {
            const isChecked = orderedCompareKeys.includes(sensorKey);
            const title = getShortChipLabel(sensorKey, sensorLabels[sensorKey], lang);
            const stationId =
              sensorCalibrations[sensorKey]?.stationId || extractStationId(sensorKey);
            return (
              <button
                key={sensorKey}
                type="button"
                onClick={() => toggleSensor(sensorKey)}
                aria-pressed={isChecked}
                className={`inline-flex items-center gap-2 min-h-[34px] px-2.5 py-1 rounded-xl border text-xs font-bold transition-all active:scale-95 ${
                  isChecked
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-blue-400 dark:hover:border-blue-600'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                    isChecked
                      ? 'bg-white/20 border-white/40 text-white'
                      : 'border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800'
                  }`}
                >
                  {isChecked && <Check className="w-3 h-3" strokeWidth={3} />}
                </span>
                <span className="truncate max-w-[160px]">{title}</span>
                {title !== stationId && (
                  <span
                    className={`text-[10px] font-semibold hidden sm:inline ${
                      isChecked ? 'text-blue-100' : 'text-gray-400 dark:text-gray-500'
                    }`}
                  >
                    {stationId}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Comparison Content */}
      {orderedCompareKeys.length < 2 ? (
        <div className="flex-grow flex flex-col items-center justify-center p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Columns3 className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-sm">
            <p className="text-sm font-black text-gray-900 dark:text-white">
              {orderedCompareKeys.length === 1
                ? t('Оберіть ще хоча б 1 датчик', 'Select at least 1 more sensor')
                : t('Оберіть 2 або більше датчиків', 'Select 2 or more sensors')}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
              {t(
                'Позначте датчики вище, щоб порівняти їх культури, ґрунт, пороги поливу, систему зрошення та калібрування поруч.',
                'Select sensors above to compare their crop, soil, irrigation thresholds, system setup, and calibration side by side.'
              )}
            </p>
          </div>
          {sensorColumns.length >= 2 && (
            <button
              type="button"
              onClick={() => onChangeSelectedForCompare(sensorColumns.slice(0, Math.min(4, sensorColumns.length)))}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors"
            >
              <Columns3 className="w-3.5 h-3.5" />
              {t('Порівняти перші датчики', 'Compare sensors')}
            </button>
          )}
        </div>
      ) : matrix && visibleSections.length === 0 ? (
        <div className="flex-grow flex flex-col items-center justify-center p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-sm">
            <p className="text-sm font-black text-gray-900 dark:text-white">
              {t('Усі налаштування ідентичні', 'All settings are identical')}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {t(
                'Між обраними датчиками не виявлено жодних відмінностей за параметрами конфігурації.',
                'No configuration differences were found across the selected sensors.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOnlyDifferences(false)}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 text-xs font-bold transition-colors"
          >
            {t('Показати всі параметри', 'Show all parameters')}
          </button>
        </div>
      ) : matrix ? (
        <div className="flex-grow min-h-0 flex flex-col overflow-hidden">
          {/* Compact Audit Summary Strip */}
          <div className="px-4 sm:px-6 py-2 bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
            <div className="flex items-center gap-2 text-gray-600 dark:text-gray-400 font-semibold tabular-nums">
              <span>
                {t(
                  `Порівняння ${matrix.sensors.length} датчиків · ${matrix.totalRows} параметрів`,
                  `Comparing ${matrix.sensors.length} sensors · ${matrix.totalRows} parameters`
                )}
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  matrix.diffRows > 0
                    ? 'text-amber-700 dark:text-amber-400 font-bold'
                    : 'text-emerald-700 dark:text-emerald-400 font-bold'
                }
              >
                {matrix.diffRows > 0
                  ? t(`Відмінностей: ${matrix.diffRows}`, `Differences: ${matrix.diffRows}`)
                  : t('Без відмінностей', 'No differences')}
              </span>
            </div>

            {matrix.diffRows > 0 && (
              <div className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-400/80 inline-block shrink-0" />
                <span>{t('Підсвічено параметри, що відрізняються', 'Highlighted rows differ')}</span>
              </div>
            )}
          </div>

          {/* Scrollable Comparison Table */}
          <div className="flex-grow overflow-auto custom-scrollbar">
            <table className="w-full border-collapse text-left min-w-[540px]">
              <thead className="sticky top-0 z-20 bg-white dark:bg-gray-900 shadow-[0_1px_0_0_rgba(229,231,235,1)] dark:shadow-[0_1px_0_0_rgba(31,41,55,1)]">
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 z-30 bg-gray-50 dark:bg-gray-950 px-4 py-3 text-[11px] font-black uppercase tracking-wider text-gray-500 dark:text-gray-400 w-[165px] sm:w-[220px] min-w-[150px] border-r border-gray-200 dark:border-gray-800 align-bottom"
                  >
                    {t('Параметр', 'Parameter')}
                  </th>
                  {matrix.sensors.map((sensor) => (
                    <th
                      key={sensor.sensorKey}
                      scope="col"
                      className="px-3.5 py-2.5 min-w-[165px] sm:min-w-[190px] bg-white dark:bg-gray-900 border-r last:border-r-0 border-gray-100 dark:border-gray-800 align-top"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                sensor.isSelectedOnDashboard
                                  ? 'bg-emerald-500'
                                  : 'bg-gray-300 dark:bg-gray-600'
                              }`}
                              title={
                                sensor.isSelectedOnDashboard
                                  ? t('Активна на дашборді', 'Visible on dashboard')
                                  : t('Прихована на дашборді', 'Hidden on dashboard')
                              }
                            />
                            <span
                              className="text-xs font-black text-gray-900 dark:text-white truncate block"
                              title={sensor.title}
                            >
                              {sensor.title}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10px] font-semibold text-gray-400 dark:text-gray-500 truncate">
                            {sensor.stationId} · {sensor.cropLabel}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleSensor(sensor.sensorKey)}
                          className="p-1 rounded-lg text-gray-400 hover:text-red-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors shrink-0"
                          title={t('Прибрати з порівняння', 'Remove from comparison')}
                          aria-label={t('Прибрати з порівняння', 'Remove from comparison')}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onEditSensor(sensor.sensorKey)}
                        className="mt-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-[10px] font-bold text-blue-700 dark:text-blue-300 transition-colors"
                      >
                        <Sliders className="w-3 h-3" />
                        <span>{t('Редагувати', 'Edit')}</span>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-100 dark:divide-gray-800/80 text-xs">
                {visibleSections.map((section) => (
                  <React.Fragment key={section.id}>
                    {/* Section Group Header */}
                    <tr className="bg-gray-50/90 dark:bg-gray-950/80">
                      <td
                        colSpan={matrix.sensors.length + 1}
                        className="sticky left-0 px-4 py-2 border-y border-gray-200/80 dark:border-gray-800"
                      >
                        <div className="flex items-center gap-2">
                          {getSectionIcon(section.id)}
                          <span className="text-[11px] font-black uppercase tracking-wider text-gray-700 dark:text-gray-200">
                            {section.title}
                          </span>
                          {section.diffCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 text-[10px] font-bold tabular-nums">
                              {section.diffCount} {t('відм.', 'diff')}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Parameter Rows */}
                    {section.rows.map((row) => (
                      <tr
                        key={row.id}
                        className={`transition-colors ${
                          row.hasDiff
                            ? 'bg-amber-50/45 dark:bg-amber-950/15 hover:bg-amber-50/80 dark:hover:bg-amber-950/25'
                            : 'bg-white dark:bg-gray-900 hover:bg-gray-50/70 dark:hover:bg-gray-800/40'
                        }`}
                      >
                        <th
                          scope="row"
                          className={`sticky left-0 z-10 px-4 py-2.5 text-left font-bold text-gray-600 dark:text-gray-300 border-r border-gray-200/80 dark:border-gray-800 align-top ${
                            row.hasDiff
                              ? 'bg-amber-50/90 dark:bg-amber-950/35 border-l-2 border-l-amber-500'
                              : 'bg-gray-50/70 dark:bg-gray-950/60'
                          }`}
                        >
                          <span className="leading-snug block">{row.label}</span>
                        </th>

                        {row.values.map((cell, idx) => (
                          <td
                            key={`${row.id}-${matrix.sensors[idx].sensorKey}`}
                            className="px-3.5 py-2.5 border-r last:border-r-0 border-gray-100 dark:border-gray-800/80 align-top tabular-nums"
                          >
                            <div className={`leading-snug break-words ${getCellToneClass(cell.tone)}`}>
                              {cell.display}
                            </div>
                            {cell.subtext && (
                              <div className="mt-0.5 text-[10px] font-medium text-gray-400 dark:text-gray-500 leading-snug">
                                {cell.subtext}
                              </div>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default SensorComparisonView;
