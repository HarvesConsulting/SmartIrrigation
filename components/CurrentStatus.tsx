
import React from 'react';
import { EyeOff, AlertTriangle, Droplets, Thermometer, Info, AlertCircle, Battery, BatteryLow, BatteryMedium, BatteryFull } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type { MultiSensorChartDataPoint } from '../types';
import { getZoneInfo, getZoneThresholds } from '../utils/zoneHelper';
import { SOIL_TYPES } from '../constants/soilTypes';

interface CurrentStatusProps {
    lastUpdated: Date | null;
    latestDataPoint: MultiSensorChartDataPoint | null;
    lastPoints: MultiSensorChartDataPoint[]; 
    activeSensors: string[];    
    displaySensors: string[];   
    colors: string[];
    sensorSoils: Record<string, string>;
    sensorLabels: Record<string, string>;
    errorSensors?: Set<string>;
    offlineSensors?: Set<string>;
    onSensorFocus?: (sensorName: string) => void;
    onResetView?: () => void;
    isGrid?: boolean;
}

const AlertIcon = () => (
    <div className="absolute -top-1 -right-1 w-6 h-6 bg-amber-400 rounded-full flex items-center justify-center shadow-lg border-2 border-white dark:border-gray-900 z-30">
        <AlertCircle className="text-white w-3.5 h-3.5" strokeWidth={3} />
    </div>
);

const ErrorIcon = () => (
    <div className="absolute -top-1 -right-1 w-6 h-6 bg-red-500 rounded-full flex items-center justify-center shadow-lg border-2 border-white dark:border-gray-900 z-30">
        <AlertTriangle className="text-white w-3.5 h-3.5" strokeWidth={3} />
    </div>
);

const OfflineIcon = () => (
    <div className="absolute -top-1 -right-1 w-6 h-6 bg-gray-400 rounded-full flex items-center justify-center shadow-lg border-2 border-white dark:border-gray-900 z-30">
        <EyeOff className="text-white w-3.5 h-3.5" strokeWidth={3} />
    </div>
);

const BatteryIndicator: React.FC<{ value: number }> = ({ value }) => {
    const getBatteryIcon = () => {
        if (value > 75) return <BatteryFull className="w-3 h-3 text-emerald-500" />;
        if (value > 40) return <BatteryMedium className="w-3 h-3 text-amber-500" />;
        if (value > 15) return <BatteryLow className="w-3 h-3 text-orange-500" />;
        return <Battery className="w-3 h-3 text-red-500 animate-pulse" />;
    };

    const getBatteryColor = () => {
        if (value > 75) return 'text-emerald-600 dark:text-emerald-400';
        if (value > 40) return 'text-amber-600 dark:text-amber-400';
        if (value > 15) return 'text-orange-600 dark:text-orange-400';
        return 'text-red-600 dark:text-red-400';
    };

    return (
        <div className="flex items-center gap-1 bg-gray-50 dark:bg-gray-800/50 px-1.5 py-0.5 rounded-md border border-gray-100 dark:border-gray-700/50">
            {getBatteryIcon()}
            <span className={`text-[10px] font-black ${getBatteryColor()}`}>{Math.round(value)}%</span>
        </div>
    );
};

const getSoilColor = (soilId: string) => {
    const colors: Record<string, string> = {
        'sand': 'text-amber-400 dark:text-amber-200',
        'loamy_sand': 'text-amber-500 dark:text-amber-300',
        'sandy_loam': 'text-amber-600 dark:text-amber-400',
        'loam': 'text-amber-700 dark:text-amber-500',
        'silt_loam': 'text-amber-800 dark:text-stone-300',
        'silt': 'text-amber-900 dark:text-stone-400',
        'sandy_clay_loam': 'text-stone-600 dark:text-stone-300',
        'clay_loam': 'text-stone-700 dark:text-stone-400',
        'silty_clay_loam': 'text-stone-800 dark:text-stone-500',
        'sandy_clay': 'text-stone-900 dark:text-stone-400',
        'silty_clay': 'text-stone-950 dark:text-stone-300',
        'clay': 'text-stone-950 dark:text-stone-300',
        'peat_mix': 'text-stone-950 dark:text-stone-300'
    };
    return colors[soilId] || 'text-gray-400';
};

