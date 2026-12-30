import { SheetRow } from '../types';
import type { MultiSensorChartDataPoint } from '../types';

const GOOGLE_SHEETS_BASE_URL = 'https://docs.google.com/spreadsheets/d';
const RAW_CUSTOM_RANGE_MAX_DAYS = 35;

export interface SheetDateBounds {
  minTs: number;
  maxTs: number;
  minDate: string; // YYYY-MM-DD (local)
  maxDate: string; // YYYY-MM-DD (local)
  totalRows: number;
}

export interface PivotedSheetResult {
  wideData: SheetRow[];
  dateCol: string;
  discoveredIds: string[];
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

const toLocalYmd = (ts: number): string => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

const normalizeYmd = (value: string): string | null => {
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
};

export const parseSheetDateValue = (val: unknown): number | null => {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && !isNaN(val)) return val;

  const str = String(val).trim();
  if (!str) return null;

  // Google Visualization Date(year, month0Based, day[, hour, minute, second])
  const gvizMatch = str.match(
    /^Date\(\s*(\d{4})\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})(?:\s*,\s*(\d{1,2})\s*,\s*(\d{1,2})(?:\s*,\s*(\d{1,2}))?)?\s*\)$/
  );
  if (gvizMatch) {
    const year = parseInt(gvizMatch[1], 10);
    const month = parseInt(gvizMatch[2], 10); // already 0-based in gviz
    const day = parseInt(gvizMatch[3], 10);
    const hour = gvizMatch[4] ? parseInt(gvizMatch[4], 10) : 0;
    const min = gvizMatch[5] ? parseInt(gvizMatch[5], 10) : 0;
    const sec = gvizMatch[6] ? parseInt(gvizMatch[6], 10) : 0;
    const ts = new Date(year, month, day, hour, min, sec).getTime();
    return isNaN(ts) ? null : ts;
  }

  // DD.MM.YYYY [HH:MM:SS]
  const dmyMatch = str.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (dmyMatch) {
    const timeMatch = str.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    const ts = new Date(
      parseInt(dmyMatch[3], 10),
      parseInt(dmyMatch[2], 10) - 1,
      parseInt(dmyMatch[1], 10),
      timeMatch ? parseInt(timeMatch[1], 10) : 0,
      timeMatch ? parseInt(timeMatch[2], 10) : 0,
      timeMatch && timeMatch[3] ? parseInt(timeMatch[3], 10) : 0
    ).getTime();
    return isNaN(ts) ? null : ts;
  }

  const nativeTs = new Date(str).getTime();
  return isNaN(nativeTs) ? null : nativeTs;
};

const GVIZ_REQUEST_TIMEOUT_MS = 25000;
const GVIZ_MAX_RETRIES = 2;
export const RECENT_SHEET_ROW_LIMIT = 15000;
const RECENT_FALLBACK_ROW_LIMIT = 4000;
const FALLBACK_MAX_ROWS = 25000;

let gvizJsonpSeq = 0;

export const isAbortError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: string };
  return e.name === 'AbortError' || e.code === 'ABORT_ERR';
};

const isNetworkFetchError = (err: unknown): boolean => {
  if (!err) return false;
  if (err instanceof TypeError) return true;
  if (typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message?: unknown }).message || '').toLowerCase();
    return (
      msg.includes('failed to fetch') ||
      msg.includes('networkerror') ||
      msg.includes('load failed') ||
      msg.includes('network request failed')
    );
  }
  return false;
};

const sleepWithAbort = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

