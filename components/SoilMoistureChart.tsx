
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
            <div className="bg-white/95 dark:bg-gray-800/95 backdrop-blur-md p-3 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl ring-1 ring-black/5">
                <p className="label font-bold text-gray-900 dark:text-gray-100 mb-2 text-[10px] uppercase tracking-tighter border-b pb-1.5 border-gray-100 dark:border-gray-700">{formattedDate}</p>
                <div className="space-y-1.5">
                    {uniquePayload.map((pld: any, index: number) => (
                       <div key={`item-${index}`} className="flex items-center justify-between gap-6 text-sm">
                            <div className="flex items-center gap-2">
                                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: pld.stroke }}></span>
                                <span className="font-medium text-gray-500 dark:text-gray-400 text-xs">{pld.dataKey}</span>
                            </div>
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
          margin={{ top: 10, right: 40, left: -20, bottom: 60 }}
          onMouseDown={(e: any) => e && setRefAreaLeft(e.activeLabel)}
          onMouseMove={(e: any) => e && refAreaLeft && setRefAreaRight(e.activeLabel)}
          onMouseUp={zoom}
          onMouseLeave={() => { setRefAreaLeft(null); setRefAreaRight(null); }}
        >
          <defs>
            {selectedSensors.map((_, index) => (
              <linearGradient key={`gradient-${index}`} id={`colorGradient-${index}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={colors[index % colors.length]} stopOpacity={0.15}/>
                <stop offset="95%" stopColor={colors[index % colors.length]} stopOpacity={0}/>
              </linearGradient>
            ))}
          </defs>
          
          <CartesianGrid strokeDasharray="5 5" vertical={false} strokeOpacity={0.05} />
          
          <XAxis 
            allowDataOverflow 
            dataKey="timestamp" 
            type="number" 
            scale="time"
            domain={zoomDomain ? [zoomDomain.x1, zoomDomain.x2] : ['auto', 'auto']}
            tickFormatter={formatXAxis}
            height={70}
            minTickGap={40}
            tick={{ fill: '#9ca3af', fontSize: 10, fontWeight: 700, angle: -45, textAnchor: 'end' }} 
            axisLine={{ stroke: '#e5e7eb', strokeOpacity: 0.5 }}
          />
          
          <YAxis 
            unit="%" 
            tick={{ fill: '#6b7280', fontSize: 10, fontWeight: 800 }} 
            domain={[0, maxAxisY]} 
            ticks={sortedTicks}
            axisLine={false}
            tickLine={false}
          />
          
          <Tooltip content={<CustomTooltip />} />
          
          {/* Зони */}
          <ReferenceArea y1={0} y2={dry} fill="#ef4444" fillOpacity={0.06} />
          <ReferenceArea y1={dry} y2={stress} fill="#facc15" fillOpacity={0.06} />
          <ReferenceArea y1={stress} y2={optimal} fill="#4ade80" fillOpacity={0.1} />
          <ReferenceArea y1={optimal} y2={max} fill="#22c55e" fillOpacity={0.12} />
          <ReferenceArea y1={max} y2={maxAxisY} fill="#3b82f6" fillOpacity={0.04} />

          {/* Професійні опорні лінії */}
          <ReferenceLine y={dry} stroke="#f87171" strokeWidth={1} strokeDasharray="3 3" />
          <ReferenceLine y={stress} stroke="#fbbf24" strokeWidth={1} strokeDasharray="3 3" />
          <ReferenceLine y={optimal} stroke="#4ade80" strokeWidth={1} strokeDasharray="3 3" />
          <ReferenceLine y={max} stroke="#60a5fa" strokeWidth={1} strokeDasharray="3 3" />

          {/* Професійні мітки (Tag style) */}
          <ReferenceLine y={dry} label={{ position: 'right', value: 'PWP', fill: '#f87171', fontSize: 9, fontWeight: 900, offset: 10 }} />
          <ReferenceLine y={stress} label={{ position: 'right', value: 'BRK', fill: '#d97706', fontSize: 9, fontWeight: 900, offset: 10 }} />
          <ReferenceLine y={optimal} label={{ position: 'right', value: 'FC', fill: '#16a34a', fontSize: 9, fontWeight: 900, offset: 10 }} />
          <ReferenceLine y={max} label={{ position: 'right', value: 'SAT', fill: '#2563eb', fontSize: 9, fontWeight: 900, offset: 10 }} />

          {selectedSensors.map((sensor, index) => {
            const color = colors[index % colors.length];
            return (
              <React.Fragment key={sensor}>
                {/* Підкладка-градієнт */}
                <Area
                  type="monotone"
                  dataKey={sensor}
                  stroke="none"
                  fill={`url(#colorGradient-${index})`}
                  connectNulls
                  animationDuration={1000}
                />
                
                {/* Ефект Glow (світіння) */}
                <Line
                  type="monotone"
                  dataKey={sensor}
                  stroke={color}
                  strokeWidth={6}
                  strokeOpacity={0.1}
                  dot={false}
                  activeDot={false}
                  connectNulls
                  animationDuration={1000}
                />

                {/* Основна лінія */}
                <Line 
                  type="monotone" 
                  dataKey={sensor} 
                  stroke={color}
                  strokeWidth={2.5} 
                  activeDot={{ 
                    r: 5, 
                    stroke: '#fff', 
                    strokeWidth: 2, 
                    fill: color,
                    className: "shadow-lg" 
                  }} 
                  dot={{ r: 1, fill: color, fillOpacity: 0.6, strokeWidth: 0 }}
                  connectNulls
                  animationDuration={1000}
                />
              </React.Fragment>
            );
          })}

          {refAreaLeft && refAreaRight ? (
            <ReferenceArea x1={refAreaLeft} x2={refAreaRight} fill="#3b82f6" fillOpacity={0.05} />
          ) : null}
        </LineChart>
      </ResponsiveContainer>

      {/* Нижня плашка типу грунту */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 pointer-events-none">
        <div className="flex items-center gap-2 px-4 py-1.5 bg-white/60 dark:bg-gray-800/60 backdrop-blur-md border border-gray-200 dark:border-gray-700 rounded-2xl shadow-sm ring-1 ring-black/5">
            <SproutIcon className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
            <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 dark:text-gray-500">
                Конфігурація: <span className="text-gray-900 dark:text-gray-100 ml-1">{soilName}</span>
            </span>
        </div>
      </div>
    </div>
  );
};

export default SoilMoistureChart;
