import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type FieldValue,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CultivationType,
  EnterpriseConfig,
  InterpretationMode,
  IrrigationMethod,
  IrrigationSystemSettings,
  KcCurveMode,
  OrchardInterRowCover,
  OrchardPhaseId,
  OrchardPhenologyDates,
  OrchardSensorRole,
  OrchardSettings,
  SensorCalibration,
  SensorModel,
  SharedFieldLink,
  StageDeterminationMethod,
  ThresholdMode,
  VwcCoverageBasis,
  WettedFractionMode,
} from '../types';
import type { Language } from '../contexts/LanguageContext';
import {
  DEFAULT_ENTERPRISE,
  DEFAULT_SHEET_NAME,
  getStoredEnterprises,
} from './enterpriseService';
import {
  loadLocalEnterpriseFarmLinks,
  loadLocalStationSharedLinks,
  saveLocalEnterpriseFarmLink,
  saveLocalStationSharedLinks,
} from './harvestSharedFieldsService';
import { DEFAULT_PRE_IRRIGATION_LEVEL } from '../constants/irrigation';
import { extractStationId } from '../utils/moistureModel';

export type ConfigSetupMode = 'quick' | 'pro';

export interface UserProfileData {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  activeEnterpriseId?: string;
  timeRange?: '24h' | '7d' | 'all';
  language?: Language;
  configSetupMode?: ConfigSetupMode;
  locationLat?: number;
  locationLon?: number;
  locationLabel?: string;
}

export interface UserPreferencesPatch {
  activeEnterpriseId?: string;
  timeRange?: '24h' | '7d' | 'all';
  language?: Language;
  configSetupMode?: ConfigSetupMode;
  locationLat?: number;
  locationLon?: number;
  locationLabel?: string;
}

export interface EnterpriseStationsBundle {
  selectedSensors: string[];
  sensorLabels: Record<string, string>;
  preIrrigationThresholds: Record<string, number>;
  sensorCalibrations: Record<string, SensorCalibration>;
  existingDocIds: Set<string>;
  hasStoredStations: boolean;
}

// ============================================================================
// Validation Synchronicity helpers (mirroring firebase-blueprint.json & rules)
// ============================================================================
const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

