import { SheetRow } from '../types';
import type { MultiSensorChartDataPoint } from '../types';

const GOOGLE_SHEETS_BASE_URL = 'https://docs.google.com/spreadsheets/d';

const parseGoogleSheetsData = (data: any): SheetRow[] => {
  if (!data.table || !data.table.rows) return [];
  const headers = data.table.cols.map((col: any) => col.label);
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

export const getSheetData = async (sheetId: string, sheetName?: string, range = 'A:Z'): Promise<SheetRow[]> => {
  let url = `${GOOGLE_SHEETS_BASE_URL}/${sheetId}/gviz/tq?tqx=out:json&range=${range}`;
  if (sheetName) url += `&sheet=${encodeURIComponent(sheetName)}`;
  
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
  return data.map(row => {
    const dateStr = String(row[dateColumn]);
    const parts = dateStr.match(/(\d{2})\.(\d{2})\.(\d{4})\s(\d{2}):(\d{2}):(\d{2})/);
    let timestamp = 0;
    
    if (parts) {
      const d = new Date(
        parseInt(parts[3]), 
        parseInt(parts[2]) - 1, 
        parseInt(parts[1]), 
        parseInt(parts[4]), 
        parseInt(parts[5]), 
        parseInt(parts[6])
      );
      timestamp = d.getTime();
    } else {
      timestamp = new Date(dateStr).getTime();
    }

    const point: MultiSensorChartDataPoint = {
      date: dateStr,
      timestamp,
    };

    sensorColumns.forEach(col => {
      const val = String(row[col]).replace(',', '.');
      point[col] = parseFloat(val);
    });

    return point;
  }).filter(p => !isNaN(p.timestamp));
};