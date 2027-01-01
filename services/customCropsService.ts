import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { CropDefinition } from '../types';
import { sanitizeCustomCropDefinition } from '../constants/crops';

const LOCAL_CUSTOM_CROPS_PREFIX = 'smart_irrigation_custom_crops_v1_';

const getLocalStorageKey = (scopeKey: string): string =>
  `${LOCAL_CUSTOM_CROPS_PREFIX}${scopeKey || 'demo'}`;

export const loadLocalCustomCrops = (scopeKey: string): CropDefinition[] => {
  try {
    const raw = localStorage.getItem(getLocalStorageKey(scopeKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: CropDefinition[] = [];
    const seen = new Set<string>();
    for (const item of parsed) {
      const clean = sanitizeCustomCropDefinition(item as Partial<CropDefinition>);
      if (!clean || seen.has(clean.id)) continue;
      seen.add(clean.id);
      result.push(clean);
    }
    return result;
  } catch {
    return [];
  }
};

export const saveLocalCustomCrops = (scopeKey: string, crops: CropDefinition[]): void => {
  try {
    const cleanList = crops
      .map((c) => sanitizeCustomCropDefinition(c))
      .filter((c): c is CropDefinition => c !== null);
    localStorage.setItem(getLocalStorageKey(scopeKey), JSON.stringify(cleanList));
  } catch {
    // Ignore storage quota or private-mode errors
  }
};

export const subscribeUserCustomCrops = (
  uid: string,
  onUpdate: (crops: CropDefinition[]) => void,
  onError?: (err: Error) => void
): Unsubscribe => {
  const path = `users/${uid}/customCrops`;
  const q = query(
    collection(db, 'users', uid, 'customCrops'),
    where('ownerId', '==', uid),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Array<{ crop: CropDefinition; createdMs: number }> = [];
      snapshot.docs.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        const clean = sanitizeCustomCropDefinition({
          id: typeof data.id === 'string' ? data.id : d.id,
          name: typeof data.name === 'string' ? data.name : '',
          baseP: typeof data.baseP === 'number' ? data.baseP : undefined,
          defaultVegetationDays:
            typeof data.defaultVegetationDays === 'number'
              ? data.defaultVegetationDays
              : undefined,
          defaultNurseryDays:
            typeof data.defaultNurseryDays === 'number' ? data.defaultNurseryDays : undefined,
          stageFractions: Array.isArray(data.stageFractions)
            ? (data.stageFractions as [number, number, number, number, number])
            : undefined,
          stages: Array.isArray(data.stages) ? (data.stages as CropDefinition['stages']) : undefined,
          isCustom: true,
        });
        if (!clean) return;
        const createdAt = data.createdAt as { toMillis?: () => number } | undefined;
        const createdMs =
          createdAt && typeof createdAt.toMillis === 'function' ? createdAt.toMillis() : 0;
        list.push({ crop: clean, createdMs });
      });

      list.sort((a, b) => a.createdMs - b.createdMs);
      const crops = list.map((item) => item.crop);
      saveLocalCustomCrops(uid, crops);
      onUpdate(crops);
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

export const saveUserCustomCrop = async (
  uid: string,
  input: Partial<CropDefinition>
): Promise<CropDefinition> => {
  const clean = sanitizeCustomCropDefinition(input);
  if (!clean) {
    throw new Error('Назва культури обов’язкова');
  }

  const path = `users/${uid}/customCrops/${clean.id}`;
  const ref = doc(db, 'users', uid, 'customCrops', clean.id);

  const stagePayload = clean.stages.map((s) => ({
    id: s.id,
    name: s.name,
    p: s.p,
    kc: s.kc,
    rootDepthCm: s.rootDepthCm,
  }));

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: clean.id,
        ownerId: uid,
        name: clean.name,
        baseP: clean.baseP,
        defaultVegetationDays: clean.defaultVegetationDays,
        defaultNurseryDays: clean.defaultNurseryDays,
        stageFractions: [...clean.stageFractions],
        stages: stagePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: clean.name,
        baseP: clean.baseP,
        defaultVegetationDays: clean.defaultVegetationDays,
        defaultNurseryDays: clean.defaultNurseryDays,
        stageFractions: [...clean.stageFractions],
        stages: stagePayload,
        updatedAt: serverTimestamp(),
      });
    }
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

export const deleteUserCustomCrop = async (uid: string, cropId: string): Promise<void> => {
  const cleanId = cropId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!cleanId) return;
  const path = `users/${uid}/customCrops/${cleanId}`;
  const ref = doc(db, 'users', uid, 'customCrops', cleanId);
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
};
