import React, { useRef, useEffect } from 'react';
import { ETData } from '../services/weatherService';
import { useLanguage } from '../contexts/LanguageContext';

interface WeatherStatusProps {
  etData: ETData | null;
  locationLabel: string;
  isExpanded: boolean;
  onToggle: (expanded: boolean) => void;
  isDemoMode?: boolean;
}

const WeatherStatus: React.FC<WeatherStatusProps> = ({
  etData,
  locationLabel,
  isExpanded,
  onToggle,
  isDemoMode = false,
}) => {
  const { locale, t } = useLanguage();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onToggle(false);
      }
    };
    if (isExpanded) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isExpanded, onToggle]);

  if (!etData) return null;

  const mmUnit = t('мм', 'mm');

  const getEtLevel = (val: number) => {
    if (val < 2) return { label: t('Низька', 'Low'), color: 'text-blue-500', bg: 'bg-blue-500' };
    if (val < 4) return { label: t('Помірна', 'Moderate'), color: 'text-green-500', bg: 'bg-green-500' };
    if (val < 6) return { label: t('Висока', 'High'), color: 'text-orange-500', bg: 'bg-orange-500' };
    return { label: t('Екстремальна', 'Extreme'), color: 'text-red-500', bg: 'bg-red-500' };
  };

  const formatDay = (dateStr: string) => {
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString(locale, { weekday: 'short' });
    } catch {
      return '';
    }
  };

  return (
    <div 
      ref={containerRef}
      className="relative flex flex-col items-end"
    >
      {/* Collapsed cloud button */}
      <button 
        onClick={(e) => {
          e.stopPropagation();
          onToggle(true);
        }}
        className={`flex items-center gap-2 px-3 py-2 rounded-xl border border-gray-100 dark:border-gray-800 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all duration-300 active:scale-95 ${isExpanded ? 'opacity-0 scale-50 translate-y-[20px] pointer-events-none' : 'opacity-100 scale-100'}`}
      >
        <div className="relative">
          <div className="p-1 bg-blue-500/10 rounded-lg">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-blue-600 dark:text-blue-400">
              <path d="M12 2v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="M20 12h2" /><path d="m19.07 4.93-1.41 1.41" /><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128" /><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" />
            </svg>
          </div>
        </div>
        <div className="flex flex-col items-start leading-none pr-1">
          <span className="text-[8px] font-black uppercase text-gray-400 tracking-tighter">ET0</span>
          <span className="text-xs font-black text-gray-900 dark:text-white">
            {etData.current !== null ? etData.current.toFixed(2) : '—'}{' '}
            <span className="text-[9px] text-gray-400 font-bold">{mmUnit}</span>
          </span>
        </div>
      </button>

      {/* Expanded weekly forecast */}
      <div 
        className={`absolute bottom-full right-0 mb-4 w-[300px] sm:w-[360px] bg-white/95 dark:bg-gray-900/95 backdrop-blur-2xl p-6 rounded-[2.5rem] shadow-[0_-20px_60px_rgba(0,0,0,0.25)] border border-gray-100 dark:border-gray-800 transition-all duration-500 origin-bottom-right pointer-events-auto z-50 ${isExpanded ? 'scale-100 opacity-100 translate-y-0' : 'scale-0 opacity-0 translate-y-[40px] pointer-events-none'}`}
      >
        <div className="flex items-start justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-500/10 rounded-2xl">
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-blue-600 dark:text-blue-400">
                <path d="M12 2v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="M20 12h2" /><path d="m19.07 4.93-1.41 1.41" /><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128" /><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" />
              </svg>
            </div>
            <div>
              <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest leading-none mb-1">{t('Прогноз на тиждень', '7-day forecast')}</p>
              <h3 className="text-2xl font-black text-gray-900 dark:text-white leading-none">
                ET0: {etData.current !== null ? `${etData.current.toFixed(2)} ${mmUnit}` : '—'}
              </h3>
            </div>
          </div>
          <button 
            onClick={() => onToggle(false)} 
            className="p-2.5 bg-gray-100 dark:bg-gray-800 text-gray-500 hover:text-red-500 dark:hover:text-red-400 rounded-xl transition-all"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m18 6-12 12"/><path d="m6 6 12 12"/></svg>
          </button>
        </div>

        <div className="flex items-center justify-between mb-6 px-1">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse"></div>
            <p className="text-[12px] font-black uppercase text-gray-500 tracking-wide">{locationLabel}</p>
          </div>
          <div className="px-3 py-1.5 bg-blue-50 dark:bg-blue-900/30 rounded-xl">
            <p className="text-[11px] font-bold text-blue-700 dark:text-blue-400">
              {t('Завтра', 'Tomorrow')}:{' '}
              <span className="font-black underline">
                {etData.tomorrow !== null ? `${etData.tomorrow.toFixed(2)} ${mmUnit}` : '—'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex justify-between items-end gap-1.5 h-32 px-1 border-t border-gray-100 dark:border-gray-800 pt-8">
          {etData.weekly.length > 0 ? etData.weekly.map((day, idx) => {
            const numericVal = day.value;
            const level =
              numericVal !== null
                ? getEtLevel(numericVal)
                : { label: '—', color: 'text-gray-400', bg: 'bg-gray-300 dark:bg-gray-700' };
            const height = numericVal !== null ? Math.max(4, Math.min(numericVal * 12, 64)) : 4;
            return (
              <div key={day.date} className="flex flex-col items-center flex-1 group relative">
                <div className="absolute bottom-full mb-1 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-20">
                   <span className="text-[10px] font-black bg-gray-800 text-white px-2 py-1 rounded-md shadow-lg">
                      {numericVal !== null ? numericVal.toFixed(2) : '—'}
                   </span>
                </div>
                <div 
                  className={`w-full max-w-[24px] rounded-t-xl ${level.bg} opacity-60 group-hover:opacity-100 group-hover:scale-x-110 transition-all duration-300 shadow-sm`}
                  style={{ height: `${height}px` }}
                ></div>
                <span className={`text-[12px] font-black mt-2 leading-none ${level.color}`}>
                  {numericVal !== null ? numericVal.toFixed(1) : '—'}
                </span>
                <span className="text-[10px] font-black text-gray-400 dark:text-gray-500 uppercase mt-1 tracking-tighter">
                  {idx === 0 ? t('Сьог', 'Today') : formatDay(day.date)}
                </span>
              </div>
            );
          }) : (
            <div className="w-full flex justify-center items-center h-full">
              <p className="text-sm text-gray-400 font-black italic">{t('Дані прогнозу відсутні', 'No forecast data available')}</p>
            </div>
          )}
        </div>
        
        <div className="mt-5 pt-4 border-t border-gray-50 dark:border-gray-800 flex justify-center">
            <p className="text-[9px] text-gray-400 dark:text-gray-500 font-black uppercase tracking-widest">
              {isDemoMode
                ? t('Модельна погода · Липень 2027 (FAO ET0)', 'Modeled weather · July 2027 (FAO ET0)')
                : t('Дані: Open-Meteo FAO ET0', 'Data: Open-Meteo FAO ET0')}
            </p>
        </div>
      </div>
    </div>
  );
};

export default WeatherStatus;
