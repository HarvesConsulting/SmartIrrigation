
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
        <div className="w-full bg-white/50 dark:bg-gray-800/50 p-1 sm:p-2 rounded-2xl shadow-sm flex flex-row items-center justify-center gap-2 sm:gap-6 border-l-4 border-blue-500 transition-all duration-300 hover:shadow-md landscape:py-0.5">
            <style>
                {`
                    @keyframes float {
                        0%, 100% { transform: translateY(0) rotate(0); }
                        50% { transform: translateY(-5px) rotate(5deg); }
                    }
                `}
            </style>
            
            {/* Центрована група датчиків */}
            <div className="flex flex-row items-center justify-center gap-3 sm:gap-10 overflow-x-auto no-scrollbar py-0.5 max-w-full">
                
                {/* Кнопка "Всі" - компактніша */}
                {!allSelected && (
                    <button 
                        onClick={onResetView}
                        className="flex-shrink-0 flex items-center justify-center p-2 rounded-xl bg-blue-100/80 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 hover:bg-blue-600 hover:text-white transition-all group landscape:p-1.5"
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="group-hover:rotate-[-45deg] transition-transform"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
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
                            className={`relative flex items-center gap-2 sm:gap-4 text-left group transition-all duration-200 p-1.5 sm:p-3 rounded-2xl flex-shrink-0 ${isActive ? 'bg-white dark:bg-gray-700 shadow-md ring-1 ring-blue-500/20' : 'hover:bg-gray-100/50 dark:hover:bg-gray-700/30'} landscape:p-1 landscape:gap-2`}
                        >
                            {AlertIcon && (
                                <div className="absolute -top-1 -right-1 z-10 scale-90 sm:scale-100">
                                    {AlertIcon}
                                </div>
                            )}

                            <div className="flex-shrink-0 flex items-center justify-center w-5 sm:w-8">
                                <TrendIcon trend={trend} color={color} isActive={isActive} />
                            </div>
                            <div className="flex flex-col justify-center">
                                <div className="flex items-center gap-1 leading-none mb-1">
                                    <p className={`text-[8px] sm:text-[10px] font-black uppercase tracking-tight ${isActive ? 'text-blue-600' : 'text-gray-400'}`}>
                                        {sensor.replace('Датчик вологості ', '№')}
                                    </p>
                                    <span className="text-[7px] text-gray-300 font-bold">/</span>
                                    <span className={`text-[7px] sm:text-[8px] font-bold uppercase truncate max-w-[40px] ${isActive ? 'text-blue-400' : 'text-gray-400'}`}>
                                        {soil.id === 'peat_mix' ? 'Торф' : soil.name.split(' ')[0]}
                                    </span>
                                </div>
                                <div className="flex items-baseline gap-1.5">
                                    {/* ЗНАЧНО ЗБІЛЬШЕНО ШРИФТ ДЛЯ ЦИФР */}
                                    <p className={`text-xl sm:text-3xl font-black leading-none tracking-tighter ${isActive ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-600'} landscape:text-2xl`}>
                                        {value.toFixed(1)}<span className="text-[10px] sm:text-sm ml-0.5">%</span>
                                    </p>
                                    <p className={`text-[8px] sm:text-[10px] font-black px-1.5 py-0.5 rounded leading-none hidden sm:block ${isActive ? 'bg-blue-50 dark:bg-gray-800' : 'opacity-40'} ${zone.color}`}>{zone.name}</p>
                                </div>
                            </div>
                        </button>
                    );
                })}
            </div>

            {/* Компактний час оновлення (приховано в landscape на дуже малих екранах) */}
            {lastUpdated && (
                <div className="hidden md:flex text-right flex-shrink-0 pl-4 border-l border-gray-100 dark:border-gray-700 flex-col items-end justify-center">
                    <p className="text-[9px] text-gray-400 font-black uppercase tracking-widest leading-none mb-1">Оновлено</p>
                    <p className="text-xs font-bold text-gray-500 dark:text-gray-400">
                        {lastUpdated.getHours()}:{lastUpdated.getMinutes().toString().padStart(2, '0')}
                    </p>
                </div>
            )}
        </div>
    );
};

export default CurrentStatus;
