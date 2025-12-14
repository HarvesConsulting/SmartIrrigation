
import React, { useState, useEffect, useRef } from 'react';
import type { TimeRange, ZoomDomain } from '../App';
import { RefreshIcon } from './icons/RefreshIcon';
import { ZoomResetIcon } from './icons/ZoomResetIcon';
import { SlidersHorizontalIcon } from './icons/SlidersHorizontalIcon';
import { ChartIcon } from './icons/ChartIcon';
import { CalendarIcon } from './icons/CalendarIcon';
import { BookOpenIcon } from './icons/BookOpenIcon';
import InstructionsModal from './InstructionsModal';


interface ControlsProps {
    sensorColumns: string[];
    selectedSensors: string[];
    onSensorChange: (sensorName: string) => void;
    timeRange: TimeRange;
    onTimeRangeChange: (range: TimeRange) => void;
    isRefreshing: boolean;
    onRefresh: () => void;
    zoomDomain: ZoomDomain;
    onZoomReset: () => void;
    isLoading: boolean;
}

const timeRangeLabels: Record<TimeRange, string> = {
    '24h': 'Доба',
    '7d': 'Тиждень',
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
    isLoading
}) => {
    const [isSensorPopoverOpen, setIsSensorPopoverOpen] = useState(false);
    const [isTimeRangePopoverOpen, setIsTimeRangePopoverOpen] = useState(false);
    const [isInstructionsOpen, setIsInstructionsOpen] = useState(false);

    const sensorPopoverRef = useRef<HTMLDivElement>(null);
    const sensorButtonRef = useRef<HTMLButtonElement>(null);
    const timeRangePopoverRef = useRef<HTMLDivElement>(null);
    const timeRangeButtonRef = useRef<HTMLButtonElement>(null);

    // Закриття popover при кліку поза ним
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (
                sensorPopoverRef.current && !sensorPopoverRef.current.contains(event.target as Node) &&
                sensorButtonRef.current && !sensorButtonRef.current.contains(event.target as Node)
            ) {
                setIsSensorPopoverOpen(false);
            }
            if (
                timeRangePopoverRef.current && !timeRangePopoverRef.current.contains(event.target as Node) &&
                timeRangeButtonRef.current && !timeRangeButtonRef.current.contains(event.target as Node)
            ) {
                setIsTimeRangePopoverOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, []);

    const handleTimeRangeSelect = (range: TimeRange) => {
        onTimeRangeChange(range);
        setIsTimeRangePopoverOpen(false);
    };


    if (isLoading || sensorColumns.length === 0) {
        return null;
    }

    return (
        <>
        <div className="sticky bottom-4 z-20 w-full max-w-6xl mx-auto bg-white/80 dark:bg-gray-800/80 backdrop-blur-md rounded-2xl shadow-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            {/* Ліва частина: вибір датчиків та періоду */}
            <div className="flex flex-wrap items-center gap-4">
                {/* Кнопка вибору датчиків */}
                <div className="relative">
                    <button
                        ref={sensorButtonRef}
                        onClick={() => setIsSensorPopoverOpen(prev => !prev)}
                        className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                        <SlidersHorizontalIcon className="h-5 w-5" />
                        <span>Датчики</span>
                    </button>

                    {isSensorPopoverOpen && (
                        <div
                            ref={sensorPopoverRef}
                            className="absolute bottom-full mb-2 w-64 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl z-10 p-4"
                        >
                            <h4 className="font-bold text-gray-800 dark:text-gray-200 mb-3">Оберіть датчики</h4>
                            <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
                                {sensorColumns.map(col => (
                                    <label
                                        key={col}
                                        htmlFor={`sensor-popover-${col}`}
                                        className="w-full flex items-center gap-3 justify-start text-left px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 cursor-pointer bg-gray-100 dark:bg-gray-700/50 hover:bg-gray-200 dark:hover:bg-gray-700"
                                    >
                                        <input
                                            id={`sensor-popover-${col}`}
                                            type="checkbox"
                                            checked={selectedSensors.includes(col)}
                                            onChange={() => onSensorChange(col)}
                                            className="h-4 w-4 rounded text-blue-600 bg-gray-100 border-gray-300 focus:ring-blue-500 dark:focus:ring-blue-600 dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600 cursor-pointer"
                                        />
                                        <ChartIcon className="h-5 w-5 flex-shrink-0 text-gray-600 dark:text-gray-400" />
                                        <span className="truncate" title={col}>{col}</span>
                                    </label>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Кнопка вибору періоду */}
                 <div className="relative">
                    <button
                        ref={timeRangeButtonRef}
                        onClick={() => setIsTimeRangePopoverOpen(prev => !prev)}
                        className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                        <CalendarIcon className="h-5 w-5" />
                        <span>Період</span>
                    </button>

                     {isTimeRangePopoverOpen && (
                        <div
                            ref={timeRangePopoverRef}
                            className="absolute bottom-full mb-2 w-48 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl z-10 p-2"
                        >
                             <div className="flex flex-col gap-1">
                                {(['24h', '7d', 'all'] as TimeRange[]).map(range => (
                                    <button
                                        key={range}
                                        onClick={() => handleTimeRangeSelect(range)}
                                        className={`w-full text-left px-3 py-1.5 text-sm font-semibold rounded-md transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-gray-800 focus:ring-blue-500 ${
                                            timeRange === range
                                            ? 'bg-blue-50 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400'
                                            : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700/60'
                                        }`}
                                    >
                                        {timeRangeLabels[range]}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Права частина: дії */}
            <div className="flex items-center gap-2">
                <button
                    onClick={() => setIsInstructionsOpen(true)}
                    className="p-2.5 rounded-lg bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    aria-label="Інструкція"
                    title="Інструкція"
                >
                    <BookOpenIcon className="h-5 w-5" />
                </button>
                {zoomDomain && (
                    <button
                        onClick={onZoomReset}
                        className="p-2.5 rounded-lg bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        aria-label="Скинути масштаб"
                        title="Скинути масштаб"
                    >
                        <ZoomResetIcon className="h-5 w-5" />
                    </button>
                )}
                <button
                    onClick={onRefresh}
                    disabled={isRefreshing}
                    className="p-2.5 rounded-lg bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                    aria-label="Оновити дані"
                    title="Оновити дані"
                >
                    <RefreshIcon className={`h-5 w-5 ${isRefreshing ? 'animate-spin' : ''}`} />
                </button>
            </div>
        </div>
        
        <InstructionsModal isOpen={isInstructionsOpen} onClose={() => setIsInstructionsOpen(false)} />
        </>
    );
};

export default Controls;
