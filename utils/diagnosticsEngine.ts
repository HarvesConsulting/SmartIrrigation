import type { SensorCalibration } from '../types';
import { buildWifiNetworkSummary } from './wifiNetworkDiagnostics';
import type {
  AutonomousReserveEstimate,
  BootAwareCounterDeltas,
  DeliveryDelayChartPoint,
  DeliveryDelaySummary,
  DiagnosticAlert,
  DiagnosticsPeriod,
  HeartbeatStatus,
  LoraQualityGrade,
  ReceiverChartPoint,
  ReceiverDataProtectionSummary,
  ReceiverDiagnosticsSummary,
  ReceiverStatusRow,
  SensorDiagnosticRow,
  StationChartPoint,
  StationDiagnosticSummary,
  TimeQualityBreakdown,
  WifiQualityGrade,
} from '../types/diagnostics';
import {
  BATTERY_CORRECTION,
  BATTERY_DISCONNECT_TIMEOUT_MS,
  calculateBattery,
  evaluateStationBattery,
} from './batteryUtils';

// ============================================================================
// Constants & Thresholds
// ============================================================================

/** Heartbeat freshness thresholds (minutes) */
export const HEARTBEAT_FRESH_MAX_MINUTES = 10;
export const HEARTBEAT_DELAYED_MAX_MINUTES = 20;

/** RX v7.4 Data Protection diagnostic thresholds */
export const QUEUE_WARNING_PCT = 50;
export const QUEUE_CRITICAL_PCT = 85;
export const FLASH_WARNING_PCT = 70;
export const FLASH_CRITICAL_PCT = 90;
export const CLOCK_INVALID_WARNING_MIN = 5;
export const CLOCK_INVALID_CRITICAL_MIN = 20;
export const DELIVERY_DELAY_HIGH_SEC = 60;

/** Nominal sensor transmission cadence (5 minutes) with random jitter allowance */
export const NOMINAL_PACKET_INTERVAL_MIN = 5;
/** Intervals up to 7.5 min are treated as normal single-step jitter around 5 min */
export const JITTER_SAFE_MAX_INTERVAL_MIN = 7.5;
/** Station silence threshold for "not transmitting" alert (minutes) */
export const STATION_OFFLINE_THRESHOLD_MIN = 20;

export const PERIOD_DURATION_MS: Record<DiagnosticsPeriod, number> = {
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
};

// ============================================================================
// Heartbeat & Signal Quality Classifiers
// ============================================================================

export function classifyHeartbeatFreshness(
  lastHeartbeatTs: number | null,
  referenceNowMs: number
): { status: HeartbeatStatus; ageMinutes: number | null } {
  if (lastHeartbeatTs === null || !Number.isFinite(lastHeartbeatTs)) {
    return { status: 'no_data', ageMinutes: null };
  }

  const ageMinutes = Math.max(0, (referenceNowMs - lastHeartbeatTs) / 60000);
  if (ageMinutes <= HEARTBEAT_FRESH_MAX_MINUTES) {
    return { status: 'fresh', ageMinutes };
  }
  if (ageMinutes <= HEARTBEAT_DELAYED_MAX_MINUTES) {
    return { status: 'delayed', ageMinutes };
  }
  return { status: 'offline', ageMinutes };
}

export function classifyWifiQuality(wifiRssi: number | null): WifiQualityGrade {
  if (wifiRssi === null || !Number.isFinite(wifiRssi)) return 'unknown';
  if (wifiRssi >= -60) return 'excellent';
  if (wifiRssi >= -72) return 'good';
  if (wifiRssi >= -82) return 'fair';
  if (wifiRssi >= -90) return 'weak';
  return 'critical';
}

export function isLoraStatusHealthy(loraStatus: string | null): boolean | null {
  if (!loraStatus || !loraStatus.trim()) return null;
  const normalized = loraStatus.trim().toLowerCase();
  if (
    normalized === 'ok' ||
    normalized === 'ready' ||
    normalized === 'active' ||
    normalized === 'online' ||
    normalized === '1' ||
    normalized === 'true' ||
    normalized === 'running'
  ) {
    return true;
  }
  if (
    normalized.includes('err') ||
    normalized.includes('fail') ||
    normalized.includes('fault') ||
    normalized.includes('down') ||
    normalized.includes('init') ||
    normalized === '0' ||
    normalized === 'false' ||
    normalized === 'offline'
  ) {
    return false;
  }
  return null;
}

// ============================================================================
// Boot-ID-Aware Cumulative Counter Deltas
// ============================================================================

type NumericCounterKey =
  | 'rxPackets'
  | 'crcErrors'
  | 'invalidPackets'
  | 'duplicates'
  | 'uploadedPackets'
  | 'uploadErrors'
  | 'droppedPackets'
  | 'loraRecoveries'
  | 'loraInitFailures'
  | 'flashErrors'
  | 'flashCorrupt'
  | 'flashRecovered';

const COUNTER_KEYS: readonly NumericCounterKey[] = [
  'rxPackets',
  'crcErrors',
  'invalidPackets',
  'duplicates',
  'uploadedPackets',
  'uploadErrors',
  'droppedPackets',
  'loraRecoveries',
  'loraInitFailures',
  'flashErrors',
  'flashCorrupt',
  'flashRecovered',
];

/**
 * Computes increments of cumulative receiver counters strictly within each `boot_id`.
 * Properly handles counter resets after ESP32 reboots (new `boot_id` or uptime/counter drop)
 * without producing negative values or double-counting pre-period totals.
 */
export function computeBootAwareDeltas(rows: ReceiverStatusRow[]): BootAwareCounterDeltas {
  const result: BootAwareCounterDeltas = {
    rxPackets: 0,
    crcErrors: 0,
    invalidPackets: 0,
    duplicates: 0,
    uploadedPackets: 0,
    uploadErrors: 0,
    droppedPackets: 0,
    loraRecoveries: 0,
    loraInitFailures: 0,
    flashErrors: 0,
    flashCorrupt: 0,
    flashRecovered: 0,
    rebootCount: 0,
    distinctBootIds: [],
    rebootTimestamps: [],
  };

  if (!rows || rows.length === 0) return result;

  const sorted = [...rows].sort((a, b) => a.timestamp - b.timestamp);
  const seenBootIds = new Set<string>();

  for (let i = 0; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr.bootId && curr.bootId.trim()) {
      seenBootIds.add(curr.bootId.trim());
    }

    if (i === 0) {
      // Baseline sample for the period window: never count historical pre-period totals as new deltas
      continue;
    }

    const prev = sorted[i - 1];
    const sameBootById =
      Boolean(curr.bootId && prev.bootId) ? curr.bootId === prev.bootId : true;
    const uptimeDropped =
      curr.uptimeSec !== null &&
      prev.uptimeSec !== null &&
      curr.uptimeSec + 5 < prev.uptimeSec;
    const heartbeatSeqDropped =
      curr.heartbeatSeq !== null &&
      prev.heartbeatSeq !== null &&
      curr.heartbeatSeq < prev.heartbeatSeq;

    const rebooted = !sameBootById || uptimeDropped || heartbeatSeqDropped;

    if (rebooted) {
      result.rebootCount += 1;
      result.rebootTimestamps.push(curr.timestamp);
    }

    for (const key of COUNTER_KEYS) {
      const currVal = curr[key];
      const prevVal = prev[key];
      if (currVal === null || !Number.isFinite(currVal) || currVal < 0) continue;

      if (rebooted) {
        // After a reboot, the counter restarted from 0, so currVal is the new boot's increment
        result[key] += currVal;
      } else if (prevVal !== null && Number.isFinite(prevVal)) {
        if (currVal >= prevVal) {
          result[key] += currVal - prevVal;
        } else {
          // Counter wrapped/reset within same boot_id
          result[key] += currVal;
        }
      }
    }
  }

  result.distinctBootIds = Array.from(seenBootIds);
  return result;
}

// ============================================================================
// Autonomous Buffering Reserve Estimation (Queue & LittleFS)
// ============================================================================

/**
 * Estimates remaining autonomous buffering time before queue_capacity or LittleFS fills up.
 * Formula: reserveMinutes = (queue_capacity - queue_size) / packetsPerMinute.
 * Note: Represents data buffering capacity during an internet outage, NOT power/battery backup.
 */
