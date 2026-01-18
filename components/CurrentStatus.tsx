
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
        <div className="w-full bg-white dark:bg-gray-800 p-4 rounded-2xl shadow-lg flex flex-wrap justify-between items-center gap-4">
            <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
                {selectedSensors.map((sensor, index) => {
                    const value = latestDataPoint[sensor];
                    if (typeof value !== 'number') {
                        return null;
                    }
                    const zone = getZoneInfo(value, soilThresholds);
                    const color = colors[index % colors.length];

                    return (
                        <div key={sensor} className="flex items-center gap-3">
                            <span className="h-3 w-3 rounded-full flex-shrink-0" style={{ backgroundColor: color }}></span>
                            <div>
                                <p className="text-sm text-gray-500 dark:text-gray-400 font-medium truncate" title={sensor}>{sensor}</p>
                                <div className="flex items-baseline gap-2">
                                    <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">{value.toFixed(1)}%</p>
                                    <p className={`text-sm font-semibold ${zone.color}`}>{zone.name}</p>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
            
            {lastUpdated && (
                <div className="text-right flex-shrink-0">
                    <p className="text-xs text-gray-500 dark:text-gray-400">Останнє оновлення:</p>
                    <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                        {lastUpdated.toLocaleString('uk-UA', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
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
