import React from 'react';
import { EyeOff, AlertTriangle, Droplets, Thermometer, AlertCircle, Battery, BatteryLow, BatteryMedium, BatteryFull } from 'lucide-react';
import { motion } from 'motion/react';
import type { MultiSensorChartDataPoint, MoistureState, SensorCalibration } from '../types';
import { evaluateMoisture, getSensorModel } from '../utils/moistureModel';

interface CurrentStatusProps {
    lastUpdated: Date | null;
    latestDataPoint: MultiSensorChartDataPoint | null;
    lastPoints: MultiSensorChartDataPoint[]; 
    activeSensors: string[];    
    displaySensors: string[];   
    colors: string[];
    preIrrigationThresholds?: Record<string, number>;
    sensorLabels: Record<string, string>;
    sensorCalibrations?: Record<string, SensorCalibration>;
    errorSensors?: Set<string>;
    offlineSensors?: Set<string>;
    onSensorFocus?: (sensorName: string) => void;
    onResetView?: () => void;
    isGrid?: boolean;
}

// Helper to safely get clean numbered sensor label
const formatSensorTitle = (sensor: string, customLabel?: string) => {
    if (customLabel && !customLabel.toLowerCase().includes('тепляк') && !customLabel.toLowerCase().includes('четверта')) {
        return customLabel;
    }
    const match = sensor.match(/№\s*(\d+)/i) || sensor.match(/(\d+)/);
    if (match) {
        return `Датчик №${match[1]}`;
    }
    return sensor;
};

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

