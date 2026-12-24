import React, { useEffect, useRef, useState } from 'react';
import { Calendar, Check, ChevronDown } from 'lucide-react';
import type { CustomDateRange, TimeRange } from '../App';
import { useLanguage } from '../contexts/LanguageContext';

export interface DateBounds {
  minDate: string; // YYYY-MM-DD
  maxDate: string; // YYYY-MM-DD
}

interface TimeRangePickerProps {
  timeRange: TimeRange;
  customDateRange: CustomDateRange | null;
  availableDateBounds: DateBounds | null;
  onSelectPreset: (range: Exclude<TimeRange, 'custom'>) => void;
  onSelectCustomRange: (range: CustomDateRange) => void;
  placement?: 'top' | 'bottom';
  align?: 'left' | 'right';
  variant?: 'dock' | 'header';
}

export const toLocalDateInputValue = (timestamp: number): string => {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const formatShortDateLabel = (isoDate: string): string => {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}.${parts[1]}`;
};

export const formatFullDateLabel = (isoDate: string): string => {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
};

export const formatCustomRangeShort = (range: CustomDateRange): string => {
  if (range.startDate === range.endDate) {
    return formatFullDateLabel(range.startDate);
  }
  const [sy] = range.startDate.split('-');
  const [ey] = range.endDate.split('-');
  if (sy !== ey) {
    return `${formatFullDateLabel(range.startDate)} – ${formatFullDateLabel(range.endDate)}`;
  }
  return `${formatShortDateLabel(range.startDate)} – ${formatShortDateLabel(range.endDate)}`;
};

const clampIsoDate = (date: string, bounds: DateBounds | null): string => {
  if (!bounds) return date;
  if (date < bounds.minDate) return bounds.minDate;
  if (date > bounds.maxDate) return bounds.maxDate;
  return date;
};

const shiftIsoDate = (isoDate: string, deltaDays: number): string => {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return toLocalDateInputValue(dt.getTime());
};

const TimeRangePicker: React.FC<TimeRangePickerProps> = ({
  timeRange,
  customDateRange,
  availableDateBounds,
  onSelectPreset,
  onSelectCustomRange,
  placement = 'top',
  align = 'left',
  variant = 'dock',
}) => {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [draftStart, setDraftStart] = useState<string>('');
  const [draftEnd, setDraftEnd] = useState<string>('');
  const containerRef = useRef<HTMLDivElement>(null);

  const todayIso = toLocalDateInputValue(Date.now());
  const defaultEndIso = availableDateBounds?.maxDate || todayIso;
  const defaultStartIso = clampIsoDate(shiftIsoDate(defaultEndIso, -6), availableDateBounds);

  useEffect(() => {
    if (!isOpen) return;
    if (customDateRange) {
      setDraftStart(customDateRange.startDate);
      setDraftEnd(customDateRange.endDate);
    } else {
      setDraftStart(defaultStartIso);
      setDraftEnd(defaultEndIso);
    }
  }, [isOpen, customDateRange, defaultStartIso, defaultEndIso]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const activeLabel =
    timeRange === 'custom' && customDateRange
      ? formatCustomRangeShort(customDateRange)
      : timeRange === '24h'
      ? t('24 год', '24h')
      : timeRange === '7d'
      ? t('7 днів', '7 days')
      : t('Весь час', 'All time');

  const isValidDraft = Boolean(draftStart && draftEnd);
  const isReversed = Boolean(draftStart && draftEnd && draftStart > draftEnd);

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftStart || !draftEnd) return;
    const startDate = draftStart <= draftEnd ? draftStart : draftEnd;
    const endDate = draftStart <= draftEnd ? draftEnd : draftStart;
    onSelectCustomRange({ startDate, endDate });
    setIsOpen(false);
  };

  const handleQuickDays = (days: number) => {
    const endDate = availableDateBounds?.maxDate || todayIso;
    const startDate = clampIsoDate(shiftIsoDate(endDate, -(days - 1)), availableDateBounds);
    setDraftStart(startDate);
    setDraftEnd(endDate);
    onSelectCustomRange({ startDate, endDate });
    setIsOpen(false);
  };

  const presets: Array<{ id: Exclude<TimeRange, 'custom'>; label: string }> = [
    { id: '24h', label: t('24 год', '24h') },
    { id: '7d', label: t('7 днів', '7 days') },
    { id: 'all', label: t('Весь час', 'All time') },
  ];

  const popoverPositionClass =
    placement === 'top'
      ? 'bottom-full mb-3'
      : 'top-full mt-2';

  const popoverAlignClass =
    align === 'right'
      ? 'right-0'
      : 'left-0';

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={
          variant === 'header'
            ? `flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                isOpen || timeRange === 'custom'
                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                  : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-blue-400 dark:hover:border-blue-500'
              }`
            : `px-3 py-2 rounded-xl flex items-center gap-2 transition-all duration-200 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                isOpen
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30'
                  : timeRange === 'custom'
                  ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/70'
                  : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'
              }`
        }
        title={t('Обрати період відображення динаміки', 'Choose dynamics time period')}
      >
        <Calendar className="w-4 h-4 shrink-0" />
        <span
          className={`text-xs font-black tabular-nums tracking-tight ${
            variant === 'dock' ? 'hidden sm:inline' : 'inline'
          }`}
        >
          {activeLabel}
        </span>
        {variant === 'header' && (
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        )}
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label={t('Вибір періоду', 'Select time period')}
          className={`absolute ${popoverPositionClass} ${popoverAlignClass} w-[min(310px,calc(100vw-2rem))] bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 p-3.5 z-50 space-y-3`}
        >
          {/* Fast presets */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
              {t('Швидкий вибір періоду', 'Quick period')}
            </p>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-gray-100 dark:bg-gray-800 rounded-xl">
              {presets.map((preset) => {
                const isActive = timeRange === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onSelectPreset(preset.id);
                      setIsOpen(false);
                    }}
                    className={`px-2 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                      isActive
                        ? 'bg-white dark:bg-gray-900 text-blue-600 dark:text-blue-400 shadow-sm'
                        : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handleQuickDays(14)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800/80 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-200/80 dark:border-gray-700/80 transition-colors whitespace-nowrap"
              >
                {t('Останні 14 днів', 'Last 14 days')}
              </button>
              <button
                type="button"
                onClick={() => handleQuickDays(30)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800/80 hover:bg-gray-100 dark:hover:bg-gray-800 border border-gray-200/80 dark:border-gray-700/80 transition-colors whitespace-nowrap"
              >
                {t('Останні 30 днів', 'Last 30 days')}
              </button>
            </div>
          </div>

          <div className="h-px bg-gray-100 dark:bg-gray-800" />

          {/* Manual custom date range form */}
          <form onSubmit={handleApplyCustom} className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-gray-700 dark:text-gray-200">
                {t('Обрати період вручну', 'Custom date range')}
              </span>
              {availableDateBounds && (
                <span className="text-[10px] font-medium text-gray-400 dark:text-gray-500 tabular-nums whitespace-nowrap">
                  {formatShortDateLabel(availableDateBounds.minDate)} –{' '}
                  {formatShortDateLabel(availableDateBounds.maxDate)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="block text-[11px] font-medium text-gray-500 dark:text-gray-400">
                  {t('Від', 'From')}
                </span>
                <input
                  type="date"
                  value={draftStart}
                  min={availableDateBounds?.minDate}
                  max={availableDateBounds?.maxDate || todayIso}
                  onChange={(e) => setDraftStart(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-semibold text-gray-900 dark:text-gray-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  required
                />
              </label>

              <label className="block space-y-1">
                <span className="block text-[11px] font-medium text-gray-500 dark:text-gray-400">
                  {t('До', 'To')}
                </span>
                <input
                  type="date"
                  value={draftEnd}
                  min={availableDateBounds?.minDate}
                  max={availableDateBounds?.maxDate || todayIso}
                  onChange={(e) => setDraftEnd(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-semibold text-gray-900 dark:text-gray-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  required
                />
              </label>
            </div>

            {isReversed && (
              <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                {t(
                  'Початкова дата пізніша за кінцеву — діапазон буде автоматично впорядковано.',
                  'Start date is after end date — the range will be sorted automatically.'
                )}
              </p>
            )}

            <button
              type="submit"
              disabled={!isValidDraft}
              className="w-full py-2 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <Check className="w-3.5 h-3.5" />
              {t('Показати період', 'Apply period')}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

export default TimeRangePicker;
