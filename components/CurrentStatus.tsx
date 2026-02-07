
import React from 'react';
import type { MultiSensorChartDataPoint, SoilThresholds } from '../types';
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
    onSensorFocus?: (sensorName: string) => void;
    onResetView?: () => void;
}

type TrendType = 'up' | 'down' | 'double-up' | 'double-down' | 'stable';

const DryAlertIcon = () => (
    <div className="animate-bounce drop-shadow-md flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 bg-red-600 text-white rounded-full text-[10px] sm:text-xs font-black ring-2 ring-white dark:ring-gray-800" title="Дуже сухо!">
        !
    </div>
);

const WiltingAlertIcon = () => (
    <div className="animate-bounce drop-shadow-md flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 bg-amber-400 text-white rounded-full text-[10px] sm:text-xs font-black ring-2 ring-white dark:ring-gray-800" title="Хочу пити!">
        !
    </div>
);

const DiverIcon = () => (
    <div className="animate-[float_2s_ease-in-out_infinite] drop-shadow-md text-base sm:text-xl" title="Забагато води!">
        🤿
    </div>
);

const TrendIcon: React.FC<{ trend: TrendType; color: string; isActive: boolean }> = ({ trend, color, isActive }) => {
    const opacityClass = isActive ? 'opacity-100' : 'opacity-40 group-hover:opacity-80';
    const shadowClass = isActive ? 'drop-shadow-[0_0_3px_rgba(59,130,246,0.5)]' : '';
    const baseClass = `w-3 h-3 sm:w-5 sm:h-5 transition-all duration-300 ${opacityClass} ${shadowClass}`;

    if (trend === 'up' || trend === 'double-up') {
        const isDouble = trend === 'double-up';
        return (
            <svg 
                xmlns="http://www.w3.org/2000/svg" 
                width="24" height="24" 
                viewBox="0 0 24 24" 
                fill="none" 
                stroke={color} 
                strokeWidth="4" 
                strokeLinecap="round" 
                strokeLinejoin="round" 
                className={`${baseClass} ${isActive ? 'translate-y-[-2px]' : ''}`}
            >
                {isDouble ? (
                    <>
                        <path d="m5 10 7-7 7 7" />
                        <path d="m5 18 7-7 7 7" />
                    </>
                ) : (
                    <>
                        <path d="m5 12 7-7 7 7" />
                        <path d="M12 19V5" />
                    </>
                )}
            </svg>
        );
    }
    if (trend === 'down' || trend === 'double-down') {
        const isDouble = trend === 'double-down';
        return (
            <svg 
                xmlns="http://www.w3.org/2000/svg" 
                width="24" height="24" 
                viewBox="0 0 24 24" 
                fill="none" 
                stroke={color} 
                strokeWidth="4" 
                strokeLinecap="round" 
                strokeLinejoin="round" 
                className={`${baseClass} ${isActive ? 'translate-y-[2px]' : ''}`}
            >
                {isDouble ? (
                    <>
                        <path d="m19 14-7 7-7-7" />
                        <path d="m19 6-7 7-7-7" />
                    </>
                ) : (
                    <>
                        <path d="m19 12-7 7-7-7" />
                        <path d="M12 19V5" />
                    </>
                )}
            </svg>
        );
    }
    return (
        <div 
            className={`w-0.5 sm:w-1.5 h-4 sm:h-8 rounded-full flex-shrink-0 transition-transform ${isActive ? 'scale-y-110 shadow-[0_0_8px] shadow-blue-500/50' : 'opacity-40 group-hover:opacity-100'}`} 
            style={{ backgroundColor: color }}
        ></div>
    );
};

