import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  BatteryCharging,
  Braces,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Info,
  Lock,
  Radio,
  RefreshCw,
  Router,
  ShieldAlert,
  ShieldCheck,
  Signal,
  Wifi,
} from 'lucide-react';
import type { EnterpriseConfig, SensorCalibration } from '../types';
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
import { useLanguage } from '../contexts/LanguageContext';
import { isAbortError } from '../services/googleSheetsService';
import { loadEnterpriseDiagnostics } from '../services/diagnosticsService';
import {
  CLOCK_INVALID_CRITICAL_MIN,
  CLOCK_INVALID_WARNING_MIN,
  FLASH_CRITICAL_PCT,
  FLASH_WARNING_PCT,
  QUEUE_CRITICAL_PCT,
  QUEUE_WARNING_PCT,
  buildReceiverChartSeries,
  buildReceiverDiagnosticsSummaries,
  buildStationChartSeries,
  buildStationDiagnosticsSummaries,
  formatAgeMinutes,
  formatDelaySeconds,
  formatHeapKb,
  formatReserveDuration,
  formatUptime,
  generateDiagnosticAlerts,
} from '../utils/diagnosticsEngine';
import {
  downloadDiagnosticsReport,
  type DiagnosticsReportFormat,
} from '../utils/diagnosticsReportExport';
import DiagnosticsCharts from './DiagnosticsCharts';
import WifiNetworkPanel from './WifiNetworkPanel';
import Loader from './Loader';

interface TechnicalDiagnosticsViewProps {
  enterprise: EnterpriseConfig;
  enterpriseDisplayName: string;
  sensorColumns: string[];
  sensorLabels: Record<string, string>;
  sensorCalibrations: Record<string, SensorCalibration>;
  isAdmin: boolean;
  isDemoMode: boolean;
  isDarkMode: boolean;
  onBack: () => void;
}

const PERIOD_OPTIONS: Array<{ id: DiagnosticsPeriod; labelUk: string; labelEn: string }> = [
  { id: '24h', labelUk: '24 години', labelEn: '24 hours' },
  { id: '7d', labelUk: '7 днів', labelEn: '7 days' },
  { id: '30d', labelUk: '30 днів', labelEn: '30 days' },
];

function getHeartbeatPresentation(status: HeartbeatStatus, isEn: boolean) {
  switch (status) {
    case 'fresh':
      return {
        label: isEn ? 'Data up to date' : 'Дані актуальні',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        dotBg: 'bg-emerald-600 dark:bg-emerald-400',
        surfaceClass: 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60',
      };
    case 'delayed':
      return {
        label: isEn ? 'Connection delay (10–20 min)' : 'Затримка зв’язку (10–20 хв)',
        textClass: 'text-amber-700 dark:text-amber-400',
        dotBg: 'bg-amber-500',
        surfaceClass: 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60',
      };
    case 'offline':
      return {
        label: isEn ? 'No receiver connection (> 20 min)' : 'Зв’язок із приймачем відсутній (> 20 хв)',
        textClass: 'text-red-700 dark:text-red-400',
        dotBg: 'bg-red-600',
        surfaceClass: 'bg-red-50/70 dark:bg-red-950/30 border-red-200 dark:border-red-800/60',
      };
    case 'no_data':
    default:
      return {
        label: isEn ? 'No diagnostic data' : 'Немає діагностичних даних',
        textClass: 'text-gray-600 dark:text-gray-400',
        dotBg: 'bg-gray-400',
        surfaceClass: 'bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800',
      };
  }
}

