import { describe, expect, it } from 'vitest';
import type { ReceiverStatusRow, SensorDiagnosticRow } from '../types/diagnostics';
import {
  analyzeStationPackets,
  buildReceiverDiagnosticsSummaries,
  buildStationChartSeries,
  buildStationDiagnosticsSummaries,
  classifyHeartbeatFreshness,
  computeAutonomousReserve,
  computeBootAwareDeltas,
  computeDeliveryDelaySummary,
  evaluateLoraQuality,
  formatDelaySeconds,
  formatReserveDuration,
  generateDiagnosticAlerts,
} from './diagnosticsEngine';
import {
  buildDemoDiagnosticsDataset,
  parseReceiverStatusGvizTable,
  parseSensorDiagnosticsGvizTable,
} from '../services/diagnosticsService';
import { pivotRawSheetRows } from '../services/googleSheetsService';

const BASE_NOW = new Date(2026, 5, 15, 12, 0, 0).getTime();

function makeReceiverRow(overrides: Partial<ReceiverStatusRow> = {}): ReceiverStatusRow {
  return {
    timestamp: BASE_NOW - 3 * 60 * 1000,
    dateStr: '15.06.2026 11:57:00',
    receiverId: 'RX-01',
    firmware: '2.4.0',
    bootId: 'BOOT-A',
    heartbeatSeq: 10,
    uptimeSec: 3600,
    wifiRssi: -64,
    loraStatus: 'OK',
    rxPackets: 100,
    crcErrors: 2,
    invalidPackets: 0,
    duplicates: 1,
    uploadedPackets: 100,
    uploadErrors: 0,
    queueSize: 0,
    queueCapacity: 100,
    droppedPackets: 0,
    freeHeapBytes: 170 * 1024,
    minFreeHeapBytes: 150 * 1024,
    resetReason: 'ESP_RST_POWERON',
    resetReasonText: 'Power-on reset',
    loraRecoveries: 0,
    loraInitFailures: 0,
    lastHttpCode: 200,
    lastRxAgeSec: 25,
    lastValidAgeSec: 25,
    lastUploadAgeSec: 30,
    // Legacy defaults: RX v7.4 fields absent -> strictly null
    flashReady: null,
    flashPending: null,
    flashTotalBytes: null,
    flashUsedBytes: null,
    flashErrors: null,
    flashCorrupt: null,
    flashRecovered: null,
    clockValid: null,
    ...overrides,
  };
}

function makeSensorRow(overrides: Partial<SensorDiagnosticRow> = {}): SensorDiagnosticRow {
  return {
    timestamp: BASE_NOW - 5 * 60 * 1000,
    dateStr: '15.06.2026 11:55:00',
    sensorId: '1',
    sensorKey: 'Датчик вологості №1',
    rawMoisture: 850,
    temperature: 22,
    legacyBattery: null,
    voltage: 4.18,
    rssi: -92,
    snr: 7.5,
    packetId: null,
    uploadedAtTs: null,
    uploadedAtStr: null,
    receiverId: null,
    timeQuality: null,
    ...overrides,
  };
}

