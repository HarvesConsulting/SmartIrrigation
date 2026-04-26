
import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { getSheetData, getAvailableColumns, prepareMultiSensorChartData } from './services/googleSheetsService';
import { fetchET0Data, ETData } from './services/weatherService';
import type { SheetRow, MultiSensorChartDataPoint } from './types';
import SoilMoistureChart from './components/SoilMoistureChart';
import TemperatureChart from './components/TemperatureChart';
import Loader from './components/Loader';
import Controls from './components/Controls';
import CurrentStatus from './components/CurrentStatus';
import WeatherStatus from './components/WeatherStatus';
import InstructionsModal from './components/InstructionsModal';
import { SOIL_TYPES } from './constants/soilTypes';

const DEFAULT_SHEET_ID = '1DcLfPMBDavVdnaqRgT5XQFmWDcOCtnWrVmpSRD7EEa4';
const SHEET_NAME = 'data';
const DATE_COLUMN_NAME = 'ДатаЧас'; // Column A in screenshot
const COLORS = ['#3b82f6', '#10b981', '#ef4444', '#f97316', '#8b5cf6', '#ec4899'];
const REFRESH_INTERVAL = 5 * 60 * 1000; // 5 хвилин у мілісекундах

const KEYS = {
  SOILS: 'sensor_soil_mapping_v1',
  SENSORS: 'selected_sensors_v1',
  TIME: 'time_range_v1',
  LOCATION: 'location_v1',
  THEME: 'theme_v1',
  LABELS: 'sensor_labels_v1'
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
    const initial = saved ? JSON.parse(saved) : {};
    // Ensure peat_mix is the default if not present
    const defaultSoil = SOIL_TYPES[0]?.id || 'peat_mix';
    ['Датчик вологості №1', 'Датчик вологості №2', 'Датчик вологості №3', 'Датчик вологості №4', 'Датчик вологості №5'].forEach(s => {
      if (!initial[s]) initial[s] = defaultSoil;
    });
    return initial;
  });

  const [sensorLabels, setSensorLabels] = useState<Record<string, string>>(() => {
    const saved = localStorage.getItem(KEYS.LABELS);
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
  const [isWeatherExpanded, setIsWeatherExpanded] = useState(false);
  const [isChartView, setIsChartView] = useState(false);
  const [chartViewMode, setChartViewMode] = useState<'moisture' | 'temperature'>('moisture');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem(KEYS.THEME);
    if (saved !== null) return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem(KEYS.THEME, 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem(KEYS.THEME, 'light');
    }
  }, [isDarkMode]);

  useEffect(() => localStorage.setItem(KEYS.SOILS, JSON.stringify(sensorSoils)), [sensorSoils]);
  useEffect(() => localStorage.setItem(KEYS.LABELS, JSON.stringify(sensorLabels)), [sensorLabels]);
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
      // Fetch more rows to ensure "All time" has enough history
      const rowLimit = 60000;
      const rawData = await getSheetData(DEFAULT_SHEET_ID, SHEET_NAME, 'A:Z', `ORDER BY A DESC LIMIT ${rowLimit}`);
      
      if (rawData.length === 0) {
        setIsLoading(false);
        return;
      }

      // Detect column names (either labels or IDs A, B, C, D, E)
      const firstRow = rawData[0];
      const cols = Object.keys(firstRow);
      const dateCol = cols.find(c => c.toLowerCase().includes('дата') || c === 'A') || cols[0];
      const idCol = cols.find(c => c.toLowerCase().includes('id') || c.toLowerCase().includes('датчик') || c === 'B') || cols[1];
      const valCol = cols.find(c => c.toLowerCase().includes('волог') || c.toLowerCase().includes('raw') || c === 'C') || cols[2];
      const tempCol = cols.find(c => c.toLowerCase().includes('темпер') || c === 'D') || cols[3];
      const battCol = cols.find(c => c.toLowerCase().includes('батарея') || c.toLowerCase().includes('batt') || c === 'E') || cols[4];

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

      // Pivot long data to wide format
      // We sort by date ascending for the pivot logic
      const sortedRaw = [...rawData].sort((a, b) => {
        const da = parseDate(String(a[dateCol]));
        const db = parseDate(String(b[dateCol]));
        return da - db;
      });

      const wideData: SheetRow[] = [];
      let currentPoint: SheetRow = {};
      let lastTimestamp = '';

      sortedRaw.forEach(row => {
        const ts = String(row[dateCol]);
        const sensorId = String(row[idCol]);
        const moisture = row[valCol];
        const temperature = row[tempCol];
        const battery = row[battCol];

        // If timestamp changed significantly (e.g. more than 10 seconds), start a new point
        // Or if we already have this sensor in the current point
        const sensorName = `Датчик вологості №${sensorId}`;
        
        if (ts !== lastTimestamp || currentPoint[sensorName] !== undefined) {
          if (Object.keys(currentPoint).length > 0) {
            wideData.push({ ...currentPoint });
          }
          // Carry forward previous values to avoid gaps in chart
          currentPoint = wideData.length > 0 ? { ...wideData[wideData.length - 1] } : {};
          currentPoint[dateCol] = ts;
          lastTimestamp = ts;
        }

        currentPoint[sensorName] = moisture;
        currentPoint[`ts_${sensorName}`] = ts;
        if (temperature !== undefined && temperature !== null && temperature !== '') {
          currentPoint[`temp_${sensorName}`] = temperature;
        }
        if (battery !== undefined && battery !== null && battery !== '') {
          currentPoint[`batt_${sensorName}`] = battery;
        }
      });
      if (Object.keys(currentPoint).length > 0) {
        wideData.push(currentPoint);
      }

      // Keep ascending for the rest of the app logic (latest is last)
      const fetchedData = wideData;
      const columns = ['Датчик вологості №1', 'Датчик вологості №2', 'Датчик вологості №3', 'Датчик вологості №4', 'Датчик вологості №5'];
      
      setData(fetchedData);
      setDateColumn(dateCol);
      setSensorColumns(columns);
      
      setSelectedSensors(prev => {
        if (prev.length === 0) return columns;
        return prev.filter(s => columns.includes(s));
      });
      
      setSensorSoils(prev => {
        const next = { ...prev };
        let changed = false;
        const defaultSoil = SOIL_TYPES[0]?.id || 'peat_mix';
        columns.forEach(s => {
          if (!next[s]) {
            next[s] = defaultSoil;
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
    const error: Set<string> = new Set();
    const offline: Set<string> = new Set();
    
    if (!data.length || !dateColumn) return { error, offline };

    // 2. Individual sensor checks
    sensorColumns.forEach(sensor => {
      const lastRow = data[data.length - 1];
      if (!lastRow) return;

      const lastTsStr = lastRow[`ts_${sensor}`];
      const lastTs = lastTsStr ? new Date(String(lastTsStr).replace(/(\d{2})\.(\d{2})\.(\d{4})/, '$3-$2-$1')).getTime() : 0;
      const now = new Date().getTime();

      // 30 хвилин поріг офлайну
      if (!lastTs || (now - lastTs > 30 * 60 * 1000)) {
        offline.add(sensor);
        return;
      }

      const lastValRaw = lastRow[sensor];
      const lastValStr = String(lastValRaw);
      // If last value is 0 or 4095, mark as error
      if (lastValStr === '0' || lastValStr === '4095') {
        error.add(sensor);
        return;
      }

      // Check for stale data (identical values)
      const STALE_THRESHOLD = 80;
      if (data.length >= STALE_THRESHOLD) {
        const lastValues = data.slice(-STALE_THRESHOLD).map(row => {
          const val = row[sensor];
          return val === undefined || val === null || val === '' ? 'MISSING' : String(val);
        });
        
        const firstVal = lastValues[0];
        const isStale = lastValues.every(val => val === firstVal && val !== 'MISSING');
        if (isStale) error.add(sensor);
      }
    });

    // System-wide offline check takes precedence for UI
    if (offline.size === sensorColumns.length && sensorColumns.length > 0) {
      const rawChartData = prepareMultiSensorChartData(data.slice(-1), dateColumn, sensorColumns);
      if (rawChartData.length > 0) {
        const latestTimestamp = rawChartData[0].timestamp;
        const now = new Date().getTime();
        if (now - latestTimestamp > 30 * 60 * 1000) {
          error.clear();
          sensorColumns.forEach(s => offline.add(s));
        }
      }
    }
    
    return { error, offline };
  }, [data, dateColumn, sensorColumns]);

  const processedData = useMemo(() => {
    if (!data.length || !dateColumn) return [];
    
    const rawChartData = prepareMultiSensorChartData(data, dateColumn, sensorColumns);
    
    // 1. Первинна конвертація Raw -> VWC
    const convertedData = rawChartData.map(point => {
        const convertedPoint: MultiSensorChartDataPoint = { ...point };
        sensorColumns.forEach(sensor => {
            const rawValue = Number(point[sensor]);
            if (!isNaN(rawValue)) {
                const soilId = sensorSoils[sensor] || SOIL_TYPES[0].id;
                const soil = SOIL_TYPES.find(s => s.id === soilId) || SOIL_TYPES[0];
                const theta_SAT = soil.thresholds.sat;

                let rawAir, rawSat;
                if (sensor.includes('№1')) {
                    rawAir = 3500; rawSat = 2230;
                } else if (sensor.includes('№2')) {
                    rawAir = 3500; rawSat = 2320;
                } else if (sensor.includes('№5')) {
                    rawAir = 3000; rawSat = 275;
                } else if (sensor.includes('№3')) {
                    rawAir = 2500; rawSat = 900;
                } else if (sensor.includes('№4')) {
                    rawAir = 2350; rawSat = 1330;
                } else {
                    rawAir = 3000; rawSat = 300;
                }

                let vwc = theta_SAT * ((rawAir - rawValue) / (rawAir - rawSat)) * 1.0;
                vwc = Math.min(theta_SAT + 5, Math.max(0, vwc));
                convertedPoint[sensor] = vwc;
                convertedPoint[`raw_${sensor}`] = rawValue;

                // Extract temperature if available
                const sensorNum = sensor.match(/\d+/)?.[0];
                const tempCol = Object.keys(point).find(c => {
                    const isTemp = c.toLowerCase().includes('темпер');
                    if (!isTemp) return false;
                    if (sensorNum) return c.includes(sensorNum);
                    return true;
                });

                if (tempCol) {
                    const tempVal = Number(String(point[tempCol]).replace(',', '.'));
                    convertedPoint[`temp_${sensor}`] = isNaN(tempVal) ? null : tempVal;
                }
            }
        });
        return convertedPoint;
    });

    // 2. Адаптивне згладжування (Moving Average)
    const smoothedData = convertedData.map((point, idx, arr) => {
        const smoothedPoint: MultiSensorChartDataPoint = { ...point };
        sensorColumns.forEach(sensor => {
            const val = point[sensor];
            if (val === null || val === undefined || typeof val !== 'number') return;

            if (idx === 0) {
                smoothedPoint[sensor] = parseFloat(val.toFixed(2));
                return;
            }

            const isSensor3 = sensor.includes('№3');
            const threshold = isSensor3 ? 1.0 : 0.5;
            const maxWindow = isSensor3 ? 5 : 3;

            const prevVal = arr[idx - 1][sensor];
            if (prevVal === null || prevVal === undefined || typeof prevVal !== 'number') {
                smoothedPoint[sensor] = parseFloat(val.toFixed(2));
                return;
            }

            const diff = Math.abs(val - prevVal);

            if (diff > threshold) {
                smoothedPoint[sensor] = parseFloat(val.toFixed(2));
            } else {
                const windowPoints = [val];
                for (let i = 1; i < maxWindow; i++) {
                    const currentIdx = idx - i;
                    if (currentIdx < 0) break;
                    
                    const currentVal = arr[currentIdx][sensor];
                    const nextVal = arr[currentIdx + 1][sensor];
                    
                    if (typeof currentVal !== 'number' || typeof nextVal !== 'number') break;
                    if (Math.abs(currentVal - nextVal) > threshold) break;
                    
                    windowPoints.push(currentVal);
                }
                
                const average = windowPoints.reduce((a, b) => a + b, 0) / windowPoints.length;
                smoothedPoint[sensor] = parseFloat(average.toFixed(2));
            }
        });
        return smoothedPoint;
    });

    if (timeRange === 'all') {
        // Downsample if too many points for performance
        if (smoothedData.length > 2000) {
            const factor = Math.ceil(smoothedData.length / 2000);
            return smoothedData.filter((_, i) => i % factor === 0);
        }
        return smoothedData;
    }
    const now = new Date().getTime();
    const threshold = timeRange === '24h' ? now - 86400000 : now - 604800000;
    return smoothedData.filter(p => p.timestamp >= threshold);
  }, [data, dateColumn, sensorColumns, sensorSoils, timeRange]);

  const onTimeRangeChange = (range: TimeRange) => {
    setTimeRange(range);
    setZoomDomain(null); // Reset zoom when changing time range to avoid out-of-bounds issues
  };

  const handleManualRefresh = () => {
    fetchData();
    fetchWeatherData(location.lat, location.lon);
  };

  const handleFocusSensor = (sensorName: string) => {
    setSelectedSensors([sensorName]);
    setIsChartView(true);
  };

  const handleBackToCards = () => {
    setIsChartView(false);
    setSelectedSensors([...sensorColumns]);
  };

  const handleSensorSoilChange = (sensor: string, soilId: string) => {
    setSensorSoils(prev => ({ ...prev, [sensor]: soilId }));
  };

  const handleSensorLabelChange = (sensor: string, label: string) => {
    setSensorLabels(prev => ({ ...prev, [sensor]: label }));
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
    <div className="min-h-screen min-h-[100dvh] bg-gray-200 dark:bg-black flex flex-col items-center transition-colors duration-500 overflow-x-hidden">
      {!isChartView ? (
        <>
          <header className="fixed top-0 left-0 right-0 z-40 w-full bg-gray-200/90 dark:bg-black/90 backdrop-blur-md border-b border-gray-300/50 dark:border-gray-800/50 px-4 py-4 flex justify-center [@media(orientation:landscape)_and_(max-height:500px)]:hidden">
            <div className="w-full max-w-7xl flex items-center gap-4">
              <div className="w-12 h-12 bg-blue-600 rounded-2xl flex items-center justify-center shadow-lg shadow-blue-500/20">
                <svg viewBox="0 0 24 24" className="w-7 h-7 text-white" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>
                </svg>
              </div>
              <div>
                <h1 className="text-3xl sm:text-4xl font-black tracking-tighter leading-none flex items-center gap-2">
                  <span className="text-blue-600">Розумний полив</span>
                  <span className="text-emerald-500">2.0</span>
                </h1>
              </div>
            </div>
          </header>

          <div className="w-full max-w-7xl px-4 pt-32 pb-24 sm:pt-36 sm:pb-32 [@media(orientation:landscape)_and_(max-height:500px)]:pb-8 [@media(orientation:landscape)_and_(max-height:500px)]:pt-4 flex flex-col items-center">
            {isLoading && data.length === 0 ? (
            <div className="mt-20">
              <Loader />
            </div>
          ) : (
            <div className="w-full">
              <CurrentStatus 
                lastUpdated={lastUpdated} 
                latestDataPoint={processedData[processedData.length - 1] || null} 
                lastPoints={processedData.slice(-12)}
                displaySensors={sensorColumns}
                activeSensors={selectedSensors}
                colors={COLORS} 
                sensorSoils={sensorSoils}
                sensorLabels={sensorLabels}
                errorSensors={sensorStatus.error}
                offlineSensors={sensorStatus.offline}
                onSensorFocus={handleFocusSensor}
                onResetView={() => setSelectedSensors([...sensorColumns])}
                isGrid={true}
              />
            </div>
          )}
          </div>
        </>
      ) : (
        <>
          <header className="fixed top-0 left-0 right-0 z-30 w-full bg-gray-200/80 dark:bg-black/80 backdrop-blur-xl border-b border-gray-300 dark:border-gray-800 px-4 py-3 flex justify-center [@media(orientation:landscape)_and_(max-height:500px)]:hidden">
            <div className="w-full max-w-7xl flex items-center justify-between">
              <button 
                onClick={handleBackToCards}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 font-black uppercase text-xs hover:bg-gray-50 dark:hover:bg-gray-700 transition-all shadow-sm active:scale-95"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                Назад до датчиків
              </button>
              
              <div className="flex items-center gap-3">
                <div className="hidden sm:flex flex-col items-end">
                  <span className="text-[10px] font-black text-gray-400 uppercase leading-none">Зараз перегляд</span>
                  <span className="text-sm font-black text-gray-500 dark:text-gray-400 uppercase tracking-tighter">
                    {selectedSensors.length === 1 ? selectedSensors[0].replace('Датчик вологості ', '') : 'Всі датчики'}
                  </span>
                </div>
                <button 
                  onClick={() => setIsInstructionsOpen(true)}
                  className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-100 dark:border-blue-800/50 hover:bg-blue-600 hover:text-white transition-all shadow-sm"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>
                </button>
              </div>
            </div>
          </header>

          <main className={`w-full flex-grow p-2 pt-20 sm:pt-24 pb-28 [@media(orientation:landscape)_and_(max-height:500px)]:pb-4 [@media(orientation:landscape)_and_(max-height:500px)]:pt-4 flex justify-center ${isSingleView ? 'max-w-full' : 'max-w-7xl'}`}>
            {isLoading && data.length === 0 ? <Loader /> : (
              <div className={`grid gap-3 w-full ${isSingleView ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'}`}>
                {(Object.entries(groupedSensors) as [string, string[]][]).map(([soilId, sensorsInGroup]) => {
                   const soil = SOIL_TYPES.find(s => s.id === soilId) || SOIL_TYPES[0];
                   const groupColors = sensorsInGroup.map(s => COLORS[sensorColumns.indexOf(s) % COLORS.length]);
                   
                   return (
                     <div 
                        key={soilId} 
                        className={`bg-white dark:bg-gray-900 p-2 sm:p-3 rounded-[2rem] shadow-2xl border border-gray-300 dark:border-gray-800 relative overflow-hidden transition-all hover:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.3)] flex flex-col ${
                            isSingleView 
                            ? 'h-[calc(100vh-180px)] [@media(orientation:landscape)_and_(max-height:500px)]:h-[calc(100vh-80px)] min-h-[400px] [@media(orientation:landscape)_and_(max-height:500px)]:min-h-[300px]' 
                            : 'h-[400px] sm:h-[480px] [@media(orientation:landscape)_and_(max-height:500px)]:h-[350px]'
                        }`}
                     >
                        <div className="absolute top-3 right-3 z-20 flex gap-1">
                           <button 
                               onClick={() => setChartViewMode('moisture')}
                               className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-tighter transition-all ${chartViewMode === 'moisture' ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30' : 'bg-gray-100 dark:bg-gray-800 text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}`}
                           >
                               Вологість
                           </button>
                           <button 
                               onClick={() => setChartViewMode('temperature')}
                               className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-tighter transition-all ${chartViewMode === 'temperature' ? 'bg-orange-600 text-white shadow-lg shadow-orange-500/30' : 'bg-gray-100 dark:bg-gray-800 text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'}`}
                           >
                               Температура
                           </button>
                        </div>

                        {chartViewMode === 'moisture' ? (
                           <SoilMoistureChart 
                               data={processedData} 
                               selectedSensors={sensorsInGroup} 
                               zoomDomain={zoomDomain} 
                               setZoomDomain={setZoomDomain} 
                               colors={groupColors} 
                               soilThresholds={soil.thresholds}
                               soilName={soil.name}
                               sensorLabels={sensorLabels}
                           />
                        ) : (
                           <TemperatureChart 
                               data={processedData} 
                               selectedSensors={sensorsInGroup} 
                               zoomDomain={zoomDomain} 
                               setZoomDomain={setZoomDomain} 
                               colors={groupColors} 
                               sensorLabels={sensorLabels}
                           />
                        )}
                     </div>
                   );
                })}
              </div>
            )}
          </main>
        </>
      )}

      <Controls
        sensorColumns={sensorColumns}
        selectedSensors={selectedSensors}
        onSensorChange={(s) => setSelectedSensors(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s])}
        onSelectAllSensors={() => setSelectedSensors([...sensorColumns])}
        onClearSensors={() => setSelectedSensors([])}
        timeRange={timeRange}
        onTimeRangeChange={onTimeRangeChange}
        isRefreshing={isLoading}
        onRefresh={handleManualRefresh}
        zoomDomain={zoomDomain}
        onZoomReset={() => setZoomDomain(null)}
        isLoading={isLoading}
        sensorSoils={sensorSoils}
        onSensorSoilChange={handleSensorSoilChange}
        sensorLabels={sensorLabels}
        onSensorLabelChange={handleSensorLabelChange}
        location={location}
        onLocationChange={setLocation}
        onOpenInstructions={() => setIsInstructionsOpen(true)}
        lastUpdated={lastUpdated}
        isDarkMode={isDarkMode}
        onToggleDarkMode={() => setIsDarkMode(!isDarkMode)}
        etData={etData}
        isWeatherExpanded={isWeatherExpanded}
        onToggleWeather={setIsWeatherExpanded}
        latestData={processedData[processedData.length - 1]}
      />

      <InstructionsModal isOpen={isInstructionsOpen} onClose={() => setIsInstructionsOpen(false)} />
    </div>
  );
};

export default App;
