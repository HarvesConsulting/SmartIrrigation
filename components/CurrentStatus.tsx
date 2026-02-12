
import React from 'react';
import type { MultiSensorChartDataPoint } from '../types';
import { getZoneInfo } from '../utils/zoneHelper';
import { SOIL_TYPES } from '../constants/soilTypes';

interface CurrentStatusProps {
    lastUpdated: Date | null;
    latestDataPoint: MultiSensorChartDataPoint | null;
    lastPoints: MultiSensorChartDataPoint[]; 
    activeSensors: string[];    
    displaySensors: string[];   
    colors: string[];
    sensorSoils: Record<string, string>;
    staleSensors?: Set<string>;
    offlineSensors?: Set<string>;
    onSensorFocus?: (sensorName: string) => void;
    onResetView?: () => void;
}

const AlertIcon = () => (
    <div className="absolute -top-1 -right-1 w-5 h-5 bg-amber-400 rounded-full flex items-center justify-center shadow-lg border-2 border-white dark:border-gray-800 animate-bounce">
        <span className="text-white font-black text-[10px]">!</span>
    </div>
);

const ErrorIcon = () => (
    <div className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 rounded-full flex items-center justify-center shadow-lg border-2 border-white dark:border-gray-800">
        <span className="text-white font-black text-[10px]">?</span>
    </div>
);

const TrendIndicator: React.FC<{ current: number, previous: number, color: string, isAir: boolean }> = ({ current, previous, color, isAir }) => {
    if (isAir) {
        return (
            <div className="flex flex-col items-center justify-center w-6 h-11 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0 border border-red-200 dark:border-red-900/30">
                <span className="text-[14px]" title="Датчик у повітрі">💨</span>
            </div>
        );
    }

    const diff = current - previous;
    const absDiff = Math.abs(diff);
    
    // Якщо зміна занадто мала, показуємо стабільну смужку
    if (absDiff < 0.1) {
        return <div className={`w-1.5 h-11 rounded-full ${color} opacity-40 shrink-0`}></div>;
    }

    const isUp = diff > 0;
    const isDouble = absDiff >= 10;

    return (
        <div className="flex flex-col items-center justify-center w-4 h-11 shrink-0 gap-0.5">
            <svg 
                viewBox="0 0 24 24" 
                className={`w-4 h-4 transition-all duration-500 ${isUp ? 'text-blue-500' : 'text-amber-600 rotate-180'}`} 
                fill="none" 
                stroke="currentColor" 
                strokeWidth="4" 
                strokeLinecap="round" 
                strokeLinejoin="round"
            >
                <path d="m18 15-6-6-6 6"/>
            </svg>
            {isDouble && (
                <svg 
                    viewBox="0 0 24 24" 
                    className={`w-4 h-4 -mt-3 transition-all duration-500 ${isUp ? 'text-blue-500' : 'text-amber-600 rotate-180'}`} 
                    fill="none" 
                    stroke="currentColor" 
                    strokeWidth="4" 
                    strokeLinecap="round" 
                    strokeLinejoin="round"
                >
                    <path d="m18 15-6-6-6 6"/>
                </svg>
            )}
        </div>
    );
};

