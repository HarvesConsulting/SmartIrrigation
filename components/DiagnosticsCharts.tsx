import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLanguage } from '../contexts/LanguageContext';
import type {
  DiagnosticsPeriod,
  ReceiverChartPoint,
  ReceiverDiagnosticsSummary,
  StationDiagnosticSummary,
} from '../types/diagnostics';
import type { StationDiagnosticSeriesBundle } from '../utils/diagnosticsEngine';

const STATION_CHART_COLORS = [
  '#059669', // emerald-600
  '#2563eb', // blue-600
  '#d97706', // amber-600
  '#dc2626', // red-600
  '#7c3aed', // violet-600
  '#0891b2', // cyan-600
  '#db2777', // pink-600
  '#4f46e5', // indigo-600
];

interface DiagnosticsChartsProps {
  period: DiagnosticsPeriod;
  stations: StationDiagnosticSummary[];
  stationSeries: StationDiagnosticSeriesBundle;
  receivers: ReceiverDiagnosticsSummary[];
  selectedReceiverId: string | null;
  onSelectReceiverId: (id: string) => void;
  receiverSeries: ReceiverChartPoint[];
  canViewReceivers: boolean;
  isDarkMode: boolean;
}

const ChartCard: React.FC<{
  title: string;
  subtitle: string;
  emptyText: string;
  hasData: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, emptyText, hasData, children }) => (
  <section className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4 sm:p-5 flex flex-col gap-3">
    <div className="flex flex-col gap-0.5">
      <h3 className="text-sm sm:text-base font-bold text-gray-900 dark:text-gray-100 leading-snug">
        {title}
      </h3>
      <p className="text-xs text-gray-500 dark:text-gray-400">{subtitle}</p>
    </div>
    {hasData ? (
      <div className="w-full h-[240px] sm:h-[270px] min-w-0">{children}</div>
    ) : (
      <div className="w-full h-[180px] flex items-center justify-center rounded-xl bg-gray-50 dark:bg-gray-950/60 border border-dashed border-gray-200 dark:border-gray-800 px-4 text-center">
        <p className="text-xs font-medium text-gray-500 dark:text-gray-400 max-w-md">
          {emptyText}
        </p>
      </div>
    )}
  </section>
);

