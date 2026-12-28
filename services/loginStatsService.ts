import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../firebase';

export const ADMIN_EMAILS = ['lashyn.aleksandr@gmail.com'] as const;

const LOGIN_TRACKING_SESSION_PREFIX = 'smart_irrigation_login_tracked_v1_';
const DEMO_FUNNEL_STORAGE_KEY = 'smart_irrigation_demo_funnel_v1';
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_DAY_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export type DemoFunnelEvent =
  | 'demo_visit'
  | 'demo_simulate'
  | 'demo_signup_click'
  | 'farm_created';

export interface DemoFunnelSummary {
  demoVisits: number;
  demoSimulations: number;
  demoSignupClicks: number;
  farmsCreated: number;
  lastUpdatedAtMs: number | null;
}

const EMPTY_DEMO_FUNNEL: DemoFunnelSummary = {
  demoVisits: 0,
  demoSimulations: 0,
  demoSignupClicks: 0,
  farmsCreated: 0,
  lastUpdatedAtMs: null,
};

export function getDemoFunnelSummary(): DemoFunnelSummary {
  try {
    const raw = localStorage.getItem(DEMO_FUNNEL_STORAGE_KEY);
    if (!raw) return { ...EMPTY_DEMO_FUNNEL };
    const parsed = JSON.parse(raw);
    return {
      demoVisits: typeof parsed?.demoVisits === 'number' && Number.isFinite(parsed.demoVisits) ? parsed.demoVisits : 0,
      demoSimulations:
        typeof parsed?.demoSimulations === 'number' && Number.isFinite(parsed.demoSimulations)
          ? parsed.demoSimulations
          : 0,
      demoSignupClicks:
        typeof parsed?.demoSignupClicks === 'number' && Number.isFinite(parsed.demoSignupClicks)
          ? parsed.demoSignupClicks
          : 0,
      farmsCreated:
        typeof parsed?.farmsCreated === 'number' && Number.isFinite(parsed.farmsCreated)
          ? parsed.farmsCreated
          : 0,
      lastUpdatedAtMs:
        typeof parsed?.lastUpdatedAtMs === 'number' && Number.isFinite(parsed.lastUpdatedAtMs)
          ? parsed.lastUpdatedAtMs
          : null,
    };
  } catch {
    return { ...EMPTY_DEMO_FUNNEL };
  }
}

/**
 * Privacy-safe, zero-PII local counter for demo mode exploration & conversion steps.
 * Never writes unauthenticated records to Firestore and excludes administrator accounts.
 */
export function recordDemoFunnelEvent(
  event: DemoFunnelEvent,
  userEmail?: string | null
): void {
  if (isAdminEmail(userEmail)) {
    return;
  }
  try {
    const current = getDemoFunnelSummary();
    const next: DemoFunnelSummary = {
      ...current,
      lastUpdatedAtMs: Date.now(),
    };
    switch (event) {
      case 'demo_visit':
        next.demoVisits += 1;
        break;
      case 'demo_simulate':
        next.demoSimulations += 1;
        break;
      case 'demo_signup_click':
        next.demoSignupClicks += 1;
        break;
      case 'farm_created':
        next.farmsCreated += 1;
        break;
    }
    localStorage.setItem(DEMO_FUNNEL_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or restricted context errors
  }
}

const MAX_DISPLAY_NAME_LENGTH = 120;
const MAX_EMAIL_LENGTH = 254;
const MAX_PHOTO_URL_LENGTH = 500;
const MAX_LOGIN_COUNT = 1_000_000;

export interface UniqueUserLoginRecord {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  loginCount: number;
  lastLoginDay: string;
  firstLoginAtMs: number;
  lastLoginAtMs: number;
}

export interface DailyUniqueLoginPoint {
  dayKey: string;
  label: string;
  uniqueUsers: number;
}

export interface LoginStatisticsSnapshot {
  totalUniqueUsers: number;
  activeToday: number;
  activeLast7Days: number;
  activeLast30Days: number;
  totalLogins: number;
  dailySeries: DailyUniqueLoginPoint[];
  users: UniqueUserLoginRecord[];
  loadedAtMs: number;
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return ADMIN_EMAILS.some((adminEmail) => adminEmail.toLowerCase() === normalized);
}

export function getLocalDayKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getOffsetDayKey(daysAgo: number, baseDate: Date = new Date()): string {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() - daysAgo);
  return getLocalDayKey(d);
}

function formatShortDayLabel(dayKey: string): string {
  const parts = dayKey.split('-');
  if (parts.length !== 3) return dayKey;
  return `${parts[2]}.${parts[1]}`;
}

