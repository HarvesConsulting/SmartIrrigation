import type { ReceiverStatusRow, ReceiverWifiNetworkSummary, WifiNetworkEvent } from '../types/diagnostics';

const keys = ['wifiReconnects', 'wifiBssidChanges', 'wifiDisconnects'] as const;
type Counter = typeof keys[number];

function valid(n: number | null | undefined): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0;
}

function newBoot(a: ReceiverStatusRow, b: ReceiverStatusRow): boolean {
  return Boolean(a.bootId && b.bootId && a.bootId !== b.bootId) ||
    (a.uptimeSec !== null && b.uptimeSec !== null && b.uptimeSec + 5 < a.uptimeSec) ||
    (a.heartbeatSeq !== null && b.heartbeatSeq !== null && b.heartbeatSeq < a.heartbeatSeq);
}

function delta(a: ReceiverStatusRow, b: ReceiverStatusRow, key: Counter): number | null {
  const prev = a[key];
  const curr = b[key];
  if (!valid(curr)) return null;
  if (newBoot(a, b)) return curr;
  if (!valid(prev) || curr < prev) return null; // unknown baseline or unexpected reset
  return curr - prev;
}

export function buildWifiNetworkSummary(
  periodRows: ReceiverStatusRow[], latest: ReceiverStatusRow
): ReceiverWifiNetworkSummary | null {
  const rows = [...periodRows].sort((a, b) => a.timestamp - b.timestamp);
  const supported = (r: ReceiverStatusRow) =>
    r.wifiSsid != null || r.wifiBssid != null || keys.some(k => valid(r[k]));
  if (!supported(latest) && !rows.some(supported)) return null;
  const series: WifiNetworkEvent[] = [];
  const events: WifiNetworkEvent[] = [];
  const totals: Record<Counter, number | null> = {
    wifiReconnects: null, wifiBssidChanges: null, wifiDisconnects: null,
  };
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!supported(r)) continue;
    const p = i ? rows[i - 1] : null;
    const increments = keys.map(k => p ? delta(p, r, k) : null);
    for (const [j,k] of keys.entries()) {
      const n = increments[j];
      if (n !== null) totals[k] = (totals[k] ?? 0) + n;
    }
    const identityChanged = Boolean(p?.wifiBssid && r.wifiBssid && p.wifiBssid !== r.wifiBssid) ||
      Boolean(p?.wifiSsid && r.wifiSsid && p.wifiSsid !== r.wifiSsid) ||
      Boolean(p?.wifiChannel && r.wifiChannel && p.wifiChannel !== r.wifiChannel);
    const event: WifiNetworkEvent = {
      timestamp: r.timestamp, ssid: r.wifiSsid ?? null, bssid: r.wifiBssid ?? null,
      channel: r.wifiChannel ?? null, previousBssid: p?.wifiBssid ?? null, identityChanged,
      reconnects: increments[0], bssidChanges: increments[1], disconnects: increments[2],
      lastDisconnectReason: increments[2] !== null && increments[2] > 0
        ? r.wifiLastDisconnectReason ?? null : null,
    };
    series.push(event);
    if (identityChanged || increments.some(n => n !== null && n > 0)) events.push(event);
  }
  return {
    ssid: latest.wifiSsid ?? null, bssid: latest.wifiBssid ?? null,
    channel: latest.wifiChannel ?? null, ip: latest.wifiIp ?? null, gateway: latest.wifiGateway ?? null,
    currentBootReconnects: latest.wifiReconnects ?? null,
    currentBootBssidChanges: latest.wifiBssidChanges ?? null,
    currentBootDisconnects: latest.wifiDisconnects ?? null,
    lastDisconnectReason: latest.wifiLastDisconnectReason ?? null,
    periodReconnects: totals.wifiReconnects, periodBssidChanges: totals.wifiBssidChanges,
    periodDisconnects: totals.wifiDisconnects, events, series,
  };
}

// ESP-IDF reason values; these are reported causes, not proof of a physical failure.
export function wifiDisconnectReasonLabel(code: number | null, isEn: boolean): string {
  if (code === null) return isEn ? 'N/A' : 'Н/Д';
  const reasons: Record<number, [string, string]> = {
    2: ['Попередня автентифікація недійсна', 'Authentication expired'],
    4: ['Неактивність з’єднання', 'Inactivity'],
    8: ['Станція залишила точку доступу', 'Station left AP'],
    15: ['Тайм-аут узгодження ключів', '4-way handshake timeout'],
    200: ['Тайм-аут маяків точки доступу', 'Beacon timeout'],
    201: ['Точку доступу не знайдено', 'AP not found'],
    202: ['Помилка автентифікації', 'Authentication failed'],
    203: ['Помилка асоціації', 'Association failed'],
    204: ['Тайм-аут узгодження ключів', 'Handshake timeout'],
    205: ['Не вдалося підключитися', 'Connection failed'],
  };
  return `${code} · ${reasons[code]?.[isEn ? 1 : 0] ?? (isEn ? 'Unmapped reason' : 'Нерозшифрований код')}`;
}