const fetchWithTimeout = async (
  url: string,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> => {
  if (externalSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, { signal: controller.signal });
  } catch (err) {
    if (timedOut && !externalSignal?.aborted) {
      throw new Error('Таймаут запиту до Google Таблиці.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
};

class GvizQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GvizQueryError';
  }
}

const buildGvizUrl = (
  cleanId: string,
  sheetName?: string,
  range = 'A:F',
  query?: string,
  responseHandler?: string
): string => {
  const tqx = responseHandler
    ? `out:json;responseHandler:${responseHandler}`
    : 'out:json';
  let url = `${GOOGLE_SHEETS_BASE_URL}/${encodeURIComponent(cleanId)}/gviz/tq?tqx=${encodeURIComponent(tqx)}&range=${encodeURIComponent(range)}`;
  if (sheetName && sheetName.trim()) url += `&sheet=${encodeURIComponent(sheetName.trim())}`;
  if (query) url += `&tq=${encodeURIComponent(query)}`;
  return url;
};

const validateGvizPayload = (jsonData: any): any => {
  if (!jsonData || typeof jsonData !== 'object') {
    throw new GvizQueryError(
      'Не вдалося прочитати Google Таблицю. Переконайтеся, що відкрито доступ «Усі, хто має посилання — Переглядач».'
    );
  }
  if (jsonData.status === 'error') {
    const firstErr =
      jsonData.errors?.[0]?.detailed_message ||
      jsonData.errors?.[0]?.message ||
      'Невідома помилка таблиці';
    throw new GvizQueryError(`Помилка Google Таблиці: ${firstErr}`);
  }
  return jsonData;
};

const fetchGvizJsonp = (
  cleanId: string,
  sheetName: string | undefined,
  range: string,
  query: string | undefined,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<any> =>
  new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      reject(new Error('JSONP unavailable outside browser'));
      return;
    }
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const cbName = `__gvizCb_${Date.now()}_${++gvizJsonpSeq}`;
    const win = window as unknown as Record<string, unknown>;
    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      try {
        delete win[cbName];
      } catch {
        win[cbName] = undefined;
      }
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Таймаут запиту до Google Таблиці.'));
    }, timeoutMs);

    win[cbName] = (payload: any) => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        resolve(validateGvizPayload(payload));
      } catch (err) {
        reject(err);
      }
    };

    script.async = true;
    script.src = buildGvizUrl(cleanId, sheetName, range, query, cbName);
    script.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new Error(
          'Не вдалося підключитися до Google Таблиці. Перевірте інтернет-з’єднання та відкритий доступ для перегляду.'
        )
      );
    };

    signal?.addEventListener('abort', onAbort, { once: true });
    (document.head || document.documentElement).appendChild(script);
  });

