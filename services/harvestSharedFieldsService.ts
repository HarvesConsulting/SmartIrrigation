import {
  collection,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  sharedFieldsDb,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  CultivationType,
  SaveSharedFarmProfileInput,
  SaveSharedFieldPassportInput,
  SaveSharedFieldSeasonInput,
  SharedFarmProfile,
  SharedFieldLink,
  SharedFieldPassport,
  SharedFieldSeason,
} from '../types';
import { sortSharedFieldSeasonsDesc } from '../utils/harvestFieldMapping';

/**
 * ============================================================================
 * Harvest Consulting Shared Fields Database Service
 * ============================================================================
 * Connects directly to the shared named Firestore database (`sharedFieldsDb`)
 * in the same Firebase project (`harvest-management-513017`), reusing the exact
 * collections and validation contracts of Crop Protection (`Pesticides2`) and
 * Tomato Disease Forecaster:
 *   - `/farm_profiles/{farmId}`
 *   - `/fields/{fieldId}`
 *   - `/field_seasons/{seasonId}`
 *
 * SECURITY & COMPATIBILITY:
 * - Every query strictly filters by `where('ownerId', '==', uid)` and caps results with `limit(...)`.
 * - Every write strictly conforms to `Pesticides2`'s `isValidFarmProfile`, `isValidFieldPassport`,
 *   and `isValidFieldSeason` rules (`hasAll` + `hasOnly` + `serverTimestamp()`).
 * - Never writes in Demo Mode (callers guard `!isDemoMode && user`).
 * - Never deletes existing shared fields or historical seasons.
 */

export const SHARED_FARM_PROFILES_COLLECTION = 'farm_profiles';
export const SHARED_FIELDS_COLLECTION = 'fields';
export const SHARED_FIELD_SEASONS_COLLECTION = 'field_seasons';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const LOCAL_STATION_LINKS_PREFIX = 'smart_irrigation_shared_field_links_v1';
const LOCAL_ENTERPRISE_FARM_LINKS_PREFIX = 'smart_irrigation_shared_farm_links_v1';

const getTimestampMillis = (ts: unknown): number => {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (
    ts &&
    typeof ts === 'object' &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: unknown }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
};

export const isValidSharedEntityId = (id: unknown): id is string =>
  typeof id === 'string' && VALID_ID_REGEX.test(id.trim());

export const buildDefaultSharedFarmId = (uid: string): string => `farm_default_${uid}`;

export const detectDefaultTimezone = (): string => {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz.trim().length > 0 && tz.trim().length <= 64) {
      return tz.trim();
    }
  } catch {
    // Fallback
  }
  return 'Europe/Kyiv';
};

const generateUniqueEntityId = (prefix: string): string => {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
};

// ============================================================================
// Pure Sanitizers (Strictly matching Pesticides2 firestore.rules)
// ============================================================================

export function sanitizeSharedFarmInput(input: SaveSharedFarmProfileInput) {
  const farmName = String(input.farmName || '').trim().slice(0, 140);
  if (!farmName) {
    throw new Error('Назва господарства обов’язкова.');
  }
  const region = input.region ? String(input.region).trim().slice(0, 100) || undefined : undefined;
  const parsedArea =
    input.totalAreaHa !== undefined && input.totalAreaHa !== null
      ? Math.round(Number(input.totalAreaHa) * 1000) / 1000
      : undefined;
  const totalAreaHa =
    parsedArea !== undefined && Number.isFinite(parsedArea) && parsedArea > 0 && parsedArea <= 10_000_000
      ? parsedArea
      : undefined;
  const defaultPlotType =
    input.defaultPlotType === 'home' || input.defaultPlotType === 'field'
      ? input.defaultPlotType
      : undefined;
  const defaultAreaUnit =
    input.defaultAreaUnit === 'га' || input.defaultAreaUnit === 'соток'
      ? input.defaultAreaUnit
      : undefined;
  const notes = input.notes ? String(input.notes).trim().slice(0, 400) || undefined : undefined;
  const isDefault = typeof input.isDefault === 'boolean' ? input.isDefault : undefined;

  return {
    farmName,
    region,
    totalAreaHa,
    defaultPlotType,
    defaultAreaUnit,
    notes,
    isDefault,
  };
}

