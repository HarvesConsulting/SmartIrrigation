import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, CheckCircle2, Download, Loader2, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  CalibrationScaleDiagram,
  ConfigWizardMapDiagram,
  DashboardCardAnatomyDiagram,
  IrrigationFormulaDiagram,
  MANUAL_IMAGE_ASSETS,
  ManualFigure,
} from './ManualIllustrations';
import { downloadUserManualPdf } from '../utils/manualPdfExport';

interface InstructionsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface TocItem {
  id: string;
  num: string;
  labelUk: string;
  labelEn: string;
  subItems?: Array<{ id: string; labelUk: string; labelEn: string }>;
}

const TOC_ITEMS: TocItem[] = [
  {
    id: 'manual-dashboard',
    num: '01',
    labelUk: 'Початок роботи і дашборд',
    labelEn: 'Getting Started & Dashboard',
  },
  {
    id: 'manual-config',
    num: '02',
    labelUk: 'Конфігурація станцій (1–5)',
    labelEn: 'Station Configuration (1–5)',
    subItems: [
      { id: 'config-step-1', labelUk: '1. Культура і фаза', labelEn: '1. Crop & stage' },
      { id: 'config-step-2', labelUk: '2. Тип ґрунту', labelEn: '2. Soil type' },
      { id: 'config-step-3', labelUk: '3. Режим і поріг', labelEn: '3. Mode & threshold' },
      { id: 'config-step-4', labelUk: '4. Калібрування і АКБ', labelEn: '4. Calibration & battery' },
      { id: 'config-step-5', labelUk: '5. Система зрошення', labelEn: '5. Irrigation system' },
    ],
  },
  {
    id: 'manual-forecast-norm',
    num: '03',
    labelUk: 'Графіки, прогноз і норма',
    labelEn: 'Charts, Forecast & Norm',
  },
  {
    id: 'manual-voice-diag',
    num: '04',
    labelUk: 'Голос і техдіагностика',
    labelEn: 'Voice & Diagnostics',
  },
  {
    id: 'manual-checklist',
    num: '05',
    labelUk: 'Чек-лист запуску станції',
    labelEn: 'Commissioning Checklist',
  },
];

const SOIL_ROWS = [
  { uk: 'Пісок', en: 'Sandy', fc: '15', pwp: '6', sat: '38', k: '1.10' },
  { uk: 'Супісок', en: 'Sandy Loam', fc: '22', pwp: '10', sat: '42', k: '1.05' },
  { uk: 'Суглинок', en: 'Loam', fc: '30', pwp: '15', sat: '46', k: '1.00' },
  { uk: 'Важкий суглинок', en: 'Clay Loam', fc: '35', pwp: '20', sat: '49', k: '0.95' },
  { uk: 'Глина', en: 'Clay', fc: '40', pwp: '25', sat: '52', k: '0.90' },
];

