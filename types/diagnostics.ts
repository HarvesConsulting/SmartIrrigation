import type { BatteryEvaluation } from '../types';

export type DiagnosticsPeriod = '24h' | '7d' | '30d';

export type HeartbeatStatus = 'fresh' | 'delayed' | 'offline' | 'no_data';

export type TimeQuality = 'receiver_clock' | 'reconstructed' | 'unknown';

export type LoraQualityGrade =
  | 'excellent'
  | 'good'
  | 'fair'
  | 'weak'
  | 'critical'
  | 'no_radio_data';

export type WifiQualityGrade =
  | 'excellent'
  | 'good'
  | 'fair'
  | 'weak'
  | 'critical'
  | 'unknown';

export type DiagnosticAlertSeverity = 'critical' | 'warning' | 'info';

export type DiagnosticAlertCode =
  | 'receiver_no_heartbeat'
  | 'receiver_delayed_heartbeat'
  | 'station_radio_degraded'
  | 'station_no_measurements'
  | 'receiver_queue_accumulating'
  | 'receiver_buffer_overflow_loss'
  | 'receiver_frequent_reboots'
  | 'receiver_upload_errors'
  | 'receiver_flash_not_ready'
  | 'receiver_flash_usage_high'
  | 'receiver_flash_corrupt_new'
  | 'receiver_flash_errors_new'
  | 'receiver_clock_invalid';

/**
 * Single row parsed from the `receiver_status` Google Sheet (27 legacy + 8 RX v7.4 + 9 RX v7.5 columns = 44 total).
 * Missing/absent columns in legacy firmware remain `null` (never coerced to 0 or false).
 */
export interface ReceiverStatusRow {
  timestamp: number;
  dateStr: string;
  receiverId: string;
  firmware: string | null;
  bootId: string | null;
  heartbeatSeq: number | null;
  uptimeSec: number | null;
  wifiRssi: number | null;
  loraStatus: string | null;
  rxPackets: number | null;
  crcErrors: number | null;
  invalidPackets: number | null;
  duplicates: number | null;
  uploadedPackets: number | null;
  uploadErrors: number | null;
  queueSize: number | null;
  queueCapacity: number | null;
  droppedPackets: number | null;
  freeHeapBytes: number | null;
  minFreeHeapBytes: number | null;
  resetReason: string | null;
  resetReasonText: string | null;
  loraRecoveries: number | null;
  loraInitFailures: number | null;
  lastHttpCode: number | null;
  lastRxAgeSec: number | null;
  lastValidAgeSec: number | null;
  lastUploadAgeSec: number | null;
  // RX v7.4 Data Protection fields (columns AB..AI)
  flashReady: boolean | null;
  flashPending: number | null;
  flashTotalBytes: number | null;
  flashUsedBytes: number | null;
  flashErrors: number | null;
  flashCorrupt: number | null;
  flashRecovered: number | null;
  clockValid: boolean | null;
  // RX v7.5 (AJ..AR); optional for older callers and demo data.
  wifiSsid?: string | null;
  wifiBssid?: string | null;
  wifiChannel?: number | null;
  wifiIp?: string | null;
  wifiGateway?: string | null;
  wifiReconnects?: number | null;
  wifiBssidChanges?: number | null;
  wifiDisconnects?: number | null;
  wifiLastDisconnectReason?: number | null;
}

/**
 * Single measurement row parsed from the `data` Google Sheet (columns A:L; G:L optional for legacy sheets).
 * When `timeQuality === 'unknown'`, `uploadedAtTs` is NEVER substituted for `timestamp`.
 */
export interface SensorDiagnosticRow {
  /** Measurement reception timestamp (ms); null when missing or unknown without valid measurement time */
  timestamp: number | null;
  dateStr: string;
  sensorId: string;
  sensorKey: string; // e.g. "Датчик вологості №1"
  rawMoisture: number | null;
  temperature: number | null;
  legacyBattery: number | null;
  voltage: number | null;
  rssi: number | null;
  snr: number | null;
  // RX v7.4 Data Protection columns (I..L)
  packetId: string | null;
  uploadedAtTs: number | null;
  uploadedAtStr: string | null;
  receiverId: string | null;
  timeQuality: TimeQuality | null;
}