const CurrentStatus: React.FC<CurrentStatusProps> = ({ 
    lastUpdated, 
    latestDataPoint, 
    lastPoints,
    activeSensors, 
    displaySensors,
    colors, 
    sensorSoils,
    onSensorFocus,
    onResetView
}) => {
    if (!latestDataPoint) return null;

    const allSelected = activeSensors.length === displaySensors.length;

    return (
        <div className="w-full bg-white dark:bg-gray-800 p-1.5 sm:p-3 rounded-2xl shadow-lg flex flex-row justify-between items-center gap-2 sm:gap-4 border-l-4 border-gray-200 dark:border-gray-700 transition-all duration-300 hover:shadow-xl landscape:p-1 landscape:py-0.5">
            <style>
                {`
                    @keyframes float {
                        0%, 100% { transform: translateY(0) rotate(0); }
                        50% { transform: translateY(-5px) rotate(5deg); }
                    }
                `}
            </style>
            <div className="flex flex-row items-center justify-start gap-2 sm:gap-x-8 sm:gap-y-3 overflow-x-auto no-scrollbar py-0.5">
                
                {/* Reset button if not all selected */}
                {!allSelected && (
                    <button 
                        onClick={onResetView}
                        className="flex-shrink-0 flex flex-col items-center justify-center p-1.5 sm:p-2 rounded-xl bg-blue-100/50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white transition-all group landscape:scale-90"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="group-hover:rotate-[-45deg] transition-transform sm:w-[20px] sm:h-[20px]"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
                        <span className="text-[6px] sm:text-[7px] font-black uppercase mt-0.5">Всі</span>
                    </button>
                )}

                {displaySensors.map((sensor, index) => {
                    const value = latestDataPoint[sensor];
                    if (typeof value !== 'number') return null;
                    
                    const sensorValues = lastPoints
                        .map(p => p[sensor])
                        .filter(v => typeof v === 'number') as number[];
                    
                    let trend: TrendType = 'stable';
                    if (sensorValues.length > 0) {
                        const avg = sensorValues.reduce((a, b) => a + b, 0) / sensorValues.length;
                        const diff = value - avg;
                        if (diff >= 0.5) trend = 'double-up';
                        else if (diff > 0.05) trend = 'up';
                        else if (diff <= -0.5) trend = 'double-down';
                        else if (diff < -0.05) trend = 'down';
                        else trend = 'stable';
                    }

                    const soilId = sensorSoils[sensor] || SOIL_TYPES[0].id;
                    const soil = SOIL_TYPES.find(s => s.id === soilId) || SOIL_TYPES[0];
                    const zone = getZoneInfo(value, soil.thresholds);
                    
                    const color = colors[index % colors.length];
                    const isActive = activeSensors.includes(sensor);

                    let AlertIcon = null;
                    if (zone.name === 'Сухо') AlertIcon = <DryAlertIcon />;
                    else if (zone.name === "Вол. зав'ядання") AlertIcon = <WiltingAlertIcon />;
                    else if (zone.name === 'Перезвол.') AlertIcon = <DiverIcon />;

                    return (
                        <button 
                            key={sensor} 
                            onClick={() => onSensorFocus?.(sensor)}
                            className={`relative flex items-center gap-1.5 sm:gap-3 text-left group transition-all duration-200 p-1 sm:p-2 rounded-xl flex-shrink-0 ${isActive ? 'bg-blue-50 dark:bg-blue-900/20 shadow-inner' : 'hover:bg-gray-50 dark:hover:bg-gray-700/30'} landscape:p-0.5 landscape:gap-1`}
                        >
                            {AlertIcon && (
                                <div className="absolute -top-1.5 -right-1.5 z-10 scale-75 sm:scale-100">
                                    {AlertIcon}
                                </div>
                            )}

                            <div className="flex-shrink-0 flex items-center justify-center w-4 sm:w-6">
                                <TrendIcon trend={trend} color={color} isActive={isActive} />
                            </div>
                            <div className="flex flex-col">
                                <div className="flex items-center gap-1 leading-none mb-0.5 sm:mb-1">
                                    <p className={`text-[7px] sm:text-[9px] font-black uppercase tracking-tight sm:tracking-widest truncate max-w-[50px] sm:max-w-[120px] ${isActive ? 'text-blue-600' : 'text-gray-500'}`} title={sensor}>
                                        {sensor.replace('Датчик вологості ', 'Дв ')}
                                    </p>
                                    <span className="text-[6px] text-gray-300 dark:text-gray-600 font-bold">/</span>
                                    <span className={`text-[6px] font-bold uppercase ${isActive ? 'text-blue-400' : 'text-gray-400'}`}>
                                        {soil.id === 'peat_mix' ? 'Торф' : soil.name.split(' ')[0]}
                                    </span>
                                </div>
                                <div className="flex items-baseline gap-1 sm:gap-1.5">
                                    <p className={`text-sm sm:text-2xl font-black leading-none tracking-tight ${isActive ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-600'} landscape:text-base`}>{value.toFixed(1)}%</p>
                                    <p className={`text-[6px] sm:text-[10px] font-bold px-1 sm:px-1.5 py-0.5 rounded leading-none ${isActive ? 'bg-white dark:bg-gray-700 shadow-sm' : 'bg-gray-50 dark:bg-gray-700/50 opacity-50'} ${zone.color} landscape:hidden sm:block`}>{zone.name}</p>
                                </div>
                            </div>
                        </button>
                    );
                })}
            </div>
            
            {lastUpdated && (
                <div className="text-right flex-shrink-0 pl-2 sm:pl-6 border-l border-gray-100 dark:border-gray-700 flex flex-col items-end justify-center landscape:hidden sm:flex">
                    <p className="text-[7px] sm:text-[9px] text-gray-400 dark:text-gray-500 font-black uppercase tracking-widest leading-none sm:mb-1">Оновлено</p>
                    <p className="text-[9px] sm:text-xs font-bold text-gray-500 dark:text-gray-400 whitespace-nowrap">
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
