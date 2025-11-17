import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { getSheetData, getAvailableColumns, prepareMultiSensorChartData } from './services/googleSheetsService';
import type { SheetRow, MultiSensorChartDataPoint } from './types';
import SoilMoistureChart from './components/SoilMoistureChart';
import Loader from './components/Loader';
import Controls from './components/Controls';
import CurrentStatus from './components/CurrentStatus';


const DEFAULT_SHEET_ID = '1DcLfPMBDavVdnaqRgT5XQFmWDcOCtnWrVmpSRD7EEa4';
const SHEET_NAME = 'appsheetview';
const DATE_COLUMN_NAME = 'ДатаЧас';
const AUTO_REFRESH_INTERVAL = 5 * 60 * 1000; // 5 хвилин
const COLORS = ['#3b82f6', '#10b981', '#ef4444', '#f97316', '#8b5cf6', '#ec4899', '#f59e0b', '#14b8a6'];


export type TimeRange = '24h' | '7d' | 'all';
export type ZoomDomain = { x1: number, x2: number } | null;


const App: React.FC = () => {
  const [data, setData] = useState<SheetRow[]>([]);
  const [sensorColumns, setSensorColumns] = useState<string[]>([]);
  const [dateColumn, setDateColumn] = useState<string>('');
  const [selectedSensors, setSelectedSensors] = useState<string[]>([]);
  const [timeRange, setTimeRange] = useState<TimeRange>('all');
  const [zoomDomain, setZoomDomain] = useState<ZoomDomain>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  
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
        throw new Error('Отримано порожні дані. Перевірте, чи є дані в таблиці.');
      }
      
      const columns = getAvailableColumns(fetchedData);
      const potentialDateColumn = columns.find(c => c.toLowerCase().includes(DATE_COLUMN_NAME.toLowerCase())) || columns[0];
      const potentialSensorColumns = columns.filter(c => c !== potentialDateColumn && !c.toLowerCase().includes('id'));
      
      setData(fetchedData);
      setDateColumn(potentialDateColumn);
      setSensorColumns(potentialSensorColumns);
      
      // Встановлюємо початково обрані датчики, якщо їх ще немає
      if (selectedSensors.length === 0 && potentialSensorColumns.length > 0) {
        setSelectedSensors([potentialSensorColumns[0]]);
      }
      setLastUpdated(new Date());
      setError(null);
    } catch (e) {
      if (e instanceof Error) {
        setError(e.message);
      } else {
        setError('Сталася невідома помилка.');
      }
    } finally {
      setIsLoading(false);
      setIsBackgroundLoading(false);
    }
  }, [selectedSensors.length]);

  // Initial data fetch
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Auto-refresh interval
  useEffect(() => {
    const intervalId = setInterval(() => {
      fetchData(true);
    }, AUTO_REFRESH_INTERVAL);

    return () => clearInterval(intervalId);
  }, [fetchData]);

  const handleSensorSelection = (sensorName: string) => {
    setSelectedSensors(prev =>
      prev.includes(sensorName)
        ? prev.filter(s => s !== sensorName)
        : [...prev, sensorName]
    );
  };
  
  const handleTimeRangeChange = (range: TimeRange) => {
    setTimeRange(range);
    setZoomDomain(null); // Скидаємо масштаб при зміні періоду
  };

  const handleZoomReset = () => {
    setZoomDomain(null);
  };
  
  const filteredData = useMemo(() => {
    const allChartData = prepareMultiSensorChartData(data, dateColumn, selectedSensors);

    if (timeRange === 'all') {
      return allChartData;
    }

    const now = new Date().getTime();
    let timeThreshold: number;

    if (timeRange === '24h') {
      timeThreshold = now - 24 * 60 * 60 * 1000;
    } else { // '7d'
      timeThreshold = now - 7 * 24 * 60 * 60 * 1000;
    }
    
    return allChartData.filter(point => point.timestamp >= timeThreshold);
  }, [data, dateColumn, selectedSensors, timeRange]);

  const latestDataPoint = useMemo(() => {
    if (filteredData.length === 0) return null;
    return filteredData[filteredData.length - 1];
  }, [filteredData]);

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-200 font-sans p-4 flex flex-col items-center">
      <main className="w-full max-w-6xl flex-grow flex flex-col gap-4 pb-28"> 
        {error && (
          <div className="bg-red-100 border-l-4 border-red-500 text-red-700 p-4 rounded-md shadow-lg" role="alert">
            <p className="font-bold">Помилка</p>
            <p>{error}</p>
          </div>
        )}
        
        {!error && !isLoading && (
            <CurrentStatus 
                lastUpdated={lastUpdated}
                latestDataPoint={latestDataPoint}
                selectedSensors={selectedSensors}
                colors={COLORS}
            />
        )}
        
        <div className="bg-white dark:bg-gray-800 p-4 rounded-2xl shadow-lg flex-grow flex flex-col">
            {isLoading ? (
                <div className="flex-grow flex items-center justify-center">
                    <Loader />
                </div>
            ) : (
                 <SoilMoistureChart 
                    data={filteredData} 
                    selectedSensors={selectedSensors}
                    zoomDomain={zoomDomain}
                    setZoomDomain={setZoomDomain}
                    colors={COLORS}
                 />
            )}
        </div>
      </main>
      
       <Controls
            sensorColumns={sensorColumns}
            selectedSensors={selectedSensors}
            onSensorChange={handleSensorSelection}
            timeRange={timeRange}
            onTimeRangeChange={handleTimeRangeChange}
            isRefreshing={isBackgroundLoading}
            onRefresh={() => fetchData(true)}
            zoomDomain={zoomDomain}
            onZoomReset={handleZoomReset}
            isLoading={isLoading}
        />
    </div>
  );
};

export default App;
