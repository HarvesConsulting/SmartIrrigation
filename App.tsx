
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
      
      if (selectedSensors.length === 0) {
        setSelectedSensors(potentialSensorColumns);
      }
      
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
    
    const rawChartData = prepareMultiSensorChartData(data, dateColumn, sensorColumns);
    const theta_SAT = soilThresholds.sat;
    
    // 1. Первинна конвертація сирих даних у VWC
    let convertedData = rawChartData.map(point => {
        const convertedPoint = { ...point };
        sensorColumns.forEach(sensor => {
            const rawValue = Number(point[sensor]);
            if (!isNaN(rawValue)) {
                let rawAir, rawSat, k = 1.0;

                // Розподіл за типом датчиків
                if (sensor.includes('№1') || sensor.includes('№2')) {
                    // ГРУПА: DFRobot SEN0308
                    rawAir = 3600; 
                    rawSat = 275;
                    k = 1.0; // Коефіцієнт 1
                } else if (sensor.includes('№3') || sensor.includes('№4')) {
                    // ГРУПА: Capacitive v1.2
                    rawAir = 2500; 
                    rawSat = 860;
                    k = 1.0; // Коефіцієнт 1 (змінено з 0.78)
                } else {
                    rawAir = 3600; 
                    rawSat = 300;
                    k = 1.0;
                }

                // Формула перерахунку з урахуванням K
                let vwc = theta_SAT * ((rawAir - rawValue) / (rawAir - rawSat)) * k;
                
                // Захист від від'ємних значень та аномалій
                vwc = Math.min(theta_SAT + 5, Math.max(0, vwc));
                convertedPoint[sensor] = parseFloat(vwc.toFixed(2));
            }
        });
        return convertedPoint;
    });

    // 2. Програмне згладжування (Moving Average) для датчиків v1.2
    const noisySensors = sensorColumns.filter(s => s.includes('№3') || s.includes('№4'));
    noisySensors.forEach(sensorName => {
        convertedData = convertedData.map((point, idx, arr) => {
            if (idx < 2) return point; 
            
            let sum = 0, count = 0;
            for (let i = 0; i < 3; i++) {
                const val = arr[idx - i][sensorName];
                if (typeof val === 'number') { 
                    sum += val; 
                    count++; 
                }
            }
            if (count > 0) {
                return { ...point, [sensorName]: parseFloat((sum / count).toFixed(2)) };
            }
            return point;
        });
    });

    // 3. Фільтрація датчиків та часового діапазону
    const finalData = convertedData.map(point => {
        const p: MultiSensorChartDataPoint = { date: point.date, timestamp: point.timestamp };
        sensorColumns.forEach(s => { p[s] = point[s]; }); // Беремо всі колонки для розрахунку статусу
        return p;
    });

    if (timeRange === 'all') return finalData;
    const now = new Date().getTime();
    const threshold = timeRange === '24h' ? now - 86400000 : now - 604800000;
    return finalData.filter(p => p.timestamp >= threshold);
  }, [data, dateColumn, sensorColumns, soilThresholds, timeRange]);

  const handleManualRefresh = () => {
    fetchData();
    fetchWeatherData(location.lat, location.lon);
  };

  const handleFocusSensor = (sensorName: string) => {
    if (selectedSensors.length === 1 && selectedSensors[0] === sensorName) {
        setSelectedSensors(sensorColumns);
    } else {
        setSelectedSensors([sensorName]);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 flex flex-col items-center">
      <WeatherStatus etData={etData} locationLabel={location.label} />
      
      <header className="sticky top-0 z-30 w-full bg-gray-50/80 dark:bg-gray-950/80 backdrop-blur-xl border-b border-gray-200 dark:border-gray-800 px-4 py-3 flex justify-center">
        <div className="w-full max-w-6xl">
           <CurrentStatus 
              lastUpdated={lastUpdated} 
              latestDataPoint={filteredData[filteredData.length - 1] || null} 
              lastPoints={filteredData.slice(-12)}
              displaySensors={sensorColumns}
              activeSensors={selectedSensors}
              colors={COLORS} 
              soilThresholds={soilThresholds}
              onSensorFocus={handleFocusSensor}
            />
        </div>
      </header>

      <main className="w-full max-w-6xl flex-grow p-4 pb-24 space-y-4">
        {isLoading && data.length === 0 ? <Loader /> : (
          <div className="flex flex-col gap-4">
            <div className="bg-white dark:bg-gray-900 p-4 rounded-3xl shadow-sm border border-gray-200 dark:border-gray-800 h-[500px] sm:h-[650px] relative overflow-hidden">
              <SoilMoistureChart 
                data={filteredData.map(p => {
                    const filtered: MultiSensorChartDataPoint = { date: p.date, timestamp: p.timestamp };
                    selectedSensors.forEach(s => filtered[s] = p[s]);
                    return filtered;
                })} 
                selectedSensors={selectedSensors} 
                zoomDomain={zoomDomain} 
                setZoomDomain={setZoomDomain} 
                colors={COLORS} 
                soilThresholds={soilThresholds}
                soilName={selectedSoil.name}
              />
            </div>
          </div>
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