function getLoraGradePresentation(grade: LoraQualityGrade, isEn: boolean) {
  switch (grade) {
    case 'excellent':
      return {
        label: isEn ? 'Excellent' : 'Відмінний',
        textClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case 'good':
      return {
        label: isEn ? 'Good' : 'Добрий',
        textClass: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'fair':
      return {
        label: isEn ? 'Fair' : 'Задовільний',
        textClass: 'text-amber-700 dark:text-amber-400',
      };
    case 'weak':
      return {
        label: isEn ? 'Weak' : 'Слабкий',
        textClass: 'text-orange-700 dark:text-orange-400',
      };
    case 'critical':
      return {
        label: isEn ? 'Critical' : 'Критичний',
        textClass: 'text-red-700 dark:text-red-400',
      };
    case 'no_radio_data':
    default:
      return {
        label: isEn ? 'No radio data' : 'Немає радіоданих',
        textClass: 'text-gray-500 dark:text-gray-400',
      };
  }
}

function getWifiGradeLabel(grade: WifiQualityGrade, isEn: boolean): string {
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

const MetricRow: React.FC<{
  label: string;
  value: React.ReactNode;
  subtext?: string;
}> = ({ label, value, subtext }) => (
  <div className="flex items-baseline justify-between gap-3 py-2 border-b border-gray-100 dark:border-gray-800/80 last:border-b-0">
    <span className="text-xs text-gray-500 dark:text-gray-400">{label}</span>
    <div className="text-right min-w-0">
      <div className="text-xs sm:text-sm font-semibold text-gray-900 dark:text-gray-100 tabular-nums">
        {value}
      </div>
      {subtext && (
        <div className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
          {subtext}
        </div>
      )}
    </div>
  </div>
);

const GroupHeader: React.FC<{
  icon: React.ReactNode;
  title: string;
}> = ({ icon, title }) => (
  <div className="flex items-center gap-1.5 pb-2 mb-1 border-b border-gray-100 dark:border-gray-800">
    <span className="text-gray-400 dark:text-gray-500 shrink-0">{icon}</span>
    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300">
      {title}
    </h4>
  </div>
);

const CompactProgressBar: React.FC<{
  label: string;
  valueText: string;
  pct: number | null;
  warningPct: number;
  criticalPct: number;
  icon: React.ReactNode;
}> = ({ label, valueText, pct, warningPct, criticalPct, icon }) => {
  const safePct = pct !== null ? Math.min(100, Math.max(0, pct)) : null;
  const barColor =
    safePct === null
      ? 'bg-gray-300 dark:bg-gray-700'
      : safePct >= criticalPct
        ? 'bg-red-600'
        : safePct >= warningPct
          ? 'bg-amber-500'
          : 'bg-emerald-600';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-gray-600 dark:text-gray-300 flex items-center gap-1.5 min-w-0 truncate">
          <span className="text-gray-400 shrink-0">{icon}</span>
          <span className="truncate">{label}</span>
        </span>
        <span className="font-semibold text-gray-900 dark:text-gray-100 tabular-nums shrink-0">
          {valueText}
        </span>
      </div>
      <div className="w-full h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
        {safePct !== null ? (
          <div
            className={`h-full rounded-full transition-all ${barColor}`}
            style={{ width: `${safePct}%` }}
          />
        ) : (
          <div className="h-full w-full bg-gray-100 dark:bg-gray-800" />
        )}
      </div>
    </div>
  );
};

const ReceiverCard: React.FC<{
  rx: ReceiverDiagnosticsSummary;
  period: DiagnosticsPeriod;
  isDemoMode: boolean;
}> = ({ rx, period, isDemoMode }) => {
  const { isEn, t } = useLanguage();
  const [showAdvanced, setShowAdvanced] = useState(false);
  const hb = getHeartbeatPresentation(rx.heartbeatStatus, isEn);
  const dp = rx.dataProtection;

  const periodSuffix =
    period === '24h'
      ? t('за 24 год', '24h')
      : period === '7d'
        ? t('за 7 дн', '7d')
        : t('за 30 дн', '30d');

  // Flash Ready presentation (null => legacy firmware, NEVER treated as failure)
  const flashReadyNode =
    dp.flashReady === true ? (
      <span className="text-emerald-700 dark:text-emerald-400">
        {t('Готова', 'Ready')}
      </span>
    ) : dp.flashReady === false ? (
      <span className="text-red-600 dark:text-red-400">
        {t('Помилка ініціалізації', 'Init error')}
      </span>
    ) : (
      <span className="text-gray-500 dark:text-gray-400 font-medium">
        {t('Не підтримується прошивкою', 'Not supported by firmware')}
      </span>
    );

  // Clock Sync presentation (null => legacy firmware, NEVER treated as failure)
  const clockSyncNode =
    dp.clockValid === true ? (
      <span className="text-emerald-700 dark:text-emerald-400">
        {t('Синхронізовано', 'Synchronized')}
      </span>
    ) : dp.clockValid === false ? (
      <span
        className={
          (dp.clockInvalidDurationMinutes ?? 0) > CLOCK_INVALID_CRITICAL_MIN
            ? 'text-red-600 dark:text-red-400'
            : (dp.clockInvalidDurationMinutes ?? 0) > CLOCK_INVALID_WARNING_MIN
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-gray-700 dark:text-gray-300'
        }
      >
        {t('Не синхронізовано', 'Not synchronized')}
      </span>
    ) : (
      <span className="text-gray-500 dark:text-gray-400 font-medium">
        {t('Н/Д (стара прошивка)', 'N/A (legacy firmware)')}
      </span>
    );

  const clockSubtext =
    dp.clockValid === false && dp.clockInvalidDurationMinutes !== null
      ? t(
          `Без синхронізації: ${Math.round(dp.clockInvalidDurationMinutes)} хв`,
          `Unsynchronized for: ${Math.round(dp.clockInvalidDurationMinutes)} min`
        )
      : undefined;

  // Autonomous buffering reserve description
  const reserveRateSubtext =
    dp.reserve.reserveMinutes !== null && dp.reserve.packetsPerMinute !== null
      ? (() => {
          const sourceLabel =
            dp.reserve.rateSource === 'nominal_5min'
              ? t('орієнтовно (цикл 5 хв)', 'estimated (5-min cycle)')
              : t('фактичний потік', 'actual traffic');
          const limitLabel =
            dp.reserve.limitingFactor === 'flash'
              ? t('обмеження: LittleFS', 'limited by: LittleFS')
              : t('обмеження: черга', 'limited by: queue');
          return `${sourceLabel} · ${dp.reserve.packetsPerMinute.toFixed(2)} ${t('пак./хв', 'pkt/min')} · ${limitLabel}`;
        })()
      : t('Недостатньо даних про потік пакетів або місткість черги', 'Insufficient packet rate or queue capacity data');

  const hasFlashCounters =
    dp.currentBootFlashCounters.flashErrors !== null ||
    dp.currentBootFlashCounters.flashCorrupt !== null ||
    dp.currentBootFlashCounters.flashRecovered !== null;

  const queueBarValue =
    rx.queueSize !== null
      ? `${rx.queueSize}${rx.queueCapacity !== null ? ` / ${rx.queueCapacity}` : ''} ${t('пак.', 'pkts')}${
          rx.queueFillPct !== null ? ` (${Math.round(rx.queueFillPct)}%)` : ''
        }`
      : t('Н/Д', 'N/A');

  const flashBarValue =
    dp.flashUsedBytes !== null && dp.flashTotalBytes !== null
      ? `${formatHeapKb(dp.flashUsedBytes, isEn)} / ${formatHeapKb(dp.flashTotalBytes, isEn)}${
          dp.flashFillPct !== null ? ` (${Math.round(dp.flashFillPct)}%)` : ''
        }`
      : t('Не підтримується прошивкою', 'Not supported by firmware');

  const formatAgeSec = (sec: number | null) => {
    if (sec === null || !Number.isFinite(sec)) return t('Н/Д', 'N/A');
    if (sec < 60) return `${Math.round(sec)} ${t('с', 's')}`;
    return `${Math.round(sec / 60)} ${t('хв', 'min')}`;
  };

  return (
    <article className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4 sm:p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-gray-100 dark:border-gray-800">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 flex items-center justify-center shrink-0">
            <Router className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-gray-900 dark:text-gray-100 truncate tabular-nums">
              {rx.receiverId}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
              {t('Прошивка', 'Firmware')}: {rx.firmware || t('не вказано', 'unspecified')}
              {' · '}
              {rx.bootId ? `boot ${rx.bootId}` : t('boot_id н/д', 'boot_id n/a')}
              {dp.hasDataProtectionTelemetry && (
                <>
                  {' · '}
                  {t('Захист даних LittleFS', 'LittleFS Data Protection')}
                </>
              )}
              {!isDemoMode && (
                <>
                  {' · '}
                  {rx.isVerifiedBinding
                    ? t('Перевірена прив’язка', 'Verified farm binding')
                    : t('Глобальний доступ адміністратора', 'Admin global view')}
                </>
              )}
            </p>
          </div>
        </div>

        <div className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${hb.surfaceClass} ${hb.textClass}`}>
          {rx.heartbeatStatus === 'fresh' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{hb.label}</span>
        </div>
      </div>

      {/* Offline non-hardware-failure disclaimer */}
      {rx.heartbeatStatus === 'offline' && (
        <div className="rounded-xl bg-red-50/70 dark:bg-red-950/25 border border-red-200 dark:border-red-900/50 px-3.5 py-2.5 text-xs text-red-900 dark:text-red-200 leading-relaxed">
          <span className="font-semibold">{t('Примітка:', 'Note:')} </span>
          {t(
            'Відсутність Heartbeat підтверджує лише відсутність звітів у таблиці, але не є підтвердженою апаратною поломкою приймача (можливе зникнення Wi-Fi, живлення або тимчасова помилка запису).',
            'Absence of Heartbeat confirms missing reports in the sheet, not a confirmed hardware failure (Wi-Fi, power, or upload interruption may be the cause).'
          )}
        </div>
      )}

      {/* 3 Logical Groups without metric duplication */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-5">
        {/* Group 1: Connectivity */}
        <div>
          <GroupHeader
            icon={<Wifi className="w-3.5 h-3.5" />}
            title={t('Зв’язок', 'Connectivity')}
          />
          <MetricRow
            label={t('Якість Wi-Fi', 'Wi-Fi Signal')}
            value={
              rx.wifiRssi !== null
                ? `${rx.wifiRssi} dBm · ${getWifiGradeLabel(rx.wifiQuality, isEn)}`
                : t('Н/Д', 'N/A')
            }
          />
          <MetricRow
            label={t('Стан LoRa', 'LoRa Status')}
            value={
              <span
                className={
                  rx.loraStatusOk === false
                    ? 'text-red-600 dark:text-red-400'
                    : rx.loraStatusOk === true
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : ''
                }
              >
                {rx.loraStatus || t('Н/Д', 'N/A')}
              </span>
            }
            subtext={
              rx.periodDeltas.loraInitFailures > 0
                ? t(
                    `Помилки ініціалізації (${periodSuffix}): +${rx.periodDeltas.loraInitFailures}`,
                    `Init failures (${periodSuffix}): +${rx.periodDeltas.loraInitFailures}`
                  )
                : undefined
            }
          />
          <MetricRow
            label={t('Останній Heartbeat', 'Last Heartbeat')}
            value={formatAgeMinutes(rx.heartbeatAgeMinutes, isEn)}
            subtext={rx.lastHeartbeatDateStr || undefined}
          />
        </div>

        {/* Group 2: Stability */}
        <div>
          <GroupHeader
            icon={<Cpu className="w-3.5 h-3.5" />}
            title={t('Стабільність', 'Stability')}
          />
          <MetricRow
            label={t('Тривалість роботи (uptime)', 'Uptime')}
            value={formatUptime(rx.uptimeSec, isEn)}
            subtext={
              rx.periodDeltas.rebootCount > 0
                ? t(
                    `Перезапусків ${periodSuffix}: ${rx.periodDeltas.rebootCount}`,
                    `Reboots (${periodSuffix}): ${rx.periodDeltas.rebootCount}`
                  )
                : t(`Без перезапусків ${periodSuffix}`, `No reboots (${periodSuffix})`)
            }
          />
          <MetricRow
            label={t('Причина останнього перезапуску', 'Last Reset Reason')}
            value={rx.resetReasonText || rx.resetReason || t('Н/Д', 'N/A')}
          />
          <MetricRow
            label={t('Помилки передавання даних', 'Upload Errors')}
            value={
              <span
                className={
                  rx.periodDeltas.uploadErrors > 0 ? 'text-amber-700 dark:text-amber-400' : ''
                }
              >
                +{rx.periodDeltas.uploadErrors} ({periodSuffix})
              </span>
            }
            subtext={rx.lastHttpCode !== null ? `HTTP ${rx.lastHttpCode}` : undefined}
          />
          <MetricRow
            label={t('Оперативна пам’ять ESP32', 'ESP32 Free Heap')}
            value={formatHeapKb(rx.freeHeapBytes, isEn)}
            subtext={
              rx.minFreeHeapBytes !== null
                ? t(
                    `Мін. за boot: ${formatHeapKb(rx.minFreeHeapBytes, isEn)}`,
                    `Min watermark: ${formatHeapKb(rx.minFreeHeapBytes, isEn)}`
                  )
                : undefined
            }
          />
        </div>
      </div>

      {rx.wifiNetwork && <WifiNetworkPanel network={rx.wifiNetwork} period={period} delivery={dp.deliveryDelay} />}

      {/* Group 3: Data Protection (RX v7.4) */}
      <div className="pt-4 border-t border-gray-100 dark:border-gray-800 space-y-4">
        <GroupHeader
          icon={<ShieldCheck className="w-3.5 h-3.5" />}
          title={t('Захист даних', 'Data Protection')}
        />

        {/* Dual Progress Bars: Queue (packets) vs LittleFS (KB) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <CompactProgressBar
            label={t('Черга буфера (пакети)', 'Buffer Queue (packets)')}
            valueText={queueBarValue}
            pct={rx.queueFillPct}
            warningPct={QUEUE_WARNING_PCT}
            criticalPct={QUEUE_CRITICAL_PCT}
            icon={<HardDrive className="w-3.5 h-3.5" />}
          />
          <CompactProgressBar
            label={t('Пам’ять LittleFS (КБ)', 'LittleFS Storage (KB)')}
            valueText={flashBarValue}
            pct={dp.flashFillPct}
            warningPct={FLASH_WARNING_PCT}
            criticalPct={FLASH_CRITICAL_PCT}
            icon={<Database className="w-3.5 h-3.5" />}
          />
        </div>

        {/* Data Protection Key Telemetry */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8">
          <div>
            <MetricRow
              label={t('Стан LittleFS', 'LittleFS Status')}
              value={flashReadyNode}
            />
            <MetricRow
              label={t('Пакетів у буфері LittleFS', 'Packets Stored in LittleFS')}
              value={
                dp.flashPending !== null
                  ? `${dp.flashPending} ${t('пак.', 'pkts')}`
                  : t('Н/Д', 'N/A')
              }
            />
            <MetricRow
              label={t('Запас автономного накопичення', 'Autonomous Buffering Reserve')}
              value={formatReserveDuration(dp.reserve.reserveMinutes, isEn)}
              subtext={reserveRateSubtext}
            />
          </div>

          <div>
            <MetricRow
              label={t('Синхронізація годинника', 'Clock Synchronization')}
              value={clockSyncNode}
              subtext={clockSubtext}
            />
            <MetricRow
              label={t('Пам’ять: помилки / пошкодження / відновлення', 'Flash: Errors / Corrupt / Recovered')}
              value={
                hasFlashCounters ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className={dp.periodFlashDeltas.flashErrors > 0 ? 'text-amber-700 dark:text-amber-400' : ''}>
                      +{dp.periodFlashDeltas.flashErrors}
                    </span>
                    <span className="text-gray-400">/</span>
                    <span className={dp.periodFlashDeltas.flashCorrupt > 0 ? 'text-red-600 dark:text-red-400' : ''}>
                      +{dp.periodFlashDeltas.flashCorrupt}
                    </span>
                    <span className="text-gray-400">/</span>
                    <span className={dp.periodFlashDeltas.flashRecovered > 0 ? 'text-blue-600 dark:text-blue-400' : ''}>
                      +{dp.periodFlashDeltas.flashRecovered}
                    </span>
                  </span>
                ) : (
                  <span className="text-gray-500 dark:text-gray-400 font-medium">
                    {t('Н/Д (стара прошивка)', 'N/A (legacy firmware)')}
                  </span>
                )
              }
              subtext={
                hasFlashCounters
                  ? t(`Приріст ${periodSuffix} (з урахуванням boot_id)`, `Delta ${periodSuffix} (boot-aware)`)
                  : undefined
              }
            />
            <MetricRow
              label={t('Затримка доставки (ост. / медіана)', 'Delivery Delay (latest / median)')}
              value={
                dp.deliveryDelay.hasData
                  ? `${formatDelaySeconds(dp.deliveryDelay.latestDelaySec, isEn)} / ${formatDelaySeconds(dp.deliveryDelay.medianDelaySec, isEn)}`
                  : dp.deliveryDelay.excludedUnknownCount > 0
                    ? t('Немає записів із валідним часом', 'No valid-time records')
                    : t('Н/Д (старий формат data)', 'N/A (legacy data sheet)')
              }
              subtext={
                dp.deliveryDelay.hasData
                  ? t(
                      `P95: ${formatDelaySeconds(dp.deliveryDelay.p95DelaySec, isEn)} · Макс.: ${formatDelaySeconds(dp.deliveryDelay.maxDelaySec, isEn)} · > 60 с: ${dp.deliveryDelay.delayedOver60sCount}`,
                      `P95: ${formatDelaySeconds(dp.deliveryDelay.p95DelaySec, isEn)} · Max: ${formatDelaySeconds(dp.deliveryDelay.maxDelaySec, isEn)} · > 60s: ${dp.deliveryDelay.delayedOver60sCount}`
                    )
                  : undefined
              }
            />
          </div>
        </div>

        {/* Explicit Buffering Reserve Disclaimer */}
        <div className="flex items-start gap-2 text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed">
          <Clock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-gray-400" />
          <span>
            {t(
              'Запас автономного накопичення показує орієнтовний час буферизації пакетів при відсутності інтернету за наявності живлення приймача (не є часом роботи без електроживлення).',
              'Autonomous buffering reserve estimates packet storage time during an internet outage while powered (it is not battery/power backup runtime).'
            )}
          </span>
        </div>
      </div>

      {/* Collapsible Advanced Diagnostics (closed by default) */}
      <div className="pt-2 border-t border-gray-100 dark:border-gray-800">
        <button
          type="button"
          onClick={() => setShowAdvanced((prev) => !prev)}
          aria-expanded={showAdvanced}
          className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-950/60 hover:bg-gray-100 dark:hover:bg-gray-800/80 border border-gray-200/80 dark:border-gray-800 flex items-center justify-between gap-2 text-xs font-semibold text-gray-700 dark:text-gray-200 transition-colors"
        >
          <span>{t('Розширена діагностика', 'Advanced Diagnostics')}</span>
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500 dark:text-gray-400">
            <span>{showAdvanced ? t('Згорнути', 'Collapse') : t('Розгорнути', 'Expand')}</span>
            {showAdvanced ? (
              <ChevronUp className="w-4 h-4 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 shrink-0" />
            )}
          </span>
        </button>

        {showAdvanced && (
          <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-800 space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8">
              <div>
                <MetricRow
                  label={t('Прийнято / записано пакетів', 'RX / Uploaded Packets')}
                  value={`+${rx.periodDeltas.rxPackets} / +${rx.periodDeltas.uploadedPackets} (${periodSuffix})`}
                  subtext={t(
                    `Поточний boot: ${rx.currentBootCounters.rxPackets ?? '—'} / ${rx.currentBootCounters.uploadedPackets ?? '—'}`,
                    `Current boot: ${rx.currentBootCounters.rxPackets ?? '—'} / ${rx.currentBootCounters.uploadedPackets ?? '—'}`
                  )}
                />
                <MetricRow
                  label={t('Відкинуті пакети (переповнення черги)', 'Dropped Packets (Queue Overflow)')}
                  value={
                    <span
                      className={
                        rx.periodDeltas.droppedPackets > 0 ? 'text-red-600 dark:text-red-400' : ''
                      }
                    >
                      +{rx.periodDeltas.droppedPackets} ({periodSuffix})
                    </span>
                  }
                  subtext={
                    rx.currentBootCounters.droppedPackets !== null
                      ? t(
                          `Поточний boot: ${rx.currentBootCounters.droppedPackets}`,
                          `Current boot: ${rx.currentBootCounters.droppedPackets}`
                        )
                      : undefined
                  }
                />
                <MetricRow
                  label={t('Відновлення LoRa', 'LoRa Recoveries')}
                  value={`+${rx.periodDeltas.loraRecoveries} (${periodSuffix})`}
                  subtext={
                    rx.currentBootCounters.loraRecoveries !== null
                      ? t(
                          `Поточний boot: ${rx.currentBootCounters.loraRecoveries}`,
                          `Current boot: ${rx.currentBootCounters.loraRecoveries}`
                        )
                      : undefined
                  }
                />
                <MetricRow
                  label={t('CRC / Невалідні / Дублікати', 'CRC / Invalid / Duplicates')}
                  value={`+${rx.periodDeltas.crcErrors} / +${rx.periodDeltas.invalidPackets} / +${rx.periodDeltas.duplicates} (${periodSuffix})`}
                  subtext={t(
                    'CRC-помилки — лише пошкоджені кадри на приймачі, не повні втрати радіопакетів',
                    'CRC errors reflect corrupted frames at receiver only, not total lost radio packets'
                  )}
                />
              </div>

              <div>
                <MetricRow
                  label={t('Вік подій (RX / валідний / запис)', 'Event Ages (RX / Valid / Upload)')}
                  value={`${formatAgeSec(rx.lastRxAgeSec)} · ${formatAgeSec(rx.lastValidAgeSec)} · ${formatAgeSec(rx.lastUploadAgeSec)}`}
                />
                <MetricRow
                  label={t('Якість міток часу (time_quality)', 'Timestamp Quality (time_quality)')}
                  value={
                    dp.timeQuality.hasColumn
                      ? `${dp.timeQuality.receiverClockCount} / ${dp.timeQuality.reconstructedCount} / ${dp.timeQuality.unknownCount}`
                      : t('Немає стовпця L (старий формат)', 'No column L (legacy format)')
                  }
                  subtext={
                    dp.timeQuality.hasColumn
                      ? t(
                          'receiver_clock / reconstructed / unknown (unknown виключено з вологості та затримок)',
                          'receiver_clock / reconstructed / unknown (unknown excluded from moisture & delay)'
                        )
                      : undefined
                  }
                />
                {hasFlashCounters && (
                  <MetricRow
                    label={t('Лічильники LittleFS (поточний boot)', 'LittleFS Boot Counters')}
                    value={`${dp.currentBootFlashCounters.flashErrors ?? '—'} / ${dp.currentBootFlashCounters.flashCorrupt ?? '—'} / ${dp.currentBootFlashCounters.flashRecovered ?? '—'}`}
                    subtext={t(
                      'flash_errors / flash_corrupt / flash_recovered',
                      'flash_errors / flash_corrupt / flash_recovered'
                    )}
                  />
                )}
                <MetricRow
                  label={t('Ідентифікатори сесії', 'Session Identifiers')}
                  value={`seq ${rx.heartbeatSeq ?? '—'} · ${rx.resetReason || t('н/д', 'n/a')}`}
                  subtext={rx.bootId ? `boot_id: ${rx.bootId}` : undefined}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </article>
  );
};

const StationDiagnosticCard: React.FC<{
  station: StationDiagnosticSummary;
  period: DiagnosticsPeriod;
}> = ({ station, period }) => {
  const { isEn, t } = useLanguage();
  const lora = getLoraGradePresentation(station.loraQuality, isEn);

  const periodLabel =
    period === '24h'
      ? t('24 год', '24h')
      : period === '7d'
        ? t('7 дн', '7d')
        : t('30 дн', '30d');

  return (
    <article className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4 sm:p-5 flex flex-col gap-3">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-gray-100 dark:border-gray-800">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-gray-900 dark:text-gray-100 truncate">
            {station.label}
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 tabular-nums mt-0.5">
            {station.isOffline
              ? t('Немає свіжих пакетів', 'No recent packets')
              : t('На зв’язку', 'Online')}
            {' · '}
            {formatAgeMinutes(station.lastMeasurementAgeMinutes, isEn)}
            {' · '}
            {t(`${station.packetCountInPeriod} пак. (${periodLabel})`, `${station.packetCountInPeriod} pkts (${periodLabel})`)}
          </p>
        </div>

        <div className="text-right shrink-0">
          <div className="text-[11px] text-gray-500 dark:text-gray-400">
            {t('Якість LoRa', 'LoRa Quality')}
          </div>
          <div className={`text-xs sm:text-sm font-bold ${lora.textClass}`}>
            {lora.label}
          </div>
        </div>
      </div>

      {/* Key Telemetry Rows */}
      <div>
        <MetricRow
          label={t('RSSI (поточний / середній / мін.)', 'RSSI (curr / avg / min)')}
          value={
            station.hasRadioMetrics && station.currentRssi !== null
              ? `${station.currentRssi} / ${station.avgRssi ?? '—'} / ${station.minRssi ?? '—'} dBm`
              : t('Н/Д (старий формат)', 'N/A (legacy format)')
          }
        />
        <MetricRow
          label={t('SNR (поточний / середній / мін.)', 'SNR (curr / avg / min)')}
          value={
            station.hasRadioMetrics && station.currentSnr !== null
              ? `${station.currentSnr} / ${station.avgSnr ?? '—'} / ${station.minSnr ?? '—'} dB`
              : t('Н/Д (старий формат)', 'N/A (legacy format)')
          }
        />
        <MetricRow
          label={t('Акумулятор (з корекцією)', 'Battery (corrected)')}
          value={
            station.battery.correctedVoltage !== null
              ? `${station.battery.correctedVoltage.toFixed(2)} ${t('В', 'V')}${
                  station.battery.percent !== null ? ` · ${station.battery.percent}%` : ''
                }`
              : station.battery.percent !== null
                ? `${station.battery.percent}% (${t('некалібр.', 'uncal.')})`
                : t('Н/Д', 'N/A')
          }
          subtext={
            station.battery.receivedVoltage !== null
              ? t(
                  `Сира: ${station.battery.receivedVoltage.toFixed(2)} В · k=${station.battery.correction.toFixed(3)}`,
                  `Raw: ${station.battery.receivedVoltage.toFixed(2)} V · k=${station.battery.correction.toFixed(3)}`
                )
              : undefined
          }
        />
        <MetricRow
          label={t('Останнє вимірювання', 'Last Measurement')}
          value={station.lastMeasurementDateStr || t('Немає записів', 'No records')}
        />
        <MetricRow
          label={t('Фактичний інтервал пакетів', 'Actual Packet Interval')}
          value={
            station.medianIntervalMinutes !== null
              ? `${station.medianIntervalMinutes} ${t('хв (медіана)', 'min (median)')}`
              : t('Н/Д', 'N/A')
          }
          subtext={
            station.avgIntervalMinutes !== null
              ? t(
                  `Останній: ${station.lastIntervalMinutes ?? '—'} хв · Сер.: ${station.avgIntervalMinutes} хв · Макс.: ${station.maxIntervalMinutes ?? '—'} хв`,
                  `Last: ${station.lastIntervalMinutes ?? '—'} m · Avg: ${station.avgIntervalMinutes} m · Max: ${station.maxIntervalMinutes ?? '—'} m`
                )
              : undefined
          }
        />
        <MetricRow
          label={t('Пропуски вимірювань (орієнтовно)', 'Missed Measurements (approx.)')}
          value={
            station.estimatedLossPct !== null
              ? `~${station.estimatedLossPct}%`
              : t('Недостатньо даних', 'Insufficient data')
          }
          subtext={
            station.estimatedLossPct !== null
              ? t(
                  `≈ ${station.estimatedMissedPackets} пропусків · наближена оцінка без номерів пакетів (допуск відхилення від 5 хв)`,
                  `≈ ${station.estimatedMissedPackets} gaps · estimate without packet seq numbers (5 min jitter tolerated)`
                )
              : undefined
          }
        />
      </div>

      {/* LoRa Assessment Explanation */}
      <div className="pt-1 border-t border-gray-100 dark:border-gray-800 space-y-1">
        <p className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed">
          {isEn ? station.loraQualityReasonEn : station.loraQualityReasonUk}
        </p>
        {station.unknownTimePacketCount > 0 && (
          <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-relaxed tabular-nums">
            {t(
              `Виключено ${station.unknownTimePacketCount} записів із time_quality = unknown (не враховуються у вологості, інтервалах і затримках).`,
              `Excluded ${station.unknownTimePacketCount} row(s) with time_quality = unknown (not used for moisture, intervals, or delivery delay).`
            )}
          </p>
        )}
      </div>
    </article>
  );
};

const AlertItem: React.FC<{ alert: DiagnosticAlert }> = ({ alert }) => {
  const { isEn, t } = useLanguage();
  const isCritical = alert.severity === 'critical';
  const isWarning = alert.severity === 'warning';

  const containerStyle = isCritical
    ? 'bg-red-50/70 dark:bg-red-950/25 border-red-200 dark:border-red-900/60'
    : isWarning
      ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-900/60'
      : 'bg-blue-50/70 dark:bg-blue-950/25 border-blue-200 dark:border-blue-900/60';

  const iconColor = isCritical
    ? 'text-red-600 dark:text-red-400'
    : isWarning
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-blue-600 dark:text-blue-400';

  return (
    <div className={`rounded-xl border p-3.5 sm:p-4 space-y-2 ${containerStyle}`}>
      <div className="flex items-start gap-2.5">
        {isCritical ? (
          <AlertOctagon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
        ) : isWarning ? (
          <AlertTriangle className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
        ) : (
          <Info className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="text-xs sm:text-sm font-bold text-gray-900 dark:text-gray-100">
              {isEn ? alert.titleEn : alert.titleUk}
            </h4>
            <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
              {alert.targetType === 'receiver'
                ? t('Приймач', 'Receiver')
                : t('Станція', 'Station')}
              {' · '}
              {isCritical
                ? t('Критично', 'Critical')
                : isWarning
                  ? t('Попередження', 'Warning')
                  : t('Інформація', 'Info')}
            </span>
          </div>
          <div className="text-xs text-gray-800 dark:text-gray-200 leading-relaxed">
            <span className="font-semibold text-gray-900 dark:text-white">
              {t('Підтверджений факт:', 'Confirmed fact:')}{' '}
            </span>
            {isEn ? alert.confirmedFactEn : alert.confirmedFactUk}
          </div>
          <div className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
            <span className="font-semibold text-gray-900 dark:text-white">
              {t('Ймовірна причина:', 'Probable cause:')}{' '}
            </span>
            {isEn ? alert.probableCauseEn : alert.probableCauseUk}
          </div>
          <div className="text-[11px] text-gray-600 dark:text-gray-400 leading-relaxed">
            <span className="font-semibold">{t('Рекомендація:', 'Recommendation:')} </span>
            {isEn ? alert.recommendationEn : alert.recommendationUk}
          </div>
        </div>
      </div>
    </div>
  );
};

const TechnicalDiagnosticsView: React.FC<TechnicalDiagnosticsViewProps> = ({
  enterprise,
  enterpriseDisplayName,
  sensorColumns,
  sensorLabels,
  sensorCalibrations,
  isAdmin,
  isDemoMode,
  isDarkMode,
  onBack,
}) => {
  const { isEn, locale, t } = useLanguage();
  const [period, setPeriod] = useState<DiagnosticsPeriod>('24h');
  const [dataset, setDataset] = useState<DiagnosticsDataset | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedReceiverId, setSelectedReceiverId] = useState<string | null>(null);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState<boolean>(false);
  const [lastDownloadedFormat, setLastDownloadedFormat] = useState<DiagnosticsReportFormat | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isExportMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExportMenuOpen]);

  const verifiedBoundIds = useMemo(
    () => (enterprise.boundReceiverIds ?? []).map((id) => id.trim()).filter(Boolean),
    [enterprise.boundReceiverIds]
  );

  // Only fetch receiver_status when in demo mode, when user is admin, or when verified bindings exist
  const shouldFetchReceiverStatus = isDemoMode || isAdmin || verifiedBoundIds.length > 0;

  const fetchDiagnostics = useCallback(
    async (forceRefresh = false) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setError(null);

      try {
        const result = await loadEnterpriseDiagnostics({
          enterpriseId: enterprise.id,
          sheetId: enterprise.sheetId,
          sheetName: enterprise.sheetName,
          period,
          includeReceiverStatus: shouldFetchReceiverStatus,
          isDemoMode,
          forceRefresh,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setDataset(result);
        }
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setError(
          err instanceof Error
            ? err.message
            : t('Не вдалося завантажити технічну діагностику.', 'Failed to load technical diagnostics.')
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [enterprise.id, enterprise.sheetId, enterprise.sheetName, period, shouldFetchReceiverStatus, isDemoMode, t]
  );

  useEffect(() => {
    fetchDiagnostics(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchDiagnostics]);

  const stations = useMemo(() => {
    if (!dataset) return [];
    return buildStationDiagnosticsSummaries({
      rows: dataset.sensorRows,
      sensorColumns,
      sensorLabels,
      sensorCalibrations,
      period,
      referenceNowMs: dataset.referenceNowMs,
    });
  }, [dataset, sensorColumns, sensorLabels, sensorCalibrations, period]);

  const activeSensorCount = useMemo(() => {
    const withPackets = stations.filter((s) => s.packetCountInPeriod > 0).length;
    return withPackets > 0 ? withPackets : Math.max(sensorColumns.length, stations.length);
  }, [stations, sensorColumns.length]);

  // All receivers parsed from the spreadsheet (with RX v7.4 Data Protection & delivery delay analytics)
  const allReceivers = useMemo(() => {
    if (!dataset || !dataset.hasReceiverStatusSheet) return [];
    return buildReceiverDiagnosticsSummaries({
      rows: dataset.receiverRows,
      sensorRows: dataset.sensorRows,
      activeSensorCount,
      period,
      referenceNowMs: dataset.referenceNowMs,
      verifiedBoundReceiverIds: verifiedBoundIds,
    });
  }, [dataset, activeSensorCount, period, verifiedBoundIds]);

  // Enforce strict isolation: non-admin users see ONLY explicitly verified bound receivers (never inferred by sensor ID!)
  const visibleReceivers = useMemo(() => {
    if (isDemoMode || isAdmin) return allReceivers;
    return allReceivers.filter((rx) => rx.isVerifiedBinding);
  }, [allReceivers, isDemoMode, isAdmin]);

  const hiddenGlobalReceiverCount = allReceivers.length - visibleReceivers.length;

  useEffect(() => {
    if (visibleReceivers.length === 0) {
      setSelectedReceiverId(null);
      return;
    }
    if (!selectedReceiverId || !visibleReceivers.some((r) => r.receiverId === selectedReceiverId)) {
      setSelectedReceiverId(visibleReceivers[0].receiverId);
    }
  }, [visibleReceivers, selectedReceiverId]);

  const alerts = useMemo(() => {
    if (!dataset) return [];
    return generateDiagnosticAlerts({
      receivers: visibleReceivers,
      stations,
      period,
      includeReceivers: visibleReceivers.length > 0,
      hasReceiverStatusSheet: dataset.hasReceiverStatusSheet,
    });
  }, [dataset, visibleReceivers, stations, period]);

  const stationSeries = useMemo(() => {
    if (!dataset) {
      return {
        rssiSeries: [],
        snrSeries: [],
        voltageSeries: [],
        intervalSeries: [],
        deliveryDelaySeries: [],
      };
    }
    return buildStationChartSeries({
      rows: dataset.sensorRows,
      sensorCalibrations,
      period,
      referenceNowMs: dataset.referenceNowMs,
    });
  }, [dataset, sensorCalibrations, period]);

  const receiverSeries = useMemo(() => {
    if (!dataset || !selectedReceiverId) return [];
    return buildReceiverChartSeries({
      rows: dataset.receiverRows,
      receiverId: selectedReceiverId,
      period,
      referenceNowMs: dataset.referenceNowMs,
    });
  }, [dataset, selectedReceiverId, period]);

  const onlineStationsCount = stations.filter((s) => !s.isOffline).length;
  const criticalAlertCount = alerts.filter((a) => a.severity === 'critical').length;

  const handleDownloadReport = useCallback(
    (format: DiagnosticsReportFormat) => {
      if (!dataset) return;
      downloadDiagnosticsReport(
        {
          enterpriseName: enterpriseDisplayName,
          enterpriseId: enterprise.id,
          period,
          dataset,
          visibleReceivers,
          stations,
          alerts,
          isDemoMode,
          isEn,
          locale,
        },
        format
      );
      setIsExportMenuOpen(false);
      setLastDownloadedFormat(format);
      window.setTimeout(() => {
        setLastDownloadedFormat((prev) => (prev === format ? null : prev));
      }, 2200);
    },
    [
      dataset,
      enterpriseDisplayName,
      enterprise.id,
      period,
      visibleReceivers,
      stations,
      alerts,
      isDemoMode,
      isEn,
      locale,
    ]
  );

  return (
    <div className="w-full min-h-screen min-h-[100dvh] bg-gray-200 dark:bg-black flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 w-full bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-b border-gray-200 dark:border-gray-800">
        <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-5 py-2.5 sm:py-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="whitespace-nowrap">
                {t('Дашборд поливу', 'Irrigation Dashboard')}
              </span>
            </button>

            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-bold text-gray-900 dark:text-white tracking-tight truncate flex items-center gap-2">
                <Activity className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{t('Технічна діагностика', 'Technical Diagnostics')}</span>
              </h1>
              <p className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 truncate">
                {enterpriseDisplayName}
                {dataset && (
                  <>
                    {' · '}
                    {isDemoMode
                      ? t('Модельні дані (15.07.2027)', 'Modeled demo data (Jul 15, 2027)')
                      : `${t('Оновлено', 'Updated')}: ${new Date(dataset.fetchedAtMs).toLocaleTimeString(
                          locale,
                          { hour: '2-digit', minute: '2-digit', second: '2-digit' }
                        )}`}
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Period Segmented Switcher */}
            <div
              role="group"
              aria-label={t('Період діагностики', 'Diagnostics period')}
              className="inline-flex items-center p-1 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700"
            >
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriod(opt.id)}
                  className={`min-h-[32px] px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    period === opt.id
                      ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  {isEn ? opt.labelEn : opt.labelUk}
                </button>
              ))}
            </div>

            {/* Download Report Menu */}
            <div className="relative shrink-0" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setIsExportMenuOpen((prev) => !prev)}
                disabled={!dataset || isLoading}
                aria-expanded={isExportMenuOpen}
                aria-haspopup="menu"
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-100 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                title={t('Завантажити звіт технічної діагностики', 'Download technical diagnostics report')}
              >
                {lastDownloadedFormat ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <Download className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline whitespace-nowrap">
                  {lastDownloadedFormat
                    ? t('Звіт збережено', 'Report saved')
                    : t('Завантажити звіт', 'Download report')}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-gray-500 dark:text-gray-400 transition-transform duration-150 ${
                    isExportMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isExportMenuOpen && dataset && (
                <div
                  role="menu"
                  aria-label={t('Формат звіту діагностики', 'Diagnostics report format')}
                  className="absolute right-0 top-full mt-2 w-[276px] bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 p-1.5 z-50"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleDownloadReport('html')}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors flex items-start gap-2.5"
                  >
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-gray-900 dark:text-gray-100">
                        {t('Повний звіт (HTML / друк PDF)', 'Full Report (HTML / Print PDF)')}
                      </div>
                      <div className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug mt-0.5">
                        {t(
                          'Оформлений документ із таблицями, приймачами й попередженнями',
                          'Formatted document with tables, receivers, and alerts'
                        )}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleDownloadReport('csv')}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors flex items-start gap-2.5"
                  >
                    <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                      <FileSpreadsheet className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-gray-900 dark:text-gray-100">
                        {t('Таблиця для Excel (CSV)', 'Spreadsheet for Excel (CSV)')}
                      </div>
                      <div className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug mt-0.5">
                        {t(
                          'Зведення, попередження, приймачі й датчики в UTF-8',
                          'Summary, alerts, receivers, and sensors in UTF-8'
                        )}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleDownloadReport('json')}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors flex items-start gap-2.5"
                  >
                    <div className="w-8 h-8 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 flex items-center justify-center shrink-0 mt-0.5">
                      <Braces className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-gray-900 dark:text-gray-100">
                        {t('Технічний знімок (JSON)', 'Technical Snapshot (JSON)')}
                      </div>
                      <div className="text-[11px] text-gray-500 dark:text-gray-400 leading-snug mt-0.5">
                        {t(
                          'Структурована телеметрія для інженерного аналізу',
                          'Structured telemetry for engineering support'
                        )}
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => fetchDiagnostics(true)}
              disabled={isLoading}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50 shrink-0"
              title={t('Оновити технічні дані', 'Refresh diagnostics')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline whitespace-nowrap">
                {t('Оновити', 'Refresh')}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="w-full max-w-[1600px] mx-auto px-3 sm:px-5 py-5 pb-16 space-y-6">
        {isLoading && !dataset ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3">
            <Loader />
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
              {t(
                'Завантаження технічної телеметрії з Google Sheets...',
                'Loading hardware telemetry from Google Sheets...'
              )}
            </p>
          </div>
        ) : error && !dataset ? (
          <div className="max-w-lg mx-auto my-12 bg-white dark:bg-gray-900 rounded-2xl border border-red-200 dark:border-red-900/60 p-6 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-red-500 mx-auto" />
            <h2 className="text-base font-bold text-gray-900 dark:text-white">
              {t('Помилка завантаження діагностики', 'Failed to load diagnostics')}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">{error}</p>
            <button
              type="button"
              onClick={() => fetchDiagnostics(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {t('Спробувати знову', 'Retry')}
            </button>
          </div>
        ) : dataset ? (
          <>
            {/* Compact KPI Overview Strip (4 columns) */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4">
                <div className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{t('Станції на зв’язку', 'Stations Online')}</span>
                </div>
                <div className="mt-1.5 text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tabular-nums">
                  {onlineStationsCount} / {stations.length}
                </div>
                <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                  {dataset.hasRadioColumns
                    ? t('RSSI та SNR доступні', 'RSSI & SNR available')
                    : t('Режим сумісності (без RSSI/SNR)', 'Legacy mode (no RSSI/SNR)')}
                </p>
              </div>

              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4">
                <div className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>{t('Приймачі у звіті', 'Receivers Monitored')}</span>
                </div>
                <div className="mt-1.5 text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tabular-nums">
                  {visibleReceivers.length}
                </div>
                <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                  {!shouldFetchReceiverStatus
                    ? t('Глобальна панель лише для адміна', 'Global view restricted to admin')
                    : dataset.hasReceiverStatusSheet
                      ? t('Аркуш receiver_status активний', 'receiver_status sheet active')
                      : t('Аркуш receiver_status відсутній', 'receiver_status sheet absent')}
                </p>
              </div>

              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4">
                <div className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>{t('Активні попередження', 'Active Alerts')}</span>
                </div>
                <div className="mt-1.5 text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tabular-nums">
                  {alerts.length}
                </div>
                <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
                  {criticalAlertCount > 0
                    ? t(`Критичних: ${criticalAlertCount}`, `Critical: ${criticalAlertCount}`)
                    : t('Критичних подій немає', 'No critical events')}
                </p>
              </div>

              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4">
                <div className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                  <Signal className="w-3.5 h-3.5 text-gray-500" />
                  <span>{t('Оброблено записів', 'Samples Loaded')}</span>
                </div>
                <div className="mt-1.5 text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tabular-nums">
                  {dataset.sensorRows.length.toLocaleString(locale)}
                </div>
                <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
                  {dataset.rowLimitReached
                    ? t('Застосовано ліміт вибірки для швидкодії', 'Bounded sample limit applied')
                    : t('Обмежена вибірка за обраним періодом', 'Period-bounded query')}
                </p>
              </div>
            </section>

            {/* Section 6: Automatic Alerts */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-gray-100">
                  {t('Автоматичні попередження', 'Automatic Diagnostic Alerts')}
                </h2>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {t(
                    'Чітке розділення підтверджених фактів телеметрії та ймовірних причин',
                    'Clear separation of confirmed telemetry facts and probable causes'
                  )}
                </span>
              </div>

              {alerts.length > 0 ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {alerts.map((alert) => (
                    <AlertItem key={alert.id} alert={alert} />
                  ))}
                </div>
              ) : (
                <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 px-4 py-3.5 flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <p className="text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-200">
                    {t(
                      'За обраний період критичних відхилень у роботі обладнання та радіозв’язку не зафіксовано.',
                      'No critical hardware or radio anomalies detected during the selected period.'
                    )}
                  </p>
                </div>
              )}
            </section>

            {/* Section 3: Receiver Diagnostics */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                  <Wifi className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{t('Діагностика приймача', 'Receiver Diagnostics')}</span>
                </h2>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {t(
                    'Пороги Heartbeat: ≤ 10 хв актуальні · 10–20 хв затримка · > 20 хв відсутній зв’язок',
                    'Heartbeat thresholds: ≤ 10m fresh · 10–20m delayed · > 20m offline'
                  )}
                </span>
              </div>

              {!isDemoMode && !isAdmin && verifiedBoundIds.length === 0 ? (
                <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-5 flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                      {t(
                        'Діагностика приймачів обмежена правилами ізоляції господарств',
                        'Receiver diagnostics restricted by farm isolation policy'
                      )}
                    </h3>
                    <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed max-w-3xl">
                      {t(
                        'До реалізації перевіреної прив’язки приймачів до конкретних господарств глобальна діагностика приймачів доступна лише адміністратору. Приймачі не прив’язуються автоматично за номерами датчиків задля безпеки даних. Діагностика датчиків вашого господарства доступна нижче.',
                        'Until verified receiver-to-farm binding is configured, global receiver diagnostics are restricted to administrators. Receivers are never bound solely by sensor numbers to maintain strict farm isolation. Your farm’s sensor diagnostics remain fully available below.'
                      )}
                    </p>
                  </div>
                </div>
              ) : !dataset.hasReceiverStatusSheet ? (
                <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-5 flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-500 flex items-center justify-center shrink-0">
                    <Info className="w-4 h-4" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                      {t('Немає діагностичних даних приймача', 'No receiver diagnostic data')}
                    </h3>
                    <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed max-w-3xl">
                      {t(
                        'У Google Таблиці цього господарства ще відсутній аркуш receiver_status або приймач працює на попередній версії прошивки. Усі агрономічні дані та діагностика датчиків продовжують працювати у штатному режимі.',
                        'This farm’s Google Sheet does not yet contain a receiver_status tab or the receiver runs legacy firmware. All agronomic data and sensor diagnostics continue operating normally.'
                      )}
                    </p>
                  </div>
                </div>
              ) : visibleReceivers.length === 0 ? (
                <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-5 text-xs text-gray-600 dark:text-gray-400">
                  {hiddenGlobalReceiverCount > 0
                    ? t(
                        `Знайдено ${hiddenGlobalReceiverCount} неприв’язаних приймачів у receiver_status (приховано відповідно до політики ізоляції).`,
                        `${hiddenGlobalReceiverCount} unbound receiver(s) found in receiver_status (hidden by farm isolation policy).`
                      )
                    : t(
                        'Аркуш receiver_status порожній — ще не надійшло жодного Heartbeat.',
                        'The receiver_status sheet is empty — no Heartbeat has been received yet.'
                      )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {visibleReceivers.map((rx) => (
                    <ReceiverCard
                      key={rx.receiverId}
                      rx={rx}
                      period={period}
                      isDemoMode={isDemoMode}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Section 4: Sensor Diagnostics */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                  <BatteryCharging className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{t('Діагностика датчиків', 'Sensor Diagnostics')}</span>
                </h2>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {t(
                    'Пропуски розраховуються орієнтовно з допуском випадкового відхилення інтервалу від 5 хв',
                    'Missed packet share is estimated with random jitter tolerance around the 5-minute cadence'
                  )}
                </span>
              </div>

              {stations.length === 0 ? (
                <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 text-center text-xs text-gray-500 dark:text-gray-400">
                  {t(
                    'Для цього господарства ще не виявлено записів датчиків у вибраному періоді.',
                    'No sensor records found for this farm in the selected period.'
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {stations.map((station) => (
                    <StationDiagnosticCard
                      key={station.sensorKey}
                      station={station}
                      period={period}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Section 5: Interactive Charts */}
            <DiagnosticsCharts
              period={period}
              stations={stations}
              stationSeries={stationSeries}
              receivers={visibleReceivers}
              selectedReceiverId={selectedReceiverId}
              onSelectReceiverId={setSelectedReceiverId}
              receiverSeries={receiverSeries}
              canViewReceivers={visibleReceivers.length > 0}
              isDarkMode={isDarkMode}
            />
          </>
        ) : null}
      </main>
    </div>
  );
};

export default TechnicalDiagnosticsView;

