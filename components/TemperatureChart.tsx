
import React, { useState, useMemo, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea } from 'recharts';
import { Sun, Moon, Thermometer } from 'lucide-react';
import { MultiSensorChartDataPoint } from '../types';
import { ETData } from '../services/weatherService';
import { useLanguage } from '../contexts/LanguageContext';
import { formatLocalizedSensorShort } from '../utils/i18nHelpers';

interface TemperatureChartProps {
  data: MultiSensorChartDataPoint[];
  selectedSensors: string[];
  zoomDomain: { x1: number, x2: number } | null;
  setZoomDomain: (domain: { x1: number, x2: number } | null) => void;
  colors: string[];
  etData?: ETData | null;
  sensorLabels: Record<string, string>;
  periodLabel?: string;
  isLoadingPeriod?: boolean;
  onResetTimeRange?: () => void;
}

interface Stats {
    min: number;
    max: number;
    avg: number;
    count: number;
}

const CustomTooltip: React.FC<any> = ({ active, payload, label, sensorLabels }) => {
    const { lang, locale } = useLanguage();
    if (active && payload && payload.length) {
        const formattedDate = new Date(label).toLocaleString(locale, {
            year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
        });
        return (
            <div className="bg-white/95 dark:bg-gray-800/95 backdrop-blur-md p-2 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl max-w-[min(250px,calc(100vw-2rem))] break-words tabular-nums">
                <p className="font-black text-gray-900 dark:text-gray-100 mb-1.5 border-b pb-1 border-gray-100 dark:border-gray-700 text-[10px]">{formattedDate}</p>
                <div className="space-y-0.5">
                    {payload.map((pld: any, index: number) => {
                       const sensorId = pld.dataKey.replace('temp_', '');
                       const sensorLabel = formatLocalizedSensorShort(sensorId, sensorLabels?.[sensorId], lang);
                       return (
                        <div key={`tooltip-${index}`} className="flex items-center gap-2 text-[11px]">
                             <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: pld.stroke }}></span>
                             <span className="text-gray-500 dark:text-gray-400 font-bold">{sensorLabel}:</span>
                             <span className="font-black text-gray-900 dark:text-gray-100">{`${Number(pld.value).toFixed(1)}°C`}</span>
                        </div>
                       );
                    })}
                </div>
            </div>
        );
    }
    return null;
};

const TARGET_TEMPS: Record<string, { day: string, night: string }> = {
    'Датчик вологості №1': { day: '20-30°', night: '20-25°' },
    'Датчик вологості №3': { day: '12-18°', night: '8-10°' },
    'Датчик вологості №5': { day: '12-18°', night: '8-10°' },
    'Датчик вологості №4': { day: '18-30°', night: '17-19°' },
};

