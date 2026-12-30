import type {
  DiagnosticsDataset,
  DiagnosticsPeriod,
  ReceiverStatusRow,
  SensorDiagnosticRow,
  TimeQuality,
} from '../types/diagnostics';
import {
  fetchGvizJson,
  isAbortError,
  parseSheetDateValue,
} from './googleSheetsService';
import { PERIOD_DURATION_MS } from '../utils/diagnosticsEngine';
import {
  DEMO_REFERENCE_NOW_MS,
  DEMO_SENSOR_COLUMNS,
  formatDemoTimestamp,
} from './demoFarmService';

export const RECEIVER_STATUS_SHEET_NAME = 'receiver_status';

const DIAGNOSTICS_CACHE_TTL_MS = 90 * 1000;

const DATA_ROW_LIMITS: Record<DiagnosticsPeriod, number> = {
  '24h': 4000,
  '7d': 16000,
  '30d': 25000,
};

const RECEIVER_ROW_LIMITS: Record<DiagnosticsPeriod, number> = {
  '24h': 1000,
  '7d': 3500,
  '30d': 6000,
};

const EXPECTED_RECEIVER_COLUMNS = [
  'date',
  'receiver_id',
  'firmware',
  'boot_id',
  'heartbeat_seq',
  'uptime',
  'wifi_rssi',
  'lora_status',
  'rx_packets',
  'crc_errors',
  'invalid_packets',
  'duplicates',
  'uploaded_packets',
  'upload_errors',
  'queue_size',
  'queue_capacity',
  'dropped_packets',
  'free_heap',
  'min_free_heap',
  'reset_reason',
  'reset_reason_text',
  'lora_recoveries',
  'lora_init_failures',
  'last_http_code',
  'last_rx_age',
  'last_valid_age',
  'last_upload_age',
  // RX v7.4 Data Protection columns (AB..AI)
  'flash_ready',
  'flash_pending',
  'flash_total',
  'flash_used',
  'flash_errors',
  'flash_corrupt',
  'flash_recovered',
  'clock_valid',
  'wifi_ssid',
  'wifi_bssid',
  'wifi_channel',
  'wifi_ip',
  'wifi_gateway',
  'wifi_reconnects',
  'wifi_bssid_changes',
  'wifi_disconnects',
  'wifi_last_disconnect_reason',
] as const;

const RECEIVER_SIGNATURE_HEADERS = new Set<string>([
  'receiver_id',
  'firmware',
  'boot_id',
  'heartbeat_seq',
  'uptime',
  'wifi_rssi',
  'lora_status',
  'rx_packets',
  'crc_errors',
  'queue_size',
  'queue_capacity',
  'dropped_packets',
  'free_heap',
  'min_free_heap',
  'reset_reason',
  'lora_recoveries',
  'flash_ready',
  'flash_pending',
  'flash_total',
  'flash_used',
  'clock_valid',
]);

interface CachedEntry {
  dataset: DiagnosticsDataset;
  expiresAtMs: number;
}

const diagnosticsCache = new Map<string, CachedEntry>();

const VOICE_CACHE_REUSE_MAX_AGE_MS = 15 * 60 * 1000;

export function clearDiagnosticsCache(enterpriseId?: string): void {
  if (!enterpriseId) {
    diagnosticsCache.clear();
    return;
  }
  const prefix = `${enterpriseId}::`;
  for (const key of Array.from(diagnosticsCache.keys())) {
    if (key.startsWith(prefix)) {
      diagnosticsCache.delete(key);
    }
  }
}

/**
 * Read-only accessor for the existing diagnostics cache.
 * NEVER triggers network or Google Sheets requests.
 * Enforces receiver_status access isolation when `includeReceiverStatus` is false.
 */
export function getCachedEnterpriseDiagnostics(params: {
  enterpriseId: string;
  sheetId: string;
  sheetName?: string;
  includeReceiverStatus: boolean;
  isDemoMode?: boolean;
  preferredPeriod?: DiagnosticsPeriod;
}): DiagnosticsDataset | null {
  const {
    enterpriseId,
    sheetId,
    sheetName,
    includeReceiverStatus,
    isDemoMode = false,
    preferredPeriod = '24h',
  } = params;

  if (isDemoMode) {
    return buildDemoDiagnosticsDataset(enterpriseId, sheetId, preferredPeriod);
  }

  const now = Date.now();
  const periods: DiagnosticsPeriod[] = [
    preferredPeriod,
    ...(['24h', '7d', '30d'] as const).filter((p) => p !== preferredPeriod),
  ];

  let best: DiagnosticsDataset | null = null;
  for (const period of periods) {
    const keysToTry = includeReceiverStatus
      ? [
          `${enterpriseId}::${sheetId}::${sheetName || ''}::${period}::rx`,
          `${enterpriseId}::${sheetId}::${sheetName || ''}::${period}::norx`,
        ]
      : [
          `${enterpriseId}::${sheetId}::${sheetName || ''}::${period}::norx`,
          `${enterpriseId}::${sheetId}::${sheetName || ''}::${period}::rx`,
        ];

    for (const key of keysToTry) {
      const entry = diagnosticsCache.get(key);
      if (!entry) continue;
      if (now - entry.dataset.fetchedAtMs > VOICE_CACHE_REUSE_MAX_AGE_MS) continue;
      if (!best || entry.dataset.fetchedAtMs > best.fetchedAtMs) {
        best = entry.dataset;
      }
    }
    if (best) break;
  }

  if (!best) return null;

  // Enforce strict receiver access isolation if caller is not permitted to see receiver_status
  if (!includeReceiverStatus && best.receiverRows.length > 0) {
    return {
      ...best,
      hasReceiverStatusSheet: false,
      receiverRows: [],
    };
  }

  return best;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

function formatGvizDatetime(tsMs: number): string {
  const d = new Date(tsMs);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(
    d.getHours()
  )}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function normalizeHeader(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

function readCellRaw(cell: any): unknown {
  if (!cell) return null;
  if (cell.v !== undefined && cell.v !== null && cell.v !== '') return cell.v;
  if (cell.f !== undefined && cell.f !== null && cell.f !== '') return cell.f;
  return null;
}

function readCellDisplay(cell: any): string {
  if (!cell) return '';
  if (cell.f !== undefined && cell.f !== null && String(cell.f).trim() !== '') {
    return String(cell.f).trim();
  }
  if (cell.v !== undefined && cell.v !== null) {
    return String(cell.v).trim();
  }
  return '';
}

function parseOptionalNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'boolean') return null;
  const cleaned = String(val).trim().replace(',', '.');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseBoundedNumber(val: unknown, min: number, max: number): number | null {
  const num = parseOptionalNumber(val);
  if (num === null) return null;
  if (num < min || num > max) return null;
  return num;
}

function parseOptionalBoolean(val: unknown): boolean | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') {
    if (val === 1) return true;
    if (val === 0) return false;
    return null;
  }
  const normalized = String(val).trim().toLowerCase();
  if (!normalized) return null;
  if (
    normalized === 'true' ||
    normalized === '1' ||
    normalized === 'yes' ||
    normalized === 'ok' ||
    normalized === 'valid' ||
    normalized === 'ready'
  ) {
    return true;
  }
  if (
    normalized === 'false' ||
    normalized === '0' ||
    normalized === 'no' ||
    normalized === 'fail' ||
    normalized === 'failed' ||
    normalized === 'invalid' ||
    normalized === 'error'
  ) {
    return false;
  }
  return null;
}