export function computeAutonomousReserve(params: {
  latestRow: ReceiverStatusRow;
  periodRows: ReceiverStatusRow[];
  periodDeltas: BootAwareCounterDeltas;
  associatedSensorRows: SensorDiagnosticRow[];
  activeSensorCount: number;
}): AutonomousReserveEstimate {
  const { latestRow, periodRows, periodDeltas, associatedSensorRows, activeSensorCount } = params;

  const queueSize = latestRow.queueSize;
  const queueCapacity = latestRow.queueCapacity;
  const hasQueueCapacity =
    queueSize !== null &&
    queueCapacity !== null &&
    Number.isFinite(queueSize) &&
    Number.isFinite(queueCapacity) &&
    queueCapacity > 0;

  // 1. Determine packetsPerMinute: actual receiver stats -> actual sensor stats -> nominal 5-min fallback
  let packetsPerMinute: number | null = null;
  let rateSource: AutonomousReserveEstimate['rateSource'] = 'insufficient';
  let isEstimated = false;

  if (periodRows.length >= 2 && periodDeltas.rxPackets >= 3) {
    const sorted = [...periodRows].sort((a, b) => a.timestamp - b.timestamp);
    const spanMin = (sorted[sorted.length - 1].timestamp - sorted[0].timestamp) / 60000;
    if (spanMin >= 10) {
      packetsPerMinute = periodDeltas.rxPackets / spanMin;
      rateSource = 'actual_receiver';
      isEstimated = false;
    }
  }

  if (packetsPerMinute === null) {
    const validSensorTs = associatedSensorRows
      .filter((r) => r.timestamp !== null && r.timeQuality !== 'unknown')
      .map((r) => r.timestamp as number)
      .sort((a, b) => a - b);
    if (validSensorTs.length >= 4) {
      const spanMin = (validSensorTs[validSensorTs.length - 1] - validSensorTs[0]) / 60000;
      if (spanMin >= 10) {
        packetsPerMinute = (validSensorTs.length - 1) / spanMin;
        rateSource = 'actual_sensors';
        isEstimated = false;
      }
    }
  }

  if (packetsPerMinute === null && activeSensorCount > 0) {
    packetsPerMinute = activeSensorCount / NOMINAL_PACKET_INTERVAL_MIN;
    rateSource = 'nominal_5min';
    isEstimated = true;
  }

  if (!hasQueueCapacity || packetsPerMinute === null || packetsPerMinute <= 0) {
    return {
      reserveMinutes: null,
      queueReserveMinutes: null,
      flashReserveMinutes: null,
      limitingFactor: null,
      packetsPerMinute,
      rateSource: packetsPerMinute && packetsPerMinute > 0 ? rateSource : 'insufficient',
      isEstimated,
      estimatedBytesPerPacket: null,
    };
  }

  const remainingQueueSlots = Math.max(0, queueCapacity - queueSize);
  const queueReserveMinutes = Number((remainingQueueSlots / packetsPerMinute).toFixed(1));

  // 2. Estimate LittleFS reserve only when sufficient byte-usage evidence exists (never confuse packets with bytes)
  let estimatedBytesPerPacket: number | null = null;
  let flashReserveMinutes: number | null = null;

  if (
    latestRow.flashTotalBytes !== null &&
    latestRow.flashUsedBytes !== null &&
    latestRow.flashTotalBytes > 0 &&
    latestRow.flashReady !== false
  ) {
    // Prefer differential bytes/packet from consecutive samples where flash_pending changed meaningfully
    const sorted = [...periodRows].sort((a, b) => a.timestamp - b.timestamp);
    const ratios: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      const p0 = sorted[i - 1].flashPending;
      const p1 = sorted[i].flashPending;
      const u0 = sorted[i - 1].flashUsedBytes;
      const u1 = sorted[i].flashUsedBytes;
      if (p0 !== null && p1 !== null && u0 !== null && u1 !== null) {
        const dp = p1 - p0;
        const du = u1 - u0;
        if (Math.abs(dp) >= 3 && dp * du > 0) {
          const bpp = du / dp;
          if (bpp >= 32 && bpp <= 16384) {
            ratios.push(bpp);
          }
        }
      }
    }

    if (ratios.length > 0) {
      ratios.sort((a, b) => a - b);
      estimatedBytesPerPacket = Math.round(ratios[Math.floor(ratios.length / 2)]);
    } else if (
      latestRow.flashPending !== null &&
      latestRow.flashPending >= 10 &&
      latestRow.flashUsedBytes > 0
    ) {
      // Conservative upper-bound estimate when pending backlog is significant
      const bpp = latestRow.flashUsedBytes / latestRow.flashPending;
      if (bpp >= 32 && bpp <= 16384) {
        estimatedBytesPerPacket = Math.round(bpp);
      }
    }

    if (estimatedBytesPerPacket !== null && estimatedBytesPerPacket > 0) {
      const flashFreeBytes = Math.max(0, latestRow.flashTotalBytes - latestRow.flashUsedBytes);
      const remainingFlashPackets = Math.floor(flashFreeBytes / estimatedBytesPerPacket);
      flashReserveMinutes = Number((remainingFlashPackets / packetsPerMinute).toFixed(1));
    }
  }

  let reserveMinutes = queueReserveMinutes;
  let limitingFactor: 'queue' | 'flash' = 'queue';
  if (flashReserveMinutes !== null && flashReserveMinutes < queueReserveMinutes) {
    reserveMinutes = flashReserveMinutes;
    limitingFactor = 'flash';
  }

  return {
    reserveMinutes,
    queueReserveMinutes,
    flashReserveMinutes,
    limitingFactor,
    packetsPerMinute: Number(packetsPerMinute.toFixed(3)),
    rateSource,
    isEstimated,
    estimatedBytesPerPacket,
  };
}

// ============================================================================
// Delivery Delay & Time Quality Analytics (RX v7.4)
// ============================================================================

export function computeTimeQualityBreakdown(rows: SensorDiagnosticRow[]): TimeQualityBreakdown {
  let receiverClockCount = 0;
  let reconstructedCount = 0;
  let unknownCount = 0;
  let legacyUnspecifiedCount = 0;

  for (const row of rows) {
    if (row.timeQuality === 'receiver_clock') receiverClockCount += 1;
    else if (row.timeQuality === 'reconstructed') reconstructedCount += 1;
    else if (row.timeQuality === 'unknown') unknownCount += 1;
    else legacyUnspecifiedCount += 1;
  }

  return {
    hasColumn: receiverClockCount + reconstructedCount + unknownCount > 0,
    receiverClockCount,
    reconstructedCount,
    unknownCount,
    legacyUnspecifiedCount,
  };
}

/**
 * Computes delivery delay statistics: `deliveryDelay = uploaded_at - measurementTime`.
 * Strictly excludes records with `time_quality === 'unknown'` or missing/corrupt timestamps.
 */
export function computeDeliveryDelaySummary(rows: SensorDiagnosticRow[]): DeliveryDelaySummary {
  let excludedUnknownCount = 0;
  const samples: Array<{ uploadedAtTs: number; delaySec: number }> = [];

  for (const row of rows) {
    if (row.timeQuality === 'unknown') {
      excludedUnknownCount += 1;
      continue;
    }
    if (
      row.timestamp === null ||
      row.uploadedAtTs === null ||
      !Number.isFinite(row.timestamp) ||
      !Number.isFinite(row.uploadedAtTs)
    ) {
      continue;
    }
    const rawDelaySec = (row.uploadedAtTs - row.timestamp) / 1000;
    // Reject obvious negative clock skew beyond 5s; clamp minor -5..0s skew to 0s
    if (!Number.isFinite(rawDelaySec) || rawDelaySec < -5) continue;
    const delaySec = Math.max(0, rawDelaySec);
    samples.push({ uploadedAtTs: row.uploadedAtTs, delaySec });
  }

  if (samples.length === 0) {
    return {
      hasData: false,
      validSampleCount: 0,
      excludedUnknownCount,
      latestDelaySec: null,
      medianDelaySec: null,
      p95DelaySec: null,
      maxDelaySec: null,
      delayedOver60sCount: 0,
    };
  }

  samples.sort((a, b) => a.uploadedAtTs - b.uploadedAtTs);
  const latestDelaySec = Number(samples[samples.length - 1].delaySec.toFixed(1));

  const delaysAsc = samples.map((s) => s.delaySec).sort((a, b) => a - b);
  const mid = Math.floor(delaysAsc.length / 2);
  const medianDelaySec = Number(
    (delaysAsc.length % 2 === 0
      ? (delaysAsc[mid - 1] + delaysAsc[mid]) / 2
      : delaysAsc[mid]
    ).toFixed(1)
  );
  const p95Idx = Math.min(delaysAsc.length - 1, Math.ceil(delaysAsc.length * 0.95) - 1);
  const p95DelaySec = Number(delaysAsc[Math.max(0, p95Idx)].toFixed(1));
  const maxDelaySec = Number(delaysAsc[delaysAsc.length - 1].toFixed(1));
  const delayedOver60sCount = delaysAsc.filter((d) => d > DELIVERY_DELAY_HIGH_SEC).length;

  return {
    hasData: true,
    validSampleCount: samples.length,
    excludedUnknownCount,
    latestDelaySec,
    medianDelaySec,
    p95DelaySec,
    maxDelaySec,
    delayedOver60sCount,
  };
}

/**
 * Determines how long `clock_valid === false` has persisted up to the latest heartbeat.
 * Returns null if clock is valid or if `clock_valid` is absent (legacy firmware).
 */
export function computeClockInvalidDurationMinutes(
  sortedReceiverRows: ReceiverStatusRow[],
  referenceNowMs: number
): number | null {
  if (sortedReceiverRows.length === 0) return null;
  const latest = sortedReceiverRows[sortedReceiverRows.length - 1];
  if (latest.clockValid !== false) return null;

  // Walk backwards through consecutive `clockValid === false` rows
  let earliestFalseIdx = sortedReceiverRows.length - 1;
  for (let i = sortedReceiverRows.length - 2; i >= 0; i--) {
    if (sortedReceiverRows[i].clockValid === false) {
      earliestFalseIdx = i;
    } else {
      break;
    }
  }

  const firstFalseRow = sortedReceiverRows[earliestFalseIdx];
  const observedSpanMin = Math.max(
    0,
    (Math.max(latest.timestamp, referenceNowMs) - firstFalseRow.timestamp) / 60000
  );

  // If clock was invalid since boot and no prior valid sample exists in the same boot, include uptime
  const hadPriorValidRow = earliestFalseIdx > 0 && sortedReceiverRows[earliestFalseIdx - 1].clockValid === true;
  if (
    !hadPriorValidRow &&
    firstFalseRow.bootId === latest.bootId &&
    latest.uptimeSec !== null &&
    Number.isFinite(latest.uptimeSec)
  ) {
    return Number(Math.max(observedSpanMin, latest.uptimeSec / 60).toFixed(1));
  }

  return Number(observedSpanMin.toFixed(1));
}