const TrendIndicator: React.FC<{ current: number | null, previous: number | null | undefined, state: MoistureState }> = ({ current, previous, state }) => {
    if (state === 'AIR') {
        return (
            <div 
                className="flex flex-col items-center justify-center w-5 h-11 bg-red-50 dark:bg-red-900/20 rounded-lg shrink-0 border border-red-200 dark:border-red-800/50 cursor-help"
                title="Датчик у повітрі / Втрата контакту з ґрунтом"
            >
                <span className="text-[16px] animate-pulse">💨</span>
            </div>
        );
    }

    if (state === 'OUT_OF_RANGE' || current === null) {
        return (
            <div className="flex flex-col items-center justify-center w-5 h-11 shrink-0 opacity-20">
                <div className="w-1.5 h-6 rounded-full bg-gray-300"></div>
            </div>
        );
    }

    if (previous === undefined || previous === null) {
        return (
            <div className="flex flex-col items-center justify-center w-5 h-11 shrink-0 opacity-30">
                <div className="w-1.5 h-8 rounded-full bg-gray-300"></div>
            </div>
        );
    }

    const diff = current - previous;
    const absDiff = Math.abs(diff);
    
    // Стабільність
    if (absDiff < 0.5) {
        return (
            <div 
                className="flex flex-col items-center justify-center w-5 h-11 shrink-0 cursor-help"
                title="Індекс стабільний (зміна < 0.5)"
            >
                <div className="w-1.5 h-10 rounded-full bg-emerald-500/60 shadow-sm"></div>
            </div>
        );
    }

    const isUp = diff > 0;
    const isDouble = absDiff >= 2.0;
    
    const tooltipText = isUp 
        ? (isDouble ? "Інтенсивне зволоження (ріст індексу > 2)" : "Плавне зволоження")
        : (isDouble ? "Швидке висихання (падіння індексу > 2)" : "Плавне зниження");

    const textColorClass = isUp ? 'text-blue-600 dark:text-blue-400' : 'text-amber-600 dark:text-amber-400';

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
    sensorLabels,
    sensorCalibrations,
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
        const rawAdc = Number(latestDataPoint[`raw_${sensor}`] ?? rawVal);
        const prevRawAdc = prevDataPoint ? Number(prevDataPoint[`raw_${sensor}`] ?? prevDataPoint[sensor]) : undefined;
        
        const isMissing = isNaN(rawAdc);
        const isOffline = isMissing || offlineSensors?.has(sensor);
        const isError = errorSensors?.has(sensor);

        const calibration = sensorCalibrations?.[sensor];
        const model = getSensorModel(sensor, calibration);
        const evaluation = evaluateMoisture(rawAdc, model, calibration);
        const prevEvaluation = prevRawAdc !== undefined && !isNaN(prevRawAdc) ? evaluateMoisture(prevRawAdc, model, calibration) : undefined;
        
        const isActive = activeSensors.includes(sensor);
        const isCritical = evaluation.state === 'DRY' || evaluation.state === 'WILTING';

        const tempValue = Number(latestDataPoint[`temp_${sensor}`]);
        const tempPrevValue = prevDataPoint ? Number(prevDataPoint[`temp_${sensor}`]) : undefined;
        const tempPrevPrevValue = prevPrevDataPoint ? Number(prevPrevDataPoint[`temp_${sensor}`]) : undefined;
        const isTempCritical = !isOffline && !isError && !isNaN(tempValue) && tempValue < 8;

        let effectiveTempPrevValue = tempPrevValue;
        if (tempPrevValue !== undefined && tempPrevPrevValue !== undefined) {
            const diff1 = tempValue - tempPrevValue;
            const diff2 = tempValue - tempPrevPrevValue;
            if (Math.abs(diff1) < 0.2 && Math.abs(diff2) >= 0.2) {
                effectiveTempPrevValue = tempPrevPrevValue;
            }
        }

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
                {/* Top Section: Sensor Name and Hardware Model Tag */}
                <div className="flex items-center justify-between w-full border-b border-gray-100 dark:border-gray-800 pb-2 mb-1">
                    <div className="flex items-center gap-2">
                        {(isActive || isGrid) && (
                            isError ? <ErrorIcon /> : 
                            isOffline ? <OfflineIcon /> : 
                            isCritical ? <AlertIcon /> : null
                        )}
                        <div className="flex flex-col items-start">
                            <span className={`text-[13px] sm:text-[15px] font-black uppercase tracking-tight ${(isOffline || isError) ? 'text-gray-400' : 'text-gray-800 dark:text-gray-100'}`}>
                                {formatSensorTitle(sensor, sensorLabels[sensor])}
                            </span>
                        </div>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md uppercase tracking-tight ${
                            calibration?.useCustomRange
                              ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'
                        }`}>
                            {calibration?.useCustomRange ? 'Ручне' : model}
                        </span>
                    </div>
                    
                    <div className="flex gap-1 items-center">
                        {latestDataPoint[`batt_${sensor}`] !== undefined && latestDataPoint[`batt_${sensor}`] !== null && (
                            <BatteryIndicator value={Number(latestDataPoint[`batt_${sensor}`])} />
                        )}
                    </div>
                </div>

                {/* Main Content Section: Moisture Index and Temperature split */}
                <div className="flex items-center justify-center w-full min-h-[5rem]">
                    {/* Left: Moisture Index & State */}
                    <div className="flex-1 flex items-center gap-2 border-r border-gray-100 dark:border-gray-800 pr-2">
                        {!isOffline && !isError ? (
                            <TrendIndicator 
                                current={evaluation.index} 
                                previous={prevEvaluation?.index} 
                                state={evaluation.state} 
                            />
                        ) : (
                            <div className="w-1 h-8 rounded-full bg-gray-400 animate-pulse shrink-0"></div>
                        )}

                        <div className="flex flex-col items-start">
                            <div className="flex items-center gap-1 mb-0.5">
                                <Droplets className="w-3 h-3 text-blue-500" />
                                <span className="text-[11px] font-black text-blue-500 dark:text-blue-400 uppercase tracking-widest">
                                    Індекс вологості
                                </span>
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                                {isOffline ? (
                                    <span className="text-xl font-black text-gray-400 uppercase tracking-tighter flex items-center gap-1">
                                        OFFLINE
                                    </span>
                                ) : isError ? (
                                    <span className="text-xl font-black text-red-400 uppercase tracking-tighter flex items-center gap-1">
                                        ERROR
                                    </span>
                                ) : evaluation.state === 'AIR' ? (
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-2xl sm:text-3xl font-black text-red-500 uppercase tracking-tighter">AIR</span>
                                        <div className="px-1.5 py-0.5 rounded-md bg-red-50 dark:bg-red-900/20">
                                            <span className="text-[9px] font-black text-red-600 dark:text-red-400 uppercase">ПОВІТРЯ</span>
                                        </div>
                                    </div>
                                ) : evaluation.state === 'OUT_OF_RANGE' ? (
                                    <div className="flex items-center gap-1">
                                        <span className="text-lg font-black text-purple-600 uppercase tracking-tight">OUT RANGE</span>
                                    </div>
                                ) : (
                                    <>
                                        <span className={`text-4xl sm:text-5xl font-black leading-none tracking-tighter ${evaluation.colorClass} ${
                                            isCritical ? 'animate-pulse-text-critical' : ''
                                        }`}>
                                            {evaluation.index !== null ? evaluation.index.toFixed(1) : '—'}
                                        </span>
                                        
                                        <div className={`px-2 py-0.5 rounded-md ${evaluation.badgeBgClass} whitespace-nowrap self-center`}>
                                            <span className={`text-[10px] sm:text-[11px] font-black uppercase tracking-tight ${evaluation.colorClass}`}>
                                                {evaluation.labelUk}
                                            </span>
                                        </div>
                                    </>
                                )}
                            </div>
                            
                            {!isOffline && !isError && (
                                <div className="text-[10px] text-gray-400 font-medium mt-0.5">
                                    ADC: {rawAdc}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Right: Temperature */}
                    <div className="flex-1 flex flex-col items-end pl-2">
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
                                            <span className={`text-4xl sm:text-5xl font-black leading-none tracking-tighter ${
                                                isTempCritical 
                                                ? 'text-red-600 dark:text-red-500 animate-pulse-text-critical' 
                                                : 'text-black dark:text-white'
                                            }`}>
                                                {tempValue.toFixed(1)}
                                            </span>
                                            <span className={`text-lg font-black ${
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
                </div>

            </motion.button>
        );
    };

    if (isGrid) {
        return (
            <div className={`grid grid-cols-1 sm:grid-cols-2 ${displaySensors.length === 3 ? 'lg:grid-cols-3' : 'xl:grid-cols-4'} gap-4 w-full`}>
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
