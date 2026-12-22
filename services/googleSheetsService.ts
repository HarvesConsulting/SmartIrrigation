import { SheetRow } from '../types';
import type { MultiSensorChartDataPoint } from '../types';

const GOOGLE_SHEETS_BASE_URL = 'https://docs.google.com/spreadsheets/d';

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

export const getSheetData = async (sheetId: string, sheetName?: string, range = 'A:F', query?: string): Promise<SheetRow[]> => {
  const cleanId = sheetId.trim();
  if (!cleanId) {
    throw new Error('Не вказано ID Google Таблиці.');
  }

  let url = `${GOOGLE_SHEETS_BASE_URL}/${encodeURIComponent(cleanId)}/gviz/tq?tqx=out:json&range=${range}`;
  if (sheetName && sheetName.trim()) url += `&sheet=${encodeURIComponent(sheetName.trim())}`;
  if (query) url += `&tq=${encodeURIComponent(query)}`;
  
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Помилка завантаження таблиці (HTTP ${response.status}). Перевірте ID таблиці та відкритий доступ для перегляду.`);
  }

  const textData = await response.text();
  const match = textData.match(/google\.visualization\.Query\.setResponse\(([\s\S]*?)\);?\s*$/);
  if (!match || !match[1]) {
    throw new Error('Не вдалося прочитати Google Таблицю. Переконайтеся, що відкрито доступ «Усі, хто має посилання — Переглядач».');
  }

  const jsonData = JSON.parse(match[1]);
  if (jsonData.status === 'error') {
    const firstErr = jsonData.errors?.[0]?.detailed_message || jsonData.errors?.[0]?.message || 'Невідома помилка таблиці';
    throw new Error(`Помилка Google Таблиці: ${firstErr}`);
  }

  return parseGoogleSheetsData(jsonData);
};

export const getAvailableColumns = (data: SheetRow[]): string[] => {
  if (!data || data.length === 0) return [];
  return Object.keys(data[0]);
};

export const prepareMultiSensorChartData = (data: SheetRow[], dateColumn: string, sensorColumns: string[]): MultiSensorChartDataPoint[] => {
  const parseDate = (dateStr: string) => {
    if (!dateStr) return 0;
    // Handle DD.MM.YYYY HH:MM:SS
    const parts = dateStr.match(/(\d{2})\.(\d{2})\.(\d{4})/);
    if (parts) {
      const timeParts = dateStr.match(/(\d{2}):(\d{2}):(\d{2})/);
      const d = new Date(
        parseInt(parts[3]),
        parseInt(parts[2]) - 1,
        parseInt(parts[1]),
        timeParts ? parseInt(timeParts[1]) : 0,
        timeParts ? parseInt(timeParts[2]) : 0,
        timeParts ? parseInt(timeParts[3]) : 0
      );
      return d.getTime();
    }
    // Fallback to native parsing
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? 0 : d.getTime();
  };

  return data.map(row => {
    const dateStr = String(row[dateColumn]);
    const timestamp = parseDate(dateStr);

    const point: MultiSensorChartDataPoint = {
      date: dateStr,
      timestamp,
    };

    // Copy all numeric columns
    Object.keys(row).forEach(col => {
      if (col === dateColumn) return;
      const val = String(row[col]).replace(',', '.');
      const numVal = parseFloat(val);
      point[col] = isNaN(numVal) ? row[col] : numVal;
    });

    return point;
  }).filter(p => !isNaN(p.timestamp));
};