import type { Language } from '../contexts/LanguageContext';
import type { SensorCalibration } from '../types';
import type {
  DiagnosticAlert,
  DiagnosticsDataset,
  DiagnosticsPeriod,
  ReceiverDiagnosticsSummary,
  StationDiagnosticSummary,
} from '../types/diagnostics';
import {
  buildReceiverDiagnosticsSummaries,
  buildStationDiagnosticsSummaries,
  formatAgeMinutes,
  formatDelaySeconds,
  formatReserveDuration,
  formatUptime,
  generateDiagnosticAlerts,
} from './diagnosticsEngine';
import {
  formatLocalizedDecimal,
  formatTextForSpeech,
  ukFormatCount,
  ukPlural,
} from './speechController';
import type { VoiceStationSnapshot } from './voiceAgronomistReport';

// ============================================================================
// Priority, Findings & Structured Audio Message ID Catalog
// ============================================================================

export type TechnicalDiagnosticPriority = 'critical' | 'attention' | 'info' | 'normal';

export const TECHNICAL_PRIORITY_RANK: Record<TechnicalDiagnosticPriority, number> = {
  critical: 1,
  attention: 2,
  info: 3,
  normal: 4,
};

export type TechnicalFindingCode =
  | 'system_normal'
  | 'all_stations_offline_common_cause'
  | 'receiver_offline'
  | 'receiver_delayed'
  | 'receiver_flash_not_ready'
  | 'receiver_flash_corrupt'
  | 'receiver_flash_errors'
  | 'receiver_clock_invalid'
  | 'receiver_buffer_overflow'
  | 'receiver_queue_accumulating'
  | 'receiver_flash_usage_high'
  | 'receiver_upload_errors'
  | 'receiver_frequent_reboots'
  | 'receiver_wifi_events'
  | 'receiver_wifi_weak'
  | 'receiver_recovery_confirmed'
  | 'station_offline_local'
  | 'station_sensor_fault'
  | 'station_radio_degraded'
  | 'station_battery_critical'
  | 'station_battery_low'
  | 'station_unknown_time_excluded';

/**
 * Stable structured message IDs prepared for future local Ukrainian audio library recording.
 */
import type { TechnicalVoiceMessageId } from './technicalVoiceCatalog';
export { TECHNICAL_VOICE_MESSAGE_CATALOG } from './technicalVoiceCatalog';
export type { TechnicalVoiceMessageId, TechnicalVoiceMessageCatalogEntry } from './technicalVoiceCatalog';

export interface TechnicalDiagnosticFinding {
  id: string;
  code: TechnicalFindingCode;
  priority: TechnicalDiagnosticPriority;
  targetType: 'system' | 'receiver' | 'station';
  targetId: string;
  targetLabel: string;
  /** True when the issue affects moisture data reliability or irrigation planning (used in Morning/Agronomic reports) */
  affectsAgronomicReliability: boolean;
  /** True when this finding reports confirmed recovery after a fault */
  isRecovery: boolean;
  title: string;
  confirmedFact: string;
  probableCause: string | null;
  recommendedAction: string | null;
  displayText: string;
  speechText: string;
  messageIds: TechnicalVoiceMessageId[];
}

export interface VoiceTechnicalDiagnosticsReport {
  overallPriority: TechnicalDiagnosticPriority;
  hasDetailedTelemetry: boolean;
  hasReceiverTelemetry: boolean;
  hasDataProtectionTelemetry: boolean;
  period: DiagnosticsPeriod;
  counts: {
    critical: number;
    attention: number;
    info: number;
    recovery: number;
  };
  /** Concise summary paragraph for Technical Report header */
  summaryDisplayText: string;
  summarySpeechText: string;
  /** All findings ordered by priority (critical -> attention -> info -> normal) */
  findings: TechnicalDiagnosticFinding[];
  /** Subset of critical/important findings affecting irrigation planning or data reliability (for Morning Report) */
  morningFindings: TechnicalDiagnosticFinding[];
  /** Confirmed recovery items (for Technical Report) */
  recoveryFindings: TechnicalDiagnosticFinding[];
  /** Per-station data reliability warnings keyed by sensorKey (for Agronomic Report) */
  stationReliabilityNotes: Record<string, string>;
  /** All structured audio message IDs collected across findings */
  messageIds: TechnicalVoiceMessageId[];
}

export interface BuildVoiceTechnicalDiagnosticsParams {
  /** Existing cached DiagnosticsDataset (zero extra Google Sheets queries) */
  dataset?: DiagnosticsDataset | null;
  /** Optional pre-computed summaries/alerts (for direct injection or testing) */
  receivers?: ReceiverDiagnosticsSummary[];
  stations?: StationDiagnosticSummary[];
  alerts?: DiagnosticAlert[];
  hasReceiverStatusSheet?: boolean;
  /** Live station snapshots already computed on the main dashboard */
  stationSnapshots?: ReadonlyArray<VoiceStationSnapshot>;
  sensorColumns?: string[];
  sensorLabels?: Record<string, string>;
  sensorCalibrations?: Record<string, SensorCalibration>;
  isAdmin?: boolean;
  isDemoMode?: boolean;
  verifiedBoundReceiverIds?: readonly string[];
  period?: DiagnosticsPeriod;
  lang: Language;
}

// ============================================================================
// Formatting Helpers
// ============================================================================

function sanitizeDashes(text: string): string {
  return text.replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim();
}

function composeThreePartText(
  confirmedFact: string,
  probableCause: string | null,
  recommendedAction: string | null,
  lang: Language
): string {
  const parts: string[] = [];
  if (lang === 'ua') {
    parts.push(`Підтверджений факт: ${confirmedFact}`);
    if (probableCause) parts.push(`Ймовірна причина: ${probableCause}`);
    if (recommendedAction) parts.push(`Рекомендована дія: ${recommendedAction}`);
  } else {
    parts.push(`Confirmed fact: ${confirmedFact}`);
    if (probableCause) parts.push(`Probable cause: ${probableCause}`);
    if (recommendedAction) parts.push(`Recommended action: ${recommendedAction}`);
  }
  return parts.join(' ');
}