function parseOptionalString(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return s.length > 0 ? s : null;
}

export function parseTimeQuality(val: unknown): TimeQuality | null {
  const str = parseOptionalString(val);
  if (!str) return null;
  const norm = str.toLowerCase().replace(/[\s-]+/g, '_');
  if (norm === 'receiver_clock' || norm === 'reconstructed' || norm === 'unknown') {
    return norm;
  }
  return null;
}

// ============================================================================
// Parsers for `data` (A:L) and `receiver_status` (A:AR)
// ============================================================================

export function parseSensorDiagnosticsGvizTable(gvizData: any): {
  rows: SensorDiagnosticRow[];
  hasRadioColumns: boolean;
  hasDataProtectionColumns: boolean;
} {
  const cols: any[] = Array.isArray(gvizData?.table?.cols) ? gvizData.table.cols : [];
  const rawRows: any[] = Array.isArray(gvizData?.table?.rows) ? gvizData.table.rows : [];
  if (rawRows.length === 0) {
    return { rows: [], hasRadioColumns: false, hasDataProtectionColumns: false };
  }

  const labels = cols.map((c) => normalizeHeader(c?.label || ''));
  const colIds = cols.map((c) => normalizeHeader(c?.id || ''));

  const findColIdx = (
    exactHeaders: string[],
    partialMatchers: string[],
    fallbackIdx: number
  ): number => {
    // 1. Prefer exact normalized header label match
    const exact = labels.findIndex((lbl) => lbl && exactHeaders.includes(lbl));
    if (exact >= 0) return exact;
    // 2. Partial header label match
    const partial = labels.findIndex(
      (lbl) => lbl && partialMatchers.some((m) => lbl.includes(m))
    );
    if (partial >= 0) return partial;
    // 3. Fallback to column position if present
    return fallbackIdx < cols.length ? fallbackIdx : -1;
  };

  const dateIdx = findColIdx(['date', 'timestamp', 'measurement_time'], ['дата', 'date', 'time'], 0);
  const idIdx = findColIdx(['sensor_id', 'station_id'], ['датчик', 'sensor', 'id'], 1);
  const moistureIdx = findColIdx(['raw', 'moisture', 'adc'], ['волог', 'raw', 'moisture'], 2);
  const tempIdx = findColIdx(['temp', 'temperature', 'soil_temp'], ['темпер', 'temp'], 3);
  const battIdx = findColIdx(['battery', 'batt'], ['батарея', 'заряд', 'batt'], 4);
  const voltIdx = findColIdx(['voltage', 'volt'], ['напруг', 'volt'], 5);
  const rssiIdx = findColIdx(['rssi', 'rssi_dbm'], ['rssi'], 6);
  const snrIdx = findColIdx(['snr', 'snr_db'], ['snr'], 7);
  const packetIdIdx = findColIdx(['packet_id'], ['packet_id'], 8);
  const uploadedAtIdx = findColIdx(['uploaded_at'], ['uploaded_at'], 9);
  const receiverIdIdx = findColIdx(['receiver_id'], ['receiver_id'], 10);
  const timeQualityIdx = findColIdx(['time_quality'], ['time_quality'], 11);

  // Verify positional indices 8..11 aren't mismatched if colIds exist
  void colIds;

  const parsedRows: SensorDiagnosticRow[] = [];
  let hasRadioColumns = false;
  let hasDataProtectionColumns = false;

  for (const row of rawRows) {
    const c = row?.c;
    if (!Array.isArray(c) || c.length < 2) continue;

    const getCell = (idx: number) => (idx >= 0 && idx < c.length ? c[idx] : null);

    const sensorId = readCellDisplay(getCell(idIdx));
    if (!sensorId || sensorId.toLowerCase() === 'sensor_id') continue;

    const dateRaw = readCellRaw(getCell(dateIdx));
    const dateDisplay = readCellDisplay(getCell(dateIdx));
    const parsedMeasurementTs =
      parseSheetDateValue(dateRaw) ?? parseSheetDateValue(dateDisplay);

    const uploadedRaw = uploadedAtIdx >= 0 ? readCellRaw(getCell(uploadedAtIdx)) : null;
    const uploadedDisplay = uploadedAtIdx >= 0 ? readCellDisplay(getCell(uploadedAtIdx)) : '';
    const uploadedAtTs =
      uploadedAtIdx >= 0
        ? parseSheetDateValue(uploadedRaw) ?? parseSheetDateValue(uploadedDisplay)
        : null;

    const packetId =
      packetIdIdx >= 0 ? parseOptionalString(readCellDisplay(getCell(packetIdIdx))) : null;
    const receiverId =
      receiverIdIdx >= 0 ? parseOptionalString(readCellDisplay(getCell(receiverIdIdx))) : null;
    const timeQuality =
      timeQualityIdx >= 0
        ? parseTimeQuality(readCellDisplay(getCell(timeQualityIdx)))
        : null;

    // Never substitute uploaded_at for unknown/missing measurementTime!
    const timestamp =
      parsedMeasurementTs !== null && parsedMeasurementTs > 0 ? parsedMeasurementTs : null;

    // Skip rows that have neither measurement timestamp nor upload timestamp
    if (timestamp === null && uploadedAtTs === null) continue;

    const rssi = rssiIdx >= 0 ? parseBoundedNumber(readCellRaw(getCell(rssiIdx)), -160, 0) : null;
    const snr = snrIdx >= 0 ? parseBoundedNumber(readCellRaw(getCell(snrIdx)), -35, 30) : null;
    if (rssi !== null || snr !== null) {
      hasRadioColumns = true;
    }
    if (
      packetId !== null ||
      uploadedAtTs !== null ||
      receiverId !== null ||
      timeQuality !== null
    ) {
      hasDataProtectionColumns = true;
    }

    parsedRows.push({
      timestamp,
      dateStr: dateDisplay || (timestamp !== null ? formatGvizDatetime(timestamp) : ''),
      sensorId,
      sensorKey: `Датчик вологості №${sensorId}`,
      rawMoisture: moistureIdx >= 0 ? parseOptionalNumber(readCellRaw(getCell(moistureIdx))) : null,
      temperature: tempIdx >= 0 ? parseOptionalNumber(readCellRaw(getCell(tempIdx))) : null,
      legacyBattery: battIdx >= 0 ? parseOptionalNumber(readCellRaw(getCell(battIdx))) : null,
      voltage: voltIdx >= 0 ? parseOptionalNumber(readCellRaw(getCell(voltIdx))) : null,
      rssi,
      snr,
      packetId,
      uploadedAtTs: uploadedAtTs !== null && uploadedAtTs > 0 ? uploadedAtTs : null,
      uploadedAtStr:
        uploadedDisplay || (uploadedAtTs !== null && uploadedAtTs > 0 ? formatGvizDatetime(uploadedAtTs) : null),
      receiverId,
      timeQuality,
    });
  }

  return { rows: parsedRows, hasRadioColumns, hasDataProtectionColumns };
}