// ============================================================================
// Receiver Diagnostics Summary Builder
// ============================================================================

export function buildReceiverDiagnosticsSummaries(params: {
  rows: ReceiverStatusRow[];
  sensorRows?: SensorDiagnosticRow[];
  activeSensorCount?: number;
  period: DiagnosticsPeriod;
  referenceNowMs: number;
  verifiedBoundReceiverIds?: readonly string[];
}): ReceiverDiagnosticsSummary[] {
  const {
    rows,
    sensorRows = [],
    activeSensorCount = 0,
    period,
    referenceNowMs,
    verifiedBoundReceiverIds,
  } = params;
  const boundSet = new Set(
    (verifiedBoundReceiverIds ?? []).map((id) => id.trim()).filter(Boolean)
  );
  const periodStartMs = referenceNowMs - PERIOD_DURATION_MS[period];

  const grouped = new Map<string, ReceiverStatusRow[]>();
  for (const row of rows) {
    const id = row.receiverId.trim();
    if (!id) continue;
    const list = grouped.get(id);
    if (list) list.push(row);
    else grouped.set(id, [row]);
  }

  const receiverCount = grouped.size;
  const periodSensorRows = sensorRows.filter((r) => {
    const refTs = r.timestamp ?? r.uploadedAtTs;
    return refTs !== null && refTs >= periodStartMs;
  });

  const summaries: ReceiverDiagnosticsSummary[] = [];

  for (const [receiverId, allRows] of grouped.entries()) {
    const sorted = [...allRows].sort((a, b) => a.timestamp - b.timestamp);
    const periodRows = sorted.filter((r) => r.timestamp >= periodStartMs);
    const latest = sorted[sorted.length - 1];

    const { status: heartbeatStatus, ageMinutes: heartbeatAgeMinutes } =
      classifyHeartbeatFreshness(latest.timestamp, referenceNowMs);

    const periodDeltas = computeBootAwareDeltas(periodRows.length > 0 ? periodRows : [latest]);

    const queueFillPct =
      latest.queueSize !== null &&
      latest.queueCapacity !== null &&
      latest.queueCapacity > 0
        ? Math.min(100, Math.max(0, (latest.queueSize / latest.queueCapacity) * 100))
        : null;

    let queueGrowing = false;
    const recentQueueSamples = sorted
      .slice(-4)
      .map((r) => r.queueSize)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    if (recentQueueSamples.length >= 3) {
      const first = recentQueueSamples[0];
      const last = recentQueueSamples[recentQueueSamples.length - 1];
      const nonDecreasing = recentQueueSamples.every(
        (v, idx) => idx === 0 || v >= recentQueueSamples[idx - 1]
      );
      queueGrowing = nonDecreasing && last > first && last >= 3;
    }

    // Associate sensor rows explicitly tagged with this receiver_id, or all farm rows if single receiver without explicit tag
    const taggedRows = periodSensorRows.filter((r) => r.receiverId === receiverId);
    const associatedSensorRows =
      taggedRows.length > 0
        ? taggedRows
        : receiverCount === 1
          ? periodSensorRows.filter((r) => !r.receiverId)
          : [];

    const flashFreeBytes =
      latest.flashTotalBytes !== null && latest.flashUsedBytes !== null
        ? Math.max(0, latest.flashTotalBytes - latest.flashUsedBytes)
        : null;

    const flashFillPct =
      latest.flashTotalBytes !== null &&
      latest.flashUsedBytes !== null &&
      latest.flashTotalBytes > 0
        ? Math.min(100, Math.max(0, (latest.flashUsedBytes / latest.flashTotalBytes) * 100))
        : null;

    const clockInvalidDurationMinutes = computeClockInvalidDurationMinutes(
      sorted,
      referenceNowMs
    );

    const reserve = computeAutonomousReserve({
      latestRow: latest,
      periodRows: periodRows.length > 0 ? periodRows : [latest],
      periodDeltas,
      associatedSensorRows,
      activeSensorCount,
    });

    const deliveryDelay = computeDeliveryDelaySummary(associatedSensorRows);
    const timeQuality = computeTimeQualityBreakdown(associatedSensorRows);

    const hasDataProtectionTelemetry =
      latest.flashReady !== null ||
      latest.flashPending !== null ||
      latest.flashTotalBytes !== null ||
      latest.flashUsedBytes !== null ||
      latest.flashErrors !== null ||
      latest.flashCorrupt !== null ||
      latest.flashRecovered !== null ||
      latest.clockValid !== null ||
      deliveryDelay.hasData ||
      timeQuality.hasColumn;

    const dataProtection: ReceiverDataProtectionSummary = {
      hasDataProtectionTelemetry,
      flashReady: latest.flashReady,
      flashPending: latest.flashPending,
      flashTotalBytes: latest.flashTotalBytes,
      flashUsedBytes: latest.flashUsedBytes,
      flashFreeBytes,
      flashFillPct,
      clockValid: latest.clockValid,
      clockInvalidDurationMinutes,
      reserve,
      currentBootFlashCounters: {
        flashErrors: latest.flashErrors,
        flashCorrupt: latest.flashCorrupt,
        flashRecovered: latest.flashRecovered,
      },
      periodFlashDeltas: {
        flashErrors: periodDeltas.flashErrors,
        flashCorrupt: periodDeltas.flashCorrupt,
        flashRecovered: periodDeltas.flashRecovered,
      },
      deliveryDelay,
      timeQuality,
    };

    summaries.push({
      receiverId,
      isVerifiedBinding: boundSet.has(receiverId),
      firmware: latest.firmware,
      bootId: latest.bootId,
      heartbeatSeq: latest.heartbeatSeq,
      lastHeartbeatTs: latest.timestamp,
      lastHeartbeatDateStr: latest.dateStr,
      heartbeatAgeMinutes,
      heartbeatStatus,
      uptimeSec: latest.uptimeSec,
      wifiRssi: latest.wifiRssi,
      wifiQuality: classifyWifiQuality(latest.wifiRssi),
      wifiNetwork: buildWifiNetworkSummary(periodRows, latest),
      loraStatus: latest.loraStatus,
      loraStatusOk: isLoraStatusHealthy(latest.loraStatus),
      queueSize: latest.queueSize,
      queueCapacity: latest.queueCapacity,
      queueFillPct,
      queueGrowing,
      freeHeapBytes: latest.freeHeapBytes,
      minFreeHeapBytes: latest.minFreeHeapBytes,
      resetReason: latest.resetReason,
      resetReasonText: latest.resetReasonText,
      lastHttpCode: latest.lastHttpCode,
      lastRxAgeSec: latest.lastRxAgeSec,
      lastValidAgeSec: latest.lastValidAgeSec,
      lastUploadAgeSec: latest.lastUploadAgeSec,
      currentBootCounters: {
        rxPackets: latest.rxPackets,
        crcErrors: latest.crcErrors,
        invalidPackets: latest.invalidPackets,
        duplicates: latest.duplicates,
        uploadedPackets: latest.uploadedPackets,
        uploadErrors: latest.uploadErrors,
        droppedPackets: latest.droppedPackets,
        loraRecoveries: latest.loraRecoveries,
        loraInitFailures: latest.loraInitFailures,
      },
      periodDeltas,
      dataProtection,
      sampleCount: periodRows.length,
    });
  }

  return summaries.sort((a, b) => a.receiverId.localeCompare(b.receiverId));
}

// ============================================================================
// Sensor Packet Interval & Approximate Loss Estimation (Jitter-Tolerant)
// ============================================================================

export interface StationPacketStats {
  intervalsMin: Array<{ timestamp: number; intervalMin: number }>;
  lastIntervalMinutes: number | null;
  medianIntervalMinutes: number | null;
  avgIntervalMinutes: number | null;
  maxIntervalMinutes: number | null;
  estimatedMissedPackets: number;
  estimatedLossPct: number | null;
}

export function analyzeStationPackets(
  timestampsAsc: number[],
  nominalIntervalMin = NOMINAL_PACKET_INTERVAL_MIN
): StationPacketStats {
  if (!timestampsAsc || timestampsAsc.length < 2) {
    return {
      intervalsMin: [],
      lastIntervalMinutes: null,
      medianIntervalMinutes: null,
      avgIntervalMinutes: null,
      maxIntervalMinutes: null,
      estimatedMissedPackets: 0,
      estimatedLossPct: null,
    };
  }

  const jitterSafeMax = Math.max(nominalIntervalMin * 1.5, JITTER_SAFE_MAX_INTERVAL_MIN);
  const intervalsMin: Array<{ timestamp: number; intervalMin: number }> = [];
  let estimatedMissedPackets = 0;

  for (let i = 1; i < timestampsAsc.length; i++) {
    const dtMin = (timestampsAsc[i] - timestampsAsc[i - 1]) / 60000;
    if (!Number.isFinite(dtMin) || dtMin < 0.25) continue;

    intervalsMin.push({
      timestamp: timestampsAsc[i],
      intervalMin: Number(dtMin.toFixed(2)),
    });

    if (dtMin > jitterSafeMax) {
      const missedInGap = Math.max(1, Math.round(dtMin / nominalIntervalMin) - 1);
      estimatedMissedPackets += missedInGap;
    }
  }

  if (intervalsMin.length === 0) {
    return {
      intervalsMin: [],
      lastIntervalMinutes: null,
      medianIntervalMinutes: null,
      avgIntervalMinutes: null,
      maxIntervalMinutes: null,
      estimatedMissedPackets: 0,
      estimatedLossPct: null,
    };
  }

  const values = intervalsMin.map((item) => item.intervalMin);
  const sortedVals = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sortedVals.length / 2);
  const medianIntervalMinutes =
    sortedVals.length % 2 === 0
      ? Number(((sortedVals[mid - 1] + sortedVals[mid]) / 2).toFixed(1))
      : Number(sortedVals[mid].toFixed(1));
  const avgIntervalMinutes = Number(
    (values.reduce((acc, v) => acc + v, 0) / values.length).toFixed(1)
  );
  const maxIntervalMinutes = Number(sortedVals[sortedVals.length - 1].toFixed(1));
  const lastIntervalMinutes = Number(values[values.length - 1].toFixed(1));

  const receivedCount = timestampsAsc.length;
  const approxExpected = receivedCount + estimatedMissedPackets;
  const estimatedLossPct =
    approxExpected > 0
      ? Number(Math.min(100, (estimatedMissedPackets / approxExpected) * 100).toFixed(1))
      : 0;

  return {
    intervalsMin,
    lastIntervalMinutes,
    medianIntervalMinutes,
    avgIntervalMinutes,
    maxIntervalMinutes,
    estimatedMissedPackets,
    estimatedLossPct,
  };
}