export const fetchGvizJson = async (
  sheetId: string,
  sheetName?: string,
  range = 'A:F',
  query?: string,
  signal?: AbortSignal
): Promise<any> => {
  const cleanId = sheetId.trim();
  if (!cleanId) {
    throw new Error('Не вказано ID Google Таблиці.');
  }

  const url = buildGvizUrl(cleanId, sheetName, range, query);
  let lastError: unknown;

  for (let attempt = 0; attempt <= GVIZ_MAX_RETRIES; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    try {
      const response = await fetchWithTimeout(url, GVIZ_REQUEST_TIMEOUT_MS, signal);
      if (!response.ok) {
        const retryableStatus = response.status === 429 || response.status >= 500;
        const err = new Error(
          `Помилка завантаження таблиці (HTTP ${response.status}). Перевірте ID таблиці та відкритий доступ для перегляду.`
        );
        if (retryableStatus && attempt < GVIZ_MAX_RETRIES) {
          lastError = err;
          await sleepWithAbort(500 * (attempt + 1), signal);
          continue;
        }
        throw err;
      }

      const textData = await response.text();
      const match = textData.match(/google\.visualization\.Query\.setResponse\(([\s\S]*?)\);?\s*$/);
      if (!match || !match[1]) {
        throw new GvizQueryError(
          'Не вдалося прочитати Google Таблицю. Переконайтеся, що відкрито доступ «Усі, хто має посилання — Переглядач».'
        );
      }

      const jsonData = JSON.parse(match[1]);
      return validateGvizPayload(jsonData);
    } catch (err) {
      if (signal?.aborted || isAbortError(err)) {
        throw err;
      }
      if (err instanceof GvizQueryError) {
        throw err;
      }

      // If browser fetch() failed with a network/CORS TypeError, fall back to native GViz JSONP transport
      if (isNetworkFetchError(err) && typeof document !== 'undefined') {
        try {
          return await fetchGvizJsonp(
            cleanId,
            sheetName,
            range,
            query,
            GVIZ_REQUEST_TIMEOUT_MS,
            signal
          );
        } catch (jsonpErr) {
          if (signal?.aborted || isAbortError(jsonpErr)) {
            throw jsonpErr;
          }
          if (jsonpErr instanceof GvizQueryError) {
            throw jsonpErr;
          }
          lastError = jsonpErr;
        }
      } else {
        lastError = err;
      }

      if (attempt < GVIZ_MAX_RETRIES) {
        await sleepWithAbort(550 * (attempt + 1), signal);
        continue;
      }

      if (isNetworkFetchError(lastError)) {
        throw new Error(
          'Не вдалося підключитися до Google Таблиці. Перевірте інтернет-з’єднання та відкритий доступ для перегляду.'
        );
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error('Не вдалося завантажити дані з Google Таблиці.');
};

const parseGoogleSheetsData = (data: any): SheetRow[] => {
  if (!data.table || !data.table.rows) return [];
  const headers = data.table.cols.map((col: any) => col.label || col.id);
  return data.table.rows.map((row: any) => {
    const rowObject: SheetRow = {};
    headers.forEach((header: string, i: number) => {
      if (!header) return;
      const cell = row.c?.[i];
      if (!cell) {
        rowObject[header] = '';
      } else {
        rowObject[header] = cell.f ?? cell.v ?? '';
      }
    });
    return rowObject;
  });
};

const parseAggregatedHourlyData = (data: any): SheetRow[] => {
  const rows = data?.table?.rows;
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const normalized: SheetRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const c = rows[i]?.c;
    if (!Array.isArray(c) || c.length < 6) continue;

    const year = Number(c[0]?.v);
    const monthZero = Number(c[1]?.v); // 0-based in Google Visualization Query Language
    const day = Number(c[2]?.v);
    const hour = Number(c[3]?.v);
    if (
      !Number.isFinite(year) ||
      !Number.isFinite(monthZero) ||
      !Number.isFinite(day) ||
      !Number.isFinite(hour)
    ) {
      continue;
    }

    const sensorIdRaw = c[4]?.f ?? c[4]?.v ?? '';
    const sensorId = String(sensorIdRaw).trim();
    if (!sensorId) continue;

    const dateStr = `${pad2(day)}.${pad2(monthZero + 1)}.${year} ${pad2(hour)}:00:00`;
    const moistureVal = c[5]?.v;
    const tempVal = c[6]?.v;
    const battVal = c[7]?.v;
    const voltVal = c[8]?.v;

    if (typeof moistureVal !== 'number' || isNaN(moistureVal)) continue;

    normalized.push({
      A: dateStr,
      B: sensorId,
      C: Number(moistureVal.toFixed(1)),
      D: typeof tempVal === 'number' && !isNaN(tempVal) ? Number(tempVal.toFixed(2)) : '',
      E: typeof battVal === 'number' && !isNaN(battVal) ? Number(battVal.toFixed(1)) : '',
      F: typeof voltVal === 'number' && !isNaN(voltVal) ? Number(voltVal.toFixed(3)) : '',
    });
  }

  return normalized;
};

const parseAggregatedDailyData = (data: any): SheetRow[] => {
  const rows = data?.table?.rows;
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const normalized: SheetRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const c = rows[i]?.c;
    if (!Array.isArray(c) || c.length < 5) continue;

    const year = Number(c[0]?.v);
    const monthZero = Number(c[1]?.v);
    const day = Number(c[2]?.v);
    if (!Number.isFinite(year) || !Number.isFinite(monthZero) || !Number.isFinite(day)) {
      continue;
    }

    const sensorIdRaw = c[3]?.f ?? c[3]?.v ?? '';
    const sensorId = String(sensorIdRaw).trim();
    if (!sensorId) continue;

    const dateStr = `${pad2(day)}.${pad2(monthZero + 1)}.${year} 12:00:00`;
    const moistureVal = c[4]?.v;
    const tempVal = c[5]?.v;
    const battVal = c[6]?.v;
    const voltVal = c[7]?.v;

    if (typeof moistureVal !== 'number' || isNaN(moistureVal)) continue;

    normalized.push({
      A: dateStr,
      B: sensorId,
      C: Number(moistureVal.toFixed(1)),
      D: typeof tempVal === 'number' && !isNaN(tempVal) ? Number(tempVal.toFixed(2)) : '',
      E: typeof battVal === 'number' && !isNaN(battVal) ? Number(battVal.toFixed(1)) : '',
      F: typeof voltVal === 'number' && !isNaN(voltVal) ? Number(voltVal.toFixed(3)) : '',
    });
  }

  return normalized;
};

export const getSheetData = async (
  sheetId: string,
  sheetName?: string,
  range = 'A:F',
  query?: string,
  signal?: AbortSignal
): Promise<SheetRow[]> => {
  const jsonData = await fetchGvizJson(sheetId, sheetName, range, query, signal);
  return parseGoogleSheetsData(jsonData);
};

export const getRecentSheetData = async (
  sheetId: string,
  sheetName?: string,
  rowLimit = RECENT_SHEET_ROW_LIMIT,
  signal?: AbortSignal
): Promise<SheetRow[]> => {
  try {
    // Request A:L so optional RX v7.4 `time_quality` (column L) is available; GViz cleanly returns A:F on legacy sheets.
    return await getSheetData(
      sheetId,
      sheetName,
      'A:L',
      `ORDER BY A DESC LIMIT ${rowLimit}`,
      signal
    );
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) {
      throw err;
    }
    if (err instanceof GvizQueryError) {
      // Fallback to A:F if a custom spreadsheet rejects A:L range
      return await getSheetData(
        sheetId,
        sheetName,
        'A:F',
        `ORDER BY A DESC LIMIT ${rowLimit}`,
        signal
      );
    }
    if (rowLimit > RECENT_FALLBACK_ROW_LIMIT) {
      return await getSheetData(
        sheetId,
        sheetName,
        'A:L',
        `ORDER BY A DESC LIMIT ${RECENT_FALLBACK_ROW_LIMIT}`,
        signal
      );
    }
    throw err;
  }
};