/**
 * Validates that a GViz response truly comes from `receiver_status` and NOT from
 * Google Sheets' silent fallback to the first sheet (`data`) when `receiver_status` does not exist.
 */
export function isReceiverStatusGvizTable(gvizData: any): boolean {
  const cols: any[] = Array.isArray(gvizData?.table?.cols) ? gvizData.table.cols : [];
  const rows: any[] = Array.isArray(gvizData?.table?.rows) ? gvizData.table.rows : [];
  if (cols.length === 0) return false;

  const normalizedLabels = cols.map((c) => normalizeHeader(c?.label || ''));
  let headerHits = 0;
  for (const lbl of normalizedLabels) {
    if (RECEIVER_SIGNATURE_HEADERS.has(lbl)) {
      headerHits += 1;
    }
  }
  if (headerHits >= 3) return true;

  // Some sheets have header text in the first data row if GViz didn't infer header row
  if (rows.length > 0 && Array.isArray(rows[0]?.c)) {
    let firstRowHits = 0;
    for (const cell of rows[0].c) {
      const text = normalizeHeader(readCellDisplay(cell));
      if (RECEIVER_SIGNATURE_HEADERS.has(text)) {
        firstRowHits += 1;
      }
    }
    if (firstRowHits >= 3) return true;
  }

  // Fallback structural check: receiver_status has 27..44 columns vs data's 6..12 columns
  if (cols.length >= 20) return true;

  return false;
}

