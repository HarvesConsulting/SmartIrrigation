
import React from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceArea } from 'recharts';
import { ChartDataPoint } from '../types';

interface SoilMoistureChartProps {
  data: ChartDataPoint[];
  sensorName: string;
}

const getZoneInfo = (value: number) => {
    if (value >= 0 && value < 6) return { name: 'Сухо', color: 'text-red-500 dark:text-red-400' };
    if (value >= 6 && value < 9.5) return { name: 'Вологість розриву капілярів', color: 'text-yellow-500 dark:text-yellow-400' };
    if (value >= 9.5 && value < 13) return { name: 'Оптимально', color: 'text-green-500 dark:text-green-400' };
    if (value >= 13 && value <= 36) return { name: 'Волого', color: 'text-green-700 dark:text-green-300' };
    return { name: 'N/A', color: 'text-gray-500 dark:text-gray-400' };
};

const CustomTooltip: React.FC<any> = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
        const value = payload[0].value;
        const zone = getZoneInfo(value);
        return (
            <div className="bg-white dark:bg-gray-800 p-4 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg">
                <p className="label font-bold text-gray-800 dark:text-gray-200">{`Дата: ${label}`}</p>
                <p className="intro text-blue-500 dark:text-blue-400">{`Вологість: ${value}%`}</p>
                <p className={`intro font-semibold ${zone.color}`}>{`Зона: ${zone.name}`}</p>
            </div>
        );
    }
    return null;
};


const SoilMoistureChart: React.FC<SoilMoistureChartProps> = ({ data, sensorName }) => {
  return (
    <div className="w-full h-96 bg-white dark:bg-gray-800 p-4 rounded-lg shadow-lg">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{
            top: 5,
            right: 30,
            left: 0,
            bottom: 5,
          }}
        >
          <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
          <XAxis dataKey="date" tick={{ fill: 'currentColor', fontSize: 12 }} />
          <YAxis unit="%" tick={{ fill: 'currentColor', fontSize: 12 }} domain={[0, 36]} />
          <Tooltip content={<CustomTooltip />} />
          <Legend />

          {/* Зони вологості */}
          <ReferenceArea y1={0} y2={6} fill="#ef4444" fillOpacity={0.15} label={{ value: 'Сухо', position: 'insideTopLeft', fill: '#b91c1c', fontSize: 12, fontWeight: 'bold', dy: 10, dx: 10 }} />
          <ReferenceArea y1={6} y2={9.5} fill="#facc15" fillOpacity={0.15} label={{ value: 'Розрив кап.', position: 'insideTopLeft', fill: '#a16207', fontSize: 12, fontWeight: 'bold', dy: 10, dx: 10 }} />
          <ReferenceArea y1={9.5} y2={13} fill="#4ade80" fillOpacity={0.2} label={{ value: 'Оптимально', position: 'insideTopLeft', fill: '#166534', fontSize: 12, fontWeight: 'bold', dy: 10, dx: 10 }} />
          <ReferenceArea y1={13} y2={36} fill="#22c55e" fillOpacity={0.25} label={{ value: 'Волого', position: 'insideTopLeft', fill: '#15803d', fontSize: 12, fontWeight: 'bold', dy: 10, dx: 10 }} />
          
          <Line type="monotone" dataKey="value" name={`Датчик: ${sensorName}`} stroke="#3b82f6" strokeWidth={2} activeDot={{ r: 8 }} dot={{r: 4}}/>
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default SoilMoistureChart;