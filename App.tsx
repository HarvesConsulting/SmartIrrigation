
import React, { useState, useCallback, useEffect } from 'react';
import { getSheetData, getAvailableColumns, cleanSensorData } from './services/googleSheetsService';
import type { SheetRow, ChartDataPoint } from './types';
import SoilMoistureChart from './components/SoilMoistureChart';
import Loader from './components/Loader';
import { LeafIcon } from './components/icons/LeafIcon';
import { RefreshIcon } from './components/icons/RefreshIcon';

const DEFAULT_SHEET_ID = '1DcLfPMBDavVdnaqRgT5XQFmWDcOCtnWrVmpSRD7EEa4';
const SHEET_NAME = 'appsheetview';
const DATE_COLUMN_NAME = 'ДатаЧас';

const App: React.FC = () => {
  const [data, setData] = useState<SheetRow[]>([]);
  const [sensorColumns, setSensorColumns] = useState<string[]>([]);
  const [dateColumn, setDateColumn] = useState<string>('');
  const [sensorColumn, setSensorColumn] = useState<string>(''); // Current sensor
  const [chartData, setChartData] = useState<ChartDataPoint[]>([]);
  
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    
    try {
      const fetchedData = await getSheetData(DEFAULT_SHEET_ID, SHEET_NAME);
      if (fetchedData.length === 0) {
        setError('Дані завантажено, але таблиця порожня. Перевірте джерело даних.');
        setData([]);
        setSensorColumns([]);
        setChartData([]);
        setIsLoading(false);
        return;
      }
      
      const availableColumns = getAvailableColumns(fetchedData);
      const dateCol = availableColumns.find(c => c === DATE_COLUMN_NAME);

      if (!dateCol) {
        setError(`Обов'язковий стовпець "${DATE_COLUMN_NAME}" не знайдено в таблиці. Вісь Х не може бути побудована.`);
        setIsLoading(false);
        return;
      }

      const sensorCols = availableColumns.filter(c => c !== dateCol && c.trim() !== '');
      if (sensorCols.length === 0) {
        setError('Не знайдено стовпців з даними датчиків для побудови осі Y.');
        setIsLoading(false);
        return;
      }

      // Preserve currently selected sensor on refresh if it still exists
      const sensorToSelect = sensorColumn && sensorCols.includes(sensorColumn) 
        ? sensorColumn 
        : sensorCols[0];

      const cleanedData = cleanSensorData(fetchedData, dateCol, sensorToSelect);

      setData(fetchedData);
      setDateColumn(dateCol);
      setSensorColumns(sensorCols);
      setSensorColumn(sensorToSelect);
      setChartData(cleanedData);

      if (cleanedData.length === 0) {
          setError(`Для датчика "${sensorToSelect}" немає даних. Спробуйте обрати інший.`);
      }

    } catch (e: unknown) {
      if (e instanceof Error) {
        setError(e.message);
      } else {
        setError('Сталася невідома помилка.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [sensorColumn]);

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Run only on initial mount.

  const handleSensorChange = useCallback((newSensorColumn: string) => {
    setError(null);
    setSensorColumn(newSensorColumn);
    const cleanedData = cleanSensorData(data, dateColumn, newSensorColumn);
    
    if (cleanedData.length === 0) {
      setError(`Не знайдено валідних даних для датчика "${newSensorColumn}".`);
    }
    
    setChartData(cleanedData);
  }, [data, dateColumn]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 text-gray-900 dark:text-gray-100 font-sans">
      <div className="w-full max-w-4xl mx-auto">
        <header className="text-center mb-8">
            <div className="flex items-center justify-center gap-3 mb-2">
                <LeafIcon className="h-10 w-10 text-green-500" />
                <h1 className="text-4xl font-extrabold text-gray-800 dark:text-white tracking-tight">Розумний Полив</h1>
            </div>
          <p className="text-lg text-gray-500 dark:text-gray-400">Інтерактивна візуалізація даних про вологість ґрунту.</p>
        </header>
        
        <main className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl p-6 md:p-10 transition-shadow duration-300 min-h-[30rem] flex flex-col justify-center">
            {isLoading && !error ? <Loader /> : (
              <>
                {error && (
                    <div className="mb-4 p-4 bg-yellow-100 dark:bg-yellow-900/50 border-l-4 border-yellow-500 text-yellow-800 dark:text-yellow-200 rounded-lg" role="alert">
                        <p className="font-bold">Повідомлення</p>
                        <p>{error}</p>
                    </div>
                )}
                
                {data.length > 0 && sensorColumns.length > 0 && (
                  <div className="space-y-6">
                    <div>
                        <div className="flex justify-between items-center mb-4">
                            <h2 className="text-xl font-bold text-gray-800 dark:text-white">Оберіть датчик для візуалізації</h2>
                            <button
                                onClick={fetchData}
                                disabled={isLoading}
                                className="flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 focus:outline-none focus:ring-4 focus:ring-opacity-50 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600 focus:ring-gray-300 dark:focus:ring-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
                                aria-label="Оновити дані"
                            >
                                <RefreshIcon className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
                                Оновити
                            </button>
                        </div>
                        <div className="flex flex-wrap justify-center gap-2">
                        {sensorColumns.map(col => (
                            <button
                            key={col}
                            onClick={() => handleSensorChange(col)}
                            aria-pressed={sensorColumn === col}
                            className={`px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200 focus:outline-none focus:ring-4 focus:ring-opacity-50 ${
                                sensorColumn === col
                                ? 'bg-blue-600 text-white shadow-lg transform scale-105 focus:ring-blue-300 dark:focus:ring-blue-800'
                                : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600 focus:ring-gray-300 dark:focus:ring-gray-600'
                            }`}
                            >
                            {col}
                            </button>
                        ))}
                        </div>
                    </div>
                    
                    {chartData.length > 0 ? (
                        <SoilMoistureChart data={chartData} sensorName={sensorColumn} />
                    ) : (
                         <div className="text-center py-10 text-gray-500 dark:text-gray-400">
                           <p>Немає даних для відображення для вибраного датчика. Спробуйте вибрати інший.</p>
                        </div>
                    )}
                  </div>
                )}
              </>
            )}
        </main>
      </div>
    </div>
  );
};

export default App;
