
import React from 'react';
import type { MultiSensorChartDataPoint, SoilThresholds } from '../types';
import { getZoneInfo } from '../utils/zoneHelper';

interface CurrentStatusProps {
    lastUpdated: Date | null;
    latestDataPoint: MultiSensorChartDataPoint | null;
    selectedSensors: string[];
    colors: string[];
    soilThresholds: SoilThresholds;
}

const CurrentStatus: React.FC<CurrentStatusProps> = ({ lastUpdated, latestDataPoint, selectedSensors, colors, soilThresholds }) => {
    if (!latestDataPoint) {
        return null;
    }

    return (
        <div className="w-full bg-white dark:bg-gray-800 p-3 rounded-2xl shadow-lg flex flex-wrap justify-between items-center gap-4 border-l-4 border-gray-200 dark:border-gray-700 transition-all duration-300 hover:shadow-xl h-full">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
                {selectedSensors.map((sensor, index) => {
                    const value = latestDataPoint[sensor];
                    if (typeof value !== 'number') {
                        return null;
                    }
                    const zone = getZoneInfo(value, soilThresholds);
                    const color = colors[index % colors.length];

                    return (
                        <div key={sensor} className="flex items-center gap-3">
                            <div className="w-1.5 h-8 rounded-full flex-shrink-0" style={{ backgroundColor: color }}></div>
                            <div className="flex flex-col">
                                <p className="text-[9px] text-gray-500 dark:text-gray-400 font-black uppercase tracking-widest leading-none mb-1 truncate max-w-[120px]" title={sensor}>
                                    {sensor}
                                </p>
                                <div className="flex items-baseline gap-1.5">
                                    <p className="text-2xl font-black text-gray-900 dark:text-gray-100 leading-none tracking-tight">{value.toFixed(1)}%</p>
                                    <p className={`text-[10px] font-bold px-1.5 py-0.5 rounded bg-gray-50 dark:bg-gray-700/50 ${zone.color}`}>{zone.name}</p>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
            
            {lastUpdated && (
                <div className="text-right flex-shrink-0 pl-6 md:border-l border-gray-100 dark:border-gray-700 min-w-[120px]">
                    <p className="text-[9px] text-gray-500 dark:text-gray-400 font-black uppercase tracking-widest leading-none mb-1">Оновлено</p>
                    <p className="text-xs font-bold text-gray-700 dark:text-gray-300 whitespace-nowrap">
                        {lastUpdated.toLocaleString('uk-UA', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                        })}
                    </p>
                </div>
            )}
        </div>
    );
};

export default CurrentStatus;
