
import React, { useState, useMemo } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea, ReferenceLine } from 'recharts';
import { MultiSensorChartDataPoint, SoilThresholds } from '../types';
import { getZoneThresholds } from '../utils/zoneHelper';

interface SoilMoistureChartProps {
  data: MultiSensorChartDataPoint[];
  selectedSensors: string[];
  zoomDomain: { x1: number, x2: number } | null;
  setZoomDomain: (domain: { x1: number, x2: number } | null) => void;
  colors: string[];
  soilThresholds: SoilThresholds;
  soilName: string;
}

const CustomTooltip: React.FC<any> = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
        const formattedDate = new Date(label).toLocaleString('uk-UA', {
            year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
        });
        return (
            <div className="bg-white/95 dark:bg-gray-800/95 backdrop-blur-md p-2 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl">
                <p className="font-black text-gray-900 dark:text-gray-100 mb-1.5 border-b pb-1 border-gray-100 dark:border-gray-700 text-[10px]">{formattedDate}</p>
                <div className="space-y-0.5">
                    {payload.map((pld: any, index: number) => (
                       <div key={`tooltip-${index}`} className="flex items-center gap-2 text-[11px]">
                            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: pld.stroke }}></span>
                            <span className="text-gray-500 dark:text-gray-400 font-bold">{pld.dataKey.replace('Датчик вологості ', '№')}:</span>
                            <span className="font-black text-gray-900 dark:text-gray-100">{`${Number(pld.value).toFixed(1)}%`}</span>
                       </div>
                    ))}
                </div>
            </div>
        );
    }
    return null;
};

