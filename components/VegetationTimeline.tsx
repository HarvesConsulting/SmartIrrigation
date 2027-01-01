import React, { useMemo } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import { buildVegetationTimelineModel } from '../utils/vegetationTimeline';
import GrowthStageIcon from './GrowthStageIcon';

export interface VegetationTimelineProps {
  cropId?: string;
  stageId?: string;
  stageName?: string;
  plantingDate?: string;
  vegetationDays?: number;
  daysSincePlanting?: number | null;
  stageProgressPct?: number | null;
  isAutoStage?: boolean;
  isNurseryMode?: boolean;
}

const VegetationTimeline: React.FC<VegetationTimelineProps> = ({
  cropId,
  stageId,
  stageName,
  plantingDate,
  vegetationDays,
  daysSincePlanting,
  stageProgressPct,
  isAutoStage,
  isNurseryMode,
}) => {
  const { lang, t } = useLanguage();

  const model = useMemo(
    () =>
      buildVegetationTimelineModel({
        cropId,
        stageId,
        stageName,
        plantingDate,
        vegetationDays,
        daysSincePlanting,
        stageProgressPct,
        isAutoStage,
        isNurseryMode,
        lang,
      }),
    [
      cropId,
      stageId,
      stageName,
      plantingDate,
      vegetationDays,
      daysSincePlanting,
      stageProgressPct,
      isAutoStage,
      isNurseryMode,
      lang,
    ]
  );

  if (!model) return null;

  const rightMetaLabel = model.hasDateProgress
    ? model.isPrePlanting
      ? t('До висадки', 'Pre-planting')
      : t(
          `День ${model.daysSincePlanting}/${model.totalDays}`,
          `Day ${model.daysSincePlanting}/${model.totalDays}`
        )
    : null;

  const markerTooltip = model.hasDateProgress
    ? model.isPrePlanting
      ? `${model.currentStageLabel} · ${t('До початку вегетації', 'Before planting')}`
      : `${model.currentStageLabel} · ${t(
          `День ${model.daysSincePlanting} з ${model.totalDays} (${model.overallProgressPct}%)`,
          `Day ${model.daysSincePlanting} of ${model.totalDays} (${model.overallProgressPct}%)`
        )}`
    : model.currentStageLabel;

  const showMarker = model.markerPct !== null;

  return (
    <div
      className="w-full pt-2 border-t border-gray-100 dark:border-gray-800/80 select-none"
      aria-label={t('Шкала розвитку культури', 'Crop vegetation timeline')}
    >
      {/* Top Row: Current Stage Name (+ Nursery Badge) and Day of Vegetation */}
      <div className="flex items-center justify-between gap-2 text-[11px] leading-tight mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {model.isNurseryMode && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-[9px] font-bold uppercase tracking-wide shrink-0">
              {t('Розсада', 'Nursery')}
            </span>
          )}
          <span
            className="font-bold text-gray-800 dark:text-gray-100 truncate"
            title={model.currentStageLabel}
          >
            {model.currentStageLabel}
          </span>
        </div>

        {rightMetaLabel && (
          <span
            className={`text-[10px] font-semibold tabular-nums whitespace-nowrap shrink-0 ${
              model.isPastHarvest
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
            title={markerTooltip}
          >
            {rightMetaLabel}
          </span>
        )}
      </div>

      {/* Animated Phase Icons Aligned Above Each Proportional Segment */}
      <div className="flex items-center w-full gap-[2px] mb-1">
        {model.segments.map((seg) => {
          const segTooltip =
            seg.startDay !== null && seg.endDay !== null
              ? `${seg.fullLabel} (${t(
                  `дні ${seg.startDay}–${seg.endDay}`,
                  `days ${seg.startDay}–${seg.endDay}`
                )})`
              : seg.fullLabel;
          const isCurrent = seg.state === 'current';

          return (
            <div
              key={`icon-${seg.id}`}
              style={{ width: `${seg.widthPct}%` }}
              className="flex items-center justify-center min-w-0"
              title={segTooltip}
            >
              <span
                className={`inline-flex items-center justify-center rounded-full transition-all ${
                  isCurrent
                    ? 'w-6 h-6 bg-emerald-50 dark:bg-emerald-950/70 ring-1 ring-emerald-400/70 dark:ring-emerald-500/60 shadow-sm'
                    : 'w-5 h-5 opacity-85'
                }`}
              >
                <GrowthStageIcon
                  stageId={seg.id}
                  state={seg.state}
                  size={isCurrent ? 'md' : 'sm'}
                />
              </span>
            </div>
          );
        })}
      </div>

      {/* Segmented Timeline Bar (+ Current Position Marker only when date progress exists) */}
      <div className={`relative ${showMarker ? 'pt-1.5' : 'pt-0.5'} pb-0.5`}>
        {showMarker && (
          <div
            className="absolute top-0 bottom-0 z-10 pointer-events-none flex flex-col items-center -translate-x-1/2"
            style={{ left: `${Math.min(98.5, Math.max(1.5, model.markerPct!))}%` }}
            title={markerTooltip}
          >
            <span
              aria-hidden="true"
              className="w-0 h-0 border-l-[3.5px] border-l-transparent border-r-[3.5px] border-r-transparent border-t-[4.5px] border-t-emerald-700 dark:border-t-emerald-300"
            />
            <span
              aria-hidden="true"
              className="w-[2px] flex-1 bg-emerald-700 dark:bg-emerald-300 rounded-full -mt-[1px]"
            />
          </div>
        )}

        {/* Proportional Phase Segments */}
        <div className="flex w-full h-2 gap-[2px] rounded-full overflow-hidden">
          {model.segments.map((seg) => {
            const segTooltip =
              seg.startDay !== null && seg.endDay !== null
                ? `${seg.fullLabel} (${t(
                    `дні ${seg.startDay}–${seg.endDay}`,
                    `days ${seg.startDay}–${seg.endDay}`
                  )})`
                : seg.fullLabel;

            const segmentBg =
              seg.state === 'past'
                ? 'bg-emerald-600 dark:bg-emerald-500'
                : seg.state === 'current'
                ? showMarker
                  ? 'bg-emerald-200 dark:bg-emerald-800/70'
                  : 'bg-emerald-300 dark:bg-emerald-700/85 ring-1 ring-inset ring-emerald-500/70 dark:ring-emerald-400/60'
                : 'bg-gray-200 dark:bg-gray-700/80';

            return (
              <div
                key={seg.id}
                style={{ width: `${seg.widthPct}%` }}
                className={`relative h-full first:rounded-l-full last:rounded-r-full overflow-hidden transition-colors ${segmentBg}`}
                title={segTooltip}
              >
                {seg.state === 'current' &&
                  model.hasDateProgress &&
                  seg.elapsedWithinSegmentPct > 0 && (
                    <div
                      className="h-full bg-emerald-500 dark:bg-emerald-400 transition-all duration-300"
                      style={{ width: `${seg.elapsedWithinSegmentPct}%` }}
                    />
                  )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default VegetationTimeline;