const DiagnosticsCharts: React.FC<DiagnosticsChartsProps> = ({
  period,
  stations,
  stationSeries,
  receivers,
  selectedReceiverId,
  onSelectReceiverId,
  receiverSeries,
  canViewReceivers,
  isDarkMode,
}) => {
  const { t } = useLanguage();
  const [hiddenStations, setHiddenStations] = useState<Set<string>>(new Set());

  const visibleStations = useMemo(
    () => stations.filter((st) => !hiddenStations.has(st.sensorKey)),
    [stations, hiddenStations]
  );

  const toggleStation = (sensorKey: string) => {
    setHiddenStations((prev) => {
      const next = new Set(prev);
      if (next.has(sensorKey)) {
        next.delete(sensorKey);
      } else if (stations.length - next.size > 1) {
        // Keep at least one station visible
        next.add(sensorKey);
      }
      return next;
    });
  };

  const resetStationFilter = () => setHiddenStations(new Set());

  const axisColor = isDarkMode ? '#9ca3af' : '#6b7280';
  const gridColor = isDarkMode ? '#1f2937' : '#e5e7eb';
  const tooltipStyle: React.CSSProperties = {
    backgroundColor: isDarkMode ? '#111827' : '#ffffff',
    borderColor: isDarkMode ? '#374151' : '#e5e7eb',
    borderRadius: '12px',
    fontSize: '12px',
    color: isDarkMode ? '#f3f4f6' : '#111827',
    boxShadow: '0 10px 25px -5px rgba(0,0,0,0.18)',
  };

  const periodText =
    period === '24h'
      ? t('за 24 години', 'over 24 hours')
      : period === '7d'
        ? t('за 7 днів', 'over 7 days')
        : t('за 30 днів', 'over 30 days');

  const hasRssiData = stationSeries.rssiSeries.length > 0;
  const hasSnrData = stationSeries.snrSeries.length > 0;
  const hasVoltageData = stationSeries.voltageSeries.length > 0;
  const hasIntervalData = stationSeries.intervalSeries.length > 0;
  const hasDeliveryDelayData = stationSeries.deliveryDelaySeries.length > 0;

  const hasQueueData = receiverSeries.some((p) => p.queueSize !== null);
  const hasFlashData = receiverSeries.some((p) => p.flashUsedKb !== null);
  const hasHeapData = receiverSeries.some((p) => p.freeHeapKb !== null);
  const hasWifiData = receiverSeries.some((p) => p.wifiRssi !== null);

  return (
    <div className="space-y-6">
      {/* Sensor Charts Header + Interactive Station Filter */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-gray-100">
              {t('Графіки параметрів датчиків', 'Sensor Telemetry Charts')}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {t(
                `Радіосигнал LoRa, живлення з корекцією напруги, фактичні інтервали та затримка доставки ${periodText}`,
                `LoRa RF metrics, corrected battery voltage, packet intervals, and delivery delay ${periodText}`
              )}
            </p>
          </div>

          {stations.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {stations.map((st, idx) => {
                const isActive = !hiddenStations.has(st.sensorKey);
                const color = STATION_CHART_COLORS[idx % STATION_CHART_COLORS.length];
                return (
                  <button
                    key={st.sensorKey}
                    type="button"
                    onClick={() => toggleStation(st.sensorKey)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700 text-gray-900 dark:text-gray-100'
                        : 'bg-gray-100 dark:bg-gray-950 border-transparent text-gray-400 dark:text-gray-500'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: isActive ? color : '#9ca3af' }}
                    />
                    <span className="truncate max-w-[140px]">{st.label}</span>
                  </button>
                );
              })}
              {hiddenStations.size > 0 && (
                <button
                  type="button"
                  onClick={resetStationFilter}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors whitespace-nowrap"
                >
                  {t('Показати всі', 'Show all')}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {/* 1. RSSI per station */}
          <ChartCard
            title={t('RSSI по станціях (dBm)', 'RSSI by Station (dBm)')}
            subtitle={t(
              'Рівень прийнятого сигналу LoRa · вище значення (ближче до 0) означає кращий сигнал',
              'Received LoRa signal level · higher values (closer to 0) indicate stronger signal'
            )}
            emptyText={t(
              'У записах за обраний період немає даних RSSI (стовпець G). Старі записи до оновлення прошивки не містять радіометрик.',
              'No RSSI data (column G) in the selected period. Legacy rows prior to firmware upgrade do not include RF metrics.'
            )}
            hasData={hasRssiData}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stationSeries.rssiSeries} margin={{ top: 8, right: 12, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="dateLabel" tick={{ fill: axisColor, fontSize: 11 }} minTickGap={32} />
                <YAxis
                  tick={{ fill: axisColor, fontSize: 11 }}
                  domain={['auto', 'auto']}
                  unit=" dBm"
                  width={64}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceLine y={-110} stroke="#d97706" strokeDasharray="4 4" />
                {visibleStations.map((st) => {
                  const origIdx = stations.findIndex((s) => s.sensorKey === st.sensorKey);
                  return (
                    <Line
                      key={st.sensorKey}
                      type="monotone"
                      dataKey={st.sensorKey}
                      name={st.label}
                      stroke={STATION_CHART_COLORS[origIdx % STATION_CHART_COLORS.length]}
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                  );
                })}
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 2. SNR per station */}
          <ChartCard
            title={t('SNR по станціях (dB)', 'SNR by Station (dB)')}
            subtitle={t(
              'Співвідношення сигнал/шум LoRa · значення нижче 0 dB означають роботу нижче рівня шуму',
              'LoRa signal-to-noise ratio · values below 0 dB indicate demodulation below noise floor'
            )}
            emptyText={t(
              'У записах за обраний період немає даних SNR (стовпець H).',
              'No SNR data (column H) found in the selected period.'
            )}
            hasData={hasSnrData}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stationSeries.snrSeries} margin={{ top: 8, right: 12, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="dateLabel" tick={{ fill: axisColor, fontSize: 11 }} minTickGap={32} />
                <YAxis
                  tick={{ fill: axisColor, fontSize: 11 }}
                  domain={['auto', 'auto']}
                  unit=" dB"
                  width={58}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceLine y={0} stroke="#d97706" strokeDasharray="4 4" />
                {visibleStations.map((st) => {
                  const origIdx = stations.findIndex((s) => s.sensorKey === st.sensorKey);
                  return (
                    <Line
                      key={st.sensorKey}
                      type="monotone"
                      dataKey={st.sensorKey}
                      name={st.label}
                      stroke={STATION_CHART_COLORS[origIdx % STATION_CHART_COLORS.length]}
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                  );
                })}
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 3. Battery Voltage (corrected) */}
          <ChartCard
            title={t('Напруга акумулятора (В)', 'Battery Voltage (V)')}
            subtitle={t(
              'Скоригована напруга Li-Ion з урахуванням наявного коефіцієнта корекції кожної станції',
              'Corrected Li-Ion voltage using each station’s active calibration correction factor'
            )}
            emptyText={t(
              'У записах за обраний період відсутні коректні значення напруги акумулятора (стовпець F).',
              'No valid battery voltage readings (column F) found for this period.'
            )}
            hasData={hasVoltageData}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stationSeries.voltageSeries} margin={{ top: 8, right: 12, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="dateLabel" tick={{ fill: axisColor, fontSize: 11 }} minTickGap={32} />
                <YAxis
                  tick={{ fill: axisColor, fontSize: 11 }}
                  domain={[3.2, 4.3]}
                  unit=" В"
                  width={56}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceLine y={3.6} stroke="#dc2626" strokeDasharray="4 4" />
                {visibleStations.map((st) => {
                  const origIdx = stations.findIndex((s) => s.sensorKey === st.sensorKey);
                  return (
                    <Line
                      key={st.sensorKey}
                      type="monotone"
                      dataKey={st.sensorKey}
                      name={st.label}
                      stroke={STATION_CHART_COLORS[origIdx % STATION_CHART_COLORS.length]}
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                  );
                })}
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 4. Inter-packet Intervals */}
          <ChartCard
            title={t('Інтервали між пакетами (хв)', 'Inter-Packet Intervals (min)')}
            subtitle={t(
              'Фактичний час між сусідніми вимірюваннями · орієнтир 5 хв з допустимим випадковим відхиленням',
              'Observed gap between consecutive packets · 5 min nominal cycle with random jitter tolerance'
            )}
            emptyText={t(
              'Недостатньо послідовних пакетів за обраний період для побудови графіка інтервалів.',
              'Not enough consecutive packets in this period to plot intervals.'
            )}
            hasData={hasIntervalData}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stationSeries.intervalSeries} margin={{ top: 8, right: 12, left: -10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="dateLabel" tick={{ fill: axisColor, fontSize: 11 }} minTickGap={32} />
                <YAxis
                  tick={{ fill: axisColor, fontSize: 11 }}
                  domain={[0, 'auto']}
                  unit={t(' хв', ' m')}
                  width={56}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceLine y={5} stroke="#059669" strokeDasharray="4 4" />
                {visibleStations.map((st) => {
                  const origIdx = stations.findIndex((s) => s.sensorKey === st.sensorKey);
                  return (
                    <Line
                      key={st.sensorKey}
                      type="monotone"
                      dataKey={st.sensorKey}
                      name={st.label}
                      stroke={STATION_CHART_COLORS[origIdx % STATION_CHART_COLORS.length]}
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                      isAnimationActive={false}
                    />
                  );
                })}
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 5. Delivery Delay (RX v7.4: uploaded_at - measurementTime, excluding unknown) */}
          <div className="xl:col-span-2">
            <ChartCard
              title={t('Затримка доставки пакетів (с)', 'Packet Delivery Delay (s)')}
              subtitle={t(
                'Різниця між часом запису в Google Sheets (uploaded_at) та часом приймання вимірювання · записи з time_quality = unknown виключено · поріг підвищеної затримки 60 с',
                'Difference between Google Sheets upload time (uploaded_at) and measurement time · time_quality = unknown rows excluded · elevated delay threshold 60 s'
              )}
              emptyText={t(
                'У записах за обраний період відсутній стовпець uploaded_at (J) або немає пакетів із достовірним часом вимірювання (старий формат аркуша data).',
                'No uploaded_at (column J) values or valid-time packets found in this period (legacy data sheet format).'
              )}
              hasData={hasDeliveryDelayData}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={stationSeries.deliveryDelaySeries} margin={{ top: 8, right: 12, left: -4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="dateLabel" tick={{ fill: axisColor, fontSize: 11 }} minTickGap={32} />
                  <YAxis
                    tick={{ fill: axisColor, fontSize: 11 }}
                    domain={[0, 'auto']}
                    unit={t(' с', ' s')}
                    width={62}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <ReferenceLine y={60} stroke="#d97706" strokeDasharray="4 4" />
                  <Line
                    type="monotone"
                    dataKey="medianDelaySec"
                    name={t('Медіанна затримка (с)', 'Median delay (s)')}
                    stroke="#2563eb"
                    strokeWidth={2}
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="maxDelaySec"
                    name={t('Максимальна затримка (с)', 'Max delay (s)')}
                    stroke="#d97706"
                    strokeWidth={1.75}
                    strokeDasharray="4 3"
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
        </div>
      </div>

      {/* Receiver Charts (when visible & available) */}
      {canViewReceivers && receivers.length > 0 && (
        <div className="space-y-3 pt-2 border-t border-gray-200 dark:border-gray-800">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-gray-100">
                {t('Графіки стану приймача ESP32', 'ESP32 Receiver Health Charts')}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t(
                  hasFlashData
                    ? `Черга буфера (пакети), зайнятість LittleFS (КБ), вільна пам’ять heap та якість Wi-Fi ${periodText}`
                    : `Заповнення буфера, вільна пам’ять heap та якість Wi-Fi ${periodText}`,
                  hasFlashData
                    ? `Buffer queue (packets), LittleFS usage (KB), free heap memory, and Wi-Fi RSSI ${periodText}`
                    : `Queue utilization, free heap memory, and Wi-Fi RSSI ${periodText}`
                )}
              </p>
            </div>

            {receivers.length > 1 && (
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-gray-100 dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
                {receivers.map((rx) => (
                  <button
                    key={rx.receiverId}
                    type="button"
                    onClick={() => onSelectReceiverId(rx.receiverId)}
                    className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      selectedReceiverId === rx.receiverId
                        ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    {rx.receiverId}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className={`grid grid-cols-1 ${hasFlashData ? 'xl:grid-cols-2' : 'xl:grid-cols-3'} gap-4`}>
            {/* 6. Receiver Queue Fill (packets) */}
            <ChartCard
              title={t('Заповнення буфера приймача (пакети)', 'Receiver Buffer Queue (packets)')}
              subtitle={t(
                'Кількість пакетів у черзі (queue_size) · окремо від обсягу LittleFS у байтах',
                'Queued unsent packets (queue_size) · distinct from LittleFS byte storage'
              )}
              emptyText={t(
                'Немає даних про чергу буфера за обраний період.',
                'No buffer queue telemetry available for this period.'
              )}
              hasData={hasQueueData}
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={receiverSeries} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="dateLabel" tick={{ fill: axisColor, fontSize: 11 }} minTickGap={36} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} domain={[0, 'auto']} width={46} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Area
                    type="monotone"
                    dataKey="queueSize"
                    name={t('Пакетів у черзі', 'Queued packets')}
                    stroke="#d97706"
                    fill="#d97706"
                    fillOpacity={0.16}
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </ChartCard>

            {/* 7. LittleFS Usage (KB) — shown when RX v7.4 flash telemetry is present */}
            {hasFlashData && (
              <ChartCard
                title={t('Зайнятість пам’яті LittleFS (КБ)', 'LittleFS Storage Usage (KB)')}
                subtitle={t(
                  'Використано енергонезалежної пам’яті (flash_used_bytes у КБ) · окремо від кількості пакетів',
                  'Used non-volatile storage (flash_used_bytes in KB) · separate from packet counts'
                )}
                emptyText={t(
                  'Немає телеметрії LittleFS за обраний період.',
                  'No LittleFS telemetry available for this period.'
                )}
                hasData={hasFlashData}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={receiverSeries} margin={{ top: 8, right: 12, left: -6, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                    <XAxis dataKey="dateLabel" tick={{ fill: axisColor, fontSize: 11 }} minTickGap={36} />
                    <YAxis tick={{ fill: axisColor, fontSize: 11 }} domain={[0, 'auto']} unit={t(' КБ', ' KB')} width={62} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Area
                      type="monotone"
                      dataKey="flashUsedKb"
                      name={t('Зайнято LittleFS (КБ)', 'LittleFS used (KB)')}
                      stroke="#7c3aed"
                      fill="#7c3aed"
                      fillOpacity={0.15}
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </ChartCard>
            )}

            {/* 8. ESP32 Free Heap */}
            <ChartCard
              title={t('Вільна пам’ять ESP32 (КБ)', 'ESP32 Free Heap (KB)')}
              subtitle={t(
                'Поточний free_heap та мінімальний min_free_heap за час роботи boot_id',
                'Current free_heap and minimum free_heap watermark within boot_id'
              )}
              emptyText={t(
                'Немає даних про вільну пам’ять ESP32 за обраний період.',
                'No ESP32 free heap telemetry available for this period.'
              )}
              hasData={hasHeapData}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={receiverSeries} margin={{ top: 8, right: 12, left: -8, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="dateLabel" tick={{ fill: axisColor, fontSize: 11 }} minTickGap={36} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} domain={['auto', 'auto']} unit={t(' КБ', ' KB')} width={60} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line
                    type="monotone"
                    dataKey="freeHeapKb"
                    name={t('Вільна (free_heap)', 'Free heap')}
                    stroke="#059669"
                    strokeWidth={2}
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="minFreeHeapKb"
                    name={t('Мінімум (min_free_heap)', 'Min free heap')}
                    stroke="#2563eb"
                    strokeWidth={1.75}
                    strokeDasharray="4 3"
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>

            {/* 9. Receiver Wi-Fi RSSI */}
            <ChartCard
              title={t('Якість Wi-Fi приймача (dBm)', 'Receiver Wi-Fi Signal (dBm)')}
              subtitle={t(
                'Рівень сигналу Wi-Fi (wifi_rssi) · стабільна робота зазвичай вище −80 dBm',
                'Wi-Fi RSSI level · reliable connectivity is typically above −80 dBm'
              )}
              emptyText={t(
                'Немає даних про рівень Wi-Fi за обраний період.',
                'No Wi-Fi RSSI telemetry available for this period.'
              )}
              hasData={hasWifiData}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={receiverSeries} margin={{ top: 8, right: 12, left: -8, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="dateLabel" tick={{ fill: axisColor, fontSize: 11 }} minTickGap={36} />
                  <YAxis
                    tick={{ fill: axisColor, fontSize: 11 }}
                    domain={['auto', 'auto']}
                    unit=" dBm"
                    width={64}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <ReferenceLine y={-82} stroke="#d97706" strokeDasharray="4 4" />
                  <Line
                    type="monotone"
                    dataKey="wifiRssi"
                    name="Wi-Fi RSSI"
                    stroke="#2563eb"
                    strokeWidth={2}
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
        </div>
      )}
    </div>
  );
};

export default DiagnosticsCharts;