export interface BootAwareCounterDeltas {
  rxPackets: number;
  crcErrors: number;
  invalidPackets: number;
  duplicates: number;
  uploadedPackets: number;
  uploadErrors: number;
  droppedPackets: number;
  loraRecoveries: number;
  loraInitFailures: number;
  flashErrors: number;
  flashCorrupt: number;
  flashRecovered: number;
  rebootCount: number;
  distinctBootIds: string[];
  rebootTimestamps: number[];
}

export interface AutonomousReserveEstimate {
  /** Effective remaining autonomous buffering reserve in minutes (queue & LittleFS aware) */
  reserveMinutes: number | null;
  /** Remaining minutes until queue_capacity is reached */
  queueReserveMinutes: number | null;
  /** Remaining minutes until LittleFS storage is full (when bytes/packet can be estimated) */
  flashReserveMinutes: number | null;
  /** Limiting factor between queue capacity and LittleFS free space */
  limitingFactor: 'queue' | 'flash' | null;
  /** Estimated incoming packet rate (packets/minute) */
  packetsPerMinute: number | null;
  /** Whether rate came from actual receiver/sensor stats or nominal 5-min fallback */
  rateSource: 'actual_receiver' | 'actual_sensors' | 'nominal_5min' | 'insufficient';
  /** True when nominal 5-min fallback was used */
  isEstimated: boolean;
  /** Estimated bytes per packet in LittleFS, if derivable */
  estimatedBytesPerPacket: number | null;
}

export interface DeliveryDelaySummary {
  hasData: boolean;
  validSampleCount: number;
  excludedUnknownCount: number;
  latestDelaySec: number | null;
  medianDelaySec: number | null;
  p95DelaySec: number | null;
  maxDelaySec: number | null;
  delayedOver60sCount: number;
}

export interface TimeQualityBreakdown {
  hasColumn: boolean;
  receiverClockCount: number;
  reconstructedCount: number;
  unknownCount: number;
  legacyUnspecifiedCount: number;
}

export interface ReceiverDataProtectionSummary {
  /** True if at least one RX v7.4 Data Protection column is populated for this receiver */
  hasDataProtectionTelemetry: boolean;
  flashReady: boolean | null;
  flashPending: number | null;
  flashTotalBytes: number | null;
  flashUsedBytes: number | null;
  flashFreeBytes: number | null;
  flashFillPct: number | null;
  clockValid: boolean | null;
  /** Minutes elapsed with clock_valid === false (null when valid or unsupported) */
  clockInvalidDurationMinutes: number | null;
  /** Autonomous buffering reserve (time until queue/flash fills during internet outage, NOT power backup) */
  reserve: AutonomousReserveEstimate;
  /** Current boot cumulative flash counters */
  currentBootFlashCounters: {
    flashErrors: number | null;
    flashCorrupt: number | null;
    flashRecovered: number | null;
  };
  /** Boot-aware increments over the selected period */
  periodFlashDeltas: {
    flashErrors: number;
    flashCorrupt: number;
    flashRecovered: number;
  };
  /** Delivery delay metrics for rows associated with this receiver (or farm-level if single receiver) */
  deliveryDelay: DeliveryDelaySummary;
  /** Time quality distribution for associated rows */
  timeQuality: TimeQualityBreakdown;
}

export interface WifiNetworkEvent {
  timestamp: number;
  ssid: string | null;
  bssid: string | null;
  channel: number | null;
  previousBssid: string | null;
  identityChanged: boolean;
  reconnects: number | null;
  bssidChanges: number | null;
  disconnects: number | null;
  lastDisconnectReason: number | null;
}

export interface ReceiverWifiNetworkSummary {
  ssid: string | null;
  bssid: string | null;
  channel: number | null;
  ip: string | null;
  gateway: string | null;
  currentBootReconnects: number | null;
  currentBootBssidChanges: number | null;
  currentBootDisconnects: number | null;
  lastDisconnectReason: number | null;
  periodReconnects: number | null;
  periodBssidChanges: number | null;
  periodDisconnects: number | null;
  events: WifiNetworkEvent[];
  // Deltas grouped by reporting interval, not exact event timestamps.
  series: WifiNetworkEvent[];
}

