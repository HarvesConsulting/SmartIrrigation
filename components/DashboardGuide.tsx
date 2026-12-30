import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Droplets,
  Eye,
  Gauge,
  Radio,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

export const DASHBOARD_GUIDE_STORAGE_KEY = 'smart_irrigation_guide_seen_v1';

export interface DashboardGuideProps {
  isOpen: boolean;
  isDemoMode?: boolean;
  onClose: () => void;
}

interface GuideStep {
  id: string;
  selector: string;
  titleUa: string;
  titleEn: string;
  bodyUa: string;
  bodyEn: string;
  accentClass: string;
  ringColor: string;
  icon: React.ReactNode;
  padding?: number;
  borderRadius?: number;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
  radius: number;
}

const DashboardGuide: React.FC<DashboardGuideProps> = ({
  isOpen,
  isDemoMode = false,
  onClose,
}) => {
  const { lang, t } = useLanguage();
  const prefersReducedMotion = useReducedMotion();
  const maskId = useId().replace(/:/g, '');
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  const allSteps = useMemo<GuideStep[]>(() => {
    const base: GuideStep[] = [
      {
        id: 'field-card',
        selector: '[data-guide="first-field-card"]',
        titleUa: 'Картка поля та рішення про полив',
        titleEn: 'Field card & irrigation decision',
        bodyUa:
          'Кожна картка одразу показує головне: чи потрібен полив сьогодні, чи варто підготуватися, або вологи достатньо. Натисніть на картку, щоб відкрити прогноз, норму води та графіки.',
        bodyEn:
          'Each card shows the status at a glance: irrigate today, prepare soon, or moisture is OK. Tap any card to open the forecast, water norm, and charts.',
        accentClass: 'bg-emerald-600 text-white',
        ringColor: '#10b981',
        icon: <Droplets className="w-4 h-4" />,
        padding: 6,
        borderRadius: 20,
      },
      {
        id: 'speedometer',
        selector: '[data-guide="speedometer-area"]',
        titleUa: 'Спідометр та швидкість зміни вологи',
        titleEn: 'Moisture gauge & rate indicator',
        bodyUa:
          'Стрілка вказує поточну вологість відносно порогу поливу, а анімована стрілка чи хвиля вгорі — як швидко змінюється волога. Наведіть або натисніть на спідометр, щоб побачити дату поливу й норму.',
        bodyEn:
          'The needle shows moisture relative to the threshold, while the animated arrow or wave above shows how fast it is changing. Hover or tap the gauge for the irrigation date and norm.',
        accentClass: 'bg-blue-600 text-white',
        ringColor: '#3b82f6',
        icon: <Gauge className="w-4 h-4" />,
        padding: 8,
        borderRadius: 18,
      },
      {
        id: 'toolbar',
        selector: '[data-guide="dashboard-toolbar"]',
        titleUa: 'Сортування та розширені дані',
        titleEn: 'Sorting & extended data',
        bodyUa:
          '«Спочатку важливі» піднімає вгору поля, які потребують поливу. «Розширені дані» відкривають агрономічні параметри: VWC, FC/PWP, Kc та загальний об’єм води по секторах.',
        bodyEn:
          '"Priority first" puts fields needing water at the top. "Extended data" reveals agronomic metrics like VWC, FC/PWP, Kc, and consolidated sector volumes.',
        accentClass: 'bg-teal-600 text-white',
        ringColor: '#14b8a6',
        icon: <SlidersHorizontal className="w-4 h-4" />,
        padding: 6,
        borderRadius: 16,
      },
      {
        id: 'bottom-status',
        selector: '[data-guide="bottom-sensor-status"]',
        titleUa: 'Стан датчиків та швидкі фільтри',
        titleEn: 'Sensor status & quick filters',
        bodyUa:
          'Нижня панель показує скільки станцій онлайн і дозволяє в один клік відфільтрувати поля за статусом. Натисніть стрілку справа, щоб відкрити детальний список.',
        bodyEn:
          'The bottom bar shows online stations and lets you filter fields by status in one click. Tap the arrow on the right for the full breakdown.',
        accentClass: 'bg-emerald-600 text-white',
        ringColor: '#10b981',
        icon: <Radio className="w-4 h-4" />,
        padding: 6,
        borderRadius: 16,
      },
      {
        id: 'bottom-controls',
        selector: '[data-guide="bottom-controls"]',
        titleUa: 'Погода, ET₀, період і налаштування',
        titleEn: 'Weather, ET₀, period & settings',
        bodyUa:
          'Тут зібрані прогноз погоди й ET₀ на 7 днів, вибір періоду даних, конфігурація датчиків та меню з вибором локації й інструкцією.',
        bodyEn:
          'Access the 7-day weather & ET₀ forecast, data time range, sensor configuration, and the menu with location picker and guide.',
        accentClass: 'bg-amber-500 text-white',
        ringColor: '#f59e0b',
        icon: <Sun className="w-4 h-4" />,
        padding: 6,
        borderRadius: 16,
      },
    ];

    if (isDemoMode) {
      base.push({
        id: 'demo-menu',
        selector: '[data-guide="demo-profile-btn"]',
        titleUa: 'Демо-господарство Harvest Demo Farm',
        titleEn: 'Harvest Demo Farm demo mode',
        bodyUa:
          'Ви переглядаєте інтерактивну модельну ферму — усі зміни безпечні й діють лише у вашій сесії. Через це меню можна скинути демо або увійти через Google для власних полів.',
        bodyEn:
          'You are viewing an isolated interactive demo farm. Use this menu anytime to reset demo changes or sign in with Google to connect your own fields.',
        accentClass: 'bg-amber-500 text-white',
        ringColor: '#f59e0b',
        icon: <Eye className="w-4 h-4" />,
        padding: 6,
        borderRadius: 18,
      });
    }

    return base;
  }, [isDemoMode]);

  // Filter only steps whose target element exists in the DOM
  const activeSteps = useMemo(() => {
    if (!isOpen || typeof document === 'undefined') return allSteps;
    const available = allSteps.filter((step) => Boolean(document.querySelector(step.selector)));
    return available.length > 0 ? available : allSteps;
  }, [allSteps, isOpen]);

  const safeIndex = Math.min(stepIndex, Math.max(0, activeSteps.length - 1));
  const currentStep = activeSteps[safeIndex];

  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
    }
  }, [isOpen]);

  const measureCurrentTarget = useCallback(() => {
    if (!isOpen || !currentStep || typeof window === 'undefined') return;
    setViewport({ w: window.innerWidth, h: window.innerHeight });

    const el = document.querySelector(currentStep.selector) as HTMLElement | null;
    if (!el) {
      setTargetRect(null);
      return;
    }

    const rect = el.getBoundingClientRect();
    const pad = currentStep.padding ?? 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const left = Math.max(4, rect.left - pad);
    const top = Math.max(4, rect.top - pad);
    const right = Math.min(vw - 4, rect.right + pad);
    const bottom = Math.min(vh - 4, rect.bottom + pad);

    setTargetRect({
      left,
      top,
      width: Math.max(24, right - left),
      height: Math.max(24, bottom - top),
      radius: currentStep.borderRadius ?? 16,
    });
  }, [isOpen, currentStep]);

  // Scroll target into view gently if needed, then measure
  useLayoutEffect(() => {
    if (!isOpen || !currentStep || typeof window === 'undefined') return;
    const el = document.querySelector(currentStep.selector) as HTMLElement | null;
    if (el) {
      const rect = el.getBoundingClientRect();
      const isOffscreen = rect.top < 64 || rect.bottom > window.innerHeight - 110;
      const isFixedDock = Boolean(el.closest('.fixed'));
      if (isOffscreen && !isFixedDock) {
        el.scrollIntoView({
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
          block: 'center',
        });
      }
    }

    measureCurrentTarget();
    const t1 = window.setTimeout(measureCurrentTarget, 180);
    const t2 = window.setTimeout(measureCurrentTarget, 420);

    window.addEventListener('resize', measureCurrentTarget);
    window.addEventListener('scroll', measureCurrentTarget, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', measureCurrentTarget);
      window.removeEventListener('scroll', measureCurrentTarget, true);
    };
  }, [isOpen, currentStep, measureCurrentTarget, prefersReducedMotion]);

  const handleFinish = useCallback(() => {
    try {
      localStorage.setItem(DASHBOARD_GUIDE_STORAGE_KEY, 'true');
    } catch {
      // ignore storage errors
    }
    onClose();
  }, [onClose]);

  const handleNext = useCallback(() => {
    if (safeIndex >= activeSteps.length - 1) {
      handleFinish();
    } else {
      setStepIndex((prev) => prev + 1);
    }
  }, [safeIndex, activeSteps.length, handleFinish]);

  const handlePrev = useCallback(() => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleFinish();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleFinish, handleNext, handlePrev]);

  if (!isOpen || !currentStep || typeof document === 'undefined') return null;

  const isMobile = viewport.w < 640;
  const cardWidth = Math.min(356, viewport.w - 24);
  const estimatedCardHeight = isMobile ? 215 : 225;
  const margin = 12;

  let cardLeft = Math.round((viewport.w - cardWidth) / 2);
  let cardTop = Math.round((viewport.h - estimatedCardHeight) / 2);
  let arrowSide: 'top' | 'bottom' | 'none' = 'none';

  if (targetRect) {
    const spaceBelow = viewport.h - (targetRect.top + targetRect.height) - margin;
    const spaceAbove = targetRect.top - margin;

    if (!isMobile) {
      const centeredLeft = targetRect.left + targetRect.width / 2 - cardWidth / 2;
      cardLeft = Math.max(margin, Math.min(centeredLeft, viewport.w - cardWidth - margin));
    } else {
      cardLeft = Math.max(margin, Math.round((viewport.w - cardWidth) / 2));
    }

    if (spaceBelow >= estimatedCardHeight + 14) {
      cardTop = Math.round(targetRect.top + targetRect.height + 14);
      arrowSide = 'top';
    } else if (spaceAbove >= estimatedCardHeight + 14) {
      cardTop = Math.max(margin, Math.round(targetRect.top - estimatedCardHeight - 14));
      arrowSide = 'bottom';
    } else if (spaceAbove > spaceBelow) {
      cardTop = margin;
      arrowSide = 'none';
    } else {
      cardTop = Math.max(margin, viewport.h - estimatedCardHeight - margin);
      arrowSide = 'none';
    }
  }

  const isLastStep = safeIndex === activeSteps.length - 1;
  const springConfig = prefersReducedMotion
    ? { duration: 0.01 }
    : { type: 'spring' as const, stiffness: 280, damping: 30 };

  const content = (
    <div
      className="fixed inset-0 z-[80]"
      role="dialog"
      aria-modal="true"
      aria-label={t('Інтерактивний гід по дашборду', 'Interactive dashboard guide')}
    >
      {/* Animated SVG Spotlight Overlay */}
      <svg
        className="fixed inset-0 w-full h-full pointer-events-auto"
        width={viewport.w}
        height={viewport.h}
        onClick={handleFinish}
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {targetRect && (
              <motion.rect
                fill="black"
                initial={false}
                animate={{
                  x: targetRect.left,
                  y: targetRect.top,
                  width: targetRect.width,
                  height: targetRect.height,
                  rx: targetRect.radius,
                  ry: targetRect.radius,
                }}
                transition={springConfig}
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(15, 23, 42, 0.56)"
          mask={`url(#${maskId})`}
        />
      </svg>

      {/* Animated Glowing Spotlight Ring */}
      {targetRect && (
        <motion.div
          className="fixed pointer-events-none z-[81]"
          initial={false}
          animate={{
            left: targetRect.left,
            top: targetRect.top,
            width: targetRect.width,
            height: targetRect.height,
            borderRadius: targetRect.radius,
          }}
          transition={springConfig}
          style={{
            boxShadow: `0 0 0 2.5px ${currentStep.ringColor}, 0 0 0 8px ${currentStep.ringColor}33`,
          }}
        >
          {!prefersReducedMotion && (
            <motion.div
              className="w-full h-full"
              style={{
                borderRadius: targetRect.radius,
                border: `2px solid ${currentStep.ringColor}`,
              }}
              animate={{ opacity: [0.85, 0.25, 0.85], scale: [1, 1.015, 1] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            />
          )}
        </motion.div>
      )}

      {/* Floating Animated Guide Card */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 10 }}
        animate={{
          opacity: 1,
          scale: 1,
          y: 0,
          left: cardLeft,
          top: cardTop,
        }}
        exit={{ opacity: 0, scale: 0.94 }}
        transition={springConfig}
        style={{ width: cardWidth, maxHeight: '55dvh' }}
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
        className="fixed z-[82] bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200/90 dark:border-gray-700 p-4 overflow-y-auto"
      >
        {/* Subtle directional pointer dot */}
        {arrowSide !== 'none' && targetRect && (
          <div
            aria-hidden="true"
            className={`hidden sm:block absolute w-3 h-3 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 rotate-45 ${
              arrowSide === 'top'
                ? '-top-1.5 border-l border-t'
                : '-bottom-1.5 border-r border-b'
            }`}
            style={{
              left: Math.max(
                20,
                Math.min(cardWidth - 28, targetRect.left + targetRect.width / 2 - cardLeft - 6)
              ),
            }}
          />
        )}

        {/* Header Row: Animated Mascot Badge + Step Counter + Close */}
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <motion.div
              animate={
                prefersReducedMotion
                  ? undefined
                  : { y: [0, -3, 0], rotate: [0, -4, 4, 0] }
              }
              transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
              className={`w-8 h-8 rounded-xl flex items-center justify-center shadow-sm shrink-0 ${currentStep.accentClass}`}
            >
              {currentStep.icon}
            </motion.div>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                <Compass className="w-3 h-3 shrink-0" />
                {t('Гід', 'Guide')}
              </span>
              <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500 tabular-nums">
                {safeIndex + 1} / {activeSteps.length}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleFinish}
            aria-label={t('Закрити гід', 'Close guide')}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Animated Step Content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={currentStep.id}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: -10 }}
            transition={{ duration: 0.18 }}
            className="space-y-1.5"
          >
            <h3 className="text-sm sm:text-[15px] font-black text-gray-900 dark:text-white leading-snug">
              {lang === 'en' ? currentStep.titleEn : currentStep.titleUa}
            </h3>
            <p className="text-xs text-gray-600 dark:text-gray-300 font-medium leading-relaxed">
              {lang === 'en' ? currentStep.bodyEn : currentStep.bodyUa}
            </p>
          </motion.div>
        </AnimatePresence>

        {/* Progress Dots + Navigation Buttons */}
        <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {activeSteps.map((step, idx) => (
              <button
                key={step.id}
                type="button"
                onClick={() => setStepIndex(idx)}
                aria-label={`${t('Крок', 'Step')} ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all duration-200 ${
                  idx === safeIndex
                    ? 'w-5 bg-emerald-600 dark:bg-emerald-400'
                    : idx < safeIndex
                    ? 'w-1.5 bg-emerald-300 dark:bg-emerald-700'
                    : 'w-1.5 bg-gray-200 dark:bg-gray-700'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {safeIndex > 0 ? (
              <button
                type="button"
                onClick={handlePrev}
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-bold transition-all active:scale-95"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                {t('Назад', 'Back')}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="min-h-[36px] px-2.5 py-1.5 rounded-xl text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 text-xs font-bold transition-colors"
              >
                {t('Пропустити', 'Skip')}
              </button>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="min-h-[36px] inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm transition-all active:scale-95"
            >
              {isLastStep ? (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  {t('Зрозуміло', 'Got it')}
                </>
              ) : (
                <>
                  {t('Далі', 'Next')}
                  <ChevronRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );

  return createPortal(content, document.body);
};

export default DashboardGuide;
