import React, { useState, useEffect, useRef } from 'react';
import type { CustomDateRange, TimeRange, ZoomDomain, LocationState } from '../App';
import { RefreshIcon } from './icons/RefreshIcon';
import { ZoomResetIcon } from './icons/ZoomResetIcon';
import { ChartIcon } from './icons/ChartIcon';
import { BookOpenIcon } from './icons/BookOpenIcon';
import { Menu, X, Building2, Sparkles, MapPin, Compass, Activity, BarChart3 } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { getLocalizedCityName } from '../utils/i18nHelpers';
import { UKRAINE_LOCATIONS } from '../constants/ukraineLocations';
import TimeRangePicker, { type DateBounds } from './TimeRangePicker';
import BottomSensorStatus, { type BottomSensorStatusProps } from './BottomSensorStatus';

interface ControlsProps {
  selectedSensors: string[];
  timeRange: TimeRange;
  customDateRange: CustomDateRange | null;
  availableDateBounds: DateBounds | null;
  onTimeRangeChange: (range: Exclude<TimeRange, 'custom'>) => void;
  onCustomDateRangeChange: (range: CustomDateRange) => void;
  isRefreshing: boolean;
  onRefresh: () => void;
  zoomDomain: ZoomDomain;
  onZoomReset: () => void;
  location: LocationState;
  onLocationChange: (loc: LocationState) => void;
  onOpenInstructions: () => void;
  onStartGuide?: () => void;
  onOpenConfig: () => void;
  onOpenQuickSetup?: () => void;
  onOpenDiagnostics?: () => void;
  onOpenLoginStats?: () => void;
  onOpenEnterprises: () => void;
  activeEnterpriseName: string;
  lastUpdated: Date | null;
  isDemoMode?: boolean;
  sensorStatus?: BottomSensorStatusProps;
}

