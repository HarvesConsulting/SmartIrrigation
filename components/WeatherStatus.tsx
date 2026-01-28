
import React from 'react';
import { ETData } from '../services/weatherService';

interface WeatherStatusProps {
  etData: ETData | null;
  locationLabel: string;
}

const WeatherStatus: React.FC<WeatherStatusProps> = ({ etData, locationLabel }) => {
  if (!etData) {
    return (
      <div className="bg-white dark:bg-gray-800 p-4 rounded-2xl shadow-lg border-l-4 border-gray-300 dark:border-gray-600 animate-pulse flex items-center gap-4 h-full min-h-[120px]">
        <div className="w-10 h-10 bg-gray-200 dark:bg-gray-700 rounded-full"></div>
        <div className="flex-1 space-y-2">
          <div className="h-2 bg-gray-200 dark:bg-gray-700 rounded w-1/3"></div>
          <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/2"></div>
        </div>
      </div>
    );
  }

  const getEtLevel = (val: number) => {
    if (val < 2) return { label: 'Низька', color: 'text-blue-500', bg: 'bg-blue-500' };
    if (val < 4) return { label: 'Помірна', color: 'text-green-500', bg: 'bg-green-500' };
    if (val < 6) return { label: 'Висока', color: 'text-orange-500', bg: 'bg-orange-500' };
    return { label: 'Екстремальна', color: 'text-red-500', bg: 'bg-red-500' };
  };

  const currentLevel = getEtLevel(etData.current);

  const formatDay = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('uk-UA', { weekday: 'short' });
  };

  return (
    <div className="bg-white dark:bg-gray-800 p-4 rounded-2xl shadow-lg border-l-4 border-blue-500 flex flex-col gap-4 h-full transition-all duration-300 hover:shadow-xl">
      {/* Основна секція */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 dark:bg-blue-900/30 rounded-xl flex-shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-blue-600 dark:text-blue-400">
              <path d="M12 2v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="M20 12h2" /><path d="m19.07 4.93-1.41 1.41" /><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128" /><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" />
            </svg>
          </div>
          <div>
            <p className="text-[10px] text-gray-500 dark:text-gray-400 font-bold uppercase tracking-widest">Евапотранспірація (ET0)</p>
            <div className="flex items-baseline gap-1.5">
              <span className="text-3xl font-black text-gray-900 dark:text-gray-100 leading-none tracking-tight">{etData.current.toFixed(2)}</span>
              <span className="text-xs text-gray-500 dark:text-gray-400 font-bold">{etData.unit}/д</span>
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700/50 ${currentLevel.color} ml-1`}>
                {currentLevel.label}
              </span>
            </div>
          </div>
        </div>

        <div className="text-left sm:text-right flex-shrink-0">
          <p className="text-[9px] text-gray-400 dark:text-gray-500 uppercase font-bold tracking-tighter flex items-center sm:justify-end gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
            {locationLabel}
          </p>
          <p className="text-xs text-gray-600 dark:text-gray-300 mt-0.5 font-medium">
            Завтра: <span className="font-bold text-gray-900 dark:text-gray-100">{etData.tomorrow.toFixed(2)} {etData.unit}</span>
          </p>
        </div>
      </div>

      {/* Прогноз на тиждень */}
      <div className="pt-3 border-t border-gray-100 dark:border-gray-700">
        <p className="text-[9px] text-gray-400 dark:text-gray-500 font-bold uppercase mb-3 tracking-widest">Прогноз на 7 днів</p>
        <div className="flex justify-between items-end gap-1 overflow-x-auto pb-1 no-scrollbar">
          {etData.weekly.map((day, idx) => {
            const level = getEtLevel(day.value);
            const height = Math.min(day.value * 8, 48); // Масштабуємо висоту для графіку
            return (
              <div key={day.date} className="flex flex-col items-center group cursor-help" title={`${day.value.toFixed(2)} ${etData.unit}`}>
                <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase mb-1.5 group-hover:text-blue-500 transition-colors">
                  {idx === 0 ? 'Сьогодні' : formatDay(day.date)}
                </span>
                <div 
                   className={`w-6 sm:w-8 rounded-t-md ${level.bg} opacity-70 group-hover:opacity-100 transition-all duration-300 flex items-center justify-center`}
                   style={{ height: `${height}px`, minHeight: '4px' }}
                >
                </div>
                <span className="text-[9px] font-bold text-gray-600 dark:text-gray-300 mt-1">
                  {day.value.toFixed(1)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default WeatherStatus;