export function sanitizeSharedFieldInput(input: SaveSharedFieldPassportInput) {
  const farmId = String(input.farmId || '').trim();
  if (!isValidSharedEntityId(farmId)) {
    throw new Error('Оберіть дійсне господарство для паспорта поля.');
  }
  const fieldName = String(input.fieldName || '').trim().slice(0, 120);
  if (!fieldName) {
    throw new Error('Назва поля обов’язкова.');
  }
  const rawArea = Number(input.areaHa);
  const areaHa = Math.round(rawArea * 1000) / 1000;
  if (!Number.isFinite(areaHa) || areaHa <= 0 || areaHa > 1_000_000) {
    throw new Error('Площа поля (га) повинна бути більшою за 0.');
  }
  const country = (String(input.country || '').trim() || 'Україна').slice(0, 80);
  const region = input.region ? String(input.region).trim().slice(0, 100) || undefined : undefined;

  const hasLat = input.latitude !== undefined && input.latitude !== null && Number.isFinite(Number(input.latitude));
  const hasLng = input.longitude !== undefined && input.longitude !== null && Number.isFinite(Number(input.longitude));
  let latitude: number | undefined;
  let longitude: number | undefined;
  if (hasLat && hasLng) {
    const parsedLat = Math.round(Number(input.latitude) * 1_000_000) / 1_000_000;
    const parsedLng = Math.round(Number(input.longitude) * 1_000_000) / 1_000_000;
    if (parsedLat >= -90 && parsedLat <= 90 && parsedLng >= -180 && parsedLng <= 180) {
      latitude = parsedLat;
      longitude = parsedLng;
    }
  }

  const timezone = (String(input.timezone || '').trim() || detectDefaultTimezone()).slice(0, 64);
  const cultivationType: CultivationType =
    input.cultivationType === 'greenhouse' ? 'greenhouse' : 'open_field';
  const soilType = input.soilType ? String(input.soilType).trim().slice(0, 100) || undefined : undefined;
  const irrigationType = input.irrigationType
    ? String(input.irrigationType).trim().slice(0, 100) || undefined
    : undefined;

  return {
    farmId,
    fieldName,
    areaHa,
    country,
    region,
    latitude,
    longitude,
    timezone,
    cultivationType,
    soilType,
    irrigationType,
  };
}

export function sanitizeSharedSeasonInput(input: SaveSharedFieldSeasonInput) {
  const fieldId = String(input.fieldId || '').trim();
  if (!isValidSharedEntityId(fieldId)) {
    throw new Error('Потрібно вказати дійсний паспорт поля для сезону.');
  }
  const year = Math.round(Number(input.year));
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error('Рік сезону має бути в межах 2000–2100.');
  }
  const cropType = String(input.cropType || '').trim().slice(0, 80);
  if (!cropType) {
    throw new Error('Оберіть культуру для сезону.');
  }
  const hybridName = input.hybridName
    ? String(input.hybridName).trim().slice(0, 120) || undefined
    : undefined;
  const plantingDateRaw = input.plantingDate ? String(input.plantingDate).trim() : '';
  const plantingDate = ISO_DATE_REGEX.test(plantingDateRaw) ? plantingDateRaw : undefined;
  const harvestDateRaw = input.harvestDate ? String(input.harvestDate).trim() : '';
  const harvestDate = ISO_DATE_REGEX.test(harvestDateRaw) ? harvestDateRaw : undefined;
  const cropStage = input.cropStage
    ? String(input.cropStage).trim().slice(0, 100) || undefined
    : undefined;

  const rowSpacingCm =
    typeof input.rowSpacingCm === 'number' &&
    Number.isFinite(input.rowSpacingCm) &&
    input.rowSpacingCm > 0 &&
    input.rowSpacingCm <= 5000
      ? Math.round(input.rowSpacingCm * 10) / 10
      : undefined;

  const plantSpacingCm =
    typeof input.plantSpacingCm === 'number' &&
    Number.isFinite(input.plantSpacingCm) &&
    input.plantSpacingCm > 0 &&
    input.plantSpacingCm <= 5000
      ? Math.round(input.plantSpacingCm * 10) / 10
      : undefined;

  const plantDensity =
    typeof input.plantDensity === 'number' &&
    Number.isFinite(input.plantDensity) &&
    input.plantDensity > 0 &&
    input.plantDensity <= 100_000_000
      ? Math.round(input.plantDensity)
      : undefined;

  return {
    fieldId,
    year,
    cropType,
    hybridName,
    plantingDate,
    harvestDate,
    cropStage,
    rowSpacingCm,
    plantSpacingCm,
    plantDensity,
  };
}

