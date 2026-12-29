import React, { useState, useEffect, useRef } from 'react';
import type { CustomDateRange, TimeRange, ZoomDomain, LocationState } from '../App';
import { RefreshIcon } from './icons/RefreshIcon';
import { ZoomResetIcon } from './icons/ZoomResetIcon';
import { ChartIcon } from './icons/ChartIcon';
import { BookOpenIcon } from './icons/BookOpenIcon';
import { Menu, X, Bell, BellOff, Volume2, VolumeX, Building2, Sparkles } from 'lucide-react';
import WeatherStatus from './WeatherStatus';
import { ETData } from '../services/weatherService';
import { NotificationManager } from './NotificationManager';
import { useLanguage } from '../contexts/LanguageContext';
import { getLocalizedCityName } from '../utils/i18nHelpers';
import TimeRangePicker, { type DateBounds } from './TimeRangePicker';
import BottomSensorStatus, { type BottomSensorStatusProps } from './BottomSensorStatus';

interface ControlsProps {
    sensorColumns: string[];
    selectedSensors: string[];
    timeRange: TimeRange;
    customDateRange: CustomDateRange | null;
    availableDateBounds: DateBounds | null;
    onTimeRangeChange: (range: Exclude<TimeRange, 'custom'>) => void;
    onCustomDateRangeChange: (range: CustomDateRange) => void;
    isRefreshing: boolean;
    onRefresh: () => void;
    zoomDomain: ZoomDomain;
    onZoomReset: () => void;
    isLoading: boolean;
    sensorLabels: Record<string, string>;
    location: LocationState;
    onLocationChange: (loc: LocationState) => void;
    onOpenInstructions: () => void;
    onOpenConfig: () => void;
    onOpenQuickSetup?: () => void;
    onOpenEnterprises: () => void;
    activeEnterpriseName: string;
    lastUpdated: Date | null;
    isDarkMode: boolean;
    onToggleDarkMode: () => void;
    etData: ETData | null;
    isWeatherExpanded: boolean;
    onToggleWeather: (expanded: boolean) => void;
    latestData: any;
    isDemoMode?: boolean;
    sensorStatus?: BottomSensorStatusProps;
}

const UKRAINE_CITIES = [
  { label: 'Київ', lat: 50.4501, lon: 30.5234 },
  { label: 'Ратне', lat: 51.6578, lon: 24.5264 },
  { label: 'Одеса', lat: 46.4825, lon: 30.7233 },
  { label: 'Дніпро', lat: 48.4647, lon: 35.0462 },
  { label: 'Львів', lat: 49.8397, lon: 24.0297 },
  { label: 'Черкаси', lat: 49.4444, lon: 32.0597 },
  { label: 'Харків', lat: 49.9935, lon: 36.2304 }
];

