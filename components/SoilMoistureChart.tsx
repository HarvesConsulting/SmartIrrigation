import React, { useState, useMemo } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceArea,
  ReferenceLine,
} from 'recharts';
import type { MultiSensorChartDataPoint, SensorCalibration, MoistureEvaluation } from '../types';
import { UNIFIED_ZONES } from '../utils/moistureModel';
import { getSoilTypeById, calculateThresholdVwc } from '../constants/soilTypes';

interface SoilMoistureChartProps {
  data: MultiSensorChartDataPoint[];
  selectedSensors: string[];
  zoomDomain: { x1: number; x2: number } | null;
  setZoomDomain: (domain: { x1: number; x2: number } | null) => void;
  colors: string[];
  sensorLabels: Record<string, string>;
  preIrrigationThresholds?: Record<string, number>;
  sensorCalibrations?: Record<string, SensorCalibration>;
}

const formatSensorTooltipLabel = (sensorId: string, customLabel?: string) => {
  if (
    customLabel &&
    !customLabel.toLowerCase().includes('тепляк') &&
    !customLabel.toLowerCase().includes('четверта')
  ) {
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
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    return (
      <div className="bg-white/95 dark:bg-gray-800/95 backdrop-blur-md p-2.5 border border-gray-200 dark:border-gray-700 rounded-xl shadow-2xl min-w-[195px]">
        <p className="font-black text-gray-900 dark:text-gray-100 mb-1.5 border-b pb-1 border-gray-100 dark:border-gray-700 text-[10px]">
          {formattedDate}
        </p>
        <div className="space-y-1.5">
          {payload.map((pld: any, index: number) => {
            const sensorId = pld.dataKey;
            const labelText = formatSensorTooltipLabel(sensorId, sensorLabels?.[sensorId]);
            const rawVal = pld.payload[`raw_${sensorId}`];
            const stateVal = pld.payload[`state_${sensorId}`];
            const evalObj = pld.payload[`eval_${sensorId}`] as MoistureEvaluation | undefined;
            const numVal = pld.value;
            const isAgronomic = evalObj?.mode === 'agronomic';

            let valueDisplay = '—';
            if (stateVal === 'AIR') {
              valueDisplay = 'ПОВІТРЯ (AIR)';
            } else if (stateVal === 'OUT_OF_RANGE') {
              valueDisplay = evalObj?.labelUk || 'OUT OF RANGE';
            } else if (numVal !== null && numVal !== undefined && !isNaN(Number(numVal))) {
              valueDisplay = isAgronomic
                ? `${Number(numVal).toFixed(1)}% AW`
                : `${Number(numVal).toFixed(1)} / 100`;
            }

            return (
              <div
                key={`tooltip-${index}`}
                className="flex flex-col gap-0.5 text-[11px] border-l-2 pl-2"
                style={{ borderColor: pld.stroke }}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-gray-500 dark:text-gray-400 font-bold">{labelText}:</span>
                  <span className="font-black text-gray-900 dark:text-gray-100">{valueDisplay}</span>
                </div>

                {isAgronomic && evalObj && evalObj.vwc !== null && (
                  <div className="flex items-center justify-between gap-2 text-[9px]">
                    <span className={`font-black uppercase ${evalObj.colorClass}`}>
                      {evalObj.labelUk}
                    </span>
                    <span className="font-bold text-gray-600 dark:text-gray-300">
                      VWC: {evalObj.vwc.toFixed(1)}%
                    </span>
                  </div>
                )}

                {isAgronomic && evalObj?.soilName && evalObj.soilThresholds && (
                  <div className="text-[9px] text-gray-400 font-medium">
                    {evalObj.soilName} · FC {evalObj.soilThresholds.fc}% / PWP {evalObj.soilThresholds.pwp}%
                  </div>
                )}

                <div className="flex items-center justify-between text-[9px] opacity-80">
                  {rawVal !== undefined && rawVal !== null && (
                    <span className="text-gray-400 font-medium">
                      ADC: {rawVal} {!isAgronomic ? '· відн.' : ''}
                    </span>
                  )}
                  {pld.payload[`temp_${sensorId}`] !== undefined &&
                    pld.payload[`temp_${sensorId}`] !== null && (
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
  preIrrigationThresholds = {},
  sensorCalibrations = {},
}) => {
  const [refAreaLeft, setRefAreaLeft] = useState<number | null>(null);
  const [refAreaRight, setRefAreaRight] = useState<number | null>(null);

  const modeSummary = useMemo(() => {
    let agronomicCount = 0;
    selectedSensors.forEach((s) => {
      if ((sensorCalibrations[s]?.mode || 'relative') === 'agronomic') {
        agronomicCount += 1;
      }
    });
    const hasAgronomic = agronomicCount > 0;
    const allAgronomic = selectedSensors.length > 0 && agronomicCount === selectedSensors.length;
    const isMixed = hasAgronomic && !allAgronomic;
    return { hasAgronomic, allAgronomic, isMixed };
  }, [selectedSensors, sensorCalibrations]);

  // Dynamic Y axis bounds: preserve AW% > 100% (saturation/drainage) and < 0% (below PWP)
  const { minAxisY, maxAxisY, sortedTicks } = useMemo(() => {
    if (!modeSummary.hasAgronomic) {
      return {
        minAxisY: 0,
        maxAxisY: 100,
        sortedTicks: [0, 25, 50, 80, 100],
      };
    }

    let maxVal = 100;
    let minVal = 0;
    data.forEach((point) => {
      selectedSensors.forEach((sensor) => {
        const v = point[sensor];
        if (typeof v === 'number' && !isNaN(v)) {
          if (v > maxVal) maxVal = v;
          if (v < minVal) minVal = v;
        }
      });
    });

    const computedMax = Math.max(120, Math.ceil((maxVal + 5) / 20) * 20);
    const computedMin = minVal < 0 ? Math.max(-40, Math.floor((minVal - 5) / 10) * 10) : 0;

    const ticks: number[] = [];
    if (computedMin < 0) ticks.push(computedMin);
    for (let t = 0; t <= computedMax; t += 20) {
      ticks.push(t);
    }
    if (!ticks.includes(computedMax)) ticks.push(computedMax);

    return {
      minAxisY: computedMin,
      maxAxisY: computedMax,
      sortedTicks: ticks,
    };
  }, [data, selectedSensors, modeSummary.hasAgronomic]);

  // Pre-irrigation threshold lines (with equivalent VWC% in agronomic mode)
  const activeThresholds = useMemo(() => {
    const list: { sensor: string; threshold: number; label: string }[] = [];
    const seenKeys = new Set<string>();

    selectedSensors.forEach((sensor) => {
      const cal = sensorCalibrations[sensor];
      const isAgronomic = (cal?.mode || 'relative') === 'agronomic';
      const thr = preIrrigationThresholds[sensor] ?? (cal?.allowableDepletionPct !== undefined ? 100 - cal.allowableDepletionPct : 70);
      const shortName = formatSensorTooltipLabel(sensor, sensorLabels?.[sensor]);

      let label: string;
      if (isAgronomic) {
        const soil = getSoilTypeById(cal?.soilTypeId);
        const thresholds = cal?.customSoilThresholds || soil.thresholds;
        const thrVwc = calculateThresholdVwc(thresholds, thr);
        label =
          selectedSensors.length === 1
            ? `Поріг: ${thr}% AW (${thrVwc}% VWC)`
            : `Поріг ${thr}% AW (${shortName})`;
      } else {
        label =
          selectedSensors.length === 1
            ? `Передполивний поріг (${thr})`
            : `Поріг ${thr} (${shortName})`;
      }

      const key = `${thr}-${isAgronomic ? 'ag' : 'rel'}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        list.push({ sensor, threshold: thr, label });
      }
    });
    return list;
  }, [selectedSensors, preIrrigationThresholds, sensorCalibrations, sensorLabels]);

  const primaryAgronomicThreshold = useMemo(() => {
    if (!modeSummary.allAgronomic || activeThresholds.length === 0) return 60;
    return activeThresholds[0].threshold;
  }, [modeSummary.allAgronomic, activeThresholds]);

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

  const labelProps = (color: string) => ({
    position: 'insideRight' as const,
    fill: color,
    fontWeight: 900,
    fontSize: 9,
    offset: 5,
    className: 'drop-shadow-sm',
  });

  return (
    <div className="w-full h-full relative flex flex-col" style={{ userSelect: 'none' }}>
      <div className="absolute top-2 left-2 z-10 pointer-events-none">
        <div
          className={`px-2.5 py-1 bg-white/90 dark:bg-gray-800/90 backdrop-blur-sm rounded-xl border shadow-md ${
            modeSummary.allAgronomic
              ? 'border-emerald-200 dark:border-emerald-900/40'
              : modeSummary.isMixed
              ? 'border-indigo-200 dark:border-indigo-900/40'
              : 'border-blue-100 dark:border-blue-900/30'
          }`}
        >
          <p
            className={`text-[10px] font-black uppercase tracking-[0.08em] ${
              modeSummary.allAgronomic
                ? 'text-emerald-700 dark:text-emerald-400'
                : modeSummary.isMixed
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-blue-600 dark:text-blue-400'
            }`}
          >
            {modeSummary.allAgronomic
              ? 'Доступна вода (% AW · FC/PWP)'
              : modeSummary.isMixed
              ? 'Вологість (% AW / Відн. індекс)'
              : 'Відносний індекс вологості (0–100)'}
          </p>
        </div>
      </div>

      <div className="flex-grow w-full h-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={data}
            margin={{ top: 10, right: 82, left: -16, bottom: 0 }}
            onMouseDown={(e: any) => e && setRefAreaLeft(e.activeLabel)}
            onMouseMove={(e: any) => e && refAreaLeft && setRefAreaRight(e.activeLabel)}
            onMouseUp={zoom}
          >
            <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.08} />
            <XAxis
              allowDataOverflow
              dataKey="timestamp"
              type="number"
              scale="time"
              domain={zoomDomain ? [zoomDomain.x1, zoomDomain.x2] : ['auto', 'auto']}
              tickFormatter={(t) => {
                if (!t || isNaN(t)) return '';
                try {
                  return new Date(t).toLocaleString('uk-UA', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                  });
                } catch {
                  return '';
                }
              }}
              height={20}
              minTickGap={40}
              tick={{ fill: '#94a3b8', fontSize: 8, fontWeight: 900 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={[minAxisY, maxAxisY]}
              ticks={sortedTicks}
              tickFormatter={(v) => (modeSummary.allAgronomic ? `${v}%` : `${v}`)}
              tick={{ fill: '#1e293b', fontSize: 10, fontWeight: 900 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<CustomTooltip sensorLabels={sensorLabels} />} />

            {/* Background Zones: Agronomic AW% (FAO-56) vs Mixed vs Relative 0..100 */}
            {modeSummary.allAgronomic ? (
              <>
                {/* Critical near PWP */}
                <ReferenceArea y1={minAxisY} y2={15} fill="#fecaca" fillOpacity={0.22} />
                {/* Watering deficit zone (15% .. preIrrigationThreshold) */}
                <ReferenceArea
                  y1={15}
                  y2={primaryAgronomicThreshold}
                  fill="#fde68a"
                  fillOpacity={0.22}
                />
                {/* Target available water zone (preIrrigationThreshold .. 100% FC) */}
                <ReferenceArea
                  y1={primaryAgronomicThreshold}
                  y2={100}
                  fill="#bbf7d0"
                  fillOpacity={0.26}
                />
                {/* >100% AW diagnostic zone (drainage / saturation above FC) */}
                <ReferenceArea y1={100} y2={maxAxisY} fill="#bae6fd" fillOpacity={0.28} />

                {/* Reference physical boundaries: 100% FC and 0% PWP */}
                <ReferenceLine y={100} stroke="#0284c7" strokeWidth={1.8} strokeDasharray="3 3" opacity={0.65} />
                <ReferenceLine y={0} stroke="#dc2626" strokeWidth={1.5} opacity={0.45} />

                {/* Right-side zone labels */}
                <ReferenceLine
                  y={100 + (maxAxisY - 100) / 2}
                  stroke="none"
                  label={{ ...labelProps('#0369a1'), value: '> FC · ДРЕНАЖ' }}
                />
                <ReferenceLine
                  y={primaryAgronomicThreshold + (100 - primaryAgronomicThreshold) / 2}
                  stroke="none"
                  label={{ ...labelProps('#065f46'), value: 'ЦІЛЬ (ДО FC)' }}
                />
                <ReferenceLine
                  y={15 + Math.max(5, (primaryAgronomicThreshold - 15) / 2)}
                  stroke="none"
                  label={{ ...labelProps('#92400e'), value: 'ПОЛИВ' }}
                />
                <ReferenceLine
                  y={7.5}
                  stroke="none"
                  label={{ ...labelProps('#991b1b'), value: '0% · PWP' }}
                />
              </>
            ) : modeSummary.isMixed ? (
              <>
                <ReferenceArea y1={100} y2={maxAxisY} fill="#bae6fd" fillOpacity={0.25} />
                <ReferenceLine y={100} stroke="#0284c7" strokeWidth={1.5} strokeDasharray="3 3" opacity={0.6} />
                <ReferenceLine
                  y={100 + (maxAxisY - 100) / 2}
                  stroke="none"
                  label={{ ...labelProps('#0369a1'), value: '> 100% · FC' }}
                />
              </>
            ) : (
              <>
                <ReferenceArea y1={0} y2={25} fill={UNIFIED_ZONES.dry.color} fillOpacity={0.25} />
                <ReferenceArea y1={25} y2={50} fill={UNIFIED_ZONES.wilting.color} fillOpacity={0.25} />
                <ReferenceArea y1={50} y2={80} fill={UNIFIED_ZONES.optimal.color} fillOpacity={0.25} />
                <ReferenceArea y1={80} y2={100} fill={UNIFIED_ZONES.overwet.color} fillOpacity={0.25} />

                <ReferenceLine y={80} stroke={UNIFIED_ZONES.overwet.stroke} strokeWidth={1.5} opacity={0.3} />
                <ReferenceLine y={50} stroke={UNIFIED_ZONES.optimal.stroke} strokeWidth={1.5} opacity={0.3} />
                <ReferenceLine y={25} stroke={UNIFIED_ZONES.dry.stroke} strokeWidth={1.5} opacity={0.3} />

                <ReferenceLine y={90} stroke="none" label={{ ...labelProps('#1e40af'), value: 'ПЕРЕЗВОЛ. (80-100)' }} />
                <ReferenceLine y={65} stroke="none" label={{ ...labelProps('#065f46'), value: 'ОПТИМУМ (50-80)' }} />
                <ReferenceLine y={37.5} stroke="none" label={{ ...labelProps('#92400e'), value: "В'ЯНЕННЯ (25-50)" }} />
                <ReferenceLine y={12.5} stroke="none" label={{ ...labelProps('#991b1b'), value: 'СУХО (0-25)' }} />
              </>
            )}

            {/* Blue dashed pre-irrigation threshold lines */}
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
                  className:
                    'drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)] dark:drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]',
                }}
              />
            ))}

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

            {refAreaLeft && refAreaRight && (
              <ReferenceArea x1={refAreaLeft} x2={refAreaRight} fill="#3b82f6" fillOpacity={0.2} />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default SoilMoistureChart;
