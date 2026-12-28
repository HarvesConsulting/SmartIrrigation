import React, { useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  LogIn,
  MessageSquare,
  Sprout,
  ChevronDown,
  Mail,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';

interface DemoProductInfoCardProps {
  authLoading?: boolean;
  onOpenInstructions: () => void;
  onCreateOwnFarm: () => void;
}

const DemoProductInfoCard: React.FC<DemoProductInfoCardProps> = ({
  authLoading = false,
  onOpenInstructions,
  onCreateOwnFarm,
}) => {
  const { t } = useLanguage();
  const [showContactInfo, setShowContactInfo] = useState(false);

  return (
    <section
      aria-label={t('Інформація про систему Розумний полив', 'About Smart Irrigation')}
      className="w-full mt-5 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200/90 dark:border-gray-800 p-4 sm:p-5 shadow-sm"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Sprout className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-black text-gray-900 dark:text-white tracking-tight">
              {t('Станція «Розумний полив» · Harvest Consulting', 'Smart Irrigation Station · Harvest Consulting')}
            </h2>
            <p className="text-xs font-medium text-gray-600 dark:text-gray-400 mt-1 leading-relaxed max-w-2xl">
              {t(
                'Контроль вологості ґрунту в кореневій зоні, прогноз дати наступного поливу та розрахунок норми й тривалості роботи системи зрошення для відкритого ґрунту і теплиць.',
                'Root-zone soil moisture monitoring, next-irrigation forecasting, and water norm & runtime calculation for open fields and greenhouses.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={authLoading}
            onClick={onCreateOwnFarm}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition-all active:scale-95 disabled:opacity-60"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{t('Створити власне господарство', 'Create your own farm')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenInstructions}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 text-xs font-bold transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>{t('Про станцію', 'About the station')}</span>
          </button>

          <a
            href="https://harvestconsulting.com.ua"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gray-50 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-700 hover:border-emerald-500 text-gray-700 dark:text-gray-200 text-xs font-bold transition-colors"
          >
            <span>Harvest Consulting</span>
            <ExternalLink className="w-3.5 h-3.5 text-gray-400" />
          </a>

          <button
            type="button"
            onClick={() => setShowContactInfo((prev) => !prev)}
            aria-expanded={showContactInfo}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gray-50 dark:bg-gray-800/70 border border-gray-200 dark:border-gray-700 hover:border-emerald-500 text-gray-700 dark:text-gray-200 text-xs font-bold transition-colors"
          >
            <MessageSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>{t('Зв’язатися з агрономом', 'Contact agronomist')}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-gray-400 transition-transform ${
                showContactInfo ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {showContactInfo && (
        <div className="mt-3.5 pt-3.5 border-t border-gray-100 dark:border-gray-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <p className="text-gray-600 dark:text-gray-300 font-medium leading-relaxed">
            {t(
              'Консультація щодо підбору станцій вологості ґрунту, встановлення на полі та налаштування агрономічних параметрів для ваших культур.',
              'Consultation on selecting soil moisture stations, field installation, and configuring agronomic parameters for your crops.'
            )}
          </p>
          <a
            href="mailto:info@harvestconsulting.com.ua?subject=Smart%20Irrigation%20Consultation"
            className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 font-bold hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50 transition-colors shrink-0"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>info@harvestconsulting.com.ua</span>
          </a>
        </div>
      )}
    </section>
  );
};

export default DemoProductInfoCard;