const Controls: React.FC<ControlsProps> = ({
  selectedSensors,
  timeRange,
  customDateRange,
  availableDateBounds,
  onTimeRangeChange,
  onCustomDateRangeChange,
  isRefreshing,
  onRefresh,
  zoomDomain,
  onZoomReset,
  location,
  onLocationChange,
  onOpenInstructions,
  onStartGuide,
  onOpenConfig,
  onOpenQuickSetup,
  onOpenDiagnostics,
  onOpenLoginStats,
  onOpenEnterprises,
  activeEnterpriseName,
  lastUpdated,
  isDemoMode = false,
  sensorStatus,
}) => {
  const { lang, locale, t } = useLanguage();
  const [isSandwichMenuOpen, setIsSandwichMenuOpen] = useState(false);
  const [isManuallyVisible, setIsManuallyVisible] = useState(false);

  const sandwichMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (sandwichMenuRef.current && !sandwichMenuRef.current.contains(event.target as Node)) {
        setIsSandwichMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const hasCurrentLocationInList = UKRAINE_LOCATIONS.some(
    (city) => city.label === location.label
  );

  const handleSelectLocation = (selectedLabel: string) => {
    const matched = UKRAINE_LOCATIONS.find((city) => city.label === selectedLabel);
    if (matched) {
      onLocationChange({ label: matched.label, lat: matched.lat, lon: matched.lon });
    }
  };

  return (
    <>
      {/* Landscape Toggle Button */}
      <button
        onClick={() => setIsManuallyVisible(true)}
        className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-blue-600/90 text-white rounded-full shadow-lg backdrop-blur-md border border-white/20 font-black text-[10px] uppercase tracking-widest transition-all hover:bg-blue-700 active:scale-95 hidden [@media(orientation:landscape)_and_(max-height:500px)]:flex items-center gap-2 ${
          isManuallyVisible ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <ChartIcon className="w-4 h-4" />
        {t('Панель керування', 'Control panel')}
      </button>

      <div
        className={`fixed bottom-0 left-0 right-0 z-40 w-full bg-white/95 dark:bg-gray-900/95 backdrop-blur-xl border-t border-gray-200/90 dark:border-gray-800 px-2.5 sm:px-4 py-1.5 sm:py-2 shadow-[0_-16px_40px_-16px_rgba(0,0,0,0.22)] transition-transform duration-300 ${
          isManuallyVisible
            ? 'translate-y-0'
            : '[@media(orientation:landscape)_and_(max-height:500px)]:translate-y-full'
        }`}
      >
        <div className="max-w-[1600px] mx-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-1.5 lg:gap-3 relative">
          {/* Close Button for Landscape */}
          <button
            onClick={() => setIsManuallyVisible(false)}
            className="absolute -top-10 right-0 p-2 bg-gray-900/50 dark:bg-gray-100/10 backdrop-blur-md text-white rounded-full hidden [@media(orientation:landscape)_and_(max-height:500px)]:block"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          {/* Station Status Embedded Monitor (Top row on mobile, centered instrument on desktop) */}
          {sensorStatus && (
            <div
              data-guide="bottom-sensor-status"
              className="order-1 lg:order-2 w-full lg:flex-1 lg:max-w-[780px] flex items-center justify-center min-w-0"
            >
              <BottomSensorStatus {...sensorStatus} />
            </div>
          )}

          {/* Left Controls: Sandwich Menu, Configuration, Refresh, Zoom Reset */}
          <div
            data-guide="bottom-controls"
            className="order-2 lg:order-1 flex items-center justify-between sm:justify-start w-full lg:w-auto gap-1 sm:gap-2 shrink-0"
          >
            {/* Combined Sandwich Menu */}
            <div className="relative" ref={sandwichMenuRef}>
              <button
                type="button"
                onClick={() => setIsSandwichMenuOpen(!isSandwichMenuOpen)}
                className={`min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] p-1.5 sm:p-2.5 rounded-xl flex items-center justify-center transition-all duration-200 ${
                  isSandwichMenuOpen
                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30'
                    : 'hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300'
                }`}
                title={t('Меню', 'Menu')}
                aria-expanded={isSandwichMenuOpen}
                aria-label={t('Меню', 'Menu')}
              >
                {isSandwichMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>

              {isSandwichMenuOpen && (
                <div className="absolute bottom-full left-0 mb-3 w-[min(320px,calc(100vw-1.25rem))] max-h-[75dvh] overflow-y-auto bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border border-gray-200/90 dark:border-gray-700 py-2 animate-in slide-in-from-bottom-2 duration-200 z-50">
                  {/* Enterprise & Primary Actions Section */}
                  <div className="p-1.5 border-b border-gray-100 dark:border-gray-700 space-y-1">
                    {isDemoMode ? (
                      <div className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200">
                        <div className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                          <Building2 className="w-4 h-4" />
                        </div>
                        <div className="text-left min-w-0">
                          <span className="text-xs font-black uppercase tracking-tight block">
                            {t('Демо-господарство', 'Demo farm')}
                          </span>
                          <span className="text-[10px] font-bold opacity-80 truncate block">
                            {activeEnterpriseName}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenEnterprises();
                          setIsSandwichMenuOpen(false);
                        }}
                        className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-gray-700 dark:text-gray-200 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all group"
                      >
                        <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-all shrink-0">
                          <Building2 className="w-4 h-4" />
                        </div>
                        <div className="text-left min-w-0">
                          <span className="text-xs font-black uppercase tracking-tight block">
                            {t('Підприємство', 'Farm')}
                          </span>
                          <span className="text-[10px] font-bold text-gray-400 truncate block">
                            {activeEnterpriseName}
                          </span>
                        </div>
                      </button>
                    )}

                    {onOpenQuickSetup && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenQuickSetup();
                          setIsSandwichMenuOpen(false);
                        }}
                        className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-gray-700 dark:text-gray-200 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-all group"
                      >
                        <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-all shrink-0">
                          <Sparkles className="w-4 h-4" />
                        </div>
                        <div className="text-left min-w-0">
                          <span className="text-xs font-black tracking-tight block">
                            {t('Швидке налаштування', 'Quick setup')}
                          </span>
                          <span className="text-[10px] font-medium text-gray-400 truncate block">
                            {t('Покроковий майстер поля', 'Step-by-step field wizard')}
                          </span>
                        </div>
                      </button>
                    )}

                    {onOpenDiagnostics && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenDiagnostics();
                          setIsSandwichMenuOpen(false);
                        }}
                        className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-gray-700 dark:text-gray-200 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all group"
                      >
                        <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-all shrink-0">
                          <Activity className="w-4 h-4" />
                        </div>
                        <div className="text-left min-w-0">
                          <span className="text-xs font-black tracking-tight block">
                            {t('Технічна діагностика', 'Technical diagnostics')}
                          </span>
                          <span className="text-[10px] font-medium text-gray-400 truncate block">
                            {t('Приймачі, LoRa, зв’язок та живлення', 'Receivers, LoRa, link & power')}
                          </span>
                        </div>
                      </button>
                    )}

                    {onOpenLoginStats && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenLoginStats();
                          setIsSandwichMenuOpen(false);
                        }}
                        className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-gray-700 dark:text-gray-200 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-all group"
                      >
                        <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-all shrink-0">
                          <BarChart3 className="w-4 h-4" />
                        </div>
                        <div className="text-left min-w-0">
                          <span className="text-xs font-black tracking-tight block">
                            {t('Статистика', 'Stats')}
                          </span>
                          <span className="text-[10px] font-medium text-gray-400 truncate block">
                            {t('Статистика входу унікальних користувачів', 'Unique user login statistics')}
                          </span>
                        </div>
                      </button>
                    )}
                  </div>

                  {/* Inline Time Range / Interval Selector inside Sandwich Menu */}
                  <div className="px-3.5 py-3 border-b border-gray-100 dark:border-gray-700">
                    <TimeRangePicker
                      timeRange={timeRange}
                      customDateRange={customDateRange}
                      availableDateBounds={availableDateBounds}
                      onSelectPreset={onTimeRangeChange}
                      onSelectCustomRange={onCustomDateRangeChange}
                      onAfterSelect={() => setIsSandwichMenuOpen(false)}
                      variant="inline"
                    />
                  </div>

                  {/* Expanded Location Dropdown Section */}
                  {!isDemoMode && (
                    <div className="px-3.5 py-3 border-b border-gray-100 dark:border-gray-700 space-y-2">
                      <label
                        htmlFor="controls-location-select"
                        className="flex items-center gap-1.5 text-[10px] font-black uppercase text-gray-400 dark:text-gray-400 tracking-widest"
                      >
                        <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>{t('Локація погоди та ET₀', 'Weather & ET₀ location')}</span>
                      </label>
                      <select
                        id="controls-location-select"
                        value={location.label}
                        onChange={(e) => handleSelectLocation(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 cursor-pointer"
                      >
                        {!hasCurrentLocationInList && (
                          <option value={location.label}>
                            {getLocalizedCityName(location.label, lang)}
                          </option>
                        )}
                        {UKRAINE_LOCATIONS.map((city) => (
                          <option key={city.label} value={city.label}>
                            {lang === 'en'
                              ? getLocalizedCityName(city.label, lang)
                              : `${city.label} — ${city.regionUk}`}
                          </option>
                        ))}
                      </select>
                      <p className="text-[10px] text-gray-400 dark:text-gray-500 tabular-nums">
                        {location.lat.toFixed(4)}° N, {location.lon.toFixed(4)}° E
                      </p>
                    </div>
                  )}

                  {/* Info Section */}
                  <div className="p-1.5 space-y-1">
                    {onStartGuide && (
                      <button
                        type="button"
                        onClick={() => {
                          onStartGuide();
                          setIsSandwichMenuOpen(false);
                        }}
                        className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-gray-700 dark:text-gray-200 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-all group"
                      >
                        <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-all shrink-0">
                          <Compass className="w-4 h-4" />
                        </div>
                        <span className="text-xs font-black uppercase tracking-tight">
                          {t('Інтерактивний гід', 'Interactive guide')}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onOpenInstructions();
                        setIsSandwichMenuOpen(false);
                      }}
                      className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-gray-700 dark:text-gray-200 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-all group"
                    >
                      <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 flex items-center justify-center group-hover:bg-blue-600 group-hover:text-white transition-all">
                        <BookOpenIcon className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-black uppercase tracking-tight">
                        {t('Інструкція', 'Guide')}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Configuration Button -> Opens Configuration Modal */}
            <button
              type="button"
              onClick={onOpenConfig}
              className="min-h-[38px] sm:min-h-[40px] px-1.5 sm:px-3 py-1.5 sm:py-2 rounded-xl flex items-center gap-1 sm:gap-2 transition-all duration-200 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 shrink-0"
              title={t('Конфігурація та калібрування датчиків', 'Sensor configuration & calibration')}
            >
              <ChartIcon className="w-5 h-5 shrink-0" />
              <span className="text-xs font-black hidden sm:block uppercase tracking-tight">
                {t('Конфігурація', 'Configuration')}
              </span>
              {selectedSensors.length > 0 && (
                <span className="text-[10px] font-black px-1.5 rounded-full bg-blue-600 text-white tabular-nums">
                  {selectedSensors.length}
                </span>
              )}
            </button>

            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing}
                className={`min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] p-1.5 sm:p-2.5 rounded-xl flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 transition-all ${
                  isRefreshing ? 'animate-spin opacity-50' : ''
                }`}
                title={t('Оновити дані', 'Refresh data')}
              >
                <RefreshIcon className="w-5 h-5" />
              </button>

              {zoomDomain && (
                <button
                  type="button"
                  onClick={onZoomReset}
                  className="min-w-[38px] min-h-[38px] sm:min-w-[40px] sm:min-h-[40px] p-1.5 sm:p-2.5 bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 rounded-xl flex items-center justify-center hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-all"
                  title={t('Скинути масштаб', 'Reset zoom')}
                >
                  <ZoomResetIcon className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>

          {/* Right Timestamp (Desktop >= xl) */}
          <div className="order-3 hidden xl:flex items-center gap-2 shrink-0 text-[11px] font-semibold text-gray-500 dark:text-gray-400 tabular-nums">
            {lastUpdated && (
              <>
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isDemoMode ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                />
                <span className="uppercase tracking-wider text-[10px] font-bold">
                  {isDemoMode
                    ? t('Модель 15.07.2027 12:00', 'Modeled 15.07.2027 12:00')
                    : `${t('Оновлено', 'Updated')} ${lastUpdated.toLocaleTimeString(locale, {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}`}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
};

export default Controls;