const TrendIndicator: React.FC<{ current: number, previous: number | undefined, colorClass: string, isAir: boolean }> = ({ current, previous, colorClass, isAir }) => {
    if (isAir) {
        return (
            <div 
                className="flex flex-col items-center justify-center w-5 h-11 bg-red-50 dark:bg-red-900/20 rounded-lg shrink-0 border border-red-200 dark:border-red-800/50 cursor-help"
                title="Датчик у повітрі / Втрата контакту з ґрунтом"
            >
                <span className="text-[16px] animate-pulse">💨</span>
            </div>
        );
    }

    if (previous === undefined) {
        return (
            <div className="flex flex-col items-center justify-center w-5 h-11 shrink-0 opacity-20">
                <div className={`w-1.5 h-6 rounded-full bg-gray-300`}></div>
            </div>
        );
    }

    const diff = current - previous;
    const absDiff = Math.abs(diff);
    
    // Поріг стабільності: менше 0.1%
    if (absDiff < 0.1) {
        return (
            <div 
                className="flex flex-col items-center justify-center w-5 h-11 shrink-0 cursor-help"
                title="Вологість стабільна (зміна < 0.1%)"
            >
                <div className={`w-1.5 h-10 rounded-full ${colorClass} opacity-60 shadow-sm`}></div>
            </div>
        );
    }

    const isUp = diff > 0;
    // Поріг подвійної стрілки знижено до 0.5% для кращої чутливості
    const isDouble = absDiff >= 0.5;
    
    let tooltipText = isUp ? "Плавний ріст вологості" : "Плавне зниження вологості";
    if (isDouble) {
        tooltipText = isUp ? "Інтенсивний ріст вологості (>0.5%)" : "Інтенсивне зниження вологості (>0.5%)";
    }

    // Для інтенсивного росту використовуємо синій колір
    const textColorClass = (isUp && isDouble) ? 'text-blue-600 dark:text-blue-400' : colorClass.replace('bg-', 'text-');

    return (
        <div 
            className="flex flex-col items-center justify-center w-5 h-11 shrink-0 cursor-help animate-pulse"
            style={{ animationDuration: '2s' }}
            title={tooltipText}
        >
            <div className="flex flex-col items-center -space-y-3.5">
                <svg 
                    viewBox="0 0 24 24" 
                    className={`w-5 h-5 transition-all duration-500 ${textColorClass} ${!isUp ? 'rotate-180' : ''}`} 
                    fill="none" 
                    stroke="currentColor" 
                    strokeWidth="5" 
                    strokeLinecap="round" 
                    strokeLinejoin="round"
                >
                    <path d="m18 15-6-6-6 6"/>
                </svg>
                {isDouble && (
                    <svg 
                        viewBox="0 0 24 24" 
                        className={`w-5 h-5 transition-all duration-500 ${textColorClass} ${!isUp ? 'rotate-180' : ''}`} 
                        fill="none" 
                        stroke="currentColor" 
                        strokeWidth="5" 
                        strokeLinecap="round" 
                        strokeLinejoin="round"
                    >
                        <path d="m18 15-6-6-6 6"/>
                    </svg>
                )}
            </div>
        </div>
    );
};

