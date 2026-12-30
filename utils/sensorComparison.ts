import type { Language } from '../contexts/LanguageContext';
import type {
  IrrigationMethod,
  SensorCalibration,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../types';
import { DEFAULT_SOIL_TYPE_ID, getSoilTypeById } from '../constants/soilTypes';
import {
  extractStationId,
  getDefaultDryWetAdc,
  getSensorModel,
} from './moistureModel';
import { resolveStationAgronomics } from './waterBalance';
import {
  DEFAULT_COVERAGE_BASIS_BY_METHOD,
  DEFAULT_IRRIGATION_EFFICIENCY,
  resolveSectorFlowRate,
  resolveWettedFraction,
} from './irrigationCalculator';
import {
  getSen0308CurveLabelUk,
  getSen0308SoilCurveKey,
  shouldUseSen0308ExperimentalTable,
} from '../constants/sen0308CalibrationTable';
import { BATTERY_CORRECTION } from './batteryUtils';
import {
  getLocalizedCropName,
  getLocalizedSoilName,
  getLocalizedStageName,
} from './i18nHelpers';

export type ComparisonCellTone = 'default' | 'muted' | 'accent' | 'warn' | 'emerald';

export interface ComparisonCellValue {
  display: string;
  subtext?: string;
  tone?: ComparisonCellTone;
  /** Normalized string key used to detect differences between sensors */
  compareKey: string;
}

export interface ComparisonRow {
  id: string;
  label: string;
  values: ComparisonCellValue[];
  hasDiff: boolean;
}

export type ComparisonSectionId =
  | 'general'
  | 'agronomy'
  | 'soil_threshold'
  | 'irrigation'
  | 'calibration';

export interface ComparisonSection {
  id: ComparisonSectionId;
  title: string;
  rows: ComparisonRow[];
  diffCount: number;
}

export interface ComparedSensorColumn {
  sensorKey: string;
  stationId: string;
  title: string;
  isSelectedOnDashboard: boolean;
  mode: 'relative' | 'agronomic';
  modelShort: string;
  cropLabel: string;
}

export interface SensorComparisonMatrix {
  sensors: ComparedSensorColumn[];
  sections: ComparisonSection[];
  totalRows: number;
  diffRows: number;
}

export interface BuildSensorComparisonParams {
  sensorKeys: string[];
  selectedSensors: string[];
  sensorLabels: Record<string, string>;
  preIrrigationThresholds: Record<string, number>;
  sensorCalibrations: Record<string, SensorCalibration>;
  sharedFields?: SharedFieldPassport[];
  sharedSeasons?: SharedFieldSeason[];
  lang: Language;
}

const fmtNum = (val: number, lang: Language, decimals = 1): string => {
  const fixed = Number.isInteger(val) && decimals <= 1 ? String(val) : val.toFixed(decimals);
  const trimmed = fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
  return lang === 'ua' ? trimmed.replace('.', ',') : trimmed;
};

const getShortSensorTitle = (
  sensor: string,
  customLabel: string | undefined,
  lang: Language
): string => {
  if (customLabel?.trim()) return customLabel.trim();
  const match = sensor.match(/№\s*(\d+)/i) || sensor.match(/(\d+)/);
  return match ? (lang === 'en' ? `Sensor #${match[1]}` : `Датчик №${match[1]}`) : sensor;
};

const ensureCalibration = (sensor: string, existing?: SensorCalibration): SensorCalibration => ({
  stationId: existing?.stationId || extractStationId(sensor),
  model: getSensorModel(existing),
  mode: existing?.mode || 'relative',
  soilTypeId: existing?.soilTypeId || DEFAULT_SOIL_TYPE_ID,
  allowableDepletionPct: existing?.allowableDepletionPct ?? 30,
  ...existing,
});

const formatMethodLabel = (method: IrrigationMethod, lang: Language): string => {
  if (method === 'drip') return lang === 'en' ? 'Drip' : 'Краплинне';
  if (method === 'sprinkler') return lang === 'en' ? 'Sprinkler' : 'Дощування';
  return lang === 'en' ? 'Surface' : 'Поверхневе';
};

const formatThresholdModeLabel = (mode: string, lang: Language): string => {
  if (mode === 'dynamic') return lang === 'en' ? 'Dynamic FAO-56' : 'Динамічний FAO-56';
  if (mode === 'static') return lang === 'en' ? 'Static FAO-56' : 'Статичний FAO-56';
  return lang === 'en' ? 'Manual' : 'Ручний';
};

const makeRow = (
  id: string,
  label: string,
  values: ComparisonCellValue[]
): ComparisonRow => {
  const uniqueKeys = new Set(values.map((v) => v.compareKey));
  return {
    id,
    label,
    values,
    hasDiff: values.length >= 2 && uniqueKeys.size > 1,
  };
};

export const buildSensorComparisonMatrix = ({
  sensorKeys,
  selectedSensors,
  sensorLabels,
  preIrrigationThresholds,
  sensorCalibrations,
  sharedFields = [],
  sharedSeasons = [],
  lang,
}: BuildSensorComparisonParams): SensorComparisonMatrix => {
  const t = (uk: string, en: string) => (lang === 'en' ? en : uk);
  const selectedSet = new Set(selectedSensors);
  const fieldById = new Map(sharedFields.map((f) => [f.id, f]));
  const seasonById = new Map(sharedSeasons.map((s) => [s.seasonId, s]));

  const snapshots = sensorKeys.map((sensorKey) => {
    const cal = ensureCalibration(sensorKey, sensorCalibrations[sensorKey]);
    const threshold = preIrrigationThresholds[sensorKey] ?? 70;
    const mode = cal.mode || 'relative';
    const model = getSensorModel(cal);
    const soilType = getSoilTypeById(cal.soilTypeId);
    const agro = resolveStationAgronomics(cal, threshold);
    const irr = cal.irrigationSystem;
    const method: IrrigationMethod = irr?.method || 'drip';
    const efficiency =
      typeof irr?.efficiency === 'number' && irr.efficiency > 0 && irr.efficiency <= 1
        ? irr.efficiency
        : DEFAULT_IRRIGATION_EFFICIENCY[method];
    const coverageBasis =
      irr?.vwcCoverageBasis || DEFAULT_COVERAGE_BASIS_BY_METHOD[method];
    const wetted = resolveWettedFraction(irr, method);
    const flow = resolveSectorFlowRate(irr, method);
    const defaults = getDefaultDryWetAdc(model);
    const useExpTable = shouldUseSen0308ExperimentalTable(model, cal.agronomicPoints);
    const sharedLink = cal.sharedFieldLink;
    const linkedField = sharedLink ? fieldById.get(sharedLink.sharedFieldId) : undefined;
    const linkedSeason =
      sharedLink?.sharedSeasonId ? seasonById.get(sharedLink.sharedSeasonId) : undefined;

    return {
      sensorKey,
      stationId: cal.stationId || extractStationId(sensorKey),
      title: getShortSensorTitle(sensorKey, sensorLabels[sensorKey], lang),
      isSelectedOnDashboard: selectedSet.has(sensorKey),
      cal,
      threshold,
      mode,
      model,
      soilType,
      agro,
      irr,
      method,
      efficiency,
      coverageBasis,
      wetted,
      flow,
      defaults,
      useExpTable,
      sharedLink,
      linkedField,
      linkedSeason,
    };
  });

  const sensors: ComparedSensorColumn[] = snapshots.map((s) => ({
    sensorKey: s.sensorKey,
    stationId: s.stationId,
    title: s.title,
    isSelectedOnDashboard: s.isSelectedOnDashboard,
    mode: s.mode,
    modelShort: s.model === 'SEN0308' ? 'SEN0308' : 'V1.6.1',
    cropLabel:
      s.mode === 'agronomic'
        ? getLocalizedCropName(s.agro.cropId, lang, s.cal.cropName)
        : t('Відносний', 'Relative'),
  }));

  const hasAnySharedField = snapshots.some((s) => Boolean(s.sharedLink));
  const hasAnyCustomCoords = snapshots.some((s) => Boolean(s.cal.agronomicSettings?.fieldCoords));
  const hasAnyGreenhouse = snapshots.some(
    (s) => s.mode === 'agronomic' && s.agro.cultivationType === 'greenhouse'
  );
  const hasAnyManualEtc = snapshots.some(
    (s) => s.mode === 'agronomic' && s.agro.manualDailyEtcMm !== null
  );
  const hasAnyPlantingDate = snapshots.some(
    (s) => s.mode === 'agronomic' && Boolean(s.agro.plantingDate)
  );
  const hasAnySectorId = snapshots.some((s) => Boolean(s.irr?.sectorId?.trim()));
  const hasAnyDripSpec = snapshots.some(
    (s) =>
      s.method === 'drip' &&
      (s.irr?.emitterFlowLh !== undefined ||
        s.irr?.emitterSpacingM !== undefined ||
        s.irr?.lineSpacingM !== undefined)
  );
  const hasAnyMaxDose = snapshots.some(
    (s) => typeof s.irr?.maxSingleDoseMm === 'number' && s.irr.maxSingleDoseMm > 0
  );
  const hasAnyManualNorm = snapshots.some(
    (s) => typeof s.irr?.manualNormM3Ha === 'number' && s.irr.manualNormM3Ha > 0
  );
  const hasAnyAgronomic = snapshots.some((s) => s.mode === 'agronomic');

  // 1. General & Station
  const generalRows: ComparisonRow[] = [
    makeRow(
      'visibility',
      t('Відображення на дашборді', 'Visible on dashboard'),
      snapshots.map((s) => ({
        display: s.isSelectedOnDashboard ? t('Активна', 'Active') : t('Прихована', 'Hidden'),
        tone: s.isSelectedOnDashboard ? 'emerald' : 'muted',
        compareKey: s.isSelectedOnDashboard ? 'visible' : 'hidden',
      }))
    ),
    makeRow(
      'mode',
      t('Режим аналізу', 'Analysis mode'),
      snapshots.map((s) => ({
        display:
          s.mode === 'agronomic'
            ? t('Агрономічний (FAO-56)', 'Agronomic (FAO-56)')
            : t('Відносний (0–100)', 'Relative (0–100)'),
        tone: s.mode === 'agronomic' ? 'accent' : 'default',
        compareKey: s.mode,
      }))
    ),
    makeRow(
      'model',
      t('Модель датчика', 'Sensor model'),
      snapshots.map((s) => ({
        display: s.model === 'SEN0308' ? 'DFRobot SEN0308' : 'Capacitive V1.6.1',
        compareKey: s.model,
      }))
    ),
  ];

  if (hasAnySharedField) {
    generalRows.push(
      makeRow(
        'shared_field',
        t('Спільне поле Harvest', 'Shared Harvest field'),
        snapshots.map((s) => {
          if (!s.sharedLink) {
            return {
              display: t('Локальне', 'Local only'),
              tone: 'muted',
              compareKey: 'local',
            };
          }
          const fieldName = s.linkedField?.fieldName || s.sharedLink.sharedFieldId;
          const seasonYear = s.linkedSeason?.year ?? s.sharedLink.sharedSeasonYear;
          const hybrid = s.linkedSeason?.hybridName || s.sharedLink.hybridName;
          const parts = [
            seasonYear ? `${t('Сезон', 'Season')} ${seasonYear}` : null,
            hybrid || null,
          ].filter(Boolean);
          return {
            display: fieldName,
            subtext: parts.length > 0 ? parts.join(' · ') : undefined,
            tone: 'emerald',
            compareKey: `${s.sharedLink.sharedFieldId}|${s.sharedLink.sharedSeasonId || ''}`,
          };
        })
      )
    );
  }

  if (hasAnyCustomCoords) {
    generalRows.push(
      makeRow(
        'field_coords',
        t('Координати поля (погода)', 'Field weather coordinates'),
        snapshots.map((s) => {
          const coords = s.cal.agronomicSettings?.fieldCoords;
          if (!coords) {
            return {
              display: t('За локацією господарства', 'Farm default'),
              tone: 'muted',
              compareKey: 'farm_default',
            };
          }
          const coordText = `${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`;
          return {
            display: coords.label?.trim() || coordText,
            subtext: coords.label?.trim() ? coordText : undefined,
            compareKey: `${coords.lat.toFixed(4)}|${coords.lon.toFixed(4)}`,
          };
        })
      )
    );
  }

  // 2. Crop & Agronomy
  const agronomyRows: ComparisonRow[] = [];
  if (hasAnyAgronomic) {
    agronomyRows.push(
      makeRow(
        'crop',
        t('Культура', 'Crop'),
        snapshots.map((s) => {
          if (s.mode !== 'agronomic') {
            return { display: '—', tone: 'muted', compareKey: 'na' };
          }
          const cropName = getLocalizedCropName(s.agro.cropId, lang, s.cal.cropName);
          const hybrid = s.linkedSeason?.hybridName || s.sharedLink?.hybridName;
          return {
            display: cropName,
            subtext: hybrid || undefined,
            compareKey: `${s.agro.cropId}|${hybrid || ''}`,
          };
        })
      ),
      makeRow(
        'cultivation',
        t('Спосіб вирощування', 'Cultivation type'),
        snapshots.map((s) => {
          if (s.mode !== 'agronomic') {
            return { display: '—', tone: 'muted', compareKey: 'na' };
          }
          if (s.agro.cultivationType === 'greenhouse') {
            const ghType =
              s.agro.greenhouseType === 'heated'
                ? t('Опалювана теплиця', 'Heated greenhouse')
                : t('Неопалювана теплиця', 'Unheated greenhouse');
            return {
              display: ghType,
              subtext: s.agro.isNurseryMode
                ? t('Режим розсадника', 'Nursery mode')
                : undefined,
              compareKey: `greenhouse|${s.agro.greenhouseType}|${s.agro.isNurseryMode ? 'nursery' : 'main'}`,
            };
          }
          return {
            display: t('Відкритий ґрунт', 'Open field'),
            compareKey: 'open_field',
          };
        })
      ),
      makeRow(
        'stage',
        t('Фаза розвитку', 'Growth stage'),
        snapshots.map((s) => {
          if (s.mode !== 'agronomic') {
            return { display: '—', tone: 'muted', compareKey: 'na' };
          }
          const stageName = getLocalizedStageName(
            s.agro.cropId,
            s.agro.stageId,
            lang,
            s.agro.isNurseryMode
          );
          const modeHint = s.agro.isAutoStage
            ? t('Авто за датою висадки', 'Auto from planting date')
            : t('Вказано вручну', 'Manual');
          return {
            display: stageName,
            subtext: modeHint,
            compareKey: `${s.agro.stageId}|${s.agro.isAutoStage ? 'auto' : 'manual'}`,
          };
        })
      )
    );

    if (hasAnyPlantingDate) {
      agronomyRows.push(
        makeRow(
          'planting_date',
          t('Дата висадки / вегетація', 'Planting date / season'),
          snapshots.map((s) => {
            if (s.mode !== 'agronomic' || !s.agro.plantingDate) {
              return { display: '—', tone: 'muted', compareKey: 'none' };
            }
            return {
              display: s.agro.plantingDate,
              subtext: `${s.agro.vegetationDays} ${t('днів', 'days')}`,
              compareKey: `${s.agro.plantingDate}|${s.agro.vegetationDays}`,
            };
          })
        )
      );
    }

    agronomyRows.push(
      makeRow(
        'kc',
        t('Коефіцієнт культури Kc', 'Crop coefficient Kc'),
        snapshots.map((s) => {
          if (s.mode !== 'agronomic') {
            return { display: '—', tone: 'muted', compareKey: 'na' };
          }
          const isCustom = typeof s.cal.agronomicSettings?.customKc === 'number';
          return {
            display: fmtNum(s.agro.kc, lang, 2),
            subtext: isCustom ? t('Вручну', 'Custom') : t('FAO-56', 'FAO-56'),
            compareKey: s.agro.kc.toFixed(2),
          };
        })
      ),
      makeRow(
        'root_depth',
        t('Глибина коренів Zr', 'Root zone depth Zr'),
        snapshots.map((s) => {
          if (s.mode !== 'agronomic') {
            return { display: '—', tone: 'muted', compareKey: 'na' };
          }
          const isCustom = typeof s.cal.agronomicSettings?.rootDepthCm === 'number';
          return {
            display: `${s.agro.rootDepthCm} ${t('см', 'cm')}`,
            subtext: isCustom ? t('Вручну', 'Custom') : undefined,
            compareKey: String(s.agro.rootDepthCm),
          };
        })
      ),
      makeRow(
        'base_p',
        t('Допустиме виснаження p', 'Depletion fraction p'),
        snapshots.map((s) => {
          if (s.mode !== 'agronomic') {
            return { display: '—', tone: 'muted', compareKey: 'na' };
          }
          return {
            display: fmtNum(s.agro.baseP, lang, 2),
            subtext: `K ${t('ґрунту', 'soil')} = ${fmtNum(s.agro.soilFactor, lang, 2)}`,
            compareKey: `${s.agro.baseP.toFixed(2)}|${s.agro.soilFactor.toFixed(2)}`,
          };
        })
      )
    );

    if (hasAnyGreenhouse) {
      agronomyRows.push(
        makeRow(
          'gh_factor',
          t('Коефіцієнт теплиці K_тепл', 'Greenhouse factor K_gh'),
          snapshots.map((s) => {
            if (s.mode !== 'agronomic' || s.agro.cultivationType !== 'greenhouse') {
              return { display: '—', tone: 'muted', compareKey: 'na' };
            }
            return {
              display: fmtNum(s.agro.effectiveGreenhouseFactor, lang, 2),
              subtext: s.agro.greenhouseFactorCalibrated
                ? t('Калібровано', 'Calibrated')
                : t('Експериментальний', 'Experimental'),
              compareKey: `${s.agro.effectiveGreenhouseFactor.toFixed(2)}|${s.agro.greenhouseFactorCalibrated ? 'cal' : 'exp'}`,
            };
          })
        )
      );
    }

    if (hasAnyManualEtc) {
      agronomyRows.push(
        makeRow(
          'manual_etc',
          t('Ручний добовий ETc', 'Manual daily ETc'),
          snapshots.map((s) => {
            if (s.mode !== 'agronomic' || s.agro.manualDailyEtcMm === null) {
              return { display: t('Авто (погода)', 'Auto (weather)'), tone: 'muted', compareKey: 'auto' };
            }
            return {
              display: `${fmtNum(s.agro.manualDailyEtcMm, lang, 1)} ${t('мм/д', 'mm/d')}`,
              tone: 'accent',
              compareKey: s.agro.manualDailyEtcMm.toFixed(2),
            };
          })
        )
      );
    }
  }

  // 3. Soil & Threshold
  const soilThresholdRows: ComparisonRow[] = [
    makeRow(
      'soil_type',
      t('Тип ґрунту', 'Soil type'),
      snapshots.map((s) => {
        if (s.mode !== 'agronomic') {
          return { display: '—', tone: 'muted', compareKey: 'na' };
        }
        return {
          display: getLocalizedSoilName(s.soilType.id, lang),
          compareKey: s.soilType.id,
        };
      })
    ),
    makeRow(
      'soil_constants',
      t('Константи PWP / FC / SAT', 'PWP / FC / SAT (% VWC)'),
      snapshots.map((s) => {
        if (s.mode !== 'agronomic') {
          return { display: '—', tone: 'muted', compareKey: 'na' };
        }
        const { pwp, fc, sat } = s.agro.soilThresholds;
        const isCustom = Boolean(s.cal.customSoilThresholds);
        return {
          display: `${fmtNum(pwp, lang, 1)} / ${fmtNum(fc, lang, 1)} / ${fmtNum(sat, lang, 1)}%`,
          subtext: isCustom ? t('Індивідуальні', 'Custom values') : t('Табличні', 'Standard'),
          compareKey: `${pwp}|${fc}|${sat}`,
        };
      })
    ),
    makeRow(
      'threshold_mode',
      t('Режим порогу поливу', 'Threshold mode'),
      snapshots.map((s) => {
        if (s.mode !== 'agronomic') {
          return {
            display: t('Ручний (шкала 0–100)', 'Manual (0–100 scale)'),
            compareKey: 'relative_manual',
          };
        }
        return {
          display: formatThresholdModeLabel(s.agro.thresholdMode, lang),
          compareKey: s.agro.thresholdMode,
        };
      })
    ),
    makeRow(
      'threshold_value',
      t('Передполивний поріг', 'Pre-irrigation threshold'),
      snapshots.map((s) => {
        if (s.mode !== 'agronomic') {
          return {
            display: `${Math.round(s.threshold)}%`,
            subtext: t('індекс вологості', 'moisture index'),
            compareKey: `rel|${Math.round(s.threshold)}`,
          };
        }
        const aw = Math.round(s.agro.baseThresholdAwPct);
        const vwc = fmtNum(s.agro.baseThresholdVwc, lang, 1);
        return {
          display: `${aw}% AW (${vwc}% VWC)`,
          subtext: `MAD ${Math.round(100 - aw)}%`,
          compareKey: `agro|${aw}|${s.agro.baseThresholdVwc.toFixed(1)}`,
        };
      })
    ),
  ];

  // 4. Irrigation System
  const irrigationRows: ComparisonRow[] = [];

  if (hasAnySectorId) {
    irrigationRows.push(
      makeRow(
        'sector_id',
        t('Сектор зрошення', 'Irrigation sector'),
        snapshots.map((s) => {
          const sec = s.irr?.sectorId?.trim();
          return {
            display: sec || t('Індивідуальний', 'Individual'),
            tone: sec ? 'accent' : 'muted',
            compareKey: sec ? sec.toLowerCase() : 'individual',
          };
        })
      )
    );
  }

  irrigationRows.push(
    makeRow(
      'irr_method',
      t('Спосіб зрошення', 'Irrigation method'),
      snapshots.map((s) => ({
        display: formatMethodLabel(s.method, lang),
        compareKey: s.method,
      }))
    ),
    makeRow(
      'area_ha',
      t('Площа сектора', 'Sector area'),
      snapshots.map((s) => {
        const area = s.irr?.areaHa;
        if (typeof area !== 'number' || !Number.isFinite(area) || area <= 0) {
          return { display: t('Не вказано', 'Not set'), tone: 'warn', compareKey: 'unset' };
        }
        return {
          display: `${fmtNum(area, lang, area < 10 ? 2 : 1)} ${t('га', 'ha')}`,
          compareKey: area.toFixed(3),
        };
      })
    ),
    makeRow(
      'target_vwc',
      t('Цільова вологість після поливу', 'Target post-irrigation VWC'),
      snapshots.map((s) => {
        if (s.mode !== 'agronomic') {
          return { display: '—', tone: 'muted', compareKey: 'na' };
        }
        const target = s.irr?.targetVwcPct;
        if (typeof target === 'number' && Number.isFinite(target) && target > 0) {
          return {
            display: `${fmtNum(target, lang, 1)}% VWC`,
            subtext: `FC ${fmtNum(s.agro.soilThresholds.fc, lang, 1)}%`,
            compareKey: target.toFixed(1),
          };
        }
        return {
          display: `${fmtNum(s.agro.soilThresholds.fc, lang, 1)}% VWC (FC)`,
          subtext: t('Повна НВ (FC)', 'Full FC'),
          compareKey: `fc|${s.agro.soilThresholds.fc.toFixed(1)}`,
        };
      })
    ),
    makeRow(
      'efficiency',
      t('Ефективність системи (η)', 'System efficiency (η)'),
      snapshots.map((s) => {
        const pct = Math.round(s.efficiency * 100);
        return {
          display: `${pct}%`,
          compareKey: String(pct),
        };
      })
    ),
    makeRow(
      'coverage_basis',
      t('База вимірювання вологості', 'VWC coverage basis'),
      snapshots.map((s) => ({
        display:
          s.coverageBasis === 'local_wetted_zone'
            ? t('Локальна зона зволоження', 'Local wetted zone')
            : t('Середня по полю', 'Field average'),
        compareKey: s.coverageBasis,
      }))
    ),
    makeRow(
      'wetted_fraction',
      t('Частка зволоження (fw)', 'Wetted area fraction (fw)'),
      snapshots.map((s) => {
        const pct = Math.round(s.wetted.wettedFraction * 100);
        const modeText =
          s.wetted.mode === 'geometry' &&
          s.irr?.wettedStripWidthM &&
          s.irr?.lineSpacingM
            ? `${fmtNum(s.irr.wettedStripWidthM, lang, 2)} / ${fmtNum(s.irr.lineSpacingM, lang, 2)} ${t('м', 'm')}`
            : t('Вручну', 'Manual');
        return {
          display: `${pct}%`,
          subtext: modeText,
          compareKey: `${pct}|${s.wetted.mode}`,
        };
      })
    ),
    makeRow(
      'flow_rate',
      t('Продуктивність системи', 'System flow rate'),
      snapshots.map((s) => {
        if (s.flow.flowM3H === null) {
          return { display: t('Не вказано', 'Not set'), tone: 'warn', compareKey: 'unset' };
        }
        const sourceLabel =
          s.flow.flowSource === 'measured'
            ? t('Виміряна витрата', 'Measured')
            : t('Розрахована (краплинна)', 'Calculated (drip)');
        return {
          display: `${fmtNum(s.flow.flowM3H, lang, 1)} ${t('м³/год', 'm³/h')}`,
          subtext: sourceLabel,
          compareKey: `${s.flow.flowM3H.toFixed(2)}|${s.flow.flowSource}`,
        };
      })
    )
  );

  if (hasAnyDripSpec) {
    irrigationRows.push(
      makeRow(
        'drip_spec',
        t('Краплинна трубка', 'Drip line specs'),
        snapshots.map((s) => {
          if (
            s.method !== 'drip' ||
            (s.irr?.emitterFlowLh === undefined &&
              s.irr?.emitterSpacingM === undefined &&
              s.irr?.lineSpacingM === undefined)
          ) {
            return { display: '—', tone: 'muted', compareKey: 'na' };
          }
          const eFlow =
            s.irr?.emitterFlowLh !== undefined
              ? `${fmtNum(s.irr.emitterFlowLh, lang, 2)} ${t('л/год', 'L/h')}`
              : '—';
          const eSpace =
            s.irr?.emitterSpacingM !== undefined
              ? `${fmtNum(s.irr.emitterSpacingM, lang, 2)} ${t('м', 'm')}`
              : '—';
          const lSpace =
            s.irr?.lineSpacingM !== undefined
              ? `${fmtNum(s.irr.lineSpacingM, lang, 2)} ${t('м', 'm')}`
              : '—';
          return {
            display: `${eFlow} · ${eSpace}`,
            subtext: `${t('Міжряддя', 'Row spacing')}: ${lSpace}`,
            compareKey: `${s.irr?.emitterFlowLh ?? ''}|${s.irr?.emitterSpacingM ?? ''}|${s.irr?.lineSpacingM ?? ''}`,
          };
        })
      )
    );
  }

  if (hasAnyMaxDose) {
    irrigationRows.push(
      makeRow(
        'max_single_dose',
        t('Макс. разова доза', 'Max single dose'),
        snapshots.map((s) => {
          const dose = s.irr?.maxSingleDoseMm;
          if (typeof dose !== 'number' || !Number.isFinite(dose) || dose <= 0) {
            return { display: t('Без обмеження', 'Unlimited'), tone: 'muted', compareKey: 'none' };
          }
          return {
            display: `${fmtNum(dose, lang, 1)} ${t('мм', 'mm')}`,
            compareKey: dose.toFixed(1),
          };
        })
      )
    );
  }

  if (hasAnyManualNorm) {
    irrigationRows.push(
      makeRow(
        'manual_norm',
        t('Ручна норма поливу', 'Manual irrigation norm'),
        snapshots.map((s) => {
          const norm = s.irr?.manualNormM3Ha;
          if (typeof norm !== 'number' || !Number.isFinite(norm) || norm <= 0) {
            return { display: '—', tone: 'muted', compareKey: 'none' };
          }
          return {
            display: `${fmtNum(norm, lang, 1)} ${t('м³/га', 'm³/ha')}`,
            compareKey: norm.toFixed(1),
          };
        })
      )
    );
  }

  // 5. Calibration & Power
  const calibrationRows: ComparisonRow[] = [
    makeRow(
      'calibration_status',
      t('Статус калібрування', 'Calibration status'),
      snapshots.map((s) => {
        if (s.mode === 'agronomic') {
          if (s.cal.agronomicPoints?.verified) {
            return {
              display: t('Підтверджено фізично', 'Field verified'),
              tone: 'emerald',
              compareKey: 'verified',
            };
          }
          if (s.useExpTable) {
            const curveKey = getSen0308SoilCurveKey(s.soilType.id);
            const curveLabel =
              lang === 'en'
                ? getLocalizedSoilName(curveKey, 'en')
                : getSen0308CurveLabelUk(s.soilType.id);
            return {
              display: t('Таблична SEN0308', 'SEN0308 ref. table'),
              subtext: curveLabel,
              tone: 'accent',
              compareKey: `sen0308_table|${curveKey}`,
            };
          }
          return {
            display: t('Ручні 3 точки (не підтв.)', 'Manual 3-pt (unverified)'),
            tone: 'warn',
            compareKey: 'manual_unverified',
          };
        }
        return s.cal.useCustomRange
          ? {
              display: t('Індивідуальний діапазон', 'Custom range'),
              tone: 'accent',
              compareKey: 'rel_custom',
            }
          : {
              display: t('Заводський діапазон', 'Factory default'),
              tone: 'muted',
              compareKey: 'rel_default',
            };
      })
    ),
    makeRow(
      'adc_points',
      t('Калібрувальні точки ADC', 'Calibration ADC points'),
      snapshots.map((s) => {
        if (s.mode === 'agronomic') {
          if (s.useExpTable) {
            const air = s.cal.agronomicPoints?.rawAir ?? s.cal.airAdc;
            return {
              display: t('Крива SEN0308', 'SEN0308 curve'),
              subtext: air !== undefined ? `AIR > ${air}` : t('Стандартна крива', 'Standard curve'),
              compareKey: `table|air=${air ?? 'def'}`,
            };
          }
          const pts = s.cal.agronomicPoints;
          const sat = pts?.rawSat ?? '—';
          const fc = pts?.rawFc ?? '—';
          const pwp = pts?.rawPwp ?? '—';
          const air = pts?.rawAir;
          return {
            display: `SAT ${sat} · FC ${fc} · PWP ${pwp}`,
            subtext: air !== undefined ? `AIR > ${air}` : undefined,
            compareKey: `pts|${sat}|${fc}|${pwp}|${air ?? ''}`,
          };
        }
        const dry = s.cal.useCustomRange && s.cal.dryAdc !== undefined ? s.cal.dryAdc : s.defaults.dryAdc;
        const wet = s.cal.useCustomRange && s.cal.wetAdc !== undefined ? s.cal.wetAdc : s.defaults.wetAdc;
        const air = s.cal.airAdc;
        return {
          display: `${t('Сухий', 'Dry')} ${dry} · ${t('Вологий', 'Wet')} ${wet}`,
          subtext: air !== undefined ? `AIR > ${air}` : undefined,
          compareKey: `rel|${dry}|${wet}|${air ?? ''}`,
        };
      })
    ),
    makeRow(
      'battery_correction',
      t('Корекція напруги батареї', 'Battery voltage correction'),
      snapshots.map((s) => {
        const corr =
          typeof s.cal.batteryCorrection === 'number' && Number.isFinite(s.cal.batteryCorrection)
            ? s.cal.batteryCorrection
            : BATTERY_CORRECTION;
        const isDefault = Math.abs(corr - BATTERY_CORRECTION) < 0.001;
        return {
          display: fmtNum(corr, lang, 3),
          subtext: isDefault ? t('Стандарт TX v6.0', 'Default TX v6.0') : t('Індивідуальний', 'Custom'),
          compareKey: corr.toFixed(3),
        };
      })
    ),
  ];

  const rawSections: Array<{ id: ComparisonSectionId; title: string; rows: ComparisonRow[] }> = [
    { id: 'general', title: t('Загальні та станція', 'General & Station'), rows: generalRows },
    ...(agronomyRows.length > 0
      ? [{ id: 'agronomy' as const, title: t('Культура та агрономія', 'Crop & Agronomy'), rows: agronomyRows }]
      : []),
    {
      id: 'soil_threshold',
      title: t('Ґрунт та поріг поливу', 'Soil & Pre-irrigation Threshold'),
      rows: soilThresholdRows,
    },
    { id: 'irrigation', title: t('Система зрошення', 'Irrigation System'), rows: irrigationRows },
    {
      id: 'calibration',
      title: t('Калібрування та живлення', 'Calibration & Power'),
      rows: calibrationRows,
    },
  ];

  const sections: ComparisonSection[] = rawSections.map((sec) => ({
    ...sec,
    diffCount: sec.rows.filter((r) => r.hasDiff).length,
  }));

  const totalRows = sections.reduce((sum, sec) => sum + sec.rows.length, 0);
  const diffRows = sections.reduce((sum, sec) => sum + sec.diffCount, 0);

  return {
    sensors,
    sections,
    totalRows,
    diffRows,
  };
};
