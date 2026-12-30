import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  AudioLines,
  BatteryLow,
  CheckCircle2,
  Clock,
  Droplets,
  EyeOff,
  Gauge,
  Info,
  Loader2,
  Pause,
  Play,
  ShieldAlert,
  Square,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import type {
  IrrigationForecastResult,
  IrrigationRecommendationResult,
  MultiSensorChartDataPoint,
  SectorIrrigationSummary,
  SensorCalibration,
  SparklinePoint,
} from '../types';
import type { DynamicThresholdContext } from '../utils/waterBalance';
import type { IrrigationDecisionCode } from '../utils/irrigationDecision';
import { useLanguage } from '../contexts/LanguageContext';
import {
  buildVoiceStationSnapshots,
  generateFarmReport,
  type VoiceReportMode,
} from '../utils/voiceAgronomistReport';
import {
  buildVoiceTechnicalDiagnostics,
  type TechnicalDiagnosticFinding,
  type TechnicalDiagnosticPriority,
} from '../utils/voiceTechnicalDiagnostics';
import { getCachedEnterpriseDiagnostics } from '../services/diagnosticsService';
import {
  MAX_SPEECH_RATE,
  MIN_SPEECH_RATE,
  MISSING_ENGLISH_VOICE_MESSAGE,
  clampSpeechRate,
  detectSpeechSupport,
  loadSavedSpeechRate,
  saveSpeechRate,
  type SpeechErrorCode,
  type SpeechSupportInfo,
} from '../utils/speechController';
import {
  VoiceAgronomistPlayer,
  type AudioLibraryAvailability,
  type VoicePlaybackEngine,
  type VoicePlaybackState,
} from '../utils/audioFragmentPlayer';

export interface VoiceAssistantProps {
  isOpen: boolean;
  onClose: () => void;
  enterpriseId: string;
  enterpriseName: string;
  sheetId?: string;
  sheetName?: string;
  boundReceiverIds?: string[];
  isAdmin?: boolean;
  sensorColumns: string[];
  latestDataPoint: MultiSensorChartDataPoint | null;
  sensorLabels: Record<string, string>;
  sensorCalibrations?: Record<string, SensorCalibration>;
  preIrrigationThresholds?: Record<string, number>;
  forecastsBySensor?: Record<string, IrrigationForecastResult>;
  irrigationRecommendationsBySensor?: Record<string, IrrigationRecommendationResult>;
  sectorIrrigationSummary?: {
    sectors: SectorIrrigationSummary[];
    totalFarmVolumeM3: number | null;
    sharedSectorCount: number;
  };
  recent24hPointsBySensor?: Record<string, SparklinePoint[]>;
  todayDynamicContextBySensor?: Record<string, DynamicThresholdContext>;
  errorSensors?: Set<string>;
  offlineSensors?: Set<string>;
  batteryDisconnectedSensors?: Set<string>;
  lastUpdated?: Date | null;
  isDemoMode?: boolean;
  onOpenDiagnostics?: () => void;
}

const getStatusAppearance = (code: IrrigationDecisionCode) => {
  switch (code) {
    case 'irrigate_now':
      return {
        badgeBg:
          'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900/60',
        accentBorder: 'border-l-red-500',
        icon: <Droplets className="w-3.5 h-3.5 shrink-0" />,
      };
    case 'overwet':
      return {
        badgeBg:
          'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-900/60',
        accentBorder: 'border-l-sky-500',
        icon: <Waves className="w-3.5 h-3.5 shrink-0" />,
      };
    case 'prepare':
      return {
        badgeBg:
          'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/60',
        accentBorder: 'border-l-amber-500',
        icon: <Clock className="w-3.5 h-3.5 shrink-0" />,
      };
    case 'no_irrigation':
      return {
        badgeBg:
          'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60',
        accentBorder: 'border-l-emerald-500',
        icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
      };
    case 'offline':
      return {
        badgeBg:
          'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700',
        accentBorder: 'border-l-gray-400',
        icon: <EyeOff className="w-3.5 h-3.5 shrink-0" />,
      };
    case 'sensor_issue':
    default:
      return {
        badgeBg:
          'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-900/60',
        accentBorder: 'border-l-amber-500',
        icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
      };
  }
};

