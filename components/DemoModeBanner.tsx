import React from 'react';
import {
  Calendar,
  Eye,
  Info,
  LogIn,
  LogOut,
  RotateCcw,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

interface DemoModeBannerProps {
  compact?: boolean;
  hasDemoChanges: boolean;
  simulatedEventsCount: number;
  authLoading?: boolean;
  authError?: string | null;
  showWelcomeTip?: boolean;
  onDismissWelcomeTip?: () => void;
  onResetDemo: () => void;
  onCreateOwnFarm: () => void;
  onExitDemo: () => void;
}

const DemoModeBanner: React.FC<DemoModeBannerProps> = ({
  compact = false,
  hasDemoChanges,
  simulatedEventsCount,
  authLoading = false,
  authError = null,
  showWelcomeTip = false,
  onDismissWelcomeTip,
  onResetDemo,
  onCreateOwnFarm,
  onExitDemo,
}) => {
  const { t } = useLanguage();

  if (compact) {
    return (
      <div className="w-full mb-2 rounded-2xl bg-amber-50/95 dark:bg-amber-950/35 border border-amber-200/90 dark:border-amber-800/60 px-2.5 sm:px-3.5 py-1.5 sm:py-2 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 shadow-sm">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
            <Eye className="w-3.5 h-3.5" />
          </span>
          <span className="text-xs font-black text-amber-950 dark:text-amber-100 truncate">
            {t('Демонстраційний режим. Модельні дані', 'Demo mode. Modeled data')}
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800/80 dark:text-amber-300/80 whitespace-nowrap">
            · <Calendar className="w-3 h-3" />
            {t('Липень 2027', 'July 2027')}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasDemoChanges && (
            <button
              type="button"
              onClick={onResetDemo}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-gray-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40 text-[11px] font-bold transition-all active:scale-95"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('Відновити демонстрацію', 'Reset demo')}</span>
            </button>
          )}
          <button
            type="button"
            disabled={authLoading}
            onClick={onCreateOwnFarm}
            className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-gray-900 hover:bg-gray-800 dark:bg-white dark:hover:bg-gray-100 text-white dark:text-gray-900 text-[11px] font-black transition-all active:scale-95 disabled:opacity-60"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {t('Створити своє господарство', 'Create your farm')}
            </span>
            <span className="sm:hidden">{t('Увійти', 'Sign in')}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full mb-4 space-y-2.5">
      <div className="w-full rounded-2xl bg-amber-50/95 dark:bg-amber-950/35 border border-amber-200/90 dark:border-amber-800/60 px-4 py-3 space-y-2 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Eye className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <p className="text-xs sm:text-sm font-black text-amber-950 dark:text-amber-100">
                  {t('Демонстраційний режим. Модельні дані', 'Demo mode. Modeled data')}
                </p>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800/80 dark:text-amber-300/80">
                  <Calendar className="w-3 h-3" />
                  {t('Літній сезон · 15 липня 2027', 'Summer season · July 15, 2027')}
                </span>
              </div>
              <p className="text-[11px] font-medium text-amber-900/75 dark:text-amber-200/80 mt-0.5">
                {simulatedEventsCount > 0
                  ? t(
                      `Harvest Demo Farm · Змодельовано поливів: ${simulatedEventsCount}. Усі зміни діють лише для вашої сесії.`,
                      `Harvest Demo Farm · Simulated irrigations: ${simulatedEventsCount}. All edits apply only to your session.`
                    )
                  : t(
                      'Harvest Demo Farm · Усі розрахунки виконуються реальною математичною моделлю. Редагування та симуляція не впливають на реальні господарства.',
                      'Harvest Demo Farm · All calculations use the real mathematical model. Edits and simulations stay isolated to your session.'
                    )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hasDemoChanges && (
              <button
                type="button"
                onClick={onResetDemo}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-gray-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-900/40 text-xs font-black transition-all active:scale-95"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t('Відновити демонстрацію', 'Reset demo')}
              </button>
            )}
            <button
              type="button"
              disabled={authLoading}
              onClick={onCreateOwnFarm}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-900 hover:bg-gray-800 dark:bg-white dark:hover:bg-gray-100 text-white dark:text-gray-900 text-xs font-black transition-all active:scale-95 disabled:opacity-60"
            >
              <LogIn className="w-3.5 h-3.5" />
              {t('Створити своє господарство', 'Create your farm')}
            </button>
            <button
              type="button"
              onClick={onExitDemo}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-gray-900 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-900/40 text-xs font-black transition-all active:scale-95"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t('Вийти', 'Exit')}
            </button>
          </div>
        </div>

        {authError && (
          <p className="text-[11px] font-bold text-red-700 dark:text-red-400">
            {authError === 'UNAUTHORIZED_DOMAIN'
              ? t(
                  'Вхід через Google ще не дозволено для цього домену. Ви можете продовжувати роботу в демо-режимі.',
                  'Google Sign-In is not yet authorized for this domain. You can continue using demo mode.'
                )
              : t(
                  'Не вдалося виконати вхід через Google. Спробуйте ще раз або продовжуйте у демо-режимі.',
                  'Google Sign-In failed. Try again or continue in demo mode.'
                )}
          </p>
        )}
      </div>

      {showWelcomeTip && (
        <div className="w-full rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200/90 dark:border-emerald-800/60 px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Info className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <p className="text-xs font-semibold text-emerald-950 dark:text-emerald-100 leading-snug">
              {t(
                'Оберіть поле, щоб побачити, коли потрібно проводити полив, скільки води подати та скільки годин має працювати система зрошення.',
                'Select a field to see when to irrigate, how much water to apply, and how many hours the irrigation system should run.'
              )}
            </p>
          </div>
          {onDismissWelcomeTip && (
            <button
              type="button"
              onClick={onDismissWelcomeTip}
              aria-label={t('Приховати підказку', 'Dismiss tip')}
              className="min-w-[32px] min-h-[32px] rounded-lg text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 flex items-center justify-center shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default DemoModeBanner;
