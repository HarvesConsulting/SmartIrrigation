import React, { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceArea } from 'recharts';
import { MultiSensorChartDataPoint } from '../types';

interface SoilMoistureChartProps {
  data: MultiSensorChartDataPoint[];
  selectedSensors: string[];
  zoomDomain: { x1: number, x2: number } | null;
  setZoomDomain: (domain: { x1: number, x2: number } | null) => void;
}

const COLORS = ['#3b82f6', '#10b981', '#ef4444', '#f97316', '#8b5cf6', '#ec4899', '#f59e0b', '#14b8a6'];

const getZoneInfo = (value: number) => {
    if (value >= 0 && value < 6) return { name: 'Сухо', color: 'text-red-500 dark:text-red-400' };
    if (value >= 6 && value < 9.5) return { name: 'Розрив кап.', color: 'text-yellow-500 dark:text-yellow-400' };
    if (value >= 9.5 && value < 13) return { name: 'Оптимально', color: 'text-green-500 dark:text-green-400' };
    if (value >= 13 && value <= 36) return { name: 'Волого', color: 'text-green-700 dark:text-green-300' };
    return { name: 'N/A', color: 'text-gray-500 dark:text-gray-400' };
};

const CustomTooltip: React.FC<any> = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
        const formattedDate = new Date(label).toLocaleString('uk-UA', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
        });
        return (
            <div className="bg-white/90 dark:bg-gray-800/90 backdrop-blur-sm p-2.5 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg">
                <p className="label font-semibold text-gray-800 dark:text-gray-200 mb-2 text-sm">{`${formattedDate.replace(',', '')}`}</p>
                <div className="space-y-1.5">
                    {payload.map((pld: any, index: number) => {
                        const zone = getZoneInfo(pld.value);
                        return (
                           <div key={`item-${index}`} className="flex items-center gap-2 text-sm">
                                <span className="h-2 w-2 rounded-full flex-shrink-0" style={{ backgroundColor: pld.stroke }}></span>
                                <span className="flex-1 truncate font-medium text-gray-700 dark:text-gray-300" title={pld.dataKey}>
                                    {pld.dataKey}:
                                    <span className="font-bold text-gray-900 dark:text-gray-100 ml-1.5">{`${pld.value}%`}</span>
                                </span>
                                <span className={`font-semibold ${zone.color}`}>{zone.name}</span>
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
  return new Date(tickItem).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');
};

const SoilMoistureChart: React.FC<SoilMoistureChartProps> = ({ data, selectedSensors, zoomDomain, setZoomDomain }) => {
  const [refAreaLeft, setRefAreaLeft] = useState<number | null>(null);
  const [refAreaRight, setRefAreaRight] = useState<number | null>(null);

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
    <div className="w-full h-96" style={{ userSelect: 'none' }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{
            top: 5,
            right: 5,
            left: -30,
            bottom: 0,
          }}
          onMouseDown={(e: any) => e && setRefAreaLeft(e.activeLabel)}
          onMouseMove={(e: any) => e && refAreaLeft && setRefAreaRight(e.activeLabel)}
          onMouseUp={zoom}
          onMouseLeave={() => {
              setRefAreaLeft(null);
              setRefAreaRight(null);
          }}
        >
          <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
          <XAxis 
            allowDataOverflow 
            dataKey="timestamp" 
            type="number" 
            scale="time"
            domain={zoomDomain ? [zoomDomain.x1, zoomDomain.x2] : ['auto', 'auto']}
            tickFormatter={formatXAxis}
            tick={{ fill: 'currentColor', fontSize: 12 }} 
          />
          <YAxis unit="%" tick={{ fill: 'currentColor', fontSize: 12 }} domain={[0, 36]} />
          <Tooltip content={<CustomTooltip />} />
          <Legend />

          {/* Зони вологості */}
          <ReferenceArea y1={0} y2={6} fill="#ef4444" fillOpacity={0.15} label={{ value: 'Сухо', position: 'insideTopLeft', fill: '#b91c1c', fontSize: 12, fontWeight: 'bold', dy: 10, dx: 10 }} />
          <ReferenceArea y1={6} y2={9.5} fill="#facc15" fillOpacity={0.15} label={{ value: 'Розрив кап.', position: 'insideTopLeft', fill: '#a16207', fontSize: 12, fontWeight: 'bold', dy: 10, dx: 10 }} />
          <ReferenceArea y1={9.5} y2={13} fill="#4ade80" fillOpacity={0.2} label={{ value: 'Оптимально', position: 'insideTopLeft', fill: '#166534', fontSize: 12, fontWeight: 'bold', dy: 10, dx: 10 }} />
          <ReferenceArea y1={13} y2={36} fill="#22c55e" fillOpacity={0.25} label={{ value: 'Волого', position: 'insideTopLeft', fill: '#15803d', fontSize: 12, fontWeight: 'bold', dy: 10, dx: 10 }} />
          
          {selectedSensors.map((sensor, index) => (
            <Line 
              key={sensor}
              type="monotone" 
              dataKey={sensor} 
              stroke={COLORS[index % COLORS.length]} 
              strokeWidth={2} 
              activeDot={{ r: 8 }} 
              dot={{r: 3}}
              connectNulls
            />
          ))}

          {refAreaLeft && refAreaRight ? (
            <ReferenceArea x1={refAreaLeft} x2={refAreaRight} strokeOpacity={0.3} fill="blue" fillOpacity={0.1} />
          ) : null}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default SoilMoistureChart;