describe('Technical Diagnostics Engine (Legacy + RX v7.4 Data Protection)', () => {
  it('classifies Heartbeat freshness thresholds accurately (<=10m, 10..20m, >20m, none)', () => {
    expect(classifyHeartbeatFreshness(BASE_NOW - 5 * 60000, BASE_NOW).status).toBe('fresh');
    expect(classifyHeartbeatFreshness(BASE_NOW - 10 * 60000, BASE_NOW).status).toBe('fresh');
    expect(classifyHeartbeatFreshness(BASE_NOW - 15 * 60000, BASE_NOW).status).toBe('delayed');
    expect(classifyHeartbeatFreshness(BASE_NOW - 20 * 60000, BASE_NOW).status).toBe('delayed');
    expect(classifyHeartbeatFreshness(BASE_NOW - 25 * 60000, BASE_NOW).status).toBe('offline');
    expect(classifyHeartbeatFreshness(null, BASE_NOW).status).toBe('no_data');
  });

  it('computes cumulative counter deltas within boot_id and handles reboot resets cleanly', () => {
    const rows: ReceiverStatusRow[] = [
      makeReceiverRow({
        timestamp: BASE_NOW - 30 * 60000,
        bootId: 'BOOT-1',
        uptimeSec: 5000,
        rxPackets: 200,
        uploadedPackets: 198,
        crcErrors: 4,
        uploadErrors: 1,
        droppedPackets: 0,
      }),
      makeReceiverRow({
        timestamp: BASE_NOW - 20 * 60000,
        bootId: 'BOOT-1',
        uptimeSec: 5600,
        rxPackets: 212,
        uploadedPackets: 210,
        crcErrors: 5,
        uploadErrors: 2,
        droppedPackets: 0,
      }),
      // Reboot into BOOT-2: counters reset to small values
      makeReceiverRow({
        timestamp: BASE_NOW - 10 * 60000,
        bootId: 'BOOT-2',
        uptimeSec: 300,
        rxPackets: 6,
        uploadedPackets: 6,
        crcErrors: 1,
        uploadErrors: 0,
        droppedPackets: 2,
        loraRecoveries: 1,
      }),
      makeReceiverRow({
        timestamp: BASE_NOW - 2 * 60000,
        bootId: 'BOOT-2',
        uptimeSec: 780,
        rxPackets: 14,
        uploadedPackets: 14,
        crcErrors: 1,
        uploadErrors: 1,
        droppedPackets: 2,
        loraRecoveries: 1,
      }),
    ];

    const deltas = computeBootAwareDeltas(rows);
    expect(deltas.rebootCount).toBe(1);
    expect(deltas.distinctBootIds).toEqual(['BOOT-1', 'BOOT-2']);
    expect(deltas.rxPackets).toBe(26);
    expect(deltas.uploadedPackets).toBe(26);
    expect(deltas.crcErrors).toBe(2);
    expect(deltas.uploadErrors).toBe(2);
    expect(deltas.droppedPackets).toBe(2);
    expect(deltas.loraRecoveries).toBe(1);
  });

  it('tolerates random jitter around 5-minute intervals and estimates approximate losses only for real gaps', () => {
    const jitteredOffsetsMin = [0, 4.3, 10.2, 17.0, 21.1, 28.3];
    const jitteredTs = jitteredOffsetsMin.map((m) => BASE_NOW - (30 - m) * 60000);
    const cleanStats = analyzeStationPackets(jitteredTs);
    expect(cleanStats.estimatedMissedPackets).toBe(0);
    expect(cleanStats.estimatedLossPct).toBe(0);

    const gappedOffsetsMin = [0, 5.1, 20.3, 25.0, 35.2, 40.1];
    const gappedTs = gappedOffsetsMin.map((m) => BASE_NOW - (45 - m) * 60000);
    const gappedStats = analyzeStationPackets(gappedTs);
    expect(gappedStats.estimatedMissedPackets).toBe(3);
    expect(gappedStats.estimatedLossPct).toBeGreaterThan(25);
    expect(gappedStats.estimatedLossPct).toBeLessThan(40);
  });

  // Scenario 1 & Scenario 9: Legacy receiver without new columns + missing receiver_status sheet
  it('Scenario 1 & 9: handles legacy 6-col data and 27-col receiver_status without false alerts or null coercion, and rejects GViz fallback sheet', () => {
    const legacyDataGviz = {
      table: {
        cols: [
          { id: 'A', label: 'Date' },
          { id: 'B', label: 'Sensor_ID' },
          { id: 'C', label: 'Moisture' },
          { id: 'D', label: 'Temperature' },
          { id: 'E', label: 'Battery' },
          { id: 'F', label: 'Voltage' },
        ],
        rows: [
          {
            c: [
              { v: 'Date(2026,5,15,11,55,0)', f: '15.06.2026 11:55:00' },
              { v: '1', f: '1' },
              { v: 820 },
              { v: 22.5 },
              { v: 88 },
              { v: 4.35 },
            ],
          },
        ],
      },
    };

    const parsedLegacy = parseSensorDiagnosticsGvizTable(legacyDataGviz);
    expect(parsedLegacy.hasRadioColumns).toBe(false);
    expect(parsedLegacy.hasDataProtectionColumns).toBe(false);
    expect(parsedLegacy.rows).toHaveLength(1);
    expect(parsedLegacy.rows[0].rssi).toBeNull();
    expect(parsedLegacy.rows[0].snr).toBeNull();
    expect(parsedLegacy.rows[0].packetId).toBeNull();
    expect(parsedLegacy.rows[0].uploadedAtTs).toBeNull();
    expect(parsedLegacy.rows[0].receiverId).toBeNull();
    expect(parsedLegacy.rows[0].timeQuality).toBeNull();
    expect(parsedLegacy.rows[0].voltage).toBe(4.35);

    // Scenario 9: GViz returns the 6-column `data` tab when `receiver_status` does not exist
    const falseReceiverParse = parseReceiverStatusGvizTable(legacyDataGviz);
    expect(falseReceiverParse.validSheet).toBe(false);
    expect(falseReceiverParse.rows).toHaveLength(0);

    // Legacy 27-col receiver_status keeps all 8 RX v7.4 fields strictly null (never 0 or false)
    const rxHeaders27 = [
      'date', 'receiver_id', 'firmware', 'boot_id', 'heartbeat_seq', 'uptime',
      'wifi_rssi', 'lora_status', 'rx_packets', 'crc_errors', 'invalid_packets',
      'duplicates', 'uploaded_packets', 'upload_errors', 'queue_size',
      'queue_capacity', 'dropped_packets', 'free_heap', 'min_free_heap',
      'reset_reason', 'reset_reason_text', 'lora_recoveries', 'lora_init_failures',
      'last_http_code', 'last_rx_age', 'last_valid_age', 'last_upload_age',
    ];
    const rxValues27 = [
      { v: 'Date(2026,5,15,11,58,0)', f: '15.06.2026 11:58:00' },
      { v: 'RX-LEGACY-01' },
      { v: '2.5.0' },
      { v: 'B42' },
      { v: 99 },
      { v: 7200 },
      { v: -68 },
      { v: 'OK' },
      { v: 320 },
      { v: 0 },
      { v: 0 },
      { v: 0 },
      { v: 320 },
      { v: 0 },
      { v: 2 },
      { v: 100 },
      { v: 0 },
      { v: 165888 },
      { v: 148480 },
      { v: 'ESP_RST_POWERON' },
      { v: 'Power-on reset' },
      { v: 0 },
      { v: 0 },
      { v: 200 },
      { v: 15 },
      { v: 18 },
      { v: 20 },
    ];
    const rxParsed27 = parseReceiverStatusGvizTable({
      table: {
        cols: rxHeaders27.map((h) => ({ id: h, label: h })),
        rows: [{ c: rxValues27 }],
      },
    });
    expect(rxParsed27.validSheet).toBe(true);
    expect(rxParsed27.rows).toHaveLength(1);
    const legacyRow = rxParsed27.rows[0];
    expect(legacyRow.flashReady).toBeNull();
    expect(legacyRow.flashPending).toBeNull();
    expect(legacyRow.flashTotalBytes).toBeNull();
    expect(legacyRow.flashUsedBytes).toBeNull();
    expect(legacyRow.flashErrors).toBeNull();
    expect(legacyRow.flashCorrupt).toBeNull();
    expect(legacyRow.flashRecovered).toBeNull();
    expect(legacyRow.clockValid).toBeNull();

    const receivers = buildReceiverDiagnosticsSummaries({
      rows: rxParsed27.rows,
      sensorRows: parsedLegacy.rows,
      activeSensorCount: 1,
      period: '24h',
      referenceNowMs: BASE_NOW,
    });
    expect(receivers[0].dataProtection.hasDataProtectionTelemetry).toBe(false);
    expect(receivers[0].dataProtection.flashReady).toBeNull();
    expect(receivers[0].dataProtection.clockValid).toBeNull();

    // Must produce ZERO false alerts on healthy legacy receiver
    const alerts = generateDiagnosticAlerts({
      receivers,
      stations: [],
      period: '24h',
      includeReceivers: true,
      hasReceiverStatusSheet: true,
    });
    expect(alerts).toHaveLength(0);
  });

  // Scenario 2: Normal RX v7.4 operation (all 12 data cols + all 35 receiver_status cols)
  it('Scenario 2: parses full RX v7.4 12-col data and 35-col receiver_status with zero alerts in normal operation', () => {
    const sensorV74Gviz = {
      table: {
        cols: [
          { id: 'A', label: 'date' },
          { id: 'B', label: 'sensor_id' },
          { id: 'C', label: 'raw' },
          { id: 'D', label: 'temp' },
          { id: 'E', label: 'battery' },
          { id: 'F', label: 'voltage' },
          { id: 'G', label: 'rssi' },
          { id: 'H', label: 'snr' },
          { id: 'I', label: 'packet_id' },
          { id: 'J', label: 'uploaded_at' },
          { id: 'K', label: 'receiver_id' },
          { id: 'L', label: 'time_quality' },
        ],
        rows: [
          {
            c: [
              { v: 'Date(2026,5,15,11,50,0)', f: '15.06.2026 11:50:00' },
              { v: '1', f: '1' },
              { v: 910 },
              { v: 24.1 },
              { v: 85 },
              { v: 4.29 },
              { v: -88 },
              { v: 8.0 },
              { v: 'PKT-1001' },
              { v: 'Date(2026,5,15,11,50,4)', f: '15.06.2026 11:50:04' },
              { v: 'RX-V74-01' },
              { v: 'receiver_clock' },
            ],
          },
          {
            c: [
              { v: 'Date(2026,5,15,11,55,0)', f: '15.06.2026 11:55:00' },
              { v: '1', f: '1' },
              { v: 912 },
              { v: 24.2 },
              { v: 85 },
              { v: 4.28 },
              { v: -89 },
              { v: 7.5 },
              { v: 'PKT-1002' },
              { v: 'Date(2026,5,15,11,55,3)', f: '15.06.2026 11:55:03' },
              { v: 'RX-V74-01' },
              { v: 'receiver_clock' },
            ],
          },
        ],
      },
    };
    const parsedData = parseSensorDiagnosticsGvizTable(sensorV74Gviz);
    expect(parsedData.hasRadioColumns).toBe(true);
    expect(parsedData.hasDataProtectionColumns).toBe(true);
    expect(parsedData.rows).toHaveLength(2);
    expect(parsedData.rows[0].packetId).toBe('PKT-1001');
    expect(parsedData.rows[0].receiverId).toBe('RX-V74-01');
    expect(parsedData.rows[0].timeQuality).toBe('receiver_clock');
    expect(parsedData.rows[0].uploadedAtTs).toBeGreaterThan(parsedData.rows[0].timestamp!);

    const rxHeaders35 = [
      'date', 'receiver_id', 'firmware', 'boot_id', 'heartbeat_seq', 'uptime',
      'wifi_rssi', 'lora_status', 'rx_packets', 'crc_errors', 'invalid_packets',
      'duplicates', 'uploaded_packets', 'upload_errors', 'queue_size',
      'queue_capacity', 'dropped_packets', 'free_heap', 'min_free_heap',
      'reset_reason', 'reset_reason_text', 'lora_recoveries', 'lora_init_failures',
      'last_http_code', 'last_rx_age', 'last_valid_age', 'last_upload_age',
      'flash_ready', 'flash_pending', 'flash_total_bytes', 'flash_used_bytes',
      'flash_errors', 'flash_corrupt', 'flash_recovered', 'clock_valid',
    ];
    const rxValues35 = [
      { v: 'Date(2026,5,15,11,58,0)', f: '15.06.2026 11:58:00' },
      { v: 'RX-V74-01' },
      { v: '7.4.0' },
      { v: 'B74' },
      { v: 120 },
      { v: 86400 },
      { v: -62 },
      { v: 'OK' },
      { v: 500 },
      { v: 1 },
      { v: 0 },
      { v: 0 },
      { v: 500 },
      { v: 0 },
      { v: 0 },
      { v: 200 },
      { v: 0 },
      { v: 174080 },
      { v: 158720 },
      { v: 'ESP_RST_POWERON' },
      { v: 'Power-on reset' },
      { v: 0 },
      { v: 0 },
      { v: 200 },
      { v: 10 },
      { v: 10 },
      { v: 12 },
      { v: true },
      { v: 0 },
      { v: 524288 },
      { v: 24576 },
      { v: 0 },
      { v: 0 },
      { v: 0 },
      { v: true },
    ];
    const parsedRx = parseReceiverStatusGvizTable({
      table: {
        cols: rxHeaders35.map((h) => ({ id: h, label: h })),
        rows: [{ c: rxValues35 }],
      },
    });
    expect(parsedRx.validSheet).toBe(true);
    expect(parsedRx.rows[0].flashReady).toBe(true);
    expect(parsedRx.rows[0].flashTotalBytes).toBe(524288);
    expect(parsedRx.rows[0].flashUsedBytes).toBe(24576);
    expect(parsedRx.rows[0].clockValid).toBe(true);

    const summaries = buildReceiverDiagnosticsSummaries({
      rows: parsedRx.rows,
      sensorRows: parsedData.rows,
      activeSensorCount: 1,
      period: '24h',
      referenceNowMs: BASE_NOW,
    });
    expect(summaries[0].dataProtection.hasDataProtectionTelemetry).toBe(true);
    expect(summaries[0].dataProtection.deliveryDelay.hasData).toBe(true);
    expect(summaries[0].dataProtection.deliveryDelay.latestDelaySec).toBe(3);
    expect(summaries[0].dataProtection.deliveryDelay.delayedOver60sCount).toBe(0);

    const alerts = generateDiagnosticAlerts({
      receivers: summaries,
      stations: [],
      period: '24h',
      includeReceivers: true,
      hasReceiverStatusSheet: true,
    });
    expect(alerts).toHaveLength(0);
  });

  // Scenario 3: Packet accumulation during internet outage (queue & flash thresholds + autonomous reserve)
  it('Scenario 3: evaluates queue (50%/85%) and LittleFS (70%/90%) thresholds and autonomous buffering reserve', () => {
    const warnRows = [
      makeReceiverRow({
        timestamp: BASE_NOW - 60 * 60000,
        rxPackets: 100,
        queueSize: 10,
        queueCapacity: 200,
        flashReady: true,
        flashPending: 10,
        flashTotalBytes: 512 * 1024,
        flashUsedBytes: 100 * 1024,
        clockValid: true,
      }),
      makeReceiverRow({
        timestamp: BASE_NOW - 2 * 60000,
        rxPackets: 160, // +60 packets over 58 min => ~1.034 pkt/min
        queueSize: 110, // 55% -> warning (>=50%, <85%)
        queueCapacity: 200,
        flashReady: true,
        flashPending: 110,
        flashTotalBytes: 512 * 1024,
        flashUsedBytes: 380 * 1024, // 74.2% -> warning (>=70%, <90%)
        clockValid: true,
      }),
    ];

    const warnSummary = buildReceiverDiagnosticsSummaries({
      rows: warnRows,
      period: '24h',
      referenceNowMs: BASE_NOW,
    })[0];

    expect(warnSummary.queueFillPct).toBeCloseTo(55, 1);
    expect(warnSummary.dataProtection.flashFillPct).toBeCloseTo(74.2, 1);
    expect(warnSummary.dataProtection.reserve.rateSource).toBe('actual_receiver');
    expect(warnSummary.dataProtection.reserve.isEstimated).toBe(false);
    expect(warnSummary.dataProtection.reserve.reserveMinutes).toBeGreaterThan(20);
    expect(formatReserveDuration(warnSummary.dataProtection.reserve.reserveMinutes, false)).not.toBe('Недостатньо даних');

    const warnAlerts = generateDiagnosticAlerts({
      receivers: [warnSummary],
      stations: [],
      period: '24h',
      includeReceivers: true,
      hasReceiverStatusSheet: true,
    });
    const queueWarn = warnAlerts.find((a) => a.code === 'receiver_queue_accumulating');
    const flashWarn = warnAlerts.find((a) => a.code === 'receiver_flash_usage_high');
    expect(queueWarn?.severity).toBe('warning');
    expect(flashWarn?.severity).toBe('warning');

    // Escalate to critical thresholds (>=85% queue, >=90% flash)
    const critSummary = buildReceiverDiagnosticsSummaries({
      rows: [
        warnRows[0],
        makeReceiverRow({
          timestamp: BASE_NOW - 1 * 60000,
          rxPackets: 180,
          queueSize: 176, // 88% -> critical
          queueCapacity: 200,
          flashReady: true,
          flashPending: 176,
          flashTotalBytes: 512 * 1024,
          flashUsedBytes: 472 * 1024, // 92.2% -> critical
          clockValid: true,
        }),
      ],
      period: '24h',
      referenceNowMs: BASE_NOW,
    })[0];

    const critAlerts = generateDiagnosticAlerts({
      receivers: [critSummary],
      stations: [],
      period: '24h',
      includeReceivers: true,
      hasReceiverStatusSheet: true,
    });
    expect(critAlerts.find((a) => a.code === 'receiver_queue_accumulating')?.severity).toBe('critical');
    expect(critAlerts.find((a) => a.code === 'receiver_flash_usage_high')?.severity).toBe('critical');

    // Nominal 5-minute fallback when no actual traffic span exists, and insufficient when sensors = 0
    const singleRow = makeReceiverRow({ queueSize: 20, queueCapacity: 200 });
    const nominalReserve = computeAutonomousReserve({
      latestRow: singleRow,
      periodRows: [singleRow],
      periodDeltas: computeBootAwareDeltas([singleRow]),
      associatedSensorRows: [],
      activeSensorCount: 3, // 3/5 = 0.6 pkt/min => (180 / 0.6) = 300 min
    });
    expect(nominalReserve.rateSource).toBe('nominal_5min');
    expect(nominalReserve.isEstimated).toBe(true);
    expect(nominalReserve.reserveMinutes).toBeCloseTo(300, 0);

    const insufficientReserve = computeAutonomousReserve({
      latestRow: singleRow,
      periodRows: [singleRow],
      periodDeltas: computeBootAwareDeltas([singleRow]),
      associatedSensorRows: [],
      activeSensorCount: 0,
    });
    expect(insufficientReserve.reserveMinutes).toBeNull();
    expect(formatReserveDuration(insufficientReserve.reserveMinutes, false)).toBe('Недостатньо даних');
  });

  // Scenario 4: Buffered packet catch-up upload after reconnection + strict `unknown` exclusion
  it('Scenario 4: calculates catch-up delivery delay stats, includes reconstructed rows, and strictly excludes time_quality=unknown from delay & live moisture', () => {
    const sensorRows: SensorDiagnosticRow[] = [
      makeSensorRow({
        timestamp: BASE_NOW - 30 * 60000,
        uploadedAtTs: BASE_NOW - 29 * 60000 - 55 * 1000, // 5s delay
        timeQuality: 'receiver_clock',
        receiverId: 'RX-01',
      }),
      makeSensorRow({
        timestamp: BASE_NOW - 25 * 60000,
        uploadedAtTs: BASE_NOW - 10 * 60000, // 900s (15m) catch-up delay
        timeQuality: 'reconstructed',
        receiverId: 'RX-01',
      }),
      makeSensorRow({
        timestamp: BASE_NOW - 20 * 60000,
        uploadedAtTs: BASE_NOW - 9 * 60000, // 660s (11m) catch-up delay
        timeQuality: 'reconstructed',
        receiverId: 'RX-01',
      }),
      makeSensorRow({
        timestamp: BASE_NOW - 5 * 60000,
        uploadedAtTs: BASE_NOW - 5 * 60000 + 4000, // 4s latest delay (back online)
        timeQuality: 'receiver_clock',
        receiverId: 'RX-01',
      }),
      // Unknown time_quality row MUST be excluded from delivery delay, station freshness, and moisture state!
      makeSensorRow({
        timestamp: null,
        dateStr: '',
        uploadedAtTs: BASE_NOW - 1 * 60000,
        uploadedAtStr: '15.06.2026 11:59:00',
        timeQuality: 'unknown',
        receiverId: 'RX-01',
        rawMoisture: 9999,
      }),
    ];

    const delay = computeDeliveryDelaySummary(sensorRows);
    expect(delay.hasData).toBe(true);
    expect(delay.validSampleCount).toBe(4);
    expect(delay.excludedUnknownCount).toBe(1);
    expect(delay.latestDelaySec).toBe(4);
    expect(delay.maxDelaySec).toBe(900);
    expect(delay.delayedOver60sCount).toBe(2);
    expect(formatDelaySeconds(delay.maxDelaySec, false)).toContain('15 хв');

    // Station summary excludes unknown-time row from packetCountInPeriod and reports unknownTimePacketCount
    const stationSummary = buildStationDiagnosticsSummaries({
      rows: sensorRows,
      sensorColumns: ['Датчик вологості №1'],
      sensorLabels: {},
      sensorCalibrations: {},
      period: '24h',
      referenceNowMs: BASE_NOW,
    })[0];
    expect(stationSummary.packetCountInPeriod).toBe(4);
    expect(stationSummary.unknownTimePacketCount).toBe(1);
    expect(stationSummary.lastMeasurementTs).toBe(BASE_NOW - 5 * 60000);

    // Chart deliveryDelaySeries excludes unknown rows
    const series = buildStationChartSeries({
      rows: sensorRows,
      sensorCalibrations: {},
      period: '24h',
      referenceNowMs: BASE_NOW,
    });
    expect(series.deliveryDelaySeries.length).toBeGreaterThan(0);

    // Live agronomic pivotRawSheetRows strictly skips time_quality === 'unknown'
    const pivoted = pivotRawSheetRows([
      {
        Дата: '15.06.2026 11:50:00',
        ID: '1',
        Вологість: 850,
        Температура: 22.1,
        Батарея: 85,
        Напруга: 4.2,
        time_quality: 'receiver_clock',
      },
      {
        Дата: '15.06.2026 11:55:00',
        ID: '1',
        Вологість: 845,
        Температура: 22.2,
        Батарея: 85,
        Напруга: 4.2,
        time_quality: 'reconstructed',
      },
      {
        Дата: '',
        ID: '1',
        Вологість: 100, // corrupted/unknown time row MUST NOT become live soil moisture
        Температура: 22.0,
        Батарея: 85,
        Напруга: 4.2,
        time_quality: 'unknown',
      },
    ]);
    expect(pivoted.wideData).toHaveLength(2);
    expect(pivoted.wideData[pivoted.wideData.length - 1]['Датчик вологості №1']).toBe(845);
  });

  // Scenario 5: Data recovery after reboot + no sticky alerts for historical flash errors/corrupt
  it('Scenario 5: tracks flash_recovered across boot_id and ignores pre-period historical flash_corrupt/flash_errors', () => {
    // Historical baseline already has flashCorrupt=3 and flashErrors=2, no new errors in period -> NO alert!
    const stableAfterOldErrRows = [
      makeReceiverRow({
        timestamp: BASE_NOW - 40 * 60000,
        bootId: 'B1',
        uptimeSec: 10000,
        flashReady: true,
        flashErrors: 2,
        flashCorrupt: 3,
        flashRecovered: 0,
        clockValid: true,
      }),
      makeReceiverRow({
        timestamp: BASE_NOW - 20 * 60000,
        bootId: 'B1',
        uptimeSec: 11200,
        flashReady: true,
        flashErrors: 2,
        flashCorrupt: 3,
        flashRecovered: 0,
        clockValid: true,
      }),
      // Clean reboot into B2 recovering 6 buffered packets, 0 new corrupt/errors
      makeReceiverRow({
        timestamp: BASE_NOW - 3 * 60000,
        bootId: 'B2',
        uptimeSec: 300,
        flashReady: true,
        flashErrors: 0,
        flashCorrupt: 0,
        flashRecovered: 6,
        clockValid: true,
      }),
    ];

    const summaryClean = buildReceiverDiagnosticsSummaries({
      rows: stableAfterOldErrRows,
      period: '24h',
      referenceNowMs: BASE_NOW,
    })[0];

    expect(summaryClean.periodDeltas.rebootCount).toBe(1);
    expect(summaryClean.dataProtection.periodFlashDeltas.flashRecovered).toBe(6);
    expect(summaryClean.dataProtection.periodFlashDeltas.flashCorrupt).toBe(0);
    expect(summaryClean.dataProtection.periodFlashDeltas.flashErrors).toBe(0);

    const noStickyAlerts = generateDiagnosticAlerts({
      receivers: [summaryClean],
      stations: [],
      period: '24h',
      includeReceivers: true,
      hasReceiverStatusSheet: true,
    });
    expect(noStickyAlerts.some((a) => a.code === 'receiver_flash_corrupt_new')).toBe(false);
    expect(noStickyAlerts.some((a) => a.code === 'receiver_flash_errors_new')).toBe(false);

    // New corrupt & error increments inside current boot trigger alerts
    const newFlashFaultRows = [
      ...stableAfterOldErrRows,
      makeReceiverRow({
        timestamp: BASE_NOW - 1 * 60000,
        bootId: 'B2',
        uptimeSec: 420,
        flashReady: true,
        flashErrors: 1,
        flashCorrupt: 2,
        flashRecovered: 6,
        clockValid: true,
      }),
    ];
    const summaryFault = buildReceiverDiagnosticsSummaries({
      rows: newFlashFaultRows,
      period: '24h',
      referenceNowMs: BASE_NOW,
    })[0];
    const faultAlerts = generateDiagnosticAlerts({
      receivers: [summaryFault],
      stations: [],
      period: '24h',
      includeReceivers: true,
      hasReceiverStatusSheet: true,
    });
    expect(faultAlerts.find((a) => a.code === 'receiver_flash_corrupt_new')?.severity).toBe('critical');
    expect(faultAlerts.find((a) => a.code === 'receiver_flash_errors_new')?.severity).toBe('warning');
  });

  // Scenario 6: Missing clock synchronization (>5m warning, >20m critical)
  it('Scenario 6: alerts on clock_valid=false after >5 min (warning) and >20 min (critical)', () => {
    // 3 min invalid -> no alert yet
    const shortInvalid = buildReceiverDiagnosticsSummaries({
      rows: [
        makeReceiverRow({ timestamp: BASE_NOW - 3 * 60000, uptimeSec: 180, clockValid: false, flashReady: true }),
      ],
      period: '24h',
      referenceNowMs: BASE_NOW,
    });
    expect(
      generateDiagnosticAlerts({
        receivers: shortInvalid,
        stations: [],
        period: '24h',
        includeReceivers: true,
        hasReceiverStatusSheet: true,
      }).some((a) => a.code === 'receiver_clock_invalid')
    ).toBe(false);

    // 10 min invalid -> warning
    const warnInvalid = buildReceiverDiagnosticsSummaries({
      rows: [
        makeReceiverRow({ timestamp: BASE_NOW - 15 * 60000, uptimeSec: 300, clockValid: true, flashReady: true }),
        makeReceiverRow({ timestamp: BASE_NOW - 10 * 60000, uptimeSec: 600, clockValid: false, flashReady: true }),
        makeReceiverRow({ timestamp: BASE_NOW - 2 * 60000, uptimeSec: 1080, clockValid: false, flashReady: true }),
      ],
      period: '24h',
      referenceNowMs: BASE_NOW,
    });
    const warnAlert = generateDiagnosticAlerts({
      receivers: warnInvalid,
      stations: [],
      period: '24h',
      includeReceivers: true,
      hasReceiverStatusSheet: true,
    }).find((a) => a.code === 'receiver_clock_invalid');
    expect(warnAlert?.severity).toBe('warning');

    // 25 min invalid -> critical
    const critInvalid = buildReceiverDiagnosticsSummaries({
      rows: [
        makeReceiverRow({ timestamp: BASE_NOW - 25 * 60000, uptimeSec: 300, clockValid: false, flashReady: true }),
        makeReceiverRow({ timestamp: BASE_NOW - 2 * 60000, uptimeSec: 1680, clockValid: false, flashReady: true }),
      ],
      period: '24h',
      referenceNowMs: BASE_NOW,
    });
    const critAlert = generateDiagnosticAlerts({
      receivers: critInvalid,
      stations: [],
      period: '24h',
      includeReceivers: true,
      hasReceiverStatusSheet: true,
    }).find((a) => a.code === 'receiver_clock_invalid');
    expect(critAlert?.severity).toBe('critical');
  });

  // Scenario 7 & Scenario 8: LittleFS initialization failure (flash_ready=false) and queue overflow (dropped_packets)
  it('Scenario 7 & 8: triggers critical alerts on flash_ready=false and new dropped_packets overflow', () => {
    const rows = [
      makeReceiverRow({
        timestamp: BASE_NOW - 15 * 60000,
        bootId: 'B1',
        droppedPackets: 0,
        flashReady: false,
        clockValid: true,
      }),
      makeReceiverRow({
        timestamp: BASE_NOW - 2 * 60000,
        bootId: 'B1',
        droppedPackets: 4,
        flashReady: false,
        clockValid: true,
      }),
    ];
    const receivers = buildReceiverDiagnosticsSummaries({
      rows,
      period: '24h',
      referenceNowMs: BASE_NOW,
    });
    const alerts = generateDiagnosticAlerts({
      receivers,
      stations: [],
      period: '24h',
      includeReceivers: true,
      hasReceiverStatusSheet: true,
    });
    expect(alerts.find((a) => a.code === 'receiver_flash_not_ready')?.severity).toBe('critical');
    expect(alerts.find((a) => a.code === 'receiver_buffer_overflow_loss')?.severity).toBe('critical');
  });

  it('evaluates composite LoRa quality and separates Confirmed Fact from Probable Cause on alerts', () => {
    expect(
      evaluateLoraQuality({
        avgRssi: -84,
        minRssi: -89,
        avgSnr: 8.5,
        minSnr: 6.0,
        estimatedLossPct: 2,
        isOffline: false,
      }).grade
    ).toBe('excellent');

    expect(
      evaluateLoraQuality({
        avgRssi: -119,
        minRssi: -124,
        avgSnr: -9.5,
        minSnr: -13,
        estimatedLossPct: 35,
        isOffline: false,
      }).grade
    ).toBe('weak');

    expect(
      evaluateLoraQuality({
        avgRssi: null,
        minRssi: null,
        avgSnr: null,
        minSnr: null,
        estimatedLossPct: 0,
        isOffline: false,
      }).grade
    ).toBe('no_radio_data');

    const rxRows: ReceiverStatusRow[] = [
      makeReceiverRow({
        timestamp: BASE_NOW - 80 * 60000,
        bootId: 'B1',
        queueSize: 10,
        droppedPackets: 0,
        uploadErrors: 0,
      }),
      makeReceiverRow({
        timestamp: BASE_NOW - 55 * 60000,
        bootId: 'B2',
        queueSize: 30,
        droppedPackets: 3,
        uploadErrors: 4,
      }),
      makeReceiverRow({
        timestamp: BASE_NOW - 35 * 60000,
        bootId: 'B3',
        queueSize: 55,
        queueCapacity: 100,
        droppedPackets: 5,
        uploadErrors: 6,
        lastHttpCode: 503,
      }),
    ];

    const receivers = buildReceiverDiagnosticsSummaries({
      rows: rxRows,
      period: '24h',
      referenceNowMs: BASE_NOW,
      verifiedBoundReceiverIds: ['RX-01'],
    });
    expect(receivers[0].isVerifiedBinding).toBe(true);
    expect(receivers[0].heartbeatStatus).toBe('offline');

    const stations = buildStationDiagnosticsSummaries({
      rows: [
        makeSensorRow({
          timestamp: BASE_NOW - 40 * 60000,
          dateStr: '15.06.2026 11:20:00',
          voltage: 4.18,
          rssi: -121,
          snr: -10.5,
        }),
      ],
      sensorColumns: ['Датчик вологості №1'],
      sensorLabels: { 'Датчик вологості №1': 'Поле Північ' },
      sensorCalibrations: { 'Датчик вологості №1': { batteryCorrection: 0.909 } },
      period: '24h',
      referenceNowMs: BASE_NOW,
    });
    expect(stations[0].battery.correctedVoltage).toBeCloseTo(4.18 * 0.909, 2);

    const alerts = generateDiagnosticAlerts({
      receivers,
      stations,
      period: '24h',
      includeReceivers: true,
      hasReceiverStatusSheet: true,
    });
    const codes = new Set(alerts.map((a) => a.code));
    expect(codes.has('receiver_no_heartbeat')).toBe(true);
    expect(codes.has('receiver_buffer_overflow_loss')).toBe(true);
    expect(codes.has('receiver_queue_accumulating')).toBe(true);
    expect(codes.has('receiver_upload_errors')).toBe(true);
    expect(codes.has('receiver_frequent_reboots')).toBe(true);
    expect(codes.has('station_no_measurements')).toBe(true);
    expect(codes.has('station_radio_degraded')).toBe(true);

    for (const alert of alerts) {
      expect(alert.confirmedFactUk.length).toBeGreaterThan(10);
      expect(alert.probableCauseUk.length).toBeGreaterThan(10);
    }
  });

  it('builds isolated RX v7.4 demo diagnostics dataset and chart series for 24h, 7d, and 30d', () => {
    for (const period of ['24h', '7d', '30d'] as const) {
      const ds = buildDemoDiagnosticsDataset('harvest-demo-farm', 'demo-sheet', period);
      expect(ds.isDemoData).toBe(true);
      expect(ds.hasRadioColumns).toBe(true);
      expect(ds.hasDataProtectionColumns).toBe(true);
      expect(ds.hasReceiverStatusSheet).toBe(true);
      expect(ds.sensorRows.length).toBeGreaterThan(20);
      expect(ds.receiverRows.length).toBeGreaterThan(10);

      const series = buildStationChartSeries({
        rows: ds.sensorRows,
        sensorCalibrations: {},
        period,
        referenceNowMs: ds.referenceNowMs,
      });
      expect(series.rssiSeries.length).toBeGreaterThan(5);
      expect(series.snrSeries.length).toBeGreaterThan(5);
      expect(series.voltageSeries.length).toBeGreaterThan(5);
      expect(series.intervalSeries.length).toBeGreaterThan(5);
      expect(series.deliveryDelaySeries.length).toBeGreaterThan(5);
    }
  });
});


