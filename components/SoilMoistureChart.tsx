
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
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        });

        return (
            <div className="bg-white dark:bg-gray-800 p-3 border border-gray-200 dark:border-gray-700 rounded-lg shadow-xl">
                <p className="font-bold text-gray-900 dark:text-gray-100 mb-2 border-b pb-1 border-gray-100 dark:border-gray-700 text-xs">{formattedDate}</p>
                <div className="space-y-1">
                    {payload.map((pld: any, index: number) => (
                       <div key={`tooltip-${index}`} className="flex items-center gap-2 text-sm">
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: pld.stroke }}></span>
                            <span className="text-gray-500 dark:text-gray-400 text-xs font-bold">{pld.dataKey}:</span>
                            <span className="font-black text-gray-900 dark:text-gray-100">{`${Number(pld.value).toFixed(1)}%`}</span>
                       </div>
                    ))}
                </div>
            </div>
        );
    }
    return null;
};

const formatXAxis = (tickItem: number) => {
  return new Date(tickItem).toLocaleString('uk-UA', { 
    day: '2-digit', 
    month: '2-digit', 
    hour: '2-digit', 
    minute: '2-digit' 
  });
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
        setRefAreaLeft(null);
        setRefAreaRight(null);
        return;
    }
    let left = refAreaLeft;
    let right = refAreaRight;
    if (left > right) [left, right] = [right, left];
    setZoomDomain({ x1: left, x2: right });
    setRefAreaLeft(null);
    setRefAreaRight(null);
  };

  return (
    <div className="w-full h-full relative" style={{ userSelect: 'none' }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 20, right: 20, left: -20, bottom: 60 }}
          onMouseDown={(e: any) => e && setRefAreaLeft(e.activeLabel)}
          onMouseMove={(e: any) => e && refAreaLeft && setRefAreaRight(e.activeLabel)}
          onMouseUp={zoom}
        >
          <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.1} />
          
          <XAxis 
            allowDataOverflow 
            dataKey="timestamp" 
            type="number" 
            scale="time"
            domain={zoomDomain ? [zoomDomain.x1, zoomDomain.x2] : ['auto', 'auto']}
            tickFormatter={formatXAxis}
            height={70}
            minTickGap={40}
            tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 700, angle: -45, textAnchor: 'end' }} 
          />
          
          <YAxis 
            unit="%" 
            tick={{ fill: '#64748b', fontSize: 11, fontWeight: 700 }} 
            domain={[0, maxAxisY]} 
            ticks={sortedTicks}
            axisLine={false}
            tickLine={false}
          />
          
          <Tooltip content={<CustomTooltip />} />
          
          {/* Зони як на скріншоті */}
          <ReferenceArea y1={0} y2={dry} fill="#fee2e2" fillOpacity={0.4} /> 
          <ReferenceArea y1={dry} y2={stress} fill="#fff7ed" fillOpacity={0.5} /> 
          <ReferenceArea y1={stress} y2={optimal} fill="#f0fdf4" fillOpacity={0.6} /> 
          <ReferenceArea y1={optimal} y2={max} fill="#ecfdf5" fillOpacity={0.7} /> 
          <ReferenceArea y1={max} y2={maxAxisY} fill="#f0f9ff" fillOpacity={0.5} /> 

          {/* Лінії ПУНКТИРОМ та Підписи ЗЛІВА як на скріншоті */}
          <ReferenceLine 
            y={maxAxisY} 
            stroke="none" 
            label={{ position: 'insideTopLeft', value: 'Перезвол.', fill: '#2563eb', fontWeight: 800, fontSize: 11, offset: 10 }} 
          />
          <ReferenceLine 
            y={max} 
            stroke="#10b981" 
            strokeWidth={1.5} 
            strokeDasharray="5 5"
            label={{ position: 'insideTopLeft', value: 'Волого', fill: '#059669', fontWeight: 800, fontSize: 11, offset: 10 }} 
          />
          <ReferenceLine 
            y={optimal} 
            stroke="#059669" 
            strokeWidth={1.5} 
            strokeDasharray="5 5"
            label={{ position: 'insideTopLeft', value: 'Оптимум', fill: '#064e3b', fontWeight: 800, fontSize: 11, offset: 10 }} 
          />
          <ReferenceLine 
            y={stress} 
            stroke="#f59e0b" 
            strokeWidth={1} 
            strokeDasharray="5 5"
            label={{ position: 'insideTopLeft', value: 'Вол. зав’ядання', fill: '#92400e', fontWeight: 800, fontSize: 11, offset: 10 }} 
          />
          <ReferenceLine 
            y={dry} 
            stroke="#ef4444" 
            strokeWidth={1} 
            strokeDasharray="5 5"
            label={{ position: 'insideTopLeft', value: 'Сухо', fill: '#991b1b', fontWeight: 800, fontSize: 11, offset: 10 }} 
          />

          {selectedSensors.map((sensor, index) => {
            const color = colors[index % colors.length];
            return (
              <Line 
                key={sensor}
                type="monotone" 
                dataKey={sensor} 
                stroke={color}
                strokeWidth={2.5} 
                dot={false}
                activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }}
                connectNulls
                animationDuration={800}
              />
            );
          })}

          {refAreaLeft && refAreaRight ? (
            <ReferenceArea x1={refAreaLeft} x2={refAreaRight} fill="#3b82f6" fillOpacity={0.05} />
          ) : null}
        </LineChart>
      </ResponsiveContainer>

      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 pointer-events-none">
        <div className="flex items-center gap-2 px-4 py-1.5 bg-white/60 dark:bg-gray-800/60 backdrop-blur-md border border-gray-200 dark:border-gray-700 rounded-full shadow-sm">
            <SproutIcon className="w-3.5 h-3.5 text-green-600" />
            <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 dark:text-gray-500">
                Конфігурація: <span className="text-blue-600 ml-1">{soilName}</span>
            </span>
        </div>
      </div>
    </div>
  );
};

export default SoilMoistureChart;
