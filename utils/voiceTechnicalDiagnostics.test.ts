import { describe, expect, it } from 'vitest';
import type {
  DiagnosticsDataset,
  ReceiverStatusRow,
  SensorDiagnosticRow,
} from '../types/diagnostics';
import {
  TECHNICAL_PRIORITY_RANK,
  TECHNICAL_VOICE_MESSAGE_CATALOG,
  buildVoiceTechnicalDiagnostics,
} from './voiceTechnicalDiagnostics';
import {
  buildVoiceStationSnapshots,
  generateFarmReport,
} from './voiceAgronomistReport';
import { buildDemoDiagnosticsDataset } from '../services/diagnosticsService';

const BASE_NOW = new Date(2026, 5, 15, 12, 0, 0).getTime();

function makeReceiverRow(overrides: Partial<ReceiverStatusRow> = {}): ReceiverStatusRow {
  return {
    timestamp: BASE_NOW - 3 * 60 * 1000,
    dateStr: '15.06.2026 11:57:00',
    receiverId: 'RX-01',
    firmware: '7.4.0',
    bootId: 'BOOT-A',
    heartbeatSeq: 12,
    uptimeSec: 7200,
    wifiRssi: -62,
    loraStatus: 'OK',
    rxPackets: 120,
    crcErrors: 1,
    invalidPackets: 0,
    duplicates: 0,
    uploadedPackets: 120,
    uploadErrors: 0,
    queueSize: 0,
    queueCapacity: 100,
    droppedPackets: 0,
    freeHeapBytes: 175 * 1024,
    minFreeHeapBytes: 155 * 1024,
    resetReason: 'ESP_RST_POWERON',
    resetReasonText: 'Power-on reset',
    loraRecoveries: 0,
    loraInitFailures: 0,
    lastHttpCode: 200,
    lastRxAgeSec: 25,
    lastValidAgeSec: 25,
    lastUploadAgeSec: 30,
    flashReady: true,
    flashPending: 0,
    flashTotalBytes: 1441792,
    flashUsedBytes: 144179,
    flashErrors: 0,
    flashCorrupt: 0,
    flashRecovered: 0,
    clockValid: true,
    ...overrides,
  };
}

function makeLegacyReceiverRow(overrides: Partial<ReceiverStatusRow> = {}): ReceiverStatusRow {
  return makeReceiverRow({
    firmware: '2.4.0',
    flashReady: null,
    flashPending: null,
    flashTotalBytes: null,
    flashUsedBytes: null,
    flashErrors: null,
    flashCorrupt: null,
    flashRecovered: null,
    clockValid: null,
    ...overrides,
  });
}

function makeSensorRow(overrides: Partial<SensorDiagnosticRow> = {}): SensorDiagnosticRow {
  const ts = overrides.timestamp !== undefined ? overrides.timestamp : BASE_NOW - 10 * 60 * 1000;
  return {
    timestamp: ts,
    dateStr: '15.06.2026 11:50:00',
    sensorId: '1',
    sensorKey: 'sensor_1',
    rawMoisture: 1650,
    temperature: 21.4,
    legacyBattery: null,
    voltage: 4.35,
    rssi: -82,
    snr: 8.5,
    packetId: 'PKT-1',
    uploadedAtTs: ts !== null ? ts + 3000 : BASE_NOW - 10 * 60 * 1000,
    uploadedAtStr: '15.06.2026 11:50:03',
    receiverId: 'RX-01',
    timeQuality: 'receiver_clock',
    ...overrides,
  };
}

function makeDataset(params: {
  sensorRows?: SensorDiagnosticRow[];
  receiverRows?: ReceiverStatusRow[];
  hasReceiverStatusSheet?: boolean;
  referenceNowMs?: number;
}): DiagnosticsDataset {
  const referenceNowMs = params.referenceNowMs ?? BASE_NOW;
  const receiverRows = params.receiverRows ?? [];
  const sensorRows = params.sensorRows ?? [];
  return {
    enterpriseId: 'ent-test',
    sheetId: 'sheet-test',
    period: '24h',
    fetchedAtMs: referenceNowMs,
    referenceNowMs,
    hasRadioColumns: sensorRows.some((r) => r.rssi !== null || r.snr !== null),
    hasDataProtectionColumns:
      receiverRows.some(
        (r) =>
          r.flashReady !== null ||
          r.flashPending !== null ||
          r.flashTotalBytes !== null ||
          r.clockValid !== null
      ) ||
      sensorRows.some((r) => r.timeQuality !== null || r.uploadedAtTs !== null),
    hasReceiverStatusSheet: params.hasReceiverStatusSheet ?? receiverRows.length > 0,
    sensorRows,
    receiverRows,
    rowLimitReached: false,
    isDemoData: false,
  };
}