export const getSheetDateBounds = async (
  sheetId: string,
  sheetName?: string,
  signal?: AbortSignal
): Promise<SheetDateBounds | null> => {
  try {
    const jsonData = await fetchGvizJson(
      sheetId,
      sheetName,
      'A:A',
      'SELECT COUNT(A), MIN(A), MAX(A) WHERE A IS NOT NULL',
      signal
    );
    const cols = jsonData?.table?.cols;
    const row = jsonData?.table?.rows?.[0]?.c;
    if (!Array.isArray(cols) || !Array.isArray(row) || row.length < 3) return null;

    // Only trust MIN/MAX when column A is stored as a real date/datetime (not lexicographic text)
    const minColType = cols[1]?.type;
    const maxColType = cols[2]?.type;
    if (
      (minColType !== 'datetime' && minColType !== 'date') ||
      (maxColType !== 'datetime' && maxColType !== 'date')
    ) {
      return null;
    }

    const totalRows = Number(row[0]?.v ?? 0);
    const minTs = parseSheetDateValue(row[1]?.v ?? row[1]?.f);
    const maxTs = parseSheetDateValue(row[2]?.v ?? row[2]?.f);
    if (minTs === null || maxTs === null || minTs > maxTs) return null;

    return {
      minTs,
      maxTs,
      minDate: toLocalYmd(minTs),
      maxDate: toLocalYmd(maxTs),
      totalRows: Number.isFinite(totalRows) ? totalRows : 0,
    };
  } catch {
    return null;
  }
};

const fetchHourlyAggregatedHistory = async (
  sheetId: string,
  sheetName: string | undefined,
  whereClause: string,
  signal?: AbortSignal
): Promise<SheetRow[]> => {
  const fullQuery =
    `SELECT year(A), month(A), day(A), hour(A), B, AVG(C), AVG(D), AVG(E), AVG(F) ` +
    `WHERE ${whereClause} ` +
    `GROUP BY year(A), month(A), day(A), hour(A), B ` +
    `ORDER BY year(A), month(A), day(A), hour(A)`;

  try {
    const jsonData = await fetchGvizJson(sheetId, sheetName, 'A:F', fullQuery, signal);
    return parseAggregatedHourlyData(jsonData);
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) throw err;
    // Some custom sheets may omit or store non-numeric text in battery/voltage columns (E, F)
    const fallbackQuery =
      `SELECT year(A), month(A), day(A), hour(A), B, AVG(C), AVG(D) ` +
      `WHERE ${whereClause} ` +
      `GROUP BY year(A), month(A), day(A), hour(A), B ` +
      `ORDER BY year(A), month(A), day(A), hour(A)`;
    const jsonData = await fetchGvizJson(sheetId, sheetName, 'A:D', fallbackQuery, signal);
    return parseAggregatedHourlyData(jsonData);
  }
};

const fetchDailyAggregatedHistory = async (
  sheetId: string,
  sheetName: string | undefined,
  whereClause: string,
  signal?: AbortSignal
): Promise<SheetRow[]> => {
  const fullQuery =
    `SELECT year(A), month(A), day(A), B, AVG(C), AVG(D), AVG(E), AVG(F) ` +
    `WHERE ${whereClause} ` +
    `GROUP BY year(A), month(A), day(A), B ` +
    `ORDER BY year(A), month(A), day(A)`;

  try {
    const jsonData = await fetchGvizJson(sheetId, sheetName, 'A:F', fullQuery, signal);
    return parseAggregatedDailyData(jsonData);
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) throw err;
    const fallbackQuery =
      `SELECT year(A), month(A), day(A), B, AVG(C), AVG(D) ` +
      `WHERE ${whereClause} ` +
      `GROUP BY year(A), month(A), day(A), B ` +
      `ORDER BY year(A), month(A), day(A)`;
    const jsonData = await fetchGvizJson(sheetId, sheetName, 'A:D', fallbackQuery, signal);
    return parseAggregatedDailyData(jsonData);
  }
};