const getTechnicalPriorityAppearance = (
  priority: TechnicalDiagnosticPriority,
  lang: 'ua' | 'en'
) => {
  switch (priority) {
    case 'critical':
      return {
        label: lang === 'ua' ? 'Критична проблема' : 'Critical issue',
        dotClass: 'bg-red-500',
        labelClass: 'text-red-700 dark:text-red-400',
        cardBorder: 'border-red-200/90 dark:border-red-900/60',
        icon: <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-red-600 dark:text-red-400" />,
      };
    case 'attention':
      return {
        label: lang === 'ua' ? 'Потребує уваги' : 'Needs attention',
        dotClass: 'bg-amber-500',
        labelClass: 'text-amber-700 dark:text-amber-400',
        cardBorder: 'border-amber-200/90 dark:border-amber-900/60',
        icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />,
      };
    case 'info':
      return {
        label: lang === 'ua' ? 'Інформаційно' : 'Information',
        dotClass: 'bg-sky-500',
        labelClass: 'text-sky-700 dark:text-sky-400',
        cardBorder: 'border-sky-200/80 dark:border-sky-900/50',
        icon: <Info className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" />,
      };
    case 'normal':
    default:
      return {
        label: lang === 'ua' ? 'Штатна робота' : 'Normal operation',
        dotClass: 'bg-emerald-500',
        labelClass: 'text-emerald-700 dark:text-emerald-400',
        cardBorder: 'border-emerald-200/80 dark:border-emerald-900/50',
        icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />,
      };
  }
};