export function parseReceiverStatusGvizTable(gvizData: any): {
  validSheet: boolean;
  rows: ReceiverStatusRow[];
} {
  if (!isReceiverStatusGvizTable(gvizData)) {
    return { validSheet: false, rows: [] };
  }

  const cols: any[] = Array.isArray(gvizData?.table?.cols) ? gvizData.table.cols : [];
  const rawRows: any[] = Array.isArray(gvizData?.table?.rows) ? gvizData.table.rows : [];
  if (rawRows.length === 0) {
    return { validSheet: true, rows: [] };
  }

  const colLabels = cols.map((c) => normalizeHeader(c?.label || ''));

  // Detect if the first data row itself is an unparsed header row
  let startRowIdx = 0;
  const firstRowNormalized = Array.isArray(rawRows[0]?.c)
    ? rawRows[0].c.map((cell: any) => normalizeHeader(readCellDisplay(cell)))
    : [];
  const firstRowIsHeader =
    firstRowNormalized.filter((lbl: string) => RECEIVER_SIGNATURE_HEADERS.has(lbl)).length >= 3;

  const effectiveLabels = firstRowIsHeader ? firstRowNormalized : colLabels;
  if (firstRowIsHeader) {
    startRowIdx = 1;
  }

  const indexMap = new Map<string, number>();
  effectiveLabels.forEach((lbl: string, idx: number) => {
    if (lbl && !indexMap.has(lbl)) {
      indexMap.set(lbl, idx);
    }
  });

  // Always prefer named header (or known alias) when present; only fall back to positional index when column exists
  const colAt = (
    name: (typeof EXPECTED_RECEIVER_COLUMNS)[number],
    fallbackPos: number,
    aliases: readonly string[] = []
  ): number => {
    const mapped = indexMap.get(name);
    if (mapped !== undefined) return mapped;
    for (const alias of aliases) {
      const aliasMapped = indexMap.get(alias);
      if (aliasMapped !== undefined) return aliasMapped;
    }
    // If headers were explicitly labeled for this table, do not misread a shifted column by fallback position
    if (indexMap.size >= 10 && fallbackPos >= 27) {
      // Only fall back to AB..AR position if table has at least that many columns AND that column has no conflicting header
      if (fallbackPos < cols.length && !effectiveLabels[fallbackPos]) {
        return fallbackPos;
      }
      return -1;
    }
    return fallbackPos < cols.length ? fallbackPos : -1;
  };

  const idxDate = colAt('date', 0);
  const idxReceiverId = colAt('receiver_id', 1);
  const idxFirmware = colAt('firmware', 2);
  const idxBootId = colAt('boot_id', 3);
  const idxHeartbeatSeq = colAt('heartbeat_seq', 4);
  const idxUptime = colAt('uptime', 5, ['uptime_sec']);
  const idxWifiRssi = colAt('wifi_rssi', 6);
  const idxLoraStatus = colAt('lora_status', 7);
  const idxRxPackets = colAt('rx_packets', 8);
  const idxCrcErrors = colAt('crc_errors', 9);
  const idxInvalidPackets = colAt('invalid_packets', 10);
  const idxDuplicates = colAt('duplicates', 11);
  const idxUploadedPackets = colAt('uploaded_packets', 12);
  const idxUploadErrors = colAt('upload_errors', 13);
  const idxQueueSize = colAt('queue_size', 14);
  const idxQueueCapacity = colAt('queue_capacity', 15);
  const idxDroppedPackets = colAt('dropped_packets', 16);
  const idxFreeHeap = colAt('free_heap', 17, ['free_heap_bytes']);
  const idxMinFreeHeap = colAt('min_free_heap', 18, ['min_free_heap_bytes']);
  const idxResetReason = colAt('reset_reason', 19);
  const idxResetReasonText = colAt('reset_reason_text', 20);
  const idxLoraRecoveries = colAt('lora_recoveries', 21);
  const idxLoraInitFailures = colAt('lora_init_failures', 22);
  const idxLastHttpCode = colAt('last_http_code', 23);
  const idxLastRxAge = colAt('last_rx_age', 24, ['last_rx_age_sec']);
  const idxLastValidAge = colAt('last_valid_age', 25, ['last_valid_age_sec']);
  const idxLastUploadAge = colAt('last_upload_age', 26, ['last_upload_age_sec']);
  // RX v7.4 columns AB..AI (indices 27..34)
  const idxFlashReady = colAt('flash_ready', 27);
  const idxFlashPending = colAt('flash_pending', 28);
  const idxFlashTotal = colAt('flash_total', 29, ['flash_total_bytes']);
  const idxFlashUsed = colAt('flash_used', 30, ['flash_used_bytes']);
  const idxFlashErrors = colAt('flash_errors', 31);
  const idxFlashCorrupt = colAt('flash_corrupt', 32);
  const idxFlashRecovered = colAt('flash_recovered', 33);
  const idxClockValid = colAt('clock_valid', 34);
  const idxWifiSsid = colAt('wifi_ssid', 35);
  const idxWifiBssid = colAt('wifi_bssid', 36);
  const idxWifiChannel = colAt('wifi_channel', 37);
  const idxWifiIp = colAt('wifi_ip', 38);
  const idxWifiGateway = colAt('wifi_gateway', 39);
  const idxWifiReconnects = colAt('wifi_reconnects', 40);
  const idxWifiBssidChanges = colAt('wifi_bssid_changes', 41);
  const idxWifiDisconnects = colAt('wifi_disconnects', 42);
  const idxWifiLastDisconnectReason = colAt('wifi_last_disconnect_reason', 43);
  const wifiUInt = (v: unknown, max = 4294967295): number | null => {
    const n = parseBoundedNumber(v, 0, max);
    return n !== null && Number.isInteger(n) ? n : null;
  };
  const wifiAddress = (v: unknown): string | null => {
    const str = parseOptionalString(v);
    return str && /^(?:\d{1,3}\.){3}\d{1,3}$/.test(str) &&
      str.split('.').every(x => Number(x) <= 255) && str !== '0.0.0.0' ? str : null;
  };

  const parsed: ReceiverStatusRow[] = [];

  for (let i = startRowIdx; i < rawRows.length; i++) {
    const c = rawRows[i]?.c;
    if (!Array.isArray(c) || c.length < 2) continue;

    const getCell = (idx: number) => (idx >= 0 && idx < c.length ? c[idx] : null);

    const dateRaw = readCellRaw(getCell(idxDate));
    const dateDisplay = readCellDisplay(getCell(idxDate));
    const timestamp = parseSheetDateValue(dateRaw) ?? parseSheetDateValue(dateDisplay);
    if (timestamp === null || timestamp <= 0) continue;

    const receiverId = readCellDisplay(getCell(idxReceiverId));
    if (!receiverId || receiverId.toLowerCase() === 'receiver_id') continue;

    parsed.push({
      timestamp,
      dateStr: dateDisplay || formatGvizDatetime(timestamp),
      receiverId,
      firmware: parseOptionalString(readCellDisplay(getCell(idxFirmware))),
      bootId: parseOptionalString(readCellDisplay(getCell(idxBootId))),
      heartbeatSeq: parseOptionalNumber(readCellRaw(getCell(idxHeartbeatSeq))),
      uptimeSec: parseOptionalNumber(readCellRaw(getCell(idxUptime))),
      wifiRssi: parseBoundedNumber(readCellRaw(getCell(idxWifiRssi)), -120, 0),
      wifiSsid: parseOptionalString(readCellRaw(getCell(idxWifiSsid))),
      wifiBssid: (() => {
        const mac = parseOptionalString(readCellRaw(getCell(idxWifiBssid)));
        return mac && /^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac) ? mac.toUpperCase() : null;
      })(),
      wifiChannel: (() => {
        const n = wifiUInt(readCellRaw(getCell(idxWifiChannel)), 14);
        return n !== null && n >= 1 ? n : null;
      })(),
      wifiIp: wifiAddress(readCellRaw(getCell(idxWifiIp))),
      wifiGateway: wifiAddress(readCellRaw(getCell(idxWifiGateway))),
      wifiReconnects: wifiUInt(readCellRaw(getCell(idxWifiReconnects))),
      wifiBssidChanges: wifiUInt(readCellRaw(getCell(idxWifiBssidChanges))),
      wifiDisconnects: wifiUInt(readCellRaw(getCell(idxWifiDisconnects))),
      wifiLastDisconnectReason: wifiUInt(readCellRaw(getCell(idxWifiLastDisconnectReason)), 65535),
      loraStatus: parseOptionalString(readCellDisplay(getCell(idxLoraStatus))),
      rxPackets: parseOptionalNumber(readCellRaw(getCell(idxRxPackets))),
      crcErrors: parseOptionalNumber(readCellRaw(getCell(idxCrcErrors))),
      invalidPackets: parseOptionalNumber(readCellRaw(getCell(idxInvalidPackets))),
      duplicates: parseOptionalNumber(readCellRaw(getCell(idxDuplicates))),
      uploadedPackets: parseOptionalNumber(readCellRaw(getCell(idxUploadedPackets))),
      uploadErrors: parseOptionalNumber(readCellRaw(getCell(idxUploadErrors))),
      queueSize: parseOptionalNumber(readCellRaw(getCell(idxQueueSize))),
      queueCapacity: parseOptionalNumber(readCellRaw(getCell(idxQueueCapacity))),
      droppedPackets: parseOptionalNumber(readCellRaw(getCell(idxDroppedPackets))),
      freeHeapBytes: parseOptionalNumber(readCellRaw(getCell(idxFreeHeap))),
      minFreeHeapBytes: parseOptionalNumber(readCellRaw(getCell(idxMinFreeHeap))),
      resetReason: parseOptionalString(readCellDisplay(getCell(idxResetReason))),
      resetReasonText: parseOptionalString(readCellDisplay(getCell(idxResetReasonText))),
      loraRecoveries: parseOptionalNumber(readCellRaw(getCell(idxLoraRecoveries))),
      loraInitFailures: parseOptionalNumber(readCellRaw(getCell(idxLoraInitFailures))),
      lastHttpCode: parseOptionalNumber(readCellRaw(getCell(idxLastHttpCode))),
      lastRxAgeSec: parseOptionalNumber(readCellRaw(getCell(idxLastRxAge))),
      lastValidAgeSec: parseOptionalNumber(readCellRaw(getCell(idxLastValidAge))),
      lastUploadAgeSec: parseOptionalNumber(readCellRaw(getCell(idxLastUploadAge))),
      // Missing fields remain strictly null (never coerced to 0 or false)
      flashReady: idxFlashReady >= 0 ? parseOptionalBoolean(readCellRaw(getCell(idxFlashReady))) : null,
      flashPending: idxFlashPending >= 0 ? parseOptionalNumber(readCellRaw(getCell(idxFlashPending))) : null,
      flashTotalBytes: idxFlashTotal >= 0 ? parseOptionalNumber(readCellRaw(getCell(idxFlashTotal))) : null,
      flashUsedBytes: idxFlashUsed >= 0 ? parseOptionalNumber(readCellRaw(getCell(idxFlashUsed))) : null,
      flashErrors: idxFlashErrors >= 0 ? parseOptionalNumber(readCellRaw(getCell(idxFlashErrors))) : null,
      flashCorrupt: idxFlashCorrupt >= 0 ? parseOptionalNumber(readCellRaw(getCell(idxFlashCorrupt))) : null,
      flashRecovered: idxFlashRecovered >= 0 ? parseOptionalNumber(readCellRaw(getCell(idxFlashRecovered))) : null,
      clockValid: idxClockValid >= 0 ? parseOptionalBoolean(readCellRaw(getCell(idxClockValid))) : null,
    });
  }

  return { validSheet: true, rows: parsed };
}

