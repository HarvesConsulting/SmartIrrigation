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
              Трирівнева агрономічна модель FAO-56 (AW%) · v4.0
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-3 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all"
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
              Три незалежні рівні інтерпретації
            </h3>
            <p className="text-base sm:text-lg text-gray-600 dark:text-gray-400 leading-relaxed max-w-3xl">
              Щоб не змішувати електричну характеристику датчика з агрономічним станом ґрунту, система розділяє обробку на три рівні й підтримує <strong>два режими роботи</strong> для кожної станції.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-5 rounded-[1.75rem] bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800/40 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-blue-600 dark:text-blue-400">
                  Рівень 1 · Датчик
                </span>
                <h4 className="text-base font-black text-gray-900 dark:text-white">RAW ADC → VWC (%)</h4>
                <p className="text-xs text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                  Перерахунок сирого сигналу конкретної станції в об&apos;ємну вологість ґрунту (VWC, %) за трьома фізичними точками: <strong>RAW PWP</strong>, <strong>RAW FC</strong> та <strong>RAW SAT</strong>.
                </p>
              </div>

              <div className="p-5 rounded-[1.75rem] bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-800/40 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                  Рівень 2 · Ґрунт
                </span>
                <h4 className="text-base font-black text-gray-900 dark:text-white">VWC → Доступна вода (AW%)</h4>
                <p className="text-xs text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                  Розрахунок частки доступної рослинам води між точкою в&apos;янення (PWP) та польовою вологоємністю (FC) для вибраного типу ґрунту.
                </p>
              </div>

              <div className="p-5 rounded-[1.75rem] bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-800/40 space-y-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
                  Рівень 3 · Агрономія
                </span>
                <h4 className="text-base font-black text-gray-900 dark:text-white">Культура + MAD → Полив</h4>
                <p className="text-xs text-gray-600 dark:text-gray-400 font-medium leading-relaxed">
                  Порівняння поточного <strong>AW%</strong> із передполивним порогом (<code>100% − MAD</code>) для культури та фази росту.
                </p>
              </div>
            </div>

            {/* AW% Formula Box */}
            <div className="p-6 bg-gray-50 dark:bg-gray-900 rounded-[2rem] border border-gray-200 dark:border-gray-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-gray-500">
                  Основна метрика — доступна вода (AW%)
                </span>
                <span className="text-xs font-black px-3 py-1 rounded-xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300">
                  AW% = 100 × (VWC − PWP) / (FC − PWP)
                </span>
              </div>
              <ul className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 space-y-1 font-medium list-disc list-inside">
                <li>
                  <strong>0% AW</strong> — точка постійного в&apos;янення (<strong>PWP</strong>).
                </li>
                <li>
                  <strong>100% AW</strong> — польова вологоємність (<strong>FC</strong>).
                </li>
                <li>
                  <strong>&gt; 100% AW</strong> — вологість вище FC після дощу або поливу (гравітаційний дренаж / насичення <strong>SAT</strong>). Значення <strong>не обрізаються</strong>, щоб бачити швидкість дренажу на графіку.
                </li>
              </ul>
            </div>
          </section>

          {/* 2. Two Modes */}
          <section className="space-y-5">
            <div className="flex items-center gap-3 text-blue-600">
              <span className="w-8 h-1 bg-blue-600 rounded-full"></span>
              <span className="text-[10px] font-black uppercase tracking-[0.3em]">Режими станцій</span>
            </div>
            <h3 className="text-2xl font-black text-gray-900 dark:text-white">
              Агрономічний AW% vs Відносний індекс
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="p-6 rounded-[2rem] bg-emerald-50/70 dark:bg-emerald-900/15 border border-emerald-200 dark:border-emerald-900/40 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-lg font-black text-emerald-800 dark:text-emerald-300">
                    Агрономічний режим (AW%)
                  </h4>
                  <span className="text-[10px] font-black uppercase px-2.5 py-1 rounded-lg bg-emerald-600 text-white">
                    Для каліброваних
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-gray-700 dark:text-gray-300 leading-relaxed font-medium">
                  Вмикається у <strong>Конфігурації</strong> через 3-кроковий майстер калібрування станції:
                </p>
                <ol className="text-xs text-gray-600 dark:text-gray-400 space-y-1.5 font-medium list-decimal list-inside">
                  <li>Зніміть або введіть опорні точки <strong>RAW PWP</strong>, <strong>RAW FC</strong> (після 24–48 год дренажу) та <strong>RAW SAT</strong>.</li>
                  <li>Оберіть тип ґрунту зі списку (13 ґрунтів із табличними SAT / FC / PWP).</li>
                  <li>Задайте культуру та допустиме виснаження (<strong>MAD, %</strong>), наприклад 40% → поріг <strong>60% AW</strong>.</li>
                </ol>
              </div>

              <div className="p-6 rounded-[2rem] bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-lg font-black text-gray-900 dark:text-white">
                    Відносний індекс (0–100)
                  </h4>
                  <span className="text-[10px] font-black uppercase px-2.5 py-1 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
                    Без калібрування
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 leading-relaxed font-medium">
                  Використовується для станцій, які ще не відкалібровані під конкретний ґрунт. Працює за базовою характеристикою моделі датчика (DFRobot SEN0308 або Capacitive V1.2) або за 2 точками (Сухий / Мокрий ADC).
                </p>
                <p className="text-xs text-amber-700 dark:text-amber-400 font-bold">
                  Важливо: індекс 0–100 є відносним орієнтиром і не дорівнює об&apos;ємній вологості VWC%.
                </p>
              </div>
            </div>
          </section>

          {/* 2.5 Step-by-step Agronomic AW% Calibration Guide */}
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
                Для SEN0308 та Capacitive V1.2 чим вологіший ґрунт, тим <strong>нижчий</strong> показник RAW ADC. Калібруйте датчик у <strong>тому самому ґрунті</strong> (і бажано з тією ж водою/добривами), де він працює, оскільки структура та солоність ґрунту впливають на сигнал.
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
                  Крок 2. Налаштування у «Майстрі калібрування»
                </h4>
                <ol className="text-xs text-gray-600 dark:text-gray-400 space-y-2 font-medium list-decimal list-inside leading-relaxed">
                  <li>Відкрийте <strong>Конфігурацію</strong> та перемкніть станцію на <strong>«Агрономічний AW%»</strong>.</li>
                  <li>
                    <strong>1. Датчик:</strong> оберіть модель (SEN0308 / V1.2), введіть <strong>RAW PWP</strong>, <strong>RAW FC</strong>, <strong>RAW SAT</strong>, <strong>RAW AIR</strong> (або натисніть <strong>«Зараз»</strong> для підстановки поточного ADC) і позначте <strong>«Калібрування підтверджено»</strong>.
                  </li>
                  <li>
                    <strong>2. Ґрунт:</strong> оберіть тип ґрунту ділянки (табличні PWP / FC / SAT підставляться автоматично).
                  </li>
                  <li>
                    <strong>3. Полив:</strong> вкажіть культуру та передполивний поріг AW%:
                    <ul className="list-disc list-inside ml-3 mt-1 space-y-0.5 text-[11px]">
                      <li>Тепличні овочі та ягоди (огірок, суниця, лохина): <strong>65–75% AW</strong> (MAD 25–35%)</li>
                      <li>Овочі відкритого ґрунту: <strong>60% AW</strong> (MAD 40%)</li>
                      <li>Більш посухостійкі культури: <strong>50% AW</strong> (MAD 50%)</li>
                    </ul>
                  </li>
                  <li>Перевірте попередній перегляд (AW% та VWC%) внизу картки і натисніть <strong>«Зберегти»</strong>.</li>
                </ol>
              </div>

              <div className="p-6 rounded-[2rem] bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 space-y-3">
                <h4 className="text-base font-black text-gray-900 dark:text-white">
                  Крок 3. Перевірка точності після поливу
                </h4>
                <ul className="text-xs text-gray-600 dark:text-gray-400 space-y-2.5 font-medium list-disc list-inside leading-relaxed">
                  <li>
                    <strong>Одразу після рясного поливу</strong> показник має підніматися вище <strong>100% AW</strong> (синя зона <em>«Вище FC · Дренаж»</em>), а за <strong>12–24 години</strong> плавно стабілізуватися біля <strong>~100% AW</strong>.
                  </li>
                  <li>
                    Якщо через добу після рясного поливу датчик стабільно показує, наприклад, 85% або 115% AW — підкоригуйте лише точку <strong>RAW FC</strong> під фактичний ADC через 24 год після поливу.
                  </li>
                  <li>
                    Сирі дані <strong>RAW ADC</strong> у Google Таблиці не змінюються — після кожної правки вся історія на графіку автоматично перераховується.
                  </li>
                </ul>
              </div>
            </div>
          </section>

          {/* 3. Sensor Characteristics (Relative mode baseline) */}
          <section className="bg-gradient-to-br from-blue-700 to-indigo-900 p-8 sm:p-10 rounded-[2.5rem] text-white shadow-xl relative overflow-hidden">
            <div className="relative z-10 space-y-6">
              <header>
                <h5 className="text-[10px] font-black uppercase tracking-[0.4em] text-blue-200 mb-1">
                  Базові характеристики (відносний режим)
                </h5>
                <h3 className="text-2xl sm:text-3xl font-black">Моделі датчиків за ID станції</h3>
                <p className="text-sm text-blue-100 font-medium mt-1">
                  Модель датчика зберігається явно в налаштуваннях кожної станції. Сирий RAW ADC не змінюється — перерахунок історії відбувається автоматично.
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
                  <div className="space-y-2 text-xs font-semibold">
                    <div className="flex justify-between py-1 border-b border-white/10">
                      <span className="opacity-80">2900 – 2500</span>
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
                  <div className="space-y-2 text-xs font-semibold">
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

          {/* 4. Diagnostics */}
          <section className="space-y-5">
            <div className="flex items-center gap-3 text-red-600">
              <span className="w-8 h-1 bg-red-600 rounded-full"></span>
              <span className="text-[10px] font-black uppercase tracking-[0.3em]">Діагностика</span>
            </div>
            <h3 className="text-2xl font-black text-gray-900 dark:text-white">Діагностика стану сенсорів</h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div className="p-6 bg-white dark:bg-gray-900 rounded-[2rem] border border-gray-200 dark:border-gray-800 space-y-2">
                <span className="px-2.5 py-1 bg-sky-50 dark:bg-sky-900/30 text-sky-600 text-[10px] font-black rounded-lg uppercase">
                  &gt; 100% AW (FC)
                </span>
                <h4 className="text-base font-black text-gray-900 dark:text-white">Гравітаційний дренаж</h4>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                  Нормальне явище одразу після рясного поливу чи дощу. Якщо показник не спадає до 100% AW понад 24–48 год — можливе перезволоження.
                </p>
              </div>

              <div className="p-6 bg-white dark:bg-gray-900 rounded-[2rem] border border-gray-200 dark:border-gray-800 space-y-2">
                <span className="px-2.5 py-1 bg-red-50 dark:bg-red-900/30 text-red-600 text-[10px] font-black rounded-lg uppercase">
                  AIR (Повітря)
                </span>
                <h4 className="text-base font-black text-gray-900 dark:text-white">Втрата контакту</h4>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                  Повітряна порожнина навколо плати датчика. Щільно ущільніть ґрунт навколо сенсора.
                </p>
              </div>

              <div className="p-6 bg-white dark:bg-gray-900 rounded-[2rem] border border-gray-200 dark:border-gray-800 space-y-2">
                <span className="px-2.5 py-1 bg-red-50 dark:bg-red-900/30 text-red-600 text-[10px] font-black rounded-lg uppercase">
                  ERROR / OFFLINE
                </span>
                <h4 className="text-base font-black text-gray-900 dark:text-white">Затримка передачі даних</h4>
                <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                  <strong>ERROR</strong> з&apos;являється, якщо нові дані не надходять протягом <strong>30 хвилин</strong>; понад <strong>90 хвилин</strong> стан переходить у <strong>OFFLINE</strong>.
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
