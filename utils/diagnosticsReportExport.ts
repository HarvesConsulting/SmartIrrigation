import type {
  DiagnosticAlert,
  DiagnosticsDataset,
  DiagnosticsPeriod,
  HeartbeatStatus,
  LoraQualityGrade,
  ReceiverDiagnosticsSummary,
  StationDiagnosticSummary,
  WifiQualityGrade,
} from '../types/diagnostics';
import {
  formatAgeMinutes,
  formatDelaySeconds,
  formatHeapKb,
  formatReserveDuration,
  formatUptime,
} from './diagnosticsEngine';
import { wifiDisconnectReasonLabel } from './wifiNetworkDiagnostics';

export type DiagnosticsReportFormat = 'html' | 'csv' | 'json';

export interface DiagnosticsReportInput {
  enterpriseName: string;
  enterpriseId: string;
  period: DiagnosticsPeriod;
  dataset: DiagnosticsDataset;
  /** Must already be filtered by farm-isolation visibility rules */
  visibleReceivers: ReceiverDiagnosticsSummary[];
  stations: StationDiagnosticSummary[];
  alerts: DiagnosticAlert[];
  isDemoMode: boolean;
  isEn: boolean;
  locale: string;
  generatedAtMs?: number;
}

const PERIOD_LABELS: Record<DiagnosticsPeriod, { uk: string; en: string }> = {
  '24h': { uk: '24 години', en: '24 hours' },
  '7d': { uk: '7 днів', en: '7 days' },
  '30d': { uk: '30 днів', en: '30 days' },
};

function getHeartbeatLabel(status: HeartbeatStatus, isEn: boolean): string {
  switch (status) {
    case 'fresh':
      return isEn ? 'Data up to date' : 'Дані актуальні';
    case 'delayed':
      return isEn ? 'Connection delay (10-20 min)' : 'Затримка зв’язку (10-20 хв)';
    case 'offline':
      return isEn ? 'No receiver connection (> 20 min)' : 'Зв’язок із приймачем відсутній (> 20 хв)';
    case 'no_data':
    default:
      return isEn ? 'No diagnostic data' : 'Немає діагностичних даних';
  }
}

function getLoraLabel(grade: LoraQualityGrade, isEn: boolean): string {
  switch (grade) {
    case 'excellent':
      return isEn ? 'Excellent' : 'Відмінний';
    case 'good':
      return isEn ? 'Good' : 'Добрий';
    case 'fair':
      return isEn ? 'Fair' : 'Задовільний';
    case 'weak':
      return isEn ? 'Weak' : 'Слабкий';
    case 'critical':
      return isEn ? 'Critical' : 'Критичний';
    case 'no_radio_data':
    default:
      return isEn ? 'No radio data' : 'Немає радіоданих';
  }
}

function getWifiLabel(grade: WifiQualityGrade, isEn: boolean): string {
  switch (grade) {
    case 'excellent':
      return isEn ? 'Excellent' : 'Відмінний';
    case 'good':
      return isEn ? 'Good' : 'Добрий';
    case 'fair':
      return isEn ? 'Fair' : 'Задовільний';
    case 'weak':
      return isEn ? 'Weak' : 'Слабкий';
    case 'critical':
      return isEn ? 'Critical' : 'Критичний';
    default:
      return isEn ? 'Unknown' : 'Невідомо';
  }
}

function formatAgeSec(sec: number | null, isEn: boolean): string {
  if (sec === null || !Number.isFinite(sec)) return isEn ? 'N/A' : 'Н/Д';
  if (sec < 60) return `${Math.round(sec)} ${isEn ? 's' : 'с'}`;
  return `${Math.round(sec / 60)} ${isEn ? 'min' : 'хв'}`;
}

