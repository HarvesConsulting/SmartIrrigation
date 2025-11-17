import React, { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea, Area } from 'recharts';
import { MultiSensorChartDataPoint } from '../types';

interface SoilMoistureChartProps {
  data: MultiSensorChartDataPoint[];
  selectedSensors: string[];
  zoomDomain: { x1: number, x2: number } | null;
  setZoomDomain: (domain: { x1: number, x2: number } | null) => void;
  colors: string[];
}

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

        // Оскільки ми маємо і Line, і Area для кожного датчика, payload містить дублікати.
        // Фільтруємо, щоб залишити тільки унікальні записи по dataKey.
        const uniquePayload = payload.reduce((acc: any[], current: any) => {
            if (!acc.some(item => item.dataKey === current.dataKey)) {
                acc.push(current);
            }
            return acc;
        }, []);

        return (
            <div className="bg-white/90 dark:bg-gray-800/90 backdrop-blur-sm p-2.5 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg">
                <p className="label font-semibold text-gray-800 dark:text-gray-200 mb-2 text-sm">{`${formattedDate.replace(',', '')}`}</p>
                <div className="space-y-1.5">
                    {uniquePayload.map((pld: any, index: number) => {
                        return (
                           <div key={`item-${index}`} className="flex items-center gap-2 text-sm">
                                <span className="h-2 w-2 rounded-full flex-shrink-0" style={{ backgroundColor: pld.stroke }}></span>
                                <span className="flex-1 truncate font-medium text-gray-700 dark:text-gray-300" title={pld.dataKey}>
                                    {pld.dataKey}:
                                    <span className="font-bold text-gray-900 dark:text-gray-100 ml-1.5">{`${pld.value}%`}</span>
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
  return new Date(tickItem).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');
};

const SoilMoistureChart: React.FC<SoilMoistureChartProps> = ({ data, selectedSensors, zoomDomain, setZoomDomain, colors }) => {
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
          <defs>
            {selectedSensors.map((_, index) => {
              const color = colors[index % colors.length];
              return (
                <linearGradient key={`gradient-${index}`} id={`colorGradient-${index}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={color} stopOpacity={0.4}/>
                  <stop offset="95%" stopColor={color} stopOpacity={0}/>
                </linearGradient>
              );
            })}
          </defs>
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
          
          {/* Зони вологості */}
          <ReferenceArea y1={0} y2={6} fill="#ef4444" fillOpacity={0.15} label={{ value: 'Сухо', position: 'insideTopLeft', fill: '#b91c1c', fontSize: 12, fontWeight: 'bold', dy: 10, dx: 10 }} />
          <ReferenceArea y1={6} y2={9.5} fill="#facc15" fillOpacity={0.15} label={{ value: 'Розрив кап.', position: 'insideTopLeft', fill: '#a16207', fontSize: 12, fontWeight: 'bold', dy: 10, dx: 10 }} />
          <ReferenceArea y1={9.5} y2={13} fill="#4ade80" fillOpacity={0.2} label={{ value: 'Оптимально', position: 'insideTopLeft', fill: '#166534', fontSize: 12, fontWeight: 'bold', dy: 10, dx: 10 }} />
          <ReferenceArea y1={13} y2={36} fill="#22c55e" fillOpacity={0.25} label={{ value: 'Волого', position: 'insideTopLeft', fill: '#15803d', fontSize: 12, fontWeight: 'bold', dy: 10, dx: 10 }} />
          
          {selectedSensors.map((sensor, index) => {
            const color = colors[index % colors.length];
            return (
              <React.Fragment key={sensor}>
                <Line 
                  type="monotone" 
                  dataKey={sensor} 
                  stroke={color}
                  strokeWidth={2.5} 
                  activeDot={{ r: 7, stroke: 'white', strokeWidth: 2, fill: color }} 
                  dot={false}
                  connectNulls
                />
                 <Area
                  type="monotone"
                  dataKey={sensor}
                  stroke="none"
                  fill={`url(#colorGradient-${index})`}
                  connectNulls
                />
              </React.Fragment>
            );
          })}

          {refAreaLeft && refAreaRight ? (
            <ReferenceArea x1={refAreaLeft} x2={refAreaRight} strokeOpacity={0.3} fill="blue" fillOpacity={0.1} />
          ) : null}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default SoilMoistureChart;
