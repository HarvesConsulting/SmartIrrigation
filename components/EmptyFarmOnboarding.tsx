import React from 'react';
import { Building2, Plus, Sparkles, Upload, Loader2 } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

interface EmptyFarmOnboardingProps {
  userName: string;
  hasLegacyLocalData: boolean;
  isBusy: boolean;
  onAddFarm: () => void;
  onConnectDemoFarm: () => void;
  onImportLocalData: () => void;
}

const EmptyFarmOnboarding: React.FC<EmptyFarmOnboardingProps> = ({
  userName,
  hasLegacyLocalData,
  isBusy,
  onAddFarm,
  onConnectDemoFarm,
  onImportLocalData,
}) => {
  const { t } = useLanguage();
  const firstName = userName.split(' ')[0] || userName;

  return (
    <div className="mt-8 sm:mt-14 w-full max-w-xl mx-auto">
      <div className="bg-white dark:bg-gray-900 rounded-[2rem] p-7 sm:p-9 shadow-2xl border border-gray-300/80 dark:border-gray-800 text-center space-y-6">
        <div className="w-16 h-16 mx-auto rounded-3xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-100 dark:border-blue-800/50">
          <Building2 className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <h2 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white tracking-tight">
            {t(`Вітаємо, ${firstName}!`, `Welcome, ${firstName}!`)}
          </h2>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 font-medium leading-relaxed max-w-md mx-auto">
            {t(
              'У вашому профілі ще немає підключених господарств. Додайте Google Таблицю з даними ваших датчиків, щоб розпочати моніторинг.',
              'Your profile does not have any farms connected yet. Add a Google Sheet with your sensor data to start monitoring.'
            )}
          </p>
        </div>

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={onAddFarm}
            className="w-full py-3.5 px-5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs sm:text-sm uppercase tracking-wider shadow-lg shadow-blue-600/25 active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            {t('Підключити своє господарство', 'Connect your farm (Google Sheet)')}
          </button>

          {hasLegacyLocalData && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onImportLocalData}
              className="w-full py-3 px-5 rounded-2xl bg-emerald-50 dark:bg-emerald-900/25 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 font-black text-xs uppercase tracking-wider active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {t('Імпортувати налаштування з цього пристрою', 'Import saved settings from this device')}
            </button>
          )}

          <button
            type="button"
            disabled={isBusy}
            onClick={onConnectDemoFarm}
            className="w-full py-3 px-5 rounded-2xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 font-black text-xs uppercase tracking-wider active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-amber-500" />}
            {t('Підключити демо-господарство', 'Connect demo farm')}
          </button>
        </div>

        <p className="text-[11px] text-gray-400 dark:text-gray-500 font-medium leading-relaxed">
          {t(
            'Усі додані господарства та калібрування станцій зберігаються виключно у вашому Google-профілі.',
            'All added farms and station calibrations are stored privately in your Google profile.'
          )}
        </p>
      </div>
    </div>
  );
};

export default EmptyFarmOnboarding;
