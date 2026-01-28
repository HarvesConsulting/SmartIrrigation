
import React from 'react';
import { ETData } from '../services/weatherService';

interface WeatherStatusProps {
  etData: ETData | null;
  locationLabel: string;
}

const WeatherStatus: React.FC<WeatherStatusProps> = ({ etData, locationLabel }) => {
  if (!etData) {
    return (
      <div className="bg-white dark:bg-gray-800 p-4 rounded-2xl shadow-lg border-l-4 border-gray-200 dark:border-gray-700 animate-pulse flex items-center gap-4 h-[84px] w-full">
        <div className="w-10 h-10 bg-gray-200 dark:bg-gray-700 rounded-full"></div>
        <div className="flex-1 h-5 bg-gray-200 dark:bg-gray-700 rounded w-1/4"></div>
        <div className="flex-1 h-5 bg-gray-200 dark:bg-gray-700 rounded w-1/2"></div>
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
    <div className="bg-white dark:bg-gray-800 p-4 rounded-2xl shadow-lg border-l-4 border-blue-500 flex flex-col md:flex-row items-stretch md:items-center gap-6 w-full transition-all duration-300 hover:shadow-xl">
      
      {/* Ліва частина: Поточне значення */}
      <div className="flex items-center gap-4 pr-6 md:border-r border-gray-100 dark:border-gray-700">
        <div className="p-2.5 bg-blue-50 dark:bg-blue-900/30 rounded-xl flex-shrink-0">
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-blue-600 dark:text-blue-400">
            <path d="M12 2v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="M20 12h2" /><path d="m19.07 4.93-1.41 1.41" /><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128" /><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" />
          </svg>
        </div>
        <div className="flex flex-col">
          <p className="text-[10px] text-gray-500 dark:text-gray-400 font-black uppercase tracking-widest leading-none mb-1.5">Поточна ET0</p>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-gray-900 dark:text-gray-100 leading-none tracking-tight">{etData.current.toFixed(2)}</span>
            <span className="text-xs text-gray-500 font-bold">мм/д</span>
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-md bg-gray-50 dark:bg-gray-700/50 ${currentLevel.color} ml-1`}>
              {currentLevel.label}
            </span>
          </div>
        </div>
      </div>

      {/* Середня частина: Графік прогнозу */}
      <div className="flex-grow py-1">
        <div className="flex justify-between items-end gap-2 h-14 w-full px-2">
          {etData.weekly.map((day, idx) => {
            const level = getEtLevel(day.value);
            const height = Math.min(day.value * 6, 36); 
            return (
              <div key={day.date} className="flex flex-col items-center flex-1 group cursor-help" title={`${day.value.toFixed(2)} мм`}>
                <div 
                   className={`w-full max-w-[32px] rounded-t-sm ${level.bg} opacity-50 group-hover:opacity-100 transition-all duration-200`}
                   style={{ height: `${height}px`, minHeight: '2px' }}
                ></div>
                <div className="flex flex-col items-center mt-2">
                  <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase leading-tight">
                    {idx === 0 ? 'Сьог.' : formatDay(day.date)}
                  </span>
                  <span className="text-[11px] font-black text-gray-800 dark:text-gray-100 leading-tight">
                    {day.value.toFixed(1)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Права частина: Локація */}
      <div className="flex md:flex-col justify-between items-center md:items-end pl-8 md:border-l border-gray-100 dark:border-gray-700 min-w-[140px]">
        <div className="flex items-center gap-1.5 mb-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse"></span>
          <p className="text-[10px] text-gray-500 dark:text-gray-400 font-black uppercase tracking-widest leading-none">{locationLabel}</p>
        </div>
        <p className="text-sm text-gray-700 dark:text-gray-300 font-bold whitespace-nowrap">
          Завтра: <span className="text-gray-900 dark:text-gray-100">{etData.tomorrow.toFixed(2)} мм</span>
        </p>
      </div>
    </div>
  );
};

export default WeatherStatus;