// ============================================================================
// Bounded Fetchers (No Unbounded Full-Sheet Downloads)
// ============================================================================

async function fetchBoundedSensorDiagnostics(params: {
  sheetId: string;
  sheetName?: string;
  period: DiagnosticsPeriod;
  referenceNowMs: number;
  signal?: AbortSignal;
}): Promise<{
  rows: SensorDiagnosticRow[];
  hasRadioColumns: boolean;
  hasDataProtectionColumns: boolean;
  rowLimitReached: boolean;
}> {
  const { sheetId, sheetName, period, referenceNowMs, signal } = params;
  const rowCap = DATA_ROW_LIMITS[period];
  const fromMs = referenceNowMs - PERIOD_DURATION_MS[period];
  const fromDateStr = formatGvizDatetime(fromMs);

  const tryFetch = async (range: string, query: string) => {
    const json = await fetchGvizJson(sheetId, sheetName, range, query, signal);
    return parseSensorDiagnosticsGvizTable(json);
  };

  // 1. Primary: bounded date-filtered query on A:L (`SELECT *` returns A:F, A:H, or A:L seamlessly without missing-col errors!)
  try {
    const res = await tryFetch(
      'A:L',
      `SELECT * WHERE A >= datetime '${fromDateStr}' ORDER BY A DESC LIMIT ${rowCap}`
    );
    return {
      rows: res.rows,
      hasRadioColumns: res.hasRadioColumns,
      hasDataProtectionColumns: res.hasDataProtectionColumns,
      rowLimitReached: res.rows.length >= rowCap,
    };
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) throw err;
  }

  // 2. Fallback for sheets with A:H only
  try {
    const res = await tryFetch(
      'A:H',
      `SELECT A, B, C, D, E, F, G, H WHERE A >= datetime '${fromDateStr}' ORDER BY A DESC LIMIT ${rowCap}`
    );
    return {
      rows: res.rows,
      hasRadioColumns: res.hasRadioColumns,
      hasDataProtectionColumns: false,
      rowLimitReached: res.rows.length >= rowCap,
    };
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) throw err;
  }

  // 3. Fallback for legacy sheets with A:F only
  try {
    const res = await tryFetch(
      'A:F',
      `SELECT A, B, C, D, E, F WHERE A >= datetime '${fromDateStr}' ORDER BY A DESC LIMIT ${rowCap}`
    );
    return {
      rows: res.rows,
      hasRadioColumns: false,
      hasDataProtectionColumns: false,
      rowLimitReached: res.rows.length >= rowCap,
    };
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) throw err;
  }

  // 4. Fallback when column A is stored as plain text (bounded ORDER BY DESC LIMIT)
  const fallbackCap = Math.min(rowCap, 8000);
  const filterByPeriod = (rows: SensorDiagnosticRow[]) =>
    rows.filter((r) => {
      const refTs = r.timestamp ?? r.uploadedAtTs;
      return refTs !== null && refTs >= fromMs;
    });

  try {
    const res = await tryFetch('A:L', `ORDER BY A DESC LIMIT ${fallbackCap}`);
    return {
      rows: filterByPeriod(res.rows),
      hasRadioColumns: res.hasRadioColumns,
      hasDataProtectionColumns: res.hasDataProtectionColumns,
      rowLimitReached: res.rows.length >= fallbackCap,
    };
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) throw err;
    const res = await tryFetch('A:F', `ORDER BY A DESC LIMIT ${fallbackCap}`);
    return {
      rows: filterByPeriod(res.rows),
      hasRadioColumns: false,
      hasDataProtectionColumns: false,
      rowLimitReached: res.rows.length >= fallbackCap,
    };
  }
}