export interface ReceiverDiagnosticsSummary {
  wifiNetwork?: ReceiverWifiNetworkSummary | null;
  receiverId: string;
  isVerifiedBinding: boolean;
  firmware: string | null;
  bootId: string | null;
  heartbeatSeq: number | null;
  lastHeartbeatTs: number | null;
  lastHeartbeatDateStr: string | null;
  heartbeatAgeMinutes: number | null;
  heartbeatStatus: HeartbeatStatus;
  uptimeSec: number | null;
  wifiRssi: number | null;
  wifiQuality: WifiQualityGrade;
  loraStatus: string | null;
  loraStatusOk: boolean | null;
  queueSize: number | null;
  queueCapacity: number | null;
  queueFillPct: number | null;
  queueGrowing: boolean;
  freeHeapBytes: number | null;
  minFreeHeapBytes: number | null;
  resetReason: string | null;
  resetReasonText: string | null;
  lastHttpCode: number | null;
  lastRxAgeSec: number | null;
  lastValidAgeSec: number | null;
  lastUploadAgeSec: number | null;
  /** Latest cumulative counters from current boot_id */
  currentBootCounters: {
    rxPackets: number | null;
    crcErrors: number | null;
    invalidPackets: number | null;
    duplicates: number | null;
    uploadedPackets: number | null;
    uploadErrors: number | null;
    droppedPackets: number | null;
    loraRecoveries: number | null;
    loraInitFailures: number | null;
  };
  /** Boot-aware increments calculated over the selected period */
  periodDeltas: BootAwareCounterDeltas;
  /** RX v7.4 Data Protection & delivery diagnostics */
  dataProtection: ReceiverDataProtectionSummary;
  sampleCount: number;
}

export interface StationDiagnosticSummary {
  sensorId: string;
  sensorKey: string;
  label: string;
  lastMeasurementTs: number | null;
  lastMeasurementDateStr: string | null;
  lastMeasurementAgeMinutes: number | null;
  isOffline: boolean;
  hasRadioMetrics: boolean;
  currentRssi: number | null;
  avgRssi: number | null;
  minRssi: number | null;
  currentSnr: number | null;
  avgSnr: number | null;
  minSnr: number | null;
  battery: BatteryEvaluation;
  packetCountInPeriod: number;
  unknownTimePacketCount: number;
  lastIntervalMinutes: number | null;
  medianIntervalMinutes: number | null;
  avgIntervalMinutes: number | null;
  maxIntervalMinutes: number | null;
  /** Approximate missed packet count (always estimated because sequence numbers are not yet present) */
  estimatedMissedPackets: number;
  /** Approximate missed measurement share in % (0..100), null when too few packets */
  estimatedLossPct: number | null;
  loraQuality: LoraQualityGrade;
  loraQualityReasonUk: string;
  loraQualityReasonEn: string;
}

export interface DiagnosticAlert {
  id: string;
  code: DiagnosticAlertCode;
  severity: DiagnosticAlertSeverity;
  targetType: 'receiver' | 'station';
  targetId: string;
  targetLabel: string;
  titleUk: string;
  titleEn: string;
  /** Confirmed observation directly measured in telemetry */
  confirmedFactUk: string;
  confirmedFactEn: string;
  /** Clearly separated probable cause — never stated as confirmed hardware defect */
  probableCauseUk: string;
  probableCauseEn: string;
  recommendationUk: string;
  recommendationEn: string;
}

export interface StationChartPoint {
  timestamp: number;
  dateLabel: string;
  [seriesKey: string]: number | string | null;
}

export interface DeliveryDelayChartPoint {
  timestamp: number;
  dateLabel: string;
  medianDelaySec: number | null;
  maxDelaySec: number | null;
  sampleCount: number;
}

export interface ReceiverChartPoint {
  timestamp: number;
  dateLabel: string;
  receiverId: string;
  bootId: string | null;
  queueSize: number | null;
  queueCapacity: number | null;
  queueFillPct: number | null;
  flashUsedKb: number | null;
  flashTotalKb: number | null;
  flashFillPct: number | null;
  flashPending: number | null;
  freeHeapKb: number | null;
  minFreeHeapKb: number | null;
  wifiRssi: number | null;
  isRebootBoundary?: boolean;
}

export interface DiagnosticsDataset {
  enterpriseId: string;
  sheetId: string;
  period: DiagnosticsPeriod;
  fetchedAtMs: number;
  referenceNowMs: number;
  hasRadioColumns: boolean;
  hasDataProtectionColumns: boolean;
  hasReceiverStatusSheet: boolean;
  receiverStatusUnavailableReason?: 'missing_sheet' | 'empty' | 'fetch_error';
  sensorRows: SensorDiagnosticRow[];
  receiverRows: ReceiverStatusRow[];
  rowLimitReached: boolean;
  isDemoData: boolean;
}