export function escapeHtml(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Prevent CSV formula injection in spreadsheet apps while keeping negative/positive numbers intact
  const firstChar = str[0];
  if (
    firstChar === '=' ||
    firstChar === '@' ||
    firstChar === '\t' ||
    firstChar === '\r' ||
    ((firstChar === '+' || firstChar === '-') && !/^[+-]?\d+(\.\d+)?$/.test(str.trim()))
  ) {
    str = `'${str}`;
  }
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildDiagnosticsReportFilename(
  enterpriseName: string,
  period: DiagnosticsPeriod,
  format: DiagnosticsReportFormat,
  generatedAtMs: number = Date.now()
): string {
  const d = new Date(generatedAtMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateStamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(
    d.getHours()
  )}-${pad(d.getMinutes())}`;

  const slug = enterpriseName
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);

  const safeSlug = slug || 'farm';
  return `tech-diagnostics_${safeSlug}_${period}_${dateStamp}.${format}`;
}

export function buildDiagnosticsJsonReport(input: DiagnosticsReportInput): string {
  const generatedAtMs = input.generatedAtMs ?? Date.now();
  const onlineStations = input.stations.filter((s) => !s.isOffline).length;
  const criticalAlerts = input.alerts.filter((a) => a.severity === 'critical').length;
  const warningAlerts = input.alerts.filter((a) => a.severity === 'warning').length;

  const payload = {
    schemaVersion: '1.0',
    reportType: 'technical_diagnostics',
    generatedAt: new Date(generatedAtMs).toISOString(),
    enterprise: {
      id: input.enterpriseId,
      name: input.enterpriseName,
      isDemoMode: input.isDemoMode,
    },
    period: input.period,
    dataset: {
      fetchedAt: new Date(input.dataset.fetchedAtMs).toISOString(),
      referenceNow: new Date(input.dataset.referenceNowMs).toISOString(),
      hasRadioColumns: input.dataset.hasRadioColumns,
      hasDataProtectionColumns: input.dataset.hasDataProtectionColumns,
      hasReceiverStatusSheet: input.dataset.hasReceiverStatusSheet,
      sensorSamplesLoaded: input.dataset.sensorRows.length,
      rowLimitReached: input.dataset.rowLimitReached,
    },
    overview: {
      stationsTotal: input.stations.length,
      stationsOnline: onlineStations,
      receiversMonitored: input.visibleReceivers.length,
      alertsTotal: input.alerts.length,
      alertsCritical: criticalAlerts,
      alertsWarning: warningAlerts,
    },
    alerts: input.alerts.map((alert) => ({
      id: alert.id,
      code: alert.code,
      severity: alert.severity,
      targetType: alert.targetType,
      targetId: alert.targetId,
      targetLabel: alert.targetLabel,
      title: input.isEn ? alert.titleEn : alert.titleUk,
      confirmedFact: input.isEn ? alert.confirmedFactEn : alert.confirmedFactUk,
      probableCause: input.isEn ? alert.probableCauseEn : alert.probableCauseUk,
      recommendation: input.isEn ? alert.recommendationEn : alert.recommendationUk,
    })),
    receivers: input.visibleReceivers.map((rx) => ({
      receiverId: rx.receiverId,
      firmware: rx.firmware,
      bootId: rx.bootId,
      heartbeatSeq: rx.heartbeatSeq,
      heartbeatStatus: rx.heartbeatStatus,
      lastHeartbeatDateStr: rx.lastHeartbeatDateStr,
      heartbeatAgeMinutes: rx.heartbeatAgeMinutes,
      uptimeSec: rx.uptimeSec,
      wifiRssi: rx.wifiRssi,
      wifiQuality: rx.wifiQuality,
      loraStatus: rx.loraStatus,
      loraStatusOk: rx.loraStatusOk,
      queueSize: rx.queueSize,
      queueCapacity: rx.queueCapacity,
      queueFillPct: rx.queueFillPct,
      freeHeapBytes: rx.freeHeapBytes,
      minFreeHeapBytes: rx.minFreeHeapBytes,
      resetReason: rx.resetReason,
      resetReasonText: rx.resetReasonText,
      lastHttpCode: rx.lastHttpCode,
      lastRxAgeSec: rx.lastRxAgeSec,
      lastValidAgeSec: rx.lastValidAgeSec,
      lastUploadAgeSec: rx.lastUploadAgeSec,
      currentBootCounters: rx.currentBootCounters,
      periodDeltas: rx.periodDeltas,
      dataProtection: rx.dataProtection,
      wifiNetwork: rx.wifiNetwork
        ? {
            ssid: rx.wifiNetwork.ssid,
            bssid: rx.wifiNetwork.bssid,
            channel: rx.wifiNetwork.channel,
            ip: rx.wifiNetwork.ip,
            gateway: rx.wifiNetwork.gateway,
            currentBootReconnects: rx.wifiNetwork.currentBootReconnects,
            currentBootBssidChanges: rx.wifiNetwork.currentBootBssidChanges,
            currentBootDisconnects: rx.wifiNetwork.currentBootDisconnects,
            periodReconnects: rx.wifiNetwork.periodReconnects,
            periodBssidChanges: rx.wifiNetwork.periodBssidChanges,
            periodDisconnects: rx.wifiNetwork.periodDisconnects,
            lastDisconnectReason: rx.wifiNetwork.lastDisconnectReason,
            lastDisconnectReasonLabel: wifiDisconnectReasonLabel(
              rx.wifiNetwork.lastDisconnectReason,
              input.isEn
            ),
          }
        : null,
    })),
    stations: input.stations.map((st) => ({
      sensorId: st.sensorId,
      sensorKey: st.sensorKey,
      label: st.label,
      isOffline: st.isOffline,
      lastMeasurementDateStr: st.lastMeasurementDateStr,
      lastMeasurementAgeMinutes: st.lastMeasurementAgeMinutes,
      packetCountInPeriod: st.packetCountInPeriod,
      unknownTimePacketCount: st.unknownTimePacketCount,
      hasRadioMetrics: st.hasRadioMetrics,
      rssi: {
        current: st.currentRssi,
        avg: st.avgRssi,
        min: st.minRssi,
      },
      snr: {
        current: st.currentSnr,
        avg: st.avgSnr,
        min: st.minSnr,
      },
      loraQuality: st.loraQuality,
      loraQualityReason: input.isEn ? st.loraQualityReasonEn : st.loraQualityReasonUk,
      battery: {
        correctedVoltage: st.battery.correctedVoltage,
        receivedVoltage: st.battery.receivedVoltage,
        correction: st.battery.correction,
        percent: st.battery.percent,
      },
      intervalsMinutes: {
        last: st.lastIntervalMinutes,
        median: st.medianIntervalMinutes,
        avg: st.avgIntervalMinutes,
        max: st.maxIntervalMinutes,
      },
      estimatedMissedPackets: st.estimatedMissedPackets,
      estimatedLossPct: st.estimatedLossPct,
    })),
  };

  return JSON.stringify(payload, null, 2);
}

export function buildDiagnosticsCsvReport(input: DiagnosticsReportInput): string {
  const { isEn, period, visibleReceivers, stations, alerts, dataset } = input;
  const generatedAtMs = input.generatedAtMs ?? Date.now();
  const lines: string[] = [];
  const pushRow = (cells: unknown[]) => {
    lines.push(cells.map(escapeCsvCell).join(','));
  };

  const periodText = isEn ? PERIOD_LABELS[period].en : PERIOD_LABELS[period].uk;
  const na = isEn ? 'N/A' : 'Н/Д';
  const onlineStations = stations.filter((s) => !s.isOffline).length;
  const criticalAlerts = alerts.filter((a) => a.severity === 'critical').length;

  // Section 1: Summary Metadata
  pushRow([isEn ? 'SECTION' : 'РОЗДІЛ', isEn ? 'PARAMETER' : 'ПАРАМЕТР', isEn ? 'VALUE' : 'ЗНАЧЕННЯ']);
  pushRow([isEn ? 'Summary' : 'Зведення', isEn ? 'Enterprise' : 'Господарство', input.enterpriseName]);
  pushRow([isEn ? 'Summary' : 'Зведення', isEn ? 'Diagnostics Period' : 'Період діагностики', periodText]);
  pushRow([
    isEn ? 'Summary' : 'Зведення',
    isEn ? 'Report Generated' : 'Звіт сформовано',
    new Date(generatedAtMs).toLocaleString(input.locale),
  ]);
  pushRow([
    isEn ? 'Summary' : 'Зведення',
    isEn ? 'Data Updated' : 'Оновлення телеметрії',
    input.isDemoMode
      ? isEn
        ? 'Modeled demo data (2027-07-15)'
        : 'Модельні дані (15.07.2027)'
      : new Date(dataset.fetchedAtMs).toLocaleString(input.locale),
  ]);
  pushRow([
    isEn ? 'Summary' : 'Зведення',
    isEn ? 'Stations Online' : 'Станції на зв’язку',
    `${onlineStations}/${stations.length}`,
  ]);
  pushRow([
    isEn ? 'Summary' : 'Зведення',
    isEn ? 'Receivers Monitored' : 'Приймачів у звіті',
    visibleReceivers.length,
  ]);
  pushRow([
    isEn ? 'Summary' : 'Зведення',
    isEn ? 'Active Alerts (Critical)' : 'Активні попередження (критичні)',
    `${alerts.length} (${criticalAlerts})`,
  ]);
  pushRow([
    isEn ? 'Summary' : 'Зведення',
    isEn ? 'Samples Loaded' : 'Оброблено записів',
    dataset.sensorRows.length,
  ]);

  lines.push('');

  // Section 2: Alerts
  pushRow([isEn ? 'AUTOMATIC ALERTS' : 'АВТОМАТИЧНІ ПОПЕРЕДЖЕННЯ']);
  pushRow(
    isEn
      ? ['Severity', 'Target Type', 'Target', 'Title', 'Confirmed Fact', 'Probable Cause', 'Recommendation']
      : ['Рівень', 'Тип об’єкта', 'Об’єкт', 'Подія', 'Підтверджений факт', 'Ймовірна причина', 'Рекомендація']
  );
  if (alerts.length === 0) {
    pushRow([
      isEn ? 'Info' : 'Інфо',
      '-',
      '-',
      isEn
        ? 'No critical hardware or radio anomalies detected'
        : 'Критичних відхилень у роботі обладнання та радіозв’язку не зафіксовано',
      '',
      '',
      '',
    ]);
  } else {
    alerts.forEach((a) => {
      const severityLabel =
        a.severity === 'critical'
          ? isEn
            ? 'Critical'
            : 'Критично'
          : a.severity === 'warning'
            ? isEn
              ? 'Warning'
              : 'Попередження'
            : isEn
              ? 'Info'
              : 'Інформація';
      const targetTypeLabel =
        a.targetType === 'receiver'
          ? isEn
            ? 'Receiver'
            : 'Приймач'
          : isEn
            ? 'Station'
            : 'Станція';
      pushRow([
        severityLabel,
        targetTypeLabel,
        a.targetLabel,
        isEn ? a.titleEn : a.titleUk,
        isEn ? a.confirmedFactEn : a.confirmedFactUk,
        isEn ? a.probableCauseEn : a.probableCauseUk,
        isEn ? a.recommendationEn : a.recommendationUk,
      ]);
    });
  }

  lines.push('');

  // Section 3: Receivers
  pushRow([isEn ? 'RECEIVER DIAGNOSTICS' : 'ДІАГНОСТИКА ПРИЙМАЧІВ']);
  pushRow(
    isEn
      ? [
          'Receiver ID',
          'Firmware',
          'Boot ID',
          'Heartbeat Status',
          'Last Heartbeat',
          'Heartbeat Age',
          'Uptime',
          'Reboots (Period)',
          'Last Reset Reason',
          'Wi-Fi RSSI (dBm)',
          'Wi-Fi Quality',
          'LoRa Status',
          'Free Heap',
          'Min Free Heap',
          'Queue Size',
          'Queue Capacity',
          'Queue Fill (%)',
          'RX Packets (Period)',
          'Uploaded Packets (Period)',
          'Upload Errors (Period)',
          'Dropped Packets (Period)',
          'Last HTTP Code',
          'LittleFS Status',
          'LittleFS Pending',
          'LittleFS Used',
          'LittleFS Total',
          'LittleFS Fill (%)',
          'Autonomous Reserve',
          'Clock Sync',
          'Flash Errors/Corrupt/Recovered (Period)',
          'Delivery Delay Latest / Median / P95 / Max',
          'Wi-Fi SSID',
          'Wi-Fi BSSID',
          'Wi-Fi Channel',
          'Wi-Fi Reconnects / BSSID Changes / Disconnects (Period)',
          'Last Wi-Fi Disconnect Reason',
        ]
      : [
          'ID приймача',
          'Прошивка',
          'Boot ID',
          'Статус Heartbeat',
          'Останній Heartbeat',
          'Вік Heartbeat',
          'Тривалість роботи',
          'Перезапуски за період',
          'Причина перезапуску',
          'Wi-Fi RSSI (dBm)',
          'Якість Wi-Fi',
          'Стан LoRa',
          'Вільна пам’ять',
          'Мін. вільна пам’ять',
          'Черга (пак.)',
          'Місткість черги',
          'Заповнення черги (%)',
          'Прийнято пакетів (період)',
          'Записано пакетів (період)',
          'Помилки запису (період)',
          'Відкинуто пакетів (період)',
          'Останній HTTP код',
          'Стан LittleFS',
          'У буфері LittleFS',
          'Зайнято LittleFS',
          'Всього LittleFS',
          'Заповнення LittleFS (%)',
          'Запас буферизації',
          'Синхронізація годинника',
          'Flash помилки/пошкодження/відновлення (період)',
          'Затримка доставки ост./медіана/P95/макс.',
          'Wi-Fi SSID',
          'Wi-Fi BSSID',
          'Wi-Fi канал',
          'Wi-Fi перепідключення/зміни BSSID/розриви (період)',
          'Остання причина розриву Wi-Fi',
        ]
  );

  visibleReceivers.forEach((rx) => {
    const dp = rx.dataProtection;
    const wifi = rx.wifiNetwork;
    const flashStatus =
      dp.flashReady === true
        ? isEn
          ? 'Ready'
          : 'Готова'
        : dp.flashReady === false
          ? isEn
            ? 'Init error'
            : 'Помилка ініціалізації'
          : na;
    const clockStatus =
      dp.clockValid === true
        ? isEn
          ? 'Synchronized'
          : 'Синхронізовано'
        : dp.clockValid === false
          ? isEn
            ? 'Not synchronized'
            : 'Не синхронізовано'
          : na;
    const delayStr = dp.deliveryDelay.hasData
      ? `${formatDelaySeconds(dp.deliveryDelay.latestDelaySec, isEn)} / ${formatDelaySeconds(
          dp.deliveryDelay.medianDelaySec,
          isEn
        )} / ${formatDelaySeconds(dp.deliveryDelay.p95DelaySec, isEn)} / ${formatDelaySeconds(
          dp.deliveryDelay.maxDelaySec,
          isEn
        )}`
      : na;
    const wifiDeltas = wifi
      ? `${wifi.periodReconnects ?? na} / ${wifi.periodBssidChanges ?? na} / ${
          wifi.periodDisconnects ?? na
        }`
      : na;

    pushRow([
      rx.receiverId,
      rx.firmware ?? na,
      rx.bootId ?? na,
      getHeartbeatLabel(rx.heartbeatStatus, isEn),
      rx.lastHeartbeatDateStr ?? na,
      formatAgeMinutes(rx.heartbeatAgeMinutes, isEn),
      formatUptime(rx.uptimeSec, isEn),
      rx.periodDeltas.rebootCount,
      rx.resetReasonText || rx.resetReason || na,
      rx.wifiRssi ?? na,
      getWifiLabel(rx.wifiQuality, isEn),
      rx.loraStatus ?? na,
      formatHeapKb(rx.freeHeapBytes, isEn),
      formatHeapKb(rx.minFreeHeapBytes, isEn),
      rx.queueSize ?? na,
      rx.queueCapacity ?? na,
      rx.queueFillPct !== null ? Math.round(rx.queueFillPct) : na,
      rx.periodDeltas.rxPackets,
      rx.periodDeltas.uploadedPackets,
      rx.periodDeltas.uploadErrors,
      rx.periodDeltas.droppedPackets,
      rx.lastHttpCode ?? na,
      flashStatus,
      dp.flashPending ?? na,
      dp.flashUsedBytes !== null ? formatHeapKb(dp.flashUsedBytes, isEn) : na,
      dp.flashTotalBytes !== null ? formatHeapKb(dp.flashTotalBytes, isEn) : na,
      dp.flashFillPct !== null ? Math.round(dp.flashFillPct) : na,
      formatReserveDuration(dp.reserve.reserveMinutes, isEn),
      clockStatus,
      `${dp.periodFlashDeltas.flashErrors} / ${dp.periodFlashDeltas.flashCorrupt} / ${dp.periodFlashDeltas.flashRecovered}`,
      delayStr,
      wifi?.ssid ?? na,
      wifi?.bssid ?? na,
      wifi?.channel ?? na,
      wifiDeltas,
      wifi ? wifiDisconnectReasonLabel(wifi.lastDisconnectReason, isEn) : na,
    ]);
  });

  lines.push('');

  // Section 4: Stations
  pushRow([isEn ? 'SENSOR STATION DIAGNOSTICS' : 'ДІАГНОСТИКА ДАТЧИКІВ']);
  pushRow(
    isEn
      ? [
          'Station',
          'Status',
          'Last Measurement',
          'Last Measurement Age',
          'Packets (Period)',
          'Unknown-Time Excluded',
          'LoRa Quality',
          'RSSI Curr (dBm)',
          'RSSI Avg (dBm)',
          'RSSI Min (dBm)',
          'SNR Curr (dB)',
          'SNR Avg (dB)',
          'SNR Min (dB)',
          'Battery Voltage Corrected (V)',
          'Battery (%)',
          'Battery Raw (V)',
          'Voltage Correction (k)',
          'Median Interval (min)',
          'Last Interval (min)',
          'Avg Interval (min)',
          'Max Interval (min)',
          'Estimated Missed (%)',
          'Estimated Missed Gaps',
          'Assessment Notes',
        ]
      : [
          'Станція',
          'Статус',
          'Останнє вимірювання',
          'Вік вимірювання',
          'Пакетів за період',
          'Виключено unknown часу',
          'Якість LoRa',
          'RSSI поточн. (dBm)',
          'RSSI середн. (dBm)',
          'RSSI мін. (dBm)',
          'SNR поточн. (dB)',
          'SNR середн. (dB)',
          'SNR мін. (dB)',
          'Напруга АКБ скориг. (В)',
          'Заряд АКБ (%)',
          'Напруга сира (В)',
          'Коеф. корекції (k)',
          'Медіана інтервалу (хв)',
          'Останній інтервал (хв)',
          'Середній інтервал (хв)',
          'Макс. інтервал (хв)',
          'Орієнт. пропуски (%)',
          'Орієнт. кількість пропусків',
          'Примітка оцінки',
        ]
  );

  stations.forEach((st) => {
    pushRow([
      st.label,
      st.isOffline
        ? isEn
          ? 'No recent packets'
          : 'Немає свіжих пакетів'
        : isEn
          ? 'Online'
          : 'На зв’язку',
      st.lastMeasurementDateStr ?? na,
      formatAgeMinutes(st.lastMeasurementAgeMinutes, isEn),
      st.packetCountInPeriod,
      st.unknownTimePacketCount,
      getLoraLabel(st.loraQuality, isEn),
      st.currentRssi ?? na,
      st.avgRssi ?? na,
      st.minRssi ?? na,
      st.currentSnr ?? na,
      st.avgSnr ?? na,
      st.minSnr ?? na,
      st.battery.correctedVoltage !== null ? st.battery.correctedVoltage.toFixed(2) : na,
      st.battery.percent ?? na,
      st.battery.receivedVoltage !== null ? st.battery.receivedVoltage.toFixed(2) : na,
      st.battery.receivedVoltage !== null ? st.battery.correction.toFixed(3) : na,
      st.medianIntervalMinutes ?? na,
      st.lastIntervalMinutes ?? na,
      st.avgIntervalMinutes ?? na,
      st.maxIntervalMinutes ?? na,
      st.estimatedLossPct ?? na,
      st.estimatedLossPct !== null ? st.estimatedMissedPackets : na,
      isEn ? st.loraQualityReasonEn : st.loraQualityReasonUk,
    ]);
  });

  // Prepend UTF-8 BOM so Microsoft Excel opens Ukrainian characters cleanly
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildDiagnosticsHtmlReport(input: DiagnosticsReportInput): string {
  const { isEn, period, visibleReceivers, stations, alerts, dataset } = input;
  const generatedAtMs = input.generatedAtMs ?? Date.now();
  const periodText = isEn ? PERIOD_LABELS[period].en : PERIOD_LABELS[period].uk;
  const na = isEn ? 'N/A' : 'Н/Д';
  const onlineStations = stations.filter((s) => !s.isOffline).length;
  const criticalAlerts = alerts.filter((a) => a.severity === 'critical').length;

  const title = isEn
    ? `Technical Diagnostics Report — ${input.enterpriseName}`
    : `Звіт технічної діагностики — ${input.enterpriseName}`;

  const generatedAtLabel = new Date(generatedAtMs).toLocaleString(input.locale);
  const dataUpdatedLabel = input.isDemoMode
    ? isEn
      ? 'Modeled demo data (Jul 15, 2027)'
      : 'Модельні дані (15.07.2027)'
    : new Date(dataset.fetchedAtMs).toLocaleString(input.locale);

  const alertsHtml =
    alerts.length === 0
      ? `<div class="ok-box">${escapeHtml(
          isEn
            ? 'No critical hardware or radio anomalies detected during the selected period.'
            : 'За обраний період критичних відхилень у роботі обладнання та радіозв’язку не зафіксовано.'
        )}</div>`
      : `<div class="alert-list">${alerts
          .map((a) => {
            const cls =
              a.severity === 'critical'
                ? 'alert-critical'
                : a.severity === 'warning'
                  ? 'alert-warning'
                  : 'alert-info';
            const sevText =
              a.severity === 'critical'
                ? isEn
                  ? 'Critical'
                  : 'Критично'
                : a.severity === 'warning'
                  ? isEn
                    ? 'Warning'
                    : 'Попередження'
                  : isEn
                    ? 'Info'
                    : 'Інформація';
            const targetType =
              a.targetType === 'receiver'
                ? isEn
                  ? 'Receiver'
                  : 'Приймач'
                : isEn
                  ? 'Station'
                  : 'Станція';
            return `<div class="alert-card ${cls}">
              <div class="alert-head">
                <strong>${escapeHtml(isEn ? a.titleEn : a.titleUk)}</strong>
                <span class="muted">${escapeHtml(`${targetType} · ${sevText}`)}</span>
              </div>
              <p><b>${escapeHtml(isEn ? 'Confirmed fact:' : 'Підтверджений факт:')}</b> ${escapeHtml(
                isEn ? a.confirmedFactEn : a.confirmedFactUk
              )}</p>
              <p><b>${escapeHtml(isEn ? 'Probable cause:' : 'Ймовірна причина:')}</b> ${escapeHtml(
                isEn ? a.probableCauseEn : a.probableCauseUk
              )}</p>
              <p><b>${escapeHtml(isEn ? 'Recommendation:' : 'Рекомендація:')}</b> ${escapeHtml(
                isEn ? a.recommendationEn : a.recommendationUk
              )}</p>
            </div>`;
          })
          .join('')}</div>`;

  const receiversHtml =
    visibleReceivers.length === 0
      ? `<div class="empty-box">${escapeHtml(
          isEn
            ? 'No receiver diagnostic data available for this farm in the current report.'
            : 'У цьому звіті немає доступних діагностичних даних приймачів для даного господарства.'
        )}</div>`
      : visibleReceivers
          .map((rx) => {
            const dp = rx.dataProtection;
            const wifi = rx.wifiNetwork;
            const hbBadgeClass =
              rx.heartbeatStatus === 'fresh'
                ? 'status-ok'
                : rx.heartbeatStatus === 'delayed'
                  ? 'status-warn'
                  : rx.heartbeatStatus === 'offline'
                    ? 'status-crit'
                    : 'status-muted';

            const flashStatus =
              dp.flashReady === true
                ? isEn
                  ? 'Ready'
                  : 'Готова'
                : dp.flashReady === false
                  ? isEn
                    ? 'Init error'
                    : 'Помилка ініціалізації'
                  : isEn
                    ? 'Not supported by firmware'
                    : 'Не підтримується прошивкою';

            const clockStatus =
              dp.clockValid === true
                ? isEn
                  ? 'Synchronized'
                  : 'Синхронізовано'
                : dp.clockValid === false
                  ? `${isEn ? 'Not synchronized' : 'Не синхронізовано'}${
                      dp.clockInvalidDurationMinutes !== null
                        ? ` (${Math.round(dp.clockInvalidDurationMinutes)} ${isEn ? 'min' : 'хв'})`
                        : ''
                    }`
                  : isEn
                    ? 'N/A (legacy firmware)'
                    : 'Н/Д (стара прошивка)';

            const queueText =
              rx.queueSize !== null
                ? `${rx.queueSize}${rx.queueCapacity !== null ? ` / ${rx.queueCapacity}` : ''} ${
                    isEn ? 'pkts' : 'пак.'
                  }${rx.queueFillPct !== null ? ` (${Math.round(rx.queueFillPct)}%)` : ''}`
                : na;

            const flashStorageText =
              dp.flashUsedBytes !== null && dp.flashTotalBytes !== null
                ? `${formatHeapKb(dp.flashUsedBytes, isEn)} / ${formatHeapKb(
                    dp.flashTotalBytes,
                    isEn
                  )}${dp.flashFillPct !== null ? ` (${Math.round(dp.flashFillPct)}%)` : ''}`
                : na;

            const delayText = dp.deliveryDelay.hasData
              ? `${formatDelaySeconds(dp.deliveryDelay.latestDelaySec, isEn)} / ${formatDelaySeconds(
                  dp.deliveryDelay.medianDelaySec,
                  isEn
                )} (P95: ${formatDelaySeconds(dp.deliveryDelay.p95DelaySec, isEn)}, ${
                  isEn ? 'Max' : 'Макс.'
                }: ${formatDelaySeconds(dp.deliveryDelay.maxDelaySec, isEn)}, >60s: ${
                  dp.deliveryDelay.delayedOver60sCount
                })`
              : na;

            const wifiBlock = wifi
              ? `<tr><td>${escapeHtml(isEn ? 'Wi-Fi Network (SSID / BSSID / Ch)' : 'Мережа Wi-Fi (SSID / BSSID / канал)')}</td><td class="num">${escapeHtml(
                  `${wifi.ssid ?? na} · ${wifi.bssid ?? na} · ch ${wifi.channel ?? na}`
                )}</td></tr>
                 <tr><td>${escapeHtml(isEn ? 'IP / Gateway' : 'IP / Шлюз')}</td><td class="num">${escapeHtml(
                  `${wifi.ip ?? na} / ${wifi.gateway ?? na}`
                )}</td></tr>
                 <tr><td>${escapeHtml(
                   isEn
                     ? 'Wi-Fi Reconnects / BSSID Changes / Disconnects (Period)'
                     : 'Wi-Fi перепідключення / зміни BSSID / розриви (період)'
                 )}</td><td class="num">${escapeHtml(
                  `${wifi.periodReconnects ?? na} / ${wifi.periodBssidChanges ?? na} / ${
                    wifi.periodDisconnects ?? na
                  }`
                )}</td></tr>
                 <tr><td>${escapeHtml(
                   isEn ? 'Last Disconnect Reason' : 'Остання причина розриву Wi-Fi'
                 )}</td><td class="num">${escapeHtml(
                  wifiDisconnectReasonLabel(wifi.lastDisconnectReason, isEn)
                )}</td></tr>`
              : '';

            return `<article class="card">
              <div class="card-head">
                <div>
                  <h3>${escapeHtml(rx.receiverId)}</h3>
                  <div class="sub">${escapeHtml(
                    `${isEn ? 'Firmware' : 'Прошивка'}: ${rx.firmware || na} · boot ${
                      rx.bootId || na
                    } · seq ${rx.heartbeatSeq ?? na}`
                  )}</div>
                </div>
                <span class="status-tag ${hbBadgeClass}">${escapeHtml(
                  getHeartbeatLabel(rx.heartbeatStatus, isEn)
                )}</span>
              </div>
              <div class="two-col">
                <table class="kv-table">
                  <tbody>
                    <tr><td>${escapeHtml(isEn ? 'Last Heartbeat' : 'Останній Heartbeat')}</td><td class="num">${escapeHtml(
                      `${formatAgeMinutes(rx.heartbeatAgeMinutes, isEn)}${
                        rx.lastHeartbeatDateStr ? ` (${rx.lastHeartbeatDateStr})` : ''
                      }`
                    )}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'Wi-Fi Signal' : 'Сигнал Wi-Fi')}</td><td class="num">${escapeHtml(
                      rx.wifiRssi !== null
                        ? `${rx.wifiRssi} dBm · ${getWifiLabel(rx.wifiQuality, isEn)}`
                        : na
                    )}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'LoRa Status' : 'Стан LoRa')}</td><td class="num">${escapeHtml(
                      rx.loraStatus || na
                    )}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'Uptime' : 'Тривалість роботи')}</td><td class="num">${escapeHtml(
                      `${formatUptime(rx.uptimeSec, isEn)} (${
                        isEn ? 'reboots' : 'перезапусків'
                      }: ${rx.periodDeltas.rebootCount})`
                    )}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'Last Reset Reason' : 'Причина перезапуску')}</td><td class="num">${escapeHtml(
                      rx.resetReasonText || rx.resetReason || na
                    )}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'ESP32 Free Heap (Current / Min)' : 'Пам’ять ESP32 (поточн. / мін.)')}</td><td class="num">${escapeHtml(
                      `${formatHeapKb(rx.freeHeapBytes, isEn)} / ${formatHeapKb(
                        rx.minFreeHeapBytes,
                        isEn
                      )}`
                    )}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'RX / Uploaded / Errors / Dropped (Period)' : 'Прийнято / Записано / Помилки / Відкинуто (період)')}</td><td class="num">${escapeHtml(
                      `+${rx.periodDeltas.rxPackets} / +${rx.periodDeltas.uploadedPackets} / +${rx.periodDeltas.uploadErrors} / +${rx.periodDeltas.droppedPackets}`
                    )}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'CRC / Invalid / Duplicates / LoRa Recov.' : 'CRC / Невалідні / Дублікати / Відновл. LoRa')}</td><td class="num">${escapeHtml(
                      `+${rx.periodDeltas.crcErrors} / +${rx.periodDeltas.invalidPackets} / +${rx.periodDeltas.duplicates} / +${rx.periodDeltas.loraRecoveries}`
                    )}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'Event Ages (RX / Valid / Upload)' : 'Вік подій (RX / валідн. / запис)')}</td><td class="num">${escapeHtml(
                      `${formatAgeSec(rx.lastRxAgeSec, isEn)} · ${formatAgeSec(
                        rx.lastValidAgeSec,
                        isEn
                      )} · ${formatAgeSec(rx.lastUploadAgeSec, isEn)}${
                        rx.lastHttpCode !== null ? ` · HTTP ${rx.lastHttpCode}` : ''
                      }`
                    )}</td></tr>
                  </tbody>
                </table>
                <table class="kv-table">
                  <tbody>
                    <tr><td>${escapeHtml(isEn ? 'Buffer Queue' : 'Черга буфера')}</td><td class="num">${escapeHtml(queueText)}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'LittleFS Status' : 'Стан LittleFS')}</td><td class="num">${escapeHtml(flashStatus)}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'LittleFS Storage' : 'Пам’ять LittleFS')}</td><td class="num">${escapeHtml(flashStorageText)}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'Packets in LittleFS' : 'Пакетів у буфері LittleFS')}</td><td class="num">${escapeHtml(
                      dp.flashPending !== null ? `${dp.flashPending} ${isEn ? 'pkts' : 'пак.'}` : na
                    )}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'Autonomous Buffering Reserve' : 'Запас автономного накопичення')}</td><td class="num">${escapeHtml(
                      formatReserveDuration(dp.reserve.reserveMinutes, isEn)
                    )}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'Clock Synchronization' : 'Синхронізація годинника')}</td><td class="num">${escapeHtml(clockStatus)}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'Flash Errors / Corrupt / Recovered' : 'Flash: помилки / пошкодження / відновлення')}</td><td class="num">${escapeHtml(
                      `+${dp.periodFlashDeltas.flashErrors} / +${dp.periodFlashDeltas.flashCorrupt} / +${dp.periodFlashDeltas.flashRecovered}`
                    )}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'Delivery Delay (Latest / Median)' : 'Затримка доставки (ост. / медіана)')}</td><td class="num">${escapeHtml(delayText)}</td></tr>
                    <tr><td>${escapeHtml(isEn ? 'Time Quality (rx / reconstr. / unknown)' : 'Якість часу (rx / відновл. / unknown)')}</td><td class="num">${escapeHtml(
                      dp.timeQuality.hasColumn
                        ? `${dp.timeQuality.receiverClockCount} / ${dp.timeQuality.reconstructedCount} / ${dp.timeQuality.unknownCount}`
                        : na
                    )}</td></tr>
                    ${wifiBlock}
                  </tbody>
                </table>
              </div>
              <p class="footnote">${escapeHtml(
                isEn
                  ? 'Note: Autonomous buffering reserve estimates packet storage time during an internet outage while powered (not battery runtime).'
                  : 'Примітка: Запас автономного накопичення показує орієнтовний час буферизації пакетів при відсутності інтернету за наявності живлення приймача (не є часом роботи від батареї).'
              )}</p>
            </article>`;
          })
          .join('');

  const stationsRowsHtml =
    stations.length === 0
      ? `<tr><td colspan="8" class="muted" style="text-align:center;padding:16px;">${escapeHtml(
          isEn
            ? 'No sensor records found for this farm in the selected period.'
            : 'Для цього господарства не виявлено записів датчиків у вибраному періоді.'
        )}</td></tr>`
      : stations
          .map((st) => {
            const statusText = st.isOffline
              ? isEn
                ? 'Offline'
                : 'Немає пакетів'
              : isEn
                ? 'Online'
                : 'На зв’язку';
            const statusCls = st.isOffline ? 'status-crit' : 'status-ok';
            const rssiText =
              st.hasRadioMetrics && st.currentRssi !== null
                ? `${st.currentRssi} / ${st.avgRssi ?? '—'} / ${st.minRssi ?? '—'}`
                : na;
            const snrText =
              st.hasRadioMetrics && st.currentSnr !== null
                ? `${st.currentSnr} / ${st.avgSnr ?? '—'} / ${st.minSnr ?? '—'}`
                : na;
            const batteryText =
              st.battery.correctedVoltage !== null
                ? `${st.battery.correctedVoltage.toFixed(2)} ${isEn ? 'V' : 'В'}${
                    st.battery.percent !== null ? ` (${st.battery.percent}%)` : ''
                  }`
                : st.battery.percent !== null
                  ? `${st.battery.percent}%`
                  : na;
            const intervalText =
              st.medianIntervalMinutes !== null
                ? `${st.medianIntervalMinutes} ${isEn ? 'min' : 'хв'} (${
                    isEn ? 'max' : 'макс.'
                  } ${st.maxIntervalMinutes ?? '—'})`
                : na;
            const lossText =
              st.estimatedLossPct !== null
                ? `~${st.estimatedLossPct}% (${st.estimatedMissedPackets})`
                : na;

            return `<tr>
              <td><strong>${escapeHtml(st.label)}</strong><div class="sub">${escapeHtml(
                `${st.packetCountInPeriod} ${isEn ? 'pkts' : 'пак.'} · ${formatAgeMinutes(
                  st.lastMeasurementAgeMinutes,
                  isEn
                )}`
              )}</div></td>
              <td><span class="status-tag ${statusCls}">${escapeHtml(statusText)}</span></td>
              <td><strong>${escapeHtml(getLoraLabel(st.loraQuality, isEn))}</strong><div class="sub">${escapeHtml(
                isEn ? st.loraQualityReasonEn : st.loraQualityReasonUk
              )}</div></td>
              <td class="num">${escapeHtml(rssiText)}</td>
              <td class="num">${escapeHtml(snrText)}</td>
              <td class="num">${escapeHtml(batteryText)}</td>
              <td class="num">${escapeHtml(intervalText)}</td>
              <td class="num">${escapeHtml(lossText)}</td>
            </tr>`;
          })
          .join('');

  return `<!DOCTYPE html>