export const getSheetDataForDateRange = async (
  sheetId: string,
  sheetName: string | undefined,
  startDate: string,
  endDate: string,
  signal?: AbortSignal
): Promise<{ rows: SheetRow[]; isHourlyAggregated: boolean }> => {
  const normStart = normalizeYmd(startDate);
  const normEnd = normalizeYmd(endDate);
  if (!normStart || !normEnd) {
    throw new Error('Некоректний формат діапазону дат.');
  }

  const [fromDate, toDate] = normStart <= normEnd ? [normStart, normEnd] : [normEnd, normStart];
  const fromMs = Date.parse(`${fromDate}T00:00:00Z`);
  const toMs = Date.parse(`${toDate}T00:00:00Z`);
  const daySpan = Math.max(1, Math.round((toMs - fromMs) / 86400000) + 1);
  const whereRange = `A >= datetime '${fromDate} 00:00:00' AND A <= datetime '${toDate} 23:59:59'`;

  try {
    if (daySpan <= RAW_CUSTOM_RANGE_MAX_DAYS) {
      const rows = await getSheetData(
        sheetId,
        sheetName,
        'A:F',
        `SELECT A, B, C, D, E, F WHERE ${whereRange} ORDER BY A ASC`,
        signal
      );
      return { rows, isHourlyAggregated: false };
    }

    const rows = await fetchHourlyAggregatedHistory(sheetId, sheetName, whereRange, signal);
    return { rows, isHourlyAggregated: true };
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) throw err;
    // Try compact daily aggregation before falling back to bounded recent rows
    try {
      const dailyRows = await fetchDailyAggregatedHistory(sheetId, sheetName, whereRange, signal);
      if (dailyRows.length > 0) {
        return { rows: dailyRows, isHourlyAggregated: true };
      }
    } catch (dailyErr) {
      if (signal?.aborted || isAbortError(dailyErr)) throw dailyErr;
    }

    // Bounded fallback if column A is stored as plain text on a custom sheet
    const rows = await getSheetData(
      sheetId,
      sheetName,
      'A:F',
      `ORDER BY A DESC LIMIT ${FALLBACK_MAX_ROWS}`,
      signal
    );
    return { rows, isHourlyAggregated: false };
  }
};

export const getSheetFullHistoryData = async (
  sheetId: string,
  sheetName?: string,
  signal?: AbortSignal
): Promise<{ rows: SheetRow[]; isHourlyAggregated: boolean }> => {
  try {
    const rows = await fetchHourlyAggregatedHistory(sheetId, sheetName, 'A IS NOT NULL', signal);
    if (rows.length > 0) {
      return { rows, isHourlyAggregated: true };
    }
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) throw err;
  }

  try {
    const dailyRows = await fetchDailyAggregatedHistory(sheetId, sheetName, 'A IS NOT NULL', signal);
    if (dailyRows.length > 0) {
      return { rows: dailyRows, isHourlyAggregated: true };
    }
  } catch (err) {
    if (signal?.aborted || isAbortError(err)) throw err;
  }

  // Never request unbounded A:F on massive sheets; cap fallback to recent 60k rows
  const rows = await getSheetData(
    sheetId,
    sheetName,
    'A:F',
    `ORDER BY A DESC LIMIT ${FALLBACK_MAX_ROWS}`,
    signal
  );
  return { rows, isHourlyAggregated: false };
};