const TemperatureChart: React.FC<TemperatureChartProps> = ({
  data,
  selectedSensors,
  zoomDomain,
  setZoomDomain,
  colors,
  etData,
  sensorLabels,
  periodLabel,
  isLoadingPeriod = false,
  onResetTimeRange,
}) => {
  const { lang, locale, t } = useLanguage();
  const [refAreaLeft, setRefAreaLeft] = useState<number | null>(null);
  const [refAreaRight, setRefAreaRight] = useState<number | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const handleChange = () => setIsMobileViewport(mq.matches);
    handleChange();
    if (mq.addEventListener) {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, []);

  const tempKeys = useMemo(() => selectedSensors.map(s => `temp_${s}`), [selectedSensors]);
  const hasAnyTargetTemps = useMemo(
    () => selectedSensors.some((s) => Boolean(TARGET_TEMPS[s])),
    [selectedSensors]
  );

  const sensorValues = data.flatMap(d => tempKeys.map(k => Number(d[k])).filter(v => !isNaN(v) && v !== null));
  const dataMin = sensorValues.length > 0 ? Math.min(...sensorValues) : 0;
  const dataMax = sensorValues.length > 0 ? Math.max(...sensorValues) : 40;
  
  const minAxisY = Math.floor(dataMin - 2);
  const maxAxisY = Math.ceil(dataMax + 2);

  const analytics = useMemo(() => {
    if (!data.length || !tempKeys.length) return null;

    const dayStats: Stats = { min: Infinity, max: -Infinity, avg: 0, count: 0 };
    const nightStats: Stats = { min: Infinity, max: -Infinity, avg: 0, count: 0 };

    // Only consider data from the last 24 hours for "last" day/night
    const now = data[data.length - 1].timestamp;
    const last24h = now - (24 * 60 * 60 * 1000);

    data.forEach(point => {
        if (point.timestamp < last24h) return;

        const date = new Date(point.timestamp);
        let isDay = false;

        if (etData && etData.sunrise && etData.sunset) {
            // Find sunrise/sunset for this specific date
            const dateStr = date.toISOString().split('T')[0];
            const sunriseStr = etData.sunrise.find(s => s.startsWith(dateStr));
            const sunsetStr = etData.sunset.find(s => s.startsWith(dateStr));

            if (sunriseStr && sunsetStr) {
                const sunriseTime = new Date(sunriseStr).getTime();
                const sunsetTime = new Date(sunsetStr).getTime();
                isDay = point.timestamp >= sunriseTime && point.timestamp < sunsetTime;
            } else {
                // Fallback to fixed hours if no match for date
                const hour = date.getHours();
                isDay = hour >= 6 && hour < 21;
            }
        } else {
            // Fallback to fixed hours
            const hour = date.getHours();
            isDay = hour >= 6 && hour < 21;
        }

        tempKeys.forEach(key => {
            const val = point[key];
            if (val !== null && !isNaN(Number(val))) {
                const numVal = Number(val);
                const target = isDay ? dayStats : nightStats;
                
                target.min = Math.min(target.min, numVal);
                target.max = Math.max(target.max, numVal);
                target.avg += numVal;
                target.count++;
            }
        });
    });

    if (dayStats.count > 0) dayStats.avg /= dayStats.count;
    if (nightStats.count > 0) nightStats.avg /= nightStats.count;

    // Calculate dynamics (change over the last hour)
    const hourAgo = now - (60 * 60 * 1000);
    const dynamics: Record<string, number> = {};
    
    tempKeys.forEach(key => {
        const currentPoint = data[data.length - 1];
        const currentVal = Number(currentPoint[key]);
        
        // Find the point closest to 1 hour ago
        const hourAgoPoint = data.find(p => p.timestamp >= hourAgo);
        const hourAgoVal = hourAgoPoint ? Number(hourAgoPoint[key]) : NaN;
        
        if (!isNaN(currentVal) && !isNaN(hourAgoVal)) {
            dynamics[key] = currentVal - hourAgoVal;
        }
    });

    return { day: dayStats, night: nightStats, dynamics };
  }, [data, tempKeys, etData]);

  const zoom = () => {
    if (refAreaLeft === refAreaRight || refAreaRight === null || refAreaLeft === null) {
        setRefAreaLeft(null); setRefAreaRight(null); return;
    }
    let left = refAreaLeft;
    let right = refAreaRight;
    if (left > right) [left, right] = [right, left];
    setZoomDomain({ x1: left, x2: right });
    setRefAreaLeft(null); setRefAreaRight(null);
  };

  return (
    <div className="w-full h-full relative flex flex-col gap-1 sm:gap-1.5" style={{ userSelect: 'none' }}>
      <div className="shrink-0 flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar sm:flex-wrap px-0.5 sm:px-1 py-0.5">
          <div className="px-2 sm:px-2.5 py-1 bg-orange-50/80 dark:bg-orange-950/30 rounded-xl border border-orange-100 dark:border-orange-900/40 shrink-0 whitespace-nowrap">
            <p className="text-[10px] font-black uppercase tracking-[0.06em] text-orange-600 dark:text-orange-400">
              {isMobileViewport ? t('Темп. ґрунту (°C)', 'Soil Temp (°C)') : t('Температура ґрунту (°C)', 'Soil Temperature (°C)')}
            </p>
          </div>

          {analytics && (
            <div className="flex gap-1.5 sm:gap-2 items-center shrink-0 sm:flex-wrap">
                {/* Target Day Section (only shown for sensors with configured target presets) */}
                {hasAnyTargetTemps && (
                  <div className="px-2 py-1 bg-orange-50/80 dark:bg-orange-900/20 rounded-xl border border-orange-100 dark:border-orange-900/30 flex items-center gap-2 shrink-0 whitespace-nowrap">
                      <div className="flex items-center gap-1 text-orange-600 dark:text-orange-400">
                          <Sun size={10} strokeWidth={3} />
                          <span className="text-[9px] font-black uppercase tracking-wider">{t('День', 'Day')}</span>
                      </div>
                      <div className="flex items-center gap-2">
                          {tempKeys.map((key) => {
                              const sensorId = key.replace('temp_', '');
                              const target = TARGET_TEMPS[sensorId];
                              if (!target) return null;
                              const label = formatLocalizedSensorShort(sensorId, sensorLabels?.[sensorId], lang);
                              return (
                                  <div key={`day-${key}`} className="flex items-center gap-1">
                                      <span className="text-[8px] font-bold text-orange-500/80 uppercase">{label}:</span>
                                      <span className="text-[10px] font-black text-gray-900 dark:text-gray-100 tabular-nums">{target.day}</span>
                                  </div>
                              );
                          })}
                      </div>
                  </div>
                )}

                {/* Target Night Section */}
                {hasAnyTargetTemps && (
                  <div className="px-2 py-1 bg-blue-50/80 dark:bg-blue-900/20 rounded-xl border border-blue-100 dark:border-blue-900/30 flex items-center gap-2 shrink-0 whitespace-nowrap">
                      <div className="flex items-center gap-1 text-blue-600 dark:text-blue-400">
                          <Moon size={10} strokeWidth={3} />
                          <span className="text-[9px] font-black uppercase tracking-wider">{t('Ніч', 'Night')}</span>
                      </div>
                      <div className="flex items-center gap-2">
                          {tempKeys.map((key) => {
                              const sensorId = key.replace('temp_', '');
                              const target = TARGET_TEMPS[sensorId];
                              if (!target) return null;
                              const label = formatLocalizedSensorShort(sensorId, sensorLabels?.[sensorId], lang);
                              return (
                                  <div key={`night-${key}`} className="flex items-center gap-1">
                                      <span className="text-[8px] font-bold text-blue-500/80 uppercase">{label}:</span>
                                      <span className="text-[10px] font-black text-gray-900 dark:text-gray-100 tabular-nums">{target.night}</span>
                                  </div>
                              );
                          })}
                      </div>
                  </div>
                )}
                
                {/* Dynamics Section */}
                {Object.keys(analytics.dynamics).length > 0 && (
                    <div className="px-2 py-1 bg-gray-50/90 dark:bg-gray-800/90 rounded-xl border border-gray-100 dark:border-gray-700 flex items-center gap-2 shrink-0 whitespace-nowrap">
                        <div className="flex items-center gap-1 text-gray-500 dark:text-gray-400">
                            <Thermometer size={10} strokeWidth={3} />
                            <span className="text-[9px] font-black uppercase tracking-wider">{t('1 год', '1h')}</span>
                        </div>
                        <div className="flex gap-x-2.5 items-center">
                            {tempKeys.map((key, idx) => {
                                const val = analytics.dynamics[key];
                                if (val === undefined) return null;
                                const sensorId = key.replace('temp_', '');
                                const label = formatLocalizedSensorShort(sensorId, sensorLabels?.[sensorId], lang);
                                const isRising = val > 0;
                                const isFalling = val < 0;
                                
                                return (
                                    <div key={key} className="flex items-center gap-1">
                                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: colors[idx % colors.length] }}></span>
                                        <span className="text-[8px] font-bold text-gray-400 uppercase">{label}:</span>
                                        <span className={`text-[10px] font-black tabular-nums ${isRising ? 'text-red-500' : isFalling ? 'text-blue-500' : 'text-gray-500'}`}>
                                            {isRising ? '+' : ''}{val.toFixed(1)}°
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
          )}
      </div>

      <div className="flex-1 min-h-[200px] sm:min-h-[220px] [@media(orientation:landscape)_and_(max-height:500px)]:min-h-[150px] w-full touch-pan-y">
        {isLoadingPeriod ? (
          <div className="w-full h-full flex flex-col items-center justify-center text-center px-6 py-12 gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-orange-200 dark:border-orange-900 border-t-orange-600 dark:border-t-orange-400 animate-spin" />
            <p className="text-sm font-bold text-gray-800 dark:text-gray-100">
              {t('Завантаження даних із таблиці...', 'Loading data from spreadsheet...')}
            </p>
            {periodLabel && (
              <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                {t('Обраний період:', 'Selected period:')} {periodLabel}
              </p>
            )}
          </div>
        ) : data.length === 0 ? (
          <div className="w-full h-full flex flex-col items-center justify-center text-center px-6 py-12 gap-3">
            <p className="text-sm font-bold text-gray-800 dark:text-gray-100">
              {t('Немає даних за обраний період', 'No data for the selected period')}
              {periodLabel ? ` (${periodLabel})` : ''}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm">
              {t(
                'Оберіть інший діапазон дат або перегляньте всю доступну історію вимірювань.',
                'Choose another date range or view the full available measurement history.'
              )}
            </p>
            {onResetTimeRange && (
              <button
                type="button"
                onClick={onResetTimeRange}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                {t('Показати весь час', 'Show all time')}
              </button>
            )}
          </div>
        ) : (
        <ResponsiveContainer width="100%" height="100%" minHeight={150}>
            <LineChart
            data={data}
            margin={isMobileViewport ? { top: 8, right: 8, left: 0, bottom: 2 } : { top: 10, right: 16, left: 4, bottom: 4 }}
            onMouseDown={(e: any) => e && setRefAreaLeft(e.activeLabel)}
            onMouseMove={(e: any) => e && refAreaLeft && setRefAreaRight(e.activeLabel)}
            onMouseUp={zoom}
            >
            <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.08} />
            <XAxis 
                allowDataOverflow dataKey="timestamp" type="number" scale="time"
                domain={zoomDomain ? [zoomDomain.x1, zoomDomain.x2] : ['auto', 'auto']}
                tickFormatter={(ts) => {
                    if (!ts || isNaN(ts)) return '';
                    try {
                        return new Date(ts).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit' });
                    } catch (e) {
                        return '';
                    }
                }}
                height={22} minTickGap={isMobileViewport ? 56 : 44}
                tick={{ fill: '#64748b', fontSize: isMobileViewport ? 9 : 10, fontWeight: 700 }} 
                axisLine={false}
                tickLine={false}
            />
            <YAxis 
                width={isMobileViewport ? 36 : 42}
                unit="°" 
                tick={{ fill: '#64748b', fontSize: isMobileViewport ? 9 : 10, fontWeight: 800 }} 
                domain={[minAxisY, maxAxisY]} 
                axisLine={false} 
                tickLine={false} 
            />
            <Tooltip allowEscapeViewBox={{ x: false, y: false }} content={<CustomTooltip sensorLabels={sensorLabels} />} />
            
            {tempKeys.map((key, index) => (
                <Line 
                    key={key} 
                    type="monotone" 
                    dataKey={key} 
                    stroke={colors[index % colors.length]} 
                    strokeWidth={3} 
                    dot={false} 
                    activeDot={{ r: 6, stroke: '#fff', strokeWidth: 3 }} 
                    connectNulls 
                    animationDuration={600} 
                />
            ))}

            {refAreaLeft && refAreaRight && <ReferenceArea x1={refAreaLeft} x2={refAreaRight} fill="#f97316" fillOpacity={0.1} />}
            </LineChart>
        </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};

export default TemperatureChart;
