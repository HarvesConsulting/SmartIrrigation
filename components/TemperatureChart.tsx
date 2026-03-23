
import React, { useState, useMemo } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea } from 'recharts';
import { MultiSensorChartDataPoint } from '../types';

interface TemperatureChartProps {
  data: MultiSensorChartDataPoint[];
  selectedSensors: string[];
  zoomDomain: { x1: number, x2: number } | null;
  setZoomDomain: (domain: { x1: number, x2: number } | null) => void;
  colors: string[];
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
                            <span className="text-gray-500 dark:text-gray-400 font-bold">{pld.dataKey.replace('temp_Датчик вологості ', '№')}:</span>
                            <span className="font-black text-gray-900 dark:text-gray-100">{`${Number(pld.value).toFixed(1)}°C`}</span>
                       </div>
                    ))}
                </div>
            </div>
        );
    }
    return null;
};

const TemperatureChart: React.FC<TemperatureChartProps> = ({ data, selectedSensors, zoomDomain, setZoomDomain, colors }) => {
  const [refAreaLeft, setRefAreaLeft] = useState<number | null>(null);
  const [refAreaRight, setRefAreaRight] = useState<number | null>(null);

  const tempKeys = useMemo(() => selectedSensors.map(s => `temp_${s}`), [selectedSensors]);

  const sensorValues = data.flatMap(d => tempKeys.map(k => Number(d[k])).filter(v => !isNaN(v) && v !== null));
  const dataMin = sensorValues.length > 0 ? Math.min(...sensorValues) : 0;
  const dataMax = sensorValues.length > 0 ? Math.max(...sensorValues) : 40;
  
  const minAxisY = Math.floor(dataMin - 2);
  const maxAxisY = Math.ceil(dataMax + 2);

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
    <div className="w-full h-full relative flex flex-col" style={{ userSelect: 'none' }}>
      <div className="absolute top-2 left-2 z-10 pointer-events-none">
          <div className="px-2.5 py-1 bg-white/90 dark:bg-gray-800/90 backdrop-blur-sm rounded-xl border border-orange-100 dark:border-orange-900/30 shadow-md">
            <p className="text-[10px] font-black uppercase tracking-[0.1em] text-orange-600 dark:text-orange-400">
              Температура ґрунту (°C)
            </p>
          </div>
      </div>

      <div className="flex-grow w-full h-full">
        <ResponsiveContainer width="100%" height="100%">
            <LineChart
            data={data}
            margin={{ top: 10, right: 30, left: -20, bottom: 0 }}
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
                tick={{ fill: '#94a3b8', fontSize: 8, fontWeight: 900 }} 
                axisLine={false}
                tickLine={false}
            />
            <YAxis 
                unit="°" 
                tick={{ fill: '#1e293b', fontSize: 10, fontWeight: 900 }} 
                domain={[minAxisY, maxAxisY]} 
                axisLine={false} 
                tickLine={false} 
            />
            <Tooltip content={<CustomTooltip />} />
            
            {tempKeys.map((key, index) => (
                <Line 
                    key={key} 
                    type="monotone" 
                    dataKey={key} 
                    stroke={colors[index % colors.length]} 
                    strokeWidth={3} 
                    dot={false} 
                    activeDot={{ r: 6, stroke: '#fff', strokeWidth: 3, shadow: '0 0 10px rgba(0,0,0,0.5)' }} 
                    connectNulls 
                    animationDuration={600} 
                />
            ))}

            {refAreaLeft && refAreaRight && <ReferenceArea x1={refAreaLeft} x2={refAreaRight} fill="#f97316" fillOpacity={0.1} />}
            </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default TemperatureChart;
