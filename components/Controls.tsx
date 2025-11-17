import React, { useState, useEffect, useRef } from 'react';
import type { TimeRange, ZoomDomain } from '../App';
import { RefreshIcon } from './icons/RefreshIcon';
import { ZoomResetIcon } from './icons/ZoomResetIcon';
import { SlidersHorizontalIcon } from './icons/SlidersHorizontalIcon';
import { ChartIcon } from './icons/ChartIcon';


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
    const popoverRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);

    // Закриття popover при кліку поза ним
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (
                popoverRef.current &&
                !popoverRef.current.contains(event.target as Node) &&
                buttonRef.current &&
                !buttonRef.current.contains(event.target as Node)
            ) {
                setIsSensorPopoverOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, []);

    if (isLoading || sensorColumns.length === 0) {
        return null; // Не показувати панель керування під час початкового завантаження або якщо немає даних
    }

    return (
        <div className="w-full bg-white dark:bg-gray-800 rounded-2xl shadow-2xl p-4 mt-8 flex flex-wrap items-center justify-between gap-4">
            {/* Ліва частина: вибір датчиків та періоду */}
            <div className="flex flex-wrap items-center gap-4">
                {/* Кнопка вибору датчиків */}
                <div className="relative">
                    <button
                        ref={buttonRef}
                        onClick={() => setIsSensorPopoverOpen(!isSensorPopoverOpen)}
                        className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                        <SlidersHorizontalIcon className="h-5 w-5" />
                        <span>Датчики ({selectedSensors.length})</span>
                    </button>

                    {/* Спливаюче вікно вибору датчиків */}
                    {isSensorPopoverOpen && (
                        <div
                            ref={popoverRef}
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

                {/* Вибір періоду */}
                <div className="flex justify-center bg-gray-100 dark:bg-gray-900/50 p-1 rounded-lg">
                    {(['24h', '7d', 'all'] as TimeRange[]).map(range => (
                        <button
                            key={range}
                            onClick={() => onTimeRangeChange(range)}
                            className={`flex-1 px-3 py-1.5 text-sm font-semibold rounded-md transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-gray-100 dark:focus:ring-offset-gray-800 focus:ring-blue-500 ${timeRange === range
                                ? 'bg-white dark:bg-gray-700 text-blue-600 dark:text-blue-400 shadow'
                                : 'text-gray-600 dark:text-gray-300 hover:bg-white/60 dark:hover:bg-gray-700/60'
                                }`}
                        >
                            {range === '24h' ? 'Доба' : range === '7d' ? 'Тиждень' : 'Весь час'}
                        </button>
                    ))}
                </div>
            </div>

            {/* Права частина: дії */}
            <div className="flex items-center gap-2">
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
    );
};

export default Controls;