// ============================================================================
// Composite LoRa Link Quality Assessment
// ============================================================================

export function evaluateLoraQuality(params: {
  avgRssi: number | null;
  minRssi: number | null;
  avgSnr: number | null;
  minSnr: number | null;
  estimatedLossPct: number | null;
  isOffline: boolean;
}): {
  grade: LoraQualityGrade;
  reasonUk: string;
  reasonEn: string;
} {
  const { avgRssi, minRssi, avgSnr, minSnr, estimatedLossPct, isOffline } = params;
  const hasRssi = avgRssi !== null && Number.isFinite(avgRssi);
  const hasSnr = avgSnr !== null && Number.isFinite(avgSnr);

  if (!hasRssi && !hasSnr) {
    if (isOffline) {
      return {
        grade: 'no_radio_data',
        reasonUk: 'Немає RSSI/SNR (старий формат запису), станція наразі не передає пакети',
        reasonEn: 'No RSSI/SNR (legacy row format); station is currently silent',
      };
    }
    return {
      grade: 'no_radio_data',
      reasonUk: 'RSSI/SNR відсутні в записах цього періоду (сумісність зі старою прошивкою)',
      reasonEn: 'RSSI/SNR absent in this period (legacy firmware compatibility)',
    };
  }

  let rssiScore = 3;
  if (hasRssi) {
    if (avgRssi >= -90) rssiScore = 4;
    else if (avgRssi >= -102) rssiScore = 3;
    else if (avgRssi >= -112) rssiScore = 2;
    else if (avgRssi >= -120) rssiScore = 1;
    else rssiScore = 0;
  }

  let snrScore = 3;
  if (hasSnr) {
    if (avgSnr >= 6) snrScore = 4;
    else if (avgSnr >= 1) snrScore = 3;
    else if (avgSnr >= -5) snrScore = 2;
    else if (avgSnr >= -10) snrScore = 1;
    else snrScore = 0;
  }

  let stabilityScore = 4;
  if (estimatedLossPct !== null && Number.isFinite(estimatedLossPct)) {
    if (estimatedLossPct <= 5) stabilityScore = 4;
    else if (estimatedLossPct <= 15) stabilityScore = 3;
    else if (estimatedLossPct <= 30) stabilityScore = 2;
    else if (estimatedLossPct <= 50) stabilityScore = 1;
    else stabilityScore = 0;
  }

  const rfMin = Math.min(hasRssi ? rssiScore : 4, hasSnr ? snrScore : 4);
  let effectiveScore = Math.min(
    Math.round(rssiScore * 0.35 + snrScore * 0.35 + stabilityScore * 0.3),
    rfMin + 1
  );

  if ((minRssi !== null && minRssi < -122) || (minSnr !== null && minSnr < -12)) {
    effectiveScore = Math.min(effectiveScore, 1);
  }
  if (isOffline) {
    effectiveScore = Math.min(effectiveScore, 1);
  }

  const driversUk: string[] = [];
  const driversEn: string[] = [];
  if (hasRssi && rssiScore <= 1) {
    driversUk.push(`слабкий RSSI (${avgRssi.toFixed(0)} dBm)`);
    driversEn.push(`weak RSSI (${avgRssi.toFixed(0)} dBm)`);
  }
  if (hasSnr && snrScore <= 1) {
    driversUk.push(`низький SNR (${avgSnr.toFixed(1)} dB)`);
    driversEn.push(`low SNR (${avgSnr.toFixed(1)} dB)`);
  }
  if (estimatedLossPct !== null && estimatedLossPct > 15) {
    driversUk.push(`орієнтовні пропуски ~${estimatedLossPct.toFixed(0)}%`);
    driversEn.push(`approx. gaps ~${estimatedLossPct.toFixed(0)}%`);
  }
  if (isOffline) {
    driversUk.push('зараз немає нових пакетів');
    driversEn.push('no recent packets');
  }

  const gradeMap: Record<number, LoraQualityGrade> = {
    4: 'excellent',
    3: 'good',
    2: 'fair',
    1: 'weak',
    0: 'critical',
  };
  const grade = gradeMap[Math.max(0, Math.min(4, effectiveScore))];

  if (driversUk.length > 0) {
    return {
      grade,
      reasonUk: `Чинники: ${driversUk.join(', ')}`,
      reasonEn: `Factors: ${driversEn.join(', ')}`,
    };
  }

  if (grade === 'excellent') {
    return {
      grade,
      reasonUk: 'Стабільний рівень сигналу, високий SNR та регулярне надходження пакетів',
      reasonEn: 'Strong signal margin, clean SNR, and steady packet arrival',
    };
  }
  if (grade === 'good') {
    return {
      grade,
      reasonUk: 'Надійний радіоканал із достатнім запасом по RSSI та SNR',
      reasonEn: 'Reliable radio channel with healthy RSSI and SNR margin',
    };
  }
  return {
    grade,
    reasonUk: 'Помірний запас сигналу; варто спостерігати за стабільністю при зміні погоди',
    reasonEn: 'Moderate link margin; monitor stability during weather changes',
  };
}

// ============================================================================
// Station Diagnostics Summary Builder
// ============================================================================

export function buildStationDiagnosticsSummaries(params: {
  rows: SensorDiagnosticRow[];
  sensorColumns: string[];
  sensorLabels: Record<string, string>;
  sensorCalibrations: Record<string, SensorCalibration>;
  period: DiagnosticsPeriod;
  referenceNowMs: number;
}): StationDiagnosticSummary[] {
  const {
    rows,
    sensorColumns,
    sensorLabels,
    sensorCalibrations,
    period,
    referenceNowMs,
  } = params;

  const periodStartMs = referenceNowMs - PERIOD_DURATION_MS[period];

  const groupedAll = new Map<string, SensorDiagnosticRow[]>();
  for (const row of rows) {
    const key = row.sensorKey;
    const list = groupedAll.get(key);
    if (list) list.push(row);
    else groupedAll.set(key, [row]);
  }

  const orderedKeys: string[] = [];
  const seenKeys = new Set<string>();
  for (const key of sensorColumns) {
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      orderedKeys.push(key);
    }
  }
  for (const key of groupedAll.keys()) {
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      orderedKeys.push(key);
    }
  }

  return orderedKeys.map((sensorKey) => {
    const rawStationRows = groupedAll.get(sensorKey) ?? [];

    // Separate valid-time rows from `unknown` time_quality rows (never treat unknown time as valid latest state)
    const unknownTimePacketCount = rawStationRows.filter((r) => {
      if (r.timeQuality !== 'unknown') return false;
      const refTs = r.uploadedAtTs ?? r.timestamp;
      return refTs === null || refTs >= periodStartMs;
    }).length;

    const validTimeRows = rawStationRows
      .filter((r) => r.timestamp !== null && r.timeQuality !== 'unknown')
      .sort((a, b) => (a.timestamp as number) - (b.timestamp as number));

    const periodRows = validTimeRows.filter((r) => (r.timestamp as number) >= periodStartMs);
    const latest = validTimeRows.length > 0 ? validTimeRows[validTimeRows.length - 1] : null;
    const fallbackRow = rawStationRows.length > 0 ? rawStationRows[rawStationRows.length - 1] : null;
    const sensorId =
      latest?.sensorId ||
      fallbackRow?.sensorId ||
      sensorKey.replace(/^Датчик вологості №/i, '').trim() ||
      sensorKey;

    const lastMeasurementTs = latest ? (latest.timestamp as number) : null;
    const lastMeasurementAgeMinutes =
      lastMeasurementTs !== null
        ? Math.max(0, (referenceNowMs - lastMeasurementTs) / 60000)
        : null;
    const isOffline =
      lastMeasurementTs === null ||
      referenceNowMs - lastMeasurementTs > STATION_OFFLINE_THRESHOLD_MIN * 60000;
    const isBatteryDisconnected =
      lastMeasurementTs === null ||
      referenceNowMs - lastMeasurementTs > BATTERY_DISCONNECT_TIMEOUT_MS;

    const calibration = sensorCalibrations[sensorKey];
    const correction = calibration?.batteryCorrection ?? BATTERY_CORRECTION;

    let latestVoltage: number | null = null;
    let latestLegacyBattery: number | null = null;
    for (let i = validTimeRows.length - 1; i >= 0; i--) {
      if (latestVoltage === null && validTimeRows[i].voltage !== null) {
        latestVoltage = validTimeRows[i].voltage;
      }
      if (latestLegacyBattery === null && validTimeRows[i].legacyBattery !== null) {
        latestLegacyBattery = validTimeRows[i].legacyBattery;
      }
      if (latestVoltage !== null && latestLegacyBattery !== null) break;
    }

    const battery = evaluateStationBattery({
      voltage: latestVoltage,
      legacyBattery: latestLegacyBattery,
      correction,
      isDisconnected: isBatteryDisconnected,
    });

    const rssiValues = periodRows
      .map((r) => r.rssi)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const snrValues = periodRows
      .map((r) => r.snr)
      .filter((v): v is number => v !== null && Number.isFinite(v));

    const currentRssi =
      latest?.rssi !== null && latest?.rssi !== undefined
        ? latest.rssi
        : rssiValues.length > 0
          ? rssiValues[rssiValues.length - 1]
          : null;
    const currentSnr =
      latest?.snr !== null && latest?.snr !== undefined
        ? latest.snr
        : snrValues.length > 0
          ? snrValues[snrValues.length - 1]
          : null;

    const avgRssi =
      rssiValues.length > 0
        ? Number((rssiValues.reduce((a, b) => a + b, 0) / rssiValues.length).toFixed(1))
        : null;
    const minRssi = rssiValues.length > 0 ? Math.min(...rssiValues) : null;

    const avgSnr =
      snrValues.length > 0
        ? Number((snrValues.reduce((a, b) => a + b, 0) / snrValues.length).toFixed(1))
        : null;
    const minSnr = snrValues.length > 0 ? Math.min(...snrValues) : null;

    const packetStats = analyzeStationPackets(periodRows.map((r) => r.timestamp as number));
    const loraEval = evaluateLoraQuality({
      avgRssi,
      minRssi,
      avgSnr,
      minSnr,
      estimatedLossPct: packetStats.estimatedLossPct,
      isOffline,
    });

    const customLabel = sensorLabels[sensorKey]?.trim();
    const label = customLabel ? `${customLabel} (№${sensorId})` : sensorKey;

    return {
      sensorId,
      sensorKey,
      label,
      lastMeasurementTs,
      lastMeasurementDateStr: latest?.dateStr ?? null,
      lastMeasurementAgeMinutes,
      isOffline,
      hasRadioMetrics: rssiValues.length > 0 || snrValues.length > 0,
      currentRssi,
      avgRssi,
      minRssi,
      currentSnr,
      avgSnr,
      minSnr,
      battery,
      packetCountInPeriod: periodRows.length,
      unknownTimePacketCount,
      lastIntervalMinutes: packetStats.lastIntervalMinutes,
      medianIntervalMinutes: packetStats.medianIntervalMinutes,
      avgIntervalMinutes: packetStats.avgIntervalMinutes,
      maxIntervalMinutes: packetStats.maxIntervalMinutes,
      estimatedMissedPackets: packetStats.estimatedMissedPackets,
      estimatedLossPct: packetStats.estimatedLossPct,
      loraQuality: loraEval.grade,
      loraQualityReasonUk: loraEval.reasonUk,
      loraQualityReasonEn: loraEval.reasonEn,
    };
  });
}

