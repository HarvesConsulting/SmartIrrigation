import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  onAfterSelect?: () => void;
  placement?: 'top' | 'bottom';
  align?: 'left' | 'right';
  variant?: 'dock' | 'header' | 'inline' | 'chartBar';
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

const QUICK_DAY_OPTIONS = [3, 14, 30] as const;

const TimeRangePicker: React.FC<TimeRangePickerProps> = ({
  timeRange,
  customDateRange,
  availableDateBounds,
  onSelectPreset,
  onSelectCustomRange,
  onAfterSelect,
  placement = 'top',
  align = 'left',
  variant = 'dock',
}) => {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [isCustomExpanded, setIsCustomExpanded] = useState(timeRange === 'custom');
  const [lastQuickDays, setLastQuickDays] = useState<number | null>(null);
  const [draftStart, setDraftStart] = useState<string>('');
  const [draftEnd, setDraftEnd] = useState<string>('');
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const todayIso = toLocalDateInputValue(Date.now());
  const defaultEndIso = availableDateBounds?.maxDate || todayIso;
  const defaultStartIso = clampIsoDate(shiftIsoDate(defaultEndIso, -6), availableDateBounds);

  useEffect(() => {
    if (timeRange !== 'custom') {
      setLastQuickDays(null);
    }
  }, [timeRange]);

  useEffect(() => {
    if (variant !== 'inline' && !isOpen) return;
    if (customDateRange) {
      setDraftStart(customDateRange.startDate);
      setDraftEnd(customDateRange.endDate);
    } else {
      setDraftStart(defaultStartIso);
      setDraftEnd(defaultEndIso);
    }
  }, [variant, isOpen, customDateRange, defaultStartIso, defaultEndIso]);

  useLayoutEffect(() => {
    if (variant === 'inline' || !isOpen) return;
    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger || typeof window === 'undefined') return;
      const rect = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = 12;
      const dialogWidth = Math.min(316, vw - margin * 2);

      let left: number;
      if (vw < 640) {
        left = Math.max(margin, Math.round((vw - dialogWidth) / 2));
      } else {
        const rawLeft = align === 'right' ? rect.right - dialogWidth : rect.left;
        left = Math.max(margin, Math.min(rawLeft, vw - dialogWidth - margin));
      }

      const nextStyle: React.CSSProperties = {
        position: 'fixed',
        left,
        width: dialogWidth,
        maxHeight: '75dvh',
        zIndex: 70,
      };

      if (placement === 'top') {
        nextStyle.bottom = Math.max(margin, Math.round(vh - rect.top + 10));
      } else {
        nextStyle.top = Math.max(margin, Math.round(rect.bottom + 8));
      }

      setPopoverStyle(nextStyle);
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [variant, isOpen, placement, align]);

  useEffect(() => {
    if (variant === 'inline' || !isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const insideTrigger = containerRef.current?.contains(target);
      const insidePopover = popoverRef.current?.contains(target);
      if (!insideTrigger && !insidePopover) {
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
  }, [variant, isOpen]);

  const getQuickDaysRange = (days: number): CustomDateRange => {
    const endDate = availableDateBounds?.maxDate || todayIso;
    const startDate = clampIsoDate(shiftIsoDate(endDate, -(days - 1)), availableDateBounds);
    return { startDate, endDate };
  };

  const isQuickDaysActive = (days: number): boolean => {
    if (timeRange !== 'custom' || !customDateRange) return false;
    if (lastQuickDays !== null) {
      return lastQuickDays === days;
    }
    const target = getQuickDaysRange(days);
    return customDateRange.startDate === target.startDate && customDateRange.endDate === target.endDate;
  };

  const hasNonPresetCustomRange =
    timeRange === 'custom' &&
    Boolean(customDateRange) &&
    !QUICK_DAY_OPTIONS.some((days) => isQuickDaysActive(days));

  const activeLabel =
    timeRange === 'custom' && customDateRange
      ? formatCustomRangeShort(customDateRange)
      : timeRange === '24h'
      ? t('24 год', '24h')
      : timeRange === '7d'
      ? t('Тиждень', 'Week')
      : t('Весь час', 'All time');

  const isValidDraft = Boolean(draftStart && draftEnd);
  const isReversed = Boolean(draftStart && draftEnd && draftStart > draftEnd);

  const handleSelectPresetClick = (presetId: Exclude<TimeRange, 'custom'>) => {
    setLastQuickDays(null);
    onSelectPreset(presetId);
    setIsOpen(false);
    onAfterSelect?.();
  };

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftStart || !draftEnd) return;
    const startDate = draftStart <= draftEnd ? draftStart : draftEnd;
    const endDate = draftStart <= draftEnd ? draftEnd : draftStart;
    setLastQuickDays(null);
    onSelectCustomRange({ startDate, endDate });
    setIsOpen(false);
    onAfterSelect?.();
  };

  const handleQuickDays = (days: number) => {
    const range = getQuickDaysRange(days);
    setDraftStart(range.startDate);
    setDraftEnd(range.endDate);
    setLastQuickDays(days);
    onSelectCustomRange(range);
    setIsOpen(false);
    onAfterSelect?.();
  };

  const presets: Array<{ id: Exclude<TimeRange, 'custom'>; label: string }> = [
    { id: '24h', label: t('24 год', '24h') },
    { id: '7d', label: t('Тиждень', 'Week') },
    { id: 'all', label: t('Весь час', 'All time') },
  ];

  const popoverNode = isOpen ? (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={t('Вибір періоду', 'Select time period')}
      style={popoverStyle}
      className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 p-3.5 space-y-3 overflow-y-auto"
    >
      {/* Fast presets (hidden in chartBar since quick buttons are already visible inline) */}
      {variant !== 'chartBar' && (
        <>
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
                    onClick={() => handleSelectPresetClick(preset.id)}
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
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => handleQuickDays(3)}
                className={`px-2 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  isQuickDaysActive(3)
                    ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                    : 'text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800/80 hover:bg-gray-100 dark:hover:bg-gray-800 border-gray-200/80 dark:border-gray-700/80'
                }`}
              >
                {t('3 дні', '3 days')}
              </button>
              <button
                type="button"
                onClick={() => handleQuickDays(14)}
                className={`px-2 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  isQuickDaysActive(14)
                    ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                    : 'text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800/80 hover:bg-gray-100 dark:hover:bg-gray-800 border-gray-200/80 dark:border-gray-700/80'
                }`}
              >
                {t('14 днів', '14 days')}
              </button>
              <button
                type="button"
                onClick={() => handleQuickDays(30)}
                className={`px-2 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  isQuickDaysActive(30)
                    ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                    : 'text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-800/80 hover:bg-gray-100 dark:hover:bg-gray-800 border-gray-200/80 dark:border-gray-700/80'
                }`}
              >
                {t('Місяць', '30 days')}
              </button>
            </div>
          </div>

          <div className="h-px bg-gray-100 dark:bg-gray-800" />
        </>
      )}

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
          <label className="block space-y-1 min-w-0">
            <span className="block text-[11px] font-medium text-gray-500 dark:text-gray-400">
              {t('Від', 'From')}
            </span>
            <input
              type="date"
              value={draftStart}
              min={availableDateBounds?.minDate}
              max={availableDateBounds?.maxDate || todayIso}
              onChange={(e) => setDraftStart(e.target.value)}
              className="w-full min-w-0 px-2 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-semibold text-gray-900 dark:text-gray-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              required
            />
          </label>

          <label className="block space-y-1 min-w-0">
            <span className="block text-[11px] font-medium text-gray-500 dark:text-gray-400">
              {t('До', 'To')}
            </span>
            <input
              type="date"
              value={draftEnd}
              min={availableDateBounds?.minDate}
              max={availableDateBounds?.maxDate || todayIso}
              onChange={(e) => setDraftEnd(e.target.value)}
              className="w-full min-w-0 px-2 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-xs font-semibold text-gray-900 dark:text-gray-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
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
          className="w-full min-h-[40px] py-2 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <Check className="w-3.5 h-3.5" />
          {t('Показати період', 'Apply period')}
        </button>
      </form>
    </div>
  ) : null;

  if (variant === 'chartBar') {
    const chartBarItems: Array<{
      key: string;
      label: string;
      isActive: boolean;
      onClick: () => void;
    }> = [
      {
        key: '24h',
        label: t('24 год', '24h'),
        isActive: timeRange === '24h',
        onClick: () => handleSelectPresetClick('24h'),
      },
      {
        key: '3d',
        label: t('3 дні', '3d'),
        isActive: isQuickDaysActive(3),
        onClick: () => handleQuickDays(3),
      },
      {
        key: '7d',
        label: t('Тиждень', 'Week'),
        isActive: timeRange === '7d',
        onClick: () => handleSelectPresetClick('7d'),
      },
      {
        key: '14d',
        label: t('14 дн', '14d'),
        isActive: isQuickDaysActive(14),
        onClick: () => handleQuickDays(14),
      },
      {
        key: '30d',
        label: t('Місяць', 'Month'),
        isActive: isQuickDaysActive(30),
        onClick: () => handleQuickDays(30),
      },
      {
        key: 'all',
        label: t('Весь час', 'All'),
        isActive: timeRange === 'all',
        onClick: () => handleSelectPresetClick('all'),
      },
    ];

    return (
      <div
        ref={containerRef}
        role="group"
        aria-label={t('Інтервал графіка', 'Chart time interval')}
        className="inline-flex items-center gap-0.5 p-0.5 sm:p-1 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200/80 dark:border-gray-700/80 overflow-x-auto no-scrollbar max-w-full"
      >
        {chartBarItems.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={item.onClick}
            aria-pressed={item.isActive}
            className={`min-h-[30px] sm:min-h-[32px] px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 tabular-nums transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              item.isActive
                ? 'bg-white dark:bg-gray-900 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}

        <div className="w-px h-4 bg-gray-300/80 dark:bg-gray-700 mx-0.5 shrink-0" aria-hidden="true" />

        <button
          ref={triggerRef}
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          title={t('Обрати довільний інтервал дат', 'Choose custom date range')}
          className={`min-h-[30px] sm:min-h-[32px] px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 tabular-nums transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
            isOpen || hasNonPresetCustomRange
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
          }`}
        >
          <Calendar className="w-3.5 h-3.5 shrink-0" />
          <span>
            {hasNonPresetCustomRange && customDateRange
              ? formatCustomRangeShort(customDateRange)
              : t('Дати', 'Dates')}
          </span>
        </button>

        {popoverNode && typeof document !== 'undefined'
          ? createPortal(popoverNode, document.body)
          : popoverNode}
      </div>
    );
  }

  if (variant === 'inline') {
    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-gray-400 dark:text-gray-400 tracking-widest">
            <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>{t('Інтервал даних', 'Time interval')}</span>
          </div>
          <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 tabular-nums truncate">
            {activeLabel}
          </span>
        </div>

        {/* Fast presets */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-gray-100 dark:bg-gray-900 rounded-xl">
          {presets.map((preset) => {
            const isActive = timeRange === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPresetClick(preset.id)}
                className={`min-h-[34px] px-2 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  isActive
                    ? 'bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-4 gap-1">
          <button
            type="button"
            onClick={() => handleQuickDays(3)}
            className={`min-h-[34px] px-1.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
              isQuickDaysActive(3)
                ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                : 'text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-900/80 hover:bg-gray-100 dark:hover:bg-gray-900 border-gray-200/80 dark:border-gray-700/80'
            }`}
          >
            {t('3 дні', '3d')}
          </button>
          <button
            type="button"
            onClick={() => handleQuickDays(14)}
            className={`min-h-[34px] px-1.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
              isQuickDaysActive(14)
                ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                : 'text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-900/80 hover:bg-gray-100 dark:hover:bg-gray-900 border-gray-200/80 dark:border-gray-700/80'
            }`}
          >
            {t('14 дн', '14d')}
          </button>
          <button
            type="button"
            onClick={() => handleQuickDays(30)}
            className={`min-h-[34px] px-1.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
              isQuickDaysActive(30)
                ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                : 'text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-900/80 hover:bg-gray-100 dark:hover:bg-gray-900 border-gray-200/80 dark:border-gray-700/80'
            }`}
          >
            {t('Місяць', '30d')}
          </button>
          <button
            type="button"
            onClick={() => setIsCustomExpanded((prev) => !prev)}
            aria-expanded={isCustomExpanded}
            className={`min-h-[34px] px-1.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap inline-flex items-center justify-center gap-0.5 ${
              isCustomExpanded || hasNonPresetCustomRange
                ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                : 'text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-900/80 hover:bg-gray-100 dark:hover:bg-gray-900 border-gray-200/80 dark:border-gray-700/80'
            }`}
          >
            <span>{t('Дати', 'Dates')}</span>
            <ChevronDown
              className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
                isCustomExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>

        {isCustomExpanded && (
          <form
            onSubmit={handleApplyCustom}
            className="pt-2 border-t border-gray-100 dark:border-gray-700/80 space-y-2"
          >
            {availableDateBounds && (
              <div className="flex items-center justify-between text-[10px] font-medium text-gray-400 dark:text-gray-500 tabular-nums">
                <span>{t('Доступний діапазон', 'Available range')}</span>
                <span>
                  {formatShortDateLabel(availableDateBounds.minDate)} –{' '}
                  {formatShortDateLabel(availableDateBounds.maxDate)}
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              <label className="block space-y-1 min-w-0">
                <span className="block text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                  {t('Від', 'From')}
                </span>
                <input
                  type="date"
                  value={draftStart}
                  min={availableDateBounds?.minDate}
                  max={availableDateBounds?.maxDate || todayIso}
                  onChange={(e) => setDraftStart(e.target.value)}
                  className="w-full min-w-0 px-2 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-[11px] font-semibold text-gray-900 dark:text-gray-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  required
                />
              </label>

              <label className="block space-y-1 min-w-0">
                <span className="block text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                  {t('До', 'To')}
                </span>
                <input
                  type="date"
                  value={draftEnd}
                  min={availableDateBounds?.minDate}
                  max={availableDateBounds?.maxDate || todayIso}
                  onChange={(e) => setDraftEnd(e.target.value)}
                  className="w-full min-w-0 px-2 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-[11px] font-semibold text-gray-900 dark:text-gray-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  required
                />
              </label>
            </div>

            {isReversed && (
              <p className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                {t(
                  'Початкова дата пізніша за кінцеву — діапазон буде впорядковано.',
                  'Start date is after end date — range will be sorted automatically.'
                )}
              </p>
            )}

            <button
              type="submit"
              disabled={!isValidDraft}
              className="w-full min-h-[36px] py-1.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <Check className="w-3.5 h-3.5" />
              {t('Показати період', 'Apply period')}
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="relative min-w-0" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={
          variant === 'header'
            ? `min-h-[38px] sm:min-h-[40px] flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 max-w-[116px] sm:max-w-none ${
                isOpen || timeRange === 'custom'
                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                  : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-blue-400 dark:hover:border-blue-500'
              }`
            : `min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl flex items-center justify-center gap-2 transition-all duration-200 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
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
          className={`text-[11px] sm:text-xs font-black tabular-nums tracking-tight truncate ${
            variant === 'dock' ? 'hidden sm:inline' : 'inline'
          }`}
        >
          {activeLabel}
        </span>
        {variant === 'header' && (
          <ChevronDown
            className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        )}
      </button>

      {popoverNode && typeof document !== 'undefined'
        ? createPortal(popoverNode, document.body)
        : popoverNode}
    </div>
  );
};

export default TimeRangePicker;