describe('Voice Technical Diagnostics — 8 Core Scenarios & Guardrails', () => {
  it('1. Receiver offline: reports last confirmed contact, recommends power & internet check, never claims confirmed power-off', () => {
    const dataset = makeDataset({
      receiverRows: [
        makeReceiverRow({
          timestamp: BASE_NOW - 45 * 60 * 1000,
          dateStr: '15.06.2026 11:15:00',
        }),
      ],
      sensorRows: [
        makeSensorRow({ sensorKey: 'sensor_1', sensorId: '1', timestamp: BASE_NOW - 12 * 60 * 1000 }),
      ],
    });

    const diag = buildVoiceTechnicalDiagnostics({
      dataset,
      sensorColumns: ['sensor_1'],
      sensorLabels: { sensor_1: 'Поле №1' },
      isAdmin: true,
      lang: 'ua',
    });

    const rxOffline = diag.findings.find((f) => f.code === 'receiver_offline');
    expect(rxOffline).toBeDefined();
    expect(rxOffline?.priority).toBe('critical');
    expect(rxOffline?.confirmedFact).toContain('15.06.2026 11:15:00');
    expect(rxOffline?.recommendedAction).toMatch(/живлення|електроживлення/i);
    expect(rxOffline?.recommendedAction).toMatch(/Інтернет/i);
    // Guardrail: never claim receiver is definitely powered off or broken
    expect(rxOffline?.confirmedFact).not.toMatch(/вимкнений|вийшов з ладу/i);
    expect(rxOffline?.displayText).toContain('Підтверджений факт:');
    expect(rxOffline?.displayText).toContain('Ймовірна причина:');
    expect(rxOffline?.displayText).toContain('Рекомендована дія:');
    expect(diag.morningFindings.some((f) => f.code === 'receiver_offline')).toBe(true);
  });

  it('2. Root-cause grouping: when all stations (>=2) go offline simultaneously, reports ONE common-cause finding and suppresses per-station offline duplicates', () => {
    const oldTs = BASE_NOW - 120 * 60 * 1000;
    const dataset = makeDataset({
      receiverRows: [
        makeReceiverRow({
          timestamp: BASE_NOW - 40 * 60 * 1000,
          dateStr: '15.06.2026 11:20:00',
        }),
      ],
      sensorRows: [
        makeSensorRow({ sensorKey: 'sensor_1', sensorId: '1', timestamp: oldTs, dateStr: '15.06.2026 10:00:00' }),
        makeSensorRow({ sensorKey: 'sensor_2', sensorId: '2', timestamp: oldTs, dateStr: '15.06.2026 10:00:00' }),
        makeSensorRow({ sensorKey: 'sensor_3', sensorId: '3', timestamp: oldTs, dateStr: '15.06.2026 10:00:00' }),
      ],
    });

    const diag = buildVoiceTechnicalDiagnostics({
      dataset,
      sensorColumns: ['sensor_1', 'sensor_2', 'sensor_3'],
      sensorLabels: { sensor_1: 'Поле №1', sensor_2: 'Поле №2', sensor_3: 'Поле №3' },
      isAdmin: true,
      lang: 'ua',
    });

    expect(diag.findings.some((f) => f.code === 'all_stations_offline_common_cause')).toBe(true);
    expect(diag.findings.filter((f) => f.code === 'station_offline_local')).toHaveLength(0);
    // Common outage takes priority #1
    expect(diag.findings[0].priority).toBe('critical');
  });

  it('3. Local single station offline when receiver and peer stations work normally', () => {
    const dataset = makeDataset({
      receiverRows: [makeReceiverRow()],
      sensorRows: [
        makeSensorRow({ sensorKey: 'sensor_1', sensorId: '1', timestamp: BASE_NOW - 10 * 60 * 1000 }),
        makeSensorRow({
          sensorKey: 'sensor_2',
          sensorId: '2',
          timestamp: BASE_NOW - 180 * 60 * 1000,
          dateStr: '15.06.2026 09:00:00',
        }),
      ],
    });

    const diag = buildVoiceTechnicalDiagnostics({
      dataset,
      sensorColumns: ['sensor_1', 'sensor_2'],
      sensorLabels: { sensor_1: 'Поле №1', sensor_2: 'Поле №2 — Томат' },
      isAdmin: true,
      lang: 'ua',
    });

    const localOffline = diag.findings.find((f) => f.code === 'station_offline_local');
    expect(localOffline).toBeDefined();
    expect(localOffline?.targetId).toBe('sensor_2');
    expect(localOffline?.confirmedFact).toMatch(/інші станції|приймач/i);
    expect(localOffline?.recommendedAction).toMatch(/живлення|антен|радіо/i);
    expect(diag.findings.some((f) => f.code === 'all_stations_offline_common_cause')).toBe(false);
  });

  it('4. Radio degradation guardrail: single isolated weak packet does NOT trigger radio fault; sustained weak readings with gaps DO', () => {
    // 4a. Single isolated weak packet -> NO radio degradation alert
    const isolatedDataset = makeDataset({
      receiverRows: [makeReceiverRow()],
      sensorRows: [
        makeSensorRow({
          sensorKey: 'sensor_1',
          sensorId: '1',
          timestamp: BASE_NOW - 10 * 60 * 1000,
          rssi: -119,
          snr: -9.5,
        }),
      ],
    });

    const isolatedDiag = buildVoiceTechnicalDiagnostics({
      dataset: isolatedDataset,
      sensorColumns: ['sensor_1'],
      sensorLabels: { sensor_1: 'Поле №1' },
      isAdmin: true,
      lang: 'ua',
    });

    expect(isolatedDiag.findings.some((f) => f.code === 'station_radio_degraded')).toBe(false);

    // 4b. Sustained weak RSSI/SNR over multiple packets + gaps -> DOES trigger
    const sustainedDataset = makeDataset({
      receiverRows: [makeReceiverRow()],
      sensorRows: [
        makeSensorRow({ sensorKey: 'sensor_1', sensorId: '1', timestamp: BASE_NOW - 300 * 60 * 1000, rssi: -116, snr: -7.5 }),
        makeSensorRow({ sensorKey: 'sensor_1', sensorId: '1', timestamp: BASE_NOW - 180 * 60 * 1000, rssi: -118, snr: -8.0 }),
        makeSensorRow({ sensorKey: 'sensor_1', sensorId: '1', timestamp: BASE_NOW - 60 * 60 * 1000, rssi: -117, snr: -7.2 }),
        makeSensorRow({ sensorKey: 'sensor_1', sensorId: '1', timestamp: BASE_NOW - 15 * 60 * 1000, rssi: -119, snr: -8.5 }),
      ],
    });

    const sustainedDiag = buildVoiceTechnicalDiagnostics({
      dataset: sustainedDataset,
      sensorColumns: ['sensor_1'],
      sensorLabels: { sensor_1: 'Поле №1' },
      isAdmin: true,
      lang: 'ua',
    });

    const radioFinding = sustainedDiag.findings.find((f) => f.code === 'station_radio_degraded');
    expect(radioFinding).toBeDefined();
    expect(radioFinding?.confirmedFact).toContain('RSSI');
    expect(radioFinding?.confirmedFact).toContain('SNR');
    expect(sustainedDiag.stationReliabilityNotes['sensor_1']).toBeDefined();
  });

  it('5. Low battery uses corrected voltage/charge metrics and never fabricates time-to-empty', () => {
    const dataset = makeDataset({
      receiverRows: [makeReceiverRow()],
      sensorRows: [
        makeSensorRow({
          sensorKey: 'sensor_1',
          sensorId: '1',
          timestamp: BASE_NOW - 10 * 60 * 1000,
          voltage: 3.75, // corrected -0.36V = 3.39V -> critical/low
        }),
      ],
    });

    const diag = buildVoiceTechnicalDiagnostics({
      dataset,
      sensorColumns: ['sensor_1'],
      sensorLabels: { sensor_1: 'Поле №1' },
      isAdmin: true,
      lang: 'ua',
    });

    const battFinding = diag.findings.find(
      (f) => f.code === 'station_battery_critical' || f.code === 'station_battery_low'
    );
    expect(battFinding).toBeDefined();
    expect(battFinding?.confirmedFact).toContain('%');
    expect(battFinding?.recommendedAction).toMatch(/заряд|замін|обслуговування/i);
    // Guardrail: must NOT invent "залишилось N днів до розряду"
    expect(battFinding?.displayText).not.toMatch(/вистачить на|до повного розряду залишилось/i);
  });

  it('6. Queue accumulation: high queue (>=50%) reports count, % and reserve (not power backup); minor short queue is NOT a fault', () => {
    // 6a. Minor short queue (2 packets, 2% full) -> NOT a fault
    const minorQueueDataset = makeDataset({
      receiverRows: [
        makeReceiverRow({ queueSize: 2, queueCapacity: 100, flashPending: 2 }),
      ],
      sensorRows: [makeSensorRow()],
    });
    const minorDiag = buildVoiceTechnicalDiagnostics({
      dataset: minorQueueDataset,
      sensorColumns: ['sensor_1'],
      isAdmin: true,
      lang: 'ua',
    });
    expect(minorDiag.findings.some((f) => f.code === 'receiver_queue_accumulating')).toBe(false);
    expect(minorDiag.overallPriority).toBe('normal');

    // 6b. High queue (72 packets / 100 capacity = 72%) -> reported with reserve clarification
    const highQueueDataset = makeDataset({
      receiverRows: [
        makeReceiverRow({
          queueSize: 72,
          queueCapacity: 100,
          flashPending: 72,
          flashTotalBytes: 1441792,
          flashUsedBytes: 200000,
        }),
      ],
      sensorRows: [
        makeSensorRow({ timestamp: BASE_NOW - 90 * 60 * 1000 }),
        makeSensorRow({ timestamp: BASE_NOW - 60 * 60 * 1000 }),
        makeSensorRow({ timestamp: BASE_NOW - 30 * 60 * 1000 }),
        makeSensorRow({ timestamp: BASE_NOW - 10 * 60 * 1000 }),
      ],
    });
    const highDiag = buildVoiceTechnicalDiagnostics({
      dataset: highQueueDataset,
      sensorColumns: ['sensor_1'],
      isAdmin: true,
      lang: 'ua',
    });
    const queueFinding = highDiag.findings.find((f) => f.code === 'receiver_queue_accumulating');
    expect(queueFinding).toBeDefined();
    expect(queueFinding?.priority).toBe('attention');
    expect(queueFinding?.confirmedFact).toContain('72');
    expect(queueFinding?.confirmedFact).toMatch(/не є резервом електроживлення|не автономністю живлення/i);
  });

  it('7. Recovery after outage: reports confirmed recovered packets without claiming all data is saved when queue/drops remain', () => {
    const rxTs = BASE_NOW - 10 * 60 * 1000;
    const dataset = makeDataset({
      receiverRows: [
        makeReceiverRow({
          timestamp: BASE_NOW - 30 * 60 * 1000,
          bootId: 'BOOT-1',
          uptimeSec: 5000,
          flashRecovered: 0,
          droppedPackets: 0,
        }),
        makeReceiverRow({
          timestamp: BASE_NOW - 3 * 60 * 1000,
          bootId: 'BOOT-2',
          uptimeSec: 600,
          flashRecovered: 14,
          droppedPackets: 2,
          queueSize: 0,
        }),
      ],
      sensorRows: [
        makeSensorRow({
          timestamp: rxTs,
          uploadedAtTs: rxTs + 420 * 1000,
        }),
      ],
    });

    const diag = buildVoiceTechnicalDiagnostics({
      dataset,
      sensorColumns: ['sensor_1'],
      isAdmin: true,
      lang: 'ua',
    });

    const rec = diag.findings.find((f) => f.code === 'receiver_recovery_confirmed');
    expect(rec).toBeDefined();
    expect(rec?.isRecovery).toBe(true);
    expect(rec?.confirmedFact).toContain('14');
    // Guardrail: never claim "усі дані збережено"
    expect(rec?.displayText).not.toMatch(/усі дані збережено|всі дані гарантовано/i);
  });

  it('8. LittleFS errors: reports limited protection, never recommends auto-formatting, and suppresses historical pre-period errors', () => {
    // 8a. Active LittleFS not ready -> critical, NO auto-format recommendation
    const flashFailDataset = makeDataset({
      receiverRows: [
        makeReceiverRow({ flashReady: false, flashErrors: 1 }),
      ],
      sensorRows: [makeSensorRow()],
    });
    const flashFailDiag = buildVoiceTechnicalDiagnostics({
      dataset: flashFailDataset,
      sensorColumns: ['sensor_1'],
      isAdmin: true,
      lang: 'ua',
    });
    const lfsFinding = flashFailDiag.findings.find((f) => f.code === 'receiver_flash_not_ready');
    expect(lfsFinding).toBeDefined();
    expect(lfsFinding?.priority).toBe('critical');
    expect(lfsFinding?.confirmedFact).toMatch(/обмежен/i);
    expect(lfsFinding?.displayText).not.toMatch(/форматуват|відформатуйте/i);

    // 8b. Historical flash_errors = 3 that did NOT increase during the period -> NOT repeated as active fault
    const historicalOnlyDataset = makeDataset({
      receiverRows: [
        makeReceiverRow({
          timestamp: BASE_NOW - 60 * 60 * 1000,
          bootId: 'BOOT-A',
          uptimeSec: 3600,
          flashErrors: 3,
          flashCorrupt: 1,
        }),
        makeReceiverRow({
          timestamp: BASE_NOW - 3 * 60 * 1000,
          bootId: 'BOOT-A',
          uptimeSec: 7000,
          flashErrors: 3,
          flashCorrupt: 1,
        }),
      ],
      sensorRows: [makeSensorRow()],
    });
    const histDiag = buildVoiceTechnicalDiagnostics({
      dataset: historicalOnlyDataset,
      sensorColumns: ['sensor_1'],
      isAdmin: true,
      lang: 'ua',
    });
    expect(histDiag.findings.some((f) => f.code === 'receiver_flash_errors')).toBe(false);
    expect(histDiag.findings.some((f) => f.code === 'receiver_flash_corrupt')).toBe(false);
    expect(histDiag.overallPriority).toBe('normal');
  });

  it('9. Clock sync error & unknown time_quality: flags limited timestamp reliability and excludes unknown packets from live irrigation recommendations', () => {
    const dataset = makeDataset({
      receiverRows: [
        makeReceiverRow({
          timestamp: BASE_NOW - 25 * 60 * 1000,
          clockValid: false,
        }),
        makeReceiverRow({
          timestamp: BASE_NOW - 2 * 60 * 1000,
          clockValid: false,
        }),
      ],
      sensorRows: [
        makeSensorRow({
          sensorKey: 'sensor_1',
          sensorId: '1',
          timestamp: null,
          uploadedAtTs: BASE_NOW - 8 * 60 * 1000,
          timeQuality: 'unknown',
        }),
      ],
    });

    const diag = buildVoiceTechnicalDiagnostics({
      dataset,
      sensorColumns: ['sensor_1'],
      sensorLabels: { sensor_1: 'Поле №1' },
      isAdmin: true,
      lang: 'ua',
    });

    const clockFinding = diag.findings.find((f) => f.code === 'receiver_clock_invalid');
    expect(clockFinding).toBeDefined();
    expect(clockFinding?.priority).toBe('critical');
    expect(clockFinding?.affectsAgronomicReliability).toBe(true);
    expect(clockFinding?.displayText).toMatch(/невідомим часом|рекомендацій поливу/i);

    const unknownTimeFinding = diag.findings.find((f) => f.code === 'station_unknown_time_excluded');
    expect(unknownTimeFinding).toBeDefined();
    expect(diag.stationReliabilityNotes['sensor_1']).toMatch(/невідомим часом/i);
  });

  it('10. Legacy receiver without RX v7.4 columns produces zero false alerts and clean normal status', () => {
    const dataset = makeDataset({
      receiverRows: [
        makeLegacyReceiverRow({ timestamp: BASE_NOW - 30 * 60 * 1000 }),
        makeLegacyReceiverRow({ timestamp: BASE_NOW - 3 * 60 * 1000 }),
      ],
      sensorRows: [
        makeSensorRow({
          timestamp: BASE_NOW - 40 * 60 * 1000,
          packetId: null,
          uploadedAtTs: null,
          uploadedAtStr: null,
          receiverId: null,
          timeQuality: null,
        }),
        makeSensorRow({
          timestamp: BASE_NOW - 10 * 60 * 1000,
          packetId: null,
          uploadedAtTs: null,
          uploadedAtStr: null,
          receiverId: null,
          timeQuality: null,
        }),
      ],
    });

    const diag = buildVoiceTechnicalDiagnostics({
      dataset,
      sensorColumns: ['sensor_1'],
      isAdmin: true,
      lang: 'ua',
    });

    expect(diag.overallPriority).toBe('normal');
    expect(diag.counts.critical).toBe(0);
    expect(diag.counts.attention).toBe(0);
    expect(diag.findings).toHaveLength(1);
    expect(diag.findings[0].code).toBe('system_normal');
    expect(diag.summaryDisplayText).toMatch(/штатному режимі/i);
  });

  it('11. Access isolation: non-admin without verifiedBoundReceiverIds NEVER sees unbound receiver issues', () => {
    const dataset = makeDataset({
      receiverRows: [
        makeReceiverRow({
          receiverId: 'RX-OTHER-FARM',
          timestamp: BASE_NOW - 60 * 60 * 1000, // offline
          flashReady: false,
        }),
      ],
      sensorRows: [makeSensorRow()],
    });

    const diag = buildVoiceTechnicalDiagnostics({
      dataset,
      sensorColumns: ['sensor_1'],
      isAdmin: false,
      isDemoMode: false,
      verifiedBoundReceiverIds: [],
      lang: 'ua',
    });

    expect(diag.hasReceiverTelemetry).toBe(false);
    expect(diag.findings.some((f) => f.targetType === 'receiver')).toBe(false);
    expect(diag.overallPriority).toBe('normal');
  });

  it('12. Report integration (Morning, Agronomic Short/Detailed, Technical) + strict priority ordering + structured audio message IDs', () => {
    const demoDataset = buildDemoDiagnosticsDataset('demo-farm', 'demo-sheet', '24h');
    const latestPoint = {
      date: '15.06.2026 11:55',
      timestamp: demoDataset.referenceNowMs - 5 * 60 * 1000,
      sensor_1: 1850,
      raw_sensor_1: 1850,
      temp_sensor_1: 22.1,
      voltage_sensor_1: 3.95,
      sensor_2: 2450,
      raw_sensor_2: 2450,
      temp_sensor_2: 23.4,
      voltage_sensor_2: 3.85,
      sensor_3: 1550,
      raw_sensor_3: 1550,
      temp_sensor_3: 20.8,
      voltage_sensor_3: 3.9,
      sensor_4: 2680,
      raw_sensor_4: 2680,
      temp_sensor_4: 24.0,
      voltage_sensor_4: 3.18, // low battery
    };

    const snapshots = buildVoiceStationSnapshots({
      sensorColumns: ['sensor_1', 'sensor_2', 'sensor_3', 'sensor_4'],
      latestDataPoint: latestPoint,
      sensorLabels: {
        sensor_1: 'Поле №1 — Томат',
        sensor_2: 'Поле №2 — Перець',
        sensor_3: 'Поле №3 — Огірок',
        sensor_4: 'Поле №4 — Капуста',
      },
      lang: 'ua',
    });

    const techDiag = buildVoiceTechnicalDiagnostics({
      dataset: demoDataset,
      stationSnapshots: snapshots,
      sensorColumns: ['sensor_1', 'sensor_2', 'sensor_3', 'sensor_4'],
      sensorLabels: {
        sensor_1: 'Поле №1 — Томат',
        sensor_2: 'Поле №2 — Перець',
        sensor_3: 'Поле №3 — Огірок',
        sensor_4: 'Поле №4 — Капуста',
      },
      isDemoMode: true,
      lang: 'ua',
    });

    // Strict priority order: critical -> attention -> info -> normal
    for (let i = 1; i < techDiag.findings.length; i++) {
      expect(TECHNICAL_PRIORITY_RANK[techDiag.findings[i - 1].priority]).toBeLessThanOrEqual(
        TECHNICAL_PRIORITY_RANK[techDiag.findings[i].priority]
      );
    }

    // All structured messageIds exist in TECHNICAL_VOICE_MESSAGE_CATALOG
    expect(techDiag.messageIds.length).toBeGreaterThan(0);
    for (const id of techDiag.messageIds) {
      expect(TECHNICAL_VOICE_MESSAGE_CATALOG[id]).toBeDefined();
      expect(TECHNICAL_VOICE_MESSAGE_CATALOG[id].templateUk.length).toBeGreaterThan(10);
    }

    // Morning report: includes overview + ONLY important technical issues + priority stations
    const morningReport = generateFarmReport({
      enterpriseName: 'Демо-господарство',
      snapshots,
      mode: 'morning',
      lang: 'ua',
      technicalDiagnostics: techDiag,
    });
    expect(morningReport.summaryDisplayText).toContain('Ранковий звіт');
    expect(morningReport.stationReports).toHaveLength(4);
    expect(
      (morningReport.technicalFindings ?? []).every((f) => f.affectsAgronomicReliability)
    ).toBe(true);
    expect(morningReport.speechSegments.length).toBe(
      1 + (morningReport.technicalFindings?.length ?? 0) + morningReport.stationReports.length
    );

    // Agronomic report (detailed): preserves agronomic metrics + attaches per-plot reliability warning
    const detailedReport = generateFarmReport({
      enterpriseName: 'Демо-господарство',
      snapshots,
      mode: 'detailed',
      lang: 'ua',
      technicalDiagnostics: techDiag,
    });
    expect(detailedReport.summaryDisplayText).toContain('Детальний агрономічний звіт');
    expect(detailedReport.stationReports).toHaveLength(4);
    expect(detailedReport.audioSegments.length).toBeGreaterThan(0);

    // Technical report: focused solely on prioritized technical findings + confirmed recoveries
    const technicalReport = generateFarmReport({
      enterpriseName: 'Демо-господарство',
      snapshots,
      mode: 'technical',
      lang: 'ua',
      technicalDiagnostics: techDiag,
    });
    expect(technicalReport.summaryDisplayText).toContain('Технічний звіт');
    expect(technicalReport.stationReports).toHaveLength(0);
    expect((technicalReport.technicalFindings ?? []).length).toBeGreaterThan(0);
    expect(technicalReport.speechSegments.length).toBe(
      1 + (technicalReport.technicalFindings?.length ?? 0)
    );
  });

  it('13. Ukrainian grammar, numeral/case agreement, and clean screen-vs-speech separation across technical, morning, and agronomic reports', () => {
    const dataset = makeDataset({
      receiverRows: [
        makeReceiverRow({
          timestamp: BASE_NOW - 35 * 60 * 1000,
          bootId: 'BOOT-1',
          uptimeSec: 3600,
          flashErrors: 0,
          flashCorrupt: 0,
          uploadErrors: 0,
          droppedPackets: 0,
          clockValid: false,
        }),
        makeReceiverRow({
          timestamp: BASE_NOW - 2 * 60 * 1000,
          bootId: 'BOOT-2',
          uptimeSec: 900,
          wifiRssi: -88,
          queueSize: 72,
          queueCapacity: 100,
          flashPending: 21,
          flashErrors: 1,
          flashCorrupt: 2,
          uploadErrors: 3,
          droppedPackets: 2,
          clockValid: false,
          lastHttpCode: 503,
        }),
      ],
      sensorRows: [
        makeSensorRow({ sensorKey: 'sensor_1', sensorId: '1', timestamp: BASE_NOW - 180 * 60 * 1000, rssi: -116, snr: -7.5, voltage: 3.75 }),
        makeSensorRow({ sensorKey: 'sensor_1', sensorId: '1', timestamp: BASE_NOW - 60 * 60 * 1000, rssi: -118, snr: -8.2, voltage: 3.75 }),
        makeSensorRow({ sensorKey: 'sensor_1', sensorId: '1', timestamp: BASE_NOW - 10 * 60 * 1000, rssi: -119, snr: -8.5, voltage: 3.75 }),
      ],
    });

    const diag = buildVoiceTechnicalDiagnostics({
      dataset,
      sensorColumns: ['sensor_1'],
      sensorLabels: { sensor_1: 'Поле №1 — Томат' },
      isAdmin: true,
      lang: 'ua',
    });

    // Proper Ukrainian accusative & numeral agreement across findings
    expect(diag.summaryDisplayText).toContain('Технічна діагностика виявила:');
    expect(diag.findings.find((f) => f.code === 'receiver_flash_corrupt')?.confirmedFact).toContain('2 нові пошкоджені записи');
    expect(diag.findings.find((f) => f.code === 'receiver_flash_errors')?.confirmedFact).toContain('1 нову помилку');
    expect(diag.findings.find((f) => f.code === 'receiver_buffer_overflow')?.confirmedFact).toContain('2 пакети');
    expect(diag.findings.find((f) => f.code === 'receiver_queue_accumulating')?.confirmedFact).toContain('72 пакети із 100');
    expect(diag.findings.find((f) => f.code === 'receiver_queue_accumulating')?.confirmedFact).toContain('21 пакет у LittleFS');
    expect(diag.findings.find((f) => f.code === 'receiver_upload_errors')?.confirmedFact).toContain('3 помилки');

    const radio = diag.findings.find((f) => f.code === 'station_radio_degraded');
    expect(radio).toBeDefined();
    expect(radio?.confirmedFact).toContain('За 3 пакети:');
    expect(radio?.confirmedFact).toMatch(/SNR -8,\d dB/);
    // Speech version removes robotic labels and expands all abbreviations cleanly
    expect(radio?.speechText).not.toContain('Підтверджений факт:');
    expect(radio?.speechText).not.toContain('Рекомендована дія:');
    expect(radio?.speechText).not.toMatch(/\b(?:RSSI|SNR|dBm|dB|LoRa)\b/);
    expect(radio?.speechText).toContain('середній рівень сигналу');
    expect(radio?.speechText).toContain('середнє співвідношення сигнал-шум');

    const batt = diag.findings.find((f) => f.code === 'station_battery_critical' || f.code === 'station_battery_low');
    expect(batt?.confirmedFact).toContain('3,41 В');
    expect(batt?.speechText).toContain('напруга 3,41 вольта');

    // No raw technical acronyms/code tokens anywhere in any Ukrainian technical speechText
    for (const f of diag.findings) {
      expect(f.speechText).not.toMatch(
        /\b(?:dBm|dB|RSSI|SNR|Wi-Fi|LoRa|LittleFS|HTTP|NTP|ESP32|Heartbeat|uptime|flash_ready|clock_valid|time_quality)\b/
      );
      expect(f.speechText).not.toContain('Підтверджений факт:');
      expect(f.speechText).not.toContain('Рекомендована дія:');
    }

    // All three report types expose distinct display vs speech full texts
    const snapshots = buildVoiceStationSnapshots({
      sensorColumns: ['sensor_1'],
      latestDataPoint: {
        date: '15.06.2026 11:55',
        timestamp: BASE_NOW - 5 * 60 * 1000,
        sensor_1: 2450,
        raw_sensor_1: 2450,
        temp_sensor_1: 22.4,
        voltage_sensor_1: 3.75,
      },
      sensorLabels: { sensor_1: 'Поле №1 — Томат' },
      lang: 'ua',
    });

    const morning = generateFarmReport({
      enterpriseName: 'АгроТест',
      snapshots,
      mode: 'morning',
      lang: 'ua',
      technicalDiagnostics: diag,
    });
    const agronomic = generateFarmReport({
      enterpriseName: 'АгроТест',
      snapshots,
      mode: 'short',
      lang: 'ua',
      technicalDiagnostics: diag,
    });
    const technical = generateFarmReport({
      enterpriseName: 'АгроТест',
      snapshots,
      mode: 'technical',
      lang: 'ua',
      technicalDiagnostics: diag,
    });

    for (const rep of [morning, agronomic, technical]) {
      expect(rep.fullDisplayText.length).toBeGreaterThan(20);
      expect(rep.fullSpeechText.length).toBeGreaterThan(20);
      expect(rep.fullSpeechText).not.toEqual(rep.fullDisplayText);
      expect(rep.fullDisplayText).not.toMatch(/[—–]/);
      expect(rep.fullSpeechText).not.toMatch(/[—–]/);
      expect(rep.fullSpeechText).not.toMatch(
        /\b(?:dBm|dB|RSSI|SNR|Wi-Fi|LoRa|LittleFS|HTTP|NTP|ESP32|Heartbeat|uptime|flash_ready|clock_valid|time_quality)\b/
      );
    }
  });
});
