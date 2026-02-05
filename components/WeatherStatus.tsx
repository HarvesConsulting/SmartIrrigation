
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
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!etData) return null;

  const getEtLevel = (val: number) => {
    if (val < 2) return { label: 'Низька', color: 'text-blue-500', bg: 'bg-blue-500' };
    if (val < 4) return { label: 'Помірна', color: 'text-green-500', bg: 'bg-green-500' };
    if (val < 6) return { label: 'Висока', color: 'text-orange-500', bg: 'bg-orange-500' };
    return { label: 'Екстремальна', color: 'text-red-500', bg: 'bg-red-500' };
  };

  const formatDay = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('uk-UA', { weekday: 'short' });
  };

  return (
    <div 
      ref={containerRef}
      className="fixed top-4 right-4 z-50 flex flex-col items-end pointer-events-none"
    >
      {/* Кнопка-хмаринка (Collapsed) */}
      <button 
        onClick={() => setIsExpanded(!isExpanded)}
        className={`pointer-events-auto flex items-center gap-2 px-3 py-2 rounded-2xl border border-white/40 dark:border-gray-700/40 bg-white/60 dark:bg-gray-800/60 backdrop-blur-lg shadow-lg transition-all duration-300 active:scale-95 ${isExpanded ? 'opacity-0 scale-90 translate-y-[-10px]' : 'opacity-100'}`}
      >
        <div className="p-1 bg-blue-500/10 rounded-lg">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-blue-600 dark:text-blue-400">
            <path d="M12 2v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="M20 12h2" /><path d="m19.07 4.93-1.41 1.41" /><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128" /><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" />
          </svg>
        </div>
        <div className="flex flex-col items-start leading-none">
          <span className="text-[8px] font-black uppercase text-gray-500 tracking-tighter">Поточна ET0</span>
          <span className="text-sm font-black text-gray-900 dark:text-white">{etData.current.toFixed(2)} <span className="text-[10px] text-gray-400">мм</span></span>
        </div>
      </button>

      {/* Розгорнутий прогноз (Expanded) */}
      <div 
        className={`pointer-events-auto absolute top-0 right-0 w-72 sm:w-80 bg-white/80 dark:bg-gray-900/80 backdrop-blur-2xl p-4 rounded-3xl shadow-2xl border border-white/20 dark:border-gray-800 transition-all duration-300 origin-top-right ${isExpanded ? 'scale-100 opacity-100 translate-y-0' : 'scale-75 opacity-0 translate-y-[-20px] pointer-events-none'}`}
      >
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-500/10 rounded-xl">
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-blue-600 dark:text-blue-400">
                <path d="M12 2v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="M20 12h2" /><path d="m19.07 4.93-1.41 1.41" /><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128" /><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" />
              </svg>
            </div>
            <div>
              <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest leading-none mb-1">Прогноз ET0</p>
              <h3 className="text-lg font-black text-gray-900 dark:text-white leading-none">{etData.current.toFixed(2)} мм</h3>
            </div>
          </div>
          <button onClick={() => setIsExpanded(false)} className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m18 6-12 12"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>

        <div className="flex items-center justify-between mb-4 px-1">
          <div className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></div>
            <p className="text-[10px] font-black uppercase text-gray-500">{locationLabel}</p>
          </div>
          <p className="text-[10px] font-bold text-gray-400">Завтра: <span className="text-gray-900 dark:text-white">{etData.tomorrow.toFixed(2)}</span></p>
        </div>

        <div className="flex justify-between items-end gap-1 h-20 px-1 border-t border-gray-100 dark:border-gray-800 pt-4">
          {etData.weekly.map((day, idx) => {
            const level = getEtLevel(day.value);
            const height = Math.min(day.value * 8, 48); 
            return (
              <div key={day.date} className="flex flex-col items-center flex-1 group" title={`${day.value.toFixed(2)} мм`}>
                <div 
                  className={`w-full max-w-[20px] rounded-t-lg ${level.bg} opacity-40 group-hover:opacity-100 transition-all duration-200`}
                  style={{ height: `${height}px`, minHeight: '2px' }}
                ></div>
                <span className={`text-[10px] font-black mt-2 leading-none ${level.color}`}>
                  {day.value.toFixed(1)}
                </span>
                <span className="text-[8px] font-bold text-gray-400 dark:text-gray-500 uppercase mt-1 tracking-tighter">
                  {idx === 0 ? 'Сьог' : formatDay(day.date)}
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
