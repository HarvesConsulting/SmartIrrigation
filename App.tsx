import React, { useState, useCallback, useEffect } from 'react';
import { getSheetData, getAvailableColumns, prepareMultiSensorChartData } from './services/googleSheetsService';
import type { SheetRow, MultiSensorChartDataPoint } from './types';
import SoilMoistureChart from './components/SoilMoistureChart';
import Loader from './components/Loader';
import { LeafIcon } from './components/icons/LeafIcon';
import { RefreshIcon } from './components/icons/RefreshIcon';
import { ChartIcon } from './components/icons/ChartIcon';
import { ChevronLeftIcon } from './components/icons/ChevronLeftIcon';

const DEFAULT_SHEET_ID = '1DcLfPMBDavVdnaqRgT5XQFmWDcOCtnWrVmpSRD7EEa4';
const SHEET_NAME = 'appsheetview';
const DATE_COLUMN_NAME = 'ДатаЧас';
const AUTO_REFRESH_INTERVAL = 5 * 60 * 1000; // 5 хвилин

type TimeRange = '24h' | '7d' | 'all';

// Допоміжна функція для парсингу дати у форматі "DD.MM.YYYY HH:mm:ss"
const parseCustomDate = (dateString: string): Date | null => {
  const parts = dateString.match(/(\d{2})\.(\d{2})\.(\d{4})\s(\d{2}):(\d{2}):(\d{2})/);
  if (!parts) return null;
  const [, day, month, year, hours, minutes, seconds] = parts;
  // В JavaScript місяці починаються з 0
  return new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10), parseInt(hours, 10), parseInt(minutes, 10), parseInt(seconds, 10));
};

