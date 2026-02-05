
import React, { useState, useEffect, useRef } from 'react';
import type { TimeRange, ZoomDomain, LocationState } from '../App';
import { RefreshIcon } from './icons/RefreshIcon';
import { ZoomResetIcon } from './icons/ZoomResetIcon';
import { SlidersHorizontalIcon } from './icons/SlidersHorizontalIcon';
import { ChartIcon } from './icons/ChartIcon';
import { CalendarIcon } from './icons/CalendarIcon';
import { BookOpenIcon } from './icons/BookOpenIcon';
import { SproutIcon } from './icons/SproutIcon';
import { MaximizeIcon } from './icons/MaximizeIcon';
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
    selectedSoilId: string;
    onSoilChange: (soilId: string) => void;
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
  { label: 'Херсон', lat: 46.6354, lon: 32.6169 },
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
    timeRange,
    onTimeRangeChange,
    isRefreshing,
    onRefresh,
    zoomDomain,
    onZoomReset,
    selectedSoilId,
    onSoilChange,
    location,
    onLocationChange
}) => {
    const [isSensorMenuOpen, setIsSensorMenuOpen] = useState(false);
    const [isTimeMenuOpen, setIsTimeMenuOpen] = useState(false);
    const [isSoilMenuOpen, setIsSoilMenuOpen] = useState(false);
    const [isLocationMenuOpen, setIsLocationMenuOpen] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    
    const sensorMenuRef = useRef<HTMLDivElement>(null);
    const timeMenuRef = useRef<HTMLDivElement>(null);
    const soilMenuRef = useRef<HTMLDivElement>(null);
    const locationMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (sensorMenuRef.current && !sensorMenuRef.current.contains(event.target as Node)) setIsSensorMenuOpen(false);
            if (timeMenuRef.current && !timeMenuRef.current.contains(event.target as Node)) setIsTimeMenuOpen(false);
            if (soilMenuRef.current && !soilMenuRef.current.contains(event.target as Node)) setIsSoilMenuOpen(false);
            if (locationMenuRef.current && !locationMenuRef.current.contains(event.target as Node)) setIsLocationMenuOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const selectedSoilName = SOIL_TYPES.find(s => s.id === selectedSoilId)?.name || 'Ґрунт';

    return (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 w-full max-w-fit px-4">
            <div className="bg-white/80 dark:bg-gray-900/80 backdrop-blur-xl p-2 rounded-3xl shadow-2xl border border-white/20 dark:border-gray-800 flex items-center gap-1.5 ring-1 ring-black/5">
                
                {/* Sensors Selector */}
                <div className="relative" ref={sensorMenuRef}>
                    <button 
                        onClick={() => setIsSensorMenuOpen(!isSensorMenuOpen)}
                        className={`p-2.5 rounded-2xl flex items-center gap-2 transition-all duration-200 ${isSensorMenuOpen ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'}`}
                        title="Вибір датчиків"
                    >
                        <ChartIcon className="w-5 h-5" />
                        <span className="text-xs font-black hidden sm:block">Датчики</span>
                        {selectedSensors.length > 0 && (
                             <span className={`text-[10px] font-bold px-1.5 rounded-full ${isSensorMenuOpen ? 'bg-white text-blue-600' : 'bg-blue-600 text-white'}`}>
                                {selectedSensors.length}
                             </span>
                        )}
                    </button>
                    {isSensorMenuOpen && (
                        <div className="absolute bottom-full left-0 mb-3 w-56 bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-700 py-2 animate-in slide-in-from-bottom-2 duration-200 overflow-hidden">
                            <div className="max-h-60 overflow-y-auto custom-scrollbar">
                                {sensorColumns.map(sensor => (
                                    <button
                                        key={sensor}
                                        onClick={() => onSensorChange(sensor)}
                                        className="w-full px-4 py-2.5 text-left text-sm flex items-center gap-3 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                                    >
                                        <div className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${selectedSensors.includes(sensor) ? 'bg-blue-600 border-blue-600' : 'border-gray-300 dark:border-gray-600'}`}>
                                            {selectedSensors.includes(sensor) && <div className="w-1.5 h-1.5 bg-white rounded-full"></div>}
                                        </div>
                                        <span className={`font-bold truncate ${selectedSensors.includes(sensor) ? 'text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400'}`}>
                                            {sensor}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                <div className="w-px h-6 bg-gray-200 dark:bg-gray-700 mx-1"></div>

                {/* Soil Selector */}
                <div className="relative" ref={soilMenuRef}>
                    <button 
                        onClick={() => setIsSoilMenuOpen(!isSoilMenuOpen)}
                        className={`p-2.5 rounded-2xl flex items-center gap-2 transition-all duration-200 ${isSoilMenuOpen ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30' : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'}`}
                        title="Тип ґрунту"
                    >
                        <SproutIcon className="w-5 h-5" />
                        <span className="text-xs font-black hidden sm:block truncate max-w-[100px]">{selectedSoilName.split('(')[0]}</span>
                    </button>
                    {isSoilMenuOpen && (
                        <div className="absolute bottom-full left-0 mb-3 w-72 bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-700 py-2 animate-in slide-in-from-bottom-2 duration-200">
                            <div className="max-h-64 overflow-y-auto custom-scrollbar">
                                {SOIL_TYPES.map(soil => (
                                    <button
                                        key={soil.id}
                                        onClick={() => { onSoilChange(soil.id); setIsSoilMenuOpen(false); }}
                                        className={`w-full px-4 py-2.5 text-left text-xs flex flex-col gap-0.5 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors ${selectedSoilId === soil.id ? 'bg-blue-50 dark:bg-blue-900/20' : ''}`}
                                    >
                                        <span className={`font-black uppercase tracking-wider ${selectedSoilId === soil.id ? 'text-blue-600 dark:text-blue-400' : 'text-gray-700 dark:text-gray-200'}`}>
                                            {soil.name}
                                        </span>
                                        <span className="text-[10px] text-gray-400 font-bold">
                                            FC: {soil.thresholds.fc}% | SAT: {soil.thresholds.sat}%
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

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
                            <div className="px-3 py-2 border-b border-gray-100 dark:border-gray-700">
                                <p className="text-[10px] font-black uppercase text-gray-400">Прогноз ET0 для:</p>
                            </div>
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
                            <span className="text-xs font-black hidden lg:block">Скидання</span>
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