const InstructionsModal: React.FC<InstructionsModalProps> = ({ isOpen, onClose }) => {
  const { lang, isEn, t } = useLanguage();
  const [activeSectionId, setActiveSectionId] = useState<string>('manual-dashboard');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const scrollToSection = (sectionId: string) => {
    setActiveSectionId(sectionId);
    const container = scrollContainerRef.current;
    const target = container?.querySelector<HTMLElement>(`#${sectionId}`);
    if (container && target) {
      const topOffset = target.offsetTop - 20;
      container.scrollTo({ top: Math.max(0, topOffset), behavior: 'smooth' });
    }
  };

  const handleDownloadPdf = async () => {
    if (isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    setDownloadError(null);
    try {
      await downloadUserManualPdf(lang, {
        heroIrrigation: MANUAL_IMAGE_ASSETS.heroIrrigation,
        soilProfile: MANUAL_IMAGE_ASSETS.soilProfile,
        dripZone: MANUAL_IMAGE_ASSETS.dripZone,
        fieldTelemetry: MANUAL_IMAGE_ASSETS.fieldTelemetry,
      });
    } catch (err) {
      console.error('Failed to generate User Manual PDF:', err);
      setDownloadError(
        t(
          'Не вдалося сформувати PDF. Спробуйте ще раз через кілька секунд.',
          'Failed to build the PDF file. Please try again in a few seconds.'
        )
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9999] bg-white dark:bg-gray-950 flex flex-col overflow-hidden w-screen h-screen text-gray-900 dark:text-gray-100"
      role="dialog"
      aria-modal="true"
      aria-label={t('Посібник користувача та конфігурації', 'User and Configuration Manual')}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Bar */}
      <header className="shrink-0 flex items-center justify-between gap-4 px-4 sm:px-8 py-3.5 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-gray-900 dark:text-white truncate">
              {t('Посібник користувача та конфігурації', 'User & Configuration Manual')}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
              {t(
                'Розумний полив 2.0 · Повний довідник з ілюстраціями',
                'Smart Irrigation 2.0 · Complete illustrated handbook'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isDownloadingPdf}
            className="min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            {isDownloadingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Download className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isDownloadingPdf
                ? t('Формування PDF…', 'Building PDF…')
                : t('Завантажити PDF', 'Download PDF')}
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            aria-label={t('Закрити посібник', 'Close manual')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Optional PDF error banner */}
      {downloadError && (
        <div
          role="alert"
          className="shrink-0 px-4 sm:px-8 py-2.5 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900/60 flex items-center justify-between gap-3 text-xs font-semibold text-red-700 dark:text-red-300"
        >
          <span>{downloadError}</span>
          <button
            type="button"
            onClick={() => setDownloadError(null)}
            className="underline hover:no-underline whitespace-nowrap shrink-0"
          >
            {t('Приховати', 'Dismiss')}
          </button>
        </div>
      )}

      {/* Mobile & Tablet Compact Chapter Bar */}
      <nav
        aria-label={t('Зміст посібника', 'Manual chapters')}
        className="lg:hidden shrink-0 flex items-center gap-1.5 px-4 py-2 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/60 overflow-x-auto no-scrollbar"
      >
        {TOC_ITEMS.map((item) => {
          const isActive =
            activeSectionId === item.id ||
            Boolean(item.subItems?.some((s) => s.id === activeSectionId));
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToSection(item.id)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-white dark:bg-gray-800 text-emerald-700 dark:text-emerald-300 shadow-sm'
                  : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
              }`}
            >
              {item.num}. {isEn ? item.labelEn : item.labelUk}
            </button>
          );
        })}
      </nav>

      {/* Main 2-Pane Reading Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Desktop Table of Contents Sidebar */}
        <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/40 overflow-y-auto custom-scrollbar p-5">
          <div className="text-xs font-bold text-gray-500 dark:text-gray-400 mb-3">
            {t('Зміст посібника', 'Table of contents')}
          </div>
          <nav className="space-y-1">
            {TOC_ITEMS.map((item) => {
              const isActive =
                activeSectionId === item.id ||
                Boolean(item.subItems?.some((s) => s.id === activeSectionId));
              return (
                <div key={item.id} className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => scrollToSection(item.id)}
                    className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors flex items-baseline gap-2 ${
                      isActive
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                        : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800/70'
                    }`}
                  >
                    <span className="tabular-nums text-[11px] font-bold text-gray-400 dark:text-gray-500 shrink-0">
                      {item.num}
                    </span>
                    <span className="leading-snug">{isEn ? item.labelEn : item.labelUk}</span>
                  </button>

                  {item.subItems && (
                    <div className="pl-7 space-y-0.5 pb-1">
                      {item.subItems.map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => scrollToSection(sub.id)}
                          className={`w-full text-left px-2 py-1.5 rounded-md text-[11.5px] transition-colors block ${
                            activeSectionId === sub.id
                              ? 'text-emerald-700 dark:text-emerald-400 font-bold bg-white dark:bg-gray-900'
                              : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 font-medium'
                          }`}
                        >
                          {isEn ? sub.labelEn : sub.labelUk}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="mt-auto pt-5 border-t border-gray-200 dark:border-gray-800 space-y-2 text-[11.5px] text-gray-500 dark:text-gray-400 leading-relaxed">
            <p className="font-semibold text-gray-700 dark:text-gray-300">
              {t('Офлайн-версія для друку', 'Printable offline handbook')}
            </p>
            <p>
              {t(
                'PDF-файл містить усі ілюстрації, таблиці ґрунтів, схеми калібрування та чек-лист запуску.',
                'The PDF includes all illustrations, soil tables, calibration diagrams, and commissioning checklist.'
              )}
            </p>
          </div>
        </aside>

        {/* Scrollable Manual Content */}
        <main
          ref={scrollContainerRef}
          className="flex-1 min-w-0 overflow-y-auto custom-scrollbar bg-white dark:bg-gray-950"
        >
          <article className="max-w-4xl mx-auto px-5 sm:px-10 py-8 sm:py-12 space-y-14">
            {/* Editorial Intro & Cover Illustration */}
            <header className="space-y-4 pb-8 border-b border-gray-200 dark:border-gray-800">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <span>{t('Посібник з експлуатації', 'Operational Handbook')}</span>
                <span aria-hidden="true">·</span>
                <span>{t('Методика FAO-56', 'FAO-56 Methodology')}</span>
                <span aria-hidden="true">·</span>
                <span>{t('Конфігурація та калібрування', 'Configuration & Calibration')}</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-gray-900 dark:text-white leading-tight [text-wrap:balance]">
                {t(
                  'Робота в програмі «Розумний полив 2.0» та повне налаштування станцій',
                  'Working with Smart Irrigation 2.0 & Complete Station Configuration'
                )}
              </h1>
              <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 leading-relaxed max-w-3xl">
                {t(
                  'Ця інструкція охоплює щоденну роботу на дашборді, покрокове налаштування кожного з 5 етапів конфігурації датчиків, польове калібрування, 7-денне прогнозування поливу, формулу розрахунку норми та технічну діагностику.',
                  'This manual covers daily dashboard workflows, a detailed walkthrough of all 5 station configuration steps, field probe calibration, 7-day irrigation forecasting, norm formulas, and technical diagnostics.'
                )}
              </p>

              <ManualFigure
                src={MANUAL_IMAGE_ASSETS.heroIrrigation}
                alt={t(
                  'Польова станція телеметрії вологості ґрунту на ділянці з краплинним зрошенням',
                  'Wireless soil moisture telemetry station operating in a precision drip-irrigated vegetable field'
                )}
                figureNumber={t('Рис. 1', 'Fig. 1')}
                caption={t(
                  'Бездротова станція моніторингу вологості ґрунту на сонячному живленні у реальному полі з краплинним зрошенням.',
                  'Solar-powered wireless soil moisture telemetry station deployed on a drip-irrigated plot.'
                )}
              />
            </header>

            {/* ==================== SECTION 01: DASHBOARD ==================== */}
            <section id="manual-dashboard" className="scroll-mt-6 space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  01 · {t('Інтерфейс та щоденний контроль', 'Interface & Daily Monitoring')}
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tracking-tight">
                  {t('Початок роботи та огляд дашборду', 'Getting Started & Dashboard Overview')}
                </h2>
              </div>

              <p className="text-sm sm:text-[15px] text-gray-600 dark:text-gray-300 leading-relaxed max-w-3xl">
                {t(
                  'Після входу через Google-акаунт оберіть потрібне підприємство (або запустіть ізольований Демо-режим для знайомства з функціями). Кожна підключена станція відображається окремою карткою, а поля, що потребують поливу, автоматично піднімаються на початок списку.',
                  'Sign in with Google and select your enterprise (or open the isolated Demo Farm to explore safely). Each connected probe appears as a field card, with priority sorting automatically placing plots needing irrigation first.'
                )}
              </p>

              <DashboardCardAnatomyDiagram isEn={isEn} />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                <div className="space-y-2 pb-4 border-b border-gray-100 dark:border-gray-800/80 md:border-b-0">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                    {t('Верхній вбудований монітор', 'Top Embedded Monitor')}
                  </h3>
                  <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                    {t(
                      'У спокійному стані монітор показує сумарний графік вологості по всіх активних датчиках. Щойно ви наводите курсор (або натискаєте на сенсорному екрані) на спідометр будь-якої картки, монітор перемикається на велике відображення двох головних показників цієї ділянки — дати наступного поливу та норми поливу.',
                      'By default, the top monitor shows the combined moisture curve across active sensors. Hovering or tapping any card speedometer switches the monitor to display that plot’s Next Irrigation Date and Recommended Norm in large readable type.'
                    )}
                  </p>
                </div>

                <div className="space-y-2 pb-4 border-b border-gray-100 dark:border-gray-800/80 md:border-b-0">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                    {t('Картки ділянок і кнопка «Розширені дані»', 'Field Cards & Extended Data')}
                  </h3>
                  <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                    {t(
                      'Банер статусу на картці чітко показує дію («Потрібен полив сьогодні» плавно пульсує, щоб одразу привернути увагу). Під спарклайном розташована шкала фази розвитку з анімованими іконками. Кнопка «Розширені дані» відкриває VWC%, запас/дефіцит у мм, Kc/p/Zr, RAW ADC та сумарний об’єм поливу по секторах.',
                      'The status banner displays the immediate agronomic action ("Irrigation needed today" pulses gently for quick visual triage). Below the trend sparkline sits the growth-stage scale with animated phase icons. Toggle "Extended data" for VWC%, reserve/deficit in mm, Kc/p/Zr, RAW ADC, and deduplicated sector volume.'
                    )}
                  </p>
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                    {t('Нижній монітор станцій', 'Bottom Station Status Monitor')}
                  </h3>
                  <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                    {t(
                      'Відображає компактний рядок стану всіх станцій господарства (онлайн, потреба поливу, затримка зв’язку) без перевантаження екрана. Натискання на станцію або статус дозволяє швидко відфільтрувати потрібні поля.',
                      'Shows a compact real-time monitor strip of all farm stations (online, irrigation needed, delays) so you can scan overall health or filter specific plots immediately.'
                    )}
                  </p>
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                    {t('Меню (сендвіч-кнопка знизу)', 'Bottom Menu (Sandwich Button)')}
                  </h3>
                  <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                    {t(
                      'Збирає в одному місці зведену статистику по ділянках, загальний вибір часового інтервалу, перехід у «Конфігурацію», «Голосовий агроном», «Технічну діагностику», перемикач теми/мови та цей посібник.',
                      'Groups farm status statistics, global time range selector, Station Configuration, Voice Agronomist, Technical Diagnostics, theme/language switches, and this guide in one tidy menu.'
                    )}
                  </p>
                </div>
              </div>
            </section>

            <hr className="border-gray-200 dark:border-gray-800" />

            {/* ==================== SECTION 02: CONFIGURATION (DEEP DIVE) ==================== */}
            <section id="manual-config" className="scroll-mt-6 space-y-8">
              <div className="space-y-2">
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  02 · {t('Ключовий етап налаштування', 'Core Setup Stage')}
                </p>
                <h2 className="text-xl sm:text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
                  {t(
                    'Детальна конфігурація станцій (Кроки 1–5)',
                    'Detailed Station Configuration (Steps 1–5)'
                  )}
                </h2>
                <p className="text-sm sm:text-[15px] text-gray-600 dark:text-gray-300 leading-relaxed max-w-3xl">
                  {t(
                    'Відкрийте «Конфігурація» у нижньому меню або через іконку налаштувань. Ліворуч обирається конкретний датчик, угорі завжди працює живий попередній перегляд (RAW ADC → VWC% / AW% · активний поріг · запас води), а кнопка «Порівняння станцій» дозволяє звірити параметри всіх полів одночасно. Сирі записи в Google Таблиці не змінюються — уся історія графіків перераховується миттєво після збереження.',
                    'Open Configuration from the bottom menu. Select a sensor in the left sidebar, monitor the live preview bar at the top (RAW ADC → VWC% / AW% · active threshold · water reserve), or use "Compare stations" to review all plots side-by-side. Raw ADC rows in Google Sheets are never altered — full chart history recalculates automatically after saving.'
                  )}
                </p>
              </div>

              <ConfigWizardMapDiagram isEn={isEn} />

              {/* STEP 1 */}
              <div id="config-step-1" className="scroll-mt-6 pt-6 border-t border-gray-200 dark:border-gray-800 space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                    {t('Крок 1. Культура, ділянка та вегетація', 'Step 1. Crop, Field & Vegetation')}
                  </h3>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {t('Вкладка «1. Культура»', 'Tab "1. Crop"')}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                  <div className="space-y-2">
                    <p>
                      <strong className="text-gray-900 dark:text-white">
                        {t('Назва станції та інтеграція Harvest:', 'Station name & Harvest link:')}
                      </strong>{' '}
                      {t(
                        'Задайте зрозумілу назву поля (наприклад, «Теплиця №1 · Томати»). Якщо підприємство підключене до спільних полів Harvest, можна прив’язати паспорт поля — культура, площа і дата висадки підтягнуться автоматично.',
                        'Give the plot a clear title (e.g., "Greenhouse #1 · Tomato"). If linked to shared Harvest fields, select a field passport to sync crop, area, and planting date automatically.'
                      )}
                    </p>
                    <p>
                      <strong className="text-gray-900 dark:text-white">
                        {t('Культура (11 овочевих культур):', 'Crop library (11 crops):')}
                      </strong>{' '}
                      {t(
                        'Томати, перець, баклажан, капуста, броколі, огірок, кабачок, цибуля, морква, кавун, селера. Вибір культури автоматично заповнює коефіцієнт культури Kc, допустиме виснаження p та глибину кореневої зони Zr (см) по фазах.',
                        'Tomato, pepper, eggplant, cabbage, broccoli, cucumber, zucchini, onion, carrot, watermelon, celery. Picking a crop populates FAO-56 Kc, allowable depletion p, and root depth Zr (cm) for each stage.'
                      )}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p>
                      <strong className="text-gray-900 dark:text-white">
                        {t('Тип вирощування та режим «Розсадник»:', 'Cultivation mode & Nursery:')}
                      </strong>{' '}
                      {t(
                        '«Відкритий ґрунт» враховує прогнозні дощі Open-Meteo (K_тепл = 1,0). «Теплиця» ігнорує зовнішні опади (P_eff = 0), використовує температуру датчика й коефіцієнт покриття K_тепл (за замовчуванням 0,75). Для касет і розсадних гряд у теплиці можна увімкнути режим «Розсадник» (4 фази, корені 5–10 см, підвищена чутливість p = 0,15–0,25).',
                        '"Open field" includes Open-Meteo rainfall (K_gh = 1.0). "Greenhouse" ignores outdoor rain (P_eff = 0), adjusts ET with sensor temperature and cover factor K_gh (default 0.75). Enable "Nursery" for seedling trays/beds (4 shallow-root stages 5–10 cm, high sensitivity p = 0.15–0.25).'
                      )}
                    </p>
                    <p>
                      <strong className="text-gray-900 dark:text-white">
                        {t('Автоматична фаза та GPS-координати:', 'Auto growth stage & GPS coordinates:')}
                      </strong>{' '}
                      {t(
                        'Вкажіть дату висадки й тривалість вегетації, щоб програма сама переводила культуру по фазах і будувала шкалу розвитку на картці. Нижче задаються координати ділянки (широта/довгота) для точного прогнозу погоди Open-Meteo.',
                        'Enter planting date and total vegetation days so stages advance automatically and drive the card timeline. Optionally set plot latitude/longitude for field-specific Open-Meteo weather forecasts.'
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {/* STEP 2 */}
              <div id="config-step-2" className="scroll-mt-6 pt-6 border-t border-gray-200 dark:border-gray-800 space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                    {t('Крок 2. Тип ґрунту та гідрофізичні константи', 'Step 2. Soil Type & Hydrophysical Constants')}
                  </h3>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {t('Вкладка «2. Ґрунт»', 'Tab "2. Soil"')}
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7 space-y-3">
                    <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                      {t(
                        'Тип ґрунту визначає фізичні межі доступної води — польову вологоємність (FC / НВ), точку в’янення (PWP / ВЗ), повне насичення (SAT) та коефіцієнт ґрунту K_ґр. Для торфосумішей, кокосового субстрату або за даними лабораторії відкрийте «Уточнити вручну» та введіть точні значення.',
                        'Soil texture sets the physical boundaries of available water — Field Capacity (FC), Permanent Wilting Point (PWP), Saturation (SAT), and K_soil. For peat/substrate mixes or lab-tested plots, use "Refine manually" to override defaults.'
                      )}
                    </p>

                    <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
                      <table className="w-full text-left border-collapse text-xs tabular-nums">
                        <thead>
                          <tr className="bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 text-gray-500 dark:text-gray-400 font-bold">
                            <th className="py-2.5 px-3">{t('Тип ґрунту', 'Soil type')}</th>
                            <th className="py-2.5 px-2.5 text-right">FC, %</th>
                            <th className="py-2.5 px-2.5 text-right">PWP, %</th>
                            <th className="py-2.5 px-2.5 text-right">SAT, %</th>
                            <th className="py-2.5 px-3 text-right">{t('K_ґр', 'K_soil')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-gray-800/80 text-gray-700 dark:text-gray-200 font-medium">
                          {SOIL_ROWS.map((row) => (
                            <tr key={row.en}>
                              <td className="py-2 px-3 font-semibold text-gray-900 dark:text-white">
                                {isEn ? row.en : row.uk}
                              </td>
                              <td className="py-2 px-2.5 text-right">{row.fc}</td>
                              <td className="py-2 px-2.5 text-right">{row.pwp}</td>
                              <td className="py-2 px-2.5 text-right">{row.sat}</td>
                              <td className="py-2 px-3 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                                {row.k}
                              </td>
                            </tr>
                          ))}
                          <tr>
                            <td className="py-2 px-3 font-semibold text-gray-900 dark:text-white">
                              {t('Торфосуміш / субстрат', 'Peat / Substrate')}
                            </td>
                            <td colSpan={4} className="py-2 px-3 text-right text-gray-500 dark:text-gray-400 italic">
                              {t('Індивідуальне введення FC / PWP / SAT', 'Custom FC / PWP / SAT entry')}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="lg:col-span-5">
                    <ManualFigure
                      src={MANUAL_IMAGE_ASSETS.soilProfile}
                      alt={t(
                        'Розріз ґрунтового профілю з вертикально встановленим датчиком вологості у кореневій зоні',
                        'Soil profile cross-section with a vertical capacitive moisture probe placed inside the active root zone'
                      )}
                      figureNumber={t('Рис. 2', 'Fig. 2')}
                      caption={t(
                        'Розташування чутливого леза ємнісного датчика в активному кореневому шарі ґрунту (Zr).',
                        'Correct placement of the capacitive moisture sensor blade inside the active root zone (Zr).'
                      )}
                      aspectClass="aspect-[4/3]"
                    />
                  </div>
                </div>
              </div>

              {/* STEP 3 */}
              <div id="config-step-3" className="scroll-mt-6 pt-6 border-t border-gray-200 dark:border-gray-800 space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                    {t('Крок 3. Режим інтерпретації та передполивний поріг', 'Step 3. Interpretation Mode & Pre-Irrigation Threshold')}
                  </h3>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {t('Вкладка «3. Режим»', 'Tab "3. Mode"')}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-1.5">
                    <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      {t('Агрономічний режим (AW% / VWC%) — рекомендований', 'Agronomic Mode (AW% / VWC%) — Recommended')}
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                      {t(
                        'Працює з фізичною вологістю (% VWC) і доступною водою (% AW). Вмикає автоматичний передполивний поріг FAO-56, 7-денний прогноз дати поливу та розрахунок точної норми води (мм, м³/га, м³, години).',
                        'Operates in physical % VWC and % Available Water. Enables automatic FAO-56 thresholds, 7-day irrigation date forecasting, and physical irrigation norms (mm, m³/ha, m³, duration).'
                      )}
                    </p>
                  </div>

                  <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/60 space-y-1.5">
                    <div className="text-xs font-bold text-gray-900 dark:text-white">
                      {t('Відносний режим (індекс 0–100)', 'Relative Mode (0–100 Index)')}
                    </div>
                    <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                      {t(
                        'Візуальний орієнтир для некаліброваних датчиків. Програма ніколи не вигадує фізичну норму з відносного індексу — натомість на Кроці 5 можна задати власну фіксовану ручну норму в м³/га.',
                        'Visual baseline for uncalibrated sensors. Physical water depth is never guessed from a relative index; you can enter a fixed manual norm (m³/ha) in Step 5 instead.'
                      )}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                  <p className="font-bold text-gray-900 dark:text-white">
                    {t('Три режими передполивного порогу (в агрономічному режимі):', 'Three pre-irrigation threshold modes (Agronomic mode):')}
                  </p>
                  <ul className="list-disc list-inside space-y-1.5">
                    <li>
                      <strong className="text-gray-900 dark:text-white">
                        {t('Динамічний FAO-56 (за замовчуванням):', 'Dynamic FAO-56 (default):')}
                      </strong>{' '}
                      {t(
                        'Коригує поріг щодня залежно від поточного випаровування ETc. У спеку та вітер поріг підвищується, щоб розпочати полив завчасно без водного стресу; у прохолодні дні — знижується, економлячи воду.',
                        'Adapts daily to crop ETc. In hot high-demand weather the threshold rises to prevent stress; in cool weather it relaxes to avoid unnecessary watering.'
                      )}
                    </li>
                    <li>
                      <strong className="text-gray-900 dark:text-white">
                        {t('Статичний FAO-56:', 'Static FAO-56:')}
                      </strong>{' '}
                      {t(
                        'Фіксований розрахунок p_скор = p_фази × K_ґр та θ_пп = FC − p_скор × (FC − PWP) без щоденного зсуву за погодою.',
                        'Fixed formula p_adj = p_stage × K_soil and θ_thr = FC − p_adj × (FC − PWP) without daily weather shifts.'
                      )}
                    </li>
                    <li>
                      <strong className="text-gray-900 dark:text-white">
                        {t('Ручний поріг:', 'Manual threshold:')}
                      </strong>{' '}
                      {t(
                        'Повний контроль агронома — ви самостійно задаєте потрібний поріг поливу в % AW.',
                        'Full manual control — specify your preferred pre-irrigation threshold directly in % AW.'
                      )}
                    </li>
                  </ul>
                </div>
              </div>

              {/* STEP 4 */}
              <div id="config-step-4" className="scroll-mt-6 pt-6 border-t border-gray-200 dark:border-gray-800 space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                    {t('Крок 4. Калібрування датчика та акумулятора', 'Step 4. Sensor & Battery Calibration')}
                  </h3>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {t('Вкладка «4. Калібрування» · підвкладки «Датчик» / «Акумулятор»', 'Tab "4. Calibration" · "Sensor" / "Battery"')}
                  </span>
                </div>

                <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 space-y-1.5 text-xs sm:text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                  <div className="font-bold text-blue-900 dark:text-blue-300">
                    {t(
                      'DFRobot SEN0308 — експериментальна таблиця активована за замовчуванням',
                      'DFRobot SEN0308 — Experimental Table Enabled by Default'
                    )}
                  </div>
                  <p>
                    {t(
                      'Для датчиків SEN0308 одразу застосовується вбудована 19-точкова експериментальна крива, яка автоматично масштабується під тип ґрунту з Кроку 2. Це дозволяє розпочати роботу без тривалого лабораторного калібрування. Якщо ви виконали польові вимірювання на конкретній ділянці, перейдіть на 4-точкове калібрування та увімкніть прапорець «Підтверджено польовим вимірюванням».',
                      'For SEN0308 probes, the built-in 19-point experimental calibration table is active by default and adapts automatically to the soil type chosen in Step 2. For maximum site-specific accuracy, switch to 4-point field calibration and check "Confirmed by field measurement".'
                    )}
                  </p>
                </div>

                <CalibrationScaleDiagram isEn={isEn} />

                <div className="space-y-2.5">
                  <h4 className="text-sm font-bold text-gray-900 dark:text-white">
                    {t('Покрокова фіксація 4 опорних точок у реальному ґрунті:', 'Step-by-step capture of the 4 reference points in field soil:')}
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                    <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                      <div className="font-bold text-gray-900 dark:text-white">
                        1. RAW AIR · {t('Повітря (втрата контакту)', 'Air (contact lost)')}
                      </div>
                      <p>
                        {t(
                          'Протріть сухе лезо датчика і потримайте в повітрі 1–2 хв, не торкаючись чутливої зони. Натисніть «Зараз» у конфігурації для автозаповнення живого ADC.',
                          'Wipe the probe dry and hold in open air for 1–2 min without touching the sensing blade. Click "Now" to capture the live ADC automatically.'
                        )}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                      <div className="font-bold text-blue-700 dark:text-blue-400">
                        2. RAW SAT · {t('Насичення (найнижчий ADC)', 'Saturation (lowest ADC)')}
                      </div>
                      <p>
                        {t(
                          'Вставте датчик у ємність 3–5 л із дренажними отворами, заповнену ґрунтом із вашого поля, рясно пролийте водою. Через 15–30 хв зафіксуйте найнижчий стабільний ADC.',
                          'Insert the probe firmly into a 3–5 L drained container with field soil and saturate thoroughly. After 15–30 min record the lowest stable ADC.'
                        )}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                      <div className="font-bold text-emerald-700 dark:text-emerald-400">
                        3. RAW FC · {t('100% AW (головна точка)', '100% AW (key reference)')}
                      </div>
                      <p>
                        {t(
                          'Накрийте ту саму ємність (або политу ділянку поля навколо датчика) плівкою від випаровування і дайте стекти гравітаційній воді 24 год (пісок 12–24 год, суглинок/глина 24–48 год), потім запишіть ADC.',
                          'Cover the saturated container (or irrigated field spot around the probe) with plastic film to halt evaporation and let gravitational water drain for 24 h (12–24 h sand, 24–48 h loam/clay), then record ADC.'
                        )}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                      <div className="font-bold text-red-700 dark:text-red-400">
                        4. RAW PWP · {t('0% AW (ніколи не дорівнює AIR)', '0% AW (never equals AIR)')}
                      </div>
                      <p>
                        {t(
                          'Підсушіть зразок ґрунту до ледь вологого стану (грудка не ліпиться), щільно ущільніть навколо датчика, зачекайте 20–30 хв і запишіть ADC (або визначте з рослиною-індикатором).',
                          'Air-dry the soil sample until barely damp (does not form a ball), pack firmly around the probe, wait 20–30 min, and record ADC (or measure with an indicator plant).'
                        )}
                      </p>
                    </div>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                  <strong className="text-gray-900 dark:text-white">
                    {t('Підвкладка «Акумулятор»:', 'Battery sub-tab:')}
                  </strong>{' '}
                  {t(
                    'Якщо реальна напруга на клемах АКБ за мультиметром відрізняється від показів у телеметрії, скоригуйте коефіцієнт напруги батареї — це забезпечить точний відсоток заряду й своєчасні попередження про розряд.',
                    'If multimeter battery voltage differs slightly from telemetry, adjust the battery correction coefficient to keep charge % and low-battery warnings accurate.'
                  )}
                </p>
              </div>

              {/* STEP 5 */}
              <div id="config-step-5" className="scroll-mt-6 pt-6 border-t border-gray-200 dark:border-gray-800 space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                    {t('Крок 5. Система зрошення та розрахунок поливного сектора', 'Step 5. Irrigation System & Sector Norm Setup')}
                  </h3>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {t('Вкладка «5. Зрошення»', 'Tab "5. Irrigation"')}
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7 space-y-3 text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                    <ul className="list-disc list-inside space-y-2">
                      <li>
                        <strong className="text-gray-900 dark:text-white">
                          {t('Метод поливу та ККД (η):', 'Irrigation method & efficiency (η):')}
                        </strong>{' '}
                        {t(
                          'Краплинне (90%), Дощування (75%) або Поверхневе (60%). ККД редагується вручну від 10% до 100%.',
                          'Drip (90%), Sprinkler (75%), or Surface (60%). Editable from 10% to 100%.'
                        )}
                      </li>
                      <li>
                        <strong className="text-gray-900 dark:text-white">
                          {t('Площа сектора (га) та ID спільного сектора:', 'Sector area (ha) & Shared Sector ID:')}
                        </strong>{' '}
                        {t(
                          'Площа потрібна для розрахунку загального об’єму води (м³). Якщо на одному поливному крані встановлено кілька датчиків, впишіть їм однаковий ID сектора — система усереднить норму і не буде підсумовувати об’єм двічі.',
                          'Area enables total water volume (m³) calculation. If 2+ probes sit in the same hydraulic sector, enter the identical Sector ID on each — the summary averages their norm instead of double-counting volume.'
                        )}
                      </li>
                      <li>
                        <strong className="text-gray-900 dark:text-white">
                          {t('Макс. разова доза (мм) і цільова вологість (% VWC):', 'Max single dose (mm) & Target VWC:')}
                        </strong>{' '}
                        {t(
                          'Задайте обмеження разової подачі, щоб велика норма автоматично розбивалася на кілька рівних поливів. Цільова вологість за замовчуванням дорівнює FC (її можна знизити, але вона має залишатися вищою за передполивний поріг).',
                          'Optional cap per cycle splits large norms into equal applications. Target moisture defaults to FC (can be lowered while remaining above the pre-irrigation threshold).'
                        )}
                      </li>
                      <li>
                        <strong className="text-gray-900 dark:text-white">
                          {t('Локальна зона та частка зволоженої площі (fw):', 'Local wetted zone & fraction (fw):')}
                        </strong>{' '}
                        {t(
                          'Для краплинного зрошення оберіть «Локальна зона» й вкажіть частку зволоження (5–100%) вручну або «За геометрією смуги» (ширина смуги ÷ міжряддя). Для дощування оберіть «Середня по площі», щоб fw не застосовувалось повторно. Розширений параметр α налаштовує частку локального ET (нейтрально α = fw).',
                          'For drip systems select "Local wetted zone" and set fw (5–100%) manually or "From strip geometry" (strip width ÷ row spacing). For sprinklers select "Field average" so fw is not applied twice. Advanced α adjusts local ET extraction (default α = fw).'
                        )}
                      </li>
                      <li>
                        <strong className="text-gray-900 dark:text-white">
                          {t('Продуктивність сектора (м³/год):', 'Sector flow rate (m³/h):')}
                        </strong>{' '}
                        {t(
                          'Фактична виміряна витрата завжди має пріоритет. Якщо її невідомо, для краплинної стрічки введіть вилив крапельниці (л/год), крок крапельниць (м) і міжряддя (м) — програма обчислить витрату автоматично.',
                          'Measured flow rate always takes priority. Otherwise for drip systems enter emitter flow (L/h), emitter spacing (m), and line spacing (m) for automatic calculation.'
                        )}
                      </li>
                    </ul>
                  </div>

                  <div className="lg:col-span-5">
                    <ManualFigure
                      src={MANUAL_IMAGE_ASSETS.dripZone}
                      alt={t(
                        'Схема краплинного зрошення з локальними зонами зволоження під рядами рослин та сухим міжряддям',
                        'Isometric diagram of drip irrigation wetted bulbs under crop rows contrasted with drier inter-row soil'
                      )}
                      figureNumber={t('Рис. 3', 'Fig. 3')}
                      caption={t(
                        'Фізичний зміст частки зволоженої площі (fw): зволожена смуга під краплинною лінією відносно ширини міжряддя.',
                        'Physical meaning of wetted area fraction (fw): wetted strip width beneath drip emitters relative to row spacing.'
                      )}
                      aspectClass="aspect-[4/3]"
                    />
                  </div>
                </div>

                {/* Save & verify note */}
                <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 text-xs sm:text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                  <strong className="text-emerald-900 dark:text-emerald-300">
                    {t('Перевірка після збереження:', 'Post-irrigation accuracy check:')}
                  </strong>{' '}
                  {t(
                    'Натисніть «Зберегти зміни». Після наступного рясного поливу вологість на графіку має піднятися вище FC (>100% AW) і через 12–24 год плавно стабілізуватися біля ~100% AW. Якщо через 24 год датчик стабільно показує, наприклад, 85% або 115% AW, підкоригуйте лише значення RAW FC.',
                    'Click "Save changes". After the next heavy irrigation, moisture should climb above FC (>100% AW) and settle near ~100% AW within 12–24 h. If it consistently settles at e.g. 85% or 115% AW, fine-tune only RAW FC.'
                  )}
                </div>
              </div>
            </section>

            <hr className="border-gray-200 dark:border-gray-800" />

            {/* ==================== SECTION 03: CHARTS, FORECAST & NORM FORMULA ==================== */}
            <section id="manual-forecast-norm" className="scroll-mt-6 space-y-6">
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  03 · {t('Аналітика та розрахунки', 'Analytics & Calculations')}
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tracking-tight">
                  {t(
                    'Графіки, 7-денний прогноз та формула норми поливу',
                    'Charts, 7-Day Forecast & Irrigation Norm Formula'
                  )}
                </h2>
              </div>

              <p className="text-sm sm:text-[15px] text-gray-600 dark:text-gray-300 leading-relaxed max-w-3xl">
                {t(
                  'Натисніть на будь-яку картку ділянки, щоб відкрити повні графіки з трьома вкладками: «Прогноз поливу», «Вологість ґрунту» та «Температура ґрунту». Безпосередньо у верхній панелі графіка працюють швидкі перемикачі інтервалу: 24 год, 3 дні, Тиждень, 14 дн, Місяць, Весь час та кнопка «Дати» для довільного періоду.',
                  'Click any field card to open full detail tabs: Irrigation Forecast, Soil Moisture, and Soil Temperature. Directly in the chart toolbar you can switch intervals in one click: 24h, 3d, Week, 14d, Month, All, or custom Dates.'
                )}
              </p>

              {/* 7-day forecast summary */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                  <div className="text-xs font-bold text-orange-700 dark:text-orange-400">
                    {t('1. Добова витрата вологи', '1. Daily moisture loss')}
                  </div>
                  <div className="text-sm font-mono font-bold text-gray-900 dark:text-white">
                    ETc = ET₀ × K_тепл × Kc
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                    {t(
                      'Випаровування за добу в мм (1 мм = 10 м³/га) на базі погоди Open-Meteo.',
                      'Daily crop evapotranspiration in mm (1 mm = 10 m³/ha) from Open-Meteo.'
                    )}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                  <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    {t('2. Запас води до порогу', '2. Reserve to threshold')}
                  </div>
                  <div className="text-sm font-mono font-bold text-gray-900 dark:text-white">
                    W = ((θ − θ_пп)/100) × Zr × 1000
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                    {t(
                      'Поточний запас доступної вологи у кореневій зоні Zr (м) над передполивним порогом.',
                      'Usable water reserve in root layer Zr (m) above the pre-irrigation threshold.'
                    )}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                  <div className="text-xs font-bold text-teal-700 dark:text-teal-400">
                    {t('3. 7-денний водний баланс', '3. 7-day water balance')}
                  </div>
                  <div className="text-sm font-mono font-bold text-gray-900 dark:text-white">
                    Wᵢ = Wᵢ₋₁ − ETc,ᵢ + P_eff,ᵢ
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed">
                    {t(
                      'Перший день, коли Wᵢ ≤ 0, визначає прогнозовану дату наступного поливу.',
                      'The first day where Wᵢ ≤ 0 determines the recommended next irrigation date.'
                    )}
                  </p>
                </div>
              </div>

              {/* 5-step Irrigation Norm Pipeline */}
              <div className="space-y-3 pt-2">
                <h3 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                  {t('5-крокова формула розрахунку норми та тривалості поливу', '5-Step Irrigation Norm & Duration Formula')}
                </h3>
                <IrrigationFormulaDiagram isEn={isEn} />

                <ol className="list-decimal list-inside space-y-2 text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed tabular-nums">
                  <li>
                    <strong className="text-gray-900 dark:text-white">
                      {t('Дефіцит у коренях (Net):', 'Local root deficit (Net):')}
                    </strong>{' '}
                    <code className="font-mono text-gray-900 dark:text-gray-100">
                      Net = max(0, (VWC_ціль − VWC_пот) / 100 × Zr_см × 10)
                    </code>{' '}
                    {t('(активно лише коли вологість ≤ порогу і нижче FC).', '(active only when moisture ≤ threshold and below FC).')}
                  </li>
                  <li>
                    <strong className="text-gray-900 dark:text-white">
                      {t('Чиста по полю (FieldNet):', 'Field net depth (FieldNet):')}
                    </strong>{' '}
                    <code className="font-mono text-gray-900 dark:text-gray-100">FieldNet = Net × fw</code>{' '}
                    {t('(у режимі «Середня по площі» fw = 1,0).', '(in Field average mode fw = 1.0).')}
                  </li>
                  <li>
                    <strong className="text-gray-900 dark:text-white">
                      {t('Подача брутто (Gross):', 'Gross application depth (Gross):')}
                    </strong>{' '}
                    <code className="font-mono text-gray-900 dark:text-gray-100">Gross = FieldNet ÷ η</code>{' '}
                    {t('(компенсує втрати системи зрошення).', '(accounts for irrigation efficiency η).')}
                  </li>
                  <li>
                    <strong className="text-gray-900 dark:text-white">
                      {t('Норма на гектар і об’єм:', 'Per-hectare norm & total volume:')}
                    </strong>{' '}
                    <code className="font-mono text-gray-900 dark:text-gray-100">
                      Норма (м³/га) = Gross × 10 · V (м³) = Норма × S (га)
                    </code>
                    .
                  </li>
                  <li>
                    <strong className="text-gray-900 dark:text-white">
                      {t('Тривалість і розбиття:', 'Duration & split applications:')}
                    </strong>{' '}
                    <code className="font-mono text-gray-900 dark:text-gray-100">T (год) = V ÷ Q (м³/год)</code>.{' '}
                    {t(
                      'Якщо Gross перевищує макс. разову дозу, полив розбивається на рівні цикли. Прогнозовані опади виводяться окремою підказкою й не віднімаються від поточного дефіциту.',
                      'If Gross exceeds max single dose, applications split evenly. Forecast rain is displayed as a separate planning note and never subtracted from current deficit.'
                    )}
                  </li>
                </ol>

                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/50 text-xs text-gray-600 dark:text-gray-300 leading-relaxed tabular-nums">
                  <strong className="text-gray-900 dark:text-white">
                    {t('Приклад:', 'Worked example:')}
                  </strong>{' '}
                  {t(
                    'VWC_ціль = 22%, VWC_поточна = 17%, Zr = 35 см, краплинний полив (fw = 0,50, η = 0,90), площа S = 2 га, витрата Q = 40 м³/год → Net = 17,5 мм → FieldNet = 8,75 мм → Gross = 9,72 мм → Норма = 97,2 м³/га → Об’єм = 194,4 м³ → Тривалість = 4,86 год (~4 год 52 хв).',
                    'Target = 22%, Current = 17%, Zr = 35 cm, drip (fw = 0.50, η = 0.90), S = 2 ha, Q = 40 m³/h → Net = 17.5 mm → FieldNet = 8.75 mm → Gross = 9.72 mm → Norm = 97.2 m³/ha → Volume = 194.4 m³ → Duration = 4.86 h (~4 h 52 min).'
                  )}
                </div>
              </div>
            </section>

            <hr className="border-gray-200 dark:border-gray-800" />

            {/* ==================== SECTION 04: VOICE & DIAGNOSTICS ==================== */}
            <section id="manual-voice-diag" className="scroll-mt-6 space-y-6">
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  04 · {t('Супровід та контроль обладнання', 'Assistance & Hardware Monitoring')}
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tracking-tight">
                  {t('Голосовий агроном і Технічна діагностика', 'Voice Agronomist & Technical Diagnostics')}
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs sm:text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                    {t('Голосовий агроном', 'Voice Agronomist')}
                  </h3>
                  <p>
                    {t(
                      'Формує лаконічні озвучені зведення трьох типів — Ранковий, Агрономічний та Технічний звіти — використовуючи вбудовану українську аудіобібліотеку. Зручно прослуховувати в дорозі або під час обходу теплиць без читання таблиць.',
                      'Generates concise spoken briefings — Morning Summary, Agronomic Report, and Technical Status — powered by the built-in Ukrainian voice library, ideal for field rounds.'
                    )}
                  </p>
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                    {t('Технічна діагностика та вивантаження звітів', 'Technical Diagnostics & Report Export')}
                  </h3>
                  <p>
                    {t(
                      'Відстежує активність приймача, рівень радіосигналу LoRa (RSSI/SNR), стабільність Wi-Fi, заряд і запас роботи АКБ кожної станції та затримки доставки пакетів. Натисніть «Завантажити звіт», щоб зберегти діагностику у форматі HTML (друк у PDF), CSV або JSON.',
                      'Monitors receiver heartbeat, LoRa RSSI/SNR radio quality, Wi-Fi stability, battery reserve, and packet latency. Click "Download report" to export diagnostics as HTML/PDF, CSV, or JSON.'
                    )}
                  </p>
                </div>
              </div>

              <ManualFigure
                src={MANUAL_IMAGE_ASSETS.fieldTelemetry}
                alt={t(
                  'Польова телеметрична станція на сонячному живленні поруч із теплицею та відкритим ґрунтом',
                  'Solar-powered wireless telemetry station installed between a polycarbonate greenhouse and open vegetable field'
                )}
                figureNumber={t('Рис. 4', 'Fig. 4')}
                caption={t(
                  'Станція телеметрії біля теплиці та гряд відкритого ґрунту: звертайте увагу на чистоту сонячної панелі й щільність контакту зонда з ґрунтом.',
                  'Field telemetry station beside greenhouse and open rows: keep the solar panel clean and verify firm probe-to-soil contact.'
                )}
              />

              {/* Station Alerts Table */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs leading-relaxed">
                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                  <div className="font-bold text-sky-700 dark:text-sky-400">
                    &gt; FC (&gt;100% AW) · {t('Дренаж', 'Drainage')}
                  </div>
                  <p className="text-gray-600 dark:text-gray-400">
                    {t(
                      'Норма одразу після поливу чи зливи. Якщо тримається довше 24–48 год, можливе перезволоження або нестача дренажу.',
                      'Normal right after heavy watering or rain. If it persists beyond 24–48 h, check for waterlogging.'
                    )}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                  <div className="font-bold text-red-700 dark:text-red-400">
                    AIR · {t('Поза ґрунтом', 'Out of soil')}
                  </div>
                  <p className="text-gray-600 dark:text-gray-400">
                    {t(
                      'Втрачено контакт датчика з ґрунтом (повітряна щілина). Щільно притисніть ґрунт навколо леза; прогноз поливу тимчасово призупиняється.',
                      'Probe lost soil contact (air pocket). Firmly compact soil around the blade; forecasting pauses until contact is restored.'
                    )}
                  </p>
                </div>

                <div className="p-4 rounded-xl border border-gray-200 dark:border-gray-800 space-y-1">
                  <div className="font-bold text-amber-700 dark:text-amber-400">
                    ERROR / OFFLINE · {t('Затримка даних', 'Telemetry delay')}
                  </div>
                  <p className="text-gray-600 dark:text-gray-400">
                    {t(
                      'ERROR з’являється після 30 хв без нових даних, OFFLINE — після 90 хв. Перевірте живлення АКБ, приймач і Wi-Fi у Технічній діагностиці.',
                      'ERROR appears after 30 min without readings; OFFLINE after 90 min. Check battery, receiver, and Wi-Fi in Technical Diagnostics.'
                    )}
                  </p>
                </div>
              </div>
            </section>

            <hr className="border-gray-200 dark:border-gray-800" />

            {/* ==================== SECTION 05: CHECKLIST ==================== */}
            <section id="manual-checklist" className="scroll-mt-6 space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  05 · {t('Швидкий старт', 'Quick Commissioning')}
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tracking-tight">
                  {t('Чек-лист запуску нової станції', 'New Station Commissioning Checklist')}
                </h2>
              </div>

              <div className="divide-y divide-gray-100 dark:divide-gray-800/80 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden">
                {(isEn
                  ? [
                      'Insert the moisture probe vertically into the active root zone without air gaps (inside the wetted bulb for drip lines).',
                      'Confirm the station shows "Online" on the dashboard with valid battery voltage.',
                      'Configuration → Step 1 (Crop): set field name, crop, cultivation type, planting date, and plot GPS coordinates.',
                      'Step 2 (Soil): select soil texture (or refine FC / PWP / SAT for peat substrate).',
                      'Step 3 (Mode): enable Agronomic Mode (AW%) and keep Dynamic FAO-56 threshold.',
                      'Step 4 (Calibration): select SEN0308 (19-point experimental table active by default) or V1.6.1; verify RAW AIR and capture field RAW FC when possible.',
                      'Step 5 (Irrigation): enter method, sector area (ha), shared Sector ID (if multiple probes share a valve), wetted fraction fw, and sector flow rate (m³/h).',
                      'Check Live Preview, click "Save changes", and verify stabilization near 100% AW 24 h after the first heavy irrigation.',
                    ]
                  : [
                      'Встановіть датчик вертикально в активну кореневу зону без повітряних щілин (для краплинного поливу — у межах зволоженої смуги).',
                      'Переконайтеся на дашборді, що станція має статус «Онлайн» і передає коректну напругу АКБ.',
                      'Конфігурація → Крок 1 (Культура): задайте назву ділянки, культуру, тип вирощування, дату висадки та GPS-координати.',
                      'Крок 2 (Ґрунт): оберіть тип ґрунту або уточніть FC / PWP / SAT вручну для торфосуміші.',
                      'Крок 3 (Режим): активуйте «Агрономічний (AW%)» і залиште «Динамічний FAO-56» поріг.',
                      'Крок 4 (Калібрування): оберіть модель SEN0308 (експериментальна таблиця вже увімкнена за замовчуванням) або V1.6.1; перевірте RAW AIR та за можливості уточніть RAW FC.',
                      'Крок 5 (Зрошення): вкажіть метод поливу, площу сектора (га), ID спільного сектора (якщо датчиків кілька на один кран), частку зволоження fw та продуктивність сектора (м³/год).',
                      'Перевірте рядок живого перегляду, натисніть «Зберегти зміни» і проконтролюйте стабілізацію біля 100% AW через 24 год після рясного поливу.',
                    ]
                ).map((stepText, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-3 px-4 py-3 bg-white dark:bg-gray-950 text-xs sm:text-sm text-gray-700 dark:text-gray-300 leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong className="tabular-nums text-gray-900 dark:text-white mr-1.5">
                        {idx + 1}.
                      </strong>
                      {stepText}
                    </span>
                  </div>
                ))}
              </div>

              {/* Bottom Download CTA */}
              <div className="pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-t border-gray-200 dark:border-gray-800">
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-gray-900 dark:text-white">
                    {t('Потрібна інструкція офлайн або для друку?', 'Need this manual offline or for printing?')}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {t(
                      'Збережіть повний ілюстрований PDF-посібник формату A4 з усіма схемами й формулами.',
                      'Save the complete illustrated A4 PDF handbook with all diagrams, tables, and formulas.'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={isDownloadingPdf}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  {isDownloadingPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {isDownloadingPdf
                      ? t('Формування PDF…', 'Building PDF…')
                      : t('Завантажити інструкцію (PDF)', 'Download Manual (PDF)')}
                  </span>
                </button>
              </div>
            </section>
          </article>
        </main>
      </div>
    </div>
  );
};

export default InstructionsModal;