const App: React.FC = () => {
  const [data, setData] = useState<SheetRow[]>([]);
  const [sensorColumns, setSensorColumns] = useState<string[]>([]);
  const [dateColumn, setDateColumn] = useState<string>('');
  const [selectedSensors, setSelectedSensors] = useState<string[]>([]);
  
  const [chartData, setChartData] = useState<MultiSensorChartDataPoint[]>([]); // Всі дані для обраних датчиків
  const [displayData, setDisplayData] = useState<MultiSensorChartDataPoint[]>([]); // Дані для відображення після фільтрації
  const [timeRange, setTimeRange] = useState<TimeRange>('all');
  
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isBackgroundLoading, setIsBackgroundLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const fetchData = useCallback(async (isBackground: boolean = false) => {
    isBackground ? setIsBackgroundLoading(true) : setIsLoading(true);
    if (!isBackground) {
      setError(null);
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
        setChartData([]);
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

      // Зберігаємо вибір датчиків при оновленні, або обираємо перший, якщо вибір відсутній
      let sensorsToSelect = selectedSensors.filter(s => sensorCols.includes(s));
      if (sensorsToSelect.length === 0) {
          sensorsToSelect = [sensorCols[0]];
      }

      const preparedData = prepareMultiSensorChartData(fetchedData, dateCol, sensorsToSelect);

      setData(fetchedData);
      setDateColumn(dateCol);
      setSensorColumns(sensorCols);
      setSelectedSensors(sensorsToSelect);
      setChartData(preparedData);
      
      if (preparedData.length === 0 && !isBackground) {
          setError(`Для обраних датчиків немає даних. Спробуйте обрати інші.`);
      } else {
          setError(null); // Очистити помилку при успішному завантаженні
      }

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
  }, [selectedSensors]);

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

  // Перерахунок даних при зміні вибору датчиків
  useEffect(() => {
    if (data.length > 0 && dateColumn) {
      setError(null);
      const preparedData = prepareMultiSensorChartData(data, dateColumn, selectedSensors);
      if (preparedData.length === 0) {
        setError(`Не знайдено валідних даних для обраних датчиків.`);
      }
      setChartData(preparedData);
    }
  }, [selectedSensors, data, dateColumn]);
  
  const handleTimeRangeChange = (range: TimeRange) => {
    if (error && (error.includes('за останню добу') || error.includes('за останній тиждень'))) {
        setError(null);
    }
    setTimeRange(range);
  };
  
  useEffect(() => {
    const now = new Date();
    const filteredData = chartData.filter(point => {
        const pointDate = parseCustomDate(point.date);
        if (!pointDate) return false;

        if (timeRange === '24h') {
            return pointDate.getTime() > now.getTime() - 24 * 60 * 60 * 1000;
        }
        if (timeRange === '7d') {
            return pointDate.getTime() > now.getTime() - 7 * 24 * 60 * 60 * 1000;
        }
        return true; // для 'all'
    });
    
    setDisplayData(filteredData);
    
    if (chartData.length > 0 && filteredData.length === 0 && timeRange !== 'all') {
        const periodText = timeRange === '24h' ? 'останню добу' : 'останній тиждень';
        setError(`За ${periodText} немає даних для обраних датчиків. Спробуйте обрати інший період.`);
    } else if (error && (error.includes('останню добу') || error.includes('останній тиждень')) && filteredData.length > 0) {
      setError(null);
    }
  }, [chartData, timeRange, error]);

  const renderMainContent = () => {
    if (isLoading) {
      return <Loader />;
    }
    if (error) {
      return (
        <div className="p-4 bg-yellow-100 dark:bg-yellow-900/50 border-l-4 border-yellow-500 text-yellow-800 dark:text-yellow-200 rounded-lg" role="alert">
          <p className="font-bold">Повідомлення</p>
          <p>{error}</p>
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
      return <SoilMoistureChart data={displayData} selectedSensors={selectedSensors} />;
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
        {/* Sidebar */}
        <aside className={`fixed top-0 left-0 h-full w-72 bg-white dark:bg-gray-800 rounded-r-2xl shadow-2xl p-6 transition-transform duration-300 ease-in-out z-20 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
            <div className="flex flex-col gap-8">
                <div className="flex items-center justify-between pb-4 border-b border-gray-200 dark:border-gray-700">
                    <h2 className="text-xl font-bold text-gray-800 dark:text-white">Керування</h2>
                    <button
                        onClick={() => fetchData(false)}
                        disabled={isRefreshing}
                        className="flex items-center gap-2 p-2 text-sm font-medium rounded-lg transition-all duration-200 focus:outline-none focus:ring-4 focus:ring-opacity-50 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600 focus:ring-gray-300 dark:focus:ring-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
                        aria-label="Оновити дані"
                    >
                        <RefreshIcon className={`h-5 w-5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    </button>
                </div>

                {!isLoading && data.length > 0 && sensorColumns.length > 0 ? (
                    <>
                        <div>
                            <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300 mb-3">Датчики</h3>
                            <div className="flex flex-col gap-2">
                                {sensorColumns.map(col => (
                                    <label
                                      key={col}
                                      htmlFor={`sensor-checkbox-${col}`}
                                      className={`w-full flex items-center gap-3 justify-start text-left px-4 py-2.5 text-sm font-medium rounded-lg transition-all duration-200 cursor-pointer focus-within:ring-4 focus-within:ring-opacity-50 ${
                                          selectedSensors.includes(col)
                                          ? 'bg-blue-600 text-white shadow-md focus-within:ring-blue-300 dark:focus-within:ring-blue-800'
                                          : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600 focus-within:ring-gray-300 dark:focus-within:ring-gray-600'
                                      }`}
                                  >
                                      <input
                                          id={`sensor-checkbox-${col}`}
                                          type="checkbox"
                                          checked={selectedSensors.includes(col)}
                                          onChange={() => handleSensorSelectionChange(col)}
                                          className="h-4 w-4 rounded text-blue-600 bg-gray-100 border-gray-300 focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600 cursor-pointer"
                                      />
                                      <ChartIcon className="h-5 w-5 flex-shrink-0"/>
                                      <span className="truncate" title={col}>{col}</span>
                                  </label>
                                ))}
                            </div>
                        </div>
                        
                        <div>
                            <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300 mb-3 text-center">Період</h3>
                            <div className="flex justify-center bg-gray-100 dark:bg-gray-900/50 p-1 rounded-lg w-full">
                                {(['24h', '7d', 'all'] as TimeRange[]).map(range => (
                                    <button
                                        key={range}
                                        onClick={() => handleTimeRangeChange(range)}
                                        className={`flex-1 px-3 py-1.5 text-sm font-semibold rounded-md transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-gray-100 dark:focus:ring-offset-gray-800 focus:ring-blue-500 ${
                                            timeRange === range
                                            ? 'bg-white dark:bg-gray-700 text-blue-600 dark:text-blue-400 shadow'
                                            : 'text-gray-600 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-gray-700/60'
                                        }`}
                                    >
                                        {range === '24h' ? 'Доба' : range === '7d' ? 'Тиждень' : 'Весь час'}
                                    </button>
                                ))}
                            </div>
                        </div>
                        
                        <div>
                          <h3 className="text-lg font-semibold text-gray-700 dark:text-gray-300 mb-3">Про програму</h3>
                          <div className="text-sm text-gray-600 dark:text-gray-400 space-y-2">
                            <p>
                              Цей додаток візуалізує дані вологості ґрунту з Google Таблиці, допомагаючи вам приймати обґрунтовані рішення щодо поливу.
                            </p>
                            <p>
                              Версія: 1.2.0
                            </p>
                          </div>
                        </div>

                    </>
                ) : (
                    <div className="text-center text-gray-500 dark:text-gray-400 py-8">
                        {isLoading ? "Завантаження налаштувань..." : "Немає даних для налаштування."}
                    </div>
                )}
            </div>
        </aside>

        {/* Floating Toggle Button */}
         <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className={`fixed top-16 bg-white dark:bg-gray-700 rounded-full p-1.5 border-2 border-gray-200 dark:border-gray-600 shadow-lg hover:bg-gray-100 dark:hover:bg-gray-600 transition-all duration-300 ease-in-out focus:outline-none focus:ring-2 focus:ring-blue-500 z-30 ${isSidebarOpen ? 'left-64' : 'left-4'}`}
            aria-label={isSidebarOpen ? 'Згорнути панель' : 'Розгорнути панель'}
        >
            <ChevronLeftIcon className={`h-5 w-5 transition-transform duration-300 ${isSidebarOpen ? '' : 'rotate-180'}`} />
        </button>

        {/* Main Content Area */}
        <div className={`transition-all duration-300 ease-in-out ${isSidebarOpen ? 'md:pl-72' : 'pl-0'}`}>
            <div className="min-h-screen flex flex-col items-center p-4 sm:p-6 lg:p-8">
                <div className="w-full max-w-6xl mx-auto">
                    <header className="text-center mb-8">
                        <div className="flex items-center justify-center gap-3">
                            <LeafIcon className="h-10 w-10 text-green-500" />
                            <h1 className="text-4xl font-extrabold text-gray-800 dark:text-white tracking-tight">Розумний Полив</h1>
                        </div>
                    </header>
                    
                    <main className="w-full bg-white dark:bg-gray-800 rounded-2xl shadow-2xl p-6 md:p-8 min-h-[32rem] flex flex-col justify-center items-center">
                       {renderMainContent()}
                    </main>
                </div>
            </div>
        </div>
    </div>
  );
};

export default App;
