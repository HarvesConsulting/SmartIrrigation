import React, { useState, useMemo } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea, ReferenceLine } from 'recharts';
import { MultiSensorChartDataPoint } from '../types';
import { UNIFIED_ZONES } from '../utils/moistureModel';

interface SoilMoistureChartProps {
  data: MultiSensorChartDataPoint[];
  selectedSensors: string[];
  zoomDomain: { x1: number, x2: number } | null;
  setZoomDomain: (domain: { x1: number, x2: number } | null) => void;
  colors: string[];
  sensorLabels: Record<string, string>;
  preIrrigationThresholds?: Record<string, number>;
}

const formatSensorTooltipLabel = (sensorId: string, customLabel?: string) => {
    if (customLabel && !customLabel.toLowerCase().includes('тепляк') && !customLabel.toLowerCase().includes('четверта')) {
        return customLabel;
    }
    const match = sensorId.match(/№\s*(\d+)/i) || sensorId.match(/(\d+)/);
    if (match) {
        return `№${match[1]}`;
    }
    return sensorId.replace('Датчик вологості ', '');
};

const CustomTooltip: React.FC<any> = ({ active, payload, label, sensorLabels }) => {
    if (active && payload && payload.length) {
        const formattedDate = new Date(label).toLocaleString('uk-UA', {
            year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
        });
        return (
            <div className="bg-white/95 dark:bg-gray-800/95 backdrop-blur-md p-2.5 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl min-w-[160px]">
                <p className="font-black text-gray-900 dark:text-gray-100 mb-1.5 border-b pb-1 border-gray-100 dark:border-gray-700 text-[10px]">{formattedDate}</p>
                <div className="space-y-1">
                    {payload.map((pld: any, index: number) => {
                       const sensorId = pld.dataKey;
                       const labelText = formatSensorTooltipLabel(sensorId, sensorLabels?.[sensorId]);
                       const rawVal = pld.payload[`raw_${sensorId}`];
                       const stateVal = pld.payload[`state_${sensorId}`];
                       const numVal = pld.value;
                       
                       let valueDisplay = '';
                       if (stateVal === 'AIR') {
                         valueDisplay = 'ПОВІТРЯ (AIR)';
                       } else if (stateVal === 'OUT_OF_RANGE') {
                         valueDisplay = 'OUT OF RANGE';
                       } else if (numVal !== null && numVal !== undefined && !isNaN(Number(numVal))) {
                         valueDisplay = `${Number(numVal).toFixed(1)} / 100`;
                       } else {
                         valueDisplay = '—';
                       }

                       return (
                        <div key={`tooltip-${index}`} className="flex flex-col gap-0.5 text-[11px] border-l-2 pl-2" style={{ borderColor: pld.stroke }}>
                             <div className="flex items-center justify-between gap-2">
                                 <span className="text-gray-500 dark:text-gray-400 font-bold">{labelText}:</span>
                                 <span className="font-black text-gray-900 dark:text-gray-100">{valueDisplay}</span>
                             </div>
                             <div className="flex items-center justify-between text-[9px] opacity-75">
                                 {rawVal !== undefined && rawVal !== null && (
                                     <span className="text-gray-400 font-medium">ADC: {rawVal}</span>
                                 )}
                                 {pld.payload[`temp_${sensorId}`] !== undefined && pld.payload[`temp_${sensorId}`] !== null && (
                                     <span className="font-bold text-orange-600 dark:text-orange-400">
                                         t: {Number(pld.payload[`temp_${sensorId}`]).toFixed(1)}°C
                                     </span>
                                 )}
                             </div>
                        </div>
                       );
                    })}
                </div>
            </div>
        );
    }
    return null;
};