const CurrentStatus: React.FC<CurrentStatusProps> = ({ 
    latestDataPoint, 
    lastPoints,
    activeSensors, 
    displaySensors,
    sensorSoils,
    staleSensors,
    offlineSensors,
    onSensorFocus,
    onResetView
}) => {
    if (!latestDataPoint || lastPoints.length < 2) return null;

    const allSelected = activeSensors.length === displaySensors.length;
    const prevDataPoint = lastPoints[lastPoints.length - 2];

    return (
        <div className="w-full relative group">
            <div className="absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-gray-50 dark:from-gray-950 to-transparent z-10 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity"></div>
            <div className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-gray-50 dark:from-gray-950 to-transparent z-10 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity"></div>

            <div className="w-full flex items-center gap-2 px-4 overflow-x-auto no-scrollbar py-3.5 snap-x snap-mandatory">
                {!allSelected && (
                    <button 
                        onClick={onResetView}
                        className="flex-shrink-0 p-2.5 rounded-xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white transition-all shadow-md active:scale-90"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
                    </button>
                )}

                {displaySensors.map((sensor) => {
                    const value = Number(latestDataPoint[sensor]);
                    const prevValue = Number(prevDataPoint[sensor]);
                    if (isNaN(value)) return null;
                    
                    const isOffline = offlineSensors?.has(sensor);
                    const isStale = staleSensors?.has(sensor);
                    const soilId = sensorSoils[sensor] || SOIL_TYPES[0].id;
                    const soil = SOIL_TYPES.find(s => s.id === soilId) || SOIL_TYPES[0];
                    const zone = getZoneInfo(value, soil.thresholds);
                    const isActive = activeSensors.includes(sensor);
                    
                    // Логіка "Датчик у повітрі"
                    // Якщо зараз дуже сухо (близько до 0), а було на 10% більше
                    const isAir = !isOffline && !isStale && (value < 2 && (prevValue - value) >= 10);

                    const colorMap: Record<string, string> = {
                        'Сухо': 'bg-red-500',
                        'Вол. зав\'ядання': 'bg-amber-500',
                        'Оптимум': 'bg-green-500',
                        'Волого': 'bg-blue-500',
                        'Перезвол.': 'bg-blue-700'
                    };
                    const bgMap: Record<string, string> = {
                        'Сухо': 'bg-red-50 dark:bg-red-900/20',
                        'Вол. зав\'ядання': 'bg-amber-50 dark:bg-amber-900/20',
                        'Оптимум': 'bg-green-50 dark:bg-green-900/20',
                        'Волого': 'bg-blue-50 dark:bg-blue-900/20',
                        'Перезвол.': 'bg-blue-50 dark:bg-blue-900/20'
                    };
                    
                    const barColor = (isOffline || isStale) ? 'bg-gray-400' : (colorMap[zone.name] || 'bg-gray-300');
                    const badgeBg = bgMap[zone.name] || 'bg-gray-100';
                    const isCritical = zone.name === 'Сухо' || zone.name === 'Вол. зав\'ядання';

                    return (
                        <button 
                            key={sensor} 
                            onClick={() => onSensorFocus?.(sensor)}
                            className={`flex-shrink-0 snap-center relative flex items-center gap-3 px-4 py-2.5 rounded-[1.25rem] transition-all duration-300 min-w-[170px] sm:min-w-[195px] border ${
                                isActive 
                                ? 'bg-white dark:bg-gray-800 shadow-[0_10px_25px_-5px_rgba(0,0,0,0.1)] border-blue-50 dark:border-gray-700 scale-105 z-20' 
                                : 'bg-white/40 dark:bg-gray-900/40 opacity-50 hover:opacity-100 border-transparent'
                            }`}
                        >
                            {isActive && ((isOffline || isStale) ? <ErrorIcon /> : isCritical && <AlertIcon />)}

                            {/* Trend Indicator replaces the static bar */}
                            {!isOffline && !isStale ? (
                                <TrendIndicator 
                                    current={value} 
                                    previous={prevValue} 
                                    color={barColor} 
                                    isAir={isAir} 
                                />
                            ) : (
                                <div className={`w-1.5 h-11 rounded-full ${barColor} animate-pulse shrink-0`}></div>
                            )}
                            
                            <div className="flex flex-col items-start gap-0 overflow-hidden ml-1">
                                <span className={`text-[11px] sm:text-[13px] font-black uppercase tracking-tighter ${(isOffline || isStale) ? 'text-gray-400' : 'text-blue-600'}`}>
                                    {sensor.replace('Датчик вологості ', '№ ')}
                                </span>
                                
                                <div className="flex items-center gap-2">
                                    <div className="flex items-baseline gap-0.5">
                                        {isOffline ? (
                                            <span className="text-lg sm:text-xl font-black text-gray-500 dark:text-gray-400 leading-none tracking-tighter uppercase">
                                                не в мережі
                                            </span>
                                        ) : isStale ? (
                                            <span className="text-lg sm:text-xl font-black text-red-500 dark:text-red-400 leading-none tracking-tighter uppercase">
                                                не працює
                                            </span>
                                        ) : isAir ? (
                                            <span className="text-lg sm:text-xl font-black text-red-600 dark:text-red-500 leading-none tracking-tighter uppercase">
                                                у повітрі
                                            </span>
                                        ) : (
                                            <>
                                                <span className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white leading-none tracking-tighter">
                                                    {value.toFixed(1)}
                                                </span>
                                                <span className="text-sm sm:text-base font-black text-gray-900 dark:text-white">%</span>
                                            </>
                                        )}
                                    </div>

                                    {(!isStale && !isOffline && !isAir) && (
                                        <div className={`px-2 py-0.5 rounded-lg ${badgeBg} whitespace-nowrap overflow-hidden`}>
                                            <span className={`text-[8px] sm:text-[9px] font-black uppercase tracking-tight ${zone.color}`}>
                                                {zone.name}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </button>
                    );
                })}

                <div className="flex-shrink-0 w-6 h-full"></div>
            </div>
        </div>
    );
};

export default CurrentStatus;
