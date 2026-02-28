
import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { getSheetData, getAvailableColumns, prepareMultiSensorChartData } from './services/googleSheetsService';
import { fetchET0Data, ETData } from './services/weatherService';
import type { SheetRow, MultiSensorChartDataPoint } from './types';
import SoilMoistureChart from './components/SoilMoistureChart';
import Loader from './components/Loader';
import Controls from './components/Controls';
import CurrentStatus from './components/CurrentStatus';
import WeatherStatus from './components/WeatherStatus';
import InstructionsModal from './components/InstructionsModal';
import { SOIL_TYPES } from './constants/soilTypes';

const DEFAULT_SHEET_ID = '1DcLfPMBDavVdnaqRgT5XQFmWDcOCtnWrVmpSRD7EEa4';
const SHEET_NAME = 'appsheetview';
const DATE_COLUMN_NAME = 'ДатаЧас';
const COLORS = ['#3b82f6', '#10b981', '#ef4444', '#f97316', '#8b5cf6', '#ec4899'];
const REFRESH_INTERVAL = 5 * 60 * 1000; // 5 хвилин у мілісекундах

const KEYS = {
  SOILS: 'sensor_soil_mapping_v1',
  SENSORS: 'selected_sensors_v1',
  TIME: 'time_range_v1',
  LOCATION: 'location_v1'
};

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
  
  const [selectedSensors, setSelectedSensors] = useState<string[]>(() => {
    const saved = localStorage.getItem(KEYS.SENSORS);
    return saved ? JSON.parse(saved) : [];
  });

  const [timeRange, setTimeRange] = useState<TimeRange>(() => {
    return (localStorage.getItem(KEYS.TIME) as TimeRange) || '24h';
  });

  const [sensorSoils, setSensorSoils] = useState<Record<string, string>>(() => {
    const saved = localStorage.getItem(KEYS.SOILS);
    return saved ? JSON.parse(saved) : {};
  });

  const [location, setLocation] = useState<LocationState>(() => {
    const saved = localStorage.getItem(KEYS.LOCATION);
    return saved ? JSON.parse(saved) : DEFAULT_LOCATION;
  });

  const [zoomDomain, setZoomDomain] = useState<ZoomDomain>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [etData, setEtData] = useState<ETData | null>(null);
  const [isWeatherLoading, setIsWeatherLoading] = useState(false);
  const [isInstructionsOpen, setIsInstructionsOpen] = useState(false);

  useEffect(() => localStorage.setItem(KEYS.SOILS, JSON.stringify(sensorSoils)), [sensorSoils]);
  useEffect(() => localStorage.setItem(KEYS.SENSORS, JSON.stringify(selectedSensors)), [selectedSensors]);
  useEffect(() => localStorage.setItem(KEYS.TIME, timeRange), [timeRange]);
  useEffect(() => localStorage.setItem(KEYS.LOCATION, JSON.stringify(location)), [location]);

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
      
      setSelectedSensors(prev => {
        if (prev.length === 0) return potentialSensorColumns;
        const valid = prev.filter(s => potentialSensorColumns.includes(s));
        return valid.length > 0 ? valid : potentialSensorColumns;
      });
      
      setSensorSoils(prev => {
        const next = { ...prev };
        let changed = false;
        potentialSensorColumns.forEach(s => {
          if (!next[s]) {
            next[s] = SOIL_TYPES[0].id;
            changed = true;
          }
        });
        return changed ? next : prev;
      });
      
      setLastUpdated(new Date());
    } catch (e) {
      console.error('Fetch error:', e);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Первинне завантаження
  useEffect(() => { 
    fetchData(); 
  }, [fetchData]);

  useEffect(() => { 
    fetchWeatherData(location.lat, location.lon); 
  }, [location.lat, location.lon, fetchWeatherData]);

  // Автоматичне оновлення кожні 5 хвилин
  useEffect(() => {
    const timer = setInterval(() => {
      console.log('Auto-refreshing data...');
      fetchData();
      fetchWeatherData(location.lat, location.lon);
    }, REFRESH_INTERVAL);

    return () => clearInterval(timer);
  }, [fetchData, fetchWeatherData, location]);

  // Combined sensors analytics
  const sensorStatus = useMemo(() => {
    const stale: Set<string> = new Set();
    const offline: Set<string> = new Set();
    
    if (!data.length || !dateColumn) return { stale, offline };

    // Calculate "offline" status (no new rows in last 2 hours)
    const rawChartData = prepareMultiSensorChartData(data.slice(-1), dateColumn, sensorColumns);
    if (rawChartData.length > 0) {
      const latestTimestamp = rawChartData[0].timestamp;
      const now = new Date().getTime();
      if (now - latestTimestamp > 2 * 60 * 60 * 1000) {
        sensorColumns.forEach(s => offline.add(s));
      }
    }

    // Calculate "stale" status (last 50 raw values identical)
    const STALE_THRESHOLD = 50;
    if (data.length >= STALE_THRESHOLD) {
      sensorColumns.forEach(sensor => {
        const lastValues = data.slice(-STALE_THRESHOLD).map(row => String(row[sensor]));
        const firstVal = lastValues[0];
        const isStale = lastValues.every(val => val === firstVal);
        if (isStale) stale.add(sensor);
      });
    }
    
    return { stale, offline };
  }, [data, dateColumn, sensorColumns]);

  const processedData = useMemo(() => {
    if (!data.length || !dateColumn) return [];
    
    const rawChartData = prepareMultiSensorChartData(data, dateColumn, sensorColumns);
    
    // 1. Первинна конвертація Raw -> VWC
    const convertedData = rawChartData.map(point => {
        const convertedPoint = { ...point };
        sensorColumns.forEach(sensor => {
            const rawValue = Number(point[sensor]);
            if (!isNaN(rawValue)) {
                const soilId = sensorSoils[sensor] || SOIL_TYPES[0].id;
                const soil = SOIL_TYPES.find(s => s.id === soilId) || SOIL_TYPES[0];
                const theta_SAT = soil.thresholds.sat;

                let rawAir, rawSat;
                if (sensor.includes('№1') || sensor.includes('№2') || sensor.includes('№5')) {
                    rawAir = 3000; rawSat = 275;
                } else if (sensor.includes('№3') || sensor.includes('№4')) {
                    rawAir = 2300; rawSat = 860;
                } else {
                    rawAir = 3000; rawSat = 300;
                }

                let vwc = theta_SAT * ((rawAir - rawValue) / (rawAir - rawSat)) * 1.0;
                vwc = Math.min(theta_SAT + 5, Math.max(0, vwc));
                convertedPoint[sensor] = vwc;
                convertedPoint[`raw_${sensor}`] = rawValue;
            }
        });
        return convertedPoint;
    });

    // 2. Адаптивне згладжування (Moving Average)
    const smoothedData = convertedData.map((point, idx, arr) => {
        const smoothedPoint = { ...point };
        sensorColumns.forEach(sensor => {
            const val = Number(point[sensor]);
            if (isNaN(val)) return;

            if (idx === 0) {
                smoothedPoint[sensor] = parseFloat(val.toFixed(2));
                return;
            }

            const prevVal = Number(arr[idx - 1][sensor]);
            const diff = Math.abs(val - prevVal);

            // Якщо стрибок більше 1% - не згладжуємо (це полив або подія)
            if (diff > 1) {
                smoothedPoint[sensor] = parseFloat(val.toFixed(2));
            } else {
                // Плавна зміна - застосовуємо Moving Average (вікно до 3 точок)
                if (idx >= 2) {
                    const prevPrevVal = Number(arr[idx - 2][sensor]);
                    const diffPrev = Math.abs(prevVal - prevPrevVal);
                    
                    // Перевіряємо, чи був стрибок на попередньому кроці
                    if (diffPrev > 1) {
                        // Якщо перед цим був стрибок, беремо тільки 2 точки для середнього
                        smoothedPoint[sensor] = parseFloat(((val + prevVal) / 2).toFixed(2));
                    } else {
                        // Стабільна ситуація - 3 точки
                        smoothedPoint[sensor] = parseFloat(((val + prevVal + prevPrevVal) / 3).toFixed(2));
                    }
                } else {
                    // Тільки 2 точки доступні
                    smoothedPoint[sensor] = parseFloat(((val + prevVal) / 2).toFixed(2));
                }
            }
        });
        return smoothedPoint;
    });

    if (timeRange === 'all') return smoothedData;
    const now = new Date().getTime();
    const threshold = timeRange === '24h' ? now - 86400000 : now - 604800000;
    return smoothedData.filter(p => p.timestamp >= threshold);
  }, [data, dateColumn, sensorColumns, sensorSoils, timeRange]);

  const handleManualRefresh = () => {
    fetchData();
    fetchWeatherData(location.lat, location.lon);
  };

  const handleFocusSensor = (sensorName: string) => {
    if (selectedSensors.length === 1 && selectedSensors[0] === sensorName) {
        setSelectedSensors([...sensorColumns]);
    } else {
        setSelectedSensors([sensorName]);
    }
  };

  const handleSensorSoilChange = (sensor: string, soilId: string) => {
    setSensorSoils(prev => ({ ...prev, [sensor]: soilId }));
  };

  const groupedSensors = useMemo(() => {
    const groups: Record<string, string[]> = {};
    selectedSensors.forEach(sensor => {
      const soilId = sensorSoils[sensor] || SOIL_TYPES[0].id;
      if (!groups[soilId]) groups[soilId] = [];
      groups[soilId].push(sensor);
    });
    return groups;
  }, [selectedSensors, sensorSoils]);

  const numGroups = Object.keys(groupedSensors).length;
  const isSingleView = numGroups === 1;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 flex flex-col items-center transition-colors duration-500 overflow-x-hidden">
      <WeatherStatus etData={etData} locationLabel={location.label} />
      
      <header className="fixed top-0 left-0 right-0 z-30 w-full bg-gray-50/80 dark:bg-gray-950/80 backdrop-blur-xl border-b border-gray-200 dark:border-gray-800 px-2 py-0 flex justify-center">
        <div className="w-full max-w-7xl">
           <CurrentStatus 
              lastUpdated={lastUpdated} 
              latestDataPoint={processedData[processedData.length - 1] || null} 
              lastPoints={processedData.slice(-12)}
              displaySensors={sensorColumns}
              activeSensors={selectedSensors}
              colors={COLORS} 
              sensorSoils={sensorSoils}
              staleSensors={sensorStatus.stale}
              offlineSensors={sensorStatus.offline}
              onSensorFocus={handleFocusSensor}
              onResetView={() => setSelectedSensors([...sensorColumns])}
            />
        </div>
      </header>

      <main className={`w-full flex-grow p-2 pt-24 sm:pt-28 landscape:pt-24 pb-28 flex justify-center ${isSingleView ? 'max-w-full' : 'max-w-7xl'}`}>
        {isLoading && data.length === 0 ? <Loader /> : (
          <div className={`grid gap-3 w-full ${isSingleView ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'}`}>
            {(Object.entries(groupedSensors) as [string, string[]][]).map(([soilId, sensorsInGroup]) => {
               const soil = SOIL_TYPES.find(s => s.id === soilId) || SOIL_TYPES[0];
               const groupColors = sensorsInGroup.map(s => COLORS[sensorColumns.indexOf(s) % COLORS.length]);
               
               return (
                 <div 
                    key={soilId} 
                    className={`bg-white dark:bg-gray-900 p-2 sm:p-3 rounded-[2rem] shadow-sm border border-gray-200 dark:border-gray-800 relative overflow-hidden transition-all hover:shadow-md flex flex-col ${
                        isSingleView 
                        ? 'h-[calc(100vh-200px)] min-h-[400px]' 
                        : 'h-[400px] sm:h-[480px]'
                    }`}
                 >
                    <SoilMoistureChart 
                        data={processedData} 
                        selectedSensors={sensorsInGroup} 
                        zoomDomain={zoomDomain} 
                        setZoomDomain={setZoomDomain} 
                        colors={groupColors} 
                        soilThresholds={soil.thresholds}
                        soilName={soil.name}
                    />
                 </div>
               );
            })}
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
        sensorSoils={sensorSoils}
        onSensorSoilChange={handleSensorSoilChange}
        location={location}
        onLocationChange={setLocation}
        onOpenInstructions={() => setIsInstructionsOpen(true)}
      />

      <InstructionsModal isOpen={isInstructionsOpen} onClose={() => setIsInstructionsOpen(false)} />
    </div>
  );
};

export default App;