const SoilMoistureChart: React.FC<SoilMoistureChartProps> = ({ 
  data, 
  selectedSensors, 
  zoomDomain, 
  setZoomDomain, 
  colors, 
  sensorLabels,
  preIrrigationThresholds = {}
}) => {
  const [refAreaLeft, setRefAreaLeft] = useState<number | null>(null);
  const [refAreaRight, setRefAreaRight] = useState<number | null>(null);

  const minAxisY = 0;
  const maxAxisY = 100;
  const sortedTicks = [0, 25, 50, 80, 100];

  // Отримуємо унікальні значення передполивної вологості для обраних сенсорів
  const activeThresholds = useMemo(() => {
    const list: { sensor: string; threshold: number; label: string }[] = [];
    const seenValues = new Set<number>();
    
    selectedSensors.forEach(sensor => {
      const thr = preIrrigationThresholds[sensor] || 70;
      const label = formatSensorTooltipLabel(sensor, sensorLabels?.[sensor]);
      if (!seenValues.has(thr)) {
        seenValues.add(thr);
        list.push({ sensor, threshold: thr, label: selectedSensors.length === 1 ? `Передполивний поріг (${thr}%)` : `Поріг ${thr}% (${label})` });
      }
    });
    return list;
  }, [selectedSensors, preIrrigationThresholds, sensorLabels]);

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

  const labelProps = (color: string) => ({
    position: 'insideRight' as const,
    fill: color,
    fontWeight: 900,
    fontSize: 9,
    offset: 5,
    className: "drop-shadow-sm"
  });

  return (
    <div className="w-full h-full relative flex flex-col" style={{ userSelect: 'none' }}>
      <div className="absolute top-2 left-2 z-10 pointer-events-none">
          <div className="px-2.5 py-1 bg-white/90 dark:bg-gray-800/90 backdrop-blur-sm rounded-xl border border-blue-100 dark:border-blue-900/30 shadow-md">
            <p className="text-[10px] font-black uppercase tracking-[0.1em] text-blue-600 dark:text-blue-400">
              Індекс вологості (0–100)
            </p>
          </div>
      </div>

      <div className="flex-grow w-full h-full">
        <ResponsiveContainer width="100%" height="100%">
            <LineChart
            data={data}
            margin={{ top: 10, right: 75, left: -20, bottom: 0 }}
            onMouseDown={(e: any) => e && setRefAreaLeft(e.activeLabel)}
            onMouseMove={(e: any) => e && refAreaLeft && setRefAreaRight(e.activeLabel)}
            onMouseUp={zoom}
            >
            <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.05} />
            <XAxis 
                allowDataOverflow dataKey="timestamp" type="number" scale="time"
                domain={zoomDomain ? [zoomDomain.x1, zoomDomain.x2] : ['auto', 'auto']}
                tickFormatter={(t) => {
                    if (!t || isNaN(t)) return '';
                    try {
                        return new Date(t).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit' });
                    } catch (e) {
                        return '';
                    }
                }}
                height={20} minTickGap={40}
                tick={{ fill: '#94a3b8', fontSize: 8, fontWeight: 900 }} 
                axisLine={false}
                tickLine={false}
            />
            <YAxis 
                domain={[minAxisY, maxAxisY]} 
                ticks={sortedTicks} 
                tick={{ fill: '#1e293b', fontSize: 10, fontWeight: 900 }} 
                axisLine={false} 
                tickLine={false} 
            />
            <Tooltip content={<CustomTooltip sensorLabels={sensorLabels} />} />
            
            {/* Насичені зони станів вологості */}
            {/* 0..25: DRY (Сухо) */}
            <ReferenceArea y1={0} y2={25} fill={UNIFIED_ZONES.dry.color} fillOpacity={0.25} /> 
            {/* 25..50: WILTING (Зона в'янення) */}
            <ReferenceArea y1={25} y2={50} fill={UNIFIED_ZONES.wilting.color} fillOpacity={0.25} /> 
            {/* 50..80: OPTIMAL (Оптимальна вологість) */}
            <ReferenceArea y1={50} y2={80} fill={UNIFIED_ZONES.optimal.color} fillOpacity={0.25} /> 
            {/* 80..100: OVERWET (Перезволоження) */}
            <ReferenceArea y1={80} y2={100} fill={UNIFIED_ZONES.overwet.color} fillOpacity={0.25} /> 

            {/* Межові лінії зон */}
            <ReferenceLine y={80} stroke={UNIFIED_ZONES.overwet.stroke} strokeWidth={1.5} opacity={0.3} />
            <ReferenceLine y={50} stroke={UNIFIED_ZONES.optimal.stroke} strokeWidth={1.5} opacity={0.3} />
            <ReferenceLine y={25} stroke={UNIFIED_ZONES.dry.stroke} strokeWidth={1.5} opacity={0.3} />

            {/* Синя пунктирна лінія передполивної вологості */}
            {activeThresholds.map((item) => (
              <ReferenceLine 
                key={`pre-irrigation-${item.sensor}-${item.threshold}`}
                y={item.threshold} 
                stroke="#2563eb" 
                strokeDasharray="6 4" 
                strokeWidth={2.5} 
                label={{
                  position: 'insideBottomLeft',
                  value: item.label,
                  fill: '#1d4ed8',
                  fontWeight: 900,
                  fontSize: 10,
                  offset: 6,
                  className: "drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)] dark:drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
                }}
              />
            ))}

            {/* Текстові мітки зон */}
            <ReferenceLine y={90} stroke="none" label={{ ...labelProps('#1e40af'), value: 'ПЕРЕЗВОЛ. (80-100)' }} />
            <ReferenceLine y={65} stroke="none" label={{ ...labelProps('#065f46'), value: 'ОПТИМУМ (50-80)' }} />
            <ReferenceLine y={37.5} stroke="none" label={{ ...labelProps('#92400e'), value: "В'ЯНЕННЯ (25-50)" }} />
            <ReferenceLine y={12.5} stroke="none" label={{ ...labelProps('#991b1b'), value: 'СУХО (0-25)' }} />

            {selectedSensors.map((sensor, index) => (
                <Line 
                    key={sensor} 
                    type="monotone" 
                    dataKey={sensor} 
                    stroke={colors[index % colors.length]} 
                    strokeWidth={3} 
                    dot={false} 
                    activeDot={{ r: 6, stroke: '#fff', strokeWidth: 3 }} 
                    connectNulls 
                    animationDuration={600} 
                />
            ))}

            {refAreaLeft && refAreaRight && <ReferenceArea x1={refAreaLeft} x2={refAreaRight} fill="#3b82f6" fillOpacity={0.2} />}
            </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default SoilMoistureChart;
