
import React from 'react';
import type { MultiSensorChartDataPoint, SoilThresholds } from '../types';
import { getZoneInfo } from '../utils/zoneHelper';

interface CurrentStatusProps {
    lastUpdated: Date | null;
    latestDataPoint: MultiSensorChartDataPoint | null;
    activeSensors: string[];    // Ті що на графіку
    displaySensors: string[];   // Всі доступні для кліку
    colors: string[];
    soilThresholds: SoilThresholds;
    onSensorFocus?: (sensorName: string) => void;
}

const CurrentStatus: React.FC<CurrentStatusProps> = ({ 
    lastUpdated, 
    latestDataPoint, 
    activeSensors, 
    displaySensors,
    colors, 
    soilThresholds,
    onSensorFocus 
}) => {
    if (!latestDataPoint) return null;

    return (
        <div className="w-full bg-white dark:bg-gray-800 p-3 rounded-2xl shadow-lg flex flex-wrap justify-between items-center gap-4 border-l-4 border-gray-200 dark:border-gray-700 transition-all duration-300 hover:shadow-xl h-full">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
                {displaySensors.map((sensor, index) => {
                    const value = latestDataPoint[sensor];
                    // Якщо даних немає безпосередньо в point, спробуємо знайти в оригінальних даних, якщо вони передані
                    if (typeof value !== 'number') return null;
                    
                    const zone = getZoneInfo(value, soilThresholds);
                    const color = colors[index % colors.length];
                    const isActive = activeSensors.includes(sensor);

                    return (
                        <button 
                            key={sensor} 
                            onClick={() => onSensorFocus?.(sensor)}
                            className={`flex items-center gap-3 text-left group transition-all duration-200 p-1.5 rounded-xl ${isActive ? 'bg-blue-50 dark:bg-blue-900/20' : 'hover:bg-gray-50 dark:hover:bg-gray-700/30'}`}
                        >
                            <div className={`w-1.5 h-8 rounded-full flex-shrink-0 transition-transform ${isActive ? 'scale-y-110 shadow-[0_0_8px] shadow-blue-500/50' : 'opacity-40 group-hover:opacity-100'}`} style={{ backgroundColor: color }}></div>
                            <div className="flex flex-col">
                                <p className={`text-[9px] font-black uppercase tracking-widest leading-none mb-1 truncate max-w-[120px] ${isActive ? 'text-blue-600' : 'text-gray-500'}`} title={sensor}>
                                    {sensor}
                                </p>
                                <div className="flex items-baseline gap-1.5">
                                    <p className={`text-2xl font-black leading-none tracking-tight ${isActive ? 'text-gray-900 dark:text-gray-100' : 'text-gray-400 dark:text-gray-600'}`}>{value.toFixed(1)}%</p>
                                    <p className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${isActive ? 'bg-white dark:bg-gray-700 shadow-sm' : 'bg-gray-50 dark:bg-gray-700/50 opacity-50'} ${zone.color}`}>{zone.name}</p>
                                </div>
                            </div>
                        </button>
                    );
                })}
            </div>
            
            {lastUpdated && (
                <div className="text-right flex-shrink-0 pl-6 md:border-l border-gray-100 dark:border-gray-700 min-w-[120px]">
                    <p className="text-[9px] text-gray-500 dark:text-gray-400 font-black uppercase tracking-widest leading-none mb-1">Оновлено</p>
                    <p className="text-xs font-bold text-gray-700 dark:text-gray-300 whitespace-nowrap">
                        {lastUpdated.toLocaleString('uk-UA', {
                            day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
                        })}
                    </p>
                </div>
            )}
        </div>
    );
};

export default CurrentStatus;