const TempTrendArrow: React.FC<{ current: number, previous: number | undefined }> = ({ current, previous }) => {
    if (previous === undefined) return null;
    const diff = current - previous;
    const absDiff = Math.abs(diff);
    
    // Stability threshold: less than 0.1 degree
    if (absDiff < 0.1) return null;

    const isUp = diff > 0;
    const isDouble = absDiff >= 0.5;

    return (
        <div className={`flex items-center -space-x-2.5 ${isUp ? 'text-orange-500' : 'text-blue-500'} mr-0.5`}>
            <svg 
                viewBox="0 0 24 24" 
                className={`w-3.5 h-3.5 ${!isUp ? 'rotate-180' : ''}`} 
                fill="none" 
                stroke="currentColor" 
                strokeWidth="5" 
                strokeLinecap="round" 
                strokeLinejoin="round"
            >
                <path d="m18 15-6-6-6 6"/>
            </svg>
            {isDouble && (
                <svg 
                    viewBox="0 0 24 24" 
                    className={`w-3.5 h-3.5 ${!isUp ? 'rotate-180' : ''}`} 
                    fill="none" 
                    stroke="currentColor" 
                    strokeWidth="5" 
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
    sensorLabels,
    errorSensors,
    offlineSensors,
    onSensorFocus,
    onResetView,
    isGrid = false
}) => {
    if (!latestDataPoint) return null;

    const allSelected = activeSensors.length === displaySensors.length;
    const prevDataPoint = lastPoints.length >= 2 ? lastPoints[lastPoints.length - 2] : undefined;
    const prevPrevDataPoint = lastPoints.length >= 3 ? lastPoints[lastPoints.length - 3] : undefined;

    const renderCard = (sensor: string) => {
        const rawVal = latestDataPoint[sensor];
        const value = Number(rawVal);
        const prevValue = prevDataPoint ? Number(prevDataPoint[sensor]) : undefined;
        const prevPrevValue = prevPrevDataPoint ? Number(prevPrevDataPoint[sensor]) : undefined;
        const isMissing = rawVal === undefined || rawVal === null || isNaN(value);
        
        const isOffline = isMissing || offlineSensors?.has(sensor);
        const isError = errorSensors?.has(sensor);
        const soilId = sensorSoils[sensor] || SOIL_TYPES[0].id;
        const soil = SOIL_TYPES.find(s => s.id === soilId) || SOIL_TYPES[0];
        const zone = getZoneInfo(isMissing ? 0 : value, soil.thresholds);
        const thresholds = getZoneThresholds(soil.thresholds);
        const isActive = activeSensors.includes(sensor);
        
        const wateringThreshold = (thresholds.stress + thresholds.optimal) / 2;
        const needsWatering = !isOffline && !isError && !isMissing && value <= wateringThreshold;
        
        const rawValue = Number(latestDataPoint[`raw_${sensor}`]);
        let isAir = false;
        if (!isOffline && !isError && !isMissing && !isNaN(rawValue)) {
            if (sensor.includes('№1') || sensor.includes('№2') || sensor.includes('№5')) {
                isAir = rawValue >= 3500;
            } else if (sensor.includes('№3') || sensor.includes('№4')) {
                isAir = rawValue >= 2500;
            }
        }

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
        
        const barColorClass = (isOffline || isError) ? 'bg-gray-400' : (colorMap[zone.name] || 'bg-gray-300');
        const badgeBg = bgMap[zone.name] || 'bg-gray-100';
        const isCritical = zone.name === 'Сухо' || zone.name === 'Вол. зав\'ядання';

        const tempValue = Number(latestDataPoint[`temp_${sensor}`]);
        const tempPrevValue = prevDataPoint ? Number(prevDataPoint[`temp_${sensor}`]) : undefined;
        const tempPrevPrevValue = prevPrevDataPoint ? Number(prevPrevDataPoint[`temp_${sensor}`]) : undefined;
        
        const isTempCritical = !isOffline && !isError && !isNaN(tempValue) && tempValue < 8;

        // Обчислюємо тренд температури з урахуванням 3 точок
        let effectiveTempPrevValue = tempPrevValue;
        if (tempPrevValue !== undefined && tempPrevPrevValue !== undefined) {
            const diff1 = tempValue - tempPrevValue;
            const diff2 = tempValue - tempPrevPrevValue;
            if (Math.abs(diff1) < 0.2 && Math.abs(diff2) >= 0.2) {
                effectiveTempPrevValue = tempPrevPrevValue;
            }
        }

        // Обчислюємо тренд з урахуванням 3 точок для кращої чутливості
        let effectivePrevValue = prevValue;
        if (prevValue !== undefined && prevPrevValue !== undefined) {
            const diff1 = value - prevValue;
            const diff2 = value - prevPrevValue;
            // Якщо за 1 крок зміна невелика, але за 2 кроки вона значна - використовуємо 2 кроки
            if (Math.abs(diff1) < 0.5 && Math.abs(diff2) >= 0.5) {
                effectivePrevValue = prevPrevValue;
            }
        }

        const isWateringInProgress = !isOffline && !isError && (value - (prevValue || value)) >= 0.5;

        return (
            <motion.button 
                key={sensor} 
                layout
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                onClick={() => onSensorFocus?.(sensor)}
                className={`relative flex flex-col gap-2 px-4 py-4 rounded-[2rem] transition-all duration-500 border ${
                    isGrid 
                    ? 'w-full bg-white dark:bg-gray-900 shadow-2xl hover:scale-[1.02] hover:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.3)] border-gray-300 dark:border-gray-800' 
                    : `flex-shrink-0 snap-center min-w-[220px] sm:min-w-[260px] rounded-[1.25rem] ${
                        isActive 
                        ? `bg-white dark:bg-gray-800 shadow-[0_20px_40px_-10px_rgba(0,0,0,0.2)] border-blue-200 dark:border-gray-700 scale-105 z-20` 
                        : `bg-white/60 dark:bg-gray-800/60 opacity-60 hover:opacity-100 border-gray-200 dark:border-gray-700`
                    }`
                }`}
            >
                {/* Top Section: Name and Status */}
                <div className="flex items-center justify-between w-full border-b border-gray-50 dark:border-gray-800 pb-2 mb-1">
                    <div className="flex items-center gap-2">
                        {(isActive || isGrid) && (
                            isError ? <ErrorIcon /> : 
                            isOffline ? <OfflineIcon /> : 
                            isCritical ? <AlertIcon /> : null
                        )}
                        <div className="flex flex-col items-start">
                            <span className={`text-[13px] sm:text-[15px] font-black uppercase tracking-tighter ${(isOffline || isError) ? 'text-gray-400' : 'text-gray-500 dark:text-gray-400'}`}>
                                {sensorLabels[sensor] || sensor.replace('Датчик вологості ', '')}
                            </span>
                            {sensorLabels[sensor] && (
                                <span className="text-[9px] font-black text-gray-300 dark:text-gray-600 uppercase tracking-tighter">
                                    ID: {sensor.replace('Датчик вологості ', '')}
                                </span>
                            )}
                        </div>
                        {isGrid && (
                            <span className={`text-[10px] font-black uppercase tracking-widest opacity-70 dark:opacity-80 ml-1 ${getSoilColor(soilId)}`}>
                                ({soil.name})
                            </span>
                        )}
                    </div>
                    
                    <div className="flex gap-1 items-center">
                        {latestDataPoint[`batt_${sensor}`] !== undefined && latestDataPoint[`batt_${sensor}`] !== null && (
                            <BatteryIndicator value={Number(latestDataPoint[`batt_${sensor}`])} />
                        )}
                    </div>
                </div>

                {/* Main Content Section: Moisture and Temperature split */}
                <div className="flex items-center justify-center w-full min-h-[5rem]">
                    {sensor.includes('№1') ? (
                        <div className="flex flex-col items-center justify-center py-4">
                            <span className="text-xl sm:text-2xl font-black text-gray-400 dark:text-gray-600 uppercase tracking-widest animate-pulse">
                                reinstallation
                            </span>
                        </div>
                    ) : (
                        <>
                            {/* Left: Moisture */}
                            <div className="flex-1 flex items-center gap-2 border-r border-gray-50 dark:border-gray-800 pr-2">
                                {!isOffline && !isError ? (
                                    <TrendIndicator 
                                        current={value} 
                                        previous={effectivePrevValue} 
                                        colorClass={barColorClass} 
                                        isAir={isAir} 
                                    />
                                ) : (
                                    <div className={`w-1 h-8 rounded-full ${barColorClass} animate-pulse shrink-0`}></div>
                                )}

                                <div className="flex flex-col items-start">
                                    <div className="flex items-center gap-1 mb-0.5">
                                        <Droplets className="w-3 h-3 text-blue-500" />
                                        <span className="text-[11px] font-black text-blue-500 dark:text-blue-400 uppercase tracking-widest">Вологість</span>
                                    </div>
                                    <div className="flex items-center gap-0.5">
                                        {isOffline ? (
                                            <span className="text-xl font-black text-gray-400 uppercase tracking-tighter flex items-center gap-1">
                                                OFFLINE
                                            </span>
                                        ) : isError ? (
                                            <span className="text-xl font-black text-red-400 uppercase tracking-tighter flex items-center gap-1">
                                                ERROR
                                            </span>
                                        ) : isAir ? (
                                            <span className="text-xl font-black text-red-500 uppercase tracking-tighter">AIR</span>
                                        ) : (
                                            <>
                                                <span className={`text-3xl sm:text-4xl font-black leading-none tracking-tighter ${zone.color} ${
                                                    isCritical ? 'animate-pulse-text-critical' : ''
                                                }`}>
                                                    {value.toFixed(1)}
                                                </span>
                                                <span className={`text-base font-black ${zone.color} ${
                                                    isCritical ? 'animate-pulse-text-critical' : ''
                                                }`}>%</span>
                                                
                                                {(!isError && !isOffline && !isAir) && (
                                                    <div className={`ml-1.5 px-1.5 py-0.5 rounded-md ${badgeBg} whitespace-nowrap self-center`}>
                                                        <span className={`text-[9px] sm:text-[10px] font-black uppercase tracking-tight ${zone.color}`}>
                                                            {zone.name}
                                                        </span>
                                                    </div>
                                                )}
                                            </>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Right: Temperature */}
                            <div className="flex-1 flex flex-col items-center pl-2">
                                <div className="flex items-center gap-1 mb-1">
                                    <Thermometer className="w-3 h-3 text-orange-500" />
                                    <span className="text-[11px] font-black text-orange-500 dark:text-orange-400 uppercase tracking-widest">Темп.</span>
                                </div>
                                <div className="flex items-baseline gap-0.5">
                                    {isOffline ? (
                                        <span className="text-xl font-black text-gray-400 uppercase tracking-tighter">OFFLINE</span>
                                    ) : isError ? (
                                        <span className="text-xl font-black text-red-400 uppercase tracking-tighter">ERROR</span>
                                    ) : (
                                        <div className="flex items-center">
                                            {latestDataPoint[`temp_${sensor}`] !== undefined && latestDataPoint[`temp_${sensor}`] !== null ? (
                                                <>
                                                    <TempTrendArrow current={tempValue} previous={effectiveTempPrevValue} />
                                                    <span className={`text-3xl sm:text-4xl font-black leading-none tracking-tighter ${
                                                        isTempCritical 
                                                        ? 'text-red-600 dark:text-red-500 animate-pulse-text-critical' 
                                                        : 'text-black dark:text-white'
                                                    }`}>
                                                        {tempValue.toFixed(1)}
                                                    </span>
                                                    <span className={`text-base font-black ${
                                                        isTempCritical 
                                                        ? 'text-red-600 dark:text-red-500 animate-pulse-text-critical' 
                                                        : 'text-black dark:text-white'
                                                    }`}>°</span>
                                                </>
                                            ) : (
                                                <span className="text-xs font-black text-gray-300 dark:text-gray-600 uppercase">N/A</span>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </>
                    )}
                </div>

            </motion.button>
        );
    };

    if (isGrid) {
        return (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 w-full">
                {displaySensors.map(renderCard)}
            </div>
        );
    }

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

                {displaySensors.map(renderCard)}
                <div className="flex-shrink-0 w-6 h-full"></div>
            </div>
        </div>
    );
};

export default CurrentStatus;
