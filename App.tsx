
import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { getSheetData, getAvailableColumns, prepareMultiSensorChartData } from './services/googleSheetsService';
import { fetchET0Data, ETData } from './services/weatherService';
import type { SheetRow, MultiSensorChartDataPoint } from './types';
import SoilMoistureChart from './components/SoilMoistureChart';
import Loader from './components/Loader';
import Controls from './components/Controls';
import CurrentStatus from './components/CurrentStatus';
import WeatherStatus from './components/WeatherStatus';
import { SOIL_TYPES } from './constants/soilTypes';

const DEFAULT_SHEET_ID = '1DcLfPMBDavVdnaqRgT5XQFmWDcOCtnWrVmpSRD7EEa4';
const SHEET_NAME = 'appsheetview';
const DATE_COLUMN_NAME = 'ДатаЧас';
const COLORS = ['#3b82f6', '#10b981', '#ef4444', '#f97316', '#8b5cf6', '#ec4899'];

export type TimeRange = '24h' | '7d' | 'all';
export type ZoomDomain = { x1: number, x2: number } | null;

export interface LocationState {
  lat: number;
  lon: number;
  label: string;
}

// Встановлюємо Ратне як локацію за замовчуванням
const DEFAULT_LOCATION: LocationState = { lat: 51.6578, lon: 24.5264, label: 'Ратне' };

const App: React.FC = () => {
  const [data, setData] = useState<SheetRow[]>([]);
  const [sensorColumns, setSensorColumns] = useState<string[]>([]);
  const [dateColumn, setDateColumn] = useState<string>('');
  const [selectedSensors, setSelectedSensors] = useState<string[]>([]);
  const [timeRange, setTimeRange] = useState<TimeRange>('7d');
  const [zoomDomain, setZoomDomain] = useState<ZoomDomain>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSoilId, setSelectedSoilId] = useState<string>(SOIL_TYPES[0].id);
  
  // Weather state
  const [location, setLocation] = useState<LocationState>(DEFAULT_LOCATION);
  const [etData, setEtData] = useState<ETData | null>(null);
  const [isWeatherLoading, setIsWeatherLoading] = useState(false);

  const soilThresholds = useMemo(() => {
    return SOIL_TYPES.find(s => s.id === selectedSoilId)?.thresholds || SOIL_TYPES[0].thresholds;
  }, [selectedSoilId]);

  const fetchWeatherData = useCallback(async (lat: number, lon: number) => {
    setIsWeatherLoading(true);
    try {
      const weather = await fetchET0Data(lat, lon);
      setEtData(weather);
    } catch (e) {
      console.warn('Weather fetch failed, keeping old data if available');
    } finally {
      setIsWeatherLoading(false);
    }
  }, []);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const fetchedData = await getSheetData(DEFAULT_SHEET_ID, SHEET_NAME);
      const columns = getAvailableColumns(fetchedData);
      const potentialDateColumn = columns.find(c => c.toLowerCase().includes(DATE_COLUMN_NAME.toLowerCase())) || columns[0];
      const potentialSensorColumns = columns.filter(c => c !== potentialDateColumn && !c.toLowerCase().includes('id'));
      
      setData(fetchedData);
      setDateColumn(potentialDateColumn);
      setSensorColumns(potentialSensorColumns);
      if (selectedSensors.length === 0) setSelectedSensors([potentialSensorColumns[0]]);
      setLastUpdated(new Date());
    } catch (e) {
      setError('Помилка завантаження даних');
    } finally {
      setIsLoading(false);
    }
  }, [selectedSensors.length]);

  // Завантажуємо дані таблиці при старті
  useEffect(() => { 
    fetchData(); 
  }, [fetchData]);

  // Окремо завантажуємо погоду при зміні локації
  useEffect(() => {
    fetchWeatherData(location.lat, location.lon);
  }, [location.lat, location.lon, fetchWeatherData]);

  const filteredData = useMemo(() => {
    if (!data.length || !dateColumn) return [];
    const chartData = prepareMultiSensorChartData(data, dateColumn, selectedSensors);
    if (timeRange === 'all') return chartData;
    const now = new Date().getTime();
    const threshold = timeRange === '24h' ? now - 86400000 : now - 604800000;
    return chartData.filter(p => p.timestamp >= threshold);
  }, [data, dateColumn, selectedSensors, timeRange]);

  const handleManualRefresh = () => {
    fetchData();
    fetchWeatherData(location.lat, location.lon);
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 p-4 flex flex-col items-center">
      <main className="w-full max-w-6xl flex-grow pb-24 space-y-4">
        {isLoading && data.length === 0 ? <Loader /> : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2">
                <CurrentStatus 
                  lastUpdated={lastUpdated} 
                  latestDataPoint={filteredData[filteredData.length - 1]} 
                  selectedSensors={selectedSensors} 
                  colors={COLORS} 
                  soilThresholds={soilThresholds}
                />
              </div>
              <div className="relative">
                <WeatherStatus etData={etData} locationLabel={location.label} />
                {isWeatherLoading && (
                   <div className="absolute top-2 right-2">
                      <div className="w-3 h-3 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                   </div>
                )}
              </div>
            </div>
            
            <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl shadow-sm border border-gray-200 dark:border-gray-800 h-[500px]">
              <SoilMoistureChart 
                data={filteredData} 
                selectedSensors={selectedSensors} 
                zoomDomain={zoomDomain} 
                setZoomDomain={setZoomDomain} 
                colors={COLORS} 
                soilThresholds={soilThresholds}
              />
            </div>
          </>
        )}
      </main>
      <Controls
        sensorColumns={sensorColumns}
        selectedSensors={selectedSensors}
        onSensorChange={(s) => setSelectedSensors(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s])}
        timeRange={timeRange}
        onTimeRangeChange={setTimeRange}
        isRefreshing={isLoading}
        onRefresh={handleManualRefresh}
        zoomDomain={zoomDomain}
        onZoomReset={() => setZoomDomain(null)}
        isLoading={isLoading}
        selectedSoilId={selectedSoilId}
        onSoilChange={setSelectedSoilId}
        location={location}
        onLocationChange={setLocation}
      />
    </div>
  );
};

export default App;