const VoiceAssistant: React.FC<VoiceAssistantProps> = ({
  isOpen,
  onClose,
  enterpriseId,
  enterpriseName,
  sheetId,
  sheetName,
  boundReceiverIds,
  isAdmin = false,
  sensorColumns,
  latestDataPoint,
  sensorLabels,
  sensorCalibrations,
  preIrrigationThresholds,
  forecastsBySensor,
  irrigationRecommendationsBySensor,
  sectorIrrigationSummary,
  recent24hPointsBySensor,
  todayDynamicContextBySensor,
  errorSensors,
  offlineSensors,
  batteryDisconnectedSensors,
  lastUpdated,
  isDemoMode = false,
  onOpenDiagnostics,
}) => {
  const { lang, t } = useLanguage();
  const [mode, setMode] = useState<VoiceReportMode>('short');
  const [playbackState, setPlaybackState] = useState<VoicePlaybackState>('idle');
  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(null);
  const [activeEngine, setActiveEngine] = useState<VoicePlaybackEngine>('text_only');
  const [libraryStatus, setLibraryStatus] = useState<AudioLibraryAvailability>('checking');
  const [playbackNotice, setPlaybackNotice] = useState<string | null>(null);
  const [voiceCheckSettled, setVoiceCheckSettled] = useState<boolean>(false);

  const [speechRate, setSpeechRate] = useState<number>(() => loadSavedSpeechRate());
  const [browserSupport, setBrowserSupport] = useState<SpeechSupportInfo>(() =>
    detectSpeechSupport(lang, undefined, null)
  );

  const playerRef = useRef<VoiceAgronomistPlayer | null>(null);
  const segmentRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const verifiedBoundIds = useMemo(
    () => (boundReceiverIds ?? []).map((id) => id.trim()).filter(Boolean),
    [boundReceiverIds]
  );

  const includeReceiverStatus = Boolean(isDemoMode || isAdmin || verifiedBoundIds.length > 0);

  // Read-only reuse of existing diagnostics cache (ZERO extra Google Sheets network requests)
  const cachedDiagnostics = useMemo(() => {
    if (!isOpen) return null;
    if (!isDemoMode && !sheetId) return null;
    return getCachedEnterpriseDiagnostics({
      enterpriseId,
      sheetId: sheetId ?? '',
      sheetName,
      includeReceiverStatus,
      isDemoMode,
      preferredPeriod: '24h',
    });
  }, [isOpen, enterpriseId, sheetId, sheetName, includeReceiverStatus, isDemoMode]);

  // Build deterministic agronomic + technical voice report from existing live state & diagnostics cache
  const report = useMemo(() => {
    const snapshots = buildVoiceStationSnapshots({
      sensorColumns,
      latestDataPoint,
      sensorLabels,
      sensorCalibrations,
      preIrrigationThresholds,
      forecastsBySensor,
      irrigationRecommendationsBySensor,
      sectorIrrigationSummary,
      recent24hPointsBySensor,
      todayDynamicContextBySensor,
      errorSensors,
      offlineSensors,
      batteryDisconnectedSensors,
      lastUpdated,
      lang,
    });

    const technicalDiagnostics = buildVoiceTechnicalDiagnostics({
      dataset: cachedDiagnostics,
      stationSnapshots: snapshots,
      sensorColumns,
      sensorLabels,
      sensorCalibrations,
      isAdmin,
      isDemoMode,
      verifiedBoundReceiverIds: verifiedBoundIds,
      period: cachedDiagnostics?.period ?? '24h',
      lang,
    });

    return generateFarmReport({
      enterpriseName,
      snapshots,
      mode,
      lang,
      technicalDiagnostics,
    });
  }, [
    enterpriseName,
    sensorColumns,
    latestDataPoint,
    sensorLabels,
    sensorCalibrations,
    preIrrigationThresholds,
    forecastsBySensor,
    irrigationRecommendationsBySensor,
    sectorIrrigationSummary,
    recent24hPointsBySensor,
    todayDynamicContextBySensor,
    errorSensors,
    offlineSensors,
    batteryDisconnectedSensors,
    lastUpdated,
    cachedDiagnostics,
    isAdmin,
    isDemoMode,
    verifiedBoundIds,
    mode,
    lang,
  ]);

  const mapPlaybackError = (
    errCode: SpeechErrorCode | 'audio_playback_error',
    currentLang: 'ua' | 'en'
  ): string => {
    if (errCode === 'audio_playback_error') {
      return currentLang === 'ua'
        ? 'Не вдалося відтворити аудіофрагмент. Перевірте звук пристрою або скористайтеся текстовим звітом нижче.'
        : 'Could not play audio clip. Check device audio or read the text report below.';
    }
    if (errCode === 'unsupported') {
      return currentLang === 'ua'
        ? 'У цьому браузері озвучення недоступне. Ви можете переглянути повний агрономічний звіт у текстовому вигляді.'
        : 'Speech playback is not supported in this browser. You can read the complete report below.';
    }
    if (errCode === 'no_matching_voice') {
      return currentLang === 'ua'
        ? 'Аудіобібліотека ще не завантажена, а український голос у системі відсутній. Доступний повний текстовий звіт.'
        : MISSING_ENGLISH_VOICE_MESSAGE;
    }
    return currentLang === 'ua'
      ? 'Не вдалося озвучити звіт у цьому браузері. Ви можете переглянути повний текст звіту нижче.'
      : 'Could not play audio in this browser. You can read the text report below.';
  };

  // Initialize unified VoiceAgronomistPlayer once
  useEffect(() => {
    const player = new VoiceAgronomistPlayer({
      onStateChange: (next) => setPlaybackState(next),
      onActiveSegmentChange: (segId) => setActiveSegmentId(segId),
      onEngineChange: (engine) => setActiveEngine(engine),
      onLibraryStatusChange: (status) => setLibraryStatus(status),
      onBrowserSupportChange: (info) => {
        setBrowserSupport(info);
        if (info.voicesLoaded) setVoiceCheckSettled(true);
      },
      onError: (errCode) => {
        setPlaybackNotice(mapPlaybackError(errCode, lang));
      },
    });
    player.setRate(speechRate);
    playerRef.current = player;

    const info = player.getBrowserSupport(lang);
    setBrowserSupport(info);
    if (info.voicesLoaded) setVoiceCheckSettled(true);

    return () => {
      player.dispose();
      playerRef.current = null;
    };
  }, []);

  // Keep error callback synchronized with active language
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    player.updateCallbacks({
      onStateChange: (next) => setPlaybackState(next),
      onActiveSegmentChange: (segId) => setActiveSegmentId(segId),
      onEngineChange: (engine) => setActiveEngine(engine),
      onLibraryStatusChange: (status) => setLibraryStatus(status),
      onBrowserSupportChange: (info) => {
        setBrowserSupport(info);
        if (info.voicesLoaded) setVoiceCheckSettled(true);
      },
      onError: (errCode) => {
        setPlaybackNotice(mapPlaybackError(errCode, lang));
      },
    });
  }, [lang]);

  // Stop playback cleanly on modal close; probe library & voices when modal opens
  useEffect(() => {
    if (!isOpen) {
      playerRef.current?.stop();
      setPlaybackNotice(null);
      return;
    }

    const player = playerRef.current;
    if (player) {
      void player.probeAvailability(lang, ['common_intro_short']);
    }

    const settleTimer = setTimeout(() => {
      if (playerRef.current) {
        setBrowserSupport(playerRef.current.getBrowserSupport(lang));
      }
      setVoiceCheckSettled(true);
    }, 450);

    return () => clearTimeout(settleTimer);
  }, [isOpen, lang]);

  // Stop playback when switching enterprise, report mode, or UI language
  useEffect(() => {
    playerRef.current?.stop();
    setPlaybackNotice(null);
  }, [enterpriseId, mode, lang]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        playerRef.current?.stop();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Smoothly scroll highlighted station block into view during playback
  useEffect(() => {
    if (!isOpen || !activeSegmentId) return;
    const targetEl = segmentRefs.current[activeSegmentId];
    if (targetEl && typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isOpen, activeSegmentId]);

  if (!isOpen) return null;

  const hasAudioLibrary = lang === 'ua' && libraryStatus === 'ready';
  const modeHasAudioLibrary = hasAudioLibrary && report.audioSegments.length > 0;
  const hasBrowserFallback = browserSupport.supported && browserSupport.hasMatchingVoice;
  const canSpeak = modeHasAudioLibrary || hasBrowserFallback;
  const isCheckingAvailability = lang === 'ua' && libraryStatus === 'checking';

  const showTextOnlyNotice =
    !isCheckingAvailability &&
    !canSpeak &&
    (browserSupport.voicesLoaded || voiceCheckSettled || !browserSupport.supported);

  const technicalDiagnostics = report.technicalDiagnostics ?? null;
  const technicalFindings: TechnicalDiagnosticFinding[] = report.technicalFindings ?? [];
  const stationStartOffset = mode === 'morning' ? 1 + technicalFindings.length : 1;

  const handleClose = () => {
    playerRef.current?.stop();
    onClose();
  };

  const handleRateChange = (nextRate: number) => {
    const clamped = clampSpeechRate(nextRate);
    setSpeechRate(clamped);
    saveSpeechRate(clamped);
    playerRef.current?.setRate(clamped);
  };

  const handlePlayFrom = (startIndex = 0) => {
    setPlaybackNotice(null);
    const player = playerRef.current;
    if (!player) return;
    void player.play({
      lang,
      audioSegments: report.audioSegments,
      speechSegments: report.speechSegments,
      startIndex,
      rate: speechRate,
    });
  };

  const handlePause = () => {
    playerRef.current?.pause();
  };

  const handleResume = () => {
    playerRef.current?.resume();
  };

  const handleStop = () => {
    playerRef.current?.stop();
  };

  const activeSpeakingLabel = (() => {
    if (!activeSegmentId) return null;
    if (activeSegmentId === 'summary') {
      return mode === 'technical'
        ? t('Технічний огляд', 'Technical overview')
        : t('Загальний огляд господарства', 'Farm overview');
    }
    const foundFinding = technicalFindings.find((item) => item.id === activeSegmentId);
    if (foundFinding) return foundFinding.title;
    const foundStation = report.stationReports.find((item) => item.sensorKey === activeSegmentId);
    return foundStation ? foundStation.title : null;
  })();

  const formattedRate =
    lang === 'ua'
      ? `${speechRate.toFixed(2).replace('.', ',')}×`
      : `${speechRate.toFixed(2)}×`;

  const footerModeLabel = (() => {
    if (lang === 'ua') {
      if (modeHasAudioLibrary || (activeEngine === 'audio_library' && report.audioSegments.length > 0)) {
        return 'Автономна українська аудіобібліотека';
      }
      if (hasBrowserFallback || activeEngine === 'web_speech') {
        return 'Резервний український голос браузера';
      }
      return 'Текстовий режим звіту';
    }
    if (hasBrowserFallback || activeEngine === 'web_speech') {
      return 'Browser voice (English)';
    }
    return 'Text report mode';
  })();

  const techStatusDotClass =
    technicalDiagnostics?.overallPriority === 'critical'
      ? 'bg-red-500'
      : technicalDiagnostics?.overallPriority === 'attention'
      ? 'bg-amber-500'
      : null;

  return (
    <div
      className="fixed inset-0 z-[9998] bg-gray-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-agronomist-title"
      onClick={handleClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92dvh] sm:max-h-[88vh] bg-white dark:bg-gray-900 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-gray-200 dark:border-gray-800 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
                playbackState === 'speaking'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/25'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-800/70'
              }`}
            >
              <AudioLines
                className={`w-4.5 h-4.5 ${playbackState === 'speaking' ? 'animate-pulse' : ''}`}
              />
            </div>
            <div className="min-w-0">
              <h2
                id="voice-agronomist-title"
                className="text-sm sm:text-base font-black text-gray-900 dark:text-white tracking-tight truncate"
              >
                {t('Голосовий агроном', 'Voice Agronomist')}
              </h2>
              <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 truncate">
                {report.enterpriseName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="w-9 h-9 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 flex items-center justify-center transition-colors shrink-0"
            aria-label={t('Закрити', 'Close')}
            title={t('Закрити', 'Close')}
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Mode Toggle, Playback Controls & Speech Speed */}
        <div className="px-4 sm:px-5 py-3 bg-gray-50/80 dark:bg-gray-950/40 border-b border-gray-100 dark:border-gray-800 space-y-2.5 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            {/* Report Mode Switch: Short / Detailed / Morning / Technical */}
            <div
              className="grid grid-cols-2 sm:inline-flex p-1 rounded-xl bg-gray-200/80 dark:bg-gray-800 border border-gray-200/90 dark:border-gray-700/80 self-start w-full sm:w-auto gap-0.5"
              role="tablist"
              aria-label={t('Режим звіту', 'Report mode')}
            >
              {(
                [
                  { id: 'short', label: t('Короткий', 'Short') },
                  { id: 'detailed', label: t('Детальний', 'Detailed') },
                  { id: 'morning', label: t('Ранковий', 'Morning') },
                  { id: 'technical', label: t('Технічний', 'Technical') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === tab.id}
                  onClick={() => setMode(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-black whitespace-nowrap transition-all inline-flex items-center justify-center gap-1.5 ${
                    mode === tab.id
                      ? 'bg-white dark:bg-gray-900 text-emerald-700 dark:text-emerald-400 shadow-sm'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.id === 'technical' && techStatusDotClass && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${techStatusDotClass}`}
                      aria-hidden="true"
                    />
                  )}
                </button>
              ))}
            </div>

            {/* Playback Buttons */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {playbackState === 'idle' && (
                <button
                  type="button"
                  onClick={() => handlePlayFrom(0)}
                  disabled={!canSpeak && !isCheckingAvailability}
                  className="flex-1 sm:flex-none min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 disabled:text-gray-500 dark:disabled:text-gray-400 disabled:cursor-not-allowed text-white text-xs font-black shadow-sm transition-all active:scale-95"
                >
                  {isCheckingAvailability ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t('Перевірка...', 'Checking...')}</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{t('Озвучити', 'Play')}</span>
                    </>
                  )}
                </button>
              )}

              {playbackState === 'loading' && (
                <button
                  type="button"
                  disabled
                  className="flex-1 sm:flex-none min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600/80 text-white text-xs font-black shadow-sm cursor-wait"
                >
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('Підготовка...', 'Preparing...')}</span>
                </button>
              )}

              {playbackState === 'speaking' && (
                <button
                  type="button"
                  onClick={handlePause}
                  className="flex-1 sm:flex-none min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black shadow-sm transition-all active:scale-95"
                >
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>{t('Пауза', 'Pause')}</span>
                </button>
              )}

              {playbackState === 'paused' && (
                <button
                  type="button"
                  onClick={handleResume}
                  className="flex-1 sm:flex-none min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm transition-all active:scale-95"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{t('Продовжити', 'Resume')}</span>
                </button>
              )}

              {(playbackState === 'loading' ||
                playbackState === 'speaking' ||
                playbackState === 'paused') && (
                <button
                  type="button"
                  onClick={handleStop}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-gray-200 dark:bg-gray-800 hover:bg-gray-300 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 text-xs font-black transition-all active:scale-95"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>{t('Зупинити', 'Stop')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Compact Speech Speed Bar */}
          <div className="flex items-center gap-3 px-3 py-2 rounded-xl bg-white dark:bg-gray-900 border border-gray-200/80 dark:border-gray-800">
            <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-black text-gray-600 dark:text-gray-300">
              <Gauge className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <label htmlFor="voice-agronomist-rate">
                {t('Швидкість мовлення', 'Speech speed')}
              </label>
            </div>
            <input
              id="voice-agronomist-rate"
              type="range"
              min={MIN_SPEECH_RATE}
              max={MAX_SPEECH_RATE}
              step={0.05}
              value={speechRate}
              onChange={(e) => handleRateChange(Number(e.target.value))}
              className="flex-1 accent-emerald-600 dark:accent-emerald-500 cursor-pointer"
              aria-label={t('Швидкість мовлення', 'Speech speed')}
            />
            <span className="text-[11px] font-black tabular-nums text-emerald-700 dark:text-emerald-400 w-10 text-right shrink-0">
              {formattedRate}
            </span>
          </div>

          {/* Active Speaking Indicator */}
          {(playbackState === 'speaking' || playbackState === 'paused') && activeSpeakingLabel && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 text-xs font-bold">
              <Volume2
                className={`w-3.5 h-3.5 shrink-0 ${playbackState === 'speaking' ? 'animate-pulse' : ''}`}
              />
              <span className="truncate">
                {playbackState === 'paused'
                  ? t(`На паузі: ${activeSpeakingLabel}`, `Paused: ${activeSpeakingLabel}`)
                  : t(`Озвучується: ${activeSpeakingLabel}`, `Speaking: ${activeSpeakingLabel}`)}
              </span>
            </div>
          )}

          {/* Text-mode fallback notice when neither audio library nor matching browser voice is present */}
          {showTextOnlyNotice && (
            <div
              role="status"
              className="flex items-start gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-950 dark:text-amber-100 text-xs font-medium leading-relaxed"
            >
              <VolumeX className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>
                {lang === 'ua'
                  ? 'Аудіобібліотека українських фраз ще не завантажена, а системний український голос відсутній. Доступний повний текстовий агрономічний звіт нижче.'
                  : MISSING_ENGLISH_VOICE_MESSAGE}
              </span>
            </div>
          )}

          {playbackNotice && !showTextOnlyNotice && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>{playbackNotice}</span>
            </div>
          )}
        </div>

        {/* Scrollable Report Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3">
          {/* Summary Card */}
          <div
            ref={(el) => {
              segmentRefs.current['summary'] = el;
            }}
            onClick={canSpeak ? () => handlePlayFrom(0) : undefined}
            className={`rounded-2xl p-3.5 sm:p-4 border transition-all ${
              canSpeak ? 'cursor-pointer' : ''
            } ${
              activeSegmentId === 'summary'
                ? 'bg-emerald-50/90 dark:bg-emerald-950/45 border-emerald-400 dark:border-emerald-500 ring-2 ring-emerald-500/25 shadow-sm'
                : 'bg-gray-50 dark:bg-gray-800/60 border-gray-200/80 dark:border-gray-700/70 hover:border-emerald-300 dark:hover:border-emerald-700'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                {mode === 'technical'
                  ? t('Технічний огляд', 'Technical Overview')
                  : mode === 'morning'
                  ? t('Ранковий огляд господарства', 'Morning Farm Overview')
                  : t('Загальний огляд', 'Farm Overview')}
              </span>
              {activeSegmentId === 'summary' &&
                (playbackState === 'speaking' || playbackState === 'paused') && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-700 dark:text-emerald-300">
                    <AudioLines
                      className={`w-3.5 h-3.5 ${playbackState === 'speaking' ? 'animate-pulse' : ''}`}
                    />
                    {playbackState === 'paused' ? t('Пауза', 'Paused') : t('Озвучується', 'Speaking')}
                  </span>
                )}
            </div>
            <p className="text-xs sm:text-[13px] leading-relaxed font-semibold text-gray-800 dark:text-gray-100">
              {report.summaryDisplayText}
            </p>

            {/* Agronomic Status Summary (hidden in Technical mode) */}
            {mode !== 'technical' && report.stats.totalStations > 0 && (
              <div className="mt-3 pt-2.5 border-t border-gray-200/70 dark:border-gray-700/60 flex flex-wrap gap-1.5">
                {report.stats.urgentCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300 text-[11px] font-black tabular-nums">
                    <Droplets className="w-3 h-3" />
                    {t('Терміново', 'Urgent')}: {report.stats.urgentCount}
                  </span>
                )}
                {report.stats.overwetCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 text-[11px] font-black tabular-nums">
                    <Waves className="w-3 h-3" />
                    {t('Надлишок', 'Excess')}: {report.stats.overwetCount}
                  </span>
                )}
                {report.stats.prepareCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[11px] font-black tabular-nums">
                    <Clock className="w-3 h-3" />
                    {t('Скоро полив', 'Prepare')}: {report.stats.prepareCount}
                  </span>
                )}
                {report.stats.optimalCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-[11px] font-black tabular-nums">
                    <CheckCircle2 className="w-3 h-3" />
                    {t('Оптимум', 'Optimal')}: {report.stats.optimalCount}
                  </span>
                )}
                {report.stats.unavailableCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-gray-200 dark:bg-gray-800 text-gray-700 dark:text-gray-300 text-[11px] font-black tabular-nums">
                    <EyeOff className="w-3 h-3" />
                    {t('Без даних', 'Offline')}: {report.stats.unavailableCount}
                  </span>
                )}
              </div>
            )}

            {/* Quiet Unboxed Technical Summary Counts */}
            {mode === 'technical' && technicalDiagnostics && (
              <div className="mt-3 pt-2.5 border-t border-gray-200/70 dark:border-gray-700/60 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-bold tabular-nums">
                  {technicalDiagnostics.counts.critical > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                      {t('Критичні', 'Critical')}: {technicalDiagnostics.counts.critical}
                    </span>
                  )}
                  {technicalDiagnostics.counts.attention > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                      {t('Потребують уваги', 'Attention')}: {technicalDiagnostics.counts.attention}
                    </span>
                  )}
                  {technicalDiagnostics.counts.recovery > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                      {t('Відновлення', 'Recoveries')}: {technicalDiagnostics.counts.recovery}
                    </span>
                  )}
                  {technicalDiagnostics.counts.critical === 0 &&
                    technicalDiagnostics.counts.attention === 0 && (
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        {t('Активних несправностей не виявлено', 'No active faults detected')}
                      </span>
                    )}
                </div>
                <span className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                  {technicalDiagnostics.hasDetailedTelemetry
                    ? t(
                        `Телеметрія діагностики (${technicalDiagnostics.period})`,
                        `Diagnostics telemetry (${technicalDiagnostics.period})`
                      )
                    : t('Дані активного дашборду', 'Live dashboard data')}
                </span>
              </div>
            )}
          </div>

          {/* Quiet hint when Technical mode has only live dashboard state (no extra Sheets query issued) */}
          {mode === 'technical' && technicalDiagnostics && !technicalDiagnostics.hasDetailedTelemetry && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200/80 dark:border-gray-700/70 text-xs text-gray-600 dark:text-gray-300">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <Activity className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                <span className="leading-relaxed">
                  {t(
                    'Для повного аналізу радіосигналу (RSSI/SNR), приймача та LittleFS відкрийте розділ «Технічна діагностика» — дані автоматично підхопляться з кешу без повторних запитів.',
                    'Open "Technical Diagnostics" once to cache radio (RSSI/SNR), receiver, and LittleFS telemetry for deeper analysis without extra requests.'
                  )}
                </span>
              </div>
              {onOpenDiagnostics && (
                <button
                  type="button"
                  onClick={onOpenDiagnostics}
                  className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 hover:border-emerald-400 dark:hover:border-emerald-600 text-emerald-700 dark:text-emerald-400 text-[11px] font-black whitespace-nowrap transition-colors shrink-0"
                >
                  {t('Технічна діагностика', 'Open Diagnostics')}
                </button>
              )}
            </div>
          )}

          {/* Technical Findings Section (Morning important issues OR full Technical report) */}
          {(mode === 'technical' || (mode === 'morning' && technicalFindings.length > 0)) &&
            technicalFindings.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-black uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    {mode === 'morning'
                      ? t(
                          'Важливі технічні події (вплив на дані й полив)',
                          'Important Technical Issues (data & irrigation impact)'
                        )
                      : t('Технічна діагностика (за пріоритетом)', 'Technical Diagnostics (by priority)')}
                  </span>
                  {canSpeak && (
                    <span className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 hidden sm:inline">
                      {t('Натисніть на подію, щоб почати з неї', 'Click an item to play from it')}
                    </span>
                  )}
                </div>

                {technicalFindings.map((finding, idx) => {
                  const isActive = activeSegmentId === finding.id;
                  const pStyle = getTechnicalPriorityAppearance(finding.priority, lang);

                  return (
                    <div
                      key={finding.id}
                      ref={(el) => {
                        segmentRefs.current[finding.id] = el;
                      }}
                      onClick={canSpeak ? () => handlePlayFrom(idx + 1) : undefined}
                      className={`rounded-2xl p-3.5 border transition-all ${
                        canSpeak ? 'cursor-pointer' : ''
                      } ${
                        isActive
                          ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-500 ring-2 ring-emerald-500/25 shadow-sm'
                          : `bg-white dark:bg-gray-900 ${pStyle.cardBorder} hover:border-gray-300 dark:hover:border-gray-700`
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {pStyle.icon}
                          <span className="text-xs sm:text-[13px] font-black text-gray-900 dark:text-white truncate">
                            {finding.title}
                          </span>
                          <span className="text-[11px] font-semibold text-gray-400 dark:text-gray-500 shrink-0">
                            {finding.targetLabel}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isActive &&
                            (playbackState === 'speaking' || playbackState === 'paused') && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-700 dark:text-emerald-300">
                                <AudioLines
                                  className={`w-3 h-3 ${playbackState === 'speaking' ? 'animate-pulse' : ''}`}
                                />
                                {playbackState === 'paused'
                                  ? t('Пауза', 'Paused')
                                  : t('Говорить', 'Speaking')}
                              </span>
                            )}
                          <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${pStyle.labelClass}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${pStyle.dotClass}`} />
                            {pStyle.label}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5 text-xs sm:text-[13px] leading-relaxed text-gray-700 dark:text-gray-200">
                        <p>
                          <span className="font-bold text-gray-900 dark:text-white">
                            {t('Підтверджений факт:', 'Confirmed fact:')}{' '}
                          </span>
                          <span className="font-medium">{finding.confirmedFact}</span>
                        </p>
                        {finding.probableCause && (
                          <p>
                            <span className="font-bold text-gray-900 dark:text-white">
                              {t('Ймовірна причина:', 'Probable cause:')}{' '}
                            </span>
                            <span className="font-medium">{finding.probableCause}</span>
                          </p>
                        )}
                        {finding.recommendedAction && (
                          <p>
                            <span className="font-bold text-emerald-800 dark:text-emerald-300">
                              {t('Рекомендована дія:', 'Recommended action:')}{' '}
                            </span>
                            <span className="font-medium">{finding.recommendedAction}</span>
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

          {/* Station Reports in Agronomic Priority Order */}
          {report.stationReports.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[11px] font-black uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  {t('Звіт по станціях (за пріоритетом)', 'Station Reports (by priority)')}
                </span>
                {canSpeak && (
                  <span className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 hidden sm:inline">
                    {t('Натисніть на станцію, щоб почати з неї', 'Click a station to play from it')}
                  </span>
                )}
              </div>

              {report.stationReports.map((item, idx) => {
                const isActive = activeSegmentId === item.sensorKey;
                const appearance = getStatusAppearance(item.decisionCode);
                const mainDisplayText =
                  item.reliabilityWarning && item.displayText.endsWith(item.reliabilityWarning)
                    ? item.displayText
                        .slice(0, item.displayText.length - item.reliabilityWarning.length)
                        .trim()
                    : item.displayText;

                return (
                  <div
                    key={item.sensorKey}
                    ref={(el) => {
                      segmentRefs.current[item.sensorKey] = el;
                    }}
                    onClick={canSpeak ? () => handlePlayFrom(stationStartOffset + idx) : undefined}
                    className={`rounded-2xl p-3.5 border border-l-4 transition-all ${
                      appearance.accentBorder
                    } ${canSpeak ? 'cursor-pointer' : ''} ${
                      isActive
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-500 ring-2 ring-emerald-500/25 shadow-md'
                        : 'bg-white dark:bg-gray-900 border-gray-200/90 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs sm:text-[13px] font-black text-gray-900 dark:text-white truncate">
                          {item.title}
                        </span>
                        <span className="text-[11px] font-semibold text-gray-400 dark:text-gray-500 shrink-0">
                          {item.sensorSubtitle}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isActive &&
                          (playbackState === 'speaking' || playbackState === 'paused') && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[10px] font-black">
                              <AudioLines
                                className={`w-3 h-3 ${playbackState === 'speaking' ? 'animate-pulse' : ''}`}
                              />
                              {playbackState === 'paused' ? t('Пауза', 'Paused') : t('Говорить', 'Speaking')}
                            </span>
                          )}
                        {item.batteryWarning && item.batteryPercent !== null && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 text-[10px] font-black tabular-nums">
                            <BatteryLow className="w-3 h-3" />
                            {item.batteryPercent}%
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-black ${appearance.badgeBg}`}
                        >
                          {appearance.icon}
                          {item.statusLabel}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs sm:text-[13px] leading-relaxed text-gray-700 dark:text-gray-200 font-medium">
                      {mainDisplayText}
                    </p>

                    {item.reliabilityWarning && (
                      <div className="mt-2 pt-2 border-t border-gray-100 dark:border-gray-800 flex items-start gap-1.5 text-[11px] leading-relaxed text-amber-800 dark:text-amber-300 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                        <span>{item.reliabilityWarning}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-2.5 border-t border-gray-100 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/40 flex items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-gray-400 shrink-0">
          <span className="truncate font-medium">{footerModeLabel}</span>
          <button
            type="button"
            onClick={handleClose}
            className="px-3 py-1.5 rounded-xl bg-gray-200/80 dark:bg-gray-800 hover:bg-gray-300/80 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 text-xs font-black transition-colors shrink-0"
          >
            {t('Закрити', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default VoiceAssistant;