// ============================================================================
// Automatic Diagnostic Alerts (Confirmed Fact vs Probable Cause)
// ============================================================================

export function generateDiagnosticAlerts(params: {
  receivers: ReceiverDiagnosticsSummary[];
  stations: StationDiagnosticSummary[];
  period: DiagnosticsPeriod;
  includeReceivers: boolean;
  hasReceiverStatusSheet: boolean;
}): DiagnosticAlert[] {
  const { receivers, stations, period, includeReceivers, hasReceiverStatusSheet } = params;
  const alerts: DiagnosticAlert[] = [];

  if (includeReceivers && hasReceiverStatusSheet) {
    for (const rx of receivers) {
      const dp = rx.dataProtection;

      // 1. Heartbeat absent (>20m) or delayed (10..20m)
      if (rx.heartbeatStatus === 'offline') {
        const mins = rx.heartbeatAgeMinutes !== null ? Math.round(rx.heartbeatAgeMinutes) : null;
        alerts.push({
          id: `rx_offline_${rx.receiverId}`,
          code: 'receiver_no_heartbeat',
          severity: 'critical',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          titleUk: `Приймач ${rx.receiverId} не передає діагностичні звіти`,
          titleEn: `Receiver ${rx.receiverId} is not sending diagnostic reports`,
          confirmedFactUk:
            mins !== null
              ? `Останній Heartbeat зафіксовано ${formatMinutesAgoUk(mins)} (поріг відсутності зв’язку > ${HEARTBEAT_DELAYED_MAX_MINUTES} хв).`
              : 'Записи Heartbeat за поточний час відсутні.',
          confirmedFactEn:
            mins !== null
              ? `Last Heartbeat was received ${mins} min ago (offline threshold > ${HEARTBEAT_DELAYED_MAX_MINUTES} min).`
              : 'No recent Heartbeat records found.',
          probableCauseUk:
            'Зникнення Wi-Fi або інтернету на об’єкті, відсутність живлення, тимчасова помилка запису в Google Sheets або приймач вимкнений. Це не є підтвердженою апаратною поломкою.',
          probableCauseEn:
            'Site Wi-Fi or internet outage, power loss, temporary Google Sheets write issue, or receiver powered off. This is not a confirmed hardware failure.',
          recommendationUk:
            'Перевірте живлення приймача, доступність Wi-Fi роутера та наявність свіжих вимірювань від датчиків.',
          recommendationEn:
            'Verify receiver power, Wi-Fi router connectivity, and whether sensor rows are still arriving.',
        });
      } else if (rx.heartbeatStatus === 'delayed') {
        const mins = rx.heartbeatAgeMinutes !== null ? Math.round(rx.heartbeatAgeMinutes) : 15;
        alerts.push({
          id: `rx_delayed_${rx.receiverId}`,
          code: 'receiver_delayed_heartbeat',
          severity: 'warning',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          titleUk: `Затримка діагностичного звіту приймача ${rx.receiverId}`,
          titleEn: `Delayed diagnostic Heartbeat from receiver ${rx.receiverId}`,
          confirmedFactUk: `Останній Heartbeat надійшов ${mins} хв тому (діапазон затримки 10–20 хв).`,
          confirmedFactEn: `Last Heartbeat arrived ${mins} min ago (10–20 min delay window).`,
          probableCauseUk:
            'Нестабільний Wi-Fi сигнал, короткочасна затримка відповіді Google Apps Script / мережі або перезавантаження приймача.',
          probableCauseEn:
            'Unstable Wi-Fi link, temporary Google Apps Script / network delay, or receiver restart.',
          recommendationUk:
            'Спостерігайте протягом наступного інтервалу передачі та перевірте рівень Wi-Fi.',
          recommendationEn: 'Monitor the next heartbeat cycle and check Wi-Fi signal strength.',
        });
      }

      // 2. LittleFS initialization failure (RX v7.4 — ONLY when flashReady === false, never when null!)
      if (dp.flashReady === false) {
        alerts.push({
          id: `rx_flash_not_ready_${rx.receiverId}`,
          code: 'receiver_flash_not_ready',
          severity: 'critical',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          titleUk: `Помилка ініціалізації енергонезалежної пам’яті LittleFS (${rx.receiverId})`,
          titleEn: `LittleFS non-volatile storage initialization failure (${rx.receiverId})`,
          confirmedFactUk:
            'Параметр flash_ready має значення false — енергонезалежне сховище LittleFS не готове до збереження пакетів.',
          confirmedFactEn:
            'flash_ready reports false — LittleFS persistent storage is not initialized for packet buffering.',
          probableCauseUk:
            'Пошкодження файлової системи після аварійного знеструмлення, зношення флешпам’яті ESP32 або збій монтування розділу LittleFS.',
          probableCauseEn:
            'Filesystem corruption after sudden power loss, ESP32 flash wear, or LittleFS partition mount failure.',
          recommendationUk:
            'Перевірте стабільність живлення приймача; за повторення виконайте сервісне переформатування розділу LittleFS або перепрошивку.',
          recommendationEn:
            'Check receiver power stability; if persistent, reformat the LittleFS partition or reflash the device.',
        });
      }

      // 3. New corrupt records in LittleFS (strictly boot-aware delta > 0 so old errors never stick!)
      if (dp.periodFlashDeltas.flashCorrupt > 0) {
        alerts.push({
          id: `rx_flash_corrupt_${rx.receiverId}`,
          code: 'receiver_flash_corrupt_new',
          severity: 'critical',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          titleUk: `Зафіксовано нові пошкоджені записи у LittleFS (${rx.receiverId})`,
          titleEn: `New corrupt records detected in LittleFS (${rx.receiverId})`,
          confirmedFactUk: `За період ${periodLabelUk(period)} лічильник flash_corrupt зріс на +${dp.periodFlashDeltas.flashCorrupt} у межах аналізу boot_id.`,
          confirmedFactEn: `The flash_corrupt counter increased by +${dp.periodFlashDeltas.flashCorrupt} over ${period} (boot-aware delta).`,
          probableCauseUk:
            'Раптове вимкнення живлення під час запису у флешпам’ять, нестабільна напруга живлення (brownout) або дефектні сектори флешпам’яті.',
          probableCauseEn:
            'Sudden power loss during flash write, power supply brownout, or degraded flash sectors.',
          recommendationUk:
            'Перевірте блок живлення приймача (5В) та проконтролюйте, чи не зростає лічильник flash_corrupt надалі.',
          recommendationEn:
            'Inspect the 5V power supply and monitor whether flash_corrupt continues incrementing.',
        });
      }

      // 4. New LittleFS read/write errors (strictly boot-aware delta > 0)
      if (dp.periodFlashDeltas.flashErrors > 0) {
        alerts.push({
          id: `rx_flash_err_${rx.receiverId}`,
          code: 'receiver_flash_errors_new',
          severity: 'warning',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          titleUk: `Нові помилки пам’яті LittleFS (${rx.receiverId})`,
          titleEn: `New LittleFS storage errors (${rx.receiverId})`,
          confirmedFactUk: `За період ${periodLabelUk(period)} зафіксовано приріст flash_errors на +${dp.periodFlashDeltas.flashErrors}.`,
          confirmedFactEn: `flash_errors increased by +${dp.periodFlashDeltas.flashErrors} over ${period}.`,
          probableCauseUk:
            'Короткочасний збій запису у LittleFS, нестача вільного місця або просідання напруги живлення.',
          probableCauseEn:
            'Transient LittleFS I/O failure, low free storage space, or power rail dip.',
          recommendationUk:
            'Перевірте заповнення флешпам’яті та якість живлення ESP32.',
          recommendationEn: 'Check LittleFS storage utilization and ESP32 power supply quality.',
        });
      }

      // 5. LittleFS Flash Usage Thresholds (Warning >= 70%, Critical >= 90%)
      if (dp.flashFillPct !== null && dp.flashFillPct >= FLASH_WARNING_PCT) {
        const isCritical = dp.flashFillPct >= FLASH_CRITICAL_PCT;
        alerts.push({
          id: `rx_flash_usage_${rx.receiverId}`,
          code: 'receiver_flash_usage_high',
          severity: isCritical ? 'critical' : 'warning',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          titleUk: isCritical
            ? `Критичне заповнення флешпам’яті LittleFS (${rx.receiverId})`
            : `Високе заповнення флешпам’яті LittleFS (${rx.receiverId})`,
          titleEn: isCritical
            ? `Critical LittleFS flash utilization (${rx.receiverId})`
            : `High LittleFS flash utilization (${rx.receiverId})`,
          confirmedFactUk: `Використано ${formatHeapKb(dp.flashUsedBytes, false)} із ${formatHeapKb(dp.flashTotalBytes, false)} (${Math.round(dp.flashFillPct)}% · поріг ${isCritical ? `≥ ${FLASH_CRITICAL_PCT}%` : `≥ ${FLASH_WARNING_PCT}%`}).`,
          confirmedFactEn: `Using ${formatHeapKb(dp.flashUsedBytes, true)} of ${formatHeapKb(dp.flashTotalBytes, true)} (${Math.round(dp.flashFillPct)}% · threshold ${isCritical ? `≥ ${FLASH_CRITICAL_PCT}%` : `≥ ${FLASH_WARNING_PCT}%`}).`,
          probableCauseUk:
            'Накопичення невідправлених пакетів через тривалу відсутність інтернету або помилки запису в Google Sheets.',
          probableCauseEn:
            'Accumulation of buffered packets during prolonged internet outage or Google Sheets upload failures.',
          recommendationUk:
            'Відновіть інтернет-канал приймача та перевірте вивантаження черги, щоб уникнути переповнення сховища.',
          recommendationEn:
            'Restore receiver internet connectivity and confirm queue drain before storage fills completely.',
        });
      }

      // 6. Clock Synchronization Missing (> 5m Warning, > 20m Critical; ONLY when clockValid === false)
      if (
        dp.clockValid === false &&
        dp.clockInvalidDurationMinutes !== null &&
        dp.clockInvalidDurationMinutes > CLOCK_INVALID_WARNING_MIN
      ) {
        const mins = Math.round(dp.clockInvalidDurationMinutes);
        const isCritical = dp.clockInvalidDurationMinutes > CLOCK_INVALID_CRITICAL_MIN;
        alerts.push({
          id: `rx_clock_${rx.receiverId}`,
          code: 'receiver_clock_invalid',
          severity: isCritical ? 'critical' : 'warning',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          titleUk: isCritical
            ? `Тривала відсутність синхронізації годинника (${rx.receiverId})`
            : `Відсутня синхронізація годинника приймача (${rx.receiverId})`,
          titleEn: isCritical
            ? `Prolonged receiver clock sync loss (${rx.receiverId})`
            : `Receiver clock not synchronized (${rx.receiverId})`,
          confirmedFactUk: `Параметр clock_valid = false вже ${formatMinutesAgoUk(mins).replace(' тому', '')} (поріг ${isCritical ? `> ${CLOCK_INVALID_CRITICAL_MIN} хв` : `> ${CLOCK_INVALID_WARNING_MIN} хв`}).`,
          confirmedFactEn: `clock_valid has remained false for ${mins} min (threshold ${isCritical ? `> ${CLOCK_INVALID_CRITICAL_MIN} min` : `> ${CLOCK_INVALID_WARNING_MIN} min`}).`,
          probableCauseUk:
            'Недосяжність NTP-сервера через блокування UDP/123, відсутність інтернету після перезапуску або неможливість отримати точний час.',
          probableCauseEn:
            'Unreachable NTP server (UDP/123 blocked), no internet after boot, or failed time synchronization.',
          recommendationUk:
            'Перевірте доступність інтернету та NTP на роутері; записи з time_quality = unknown автоматично виключаються з розрахунку поливу.',
          recommendationEn:
            'Verify internet and NTP access on the router; records marked time_quality = unknown are automatically excluded from irrigation calculations.',
        });
      }

      // 7. Buffer overflow data loss (strictly boot-aware delta > 0!)
      if (rx.periodDeltas.droppedPackets > 0) {
        alerts.push({
          id: `rx_dropped_${rx.receiverId}`,
          code: 'receiver_buffer_overflow_loss',
          severity: 'critical',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          titleUk: `Зафіксовано втрату даних через переповнення буфера (${rx.receiverId})`,
          titleEn: `Data loss recorded due to buffer overflow (${rx.receiverId})`,
          confirmedFactUk: `За період ${periodLabelUk(period)} лічильник dropped_packets зріс на +${rx.periodDeltas.droppedPackets} (підтверджена втрата в черзі приймача).`,
          confirmedFactEn: `The dropped_packets counter increased by +${rx.periodDeltas.droppedPackets} over ${period} (confirmed queue overflow loss).`,
          probableCauseUk:
            'Тривала відсутність інтернету або повторювані помилки запису в Google Sheets, через що локальний буфер заповнився швидше, ніж встигав вивантажувати дані.',
          probableCauseEn:
            'Extended internet outage or repeated Google Sheets upload failures filled the local buffer faster than it could drain.',
          recommendationUk:
            'Перевірте стабільність Wi-Fi, HTTP-коди помилок запису та обсяг черги queue_capacity.',
          recommendationEn:
            'Check Wi-Fi stability, HTTP upload status codes, and queue capacity settings.',
        });
      }

      // 8. Queue Fill Thresholds (Warning >= 50%, Critical >= 85%, or actively growing backlog)
      const queuePct = rx.queueFillPct ?? 0;
      if (
        (rx.queueFillPct !== null && rx.queueFillPct >= QUEUE_WARNING_PCT) ||
        (rx.queueSize !== null && rx.queueSize >= 5 && rx.queueGrowing)
      ) {
        const isCritical = rx.queueFillPct !== null && rx.queueFillPct >= QUEUE_CRITICAL_PCT;
        alerts.push({
          id: `rx_queue_${rx.receiverId}`,
          code: 'receiver_queue_accumulating',
          severity: isCritical ? 'critical' : 'warning',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          titleUk: isCritical
            ? `Критичне заповнення черги пакетів (${rx.receiverId})`
            : `Накопичуються невідправлені пакети (${rx.receiverId})`,
          titleEn: isCritical
            ? `Critical packet queue utilization (${rx.receiverId})`
            : `Unsent packets accumulating (${rx.receiverId})`,
          confirmedFactUk: `У черзі приймача наразі ${rx.queueSize}${rx.queueCapacity ? ` із ${rx.queueCapacity} пакетів (${Math.round(queuePct)}%)` : ' пакетів'}${rx.queueGrowing ? ', черга зростає' : ''}.`,
          confirmedFactEn: `Receiver queue currently holds ${rx.queueSize}${rx.queueCapacity ? ` of ${rx.queueCapacity} packets (${Math.round(queuePct)}%)` : ' packets'}${rx.queueGrowing ? ' and is growing' : ''}.`,
          probableCauseUk:
            'Тимчасова втрата інтернету, слабкий Wi-Fi або затримки/помилки відповіді серверної частини Google Sheets.',
          probableCauseEn:
            'Temporary internet drop, weak Wi-Fi signal, or Google Sheets endpoint errors/delays.',
          recommendationUk:
            'Перевірте інтернет-канал та стан останнього HTTP-запиту, щоб запобігти переповненню черги.',
          recommendationEn:
            'Check internet connectivity and the latest HTTP response code before the queue overflows.',
        });
      }

      // 9. Google Sheets upload errors (boot-aware delta > 0 or active bad HTTP code)
      const uploadErrDelta = rx.periodDeltas.uploadErrors;
      const badHttp =
        rx.lastHttpCode !== null &&
        rx.lastHttpCode !== 0 &&
        (rx.lastHttpCode < 200 || rx.lastHttpCode >= 400);
      if (uploadErrDelta > 0 || badHttp) {
        alerts.push({
          id: `rx_upload_err_${rx.receiverId}`,
          code: 'receiver_upload_errors',
          severity: uploadErrDelta >= 5 || badHttp ? 'warning' : 'info',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          titleUk: `Виникли помилки запису в Google Sheets (${rx.receiverId})`,
          titleEn: `Google Sheets upload errors detected (${rx.receiverId})`,
          confirmedFactUk: `За період ${periodLabelUk(period)} зафіксовано приріст upload_errors на +${uploadErrDelta}${rx.lastHttpCode !== null ? `, останній HTTP-код: ${rx.lastHttpCode}` : ''}.`,
          confirmedFactEn: `upload_errors increased by +${uploadErrDelta} over ${period}${rx.lastHttpCode !== null ? `, latest HTTP code: ${rx.lastHttpCode}` : ''}.`,
          probableCauseUk:
            'Перевантаження або таймаут Google Apps Script, обмеження квот, обрив TLS/Wi-Fi під час відправлення або зміна URL скрипта.',
          probableCauseEn:
            'Google Apps Script timeout/quota throttling, Wi-Fi/TLS drop during transmission, or endpoint URL change.',
          recommendationUk:
            'Перевірте лог Apps Script, якість Wi-Fi приймача та чи зменшується черга після повторних спроб.',
          recommendationEn:
            'Inspect Apps Script execution logs, Wi-Fi signal quality, and whether the queue drains on retries.',
        });
      }

      // 10. Frequent receiver reboots
      const rebootThreshold = period === '24h' ? 2 : period === '7d' ? 4 : 8;
      if (rx.periodDeltas.rebootCount >= rebootThreshold) {
        alerts.push({
          id: `rx_reboots_${rx.receiverId}`,
          code: 'receiver_frequent_reboots',
          severity: rx.periodDeltas.rebootCount >= rebootThreshold * 2 ? 'critical' : 'warning',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          titleUk: `Приймач ${rx.receiverId} регулярно перезапускається`,
          titleEn: `Receiver ${rx.receiverId} is rebooting frequently`,
          confirmedFactUk: `За період ${periodLabelUk(period)} зафіксовано ${rx.periodDeltas.rebootCount} перезапусків (зміна boot_id або скидання uptime). Остання причина: ${rx.resetReasonText || rx.resetReason || 'не вказана'}.`,
          confirmedFactEn: `${rx.periodDeltas.rebootCount} reboots detected over ${period} (boot_id change or uptime reset). Latest reset reason: ${rx.resetReasonText || rx.resetReason || 'not reported'}.`,
          probableCauseUk:
            'Просідання напруги блока живлення (brownout), переповнення пам’яті heap, спрацювання watchdog або нестабільність живлення на об’єкті.',
          probableCauseEn:
            'Power supply brownout, ESP32 heap exhaustion, watchdog timeout, or unstable site power.',
          recommendationUk:
            'Перевірте блок живлення (5В/стабільність), кабель USB та динаміку вільної пам’яті ESP32 на графіку нижче.',
          recommendationEn:
            'Inspect the 5V power adapter, USB cable, and ESP32 free heap trend on the chart below.',
        });
      }
    }
  }

  // Station alerts
  for (const st of stations) {
    if (st.isOffline) {
      const mins =
        st.lastMeasurementAgeMinutes !== null ? Math.round(st.lastMeasurementAgeMinutes) : null;
      alerts.push({
        id: `st_offline_${st.sensorKey}`,
        code: 'station_no_measurements',
        severity: 'critical',
        targetType: 'station',
        targetId: st.sensorKey,
        targetLabel: st.label,
        titleUk: `Станція «${st.label}» не передає вимірювання`,
        titleEn: `Station "${st.label}" is not transmitting measurements`,
        confirmedFactUk:
          mins !== null
            ? `Останній валідний пакет у таблиці зафіксовано ${formatMinutesAgoUk(mins)} (номінальний інтервал ~5 хв).`
            : 'У вибраному періоді не зафіксовано жодного валідного вимірювання від цієї станції.',
        confirmedFactEn:
          mins !== null
            ? `Last valid telemetry row arrived ${mins} min ago (nominal interval ~5 min).`
            : 'No valid measurements recorded for this station in the selected period.',
        probableCauseUk:
          'Розряджений акумулятор станції, погіршення радіозв’язку LoRa, збій живлення або тимчасова недоступність приймача.',
        probableCauseEn:
          'Depleted station battery, LoRa radio obstruction/degradation, transmitter power issue, or temporary receiver outage.',
        recommendationUk:
          'Перевірте останню напругу акумулятора станції, стан приймача та фізичний стан антени.',
        recommendationEn:
          'Check the station’s last battery voltage, receiver status, and physical antenna condition.',
      });
    }

    if (st.loraQuality === 'weak' || st.loraQuality === 'critical') {
      const details: string[] = [];
      const detailsEn: string[] = [];
      if (st.avgRssi !== null) {
        details.push(`середній RSSI ${st.avgRssi} dBm`);
        detailsEn.push(`avg RSSI ${st.avgRssi} dBm`);
      }
      if (st.avgSnr !== null) {
        details.push(`середній SNR ${st.avgSnr} dB`);
        detailsEn.push(`avg SNR ${st.avgSnr} dB`);
      }
      if (st.estimatedLossPct !== null && st.estimatedLossPct > 15) {
        details.push(`орієнтовна частка пропусків ~${st.estimatedLossPct}%`);
        detailsEn.push(`approx. gap share ~${st.estimatedLossPct}%`);
      }

      alerts.push({
        id: `st_radio_${st.sensorKey}`,
        code: 'station_radio_degraded',
        severity: st.loraQuality === 'critical' ? 'critical' : 'warning',
        targetType: 'station',
        targetId: st.sensorKey,
        targetLabel: st.label,
        titleUk: `Погіршення радіозв’язку станції «${st.label}»`,
        titleEn: `Radio link degradation on station "${st.label}"`,
        confirmedFactUk: `За період ${periodLabelUk(period)} зафіксовано: ${details.join(', ')}.`,
        confirmedFactEn: `Observed over ${period}: ${detailsEn.join(', ')}.`,
        probableCauseUk:
          'Збільшення вегетативної маси культури, перешкоди на лінії прямої видимості, низька висота або зміщення антени, вологість/погодні умови чи слабкий заряд батареї передавача.',
        probableCauseEn:
          'Growing crop canopy attenuation, line-of-sight obstacle, low or shifted antenna, weather attenuation, or low transmitter battery.',
        recommendationUk:
          'Перевірте вертикальне положення та висоту антени станції й приймача, а також роз’єм антени.',
        recommendationEn:
          'Verify vertical antenna orientation, mounting height, and SMA/connector tightness on both station and receiver.',
      });
    }
  }

  const severityRank: Record<DiagnosticAlert['severity'], number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };

  return alerts.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
}