describe('RX v7.5 Wi-Fi telemetry', () => {
  it('parses AJ–AR and preserves null fields for legacy rows', () => {
    const headers = [
      'date','receiver_id','firmware','boot_id','heartbeat_seq','uptime','wifi_rssi','lora_status',
      'rx_packets','crc_errors','invalid_packets','duplicates','uploaded_packets','upload_errors',
      'queue_size','queue_capacity','dropped_packets','free_heap','min_free_heap','reset_reason',
      'reset_reason_text','lora_recoveries','lora_init_failures','last_http_code','last_rx_age',
      'last_valid_age','last_upload_age','flash_ready','flash_pending','flash_total','flash_used',
      'flash_errors','flash_corrupt','flash_recovered','clock_valid',
      'wifi_ssid','wifi_bssid','wifi_channel','wifi_ip','wifi_gateway','wifi_reconnects',
      'wifi_bssid_changes','wifi_disconnects','wifi_last_disconnect_reason',
    ];
    const values = [
      '15.06.2026 11:57:00','RX-TEST','7.5','1',1,300,-70,1,10,0,0,0,10,0,0,256,0,
      150000,140000,1,'POWER_ON',0,0,200,5,5,5,1,0,1000000,16384,0,0,0,1,
      'Test Wi-Fi','00:11:22:33:44:55',7,'192.0.2.5','192.0.2.1',0,0,0,null,
    ];
    const parsed = parseReceiverStatusGvizTable({table:{
      cols:headers.map(label=>({label})),
      rows:[{c:values.slice(0,35).map(v=>({v}))},{c:values.map(v=>({v}))}],
    }});
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].wifiSsid).toBeNull();
    expect(parsed.rows[0].wifiDisconnects).toBeNull();
    expect(parsed.rows[1]).toMatchObject({wifiSsid:'Test Wi-Fi', wifiBssid:'00:11:22:33:44:55', wifiChannel:7, wifiDisconnects:0, wifiLastDisconnectReason:null});
  });
  it('counts observed increments across boot changes without counting pre-period totals', () => {
    const base = makeReceiverRow({timestamp:BASE_NOW-1800000, wifiSsid:'Test', wifiBssid:'00:11:22:33:44:55',wifiDisconnects:10,wifiReconnects:10,wifiBssidChanges:3});
    const second = {...base,timestamp:BASE_NOW-1200000,wifiDisconnects:12,wifiReconnects:12,wifiBssidChanges:4,wifiBssid:'00:11:22:33:44:56'};
    const third = {...second,timestamp:BASE_NOW-600000,bootId:'BOOT-B',wifiDisconnects:1,wifiReconnects:1,wifiBssidChanges:0};
    const rx = buildReceiverDiagnosticsSummaries({rows:[third,base,second],period:'24h',referenceNowMs:BASE_NOW})[0];
    expect(rx.wifiNetwork).toMatchObject({periodDisconnects:3,periodReconnects:3,periodBssidChanges:1,currentBootDisconnects:1});
    expect(rx.wifiNetwork?.events).toHaveLength(2);
    const single = buildReceiverDiagnosticsSummaries({rows:[base],period:'24h',referenceNowMs:BASE_NOW})[0];
    expect(single.wifiNetwork?.periodDisconnects).toBeNull();
    expect(single.wifiNetwork?.currentBootDisconnects).toBe(10);
  });
});
