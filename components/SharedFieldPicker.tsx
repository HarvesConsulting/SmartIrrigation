import React, { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Layers,
  Link2,
  Loader2,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Sprout,
  Unlink,
} from 'lucide-react';
import type {
  CultivationType,
  IrrigationMethod,
  SensorCalibration,
  SharedFarmProfile,
  SharedFieldLink,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../types';
import { CROPS_DATABASE } from '../constants/crops';
import { useLanguage } from '../contexts/LanguageContext';
import { getLocalizedCropName, getLocalizedSoilName } from '../utils/i18nHelpers';
import {
  findMatchingSharedFieldCandidates,
  mapSmartCropIdToSharedCropType,
  mapSmartIrrigationMethodToSharedType,
  mapSmartSoilIdToSharedSoilType,
  pickPreferredSeasonForField,
  sortSharedFieldSeasonsDesc,
} from '../utils/harvestFieldMapping';

export interface CreateSharedFieldRequest {
  farmId?: string;
  newFarmName?: string;
  fieldName: string;
  areaHa: number;
  cultivationType: CultivationType;
  soilType?: string;
  irrigationType?: string;
  latitude?: number;
  longitude?: number;
  region?: string;
  year: number;
  cropType: string;
  hybridName?: string;
  plantingDate?: string;
}

export interface CreateSharedSeasonRequest {
  fieldId: string;
  year: number;
  cropType: string;
  hybridName?: string;
  plantingDate?: string;
}

interface SharedFieldPickerProps {
  /** Hide completely in Demo Mode (demo must remain isolated from real Harvest DB) */
  isDemoMode?: boolean;
  /** True when user is not signed in or shared DB is temporarily unreachable */
  isUnavailable?: boolean;
  sharedFarms: SharedFarmProfile[];
  sharedFields: SharedFieldPassport[];
  sharedSeasons: SharedFieldSeason[];
  /** Currently active link for this station (if linked) */
  activeLink?: SharedFieldLink;
  /** Preferred shared farm ID from the active enterprise */
  preferredFarmId?: string;
  /** Enterprise name used as default farm name if creating the first shared farm */
  defaultFarmName?: string;
  /** Station context used for deduplication suggestions and pre-filling "Create new field" */
  stationContext: {
    sensorKey: string;
    stationLabel?: string;
    calibration?: SensorCalibration;
    areaHa?: number;
    cropId?: string;
    hybridName?: string;
    plantingDate?: string;
    cultivationType?: CultivationType;
    soilTypeId?: string;
    irrigationMethod?: IrrigationMethod;
    lat?: number | null;
    lon?: number | null;
    region?: string;
  };
  /** All station calibrations in the enterprise (to show how many stations share each field) */
  allCalibrations?: Record<string, SensorCalibration>;
  onSelectExistingField: (field: SharedFieldPassport, season?: SharedFieldSeason) => void;
  onCreateSharedField: (
    request: CreateSharedFieldRequest
  ) => Promise<{ field: SharedFieldPassport; season: SharedFieldSeason }>;
  onCreateSharedSeason?: (
    request: CreateSharedSeasonRequest
  ) => Promise<SharedFieldSeason>;
  onUnlinkField: () => void;
  compact?: boolean;
}

const SharedFieldPicker: React.FC<SharedFieldPickerProps> = ({
  isDemoMode = false,
  isUnavailable = false,
  sharedFarms,
  sharedFields,
  sharedSeasons,
  activeLink,
  preferredFarmId,
  defaultFarmName,
  stationContext,
  allCalibrations = {},
  onSelectExistingField,
  onCreateSharedField,
  onCreateSharedSeason,
  onUnlinkField,
  compact = false,
}) => {
  const { lang, t } = useLanguage();
  const [mode, setMode] = useState<'summary' | 'select' | 'create'>('summary');
  const [selectedFarmFilter, setSelectedFarmFilter] = useState<string>(preferredFarmId || 'all');
  const [searchQuery, setSearchQuery] = useState('');

  // Inline "Create New Field" state
  const [newFarmChoice, setNewFarmChoice] = useState<string>(
    preferredFarmId || sharedFarms[0]?.id || '__auto__'
  );
  const [newFarmName, setNewFarmName] = useState(defaultFarmName || '');
  const [newFieldName, setNewFieldName] = useState(stationContext.stationLabel || '');
  const [newAreaHa, setNewAreaHa] = useState(
    stationContext.areaHa && stationContext.areaHa > 0 ? String(stationContext.areaHa) : ''
  );
  const [newCultivation, setNewCultivation] = useState<CultivationType>(
    stationContext.cultivationType === 'greenhouse' ? 'greenhouse' : 'open_field'
  );
  const [newYear, setNewYear] = useState<number>(new Date().getFullYear());
  const [newCropId, setNewCropId] = useState<string>(stationContext.cropId || 'tomato');
  const [newHybrid, setNewHybrid] = useState<string>(stationContext.hybridName || '');
  const [newPlantingDate, setNewPlantingDate] = useState<string>(
    stationContext.plantingDate || ''
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Inline "New Season" form for an already-linked field
  const [isAddingSeason, setIsAddingSeason] = useState(false);
  const [seasonYearInput, setSeasonYearInput] = useState<number>(new Date().getFullYear() + 1);
  const [seasonCropId, setSeasonCropId] = useState<string>(stationContext.cropId || 'tomato');
  const [seasonHybridInput, setSeasonHybridInput] = useState('');
  const [seasonPlantingInput, setSeasonPlantingInput] = useState('');
  const [seasonError, setSeasonError] = useState<string | null>(null);
  const [isSavingSeason, setIsSavingSeason] = useState(false);

  const seasonsByFieldId = useMemo(() => {
    const map: Record<string, SharedFieldSeason[]> = {};
    for (const s of sharedSeasons) {
      if (!map[s.fieldId]) map[s.fieldId] = [];
      map[s.fieldId].push(s);
    }
    Object.keys(map).forEach((fid) => {
      map[fid] = sortSharedFieldSeasonsDesc(map[fid]);
    });
    return map;
  }, [sharedSeasons]);

  const farmById = useMemo(() => {
    const map: Record<string, SharedFarmProfile> = {};
    sharedFarms.forEach((f) => {
      map[f.id] = f;
    });
    return map;
  }, [sharedFarms]);

  const linkedStationCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    Object.values(allCalibrations).forEach((cal) => {
      const fid = cal?.sharedFieldLink?.sharedFieldId;
      if (fid) counts[fid] = (counts[fid] || 0) + 1;
    });
    return counts;
  }, [allCalibrations]);

  const activeField = useMemo(
    () =>
      activeLink
        ? sharedFields.find((f) => f.id === activeLink.sharedFieldId)
        : undefined,
    [activeLink, sharedFields]
  );

  const activeFieldSeasons = useMemo(
    () => (activeField ? seasonsByFieldId[activeField.id] || [] : []),
    [activeField, seasonsByFieldId]
  );

  const activeSeason = useMemo(
    () =>
      activeField
        ? pickPreferredSeasonForField(activeFieldSeasons, activeLink?.sharedSeasonId)
        : undefined,
    [activeField, activeFieldSeasons, activeLink?.sharedSeasonId]
  );

  const filteredFields = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sharedFields.filter((field) => {
      if (selectedFarmFilter !== 'all' && field.farmId !== selectedFarmFilter) {
        return false;
      }
      if (!q) return true;
      const farmName = farmById[field.farmId]?.farmName || '';
      const season = pickPreferredSeasonForField(seasonsByFieldId[field.id] || []);
      const haystack = [
        field.fieldName,
        farmName,
        field.region || '',
        field.soilType || '',
        season?.cropType || '',
        season?.hybridName || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [sharedFields, selectedFarmFilter, searchQuery, farmById, seasonsByFieldId]);

  const duplicateCandidates = useMemo(() => {
    if (activeLink || sharedFields.length === 0) return [];
    return findMatchingSharedFieldCandidates({
      stationLabel: stationContext.stationLabel,
      calibration: stationContext.calibration,
      fields: sharedFields,
      seasonsByFieldId,
      preferredFarmId,
    });
  }, [
    activeLink,
    sharedFields,
    stationContext.stationLabel,
    stationContext.calibration,
    seasonsByFieldId,
    preferredFarmId,
  ]);

  if (isDemoMode) return null;

  const openCreateForm = () => {
    setNewFarmChoice(preferredFarmId || sharedFarms[0]?.id || '__auto__');
    setNewFarmName(defaultFarmName || '');
    setNewFieldName(stationContext.stationLabel || '');
    setNewAreaHa(
      stationContext.areaHa && stationContext.areaHa > 0 ? String(stationContext.areaHa) : ''
    );
    setNewCultivation(
      stationContext.cultivationType === 'greenhouse' ? 'greenhouse' : 'open_field'
    );
    setNewCropId(stationContext.cropId || 'tomato');
    setNewHybrid(stationContext.hybridName || '');
    setNewPlantingDate(stationContext.plantingDate || '');
    setNewYear(
      stationContext.plantingDate && /^\d{4}-\d{2}-\d{2}$/.test(stationContext.plantingDate)
        ? parseInt(stationContext.plantingDate.slice(0, 4), 10)
        : new Date().getFullYear()
    );
    setFormError(null);
    setMode('create');
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newFieldName.trim();
    const parsedArea = Number(newAreaHa.replace(',', '.'));
    if (!trimmedName) {
      setFormError(t('Вкажіть назву поля.', 'Please enter a field name.'));
      return;
    }
    if (!Number.isFinite(parsedArea) || parsedArea <= 0) {
      setFormError(t('Вкажіть площу поля в гектарах (більше 0).', 'Enter field area in ha (> 0).'));
      return;
    }

    setIsSubmitting(true);
    setFormError(null);
    try {
      const result = await onCreateSharedField({
        farmId: newFarmChoice !== '__auto__' ? newFarmChoice : undefined,
        newFarmName: newFarmChoice === '__auto__' ? newFarmName.trim() || defaultFarmName : undefined,
        fieldName: trimmedName,
        areaHa: parsedArea,
        cultivationType: newCultivation,
        soilType: mapSmartSoilIdToSharedSoilType(stationContext.soilTypeId),
        irrigationType: mapSmartIrrigationMethodToSharedType(stationContext.irrigationMethod),
        latitude:
          typeof stationContext.lat === 'number' && Number.isFinite(stationContext.lat)
            ? stationContext.lat
            : undefined,
        longitude:
          typeof stationContext.lon === 'number' && Number.isFinite(stationContext.lon)
            ? stationContext.lon
            : undefined,
        region: stationContext.region,
        year: newYear,
        cropType: mapSmartCropIdToSharedCropType(newCropId),
        hybridName: newHybrid.trim() || undefined,
        plantingDate: newPlantingDate.trim() || undefined,
      });
      onSelectExistingField(result.field, result.season);
      setMode('summary');
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : t('Не вдалося створити поле. Спробуйте ще раз.', 'Could not create field. Try again.')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddSeasonSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeField || !onCreateSharedSeason) return;
    if (!Number.isInteger(seasonYearInput) || seasonYearInput < 2000 || seasonYearInput > 2100) {
      setSeasonError(t('Вкажіть коректний рік сезону.', 'Enter a valid season year.'));
      return;
    }
    setIsSavingSeason(true);
    setSeasonError(null);
    try {
      const created = await onCreateSharedSeason({
        fieldId: activeField.id,
        year: seasonYearInput,
        cropType: mapSmartCropIdToSharedCropType(seasonCropId),
        hybridName: seasonHybridInput.trim() || undefined,
        plantingDate: seasonPlantingInput.trim() || undefined,
      });
      onSelectExistingField(activeField, created);
      setIsAddingSeason(false);
      setSeasonHybridInput('');
      setSeasonPlantingInput('');
    } catch (err) {
      setSeasonError(
        err instanceof Error
          ? err.message
          : t('Не вдалося додати сезон.', 'Could not add season.')
      );
    } finally {
      setIsSavingSeason(false);
    }
  };

  if (isUnavailable) {
    return (
      <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/40 px-4 py-3 text-xs text-gray-500 dark:text-gray-400">
        {t(
          'Спільна база полів Harvest Consulting тимчасово недоступна — налаштування поля збережуться локально в Розумному поливі.',
          'Harvest Consulting shared fields are temporarily unavailable — field settings will be saved locally in Smart Irrigation.'
        )}
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20 ${
        compact ? 'p-3.5 space-y-3' : 'p-4 space-y-3.5'
      }`}
    >
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Link2 className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-gray-900 dark:text-white leading-tight">
              {t('Єдина база полів Harvest Consulting', 'Harvest Consulting Shared Fields')}
            </p>
            <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400 leading-tight mt-0.5">
              {t(
                'Спільні дані поля із захистом рослин, прогнозом хвороб і живленням',
                'Shared with Crop Protection, Disease Forecaster & Fertilization'
              )}
            </p>
          </div>
        </div>

        {/* Mode actions */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setMode(mode === 'select' ? 'summary' : 'select')}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-all flex items-center gap-1.5 ${
              mode === 'select'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-white dark:bg-gray-800 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-900/30'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            {t('Вибрати існуюче поле', 'Select existing field')}
            {sharedFields.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-md bg-emerald-100/80 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 text-[10px] font-black">
                {sharedFields.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => (mode === 'create' ? setMode('summary') : openCreateForm())}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-black transition-all flex items-center gap-1.5 ${
              mode === 'create'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 hover:border-emerald-300'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            {t('Створити нове поле', 'Create new field')}
          </button>
        </div>
      </div>

      {/* Linked Field Summary Card */}
      {activeField && mode === 'summary' && (
        <div className="rounded-xl bg-white dark:bg-gray-900 border border-emerald-200 dark:border-emerald-800/70 p-3 space-y-2.5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-sm font-black text-gray-900 dark:text-white truncate">
                  {activeField.fieldName}
                </span>
                <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400">
                  • {activeField.areaHa} {t('га', 'ha')}
                </span>
                {farmById[activeField.farmId] && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    <Building2 className="w-3 h-3" />
                    {farmById[activeField.farmId].farmName}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                <span>
                  {activeField.cultivationType === 'greenhouse'
                    ? t('Теплиця', 'Greenhouse')
                    : t('Відкритий ґрунт', 'Open field')}
                </span>
                {activeField.soilType && <span>{activeField.soilType}</span>}
                {typeof activeField.latitude === 'number' && typeof activeField.longitude === 'number' && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-emerald-500" />
                    {activeField.latitude.toFixed(3)}, {activeField.longitude.toFixed(3)}
                  </span>
                )}
                {(linkedStationCounts[activeField.id] || 0) > 1 && (
                  <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-bold">
                    <Layers className="w-3 h-3" />
                    {t(
                      `Датчиків на полі: ${linkedStationCounts[activeField.id]}`,
                      `Sensors on field: ${linkedStationCounts[activeField.id]}`
                    )}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onUnlinkField}
              className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors shrink-0"
              title={t('Відв’язати поле (працювати автономно)', 'Unlink field (standalone mode)')}
            >
              <Unlink className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Season Selector & New Season trigger */}
          <div className="pt-2 border-t border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase text-gray-400 tracking-wide">
                <Calendar className="w-3 h-3" />
                {t('Сезон:', 'Season:')}
              </span>
              {activeFieldSeasons.length > 0 ? (
                <select
                  value={activeSeason?.seasonId || ''}
                  onChange={(e) => {
                    const nextSeason = activeFieldSeasons.find((s) => s.seasonId === e.target.value);
                    if (nextSeason) onSelectExistingField(activeField, nextSeason);
                  }}
                  className="text-xs font-bold bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-2.5 py-1 text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {activeFieldSeasons.map((s) => (
                    <option key={s.seasonId} value={s.seasonId}>
                      {s.year} — {s.cropType}
                      {s.hybridName ? ` (${s.hybridName})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                  {t('Сезон ще не задано', 'No season yet')}
                </span>
              )}
            </div>

            {onCreateSharedSeason && (
              <button
                type="button"
                onClick={() => {
                  const maxYear = activeFieldSeasons.reduce(
                    (max, s) => Math.max(max, s.year),
                    new Date().getFullYear() - 1
                  );
                  setSeasonYearInput(Math.max(new Date().getFullYear(), maxYear + 1));
                  setSeasonCropId(stationContext.cropId || 'tomato');
                  setSeasonHybridInput('');
                  setSeasonPlantingInput('');
                  setSeasonError(null);
                  setIsAddingSeason((prev) => !prev);
                }}
                className="text-[11px] font-black text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                {t('Новий сезон', 'New season')}
              </button>
            )}
          </div>

          {/* Inline Add New Season Form (preserves previous season history) */}
          {isAddingSeason && onCreateSharedSeason && (
            <form
              onSubmit={handleAddSeasonSubmit}
              className="mt-2 pt-2.5 border-t border-emerald-100 dark:border-emerald-900/50 space-y-2.5"
            >
              <p className="text-[11px] font-bold text-gray-600 dark:text-gray-300">
                {t(
                  'Новий сезон зберігає всю історію попередніх років на цьому полі.',
                  'A new season keeps full history of previous years for this field.'
                )}
              </p>
              {seasonError && (
                <p className="text-[11px] font-bold text-red-600 dark:text-red-400">{seasonError}</p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  value={seasonYearInput}
                  onChange={(e) => setSeasonYearInput(Number(e.target.value))}
                  placeholder={t('Рік сезону', 'Season year')}
                  className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white"
                />
                <select
                  value={seasonCropId}
                  onChange={(e) => setSeasonCropId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white"
                >
                  {CROPS_DATABASE.map((c) => (
                    <option key={c.id} value={c.id}>
                      {getLocalizedCropName(c.id, lang)}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={seasonHybridInput}
                  onChange={(e) => setSeasonHybridInput(e.target.value)}
                  placeholder={t('Гібрид / сорт (необов’язково)', 'Hybrid / variety (optional)')}
                  className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-semibold text-gray-900 dark:text-white"
                />
                <input
                  type="date"
                  value={seasonPlantingInput}
                  onChange={(e) => setSeasonPlantingInput(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-semibold text-gray-900 dark:text-white"
                />
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddingSeason(false)}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  {t('Скасувати', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSavingSeason}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {isSavingSeason && <Loader2 className="w-3 h-3 animate-spin" />}
                  {t('Додати сезон', 'Add season')}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Deduplication Suggestion for Existing Unlinked Station */}
      {!activeField && mode === 'summary' && duplicateCandidates.length > 0 && (
        <div className="rounded-xl bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-800/60 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-black text-amber-700 dark:text-amber-300">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            {t(
              'Знайдено схоже поле у вашій базі — можна прив’язати без дублювання:',
              'Similar field found in your database — link without duplicating:'
            )}
          </div>
          <div className="space-y-1.5">
            {duplicateCandidates.slice(0, 2).map(({ field, season }) => (
              <div
                key={field.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-amber-50/60 dark:bg-amber-950/20 px-2.5 py-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-black text-gray-900 dark:text-white truncate">
                    {field.fieldName} • {field.areaHa} {t('га', 'ha')}
                  </p>
                  <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400 truncate">
                    {season
                      ? `${season.year}: ${season.cropType}${season.hybridName ? ` (${season.hybridName})` : ''}`
                      : field.cultivationType === 'greenhouse'
                        ? t('Теплиця', 'Greenhouse')
                        : t('Відкритий ґрунт', 'Open field')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectExistingField(field, season)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black shrink-0 transition-colors"
                >
                  {t('Прив’язати', 'Link')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Existing Field Picker List */}
      {mode === 'select' && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-col sm:flex-row gap-2">
            {sharedFarms.length > 1 && (
              <select
                value={selectedFarmFilter}
                onChange={(e) => setSelectedFarmFilter(e.target.value)}
                className="sm:w-48 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-bold text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="all">{t('Усі господарства', 'All farms')}</option>
                {sharedFarms.map((farm) => (
                  <option key={farm.id} value={farm.id}>
                    {farm.farmName}
                  </option>
                ))}
              </select>
            )}
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('Пошук за назвою поля, культурою чи гібридом...', 'Search by field, crop or hybrid...')}
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-semibold text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {filteredFields.length === 0 ? (
            <div className="rounded-xl bg-white dark:bg-gray-900 border border-dashed border-gray-300 dark:border-gray-700 p-4 text-center space-y-2">
              <p className="text-xs font-bold text-gray-600 dark:text-gray-300">
                {sharedFields.length === 0
                  ? t(
                      'У спільній базі ще немає збережених полів.',
                      'No shared fields saved yet.'
                    )
                  : t('За вашим запитом полів не знайдено.', 'No fields match your search.')}
              </p>
              <button
                type="button"
                onClick={openCreateForm}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                {t('Створити перше спільне поле', 'Create first shared field')}
              </button>
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
              {filteredFields.map((field) => {
                const isSelected = activeLink?.sharedFieldId === field.id;
                const season = pickPreferredSeasonForField(seasonsByFieldId[field.id] || []);
                const farmName = farmById[field.farmId]?.farmName;
                const linkedCount = linkedStationCounts[field.id] || 0;
                return (
                  <button
                    key={field.id}
                    type="button"
                    onClick={() => {
                      onSelectExistingField(field, season);
                      setMode('summary');
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-all flex items-start justify-between gap-2 ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 shadow-sm'
                        : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-emerald-300 dark:hover:border-emerald-700'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-black text-gray-900 dark:text-white truncate">
                          {field.fieldName}
                        </span>
                        <span className="text-[11px] font-bold text-gray-500 dark:text-gray-400">
                          {field.areaHa} {t('га', 'ha')}
                        </span>
                        {farmName && (
                          <span className="text-[10px] font-bold text-gray-400 truncate">
                            • {farmName}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap text-[11px] font-medium text-gray-500 dark:text-gray-400">
                        {season && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-bold">
                            <Sprout className="w-3 h-3" />
                            {season.cropType}
                            {season.hybridName ? ` (${season.hybridName})` : ''} • {season.year}
                          </span>
                        )}
                        {field.soilType && <span>{field.soilType}</span>}
                        {linkedCount > 0 && (
                          <span className="text-blue-600 dark:text-blue-400 font-bold">
                            {t(`Станцій: ${linkedCount}`, `Stations: ${linkedCount}`)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        isSelected
                          ? 'bg-emerald-600 text-white'
                          : 'border border-gray-300 dark:border-gray-600'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Create New Shared Field Inline Form */}
      {mode === 'create' && (
        <form
          onSubmit={handleCreateSubmit}
          className="rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 p-3.5 space-y-3"
        >
          {formError && (
            <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 text-xs font-bold">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {/* Farm selection */}
            <div>
              <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1">
                {t('Господарство', 'Farm')}
              </label>
              <select
                value={newFarmChoice}
                onChange={(e) => setNewFarmChoice(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white"
              >
                {sharedFarms.map((farm) => (
                  <option key={farm.id} value={farm.id}>
                    {farm.farmName}
                  </option>
                ))}
                <option value="__auto__">
                  {sharedFarms.length > 0
                    ? t('+ Створити нове господарство', '+ Create new farm')
                    : t('Створити господарство за замовчуванням', 'Create default farm')}
                </option>
              </select>
            </div>

            {newFarmChoice === '__auto__' ? (
              <div>
                <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1">
                  {t('Назва господарства', 'Farm name')}
                </label>
                <input
                  type="text"
                  value={newFarmName}
                  onChange={(e) => setNewFarmName(e.target.value)}
                  placeholder={t('Наприклад: ФГ Світанок', 'e.g. Sunrise Farm')}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1">
                  {t('Тип вирощування', 'Cultivation type')}
                </label>
                <select
                  value={newCultivation}
                  onChange={(e) => setNewCultivation(e.target.value as CultivationType)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white"
                >
                  <option value="open_field">{t('Відкритий ґрунт', 'Open field')}</option>
                  <option value="greenhouse">{t('Теплиця', 'Greenhouse')}</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1">
                {t('Назва поля *', 'Field name *')}
              </label>
              <input
                type="text"
                value={newFieldName}
                onChange={(e) => setNewFieldName(e.target.value)}
                placeholder={t('Наприклад: Поле №3 — Томат', 'e.g. Field #3 — Tomato')}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1">
                {t('Площа поля (га) *', 'Field area (ha) *')}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={newAreaHa}
                onChange={(e) => setNewAreaHa(e.target.value)}
                placeholder="4.5"
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1">
                {t('Культура сезону', 'Season crop')}
              </label>
              <select
                value={newCropId}
                onChange={(e) => setNewCropId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white"
              >
                {CROPS_DATABASE.map((c) => (
                  <option key={c.id} value={c.id}>
                    {getLocalizedCropName(c.id, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1">
                {t('Гібрид / сорт', 'Hybrid / variety')}
              </label>
              <input
                type="text"
                value={newHybrid}
                onChange={(e) => setNewHybrid(e.target.value)}
                placeholder={t('Наприклад: Бобкат F1', 'e.g. Bobcat F1')}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-semibold text-gray-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1">
                {t('Рік сезону', 'Season year')}
              </label>
              <input
                type="number"
                min={2000}
                max={2100}
                value={newYear}
                onChange={(e) => setNewYear(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-bold text-gray-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase text-gray-500 dark:text-gray-400 mb-1">
                {t('Дата посіву / висадки', 'Planting / sowing date')}
              </label>
              <input
                type="date"
                value={newPlantingDate}
                onChange={(e) => setNewPlantingDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-semibold text-gray-900 dark:text-white"
              />
            </div>
          </div>

          {stationContext.soilTypeId && (
            <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
              {t('Ґрунт буде перенесено автоматично:', 'Soil type will be synced automatically:')}{' '}
              <strong className="text-gray-700 dark:text-gray-200">
                {getLocalizedSoilName(stationContext.soilTypeId, lang, false)}
              </strong>
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setMode('summary')}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              {t('Скасувати', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {t('Створити та прив’язати поле', 'Create & link field')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default SharedFieldPicker;
