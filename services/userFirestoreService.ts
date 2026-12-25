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
  SensorCalibration,
  SensorModel,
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
import { DEFAULT_PRE_IRRIGATION_LEVEL } from '../constants/irrigation';
import { extractStationId } from '../utils/moistureModel';

export interface UserProfileData {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  activeEnterpriseId?: string;
  timeRange?: '24h' | '7d' | 'all';
  language?: Language;
  locationLat?: number;
  locationLon?: number;
  locationLabel?: string;
}

export interface UserPreferencesPatch {
  activeEnterpriseId?: string;
  timeRange?: '24h' | '7d' | 'all';
  language?: Language;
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
      const list: Array<EnterpriseConfig & { _createdMs: number }> = snapshot.docs.map((d) => {
        const data = d.data();
        const createdMs =
          data.createdAt && typeof data.createdAt.toMillis === 'function'
            ? data.createdAt.toMillis()
            : 0;
        return {
          id: typeof data.id === 'string' ? data.id : d.id,
          name: typeof data.name === 'string' ? data.name : 'Farm',
          sheetId: typeof data.sheetId === 'string' ? data.sheetId : '',
          sheetName: typeof data.sheetName === 'string' ? data.sheetName : DEFAULT_SHEET_NAME,
          isDefault: Boolean(data.isDefault),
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

  const path = `users/${uid}/enterprises/${safeId}`;
  const ref = doc(db, 'users', uid, 'enterprises', safeId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        id: safeId,
        ownerId: uid,
        name: safeName,
        sheetId: safeSheetId,
        sheetName: safeSheetName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (enterprise.isDefault !== undefined) {
        payload.isDefault = Boolean(enterprise.isDefault);
      }
      await setDoc(ref, payload);
    } else {
      const patch: Record<string, unknown> = {
        name: safeName,
        sheetId: safeSheetId,
        sheetName: safeSheetName,
        updatedAt: serverTimestamp(),
      };
      if (enterprise.isDefault !== undefined) {
        patch.isDefault = Boolean(enterprise.isDefault);
      }
      await updateDoc(ref, patch);
    }

    return {
      id: safeId,
      name: safeName,
      sheetId: safeSheetId,
      sheetName: safeSheetName,
      isDefault: enterprise.isDefault,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

export const deleteUserEnterprise = async (uid: string, enterpriseId: string): Promise<void> => {
  const safeId = sanitizeId(enterpriseId, 'ent');
  const stationsPath = `users/${uid}/enterprises/${safeId}/stations`;
  const enterprisePath = `users/${uid}/enterprises/${safeId}`;

  // 1. Delete child stations first while parent enterprise exists (Master Gate requirement)
  try {
    const stationsQuery = query(
      collection(db, 'users', uid, 'enterprises', safeId, 'stations'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const stationSnaps = await getDocs(stationsQuery);
    if (!stationSnaps.empty) {
      const DELETE_CONCURRENCY = 8;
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
const stationDocToCalibration = (data: Record<string, unknown>): SensorCalibration => {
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
    (typeof data.fieldLat === 'number' && typeof data.fieldLon === 'number');

  if (hasAgroSettings) {
    cal.agronomicSettings = {
      ...(typeof data.cropId === 'string' && data.cropId ? { cropId: data.cropId } : {}),
      ...(typeof data.stageId === 'string' && data.stageId ? { stageId: data.stageId } : {}),
      ...(data.cultivationType === 'open_field' || data.cultivationType === 'greenhouse'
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

  const hasIrrigationSystem =
    typeof data.irrigationSectorId === 'string' ||
    typeof data.irrigationMethod === 'string' ||
    typeof data.irrigationAreaHa === 'number' ||
    typeof data.irrigationTargetVwcPct === 'number' ||
    typeof data.irrigationEfficiency === 'number' ||
    typeof data.irrigationVwcBasis === 'string' ||
    typeof data.irrigationWettedMode === 'string' ||
    typeof data.irrigationWettedFraction === 'number' ||
    typeof data.irrigationStripWidthM === 'number' ||
    typeof data.irrigationLineSpacingM === 'number' ||
    typeof data.irrigationFlowM3H === 'number' ||
    typeof data.irrigationEmitterFlowLh === 'number' ||
    typeof data.irrigationEmitterSpacingM === 'number' ||
    typeof data.irrigationMaxSingleDoseMm === 'number' ||
    typeof data.irrigationManualNormM3Ha === 'number';

  if (hasIrrigationSystem) {
    cal.irrigationSystem = {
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
] as const;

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
  if (agro?.cultivationType === 'open_field' || agro?.cultivationType === 'greenhouse') {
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

  const irr = cal?.irrigationSystem;
  const irrSectorId = sanitizeString(irr?.sectorId, 64);
  if (irrSectorId) optionalValues.irrigationSectorId = irrSectorId;
  if (irr?.method === 'drip' || irr?.method === 'sprinkler' || irr?.method === 'surface') {
    optionalValues.irrigationMethod = irr.method;
  }
  const irrAreaHa = clampNumber(irr?.areaHa, 0.001, 10000);
  if (irrAreaHa !== undefined) optionalValues.irrigationAreaHa = irrAreaHa;
  const irrTargetVwc = clampNumber(irr?.targetVwcPct, 0, 100);
  if (irrTargetVwc !== undefined) optionalValues.irrigationTargetVwcPct = irrTargetVwc;
  const irrEfficiency = clampNumber(irr?.efficiency, 0.1, 1.0);
  if (irrEfficiency !== undefined) optionalValues.irrigationEfficiency = irrEfficiency;
  if (irr?.vwcCoverageBasis === 'local_wetted_zone' || irr?.vwcCoverageBasis === 'field_average') {
    optionalValues.irrigationVwcBasis = irr.vwcCoverageBasis;
  }
  if (irr?.wettedFractionMode === 'manual' || irr?.wettedFractionMode === 'geometry') {
    optionalValues.irrigationWettedMode = irr.wettedFractionMode;
  }
  const irrWettedFraction = clampNumber(irr?.wettedFraction, 0.05, 1.0);
  if (irrWettedFraction !== undefined) optionalValues.irrigationWettedFraction = irrWettedFraction;
  const irrStripWidthM = clampNumber(irr?.wettedStripWidthM, 0.01, 50);
  if (irrStripWidthM !== undefined) optionalValues.irrigationStripWidthM = irrStripWidthM;
  const irrLineSpacingM = clampNumber(irr?.lineSpacingM, 0.05, 100);
  if (irrLineSpacingM !== undefined) optionalValues.irrigationLineSpacingM = irrLineSpacingM;
  const irrFlowM3H = clampNumber(irr?.flowM3H, 0.01, 100000);
  if (irrFlowM3H !== undefined) optionalValues.irrigationFlowM3H = irrFlowM3H;
  const irrEmitterFlowLh = clampNumber(irr?.emitterFlowLh, 0.05, 500);
  if (irrEmitterFlowLh !== undefined) optionalValues.irrigationEmitterFlowLh = irrEmitterFlowLh;
  const irrEmitterSpacingM = clampNumber(irr?.emitterSpacingM, 0.05, 20);
  if (irrEmitterSpacingM !== undefined) optionalValues.irrigationEmitterSpacingM = irrEmitterSpacingM;
  const irrMaxSingleDoseMm = clampNumber(irr?.maxSingleDoseMm, 1, 500);
  if (irrMaxSingleDoseMm !== undefined) optionalValues.irrigationMaxSingleDoseMm = irrMaxSingleDoseMm;
  const irrManualNormM3Ha = clampNumber(irr?.manualNormM3Ha, 0, 5000);
  if (irrManualNormM3Ha !== undefined) optionalValues.irrigationManualNormM3Ha = irrManualNormM3Ha;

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
  docs: Array<{ id: string; data: () => Record<string, unknown> }>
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
    sensorCalibrations[sensorKey] = stationDocToCalibration(data);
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
  const path = `users/${uid}/enterprises/${safeEntId}/stations`;
  const q = query(
    collection(db, 'users', uid, 'enterprises', safeEntId, 'stations'),
    where('ownerId', '==', uid),
    limit(100)
  );

  return onSnapshot(
    q,
    (snap) => {
      onUpdate(
        snapshotToStationsBundle(
          snap.docs.map((d) => ({
            id: d.id,
            data: () => d.data() as Record<string, unknown>,
          }))
        )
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

export const loadEnterpriseStations = async (
  uid: string,
  enterpriseId: string
): Promise<EnterpriseStationsBundle> => {
  const safeEntId = sanitizeId(enterpriseId, 'ent');
  const path = `users/${uid}/enterprises/${safeEntId}/stations`;

  try {
    const q = query(
      collection(db, 'users', uid, 'enterprises', safeEntId, 'stations'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snapshotToStationsBundle(
      snap.docs.map((d) => ({
        id: d.id,
        data: () => d.data() as Record<string, unknown>,
      }))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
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
    try {
      // Fetch current docs to detect unchanged stations and avoid set-vs-update mismatch on createdAt
      const existingSnap = await getDocs(
        query(
          collection(db, 'users', uid, 'enterprises', safeEntId, 'stations'),
          where('ownerId', '==', uid),
          limit(100)
        )
      );
      existingDocsMap = new Map<string, Record<string, unknown>>();
      existingSnap.docs.forEach((d) => {
        existingDocsMap.set(d.id, d.data() as Record<string, unknown>);
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, collectionPath);
    }

    const updatedIds = new Set<string>(existingDocsMap.keys());
    // Persist only new or changed stations as individual writes (parallelized in chunks)
    // so each document gets its own full 1,000-expression security-rules evaluation budget
    const WRITE_CONCURRENCY = 6;

    for (let i = 0; i < entries.length; i += WRITE_CONCURRENCY) {
      const chunk = entries.slice(i, i + WRITE_CONCURRENCY);
      await Promise.all(
        chunk.map(async ([docId, sensorKey]) => {
          const docPath = `${collectionPath}/${docId}`;
          const ref = doc(db, 'users', uid, 'enterprises', safeEntId, 'stations', docId);
          const existingData = existingDocsMap.get(docId) ?? null;
          const isSelected = params.selectedSensors.includes(sensorKey);
          const threshold =
            params.preIrrigationThresholds[sensorKey] ?? DEFAULT_PRE_IRRIGATION_LEVEL;
          const label = params.sensorLabels[sensorKey];
          const cal = params.sensorCalibrations[sensorKey];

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

          if (existingData !== null && isStationPayloadUnchanged(payload, existingData)) {
            return;
          }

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
                    return;
                  }
                }
                throw createErr;
              }
            }
          } catch (error) {
            handleFirestoreError(
              error,
              existingData !== null ? OperationType.UPDATE : OperationType.CREATE,
              docPath
            );
          }
        })
      );
    }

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
