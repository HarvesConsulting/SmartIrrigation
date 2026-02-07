
import React, { useState, useEffect, useRef } from 'react';
import type { TimeRange, ZoomDomain, LocationState } from '../App';
import { RefreshIcon } from './icons/RefreshIcon';
import { ZoomResetIcon } from './icons/ZoomResetIcon';
import { ChartIcon } from './icons/ChartIcon';
import { CalendarIcon } from './icons/CalendarIcon';
import { BookOpenIcon } from './icons/BookOpenIcon';
import { SproutIcon } from './icons/SproutIcon';
import { MapPinIcon } from './icons/MapPinIcon';
import InstructionsModal from './InstructionsModal';
import { SOIL_TYPES } from '../constants/soilTypes';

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
    sensorSoils: Record<string, string>;
    onSensorSoilChange: (sensor: string, soilId: string) => void;
    location: LocationState;
    onLocationChange: (loc: LocationState) => void;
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
    sensorSoils,
    onSensorSoilChange,
    location,
    onLocationChange
}) => {
    const [isSensorMenuOpen, setIsSensorMenuOpen] = useState(false);
    const [isTimeMenuOpen, setIsTimeMenuOpen] = useState(false);
    const [isLocationMenuOpen, setIsLocationMenuOpen] = useState(false);
    const [activeSoilPicker, setActiveSoilPicker] = useState<string | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    
    const sensorMenuRef = useRef<HTMLDivElement>(null);
    const timeMenuRef = useRef<HTMLDivElement>(null);
    const locationMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (sensorMenuRef.current && !sensorMenuRef.current.contains(event.target as Node)) {
                setIsSensorMenuOpen(false);
                setActiveSoilPicker(null);
            }
            if (timeMenuRef.current && !timeMenuRef.current.contains(event.target as Node)) setIsTimeMenuOpen(false);
            if (locationMenuRef.current && !locationMenuRef.current.contains(event.target as Node)) setIsLocationMenuOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    return (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 w-full max-w-fit px-4">
            <div className="bg-white/80 dark:bg-gray-900/80 backdrop-blur-xl p-2 rounded-3xl shadow-2xl border border-white/20 dark:border-gray-800 flex items-center gap-1.5 ring-1 ring-black/5">
                
                {/* Sensors & Soil Selector */}
                <div className="relative" ref={sensorMenuRef}>
                    <button 
                        onClick={() => setIsSensorMenuOpen(!isSensorMenuOpen)}
                        className={`p-2.5 rounded-2xl flex items-center gap-2 transition-all duration-200 ${isSensorMenuOpen ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'}`}
                        title="Вибір датчиків та ґрунтів"
                    >
                        <ChartIcon className="w-5 h-5" />
                        <span className="text-xs font-black hidden sm:block">Конфігурація</span>
                        {selectedSensors.length > 0 && (
                             <span className={`text-[10px] font-bold px-1.5 rounded-full ${isSensorMenuOpen ? 'bg-white text-blue-600' : 'bg-blue-600 text-white'}`}>
                                {selectedSensors.length}
                             </span>
                        )}
                    </button>
                    {isSensorMenuOpen && (
                        <div className="absolute bottom-full left-0 mb-3 w-80 bg-white dark:bg-gray-800 rounded-3xl shadow-2xl border border-gray-100 dark:border-gray-700 py-3 animate-in slide-in-from-bottom-2 duration-200 overflow-hidden">
                            <div className="px-4 pb-2 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center mb-2">
                                <p className="text-[10px] font-black uppercase text-gray-400">Датчики та ґрунти</p>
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
                            <div className="max-h-[60vh] overflow-y-auto custom-scrollbar px-2 space-y-1">
                                {sensorColumns.map(sensor => {
                                    const currentSoilId = sensorSoils[sensor] || SOIL_TYPES[0].id;
                                    const currentSoil = SOIL_TYPES.find(s => s.id === currentSoilId);
                                    const isPicking = activeSoilPicker === sensor;
                                    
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
                                                    <p className={`text-xs font-black truncate leading-tight ${selectedSensors.includes(sensor) ? 'text-gray-900 dark:text-white' : 'text-gray-400'}`}>
                                                        {sensor}
                                                    </p>
                                                    <button 
                                                        onClick={(e) => { 
                                                            e.preventDefault();
                                                            e.stopPropagation(); 
                                                            setActiveSoilPicker(isPicking ? null : sensor); 
                                                        }}
                                                        className="flex items-center gap-1.5 mt-1 text-[10px] font-black text-blue-600 dark:text-blue-400 hover:underline decoration-2 underline-offset-2 uppercase tracking-wide"
                                                    >
                                                        <SproutIcon className="w-3 h-3" />
                                                        {currentSoil?.name.split('(')[0] || 'Оберіть ґрунт'}
                                                        <svg className={`w-3 h-3 transition-transform ${isPicking ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 9l-7 7-7-7" />
                                                        </svg>
                                                    </button>
                                                </div>
                                            </div>
                                            
                                            {isPicking && (
                                                <div className="px-3 pb-3 pt-1 grid grid-cols-1 gap-1 animate-in slide-in-from-top-1 duration-200">
                                                    <div className="h-px bg-gray-200 dark:bg-gray-700 mb-2 mx-1"></div>
                                                    <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-0.5">
                                                        {SOIL_TYPES.map(soil => (
                                                            <button
                                                                key={soil.id}
                                                                onClick={(e) => { 
                                                                    e.preventDefault();
                                                                    e.stopPropagation(); 
                                                                    onSensorSoilChange(sensor, soil.id); 
                                                                    setActiveSoilPicker(null); 
                                                                }}
                                                                className={`w-full px-3 py-2 text-left text-[11px] font-bold rounded-xl transition-colors ${currentSoilId === soil.id ? 'text-blue-600 bg-blue-100/50 dark:bg-blue-900/30' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'}`}
                                                            >
                                                                {soil.name}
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

                <div className="w-px h-6 bg-gray-200 dark:bg-gray-700 mx-1"></div>

                {/* Location Selector */}
                <div className="relative" ref={locationMenuRef}>
                    <button 
                        onClick={() => setIsLocationMenuOpen(!isLocationMenuOpen)}
                        className={`p-2.5 rounded-2xl flex items-center gap-2 transition-all duration-200 ${isLocationMenuOpen ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'}`}
                        title="Місце знаходження"
                    >
                        <MapPinIcon className="w-5 h-5" />
                        <span className="text-xs font-black hidden sm:block">{location.label}</span>
                    </button>
                    {isLocationMenuOpen && (
                        <div className="absolute bottom-full left-0 mb-3 w-48 bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-700 py-2 animate-in slide-in-from-bottom-2 duration-200">
                            {UKRAINE_CITIES.map(city => (
                                <button
                                    key={city.label}
                                    onClick={() => { onLocationChange(city); setIsLocationMenuOpen(false); }}
                                    className={`w-full px-4 py-2.5 text-left text-sm font-bold hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors ${location.label === city.label ? 'text-blue-600' : 'text-gray-700 dark:text-gray-200'}`}
                                >
                                    {city.label}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="w-px h-6 bg-gray-200 dark:bg-gray-700 mx-1"></div>

                {/* Time Range */}
                <div className="relative" ref={timeMenuRef}>
                    <button 
                        onClick={() => setIsTimeMenuOpen(!isTimeMenuOpen)}
                        className={`p-2.5 rounded-2xl flex items-center gap-2 transition-all duration-200 ${isTimeMenuOpen ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'}`}
                        title="Період"
                    >
                        <CalendarIcon className="w-5 h-5" />
                        <span className="text-xs font-black hidden sm:block">{timeRangeLabels[timeRange]}</span>
                    </button>
                    {isTimeMenuOpen && (
                        <div className="absolute bottom-full left-0 mb-3 w-40 bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-700 py-2 animate-in slide-in-from-bottom-2 duration-200">
                            {(Object.keys(timeRangeLabels) as TimeRange[]).map(range => (
                                <button
                                    key={range}
                                    onClick={() => { onTimeRangeChange(range); setIsTimeMenuOpen(false); }}
                                    className={`w-full px-4 py-2.5 text-left text-sm font-bold hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors ${timeRange === range ? 'text-blue-600' : 'text-gray-700 dark:text-gray-200'}`}
                                >
                                    {timeRangeLabels[range]}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="w-px h-6 bg-gray-200 dark:bg-gray-700 mx-1"></div>

                {/* Action Buttons */}
                <div className="flex items-center gap-1.5">
                    {zoomDomain && (
                        <button 
                            onClick={onZoomReset}
                            className="p-2.5 bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 rounded-2xl hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-all flex items-center gap-2"
                            title="Скинути масштаб"
                        >
                            <ZoomResetIcon className="w-5 h-5" />
                        </button>
                    )}
                    
                    <button 
                        onClick={onRefresh}
                        disabled={isRefreshing}
                        className={`p-2.5 rounded-2xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition-all ${isRefreshing ? 'animate-spin opacity-50' : ''}`}
                        title="Оновити дані"
                    >
                        <RefreshIcon className="w-5 h-5" />
                    </button>

                    <button 
                        onClick={() => setIsModalOpen(true)}
                        className="p-2.5 rounded-2xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition-all"
                        title="Інструкція"
                    >
                        <BookOpenIcon className="w-5 h-5" />
                    </button>
                </div>
            </div>
            <InstructionsModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
        </div>
    );
};

export default Controls;