const Controls: React.FC<ControlsProps> = ({
    sensorColumns,
    selectedSensors,
    timeRange,
    customDateRange,
    availableDateBounds,
    onTimeRangeChange,
    onCustomDateRangeChange,
    isRefreshing,
    onRefresh,
    zoomDomain,
    onZoomReset,
    sensorLabels,
    location,
    onLocationChange,
    onOpenInstructions,
    onOpenConfig,
    onOpenQuickSetup,
    onOpenEnterprises,
    activeEnterpriseName,
    lastUpdated,
    isDarkMode,
    onToggleDarkMode,
    etData,
    isWeatherExpanded,
    onToggleWeather,
    latestData,
    isDemoMode = false,
    sensorStatus,
}) => {
    const { lang, locale, t } = useLanguage();
    const [isSandwichMenuOpen, setIsSandwichMenuOpen] = useState(false);
    const [isManuallyVisible, setIsManuallyVisible] = useState(false);

    const sandwichMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (sandwichMenuRef.current && !sandwichMenuRef.current.contains(event.target as Node)) setIsSandwichMenuOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    return (
        <>
            {/* Landscape Toggle Button */}
            <button 
                onClick={() => setIsManuallyVisible(true)}
                className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-blue-600/90 text-white rounded-full shadow-lg backdrop-blur-md border border-white/20 font-black text-[10px] uppercase tracking-widest transition-all hover:bg-blue-700 active:scale-95 hidden [@media(orientation:landscape)_and_(max-height:500px)]:flex items-center gap-2 ${isManuallyVisible ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
            >
                <ChartIcon className="w-4 h-4" />
                {t('Панель керування', 'Control panel')}
            </button>

            <div className={`fixed bottom-0 left-0 right-0 z-40 w-full bg-white dark:bg-black backdrop-blur-xl border-t border-gray-300 dark:border-gray-800 px-2.5 sm:px-4 py-2 sm:py-2.5 shadow-[0_-20px_50px_-15px_rgba(0,0,0,0.3)] transition-transform duration-300 ${isManuallyVisible ? 'translate-y-0' : '[@media(orientation:landscape)_and_(max-height:500px)]:translate-y-full'}`}>
                <div className="max-w-[1600px] mx-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 lg:gap-3 relative">
                    {/* Close Button for Landscape */}
                    <button 
                        onClick={() => setIsManuallyVisible(false)}
                        className="absolute -top-10 right-0 p-2 bg-gray-900/50 dark:bg-gray-100/10 backdrop-blur-md text-white rounded-full hidden [@media(orientation:landscape)_and_(max-height:500px)]:block"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                    </button>

                {sensorStatus && (
                    <div className="order-1 lg:order-2 w-full lg:w-auto pb-2 lg:pb-0 border-b border-gray-100 dark:border-gray-800 lg:border-b-0 flex items-center justify-center lg:justify-start min-w-0">
                        <BottomSensorStatus {...sensorStatus} />
                    </div>
                )}
                
                <div className="order-2 lg:order-1 flex items-center justify-between sm:justify-start w-full lg:w-auto gap-0.5 sm:gap-2.5 shrink-0">
                    {/* Combined Sandwich Menu */}
                    <div className="relative" ref={sandwichMenuRef}>
                        <button 
                            onClick={() => setIsSandwichMenuOpen(!isSandwichMenuOpen)}
                            className={`min-w-[40px] min-h-[40px] p-2 sm:p-2.5 rounded-xl flex items-center justify-center transition-all duration-200 ${isSandwichMenuOpen ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'}`}
                            title={t('Меню', 'Menu')}
                        >
                            {isSandwichMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                        </button>

                        {isSandwichMenuOpen && (
                            <div className="absolute bottom-full left-0 mb-4 w-64 bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-700 py-2 animate-in slide-in-from-bottom-2 duration-200 z-50 overflow-hidden">
                                {/* Enterprise Section */}
                                <div className="p-1 border-b border-gray-50 dark:border-gray-700 space-y-1">
                                    {isDemoMode ? (
                                        <div className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200">
                                            <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                                                <Building2 className="w-4 h-4" />
                                            </div>
                                            <div className="text-left min-w-0">
                                                <span className="text-xs font-black uppercase tracking-tight block">{t('Демо-господарство', 'Demo farm')}</span>
                                                <span className="text-[10px] font-bold opacity-80 truncate block">{activeEnterpriseName}</span>
                                            </div>
                                        </div>
                                    ) : (
                                        <button 
                                            onClick={() => { onOpenEnterprises(); setIsSandwichMenuOpen(false); }}
                                            className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-gray-700 dark:text-gray-200 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all group"
                                        >
                                            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-all shrink-0">
                                                <Building2 className="w-4 h-4" />
                                            </div>
                                            <div className="text-left min-w-0">
                                                <span className="text-xs font-black uppercase tracking-tight block">{t('Підприємство', 'Farm')}</span>
                                                <span className="text-[10px] font-bold text-gray-400 truncate block">{activeEnterpriseName}</span>
                                            </div>
                                        </button>
                                    )}
                                    {onOpenQuickSetup && (
                                        <button
                                            onClick={() => { onOpenQuickSetup(); setIsSandwichMenuOpen(false); }}
                                            className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-gray-700 dark:text-gray-200 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-all group"
                                        >
                                            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-all shrink-0">
                                                <Sparkles className="w-4 h-4" />
                                            </div>
                                            <div className="text-left min-w-0">
                                                <span className="text-xs font-black tracking-tight block">{t('Швидке налаштування', 'Quick setup')}</span>
                                                <span className="text-[10px] font-medium text-gray-400 truncate block">{t('Покроковий майстер поля', 'Step-by-step field wizard')}</span>
                                            </div>
                                        </button>
                                    )}
                                </div>

                                {/* Notifications Section */}
                                <div className="px-4 py-2 border-b border-gray-50 dark:border-gray-700">
                                    <p className="text-[9px] font-black uppercase text-gray-400 mb-2 tracking-widest">{t('Сповіщення', 'Notifications')}</p>
                                    <NotificationManager 
                                        latestData={latestData} 
                                        sensorLabels={sensorLabels} 
                                        sensorColumns={sensorColumns}
                                        renderCustomUI={({ isEnabled, isSoundEnabled, toggleNotifications, toggleSound }) => (
                                            <div className="flex flex-col gap-2">
                                                <button 
                                                    onClick={toggleNotifications}
                                                    className={`flex items-center justify-between w-full px-3 py-2 rounded-xl transition-all ${isEnabled ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400' : 'bg-gray-50 dark:bg-gray-900 text-gray-400'}`}
                                                >
                                                    <div className="flex items-center gap-2">
                                                        {isEnabled ? <Bell size={16} strokeWidth={3} /> : <BellOff size={16} strokeWidth={3} />}
                                                        <span className="text-[11px] font-black uppercase">{t('Пуш-сповіщення', 'Push alerts')}</span>
                                                    </div>
                                                    <div className={`w-8 h-4 rounded-full relative transition-colors ${isEnabled ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
                                                        <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all ${isEnabled ? 'left-[18px]' : 'left-0.5'}`}></div>
                                                    </div>
                                                </button>
                                                {isEnabled && (
                                                    <button 
                                                        onClick={toggleSound}
                                                        className={`flex items-center justify-between w-full px-3 py-2 rounded-xl transition-all ${isSoundEnabled ? 'bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400' : 'bg-gray-50 dark:bg-gray-900 text-gray-400'}`}
                                                    >
                                                        <div className="flex items-center gap-2">
                                                            {isSoundEnabled ? <Volume2 size={16} strokeWidth={3} /> : <VolumeX size={16} strokeWidth={3} />}
                                                            <span className="text-[11px] font-black uppercase">{t('Звук', 'Sound')}</span>
                                                        </div>
                                                        <div className={`w-8 h-4 rounded-full relative transition-colors ${isSoundEnabled ? 'bg-orange-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
                                                            <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all ${isSoundEnabled ? 'left-[18px]' : 'left-0.5'}`}></div>
                                                        </div>
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    />
                                </div>

                                {/* Location Section */}
                                {!isDemoMode && (
                                    <div className="px-4 py-2 border-b border-gray-50 dark:border-gray-700">
                                        <p className="text-[9px] font-black uppercase text-gray-400 mb-2 tracking-widest">{t('Локація', 'Location')}</p>
                                        <div className="grid grid-cols-2 gap-1">
                                            {UKRAINE_CITIES.map(city => (
                                                <button
                                                    key={city.label}
                                                    onClick={() => { onLocationChange(city); }}
                                                    className={`px-2 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all ${location.label === city.label ? 'bg-blue-600 text-white shadow-md' : 'bg-gray-50 dark:bg-gray-900 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                                                >
                                                    {getLocalizedCityName(city.label, lang)}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Info Section */}
                                <div className="p-1">
                                    <button 
                                        onClick={() => { onOpenInstructions(); setIsSandwichMenuOpen(false); }}
                                        className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-gray-700 dark:text-gray-200 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all group"
                                    >
                                        <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-all">
                                            <BookOpenIcon className="w-4 h-4" />
                                        </div>
                                        <span className="text-xs font-black uppercase tracking-tight">{t('Інструкція', 'Guide')}</span>
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                    
                    {/* Configuration Button -> Opens Configuration Modal */}
                    <button 
                        onClick={onOpenConfig}
                        className="min-h-[40px] px-2 sm:px-3 py-2 rounded-xl flex items-center gap-1.5 sm:gap-2 transition-all duration-200 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300"
                        title={t('Конфігурація та калібрування датчиків', 'Sensor configuration & calibration')}
                    >
                        <ChartIcon className="w-5 h-5 shrink-0" />
                        <span className="text-xs font-black hidden sm:block uppercase tracking-tight">{t('Конфігурація', 'Configuration')}</span>
                        {selectedSensors.length > 0 && (
                            <span className="text-[10px] font-black px-1.5 rounded-full bg-blue-600 text-white">
                                {selectedSensors.length}
                            </span>
                        )}
                    </button>

                    {/* Time Range (presets + custom manual date range) */}
                    <TimeRangePicker
                        timeRange={timeRange}
                        customDateRange={customDateRange}
                        availableDateBounds={availableDateBounds}
                        onSelectPreset={onTimeRangeChange}
                        onSelectCustomRange={onCustomDateRangeChange}
                        placement="top"
                        align="left"
                        variant="dock"
                    />

                    <div className="flex items-center gap-0.5 sm:gap-1">
                        <button 
                            onClick={onRefresh}
                            disabled={isRefreshing}
                            className={`min-w-[40px] min-h-[40px] p-2 sm:p-2.5 rounded-xl flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition-all ${isRefreshing ? 'animate-spin opacity-50' : ''}`}
                            title={t('Оновити дані', 'Refresh data')}
                        >
                            <RefreshIcon className="w-5 h-5" />
                        </button>

                        <button 
                            onClick={onToggleDarkMode}
                            className={`min-w-[40px] min-h-[40px] p-2 sm:p-2.5 rounded-xl flex items-center justify-center transition-all ${isDarkMode ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'}`}
                            title={isDarkMode ? t('Увімкнути світлу тему', 'Switch to light theme') : t('Увімкнути темну тему', 'Switch to dark theme')}
                        >
                            {isDarkMode ? (
                                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                    <circle cx="12" cy="12" r="5"/><path d="M12 1v2"/><path d="M12 21v2"/><path d="M4.22 4.22l1.42 1.42"/><path d="M18.36 18.36l1.42 1.42"/><path d="M1 12h2"/><path d="M21 12h2"/><path d="M4.22 19.78l1.42-1.42"/><path d="M18.36 5.64l1.42-1.42"/>
                                </svg>
                            ) : (
                                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                                </svg>
                            )}
                        </button>

                        {zoomDomain && (
                            <button 
                                onClick={onZoomReset}
                                className="min-w-[40px] min-h-[40px] p-2 sm:p-2.5 bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 rounded-xl flex items-center justify-center hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-all"
                                title={t('Скинути масштаб', 'Reset zoom')}
                            >
                                <ZoomResetIcon className="w-5 h-5" />
                            </button>
                        )}

                        <WeatherStatus 
                            etData={etData} 
                            locationLabel={getLocalizedCityName(location.label, lang)} 
                            isExpanded={isWeatherExpanded}
                            onToggle={onToggleWeather}
                            isDemoMode={isDemoMode}
                        />
                    </div>
                </div>

                <div className="order-3 hidden xl:flex items-center gap-4 shrink-0">
                    {lastUpdated && (
                        <div className="flex items-center gap-2 px-3 py-1.5 bg-gray-50 dark:bg-gray-900 rounded-full border border-gray-100 dark:border-gray-800">
                            <div className={`w-2 h-2 rounded-full ${isDemoMode ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'}`}></div>
                            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                                {isDemoMode
                                  ? t('МОДЕЛЬ: 15.07.2027 12:00', 'MODELED: 15.07.2027 12:00')
                                  : `${t('ОНОВЛЕНО', 'UPDATED')}: ${lastUpdated.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`}
                            </span>
                        </div>
                    )}
                </div>

            </div>
        </div>
        </>
    );
};

export default Controls;
