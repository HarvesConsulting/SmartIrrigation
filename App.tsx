import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { getSheetData, getAvailableColumns, prepareMultiSensorChartData } from './services/googleSheetsService';
import type { SheetRow, MultiSensorChartDataPoint } from './types';
import SoilMoistureChart from './components/SoilMoistureChart';
import Loader from './components/Loader';
import { LeafIcon } from './components/icons/LeafIcon';
import Controls from './components/Controls';


const DEFAULT_SHEET_ID = '1DcLfPMBDavVdnaqRgT5XQFmWDcOCtnWrVmpSRD7EEa4';
const SHEET_NAME = 'appsheetview';
const DATE_COLUMN_NAME = 'ДатаЧас';
const AUTO_REFRESH_INTERVAL = 5 * 60 * 1000; // 5 хвилин

export type TimeRange = '24h' | '7d' | 'all';
export type ZoomDomain = { x1: number, x2: number } | null;


const App: React.FC = () => {
  const [data, setData] = useState<SheetRow[]>([]);
  const [sensorColumns, setSensorColumns] = useState<string[]>([]);
  const [dateColumn, setDateColumn] = useState<string>('');
  const [selectedSensors, setSelectedSensors] = useState<string[]>([]);
  const [timeRange, setTimeRange] = useState<TimeRange>('all');
  const [zoomDomain, setZoomDomain] = useState<ZoomDomain>(null);
  
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isBackgroundLoading, setIsBackgroundLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async (isBackground: boolean = false) => {
    isBackground ? setIsBackgroundLoading(true) : setIsLoading(true);
    if (!isBackground) {
      setError(null);
      setZoomDomain(null);
    }
    
    try {
      const fetchedData = await getSheetData(DEFAULT_SHEET_ID, SHEET_NAME);
      if (fetchedData.length === 0) {
        if (!isBackground) {
          setError('Дані завантажено, але таблиця порожня. Перевірте джерело даних.');
        } else {
            console.warn('Auto-refresh: Data is empty.');
        }
        setData([]);
        setSensorColumns([]);
        return;
      }
      
      const availableColumns = getAvailableColumns(fetchedData);
      const dateCol = availableColumns.find(c => c === DATE_COLUMN_NAME);

      if (!dateCol) {
        const errorMsg = `Обов'язковий стовпець "${DATE_COLUMN_NAME}" не знайдено в таблиці. Вісь Х не може бути побудована.`;
        if (!isBackground) setError(errorMsg); else console.error(`Auto-refresh: ${errorMsg}`);
        return;
      }

      const sensorCols = availableColumns.filter(c => c !== dateCol && c.trim() !== '');
      if (sensorCols.length === 0) {
        const errorMsg = 'Не знайдено стовпців з даними датчиків для побудови осі Y.';
        if (!isBackground) setError(errorMsg); else console.error(`Auto-refresh: ${errorMsg}`);
        return;
      }

      setData(fetchedData);
      setDateColumn(dateCol);
      setSensorColumns(sensorCols);
      
      // Ініціалізуємо або оновлюємо вибір датчиків
      setSelectedSensors(prevSelected => {
        const validSelection = prevSelected.filter(s => sensorCols.includes(s));
        return validSelection.length > 0 ? validSelection : [sensorCols[0]];
      });

      if (!isBackground) setError(null); // Очистити помилку при успішному завантаженні

    } catch (e: unknown) {
      if (!isBackground) {
        if (e instanceof Error) {
          setError(e.message);
        } else {
          setError('Сталася невідома помилка.');
        }
      } else {
        console.error("Auto-refresh failed:", e);
      }
    } finally {
      isBackground ? setIsBackgroundLoading(false) : setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Запустити тільки при першому завантаженні.

  // Ефект для автоматичного оновлення даних
  useEffect(() => {
    const intervalId = setInterval(() => {
      fetchData(true);
    }, AUTO_REFRESH_INTERVAL);

    return () => clearInterval(intervalId); // Очищення при розмонтуванні компонента
  }, [fetchData]);

  const handleSensorSelectionChange = useCallback((sensorName: string) => {
    setSelectedSensors(prevSelected => {
      const isSelected = prevSelected.includes(sensorName);
      if (isSelected) {
        // Забороняємо знімати виділення з останнього датчика
        if (prevSelected.length === 1) return prevSelected;
        return prevSelected.filter(s => s !== sensorName);
      } else {
        return [...prevSelected, sensorName];
      }
    });
  }, []);

  const handleTimeRangeChange = (range: TimeRange) => {
    setTimeRange(range);
    setZoomDomain(null);
  };
  
  const chartData = useMemo<MultiSensorChartDataPoint[]>(() => {
    if (data.length > 0 && dateColumn) {
      return prepareMultiSensorChartData(data, dateColumn, selectedSensors);
    }
    return [];
  }, [data, dateColumn, selectedSensors]);

  const displayData = useMemo<MultiSensorChartDataPoint[]>(() => {
    const now = new Date().getTime();
    return chartData.filter(point => {
        if (timeRange === '24h') {
            return point.timestamp > now - 24 * 60 * 60 * 1000;
        }
        if (timeRange === '7d') {
            return point.timestamp > now - 7 * 24 * 60 * 60 * 1000;
        }
        return true; // для 'all'
    });
  }, [chartData, timeRange]);

  const chartError = useMemo<string | null>(() => {
    if (isLoading || !data.length) return null; // Не показувати помилки даних під час завантаження

    if (data.length > 0 && chartData.length === 0) {
      return `Не знайдено валідних даних для обраних датчиків.`;
    }
    if (chartData.length > 0 && displayData.length === 0 && timeRange !== 'all') {
      const periodText = timeRange === '24h' ? 'останню добу' : 'останній тиждень';
      return `За ${periodText} немає даних для обраних датчиків. Спробуйте обрати інший період.`;
    }
    return null;
  }, [isLoading, data, chartData, displayData, timeRange]);

  const renderMainContent = () => {
    if (isLoading) {
      return <Loader />;
    }

    const currentError = error || chartError;
    if (currentError) {
      return (
        <div className="p-4 bg-yellow-100 dark:bg-yellow-900/50 border-l-4 border-yellow-500 text-yellow-800 dark:text-yellow-200 rounded-lg" role="alert">
          <p className="font-bold">Повідомлення</p>
          <p>{currentError}</p>
        </div>
      );
    }

    if (data.length === 0 || sensorColumns.length === 0) {
      return (
        <div className="text-center text-gray-500 dark:text-gray-400">
            Дані не завантажено або відсутні стовпці датчиків.
        </div>
      );
    }
    if (displayData.length > 0) {
      return <SoilMoistureChart data={displayData} selectedSensors={selectedSensors} zoomDomain={zoomDomain} setZoomDomain={setZoomDomain}/>;
    }
    return (
      <div className="text-center py-10 text-gray-500 dark:text-gray-400">
        <p>Немає даних для відображення.</p>
        <p className="text-sm">Спробуйте змінити період або обрати інший датчик.</p>
      </div>
    );
  };
  
  const isRefreshing = isLoading || isBackgroundLoading;

  return (
    <div className="text-gray-900 dark:text-gray-100 font-sans">
        <div className="min-h-screen flex flex-col items-center p-2 sm:p-4 lg:p-8">
            <div className="w-full max-w-6xl mx-auto">
                <header className="text-center mb-8">
                    <div className="flex items-center justify-center gap-3">
                        <LeafIcon className="h-10 w-10 text-green-500" />
                        <h1 className="text-4xl font-extrabold text-gray-800 dark:text-white tracking-tight">Розумний Полив</h1>
                    </div>
                </header>
                
                <main className="w-full bg-white dark:bg-gray-800 rounded-2xl shadow-2xl p-2 sm:p-4 md:p-8 min-h-[32rem] flex flex-col justify-center items-center">
                   {renderMainContent()}
                </main>

                 <Controls
                    sensorColumns={sensorColumns}
                    selectedSensors={selectedSensors}
                    onSensorChange={handleSensorSelectionChange}
                    timeRange={timeRange}
                    onTimeRangeChange={handleTimeRangeChange}
                    isRefreshing={isRefreshing}
                    onRefresh={() => fetchData(false)}
                    zoomDomain={zoomDomain}
                    onZoomReset={() => setZoomDomain(null)}
                    isLoading={isLoading}
                 />
            </div>
        </div>
    </div>
  );
};

export default App;