// ============================================================================
// Chart Series Builders (with Smart Downsampling for 7d / 30d)
// ============================================================================

export function formatChartDateTick(timestamp: number, period: DiagnosticsPeriod): string {
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (period === '24h') {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:00`;
}

function downsampleArray<T>(items: T[], maxPoints: number): T[] {
  if (items.length <= maxPoints) return items;
  const step = (items.length - 1) / (maxPoints - 1);
  const sampled: T[] = [];
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.min(items.length - 1, Math.round(i * step));
    sampled.push(items[idx]);
  }
  return sampled;
}

export interface StationDiagnosticSeriesBundle {
  rssiSeries: StationChartPoint[];
  snrSeries: StationChartPoint[];
  voltageSeries: StationChartPoint[];
  intervalSeries: StationChartPoint[];
  deliveryDelaySeries: DeliveryDelayChartPoint[];
}

export function buildStationChartSeries(params: {
  rows: SensorDiagnosticRow[];
  sensorCalibrations: Record<string, SensorCalibration>;
  period: DiagnosticsPeriod;
  referenceNowMs: number;
  maxPointsPerChart?: number;
}): StationDiagnosticSeriesBundle {
  const {
    rows,
    sensorCalibrations,
    period,
    referenceNowMs,
    maxPointsPerChart = period === '24h' ? 280 : period === '7d' ? 240 : 220,
  } = params;

  const periodStartMs = referenceNowMs - PERIOD_DURATION_MS[period];
  // Strictly exclude rows without valid measurement time or marked time_quality === 'unknown'
  const filtered = rows
    .filter(
      (r) =>
        r.timestamp !== null &&
        r.timeQuality !== 'unknown' &&
        r.timestamp >= periodStartMs
    )
    .sort((a, b) => (a.timestamp as number) - (b.timestamp as number));

  const bucketMs =
    period === '24h' ? 5 * 60 * 1000 : period === '7d' ? 30 * 60 * 1000 : 2 * 60 * 60 * 1000;

  const rssiBuckets = new Map<number, Record<string, number[]>>();
  const snrBuckets = new Map<number, Record<string, number[]>>();
  const voltBuckets = new Map<number, Record<string, number[]>>();
  const intervalBuckets = new Map<number, Record<string, number[]>>();
  const delayBuckets = new Map<number, number[]>();

  const lastTsBySensor = new Map<string, number>();

  const pushBucket = (
    map: Map<number, Record<string, number[]>>,
    bucketTs: number,
    sensorKey: string,
    val: number
  ) => {
    let entry = map.get(bucketTs);
    if (!entry) {
      entry = {};
      map.set(bucketTs, entry);
    }
    if (!entry[sensorKey]) entry[sensorKey] = [];
    entry[sensorKey].push(val);
  };

  for (const row of filtered) {
    const ts = row.timestamp as number;
    const bucketTs = Math.floor(ts / bucketMs) * bucketMs;
    const key = row.sensorKey;

    if (row.rssi !== null && Number.isFinite(row.rssi)) {
      pushBucket(rssiBuckets, bucketTs, key, row.rssi);
    }
    if (row.snr !== null && Number.isFinite(row.snr)) {
      pushBucket(snrBuckets, bucketTs, key, row.snr);
    }
    if (row.voltage !== null && Number.isFinite(row.voltage)) {
      const correction = sensorCalibrations[key]?.batteryCorrection ?? BATTERY_CORRECTION;
      const calc = calculateBattery(row.voltage, correction);
      if (calc) {
        pushBucket(voltBuckets, bucketTs, key, Number(calc.correctedVoltage.toFixed(3)));
      }
    }

    if (row.uploadedAtTs !== null && Number.isFinite(row.uploadedAtTs)) {
      const rawDelaySec = (row.uploadedAtTs - ts) / 1000;
      if (Number.isFinite(rawDelaySec) && rawDelaySec >= -5) {
        const delaySec = Math.max(0, rawDelaySec);
        const list = delayBuckets.get(bucketTs);
        if (list) list.push(delaySec);
        else delayBuckets.set(bucketTs, [delaySec]);
      }
    }

    const prevTs = lastTsBySensor.get(key);
    if (prevTs !== undefined) {
      const dtMin = (ts - prevTs) / 60000;
      if (dtMin >= 0.25 && dtMin <= 24 * 60) {
        pushBucket(intervalBuckets, bucketTs, key, Number(dtMin.toFixed(1)));
      }
    }
    lastTsBySensor.set(key, ts);
  }

  const finalize = (
    map: Map<number, Record<string, number[]>>,
    aggregator: 'avg' | 'max',
    decimals: number
  ): StationChartPoint[] => {
    const sortedTimestamps = Array.from(map.keys()).sort((a, b) => a - b);
    const points: StationChartPoint[] = sortedTimestamps.map((ts) => {
      const bucket = map.get(ts)!;
      const pt: StationChartPoint = {
        timestamp: ts,
        dateLabel: formatChartDateTick(ts, period),
      };
      for (const [sensorKey, vals] of Object.entries(bucket)) {
        const value =
          aggregator === 'max'
            ? Math.max(...vals)
            : vals.reduce((a, b) => a + b, 0) / vals.length;
        pt[sensorKey] = Number(value.toFixed(decimals));
      }
      return pt;
    });
    return downsampleArray(points, maxPointsPerChart);
  };

  const delayTimestamps = Array.from(delayBuckets.keys()).sort((a, b) => a - b);
  const rawDelayPoints: DeliveryDelayChartPoint[] = delayTimestamps.map((ts) => {
    const vals = [...(delayBuckets.get(ts) ?? [])].sort((a, b) => a - b);
    const mid = Math.floor(vals.length / 2);
    const medianDelaySec =
      vals.length === 0
        ? null
        : Number(
            (vals.length % 2 === 0 ? (vals[mid - 1] + vals[mid]) / 2 : vals[mid]).toFixed(1)
          );
    const maxDelaySec = vals.length === 0 ? null : Number(vals[vals.length - 1].toFixed(1));
    return {
      timestamp: ts,
      dateLabel: formatChartDateTick(ts, period),
      medianDelaySec,
      maxDelaySec,
      sampleCount: vals.length,
    };
  });

  return {
    rssiSeries: finalize(rssiBuckets, 'avg', 1),
    snrSeries: finalize(snrBuckets, 'avg', 1),
    voltageSeries: finalize(voltBuckets, 'avg', 2),
    intervalSeries: finalize(intervalBuckets, 'max', 1),
    deliveryDelaySeries: downsampleArray(rawDelayPoints, maxPointsPerChart),
  };
}

export function buildReceiverChartSeries(params: {
  rows: ReceiverStatusRow[];
  receiverId: string;
  period: DiagnosticsPeriod;
  referenceNowMs: number;
  maxPoints?: number;
}): ReceiverChartPoint[] {
  const { rows, receiverId, period, referenceNowMs, maxPoints = 220 } = params;
  const periodStartMs = referenceNowMs - PERIOD_DURATION_MS[period];

  const sorted = rows
    .filter((r) => r.receiverId === receiverId && r.timestamp >= periodStartMs)
    .sort((a, b) => a.timestamp - b.timestamp);

  const rawPoints: ReceiverChartPoint[] = sorted.map((r, idx) => {
    const prev = idx > 0 ? sorted[idx - 1] : null;
    const isRebootBoundary =
      prev !== null &&
      ((Boolean(r.bootId && prev.bootId) && r.bootId !== prev.bootId) ||
        (r.uptimeSec !== null && prev.uptimeSec !== null && r.uptimeSec + 5 < prev.uptimeSec));

    const queueFillPct =
      r.queueSize !== null && r.queueCapacity !== null && r.queueCapacity > 0
        ? Number(Math.min(100, Math.max(0, (r.queueSize / r.queueCapacity) * 100)).toFixed(1))
        : null;

    const flashFillPct =
      r.flashTotalBytes !== null && r.flashUsedBytes !== null && r.flashTotalBytes > 0
        ? Number(
            Math.min(100, Math.max(0, (r.flashUsedBytes / r.flashTotalBytes) * 100)).toFixed(1)
          )
        : null;

    return {
      timestamp: r.timestamp,
      dateLabel: formatChartDateTick(r.timestamp, period),
      receiverId: r.receiverId,
      bootId: r.bootId,
      queueSize: r.queueSize,
      queueCapacity: r.queueCapacity,
      queueFillPct,
      flashUsedKb:
        r.flashUsedBytes !== null ? Number((r.flashUsedBytes / 1024).toFixed(1)) : null,
      flashTotalKb:
        r.flashTotalBytes !== null ? Number((r.flashTotalBytes / 1024).toFixed(1)) : null,
      flashFillPct,
      flashPending: r.flashPending,
      freeHeapKb:
        r.freeHeapBytes !== null ? Number((r.freeHeapBytes / 1024).toFixed(1)) : null,
      minFreeHeapKb:
        r.minFreeHeapBytes !== null ? Number((r.minFreeHeapBytes / 1024).toFixed(1)) : null,
      wifiRssi: r.wifiRssi,
      isRebootBoundary,
    };
  });

  return downsampleArray(rawPoints, maxPoints);
}

// ============================================================================
// Formatting Helpers
// ============================================================================

export function formatUptime(uptimeSec: number | null, isEn: boolean): string {
  if (uptimeSec === null || !Number.isFinite(uptimeSec) || uptimeSec < 0) {
    return isEn ? 'N/A' : 'Н/Д';
  }
  const totalSec = Math.floor(uptimeSec);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);

  if (days > 0) {
    return isEn ? `${days}d ${hours}h ${minutes}m` : `${days} д ${hours} год ${minutes} хв`;
  }
  if (hours > 0) {
    return isEn ? `${hours}h ${minutes}m` : `${hours} год ${minutes} хв`;
  }
  return isEn ? `${minutes}m` : `${minutes} хв`;
}

export function formatReserveDuration(minutes: number | null, isEn: boolean): string {
  if (minutes === null || !Number.isFinite(minutes) || minutes < 0) {
    return isEn ? 'Insufficient data' : 'Недостатньо даних';
  }
  const totalMins = Math.floor(minutes);
  if (totalMins < 60) {
    return isEn ? `${totalMins} min` : `${totalMins} хв`;
  }
  const totalHours = Math.floor(totalMins / 60);
  const remMins = totalMins % 60;
  if (totalHours < 48) {
    return isEn ? `${totalHours}h ${remMins}m` : `${totalHours} год ${remMins} хв`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return isEn ? `${days}d ${remHours}h` : `${days} д ${remHours} год`;
}

export function formatDelaySeconds(seconds: number | null, isEn: boolean): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) {
    return isEn ? 'N/A' : 'Н/Д';
  }
  if (seconds < 60) {
    return `${seconds.toFixed(seconds < 10 ? 1 : 0)} ${isEn ? 's' : 'с'}`;
  }
  const mins = Math.floor(seconds / 60);
  const remSec = Math.round(seconds % 60);
  if (mins < 60) {
    return isEn ? `${mins}m ${remSec}s` : `${mins} хв ${remSec} с`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return isEn ? `${hours}h ${remMins}m` : `${hours} год ${remMins} хв`;
}

export function formatHeapKb(bytes: number | null, isEn: boolean): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) {
    return isEn ? 'N/A' : 'Н/Д';
  }
  const kb = bytes / 1024;
  return `${kb.toFixed(1)} ${isEn ? 'KB' : 'КБ'}`;
}

export function formatAgeMinutes(ageMinutes: number | null, isEn: boolean): string {
  if (ageMinutes === null || !Number.isFinite(ageMinutes)) {
    return isEn ? 'No data' : 'Немає даних';
  }
  if (ageMinutes < 1) {
    return isEn ? '< 1 min ago' : '< 1 хв тому';
  }
  const mins = Math.round(ageMinutes);
  if (mins < 60) {
    return isEn ? `${mins} min ago` : `${mins} хв тому`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) {
    return isEn ? `${hours}h ${remMins}m ago` : `${hours} год ${remMins} хв тому`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return isEn ? `${days}d ${remHours}h ago` : `${days} д ${remHours} год тому`;
}

function formatMinutesAgoUk(mins: number): string {
  if (mins < 60) return `${mins} хв тому`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours < 24) return `${hours} год ${rem} хв тому`;
  const days = Math.floor(hours / 24);
  return `${days} д ${hours % 24} год тому`;
}

function periodLabelUk(period: DiagnosticsPeriod): string {
  if (period === '24h') return '24 години';
  if (period === '7d') return '7 днів';
  return '30 днів';
}