const sanitizeId = (raw: string, fallbackPrefix: string): string => {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (cleaned.length >= 1 && ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}_${Date.now()}`;
};

const clampNumber = (val: unknown, min: number, max: number): number | undefined => {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  return Math.min(max, Math.max(min, val));
};

const sanitizeString = (val: unknown, maxLen: number): string | undefined => {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim().slice(0, maxLen);
  return trimmed;
};

const sanitizePatternString = (val: unknown, maxLen: number): string | undefined => {
  if (typeof val !== 'string') return undefined;
  const cleaned = val.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, maxLen);
  return cleaned;
};

export const toStationDocId = (sensorKey: string): string => {
  const extracted = extractStationId(sensorKey);
  const cleanPart = extracted.replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleanPart.length > 0 && cleanPart.length <= 64) {
    return `st_${cleanPart}`;
  }
  // Deterministic hex hash fallback for arbitrary non-ASCII sensor keys
  let hash = 2166136261;
  for (let i = 0; i < sensorKey.length; i++) {
    hash ^= sensorKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `st_h_${(hash >>> 0).toString(16)}`;
};

// ============================================================================
// User Profile Operations (/users/{userId})
// ============================================================================
export const ensureUserProfile = async (user: User): Promise<UserProfileData> => {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const safeDisplayName =
    sanitizeString(user.displayName, 120) ||
    sanitizeString(user.email?.split('@')[0], 120) ||
    'User';
  const safeEmail = (user.email || '').trim().slice(0, 254);
  const safePhoto = sanitizeString(user.photoURL, 500);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        email: safeEmail,
        displayName: safeDisplayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (safePhoto) {
        payload.photoURL = safePhoto;
      }
      await setDoc(ref, payload);
      return {
        uid: user.uid,
        email: safeEmail,
        displayName: safeDisplayName,
        photoURL: safePhoto || undefined,
      };
    }

    const existing = snap.data() as Record<string, unknown>;
    const needsMetaSync =
      existing.displayName !== safeDisplayName ||
      existing.email !== safeEmail ||
      (safePhoto && existing.photoURL !== safePhoto);

    if (needsMetaSync) {
      const patch: Record<string, unknown> = {
        displayName: safeDisplayName,
        email: safeEmail,
        updatedAt: serverTimestamp(),
      };
      if (safePhoto) {
        patch.photoURL = safePhoto;
      }
      await updateDoc(ref, patch);
    }

    return {
      uid: user.uid,
      email: safeEmail,
      displayName: safeDisplayName,
      photoURL: safePhoto || (typeof existing.photoURL === 'string' ? existing.photoURL : undefined),
      activeEnterpriseId:
        typeof existing.activeEnterpriseId === 'string' ? existing.activeEnterpriseId : undefined,
      timeRange:
        existing.timeRange === '24h' || existing.timeRange === '7d' || existing.timeRange === 'all'
          ? existing.timeRange
          : undefined,
      language: existing.language === 'ua' || existing.language === 'en' ? existing.language : undefined,
      configSetupMode:
        existing.configSetupMode === 'quick' || existing.configSetupMode === 'pro'
          ? existing.configSetupMode
          : undefined,
      locationLat: typeof existing.locationLat === 'number' ? existing.locationLat : undefined,
      locationLon: typeof existing.locationLon === 'number' ? existing.locationLon : undefined,
      locationLabel: typeof existing.locationLabel === 'string' ? existing.locationLabel : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

export const updateUserPreferences = async (
  uid: string,
  prefs: UserPreferencesPatch
): Promise<void> => {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (prefs.activeEnterpriseId !== undefined) {
    patch.activeEnterpriseId = sanitizePatternString(prefs.activeEnterpriseId, 128) ?? '';
  }
  if (prefs.timeRange && ['24h', '7d', 'all'].includes(prefs.timeRange)) {
    patch.timeRange = prefs.timeRange;
  }
  if (prefs.language && ['ua', 'en'].includes(prefs.language)) {
    patch.language = prefs.language;
  }
  if (prefs.configSetupMode && ['quick', 'pro'].includes(prefs.configSetupMode)) {
    patch.configSetupMode = prefs.configSetupMode;
  }
  if (prefs.locationLat !== undefined && prefs.locationLon !== undefined && prefs.locationLabel) {
    const lat = clampNumber(prefs.locationLat, -90, 90);
    const lon = clampNumber(prefs.locationLon, -180, 180);
    const label = sanitizeString(prefs.locationLabel, 80);
    if (lat !== undefined && lon !== undefined && label && label.length >= 1) {
      patch.locationLat = lat;
      patch.locationLon = lon;
      patch.locationLabel = label;
    }
  }

  if (Object.keys(patch).length <= 1) return;

  try {
    await updateDoc(ref, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
};

// ============================================================================
// Enterprise Operations (/users/{userId}/enterprises/{enterpriseId})
// ============================================================================
export const subscribeUserEnterprises = (
  uid: string,
  onUpdate: (enterprises: EnterpriseConfig[]) => void,
  onError?: (err: Error) => void
): Unsubscribe => {
  const path = `users/${uid}/enterprises`;
  const q = query(collection(db, 'users', uid, 'enterprises'), where('ownerId', '==', uid), limit(50));

  return onSnapshot(
    q,
    (snapshot) => {
      const localFarmLinks = loadLocalEnterpriseFarmLinks(uid);
      const list: Array<EnterpriseConfig & { _createdMs: number }> = snapshot.docs.map((d) => {
        const data = d.data();
        const createdMs =
          data.createdAt && typeof data.createdAt.toMillis === 'function'
            ? data.createdAt.toMillis()
            : 0;
        const resolvedId = typeof data.id === 'string' ? data.id : d.id;
        const sharedFarmId =
          typeof data.sharedFarmId === 'string' && data.sharedFarmId.trim()
            ? data.sharedFarmId.trim()
            : localFarmLinks[resolvedId];
        return {
          id: resolvedId,
          name: typeof data.name === 'string' ? data.name : 'Farm',
          sheetId: typeof data.sheetId === 'string' ? data.sheetId : '',
          sheetName: typeof data.sheetName === 'string' ? data.sheetName : DEFAULT_SHEET_NAME,
          isDefault: Boolean(data.isDefault),
          ...(sharedFarmId ? { sharedFarmId } : {}),
          _createdMs: createdMs,
        };
      });

      list.sort((a, b) => a._createdMs - b._createdMs);
      onUpdate(
        list.map(({ _createdMs: _unused, ...rest }) => {
          void _unused;
          return rest;
        })
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
};

export const saveUserEnterprise = async (
  uid: string,
  enterprise: EnterpriseConfig
): Promise<EnterpriseConfig> => {
  const safeId = sanitizeId(enterprise.id, 'ent');
  const safeName = (sanitizeString(enterprise.name, 100) || 'Farm').slice(0, 100);
  const safeSheetId = sanitizePatternString(enterprise.sheetId, 128) || '';
  const safeSheetName = (sanitizeString(enterprise.sheetName, 100) || DEFAULT_SHEET_NAME).slice(
    0,
    100
  );

  if (safeSheetId.length < 15) {
    throw new Error('Invalid Google Sheet ID');
  }

  const safeSharedFarmId = enterprise.sharedFarmId
    ? sanitizePatternString(enterprise.sharedFarmId, 128) || undefined
    : undefined;

  saveLocalEnterpriseFarmLink(uid, safeId, safeSharedFarmId);

  const path = `users/${uid}/enterprises/${safeId}`;
  const ref = doc(db, 'users', uid, 'enterprises', safeId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const basePayload: Record<string, unknown> = {
        id: safeId,
        ownerId: uid,
        name: safeName,
        sheetId: safeSheetId,
        sheetName: safeSheetName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (enterprise.isDefault !== undefined) {
        basePayload.isDefault = Boolean(enterprise.isDefault);
      }
      const payloadWithFarm = safeSharedFarmId
        ? { ...basePayload, sharedFarmId: safeSharedFarmId }
        : basePayload;
      try {
        await setDoc(ref, payloadWithFarm);
      } catch (writeErr) {
        if (safeSharedFarmId && getFirebaseErrorCode(writeErr) === 'permission-denied') {
          await setDoc(ref, basePayload);
        } else {
          throw writeErr;
        }
      }
    } else {
      const basePatch: Record<string, unknown> = {
        name: safeName,
        sheetId: safeSheetId,
        sheetName: safeSheetName,
        updatedAt: serverTimestamp(),
      };
      if (enterprise.isDefault !== undefined) {
        basePatch.isDefault = Boolean(enterprise.isDefault);
      }
      const existingData = snap.data() as Record<string, unknown>;
      const patchWithFarm: Record<string, unknown> = { ...basePatch };
      if (safeSharedFarmId) {
        patchWithFarm.sharedFarmId = safeSharedFarmId;
      } else if ('sharedFarmId' in existingData) {
        patchWithFarm.sharedFarmId = deleteField();
      }
      try {
        await updateDoc(ref, patchWithFarm);
      } catch (writeErr) {
        if ('sharedFarmId' in patchWithFarm && getFirebaseErrorCode(writeErr) === 'permission-denied') {
          await updateDoc(ref, basePatch);
        } else {
          throw writeErr;
        }
      }
    }

    return {
      id: safeId,
      name: safeName,
      sheetId: safeSheetId,
      sheetName: safeSheetName,
      isDefault: enterprise.isDefault,
      ...(safeSharedFarmId ? { sharedFarmId: safeSharedFarmId } : {}),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

export const deleteUserEnterprise = async (uid: string, enterpriseId: string): Promise<void> => {
  const safeId = sanitizeId(enterpriseId, 'ent');
  const stationsPath = `users/${uid}/enterprises/${safeId}/stations`;
  const irrigationPath = `users/${uid}/enterprises/${safeId}/irrigationConfigs`;
  const enterprisePath = `users/${uid}/enterprises/${safeId}`;
  const DELETE_CONCURRENCY = 8;

  // 1a. Delete child irrigation & orchard configs first while parent enterprise exists (Master Gate requirement)
  try {
    const irrQuery = query(
      collection(db, 'users', uid, 'enterprises', safeId, 'irrigationConfigs'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const irrSnaps = await getDocs(irrQuery);
    if (!irrSnaps.empty) {
      for (let i = 0; i < irrSnaps.docs.length; i += DELETE_CONCURRENCY) {
        const chunk = irrSnaps.docs.slice(i, i + DELETE_CONCURRENCY);
        await Promise.all(chunk.map((irrDoc) => deleteDoc(irrDoc.ref)));
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, irrigationPath);
  }

  try {
    const orchardQuery = query(
      collection(db, 'users', uid, 'enterprises', safeId, 'orchardConfigs'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const orchardSnaps = await getDocs(orchardQuery);
    if (!orchardSnaps.empty) {
      for (let i = 0; i < orchardSnaps.docs.length; i += DELETE_CONCURRENCY) {
        const chunk = orchardSnaps.docs.slice(i, i + DELETE_CONCURRENCY);
        await Promise.all(chunk.map((oDoc) => deleteDoc(oDoc.ref)));
      }
    }
  } catch (error) {
    if (getFirebaseErrorCode(error) !== 'permission-denied') {
      handleFirestoreError(error, OperationType.DELETE, `users/${uid}/enterprises/${safeId}/orchardConfigs`);
    }
  }

  try {
    const fao2025Query = query(
      collection(db, 'users', uid, 'enterprises', safeId, 'fao2025Configs'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const fao2025Snaps = await getDocs(fao2025Query);
    if (!fao2025Snaps.empty) {
      for (let i = 0; i < fao2025Snaps.docs.length; i += DELETE_CONCURRENCY) {
        const chunk = fao2025Snaps.docs.slice(i, i + DELETE_CONCURRENCY);
        await Promise.all(chunk.map((fDoc) => deleteDoc(fDoc.ref)));
      }
    }
  } catch (error) {
    if (getFirebaseErrorCode(error) !== 'permission-denied') {
      handleFirestoreError(error, OperationType.DELETE, `users/${uid}/enterprises/${safeId}/fao2025Configs`);
    }
  }

  // 1b. Delete child stations while parent enterprise exists (Master Gate requirement)
  try {
    const stationsQuery = query(
      collection(db, 'users', uid, 'enterprises', safeId, 'stations'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const stationSnaps = await getDocs(stationsQuery);
    if (!stationSnaps.empty) {
      for (let i = 0; i < stationSnaps.docs.length; i += DELETE_CONCURRENCY) {
        const chunk = stationSnaps.docs.slice(i, i + DELETE_CONCURRENCY);
        await Promise.all(chunk.map((stationDoc) => deleteDoc(stationDoc.ref)));
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, stationsPath);
  }

  // 2. Delete the parent enterprise document
  try {
    await deleteDoc(doc(db, 'users', uid, 'enterprises', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, enterprisePath);
  }
};

// ============================================================================
// Station Configuration Operations (/users/{userId}/enterprises/{enterpriseId}/stations/{stationDocId})
// ============================================================================
const irrigationDocToSettings = (
  data: Record<string, unknown> | undefined
): IrrigationSystemSettings | undefined => {
  if (!data) return undefined;

  const settings: IrrigationSystemSettings = {
    ...(typeof data.sectorId === 'string' && data.sectorId ? { sectorId: data.sectorId } : {}),
    ...(data.method === 'drip' || data.method === 'sprinkler' || data.method === 'surface'
      ? { method: data.method as IrrigationMethod }
      : {}),
    ...(typeof data.areaHa === 'number' ? { areaHa: data.areaHa } : {}),
    ...(typeof data.targetVwcPct === 'number' ? { targetVwcPct: data.targetVwcPct } : {}),
    ...(typeof data.efficiency === 'number' ? { efficiency: data.efficiency } : {}),
    ...(data.vwcCoverageBasis === 'local_wetted_zone' ||
    data.vwcCoverageBasis === 'field_average'
      ? { vwcCoverageBasis: data.vwcCoverageBasis as VwcCoverageBasis }
      : {}),
    ...(data.wettedFractionMode === 'manual' || data.wettedFractionMode === 'geometry'
      ? { wettedFractionMode: data.wettedFractionMode as WettedFractionMode }
      : {}),
    ...(typeof data.wettedFraction === 'number' ? { wettedFraction: data.wettedFraction } : {}),
    ...(typeof data.wettedStripWidthM === 'number'
      ? { wettedStripWidthM: data.wettedStripWidthM }
      : {}),
    ...(typeof data.lineSpacingM === 'number' ? { lineSpacingM: data.lineSpacingM } : {}),
    ...(typeof data.flowM3H === 'number' ? { flowM3H: data.flowM3H } : {}),
    ...(typeof data.emitterFlowLh === 'number' ? { emitterFlowLh: data.emitterFlowLh } : {}),
    ...(typeof data.emitterSpacingM === 'number' ? { emitterSpacingM: data.emitterSpacingM } : {}),
    ...(typeof data.maxSingleDoseMm === 'number' ? { maxSingleDoseMm: data.maxSingleDoseMm } : {}),
    ...(typeof data.manualNormM3Ha === 'number' ? { manualNormM3Ha: data.manualNormM3Ha } : {}),
    ...(typeof data.localEtShareAlpha === 'number'
      ? { localEtShareAlpha: data.localEtShareAlpha }
      : {}),
    ...(typeof data.localEtShareCalibrated === 'boolean'
      ? { localEtShareCalibrated: data.localEtShareCalibrated }
      : {}),
  };

  return Object.keys(settings).length > 0 ? settings : undefined;
};

const irrigationDocToSharedLink = (
  data: Record<string, unknown> | undefined
): SharedFieldLink | undefined => {
  if (!data) return undefined;
  const sharedFarmId =
    typeof data.sharedFarmId === 'string' && data.sharedFarmId.trim() ? data.sharedFarmId.trim() : '';
  const sharedFieldId =
    typeof data.sharedFieldId === 'string' && data.sharedFieldId.trim()
      ? data.sharedFieldId.trim()
      : '';
  if (!sharedFarmId || !sharedFieldId) return undefined;
  return {
    sharedFarmId,
    sharedFieldId,
    ...(typeof data.sharedSeasonId === 'string' && data.sharedSeasonId.trim()
      ? { sharedSeasonId: data.sharedSeasonId.trim() }
      : {}),
    ...(typeof data.sharedSeasonYear === 'number' && Number.isInteger(data.sharedSeasonYear)
      ? { sharedSeasonYear: data.sharedSeasonYear }
      : {}),
    ...(typeof data.hybridName === 'string' && data.hybridName.trim()
      ? { hybridName: data.hybridName.trim() }
      : {}),
  };
};

const legacyStationIrrigationToSettings = (
  data: Record<string, unknown>
): IrrigationSystemSettings | undefined => {
  const settings: IrrigationSystemSettings = {
    ...(typeof data.irrigationSectorId === 'string' && data.irrigationSectorId
      ? { sectorId: data.irrigationSectorId }
      : {}),
    ...(data.irrigationMethod === 'drip' ||
    data.irrigationMethod === 'sprinkler' ||
    data.irrigationMethod === 'surface'
      ? { method: data.irrigationMethod as IrrigationMethod }
      : {}),
    ...(typeof data.irrigationAreaHa === 'number' ? { areaHa: data.irrigationAreaHa } : {}),
    ...(typeof data.irrigationTargetVwcPct === 'number'
      ? { targetVwcPct: data.irrigationTargetVwcPct }
      : {}),
    ...(typeof data.irrigationEfficiency === 'number'
      ? { efficiency: data.irrigationEfficiency }
      : {}),
    ...(data.irrigationVwcBasis === 'local_wetted_zone' ||
    data.irrigationVwcBasis === 'field_average'
      ? { vwcCoverageBasis: data.irrigationVwcBasis as VwcCoverageBasis }
      : {}),
    ...(data.irrigationWettedMode === 'manual' || data.irrigationWettedMode === 'geometry'
      ? { wettedFractionMode: data.irrigationWettedMode as WettedFractionMode }
      : {}),
    ...(typeof data.irrigationWettedFraction === 'number'
      ? { wettedFraction: data.irrigationWettedFraction }
      : {}),
    ...(typeof data.irrigationStripWidthM === 'number'
      ? { wettedStripWidthM: data.irrigationStripWidthM }
      : {}),
    ...(typeof data.irrigationLineSpacingM === 'number'
      ? { lineSpacingM: data.irrigationLineSpacingM }
      : {}),
    ...(typeof data.irrigationFlowM3H === 'number' ? { flowM3H: data.irrigationFlowM3H } : {}),
    ...(typeof data.irrigationEmitterFlowLh === 'number'
      ? { emitterFlowLh: data.irrigationEmitterFlowLh }
      : {}),
    ...(typeof data.irrigationEmitterSpacingM === 'number'
      ? { emitterSpacingM: data.irrigationEmitterSpacingM }
      : {}),
    ...(typeof data.irrigationMaxSingleDoseMm === 'number'
      ? { maxSingleDoseMm: data.irrigationMaxSingleDoseMm }
      : {}),
    ...(typeof data.irrigationManualNormM3Ha === 'number'
      ? { manualNormM3Ha: data.irrigationManualNormM3Ha }
      : {}),
  };

  return Object.keys(settings).length > 0 ? settings : undefined;
};

const ORCHARD_DATE_KEYS = [
  'budbreakDate',
  'bloomDate',
  'fruitSetDate',
  'pitHardeningDate',
  'harvestDate',
  'postHarvestEndDate',
  'leafFallDate',
  'dormancyStartDate',
  'flowerBudStartDate',
  'flowerBudEndDate',
] as const;

const ORCHARD_CONFIG_OPTIONAL_KEYS = [
  'orchardName',
  'sectorName',
  'cultivar',
  'rootstock',
  'plantingYear',
  'isYoungOrchard',
  'youngOrchardKcConfirmed',
  'rowSpacingM',
  'treeSpacingM',
  'actualTreeCount',
  'treeHeightM',
  'canopyCoverPct',
  'interRowCover',
  'sensorDepthCm',
  'sensorRole',
  'layerThicknessCm',
  'manualPhaseId',
  'flowerBudDifferentiationActive',
  'customPhaseThresholdAwPct',
  'targetAwPct',
  'wettedFractionConfirmed',
  'emittersPerTree',
  'emitterFlowLh',
  'dripLinesPerRow',
  'dripLineFlowLhm',
  ...ORCHARD_DATE_KEYS,
] as const;

const orchardDocToSettings = (
  data: Record<string, unknown> | undefined
): OrchardSettings | undefined => {
  if (!data) return undefined;

  const dates: OrchardPhenologyDates = {};
  for (const key of ORCHARD_DATE_KEYS) {
    const val = data[key];
    if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      dates[key] = val;
    }
  }

  const settings: OrchardSettings = {
    ...(typeof data.orchardName === 'string' && data.orchardName ? { orchardName: data.orchardName } : {}),
    ...(typeof data.sectorName === 'string' && data.sectorName ? { sectorName: data.sectorName } : {}),
    ...(typeof data.cultivar === 'string' && data.cultivar ? { cultivar: data.cultivar } : {}),
    ...(typeof data.rootstock === 'string' && data.rootstock ? { rootstock: data.rootstock } : {}),
    ...(typeof data.plantingYear === 'number' ? { plantingYear: data.plantingYear } : {}),
    ...(typeof data.isYoungOrchard === 'boolean' ? { isYoungOrchard: data.isYoungOrchard } : {}),
    ...(typeof data.youngOrchardKcConfirmed === 'boolean'
      ? { youngOrchardKcConfirmed: data.youngOrchardKcConfirmed }
      : {}),
    ...(typeof data.rowSpacingM === 'number' ? { rowSpacingM: data.rowSpacingM } : {}),
    ...(typeof data.treeSpacingM === 'number' ? { treeSpacingM: data.treeSpacingM } : {}),
    ...(typeof data.actualTreeCount === 'number' ? { actualTreeCount: data.actualTreeCount } : {}),
    ...(typeof data.treeHeightM === 'number' ? { treeHeightM: data.treeHeightM } : {}),
    ...(typeof data.canopyCoverPct === 'number' ? { canopyCoverPct: data.canopyCoverPct } : {}),
    ...(data.interRowCover === 'bare_soil' || data.interRowCover === 'active_ground_cover'
      ? { interRowCover: data.interRowCover as OrchardInterRowCover }
      : {}),
    ...(typeof data.sensorDepthCm === 'number' ? { sensorDepthCm: data.sensorDepthCm } : {}),
    ...(data.sensorRole === 'primary_timing' || data.sensorRole === 'deep_percolation'
      ? { sensorRole: data.sensorRole as OrchardSensorRole }
      : {}),
    ...(typeof data.layerThicknessCm === 'number' ? { layerThicknessCm: data.layerThicknessCm } : {}),
    ...(typeof data.manualPhaseId === 'string' && data.manualPhaseId
      ? { manualPhaseId: data.manualPhaseId as OrchardPhaseId }
      : {}),
    ...(typeof data.flowerBudDifferentiationActive === 'boolean'
      ? { flowerBudDifferentiationActive: data.flowerBudDifferentiationActive }
      : {}),
    ...(typeof data.customPhaseThresholdAwPct === 'number'
      ? { customPhaseThresholdAwPct: data.customPhaseThresholdAwPct }
      : {}),
    ...(typeof data.targetAwPct === 'number' ? { targetAwPct: data.targetAwPct } : {}),
    ...(typeof data.wettedFractionConfirmed === 'boolean'
      ? { wettedFractionConfirmed: data.wettedFractionConfirmed }
      : {}),
    ...(typeof data.emittersPerTree === 'number' ? { emittersPerTree: data.emittersPerTree } : {}),
    ...(typeof data.emitterFlowLh === 'number' ? { emitterFlowLh: data.emitterFlowLh } : {}),
    ...(typeof data.dripLinesPerRow === 'number' ? { dripLinesPerRow: data.dripLinesPerRow } : {}),
    ...(typeof data.dripLineFlowLhm === 'number' ? { dripLineFlowLhm: data.dripLineFlowLhm } : {}),
    ...(Object.keys(dates).length > 0 ? { phenologyDates: dates } : {}),
  };

  return Object.keys(settings).length > 0 ? settings : undefined;
};

const extractSanitizedOrchardValues = (
  orchard: OrchardSettings | undefined
): Record<string, unknown> => {
  const values: Record<string, unknown> = {};
  if (!orchard) return values;

  const orchardName = sanitizeString(orchard.orchardName, 100);
  if (orchardName) values.orchardName = orchardName;
  const sectorName = sanitizeString(orchard.sectorName, 80);
  if (sectorName) values.sectorName = sectorName;
  const cultivar = sanitizeString(orchard.cultivar, 80);
  if (cultivar) values.cultivar = cultivar;
  const rootstock = sanitizeString(orchard.rootstock, 80);
  if (rootstock) values.rootstock = rootstock;
  const plantingYear = clampNumber(orchard.plantingYear, 1950, 2100);
  if (plantingYear !== undefined) values.plantingYear = Math.round(plantingYear);
  if (typeof orchard.isYoungOrchard === 'boolean') values.isYoungOrchard = orchard.isYoungOrchard;
  if (typeof orchard.youngOrchardKcConfirmed === 'boolean') {
    values.youngOrchardKcConfirmed = orchard.youngOrchardKcConfirmed;
  }
  const rowSpacingM = clampNumber(orchard.rowSpacingM, 0.5, 20);
  if (rowSpacingM !== undefined) values.rowSpacingM = rowSpacingM;
  const treeSpacingM = clampNumber(orchard.treeSpacingM, 0.3, 20);
  if (treeSpacingM !== undefined) values.treeSpacingM = treeSpacingM;
  const actualTreeCount = clampNumber(orchard.actualTreeCount, 1, 1000000);
  if (actualTreeCount !== undefined) values.actualTreeCount = Math.round(actualTreeCount);
  const treeHeightM = clampNumber(orchard.treeHeightM, 0.5, 15);
  if (treeHeightM !== undefined) values.treeHeightM = treeHeightM;
  const canopyCoverPct = clampNumber(orchard.canopyCoverPct, 1, 100);
  if (canopyCoverPct !== undefined) values.canopyCoverPct = canopyCoverPct;
  if (orchard.interRowCover === 'bare_soil' || orchard.interRowCover === 'active_ground_cover') {
    values.interRowCover = orchard.interRowCover;
  }
  const sensorDepthCm = clampNumber(orchard.sensorDepthCm, 1, 300);
  if (sensorDepthCm !== undefined) values.sensorDepthCm = sensorDepthCm;
  if (orchard.sensorRole === 'primary_timing' || orchard.sensorRole === 'deep_percolation') {
    values.sensorRole = orchard.sensorRole;
  }
  const layerThicknessCm = clampNumber(orchard.layerThicknessCm, 1, 300);
  if (layerThicknessCm !== undefined) values.layerThicknessCm = layerThicknessCm;
  const manualPhaseId = sanitizePatternString(orchard.manualPhaseId, 64);
  if (manualPhaseId) values.manualPhaseId = manualPhaseId;
  if (typeof orchard.flowerBudDifferentiationActive === 'boolean') {
    values.flowerBudDifferentiationActive = orchard.flowerBudDifferentiationActive;
  }
  const customPhaseAw = clampNumber(orchard.customPhaseThresholdAwPct, 10, 95);
  if (customPhaseAw !== undefined) values.customPhaseThresholdAwPct = customPhaseAw;
  const targetAwPct = clampNumber(orchard.targetAwPct, 50, 100);
  if (targetAwPct !== undefined) values.targetAwPct = targetAwPct;
  if (typeof orchard.wettedFractionConfirmed === 'boolean') {
    values.wettedFractionConfirmed = orchard.wettedFractionConfirmed;
  }
  const emittersPerTree = clampNumber(orchard.emittersPerTree, 0.1, 50);
  if (emittersPerTree !== undefined) values.emittersPerTree = emittersPerTree;
  const emitterFlowLh = clampNumber(orchard.emitterFlowLh, 0.05, 500);
  if (emitterFlowLh !== undefined) values.emitterFlowLh = emitterFlowLh;
  const dripLinesPerRow = clampNumber(orchard.dripLinesPerRow, 1, 10);
  if (dripLinesPerRow !== undefined) values.dripLinesPerRow = Math.round(dripLinesPerRow);
  const dripLineFlowLhm = clampNumber(orchard.dripLineFlowLhm, 0.05, 200);
  if (dripLineFlowLhm !== undefined) values.dripLineFlowLhm = dripLineFlowLhm;

  if (orchard.phenologyDates) {
    for (const key of ORCHARD_DATE_KEYS) {
      const raw = orchard.phenologyDates[key];
      if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
        values[key] = raw.trim();
      }
    }
  }

  return values;
};

const buildOrchardConfigPayload = (
  uid: string,
  enterpriseId: string,
  stationDocId: string,
  sensorKey: string,
  optionalValues: Record<string, unknown>,
  existingData: Record<string, unknown> | null
): Record<string, unknown | FieldValue> => {
  const isUpdate = existingData !== null;
  const safeSensorKey = (sanitizeString(sensorKey, 100) || 'Sensor').slice(0, 100);

  const base: Record<string, unknown | FieldValue> = {
    sensorKey: safeSensorKey,
    updatedAt: serverTimestamp(),
  };

  if (!isUpdate) {
    base.ownerId = uid;
    base.enterpriseId = enterpriseId;
    base.stationDocId = stationDocId;
    base.createdAt = serverTimestamp();
  }

  if (isUpdate && existingData) {
    ORCHARD_CONFIG_OPTIONAL_KEYS.forEach((key) => {
      if (key in optionalValues) {
        base[key] = optionalValues[key];
      } else if (key in existingData) {
        base[key] = deleteField();
      }
    });
  } else {
    Object.entries(optionalValues).forEach(([key, val]) => {
      base[key] = val;
    });
  }

  return base;
};

const isOrchardConfigUnchanged = (
  payload: Record<string, unknown | FieldValue>,
  existingData: Record<string, unknown>
): boolean => {
  if (existingData.sensorKey !== payload.sensorKey) return false;
  for (const key of ORCHARD_CONFIG_OPTIONAL_KEYS) {
    const hasInPayload = key in payload;
    const hasInExisting = key in existingData;
    if (!hasInPayload && !hasInExisting) continue;
    if (!hasInPayload || !hasInExisting) return false;
    const nextVal = payload[key];
    if (typeof nextVal === 'object' && nextVal !== null) return false;
    if (existingData[key] !== nextVal) return false;
  }
  return true;
};

const FAO2025_CONFIG_OPTIONAL_KEYS = [
  'experimentalFao2025Enabled',
  'stageDeterminationMethod',
  'gddStartDate',
  'fao2025ProfileId',
  'kcCurveMode',
  'manualStageConfirmed',
  'manualStageConfirmedDate',
  'manualGreenhouseAirTempC',
] as const;

const fao2025DocToAgroPatch = (
  data: Record<string, unknown> | undefined
): Partial<NonNullable<SensorCalibration['agronomicSettings']>> => {
  if (!data) return {};
  return {
    ...(typeof data.experimentalFao2025Enabled === 'boolean'
      ? { experimentalFao2025Enabled: data.experimentalFao2025Enabled }
      : {}),
    ...(data.stageDeterminationMethod === 'calendar' ||
    data.stageDeterminationMethod === 'hybrid_gdd' ||
    data.stageDeterminationMethod === 'manual'
      ? { stageDeterminationMethod: data.stageDeterminationMethod as StageDeterminationMethod }
      : {}),
    ...(typeof data.gddStartDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.gddStartDate)
      ? { gddStartDate: data.gddStartDate }
      : {}),
    ...(typeof data.fao2025ProfileId === 'string' && data.fao2025ProfileId
      ? { fao2025ProfileId: data.fao2025ProfileId }
      : {}),
    ...(data.kcCurveMode === 'stepped_phase' || data.kcCurveMode === 'smooth_fao2025'
      ? { kcCurveMode: data.kcCurveMode as KcCurveMode }
      : {}),
    ...(typeof data.manualStageConfirmed === 'boolean'
      ? { manualStageConfirmed: data.manualStageConfirmed }
      : {}),
    ...(typeof data.manualStageConfirmedDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(data.manualStageConfirmedDate)
      ? { manualStageConfirmedDate: data.manualStageConfirmedDate }
      : {}),
    ...(typeof data.manualGreenhouseAirTempC === 'number'
      ? { manualGreenhouseAirTempC: data.manualGreenhouseAirTempC }
      : {}),
  };
};

const extractSanitizedFao2025Values = (
  agro: SensorCalibration['agronomicSettings'] | undefined
): Record<string, unknown> => {
  const values: Record<string, unknown> = {};
  if (!agro) return values;

  if (typeof agro.experimentalFao2025Enabled === 'boolean') {
    values.experimentalFao2025Enabled = agro.experimentalFao2025Enabled;
  }
  if (
    agro.stageDeterminationMethod === 'calendar' ||
    agro.stageDeterminationMethod === 'hybrid_gdd' ||
    agro.stageDeterminationMethod === 'manual'
  ) {
    values.stageDeterminationMethod = agro.stageDeterminationMethod;
  }
  if (typeof agro.gddStartDate === 'string') {
    const trimmedGdd = agro.gddStartDate.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmedGdd)) {
      values.gddStartDate = trimmedGdd;
    }
  }
  const fao2025ProfileId = sanitizePatternString(agro.fao2025ProfileId, 64);
  if (fao2025ProfileId) {
    values.fao2025ProfileId = fao2025ProfileId;
  }
  if (agro.kcCurveMode === 'stepped_phase' || agro.kcCurveMode === 'smooth_fao2025') {
    values.kcCurveMode = agro.kcCurveMode;
  }
  if (typeof agro.manualStageConfirmed === 'boolean') {
    values.manualStageConfirmed = agro.manualStageConfirmed;
  }
  if (typeof agro.manualStageConfirmedDate === 'string') {
    const trimmedConf = agro.manualStageConfirmedDate.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmedConf)) {
      values.manualStageConfirmedDate = trimmedConf;
    }
  }
  const manualGreenhouseAirTempC = clampNumber(agro.manualGreenhouseAirTempC, -10, 60);
  if (manualGreenhouseAirTempC !== undefined) {
    values.manualGreenhouseAirTempC = manualGreenhouseAirTempC;
  }

  return values;
};

const buildFao2025ConfigPayload = (
  uid: string,
  enterpriseId: string,
  stationDocId: string,
  sensorKey: string,
  optionalValues: Record<string, unknown>,
  existingData: Record<string, unknown> | null
): Record<string, unknown | FieldValue> => {
  const isUpdate = existingData !== null;
  const safeSensorKey = (sanitizeString(sensorKey, 100) || 'Sensor').slice(0, 100);

  const base: Record<string, unknown | FieldValue> = {
    sensorKey: safeSensorKey,
    updatedAt: serverTimestamp(),
  };

  if (!isUpdate) {
    base.ownerId = uid;
    base.enterpriseId = enterpriseId;
    base.stationDocId = stationDocId;
    base.createdAt = serverTimestamp();
  }

  if (isUpdate && existingData) {
    FAO2025_CONFIG_OPTIONAL_KEYS.forEach((key) => {
      if (key in optionalValues) {
        base[key] = optionalValues[key];
      } else if (key in existingData) {
        base[key] = deleteField();
      }
    });
  } else {
    Object.entries(optionalValues).forEach(([key, val]) => {
      base[key] = val;
    });
  }

  return base;
};

const isFao2025ConfigUnchanged = (
  payload: Record<string, unknown | FieldValue>,
  existingData: Record<string, unknown>
): boolean => {
  if (existingData.sensorKey !== payload.sensorKey) return false;
  for (const key of FAO2025_CONFIG_OPTIONAL_KEYS) {
    const hasInPayload = key in payload;
    const hasInExisting = key in existingData;
    if (!hasInPayload && !hasInExisting) continue;
    if (!hasInPayload || !hasInExisting) return false;
    const nextVal = payload[key];
    if (typeof nextVal === 'object' && nextVal !== null) return false;
    if (existingData[key] !== nextVal) return false;
  }
  return true;
};

const stationDocToCalibration = (
  data: Record<string, unknown>,
  irrigationDocData?: Record<string, unknown>,
  orchardDocData?: Record<string, unknown>,
  fao2025DocData?: Record<string, unknown>
): SensorCalibration => {
  const cal: SensorCalibration = {
    stationId: typeof data.stationId === 'string' ? data.stationId : undefined,
    model: data.model === 'V1.2' || data.model === 'SEN0308' ? (data.model as SensorModel) : 'SEN0308',
    mode:
      data.mode === 'agronomic' || data.mode === 'relative'
        ? (data.mode as InterpretationMode)
        : 'relative',
  };

  if (typeof data.useCustomRange === 'boolean') cal.useCustomRange = data.useCustomRange;
  if (typeof data.airAdc === 'number') cal.airAdc = data.airAdc;
  if (typeof data.dryAdc === 'number') cal.dryAdc = data.dryAdc;
  if (typeof data.wetAdc === 'number') cal.wetAdc = data.wetAdc;

  if (typeof data.soilTypeId === 'string' && data.soilTypeId) {
    cal.soilTypeId = data.soilTypeId;
  }
  if (
    typeof data.customSoilPwp === 'number' &&
    typeof data.customSoilFc === 'number' &&
    typeof data.customSoilSat === 'number'
  ) {
    cal.customSoilThresholds = {
      pwp: data.customSoilPwp,
      fc: data.customSoilFc,
      sat: data.customSoilSat,
    };
  }

  const hasPoints =
    typeof data.useExperimentalCurve === 'boolean' ||
    typeof data.rawSat === 'number' ||
    typeof data.rawFc === 'number' ||
    typeof data.rawPwp === 'number' ||
    typeof data.rawAir === 'number' ||
    typeof data.calibrationVerified === 'boolean';

  if (hasPoints) {
    cal.agronomicPoints = {
      ...(typeof data.useExperimentalCurve === 'boolean'
        ? { useExperimentalCurve: data.useExperimentalCurve }
        : {}),
      ...(typeof data.rawSat === 'number' ? { rawSat: data.rawSat } : {}),
      ...(typeof data.rawFc === 'number' ? { rawFc: data.rawFc } : {}),
      ...(typeof data.rawPwp === 'number' ? { rawPwp: data.rawPwp } : {}),
      ...(typeof data.rawAir === 'number' ? { rawAir: data.rawAir } : {}),
      ...(typeof data.calibrationVerified === 'boolean'
        ? { verified: data.calibrationVerified }
        : {}),
    };
  }

  // Merge FAO-2025 fields from dedicated subcollection (with read-only fallback to legacy station doc fields)
  const fao2025Patch = {
    ...fao2025DocToAgroPatch(data),
    ...fao2025DocToAgroPatch(fao2025DocData),
  };

  const hasAgroSettings =
    typeof data.cropId === 'string' ||
    typeof data.stageId === 'string' ||
    typeof data.cultivationType === 'string' ||
    typeof data.isNurseryMode === 'boolean' ||
    typeof data.plantingDate === 'string' ||
    typeof data.vegetationDays === 'number' ||
    typeof data.autoStage === 'boolean' ||
    typeof data.rootDepthCm === 'number' ||
    typeof data.customP === 'number' ||
    typeof data.customKc === 'number' ||
    typeof data.customSoilFactor === 'number' ||
    typeof data.greenhouseFactor === 'number' ||
    typeof data.autoThreshold === 'boolean' ||
    typeof data.thresholdMode === 'string' ||
    Object.keys(fao2025Patch).length > 0 ||
    (typeof data.fieldLat === 'number' && typeof data.fieldLon === 'number');

  if (hasAgroSettings) {
    cal.agronomicSettings = {
      ...(typeof data.cropId === 'string' && data.cropId ? { cropId: data.cropId } : {}),
      ...(typeof data.stageId === 'string' && data.stageId ? { stageId: data.stageId } : {}),
      ...(data.cultivationType === 'open_field' ||
      data.cultivationType === 'greenhouse' ||
      data.cultivationType === 'orchard'
        ? { cultivationType: data.cultivationType as CultivationType }
        : {}),
      ...(typeof data.isNurseryMode === 'boolean' ? { isNurseryMode: data.isNurseryMode } : {}),
      ...(typeof data.plantingDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.plantingDate)
        ? { plantingDate: data.plantingDate }
        : {}),
      ...(typeof data.vegetationDays === 'number' ? { vegetationDays: data.vegetationDays } : {}),
      ...(typeof data.autoStage === 'boolean' ? { autoStage: data.autoStage } : {}),
      ...(typeof data.rootDepthCm === 'number' ? { rootDepthCm: data.rootDepthCm } : {}),
      ...(typeof data.customP === 'number' ? { customP: data.customP } : {}),
      ...(typeof data.customKc === 'number' ? { customKc: data.customKc } : {}),
      ...(typeof data.customSoilFactor === 'number'
        ? { customSoilFactor: data.customSoilFactor }
        : {}),
      ...(typeof data.greenhouseFactor === 'number'
        ? { greenhouseFactor: data.greenhouseFactor }
        : {}),
      ...(typeof data.autoThreshold === 'boolean' ? { autoThreshold: data.autoThreshold } : {}),
      ...(data.thresholdMode === 'manual' ||
      data.thresholdMode === 'static' ||
      data.thresholdMode === 'dynamic'
        ? { thresholdMode: data.thresholdMode as ThresholdMode }
        : {}),
      ...fao2025Patch,
      ...(typeof data.fieldLat === 'number' && typeof data.fieldLon === 'number'
        ? {
            fieldCoords: {
              lat: data.fieldLat,
              lon: data.fieldLon,
              ...(typeof data.fieldLabel === 'string' && data.fieldLabel
                ? { label: data.fieldLabel }
                : {}),
            },
          }
        : {}),
    };
  }

  if (typeof data.allowableDepletionPct === 'number') {
    cal.allowableDepletionPct = data.allowableDepletionPct;
  }
  if (typeof data.cropName === 'string' && data.cropName) {
    cal.cropName = data.cropName;
  }
  if (typeof data.batteryCorrection === 'number') {
    cal.batteryCorrection = data.batteryCorrection;
  }

  const resolvedIrrigation =
    irrigationDocToSettings(irrigationDocData) ?? legacyStationIrrigationToSettings(data);
  if (resolvedIrrigation) {
    cal.irrigationSystem = resolvedIrrigation;
  }

  const resolvedSharedLink = irrigationDocToSharedLink(irrigationDocData);
  if (resolvedSharedLink) {
    cal.sharedFieldLink = resolvedSharedLink;
  }

  const resolvedOrchard = orchardDocToSettings(orchardDocData);
  if (resolvedOrchard) {
    cal.orchard = resolvedOrchard;
  }

  return cal;
};

const OPTIONAL_STATION_KEYS = [
  'label',
  'useCustomRange',
  'airAdc',
  'dryAdc',
  'wetAdc',
  'soilTypeId',
  'customSoilPwp',
  'customSoilFc',
  'customSoilSat',
  'useExperimentalCurve',
  'rawSat',
  'rawFc',
  'rawPwp',
  'rawAir',
  'calibrationVerified',
  'cropId',
  'stageId',
  'cultivationType',
  'isNurseryMode',
  'plantingDate',
  'vegetationDays',
  'autoStage',
  'rootDepthCm',
  'customP',
  'customKc',
  'customSoilFactor',
  'greenhouseFactor',
  'autoThreshold',
  'thresholdMode',
  'fieldLat',
  'fieldLon',
  'fieldLabel',
  'allowableDepletionPct',
  'cropName',
  'batteryCorrection',
] as const;

const LEGACY_STATION_KEYS_TO_STRIP = [
  'irrigationSectorId',
  'irrigationMethod',
  'irrigationAreaHa',
  'irrigationTargetVwcPct',
  'irrigationEfficiency',
  'irrigationVwcBasis',
  'irrigationWettedMode',
  'irrigationWettedFraction',
  'irrigationStripWidthM',
  'irrigationLineSpacingM',
  'irrigationFlowM3H',
  'irrigationEmitterFlowLh',
  'irrigationEmitterSpacingM',
  'irrigationMaxSingleDoseMm',
  'irrigationManualNormM3Ha',
  ...FAO2025_CONFIG_OPTIONAL_KEYS,
] as const;

const SHARED_LINK_IRRIGATION_KEYS = [
  'sharedFarmId',
  'sharedFieldId',
  'sharedSeasonId',
  'sharedSeasonYear',
  'hybridName',
] as const;

const IRRIGATION_CONFIG_OPTIONAL_KEYS = [
  'sectorId',
  'method',
  'areaHa',
  'targetVwcPct',
  'efficiency',
  'vwcCoverageBasis',
  'wettedFractionMode',
  'wettedFraction',
  'wettedStripWidthM',
  'lineSpacingM',
  'flowM3H',
  'emitterFlowLh',
  'emitterSpacingM',
  'maxSingleDoseMm',
  'manualNormM3Ha',
  'localEtShareAlpha',
  'localEtShareCalibrated',
  ...SHARED_LINK_IRRIGATION_KEYS,
] as const;

const stripSharedLinkKeysFromValues = (
  values: Record<string, unknown>
): Record<string, unknown> => {
  const copy = { ...values };
  for (const key of SHARED_LINK_IRRIGATION_KEYS) {
    delete copy[key];
  }
  return copy;
};

const hasSharedLinkKeysInValues = (values: Record<string, unknown>): boolean =>
  SHARED_LINK_IRRIGATION_KEYS.some((key) => key in values);

const extractSanitizedIrrigationValues = (
  irr: IrrigationSystemSettings | undefined,
  sharedLink?: SharedFieldLink
): Record<string, unknown> => {
  const values: Record<string, unknown> = {};

  if (irr) {
    const sectorId = sanitizeString(irr.sectorId, 64);
    if (sectorId) values.sectorId = sectorId;
    if (irr.method === 'drip' || irr.method === 'sprinkler' || irr.method === 'surface') {
      values.method = irr.method;
    }
    const areaHa = clampNumber(irr.areaHa, 0.001, 10000);
    if (areaHa !== undefined) values.areaHa = areaHa;
    const targetVwcPct = clampNumber(irr.targetVwcPct, 0, 100);
    if (targetVwcPct !== undefined) values.targetVwcPct = targetVwcPct;
    const efficiency = clampNumber(irr.efficiency, 0.1, 1.0);
    if (efficiency !== undefined) values.efficiency = efficiency;
    if (irr.vwcCoverageBasis === 'local_wetted_zone' || irr.vwcCoverageBasis === 'field_average') {
      values.vwcCoverageBasis = irr.vwcCoverageBasis;
    }
    if (irr.wettedFractionMode === 'manual' || irr.wettedFractionMode === 'geometry') {
      values.wettedFractionMode = irr.wettedFractionMode;
    }
    const wettedFraction = clampNumber(irr.wettedFraction, 0.05, 1.0);
    if (wettedFraction !== undefined) values.wettedFraction = wettedFraction;
    const wettedStripWidthM = clampNumber(irr.wettedStripWidthM, 0.01, 50);
    if (wettedStripWidthM !== undefined) values.wettedStripWidthM = wettedStripWidthM;
    const lineSpacingM = clampNumber(irr.lineSpacingM, 0.05, 100);
    if (lineSpacingM !== undefined) values.lineSpacingM = lineSpacingM;
    const flowM3H = clampNumber(irr.flowM3H, 0.01, 100000);
    if (flowM3H !== undefined) values.flowM3H = flowM3H;
    const emitterFlowLh = clampNumber(irr.emitterFlowLh, 0.05, 500);
    if (emitterFlowLh !== undefined) values.emitterFlowLh = emitterFlowLh;
    const emitterSpacingM = clampNumber(irr.emitterSpacingM, 0.05, 20);
    if (emitterSpacingM !== undefined) values.emitterSpacingM = emitterSpacingM;
    const maxSingleDoseMm = clampNumber(irr.maxSingleDoseMm, 1, 500);
    if (maxSingleDoseMm !== undefined) values.maxSingleDoseMm = maxSingleDoseMm;
    const manualNormM3Ha = clampNumber(irr.manualNormM3Ha, 0, 5000);
    if (manualNormM3Ha !== undefined) values.manualNormM3Ha = manualNormM3Ha;
    const localEtShareAlpha = clampNumber(irr.localEtShareAlpha, 0.05, 1.0);
    if (localEtShareAlpha !== undefined) values.localEtShareAlpha = localEtShareAlpha;
    if (typeof irr.localEtShareCalibrated === 'boolean') {
      values.localEtShareCalibrated = irr.localEtShareCalibrated;
    }
  }

  if (sharedLink) {
    const sharedFarmId = sanitizePatternString(sharedLink.sharedFarmId, 128);
    const sharedFieldId = sanitizePatternString(sharedLink.sharedFieldId, 128);
    if (sharedFarmId && sharedFieldId) {
      values.sharedFarmId = sharedFarmId;
      values.sharedFieldId = sharedFieldId;
      const sharedSeasonId = sanitizePatternString(sharedLink.sharedSeasonId, 128);
      if (sharedSeasonId) values.sharedSeasonId = sharedSeasonId;
      const sharedSeasonYear = clampNumber(sharedLink.sharedSeasonYear, 2000, 2100);
      if (sharedSeasonYear !== undefined) values.sharedSeasonYear = Math.round(sharedSeasonYear);
      const hybridName = sanitizeString(sharedLink.hybridName, 120);
      if (hybridName) values.hybridName = hybridName;
    }
  }

  return values;
};

const buildIrrigationConfigPayload = (
  uid: string,
  enterpriseId: string,
  stationDocId: string,
  sensorKey: string,
  optionalValues: Record<string, unknown>,
  existingData: Record<string, unknown> | null
): Record<string, unknown | FieldValue> => {
  const isUpdate = existingData !== null;
  const safeSensorKey = (sanitizeString(sensorKey, 100) || 'Sensor').slice(0, 100);

  const base: Record<string, unknown | FieldValue> = {
    sensorKey: safeSensorKey,
    updatedAt: serverTimestamp(),
  };

  if (!isUpdate) {
    base.ownerId = uid;
    base.enterpriseId = enterpriseId;
    base.stationDocId = stationDocId;
    base.createdAt = serverTimestamp();
  }

  if (isUpdate && existingData) {
    IRRIGATION_CONFIG_OPTIONAL_KEYS.forEach((key) => {
      if (key in optionalValues) {
        base[key] = optionalValues[key];
      } else if (key in existingData) {
        base[key] = deleteField();
      }
    });
  } else {
    Object.entries(optionalValues).forEach(([key, val]) => {
      base[key] = val;
    });
  }

  return base;
};

const isIrrigationConfigUnchanged = (
  payload: Record<string, unknown | FieldValue>,
  existingData: Record<string, unknown>
): boolean => {
  if (existingData.sensorKey !== payload.sensorKey) {
    return false;
  }
  for (const key of IRRIGATION_CONFIG_OPTIONAL_KEYS) {
    const hasInPayload = key in payload;
    const hasInExisting = key in existingData;
    if (!hasInPayload && !hasInExisting) {
      continue;
    }
    if (!hasInPayload || !hasInExisting) {
      return false;
    }
    const nextVal = payload[key];
    if (typeof nextVal === 'object' && nextVal !== null) {
      return false;
    }
    if (existingData[key] !== nextVal) {
      return false;
    }
  }
  return true;
};

const buildStationPayload = (
  uid: string,
  enterpriseId: string,
  sensorKey: string,
  isSelected: boolean,
  threshold: number,
  label: string | undefined,
  cal: SensorCalibration | undefined,
  existingData: Record<string, unknown> | null
): Record<string, unknown | FieldValue> => {
  const isUpdate = existingData !== null;
  const safeSensorKey = (sanitizeString(sensorKey, 100) || 'Sensor').slice(0, 100);
  const safeStationId = (
    sanitizeString(cal?.stationId || extractStationId(sensorKey), 64) || '1'
  ).slice(0, 64);
  const safeThreshold = clampNumber(threshold, 0, 100) ?? DEFAULT_PRE_IRRIGATION_LEVEL;
  const safeModel: SensorModel = cal?.model === 'V1.2' ? 'V1.2' : 'SEN0308';
  const safeMode: InterpretationMode = cal?.mode === 'agronomic' ? 'agronomic' : 'relative';

  const base: Record<string, unknown | FieldValue> = {
    sensorKey: safeSensorKey,
    stationId: safeStationId,
    isSelected: Boolean(isSelected),
    preIrrigationThreshold: safeThreshold,
    model: safeModel,
    mode: safeMode,
    updatedAt: serverTimestamp(),
  };

  if (!isUpdate) {
    base.ownerId = uid;
    base.enterpriseId = enterpriseId;
    base.createdAt = serverTimestamp();
  }

  const optionalValues: Record<string, unknown> = {};
  const cleanLabel = sanitizeString(label, 80);
  if (cleanLabel) optionalValues.label = cleanLabel;

  if (typeof cal?.useCustomRange === 'boolean') optionalValues.useCustomRange = cal.useCustomRange;
  const airAdc = clampNumber(cal?.airAdc, 0, 10000);
  if (airAdc !== undefined) optionalValues.airAdc = airAdc;
  const dryAdc = clampNumber(cal?.dryAdc, 0, 10000);
  if (dryAdc !== undefined) optionalValues.dryAdc = dryAdc;
  const wetAdc = clampNumber(cal?.wetAdc, 0, 10000);
  if (wetAdc !== undefined) optionalValues.wetAdc = wetAdc;

  const soilTypeId = sanitizePatternString(cal?.soilTypeId, 64);
  if (soilTypeId) optionalValues.soilTypeId = soilTypeId;

  const customPwp = clampNumber(cal?.customSoilThresholds?.pwp, 0, 100);
  const customFc = clampNumber(cal?.customSoilThresholds?.fc, 0, 100);
  const customSat = clampNumber(cal?.customSoilThresholds?.sat, 0, 100);
  if (customPwp !== undefined) optionalValues.customSoilPwp = customPwp;
  if (customFc !== undefined) optionalValues.customSoilFc = customFc;
  if (customSat !== undefined) optionalValues.customSoilSat = customSat;

  const pts = cal?.agronomicPoints;
  if (typeof pts?.useExperimentalCurve === 'boolean') {
    optionalValues.useExperimentalCurve = pts.useExperimentalCurve;
  }
  const rawSat = clampNumber(pts?.rawSat, 0, 10000);
  if (rawSat !== undefined) optionalValues.rawSat = rawSat;
  const rawFc = clampNumber(pts?.rawFc, 0, 10000);
  if (rawFc !== undefined) optionalValues.rawFc = rawFc;
  const rawPwp = clampNumber(pts?.rawPwp, 0, 10000);
  if (rawPwp !== undefined) optionalValues.rawPwp = rawPwp;
  const rawAir = clampNumber(pts?.rawAir, 0, 10000);
  if (rawAir !== undefined) optionalValues.rawAir = rawAir;
  if (typeof pts?.verified === 'boolean') {
    optionalValues.calibrationVerified = pts.verified;
  }

  const agro = cal?.agronomicSettings;
  const cropId = sanitizePatternString(agro?.cropId, 64);
  if (cropId) optionalValues.cropId = cropId;
  const stageId = sanitizePatternString(agro?.stageId, 64);
  if (stageId) optionalValues.stageId = stageId;
  if (
    agro?.cultivationType === 'open_field' ||
    agro?.cultivationType === 'greenhouse' ||
    agro?.cultivationType === 'orchard'
  ) {
    optionalValues.cultivationType = agro.cultivationType;
  }
  if (typeof agro?.isNurseryMode === 'boolean') {
    optionalValues.isNurseryMode = agro.isNurseryMode;
  }
  if (typeof agro?.plantingDate === 'string') {
    const trimmedDate = agro.plantingDate.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
      optionalValues.plantingDate = trimmedDate;
    }
  }
  const vegetationDays = clampNumber(agro?.vegetationDays, 7, 365);
  if (vegetationDays !== undefined) {
    optionalValues.vegetationDays = Math.round(vegetationDays);
  }
  if (typeof agro?.autoStage === 'boolean') {
    optionalValues.autoStage = agro.autoStage;
  }
  const rootDepthCm = clampNumber(agro?.rootDepthCm, 1, 300);
  if (rootDepthCm !== undefined) optionalValues.rootDepthCm = rootDepthCm;
  const customP = clampNumber(agro?.customP, 0.05, 0.95);
  if (customP !== undefined) optionalValues.customP = customP;
  const customKc = clampNumber(agro?.customKc, 0.1, 2.5);
  if (customKc !== undefined) optionalValues.customKc = customKc;
  const customSoilFactor = clampNumber(agro?.customSoilFactor, 0.5, 1.5);
  if (customSoilFactor !== undefined) optionalValues.customSoilFactor = customSoilFactor;
  const greenhouseFactor = clampNumber(agro?.greenhouseFactor, 0.2, 1.5);
  if (greenhouseFactor !== undefined) optionalValues.greenhouseFactor = greenhouseFactor;
  if (typeof agro?.autoThreshold === 'boolean') {
    optionalValues.autoThreshold = agro.autoThreshold;
  }
  if (
    agro?.thresholdMode === 'manual' ||
    agro?.thresholdMode === 'static' ||
    agro?.thresholdMode === 'dynamic'
  ) {
    optionalValues.thresholdMode = agro.thresholdMode;
  }
  const fieldLat = clampNumber(agro?.fieldCoords?.lat, -90, 90);
  const fieldLon = clampNumber(agro?.fieldCoords?.lon, -180, 180);
  if (fieldLat !== undefined && fieldLon !== undefined) {
    optionalValues.fieldLat = fieldLat;
    optionalValues.fieldLon = fieldLon;
    const fieldLabel = sanitizeString(agro?.fieldCoords?.label, 80);
    if (fieldLabel) optionalValues.fieldLabel = fieldLabel;
  }

  const mad = clampNumber(cal?.allowableDepletionPct, 1, 95);
  if (mad !== undefined) optionalValues.allowableDepletionPct = mad;
  const cropName = sanitizeString(cal?.cropName, 80);
  if (cropName) optionalValues.cropName = cropName;
  const batteryCorrection = clampNumber(cal?.batteryCorrection, 0.1, 3.0);
  if (batteryCorrection !== undefined) optionalValues.batteryCorrection = batteryCorrection;

  if (isUpdate && existingData) {
    OPTIONAL_STATION_KEYS.forEach((key) => {
      if (key in optionalValues) {
        base[key] = optionalValues[key];
      } else if (key in existingData) {
        base[key] = deleteField();
      }
    });
  } else {
    Object.entries(optionalValues).forEach(([key, val]) => {
      base[key] = val;
    });
  }

  return base;
};

const snapshotToStationsBundle = (
  docs: Array<{ id: string; data: () => Record<string, unknown> }>,
  irrigationDocsMap?: Map<string, Record<string, unknown>>,
  orchardDocsMap?: Map<string, Record<string, unknown>>,
  fao2025DocsMap?: Map<string, Record<string, unknown>>
): EnterpriseStationsBundle => {
  const selectedSensors: string[] = [];
  const sensorLabels: Record<string, string> = {};
  const preIrrigationThresholds: Record<string, number> = {};
  const sensorCalibrations: Record<string, SensorCalibration> = {};
  const existingDocIds = new Set<string>();

  docs.forEach((d) => {
    existingDocIds.add(d.id);
    const data = d.data();
    const sensorKey = typeof data.sensorKey === 'string' ? data.sensorKey : '';
    if (!sensorKey) return;

    if (data.isSelected === true) {
      selectedSensors.push(sensorKey);
    }
    if (typeof data.label === 'string' && data.label.trim()) {
      sensorLabels[sensorKey] = data.label.trim();
    }
    if (typeof data.preIrrigationThreshold === 'number') {
      preIrrigationThresholds[sensorKey] = data.preIrrigationThreshold;
    }
    sensorCalibrations[sensorKey] = stationDocToCalibration(
      data,
      irrigationDocsMap?.get(d.id),
      orchardDocsMap?.get(d.id),
      fao2025DocsMap?.get(d.id)
    );
  });

  return {
    selectedSensors,
    sensorLabels,
    preIrrigationThresholds,
    sensorCalibrations,
    existingDocIds,
    hasStoredStations: docs.length > 0,
  };
};

export const subscribeEnterpriseStations = (
  uid: string,
  enterpriseId: string,
  onUpdate: (bundle: EnterpriseStationsBundle) => void,
  onError?: (err: Error) => void
): Unsubscribe => {
  const safeEntId = sanitizeId(enterpriseId, 'ent');
  const stationsPath = `users/${uid}/enterprises/${safeEntId}/stations`;
  const irrigationPath = `users/${uid}/enterprises/${safeEntId}/irrigationConfigs`;

  const stationsQuery = query(
    collection(db, 'users', uid, 'enterprises', safeEntId, 'stations'),
    where('ownerId', '==', uid),
    limit(100)
  );
  const irrigationQuery = query(
    collection(db, 'users', uid, 'enterprises', safeEntId, 'irrigationConfigs'),
    where('ownerId', '==', uid),
    limit(100)
  );
  const orchardQuery = query(
    collection(db, 'users', uid, 'enterprises', safeEntId, 'orchardConfigs'),
    where('ownerId', '==', uid),
    limit(100)
  );
  const fao2025Query = query(
    collection(db, 'users', uid, 'enterprises', safeEntId, 'fao2025Configs'),
    where('ownerId', '==', uid),
    limit(100)
  );

  let latestStationDocs: Array<{ id: string; data: () => Record<string, unknown> }> | null = null;
  let latestIrrigationMap = new Map<string, Record<string, unknown>>();
  let latestOrchardMap = new Map<string, Record<string, unknown>>();
  let latestFao2025Map = new Map<string, Record<string, unknown>>();

  const emitCombined = () => {
    if (latestStationDocs === null) return;
    const bundle = snapshotToStationsBundle(
      latestStationDocs,
      latestIrrigationMap,
      latestOrchardMap,
      latestFao2025Map
    );
    const localLinks = loadLocalStationSharedLinks(uid, safeEntId);
    Object.entries(localLinks).forEach(([sensorKey, link]) => {
      if (bundle.sensorCalibrations[sensorKey] && !bundle.sensorCalibrations[sensorKey].sharedFieldLink) {
        bundle.sensorCalibrations[sensorKey] = {
          ...bundle.sensorCalibrations[sensorKey],
          sharedFieldLink: link,
        };
      }
    });
    onUpdate(bundle);
  };

  const unsubStations = onSnapshot(
    stationsQuery,
    (snap) => {
      latestStationDocs = snap.docs.map((d) => ({
        id: d.id,
        data: () => d.data() as Record<string, unknown>,
      }));
      emitCombined();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, stationsPath);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );

  const unsubIrrigation = onSnapshot(
    irrigationQuery,
    (snap) => {
      const nextMap = new Map<string, Record<string, unknown>>();
      snap.docs.forEach((d) => {
        nextMap.set(d.id, d.data() as Record<string, unknown>);
      });
      latestIrrigationMap = nextMap;
      emitCombined();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, irrigationPath);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );

  const unsubOrchard = onSnapshot(
    orchardQuery,
    (snap) => {
      const nextMap = new Map<string, Record<string, unknown>>();
      snap.docs.forEach((d) => {
        nextMap.set(d.id, d.data() as Record<string, unknown>);
      });
      latestOrchardMap = nextMap;
      emitCombined();
    },
    () => {
      // Optional subcollection — never fail legacy enterprises if empty/unready
    }
  );

  const unsubFao2025 = onSnapshot(
    fao2025Query,
    (snap) => {
      const nextMap = new Map<string, Record<string, unknown>>();
      snap.docs.forEach((d) => {
        nextMap.set(d.id, d.data() as Record<string, unknown>);
      });
      latestFao2025Map = nextMap;
      emitCombined();
    },
    () => {
      // Optional subcollection — never fail legacy enterprises if empty/unready
    }
  );

  return () => {
    unsubStations();
    unsubIrrigation();
    unsubOrchard();
    unsubFao2025();
  };
};

export const loadEnterpriseStations = async (
  uid: string,
  enterpriseId: string
): Promise<EnterpriseStationsBundle> => {
  const safeEntId = sanitizeId(enterpriseId, 'ent');
  const stationsPath = `users/${uid}/enterprises/${safeEntId}/stations`;

  try {
    const stationsQuery = query(
      collection(db, 'users', uid, 'enterprises', safeEntId, 'stations'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const irrigationQuery = query(
      collection(db, 'users', uid, 'enterprises', safeEntId, 'irrigationConfigs'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const orchardQuery = query(
      collection(db, 'users', uid, 'enterprises', safeEntId, 'orchardConfigs'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const fao2025Query = query(
      collection(db, 'users', uid, 'enterprises', safeEntId, 'fao2025Configs'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const [stationsSnap, irrigationSnap, orchardSnap, fao2025Snap] = await Promise.all([
      getDocs(stationsQuery),
      getDocs(irrigationQuery),
      getDocs(orchardQuery).catch(() => null),
      getDocs(fao2025Query).catch(() => null),
    ]);
    const irrigationMap = new Map<string, Record<string, unknown>>();
    irrigationSnap.docs.forEach((d) => {
      irrigationMap.set(d.id, d.data() as Record<string, unknown>);
    });
    const orchardMap = new Map<string, Record<string, unknown>>();
    orchardSnap?.docs.forEach((d) => {
      orchardMap.set(d.id, d.data() as Record<string, unknown>);
    });
    const fao2025Map = new Map<string, Record<string, unknown>>();
    fao2025Snap?.docs.forEach((d) => {
      fao2025Map.set(d.id, d.data() as Record<string, unknown>);
    });
    return snapshotToStationsBundle(
      stationsSnap.docs.map((d) => ({
        id: d.id,
        data: () => d.data() as Record<string, unknown>,
      })),
      irrigationMap,
      orchardMap,
      fao2025Map
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, stationsPath);
  }
};

const hashStationKey = (sensorKey: string): string => {
  let hash = 2166136261;
  for (let i = 0; i < sensorKey.length; i++) {
    hash ^= sensorKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `st_h_${(hash >>> 0).toString(16)}`;
};

const CORE_MUTABLE_STATION_KEYS = [
  'sensorKey',
  'stationId',
  'isSelected',
  'preIrrigationThreshold',
  'model',
  'mode',
] as const;

const isStationPayloadUnchanged = (
  payload: Record<string, unknown | FieldValue>,
  existingData: Record<string, unknown>
): boolean => {
  for (const key of CORE_MUTABLE_STATION_KEYS) {
    if (existingData[key] !== payload[key]) {
      return false;
    }
  }
  for (const key of OPTIONAL_STATION_KEYS) {
    const hasInPayload = key in payload;
    const hasInExisting = key in existingData;
    if (!hasInPayload && !hasInExisting) {
      continue;
    }
    // If key is being deleted (deleteField() sentinel) or added, or value changed, we must write
    if (!hasInPayload || !hasInExisting) {
      return false;
    }
    const nextVal = payload[key];
    if (typeof nextVal === 'object' && nextVal !== null) {
      // FieldValue sentinel (e.g., deleteField()) means this field is changing
      return false;
    }
    if (existingData[key] !== nextVal) {
      return false;
    }
  }
  return true;
};

const getFirebaseErrorCode = (error: unknown): string => {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return '';
};

const stationSaveQueues = new Map<string, Promise<unknown>>();

export const saveEnterpriseStations = async (
  uid: string,
  enterpriseId: string,
  params: {
    sensorColumns: string[];
    selectedSensors: string[];
    sensorLabels: Record<string, string>;
    preIrrigationThresholds: Record<string, number>;
    sensorCalibrations: Record<string, SensorCalibration>;
    existingDocIds?: Set<string>;
  }
): Promise<Set<string>> => {
  const safeEntId = sanitizeId(enterpriseId, 'ent');
  const queueKey = `${uid}::${safeEntId}`;
  const prevTask = stationSaveQueues.get(queueKey) ?? Promise.resolve();

  const runTask = async (): Promise<Set<string>> => {
    const collectionPath = `users/${uid}/enterprises/${safeEntId}/stations`;
    const irrigationCollectionPath = `users/${uid}/enterprises/${safeEntId}/irrigationConfigs`;

    const rawKeys = Array.from(
      new Set([
        ...params.sensorColumns,
        ...params.selectedSensors,
        ...Object.keys(params.sensorCalibrations),
        ...Object.keys(params.sensorLabels),
        ...Object.keys(params.preIrrigationThresholds),
      ])
    ).slice(0, 100);

    // Map each sensorKey to a unique Firestore docId so we never write twice to the same document
    const docIdToSensorKey = new Map<string, string>();
    rawKeys.forEach((sensorKey) => {
      const trimmed = sensorKey.trim();
      if (!trimmed) return;
      let docId = toStationDocId(trimmed);
      if (docIdToSensorKey.has(docId) && docIdToSensorKey.get(docId) !== trimmed) {
        docId = hashStationKey(trimmed);
      }
      if (!docIdToSensorKey.has(docId)) {
        docIdToSensorKey.set(docId, trimmed);
      }
    });

    const entries = Array.from(docIdToSensorKey.entries());
    if (entries.length === 0) {
      return params.existingDocIds ?? new Set<string>();
    }

    let existingDocsMap = new Map<string, Record<string, unknown>>();
    let existingIrrigationMap = new Map<string, Record<string, unknown>>();
    let existingOrchardMap = new Map<string, Record<string, unknown>>();
    let existingFao2025Map = new Map<string, Record<string, unknown>>();
    try {
      // Fetch current station + irrigation + orchard + fao2025 docs to detect unchanged entries and avoid set-vs-update mismatch
      const [existingSnap, existingIrrSnap, existingOrchardSnap, existingFao2025Snap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'users', uid, 'enterprises', safeEntId, 'stations'),
            where('ownerId', '==', uid),
            limit(100)
          )
        ),
        getDocs(
          query(
            collection(db, 'users', uid, 'enterprises', safeEntId, 'irrigationConfigs'),
            where('ownerId', '==', uid),
            limit(100)
          )
        ),
        getDocs(
          query(
            collection(db, 'users', uid, 'enterprises', safeEntId, 'orchardConfigs'),
            where('ownerId', '==', uid),
            limit(100)
          )
        ).catch(() => null),
        getDocs(
          query(
            collection(db, 'users', uid, 'enterprises', safeEntId, 'fao2025Configs'),
            where('ownerId', '==', uid),
            limit(100)
          )
        ).catch(() => null),
      ]);
      existingDocsMap = new Map<string, Record<string, unknown>>();
      existingSnap.docs.forEach((d) => {
        existingDocsMap.set(d.id, d.data() as Record<string, unknown>);
      });
      existingIrrigationMap = new Map<string, Record<string, unknown>>();
      existingIrrSnap.docs.forEach((d) => {
        existingIrrigationMap.set(d.id, d.data() as Record<string, unknown>);
      });
      existingOrchardMap = new Map<string, Record<string, unknown>>();
      existingOrchardSnap?.docs.forEach((d) => {
        existingOrchardMap.set(d.id, d.data() as Record<string, unknown>);
      });
      existingFao2025Map = new Map<string, Record<string, unknown>>();
      existingFao2025Snap?.docs.forEach((d) => {
        existingFao2025Map.set(d.id, d.data() as Record<string, unknown>);
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, collectionPath);
    }

    const updatedIds = new Set<string>(existingDocsMap.keys());
    const orchardCollectionPath = `users/${uid}/enterprises/${safeEntId}/orchardConfigs`;
    const fao2025CollectionPath = `users/${uid}/enterprises/${safeEntId}/fao2025Configs`;
    // Persist only new or changed stations, irrigationConfigs, orchardConfigs & fao2025Configs as individual writes (parallelized in chunks)
    // so each document stays well under Firestore's 1,000-expression security-rules evaluation budget
    const WRITE_CONCURRENCY = 6;

    for (let i = 0; i < entries.length; i += WRITE_CONCURRENCY) {
      const chunk = entries.slice(i, i + WRITE_CONCURRENCY);
      await Promise.all(
        chunk.map(async ([docId, sensorKey]) => {
          const docPath = `${collectionPath}/${docId}`;
          const irrDocPath = `${irrigationCollectionPath}/${docId}`;
          const orchardDocPath = `${orchardCollectionPath}/${docId}`;
          const fao2025DocPath = `${fao2025CollectionPath}/${docId}`;
          const ref = doc(db, 'users', uid, 'enterprises', safeEntId, 'stations', docId);
          const irrRef = doc(db, 'users', uid, 'enterprises', safeEntId, 'irrigationConfigs', docId);
          const orchardRef = doc(db, 'users', uid, 'enterprises', safeEntId, 'orchardConfigs', docId);
          const fao2025Ref = doc(db, 'users', uid, 'enterprises', safeEntId, 'fao2025Configs', docId);
          let existingData = existingDocsMap.get(docId) ?? null;
          const existingIrrData = existingIrrigationMap.get(docId) ?? null;
          const existingOrchardData = existingOrchardMap.get(docId) ?? null;
          const existingFao2025Data = existingFao2025Map.get(docId) ?? null;
          const isSelected = params.selectedSensors.includes(sensorKey);
          const threshold =
            params.preIrrigationThresholds[sensorKey] ?? DEFAULT_PRE_IRRIGATION_LEVEL;
          const label = params.sensorLabels[sensorKey];
          const cal = params.sensorCalibrations[sensorKey];

          // 1. One-time cleanup if legacy top-level irrigation* or fao2025 keys exist on the station document
          if (existingData !== null) {
            const legacyCleanupPatch: Record<string, FieldValue> = {};
            let hasLegacyKeys = false;
            for (const legacyKey of LEGACY_STATION_KEYS_TO_STRIP) {
              if (legacyKey in existingData) {
                legacyCleanupPatch[legacyKey] = deleteField();
                hasLegacyKeys = true;
              }
            }
            if (hasLegacyKeys) {
              legacyCleanupPatch.updatedAt = serverTimestamp();
              try {
                await updateDoc(ref, legacyCleanupPatch);
                const cleanedCopy = { ...existingData };
                for (const legacyKey of LEGACY_STATION_KEYS_TO_STRIP) {
                  delete cleanedCopy[legacyKey];
                }
                existingData = cleanedCopy;
              } catch (error) {
                handleFirestoreError(error, OperationType.UPDATE, docPath);
              }
            }
          }

          // 2. Save core + calibration + agronomic station config to /stations/{docId}
          const payload = buildStationPayload(
            uid,
            safeEntId,
            sensorKey,
            isSelected,
            threshold,
            label,
            cal,
            existingData
          );

          if (existingData === null || !isStationPayloadUnchanged(payload, existingData)) {
            try {
              if (existingData !== null) {
                try {
                  await updateDoc(ref, payload);
                } catch (updateErr) {
                  if (getFirebaseErrorCode(updateErr) === 'not-found') {
                    const createPayload = buildStationPayload(
                      uid,
                      safeEntId,
                      sensorKey,
                      isSelected,
                      threshold,
                      label,
                      cal,
                      null
                    );
                    await setDoc(ref, createPayload);
                    updatedIds.add(docId);
                  } else {
                    throw updateErr;
                  }
                }
              } else {
                try {
                  await setDoc(ref, payload);
                  updatedIds.add(docId);
                } catch (createErr) {
                  if (getFirebaseErrorCode(createErr) === 'permission-denied') {
                    // Recover cleanly if document was created concurrently on another device/tab
                    const freshSnap = await getDoc(ref);
                    if (freshSnap.exists()) {
                      const freshData = freshSnap.data() as Record<string, unknown>;
                      const updatePayload = buildStationPayload(
                        uid,
                        safeEntId,
                        sensorKey,
                        isSelected,
                        threshold,
                        label,
                        cal,
                        freshData
                      );
                      if (!isStationPayloadUnchanged(updatePayload, freshData)) {
                        await updateDoc(ref, updatePayload);
                      }
                      updatedIds.add(docId);
                    } else {
                      throw createErr;
                    }
                  } else {
                    throw createErr;
                  }
                }
              }
            } catch (error) {
              handleFirestoreError(
                error,
                existingData !== null ? OperationType.UPDATE : OperationType.CREATE,
                docPath
              );
            }
          }

          // 3. Save dedicated irrigation system settings (+ optional shared field link) to /irrigationConfigs/{docId}
          const irrOptionalValues = extractSanitizedIrrigationValues(
            cal?.irrigationSystem,
            cal?.sharedFieldLink
          );
          const hasIrrValues = Object.keys(irrOptionalValues).length > 0;

          const writeIrrConfig = async (valuesToWrite: Record<string, unknown>) => {
            const irrPayload = buildIrrigationConfigPayload(
              uid,
              safeEntId,
              docId,
              sensorKey,
              valuesToWrite,
              existingIrrData
            );
            if (
              existingIrrData !== null &&
              isIrrigationConfigUnchanged(irrPayload, existingIrrData)
            ) {
              return;
            }
            if (existingIrrData !== null) {
              try {
                await updateDoc(irrRef, irrPayload);
              } catch (updateErr) {
                if (getFirebaseErrorCode(updateErr) === 'not-found') {
                  const createIrrPayload = buildIrrigationConfigPayload(
                    uid,
                    safeEntId,
                    docId,
                    sensorKey,
                    valuesToWrite,
                    null
                  );
                  await setDoc(irrRef, createIrrPayload);
                } else {
                  throw updateErr;
                }
              }
            } else {
              try {
                await setDoc(irrRef, irrPayload);
              } catch (createErr) {
                if (getFirebaseErrorCode(createErr) === 'permission-denied') {
                  const freshIrrSnap = await getDoc(irrRef);
                  if (freshIrrSnap.exists()) {
                    const freshIrrData = freshIrrSnap.data() as Record<string, unknown>;
                    const updateIrrPayload = buildIrrigationConfigPayload(
                      uid,
                      safeEntId,
                      docId,
                      sensorKey,
                      valuesToWrite,
                      freshIrrData
                    );
                    if (!isIrrigationConfigUnchanged(updateIrrPayload, freshIrrData)) {
                      await updateDoc(irrRef, updateIrrPayload);
                    }
                  } else {
                    throw createErr;
                  }
                } else {
                  throw createErr;
                }
              }
            }
          };

          if (hasIrrValues) {
            try {
              await writeIrrConfig(irrOptionalValues);
            } catch (error) {
              // Resilient fallback if Smart Irrigation's updated firestore.rules (adding sharedField* keys)
              // have not been deployed yet: persist core irrigation params to Firestore while keeping the
              // sharedFieldLink in the user-scoped localStorage bridge so nothing fails or is lost.
              if (
                hasSharedLinkKeysInValues(irrOptionalValues) &&
                getFirebaseErrorCode(error) === 'permission-denied'
              ) {
                const legacyOnly = stripSharedLinkKeysFromValues(irrOptionalValues);
                if (Object.keys(legacyOnly).length > 0) {
                  try {
                    await writeIrrConfig(legacyOnly);
                  } catch (retryErr) {
                    handleFirestoreError(
                      retryErr,
                      existingIrrData !== null ? OperationType.UPDATE : OperationType.CREATE,
                      irrDocPath
                    );
                  }
                }
              } else {
                handleFirestoreError(
                  error,
                  existingIrrData !== null ? OperationType.UPDATE : OperationType.CREATE,
                  irrDocPath
                );
              }
            }
          } else if (existingIrrData !== null) {
            try {
              await deleteDoc(irrRef);
            } catch (error) {
              handleFirestoreError(error, OperationType.DELETE, irrDocPath);
            }
          }

          // 4. Save dedicated perennial orchard settings to /orchardConfigs/{docId}
          const orchardOptionalValues = extractSanitizedOrchardValues(cal?.orchard);
          const hasOrchardValues = Object.keys(orchardOptionalValues).length > 0;
          if (hasOrchardValues) {
            const orchardPayload = buildOrchardConfigPayload(
              uid,
              safeEntId,
              docId,
              sensorKey,
              orchardOptionalValues,
              existingOrchardData
            );
            if (
              existingOrchardData === null ||
              !isOrchardConfigUnchanged(orchardPayload, existingOrchardData)
            ) {
              try {
                if (existingOrchardData !== null) {
                  await updateDoc(orchardRef, orchardPayload);
                } else {
                  await setDoc(orchardRef, orchardPayload);
                }
              } catch (error) {
                handleFirestoreError(
                  error,
                  existingOrchardData !== null ? OperationType.UPDATE : OperationType.CREATE,
                  orchardDocPath
                );
              }
            }
          } else if (existingOrchardData !== null) {
            try {
              await deleteDoc(orchardRef);
            } catch (error) {
              handleFirestoreError(error, OperationType.DELETE, orchardDocPath);
            }
          }

          // 5. Save dedicated experimental FAO 56 Rev.1 (2025) settings to /fao2025Configs/{docId}
          const fao2025OptionalValues = extractSanitizedFao2025Values(cal?.agronomicSettings);
          const hasFao2025Values = Object.keys(fao2025OptionalValues).length > 0;
          if (hasFao2025Values) {
            const fao2025Payload = buildFao2025ConfigPayload(
              uid,
              safeEntId,
              docId,
              sensorKey,
              fao2025OptionalValues,
              existingFao2025Data
            );
            if (
              existingFao2025Data === null ||
              !isFao2025ConfigUnchanged(fao2025Payload, existingFao2025Data)
            ) {
              try {
                if (existingFao2025Data !== null) {
                  try {
                    await updateDoc(fao2025Ref, fao2025Payload);
                  } catch (updateErr) {
                    if (getFirebaseErrorCode(updateErr) === 'not-found') {
                      const createFaoPayload = buildFao2025ConfigPayload(
                        uid,
                        safeEntId,
                        docId,
                        sensorKey,
                        fao2025OptionalValues,
                        null
                      );
                      await setDoc(fao2025Ref, createFaoPayload);
                    } else {
                      throw updateErr;
                    }
                  }
                } else {
                  try {
                    await setDoc(fao2025Ref, fao2025Payload);
                  } catch (createErr) {
                    if (getFirebaseErrorCode(createErr) === 'permission-denied') {
                      const freshFaoSnap = await getDoc(fao2025Ref);
                      if (freshFaoSnap.exists()) {
                        const freshFaoData = freshFaoSnap.data() as Record<string, unknown>;
                        const updateFaoPayload = buildFao2025ConfigPayload(
                          uid,
                          safeEntId,
                          docId,
                          sensorKey,
                          fao2025OptionalValues,
                          freshFaoData
                        );
                        if (!isFao2025ConfigUnchanged(updateFaoPayload, freshFaoData)) {
                          await updateDoc(fao2025Ref, updateFaoPayload);
                        }
                      } else {
                        throw createErr;
                      }
                    } else {
                      throw createErr;
                    }
                  }
                }
              } catch (error) {
                handleFirestoreError(
                  error,
                  existingFao2025Data !== null ? OperationType.UPDATE : OperationType.CREATE,
                  fao2025DocPath
                );
              }
            }
          } else if (existingFao2025Data !== null) {
            try {
              await deleteDoc(fao2025Ref);
            } catch (error) {
              handleFirestoreError(error, OperationType.DELETE, fao2025DocPath);
            }
          }
        })
      );
    }

    // Always mirror station <-> sharedFieldLink map in user-scoped local bridge storage
    const linksMap: Record<string, SharedFieldLink | undefined> = {};
    Object.entries(params.sensorCalibrations).forEach(([sensorKey, cal]) => {
      if (cal?.sharedFieldLink) {
        linksMap[sensorKey] = cal.sharedFieldLink;
      }
    });
    saveLocalStationSharedLinks(uid, safeEntId, linksMap);

    return updatedIds;
  };

  const nextTask = prevTask.catch(() => undefined).then(runTask);
  stationSaveQueues.set(queueKey, nextTask);
  try {
    return await nextTask;
  } finally {
    if (stationSaveQueues.get(queueKey) === nextTask) {
      stationSaveQueues.delete(queueKey);
    }
  }
};

// ============================================================================
// Optional One-Click Migration from Legacy Local Browser Storage
// ============================================================================
const LEGACY_KEYS = {
  ENTERPRISES: 'smart_irrigation_enterprises_v1',
  PRE_IRRIGATION: 'pre_irrigation_thresholds_v1',
  SENSORS: 'selected_sensors_v1',
  LABELS: 'sensor_labels_v4',
  CALIBRATIONS: 'sensor_calibrations_v1',
};

const getLegacyScopedKey = (baseKey: string, enterpriseId: string) =>
  enterpriseId === DEFAULT_ENTERPRISE.id ? baseKey : `${baseKey}_${enterpriseId}`;

const loadLegacyJson = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

export const hasLocalLegacyData = (): boolean => {
  try {
    const rawEnt = localStorage.getItem(LEGACY_KEYS.ENTERPRISES);
    const rawCal = localStorage.getItem(LEGACY_KEYS.CALIBRATIONS);
    const rawLabels = localStorage.getItem(LEGACY_KEYS.LABELS);
    if (rawEnt) {
      const parsed = JSON.parse(rawEnt);
      if (Array.isArray(parsed) && parsed.length > 0) return true;
    }
    if (rawCal && Object.keys(JSON.parse(rawCal)).length > 0) return true;
    if (rawLabels && Object.keys(JSON.parse(rawLabels)).length > 0) return true;
    return false;
  } catch {
    return false;
  }
};

export const importLocalLegacyDataToUser = async (uid: string): Promise<EnterpriseConfig | null> => {
  const localEnterprises = getStoredEnterprises();
  if (!localEnterprises.length) return null;

  let preferredActiveId = '';
  try {
    preferredActiveId = localStorage.getItem('smart_irrigation_active_enterprise_v1') || '';
  } catch {
    preferredActiveId = '';
  }

  let firstImported: EnterpriseConfig | null = null;
  let preferredImported: EnterpriseConfig | null = null;

  for (const ent of localEnterprises.slice(0, 10)) {
    try {
      const savedEnt = await saveUserEnterprise(uid, ent);
      if (!firstImported) firstImported = savedEnt;
      if (preferredActiveId && (ent.id === preferredActiveId || savedEnt.id === preferredActiveId)) {
        preferredImported = savedEnt;
      }

      const selectedSensors = loadLegacyJson<string[]>(
        getLegacyScopedKey(LEGACY_KEYS.SENSORS, ent.id),
        []
      );
      const sensorLabels = loadLegacyJson<Record<string, string>>(
        getLegacyScopedKey(LEGACY_KEYS.LABELS, ent.id),
        {}
      );
      const preIrrigationThresholds = loadLegacyJson<Record<string, number>>(
        getLegacyScopedKey(LEGACY_KEYS.PRE_IRRIGATION, ent.id),
        {}
      );
      const sensorCalibrations = loadLegacyJson<Record<string, SensorCalibration>>(
        getLegacyScopedKey(LEGACY_KEYS.CALIBRATIONS, ent.id),
        {}
      );

      const allSensorKeys = Array.from(
        new Set([
          ...selectedSensors,
          ...Object.keys(sensorLabels),
          ...Object.keys(preIrrigationThresholds),
          ...Object.keys(sensorCalibrations),
        ])
      );

      if (allSensorKeys.length > 0) {
        await saveEnterpriseStations(uid, savedEnt.id, {
          sensorColumns: allSensorKeys,
          selectedSensors: selectedSensors.length > 0 ? selectedSensors : allSensorKeys,
          sensorLabels,
          preIrrigationThresholds,
          sensorCalibrations,
        });
      }
    } catch (err) {
      console.warn('Skipping legacy enterprise entry during auto-bind:', ent?.id, err);
    }
  }

  const chosen = preferredImported || firstImported;
  if (chosen) {
    await updateUserPreferences(uid, { activeEnterpriseId: chosen.id });
  }

  return chosen;
};
