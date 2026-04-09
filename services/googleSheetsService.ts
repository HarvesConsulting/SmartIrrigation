import { SheetRow } from '../types';
import type { MultiSensorChartDataPoint } from '../types';

const GOOGLE_SHEETS_BASE_URL = 'https://docs.google.com/spreadsheets/d';

const parseGoogleSheetsData = (data: any): SheetRow[] => {
  if (!data.table || !data.table.rows) return [];
  const headers = data.table.cols.map((col: any) => col.label || col.id);
  return data.table.rows.map((row: any) => {
    const rowObject: SheetRow = {};
    row.c.forEach((cell: any, i: number) => {
      if (headers[i]) {
        rowObject[headers[i]] = cell ? (cell.f || cell.v) : '';
      }
    });
    return rowObject;
  });
};

export const getSheetData = async (sheetId: string, sheetName?: string, range = 'A:Z', query?: string): Promise<SheetRow[]> => {
  let url = `${GOOGLE_SHEETS_BASE_URL}/${sheetId}/gviz/tq?tqx=out:json&range=${range}`;
  if (sheetName) url += `&sheet=${encodeURIComponent(sheetName)}`;
  if (query) url += `&tq=${encodeURIComponent(query)}`;
  
  const response = await fetch(url);
  const textData = await response.text();
  const jsonData = JSON.parse(textData.substring(47).slice(0, -2));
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