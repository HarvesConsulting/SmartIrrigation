import React, { useState, useCallback, useEffect, useMemo, useRef, startTransition } from 'react';
import { AudioLines, Building2, CalendarClock, Droplets, AlertTriangle, RefreshCw, Sparkles, Thermometer, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  getRecentSheetData,
  getSheetDateBounds,
  getSheetDataForDateRange,
  getSheetFullHistoryData,
  isAbortError,
  pivotRawSheetRows,
  prepareMultiSensorChartData,
  RECENT_SHEET_ROW_LIMIT,
  type SheetDateBounds,
} from './services/googleSheetsService';
import {
  classifyWeatherAgeState,
  fetchET0Data,
  fetchHistoricalDailyAirTemps,
  validateWeatherData,
  ETData,
  type HistoricalAirTempData,
} from './services/weatherService';
import { DEFAULT_ENTERPRISE, DEFAULT_SHEET_ID } from './services/enterpriseService';
import {
  subscribeUserEnterprises,
  saveUserEnterprise,
  deleteUserEnterprise,
  subscribeEnterpriseStations,
  saveEnterpriseStations,
  updateUserPreferences,
  hasLocalLegacyData,
  importLocalLegacyDataToUser,
  type ConfigSetupMode,
  type UserProfileData,
} from './services/userFirestoreService';
import type {
  SheetRow,
  MultiSensorChartDataPoint,
  EnterpriseConfig,
  SensorCalibration,
  IrrigationForecastResult,
  IrrigationRecommendationResult,
  SectorIrrigationSummary,
  MoistureEvaluation,
  SparklinePoint,
  SharedFarmProfile,
  SharedFieldPassport,
  SharedFieldSeason,
  CropDefinition,
} from './types';
import {
  getCustomCrops,
  sanitizeCustomCropDefinition,
  setCustomCrops as syncCustomCropsRegistry,
} from './constants/crops';
import {
  deleteUserCustomCrop,
  loadLocalCustomCrops,
  saveLocalCustomCrops,
  saveUserCustomCrop,
  subscribeUserCustomCrops,
} from './services/customCropsService';
import {
  ensureDefaultSharedFarm,
  saveSharedFarmProfile,
  saveSharedFieldPassport,
  saveSharedFieldSeason,
  subscribeSharedFarms,
  subscribeSharedFields,
  subscribeSharedFieldSeasons,
} from './services/harvestSharedFieldsService';
import {
  applySharedFieldToStationConfig,
  extractSharedUpdatesFromStation,
  pickPreferredSeasonForField,
} from './utils/harvestFieldMapping';
import type {
  CreateSharedFieldRequest,
  CreateSharedSeasonRequest,
} from './components/SharedFieldPicker';
import SoilMoistureChart from './components/SoilMoistureChart';
import TemperatureChart from './components/TemperatureChart';
import IrrigationForecastPanel from './components/IrrigationForecastPanel';
import Loader from './components/Loader';
import Controls from './components/Controls';
import CurrentStatus from './components/CurrentStatus';
import InstructionsModal from './components/InstructionsModal';
import EnterpriseModal from './components/EnterpriseModal';
import ConfigurationModal, { ConfigSavePayload, type WizardStep } from './components/ConfigurationModal';
import QuickSetupWizard from './components/QuickSetupWizard';
import TimeRangePicker, {
  formatCustomRangeShort,
  toLocalDateInputValue,
  type DateBounds,
} from './components/TimeRangePicker';
import LoginScreen from './components/LoginScreen';
import UserProfileMenu from './components/UserProfileMenu';
import LoginStatsModal from './components/LoginStatsModal';
import EmptyFarmOnboarding from './components/EmptyFarmOnboarding';
import DashboardGuide, { DASHBOARD_GUIDE_STORAGE_KEY } from './components/DashboardGuide';
import DemoIrrigationSimulator from './components/DemoIrrigationSimulator';
import DemoProductInfoCard from './components/DemoProductInfoCard';
import VoiceAssistant from './components/VoiceAssistant';
import TechnicalDiagnosticsView from './components/TechnicalDiagnosticsView';
import TopBarMoistureMonitor, { type HoveredGaugeMonitorPayload } from './components/TopBarMoistureMonitor';
import { isAdminEmail, recordDemoFunnelEvent } from './services/loginStatsService';
import {
  applySimulatedIrrigationToDemoRows,
  createInitialDemoFarmBundle,
  DEMO_FARM_ENTERPRISE,
  DEMO_FARM_LOCATION,
  DEMO_REFERENCE_NOW_MS,
  type DemoSimulatedIrrigationEvent,
} from './services/demoFarmService';
import { DEFAULT_PRE_IRRIGATION_LEVEL } from './constants/irrigation';
import {
  buildQuickSetupDraftFromStation,
  clearQuickSetupDraft,
  detectUnconfiguredStations,
  findAnyUnfinishedDraftForEnterprise,
  isAutoSetupDismissed,
  markAutoSetupDismissed,
  type QuickSetupDraft,
  type QuickSetupStep,
} from './utils/quickSetupHelper';
import {
  evaluateMoisture,
  DEFAULT_ENTERPRISE_STATION_CALIBRATIONS,
  createDefaultStationCalibration,
  extractStationId,
} from './utils/moistureModel';
import {
  evaluateIrrigationDecision,
  getStationPriorityRank,
  matchesOverviewFilter,
  type FarmOverviewFilter,
  type StationSortMode,
} from './utils/irrigationDecision';
import {
  calculateDailyEtc,
  computeIrrigationForecast,
  computeTodayHourlyRemainder,
  resolveFieldLocalDateTime,
  resolveStationAgronomics,
  type DynamicThresholdContext,
} from './utils/waterBalance';
import {
  aggregateSectorIrrigationSummaries,
  computeIrrigationRecommendation,
} from './utils/irrigationCalculator';
import {
  BATTERY_CORRECTION,
  BATTERY_DISCONNECT_TIMEOUT_MS,
  evaluateStationBattery,
} from './utils/batteryUtils';
import { useLanguage, LanguageSwitcher } from './contexts/LanguageContext';
import { useAuth } from './contexts/AuthContext';
import {
  formatLocalizedSensorTitle,
  formatLocalizedSensorShort,
  getLocalizedEnterpriseName,
  translateAppError,
} from './utils/i18nHelpers';

const COLORS = ['#3b82f6', '#10b981', '#8b5cf6', '#f97316', '#ec4899', '#06b6d4'];
const REFRESH_INTERVAL = 5 * 60 * 1000; // 5 хвилин у мілісекундах
const THEME_KEY = 'theme_v1';
const CONFIG_SETUP_MODE_KEY_PREFIX = 'smart_irrigation_config_setup_mode_v1_';

function loadLocalConfigSetupMode(scopeKey: string): ConfigSetupMode {
  try {
    const raw = localStorage.getItem(`${CONFIG_SETUP_MODE_KEY_PREFIX}${scopeKey}`);
    if (raw === 'pro' || raw === 'quick') return raw;
  } catch {
    // Ignore storage access failures in private/restricted browser modes
  }
  return 'quick';
}

function saveLocalConfigSetupMode(scopeKey: string, mode: ConfigSetupMode): void {
  try {
    localStorage.setItem(`${CONFIG_SETUP_MODE_KEY_PREFIX}${scopeKey}`, mode);
  } catch {
    // Ignore storage quota/access failures
  }
}

export type TimeRange = '24h' | '7d' | 'all' | 'custom';
export interface CustomDateRange {
  startDate: string; // YYYY-MM-DD (local)
  endDate: string;   // YYYY-MM-DD (local)
}
export type ZoomDomain = { x1: number; x2: number } | null;

const parseLocalDateBoundsMs = (range: CustomDateRange): { startMs: number; endMs: number } | null => {
  const sParts = range.startDate.split('-').map(Number);
  const eParts = range.endDate.split('-').map(Number);
  if (sParts.length !== 3 || eParts.length !== 3) return null;
  const [sy, sm, sd] = sParts;
  const [ey, em, ed] = eParts;
  if (!sy || !sm || !sd || !ey || !em || !ed) return null;
  const startMs = new Date(sy, sm - 1, sd, 0, 0, 0, 0).getTime();
  const endMs = new Date(ey, em - 1, ed, 23, 59, 59, 999).getTime();
  if (isNaN(startMs) || isNaN(endMs)) return null;
  return startMs <= endMs
    ? { startMs, endMs }
    : {
        startMs: new Date(ey, em - 1, ed, 0, 0, 0, 0).getTime(),
        endMs: new Date(sy, sm - 1, sd, 23, 59, 59, 999).getTime(),
      };
};

const buildNormalizedChartData = (
  rows: SheetRow[],
  dateCol: string,
  sensorCols: string[]
): MultiSensorChartDataPoint[] => {
  if (!rows.length || !dateCol) return [];

  const rawChartData = prepareMultiSensorChartData(rows, dateCol, sensorCols);
  if (!rawChartData.length) return [];

  const sampleKeys = new Set<string>();
  const sampleStep = Math.max(1, Math.floor(rawChartData.length / 20));
  for (let i = 0; i < rawChartData.length; i += sampleStep) {
    Object.keys(rawChartData[i]).forEach((k) => sampleKeys.add(k));
  }
  Object.keys(rawChartData[rawChartData.length - 1]).forEach((k) => sampleKeys.add(k));
  const allKeys = Array.from(sampleKeys);

  const tempColBySensor: Record<string, string | undefined> = {};
  sensorCols.forEach((sensor) => {
    const exactKey = `temp_${sensor}`;
    if (sampleKeys.has(exactKey)) {
      tempColBySensor[sensor] = exactKey;
      return;
    }
    const sensorNum = sensor.match(/\d+/)?.[0];
    tempColBySensor[sensor] = allKeys.find((c) => {
      const lower = c.toLowerCase();
      const isTemp = lower.includes('темпер') || lower.startsWith('temp_');
      if (!isTemp) return false;
      if (sensorNum) return c.includes(sensorNum);
      return true;
    });
  });

  return rawChartData.map((point) => {
    let enriched: MultiSensorChartDataPoint | null = null;
    for (let i = 0; i < sensorCols.length; i++) {
      const sensor = sensorCols[i];
      const tempCol = tempColBySensor[sensor];
      if (tempCol && point[tempCol] !== undefined && point[tempCol] !== null && point[tempCol] !== '') {
        const rawTemp = point[tempCol];
        const tempVal = typeof rawTemp === 'number' ? rawTemp : Number(String(rawTemp).replace(',', '.'));
        const normalized = isNaN(tempVal) ? null : tempVal;
        if (point[`temp_${sensor}`] !== normalized) {
          if (!enriched) enriched = { ...point };
          enriched[`temp_${sensor}`] = normalized;
        }
      }
    }
    return enriched || point;
  });
};

export interface LocationState {
  lat: number;
  lon: number;
  label: string;
}

const DEFAULT_LOCATION: LocationState = { lat: 51.6578, lon: 24.5264, label: 'Ратне' };

const DEMO_PROFILE: UserProfileData = {
  uid: 'demo',
  email: '',
  displayName: 'Demo',
  activeEnterpriseId: DEMO_FARM_ENTERPRISE.id,
  locationLat: DEMO_FARM_LOCATION.lat,
  locationLon: DEMO_FARM_LOCATION.lon,
  locationLabel: DEMO_FARM_LOCATION.label,
  timeRange: '24h',
};

interface AuthenticatedDashboardProps {
  user: User | null;
  profile: UserProfileData;
  isDemoMode?: boolean;
}

