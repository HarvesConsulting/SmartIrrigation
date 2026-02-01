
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

// Константи для розрахунку VWC
const RAW_SAT = 275;

export type TimeRange = '24h' | '7d' | 'all';
export type ZoomDomain = { x1: number, x2: number } | null;

export interface LocationState {
  lat: number;
  lon: number;
  label: string;
}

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
  
  const [location, setLocation] = useState<LocationState>(DEFAULT_LOCATION);
  const [etData, setEtData] = useState<ETData | null>(null);
  const [isWeatherLoading, setIsWeatherLoading] = useState(false);

  const selectedSoil = useMemo(() => {
    return SOIL_TYPES.find(s => s.id === selectedSoilId) || SOIL_TYPES[0];
  }, [selectedSoilId]);

  const soilThresholds = selectedSoil.thresholds;

  const fetchWeatherData = useCallback(async (lat: number, lon: number) => {
    setIsWeatherLoading(true);
    try {
      const weather = await fetchET0Data(lat, lon);
      setEtData(weather);
    } catch (e) {
      console.warn('Weather fetch failed');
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

  useEffect(() => { 
    fetchData(); 
  }, [fetchData]);

  useEffect(() => {
    fetchWeatherData(location.lat, location.lon);
  }, [location.lat, location.lon, fetchWeatherData]);

  const filteredData = useMemo(() => {
    if (!data.length || !dateColumn) return [];
    
    // Отримуємо сирі дані з таблиці
    const rawChartData = prepareMultiSensorChartData(data, dateColumn, sensorColumns);
    
    // Розраховуємо VWC за формулою для кожної точки
    const theta_SAT = soilThresholds.sat;
    
    const convertedData = rawChartData.map(point => {
        const convertedPoint = { ...point };
        sensorColumns.forEach(sensor => {
            const rawValue = Number(point[sensor]);
            if (!isNaN(rawValue)) {
                // Визначаємо RAW_AIR для конкретного датчика
                let rawAir = 3600; // за замовчуванням
                if (sensor.includes('№1')) rawAir = 3600;
                if (sensor.includes('№2')) rawAir = 3700;

                // Універсальна формула: VWC = theta_SAT - (theta_SAT - 0) * (RAW - RAW_SAT) / (RAW_AIR - RAW_SAT)
                let vwc = theta_SAT - (theta_SAT * (rawValue - RAW_SAT) / (rawAir - RAW_SAT));
                
                // Обмежуємо результат (не менше 0)
                convertedPoint[sensor] = Math.max(0, parseFloat(vwc.toFixed(2)));
            }
        });
        return convertedPoint;
    });

    const finalData = convertedData.map(point => {
        const p: MultiSensorChartDataPoint = { date: point.date, timestamp: point.timestamp };
        selectedSensors.forEach(s => { p[s] = point[s]; });
        return p;
    });

    if (timeRange === 'all') return finalData;
    const now = new Date().getTime();
    const threshold = timeRange === '24h' ? now - 86400000 : now - 604800000;
    return finalData.filter(p => p.timestamp >= threshold);
  }, [data, dateColumn, selectedSensors, sensorColumns, timeRange, soilThresholds]);

  const handleManualRefresh = () => {
    fetchData();
    fetchWeatherData(location.lat, location.lon);
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 p-4 flex flex-col items-center">
      <main className="w-full max-w-6xl flex-grow pb-24 space-y-4">
        {isLoading && data.length === 0 ? <Loader /> : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div className="lg:col-span-7 xl:col-span-8 flex">
                <CurrentStatus 
                  lastUpdated={lastUpdated} 
                  latestDataPoint={filteredData[filteredData.length - 1]} 
                  selectedSensors={selectedSensors} 
                  colors={COLORS} 
                  soilThresholds={soilThresholds}
                />
              </div>
              
              <div className="lg:col-span-5 xl:col-span-4 relative flex">
                <WeatherStatus etData={etData} locationLabel={location.label} />
                {isWeatherLoading && (
                   <div className="absolute top-3 right-3">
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
                soilName={selectedSoil.name}
              />
            </div>
          </>
        )}
      </main>
      <Controls
        sensorColumns={sensorColumns}
        selectedSensors={selectedSensors}
        onSensorChange={(s) => setSelectedSensors(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s])}
        onSelectAllSensors={() => setSelectedSensors([...sensorColumns])}
        onClearSensors={() => setSelectedSensors([])}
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