function stripParentheticalSensorSubtitle(text: string): string {
  return text.replace(/\s*\((?:Датчик\s*№\s*\d+|Sensor\s*#\s*\d+|№\s*\d+|#\s*\d+)\)/gi, '');
}

function lowercaseFirstUnlessAcronym(text: string): string {
  if (!text) return text;
  if (/^(?:Wi-Fi|LoRa|NTP|ESP32|HTTP|LittleFS|Google|RSSI|SNR)\b/i.test(text)) {
    return text;
  }
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function composeNaturalFindingSpeech(params: {
  targetType: 'system' | 'receiver' | 'station';
  targetLabel: string;
  confirmedFact: string;
  probableCause: string | null;
  recommendedAction: string | null;
  lang: Language;
}): string {
  const { targetType, targetLabel, confirmedFact, probableCause, recommendedAction, lang } = params;
  const cleanTarget = stripParentheticalSensorSubtitle(targetLabel).trim();

  // Strip code-style parenthetical tokens & noisy sensor subtitles from spoken fact
  let speechFact = stripParentheticalSensorSubtitle(confirmedFact)
    .replace(/\s*\(\s*clock_valid\s*=\s*false\s*\)/gi, '')
    .replace(/повідомляє\s+flash_ready\s*=\s*false[,;:]?\s*/gi, 'повідомляє, що енергонезалежна пам’ять не готова, ')
    .replace(/reports\s+flash_ready\s*=\s*false[,;:]?\s*/gi, 'reports that non-volatile flash storage is not ready, ')
    .replace(/із\s+time_quality\s*=\s*unknown/gi, 'із невідомим часом вимірювання')
    .replace(/had\s+time_quality\s*=\s*unknown/gi, 'had an unknown measurement timestamp')
    .replace(/\s+/g, ' ')
    .trim();

  // Prefix target context ONLY when the fact does not already name the station or receiver
  if (targetType !== 'system' && cleanTarget) {
    const factLower = speechFact.toLowerCase();
    const targetLower = cleanTarget.toLowerCase();
    if (!factLower.includes(targetLower)) {
      const loweredFact = lowercaseFirstUnlessAcronym(speechFact);
      if (targetType === 'receiver') {
        speechFact =
          lang === 'ua'
            ? `Приймач ${cleanTarget}: ${loweredFact}`
            : `Receiver ${cleanTarget}: ${loweredFact}`;
      } else {
        speechFact = `${cleanTarget}: ${loweredFact}`;
      }
    }
  }

  const sentences: string[] = [speechFact];
  if (probableCause) {
    const cleanCause = lowercaseFirstUnlessAcronym(probableCause.trim());
    sentences.push(
      lang === 'ua' ? `Ймовірна причина: ${cleanCause}` : `Probable cause: ${cleanCause}`
    );
  }
  if (recommendedAction) {
    sentences.push(recommendedAction.trim());
  }

  return formatTextForSpeech(sentences.join(' '), lang);
}

function makeFinding(params: {
  id: string;
  code: TechnicalFindingCode;
  priority: TechnicalDiagnosticPriority;
  targetType: 'system' | 'receiver' | 'station';
  targetId: string;
  targetLabel: string;
  affectsAgronomicReliability: boolean;
  isRecovery?: boolean;
  title: string;
  confirmedFact: string;
  probableCause: string | null;
  recommendedAction: string | null;
  messageIds: TechnicalVoiceMessageId[];
  lang: Language;
}): TechnicalDiagnosticFinding {
  const cleanTargetLabel = sanitizeDashes(params.targetLabel);
  const cleanTitle = sanitizeDashes(params.title);
  const cleanFact = sanitizeDashes(params.confirmedFact);
  const cleanCause = params.probableCause ? sanitizeDashes(params.probableCause) : null;
  const cleanAction = params.recommendedAction ? sanitizeDashes(params.recommendedAction) : null;

  const displayText = composeThreePartText(
    cleanFact,
    cleanCause,
    cleanAction,
    params.lang
  );
  const speechText = composeNaturalFindingSpeech({
    targetType: params.targetType,
    targetLabel: cleanTargetLabel,
    confirmedFact: cleanFact,
    probableCause: cleanCause,
    recommendedAction: cleanAction,
    lang: params.lang,
  });
  return {
    id: params.id,
    code: params.code,
    priority: params.priority,
    targetType: params.targetType,
    targetId: params.targetId,
    targetLabel: cleanTargetLabel,
    affectsAgronomicReliability: params.affectsAgronomicReliability,
    isRecovery: Boolean(params.isRecovery),
    title: cleanTitle,
    confirmedFact: cleanFact,
    probableCause: cleanCause,
    recommendedAction: cleanAction,
    displayText,
    speechText,
    messageIds: params.messageIds,
  };
}

function resolveFriendlyStationLabel(
  sensorKey: string,
  stationSummaryLabel: string | undefined,
  snapshotByKey: Map<string, VoiceStationSnapshot>
): string {
  const snap = snapshotByKey.get(sensorKey);
  if (snap) {
    return sanitizeDashes(`${snap.title} (${snap.sensorSubtitle})`);
  }
  return sanitizeDashes(stationSummaryLabel || sensorKey);
}

// ============================================================================
// Core Intelligent Technical Diagnostics Engine for Voice Agronomist
// ============================================================================

/**
 * Interprets existing Technical Diagnostics results (including RX v7.4 Data Protection)
 * into prioritized, root-cause-grouped, 3-level (Fact / Probable Cause / Action)
 * voice diagnostics without duplicating diagnostic algorithms or issuing extra Sheet queries.
 */
export function buildVoiceTechnicalDiagnostics(
  params: BuildVoiceTechnicalDiagnosticsParams
): VoiceTechnicalDiagnosticsReport {
  const {
    dataset = null,
    stationSnapshots = [],
    sensorColumns = [],
    sensorLabels = {},
    sensorCalibrations = {},
    isAdmin = false,
    isDemoMode = false,
    verifiedBoundReceiverIds = [],
    lang,
  } = params;

  const isEn = lang === 'en';
  const period: DiagnosticsPeriod = params.period ?? dataset?.period ?? '24h';

  const snapshotByKey = new Map<string, VoiceStationSnapshot>();
  for (const snap of stationSnapshots) {
    snapshotByKey.set(snap.sensorKey, snap);
  }

  // 1. Obtain existing diagnostics summaries & alerts using ONLY the existing engine (zero duplication)
  let stations: StationDiagnosticSummary[] = params.stations ?? [];
  let visibleReceivers: ReceiverDiagnosticsSummary[] = params.receivers ?? [];
  let hasReceiverStatusSheet =
    params.hasReceiverStatusSheet ?? Boolean(dataset?.hasReceiverStatusSheet || visibleReceivers.length > 0);
  let alerts: DiagnosticAlert[] = params.alerts ?? [];

  const hasDetailedTelemetry = Boolean(dataset || params.stations || params.receivers);

  if (dataset && !params.stations) {
    stations = buildStationDiagnosticsSummaries({
      rows: dataset.sensorRows,
      sensorColumns:
        sensorColumns.length > 0 ? sensorColumns : stationSnapshots.map((s) => s.sensorKey),
      sensorLabels,
      sensorCalibrations,
      period,
      referenceNowMs: dataset.referenceNowMs,
    });
  }

  if (dataset && !params.receivers && dataset.hasReceiverStatusSheet) {
    const withPackets = stations.filter((s) => s.packetCountInPeriod > 0).length;
    const activeSensorCount =
      withPackets > 0 ? withPackets : Math.max(sensorColumns.length, stations.length, stationSnapshots.length);

    const allReceivers = buildReceiverDiagnosticsSummaries({
      rows: dataset.receiverRows,
      sensorRows: dataset.sensorRows,
      activeSensorCount,
      period,
      referenceNowMs: dataset.referenceNowMs,
      verifiedBoundReceiverIds,
    });

    // Preserve strict farm isolation policy: non-admin users see ONLY verified bound receivers
    visibleReceivers =
      isDemoMode || isAdmin ? allReceivers : allReceivers.filter((rx) => rx.isVerifiedBinding);
    hasReceiverStatusSheet = dataset.hasReceiverStatusSheet;
  }

  if (!params.alerts && (visibleReceivers.length > 0 || stations.length > 0)) {
    alerts = generateDiagnosticAlerts({
      receivers: visibleReceivers,
      stations,
      period,
      includeReceivers: visibleReceivers.length > 0,
      hasReceiverStatusSheet,
    });
  }

  const alertByKey = new Map<string, DiagnosticAlert>();
  for (const a of alerts) {
    alertByKey.set(`${a.code}::${a.targetId}`, a);
  }
  const findAlert = (code: DiagnosticAlert['code'], targetId: string) =>
    alertByKey.get(`${code}::${targetId}`);

  const findings: TechnicalDiagnosticFinding[] = [];
  const stationReliabilityNotes: Record<string, string[]> = {};
  const addReliabilityNote = (sensorKey: string, note: string) => {
    if (!stationReliabilityNotes[sensorKey]) {
      stationReliabilityNotes[sensorKey] = [];
    }
    if (!stationReliabilityNotes[sensorKey].includes(note)) {
      stationReliabilityNotes[sensorKey].push(note);
    }
  };

  // 2. Determine farm-wide simultaneous station outage for Root-Cause Grouping (Section 3)
  const totalMonitoredStations =
    stations.length > 0 ? stations.length : stationSnapshots.length;
  const offlineStationKeys = new Set<string>();
  if (stations.length > 0) {
    for (const st of stations) {
      if (st.isOffline) offlineStationKeys.add(st.sensorKey);
    }
  } else {
    for (const snap of stationSnapshots) {
      if (snap.isOffline || snap.decision.code === 'offline') {
        offlineStationKeys.add(snap.sensorKey);
      }
    }
  }

  const allStationsOfflineSimultaneously =
    totalMonitoredStations >= 2 && offlineStationKeys.size === totalMonitoredStations;
  const anyReceiverOffline = visibleReceivers.some((rx) => rx.heartbeatStatus === 'offline');
  const anyReceiverOnline = visibleReceivers.some((rx) => rx.heartbeatStatus === 'fresh');

  if (allStationsOfflineSimultaneously) {
    const offlineRx = visibleReceivers.find(
      (rx) => rx.heartbeatStatus === 'offline' || rx.heartbeatStatus === 'delayed'
    );
    const loraFaultRx = visibleReceivers.find((rx) => rx.loraStatusOk === false);
    const rxContextUk = offlineRx
      ? `Приймач ${offlineRx.receiverId} теж не передає Heartbeat (останній: ${
          offlineRx.lastHeartbeatDateStr || formatAgeMinutes(offlineRx.heartbeatAgeMinutes, false)
        }).`
      : loraFaultRx
        ? `Приймач ${loraFaultRx.receiverId}: статус LoRa «${loraFaultRx.loraStatus}».`
        : anyReceiverOnline
          ? 'Приймач на зв’язку, що вказує на можливий збій LoRa або антени.'
          : 'Дані приймача недоступні, перевірте його та канал передавання.';

    const rxContextEn = offlineRx
      ? `Receiver ${offlineRx.receiverId} is also missing Heartbeat (last: ${
          offlineRx.lastHeartbeatDateStr || formatAgeMinutes(offlineRx.heartbeatAgeMinutes, true)
        }).`
      : loraFaultRx
        ? `Receiver ${loraFaultRx.receiverId}: LoRa status "${loraFaultRx.loraStatus}".`
        : anyReceiverOnline
          ? 'Receiver is online, pointing to a shared LoRa radio or antenna issue.'
          : 'Receiver telemetry unavailable; check the receiver and uplink first.';

    findings.push(
      makeFinding({
        id: 'common_outage_all_stations',
        code: 'all_stations_offline_common_cause',
        priority: 'critical',
        targetType: 'system',
        targetId: 'farm_channel',
        targetLabel: isEn ? 'Receiver & Data Channel' : 'Приймач і канал передавання',
        affectsAgronomicReliability: true,
        title: isEn
          ? `All ${totalMonitoredStations} stations stopped reporting`
          : `Втрата даних від усіх ${totalMonitoredStations} ${ukPlural(
              totalMonitoredStations,
              'датчика',
              'датчиків',
              'датчиків'
            )}`,
        confirmedFact: isEn
          ? `No recent readings from all ${totalMonitoredStations} stations. ${rxContextEn}`
          : `Немає свіжих даних одночасно від усіх ${totalMonitoredStations} ${ukPlural(
              totalMonitoredStations,
              'станції',
              'станцій',
              'станцій'
            )}. ${rxContextUk}`,
        probableCause: isEn
          ? 'Shared issue at the receiver, power supply, internet uplink, or LoRa antenna rather than individual sensors.'
          : 'Спільний збій приймача, живлення, інтернету або антени LoRa, а не окремих датчиків.',
        recommendedAction: isEn
          ? 'Check receiver power, internet, and LoRa antenna first.'
          : 'Перевірте живлення приймача, Інтернет та антену LoRa.',
        messageIds: [
          'tech_diag_common_outage_fact',
          'tech_diag_common_outage_cause',
          'tech_diag_common_outage_action',
        ],
        lang,
      })
    );

    const commonNote = isEn
      ? 'No data from any station; check the receiver and uplink first.'
      : 'Припинилися дані по всіх датчиках, насамперед перевірте приймач і зв’язок.';
    for (const key of offlineStationKeys) {
      addReliabilityNote(key, commonNote);
    }
  }

  // 3. Analyze Visible Receivers (strictly driven by existing diagnosticsEngine summaries & alerts)
  let hasDataProtectionTelemetry = false;

  for (const rx of visibleReceivers) {
    const dp = rx.dataProtection;
    if (dp.hasDataProtectionTelemetry) {
      hasDataProtectionTelemetry = true;
    }

    // 3a. Receiver Offline (>20 min) or Delayed (10..20 min)
    if (rx.heartbeatStatus === 'offline') {
      const lastTimeText = rx.lastHeartbeatDateStr
        ? `${rx.lastHeartbeatDateStr} (${formatAgeMinutes(rx.heartbeatAgeMinutes, isEn)})`
        : formatAgeMinutes(rx.heartbeatAgeMinutes, isEn);

      findings.push(
        makeFinding({
          id: `vtd_rx_offline_${rx.receiverId}`,
          code: 'receiver_offline',
          priority: 'critical',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: true,
          title: isEn
            ? `Receiver ${rx.receiverId} offline`
            : `Приймач ${rx.receiverId} не на зв’язку`,
          confirmedFact: isEn
            ? `Last confirmed Heartbeat from ${rx.receiverId}: ${lastTimeText}.`
            : `Останній зв’язок із приймачем ${rx.receiverId}: ${lastTimeText}.`,
          probableCause: isEn
            ? 'Possible power loss, Wi-Fi/internet outage, or upload error; exact cause is unconfirmed.'
            : 'Можлива втрата живлення, Wi-Fi/Інтернету або помилка запису в таблицю; точна причина не підтверджена.',
          recommendedAction: isEn
            ? 'Check receiver power supply and internet access.'
            : 'Перевірте електроживлення приймача та доступ до Інтернету.',
          messageIds: [
            'tech_diag_rx_offline_fact',
            'tech_diag_rx_offline_cause',
            'tech_diag_rx_offline_action',
          ],
          lang,
        })
      );
    } else if (rx.heartbeatStatus === 'delayed') {
      const ageText = formatAgeMinutes(rx.heartbeatAgeMinutes, isEn);
      findings.push(
        makeFinding({
          id: `vtd_rx_delayed_${rx.receiverId}`,
          code: 'receiver_delayed',
          priority: 'attention',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `Delayed report from ${rx.receiverId}`
            : `Затримка зв’язку приймача ${rx.receiverId}`,
          confirmedFact: isEn
            ? `Last Heartbeat arrived ${ageText} (10 to 20 min window).`
            : `Останній Heartbeat приймача ${rx.receiverId} надійшов ${ageText} (затримка від 10 до 20 хв).`,
          probableCause: isEn
            ? 'Unstable Wi-Fi, brief network delay, or receiver restart.'
            : 'Нестабільний Wi-Fi, затримка мережі або перезапуск приймача.',
          recommendedAction: isEn
            ? 'Check the next cycle and Wi-Fi signal.'
            : 'Проконтролюйте наступний цикл і рівень Wi-Fi.',
          messageIds: [
            'tech_diag_rx_delayed_fact',
            'tech_diag_rx_delayed_cause',
            'tech_diag_rx_delayed_action',
          ],
          lang,
        })
      );
    }

    // 3b. LittleFS Non-Volatile Memory Faults (ONLY when RX v7.4 telemetry is present; never on null; NEVER recommend auto-format)
    if (dp.flashReady === false) {
      findings.push(
        makeFinding({
          id: `vtd_flash_not_ready_${rx.receiverId}`,
          code: 'receiver_flash_not_ready',
          priority: 'critical',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `LittleFS unavailable (${rx.receiverId})`
            : `Помилка пам’яті LittleFS (${rx.receiverId})`,
          confirmedFact: isEn
            ? `Receiver ${rx.receiverId} reports flash_ready = false, protection against buffered data loss is limited.`
            : `Приймач ${rx.receiverId} повідомляє flash_ready = false, захист від втрати накопичених даних обмежений.`,
          probableCause: isEn
            ? 'LittleFS mount error, power interruption, or flash wear.'
            : 'Збій ініціалізації LittleFS, знеструмлення або зношення пам’яті ESP32.',
          recommendedAction: isEn
            ? 'Inspect LittleFS status and receiver power stability.'
            : 'Перевірте стан LittleFS та стабільність живлення приймача.',
          messageIds: [
            'tech_diag_flash_not_ready_fact',
            'tech_diag_flash_not_ready_cause',
            'tech_diag_flash_not_ready_action',
          ],
          lang,
        })
      );
    }

    if (dp.periodFlashDeltas.flashCorrupt > 0) {
      findings.push(
        makeFinding({
          id: `vtd_flash_corrupt_${rx.receiverId}`,
          code: 'receiver_flash_corrupt',
          priority: 'critical',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `Corrupt LittleFS records (${rx.receiverId})`
            : `Пошкоджені записи LittleFS (${rx.receiverId})`,
          confirmedFact: isEn
            ? `flash_corrupt increased by +${dp.periodFlashDeltas.flashCorrupt} in the period; protection against buffered data loss is limited.`
            : `Виявлено ${ukFormatCount(
                dp.periodFlashDeltas.flashCorrupt,
                'новий пошкоджений запис',
                'нові пошкоджені записи',
                'нових пошкоджених записів'
              )} у LittleFS, захист від втрати даних обмежений.`,
          probableCause: isEn
            ? 'Sudden power loss during write, brownout, or degraded flash blocks.'
            : 'Вимкнення живлення під час запису, просідання напруги або дефектні сектори пам’яті.',
          recommendedAction: isEn
            ? 'Check LittleFS status and 5V power stability.'
            : 'Перевірте стан LittleFS та блок живлення приймача.',
          messageIds: [
            'tech_diag_flash_corrupt_fact',
            'tech_diag_flash_corrupt_cause',
            'tech_diag_flash_corrupt_action',
          ],
          lang,
        })
      );
    }

    if (dp.periodFlashDeltas.flashErrors > 0) {
      findings.push(
        makeFinding({
          id: `vtd_flash_errors_${rx.receiverId}`,
          code: 'receiver_flash_errors',
          priority: 'attention',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `LittleFS read/write errors (${rx.receiverId})`
            : `Помилки пам’яті LittleFS (${rx.receiverId})`,
          confirmedFact: isEn
            ? `flash_errors increased by +${dp.periodFlashDeltas.flashErrors}; buffered data protection may be limited.`
            : `Зафіксовано ${ukFormatCount(
                dp.periodFlashDeltas.flashErrors,
                'нову помилку',
                'нові помилки',
                'нових помилок'
              )} LittleFS, захист від втрати даних може бути обмежений.`,
          probableCause: isEn
            ? 'Brief power dip during write or flash wear.'
            : 'Просідання живлення під час запису або зношення флешпам’яті.',
          recommendedAction: isEn
            ? 'Check LittleFS status and watch for further error growth.'
            : 'Перевірте стан LittleFS та динаміку лічильника помилок.',
          messageIds: [
            'tech_diag_flash_errors_fact',
            'tech_diag_flash_errors_cause',
            'tech_diag_flash_errors_action',
          ],
          lang,
        })
      );
    }

    // 3c. Clock Synchronization Error (strictly using existing receiver_clock_invalid alert thresholds >5m / >20m)
    const clockAlert = findAlert('receiver_clock_invalid', rx.receiverId);
    if (clockAlert) {
      const durMin = Math.round(dp.clockInvalidDurationMinutes ?? 0);
      const priority: TechnicalDiagnosticPriority =
        clockAlert.severity === 'critical' ? 'critical' : 'attention';

      findings.push(
        makeFinding({
          id: `vtd_clock_invalid_${rx.receiverId}`,
          code: 'receiver_clock_invalid',
          priority,
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: true,
          title: isEn
            ? `Receiver clock unsynced (${rx.receiverId})`
            : `Помилка синхронізації часу (${rx.receiverId})`,
          confirmedFact: isEn
            ? `Receiver ${rx.receiverId} reported clock_valid = false for ~${durMin} min, timestamp reliability may be limited.`
            : `Годинник приймача ${rx.receiverId} не синхронізований близько ${durMin} хв (clock_valid = false), достовірність часу обмежена.`,
          probableCause: isEn
            ? 'No NTP access, network restriction, or delayed sync after reboot.'
            : 'Немає доступу до NTP-сервера або затримка синхронізації після перезапуску.',
          recommendedAction: isEn
            ? 'Check internet access for NTP; packets with unknown time are excluded from irrigation recommendations.'
            : 'Перевірте доступ до Інтернету для NTP; пакети з невідомим часом виключені з рекомендацій поливу.',
          messageIds: [
            'tech_diag_clock_invalid_fact',
            'tech_diag_clock_invalid_cause',
            'tech_diag_clock_invalid_action',
          ],
          lang,
        })
      );
    }

    // 3d. Buffer Overflow (dropped_packets delta > 0) & Queue / Flash Accumulation
    const overflowAlert = findAlert('receiver_buffer_overflow_loss', rx.receiverId);
    if (overflowAlert) {
      const queueSuffixEn =
        rx.queueSize !== null || rx.queueCapacity !== null
          ? ` (queue: ${rx.queueSize ?? 'N/A'}/${rx.queueCapacity ?? 'N/A'})`
          : '';
      const queueSuffixUk =
        rx.queueSize !== null || rx.queueCapacity !== null
          ? ` (черга: ${rx.queueSize ?? 'н/д'}/${rx.queueCapacity ?? 'н/д'})`
          : '';
      findings.push(
        makeFinding({
          id: `vtd_buffer_overflow_${rx.receiverId}`,
          code: 'receiver_buffer_overflow',
          priority: 'critical',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: true,
          title: isEn
            ? `Buffer overflow: packets dropped (${rx.receiverId})`
            : `Переповнення буфера (${rx.receiverId})`,
          confirmedFact: isEn
            ? `Receiver ${rx.receiverId} dropped ${rx.periodDeltas.droppedPackets} ${rx.periodDeltas.droppedPackets === 1 ? 'packet' : 'packets'}${queueSuffixEn}.`
            : `Приймач ${rx.receiverId} відкинув ${ukFormatCount(
                rx.periodDeltas.droppedPackets,
                'пакет',
                'пакети',
                'пакетів'
              )} через переповнення буфера${queueSuffixUk}.`,
          probableCause: isEn
            ? 'Prolonged inability to upload data to Google Sheets exceeded buffer capacity.'
            : 'Тривала відсутність передавання до Google Таблиці перевищила місткість буфера.',
          recommendedAction: isEn
            ? 'Restore receiver internet immediately and check uploads.'
            : 'Невідкладно відновіть Інтернет на приймачі та перевірте передавання.',
          messageIds: [
            'tech_diag_buffer_overflow_fact',
            'tech_diag_buffer_overflow_cause',
            'tech_diag_buffer_overflow_action',
          ],
          lang,
        })
      );
    }

    const queueAlert = findAlert('receiver_queue_accumulating', rx.receiverId);
    if (queueAlert) {
      const priority: TechnicalDiagnosticPriority =
        queueAlert.severity === 'critical' ? 'critical' : 'attention';
      const pctText = rx.queueFillPct !== null ? `${Math.round(rx.queueFillPct)}%` : null;
      const queueDetailsEn = [
        pctText,
        dp.flashPending !== null
          ? `${dp.flashPending} ${dp.flashPending === 1 ? 'packet' : 'packets'} in LittleFS`
          : null,
      ].filter(Boolean);
      const queueDetailsUk = [
        pctText,
        dp.flashPending !== null
          ? `${ukFormatCount(dp.flashPending, 'пакет', 'пакети', 'пакетів')} у LittleFS`
          : null,
      ].filter(Boolean);
      const queueCountTextUk =
        rx.queueSize !== null
          ? ukFormatCount(rx.queueSize, 'пакет', 'пакети', 'пакетів')
          : 'пакети';
      const reserveStr = formatReserveDuration(dp.reserve.reserveMinutes, isEn);
      const reserveText =
        dp.reserve.reserveMinutes !== null
          ? isEn
            ? ` Buffering reserve without internet: ~${reserveStr} (not power backup).`
            : ` Резерв буфера без Інтернету: ~${reserveStr} (не є резервом електроживлення).`
          : '';

      findings.push(
        makeFinding({
          id: `vtd_queue_accum_${rx.receiverId}`,
          code: 'receiver_queue_accumulating',
          priority,
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: priority === 'critical',
          title: isEn
            ? `Packet backlog in buffer (${rx.receiverId})`
            : `Накопичення пакетів у буфері (${rx.receiverId})`,
          confirmedFact: isEn
            ? `Queue: ${rx.queueSize ?? 'N/A'}${rx.queueCapacity !== null ? ` of ${rx.queueCapacity}` : ''} packets${queueDetailsEn.length > 0 ? ` (${queueDetailsEn.join(', ')})` : ''}.${reserveText}`
            : `У черзі ${queueCountTextUk}${rx.queueCapacity !== null ? ` із ${rx.queueCapacity}` : ''}${queueDetailsUk.length > 0 ? ` (${queueDetailsUk.join(', ')})` : ''}.${reserveText}`,
          probableCause: isEn
            ? 'Unstable internet, temporary Google Sheets errors, or slow upload.'
            : 'Нестабільний Інтернет або тимчасові помилки запису в Google Таблицю.',
          recommendedAction: isEn
            ? 'Check Wi-Fi and internet access so buffered packets can upload.'
            : 'Перевірте Wi-Fi та Інтернет приймача для розвантаження черги.',
          messageIds: [
            'tech_diag_queue_accumulating_fact',
            'tech_diag_queue_accumulating_cause',
            'tech_diag_queue_accumulating_action',
          ],
          lang,
        })
      );
    }

    const flashUsageAlert = findAlert('receiver_flash_usage_high', rx.receiverId);
    if (flashUsageAlert) {
      const priority: TechnicalDiagnosticPriority =
        flashUsageAlert.severity === 'critical' ? 'critical' : 'attention';
      const pctText = dp.flashFillPct !== null ? `${Math.round(dp.flashFillPct)}%` : isEn ? 'N/A' : 'н/д';
      const reserveStr = formatReserveDuration(dp.reserve.reserveMinutes, isEn);
      const pendingFlashUk =
        dp.flashPending !== null
          ? ukFormatCount(dp.flashPending, 'пакет', 'пакети', 'пакетів')
          : 'невідомо';

      findings.push(
        makeFinding({
          id: `vtd_flash_usage_${rx.receiverId}`,
          code: 'receiver_flash_usage_high',
          priority,
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: priority === 'critical',
          title: isEn
            ? `High LittleFS usage (${rx.receiverId})`
            : `Високе заповнення LittleFS (${rx.receiverId})`,
          confirmedFact: isEn
            ? `LittleFS is ${pctText} full (${dp.flashPending ?? 'N/A'} pending; reserve: ${reserveStr}).`
            : `Пам’ять LittleFS заповнена на ${pctText} (у буфері ${pendingFlashUk}, резерв: ${reserveStr}).`,
          probableCause: isEn
            ? 'Prolonged offline accumulation without upload.'
            : 'Тривале накопичення пакетів без передавання в таблицю.',
          recommendedAction: isEn
            ? 'Restore internet connectivity so LittleFS packets can upload.'
            : 'Відновіть Інтернет приймача, щоб звільнити пам’ять.',
          messageIds: [
            'tech_diag_flash_usage_high_fact',
            'tech_diag_flash_usage_high_cause',
            'tech_diag_flash_usage_high_action',
          ],
          lang,
        })
      );
    }

    // 3e. Upload Errors & Frequent Reboots (from existing alerts)
    const uploadAlert = findAlert('receiver_upload_errors', rx.receiverId);
    if (uploadAlert && rx.heartbeatStatus !== 'offline') {
      findings.push(
        makeFinding({
          id: `vtd_upload_err_${rx.receiverId}`,
          code: 'receiver_upload_errors',
          priority: 'attention',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `Upload errors (${rx.receiverId})`
            : `Помилки передавання даних (${rx.receiverId})`,
          confirmedFact: isEn
            ? `${rx.periodDeltas.uploadErrors} upload ${rx.periodDeltas.uploadErrors === 1 ? 'error' : 'errors'}${
                rx.lastHttpCode !== null ? ` (HTTP ${rx.lastHttpCode})` : ''
              }.`
            : `Зафіксовано ${ukFormatCount(
                rx.periodDeltas.uploadErrors,
                'помилку',
                'помилки',
                'помилок'
              )} передавання${
                rx.lastHttpCode !== null ? ` (HTTP ${rx.lastHttpCode})` : ''
              }.`,
          probableCause: isEn
            ? 'Internet instability, Wi-Fi interference, or Google Apps Script limit.'
            : 'Нестабільний інтернет, завади Wi-Fi або обмеження Google Apps Script.',
          recommendedAction: isEn
            ? 'Monitor Wi-Fi quality and queue drainage.'
            : 'Проконтролюйте Wi-Fi та розвантаження черги.',
          messageIds: [
            'tech_diag_upload_errors_fact',
            'tech_diag_upload_errors_cause',
            'tech_diag_upload_errors_action',
          ],
          lang,
        })
      );
    }

    const rebootAlert = findAlert('receiver_frequent_reboots', rx.receiverId);
    if (rebootAlert) {
      const reason = rx.resetReasonText || rx.resetReason;
      findings.push(
        makeFinding({
          id: `vtd_reboots_${rx.receiverId}`,
          code: 'receiver_frequent_reboots',
          priority: rebootAlert.severity === 'critical' ? 'critical' : 'attention',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `Frequent restarts (${rx.receiverId})`
            : `Часті перезапуски (${rx.receiverId})`,
          confirmedFact: isEn
            ? `${rx.periodDeltas.rebootCount} ${rx.periodDeltas.rebootCount === 1 ? 'restart' : 'restarts'} (uptime: ${formatUptime(
                rx.uptimeSec,
                true
              )}${reason ? `, last: ${reason}` : ''}).`
            : `Зафіксовано ${ukFormatCount(
                rx.periodDeltas.rebootCount,
                'перезапуск',
                'перезапуски',
                'перезапусків'
              )} (робота: ${formatUptime(
                rx.uptimeSec,
                false
              )}${reason ? `, причина: ${reason}` : ''}).`,
          probableCause: isEn
            ? 'Unstable 5V power, brownout, watchdog reset, or low ESP32 heap.'
            : 'Нестабільне живлення 5 В, просідання напруги, watchdog або брак пам’яті ESP32.',
          recommendedAction: isEn
            ? 'Check power adapter, cable, and ESP32 free heap.'
            : 'Перевірте блок живлення, кабель та вільну пам’ять ESP32.',
          messageIds: [
            'tech_diag_frequent_reboots_fact',
            'tech_diag_frequent_reboots_cause',
            'tech_diag_frequent_reboots_action',
          ],
          lang,
        })
      );
    }

    // 3f. Weak Wi-Fi Signal (strictly using existing classifyWifiQuality grade)
    if (
      rx.wifiRssi !== null &&
      (rx.wifiQuality === 'weak' || rx.wifiQuality === 'critical')
    ) {
      findings.push(
        makeFinding({
          id: `vtd_wifi_weak_${rx.receiverId}`,
          code: 'receiver_wifi_weak',
          priority: 'attention',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `Weak Wi-Fi (${rx.receiverId})`
            : `Слабкий сигнал Wi-Fi (${rx.receiverId})`,
          confirmedFact: isEn
            ? `Wi-Fi RSSI: ${rx.wifiRssi} dBm (${rx.wifiQuality}).`
            : `Рівень сигналу Wi-Fi: ${rx.wifiRssi} dBm.`,
          probableCause: isEn
            ? 'Distance from router or physical obstructions.'
            : 'Велика відстань до роутера або перешкоди для сигналу.',
          recommendedAction: isEn
            ? 'Improve receiver placement or Wi-Fi coverage.'
            : 'Поліпшіть розташування приймача або покриття Wi-Fi.',
          messageIds: [
            'tech_diag_wifi_weak_fact',
            'tech_diag_wifi_weak_cause',
            'tech_diag_wifi_weak_action',
          ],
          lang,
        })
      );
    }

    // v7.5 Wi-Fi event telemetry: counters since boot, increments only with a known baseline.
    const network = rx.wifiNetwork;
    if (network && ((network.periodDisconnects ?? 0) > 0 || (network.periodReconnects ?? 0) > 0 ||
      (network.periodBssidChanges ?? 0) > 0 || network.events.some(e => e.identityChanged))) {
      const counts = [network.periodDisconnects, network.periodReconnects, network.periodBssidChanges]
        .map(v => v === null ? (isEn ? 'unknown' : 'невідомо') : String(v));
      findings.push(makeFinding({
        id: `vtd_wifi_events_${rx.receiverId}`,
        code: 'receiver_wifi_events',
        priority: 'attention',
        targetType: 'receiver',
        targetId: rx.receiverId,
        targetLabel: rx.receiverId,
        affectsAgronomicReliability: false,
        title: isEn ? 'Wi-Fi network events' : 'Мережеві події Wi-Fi',
        confirmedFact: isEn
          ? `Period increments: disconnects ${counts[0]}, reconnects ${counts[1]}, BSSID changes ${counts[2]}. Last reason: ${network.lastDisconnectReason ?? 'unknown'}.`
          : `За період: роз’єднань ${counts[0]}, перепідключень ${counts[1]}, змін BSSID ${counts[2]}. Останній код: ${network.lastDisconnectReason ?? 'невідомо'}.`,
        probableCause: isEn
          ? 'AP switching, interference, auth errors, or router instability; counters alone do not confirm root cause.'
          : 'Перемикання точки доступу, завади чи нестабільність роутера; лічильники не доводять першопричину.',
        recommendedAction: isEn
          ? 'Compare BSSID history, RSSI, and delivery delays.'
          : 'Зіставте історію BSSID, RSSI та затримки доставки.',
        messageIds: ['tech_diag_wifi_events_fact', 'tech_diag_wifi_events_cause', 'tech_diag_wifi_events_action'],
        lang,
      }));
    }

    // 3g. Confirmed Recovery After Outage / Reboot (strictly confirmed telemetry; NEVER claim all data saved unconditionally!)
    const hasRecoveredFlash = dp.periodFlashDeltas.flashRecovered > 0;
    const hasCatchupUpload =
      dp.deliveryDelay.hasData &&
      dp.deliveryDelay.delayedOver60sCount > 0 &&
      (rx.queueSize === null || rx.queueSize <= 2) &&
      (dp.deliveryDelay.latestDelaySec === null || dp.deliveryDelay.latestDelaySec <= 60);
    const hasLoraRecovery = rx.periodDeltas.loraRecoveries > 0 && rx.loraStatusOk !== false;

    if (
      rx.heartbeatStatus === 'fresh' &&
      (hasRecoveredFlash || hasCatchupUpload || hasLoraRecovery)
    ) {
      const recoveryDetailsUk: string[] = [];
      const recoveryDetailsEn: string[] = [];

      if (hasRecoveredFlash) {
        recoveryDetailsUk.push(
          `відновлено ${dp.periodFlashDeltas.flashRecovered} ${ukPlural(
            dp.periodFlashDeltas.flashRecovered,
            'запис',
            'записи',
            'записів'
          )} із LittleFS`
        );
        recoveryDetailsEn.push(
          `recovered ${dp.periodFlashDeltas.flashRecovered} record(s) from LittleFS`
        );
      }
      if (hasCatchupUpload) {
        const maxDel = formatDelaySeconds(dp.deliveryDelay.maxDelaySec, false);
        const maxDelEn = formatDelaySeconds(dp.deliveryDelay.maxDelaySec, true);
        recoveryDetailsUk.push(
          `дозавантажено ${ukFormatCount(
            dp.deliveryDelay.delayedOver60sCount,
            'пакет',
            'пакети',
            'пакетів'
          )} (макс. затримка ${maxDel}, черга: ${rx.queueSize ?? 0})`
        );
        recoveryDetailsEn.push(
          `uploaded ${dp.deliveryDelay.delayedOver60sCount} buffered ${
            dp.deliveryDelay.delayedOver60sCount === 1 ? 'packet' : 'packets'
          } (max delay ${maxDelEn}, queue: ${rx.queueSize ?? 0})`
        );
      }
      if (hasLoraRecovery) {
        recoveryDetailsUk.push(
          `${ukFormatCount(
            rx.periodDeltas.loraRecoveries,
            'відновлення',
            'відновлення',
            'відновлень'
          )} LoRa`
        );
        recoveryDetailsEn.push(
          `${rx.periodDeltas.loraRecoveries} LoRa recovery ${
            rx.periodDeltas.loraRecoveries === 1 ? 'cycle' : 'cycles'
          }`
        );
      }

      const hasKnownLossOrUncertainty =
        rx.periodDeltas.droppedPackets > 0 ||
        dp.periodFlashDeltas.flashCorrupt > 0 ||
        dp.periodFlashDeltas.flashErrors > 0 ||
        dp.timeQuality.unknownCount > 0 ||
        (rx.queueSize ?? 0) > 0;

      const completenessDisclaimerUk = hasKnownLossOrUncertainty
        ? 'Повне збереження даних не підтверджено через втрати або залишок у черзі.'
        : 'Відкинутих пакетів у буфері не зафіксовано (у межах телеметрії приймача).';
      const completenessDisclaimerEn = hasKnownLossOrUncertainty
        ? 'Full data preservation is not confirmed due to drops or remaining queue items.'
        : 'No buffer drops recorded (bounded to receiver telemetry).';

      findings.push(
        makeFinding({
          id: `vtd_recovery_${rx.receiverId}`,
          code: 'receiver_recovery_confirmed',
          priority: 'info',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          isRecovery: true,
          title: isEn
            ? `Recovery confirmed (${rx.receiverId})`
            : `Відновлення роботи приймача ${rx.receiverId}`,
          confirmedFact: isEn
            ? `Receiver ${rx.receiverId} online: ${recoveryDetailsEn.join('; ')}. ${completenessDisclaimerEn}`
            : `Приймач ${rx.receiverId} на зв’язку: ${recoveryDetailsUk.join('; ')}. ${completenessDisclaimerUk}`,
          probableCause: null,
          recommendedAction: null,
          messageIds: [
            'tech_diag_recovery_confirmed_fact',
            'tech_diag_recovery_confirmed_note',
          ],
          lang,
        })
      );
    }
  }

  // 4. Analyze Individual Stations (from detailed DiagnosticsDataset if available, else live snapshots)
  if (stations.length > 0) {
    for (const st of stations) {
      const friendlyLabel = resolveFriendlyStationLabel(st.sensorKey, st.label, snapshotByKey);

      // 4a. Local Station Offline (SUPPRESSED if all stations went offline together due to common cause!)
      if (st.isOffline && !allStationsOfflineSimultaneously) {
        const lastSeenText = st.lastMeasurementDateStr
          ? `${st.lastMeasurementDateStr} (${formatAgeMinutes(st.lastMeasurementAgeMinutes, isEn)})`
          : formatAgeMinutes(st.lastMeasurementAgeMinutes, isEn);

        const peerContextUk = anyReceiverOnline
          ? 'Приймач та інші станції працюють штатно.'
          : totalMonitoredStations > 1 && offlineStationKeys.size < totalMonitoredStations
            ? 'Інші станції працюють.'
            : '';
        const peerContextEn = anyReceiverOnline
          ? 'Receiver and other stations operate normally.'
          : totalMonitoredStations > 1 && offlineStationKeys.size < totalMonitoredStations
            ? 'Other stations remain online.'
            : '';

        findings.push(
          makeFinding({
            id: `vtd_st_offline_${st.sensorKey}`,
            code: 'station_offline_local',
            priority: anyReceiverOffline ? 'attention' : 'critical',
            targetType: 'station',
            targetId: st.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: true,
            title: isEn
              ? `Station offline: ${friendlyLabel}`
              : `Станція не передає дані: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `No fresh packets from ${friendlyLabel} (last: ${lastSeenText}). ${peerContextEn}`.trim()
              : `Немає свіжих даних від ${friendlyLabel} (останній: ${lastSeenText}). ${peerContextUk}`.trim(),
            probableCause: isEn
              ? 'Depleted battery, damaged antenna, or local radio obstruction.'
              : 'Розряд акумулятора, пошкодження антени або перешкоди радіозв’язку.',
            recommendedAction: isEn
              ? 'Check sensor power, antenna, and local radio link.'
              : 'Перевірте живлення датчика, антену та радіозв’язок.',
            messageIds: [
              'tech_diag_station_offline_fact',
              'tech_diag_station_offline_cause',
              'tech_diag_station_offline_action',
            ],
            lang,
          })
        );
        addReliabilityNote(
          st.sensorKey,
          isEn
            ? 'Station offline, moisture readings unavailable.'
            : 'Станція не передає дані, оцінка вологості недоступна.'
        );
      }

      // 4b. Radio Degradation: strictly via existing `station_radio_degraded` alert AND >= 2 packets
      const radioAlert = findAlert('station_radio_degraded', st.sensorKey);
      if (radioAlert && st.hasRadioMetrics && st.packetCountInPeriod >= 2) {
        const dynamicTrendUk =
          st.currentRssi !== null && st.avgRssi !== null && st.currentRssi < st.avgRssi - 4
            ? ', сигнал слабшає'
            : '';
        const dynamicTrendEn =
          st.currentRssi !== null && st.avgRssi !== null && st.currentRssi < st.avgRssi - 4
            ? ', weakening'
            : '';
        const lossPartUk =
          st.estimatedLossPct !== null && st.estimatedLossPct > 0
            ? `, пропуски ~${st.estimatedLossPct}%`
            : '';
        const lossPartEn =
          st.estimatedLossPct !== null && st.estimatedLossPct > 0
            ? `, missed ~${st.estimatedLossPct}%`
            : '';

        const avgRssiStr =
          st.avgRssi !== null
            ? formatLocalizedDecimal(st.avgRssi, lang, Number.isInteger(st.avgRssi) ? 0 : 1)
            : isEn ? 'N/A' : 'н/д';
        const minRssiStr =
          st.minRssi !== null
            ? formatLocalizedDecimal(st.minRssi, lang, Number.isInteger(st.minRssi) ? 0 : 1)
            : isEn ? 'N/A' : 'н/д';
        const avgSnrStr =
          st.avgSnr !== null ? formatLocalizedDecimal(st.avgSnr, lang, 1) : isEn ? 'N/A' : 'н/д';
        const minSnrStr =
          st.minSnr !== null ? formatLocalizedDecimal(st.minSnr, lang, 1) : isEn ? 'N/A' : 'н/д';

        findings.push(
          makeFinding({
            id: `vtd_st_radio_${st.sensorKey}`,
            code: 'station_radio_degraded',
            priority: radioAlert.severity === 'critical' ? 'critical' : 'attention',
            targetType: 'station',
            targetId: st.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: radioAlert.severity === 'critical',
            title: isEn
              ? `Weak LoRa link: ${friendlyLabel}`
              : `Слабкий радіозв’язок: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `Across ${st.packetCountInPeriod} packets: avg RSSI ${avgRssiStr} dBm (min ${minRssiStr}), avg SNR ${avgSnrStr} dB (min ${minSnrStr})${dynamicTrendEn}${lossPartEn}.`
              : `За ${ukFormatCount(st.packetCountInPeriod, 'пакет', 'пакети', 'пакетів')}: середній RSSI ${avgRssiStr} dBm (мін. ${minRssiStr} dBm), середній SNR ${avgSnrStr} dB (мін. ${minSnrStr} dB)${dynamicTrendUk}${lossPartUk}.`,
            probableCause: isEn
              ? 'Growing canopy, antenna tilt, moisture in connector, or RF interference.'
              : 'Ріст рослинності, нахил антени, волога в роз’ємі або радіоперешкоди.',
            recommendedAction: isEn
              ? 'Check antenna orientation, height, and line-of-sight.'
              : 'Перевірте антену, висоту встановлення та напрямок на приймач.',
            messageIds: [
              'tech_diag_radio_degraded_fact',
              'tech_diag_radio_degraded_cause',
              'tech_diag_radio_degraded_action',
            ],
            lang,
          })
        );
        addReliabilityNote(
          st.sensorKey,
          isEn
            ? `Weak LoRa link (RSSI ${avgRssiStr} dBm, SNR ${avgSnrStr} dB).`
            : `Нестабільний зв’язок LoRa (RSSI ${avgRssiStr} dBm, SNR ${avgSnrStr} dB).`
        );
      }

      // 4c. Low / Critical Battery: strictly existing corrected evaluation; NEVER forecast time-to-empty!
      if (st.battery.status === 'critical' || st.battery.status === 'low') {
        const isCritical = st.battery.status === 'critical';
        const voltText =
          st.battery.correctedVoltage !== null
            ? `${formatLocalizedDecimal(st.battery.correctedVoltage, lang, 2)} ${isEn ? 'V' : 'В'}`
            : null;
        const pctText = st.battery.percent !== null ? `${st.battery.percent}%` : null;
        const batteryMetricText = [pctText, voltText].filter(Boolean).join(' / ');

        findings.push(
          makeFinding({
            id: `vtd_st_batt_${st.sensorKey}`,
            code: isCritical ? 'station_battery_critical' : 'station_battery_low',
            priority: isCritical ? 'critical' : 'attention',
            targetType: 'station',
            targetId: st.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: isCritical,
            title: isEn
              ? `${isCritical ? 'Critically low' : 'Low'} battery: ${friendlyLabel}`
              : `${isCritical ? 'Критично низький' : 'Низький'} заряд: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `Battery (${friendlyLabel}): ${batteryMetricText || 'below threshold'}.`
              : `Акумулятор ${friendlyLabel}: ${batteryMetricText || 'нижче порогу'}.`,
            probableCause: isEn
              ? 'Battery depletion or insufficient charging.'
              : 'Розряд акумулятора або недостатнє підзаряджання.',
            recommendedAction: isEn
              ? isCritical
                ? 'Recharge or replace the battery promptly.'
                : 'Schedule battery recharging.'
              : isCritical
                ? 'Невідкладно зарядіть або замініть акумулятор.'
                : 'Заплануйте підзарядку акумулятора.',
            messageIds: isCritical
              ? [
                  'tech_diag_battery_critical_fact',
                  'tech_diag_battery_critical_cause',
                  'tech_diag_battery_critical_action',
                ]
              : [
                  'tech_diag_battery_low_fact',
                  'tech_diag_battery_low_cause',
                  'tech_diag_battery_low_action',
                ],
            lang,
          })
        );
        if (isCritical) {
          addReliabilityNote(
            st.sensorKey,
            isEn
              ? `Critically low battery (${batteryMetricText}), risk of telemetry loss.`
              : `Критично низький заряд акумулятора (${batteryMetricText}), можлива втрата зв’язку.`
          );
        }
      }

      // 4d. Unknown Time Quality Packets Excluded (RX v7.4)
      if (st.unknownTimePacketCount > 0) {
        findings.push(
          makeFinding({
            id: `vtd_st_unknown_ts_${st.sensorKey}`,
            code: 'station_unknown_time_excluded',
            priority: 'attention',
            targetType: 'station',
            targetId: st.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: true,
            title: isEn
              ? `Unknown-time packets excluded: ${friendlyLabel}`
              : `Виключено пакети з невідомим часом: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `${st.unknownTimePacketCount} packet(s) from ${friendlyLabel} had time_quality = unknown and were excluded from live recommendations.`
              : `Для ${friendlyLabel} виявлено ${st.unknownTimePacketCount} ${ukPlural(
                  st.unknownTimePacketCount,
                  'пакет',
                  'пакети',
                  'пакетів'
                )} із time_quality = unknown, їх виключено з актуальних рекомендацій поливу.`,
            probableCause: isEn
              ? 'Receiver clock was unsynced at reception time.'
              : 'Годинник приймача не був синхронізований під час приймання.',
            recommendedAction: isEn
              ? 'Check receiver time synchronization.'
              : 'Перевірте синхронізацію часу приймача.',
            messageIds: [
              'tech_diag_unknown_time_excluded_fact',
              'tech_diag_unknown_time_excluded_action',
            ],
            lang,
          })
        );
        addReliabilityNote(
          st.sensorKey,
          isEn
            ? `Excluded ${st.unknownTimePacketCount} packet(s) with unknown time from recommendations.`
            : `Виключено ${st.unknownTimePacketCount} ${ukPlural(
                st.unknownTimePacketCount,
                'пакет',
                'пакети',
                'пакетів'
              )} із невідомим часом з рекомендацій.`
        );
      }

      // 4e. Sensor Air Contact / Out-of-Range (from live dashboard snapshot if available)
      const liveSnap = snapshotByKey.get(st.sensorKey);
      if (
        liveSnap &&
        !st.isOffline &&
        (liveSnap.evaluation.state === 'AIR' || liveSnap.evaluation.state === 'OUT_OF_RANGE')
      ) {
        const isAir = liveSnap.evaluation.state === 'AIR';
        findings.push(
          makeFinding({
            id: `vtd_st_probe_${st.sensorKey}`,
            code: 'station_sensor_fault',
            priority: 'critical',
            targetType: 'station',
            targetId: st.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: true,
            title: isEn
              ? `${isAir ? 'Air contact' : 'Signal out of range'}: ${friendlyLabel}`
              : `${isAir ? 'Контакт із повітрям' : 'Сигнал поза діапазоном'}: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `${friendlyLabel} reports ${isAir ? 'air contact' : 'out-of-range signal'}, moisture assessment unavailable.`
              : `${friendlyLabel}: ${isAir ? 'контакт із повітрям' : 'сигнал поза діапазоном'}, оцінка вологості недоступна.`,
            probableCause: isEn
              ? isAir
                ? 'Loose soil contact or probe pulled out.'
                : 'Cable damage, wet connector, or sensor fault.'
              : isAir
                ? 'Нещільний контакт із ґрунтом або зміщення датчика.'
                : 'Пошкодження кабелю, окиснення роз’єму або збій сенсора.',
            recommendedAction: isEn
              ? 'Check probe seating, cable, and connectors.'
              : 'Перевірте встановлення датчика в ґрунті, кабель і роз’єми.',
            messageIds: [
              'tech_diag_station_sensor_fault_fact',
              'tech_diag_station_sensor_fault_cause',
              'tech_diag_station_sensor_fault_action',
            ],
            lang,
          })
        );
      }
    }
  } else if (stationSnapshots.length > 0) {
    // Fallback when DiagnosticsDataset has NOT been loaded/cached yet (zero extra Google Sheets queries!)
    for (const snap of stationSnapshots) {
      const friendlyLabel = sanitizeDashes(`${snap.title} (${snap.sensorSubtitle})`);

      if ((snap.isOffline || snap.decision.code === 'offline') && !allStationsOfflineSimultaneously) {
        findings.push(
          makeFinding({
            id: `vtd_live_offline_${snap.sensorKey}`,
            code: 'station_offline_local',
            priority: 'critical',
            targetType: 'station',
            targetId: snap.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: true,
            title: isEn
              ? `Station offline: ${friendlyLabel}`
              : `Станція не передає дані: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `${friendlyLabel} has no fresh data while other stations are online.`
              : `${friendlyLabel}: немає свіжих даних, інші станції працюють.`,
            probableCause: isEn
              ? 'Sensor battery, antenna, or local radio issue.'
              : 'Живлення датчика, антена або радіозв’язок.',
            recommendedAction: isEn
              ? 'Check sensor power, antenna, and radio link.'
              : 'Перевірте живлення, антену та радіозв’язок.',
            messageIds: [
              'tech_diag_station_offline_fact',
              'tech_diag_station_offline_cause',
              'tech_diag_station_offline_action',
            ],
            lang,
          })
        );
      } else if (snap.evaluation.state === 'AIR' || snap.evaluation.state === 'OUT_OF_RANGE') {
        const isAir = snap.evaluation.state === 'AIR';
        findings.push(
          makeFinding({
            id: `vtd_live_probe_${snap.sensorKey}`,
            code: 'station_sensor_fault',
            priority: 'critical',
            targetType: 'station',
            targetId: snap.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: true,
            title: isEn
              ? `${isAir ? 'Air contact' : 'Signal out of range'}: ${friendlyLabel}`
              : `${isAir ? 'Контакт із повітрям' : 'Сигнал поза діапазоном'}: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `${friendlyLabel} reports ${isAir ? 'air contact' : 'out-of-range signal'}.`
              : `${friendlyLabel}: ${isAir ? 'контакт із повітрям' : 'сигнал поза діапазоном'}.`,
            probableCause: isEn
              ? 'Loose soil seating, cable, or connector issue.'
              : 'Порушення контакту з ґрунтом, кабель або роз’єм.',
            recommendedAction: isEn
              ? 'Check probe installation, cable, and connectors.'
              : 'Перевірте встановлення датчика, кабель і роз’єми.',
            messageIds: [
              'tech_diag_station_sensor_fault_fact',
              'tech_diag_station_sensor_fault_cause',
              'tech_diag_station_sensor_fault_action',
            ],
            lang,
          })
        );
      }

      if (snap.battery.status === 'critical' || snap.battery.status === 'low') {
        const isCritical = snap.battery.status === 'critical';
        const voltText =
          snap.battery.correctedVoltage !== null
            ? `${formatLocalizedDecimal(snap.battery.correctedVoltage, lang, 2)} ${isEn ? 'V' : 'В'}`
            : null;
        const pctText = snap.battery.percent !== null ? `${snap.battery.percent}%` : null;
        const batteryMetricText = [pctText, voltText].filter(Boolean).join(' / ');

        findings.push(
          makeFinding({
            id: `vtd_live_batt_${snap.sensorKey}`,
            code: isCritical ? 'station_battery_critical' : 'station_battery_low',
            priority: isCritical ? 'critical' : 'attention',
            targetType: 'station',
            targetId: snap.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: isCritical,
            title: isEn
              ? `${isCritical ? 'Critically low' : 'Low'} battery: ${friendlyLabel}`
              : `${isCritical ? 'Критично низький' : 'Низький'} заряд: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `Battery: ${batteryMetricText || 'below threshold'}.`
              : `Заряд акумулятора: ${batteryMetricText || 'нижче порогу'}.`,
            probableCause: isEn
              ? 'Battery depletion or insufficient recharging.'
              : 'Розряд або недостатнє підзаряджання.',
            recommendedAction: isEn
              ? isCritical
                ? 'Recharge or replace the battery promptly.'
                : 'Plan battery recharging.'
              : isCritical
                ? 'Невідкладно зарядіть або замініть акумулятор.'
                : 'Заплануйте підзарядку акумулятора.',
            messageIds: isCritical
              ? [
                  'tech_diag_battery_critical_fact',
                  'tech_diag_battery_critical_cause',
                  'tech_diag_battery_critical_action',
                ]
              : [
                  'tech_diag_battery_low_fact',
                  'tech_diag_battery_low_cause',
                  'tech_diag_battery_low_action',
                ],
            lang,
          })
        );
      }
    }
  }

  // 5. Sort strictly by priority (critical -> attention -> info -> normal)
  findings.sort((a, b) => TECHNICAL_PRIORITY_RANK[a.priority] - TECHNICAL_PRIORITY_RANK[b.priority]);

  const criticalCount = findings.filter((f) => f.priority === 'critical').length;
  const attentionCount = findings.filter((f) => f.priority === 'attention').length;
  const infoCount = findings.filter((f) => f.priority === 'info').length;
  const recoveryFindings = findings.filter((f) => f.isRecovery);
  const morningFindings = findings.filter(
    (f) => f.affectsAgronomicReliability && (f.priority === 'critical' || f.priority === 'attention')
  );

  const overallPriority: TechnicalDiagnosticPriority =
    criticalCount > 0
      ? 'critical'
      : attentionCount > 0
        ? 'attention'
        : infoCount > 0
          ? 'info'
          : 'normal';

  if (criticalCount === 0 && attentionCount === 0) {
    findings.push(
      makeFinding({
        id: 'vtd_system_normal',
        code: 'system_normal',
        priority: 'normal',
        targetType: 'system',
        targetId: 'system',
        targetLabel: isEn ? 'System Status' : 'Стан системи',
        affectsAgronomicReliability: false,
        title: isEn ? 'Normal system operation' : 'Штатна робота системи',
        confirmedFact: isEn
          ? 'No active equipment, link, or data protection faults detected.'
          : 'Активних несправностей обладнання, зв’язку чи захисту даних не виявлено.',
        probableCause: null,
        recommendedAction: null,
        messageIds: ['tech_diag_system_normal'],
        lang,
      })
    );
  }

  // Build concise technical summary text
  const summaryDisplayText = (() => {
    if (criticalCount === 0 && attentionCount === 0) {
      if (recoveryFindings.length > 0) {
        return isEn
          ? `Equipment and links operate normally. Confirmed recoveries: ${recoveryFindings.length}.`
          : `Обладнання та зв’язок у штатному режимі. Зафіксовано ${ukFormatCount(
              recoveryFindings.length,
              'відновлення',
              'відновлення',
              'відновлень'
            )}.`;
      }
      return isEn
        ? 'Equipment and communication operate normally.'
        : 'Обладнання та зв’язок працюють у штатному режимі.';
    }

    const parts: string[] = [];
    if (isEn) {
      if (criticalCount > 0) {
        parts.push(`${criticalCount} critical ${criticalCount === 1 ? 'issue' : 'issues'}`);
      }
      if (attentionCount > 0) {
        parts.push(`${attentionCount} ${attentionCount === 1 ? 'item' : 'items'} needing attention`);
      }
      if (recoveryFindings.length > 0) {
        parts.push(
          `${recoveryFindings.length} ${recoveryFindings.length === 1 ? 'recovery' : 'recoveries'}`
        );
      }
      return `Diagnostics found: ${parts.join(', ')}.`;
    }

    if (criticalCount > 0) {
      parts.push(
        ukFormatCount(criticalCount, 'критичну проблему', 'критичні проблеми', 'критичних проблем')
      );
    }
    if (attentionCount > 0) {
      parts.push(
        ukFormatCount(
          attentionCount,
          'подію для уваги',
          'події для уваги',
          'подій для уваги'
        )
      );
    }
    if (recoveryFindings.length > 0) {
      parts.push(
        ukFormatCount(
          recoveryFindings.length,
          'відновлення',
          'відновлення',
          'відновлень'
        )
      );
    }
    return `Технічна діагностика виявила: ${parts.join(', ')}.`;
  })();

  const flattenedReliabilityNotes: Record<string, string> = {};
  for (const [k, notes] of Object.entries(stationReliabilityNotes)) {
    flattenedReliabilityNotes[k] = sanitizeDashes(notes.join(' '));
  }

  const allMessageIds = Array.from(
    new Set(findings.flatMap((f) => f.messageIds))
  );

  return {
    overallPriority,
    hasDetailedTelemetry,
    hasReceiverTelemetry: visibleReceivers.length > 0,
    hasDataProtectionTelemetry,
    period,
    counts: {
      critical: criticalCount,
      attention: attentionCount,
      info: infoCount,
      recovery: recoveryFindings.length,
    },
    summaryDisplayText,
    summarySpeechText: formatTextForSpeech(summaryDisplayText, lang),
    findings,
    morningFindings,
    recoveryFindings,
    stationReliabilityNotes: flattenedReliabilityNotes,
    messageIds: allMessageIds,
  };
}
