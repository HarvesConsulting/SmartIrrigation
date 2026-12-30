import React, { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Wifi } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import type { DeliveryDelaySummary, DiagnosticsPeriod, ReceiverWifiNetworkSummary } from '../types/diagnostics';
import { wifiDisconnectReasonLabel } from '../utils/wifiNetworkDiagnostics';

const WifiNetworkPanel: React.FC<{ network: ReceiverWifiNetworkSummary; period: DiagnosticsPeriod; delivery: DeliveryDelaySummary }> = ({ network, period, delivery }) => {
  const { t, isEn } = useLanguage();
  const [showAll, setShowAll] = useState(false);
  const fmt = (v: string | number | null) => v ?? t('Н/Д', 'N/A');
  const formatTime = (ts: number) => new Date(ts).toLocaleString(isEn ? 'en-GB' : 'uk-UA', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  const buckets = useMemo(() => {
    const step = (period === '24h' ? 1 : period === '7d' ? 6 : 24) * 3600000;
    const grouped = new Map<number, { timestamp: number; reconnects: number | null; bssidChanges: number | null; disconnects: number | null }>();
    for (const p of network.series) {
      const timestamp = Math.floor(p.timestamp / step) * step;
      const row = grouped.get(timestamp) ?? { timestamp, reconnects: null, bssidChanges: null, disconnects: null };
      for (const key of ['reconnects', 'bssidChanges', 'disconnects'] as const) {
        if (p[key] !== null) row[key] = (row[key] ?? 0) + p[key]!;
      }
      grouped.set(timestamp, row);
    }
    return Array.from(grouped.values()).sort((a,b)=>a.timestamp-b.timestamp);
  }, [network.series, period]);
  const stats = [
    [t('Роз’єднання', 'Disconnects'), network.currentBootDisconnects, network.periodDisconnects],
    [t('Перепідключення', 'Reconnects'), network.currentBootReconnects, network.periodReconnects],
    [t('Зміни BSSID', 'BSSID changes'), network.currentBootBssidChanges, network.periodBssidChanges],
  ] as const;
  const fields = [
    [t('Мережа (SSID)', 'Network (SSID)'), network.ssid],
    ['BSSID', network.bssid],
    [t('Канал', 'Channel'), network.channel],
    [t('IP приймача', 'Receiver IP'), network.ip],
    [t('Шлюз', 'Gateway'), network.gateway],
    [t('Остання причина роз’єднання', 'Last disconnect reason'), wifiDisconnectReasonLabel(network.lastDisconnectReason, isEn)],
  ] as const;
  const events = [...network.events].reverse();
  return (
    <section className="pt-4 border-t border-gray-100 dark:border-gray-800 space-y-4">
      <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300">
        <Wifi className="w-4 h-4" />{t('Мережевий стан Wi-Fi · останній Heartbeat', 'Wi-Fi network · last heartbeat')}
      </h4>
      <dl className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {fields.map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-xl bg-gray-50 dark:bg-gray-800/60 p-3">
            <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
            <dd className="mt-1 text-sm font-semibold text-gray-900 dark:text-gray-100 break-all tabular-nums">{fmt(value)}</dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {stats.map(([label, boot, total]) => (
          <div key={label} className="rounded-xl border border-gray-200 dark:border-gray-700 p-3">
            <div className="text-xs text-gray-500 dark:text-gray-400">{label}</div>
            <div className="text-xl font-bold tabular-nums text-gray-900 dark:text-gray-100">{fmt(total)}</div>
            <div className="text-xs text-gray-500 dark:text-gray-400">{t('За період (виявлено)', 'Observed in period')} · {t('за поточний boot', 'Current boot')}: {fmt(boot)}</div>
          </div>
        ))}
      </div>
      {buckets.some(p=>p.reconnects !== null || p.bssidChanges !== null || p.disconnects !== null) ? (
        <div className="space-y-2">
          <h5 className="text-sm font-bold text-gray-900 dark:text-gray-100">{t('Динаміка мережевих подій', 'Network event trend')}</h5>
          <div className="h-[240px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={buckets} margin={{left: -12, right: 8, top: 8, bottom: 0}}>
                <CartesianGrid stroke="#9ca3af" strokeOpacity={0.25} vertical={false} />
                <XAxis dataKey="timestamp" tickFormatter={formatTime} tick={{fontSize: 10, fill:'#6b7280'}} minTickGap={32}/>
                <YAxis allowDecimals={false} tick={{fontSize: 10, fill:'#6b7280'}} />
                <Tooltip labelFormatter={v=>formatTime(Number(v))} contentStyle={{fontSize:12,color:'#111827'}}/>
                <Legend wrapperStyle={{fontSize:11}}/>
                <Bar dataKey="disconnects" name={t('Роз’єднання','Disconnects')} fill="#d97706" isAnimationActive={false}/>
                <Bar dataKey="reconnects" name={t('Перепідключення','Reconnects')} fill="#059669" isAnimationActive={false}/>
                <Bar dataKey="bssidChanges" name={t('Зміни BSSID','BSSID changes')} fill="#2563eb" isAnimationActive={false}/>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : <p className="text-xs text-gray-500 dark:text-gray-400">{t('Для графіка потрібні щонайменше два порівнювані звіти v7.5.', 'At least two comparable v7.5 heartbeats are needed for the chart.')}</p>}
      {delivery.hasData && <p className="text-xs text-gray-500 dark:text-gray-400">{t('За той самий період: пакети із затримкою понад 60 с', 'Same period: packets delayed over 60 s')}: {delivery.delayedOver60sCount}; {t('максимальна затримка', 'maximum delay')}: {fmt(delivery.maxDelaySec)} {t('с', 's')}. {t('Збіг у часі не доводить причину затримки.', 'Temporal coincidence does not establish the cause.')}</p>}
      <div className="space-y-2">
        <h5 className="text-sm font-bold text-gray-900 dark:text-gray-100">{t('Історія змін точки доступу та роз’єднань', 'Access point changes and disconnection history')}</h5>
        {events.length ? (
          <>
            <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
              <table className="w-full text-left text-xs text-gray-700 dark:text-gray-300">
                <thead className="sticky top-0 bg-gray-50 dark:bg-gray-800"><tr>
                  {[t('Звіт', 'Report'), 'SSID / BSSID', t('Канал', 'Channel'), t('Роз’єдн. / повтори / зміни', 'Disconnects / reconnects / changes'), t('Причина', 'Reason')].map(h=><th key={h} className="p-2 whitespace-nowrap">{h}</th>)}
                </tr></thead>
                <tbody>{events.slice(0, showAll ? events.length : 10).map((e,i)=><tr key={e.timestamp+'-'+i} className="border-b border-gray-100 dark:border-gray-800">
                  <td className="p-2 whitespace-nowrap">{formatTime(e.timestamp)}</td>
                  <td className="p-2 break-all">{fmt(e.ssid)}<br/>{e.identityChanged && e.previousBssid && e.previousBssid !== e.bssid ? e.previousBssid+' → ' : ''}{fmt(e.bssid)}</td>
                  <td className="p-2">{fmt(e.channel)}</td>
                  <td className="p-2 tabular-nums whitespace-nowrap">{fmt(e.disconnects)} / {fmt(e.reconnects)} / {fmt(e.bssidChanges)}</td>
                  <td className="p-2">{wifiDisconnectReasonLabel(e.lastDisconnectReason, isEn)}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {events.length > 10 && <button className="text-xs font-semibold text-emerald-700 dark:text-emerald-400" onClick={()=>setShowAll(v=>!v)}>{showAll ? t('Згорнути','Show less') : t('Показати всі','Show all')}</button>}
          </>
        ) : <p className="text-xs text-gray-500 dark:text-gray-400">{t('У наявних звітах нових мережевих подій не виявлено.', 'No new network events detected in available reports.')}</p>}
        <p className="text-xs text-gray-500 dark:text-gray-400">{t('Події віднесено до часу Heartbeat, а не фактичного моменту збою. Між звітами могли відбутися кілька подій; до першого звіту за період історія невідома.', 'Events are assigned to heartbeat time, not the precise outage time. Several events may occur between reports; history before the first report is unknown.')}</p>
      </div>
    </section>
  );
};

export default WifiNetworkPanel;