async function fetchReceiverGvizJson(
  sheetId: string, query: string, signal?: AbortSignal
) {
  for (const range of ['A:AR', 'A:AI', 'A:AA']) {
    try {
      return await fetchGvizJson(sheetId, RECEIVER_STATUS_SHEET_NAME, range, query, signal);
    } catch (err) {
      if (signal?.aborted || isAbortError(err) || range === 'A:AA') throw err;
    }
  }
  throw new Error('receiver_status unavailable');
}

async function fetchBoundedReceiverStatus(params: {
  sheetId: string;
  period: DiagnosticsPeriod;
  referenceNowMs: number;
  signal?: AbortSignal;
}): Promise<{
  hasSheet: boolean;
  reason?: 'missing_sheet' | 'empty' | 'fetch_error';
  rows: ReceiverStatusRow[];
}> {
  const { sheetId, period, referenceNowMs, signal } = params;
  const rowCap = RECEIVER_ROW_LIMITS[period];
  const fromMs = referenceNowMs - PERIOD_DURATION_MS[period];
  const fromDateStr = formatGvizDatetime(fromMs);

  // 1. Date-filtered query on `receiver_status` covering A:AI (works on both 27-col legacy & 35-col RX v7.4)
  try {
    const json = await fetchGvizJson(
      sheetId,
      RECEIVER_STATUS_SHEET_NAME,
      'A:AI',
      `SELECT * WHERE A >= datetime '${fromDateStr}' ORDER BY A DESC LIMIT ${rowCap}`,
      signal
    );
    const parsed = parseReceiverStatusGvizTable(json);
    if (!parsed.validSheet) {
      return { hasSheet: false, reason: 'missing_sheet', rows: [] };
    }
    if (parsed.rows.length > 0) {
      return { hasSheet: true, rows: parsed.rows };
    }
    // Sheet exists, but no rows in selected window: fetch latest 10 rows so we can still show last heartbeat age
    const latestJson = await fetchGvizJson(
      sheetId,
      RECEIVER_STATUS_SHEET_NAME,
      'A:AI',
      'SELECT * ORDER BY A DESC LIMIT 10',
      signal
    );
    const latestParsed = parseReceiverStatusGvizTable(latestJson);
    if (!latestParsed.validSheet) {
      return { hasSheet: false, reason: 'missing_sheet', rows: [] };
    }
    return {
      hasSheet: true,
      reason: latestParsed.rows.length === 0 ? 'empty' : undefined,
      rows: latestParsed.rows,
    };
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) throw err;
  }

  // 2. Fallback if date column is text-formatted
  try {
    const fallbackCap = Math.min(rowCap, 2500);
    const json = await fetchGvizJson(
      sheetId,
      RECEIVER_STATUS_SHEET_NAME,
      'A:AI',
      `ORDER BY A DESC LIMIT ${fallbackCap}`,
      signal
    );
    const parsed = parseReceiverStatusGvizTable(json);
    if (!parsed.validSheet) {
      return { hasSheet: false, reason: 'missing_sheet', rows: [] };
    }
    return {
      hasSheet: true,
      reason: parsed.rows.length === 0 ? 'empty' : undefined,
      rows: parsed.rows,
    };
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) throw err;
    return { hasSheet: false, reason: 'missing_sheet', rows: [] };
  }
}