const SoilMoistureChart: React.FC<SoilMoistureChartProps> = ({ data, selectedSensors, zoomDomain, setZoomDomain, colors, soilThresholds, soilName }) => {
  const [refAreaLeft, setRefAreaLeft] = useState<number | null>(null);
  const [refAreaRight, setRefAreaRight] = useState<number | null>(null);

  const { dry, stress, optimal, max } = getZoneThresholds(soilThresholds);
  
  const isAnyDry = useMemo(() => {
    return data.some(point => 
        selectedSensors.some(sensor => {
            const val = Number(point[sensor]);
            return !isNaN(val) && val <= dry;
        })
    );
  }, [data, selectedSensors, dry]);

  const minAxisY = isAnyDry ? 0 : Math.max(0, dry - 5);

  const sensorValues = data.flatMap(d => selectedSensors.map(s => Number(d[s]) || 0));
  const dataMax = sensorValues.length > 0 ? Math.max(...sensorValues) : 0;
  const maxAxisY = Math.max(max + 5, Math.ceil(dataMax + 2));
  
  const sortedTicks = Array.from(new Set([minAxisY, Math.round(dry), Math.round(stress), Math.round(optimal), Math.round(max), maxAxisY]))
    .filter(t => t >= minAxisY)
    .sort((a, b) => a - b);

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

  const midDry = dry / 2;
  const midStress = (dry + stress) / 2;
  const midOptimal = (stress + optimal) / 2;
  const midWet = (optimal + max) / 2;
  const midOver = (max + maxAxisY) / 2;

  const labelProps = (color: string) => ({
    position: 'insideRight' as const,
    fill: color,
    fontWeight: 900,
    fontSize: 9,
    offset: 5,
    className: "drop-shadow-sm"
  });

  // Насичені кольори для зон
  const zoneColors = {
    dry: "#fecaca",    // red-200
    stress: "#fde68a", // amber-200
    optimal: "#bbf7d0",// green-200
    wet: "#bfdbfe",    // blue-200
    over: "#93c5fd"    // blue-300
  };

  return (
    <div className="w-full h-full relative flex flex-col" style={{ userSelect: 'none' }}>
      <div className="absolute top-2 left-2 z-10 pointer-events-none">
          <div className="px-2.5 py-1 bg-white/90 dark:bg-gray-800/90 backdrop-blur-sm rounded-xl border border-blue-100 dark:border-blue-900/30 shadow-md">
            <p className="text-[10px] font-black uppercase tracking-[0.1em] text-blue-600 dark:text-blue-400">
              {soilName}
            </p>
          </div>
      </div>

      <div className="flex-grow w-full h-full">
        <ResponsiveContainer width="100%" height="100%">
            <LineChart
            data={data}
            margin={{ top: 10, right: 60, left: -20, bottom: 0 }}
            onMouseDown={(e: any) => e && setRefAreaLeft(e.activeLabel)}
            onMouseMove={(e: any) => e && refAreaLeft && setRefAreaRight(e.activeLabel)}
            onMouseUp={zoom}
            >
            <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.05} />
            <XAxis 
                allowDataOverflow dataKey="timestamp" type="number" scale="time"
                domain={zoomDomain ? [zoomDomain.x1, zoomDomain.x2] : ['auto', 'auto']}
                tickFormatter={(t) => new Date(t).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit' })}
                height={20} minTickGap={40}
                tick={{ fill: '#94a3b8', fontSize: 8, fontWeight: 800 }} 
                axisLine={false}
                tickLine={false}
            />
            <YAxis 
                unit="%" 
                tick={{ fill: '#1e293b', fontSize: 10, fontWeight: 900 }} 
                domain={[minAxisY, maxAxisY]} 
                ticks={sortedTicks} 
                axisLine={false} 
                tickLine={false} 
            />
            <Tooltip content={<CustomTooltip />} />
            
            {/* Насичені зони з чіткими межами */}
            {isAnyDry && <ReferenceArea y1={0} y2={dry} fill={zoneColors.dry} fillOpacity={0.2} />} 
            <ReferenceArea y1={dry} y2={stress} fill={zoneColors.stress} fillOpacity={0.2} /> 
            <ReferenceArea y1={stress} y2={optimal} fill={zoneColors.optimal} fillOpacity={0.2} /> 
            <ReferenceArea y1={optimal} y2={max} fill={zoneColors.wet} fillOpacity={0.2} /> 
            <ReferenceArea y1={max} y2={maxAxisY} fill={zoneColors.over} fillOpacity={0.2} /> 

            {/* Чіткі межові лінії */}
            <ReferenceLine y={max} stroke="#2563eb" strokeWidth={1.5} opacity={0.6} />
            <ReferenceLine y={optimal} stroke="#16a34a" strokeWidth={1.5} opacity={0.6} />
            <ReferenceLine y={stress} stroke="#d97706" strokeWidth={1.5} opacity={0.6} />
            <ReferenceLine y={dry} stroke="#dc2626" strokeWidth={1.5} opacity={0.6} />

            {/* Мітки зон */}
            <ReferenceLine y={midOver} stroke="none" label={{ ...labelProps('#1e40af'), value: 'ПЕРЕЗВОЛ.' }} />
            <ReferenceLine y={midWet} stroke="none" label={{ ...labelProps('#1d4ed8'), value: 'ВОЛОГО' }} />
            <ReferenceLine y={midOptimal} stroke="none" label={{ ...labelProps('#065f46'), value: 'ОПТИМУМ' }} />
            <ReferenceLine y={midStress} stroke="none" label={{ ...labelProps('#92400e'), value: 'СТРЕС' }} />
            {isAnyDry && <ReferenceLine y={midDry} stroke="none" label={{ ...labelProps('#991b1b'), value: 'СУХО' }} />}

            {selectedSensors.map((sensor, index) => (
                <Line 
                    key={sensor} 
                    type="monotone" 
                    dataKey={sensor} 
                    stroke={colors[index % colors.length]} 
                    strokeWidth={3} 
                    dot={false} 
                    activeDot={{ r: 6, stroke: '#fff', strokeWidth: 3, shadow: '0 0 10px rgba(0,0,0,0.5)' }} 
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