// ============================================================================
// Live Subscriptions (Owner-Scoped, Quota-Bounded)
// ============================================================================

export function subscribeSharedFarms(
  uid: string,
  onUpdate: (farms: SharedFarmProfile[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(
    collection(sharedFieldsDb, SHARED_FARM_PROFILES_COLLECTION),
    where('ownerId', '==', uid),
    limit(50)
  );

  return onSnapshot(
    q,
    (snap) => {
      const list: SharedFarmProfile[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : uid,
          farmName: typeof data.farmName === 'string' ? data.farmName : 'Господарство',
          ...(typeof data.region === 'string' ? { region: data.region } : {}),
          ...(typeof data.totalAreaHa === 'number' ? { totalAreaHa: data.totalAreaHa } : {}),
          ...(data.defaultPlotType === 'home' || data.defaultPlotType === 'field'
            ? { defaultPlotType: data.defaultPlotType }
            : {}),
          ...(data.defaultAreaUnit === 'га' || data.defaultAreaUnit === 'соток'
            ? { defaultAreaUnit: data.defaultAreaUnit }
            : {}),
          ...(typeof data.notes === 'string' ? { notes: data.notes } : {}),
          ...(typeof data.isDefault === 'boolean' ? { isDefault: data.isDefault } : {}),
          createdAtMs: getTimestampMillis(data.createdAt),
          updatedAtMs: getTimestampMillis(data.updatedAt),
        };
      });
      list.sort((a, b) => {
        if (Boolean(b.isDefault) !== Boolean(a.isDefault)) return b.isDefault ? 1 : -1;
        return (a.createdAtMs || 0) - (b.createdAtMs || 0);
      });
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, SHARED_FARM_PROFILES_COLLECTION);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeSharedFields(
  uid: string,
  onUpdate: (fields: SharedFieldPassport[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(
    collection(sharedFieldsDb, SHARED_FIELDS_COLLECTION),
    where('ownerId', '==', uid),
    limit(200)
  );

  return onSnapshot(
    q,
    (snap) => {
      const list: SharedFieldPassport[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: typeof data.id === 'string' ? data.id : d.id,
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : uid,
          farmId: typeof data.farmId === 'string' ? data.farmId : buildDefaultSharedFarmId(uid),
          fieldName: typeof data.fieldName === 'string' ? data.fieldName : 'Поле',
          areaHa: typeof data.areaHa === 'number' && data.areaHa > 0 ? data.areaHa : 1,
          country: typeof data.country === 'string' ? data.country : 'Україна',
          ...(typeof data.region === 'string' ? { region: data.region } : {}),
          ...(typeof data.latitude === 'number' ? { latitude: data.latitude } : {}),
          ...(typeof data.longitude === 'number' ? { longitude: data.longitude } : {}),
          timezone: typeof data.timezone === 'string' ? data.timezone : 'Europe/Kyiv',
          cultivationType: data.cultivationType === 'greenhouse' ? 'greenhouse' : 'open_field',
          ...(typeof data.soilType === 'string' ? { soilType: data.soilType } : {}),
          ...(typeof data.irrigationType === 'string' ? { irrigationType: data.irrigationType } : {}),
          createdAtMs: getTimestampMillis(data.createdAt),
          updatedAtMs: getTimestampMillis(data.updatedAt),
        };
      });
      list.sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0));
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, SHARED_FIELDS_COLLECTION);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeSharedFieldSeasons(
  uid: string,
  onUpdate: (seasons: SharedFieldSeason[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const q = query(
    collection(sharedFieldsDb, SHARED_FIELD_SEASONS_COLLECTION),
    where('ownerId', '==', uid),
    limit(400)
  );

  return onSnapshot(
    q,
    (snap) => {
      const list: SharedFieldSeason[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          seasonId: typeof data.seasonId === 'string' ? data.seasonId : d.id,
          fieldId: typeof data.fieldId === 'string' ? data.fieldId : '',
          ownerId: typeof data.ownerId === 'string' ? data.ownerId : uid,
          year: typeof data.year === 'number' ? data.year : new Date().getFullYear(),
          cropType: typeof data.cropType === 'string' ? data.cropType : 'Томат',
          ...(typeof data.hybridName === 'string' ? { hybridName: data.hybridName } : {}),
          ...(typeof data.plantingDate === 'string' ? { plantingDate: data.plantingDate } : {}),
          ...(typeof data.harvestDate === 'string' ? { harvestDate: data.harvestDate } : {}),
          ...(typeof data.cropStage === 'string' ? { cropStage: data.cropStage } : {}),
          ...(typeof data.rowSpacingCm === 'number' ? { rowSpacingCm: data.rowSpacingCm } : {}),
          ...(typeof data.plantSpacingCm === 'number' ? { plantSpacingCm: data.plantSpacingCm } : {}),
          ...(typeof data.plantDensity === 'number' ? { plantDensity: data.plantDensity } : {}),
          createdAtMs: getTimestampMillis(data.createdAt),
          updatedAtMs: getTimestampMillis(data.updatedAt),
        };
      });
      onUpdate(sortSharedFieldSeasonsDesc(list));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, SHARED_FIELD_SEASONS_COLLECTION);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

// ============================================================================
// Write Operations (Farm Profile, Field Passport, Field Season)
// ============================================================================

export async function ensureDefaultSharedFarm(
  uid: string,
  defaultName = 'Моє господарство',
  region?: string
): Promise<SharedFarmProfile> {
  const farmId = buildDefaultSharedFarmId(uid);
  const path = `${SHARED_FARM_PROFILES_COLLECTION}/${farmId}`;
  const ref = doc(sharedFieldsDb, SHARED_FARM_PROFILES_COLLECTION, farmId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: farmId,
        ownerId: uid,
        farmName: typeof data.farmName === 'string' ? data.farmName : defaultName,
        ...(typeof data.region === 'string' ? { region: data.region } : {}),
        ...(typeof data.isDefault === 'boolean' ? { isDefault: data.isDefault } : {}),
        createdAtMs: getTimestampMillis(data.createdAt),
        updatedAtMs: getTimestampMillis(data.updatedAt),
      };
    }

    const clean = sanitizeSharedFarmInput({
      farmName: defaultName,
      region,
      defaultPlotType: 'field',
      defaultAreaUnit: 'га',
      isDefault: true,
    });

    const payload: Record<string, unknown> = {
      ownerId: uid,
      farmName: clean.farmName,
      defaultPlotType: clean.defaultPlotType || 'field',
      defaultAreaUnit: clean.defaultAreaUnit || 'га',
      isDefault: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      ...(clean.region ? { region: clean.region } : {}),
    };

    await setDoc(ref, payload);
    return {
      id: farmId,
      ownerId: uid,
      farmName: clean.farmName,
      region: clean.region,
      defaultPlotType: 'field',
      defaultAreaUnit: 'га',
      isDefault: true,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveSharedFarmProfile(
  uid: string,
  input: SaveSharedFarmProfileInput,
  existingFarmId?: string
): Promise<SharedFarmProfile> {
  const clean = sanitizeSharedFarmInput(input);
  const farmId =
    existingFarmId && isValidSharedEntityId(existingFarmId)
      ? existingFarmId
      : generateUniqueEntityId('farm');
  const path = `${SHARED_FARM_PROFILES_COLLECTION}/${farmId}`;
  const ref = doc(sharedFieldsDb, SHARED_FARM_PROFILES_COLLECTION, farmId);

  try {
    if (existingFarmId) {
      const patch: Record<string, unknown> = {
        farmName: clean.farmName,
        updatedAt: serverTimestamp(),
        region: clean.region ?? deleteField(),
        totalAreaHa: clean.totalAreaHa ?? deleteField(),
        defaultPlotType: clean.defaultPlotType ?? deleteField(),
        defaultAreaUnit: clean.defaultAreaUnit ?? deleteField(),
        notes: clean.notes ?? deleteField(),
        ...(clean.isDefault !== undefined ? { isDefault: clean.isDefault } : {}),
      };
      await updateDoc(ref, patch);
    } else {
      const payload: Record<string, unknown> = {
        ownerId: uid,
        farmName: clean.farmName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        ...(clean.region ? { region: clean.region } : {}),
        ...(clean.totalAreaHa !== undefined ? { totalAreaHa: clean.totalAreaHa } : {}),
        ...(clean.defaultPlotType ? { defaultPlotType: clean.defaultPlotType } : {}),
        ...(clean.defaultAreaUnit ? { defaultAreaUnit: clean.defaultAreaUnit } : {}),
        ...(clean.notes ? { notes: clean.notes } : {}),
        ...(clean.isDefault !== undefined ? { isDefault: clean.isDefault } : {}),
      };
      await setDoc(ref, payload);
    }

    return {
      id: farmId,
      ownerId: uid,
      farmName: clean.farmName,
      region: clean.region,
      totalAreaHa: clean.totalAreaHa,
      defaultPlotType: clean.defaultPlotType,
      defaultAreaUnit: clean.defaultAreaUnit,
      notes: clean.notes,
      isDefault: clean.isDefault,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, existingFarmId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveSharedFieldPassport(
  uid: string,
  input: SaveSharedFieldPassportInput,
  existingFieldId?: string
): Promise<SharedFieldPassport> {
  const clean = sanitizeSharedFieldInput(input);
  const fieldId =
    existingFieldId && isValidSharedEntityId(existingFieldId)
      ? existingFieldId
      : generateUniqueEntityId('field');
  const path = `${SHARED_FIELDS_COLLECTION}/${fieldId}`;
  const ref = doc(sharedFieldsDb, SHARED_FIELDS_COLLECTION, fieldId);

  try {
    if (existingFieldId) {
      const patch: Record<string, unknown> = {
        farmId: clean.farmId,
        fieldName: clean.fieldName,
        areaHa: clean.areaHa,
        country: clean.country,
        timezone: clean.timezone,
        cultivationType: clean.cultivationType,
        updatedAt: serverTimestamp(),
        region: clean.region ?? deleteField(),
        latitude: clean.latitude ?? deleteField(),
        longitude: clean.longitude ?? deleteField(),
        soilType: clean.soilType ?? deleteField(),
        irrigationType: clean.irrigationType ?? deleteField(),
      };
      await updateDoc(ref, patch);
    } else {
      const payload: Record<string, unknown> = {
        id: fieldId,
        ownerId: uid,
        farmId: clean.farmId,
        fieldName: clean.fieldName,
        areaHa: clean.areaHa,
        country: clean.country,
        timezone: clean.timezone,
        cultivationType: clean.cultivationType,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        ...(clean.region ? { region: clean.region } : {}),
        ...(clean.latitude !== undefined && clean.longitude !== undefined
          ? { latitude: clean.latitude, longitude: clean.longitude }
          : {}),
        ...(clean.soilType ? { soilType: clean.soilType } : {}),
        ...(clean.irrigationType ? { irrigationType: clean.irrigationType } : {}),
      };
      await setDoc(ref, payload);
    }

    return {
      id: fieldId,
      ownerId: uid,
      farmId: clean.farmId,
      fieldName: clean.fieldName,
      areaHa: clean.areaHa,
      country: clean.country,
      region: clean.region,
      latitude: clean.latitude,
      longitude: clean.longitude,
      timezone: clean.timezone,
      cultivationType: clean.cultivationType,
      soilType: clean.soilType,
      irrigationType: clean.irrigationType,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, existingFieldId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveSharedFieldSeason(
  uid: string,
  input: SaveSharedFieldSeasonInput,
  existingSeasonId?: string
): Promise<SharedFieldSeason> {
  const clean = sanitizeSharedSeasonInput(input);
  const seasonId =
    existingSeasonId && isValidSharedEntityId(existingSeasonId)
      ? existingSeasonId
      : generateUniqueEntityId('season');
  const path = `${SHARED_FIELD_SEASONS_COLLECTION}/${seasonId}`;
  const ref = doc(sharedFieldsDb, SHARED_FIELD_SEASONS_COLLECTION, seasonId);

  try {
    if (existingSeasonId) {
      const patch: Record<string, unknown> = {
        year: clean.year,
        cropType: clean.cropType,
        updatedAt: serverTimestamp(),
        hybridName: clean.hybridName ?? deleteField(),
        plantingDate: clean.plantingDate ?? deleteField(),
        harvestDate: clean.harvestDate ?? deleteField(),
        cropStage: clean.cropStage ?? deleteField(),
        rowSpacingCm: clean.rowSpacingCm ?? deleteField(),
        plantSpacingCm: clean.plantSpacingCm ?? deleteField(),
        plantDensity: clean.plantDensity ?? deleteField(),
      };
      await updateDoc(ref, patch);
    } else {
      const payload: Record<string, unknown> = {
        seasonId,
        fieldId: clean.fieldId,
        ownerId: uid,
        year: clean.year,
        cropType: clean.cropType,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        ...(clean.hybridName ? { hybridName: clean.hybridName } : {}),
        ...(clean.plantingDate ? { plantingDate: clean.plantingDate } : {}),
        ...(clean.harvestDate ? { harvestDate: clean.harvestDate } : {}),
        ...(clean.cropStage ? { cropStage: clean.cropStage } : {}),
        ...(clean.rowSpacingCm !== undefined ? { rowSpacingCm: clean.rowSpacingCm } : {}),
        ...(clean.plantSpacingCm !== undefined ? { plantSpacingCm: clean.plantSpacingCm } : {}),
        ...(clean.plantDensity !== undefined ? { plantDensity: clean.plantDensity } : {}),
      };
      await setDoc(ref, payload);
    }

    return {
      seasonId,
      fieldId: clean.fieldId,
      ownerId: uid,
      year: clean.year,
      cropType: clean.cropType,
      hybridName: clean.hybridName,
      plantingDate: clean.plantingDate,
      harvestDate: clean.harvestDate,
      cropStage: clean.cropStage,
      rowSpacingCm: clean.rowSpacingCm,
      plantSpacingCm: clean.plantSpacingCm,
      plantDensity: clean.plantDensity,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, existingSeasonId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

// ============================================================================
// Scoped Local Bridge Storage for Station <-> Shared Field Links
// Ensures zero link loss if Smart Irrigation's updated firestore.rules are pending review.
// ============================================================================

const buildStationLinksKey = (uid: string, enterpriseId: string) =>
  `${LOCAL_STATION_LINKS_PREFIX}:${uid}:${enterpriseId}`;

const buildEnterpriseFarmLinksKey = (uid: string) =>
  `${LOCAL_ENTERPRISE_FARM_LINKS_PREFIX}:${uid}`;

export function loadLocalStationSharedLinks(
  uid: string,
  enterpriseId: string
): Record<string, SharedFieldLink> {
  if (!uid || !enterpriseId) return {};
  try {
    const raw = localStorage.getItem(buildStationLinksKey(uid, enterpriseId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, SharedFieldLink>;
    if (!parsed || typeof parsed !== 'object') return {};
    const valid: Record<string, SharedFieldLink> = {};
    for (const [sensorKey, link] of Object.entries(parsed)) {
      if (
        link &&
        typeof link === 'object' &&
        isValidSharedEntityId(link.sharedFarmId) &&
        isValidSharedEntityId(link.sharedFieldId)
      ) {
        valid[sensorKey] = link;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

export function saveLocalStationSharedLinks(
  uid: string,
  enterpriseId: string,
  links: Record<string, SharedFieldLink | undefined>
): void {
  if (!uid || !enterpriseId) return;
  try {
    const clean: Record<string, SharedFieldLink> = {};
    for (const [sensorKey, link] of Object.entries(links)) {
      if (
        link &&
        isValidSharedEntityId(link.sharedFarmId) &&
        isValidSharedEntityId(link.sharedFieldId)
      ) {
        clean[sensorKey] = link;
      }
    }
    localStorage.setItem(buildStationLinksKey(uid, enterpriseId), JSON.stringify(clean));
  } catch {
    // Ignore storage quota / private mode
  }
}

export function loadLocalEnterpriseFarmLinks(uid: string): Record<string, string> {
  if (!uid) return {};
  try {
    const raw = localStorage.getItem(buildEnterpriseFarmLinksKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalEnterpriseFarmLink(
  uid: string,
  enterpriseId: string,
  sharedFarmId: string | undefined
): void {
  if (!uid || !enterpriseId) return;
  try {
    const current = loadLocalEnterpriseFarmLinks(uid);
    if (sharedFarmId && isValidSharedEntityId(sharedFarmId)) {
      current[enterpriseId] = sharedFarmId;
    } else {
      delete current[enterpriseId];
    }
    localStorage.setItem(buildEnterpriseFarmLinksKey(uid), JSON.stringify(current));
  } catch {
    // Ignore storage quota / private mode
  }
}
