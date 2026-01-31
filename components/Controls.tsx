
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
    '24h': 'Доба',
    '7d': 'Тиждень',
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
    isLoading,
    selectedSoilId,
    onSoilChange,
    location,
    onLocationChange
}) => {
    const [isSensorPopoverOpen, setIsSensorPopoverOpen] = useState(false);
    const [isTimeRangePopoverOpen, setIsTimeRangePopoverOpen] = useState(false);
    const [isSoilPopoverOpen, setIsSoilPopoverOpen] = useState(false);
    const [isLocationPopoverOpen, setIsLocationPopoverOpen] = useState(false);
    const [isInstructionsOpen, setIsInstructionsOpen] = useState(false);

    const sensorPopoverRef = useRef<HTMLDivElement>(null);
    const timeRangePopoverRef = useRef<HTMLDivElement>(null);
    const soilPopoverRef = useRef<HTMLDivElement>(null);
    const locationPopoverRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;
            if (sensorPopoverRef.current && !sensorPopoverRef.current.contains(target)) setIsSensorPopoverOpen(false);
            if (timeRangePopoverRef.current && !timeRangePopoverRef.current.contains(target)) setIsTimeRangePopoverOpen(false);
            if (soilPopoverRef.current && !soilPopoverRef.current.contains(target)) setIsSoilPopoverOpen(false);
            if (locationPopoverRef.current && !locationPopoverRef.current.contains(target)) setIsLocationPopoverOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen();
        } else {
            document.exitFullscreen();
        }
    };

    const handleUseCurrentLocation = () => {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition((pos) => {
          onLocationChange({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            label: 'Ваша позиція'
          });
          setIsLocationPopoverOpen(false);
        });
      }
    };

    if (isLoading || sensorColumns.length === 0) return null;

    return (
        <>
        <div className="sticky bottom-4 z-20 w-full max-w-6xl mx-auto bg-white/80 dark:bg-gray-800/80 backdrop-blur-md rounded-2xl shadow-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2 md:gap-4">
                {/* Датчики */}
                <div className="relative" ref={sensorPopoverRef}>
                    <button onClick={() => setIsSensorPopoverOpen(!isSensorPopoverOpen)} className="flex items-center gap-2 px-3 py-2 text-sm font-semibold bg-gray-100 dark:bg-gray-700 rounded-lg">
                        <SlidersHorizontalIcon className="h-5 w-5" /><span className="hidden sm:inline">Датчики</span>
                    </button>
                    {isSensorPopoverOpen && (
                        <div className="absolute bottom-full mb-2 w-64 bg-white dark:bg-gray-800 border dark:border-gray-700 rounded-lg shadow-xl p-4">
                            <div className="flex items-center justify-between mb-3">
                                <h4 className="font-bold text-sm">Оберіть датчики</h4>
                                <div className="flex gap-2">
                                    <button 
                                        onClick={onSelectAllSensors}
                                        className="text-[10px] font-black uppercase text-blue-600 dark:text-blue-400 hover:opacity-70 transition-opacity"
                                    >
                                        Всі
                                    </button>
                                    <button 
                                        onClick={onClearSensors}
                                        className="text-[10px] font-black uppercase text-red-600 dark:text-red-400 hover:opacity-70 transition-opacity"
                                    >
                                        Очистити
                                    </button>
                                </div>
                            </div>
                            <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
                                {sensorColumns.map(col => (
                                    <label key={col} className="flex items-center gap-3 px-3 py-2 text-sm bg-gray-100 dark:bg-gray-700/50 rounded-lg cursor-pointer">
                                        <input type="checkbox" checked={selectedSensors.includes(col)} onChange={() => onSensorChange(col)} className="h-4 w-4 rounded" />
                                        <span className="truncate">{col}</span>
                                    </label>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Ґрунт */}
                <div className="relative" ref={soilPopoverRef}>
                    <button onClick={() => setIsSoilPopoverOpen(!isSoilPopoverOpen)} className="flex items-center gap-2 px-3 py-2 text-sm font-semibold bg-gray-100 dark:bg-gray-700 rounded-lg">
                        <SproutIcon className="h-5 w-5 text-green-600" /><span className="hidden sm:inline">Ґрунт</span>
                    </button>
                    {isSoilPopoverOpen && (
                        <div className="absolute bottom-full mb-2 w-72 bg-white dark:bg-gray-800 border dark:border-gray-700 rounded-lg shadow-xl p-2">
                            <div className="flex flex-col gap-1 max-h-80 overflow-y-auto">
                                {SOIL_TYPES.map(soil => (
                                    <button key={soil.id} onClick={() => { onSoilChange(soil.id); setIsSoilPopoverOpen(false); }} className={`w-full text-left px-3 py-2 text-xs font-semibold rounded-md ${selectedSoilId === soil.id ? 'bg-green-50 dark:bg-green-900/40' : 'hover:bg-gray-100 dark:hover:bg-gray-700/60'}`}>
                                        {soil.name}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Локація */}
                <div className="relative" ref={locationPopoverRef}>
                    <button onClick={() => setIsLocationPopoverOpen(!isLocationPopoverOpen)} className="flex items-center gap-2 px-3 py-2 text-sm font-semibold bg-gray-100 dark:bg-gray-700 rounded-lg">
                        <MapPinIcon className="h-5 w-5 text-red-500" /><span className="hidden sm:inline">Локація</span>
                    </button>
                    {isLocationPopoverOpen && (
                        <div className="absolute bottom-full mb-2 w-48 bg-white dark:bg-gray-800 border dark:border-gray-700 rounded-lg shadow-xl p-2">
                            <button onClick={handleUseCurrentLocation} className="w-full text-left px-3 py-2 text-sm font-bold text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-md mb-2">
                                📍 Де я зараз?
                            </button>
                            <div className="border-t dark:border-gray-700 pt-1 flex flex-col gap-1 max-h-60 overflow-y-auto">
                                {UKRAINE_CITIES.map(city => (
                                    <button key={city.label} onClick={() => { onLocationChange(city); setIsLocationPopoverOpen(false); }} className={`w-full text-left px-3 py-1.5 text-sm rounded-md hover:bg-gray-100 dark:hover:bg-gray-700 ${location.label === city.label ? 'bg-gray-200 dark:bg-gray-600' : ''}`}>
                                        {city.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Період */}
                <div className="relative" ref={timeRangePopoverRef}>
                    <button onClick={() => setIsTimeRangePopoverOpen(!isTimeRangePopoverOpen)} className="flex items-center gap-2 px-3 py-2 text-sm font-semibold bg-gray-100 dark:bg-gray-700 rounded-lg">
                        <CalendarIcon className="h-5 w-5" /><span className="hidden sm:inline">Період</span>
                    </button>
                    {isTimeRangePopoverOpen && (
                        <div className="absolute bottom-full mb-2 w-48 bg-white dark:bg-gray-800 border dark:border-gray-700 rounded-lg shadow-xl p-2">
                             <div className="flex flex-col gap-1">
                                {(['24h', '7d', 'all'] as TimeRange[]).map(range => (
                                    <button key={range} onClick={() => { onTimeRangeChange(range); setIsTimeRangePopoverOpen(false); }} className={`w-full text-left px-3 py-1.5 text-sm rounded-md ${timeRange === range ? 'bg-blue-50 dark:bg-blue-900/50' : 'hover:bg-gray-100 dark:hover:bg-gray-700/60'}`}>
                                        {timeRangeLabels[range]}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            <div className="flex items-center gap-2">
                <button onClick={toggleFullscreen} className="p-2 rounded-lg bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600">
                    <MaximizeIcon className="h-5 w-5" />
                </button>
                <button onClick={() => setIsInstructionsOpen(true)} className="p-2 rounded-lg bg-gray-200 dark:bg-gray-700">
                    <BookOpenIcon className="h-5 w-5" />
                </button>
                {zoomDomain && (
                    <button onClick={onZoomReset} className="p-2 rounded-lg bg-gray-200 dark:bg-gray-700">
                        <ZoomResetIcon className="h-5 w-5" />
                    </button>
                )}
                <button onClick={onRefresh} disabled={isRefreshing} className="p-2 rounded-lg bg-gray-200 dark:bg-gray-700">
                    <RefreshIcon className={`h-5 w-5 ${isRefreshing ? 'animate-spin' : ''}`} />
                </button>
            </div>
        </div>
        <InstructionsModal isOpen={isInstructionsOpen} onClose={() => setIsInstructionsOpen(false)} />
        </>
    );
};

export default Controls;
