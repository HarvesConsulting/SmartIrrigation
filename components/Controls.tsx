
import React, { useState, useEffect, useRef } from 'react';
import type { TimeRange, ZoomDomain, LocationState } from '../App';
import { RefreshIcon } from './icons/RefreshIcon';
import { ZoomResetIcon } from './icons/ZoomResetIcon';
import { ChartIcon } from './icons/ChartIcon';
import { CalendarIcon } from './icons/CalendarIcon';
import { BookOpenIcon } from './icons/BookOpenIcon';
import { Menu, X, Bell, BellOff, Volume2, VolumeX, Droplets } from 'lucide-react';
import { PRE_IRRIGATION_LEVELS } from '../constants/irrigation';
import WeatherStatus from './WeatherStatus';
import { ETData } from '../services/weatherService';
import { NotificationManager } from './NotificationManager';

interface ControlsProps {
    sensorColumns: string[];
    selectedSensors: string[];
    onSensorChange: (sensorName: string) => void;
    onSelectAllSensors: () => void;
    onClearSensors: () => void;
    timeRange: TimeRange;
    onTimeRangeChange: (range: TimeRange) => void;
    isRefreshing: boolean;
    onRefresh: () => void;
    zoomDomain: ZoomDomain;
    onZoomReset: () => void;
    isLoading: boolean;
    preIrrigationThresholds: Record<string, number>;
    onPreIrrigationThresholdChange: (sensor: string, threshold: number) => void;
    sensorLabels: Record<string, string>;
    onSensorLabelChange: (sensor: string, label: string) => void;
    location: LocationState;
    onLocationChange: (loc: LocationState) => void;
    onOpenInstructions: () => void;
    lastUpdated: Date | null;
    isDarkMode: boolean;
    onToggleDarkMode: () => void;
    etData: ETData | null;
    isWeatherExpanded: boolean;
    onToggleWeather: (expanded: boolean) => void;
    latestData: any;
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

const timeRangeLabels: Record<TimeRange, string> = {
    '24h': '24 год',
    '7d': '7 днів',
    'all': 'Весь час'
};

const Controls: React.FC<ControlsProps> = ({
    sensorColumns,
    selectedSensors,
    onSensorChange,
    onSelectAllSensors,
    onClearSensors,
    timeRange,
    onTimeRangeChange,
    isRefreshing,
    onRefresh,
    zoomDomain,
    onZoomReset,
    preIrrigationThresholds,
    onPreIrrigationThresholdChange,
    sensorLabels,
    onSensorLabelChange,
    location,
    onLocationChange,
    onOpenInstructions,
    lastUpdated,
    isDarkMode,
    onToggleDarkMode,
    etData,
    isWeatherExpanded,
    onToggleWeather,
    latestData
}) => {
    const [isSensorMenuOpen, setIsSensorMenuOpen] = useState(false);
    const [isTimeMenuOpen, setIsTimeMenuOpen] = useState(false);
    const [isLocationMenuOpen, setIsLocationMenuOpen] = useState(false);
    const [isSandwichMenuOpen, setIsSandwichMenuOpen] = useState(false);
    const [activeThresholdPicker, setActiveThresholdPicker] = useState<string | null>(null);
    
    const [isManuallyVisible, setIsManuallyVisible] = useState(false);
    
    const sensorMenuRef = useRef<HTMLDivElement>(null);
    const timeMenuRef = useRef<HTMLDivElement>(null);
    const locationMenuRef = useRef<HTMLDivElement>(null);
    const sandwichMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (sensorMenuRef.current && !sensorMenuRef.current.contains(event.target as Node)) {
                setIsSensorMenuOpen(false);
                setActiveThresholdPicker(null);
            }
            if (timeMenuRef.current && !timeMenuRef.current.contains(event.target as Node)) setIsTimeMenuOpen(false);
            if (locationMenuRef.current && !locationMenuRef.current.contains(event.target as Node)) setIsLocationMenuOpen(false);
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
                Панель керування
            </button>

            <div className={`fixed bottom-0 left-0 right-0 z-40 w-full bg-white dark:bg-black backdrop-blur-xl border-t border-gray-300 dark:border-gray-800 px-4 py-3 sm:py-4 shadow-[0_-20px_50px_-15px_rgba(0,0,0,0.3)] transition-transform duration-300 ${isManuallyVisible ? 'translate-y-0' : '[@media(orientation:landscape)_and_(max-height:500px)]:translate-y-full'}`}>
                <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 relative">
                    {/* Close Button for Landscape */}
                    <button 
                        onClick={() => setIsManuallyVisible(false)}
                        className="absolute -top-10 right-0 p-2 bg-gray-900/50 dark:bg-gray-100/10 backdrop-blur-md text-white rounded-full hidden [@media(orientation:landscape)_and_(max-height:500px)]:block"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                    </button>
                
                <div className="flex items-center gap-1 sm:gap-4">
                    {/* Combined Sandwich Menu */}
                    <div className="relative" ref={sandwichMenuRef}>
                        <button 
                            onClick={() => setIsSandwichMenuOpen(!isSandwichMenuOpen)}
                            className={`p-2.5 rounded-xl transition-all duration-200 ${isSandwichMenuOpen ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'}`}
                            title="Меню"
                        >
                            {isSandwichMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                        </button>

                        {isSandwichMenuOpen && (
                            <div className="absolute bottom-full left-0 mb-4 w-64 bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-700 py-2 animate-in slide-in-from-bottom-2 duration-200 z-50 overflow-hidden">
                                {/* Notifications Section */}
                                <div className="px-4 py-2 border-b border-gray-50 dark:border-gray-700">
                                    <p className="text-[9px] font-black uppercase text-gray-400 mb-2 tracking-widest">Сповіщення</p>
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
                                                        <span className="text-[11px] font-black uppercase">Пуш-сповіщення</span>
                                                    </div>
                                                    <div className={`w-8 h-4 rounded-full relative transition-colors ${isEnabled ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
                                                        <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all ${isEnabled ? 'left-4.5' : 'left-0.5'}`}></div>
                                                    </div>
                                                </button>
                                                {isEnabled && (
                                                    <button 
                                                        onClick={toggleSound}
                                                        className={`flex items-center justify-between w-full px-3 py-2 rounded-xl transition-all ${isSoundEnabled ? 'bg-orange-50 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400' : 'bg-gray-50 dark:bg-gray-900 text-gray-400'}`}
                                                    >
                                                        <div className="flex items-center gap-2">
                                                            {isSoundEnabled ? <Volume2 size={16} strokeWidth={3} /> : <VolumeX size={16} strokeWidth={3} />}
                                                            <span className="text-[11px] font-black uppercase">Звук</span>
                                                        </div>
                                                        <div className={`w-8 h-4 rounded-full relative transition-colors ${isSoundEnabled ? 'bg-orange-500' : 'bg-gray-300 dark:bg-gray-700'}`}>
                                                            <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all ${isSoundEnabled ? 'left-4.5' : 'left-0.5'}`}></div>
                                                        </div>
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    />
                                </div>

                                {/* Location Section */}
                                <div className="px-4 py-2 border-b border-gray-50 dark:border-gray-700">
                                    <p className="text-[9px] font-black uppercase text-gray-400 mb-2 tracking-widest">Локація</p>
                                    <div className="grid grid-cols-2 gap-1">
                                        {UKRAINE_CITIES.map(city => (
                                            <button
                                                key={city.label}
                                                onClick={() => { onLocationChange(city); }}
                                                className={`px-2 py-1.5 rounded-lg text-[10px] font-black uppercase transition-all ${location.label === city.label ? 'bg-blue-600 text-white shadow-md' : 'bg-gray-50 dark:bg-gray-900 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                                            >
                                                {city.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Info Section */}
                                <div className="p-1">
                                    <button 
                                        onClick={() => { onOpenInstructions(); setIsSandwichMenuOpen(false); }}
                                        className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-gray-700 dark:text-gray-200 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all group"
                                    >
                                        <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-all">
                                            <BookOpenIcon className="w-4 h-4" />
                                        </div>
                                        <span className="text-xs font-black uppercase tracking-tight">Інструкція</span>
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                    
                    {/* Sensors & Pre-irrigation Threshold Selector */}
                    <div className="relative" ref={sensorMenuRef}>
                        <button 
                            onClick={() => setIsSensorMenuOpen(!isSensorMenuOpen)}
                            className={`px-3 py-2 rounded-xl flex items-center gap-2 transition-all duration-200 ${isSensorMenuOpen ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'}`}
                        >
                            <ChartIcon className="w-5 h-5" />
                            <span className="text-xs font-black hidden sm:block uppercase tracking-tight">Конфігурація</span>
                            {selectedSensors.length > 0 && (
                                <span className={`text-[10px] font-black px-1.5 rounded-full ${isSensorMenuOpen ? 'bg-white text-blue-600' : 'bg-blue-600 text-white'}`}>
                                    {selectedSensors.length}
                                </span>
                            )}
                        </button>
                        {isSensorMenuOpen && (
                            <div className="absolute bottom-full left-0 mb-4 w-80 bg-white dark:bg-gray-800 rounded-3xl shadow-2xl border border-gray-100 dark:border-gray-700 py-3 animate-in slide-in-from-bottom-2 duration-200 overflow-hidden z-50">
                                <div className="px-4 pb-2 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center mb-2">
                                    <p className="text-[10px] font-black uppercase text-gray-400">Датчики та передполивна вологість</p>
                                    <div className="flex gap-2">
                                        <button 
                                            onClick={(e) => { e.stopPropagation(); onSelectAllSensors(); }}
                                            className="text-[9px] font-black text-blue-600 hover:underline uppercase"
                                        >Всі</button>
                                        <span className="text-gray-300 text-[9px]">|</span>
                                        <button 
                                            onClick={(e) => { e.stopPropagation(); onClearSensors(); }}
                                            className="text-[9px] font-black text-gray-400 hover:text-red-500 uppercase"
                                        >Скинути</button>
                                    </div>
                                </div>
                                <div className="max-h-[50vh] overflow-y-auto custom-scrollbar px-2 space-y-1">
                                    {sensorColumns.map(sensor => {
                                        const currentThreshold = preIrrigationThresholds[sensor] || 70;
                                        const isPicking = activeThresholdPicker === sensor;
                                        
                                        return (
                                            <div key={sensor} className={`flex flex-col rounded-2xl transition-all ${isPicking ? 'bg-blue-50/50 dark:bg-blue-900/10 ring-1 ring-blue-500/20' : 'hover:bg-gray-50 dark:hover:bg-gray-700/50'}`}>
                                                <div className="flex items-center gap-3 p-3">
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); onSensorChange(sensor); }}
                                                        className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all flex-shrink-0 ${selectedSensors.includes(sensor) ? 'bg-blue-600 border-blue-600 scale-105 shadow-md shadow-blue-500/20' : 'border-gray-300 dark:border-gray-600'}`}
                                                    >
                                                        {selectedSensors.includes(sensor) && <div className="w-2 h-2 bg-white rounded-full"></div>}
                                                    </button>
                                                    <div className="flex-grow min-w-0">
                                                        <div className="flex flex-col gap-1">
                                                            <input 
                                                                type="text"
                                                                value={sensorLabels[sensor] || ''}
                                                                placeholder={sensor}
                                                                onChange={(e) => onSensorLabelChange(sensor, e.target.value)}
                                                                onClick={(e) => e.stopPropagation()}
                                                                className="text-xs font-black bg-transparent border-none p-0 focus:ring-0 placeholder:text-gray-400 dark:placeholder:text-gray-500 w-full"
                                                            />
                                                            <p className="text-[9px] font-black text-gray-300 dark:text-gray-600 uppercase tracking-tighter">
                                                                ID: {sensor}
                                                            </p>
                                                        </div>
                                                        <button 
                                                            onClick={(e) => { 
                                                                e.preventDefault();
                                                                e.stopPropagation(); 
                                                                setActiveThresholdPicker(isPicking ? null : sensor); 
                                                            }}
                                                            className="flex items-center gap-1.5 mt-1 text-[10px] font-black text-blue-600 dark:text-blue-400 hover:underline decoration-2 underline-offset-2 uppercase tracking-wide"
                                                        >
                                                            <Droplets className="w-3 h-3 text-blue-500" />
                                                            <span>Передполивна вологість: <strong className="text-blue-700 dark:text-blue-300">{currentThreshold}%</strong></span>
                                                            <svg className={`w-3 h-3 transition-transform ${isPicking ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 9l-7 7-7-7" />
                                                            </svg>
                                                        </button>
                                                    </div>
                                                </div>
                                                
                                                {isPicking && (
                                                    <div className="px-3 pb-3 pt-1 animate-in slide-in-from-top-1 duration-200">
                                                        <div className="h-px bg-gray-200 dark:bg-gray-700 mb-2 mx-1"></div>
                                                        <p className="text-[9px] font-black uppercase text-gray-400 mb-1.5 px-1">Оберіть поріг (пунктир на графіку):</p>
                                                        <div className="grid grid-cols-4 gap-1.5">
                                                            {PRE_IRRIGATION_LEVELS.map(level => (
                                                                <button
                                                                    key={level}
                                                                    onClick={(e) => { 
                                                                        e.preventDefault();
                                                                        e.stopPropagation(); 
                                                                        onPreIrrigationThresholdChange(sensor, level); 
                                                                        setActiveThresholdPicker(null); 
                                                                    }}
                                                                    className={`py-1.5 px-1 text-center text-xs font-black rounded-xl transition-all ${currentThreshold === level ? 'text-white bg-blue-600 shadow-md shadow-blue-500/30 scale-105' : 'text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700/60 hover:bg-blue-50 dark:hover:bg-blue-900/30'}`}
                                                                >
                                                                    {level}%
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Time Range */}
                    <div className="relative" ref={timeMenuRef}>
                        <button 
                            onClick={() => setIsTimeMenuOpen(!isTimeMenuOpen)}
                            className={`px-3 py-2 rounded-xl flex items-center gap-2 transition-all duration-200 ${isTimeMenuOpen ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'}`}
                        >
                            <CalendarIcon className="w-5 h-5" />
                            <span className="text-xs font-black hidden sm:block uppercase tracking-tight">{timeRangeLabels[timeRange]}</span>
                        </button>
                        {isTimeMenuOpen && (
                            <div className="absolute bottom-full left-0 mb-4 w-40 bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-700 py-2 animate-in slide-in-from-bottom-2 duration-200 z-50">
                                {(Object.keys(timeRangeLabels) as TimeRange[]).map(range => (
                                    <button
                                        key={range}
                                        onClick={() => { onTimeRangeChange(range); setIsTimeMenuOpen(false); }}
                                        className={`w-full px-4 py-2.5 text-left text-sm font-black hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors ${timeRange === range ? 'text-blue-600' : 'text-gray-700 dark:text-gray-200'}`}
                                    >
                                        {timeRangeLabels[range]}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="flex items-center gap-1">
                        <button 
                            onClick={onRefresh}
                            disabled={isRefreshing}
                            className={`p-2.5 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition-all ${isRefreshing ? 'animate-spin opacity-50' : ''}`}
                            title="Оновити дані"
                        >
                            <RefreshIcon className="w-5 h-5" />
                        </button>

                        <button 
                            onClick={onToggleDarkMode}
                            className={`p-2.5 rounded-xl transition-all ${isDarkMode ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'}`}
                            title={isDarkMode ? "Увімкнути світлу тему" : "Увімкнути темну тему"}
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
                                className="p-2.5 bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 rounded-xl hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-all"
                                title="Скинути масштаб"
                            >
                                <ZoomResetIcon className="w-5 h-5" />
                            </button>
                        )}

                        <WeatherStatus 
                            etData={etData} 
                            locationLabel={location.label} 
                            isExpanded={isWeatherExpanded}
                            onToggle={onToggleWeather}
                        />
                    </div>
                </div>

                <div className="flex items-center gap-4">
                    {lastUpdated && (
                        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-gray-50 dark:bg-gray-900 rounded-full border border-gray-100 dark:border-gray-800">
                            <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
                            <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                                ОНОВЛЕНО: {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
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