<html lang="${isEn ? 'en' : 'uk'}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<style>
  :root {
    --bg: #f8fafc;
    --card: #ffffff;
    --border: #e2e8f0;
    --text: #0f172a;
    --muted: #64748b;
    --ok-bg: #ecfdf5;
    --ok-fg: #047857;
    --warn-bg: #fffbeb;
    --warn-fg: #b45309;
    --crit-bg: #fef2f2;
    --crit-fg: #b91c1c;
    --info-bg: #eff6ff;
    --info-fg: #1d4ed8;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 24px;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.45;
    font-size: 13px;
  }
  .wrap { max-width: 1120px; margin: 0 auto; }
  header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    padding-bottom: 16px;
    border-bottom: 2px solid var(--border);
    margin-bottom: 20px;
  }
  h1 { margin: 0 0 4px; font-size: 20px; }
  h2 { margin: 24px 0 10px; font-size: 15px; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; }
  h3 { margin: 0; font-size: 15px; }
  .meta { color: var(--muted); font-size: 12px; }
  .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 20px; }
  .kpi {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 12px 14px;
  }
  .kpi-label { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
  .kpi-val { margin-top: 6px; font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .card {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 16px;
    margin-bottom: 14px;
    page-break-inside: avoid;
  }
  .card-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 10px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 12px;
  }
  .sub { font-size: 11px; color: var(--muted); margin-top: 2px; }
  .two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
  table { width: 100%; border-collapse: collapse; }
  .kv-table td { padding: 6px 0; border-bottom: 1px solid #f1f5f9; vertical-align: top; }
  .kv-table td:first-child { color: var(--muted); padding-right: 12px; }
  .kv-table tr:last-child td { border-bottom: none; }
  .data-table {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 12px;
    overflow: hidden;
  }
  .data-table th {
    background: #f1f5f9;
    text-align: left;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: #475569;
    padding: 10px 10px;
    border-bottom: 1px solid var(--border);
  }
  .data-table td {
    padding: 9px 10px;
    border-bottom: 1px solid #f1f5f9;
    vertical-align: top;
  }
  .data-table tr:last-child td { border-bottom: none; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .status-tag {
    display: inline-block;
    padding: 3px 8px;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }
  .status-ok { background: var(--ok-bg); color: var(--ok-fg); }
  .status-warn { background: var(--warn-bg); color: var(--warn-fg); }
  .status-crit { background: var(--crit-bg); color: var(--crit-fg); }
  .status-muted { background: #f1f5f9; color: var(--muted); }
  .alert-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .alert-card { border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; page-break-inside: avoid; }
  .alert-card p { margin: 5px 0 0; font-size: 12px; }
  .alert-head { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
  .alert-critical { background: var(--crit-bg); border-color: #fecaca; }
  .alert-warning { background: var(--warn-bg); border-color: #fde68a; }
  .alert-info { background: var(--info-bg); border-color: #bfdbfe; }
  .ok-box { background: var(--ok-bg); color: var(--ok-fg); border: 1px solid #a7f3d0; border-radius: 10px; padding: 12px 14px; font-weight: 500; }
  .empty-box { background: var(--card); color: var(--muted); border: 1px solid var(--border); border-radius: 10px; padding: 14px; }
  .muted { color: var(--muted); font-size: 11px; }
  .footnote { margin: 10px 0 0; font-size: 11px; color: var(--muted); }
  @media (max-width: 820px) {
    .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .two-col, .alert-list { grid-template-columns: 1fr; }
  }
  @media print {
    body { background: #fff; padding: 0; }
    .card, .kpi, .data-table { border-color: #cbd5e1; }
  }
</style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>${escapeHtml(isEn ? 'Smart Irrigation — Technical Diagnostics Report' : 'Розумний полив — Звіт технічної діагностики')}</h1>
        <div class="meta">${escapeHtml(input.enterpriseName)} · ${escapeHtml(
          isEn ? `Period: ${periodText}` : `Період: ${periodText}`
        )}</div>
      </div>
      <div class="meta" style="text-align:right">
        <div>${escapeHtml(isEn ? 'Generated:' : 'Сформовано:')} ${escapeHtml(generatedAtLabel)}</div>
        <div>${escapeHtml(isEn ? 'Telemetry updated:' : 'Оновлення даних:')} ${escapeHtml(dataUpdatedLabel)}</div>
      </div>
    </header>

    <section class="kpi-grid">
      <div class="kpi">
        <div class="kpi-label">${escapeHtml(isEn ? 'Stations Online' : 'Станції на зв’язку')}</div>
        <div class="kpi-val">${onlineStations} / ${stations.length}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">${escapeHtml(isEn ? 'Receivers Monitored' : 'Приймачі у звіті')}</div>
        <div class="kpi-val">${visibleReceivers.length}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">${escapeHtml(isEn ? 'Active Alerts' : 'Активні попередження')}</div>
        <div class="kpi-val">${alerts.length}${criticalAlerts > 0 ? ` (${criticalAlerts} ${escapeHtml(isEn ? 'crit.' : 'крит.')})` : ''}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">${escapeHtml(isEn ? 'Samples Loaded' : 'Оброблено записів')}</div>
        <div class="kpi-val">${escapeHtml(dataset.sensorRows.length.toLocaleString(input.locale))}</div>
      </div>
    </section>

    <section>
      <h2>${escapeHtml(isEn ? 'Automatic Diagnostic Alerts' : 'Автоматичні попередження')}</h2>
      ${alertsHtml}
    </section>

    <section>
      <h2>${escapeHtml(isEn ? 'Receiver Diagnostics' : 'Діагностика приймачів')}</h2>
      ${receiversHtml}
    </section>

    <section>
      <h2>${escapeHtml(isEn ? 'Sensor Station Diagnostics' : 'Діагностика датчиків')}</h2>
      <div class="data-table">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(isEn ? 'Station' : 'Станція')}</th>
              <th>${escapeHtml(isEn ? 'Status' : 'Статус')}</th>
              <th>${escapeHtml(isEn ? 'LoRa Quality' : 'Якість LoRa')}</th>
              <th class="num">${escapeHtml(isEn ? 'RSSI (dBm)' : 'RSSI (dBm)')}</th>
              <th class="num">${escapeHtml(isEn ? 'SNR (dB)' : 'SNR (dB)')}</th>
              <th class="num">${escapeHtml(isEn ? 'Battery' : 'АКБ')}</th>
              <th class="num">${escapeHtml(isEn ? 'Interval' : 'Інтервал')}</th>
              <th class="num">${escapeHtml(isEn ? 'Missed' : 'Пропуски')}</th>
            </tr>
          </thead>
          <tbody>
            ${stationsRowsHtml}
          </tbody>
        </table>
      </div>
    </section>
  </div>
</body>
</html>`;
}

export function generateDiagnosticsReportContent(
  input: DiagnosticsReportInput,
  format: DiagnosticsReportFormat
): { content: string; mimeType: string; filename: string } {
  const generatedAtMs = input.generatedAtMs ?? Date.now();
  const normalizedInput = { ...input, generatedAtMs };
  const filename = buildDiagnosticsReportFilename(
    input.enterpriseName,
    input.period,
    format,
    generatedAtMs
  );

  if (format === 'csv') {
    return {
      content: buildDiagnosticsCsvReport(normalizedInput),
      mimeType: 'text/csv;charset=utf-8',
      filename,
    };
  }
  if (format === 'json') {
    return {
      content: buildDiagnosticsJsonReport(normalizedInput),
      mimeType: 'application/json;charset=utf-8',
      filename,
    };
  }
  return {
    content: buildDiagnosticsHtmlReport(normalizedInput),
    mimeType: 'text/html;charset=utf-8',
    filename,
  };
}

export function downloadDiagnosticsReport(
  input: DiagnosticsReportInput,
  format: DiagnosticsReportFormat
): string {
  const { content, mimeType, filename } = generateDiagnosticsReportContent(input, format);
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