export const pivotRawSheetRows = (
  rawData: SheetRow[],
  options?: { carryForward?: boolean }
): PivotedSheetResult => {
  if (!rawData || rawData.length === 0) {
    return { wideData: [], dateCol: 'A', discoveredIds: [] };
  }

  const carryForward = options?.carryForward ?? true;
  const firstRow = rawData[0];
  const cols = Object.keys(firstRow);
  const dateCol =
    cols.find((c) => c.toLowerCase().includes('дата') || c.toLowerCase().includes('date') || c === 'A') ||
    cols[0];
  const idCol =
    cols.find((c) => c.toLowerCase().includes('id') || c.toLowerCase().includes('датчик') || c === 'B') ||
    cols[1];
  const valCol =
    cols.find((c) => c.toLowerCase().includes('волог') || c.toLowerCase().includes('raw') || c === 'C') ||
    cols[2];
  const tempCol =
    cols.find((c) => c.toLowerCase().includes('темпер') || c.toLowerCase().includes('temp') || c === 'D') ||
    cols[3];
  const battCol =
    cols.find((c) => c.toLowerCase().includes('батарея') || c.toLowerCase().includes('batt') || c === 'E') ||
    cols[4];
  const voltageCol =
    cols.find((c) => c.toLowerCase().includes('напруг') || c.toLowerCase().includes('volt') || c === 'F') ||
    cols[5];
  const timeQualityCol = cols.find(
    (c) => c.toLowerCase().replace(/[\s-]+/g, '_') === 'time_quality' || c === 'L'
  );

  const sortedRaw = [...rawData].sort((a, b) => {
    const da = parseSheetDateValue(a[dateCol]) ?? 0;
    const db = parseSheetDateValue(b[dateCol]) ?? 0;
    return da - db;
  });

  const wideData: SheetRow[] = [];
  let currentPoint: SheetRow = {};
  let lastTimestamp = '';
  const discoveredIds = new Set<string>();

  sortedRaw.forEach((row) => {
    // RX v7.4 Data Protection: never use records with unknown measurement time for live moisture or irrigation decisions
    if (
      timeQualityCol &&
      String(row[timeQualityCol] ?? '').trim().toLowerCase() === 'unknown'
    ) {
      return;
    }
    const ts = String(row[dateCol] ?? '');
    const sensorId = String(row[idCol] ?? '').trim();
    if (!sensorId) return;
    const moisture = row[valCol];
    const temperature = tempCol ? row[tempCol] : undefined;
    const battery = battCol ? row[battCol] : undefined;
    const voltage = voltageCol ? row[voltageCol] : undefined;

    discoveredIds.add(sensorId);
    const sensorName = `Датчик вологості №${sensorId}`;

    if (ts !== lastTimestamp || currentPoint[sensorName] !== undefined) {
      if (Object.keys(currentPoint).length > 0) {
        wideData.push({ ...currentPoint });
      }
      currentPoint = carryForward && wideData.length > 0 ? { ...wideData[wideData.length - 1] } : {};
      currentPoint[dateCol] = ts;
      lastTimestamp = ts;
    }

    if (moisture !== undefined && moisture !== null && String(moisture).trim() !== '') {
      currentPoint[sensorName] = moisture;
    }
    currentPoint[`ts_${sensorName}`] = ts;
    if (temperature !== undefined && temperature !== null && temperature !== '') {
      currentPoint[`temp_${sensorName}`] = temperature;
    }
    if (battery !== undefined && battery !== null && String(battery).trim() !== '') {
      currentPoint[`batt_legacy_${sensorName}`] = battery;
      currentPoint[`batt_${sensorName}`] = battery;
    }
    if (voltage !== undefined && voltage !== null && String(voltage).trim() !== '') {
      currentPoint[`voltage_${sensorName}`] = voltage;
    }
  });

  if (Object.keys(currentPoint).length > 0) {
    wideData.push(currentPoint);
  }

  return {
    wideData,
    dateCol,
    discoveredIds: Array.from(discoveredIds),
  };
};

export const getAvailableColumns = (data: SheetRow[]): string[] => {
  if (!data || data.length === 0) return [];
  return Object.keys(data[0]);
};

export const prepareMultiSensorChartData = (
  data: SheetRow[],
  dateColumn: string,
  _sensorColumns: string[]
): MultiSensorChartDataPoint[] => {
  return data
    .map((row) => {
      const dateStr = String(row[dateColumn]);
      const timestamp = parseSheetDateValue(dateStr) ?? 0;

      const point: MultiSensorChartDataPoint = {
        date: dateStr,
        timestamp,
      };

      // Copy all numeric columns
      Object.keys(row).forEach((col) => {
        if (col === dateColumn) return;
        const val = String(row[col]).replace(',', '.');
        const numVal = parseFloat(val);
        point[col] = isNaN(numVal) ? row[col] : numVal;
      });

      return point;
    })
    .filter((p) => !isNaN(p.timestamp) && p.timestamp > 0);
};