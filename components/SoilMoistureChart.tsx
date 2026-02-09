
import React, { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea, ReferenceLine } from 'recharts';
import { MultiSensorChartDataPoint, SoilThresholds } from '../types';
import { getZoneThresholds } from '../utils/zoneHelper';
import { SproutIcon } from './icons/SproutIcon';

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
            <div className="bg-white dark:bg-gray-800 p-3 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl">
                <p className="font-bold text-gray-900 dark:text-gray-100 mb-2 border-b pb-1 border-gray-100 dark:border-gray-700 text-xs">{formattedDate}</p>
                <div className="space-y-1">
                    {payload.map((pld: any, index: number) => (
                       <div key={`tooltip-${index}`} className="flex items-center gap-2 text-sm">
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: pld.stroke }}></span>
                            <span className="text-gray-500 dark:text-gray-400 text-xs font-bold">{pld.dataKey.replace('Датчик вологості ', 'Дв ')}:</span>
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
  const sensorValues = data.flatMap(d => selectedSensors.map(s => Number(d[s]) || 0));
  const dataMax = sensorValues.length > 0 ? Math.max(...sensorValues) : 0;
  const maxAxisY = Math.max(max + 5, Math.ceil(dataMax + 2));
  const sortedTicks = Array.from(new Set([0, dry, Math.round(stress), optimal, max, maxAxisY])).sort((a, b) => a - b);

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

  // Розрахунок середніх точок для підписів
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
    offset: 10
  });

  return (
    <div className="w-full h-full flex flex-col" style={{ userSelect: 'none' }}>
      {/* Soil Configuration Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between px-4 py-2 mb-2 border-b border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/30 rounded-t-2xl gap-3">
        <div className="flex items-center gap-2">
            <div className="p-1.5 bg-green-500/10 rounded-lg">
                <SproutIcon className="w-4 h-4 text-green-600 dark:text-green-400" />
            </div>
            <div>
                <p className="text-[9px] font-black uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500 leading-none mb-0.5">Тип ґрунту (Група)</p>
                <h3 className="text-sm font-black text-gray-900 dark:text-white">{soilName}</h3>
            </div>
        </div>
        
        <div className="flex flex-wrap justify-end gap-x-4 gap-y-1">
            {selectedSensors.map((sensor, index) => (
                <div key={sensor} className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: colors[index % colors.length] }}></span>
                    <span className="text-[10px] font-black text-gray-600 dark:text-gray-300 uppercase tracking-wide">
                        {sensor.replace('Датчик вологості ', 'Дв ')}
                    </span>
                </div>
            ))}
        </div>
      </div>

      <div className="flex-grow relative">
        <ResponsiveContainer width="100%" height="100%">
            <LineChart
            data={data}
            margin={{ top: 15, right: 70, left: -15, bottom: 5 }}
            onMouseDown={(e: any) => e && setRefAreaLeft(e.activeLabel)}
            onMouseMove={(e: any) => e && refAreaLeft && setRefAreaRight(e.activeLabel)}
            onMouseUp={zoom}
            >
            <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.1} />
            <XAxis 
                allowDataOverflow dataKey="timestamp" type="number" scale="time"
                domain={zoomDomain ? [zoomDomain.x1, zoomDomain.x2] : ['auto', 'auto']}
                tickFormatter={(t) => new Date(t).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                height={35} minTickGap={30}
                tick={{ fill: '#94a3b8', fontSize: 9, fontWeight: 800, angle: -25, textAnchor: 'end' }} 
            />
            <YAxis 
                unit="%" 
                tick={{ fill: '#475569', fontSize: 12, fontWeight: 800 }} 
                domain={[0, maxAxisY]} 
                ticks={sortedTicks} 
                axisLine={false} 
                tickLine={false} 
            />
            <Tooltip content={<CustomTooltip />} />
            
            <ReferenceArea y1={0} y2={dry} fill="#fee2e2" fillOpacity={0.4} /> 
            <ReferenceArea y1={dry} y2={stress} fill="#fff7ed" fillOpacity={0.5} /> 
            <ReferenceArea y1={stress} y2={optimal} fill="#f0fdf4" fillOpacity={0.6} /> 
            <ReferenceArea y1={optimal} y2={max} fill="#eff6ff" fillOpacity={0.7} /> 
            <ReferenceArea y1={max} y2={maxAxisY} fill="#dbeafe" fillOpacity={0.8} /> 

            {/* Пунктирні лінії меж */}
            <ReferenceLine y={max} stroke="#3b82f6" strokeWidth={1} strokeDasharray="5 5" />
            <ReferenceLine y={optimal} stroke="#059669" strokeWidth={1} strokeDasharray="5 5" />
            <ReferenceLine y={stress} stroke="#f59e0b" strokeWidth={1} strokeDasharray="5 5" />
            <ReferenceLine y={dry} stroke="#ef4444" strokeWidth={1} strokeDasharray="5 5" />

            {/* Підписи по центру зон (праворуч) */}
            <ReferenceLine y={midOver} stroke="none" label={{ ...labelProps('#1e40af'), value: 'ПЕРЕЗВОЛ.' }} />
            <ReferenceLine y={midWet} stroke="none" label={{ ...labelProps('#1d4ed8'), value: 'ВОЛОГО' }} />
            <ReferenceLine y={midOptimal} stroke="none" label={{ ...labelProps('#065f46'), value: 'ОПТИМУМ' }} />
            <ReferenceLine y={midStress} stroke="none" label={{ ...labelProps('#92400e'), value: 'СТРЕС' }} />
            <ReferenceLine y={midDry} stroke="none" label={{ ...labelProps('#991b1b'), value: 'СУХО' }} />

            {selectedSensors.map((sensor, index) => (
                <Line key={sensor} type="monotone" dataKey={sensor} stroke={colors[index % colors.length]} strokeWidth={2.5} dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} connectNulls animationDuration={800} />
            ))}

            {refAreaLeft && refAreaRight && <ReferenceArea x1={refAreaLeft} x2={refAreaRight} fill="#3b82f6" fillOpacity={0.1} />}
            </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default SoilMoistureChart;
