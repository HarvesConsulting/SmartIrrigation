
import React, { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea, ReferenceLine, Area } from 'recharts';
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

        const uniquePayload = payload.reduce((acc: any[], current: any) => {
            if (!acc.some(item => item.dataKey === current.dataKey)) {
                acc.push(current);
            }
            return acc;
        }, []);

        return (
            <div className="bg-white/95 dark:bg-gray-800/95 backdrop-blur-sm p-3 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl">
                <p className="label font-bold text-gray-900 dark:text-gray-100 mb-2.5 text-xs uppercase tracking-wider border-b pb-1.5 border-gray-100 dark:border-gray-700">{formattedDate}</p>
                <div className="space-y-2">
                    {uniquePayload.map((pld: any, index: number) => {
                        return (
                           <div key={`item-${index}`} className="flex items-center gap-3 text-sm">
                                <span className="h-2.5 w-2.5 rounded-full flex-shrink-0 shadow-sm" style={{ backgroundColor: pld.stroke }}></span>
                                <span className="flex-1 truncate font-semibold text-gray-700 dark:text-gray-300">
                                    {pld.dataKey}:
                                    <span className="font-black text-gray-900 dark:text-gray-100 ml-2">{`${Number(pld.value).toFixed(1)}%`}</span>
                                </span>
                           </div>
                        );
                    })}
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

  const yAxisTicks = [0, dry, Math.round(stress), optimal, max];
  const sortedTicks = Array.from(new Set(yAxisTicks)).sort((a, b) => a - b);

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
          margin={{
            top: 20,
            right: 20,
            left: -20,
            bottom: 60,
          }}
          onMouseDown={(e: any) => e && setRefAreaLeft(e.activeLabel)}
          onMouseMove={(e: any) => e && refAreaLeft && setRefAreaRight(e.activeLabel)}
          onMouseUp={zoom}
          onMouseLeave={() => {
              setRefAreaLeft(null);
              setRefAreaRight(null);
          }}
        >
          <defs>
            {selectedSensors.map((_, index) => {
              const color = colors[index % colors.length];
              return (
                <linearGradient key={`gradient-${index}`} id={`colorGradient-${index}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={color} stopOpacity={0.3}/>
                  <stop offset="95%" stopColor={color} stopOpacity={0}/>
                </linearGradient>
              );
            })}
          </defs>
          <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.1} />
          <XAxis 
            allowDataOverflow 
            dataKey="timestamp" 
            type="number" 
            scale="time"
            domain={zoomDomain ? [zoomDomain.x1, zoomDomain.x2] : ['auto', 'auto']}
            tickFormatter={formatXAxis}
            height={70}
            minTickGap={30}
            tick={{ 
              fill: '#9ca3af', 
              fontSize: 10,
              fontWeight: 700,
              angle: -45, 
              textAnchor: 'end' 
            }} 
          />
          <YAxis 
            unit="%" 
            tick={{ fill: '#6b7280', fontSize: 11, fontWeight: 600 }} 
            domain={[0, maxAxisY]} 
            ticks={sortedTicks}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<CustomTooltip />} />
          
          {/* Кольорові зони */}
          <ReferenceArea y1={0} y2={dry} fill="#ef4444" fillOpacity={0.08} />
          <ReferenceArea y1={dry} y2={stress} fill="#facc15" fillOpacity={0.08} />
          <ReferenceArea y1={stress} y2={optimal} fill="#4ade80" fillOpacity={0.12} />
          <ReferenceArea y1={optimal} y2={max} fill="#22c55e" fillOpacity={0.15} />
          <ReferenceArea y1={max} y2={maxAxisY} fill="#3b82f6" fillOpacity={0.05} />

          {/* Чіткі роздільні лінії між зонами */}
          <ReferenceLine y={dry} stroke="#dc2626" strokeWidth={1} strokeDasharray="4 4" label={{ value: 'PWP', position: 'right', fill: '#dc2626', fontSize: 10, fontWeight: 'bold' }} />
          <ReferenceLine y={stress} stroke="#ca8a04" strokeWidth={1} strokeDasharray="4 4" label={{ value: 'BRK', position: 'right', fill: '#ca8a04', fontSize: 10, fontWeight: 'bold' }} />
          <ReferenceLine y={optimal} stroke="#16a34a" strokeWidth={1} strokeDasharray="4 4" label={{ value: 'FC', position: 'right', fill: '#16a34a', fontSize: 10, fontWeight: 'bold' }} />
          <ReferenceLine y={max} stroke="#2563eb" strokeWidth={1} strokeDasharray="4 4" label={{ value: 'SAT', position: 'right', fill: '#2563eb', fontSize: 10, fontWeight: 'bold' }} />

          {/* Текстові мітки зон */}
          <ReferenceArea y1={0} y2={dry} fill="none" label={{ value: 'СУХО', position: 'insideBottomLeft', fill: '#b91c1c', fontSize: 9, fontWeight: 900, dy: -10, dx: 10 }} />
          <ReferenceArea y1={dry} y2={stress} fill="none" label={{ value: 'КРИТИЧНО', position: 'insideBottomLeft', fill: '#a16207', fontSize: 9, fontWeight: 900, dy: -10, dx: 10 }} />
          <ReferenceArea y1={stress} y2={optimal} fill="none" label={{ value: 'ОПТИМУМ', position: 'insideBottomLeft', fill: '#166534', fontSize: 9, fontWeight: 900, dy: -10, dx: 10 }} />
          <ReferenceArea y1={optimal} y2={max} fill="none" label={{ value: 'ВОЛОГО', position: 'insideBottomLeft', fill: '#15803d', fontSize: 9, fontWeight: 900, dy: -10, dx: 10 }} />

          {selectedSensors.map((sensor, index) => {
            const color = colors[index % colors.length];
            return (
              <React.Fragment key={sensor}>
                <Area
                  type="monotone"
                  dataKey={sensor}
                  stroke="none"
                  fill={`url(#colorGradient-${index})`}
                  connectNulls
                  animationDuration={1500}
                />
                <Line 
                  type="monotone" 
                  dataKey={sensor} 
                  stroke={color}
                  strokeWidth={3} 
                  activeDot={{ r: 6, stroke: 'white', strokeWidth: 2, fill: color }} 
                  dot={false}
                  connectNulls
                  animationDuration={1500}
                />
              </React.Fragment>
            );
          })}

          {refAreaLeft && refAreaRight ? (
            <ReferenceArea x1={refAreaLeft} x2={refAreaRight} strokeOpacity={0.3} fill="#3b82f6" fillOpacity={0.1} />
          ) : null}
        </LineChart>
      </ResponsiveContainer>

      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 pointer-events-none">
        <div className="flex items-center gap-2 px-4 py-1.5 bg-gray-50/80 dark:bg-gray-800/80 backdrop-blur-sm border border-gray-200 dark:border-gray-700 rounded-full shadow-sm">
            <SproutIcon className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
            <span className="text-[10px] font-black uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Тип ґрунту: <span className="text-gray-900 dark:text-gray-100 ml-1">{soilName}</span>
            </span>
        </div>
      </div>
    </div>
  );
};

export default SoilMoistureChart;