const AuthenticatedDashboard: React.FC<AuthenticatedDashboardProps> = ({
  user,
  profile,
  isDemoMode = false,
}) => {
  const { lang, setLang, t } = useLanguage();
  const { signInWithGoogle, authLoading } = useAuth();

  const initialDemoBundle = useMemo(
    () => (isDemoMode ? createInitialDemoFarmBundle() : null),
    [isDemoMode]
  );

  const [enterprises, setEnterprises] = useState<EnterpriseConfig[]>(() =>
    isDemoMode && initialDemoBundle ? [initialDemoBundle.enterprise] : []
  );
  const [enterprisesLoaded, setEnterprisesLoaded] = useState<boolean>(() => isDemoMode);
  const [activeEnterpriseId, setActiveEnterpriseId] = useState<string>(() =>
    isDemoMode && initialDemoBundle
      ? initialDemoBundle.enterprise.id
      : profile.activeEnterpriseId || ''
  );
  const [enterpriseModalInitialMode, setEnterpriseModalInitialMode] = useState<'list' | 'form'>('list');
  const [isLoginStatsOpen, setIsLoginStatsOpen] = useState<boolean>(false);
  const canViewLoginStats = !isDemoMode && isAdminEmail(user?.email);
  const [hoveredGaugeMonitor, setHoveredGaugeMonitor] = useState<HoveredGaugeMonitorPayload | null>(null);
  const [pinnedGaugeMonitor, setPinnedGaugeMonitor] = useState<HoveredGaugeMonitorPayload | null>(null);
  const [isOnboardingBusy, setIsOnboardingBusy] = useState<boolean>(false);
  const [isAutoBindingBrowserData, setIsAutoBindingBrowserData] = useState<boolean>(false);

  // Harvest Consulting Ecosystem Shared Fields (disabled completely in Demo Mode)
  const [sharedFarms, setSharedFarms] = useState<SharedFarmProfile[]>([]);
  const [sharedFields, setSharedFields] = useState<SharedFieldPassport[]>([]);
  const [sharedSeasons, setSharedSeasons] = useState<SharedFieldSeason[]>([]);
  const [sharedSyncUnavailable, setSharedSyncUnavailable] = useState<boolean>(false);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const existingStationDocIdsRef = useRef<Set<string>>(new Set());
  const [existingStationDocIds, setExistingStationDocIds] = useState<Set<string>>(() => new Set());
  const [stationsBundleLoadedFor, setStationsBundleLoadedFor] = useState<string | null>(() =>
    isDemoMode && initialDemoBundle ? initialDemoBundle.enterprise.id : null
  );
  const stationsLoadedForRef = useRef<string | null>(
    isDemoMode && initialDemoBundle ? initialDemoBundle.enterprise.id : null
  );
  const sensorColumnsRef = useRef<string[]>(
    isDemoMode && initialDemoBundle ? [...initialDemoBundle.sensorColumns] : []
  );
  const hasSyncedInitialLangRef = useRef<boolean>(false);
  const autoBindAttemptedRef = useRef<boolean>(false);
  const autoSetupTriggeredForRef = useRef<string | null>(null);
  const prevLangRef = useRef(lang);

  const activeEnterprise = useMemo<EnterpriseConfig | null>(
    () => enterprises.find((e) => e.id === activeEnterpriseId) || enterprises[0] || null,
    [enterprises, activeEnterpriseId]
  );

  const [data, setData] = useState<SheetRow[]>(() =>
    isDemoMode && initialDemoBundle ? initialDemoBundle.rows : []
  );
  const [sensorColumns, setSensorColumns] = useState<string[]>(() =>
    isDemoMode && initialDemoBundle ? [...initialDemoBundle.sensorColumns] : []
  );
  const [dateColumn, setDateColumn] = useState<string>(() =>
    isDemoMode && initialDemoBundle ? initialDemoBundle.dateCol : ''
  );
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [sheetDateBounds, setSheetDateBounds] = useState<SheetDateBounds | null>(() =>
    isDemoMode && initialDemoBundle ? initialDemoBundle.dateBounds : null
  );
  const [historicalWideData, setHistoricalWideData] = useState<{ rows: SheetRow[]; dateCol: string } | null>(null);
  const [isPeriodLoading, setIsPeriodLoading] = useState<boolean>(false);
  const historicalCacheRef = useRef<Map<string, { rows: SheetRow[]; dateCol: string }>>(new Map());
  const rawRowCountRef = useRef<number>(
    isDemoMode && initialDemoBundle ? initialDemoBundle.rows.length : 0
  );
  const fetchAbortRef = useRef<AbortController | null>(null);
  const hasLoadedDataRef = useRef<boolean>(Boolean(isDemoMode && initialDemoBundle));
  const lastFetchTimeRef = useRef<number>(isDemoMode ? DEMO_REFERENCE_NOW_MS : 0);

  const [selectedSensors, setSelectedSensors] = useState<string[]>(() =>
    isDemoMode && initialDemoBundle ? [...initialDemoBundle.sensorColumns] : []
  );
  const [overviewFilter, setOverviewFilter] = useState<FarmOverviewFilter>('all');
  const [sortMode, setSortMode] = useState<StationSortMode>(() => {
    try {
      const saved = localStorage.getItem('smart_irrigation_sort_mode_v1');
      if (saved === 'priority' || saved === 'default') return saved;
    } catch {
      // Ignore storage access failures
    }
    return 'priority';
  });
  const handleToggleSortMode = useCallback(() => {
    setSortMode((prev) => {
      const next: StationSortMode = prev === 'priority' ? 'default' : 'priority';
      try {
        localStorage.setItem('smart_irrigation_sort_mode_v1', next);
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }, []);
  const [timeRange, setTimeRange] = useState<TimeRange>(() => profile.timeRange || '24h');
  const [customDateRange, setCustomDateRange] = useState<CustomDateRange | null>(null);
  const [preIrrigationThresholds, setPreIrrigationThresholds] = useState<Record<string, number>>(() =>
    isDemoMode && initialDemoBundle ? { ...initialDemoBundle.preIrrigationThresholds } : {}
  );
  const [sensorLabels, setSensorLabels] = useState<Record<string, string>>(() =>
    isDemoMode && initialDemoBundle ? { ...initialDemoBundle.sensorLabels } : {}
  );
  const [sensorCalibrations, setSensorCalibrations] = useState<Record<string, SensorCalibration>>(() =>
    isDemoMode && initialDemoBundle ? { ...initialDemoBundle.sensorCalibrations } : {}
  );
  const customCropsScopeKey = isDemoMode || !user ? 'demo' : user.uid;
  const [customCrops, setCustomCropsState] = useState<CropDefinition[]>(() => {
    const initial = loadLocalCustomCrops(isDemoMode || !user ? 'demo' : user.uid);
    syncCustomCropsRegistry(initial);
    return initial;
  });
  // Keep global synchronous crop registry aligned with React state before downstream memos compute
  syncCustomCropsRegistry(customCrops);
  const [demoSimulatedEvents, setDemoSimulatedEvents] = useState<
    Record<string, DemoSimulatedIrrigationEvent>
  >({});
  const [demoSimulatedTotalCount, setDemoSimulatedTotalCount] = useState<number>(0);
  const [demoConfigModified, setDemoConfigModified] = useState<boolean>(false);
  const [isDashboardGuideOpen, setIsDashboardGuideOpen] = useState<boolean>(false);
  const [isVoiceAssistantOpen, setIsVoiceAssistantOpen] = useState<boolean>(false);
  const [isDiagnosticsView, setIsDiagnosticsView] = useState<boolean>(false);
  const hasAutoOpenedGuideRef = useRef<boolean>(false);

  const [location, setLocation] = useState<LocationState>(() => {
    if (isDemoMode) {
      return DEMO_FARM_LOCATION;
    }
    if (
      typeof profile.locationLat === 'number' &&
      typeof profile.locationLon === 'number' &&
      profile.locationLabel
    ) {
      return {
        lat: profile.locationLat,
        lon: profile.locationLon,
        label: profile.locationLabel,
      };
    }
    return DEFAULT_LOCATION;
  });

  const [zoomDomain, setZoomDomain] = useState<ZoomDomain>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(() =>
    isDemoMode ? new Date(DEMO_REFERENCE_NOW_MS) : null
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [etData, setEtData] = useState<ETData | null>(() =>
    isDemoMode && initialDemoBundle ? initialDemoBundle.weather : null
  );
  const [stationWeatherCache, setStationWeatherCache] = useState<Record<string, ETData>>({});
  const [historicalAirTempCache, setHistoricalAirTempCache] = useState<
    Record<string, HistoricalAirTempData>
  >({});
  const [, setIsWeatherLoading] = useState(false);
  const [isInstructionsOpen, setIsInstructionsOpen] = useState(false);
  const [isEnterpriseModalOpen, setIsEnterpriseModalOpen] = useState(false);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [configTarget, setConfigTarget] = useState<{ sensor: string | null; step: WizardStep }>({
    sensor: null,
    step: 1,
  });
  const [proDraftOverride, setProDraftOverride] = useState<ConfigSavePayload | null>(null);
  const [isQuickSetupOpen, setIsQuickSetupOpen] = useState(false);
  const [quickSetupInitialSensor, setQuickSetupInitialSensor] = useState<string | null>(null);
  const [quickSetupInitialStep, setQuickSetupInitialStep] = useState<QuickSetupStep | null>(null);
  const [quickSetupResumeDraft, setQuickSetupResumeDraft] = useState<QuickSetupDraft | null>(null);
  const [quickSetupBaseBundle, setQuickSetupBaseBundle] = useState<ConfigSavePayload | null>(null);
  const [draftVersion, setDraftVersion] = useState(0);
  const [dismissedUnconfiguredBanner, setDismissedUnconfiguredBanner] = useState(false);

  const configSetupModeScopeKey = isDemoMode || !user ? 'demo' : user.uid;
  const [configSetupMode, setConfigSetupMode] = useState<ConfigSetupMode>(() => {
    if (!isDemoMode && user && (profile.configSetupMode === 'quick' || profile.configSetupMode === 'pro')) {
      return profile.configSetupMode;
    }
    return loadLocalConfigSetupMode(isDemoMode || !user ? 'demo' : user.uid);
  });

  useEffect(() => {
    if (!isDemoMode && user && (profile.configSetupMode === 'quick' || profile.configSetupMode === 'pro')) {
      setConfigSetupMode(profile.configSetupMode);
      saveLocalConfigSetupMode(configSetupModeScopeKey, profile.configSetupMode);
      return;
    }
    setConfigSetupMode(loadLocalConfigSetupMode(configSetupModeScopeKey));
  }, [isDemoMode, user, profile.configSetupMode, configSetupModeScopeKey]);

  const persistConfigSetupMode = useCallback(
    (nextMode: ConfigSetupMode) => {
      setConfigSetupMode(nextMode);
      saveLocalConfigSetupMode(configSetupModeScopeKey, nextMode);
      if (!isDemoMode && user) {
        updateUserPreferences(user.uid, { configSetupMode: nextMode }).catch((err) => {
          console.error('Failed to sync configuration mode preference:', err);
        });
      }
    },
    [configSetupModeScopeKey, isDemoMode, user]
  );

  const handleOpenConfigModal = useCallback((sensor: string | null = null, step: WizardStep = 1) => {
    setProDraftOverride(null);
    setConfigTarget({ sensor, step });
    setIsConfigModalOpen(true);
  }, []);

  const handleOpenQuickSetup = useCallback(
    (
      sensor: string | null = null,
      resume: QuickSetupDraft | null = null,
      initialStep: QuickSetupStep | null = null
    ) => {
      setQuickSetupBaseBundle(null);
      setQuickSetupInitialSensor(sensor);
      setQuickSetupInitialStep(initialStep);
      setQuickSetupResumeDraft(resume);
      setIsQuickSetupOpen(true);
    },
    []
  );

  const handleSwitchQuickToPro = useCallback(
    (mergedDraft: ConfigSavePayload, focusSensor: string, step: WizardStep = 1) => {
      persistConfigSetupMode('pro');
      setIsQuickSetupOpen(false);
      setQuickSetupInitialStep(null);
      setProDraftOverride(mergedDraft);
      setConfigTarget({ sensor: focusSensor || null, step });
      setIsConfigModalOpen(true);
    },
    [persistConfigSetupMode]
  );

  const handleSwitchProToQuick = useCallback(
    (currentProDraft: ConfigSavePayload, currentSensor: string) => {
      persistConfigSetupMode('quick');
      const targetSensor = currentSensor || sensorColumnsRef.current[0] || '';
      const nextQuickDraft = targetSensor
        ? buildQuickSetupDraftFromStation({
            sensorKey: targetSensor,
            calibration: currentProDraft.sensorCalibrations[targetSensor],
            label: currentProDraft.sensorLabels[targetSensor],
            enterpriseLocation: location,
          })
        : null;
      setIsConfigModalOpen(false);
      setProDraftOverride(null);
      setQuickSetupBaseBundle(currentProDraft);
      setQuickSetupInitialSensor(targetSensor || null);
      setQuickSetupInitialStep(null);
      setQuickSetupResumeDraft(nextQuickDraft);
      setIsQuickSetupOpen(true);
    },
    [location, persistConfigSetupMode]
  );
  const [isChartView, setIsChartView] = useState(false);
  const [chartViewMode, setChartViewMode] = useState<'forecast' | 'moisture' | 'temperature'>('forecast');
  const [forecastFocusSensor, setForecastFocusSensor] = useState<string | null>(null);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved !== null) return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const hasLegacyData = useMemo(() => hasLocalLegacyData(), []);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem(THEME_KEY, 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem(THEME_KEY, 'light');
    }
  }, [isDarkMode]);

  // Apply stored language preference once on mount
  useEffect(() => {
    if (isDemoMode || !user) return;
    if (!hasSyncedInitialLangRef.current) {
      hasSyncedInitialLangRef.current = true;
      if (profile.language && profile.language !== lang) {
        prevLangRef.current = profile.language;
        setLang(profile.language);
      }
      return;
    }
    if (prevLangRef.current !== lang) {
      prevLangRef.current = lang;
      updateUserPreferences(user.uid, { language: lang }).catch((err) => {
        console.error('Failed to sync language preference:', err);
      });
    }
  }, [isDemoMode, lang, profile.language, setLang, user]);

  // Subscribe to this user's private enterprises collection (skipped in demo mode)
  useEffect(() => {
    if (isDemoMode || !user) {
      setEnterprises((prev) => (prev.length > 0 ? prev : [DEMO_FARM_ENTERPRISE]));
      setEnterprisesLoaded(true);
      setFirestoreError(null);
      return;
    }
    setEnterprisesLoaded(false);
    setFirestoreError(null);
    const unsubscribe = subscribeUserEnterprises(
      user.uid,
      (list) => {
        setEnterprises(list);
        setEnterprisesLoaded(true);
        setActiveEnterpriseId((prev) => {
          if (prev && list.some((e) => e.id === prev)) return prev;
          if (profile.activeEnterpriseId && list.some((e) => e.id === profile.activeEnterpriseId)) {
            return profile.activeEnterpriseId;
          }
          return list[0]?.id || '';
        });
      },
      (err) => {
        console.error('Failed to subscribe to user enterprises:', err);
        setFirestoreError(err.message);
        setEnterprisesLoaded(true);
      }
    );
    return unsubscribe;
  }, [isDemoMode, user, profile.activeEnterpriseId]);

  // Subscribe to this user's custom crops (localStorage in demo mode, Firestore + local cache when signed in)
  useEffect(() => {
    const cached = loadLocalCustomCrops(customCropsScopeKey);
    syncCustomCropsRegistry(cached);
    setCustomCropsState(cached);

    if (isDemoMode || !user) {
      return;
    }

    const unsubscribe = subscribeUserCustomCrops(
      user.uid,
      (list) => {
        syncCustomCropsRegistry(list);
        setCustomCropsState(list);
      },
      (err) => {
        console.warn('Failed to subscribe to user custom crops:', err);
      }
    );
    return unsubscribe;
  }, [isDemoMode, user, customCropsScopeKey]);

  const handleSaveCustomCrop = useCallback(
    async (draft: Partial<CropDefinition>): Promise<CropDefinition> => {
      const sanitized = sanitizeCustomCropDefinition(draft);
      if (!sanitized) {
        throw new Error('Введіть коректну назву культури');
      }

      const saved =
        !isDemoMode && user
          ? await saveUserCustomCrop(user.uid, sanitized)
          : sanitized;

      const existing = getCustomCrops();
      const exists = existing.some((c) => c.id === saved.id);
      const next = exists
        ? existing.map((c) => (c.id === saved.id ? saved : c))
        : [...existing, saved];
      syncCustomCropsRegistry(next);
      saveLocalCustomCrops(customCropsScopeKey, next);
      setCustomCropsState(next);
      return saved;
    },
    [isDemoMode, user, customCropsScopeKey]
  );

  const handleDeleteCustomCrop = useCallback(
    async (cropId: string): Promise<void> => {
      if (!isDemoMode && user) {
        await deleteUserCustomCrop(user.uid, cropId);
      }
      const next = getCustomCrops().filter((c) => c.id !== cropId);
      syncCustomCropsRegistry(next);
      saveLocalCustomCrops(customCropsScopeKey, next);
      setCustomCropsState(next);
    },
    [isDemoMode, user, customCropsScopeKey]
  );

  // Automatically bind browser-saved farms & calibrations to this profile on first sign-in
  useEffect(() => {
    if (isDemoMode || !user || !enterprisesLoaded || enterprises.length > 0 || !hasLegacyData) {
      return;
    }
    if (autoBindAttemptedRef.current) return;

    const boundStorageKey = `smart_irrigation_legacy_bound_${user.uid}`;
    try {
      if (localStorage.getItem(boundStorageKey) === '1') {
        autoBindAttemptedRef.current = true;
        return;
      }
    } catch {
      // Proceed if storage read is unavailable
    }

    autoBindAttemptedRef.current = true;
    let cancelled = false;
    setIsAutoBindingBrowserData(true);

    importLocalLegacyDataToUser(user.uid)
      .then((imported) => {
        try {
          localStorage.setItem(boundStorageKey, '1');
        } catch {
          // Ignore storage write errors
        }
        if (!cancelled && imported) {
          setActiveEnterpriseId(imported.id);
        }
      })
      .catch((err) => {
        console.error('Automatic binding of browser-saved farm data failed:', err);
      })
      .finally(() => {
        if (!cancelled) {
          setIsAutoBindingBrowserData(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [enterprises.length, enterprisesLoaded, hasLegacyData, isDemoMode, user]);

  // Subscribe in real time to shared Harvest Consulting farms, fields & seasons
  // (strictly skipped in Demo Mode so demo never accesses real Firestore data)
  useEffect(() => {
    if (isDemoMode || !user) {
      setSharedFarms([]);
      setSharedFields([]);
      setSharedSeasons([]);
      setSharedSyncUnavailable(false);
      return;
    }

    setSharedSyncUnavailable(false);
    const onSharedErr = (err: Error) => {
      console.warn('Harvest Consulting shared fields unavailable, continuing autonomously:', err.message);
      setSharedSyncUnavailable(true);
    };

    const unsubFarms = subscribeSharedFarms(user.uid, setSharedFarms, onSharedErr);
    const unsubFields = subscribeSharedFields(user.uid, setSharedFields, onSharedErr);
    const unsubSeasons = subscribeSharedFieldSeasons(user.uid, setSharedSeasons, onSharedErr);

    return () => {
      unsubFarms();
      unsubFields();
      unsubSeasons();
    };
  }, [isDemoMode, user]);

  // Live inbound sync: when a shared field passport or season changes in Crop Protection /
  // Disease Forecaster / Fertilizer Calculator, reflect shared attributes into linked stations
  // without altering SEN0308 ADC calibrations or sector hydraulics.
  useEffect(() => {
    if (isDemoMode || !user || sharedFields.length === 0) return;

    const fieldsById = new Map(sharedFields.map((f) => [f.id, f]));
    const seasonsByFieldId = new Map<string, SharedFieldSeason[]>();
    sharedSeasons.forEach((s) => {
      const list = seasonsByFieldId.get(s.fieldId) || [];
      list.push(s);
      seasonsByFieldId.set(s.fieldId, list);
    });

    setSensorCalibrations((prevCals) => {
      let anyCalChanged = false;
      const nextCals: Record<string, SensorCalibration> = { ...prevCals };
      const labelPatches: Record<string, string> = {};

      Object.entries(prevCals).forEach(([sensorKey, cal]) => {
        const link = cal?.sharedFieldLink;
        if (!link) return;
        const field = fieldsById.get(link.sharedFieldId);
        if (!field) return;
        const season = pickPreferredSeasonForField(
          seasonsByFieldId.get(field.id) || [],
          link.sharedSeasonId
        );
        const merged = applySharedFieldToStationConfig({
          field,
          season,
          existingCalibration: cal,
          existingLabel: sensorLabels[sensorKey],
          isExplicitSelection: false,
        });
        if (merged.changed) {
          anyCalChanged = true;
          nextCals[sensorKey] = merged.calibration;
          if (merged.label && merged.label !== sensorLabels[sensorKey]) {
            labelPatches[sensorKey] = merged.label;
          }
        }
      });

      if (Object.keys(labelPatches).length > 0) {
        setSensorLabels((prevLabels) => ({ ...prevLabels, ...labelPatches }));
      }
      return anyCalChanged ? nextCals : prevCals;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemoMode, user, sharedFields, sharedSeasons]);

  // Subscribe in real time to station calibrations, labels & thresholds in Firestore
  // so edits made in any browser or device stay synced everywhere
  useEffect(() => {
    if (!activeEnterprise) {
      stationsLoadedForRef.current = null;
      existingStationDocIdsRef.current = new Set();
      setExistingStationDocIds(new Set());
      setStationsBundleLoadedFor(null);
      sensorColumnsRef.current = [];
      setSelectedSensors([]);
      setPreIrrigationThresholds({});
      setSensorLabels({});
      setSensorCalibrations({});
      setData([]);
      setSensorColumns([]);
      setFetchError(null);
      setSheetDateBounds(null);
      setHistoricalWideData(null);
      setIsPeriodLoading(false);
      rawRowCountRef.current = 0;
      return;
    }

    if (isDemoMode) {
      setStationsBundleLoadedFor(activeEnterprise.id);
      return;
    }

    const isDefaultDemo = Boolean(activeEnterprise.isDefault) || activeEnterprise.sheetId === DEFAULT_SHEET_ID;

    if (!user) {
      setStationsBundleLoadedFor(activeEnterprise.id);
      if (isDefaultDemo) {
        const defaultCals: Record<string, SensorCalibration> = {};
        Object.entries(DEFAULT_ENTERPRISE_STATION_CALIBRATIONS).forEach(([sensorKey, defaultCal]) => {
          defaultCals[sensorKey] = { ...defaultCal };
        });
        const defaultThresholds: Record<string, number> = {};
        [
          'Датчик вологості №1',
          'Датчик вологості №2',
          'Датчик вологості №3',
          'Датчик вологості №4',
          'Датчик вологості №5',
        ].forEach((s) => {
          defaultThresholds[s] = DEFAULT_PRE_IRRIGATION_LEVEL;
        });
        setSensorCalibrations(defaultCals);
        setPreIrrigationThresholds(defaultThresholds);
      } else {
        setSensorCalibrations({});
        setPreIrrigationThresholds({});
      }
      setSensorLabels({});
      setSelectedSensors([]);
      return;
    }

    const entId = activeEnterprise.id;

    const unsubscribe = subscribeEnterpriseStations(
      user.uid,
      entId,
      (bundle) => {
        existingStationDocIdsRef.current = bundle.existingDocIds;
        setExistingStationDocIds(new Set(bundle.existingDocIds));
        stationsLoadedForRef.current = entId;
        setStationsBundleLoadedFor(entId);
        const currentColumns = sensorColumnsRef.current;

        const mergedCals: Record<string, SensorCalibration> = { ...bundle.sensorCalibrations };
        if (isDefaultDemo && !bundle.hasStoredStations) {
          Object.entries(DEFAULT_ENTERPRISE_STATION_CALIBRATIONS).forEach(([sensorKey, defaultCal]) => {
            if (!mergedCals[sensorKey]) {
              mergedCals[sensorKey] = { ...defaultCal };
            }
          });
        }
        currentColumns.forEach((s) => {
          if (!mergedCals[s]) {
            mergedCals[s] = createDefaultStationCalibration(s, isDefaultDemo);
          }
        });

        const mergedThresholds: Record<string, number> = { ...bundle.preIrrigationThresholds };
        if (isDefaultDemo && !bundle.hasStoredStations) {
          [
            'Датчик вологості №1',
            'Датчик вологості №2',
            'Датчик вологості №3',
            'Датчик вологості №4',
            'Датчик вологості №5',
          ].forEach((s) => {
            if (!mergedThresholds[s]) mergedThresholds[s] = DEFAULT_PRE_IRRIGATION_LEVEL;
          });
        }
        currentColumns.forEach((s) => {
          if (!mergedThresholds[s]) {
            mergedThresholds[s] = DEFAULT_PRE_IRRIGATION_LEVEL;
          }
        });

        setSensorLabels(bundle.sensorLabels);
        setPreIrrigationThresholds(mergedThresholds);
        setSensorCalibrations(mergedCals);

        if (bundle.hasStoredStations) {
          if (currentColumns.length > 0) {
            const validSelected = bundle.selectedSensors.filter((s) => currentColumns.includes(s));
            setSelectedSensors(validSelected.length > 0 ? validSelected : currentColumns);
          } else {
            setSelectedSensors(bundle.selectedSensors);
          }
        } else if (currentColumns.length > 0) {
          setSelectedSensors((prev) => (prev.length > 0 ? prev : currentColumns));
        } else {
          setSelectedSensors([]);
        }
      },
      (err) => {
        console.error('Failed to subscribe to station configs from Firestore:', err);
      }
    );

    return unsubscribe;
  }, [isDemoMode, user, activeEnterprise?.id, activeEnterprise?.isDefault, activeEnterprise?.sheetId]);

  const fetchWeatherData = useCallback(async (lat: number, lon: number, forceRefresh = false) => {
    if (isDemoMode) return;
    setIsWeatherLoading(true);
    try {
      const weather = await fetchET0Data(lat, lon, { forceRefresh });
      if (weather) {
        setEtData(weather);
      }
    } finally {
      setIsWeatherLoading(false);
    }
  }, [isDemoMode]);

  // Fetch local Open-Meteo 7-day forecasts for stations with custom field coordinates
  const customCoordEntries = useMemo(() => {
    const map = new Map<string, { lat: number; lon: number }>();
    Object.values(sensorCalibrations).forEach((cal) => {
      const coords = cal?.agronomicSettings?.fieldCoords;
      if (coords && typeof coords.lat === 'number' && typeof coords.lon === 'number' && !isNaN(coords.lat) && !isNaN(coords.lon)) {
        const key = `${coords.lat.toFixed(3)},${coords.lon.toFixed(3)}`;
        if (!map.has(key)) map.set(key, { lat: coords.lat, lon: coords.lon });
      }
    });
    return Array.from(map.entries());
  }, [sensorCalibrations]);

  const fetchCustomStationsWeather = useCallback(async (forceRefresh = false) => {
    if (isDemoMode || customCoordEntries.length === 0) return;
    const results = await Promise.allSettled(
      customCoordEntries.map(async ([key, coords]) => {
        const weather = await fetchET0Data(coords.lat, coords.lon, { forceRefresh });
        return weather ? ([key, weather] as const) : null;
      })
    );
    const updates: Record<string, ETData> = {};
    results.forEach((res) => {
      if (res.status === 'fulfilled' && res.value) {
        const [key, weather] = res.value;
        updates[key] = weather;
      }
    });
    if (Object.keys(updates).length > 0) {
      setStationWeatherCache((prev) => ({ ...prev, ...updates }));
    }
  }, [isDemoMode, customCoordEntries]);

  // Fetch historical daily air temperatures (Tmax, Tmin) ONLY for open-field stations
  // that explicitly opted into experimental FAO 56 Rev.1 (2025) mode.
  const experimentalGddRequests = useMemo(() => {
    const reqMap = new Map<string, { lat: number; lon: number; startDate: string }>();
    Object.values(sensorCalibrations).forEach((cal) => {
      const agro = cal?.agronomicSettings;
      if (!agro?.experimentalFao2025Enabled) return;
      const cType = agro.cultivationType || 'open_field';
      if (cType === 'orchard' || cType === 'greenhouse') return;
      const startDate = agro.gddStartDate || agro.plantingDate;
      if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return;
      const lat = agro.fieldCoords?.lat ?? location.lat;
      const lon = agro.fieldCoords?.lon ?? location.lon;
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      const key = `${lat.toFixed(2)},${lon.toFixed(2)},${startDate}`;
      if (!reqMap.has(key)) {
        reqMap.set(key, { lat, lon, startDate });
      }
    });
    return Array.from(reqMap.entries());
  }, [sensorCalibrations, location.lat, location.lon]);

  useEffect(() => {
    if (isDemoMode || experimentalGddRequests.length === 0) return;
    const now = new Date();
    const endDateIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
    let cancelled = false;

    const loadMissing = async () => {
      const missing = experimentalGddRequests.filter(
        ([key, req]) => req.startDate <= endDateIso && !historicalAirTempCache[key]
      );
      if (missing.length === 0) return;
      const results = await Promise.allSettled(
        missing.map(async ([key, req]) => {
          const data = await fetchHistoricalDailyAirTemps(req.lat, req.lon, req.startDate, endDateIso);
          return data ? ([key, data] as const) : null;
        })
      );
      if (cancelled) return;
      const updates: Record<string, HistoricalAirTempData> = {};
      results.forEach((r) => {
        if (r.status === 'fulfilled' && r.value) {
          updates[r.value[0]] = r.value[1];
        }
      });
      if (Object.keys(updates).length > 0) {
        setHistoricalAirTempCache((prev) => ({ ...prev, ...updates }));
      }
    };

    loadMissing();
    return () => {
      cancelled = true;
    };
  }, [isDemoMode, experimentalGddRequests, historicalAirTempCache]);

  // Periodically try refreshing weather if cached data became stale (6–24h) or unavailable (>24h)
  const lastStaleWeatherRetryRef = useRef<number>(0);
  useEffect(() => {
    if (isDemoMode) return;
    const checkAndRefreshStaleWeather = () => {
      const now = Date.now();
      if (now - lastStaleWeatherRetryRef.current < 5 * 60 * 1000) return;

      const mainAge = etData ? classifyWeatherAgeState(etData.fetchedAt, now) : 'unavailable';
      const hasStaleCustom = Object.values(stationWeatherCache).some((w) => {
        const s = classifyWeatherAgeState(w?.fetchedAt, now);
        return s === 'stale' || s === 'unavailable';
      });

      if (mainAge === 'stale' || (etData && mainAge === 'unavailable')) {
        lastStaleWeatherRetryRef.current = now;
        fetchWeatherData(location.lat, location.lon, true);
      }
      if (hasStaleCustom) {
        lastStaleWeatherRetryRef.current = now;
        fetchCustomStationsWeather(true);
      }
    };

    const timer = window.setInterval(checkAndRefreshStaleWeather, 10 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [isDemoMode, etData, stationWeatherCache, location.lat, location.lon, fetchWeatherData, fetchCustomStationsWeather]);

  const fetchData = useCallback(async (options?: { background?: boolean }) => {
    if (isDemoMode) return;
    const isBackground = Boolean(options?.background);
    if (!activeEnterprise || !activeEnterprise.sheetId) {
      fetchAbortRef.current?.abort();
      hasLoadedDataRef.current = false;
      setData([]);
      setSensorColumns([]);
      setIsLoading(false);
      return;
    }

    if (
      isBackground &&
      typeof navigator !== 'undefined' &&
      navigator.onLine === false
    ) {
      return;
    }

    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    if (!isBackground || !hasLoadedDataRef.current) {
      setIsLoading(true);
      setFetchError(null);
    }

    try {
      const [rawData, bounds] = await Promise.all([
        getRecentSheetData(
          activeEnterprise.sheetId,
          activeEnterprise.sheetName,
          RECENT_SHEET_ROW_LIMIT,
          controller.signal
        ),
        getSheetDateBounds(
          activeEnterprise.sheetId,
          activeEnterprise.sheetName,
          controller.signal
        ),
      ]);

      if (controller.signal.aborted) return;

      rawRowCountRef.current = rawData.length;
      setSheetDateBounds(bounds);

      if (rawData.length === 0) {
        hasLoadedDataRef.current = false;
        setData([]);
        setSensorColumns([]);
        setFetchError('У вибраній Google Таблиці немає записів. Перевірте назву аркуша або наявність даних.');
        setIsLoading(false);
        return;
      }

      const { wideData: fetchedData, dateCol, discoveredIds } = pivotRawSheetRows(rawData, {
        carryForward: true,
      });
      const isDefaultSheet = activeEnterprise.sheetId === DEFAULT_SHEET_ID;
      const columns = isDefaultSheet
        ? ['Датчик вологості №1', 'Датчик вологості №3', 'Датчик вологості №4', 'Датчик вологості №5']
        : [...discoveredIds]
            .sort((a, b) => {
              const numA = Number(a);
              const numB = Number(b);
              if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
              return a.localeCompare(b);
            })
            .map((id) => `Датчик вологості №${id}`);

      hasLoadedDataRef.current = true;
      lastFetchTimeRef.current = Date.now();
      setFetchError(null);
      setData(fetchedData);
      setDateColumn(dateCol);
      sensorColumnsRef.current = columns;
      setSensorColumns(columns);

      setSelectedSensors((prev) => {
        const valid = prev.filter((s) => columns.includes(s));
        if (valid.length === 0) return columns;
        return columns.filter((col) => valid.includes(col));
      });

      setPreIrrigationThresholds((prev) => {
        const next = { ...prev };
        let changed = false;
        columns.forEach((s) => {
          if (!next[s]) {
            next[s] = DEFAULT_PRE_IRRIGATION_LEVEL;
            changed = true;
          }
        });
        return changed ? next : prev;
      });

      setSensorCalibrations((prev) => {
        const next = { ...prev };
        let changed = false;
        columns.forEach((s) => {
          if (!next[s]) {
            next[s] = createDefaultStationCalibration(s, isDefaultSheet);
            changed = true;
          } else if (!next[s].stationId || !next[s].model) {
            const fallback = createDefaultStationCalibration(s, isDefaultSheet);
            next[s] = {
              ...fallback,
              ...next[s],
              stationId: next[s].stationId || extractStationId(s),
              model: next[s].model || fallback.model,
            };
            changed = true;
          }
        });
        return changed ? next : prev;
      });

      setLastUpdated(new Date());
    } catch (e: any) {
      if (controller.signal.aborted || isAbortError(e)) {
        return;
      }
      if (isBackground && hasLoadedDataRef.current) {
        // Keep existing telemetry on screen during transient background refresh drops
        console.warn('Background sheet refresh skipped due to transient network error:', e?.message || e);
        return;
      }
      console.warn('Sheet fetch failed:', e?.message || e);
      hasLoadedDataRef.current = false;
      setData([]);
      setSensorColumns([]);
      setFetchError(
        e?.message ||
          'Не вдалося підключитися до Google Таблиці. Перевірте інтернет-з’єднання та відкритий доступ для перегляду.'
      );
    } finally {
      if (fetchAbortRef.current === controller) {
        setIsLoading(false);
      }
    }
  }, [isDemoMode, activeEnterprise?.sheetId, activeEnterprise?.sheetName]);

  useEffect(() => {
    if (isDemoMode) return;
    hasLoadedDataRef.current = false;
    fetchData();
    return () => {
      fetchAbortRef.current?.abort();
    };
  }, [isDemoMode, fetchData]);

  useEffect(() => {
    if (isDemoMode) return;
    fetchWeatherData(location.lat, location.lon);
  }, [isDemoMode, location.lat, location.lon, fetchWeatherData]);

  useEffect(() => {
    if (isDemoMode) return;
    fetchCustomStationsWeather();
  }, [isDemoMode, fetchCustomStationsWeather]);

  useEffect(() => {
    if (isDemoMode) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      fetchData({ background: true });
      fetchWeatherData(location.lat, location.lon);
      fetchCustomStationsWeather();
    }, REFRESH_INTERVAL);

    const handleResumeRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (Date.now() - lastFetchTimeRef.current >= REFRESH_INTERVAL) {
        fetchData({ background: true });
        fetchWeatherData(location.lat, location.lon);
        fetchCustomStationsWeather();
      }
    };

    window.addEventListener('online', handleResumeRefresh);
    document.addEventListener('visibilitychange', handleResumeRefresh);

    return () => {
      clearInterval(timer);
      window.removeEventListener('online', handleResumeRefresh);
      document.removeEventListener('visibilitychange', handleResumeRefresh);
    };
  }, [isDemoMode, fetchData, fetchWeatherData, fetchCustomStationsWeather, location]);

  // Switch enterprise handler (persists active farm to user's Firestore profile)
  const handleSelectEnterprise = useCallback(
    (id: string) => {
      if (id === activeEnterpriseId) return;
      setActiveEnterpriseId(id);
      setData([]);
      setSensorColumns([]);
      setSheetDateBounds(null);
      setHistoricalWideData(null);
      setIsPeriodLoading(false);
      rawRowCountRef.current = 0;
      setZoomDomain(null);
      setIsChartView(false);
      setOverviewFilter('all');
      setFetchError(null);
      if (!isDemoMode && user) {
        updateUserPreferences(user.uid, { activeEnterpriseId: id }).catch((err) => {
          console.error('Failed to save active enterprise preference:', err);
        });
      }
    },
    [activeEnterpriseId, isDemoMode, user]
  );

  const handleSaveEnterprise = useCallback(
    async (enterprise: EnterpriseConfig) => {
      if (isDemoMode || !user) {
        setEnterprises((prev) => {
          const exists = prev.some((e) => e.id === enterprise.id);
          return exists
            ? prev.map((e) => (e.id === enterprise.id ? enterprise : e))
            : [...prev, enterprise];
        });
        setActiveEnterpriseId(enterprise.id);
        setData([]);
        setSensorColumns([]);
        setSheetDateBounds(null);
        setHistoricalWideData(null);
        setIsPeriodLoading(false);
        rawRowCountRef.current = 0;
        setZoomDomain(null);
        setIsChartView(false);
        setFetchError(null);
        return;
      }
      const isNewEnterprise = !enterprises.some((e) => e.id === enterprise.id);
      const saved = await saveUserEnterprise(user.uid, enterprise);
      if (isNewEnterprise) {
        recordDemoFunnelEvent('farm_created', user.email);
      }
      setActiveEnterpriseId(saved.id);
      setData([]);
      setSensorColumns([]);
      setSheetDateBounds(null);
      setHistoricalWideData(null);
      setIsPeriodLoading(false);
      rawRowCountRef.current = 0;
      setZoomDomain(null);
      setIsChartView(false);
      setFetchError(null);
      await updateUserPreferences(user.uid, { activeEnterpriseId: saved.id });
    },
    [enterprises, isDemoMode, user]
  );

  const handleDeleteEnterprise = useCallback(
    async (id: string) => {
      const remaining = enterprises.filter((e) => e.id !== id);
      if (isDemoMode || !user) {
        setEnterprises(remaining);
        if (id === activeEnterpriseId) {
          setActiveEnterpriseId(remaining[0]?.id || '');
          setData([]);
          setSensorColumns([]);
          setSheetDateBounds(null);
          setHistoricalWideData(null);
          setIsPeriodLoading(false);
          rawRowCountRef.current = 0;
          setZoomDomain(null);
          setIsChartView(false);
          setFetchError(null);
        }
        return;
      }
      await deleteUserEnterprise(user.uid, id);
      if (id === activeEnterpriseId) {
        const nextId = remaining[0]?.id || '';
        setActiveEnterpriseId(nextId);
        setData([]);
        setSensorColumns([]);
        setSheetDateBounds(null);
        setHistoricalWideData(null);
        setIsPeriodLoading(false);
        rawRowCountRef.current = 0;
        setZoomDomain(null);
        setIsChartView(false);
        setFetchError(null);
        await updateUserPreferences(user.uid, { activeEnterpriseId: nextId });
      }
    },
    [activeEnterpriseId, enterprises, isDemoMode, user]
  );

  const handleConnectDemoFarm = useCallback(async () => {
    if (isDemoMode || !user) {
      setEnterprises([DEFAULT_ENTERPRISE]);
      setActiveEnterpriseId(DEFAULT_ENTERPRISE.id);
      return;
    }
    setIsOnboardingBusy(true);
    try {
      const saved = await saveUserEnterprise(user.uid, DEFAULT_ENTERPRISE);
      const defaultSensors = Object.keys(DEFAULT_ENTERPRISE_STATION_CALIBRATIONS);
      const defaultThresholds: Record<string, number> = {};
      defaultSensors.forEach((s) => {
        defaultThresholds[s] = DEFAULT_PRE_IRRIGATION_LEVEL;
      });
      await saveEnterpriseStations(user.uid, saved.id, {
        sensorColumns: defaultSensors,
        selectedSensors: defaultSensors,
        sensorLabels: {},
        preIrrigationThresholds: defaultThresholds,
        sensorCalibrations: DEFAULT_ENTERPRISE_STATION_CALIBRATIONS,
      });
      setActiveEnterpriseId(saved.id);
      await updateUserPreferences(user.uid, { activeEnterpriseId: saved.id });
    } catch (err) {
      console.error('Failed to connect demo farm:', err);
    } finally {
      setIsOnboardingBusy(false);
    }
  }, [isDemoMode, user]);

  const handleImportLocalData = useCallback(async () => {
    if (isDemoMode || !user) return;
    setIsOnboardingBusy(true);
    try {
      const firstImported = await importLocalLegacyDataToUser(user.uid);
      if (firstImported) {
        setActiveEnterpriseId(firstImported.id);
      }
    } catch (err) {
      console.error('Failed to import local legacy data:', err);
    } finally {
      setIsOnboardingBusy(false);
    }
  }, [isDemoMode, user]);

  // Combined sensors analytics
  const sensorStatus = useMemo(() => {
    const error: Set<string> = new Set();
    const offline: Set<string> = new Set();
    const batteryDisconnected: Set<string> = new Set();
    const lastTimestampBySensor: Record<string, number> = {};

    if (!data.length || !dateColumn) {
      return { error, offline, batteryDisconnected, lastTimestampBySensor };
    }

    const parseTs = (dateStr: string): number => {
      if (!dateStr) return 0;
      const parts = dateStr.match(/(\d{2})\.(\d{2})\.(\d{4})/);
      if (parts) {
        const timeParts = dateStr.match(/(\d{2}):(\d{2}):(\d{2})/);
        return new Date(
          parseInt(parts[3], 10),
          parseInt(parts[2], 10) - 1,
          parseInt(parts[1], 10),
          timeParts ? parseInt(timeParts[1], 10) : 0,
          timeParts ? parseInt(timeParts[2], 10) : 0,
          timeParts ? parseInt(timeParts[3], 10) : 0
        ).getTime();
      }
      const parsed = new Date(dateStr).getTime();
      return isNaN(parsed) ? 0 : parsed;
    };

    const now = isDemoMode ? DEMO_REFERENCE_NOW_MS : Date.now();
    const ERROR_TIMEOUT_MS = 30 * 60 * 1000;   // 30 хвилин без нових даних — єдина умова для ERROR
    const OFFLINE_TIMEOUT_MS = 90 * 60 * 1000; // 90 хвилин без нових даних — OFFLINE

    const lastRow = data[data.length - 1];
    if (!lastRow) {
      return { error, offline, batteryDisconnected, lastTimestampBySensor };
    }

    sensorColumns.forEach((sensor) => {
      const lastTsStr = lastRow[`ts_${sensor}`];
      const lastTs = lastTsStr ? parseTs(String(lastTsStr)) : 0;
      if (lastTs > 0) {
        lastTimestampBySensor[sensor] = lastTs;
      }

      if (!lastTs || now - lastTs > BATTERY_DISCONNECT_TIMEOUT_MS) {
        batteryDisconnected.add(sensor);
      }

      if (!lastTs || now - lastTs > OFFLINE_TIMEOUT_MS) {
        offline.add(sensor);
        return;
      }

      if (now - lastTs >= ERROR_TIMEOUT_MS) {
        error.add(sensor);
      }
    });

    return { error, offline, batteryDisconnected, lastTimestampBySensor };
  }, [data, dateColumn, sensorColumns, lastUpdated, isDemoMode]);

  // 0. Парсинг сирих даних Google Таблиці виконується ЛИШЕ коли змінюються вхідні дані (не при зміні калібрувань!)
  const baseChartData = useMemo(
    () => buildNormalizedChartData(data, dateColumn, sensorColumns),
    [data, dateColumn, sensorColumns]
  );

  const availableDateBounds = useMemo<DateBounds | null>(() => {
    const minCandidates: number[] = [];
    const maxCandidates: number[] = [];

    if (sheetDateBounds && !isNaN(sheetDateBounds.minTs) && !isNaN(sheetDateBounds.maxTs)) {
      minCandidates.push(sheetDateBounds.minTs);
      maxCandidates.push(sheetDateBounds.maxTs);
    }
    if (baseChartData.length > 0) {
      const firstTs = baseChartData[0].timestamp;
      const lastTs = baseChartData[baseChartData.length - 1].timestamp;
      if (firstTs && !isNaN(firstTs)) minCandidates.push(firstTs);
      if (lastTs && !isNaN(lastTs)) maxCandidates.push(lastTs);
    }

    if (!minCandidates.length || !maxCandidates.length) return null;
    const minTs = Math.min(...minCandidates);
    const maxTs = Math.max(...maxCandidates);
    if (!minTs || !maxTs || isNaN(minTs) || isNaN(maxTs)) return null;

    return {
      minDate: toLocalDateInputValue(minTs),
      maxDate: toLocalDateInputValue(maxTs),
    };
  }, [sheetDateBounds, baseChartData]);

  const customRangeBoundsMs = useMemo(() => {
    if (timeRange !== 'custom' || !customDateRange) return null;
    return parseLocalDateBoundsMs(customDateRange);
  }, [timeRange, customDateRange]);

  // On-demand fetch for historical custom periods and full-history "All time" beyond the recent 60k-row buffer
  useEffect(() => {
    if (isDemoMode || !activeEnterprise?.sheetId) {
      setHistoricalWideData(null);
      setIsPeriodLoading(false);
      return;
    }

    if (timeRange === '24h' || timeRange === '7d') {
      setHistoricalWideData(null);
      setIsPeriodLoading(false);
      return;
    }

    const loadedMinTs = baseChartData.length > 0 ? baseChartData[0].timestamp : Infinity;
    const sheetKeyPrefix = `${activeEnterprise.id}::${activeEnterprise.sheetId}::${activeEnterprise.sheetName || ''}`;

    if (timeRange === 'custom') {
      if (!customDateRange || !customRangeBoundsMs) {
        setHistoricalWideData(null);
        setIsPeriodLoading(false);
        return;
      }

      // If the requested custom range is completely within the already-loaded recent 60k rows, use it immediately
      if (baseChartData.length > 0 && customRangeBoundsMs.startMs >= loadedMinTs) {
        setHistoricalWideData(null);
        setIsPeriodLoading(false);
        return;
      }

      const cacheKey = `${sheetKeyPrefix}::custom::${customDateRange.startDate}::${customDateRange.endDate}`;
      const cached = historicalCacheRef.current.get(cacheKey);
      if (cached) {
        setHistoricalWideData(cached);
        setIsPeriodLoading(false);
        return;
      }

      let cancelled = false;
      const controller = new AbortController();
      setIsPeriodLoading(true);

      getSheetDataForDateRange(
        activeEnterprise.sheetId,
        activeEnterprise.sheetName,
        customDateRange.startDate,
        customDateRange.endDate,
        controller.signal
      )
        .then(({ rows, isHourlyAggregated }) => {
          if (cancelled) return;
          const pivoted = pivotRawSheetRows(rows, { carryForward: !isHourlyAggregated });
          const entry = { rows: pivoted.wideData, dateCol: pivoted.dateCol };
          historicalCacheRef.current.set(cacheKey, entry);
          setHistoricalWideData(entry);
        })
        .catch((err) => {
          if (cancelled || controller.signal.aborted || isAbortError(err)) return;
          console.warn('Unable to load historical date range from spreadsheet, using loaded data:', err);
          setHistoricalWideData(null);
        })
        .finally(() => {
          if (!cancelled) {
            setIsPeriodLoading(false);
          }
        });

      return () => {
        cancelled = true;
        controller.abort();
      };
    }

    // timeRange === 'all'
    const hasOlderInBounds = Boolean(
      sheetDateBounds && baseChartData.length > 0 && sheetDateBounds.minTs < loadedMinTs - 3600_000
    );
    const hitRowLimit = rawRowCountRef.current >= RECENT_SHEET_ROW_LIMIT;

    if (!hasOlderInBounds && !hitRowLimit) {
      setHistoricalWideData(null);
      setIsPeriodLoading(false);
      return;
    }

    const cacheKey = `${sheetKeyPrefix}::all`;
    const cached = historicalCacheRef.current.get(cacheKey);
    if (cached) {
      setHistoricalWideData(cached);
      setIsPeriodLoading(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setIsPeriodLoading(true);

    getSheetFullHistoryData(activeEnterprise.sheetId, activeEnterprise.sheetName, controller.signal)
      .then(({ rows, isHourlyAggregated }) => {
        if (cancelled) return;
        const pivoted = pivotRawSheetRows(rows, { carryForward: !isHourlyAggregated });
        const entry = { rows: pivoted.wideData, dateCol: pivoted.dateCol };
        historicalCacheRef.current.set(cacheKey, entry);
        setHistoricalWideData(entry);
      })
      .catch((err) => {
        if (cancelled || controller.signal.aborted || isAbortError(err)) return;
        console.warn('Unable to load full spreadsheet history, using loaded recent data:', err);
        setHistoricalWideData(null);
      })
      .finally(() => {
        if (!cancelled) {
          setIsPeriodLoading(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    isDemoMode,
    activeEnterprise?.id,
    activeEnterprise?.sheetId,
    activeEnterprise?.sheetName,
    timeRange,
    customDateRange,
    customRangeBoundsMs,
    sheetDateBounds,
    baseChartData,
  ]);

  const historicalChartData = useMemo(() => {
    if (!historicalWideData || !historicalWideData.rows.length) return null;
    return buildNormalizedChartData(historicalWideData.rows, historicalWideData.dateCol, sensorColumns);
  }, [historicalWideData, sensorColumns]);

  const activePeriodBaseChartData = useMemo(() => {
    if ((timeRange === 'all' || timeRange === 'custom') && historicalWideData !== null) {
      return historicalChartData || [];
    }
    return baseChartData;
  }, [timeRange, historicalWideData, historicalChartData, baseChartData]);

  const activePeriodLabel = useMemo(() => {
    if (timeRange === 'custom' && customDateRange) {
      return formatCustomRangeShort(customDateRange);
    }
    if (timeRange === '24h') return t('24 год', '24h');
    if (timeRange === '7d') return t('7 днів', '7 days');
    return t('Весь час', 'All time');
  }, [timeRange, customDateRange, t]);

  const isHistoricalCustomRange = useMemo(() => {
    if (timeRange !== 'custom' || !customRangeBoundsMs || !baseChartData.length) return false;
    const latestTs = baseChartData[baseChartData.length - 1].timestamp;
    return customRangeBoundsMs.endMs < latestTs - 12 * 3600 * 1000;
  }, [timeRange, customRangeBoundsMs, baseChartData]);

  // Per-station today's full-daily ETc context for FAO-56 dynamic pre-irrigation threshold (agronomic stations only)
  const todayDynamicContextBySensor = useMemo<Record<string, DynamicThresholdContext>>(() => {
    const result: Record<string, DynamicThresholdContext> = {};
    const nowMs = isDemoMode ? DEMO_REFERENCE_NOW_MS : Date.now();
    const referenceDate = isDemoMode ? new Date(nowMs) : undefined;
    const tailLen = baseChartData.length;

    sensorColumns.forEach((sensor) => {
      const calibration = sensorCalibrations[sensor];
      if ((calibration?.mode || 'relative') !== 'agronomic') return;

      const coords = calibration?.agronomicSettings?.fieldCoords;
      const coordKey =
        !isDemoMode && coords && typeof coords.lat === 'number' && typeof coords.lon === 'number'
          ? `${coords.lat.toFixed(3)},${coords.lon.toFixed(3)}`
          : null;
      const rawStationWeather = coordKey ? (stationWeatherCache[coordKey] ?? null) : (etData ?? null);
      const validated = validateWeatherData(rawStationWeather, nowMs);
      const isFreshOrCached =
        validated.weatherState === 'fresh' || validated.weatherState === 'cached';
      const sanitized = validated.sanitizedData;

      let sensorTempC: number | null = null;
      for (let idx = tailLen - 1; idx >= Math.max(0, tailLen - 6); idx--) {
        const rawT = baseChartData[idx]?.[`temp_${sensor}`];
        if (rawT !== undefined && rawT !== null && rawT !== '' && !isNaN(Number(rawT))) {
          sensorTempC = Number(rawT);
          break;
        }
      }

      const measurementTs =
        sensorStatus.lastTimestampBySensor[sensor] ||
        (tailLen > 0 && Number.isFinite(baseChartData[tailLen - 1].timestamp)
          ? baseChartData[tailLen - 1].timestamp
          : nowMs);
      const fieldNow = resolveFieldLocalDateTime(
        measurementTs,
        sanitized?.timezone ?? rawStationWeather?.timezone ?? null,
        sanitized?.utcOffsetSeconds ?? rawStationWeather?.utcOffsetSeconds ?? null
      );

      const agroBase = resolveStationAgronomics(calibration, preIrrigationThresholds[sensor], {
        dailyEtcMm: null,
        weatherValid: false,
        lang,
        referenceDate,
      });
      const todayDaily = sanitized?.dailyForecast.find(
        (d) =>
          d.date === fieldNow.isoDate &&
          typeof d.et0 === 'number' &&
          Number.isFinite(d.et0) &&
          d.et0 >= 0
      );

      let dailyEtcMm: number | null = null;
      if (agroBase.manualDailyEtcMm !== null) {
        dailyEtcMm = agroBase.manualDailyEtcMm;
      } else if (isFreshOrCached && todayDaily) {
        dailyEtcMm = calculateDailyEtc(
          todayDaily,
          agroBase.kc,
          agroBase.cultivationType,
          agroBase.greenhouseFactor,
          sensorTempC,
          {
            kcIncludesGreenhouseAdjustment: agroBase.kcIncludesGreenhouseAdjustment,
            manualDailyEtcMm: agroBase.manualDailyEtcMm,
          }
        );
      } else if (isFreshOrCached && sanitized?.hourlyForecast?.length) {
        const hourlySummary = computeTodayHourlyRemainder(
          sanitized.hourlyForecast,
          fieldNow.isoDate,
          fieldNow.minutesOfDay
        );
        if (hourlySummary.fullDayValidSlotCount === 24) {
          dailyEtcMm = parseFloat(
            Math.max(
              0,
              hourlySummary.fullDayHourlyEt0 * agroBase.kc * agroBase.effectiveGreenhouseFactor
            ).toFixed(2)
          );
        }
      }

      result[sensor] = {
        dailyEtcMm,
        weatherValid: agroBase.manualDailyEtcMm !== null || (isFreshOrCached && dailyEtcMm !== null),
        lang,
        referenceDate,
      };
    });

    return result;
  }, [
    isDemoMode,
    sensorColumns,
    sensorCalibrations,
    preIrrigationThresholds,
    stationWeatherCache,
    etData,
    baseChartData,
    sensorStatus.lastTimestampBySensor,
    lang,
  ]);

  const processedData = useMemo(() => {
    if (!activePeriodBaseChartData.length) return [];

    // 1. Відбираємо лише потрібне вікно часу (або проріджуємо для великих діапазонів) ДО розрахунку моделі
    let workingData: MultiSensorChartDataPoint[];
    let warmupCount = 0;

    if (timeRange === 'all') {
      if (activePeriodBaseChartData.length > 2000) {
        const factor = Math.ceil(activePeriodBaseChartData.length / 2000);
        workingData = activePeriodBaseChartData.filter(
          (_, i) => i % factor === 0 || i === activePeriodBaseChartData.length - 1
        );
      } else {
        workingData = activePeriodBaseChartData;
      }
    } else if (timeRange === 'custom' && customRangeBoundsMs) {
      const { startMs, endMs } = customRangeBoundsMs;
      const firstInRangeIdx = activePeriodBaseChartData.findIndex((p) => p.timestamp >= startMs);
      if (firstInRangeIdx === -1) {
        return [];
      }
      let lastInRangeIdx = -1;
      for (let i = activePeriodBaseChartData.length - 1; i >= firstInRangeIdx; i--) {
        if (activePeriodBaseChartData[i].timestamp <= endMs) {
          lastInRangeIdx = i;
          break;
        }
      }
      if (lastInRangeIdx === -1) {
        return [];
      }
      const inRangeCount = lastInRangeIdx - firstInRangeIdx + 1;
      if (inRangeCount > 2000) {
        const factor = Math.ceil(inRangeCount / 2000);
        const sampled: MultiSensorChartDataPoint[] = [];
        for (let i = firstInRangeIdx; i <= lastInRangeIdx; i++) {
          if ((i - firstInRangeIdx) % factor === 0 || i === lastInRangeIdx) {
            sampled.push(activePeriodBaseChartData[i]);
          }
        }
        workingData = sampled;
      } else {
        const sliceStart = Math.max(0, firstInRangeIdx - 5);
        warmupCount = firstInRangeIdx - sliceStart;
        workingData = activePeriodBaseChartData.slice(sliceStart, lastInRangeIdx + 1);
      }
    } else {
      const now = isDemoMode ? DEMO_REFERENCE_NOW_MS : Date.now();
      const cutoff = timeRange === '24h' ? now - 86400000 : now - 604800000;
      const firstInRangeIdx = activePeriodBaseChartData.findIndex((p) => p.timestamp >= cutoff);
      if (firstInRangeIdx === -1) {
        return [];
      }
      const sliceStart = Math.max(0, firstInRangeIdx - 5);
      warmupCount = firstInRangeIdx - sliceStart;
      workingData = activePeriodBaseChartData.slice(sliceStart);
    }

    // 2. Централізована оцінка: сирий Raw ADC -> MoistureEvaluation + розрахунок заряду батареї з напруги (колонка F)
    const convertedData = workingData.map((point) => {
      const convertedPoint: MultiSensorChartDataPoint = { ...point };
      for (let i = 0; i < sensorColumns.length; i++) {
        const sensor = sensorColumns[i];
        const calibration = sensorCalibrations[sensor];
        const rawValue = Number(point[sensor]);
        if (!isNaN(rawValue)) {
          const threshold = preIrrigationThresholds[sensor];
          const evalResult = evaluateMoisture(
            rawValue,
            calibration,
            threshold,
            todayDynamicContextBySensor[sensor]
          );

          // Зберігаємо основну метрику (AW% без обрізання >100% або відносний індекс 0..100)
          convertedPoint[sensor] = evalResult.index;
          convertedPoint[`state_${sensor}`] = evalResult.state;
          convertedPoint[`eval_${sensor}`] = evalResult;
          convertedPoint[`raw_${sensor}`] = rawValue;
        }

        const rawVoltage = point[`voltage_${sensor}`];
        const legacyBattery = point[`batt_legacy_${sensor}`] ?? point[`batt_${sensor}`];
        const batteryEval = evaluateStationBattery({
          voltage: rawVoltage,
          legacyBattery,
          correction: calibration?.batteryCorrection ?? BATTERY_CORRECTION,
          isDisconnected: false,
        });
        convertedPoint[`batt_eval_${sensor}`] = batteryEval;
        if (batteryEval.percent !== null) {
          convertedPoint[`batt_${sensor}`] = batteryEval.percent;
        }
      }
      return convertedPoint;
    });

    // 3. Адаптивне згладжування (Moving Average) без обрізання діапазону >100% AW
    const smoothedData = convertedData.map((point, idx, arr) => {
      const smoothedPoint: MultiSensorChartDataPoint = { ...point };
      for (let sIdx = 0; sIdx < sensorColumns.length; sIdx++) {
        const sensor = sensorColumns[sIdx];
        const val = point[sensor];
        if (val === null || val === undefined || typeof val !== 'number') continue;

        if (idx === 0) {
          smoothedPoint[sensor] = parseFloat(val.toFixed(2));
          continue;
        }

        const isV12Model = sensorCalibrations[sensor]?.model === 'V1.2';
        const threshold = isV12Model ? 1.5 : 1.0;
        const maxWindow = isV12Model ? 5 : 3;

        const prevVal = arr[idx - 1][sensor];
        if (prevVal === null || prevVal === undefined || typeof prevVal !== 'number') {
          smoothedPoint[sensor] = parseFloat(val.toFixed(2));
          continue;
        }

        const diff = Math.abs(val - prevVal);

        if (diff > threshold) {
          smoothedPoint[sensor] = parseFloat(val.toFixed(2));
        } else {
          let sum = val;
          let count = 1;
          for (let i = 1; i < maxWindow; i++) {
            const currentIdx = idx - i;
            if (currentIdx < 0) break;

            const currentVal = arr[currentIdx][sensor];
            const nextVal = arr[currentIdx + 1][sensor];

            if (typeof currentVal !== 'number' || typeof nextVal !== 'number') break;
            if (Math.abs(currentVal - nextVal) > threshold) break;

            sum += currentVal;
            count += 1;
          }

          smoothedPoint[sensor] = parseFloat((sum / count).toFixed(2));
        }
      }
      return smoothedPoint;
    });

    return warmupCount > 0 ? smoothedData.slice(warmupCount) : smoothedData;
  }, [
    activePeriodBaseChartData,
    sensorColumns,
    sensorCalibrations,
    preIrrigationThresholds,
    todayDynamicContextBySensor,
    timeRange,
    customRangeBoundsMs,
    isDemoMode,
  ]);

  // Always keep the latest live station readings evaluated independently of the selected historical chart window
  const latestEvaluatedPoints = useMemo(() => {
    if (!baseChartData.length) return [];
    const tail = baseChartData.slice(-12);
    return tail.map((point) => {
      const convertedPoint: MultiSensorChartDataPoint = { ...point };
      for (let i = 0; i < sensorColumns.length; i++) {
        const sensor = sensorColumns[i];
        const calibration = sensorCalibrations[sensor];
        const rawValue = Number(point[sensor]);
        if (!isNaN(rawValue)) {
          const threshold = preIrrigationThresholds[sensor];
          const evalResult = evaluateMoisture(
            rawValue,
            calibration,
            threshold,
            todayDynamicContextBySensor[sensor]
          );
          convertedPoint[sensor] = evalResult.index;
          convertedPoint[`state_${sensor}`] = evalResult.state;
          convertedPoint[`eval_${sensor}`] = evalResult;
          convertedPoint[`raw_${sensor}`] = rawValue;
        }
        const rawVoltage = point[`voltage_${sensor}`];
        const legacyBattery = point[`batt_legacy_${sensor}`] ?? point[`batt_${sensor}`];
        const batteryEval = evaluateStationBattery({
          voltage: rawVoltage,
          legacyBattery,
          correction: calibration?.batteryCorrection ?? BATTERY_CORRECTION,
          isDisconnected: false,
        });
        convertedPoint[`batt_eval_${sensor}`] = batteryEval;
        if (batteryEval.percent !== null) {
          convertedPoint[`batt_${sensor}`] = batteryEval.percent;
        }
      }
      return convertedPoint;
    });
  }, [baseChartData, sensorColumns, sensorCalibrations, preIrrigationThresholds, todayDynamicContextBySensor, customCrops]);

  const sparklineWindowMs = useMemo<{ startMs: number; endMs: number } | null>(() => {
    if (!activePeriodBaseChartData.length) return null;
    if (timeRange === 'custom' && customRangeBoundsMs) {
      return customRangeBoundsMs;
    }
    if (timeRange === 'all') {
      return {
        startMs: activePeriodBaseChartData[0].timestamp,
        endMs: activePeriodBaseChartData[activePeriodBaseChartData.length - 1].timestamp,
      };
    }
    const now = isDemoMode
      ? DEMO_REFERENCE_NOW_MS
      : Math.max(
          Date.now(),
          activePeriodBaseChartData[activePeriodBaseChartData.length - 1].timestamp
        );
    const span = timeRange === '24h' ? 86400000 : 604800000;
    return { startMs: now - span, endMs: now };
  }, [activePeriodBaseChartData, timeRange, customRangeBoundsMs, isDemoMode]);

  const sparklineBySensor = useMemo(() => {
    const result: Record<string, SparklinePoint[]> = {};
    if (!activePeriodBaseChartData.length || !sensorColumns.length || !sparklineWindowMs) return result;

    const { startMs, endMs } = sparklineWindowMs;
    const startIdx = activePeriodBaseChartData.findIndex((p) => p.timestamp >= startMs);
    if (startIdx === -1) return result;
    let endIdx = -1;
    for (let i = activePeriodBaseChartData.length - 1; i >= startIdx; i--) {
      if (activePeriodBaseChartData[i].timestamp <= endMs) {
        endIdx = i;
        break;
      }
    }
    if (endIdx === -1) return result;

    const slice = activePeriodBaseChartData.slice(startIdx, endIdx + 1);
    const MAX_POINTS = 96;

    sensorColumns.forEach((sensor) => {
      const calibration = sensorCalibrations[sensor];
      const threshold = preIrrigationThresholds[sensor];
      const isAgronomic = (calibration?.mode || 'relative') === 'agronomic';
      const points: SparklinePoint[] = [];

      for (let i = 0; i < slice.length; i++) {
        const pt = slice[i];
        const rawValue = Number(pt[sensor]);
        if (isNaN(rawValue)) continue;

        const evalRes = evaluateMoisture(rawValue, calibration, threshold);
        if (evalRes.state === 'AIR' || evalRes.state === 'OUT_OF_RANGE') continue;

        const metricValue = isAgronomic ? evalRes.awPercent : evalRes.index;
        if (metricValue === null || metricValue === undefined || isNaN(metricValue)) continue;

        points.push({ timestamp: pt.timestamp, value: metricValue });
      }

      if (points.length <= MAX_POINTS) {
        result[sensor] = points;
      } else {
        // Min/max-preserving bucket downsampling so irrigation peaks and drying troughs stay intact
        const bucketCount = Math.floor((MAX_POINTS - 2) / 2);
        const sampled: SparklinePoint[] = [points[0]];
        const innerCount = points.length - 2;

        for (let b = 0; b < bucketCount; b++) {
          const from = 1 + Math.floor((b * innerCount) / bucketCount);
          const to = 1 + Math.floor(((b + 1) * innerCount) / bucketCount);
          if (from >= to) continue;

          let minPt = points[from];
          let maxPt = points[from];
          for (let j = from + 1; j < to; j++) {
            if (points[j].value < minPt.value) minPt = points[j];
            if (points[j].value > maxPt.value) maxPt = points[j];
          }

          if (minPt === maxPt) {
            sampled.push(minPt);
          } else if (minPt.timestamp <= maxPt.timestamp) {
            sampled.push(minPt, maxPt);
          } else {
            sampled.push(maxPt, minPt);
          }
        }

        sampled.push(points[points.length - 1]);
        result[sensor] = sampled;
      }
    });

    return result;
  }, [activePeriodBaseChartData, sensorColumns, sensorCalibrations, preIrrigationThresholds, sparklineWindowMs]);

  // Always compute live last-24h points from baseChartData for dynamics-based relative-mode irrigation evaluation
  const recent24hPointsBySensor = useMemo(() => {
    const result: Record<string, SparklinePoint[]> = {};
    if (!baseChartData.length || !sensorColumns.length) return result;

    const latestTs = baseChartData[baseChartData.length - 1].timestamp;
    const cutoffTs = latestTs - 24 * 60 * 60 * 1000;
    let startIdx = baseChartData.length - 1;
    while (startIdx > 0 && baseChartData[startIdx - 1].timestamp >= cutoffTs) {
      startIdx--;
    }
    const slice = baseChartData.slice(startIdx);

    sensorColumns.forEach((sensor) => {
      const calibration = sensorCalibrations[sensor];
      const threshold = preIrrigationThresholds[sensor];
      const isAgronomic = (calibration?.mode || 'relative') === 'agronomic';
      const points: SparklinePoint[] = [];

      for (let i = 0; i < slice.length; i++) {
        const pt = slice[i];
        const rawValue = Number(pt[sensor]);
        if (isNaN(rawValue)) continue;

        const evalRes = evaluateMoisture(rawValue, calibration, threshold);
        if (evalRes.state === 'AIR' || evalRes.state === 'OUT_OF_RANGE') continue;

        const metricValue = isAgronomic ? evalRes.vwc : evalRes.index;
        if (metricValue === null || metricValue === undefined || isNaN(metricValue)) continue;

        points.push({ timestamp: pt.timestamp, value: metricValue });
      }
      result[sensor] = points;
    });

    return result;
  }, [baseChartData, sensorColumns, sensorCalibrations, preIrrigationThresholds]);

  const latestRawPointForConfig = useMemo(() => {
    const latestLive = latestEvaluatedPoints[latestEvaluatedPoints.length - 1];
    if (latestLive) return latestLive;
    const lastBase = baseChartData[baseChartData.length - 1];
    if (!lastBase) return null;
    const fallback: MultiSensorChartDataPoint = { ...lastBase };
    sensorColumns.forEach((sensor) => {
      const rawVal = Number(lastBase[sensor]);
      if (!isNaN(rawVal)) fallback[`raw_${sensor}`] = rawVal;
    });
    return fallback;
  }, [latestEvaluatedPoints, baseChartData, sensorColumns]);

  const forecastsBySensor = useMemo(() => {
    const latestPoint = latestEvaluatedPoints[latestEvaluatedPoints.length - 1] || null;
    const result: Record<string, IrrigationForecastResult> = {};

    sensorColumns.forEach((sensor) => {
      const calibration = sensorCalibrations[sensor];
      const manualThreshold = preIrrigationThresholds[sensor];
      const evalObj = (latestPoint?.[`eval_${sensor}`] as MoistureEvaluation | undefined) ?? null;

      const coords = calibration?.agronomicSettings?.fieldCoords;
      const coordKey =
        !isDemoMode && coords && typeof coords.lat === 'number' && typeof coords.lon === 'number'
          ? `${coords.lat.toFixed(3)},${coords.lon.toFixed(3)}`
          : null;
      const rawStationWeather = coordKey ? (stationWeatherCache[coordKey] ?? null) : (etData ?? null);
      const nowMs = isDemoMode ? DEMO_REFERENCE_NOW_MS : Date.now();
      const validatedWeather = validateWeatherData(rawStationWeather, nowMs);
      const stationWeather = validatedWeather.sanitizedData;
      const dailyForecast = stationWeather?.dailyForecast || [];
      const hourlyForecast = stationWeather?.hourlyForecast || [];

      let sensorTempC: number | null = null;
      for (
        let idx = latestEvaluatedPoints.length - 1;
        idx >= Math.max(0, latestEvaluatedPoints.length - 6);
        idx--
      ) {
        const rawT = latestEvaluatedPoints[idx]?.[`temp_${sensor}`];
        if (rawT !== undefined && rawT !== null && rawT !== '' && !isNaN(Number(rawT))) {
          sensorTempC = Number(rawT);
          break;
        }
      }

      const measurementTimestamp =
        sensorStatus.lastTimestampBySensor[sensor] ||
        (latestPoint && Number.isFinite(latestPoint.timestamp) ? latestPoint.timestamp : null);

      const isAgronomic = (calibration?.mode || 'relative') === 'agronomic';

      const agroSettings = calibration?.agronomicSettings;
      const gddStartDate = agroSettings?.gddStartDate || agroSettings?.plantingDate;
      const gddLat = agroSettings?.fieldCoords?.lat ?? location.lat;
      const gddLon = agroSettings?.fieldCoords?.lon ?? location.lon;
      const histKey =
        agroSettings?.experimentalFao2025Enabled && gddStartDate && Number.isFinite(gddLat) && Number.isFinite(gddLon)
          ? `${gddLat.toFixed(2)},${gddLon.toFixed(2)},${gddStartDate}`
          : null;
      const observedAirTemps = histKey ? historicalAirTempCache[histKey]?.records : undefined;

      result[sensor] = computeIrrigationForecast({
        evaluation: evalObj,
        calibration,
        dailyForecast,
        hourlyForecast,
        weatherState: validatedWeather.weatherState,
        weatherUpdatedAt: rawStationWeather?.fetchedAt ?? null,
        nowMs,
        recentVwcPoints: isAgronomic ? recent24hPointsBySensor[sensor] : undefined,
        measurementTimestamp,
        timeZone: stationWeather?.timezone ?? rawStationWeather?.timezone ?? null,
        utcOffsetSeconds: stationWeather?.utcOffsetSeconds ?? rawStationWeather?.utcOffsetSeconds ?? null,
        manualThresholdAwPct: manualThreshold,
        sensorTempC,
        isOffline: sensorStatus.offline.has(sensor),
        isError: sensorStatus.error.has(sensor),
        lang,
        observedAirTemps,
      });
    });

    return result;
  }, [
    isDemoMode,
    latestEvaluatedPoints,
    sensorColumns,
    sensorCalibrations,
    preIrrigationThresholds,
    stationWeatherCache,
    historicalAirTempCache,
    location.lat,
    location.lon,
    etData,
    recent24hPointsBySensor,
    sensorStatus,
    lang,
    customCrops,
  ]);

  const irrigationRecommendationsBySensor = useMemo(() => {
    const latestPoint = latestEvaluatedPoints[latestEvaluatedPoints.length - 1] || null;
    const result: Record<string, IrrigationRecommendationResult> = {};

    sensorColumns.forEach((sensor) => {
      const evalObj = (latestPoint?.[`eval_${sensor}`] as MoistureEvaluation | undefined) ?? null;
      const rawVal = latestPoint ? Number(latestPoint[`raw_${sensor}`] ?? latestPoint[sensor]) : NaN;
      const isOffline = Boolean(isNaN(rawVal) || sensorStatus.offline.has(sensor));
      const isError = Boolean(!isOffline && sensorStatus.error.has(sensor));

      result[sensor] = computeIrrigationRecommendation({
        evaluation: evalObj,
        calibration: sensorCalibrations[sensor],
        forecast: forecastsBySensor[sensor] ?? null,
        manualThresholdAwPct: preIrrigationThresholds[sensor],
        isOffline,
        isError,
        lang,
      });
    });

    return result;
  }, [
    latestEvaluatedPoints,
    sensorColumns,
    sensorCalibrations,
    forecastsBySensor,
    preIrrigationThresholds,
    sensorStatus.offline,
    sensorStatus.error,
    lang,
  ]);

  const sectorIrrigationSummary = useMemo(() => {
    const entries = sensorColumns
      .filter((sensor) => Boolean(irrigationRecommendationsBySensor[sensor]))
      .map((sensor) => ({
        sensorKey: sensor,
        label: formatLocalizedSensorShort(sensor, sensorLabels[sensor], lang),
        recommendation: irrigationRecommendationsBySensor[sensor],
      }));
    return aggregateSectorIrrigationSummaries(entries, lang);
  }, [sensorColumns, sensorLabels, irrigationRecommendationsBySensor, lang]);

  const onTimeRangeChange = (range: Exclude<TimeRange, 'custom'>) => {
    setTimeRange(range);
    setZoomDomain(null);
    if (!isDemoMode && user) {
      updateUserPreferences(user.uid, { timeRange: range }).catch((err) => {
        console.error('Failed to save time range preference:', err);
      });
    }
  };

  const onCustomDateRangeChange = (range: CustomDateRange) => {
    setCustomDateRange(range);
    setTimeRange('custom');
    setZoomDomain(null);
  };

  const handleLocationChange = (nextLoc: LocationState) => {
    setLocation(nextLoc);
    if (!isDemoMode && user) {
      updateUserPreferences(user.uid, {
        locationLat: nextLoc.lat,
        locationLon: nextLoc.lon,
        locationLabel: nextLoc.label,
      }).catch((err) => {
        console.error('Failed to save location preference:', err);
      });
    }
  };

  const handleManualRefresh = () => {
    if (isDemoMode) return;
    historicalCacheRef.current.clear();
    fetchData();
    fetchWeatherData(location.lat, location.lon, true);
    fetchCustomStationsWeather(true);
  };

  const handleStartGuide = useCallback(() => {
    setIsChartView(false);
    setIsDashboardGuideOpen(true);
  }, []);

  const handleDemoCreateOwnFarm = useCallback(() => {
    recordDemoFunnelEvent('demo_signup_click');
    signInWithGoogle();
  }, [signInWithGoogle]);

  const handleSimulateDemoIrrigation = useCallback(
    (sensorKey: string, appliedM3Ha: number) => {
      if (!isDemoMode) return;
      const calibration = sensorCalibrations[sensorKey];
      if (!calibration) return;
      const result = applySimulatedIrrigationToDemoRows({
        rows: data,
        sensorKey,
        appliedM3Ha,
        calibration,
        referenceNowMs: DEMO_REFERENCE_NOW_MS,
      });
      recordDemoFunnelEvent('demo_simulate');
      setData(result.updatedRows);
      setDemoSimulatedEvents((prev) => ({
        ...prev,
        [sensorKey]: result.event,
      }));
      setDemoSimulatedTotalCount((count) => count + 1);
    },
    [data, isDemoMode, sensorCalibrations]
  );

  const handleResetDemo = useCallback(() => {
    if (!isDemoMode) return;
    const fresh = createInitialDemoFarmBundle();
    sensorColumnsRef.current = [...fresh.sensorColumns];
    rawRowCountRef.current = fresh.rows.length;
    setEnterprises([fresh.enterprise]);
    setActiveEnterpriseId(fresh.enterprise.id);
    setData(fresh.rows);
    setDateColumn(fresh.dateCol);
    setSensorColumns([...fresh.sensorColumns]);
    setSelectedSensors([...fresh.sensorColumns]);
    setSensorLabels({ ...fresh.sensorLabels });
    setSensorCalibrations({ ...fresh.sensorCalibrations });
    setPreIrrigationThresholds({ ...fresh.preIrrigationThresholds });
    setEtData(fresh.weather);
    setSheetDateBounds(fresh.dateBounds);
    setLocation(DEMO_FARM_LOCATION);
    setLastUpdated(new Date(DEMO_REFERENCE_NOW_MS));
    setDemoSimulatedEvents({});
    setDemoSimulatedTotalCount(0);
    setDemoConfigModified(false);
    setZoomDomain(null);
    setOverviewFilter('all');
  }, [isDemoMode]);

  const handleFocusSensor = (sensorName: string) => {
    setSelectedSensors([sensorName]);
    setForecastFocusSensor(sensorName);
    setIsChartView(true);
  };

  const handleBackToCards = () => {
    setIsChartView(false);
    setSelectedSensors([...sensorColumns]);
  };

  const handleSelectOverviewFilter = (filter: FarmOverviewFilter) => {
    setOverviewFilter(filter);
    if (isChartView) {
      setIsChartView(false);
      setSelectedSensors([...sensorColumns]);
    }
  };

  const handleCreateSharedField = useCallback(
    async (
      request: CreateSharedFieldRequest
    ): Promise<{ field: SharedFieldPassport; season: SharedFieldSeason }> => {
      if (isDemoMode || !user) {
        throw new Error('Shared fields are only available for signed-in users.');
      }

      let resolvedFarmId = request.farmId;
      if (!resolvedFarmId) {
        if (sharedFarms.length === 0) {
          const defaultFarm = await ensureDefaultSharedFarm(
            user.uid,
            request.newFarmName || activeEnterprise?.name || 'Моє господарство',
            request.region
          );
          resolvedFarmId = defaultFarm.id;
        } else {
          const createdFarm = await saveSharedFarmProfile(user.uid, {
            farmName: request.newFarmName || activeEnterprise?.name || 'Нове господарство',
            region: request.region,
            defaultPlotType: 'field',
            defaultAreaUnit: 'га',
          });
          resolvedFarmId = createdFarm.id;
        }
      }

      const field = await saveSharedFieldPassport(user.uid, {
        farmId: resolvedFarmId,
        fieldName: request.fieldName,
        areaHa: request.areaHa,
        country: 'Україна',
        region: request.region,
        latitude: request.latitude,
        longitude: request.longitude,
        cultivationType: request.cultivationType,
        soilType: request.soilType,
        irrigationType: request.irrigationType,
      });

      const season = await saveSharedFieldSeason(user.uid, {
        fieldId: field.id,
        year: request.year,
        cropType: request.cropType,
        hybridName: request.hybridName,
        plantingDate: request.plantingDate,
      });

      return { field, season };
    },
    [activeEnterprise?.name, isDemoMode, sharedFarms.length, user]
  );

  const handleCreateSharedSeason = useCallback(
    async (request: CreateSharedSeasonRequest): Promise<SharedFieldSeason> => {
      if (isDemoMode || !user) {
        throw new Error('Shared field seasons are only available for signed-in users.');
      }
      return saveSharedFieldSeason(user.uid, {
        fieldId: request.fieldId,
        year: request.year,
        cropType: request.cropType,
        hybridName: request.hybridName,
        plantingDate: request.plantingDate,
      });
    },
    [isDemoMode, user]
  );

  const handleApplyConfig = useCallback(
    async (payload: ConfigSavePayload): Promise<void> => {
      let finalCalibrations = payload.sensorCalibrations;

      if (isDemoMode) {
        setDemoConfigModified(true);
      } else if (user && activeEnterprise) {
        // Live outbound sync: propagate edits to shared field/season attributes back to Harvest Consulting DB
        if (!sharedSyncUnavailable && sharedFields.length > 0) {
          const fieldsById = new Map(sharedFields.map((f) => [f.id, f]));
          const seasonsById = new Map(sharedSeasons.map((s) => [s.seasonId, s]));
          const seasonsByFieldId = new Map<string, SharedFieldSeason[]>();
          sharedSeasons.forEach((s) => {
            const list = seasonsByFieldId.get(s.fieldId) || [];
            list.push(s);
            seasonsByFieldId.set(s.fieldId, list);
          });

          const syncedFieldIds = new Set<string>();
          const syncedSeasonKeys = new Set<string>();
          finalCalibrations = { ...payload.sensorCalibrations };

          for (const [sensorKey, cal] of Object.entries(payload.sensorCalibrations)) {
            const link = cal?.sharedFieldLink;
            if (!link) continue;
            const existingField = fieldsById.get(link.sharedFieldId);
            if (!existingField) continue;
            const existingSeason = link.sharedSeasonId
              ? seasonsById.get(link.sharedSeasonId)
              : pickPreferredSeasonForField(seasonsByFieldId.get(existingField.id) || []);

            const { fieldPatch, seasonPatch } = extractSharedUpdatesFromStation({
              existingField,
              existingSeason,
              stationLabel: payload.sensorLabels[sensorKey],
              calibration: cal,
            });

            if (fieldPatch && !syncedFieldIds.has(existingField.id)) {
              syncedFieldIds.add(existingField.id);
              try {
                await saveSharedFieldPassport(user.uid, fieldPatch, existingField.id);
              } catch (syncErr) {
                console.warn('Could not sync shared field update:', existingField.id, syncErr);
              }
            }

            if (seasonPatch) {
              const targetSeasonId =
                existingSeason && existingSeason.year === seasonPatch.year
                  ? existingSeason.seasonId
                  : undefined;
              const seasonDedupKey = `${existingField.id}:${targetSeasonId || seasonPatch.year}`;
              if (!syncedSeasonKeys.has(seasonDedupKey)) {
                syncedSeasonKeys.add(seasonDedupKey);
                try {
                  const savedSeason = await saveSharedFieldSeason(
                    user.uid,
                    seasonPatch,
                    targetSeasonId
                  );
                  if (!targetSeasonId || link.sharedSeasonId !== savedSeason.seasonId) {
                    finalCalibrations[sensorKey] = {
                      ...cal,
                      sharedFieldLink: {
                        ...link,
                        sharedSeasonId: savedSeason.seasonId,
                        sharedSeasonYear: savedSeason.year,
                        ...(savedSeason.hybridName ? { hybridName: savedSeason.hybridName } : {}),
                      },
                    };
                  }
                } catch (syncErr) {
                  console.warn('Could not sync shared season update:', existingField.id, syncErr);
                }
              }
            }
          }
        }

        const updatedIds = await saveEnterpriseStations(user.uid, activeEnterprise.id, {
          sensorColumns,
          selectedSensors: payload.selectedSensors,
          sensorLabels: payload.sensorLabels,
          preIrrigationThresholds: payload.preIrrigationThresholds,
          sensorCalibrations: finalCalibrations,
          existingDocIds:
            stationsLoadedForRef.current === activeEnterprise.id
              ? existingStationDocIdsRef.current
              : undefined,
        });
        existingStationDocIdsRef.current = updatedIds;
        setExistingStationDocIds(new Set(updatedIds));
        stationsLoadedForRef.current = activeEnterprise.id;
        setStationsBundleLoadedFor(activeEnterprise.id);
      }

      setProDraftOverride(null);
      setQuickSetupBaseBundle(null);
      setDraftVersion((v) => v + 1);

      startTransition(() => {
        setSelectedSensors(payload.selectedSensors);
        setSensorLabels(payload.sensorLabels);
        setPreIrrigationThresholds(payload.preIrrigationThresholds);
        setSensorCalibrations(finalCalibrations);
      });
    },
    [
      activeEnterprise,
      isDemoMode,
      sensorColumns,
      sharedFields,
      sharedSeasons,
      sharedSyncUnavailable,
      user,
    ]
  );

  const isDefaultDemoEnterprise = Boolean(
    activeEnterprise &&
      (activeEnterprise.isDefault || activeEnterprise.sheetId === DEFAULT_SHEET_ID)
  );

  const unconfiguredSensors = useMemo(() => {
    if (
      !activeEnterprise ||
      stationsBundleLoadedFor !== activeEnterprise.id ||
      sensorColumns.length === 0
    ) {
      return [];
    }
    return detectUnconfiguredStations(
      sensorColumns,
      sensorCalibrations,
      sensorLabels,
      existingStationDocIds,
      isDemoMode || isDefaultDemoEnterprise
    );
  }, [
    activeEnterprise,
    stationsBundleLoadedFor,
    sensorColumns,
    sensorCalibrations,
    sensorLabels,
    existingStationDocIds,
    isDemoMode,
    isDefaultDemoEnterprise,
  ]);

  const unfinishedQuickDraft = useMemo(() => {
    if (!activeEnterprise || sensorColumns.length === 0) return null;
    void draftVersion;
    return findAnyUnfinishedDraftForEnterprise(activeEnterprise.id, sensorColumns);
  }, [activeEnterprise, sensorColumns, draftVersion]);

  const handleOpenPreferredConfig = useCallback(
    (sensor: string | null = null, proStep: WizardStep = 1) => {
      if (configSetupMode === 'quick' && sensorColumns.length > 0) {
        if (sensor) {
          handleOpenQuickSetup(sensor, null, proStep === 6 ? 4 : null);
        } else {
          handleOpenQuickSetup(unfinishedQuickDraft?.sensorKey ?? null, unfinishedQuickDraft, null);
        }
        return;
      }
      handleOpenConfigModal(sensor, proStep);
    },
    [
      configSetupMode,
      sensorColumns.length,
      unfinishedQuickDraft,
      handleOpenQuickSetup,
      handleOpenConfigModal,
    ]
  );

  // Reset per-enterprise banner dismissal when switching farm
  useEffect(() => {
    setDismissedUnconfiguredBanner(false);
  }, [activeEnterprise?.id]);

  // Auto-open Quick Setup ONLY for brand-new unconfigured farms (never forces existing or demo users)
  useEffect(() => {
    if (
      !activeEnterprise ||
      isDemoMode ||
      isDefaultDemoEnterprise ||
      stationsBundleLoadedFor !== activeEnterprise.id ||
      sensorColumns.length === 0 ||
      isQuickSetupOpen ||
      isConfigModalOpen ||
      isEnterpriseModalOpen
    ) {
      return;
    }
    const isBrandNewFarm =
      existingStationDocIds.size === 0 && unconfiguredSensors.length === sensorColumns.length;
    if (!isBrandNewFarm) return;
    if (autoSetupTriggeredForRef.current === activeEnterprise.id) return;
    if (isAutoSetupDismissed(activeEnterprise.id)) return;

    autoSetupTriggeredForRef.current = activeEnterprise.id;
    setQuickSetupBaseBundle(null);
    setQuickSetupInitialSensor(unconfiguredSensors[0]);
    setQuickSetupInitialStep(null);
    setQuickSetupResumeDraft(unfinishedQuickDraft);
    setIsQuickSetupOpen(true);
  }, [
    activeEnterprise,
    isDemoMode,
    isDefaultDemoEnterprise,
    stationsBundleLoadedFor,
    sensorColumns.length,
    existingStationDocIds.size,
    unconfiguredSensors,
    unfinishedQuickDraft,
    isQuickSetupOpen,
    isConfigModalOpen,
    isEnterpriseModalOpen,
  ]);

  const openEnterpriseListModal = () => {
    if (isDemoMode) return;
    setEnterpriseModalInitialMode('list');
    setIsEnterpriseModalOpen(true);
  };

  const openAddEnterpriseModal = () => {
    if (isDemoMode) return;
    setEnterpriseModalInitialMode('form');
    setIsEnterpriseModalOpen(true);
  };

  const hasDemoChanges = demoSimulatedTotalCount > 0 || demoConfigModified;

  const latestEvaluatedPoint = latestEvaluatedPoints[latestEvaluatedPoints.length - 1] || null;

  const filteredDashboardSensors = useMemo(() => {
    if (!latestEvaluatedPoint) return sensorColumns;

    const evaluated = sensorColumns.map((sensor, originalIndex) => {
      const rawAdc = Number(latestEvaluatedPoint[`raw_${sensor}`] ?? latestEvaluatedPoint[sensor]);
      const isMissing = isNaN(rawAdc);
      const isOffline = Boolean(isMissing || sensorStatus.offline.has(sensor));
      const isError = Boolean(!isOffline && sensorStatus.error.has(sensor));
      const calibration = sensorCalibrations[sensor];
      const threshold = preIrrigationThresholds[sensor];
      const evaluation =
        (latestEvaluatedPoint[`eval_${sensor}`] as MoistureEvaluation | undefined) ??
        evaluateMoisture(rawAdc, calibration, threshold, todayDynamicContextBySensor[sensor]);
      const decision = evaluateIrrigationDecision({
        evaluation,
        forecast: forecastsBySensor[sensor],
        irrigationRecommendation: irrigationRecommendationsBySensor[sensor] ?? null,
        threshold,
        recentPoints: recent24hPointsBySensor[sensor],
        isOffline,
        isError,
        lang,
      });
      return {
        sensor,
        originalIndex,
        decision,
        priorityRank: getStationPriorityRank(decision.code),
      };
    });

    const filtered = evaluated.filter((item) =>
      matchesOverviewFilter(item.decision, overviewFilter)
    );

    if (sortMode === 'priority') {
      filtered.sort((a, b) =>
        a.priorityRank !== b.priorityRank
          ? a.priorityRank - b.priorityRank
          : a.originalIndex - b.originalIndex
      );
    }

    return filtered.map((item) => item.sensor);
  }, [
    overviewFilter,
    sortMode,
    latestEvaluatedPoint,
    sensorColumns,
    sensorStatus.offline,
    sensorStatus.error,
    sensorCalibrations,
    preIrrigationThresholds,
    todayDynamicContextBySensor,
    forecastsBySensor,
    irrigationRecommendationsBySensor,
    recent24hPointsBySensor,
    lang,
  ]);

  useEffect(() => {
    if (
      hasAutoOpenedGuideRef.current ||
      isChartView ||
      !enterprisesLoaded ||
      !activeEnterprise ||
      isLoading ||
      filteredDashboardSensors.length === 0 ||
      isQuickSetupOpen ||
      isConfigModalOpen ||
      isEnterpriseModalOpen ||
      isInstructionsOpen
    ) {
      return;
    }
    try {
      if (localStorage.getItem(DASHBOARD_GUIDE_STORAGE_KEY) === 'true') {
        hasAutoOpenedGuideRef.current = true;
        return;
      }
    } catch {
      // Continue and show guide if storage is restricted
    }
    hasAutoOpenedGuideRef.current = true;
    const timer = window.setTimeout(() => {
      setIsDashboardGuideOpen(true);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    isChartView,
    enterprisesLoaded,
    activeEnterprise,
    isLoading,
    filteredDashboardSensors.length,
    isQuickSetupOpen,
    isConfigModalOpen,
    isEnterpriseModalOpen,
    isInstructionsOpen,
  ]);

  const activeGaugeMonitor = hoveredGaugeMonitor ?? pinnedGaugeMonitor;

  const handleTogglePinGaugeMonitor = useCallback((payload: HoveredGaugeMonitorPayload) => {
    setPinnedGaugeMonitor((prev) => (prev?.sensorKey === payload.sensorKey ? null : payload));
  }, []);

  const handleOpenCombinedChartFromMonitor = useCallback(() => {
    setHoveredGaugeMonitor(null);
    setPinnedGaugeMonitor(null);
    setSelectedSensors([...sensorColumns]);
    setChartViewMode('moisture');
    setIsChartView(true);
  }, [sensorColumns]);

  useEffect(() => {
    if (!pinnedGaugeMonitor) return;
    const handleDismiss = (e: KeyboardEvent | MouseEvent) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === 'Escape') setPinnedGaugeMonitor(null);
      } else {
        setPinnedGaugeMonitor(null);
      }
    };
    window.addEventListener('keydown', handleDismiss);
    window.addEventListener('click', handleDismiss);
    return () => {
      window.removeEventListener('keydown', handleDismiss);
      window.removeEventListener('click', handleDismiss);
    };
  }, [pinnedGaugeMonitor]);

  useEffect(() => {
    setHoveredGaugeMonitor(null);
    setPinnedGaugeMonitor(null);
  }, [activeEnterprise?.id, isChartView, isDiagnosticsView]);

  const chartSensors = selectedSensors.length > 0 ? selectedSensors : sensorColumns;
  const chartColors = chartSensors.map((s) => COLORS[sensorColumns.indexOf(s) % COLORS.length]);
  const activeForecastSensor =
    forecastFocusSensor && chartSensors.includes(forecastFocusSensor)
      ? forecastFocusSensor
      : chartSensors[0] || sensorColumns[0] || '';
  const isShowingForecast =
    chartViewMode === 'forecast' &&
    Boolean(activeForecastSensor && forecastsBySensor[activeForecastSensor]);

  return (
    <div className="min-h-screen min-h-[100dvh] bg-gray-200 dark:bg-black flex flex-col items-center transition-colors duration-500 overflow-x-clip">
      {isDiagnosticsView && activeEnterprise ? (
        <TechnicalDiagnosticsView
          enterprise={activeEnterprise}
          enterpriseDisplayName={getLocalizedEnterpriseName(activeEnterprise.name, lang)}
          sensorColumns={sensorColumns}
          sensorLabels={sensorLabels}
          sensorCalibrations={sensorCalibrations}
          isAdmin={canViewLoginStats}
          isDemoMode={isDemoMode}
          isDarkMode={isDarkMode}
          onBack={() => setIsDiagnosticsView(false)}
        />
      ) : !isChartView ? (
        <>
          {/* White Top Bar */}
          <header className="sticky top-0 z-30 w-full bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-b border-gray-200/90 dark:border-gray-800 shadow-sm">
            <div className="w-full max-w-[1600px] mx-auto px-2.5 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-3">
              <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink-0">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-emerald-600 dark:bg-emerald-500 text-white flex items-center justify-center shadow-sm shrink-0">
                  <Droplets className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={2.5} />
                </div>
                <h1 className="text-[14px] sm:text-xl font-black text-gray-900 dark:text-white tracking-tight truncate whitespace-nowrap">
                  {t('Розумний полив', 'Smart Irrigation')}
                </h1>
              </div>

              {/* Embedded Top-Bar Moisture Monitor (Desktop center slot) */}
              {activeEnterprise && !firestoreError && !fetchError && sensorColumns.length > 0 && (
                <div className="hidden lg:flex flex-1 min-w-[280px] max-w-[680px] mx-1 xl:mx-3">
                  <TopBarMoistureMonitor
                    sensorColumns={sensorColumns}
                    sparklineBySensor={sparklineBySensor}
                    sparklineWindowMs={sparklineWindowMs}
                    colors={COLORS}
                    activePeriodLabel={activePeriodLabel}
                    activeGauge={activeGaugeMonitor}
                    isPinned={Boolean(pinnedGaugeMonitor && !hoveredGaugeMonitor)}
                    onUnpin={() => {
                      setHoveredGaugeMonitor(null);
                      setPinnedGaugeMonitor(null);
                    }}
                    onOpenFullChart={handleOpenCombinedChartFromMonitor}
                  />
                </div>
              )}

              <div className="flex items-center gap-1 sm:gap-2 min-w-0 shrink-0">
                {activeEnterprise && !firestoreError && !fetchError && (
                  <button
                    type="button"
                    onClick={() => setIsVoiceAssistantOpen(true)}
                    className="min-h-[36px] sm:min-h-[40px] flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl sm:rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 dark:hover:bg-emerald-500 dark:hover:text-white text-emerald-800 dark:text-emerald-300 shadow-sm transition-all shrink-0 active:scale-95"
                    title={t('Голосовий агроном — звіт по всіх станціях', 'Voice Agronomist — report for all stations')}
                    aria-label={t('Голосовий агроном', 'Voice Agronomist')}
                  >
                    <AudioLines className="w-4 h-4 shrink-0" />
                    <span className="hidden xl:inline text-xs font-black whitespace-nowrap">
                      {t('Голосовий агроном', 'Voice Agronomist')}
                    </span>
                  </button>
                )}
                <LanguageSwitcher compact />
                <button
                  type="button"
                  onClick={() => setIsDarkMode((prev) => !prev)}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-amber-300 flex items-center justify-center border border-gray-200 dark:border-gray-700 hover:bg-gray-900 hover:text-white dark:hover:bg-white dark:hover:text-gray-900 transition-all shadow-sm shrink-0 active:scale-95"
                  title={isDarkMode ? t('Увімкнути світлу тему (день)', 'Switch to light theme (day)') : t('Увімкнути темну тему (ніч)', 'Switch to dark theme (night)')}
                  aria-label={isDarkMode ? t('Увімкнути світлу тему', 'Switch to light theme') : t('Увімкнути темну тему', 'Switch to dark theme')}
                >
                  {isDarkMode ? (
                    <svg viewBox="0 0 24 24" className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px]" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="5" /><path d="M12 1v2" /><path d="M12 21v2" /><path d="M4.22 4.22l1.42 1.42" /><path d="M18.36 18.36l1.42 1.42" /><path d="M1 12h2" /><path d="M21 12h2" /><path d="M4.22 19.78l1.42-1.42" /><path d="M18.36 5.64l1.42-1.42" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px]" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                    </svg>
                  )}
                </button>
                <UserProfileMenu
                  enterpriseCount={enterprises.length}
                  onOpenEnterprises={openEnterpriseListModal}
                  onOpenDiagnostics={
                    activeEnterprise && !firestoreError && !fetchError
                      ? () => {
                          setIsChartView(false);
                          setIsDiagnosticsView(true);
                        }
                      : undefined
                  }
                  onOpenLoginStats={canViewLoginStats ? () => setIsLoginStatsOpen(true) : undefined}
                  hasDemoChanges={hasDemoChanges}
                  onResetDemo={isDemoMode ? handleResetDemo : undefined}
                  onCreateOwnFarm={isDemoMode ? handleDemoCreateOwnFarm : undefined}
                  onStartGuide={handleStartGuide}
                  compact
                />
              </div>
            </div>

            {/* Embedded Top-Bar Moisture Monitor (Compact strip for mobile & tablet < lg) */}
            {activeEnterprise && !firestoreError && !fetchError && sensorColumns.length > 0 && (
              <div className="lg:hidden w-full max-w-[1600px] mx-auto px-2.5 sm:px-4 pb-2">
                <TopBarMoistureMonitor
                  sensorColumns={sensorColumns}
                  sparklineBySensor={sparklineBySensor}
                  sparklineWindowMs={sparklineWindowMs}
                  colors={COLORS}
                  activePeriodLabel={activePeriodLabel}
                  activeGauge={activeGaugeMonitor}
                  isPinned={Boolean(pinnedGaugeMonitor && !hoveredGaugeMonitor)}
                  onUnpin={() => {
                    setHoveredGaugeMonitor(null);
                    setPinnedGaugeMonitor(null);
                  }}
                  onOpenFullChart={handleOpenCombinedChartFromMonitor}
                  compact
                />
              </div>
            )}
          </header>

          <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-4 pt-3.5 pb-36 lg:pb-24 sm:pt-5 [@media(orientation:landscape)_and_(max-height:500px)]:pb-8 [@media(orientation:landscape)_and_(max-height:500px)]:pt-4">
            <main className="w-full flex flex-col items-center">
            {!enterprisesLoaded || isAutoBindingBrowserData ? (
              <div className="mt-20 flex flex-col items-center gap-3">
                <Loader />
                {isAutoBindingBrowserData && (
                  <p className="text-xs font-bold text-gray-500 dark:text-gray-400 text-center">
                    {t(
                      'Прив’язуємо збережені дані з браузера до вашого профілю...',
                      'Linking saved browser settings to your profile...'
                    )}
                  </p>
                )}
              </div>
            ) : firestoreError ? (
              <div className="mt-10 w-full max-w-lg bg-white dark:bg-gray-900 rounded-[2rem] p-6 sm:p-8 shadow-xl border border-red-200 dark:border-red-900/50 text-center space-y-4">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-red-50 dark:bg-red-900/30 text-red-500 flex items-center justify-center">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-gray-900 dark:text-white">
                    {t('Не вдалося завантажити профіль', 'Failed to load profile')}
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5 font-medium leading-relaxed">
                    {t(
                      'Перевірте інтернет-з’єднання та спробуйте оновити сторінку.',
                      'Please check your internet connection and reload the page.'
                    )}
                  </p>
                </div>
                <button
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wider shadow-md active:scale-95 transition-all"
                >
                  <RefreshCw className="w-4 h-4" />
                  {t('Оновити', 'Reload')}
                </button>
              </div>
            ) : !activeEnterprise ? (
              <EmptyFarmOnboarding
                userName={profile.displayName}
                hasLegacyLocalData={hasLegacyData}
                isBusy={isOnboardingBusy}
                onAddFarm={openAddEnterpriseModal}
                onConnectDemoFarm={handleConnectDemoFarm}
                onImportLocalData={handleImportLocalData}
              />
            ) : isLoading && data.length === 0 ? (
              <div className="mt-20">
                <Loader />
              </div>
            ) : fetchError ? (
              <div className="mt-10 w-full max-w-lg bg-white dark:bg-gray-900 rounded-[2rem] p-6 sm:p-8 shadow-xl border border-red-200 dark:border-red-900/50 text-center space-y-4">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-red-50 dark:bg-red-900/30 text-red-500 flex items-center justify-center">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-gray-900 dark:text-white">
                    {t('Не вдалося завантажити таблицю', 'Failed to load spreadsheet')}
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5 font-medium leading-relaxed">
                    {translateAppError(fetchError, lang)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <button
                    onClick={openEnterpriseListModal}
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wider shadow-md active:scale-95 transition-all flex items-center gap-2"
                  >
                    <Building2 className="w-4 h-4" />
                    {t('Налаштувати підприємство', 'Configure farm')}
                  </button>
                  <button
                    onClick={handleManualRefresh}
                    className="px-4 py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-black uppercase tracking-wider active:scale-95 transition-all flex items-center gap-2"
                  >
                    <RefreshCw className="w-4 h-4" />
                    {t('Повторити', 'Retry')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="w-full space-y-3.5">
                {unfinishedQuickDraft && (
                  <div className="w-full rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-black text-emerald-950 dark:text-emerald-200">
                          {t('Є незавершене швидке налаштування', 'You have an unfinished quick setup')}
                        </p>
                        <p className="text-[11px] font-medium text-emerald-800/80 dark:text-emerald-300/80 truncate">
                          {unfinishedQuickDraft.fieldName.trim() || unfinishedQuickDraft.sensorKey}
                          {' · '}
                          {t(`Крок ${unfinishedQuickDraft.step} із 6`, `Step ${unfinishedQuickDraft.step} of 6`)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenQuickSetup(unfinishedQuickDraft.sensorKey, unfinishedQuickDraft)
                        }
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition-all active:scale-95"
                      >
                        {t('Продовжити', 'Resume')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (activeEnterprise) {
                            clearQuickSetupDraft(activeEnterprise.id, unfinishedQuickDraft.sensorKey);
                            setDraftVersion((v) => v + 1);
                          }
                        }}
                        className="min-w-[38px] min-h-[38px] rounded-xl text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 flex items-center justify-center"
                        title={t('Скасувати чернетку', 'Discard draft')}
                        aria-label={t('Скасувати чернетку', 'Discard draft')}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {!unfinishedQuickDraft &&
                  unconfiguredSensors.length > 0 &&
                  !dismissedUnconfiguredBanner && (
                    <div className="w-full rounded-2xl bg-blue-50/90 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                          <Sparkles className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-black text-blue-950 dark:text-blue-200">
                            {unconfiguredSensors.length === 1
                              ? t('Знайдено нову неналаштовану станцію', 'Found a new unconfigured station')
                              : t(
                                  `Знайдено нові неналаштовані станції (${unconfiguredSensors.length})`,
                                  `Found ${unconfiguredSensors.length} new unconfigured stations`
                                )}
                          </p>
                          <p className="text-[11px] font-medium text-blue-800/80 dark:text-blue-300/80">
                            {t(
                              'Пройдіть швидке налаштування поля за 1 хвилину або налаштуйте у професійному режимі.',
                              'Complete quick field setup in 1 minute or configure in Professional mode.'
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenQuickSetup(unconfiguredSensors[0], null)}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black transition-all active:scale-95"
                        >
                          {t('Швидке налаштування', 'Quick setup')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDismissedUnconfiguredBanner(true);
                            if (activeEnterprise) markAutoSetupDismissed(activeEnterprise.id);
                          }}
                          className="min-w-[38px] min-h-[38px] rounded-xl text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/40 flex items-center justify-center"
                          title={t('Приховати підказку', 'Dismiss')}
                          aria-label={t('Приховати підказку', 'Dismiss')}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                <CurrentStatus
                  lastUpdated={lastUpdated}
                  latestDataPoint={latestEvaluatedPoint}
                  lastPoints={latestEvaluatedPoints}
                  displaySensors={filteredDashboardSensors}
                  totalSensorCount={sensorColumns.length}
                  activeSensors={selectedSensors}
                  colors={COLORS}
                  preIrrigationThresholds={preIrrigationThresholds}
                  sensorLabels={sensorLabels}
                  sensorCalibrations={sensorCalibrations}
                  forecastsBySensor={forecastsBySensor}
                  irrigationRecommendationsBySensor={irrigationRecommendationsBySensor}
                  sectorIrrigationSummary={sectorIrrigationSummary}
                  sparkline24hBySensor={sparklineBySensor}
                  recent24hPointsBySensor={recent24hPointsBySensor}
                  sparklinePeriodLabel={activePeriodLabel}
                  sparklineWindowMs={sparklineWindowMs}
                  errorSensors={sensorStatus.error}
                  offlineSensors={sensorStatus.offline}
                  batteryDisconnectedSensors={sensorStatus.batteryDisconnected}
                  onSensorFocus={handleFocusSensor}
                  onResetView={() => setSelectedSensors([...sensorColumns])}
                  onClearFilter={() => setOverviewFilter('all')}
                  onStartGuide={handleStartGuide}
                  sortMode={sortMode}
                  onToggleSortMode={handleToggleSortMode}
                  onOpenSensorConfig={(sensor) => handleOpenPreferredConfig(sensor, 6)}
                  activeMonitorSensorKey={activeGaugeMonitor?.sensorKey ?? null}
                  onGaugeHoverChange={setHoveredGaugeMonitor}
                  onGaugePinToggle={handleTogglePinGaugeMonitor}
                  isGrid={true}
                  isDemoMode={isDemoMode}
                />

                {isDemoMode && (
                  <DemoProductInfoCard
                    authLoading={authLoading}
                    onOpenInstructions={() => setIsInstructionsOpen(true)}
                    onCreateOwnFarm={handleDemoCreateOwnFarm}
                  />
                )}
              </div>
            )}
            </main>
          </div>
        </>
      ) : (
        <>
          <header className="sticky top-0 z-30 w-full bg-white/95 dark:bg-gray-900/95 backdrop-blur-xl border-b border-gray-200/90 dark:border-gray-800 px-2.5 sm:px-4 py-2 sm:py-3 flex justify-center [@media(orientation:landscape)_and_(max-height:500px)]:hidden">
            <div className="w-full max-w-7xl flex items-center justify-between gap-1.5 sm:gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <button
                  onClick={handleBackToCards}
                  className="min-h-[38px] sm:min-h-[40px] flex items-center gap-1 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 font-black text-xs hover:bg-gray-100 dark:hover:bg-gray-700 transition-all shadow-sm active:scale-95 whitespace-nowrap shrink-0"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
                  <span className="hidden sm:inline">{t('Назад до полів', 'Back to fields')}</span>
                  <span className="sm:hidden">{t('Назад', 'Back')}</span>
                </button>
                <TimeRangePicker
                  timeRange={timeRange}
                  customDateRange={customDateRange}
                  availableDateBounds={availableDateBounds}
                  onSelectPreset={onTimeRangeChange}
                  onSelectCustomRange={onCustomDateRangeChange}
                  placement="bottom"
                  align="left"
                  variant="header"
                />
              </div>

              <div className="flex items-center gap-1 sm:gap-3 shrink-0">
                <div className="hidden sm:flex flex-col items-end">
                  <span className="text-[10px] font-black text-gray-400 dark:text-gray-500 uppercase leading-none">
                    {t('Зараз перегляд', 'Now viewing')}
                  </span>
                  <span className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-tighter">
                    {selectedSensors.length === 1
                      ? formatLocalizedSensorShort(selectedSensors[0], sensorLabels[selectedSensors[0]], lang)
                      : t('Всі датчики', 'All sensors')}
                  </span>
                </div>

                <LanguageSwitcher compact />

                <button
                  type="button"
                  onClick={() => setIsDarkMode((prev) => !prev)}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-amber-300 flex items-center justify-center border border-gray-200 dark:border-gray-700 hover:bg-gray-900 hover:text-white dark:hover:bg-white dark:hover:text-gray-900 transition-all shadow-sm shrink-0 active:scale-95"
                  title={isDarkMode ? t('Увімкнути світлу тему (день)', 'Switch to light theme (day)') : t('Увімкнути темну тему (ніч)', 'Switch to dark theme (night)')}
                  aria-label={isDarkMode ? t('Увімкнути світлу тему', 'Switch to light theme') : t('Увімкнути темну тему', 'Switch to dark theme')}
                >
                  {isDarkMode ? (
                    <svg viewBox="0 0 24 24" className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px]" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="5" /><path d="M12 1v2" /><path d="M12 21v2" /><path d="M4.22 4.22l1.42 1.42" /><path d="M18.36 18.36l1.42 1.42" /><path d="M1 12h2" /><path d="M21 12h2" /><path d="M4.22 19.78l1.42-1.42" /><path d="M18.36 5.64l1.42-1.42" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px]" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                    </svg>
                  )}
                </button>

                <UserProfileMenu
                  enterpriseCount={enterprises.length}
                  onOpenEnterprises={openEnterpriseListModal}
                  onOpenLoginStats={canViewLoginStats ? () => setIsLoginStatsOpen(true) : undefined}
                  hasDemoChanges={hasDemoChanges}
                  onResetDemo={isDemoMode ? handleResetDemo : undefined}
                  onCreateOwnFarm={isDemoMode ? handleDemoCreateOwnFarm : undefined}
                  onStartGuide={handleStartGuide}
                  compact
                />
              </div>
            </div>
          </header>

          <main className="w-full flex-grow px-2 sm:px-4 pt-2 sm:pt-4 pb-32 lg:pb-24 [@media(orientation:landscape)_and_(max-height:500px)]:pb-14 [@media(orientation:landscape)_and_(max-height:500px)]:pt-2 flex justify-center max-w-7xl">
            {isLoading && data.length === 0 ? (
              <Loader />
            ) : (
              <div className="w-full">
                <div
                  className={`bg-white dark:bg-gray-900 p-2.5 sm:p-4 rounded-[1.5rem] sm:rounded-[2rem] shadow-2xl border border-gray-300 dark:border-gray-800 relative transition-all flex flex-col gap-2 sm:gap-2.5 ${
                    isShowingForecast
                      ? 'min-h-[460px] lg:h-[calc(100vh-170px)] lg:overflow-hidden'
                      : 'h-[calc(100dvh-204px)] sm:h-[calc(100dvh-185px)] lg:h-[calc(100vh-170px)] overflow-hidden min-h-[340px] sm:min-h-[420px] [@media(orientation:landscape)_and_(max-height:500px)]:h-[calc(100dvh-24px)] [@media(orientation:landscape)_and_(max-height:500px)]:min-h-[260px]'
                  }`}
                >
                  <div className="shrink-0 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-1.5 sm:gap-2 pb-2 sm:pb-2.5 border-b border-gray-100 dark:border-gray-800/80">
                    <div className="flex items-center gap-1.5 w-full lg:w-auto">
                      {/* Landscape-only inline Back button (when top header collapses in landscape mobile) */}
                      <button
                        type="button"
                        onClick={handleBackToCards}
                        aria-label={t('Назад до полів', 'Back to fields')}
                        className="hidden [@media(orientation:landscape)_and_(max-height:500px)]:inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200 border border-gray-200 dark:border-gray-700 shrink-0 active:scale-95"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
                      </button>

                      <div
                        className="grid grid-cols-3 sm:flex sm:items-center gap-1 sm:gap-1.5 w-full sm:w-auto"
                        role="tablist"
                        aria-label={t('Режим перегляду графіків', 'Chart view tabs')}
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={chartViewMode === 'forecast'}
                          onClick={() => setChartViewMode('forecast')}
                          className={`min-h-[38px] sm:min-h-[40px] px-1.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-black tracking-tight transition-all inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap ${
                            chartViewMode === 'forecast'
                              ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-500/25'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                          }`}
                        >
                          <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                          <span className="hidden sm:inline">{t('Прогноз поливу', 'Irrigation forecast')}</span>
                          <span className="sm:hidden truncate">{t('Прогноз', 'Forecast')}</span>
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={chartViewMode === 'moisture'}
                          onClick={() => setChartViewMode('moisture')}
                          className={`min-h-[38px] sm:min-h-[40px] px-1.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-black tracking-tight transition-all inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap ${
                            chartViewMode === 'moisture'
                              ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/25'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                          }`}
                        >
                          <Droplets className="w-3.5 h-3.5 shrink-0" />
                          <span className="hidden sm:inline">{t('Вологість ґрунту', 'Soil moisture')}</span>
                          <span className="sm:hidden truncate">{t('Вологість', 'Moisture')}</span>
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={chartViewMode === 'temperature'}
                          onClick={() => setChartViewMode('temperature')}
                          className={`min-h-[38px] sm:min-h-[40px] px-1.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-black tracking-tight transition-all inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap ${
                            chartViewMode === 'temperature'
                              ? 'bg-orange-600 text-white shadow-sm shadow-orange-500/25'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                          }`}
                        >
                          <Thermometer className="w-3.5 h-3.5 shrink-0" />
                          <span className="hidden sm:inline">{t('Температура ґрунту', 'Soil temperature')}</span>
                          <span className="sm:hidden truncate">{t('Температ.', 'Temp.')}</span>
                        </button>
                      </div>
                    </div>

                    {/* Chart Interval Switcher + Mobile Station Label */}
                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-1.5 sm:gap-2 px-0.5 sm:px-0 min-w-0">
                      <span className="sm:hidden text-[11px] font-black text-gray-800 dark:text-gray-100 truncate">
                        {selectedSensors.length === 1
                          ? formatLocalizedSensorTitle(selectedSensors[0], sensorLabels[selectedSensors[0]], lang)
                          : t('Усі датчики', 'All sensors')}
                      </span>
                      {!isShowingForecast ? (
                        <TimeRangePicker
                          timeRange={timeRange}
                          customDateRange={customDateRange}
                          availableDateBounds={availableDateBounds}
                          onSelectPreset={onTimeRangeChange}
                          onSelectCustomRange={onCustomDateRangeChange}
                          placement="bottom"
                          align="right"
                          variant="chartBar"
                        />
                      ) : (
                        activePeriodLabel && (
                          <span className="text-[11px] sm:text-xs font-semibold text-gray-400 dark:text-gray-500 tabular-nums whitespace-nowrap shrink-0">
                            {activePeriodLabel}
                          </span>
                        )
                      )}
                    </div>
                  </div>

                  <div className="flex-1 min-h-0 w-full">
                    {isShowingForecast ? (
                      <IrrigationForecastPanel
                        sensorName={activeForecastSensor}
                        sensorTitle={formatLocalizedSensorTitle(
                          activeForecastSensor,
                          sensorLabels[activeForecastSensor],
                          lang
                        )}
                        forecast={forecastsBySensor[activeForecastSensor]}
                        irrigationRecommendation={
                          irrigationRecommendationsBySensor[activeForecastSensor] ?? null
                        }
                        sectorSummary={
                          sectorIrrigationSummary.sectors.find((sec) =>
                            sec.sensorKeys.includes(activeForecastSensor)
                          ) ?? null
                        }
                        availableSensors={chartSensors.map((s) => ({
                          id: s,
                          title: formatLocalizedSensorTitle(s, sensorLabels[s], lang),
                        }))}
                        onSelectSensor={(sensorId) => setForecastFocusSensor(sensorId)}
                        onOpenConfig={() => handleOpenPreferredConfig(activeForecastSensor, 6)}
                        isDemoMode={isDemoMode}
                        demoSimulatorSlot={
                          isDemoMode ? (
                            <DemoIrrigationSimulator
                              sensorKey={activeForecastSensor}
                              sensorTitle={formatLocalizedSensorTitle(
                                activeForecastSensor,
                                sensorLabels[activeForecastSensor],
                                lang
                              )}
                              calibration={sensorCalibrations[activeForecastSensor]}
                              forecast={forecastsBySensor[activeForecastSensor]}
                              recommendation={
                                irrigationRecommendationsBySensor[activeForecastSensor] ?? null
                              }
                              lastEventForSensor={demoSimulatedEvents[activeForecastSensor] ?? null}
                              hasAnyDemoChanges={hasDemoChanges}
                              onSimulateIrrigation={handleSimulateDemoIrrigation}
                              onResetDemo={handleResetDemo}
                            />
                          ) : null
                        }
                      />
                    ) : chartViewMode === 'temperature' ? (
                      <TemperatureChart
                        data={processedData}
                        selectedSensors={chartSensors}
                        zoomDomain={zoomDomain}
                        setZoomDomain={setZoomDomain}
                        colors={chartColors}
                        etData={etData}
                        sensorLabels={sensorLabels}
                        periodLabel={activePeriodLabel}
                        isLoadingPeriod={isPeriodLoading}
                        onResetTimeRange={() => onTimeRangeChange('all')}
                      />
                    ) : (
                      <SoilMoistureChart
                        data={processedData}
                        selectedSensors={chartSensors}
                        zoomDomain={zoomDomain}
                        setZoomDomain={setZoomDomain}
                        colors={chartColors}
                        sensorLabels={sensorLabels}
                        preIrrigationThresholds={preIrrigationThresholds}
                        sensorCalibrations={sensorCalibrations}
                        forecastsBySensor={forecastsBySensor}
                        dynamicContextBySensor={todayDynamicContextBySensor}
                        periodLabel={activePeriodLabel}
                        disableForecastLine={isHistoricalCustomRange}
                        isLoadingPeriod={isPeriodLoading}
                        onResetTimeRange={() => onTimeRangeChange('all')}
                      />
                    )}
                  </div>
                </div>
              </div>
            )}
          </main>
        </>
      )}

      {activeEnterprise && !isDiagnosticsView && (
        <Controls
          selectedSensors={selectedSensors}
          timeRange={timeRange}
          customDateRange={customDateRange}
          availableDateBounds={availableDateBounds}
          onTimeRangeChange={onTimeRangeChange}
          onCustomDateRangeChange={onCustomDateRangeChange}
          isRefreshing={isLoading || isPeriodLoading}
          onRefresh={handleManualRefresh}
          zoomDomain={zoomDomain}
          onZoomReset={() => setZoomDomain(null)}
          location={location}
          onLocationChange={handleLocationChange}
          onOpenInstructions={() => setIsInstructionsOpen(true)}
          onStartGuide={handleStartGuide}
          onOpenConfig={() => handleOpenPreferredConfig(null, 1)}
          onOpenQuickSetup={
            sensorColumns.length > 0
              ? () => handleOpenQuickSetup(unfinishedQuickDraft?.sensorKey ?? null, unfinishedQuickDraft)
              : undefined
          }
          onOpenDiagnostics={
            !firestoreError && !fetchError
              ? () => {
                  setIsChartView(false);
                  setIsDiagnosticsView(true);
                }
              : undefined
          }
          onOpenEnterprises={openEnterpriseListModal}
          onOpenLoginStats={canViewLoginStats ? () => setIsLoginStatsOpen(true) : undefined}
          activeEnterpriseName={getLocalizedEnterpriseName(activeEnterprise.name, lang)}
          lastUpdated={lastUpdated}
          isDemoMode={isDemoMode}
          sensorStatus={
            !firestoreError && !fetchError
              ? {
                  sensorColumns,
                  sensorLabels,
                  sensorCalibrations,
                  preIrrigationThresholds,
                  latestDataPoint: latestEvaluatedPoint,
                  forecastsBySensor,
                  irrigationRecommendationsBySensor,
                  todayDynamicContextBySensor,
                  recent24hPointsBySensor,
                  errorSensors: sensorStatus.error,
                  offlineSensors: sensorStatus.offline,
                  activeFilter: overviewFilter,
                  onSelectFilter: handleSelectOverviewFilter,
                  isLoading,
                }
              : undefined
          }
        />
      )}

      {activeEnterprise && (
        <VoiceAssistant
          isOpen={isVoiceAssistantOpen}
          onClose={() => setIsVoiceAssistantOpen(false)}
          enterpriseId={activeEnterprise.id}
          enterpriseName={activeEnterprise.name}
          sheetId={activeEnterprise.sheetId}
          sheetName={activeEnterprise.sheetName}
          boundReceiverIds={activeEnterprise.boundReceiverIds}
          isAdmin={canViewLoginStats}
          sensorColumns={sensorColumns}
          latestDataPoint={latestEvaluatedPoint}
          sensorLabels={sensorLabels}
          sensorCalibrations={sensorCalibrations}
          preIrrigationThresholds={preIrrigationThresholds}
          forecastsBySensor={forecastsBySensor}
          irrigationRecommendationsBySensor={irrigationRecommendationsBySensor}
          sectorIrrigationSummary={sectorIrrigationSummary}
          recent24hPointsBySensor={recent24hPointsBySensor}
          todayDynamicContextBySensor={todayDynamicContextBySensor}
          errorSensors={sensorStatus.error}
          offlineSensors={sensorStatus.offline}
          batteryDisconnectedSensors={sensorStatus.batteryDisconnected}
          lastUpdated={lastUpdated}
          isDemoMode={isDemoMode}
          onOpenDiagnostics={
            !firestoreError && !fetchError
              ? () => {
                  setIsVoiceAssistantOpen(false);
                  setIsChartView(false);
                  setIsDiagnosticsView(true);
                }
              : undefined
          }
        />
      )}

      <EnterpriseModal
        isOpen={isEnterpriseModalOpen}
        onClose={() => setIsEnterpriseModalOpen(false)}
        enterprises={enterprises}
        activeEnterpriseId={activeEnterprise?.id || ''}
        onSelectEnterprise={handleSelectEnterprise}
        onSaveEnterprise={handleSaveEnterprise}
        onDeleteEnterprise={handleDeleteEnterprise}
        initialMode={enterpriseModalInitialMode}
        sharedFarms={isDemoMode ? [] : sharedFarms}
      />

      {activeEnterprise && (
        <ConfigurationModal
          isOpen={isConfigModalOpen}
          onClose={() => {
            setIsConfigModalOpen(false);
            setProDraftOverride(null);
          }}
          enterpriseName={getLocalizedEnterpriseName(activeEnterprise.name, lang)}
          onOpenEnterprises={openEnterpriseListModal}
          sensorColumns={sensorColumns}
          selectedSensors={selectedSensors}
          sensorLabels={sensorLabels}
          preIrrigationThresholds={preIrrigationThresholds}
          sensorCalibrations={sensorCalibrations}
          onApplyConfig={handleApplyConfig}
          latestData={latestRawPointForConfig}
          etData={etData}
          stationWeatherCache={stationWeatherCache}
          historicalAirTempCache={historicalAirTempCache}
          enterpriseLocation={location}
          isDemoMode={isDemoMode}
          initialSensor={configTarget.sensor}
          initialStep={configTarget.step}
          draftOverride={proDraftOverride}
          onSwitchToQuick={handleSwitchProToQuick}
          sharedFarms={sharedFarms}
          sharedFields={sharedFields}
          sharedSeasons={sharedSeasons}
          sharedSyncUnavailable={sharedSyncUnavailable}
          preferredSharedFarmId={activeEnterprise.sharedFarmId}
          onCreateSharedField={handleCreateSharedField}
          onCreateSharedSeason={handleCreateSharedSeason}
          customCrops={customCrops}
          onSaveCustomCrop={handleSaveCustomCrop}
          onDeleteCustomCrop={handleDeleteCustomCrop}
        />
      )}

      {activeEnterprise && (
        <QuickSetupWizard
          isOpen={isQuickSetupOpen}
          onClose={() => {
            setIsQuickSetupOpen(false);
            setQuickSetupBaseBundle(null);
            setQuickSetupInitialStep(null);
            if (activeEnterprise) {
              markAutoSetupDismissed(activeEnterprise.id);
            }
            setDraftVersion((v) => v + 1);
          }}
          enterpriseId={activeEnterprise.id}
          enterpriseName={getLocalizedEnterpriseName(activeEnterprise.name, lang)}
          enterpriseLocation={location}
          onOpenEnterprises={openEnterpriseListModal}
          sensorColumns={sensorColumns}
          selectedSensors={quickSetupBaseBundle?.selectedSensors ?? selectedSensors}
          sensorLabels={quickSetupBaseBundle?.sensorLabels ?? sensorLabels}
          preIrrigationThresholds={
            quickSetupBaseBundle?.preIrrigationThresholds ?? preIrrigationThresholds
          }
          sensorCalibrations={quickSetupBaseBundle?.sensorCalibrations ?? sensorCalibrations}
          unconfiguredSensors={unconfiguredSensors}
          initialSensor={quickSetupInitialSensor}
          initialStep={quickSetupInitialStep}
          resumeDraft={quickSetupResumeDraft}
          latestData={latestRawPointForConfig}
          onApplyConfig={handleApplyConfig}
          onSwitchToPro={handleSwitchQuickToPro}
          onCompleteRedirect={() => {
            setIsChartView(false);
            setOverviewFilter('all');
          }}
          isDemoMode={isDemoMode}
          sharedFarms={sharedFarms}
          sharedFields={sharedFields}
          sharedSeasons={sharedSeasons}
          sharedSyncUnavailable={sharedSyncUnavailable}
          preferredSharedFarmId={activeEnterprise.sharedFarmId}
          onCreateSharedField={handleCreateSharedField}
          onCreateSharedSeason={handleCreateSharedSeason}
        />
      )}

      <InstructionsModal
        isOpen={isInstructionsOpen}
        onClose={() => setIsInstructionsOpen(false)}
      />

      <DashboardGuide
        isOpen={isDashboardGuideOpen && !isChartView && !isDiagnosticsView}
        isDemoMode={isDemoMode}
        onClose={() => setIsDashboardGuideOpen(false)}
      />

      {canViewLoginStats && (
        <LoginStatsModal
          isOpen={isLoginStatsOpen}
          onClose={() => setIsLoginStatsOpen(false)}
        />
      )}
    </div>
  );
};

const App: React.FC = () => {
  const { user, profile, authReady, authError, isDemoMode, signOutUser } = useAuth();
  const { t } = useLanguage();

  if (!authReady) {
    return (
      <div className="min-h-screen min-h-[100dvh] bg-gray-200 dark:bg-black flex items-center justify-center">
        <Loader />
      </div>
    );
  }

  if (!user && isDemoMode) {
    return <AuthenticatedDashboard key="demo-mode" user={null} profile={DEMO_PROFILE} isDemoMode={true} />;
  }

  if (!user) {
    return <LoginScreen />;
  }

  if (!profile) {
    if (authError) {
      return (
        <div className="min-h-screen min-h-[100dvh] bg-gray-200 dark:bg-black flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-gray-900 rounded-[2rem] p-7 shadow-2xl border border-red-200 dark:border-red-900/50 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-red-50 dark:bg-red-900/30 text-red-500 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-black text-gray-900 dark:text-white">
              {t('Помилка ініціалізації профілю', 'Profile initialization error')}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 font-medium leading-relaxed">
              {t(
                'Не вдалося синхронізувати ваш профіль. Спробуйте оновити сторінку або увійти ще раз.',
                'Could not sync your profile. Please reload the page or sign in again.'
              )}
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wider shadow-md active:scale-95 transition-all"
              >
                {t('Оновити', 'Reload')}
              </button>
              <button
                type="button"
                onClick={signOutUser}
                className="px-4 py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-black uppercase tracking-wider active:scale-95 transition-all"
              >
                {t('Вийти', 'Sign out')}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen min-h-[100dvh] bg-gray-200 dark:bg-black flex items-center justify-center">
        <Loader />
      </div>
    );
  }

  return <AuthenticatedDashboard key={user.uid} user={user} profile={profile} isDemoMode={false} />;
};

export default App;
