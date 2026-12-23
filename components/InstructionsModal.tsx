import React, { useEffect } from 'react';

interface InstructionsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const InstructionsModal: React.FC<InstructionsModalProps> = ({ isOpen, onClose }) => {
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

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] bg-white dark:bg-gray-950 flex flex-col animate-in fade-in duration-300 overflow-hidden w-screen h-screen"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header - Fixed */}
      <div className="flex items-center justify-between px-6 py-4 sm:px-10 sm:py-6 border-b border-gray-100 dark:border-gray-800 bg-white/80 dark:bg-gray-950/80 backdrop-blur-xl sticky top-0 z-10">
        <div className="flex items-center gap-4">
          <div className="p-2.5 bg-blue-600 rounded-2xl shadow-lg shadow-blue-500/30">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="none"
              stroke="white"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
              <path d="M8 7h6" />
              <path d="M8 11h8" />
            </svg>
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white tracking-tight">
              Посібник користувача
            </h2>
            <p className="text-[10px] sm:text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-[0.2em] mt-0.5">
              Розумний полив 2.0 · FAO-56 поріг і 7-денний прогноз
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-3 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all"
          aria-label="Закрити посібник"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      {/* Main Content Area - Scrollable */}
      <div className="flex-grow overflow-y-auto custom-scrollbar bg-white dark:bg-gray-950">
        <div className="max-w-5xl mx-auto px-6 py-8 sm:px-10 sm:py-12 space-y-14">
          {/* 1. Three-level architecture */}
          <section className="space-y-5">
            <div className="flex items-center gap-3 text-emerald-600">
              <span className="w-8 h-1 bg-emerald-600 rounded-full"></span>
              <span className="text-[10px] font-black uppercase tracking-[0.3em]">Методика FAO-56</span>
            </div>
            <h3 className="text-2xl sm:text-4xl font-black text-gray-900 dark:text-white leading-tight">
              Три рівні інтерпретації та два модулі
            </h3>
            <p className="text-base sm:text-lg text-gray-600 dark:text-gray-400 leading-relaxed max-w-3xl">
              Програма розділяє фізичний сигнал датчика, властивості ґрунту й потреби культури. На базі цієї моделі працюють два взаємопов&apos;язані модулі: <strong>Агрономічний модуль</strong> (автоматичний передполивний поріг) та <strong>Прогностичний модуль</strong> (7-денний прогноз дати наступного поливу).
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 rounded-[1.75rem] bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800/40 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-400">
                  Рівень 1 · Датчик
                </span>
                <h4 className="text-base font-black text-gray-900 dark:text-white">RAW ADC → VWC (%)</h4>
                <p className="text-xs text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                  Перерахунок сирого сигналу конкретної станції в об&apos;ємну вологість ґрунту (<strong>VWC, %</strong>) за опорними точками <strong>RAW PWP</strong>, <strong>RAW FC</strong>, <strong>RAW SAT</strong> та порогом повітря <strong>RAW AIR</strong>.
                </p>
              </div>

              <div className="p-5 rounded-[1.75rem] bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-800/40 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                  Рівень 2 · Ґрунт
                </span>
                <h4 className="text-base font-black text-gray-900 dark:text-white">VWC → Доступна вода (AW%)</h4>
                <p className="text-xs text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                  Оцінка частки доступної вологи між точкою в&apos;янення (<strong>PWP</strong>) і польовою вологоємністю (<strong>FC</strong>) з урахуванням коефіцієнта ґрунту <strong>K_ґрунту</strong>.
                </p>
              </div>

              <div className="p-5 rounded-[1.75rem] bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-800/40 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                  Рівень 3 · Агрономія і Прогноз
                </span>
                <h4 className="text-base font-black text-gray-900 dark:text-white">Поріг θ_пп + 7-денний баланс</h4>
                <p className="text-xs text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                  Автоматичний розрахунок передполивного порогу за культурою й фазою розвитку та прогнозування дня наступного поливу за <strong>ET₀</strong> і опадами Open-Meteo.
                </p>
              </div>
            </div>

            {/* Key Formulas Box */}
            <div className="p-6 bg-gray-50 dark:bg-gray-900 rounded-[2rem] border border-gray-200 dark:border-gray-800 space-y-3">
              <span className="text-xs font-black uppercase tracking-wider text-gray-500">
                Ключові формули агрономічної моделі
              </span>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 tabular-nums">
                <div className="p-3.5 rounded-2xl bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 space-y-1">
                  <div className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-400">
                    Доступна вода (AW%)
                  </div>
                  <div className="text-xs sm:text-sm font-black text-gray-900 dark:text-white">
                    AW% = 100 × (VWC − PWP) / (FC − PWP)
                  </div>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    0% = PWP, 100% = FC (обмежено 0–100%). Волога вище FC є гравітаційною — вона відображається в % VWC (до SAT) на графіку й картці, але не зараховується у довготривалий запас води.
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 space-y-1">
                  <div className="text-[10px] font-black uppercase text-blue-700 dark:text-blue-400">
                    Автоматичний передполивний поріг (θ_пп)
                  </div>
                  <div className="text-xs sm:text-sm font-black text-gray-900 dark:text-white">
                    p_скор = p_фази × K_ґрунту &nbsp;·&nbsp; θ_пп = FC − p_скор × (FC − PWP)
                  </div>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    Наприклад, томат у фазі формування плодів (p=0.30) на суглинку (FC 30%, PWP 15%, K=1.00): θ_пп = 25.5% VWC (70% AW).
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* 2. Module 1: Automatic Pre-Irrigation Threshold */}
          <section className="space-y-5">
            <div className="flex items-center gap-3 text-blue-600">
              <span className="w-8 h-1 bg-blue-600 rounded-full"></span>
              <span className="text-[10px] font-black uppercase tracking-[0.3em]">Модуль 1 · Агрономія</span>
            </div>
            <h3 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">
              Автоматичний передполивний поріг та зони графіка
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Soil table */}
              <div className="p-5 sm:p-6 rounded-[2rem] bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 space-y-3 overflow-x-auto">
                <h4 className="text-base font-black text-gray-900 dark:text-white">
                  Базові типи ґрунтів і коефіцієнт K_ґрунту
                </h4>
                <table className="w-full text-left border-collapse text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-gray-800 text-[10px] font-black uppercase text-gray-400">
                      <th className="py-1.5 pr-2">Тип ґрунту</th>
                      <th className="py-1.5 px-1.5 text-right">FC, %</th>
                      <th className="py-1.5 px-1.5 text-right">PWP, %</th>
                      <th className="py-1.5 pl-1.5 text-right">K_ґрунту</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200/70 dark:divide-gray-800 text-gray-700 dark:text-gray-300 font-semibold">
                    <tr><td className="py-1.5 pr-2">Піщаний</td><td className="py-1.5 px-1.5 text-right">15</td><td className="py-1.5 px-1.5 text-right">6</td><td className="py-1.5 pl-1.5 text-right">1.10</td></tr>
                    <tr><td className="py-1.5 pr-2">Супіщаний</td><td className="py-1.5 px-1.5 text-right">22</td><td className="py-1.5 px-1.5 text-right">10</td><td className="py-1.5 pl-1.5 text-right">1.05</td></tr>
                    <tr><td className="py-1.5 pr-2">Суглинковий</td><td className="py-1.5 px-1.5 text-right">30</td><td className="py-1.5 px-1.5 text-right">15</td><td className="py-1.5 pl-1.5 text-right">1.00</td></tr>
                    <tr><td className="py-1.5 pr-2">Важкосуглинковий</td><td className="py-1.5 px-1.5 text-right">35</td><td className="py-1.5 px-1.5 text-right">20</td><td className="py-1.5 pl-1.5 text-right">0.95</td></tr>
                    <tr><td className="py-1.5 pr-2">Глинистий</td><td className="py-1.5 px-1.5 text-right">40</td><td className="py-1.5 px-1.5 text-right">25</td><td className="py-1.5 pl-1.5 text-right">0.90</td></tr>
                    <tr><td className="py-1.5 pr-2">Торф&apos;яний / субстрат</td><td className="py-1.5 px-1.5 text-right" colSpan={3}>Індивідуально</td></tr>
                  </tbody>
                </table>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 font-medium leading-relaxed">
                  Значення в таблиці є стартовими орієнтирами. Якщо для станції введено індивідуальні <strong>FC / PWP / SAT</strong> або <strong>K_ґрунту</strong>, вони мають пріоритет над довідником.
                </p>
              </div>

              {/* Crops + Dynamic Zones */}
              <div className="p-5 sm:p-6 rounded-[2rem] bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 space-y-4">
                <div className="space-y-2">
                  <h4 className="text-base font-black text-emerald-900 dark:text-emerald-300">
                    Культури, фази розвитку та динамічні зони
                  </h4>
                  <p className="text-xs text-gray-700 dark:text-gray-300 font-medium leading-relaxed">
                    У довіднику доступні <strong>11 овочевих культур</strong> (томати, перець, баклажан, капуста, броколі, огірок, кабачок, цибуля, морква, кавун, селера) по <strong>5 фаз розвитку</strong> для кожної. Вибір культури й фази автоматично підставляє <strong>p</strong>, <strong>Kc</strong> і активну глибину коренів <strong>Zr</strong> — усі коефіцієнти можна скоригувати вручну.
                  </p>
                </div>

                <div className="space-y-1.5 text-xs font-semibold">
                  <div className="text-[10px] font-black uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    Кольорові зони графіка (% VWC або % AW)
                  </div>
                  <div className="flex items-center justify-between py-1 px-2.5 rounded-xl bg-sky-100/80 dark:bg-sky-900/30 text-sky-900 dark:text-sky-200">
                    <span>Надлишок вологи / дренаж</span>
                    <span className="font-black">&gt; FC (&gt;100% AW)</span>
                  </div>
                  <div className="flex items-center justify-between py-1 px-2.5 rounded-xl bg-emerald-100/80 dark:bg-emerald-900/30 text-emerald-900 dark:text-emerald-200">
                    <span>Оптимальна зона</span>
                    <span className="font-black">θ_пп … FC</span>
                  </div>
                  <div className="flex items-center justify-between py-1 px-2.5 rounded-xl bg-amber-100/80 dark:bg-amber-900/30 text-amber-900 dark:text-amber-200">
                    <span>Необхідність поливу</span>
                    <span className="font-black">PWP … θ_пп</span>
                  </div>
                  <div className="flex items-center justify-between py-1 px-2.5 rounded-xl bg-red-100/80 dark:bg-red-900/30 text-red-900 dark:text-red-200">
                    <span>Критично сухо</span>
                    <span className="font-black">&lt; PWP (&lt;0% AW)</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 3. Module 2: 7-Day Irrigation Forecast */}
          <section className="space-y-5">
            <div className="flex items-center gap-3 text-teal-600">
              <span className="w-8 h-1 bg-teal-600 rounded-full"></span>
              <span className="text-[10px] font-black uppercase tracking-[0.3em]">Модуль 2 · Прогноз поливу</span>
            </div>
            <h3 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">
              7-денний прогноз дати наступного поливу
            </h3>
            <p className="text-sm sm:text-base text-gray-600 dark:text-gray-400 leading-relaxed max-w-3xl">
              Прогностичний модуль поєднує фактичну вологість ґрунту зі станції з 7-денним прогнозом погоди <strong>Open-Meteo</strong> (<code>ET₀</code>, опади, ймовірність дощу, температура). Для кожної станції можна задати індивідуальні координати поля, або система використає загальну локацію.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
              <div className="p-5 rounded-[1.75rem] bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 space-y-1.5">
                <div className="text-[10px] font-black uppercase text-orange-600 dark:text-orange-400">
                  1. Добова витрата вологи
                </div>
                <div className="text-sm font-black text-gray-900 dark:text-white">
                  ETc = ET₀ × K_тепл × Kc
                </div>
                <p className="text-xs text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                  Добова витрата вологи (мм; 1 мм = 10 м³/га). У відкритому ґрунті <strong>K_тепл = 1,0</strong>, у теплиці за замовчуванням <strong>0,75</strong> (FAO-217).
                </p>
              </div>

              <div className="p-5 rounded-[1.75rem] bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 space-y-1.5">
                <div className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400">
                  2. Запас води до порогу
                </div>
                <div className="text-sm font-black text-gray-900 dark:text-white">
                  W = ((θ − θ_пп) / 100) × Zr × 1000
                </div>
                <p className="text-xs text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                  Фактичний запас доступної води (мм та м³/га) в активному кореневому шарі <strong>Zr (м)</strong> понад поріг поливу.
                </p>
              </div>

              <div className="p-5 rounded-[1.75rem] bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 space-y-1.5">
                <div className="text-[10px] font-black uppercase text-teal-600 dark:text-teal-400">
                  3. Водний баланс на 7 днів
                </div>
                <div className="text-sm font-black text-gray-900 dark:text-white">
                  Wᵢ = Wᵢ₋₁ − ETc,ᵢ + P_еф,ᵢ
                </div>
                <p className="text-xs text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                  Перший день, коли залишок <strong>Wᵢ ≤ 0</strong>, визначає рекомендовану дату наступного поливу.
                </p>
              </div>
            </div>

            <div className="p-5 rounded-[2rem] bg-teal-50/70 dark:bg-teal-950/25 border border-teal-200 dark:border-teal-900/40 space-y-2 text-xs sm:text-sm text-gray-700 dark:text-gray-300 font-medium">
              <div className="font-black text-teal-900 dark:text-teal-300 uppercase text-[11px] tracking-wider">
                Особливості розрахунку прогнозу
              </div>
              <ul className="list-disc list-inside space-y-1.5">
                <li>
                  <strong>Теплиця vs Відкритий ґрунт:</strong> у режимі <em>«Теплиця»</em> зовнішні опади ігноруються (<code>P_еф = 0</code>), а <code>ET₀</code> і <code>ETc</code> розраховуються за <strong>фактичною температурою з датчика станції (T_датч)</strong>, сонячною радіацією <code>R_s</code> та коефіцієнтом покриття <code>K_тепл</code> (за замовчуванням <strong>0,75</strong> для плівки/полікарбонату, без вітру; можна налаштувати під притінення, скло чи опалювану теплицю).
                </li>
                <li>
                  <strong>Де дивитися прогноз:</strong> короткий статус наступного поливу відображається на картці кожної агрономічної станції, пунктирна крива прогнозу накладається на графік <strong>«Вологість»</strong> (перемикач <strong>«Прогноз»</strong> із вибором горизонту від <strong>1д до 7д</strong>), а повна таблиця водного балансу й рекомендація відкриваються у вкладці <strong>«Прогноз поливу»</strong>.
                </li>
                <li>
                  <strong>Попередження:</strong> система окремо попереджає про сильні дощі, спеку або різкий стрибок ET₀, а також призупиняє прогноз, якщо датчик у повітрі (AIR), офлайн або не переведений в агрономічний режим.
                </li>
              </ul>
            </div>
          </section>

          {/* 4. Step-by-step Agronomic AW% Calibration Guide */}
          <section className="space-y-6">
            <div className="flex items-center gap-3 text-emerald-600">
              <span className="w-8 h-1 bg-emerald-600 rounded-full"></span>
              <span className="text-[10px] font-black uppercase tracking-[0.3em]">Покрокова інструкція</span>
            </div>
            <h3 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">
              Калібрування станції для режиму «Агрономічний AW%»
            </h3>

            {/* Order Rule Banner */}
            <div className="p-5 sm:p-6 rounded-[2rem] bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  Головне правило порядку значень (ємнісні датчики)
                </span>
                <span className="text-xs font-black px-3 py-1 rounded-xl bg-white dark:bg-gray-900 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  RAW AIR &gt; RAW PWP &gt; RAW FC &gt; RAW SAT
                </span>
              </div>
              <p className="text-xs sm:text-sm text-gray-700 dark:text-gray-300 font-medium leading-relaxed">
                Для SEN0308 та Capacitive V1.2 чим вологіший ґрунт, тим <strong>нижчий</strong> показник RAW ADC. Калібруйте датчик у <strong>тому самому ґрунті</strong> (і бажано з тією ж водою/добривами), де він працює, оскільки гранулометричний склад і солоність ґрунту впливають на сигнал.
              </p>
            </div>

            {/* Step 1: Physical 4 points */}
            <div className="space-y-4">
              <h4 className="text-lg font-black text-gray-900 dark:text-white">
                Крок 1. Зняття 4 опорних точок RAW ADC
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-5 rounded-[1.75rem] bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase text-gray-600 dark:text-gray-300">
                      1. RAW AIR (Повітря)
                    </span>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-400">
                      Втрата контакту
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                    Протріть плату датчика насухо й потримайте в повітрі (не торкаючись робочої частини). Зачекайте 1–2 хвилини до стабілізації та запишіть RAW ADC.
                  </p>
                </div>

                <div className="p-5 rounded-[1.75rem] bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-900/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase text-blue-700 dark:text-blue-300">
                      2. RAW SAT (Насичення)
                    </span>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300">
                      Найнижчий ADC
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                    Наповніть контейнер (3–5 л із дренажними отворами) ґрунтом із ділянки, щільно встановіть датчик і рясно залийте водою до повного насичення. Через <strong>15–30 хв</strong> зафіксуйте найнижчий стабільний RAW ADC.
                  </p>
                </div>

                <div className="p-5 rounded-[1.75rem] bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-900/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase text-emerald-700 dark:text-emerald-300">
                      3. RAW FC (100% AW — ключова точка)
                    </span>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300">
                      Після дренажу
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                    <strong>У контейнері:</strong> накрийте той самий контейнер плівкою (від випаровування) і залиште на <strong>24 год</strong> (піски — 12–24 год, суглинки/глина — 24–48 год), поки стече гравітаційна вода, та зніміть RAW ADC.<br />
                    <strong>У полі/теплиці:</strong> після рясного поливу накрийте ділянку навколо датчика плівкою на 24 год без поливу й зафіксуйте показник.
                  </p>
                </div>

                <div className="p-5 rounded-[1.75rem] bg-red-50/70 dark:bg-red-950/20 border border-red-200/80 dark:border-red-900/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase text-red-700 dark:text-red-300">
                      4. RAW PWP (0% AW — в&apos;янення)
                    </span>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-red-100 dark:bg-red-900/50 text-red-700 dark:text-red-300">
                      RAW PWP ≠ AIR
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                    <strong>Найточніше:</strong> у ємності з цим ґрунтом і рослиною-індикатором (соняшник/квасоля) зафіксуйте ADC, коли рослина зів&apos;яне й не відновиться за ніч.<br />
                    <strong>Швидкий спосіб:</strong> підсушіть зразок до стану «ледь вологий, не ліпиться в грудку», щільно обтисніть датчик і через 20–30 хв запишіть ADC. Не підставляйте значення повітря.
                  </p>
                </div>
              </div>
            </div>

            {/* Step 2 & Step 3 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="p-6 rounded-[2rem] bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 space-y-3">
                <h4 className="text-base font-black text-gray-900 dark:text-white">
                  Крок 2. Налаштування у «Конфігурації станції»
                </h4>
                <ol className="text-xs text-gray-600 dark:text-gray-400 space-y-2 font-medium list-decimal list-inside leading-relaxed">
                  <li>Відкрийте <strong>Конфігурацію</strong> та перемкніть станцію на <strong>«Агрономічний AW%»</strong>.</li>
                  <li>
                    <strong>1. Датчик:</strong> оберіть модель (SEN0308 / V1.2), введіть <strong>RAW PWP</strong>, <strong>RAW FC</strong>, <strong>RAW SAT</strong>, <strong>RAW AIR</strong> (або натисніть <strong>«Зараз»</strong> для підстановки поточного ADC) і позначте <strong>«Калібрування підтверджено»</strong>.
                  </li>
                  <li>
                    <strong>2. Ґрунт:</strong> оберіть тип ґрунту зі списку; за потреби натисніть <strong>«Уточнити FC/PWP»</strong> для індивідуального задання FC, PWP, SAT та <strong>K_ґрунту</strong> (для торфу відкривається автоматично).
                  </li>
                  <li>
                    <strong>3. Полив (Агрономія):</strong> оберіть культуру (11 культур), фазу розвитку та спосіб вирощування (<strong>Відкритий ґрунт</strong> або <strong>Теплиця</strong>). Перевірте автопідставлені <strong>Zr</strong>, <strong>p</strong>, <strong>Kc</strong>, режим порогу (<strong>Авто FAO-56</strong> або <strong>Вручну</strong>) і за бажанням вкажіть координати поля.
                  </li>
                  <li>Перевірте попередній перегляд (VWC%, AW%, поріг θ_пп) і натисніть <strong>«Зберегти»</strong>.</li>
                </ol>
              </div>

              <div className="p-6 rounded-[2rem] bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 space-y-3">
                <h4 className="text-base font-black text-gray-900 dark:text-white">
                  Крок 3. Перевірка точності після поливу
                </h4>
                <ul className="text-xs text-gray-600 dark:text-gray-400 space-y-2.5 font-medium list-disc list-inside leading-relaxed">
                  <li>
                    <strong>Одразу після рясного поливу</strong> показник має підніматися вище <strong>FC (100% AW)</strong> у синю зону <em>«Надлишок вологи / Дренаж»</em>, а за <strong>12–24 години</strong> плавно стабілізуватися біля <strong>FC (~100% AW)</strong>.
                  </li>
                  <li>
                    Якщо через добу після рясного поливу датчик стабільно показує, наприклад, 85% або 115% AW — підкоригуйте лише точку <strong>RAW FC</strong> під фактичний ADC через 24 год після поливу.
                  </li>
                  <li>
                    У міру росту рослин перемикайте <strong>фазу розвитку</strong> в Конфігурації — система автоматично оновить <strong>p</strong>, <strong>Kc</strong>, глибину коренів <strong>Zr</strong>, передполивний поріг та 7-денний прогноз.
                  </li>
                  <li>
                    Сирі дані <strong>RAW ADC</strong> у Google Таблиці не змінюються — після кожної правки вся історія на графіку автоматично перераховується.
                  </li>
                </ul>
              </div>
            </div>
          </section>

          {/* 5. Sensor Characteristics (Relative mode baseline) */}
          <section className="bg-gradient-to-br from-blue-700 to-indigo-900 p-8 sm:p-10 rounded-[2.5rem] text-white shadow-xl relative overflow-hidden">
            <div className="relative z-10 space-y-6">
              <header>
                <h5 className="text-[10px] font-black uppercase tracking-[0.4em] text-blue-200 mb-1">
                  Базові характеристики (відносний режим 0–100)
                </h5>
                <h3 className="text-2xl sm:text-3xl font-black">Моделі датчиків та ручне калібрування</h3>
                <p className="text-sm text-blue-100 font-medium mt-1">
                  Для некаліброваних станцій працює відносний індекс 0–100 (це орієнтир, а не % VWC). У Конфігурації можна увімкнути ручне калібрування з індивідуальними точками <strong>AIR (повітря)</strong>, <strong>Сухий ADC (0%)</strong> та <strong>Мокрий ADC (100%)</strong>.
                </p>
              </header>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-white/10 backdrop-blur-md p-6 rounded-[2rem] border border-white/15 space-y-3">
                  <div className="flex items-center justify-between border-b border-white/20 pb-2.5">
                    <span className="text-lg font-black">Capacitive V 1.2</span>
                    <span className="text-xs px-2.5 py-1 bg-white/20 rounded-lg font-black uppercase">
                      Станція №3
                    </span>
                  </div>
                  <div className="space-y-2 text-xs font-semibold tabular-nums">
                    <div className="flex justify-between py-1 border-b border-white/10">
                      <span className="opacity-80">≥ 2500</span>
                      <span className="font-black text-red-300">AIR (Повітря)</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/10">
                      <span className="opacity-80">2500 – 1300</span>
                      <span className="font-black text-red-400">DRY (0–25)</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/10">
                      <span className="opacity-80">1300 – 1200</span>
                      <span className="font-black text-amber-300">WILTING (25–50)</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/10">
                      <span className="opacity-80">1200 – 900</span>
                      <span className="font-black text-emerald-300">OPTIMAL (50–80)</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="opacity-80">900 – 0</span>
                      <span className="font-black text-blue-300">OVERWET (80–100)</span>
                    </div>
                  </div>
                </div>

                <div className="bg-white/10 backdrop-blur-md p-6 rounded-[2rem] border border-white/15 space-y-3">
                  <div className="flex items-center justify-between border-b border-white/20 pb-2.5">
                    <span className="text-lg font-black">DFRobot SEN0308</span>
                    <span className="text-xs px-2.5 py-1 bg-white/20 rounded-lg font-black uppercase">
                      Станції №1, №4, №5
                    </span>
                  </div>
                  <div className="space-y-2 text-xs font-semibold tabular-nums">
                    <div className="flex justify-between py-1 border-b border-white/10">
                      <span className="opacity-80">ADC ≥ 3000</span>
                      <span className="font-black text-red-300">AIR (Повітря)</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/10">
                      <span className="opacity-80">3000 – 1000</span>
                      <span className="font-black text-red-400">DRY (0–25)</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/10">
                      <span className="opacity-80">1000 – 900</span>
                      <span className="font-black text-amber-300">WILTING (25–50)</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-white/10">
                      <span className="opacity-80">900 – 600</span>
                      <span className="font-black text-emerald-300">OPTIMAL (50–80)</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="opacity-80">600 – 0</span>
                      <span className="font-black text-blue-300">OVERWET (80–100)</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 6. Diagnostics */}
          <section className="space-y-5">
            <div className="flex items-center gap-3 text-red-600">
              <span className="w-8 h-1 bg-red-600 rounded-full"></span>
              <span className="text-[10px] font-black uppercase tracking-[0.3em]">Діагностика</span>
            </div>
            <h3 className="text-2xl font-black text-gray-900 dark:text-white">Діагностика стану сенсорів</h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="p-6 bg-white dark:bg-gray-900 rounded-[2rem] border border-gray-200 dark:border-gray-800 space-y-2">
                <span className="px-2.5 py-1 bg-sky-50 dark:bg-sky-900/30 text-sky-600 text-[10px] font-black rounded-lg uppercase">
                  &gt; FC (&gt;100% AW)
                </span>
                <h4 className="text-base font-black text-gray-900 dark:text-white">Гравітаційний дренаж</h4>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                  Нормальне явище одразу після рясного поливу чи дощу. Якщо показник не спадає до FC понад 24–48 год — можливе перезволоження.
                </p>
              </div>

              <div className="p-6 bg-white dark:bg-gray-900 rounded-[2rem] border border-gray-200 dark:border-gray-800 space-y-2">
                <span className="px-2.5 py-1 bg-red-50 dark:bg-red-900/30 text-red-600 text-[10px] font-black rounded-lg uppercase">
                  AIR (Повітря)
                </span>
                <h4 className="text-base font-black text-gray-900 dark:text-white">Втрата контакту</h4>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                  Повітряна порожнина навколо плати датчика. Щільно ущільніть ґрунт навколо сенсора (прогноз поливу призупиняється до відновлення контакту). Поріг AIR можна уточнити в Конфігурації.
                </p>
              </div>

              <div className="p-6 bg-white dark:bg-gray-900 rounded-[2rem] border border-gray-200 dark:border-gray-800 space-y-2">
                <span className="px-2.5 py-1 bg-red-50 dark:bg-red-900/30 text-red-600 text-[10px] font-black rounded-lg uppercase">
                  ERROR / OFFLINE
                </span>
                <h4 className="text-base font-black text-gray-900 dark:text-white">Затримка передачі даних</h4>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                  <strong>ERROR</strong> відображається виключно, якщо нові дані не надходять протягом <strong>30 хвилин</strong>; понад <strong>90 хвилин</strong> стан переходить у <strong>OFFLINE</strong>, і прогноз поливу тимчасово зупиняється.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Footer - Fixed */}
      <div className="p-6 sm:p-8 border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/50 backdrop-blur-xl sticky bottom-0 z-10 flex justify-center">
        <button
          onClick={onClose}
          className="w-full sm:w-auto px-12 py-4 bg-blue-600 hover:bg-blue-700 text-white text-lg font-black rounded-2xl transition-all shadow-xl shadow-blue-600/30 active:scale-95 uppercase tracking-[0.2em]"
        >
          Зрозуміло
        </button>
      </div>
    </div>
  );
};

export default InstructionsModal;