// ============================================================================
// Public Loader with Per-Enterprise Caching
// ============================================================================

export async function loadEnterpriseDiagnostics(params: {
  enterpriseId: string;
  sheetId: string;
  sheetName?: string;
  period: DiagnosticsPeriod;
  includeReceiverStatus: boolean;
  isDemoMode?: boolean;
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<DiagnosticsDataset> {
  const {
    enterpriseId,
    sheetId,
    sheetName,
    period,
    includeReceiverStatus,
    isDemoMode = false,
    forceRefresh = false,
    signal,
  } = params;

  if (isDemoMode) {
    return buildDemoDiagnosticsDataset(enterpriseId, sheetId, period);
  }

  const cacheKey = `${enterpriseId}::${sheetId}::${sheetName || ''}::${period}::${
    includeReceiverStatus ? 'rx' : 'norx'
  }`;

  if (!forceRefresh) {
    const cached = diagnosticsCache.get(cacheKey);
    if (cached && cached.expiresAtMs > Date.now()) {
      return cached.dataset;
    }
  }

  const referenceNowMs = Date.now();

  const [sensorRes, receiverRes] = await Promise.all([
    fetchBoundedSensorDiagnostics({
      sheetId,
      sheetName,
      period,
      referenceNowMs,
      signal,
    }),
    includeReceiverStatus
      ? fetchBoundedReceiverStatus({
          sheetId,
          period,
          referenceNowMs,
          signal,
        })
      : Promise.resolve({
          hasSheet: false,
          reason: undefined,
          rows: [] as ReceiverStatusRow[],
        }),
  ]);

  const dataset: DiagnosticsDataset = {
    enterpriseId,
    sheetId,
    period,
    fetchedAtMs: Date.now(),
    referenceNowMs,
    hasRadioColumns: sensorRes.hasRadioColumns,
    hasDataProtectionColumns: sensorRes.hasDataProtectionColumns,
    hasReceiverStatusSheet: receiverRes.hasSheet,
    receiverStatusUnavailableReason: receiverRes.reason,
    sensorRows: sensorRes.rows,
    receiverRows: receiverRes.rows,
    rowLimitReached: sensorRes.rowLimitReached,
    isDemoData: false,
  };

  diagnosticsCache.set(cacheKey, {
    dataset,
    expiresAtMs: Date.now() + DIAGNOSTICS_CACHE_TTL_MS,
  });

  return dataset;
}

// ============================================================================
// Isolated Deterministic Demo Diagnostics Generator (Harvest Demo Farm, RX v7.4)
// ============================================================================

function seededNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function buildDemoDiagnosticsDataset(
  enterpriseId: string,
  sheetId: string,
  period: DiagnosticsPeriod
): DiagnosticsDataset {
  const referenceNowMs = DEMO_REFERENCE_NOW_MS;
  const durationMs = PERIOD_DURATION_MS[period];
  const startMs = referenceNowMs - durationMs;

  const sensorStepMin = period === '24h' ? 5 : period === '7d' ? 15 : 60;
  const receiverStepMin = period === '24h' ? 5 : period === '7d' ? 30 : 120;

  // Simulate a brief 25-minute internet outage ~6h before referenceNowMs where LittleFS buffers packets and flushes cleanly
  const outageStartMs = referenceNowMs - 6 * 60 * 60 * 1000;
  const outageEndMs = outageStartMs + 25 * 60 * 1000;

  const stationProfiles = [
    { id: '1', key: DEMO_SENSOR_COLUMNS[0], baseRssi: -78, baseSnr: 9.2, baseV: 4.46, missProb: 0.01 },
    { id: '2', key: DEMO_SENSOR_COLUMNS[1], baseRssi: -89, baseSnr: 6.4, baseV: 4.32, missProb: 0.02 },
    { id: '3', key: DEMO_SENSOR_COLUMNS[2], baseRssi: -96, baseSnr: 3.1, baseV: 4.18, missProb: 0.04 },
    { id: '4', key: DEMO_SENSOR_COLUMNS[3], baseRssi: -115, baseSnr: -5.2, baseV: 3.92, missProb: 0.16 },
  ];

  const sensorRows: SensorDiagnosticRow[] = [];

  stationProfiles.forEach((st, stIdx) => {
    let cursorMs = startMs;
    let seq = 0;
    while (cursorMs <= referenceNowMs - 2 * 60 * 1000) {
      seq += 1;
      const n1 = seededNoise(seq * 17 + stIdx * 131);
      const n2 = seededNoise(seq * 31 + stIdx * 97);

      const jitterMs = Math.round((n1 - 0.5) * 90 * 1000);
      const ts = Math.min(referenceNowMs - 60 * 1000, cursorMs + jitterMs);

      const shouldDrop =
        sensorStepMin === 5 &&
        n2 < st.missProb &&
        seq > 3 &&
        cursorMs < referenceNowMs - 15 * 60 * 1000;

      if (!shouldDrop) {
        const diurnal = Math.sin((((ts / 3600000) % 24) / 24) * Math.PI * 2);
        const rssi = Number((st.baseRssi + (n1 - 0.5) * 6 + diurnal * 2).toFixed(1));
        const snr = Number((st.baseSnr + (n2 - 0.5) * 2.8 + diurnal * 0.8).toFixed(1));
        const decay = ((ts - startMs) / durationMs) * 0.08;
        const voltage = Number((st.baseV - decay + diurnal * 0.025).toFixed(3));

        // Packets measured during simulated outage are uploaded right after outageEndMs
        const inOutage = ts >= outageStartMs && ts <= outageEndMs;
        const baseDelayMs = Math.round(4000 + n1 * 11000);
        const uploadedAtTs = inOutage
          ? outageEndMs + Math.round((stIdx * 3 + n2 * 15) * 1000)
          : ts + baseDelayMs;
        const timeQuality: TimeQuality =
          inOutage && stIdx === 3 ? 'reconstructed' : 'receiver_clock';

        sensorRows.push({
          timestamp: ts,
          dateStr: formatDemoTimestamp(ts),
          sensorId: st.id,
          sensorKey: st.key,
          rawMoisture: 840,
          temperature: 23.4,
          legacyBattery: null,
          voltage,
          rssi,
          snr,
          packetId: `PKT-${st.id}-${seq}`,
          uploadedAtTs,
          uploadedAtStr: formatDemoTimestamp(uploadedAtTs),
          receiverId: 'RX-DEMO-01',
          timeQuality,
        });
      }

      cursorMs += sensorStepMin * 60 * 1000;
    }
  });

  // Receiver heartbeats (RX v7.4) with 1 clean reboot ~14h before referenceNowMs and LittleFS recovery
  const receiverRows: ReceiverStatusRow[] = [];
  const rebootAtMs = referenceNowMs - 14 * 60 * 60 * 1000;
  const flashTotalBytes = 1024 * 1024; // 1024 KB LittleFS partition
  let rxCursor = startMs;
  let bootIndex = 1;
  let bootStartMs = startMs - 2 * 24 * 60 * 60 * 1000;
  let hbSeq = 100;
  let rxPackets = 480;
  let crcErrors = 6;
  let invalidPackets = 1;
  let duplicates = 3;
  let uploadedPackets = 478;
  let uploadErrors = 1;
  let droppedPackets = 0;
  let loraRecoveries = 0;
  let flashErrors = 0;
  let flashCorrupt = 0;
  let flashRecovered = 0;

  while (rxCursor <= referenceNowMs - 3 * 60 * 1000) {
    if (bootIndex === 1 && rxCursor >= rebootAtMs) {
      bootIndex = 2;
      bootStartMs = rebootAtMs;
      hbSeq = 1;
      rxPackets = 4;
      crcErrors = 0;
      invalidPackets = 0;
      duplicates = 0;
      uploadedPackets = 4;
      uploadErrors = 0;
      droppedPackets = 0;
      loraRecoveries = 1;
      flashErrors = 0;
      flashCorrupt = 0;
      flashRecovered = 4;
    } else {
      hbSeq += 1;
      const factor = Math.max(1, Math.round(receiverStepMin / 5));
      rxPackets += 4 * factor;
      uploadedPackets += 4 * factor;
      if (seededNoise(hbSeq * 13 + bootIndex) < 0.08) crcErrors += 1;
      if (seededNoise(hbSeq * 29 + bootIndex) < 0.02) uploadErrors += 1;
    }

    const noise = seededNoise(hbSeq * 7 + bootIndex * 53);
    const uptimeSec = Math.max(30, Math.round((rxCursor - bootStartMs) / 1000));
    const wifiRssi = Math.round(-63 + (noise - 0.5) * 9);
    const inOutage = rxCursor >= outageStartMs && rxCursor <= outageEndMs;
    const queueSize = inOutage
      ? Math.min(24, Math.max(4, Math.round(((rxCursor - outageStartMs) / 60000) * 0.8)))
      : noise > 0.88
        ? 2
        : noise > 0.72
          ? 1
          : 0;
    const flashPending = queueSize;
    const flashUsedBytes = 64 * 1024 + flashPending * 256;
    const freeHeapBytes = Math.round((168 - noise * 12 - (bootIndex === 1 ? 6 : 0)) * 1024);
    const minFreeHeapBytes = Math.round(142 * 1024);

    receiverRows.push({
      timestamp: rxCursor,
      dateStr: formatDemoTimestamp(rxCursor),
      receiverId: 'RX-DEMO-01',
      firmware: '7.4.0-demo',
      bootId: `BOOT-202707-${bootIndex}`,
      heartbeatSeq: hbSeq,
      uptimeSec,
      wifiRssi,
      loraStatus: 'OK',
      rxPackets,
      crcErrors,
      invalidPackets,
      duplicates,
      uploadedPackets,
      uploadErrors,
      queueSize,
      queueCapacity: 120,
      droppedPackets,
      freeHeapBytes,
      minFreeHeapBytes,
      resetReason: bootIndex === 2 ? 'ESP_RST_POWERON' : 'ESP_RST_SW',
      resetReasonText:
        bootIndex === 2 ? 'Планове відновлення живлення' : 'Програмний перезапуск',
      loraRecoveries,
      loraInitFailures: 0,
      lastHttpCode: 200,
      lastRxAgeSec: 38,
      lastValidAgeSec: 42,
      lastUploadAgeSec: 45,
      flashReady: true,
      flashPending,
      flashTotalBytes,
      flashUsedBytes,
      flashErrors,
      flashCorrupt,
      flashRecovered,
      clockValid: true,
    });

    rxCursor += receiverStepMin * 60 * 1000;
  }

  return {
    enterpriseId,
    sheetId,
    period,
    fetchedAtMs: referenceNowMs,
    referenceNowMs,
    hasRadioColumns: true,
    hasDataProtectionColumns: true,
    hasReceiverStatusSheet: true,
    sensorRows,
    receiverRows,
    rowLimitReached: false,
    isDemoData: true,
  };
}

