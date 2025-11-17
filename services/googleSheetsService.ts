import { SheetRow } from '../types';
import type { MultiSensorChartDataPoint } from '../types';

const GOOGLE_SHEETS_BASE_URL = 'https://docs.google.com/spreadsheets/d';

// Допоміжна функція для парсингу дати у форматі "DD.MM.YYYY HH:mm:ss"
const parseCustomDate = (dateString: string): Date | null => {
  const parts = dateString.match(/(\d{2})\.(\d{2})\.(\d{4})\s(\d{2}):(\d{2}):(\d{2})/);
  if (!parts) return null;
  const [, day, month, year, hours, minutes, seconds] = parts;
  // В JavaScript місяці починаються з 0
  return new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10), parseInt(hours, 10), parseInt(minutes, 10), parseInt(seconds, 10));
};


// Функція для парсингу даних з Google Sheets
const parseGoogleSheetsData = (data: any): SheetRow[] => {
  if (!data.table || !data.table.rows || data.table.cols.length === 0) {
    console.log('Немає даних або заголовків у таблиці');
    return [];
  }

  // Отримуємо заголовки з масиву 'cols', що надається API
  const headers = data.table.cols.map((col: { label: string }) => col.label).filter(Boolean);
  
  if (headers.length === 0) {
      console.log('Не вдалося знайти заголовки стовпців.');
      return [];
  }

  // Обробляємо рядки
  const result = data.table.rows.map((row: { c: any[] }) => {
    const rowObject: SheetRow = {};
    if (row.c) {
      row.c.forEach((cell: { v: any, f?: string } | null, cellIndex: number) => {
        // Переконуємося, що не виходимо за межі масиву заголовків
        if (cellIndex < headers.length) {
          const header = headers[cellIndex];
          // Віддаємо перевагу відформатованому значенню 'f', оскільки це те, що бачить користувач.
          // Якщо 'f' відсутнє, використовуємо 'v'.
          // Якщо комірка порожня (null) або не має значення, вважаємо її порожнім рядком.
          const value = cell ? (cell.f ?? cell.v) : '';
          rowObject[header] = value ?? ''; // Гарантуємо, що значення не є null/undefined
        }
      });
    }
    return rowObject;
  });

  return result;
};


// Основна функція для отримання даних з Google Sheets
export const getSheetData = async (sheetId: string, sheetName?: string, range = 'A:Z'): Promise<SheetRow[]> => {
  try {
    if (!sheetId) {
      throw new Error('ID таблиці не вказано');
    }

    let url = `${GOOGLE_SHEETS_BASE_URL}/${sheetId}/gviz/tq?tqx=out:json&range=${range}`;
    if (sheetName) {
      url += `&sheet=${encodeURIComponent(sheetName)}`;
    }
    
    const response = await fetch(url);

    if (!response.ok) {
       if (response.status === 404) {
          throw new Error('Таблицю не знайдено. Перевірте ID та доступ.');
       } else if (response.status === 403) {
          throw new Error('Доступ заборонено. Перевірте, чи таблиця опублікована в Інтернеті.');
       } else {
          throw new Error(`Помилка мережі: ${response.status} ${response.statusText}`);
       }
    }
    
    const textData = await response.text();
    
    if (!textData) {
      throw new Error('Пуста відповідь від сервера');
    }
    
    const jsonData = JSON.parse(textData.substring(47).slice(0, -2));
    
    if (jsonData.status === 'error') {
      throw new Error(`Помилка Google Sheets: ${jsonData.errors.map((e: any) => e.detailed_message).join(', ')}`);
    }

    return parseGoogleSheetsData(jsonData);
  } catch (error) {
    console.error('Помилка завантаження даних:', error);
    if (error instanceof Error) {
      throw new Error('Не вдалося отримати дані: ' + error.message);
    }
    throw new Error('Не вдалося отримати дані: невідома помилка.');
  }
};


// Функція для отримання списку доступних колонок
export const getAvailableColumns = (data: SheetRow[]): string[] => {
  if (!data || data.length === 0) return [];
  
  const columns = Object.keys(data[0]);
  
  const availableColumns = columns.filter(col => 
    col !== '' && 
    col !== undefined &&
    col !== null
  );
  
  return availableColumns;
};

// Функція для підготовки даних для графіка з кількома датчиками
export const prepareMultiSensorChartData = (data: SheetRow[], dateColumn: string, sensorColumns: string[]): MultiSensorChartDataPoint[] => {
  if (!data || !Array.isArray(data) || !dateColumn || !sensorColumns || sensorColumns.length === 0) {
    return [];
  }

  return data.reduce<MultiSensorChartDataPoint[]>((acc, row) => {
    const dateStr = row[dateColumn] !== undefined && row[dateColumn] !== '' && row[dateColumn] !== null ? String(row[dateColumn]) : null;
    if (!dateStr) {
      return acc;
    }

    const dateObj = parseCustomDate(dateStr);
    if (!dateObj) {
      return acc;
    }

    const chartPoint: MultiSensorChartDataPoint = {
      date: dateStr,
      timestamp: dateObj.getTime(),
    };

    let hasValidSensorData = false;
    sensorColumns.forEach(sensorCol => {
      const hasSensorData = row[sensorCol] !== undefined && row[sensorCol] !== '' && row[sensorCol] !== null;
      if (hasSensorData) {
        const sensorValueString = String(row[sensorCol]).replace(',', '.');
        const sensorValueNumber = parseFloat(sensorValueString);
        if (!isNaN(sensorValueNumber)) {
          chartPoint[sensorCol] = sensorValueNumber;
          hasValidSensorData = true;
        }
      }
    });

    if (hasValidSensorData) {
      acc.push(chartPoint);
    }

    return acc;
  }, []);
};