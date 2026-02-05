
import React, { useState, useRef, useEffect } from 'react';
import { ETData } from '../services/weatherService';

interface WeatherStatusProps {
  etData: ETData | null;
  locationLabel: string;
}

const WeatherStatus: React.FC<WeatherStatusProps> = ({ etData, locationLabel }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsExpanded(false);
      }
    };
    if (isExpanded) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isExpanded]);

  if (!etData) return null;

  const getEtLevel = (val: number) => {
    if (val < 2) return { label: 'Низька', color: 'text-blue-500', bg: 'bg-blue-500' };
    if (val < 4) return { label: 'Помірна', color: 'text-green-500', bg: 'bg-green-500' };
    if (val < 6) return { label: 'Висока', color: 'text-orange-500', bg: 'bg-orange-500' };
    return { label: 'Екстремальна', color: 'text-red-500', bg: 'bg-red-500' };
  };

  const formatDay = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString('uk-UA', { weekday: 'short' });
    } catch (e) {
      return '';
    }
  };

  return (
    <div 
      ref={containerRef}
      className="fixed top-4 right-4 z-[100] flex flex-col items-end"
    >
      {/* Кнопка-хмаринка (Collapsed) */}
      <button 
        onClick={(e) => {
          e.stopPropagation();
          setIsExpanded(true);
        }}
        className={`flex items-center gap-2 px-3 py-2 rounded-2xl border border-white/50 dark:border-gray-700/50 bg-white/70 dark:bg-gray-800/70 backdrop-blur-md shadow-lg transition-all duration-500 hover:shadow-xl active:scale-95 pointer-events-auto ${isExpanded ? 'opacity-0 scale-50 translate-y-[-20px] pointer-events-none' : 'opacity-100 scale-100'}`}
      >
        <div className="relative">
          <div className="absolute inset-0 bg-blue-400/20 rounded-full animate-ping"></div>
          <div className="relative p-1.5 bg-blue-500/10 rounded-lg">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-blue-600 dark:text-blue-400">
              <path d="M12 2v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="M20 12h2" /><path d="m19.07 4.93-1.41 1.41" /><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128" /><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" />
            </svg>
          </div>
        </div>
        <div className="flex flex-col items-start leading-none pr-1">
          <span className="text-[8px] font-black uppercase text-gray-500 tracking-tighter">ET0 Поточна</span>
          <span className="text-sm font-black text-gray-900 dark:text-white">{etData.current.toFixed(2)} <span className="text-[10px] text-gray-400 font-bold">мм</span></span>
        </div>
      </button>

      {/* Розгорнутий прогноз (Expanded) */}
      <div 
        className={`absolute top-0 right-0 w-[300px] sm:w-[340px] bg-white/95 dark:bg-gray-900/95 backdrop-blur-2xl p-5 rounded-[2rem] shadow-[0_20px_50px_rgba(0,0,0,0.2)] border border-white/20 dark:border-gray-800 transition-all duration-500 origin-top-right pointer-events-auto ${isExpanded ? 'scale-100 opacity-100 translate-y-0' : 'scale-0 opacity-0 translate-y-[-40px] pointer-events-none'}`}
      >
        <div className="flex items-start justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-500/10 rounded-2xl">
              <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-blue-600 dark:text-blue-400">
                <path d="M12 2v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="M20 12h2" /><path d="m19.07 4.93-1.41 1.41" /><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128" /><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" />
              </svg>
            </div>
            <div>
              <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest leading-none mb-1">Прогноз на тиждень</p>
              <h3 className="text-xl font-black text-gray-900 dark:text-white leading-none">ET0: {etData.current.toFixed(2)} мм</h3>
            </div>
          </div>
          <button 
            onClick={() => setIsExpanded(false)} 
            className="p-2 bg-gray-100 dark:bg-gray-800 text-gray-500 hover:text-red-500 dark:hover:text-red-400 rounded-xl transition-all"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m18 6-12 12"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>

        <div className="flex items-center justify-between mb-6 px-1">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-green-500"></div>
            <p className="text-[11px] font-black uppercase text-gray-500 tracking-wide">{locationLabel}</p>
          </div>
          <div className="px-2.5 py-1 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
            <p className="text-[10px] font-bold text-blue-600 dark:text-blue-400">Завтра: <span className="font-black underline">{etData.tomorrow.toFixed(2)} мм</span></p>
          </div>
        </div>

        <div className="flex justify-between items-end gap-1.5 h-28 px-1 border-t border-gray-100 dark:border-gray-800 pt-6">
          {etData.weekly.length > 0 ? etData.weekly.map((day, idx) => {
            const level = getEtLevel(day.value);
            // Масштабуємо висоту стовпця (макс 64px)
            const height = Math.max(4, Math.min(day.value * 12, 64)); 
            return (
              <div key={day.date} className="flex flex-col items-center flex-1 group relative">
                <div className="absolute bottom-full mb-1 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                   <span className="text-[9px] font-black bg-gray-800 text-white px-1.5 py-0.5 rounded shadow-sm">
                      {day.value.toFixed(2)}
                   </span>
                </div>
                <div 
                  className={`w-full max-w-[22px] rounded-t-lg ${level.bg} opacity-60 group-hover:opacity-100 group-hover:scale-x-110 transition-all duration-300 shadow-sm`}
                  style={{ height: `${height}px` }}
                ></div>
                <span className={`text-[10px] font-black mt-2.5 leading-none ${level.color}`}>
                  {day.value.toFixed(1)}
                </span>
                <span className="text-[9px] font-bold text-gray-400 dark:text-gray-500 uppercase mt-1 tracking-tighter">
                  {idx === 0 ? 'Сьог' : formatDay(day.date)}
                </span>
              </div>
            );
          }) : (
            <div className="w-full flex justify-center items-center h-full">
              <p className="text-xs text-gray-400 font-bold italic">Дані прогнозу відсутні</p>
            </div>
          )}
        </div>
        
        <div className="mt-4 pt-4 border-t border-gray-50 dark:border-gray-800 flex justify-center">
            <p className="text-[8px] text-gray-300 dark:text-gray-600 font-bold uppercase tracking-widest">Дані: Open-Meteo FAO ET0</p>
        </div>
      </div>
    </div>
  );
};

export default WeatherStatus;