function toTimestampMs(value: unknown): number {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    'toMillis' in value &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  return Date.now();
}

function sanitizeDisplayName(rawName: string | null | undefined, email: string): string {
  const fallback = email.split('@')[0] || 'User';
  const cleaned = (rawName || fallback).trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
  return cleaned.length > 0 ? cleaned : 'User';
}

function sanitizePhotoURL(rawUrl: string | null | undefined): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_PHOTO_URL_LENGTH) return undefined;
  return trimmed;
}

export function clearLoginTrackingSession(uid?: string): void {
  try {
    if (uid) {
      const prefix = `${LOGIN_TRACKING_SESSION_PREFIX}${uid}_`;
      const keysToRemove: string[] = [];
      for (let i = 0; i < sessionStorage.length; i += 1) {
        const key = sessionStorage.key(i);
        if (key && key.startsWith(prefix)) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((key) => sessionStorage.removeItem(key));
      return;
    }

    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(LOGIN_TRACKING_SESSION_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

/**
 * Records a verified user's login in /loginActivity/{uid} and /dailyLogins/{YYYY-MM-DD}_{uid}.
 * Deduplicated per browser tab session + day so page refreshes do not inflate login counts
 * or burn Firestore write quota.
 */
export async function recordUserLogin(user: User): Promise<void> {
  if (!user.emailVerified || !user.email || !VALID_ID_REGEX.test(user.uid)) {
    return;
  }

  const email = user.email.trim();
  if (email.length < 3 || email.length > MAX_EMAIL_LENGTH || !VALID_EMAIL_REGEX.test(email)) {
    return;
  }

  // Exclude administrator account visits from visitor login statistics
  if (isAdminEmail(email)) {
    return;
  }

  const dayKey = getLocalDayKey();
  if (!VALID_DAY_KEY_REGEX.test(dayKey)) {
    return;
  }

  const sessionKey = `${LOGIN_TRACKING_SESSION_PREFIX}${user.uid}_${dayKey}`;
  try {
    if (sessionStorage.getItem(sessionKey) === '1') {
      return;
    }
  } catch {
    // Continue if sessionStorage is unavailable
  }

  const displayName = sanitizeDisplayName(user.displayName, email);
  const photoURL = sanitizePhotoURL(user.photoURL);
  const activityPath = `loginActivity/${user.uid}`;
  const activityRef = doc(db, 'loginActivity', user.uid);

  try {
    const existingSnap = await getDoc(activityRef);
    if (!existingSnap.exists()) {
      const createPayload: Record<string, unknown> = {
        uid: user.uid,
        displayName,
        email,
        loginCount: 1,
        lastLoginDay: dayKey,
        firstLoginAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      };
      if (photoURL) {
        createPayload.photoURL = photoURL;
      }
      await setDoc(activityRef, createPayload);
    } else {
      const existingData = existingSnap.data();
      const rawCount =
        typeof existingData?.loginCount === 'number' && Number.isFinite(existingData.loginCount)
          ? Math.floor(existingData.loginCount)
          : 1;
      const nextCount = Math.min(MAX_LOGIN_COUNT, Math.max(1, rawCount) + 1);
      const updatePayload: Record<string, unknown> = {
        displayName,
        email,
        loginCount: nextCount,
        lastLoginDay: dayKey,
        lastLoginAt: serverTimestamp(),
      };
      if (photoURL) {
        updatePayload.photoURL = photoURL;
      }
      await updateDoc(activityRef, updatePayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, activityPath);
  }

  const dailyEntryId = `${dayKey}_${user.uid}`;
  if (VALID_ID_REGEX.test(dailyEntryId)) {
    const dailyPath = `dailyLogins/${dailyEntryId}`;
    const dailyRef = doc(db, 'dailyLogins', dailyEntryId);
    try {
      const dailySnap = await getDoc(dailyRef);
      if (!dailySnap.exists()) {
        await setDoc(dailyRef, {
          uid: user.uid,
          dayKey,
          loggedInAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, dailyPath);
    }
  }

  try {
    sessionStorage.setItem(sessionKey, '1');
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Admin-only bounded fetch of unique user login statistics.
 * Uses single-field queries and count aggregation for quota efficiency.
 */
export async function fetchLoginStatistics(daysWindow: number = 14): Promise<LoginStatisticsSnapshot> {
  const now = new Date();
  const todayKey = getLocalDayKey(now);
  const sevenDaysAgoKey = getOffsetDayKey(6, now);
  const thirtyDaysAgoKey = getOffsetDayKey(29, now);

  const activityCol = collection(db, 'loginActivity');
  const dailyCol = collection(db, 'dailyLogins');

  let totalUniqueUsers = 0;
  let excludedAdminCount = 0;
  const adminUids = new Set<string>();
  const users: UniqueUserLoginRecord[] = [];

  try {
    const [countSnap, usersSnap] = await Promise.all([
      getCountFromServer(activityCol),
      getDocs(query(activityCol, orderBy('lastLoginAt', 'desc'), limit(200))),
    ]);

    totalUniqueUsers = countSnap.data().count;

    usersSnap.forEach((docSnap) => {
      const data = docSnap.data();
      const uid = typeof data.uid === 'string' ? data.uid : docSnap.id;
      const email = typeof data.email === 'string' ? data.email : '';

      // Exclude administrator account from visitor statistics
      if (isAdminEmail(email)) {
        adminUids.add(uid);
        excludedAdminCount += 1;
        return;
      }

      const displayName = sanitizeDisplayName(
        typeof data.displayName === 'string' ? data.displayName : undefined,
        email || uid
      );
      const photoURL = sanitizePhotoURL(typeof data.photoURL === 'string' ? data.photoURL : undefined);
      const loginCount =
        typeof data.loginCount === 'number' && Number.isFinite(data.loginCount)
          ? Math.max(1, Math.floor(data.loginCount))
          : 1;
      const lastLoginDay =
        typeof data.lastLoginDay === 'string' && VALID_DAY_KEY_REGEX.test(data.lastLoginDay)
          ? data.lastLoginDay
          : todayKey;

      users.push({
        uid,
        displayName,
        email,
        photoURL,
        loginCount,
        lastLoginDay,
        firstLoginAtMs: toTimestampMs(data.firstLoginAt),
        lastLoginAtMs: toTimestampMs(data.lastLoginAt),
      });
    });

    totalUniqueUsers = Math.max(users.length, totalUniqueUsers - excludedAdminCount);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'loginActivity');
  }

  const dailyUniqueByDay = new Map<string, Set<string>>();
  const uniqueTodaySet = new Set<string>();
  const unique7DaysSet = new Set<string>();
  const unique30DaysSet = new Set<string>();

  try {
    const dailyQuery = query(dailyCol, where('dayKey', '>=', thirtyDaysAgoKey), limit(1000));
    const dailySnap = await getDocs(dailyQuery);

    dailySnap.forEach((docSnap) => {
      const data = docSnap.data();
      const dayKey = typeof data.dayKey === 'string' ? data.dayKey : '';
      const uid = typeof data.uid === 'string' ? data.uid : '';
      if (!VALID_DAY_KEY_REGEX.test(dayKey) || !uid || adminUids.has(uid)) return;

      let daySet = dailyUniqueByDay.get(dayKey);
      if (!daySet) {
        daySet = new Set<string>();
        dailyUniqueByDay.set(dayKey, daySet);
      }
      daySet.add(uid);

      if (dayKey >= thirtyDaysAgoKey) {
        unique30DaysSet.add(uid);
      }
      if (dayKey >= sevenDaysAgoKey) {
        unique7DaysSet.add(uid);
      }
      if (dayKey === todayKey) {
        uniqueTodaySet.add(uid);
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'dailyLogins');
  }

  // Fallback inclusion from loginActivity in case a recent user's lastLoginDay matches
  for (const user of users) {
    if (user.lastLoginDay === todayKey) {
      uniqueTodaySet.add(user.uid);
    }
    if (user.lastLoginDay >= sevenDaysAgoKey) {
      unique7DaysSet.add(user.uid);
    }
    if (user.lastLoginDay >= thirtyDaysAgoKey) {
      unique30DaysSet.add(user.uid);
    }
  }

  const clampedDays = Math.max(7, Math.min(30, daysWindow));
  const dailySeries: DailyUniqueLoginPoint[] = [];
  for (let i = clampedDays - 1; i >= 0; i -= 1) {
    const dayKey = getOffsetDayKey(i, now);
    const count = dailyUniqueByDay.get(dayKey)?.size ?? 0;
    dailySeries.push({
      dayKey,
      label: formatShortDayLabel(dayKey),
      uniqueUsers: count,
    });
  }

  const totalLogins = users.reduce((sum, item) => sum + item.loginCount, 0);

  return {
    totalUniqueUsers,
    activeToday: uniqueTodaySet.size,
    activeLast7Days: unique7DaysSet.size,
    activeLast30Days: unique30DaysSet.size,
    totalLogins,
    dailySeries,
    users,
    loadedAtMs: Date.now(),
  };
}
