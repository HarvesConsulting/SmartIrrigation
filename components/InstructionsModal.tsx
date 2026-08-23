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
            <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z"/><path d="M8 7h6"/><path d="M8 11h8"/>
            </svg>
          </div>
          <div>
              <h2 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white tracking-tight">Посібник користувача</h2>
              <p className="text-[10px] sm:text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-[0.2em] mt-0.5">Багаторівнева модель станів вологості v3.0</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-3 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      {/* Main Content Area - Scrollable */}
      <div className="flex-grow overflow-y-auto custom-scrollbar bg-white dark:bg-gray-950">
        <div className="max-w-5xl mx-auto px-6 py-8 sm:px-10 sm:py-12 space-y-16">
          
          {/* 1. Introduction: Multi-tier Model */}
          <section className="space-y-4">
              <div className="flex items-center gap-3 text-blue-600">
                  <span className="w-8 h-1 bg-blue-600 rounded-full"></span>
                  <span className="text-[10px] font-black uppercase tracking-[0.3em]">Концепція</span>
              </div>
              <h3 className="text-2xl sm:text-4xl font-black text-gray-900 dark:text-white leading-tight">Багаторівнева модель вологості</h3>
              <p className="text-base sm:text-lg text-gray-600 dark:text-gray-400 leading-relaxed max-w-3xl">
                Система не намагається перетворювати сире значення ADC безпосередньо у фізичний WVC (%), оскільки ємнісні датчики мають різні робочі характеристики.
                Замість цього застосовується багаторівнева модель:
              </p>
              
              <div className="p-6 bg-blue-50 dark:bg-blue-900/20 rounded-[2rem] border border-blue-100 dark:border-blue-800/40">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm font-black uppercase tracking-tight">
                  <span className="px-3 py-1.5 bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-blue-100 dark:border-blue-900 text-gray-800 dark:text-gray-200">ADC датчика</span>
                  <span className="text-blue-500">➔</span>
                  <span className="px-3 py-1.5 bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-blue-100 dark:border-blue-900 text-gray-800 dark:text-gray-200">Характеристика моделі</span>
                  <span className="text-blue-500">➔</span>
                  <span className="px-3 py-1.5 bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-blue-100 dark:border-blue-900 text-gray-800 dark:text-gray-200">Стан вологості</span>
                  <span className="text-blue-500">➔</span>
                  <span className="px-3 py-1.5 bg-blue-600 text-white rounded-xl shadow-md">Індекс (0–100)</span>
                  <span className="text-blue-500">➔</span>
                  <span className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl shadow-md">Керування поливом</span>
                </div>
              </div>
          </section>

          {/* 2. Unified 5 States */}
          <section className="space-y-6">
              <div className="flex items-center gap-3 text-blue-600">
                  <span className="w-8 h-1 bg-blue-600 rounded-full"></span>
                  <span className="text-[10px] font-black uppercase tracking-[0.3em]">Єдина шкала станів</span>
              </div>
              <h3 className="text-2xl font-black text-gray-900 dark:text-white">Шкала Moisture Index (0–100)</h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[
                    { name: 'AIR (Повітря)', range: 'Спеціальний стан', desc: 'Датчик знаходиться у повітрі або втратив контакт із ґрунтом (повітряна кишеня).', color: 'bg-red-400', bg: 'bg-red-50 dark:bg-red-900/10', text: 'text-red-700 dark:text-red-400' },
                    { name: 'DRY (Сухо)', range: '0 – 25', desc: 'Критично сухий ґрунт. Рослина припиняє ріст. Потрібен терміновий полив.', color: 'bg-red-600', bg: 'bg-red-50 dark:bg-red-900/10', text: 'text-red-800 dark:text-red-500' },
                    { name: "WILTING (В'янення)", range: '25 – 50', desc: "Зона в'янення / водного стресу рослин. Необхідно вмикати полив.", color: 'bg-amber-500', bg: 'bg-amber-50 dark:bg-amber-900/10', text: 'text-amber-800 dark:text-amber-400' },
                    { name: 'OPTIMAL (Оптимум)', range: '50 – 80', desc: 'Оптимальний діапазон вологості для активної вегетації кореневої системи.', color: 'bg-green-600', bg: 'bg-green-50 dark:bg-green-900/10', text: 'text-green-800 dark:text-green-400' },
                    { name: 'OVERWET (Перезвол.)', range: '80 – 100', desc: 'Перезволоження ґрунту, пори заповнені водою, нестача кисню. Полив призупинено.', color: 'bg-blue-600', bg: 'bg-blue-50 dark:bg-blue-900/10', text: 'text-blue-800 dark:text-blue-400' },
                    { name: 'OUT OF RANGE', range: 'Помилка', desc: 'Значення ADC виходить за допустимі межі (несправність/коротке замикання).', color: 'bg-purple-600', bg: 'bg-purple-50 dark:bg-purple-900/10', text: 'text-purple-800 dark:text-purple-400' },
                  ].map(card => (
                    <div key={card.name} className={`${card.bg} p-6 rounded-[2rem] border border-gray-100 dark:border-gray-800/50 hover:shadow-lg transition-all flex flex-col justify-between`}>
                        <div className="flex items-center justify-between mb-3">
                            <h4 className={`text-base font-black uppercase ${card.text}`}>{card.name}</h4>
                            <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-white/80 dark:bg-gray-800 shadow-sm text-gray-700 dark:text-gray-300">
                                {card.range}
                            </span>
                        </div>
                        <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 leading-snug font-medium">{card.desc}</p>
                    </div>
                  ))}
              </div>
          </section>

          {/* 3. Sensor Characteristics (V1.2 vs SEN0308) */}
          <section className="bg-gradient-to-br from-blue-700 to-indigo-900 p-8 sm:p-12 rounded-[2.5rem] text-white shadow-xl relative overflow-hidden">
            <div className="relative z-10 space-y-8">
                <header>
                    <h5 className="text-[10px] font-black uppercase tracking-[0.4em] text-blue-200 mb-1">Калібрувальні таблиці сенсорів</h5>
                    <h3 className="text-2xl sm:text-3xl font-black">Характеристики конкретних моделей</h3>
                    <p className="text-sm text-blue-100 font-medium">Для ємнісних сенсорів значення ADC зменшується зі збільшенням вологості (високий ADC = сухо, низький = мокро).</p>
                </header>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Model 1: V1.2 */}
                    <div className="bg-white/10 backdrop-blur-md p-6 sm:p-8 rounded-[2rem] border border-white/15 shadow-inner space-y-4">
                        <div className="flex items-center justify-between border-b border-white/20 pb-3">
                            <span className="text-lg font-black">Capacitive V 1.2</span>
                            <span className="text-xs px-2.5 py-1 bg-white/20 rounded-lg font-black uppercase">Датчик №3</span>
                        </div>
                        <div className="space-y-2.5 text-xs font-semibold">
                            <div className="flex justify-between items-center py-1 border-b border-white/10">
                                <span className="opacity-80">ADC &gt; 2900</span>
                                <span className="font-black text-purple-300">OUT_OF_RANGE</span>
                            </div>
                            <div className="flex justify-between items-center py-1 border-b border-white/10">
                                <span className="opacity-80">2900 – 2500</span>
                                <span className="font-black text-red-300">AIR (Повітря)</span>
                            </div>
                            <div className="flex justify-between items-center py-1 border-b border-white/10">
                                <span className="opacity-80">2500 – 1300</span>
                                <span className="font-black text-red-400">DRY (Індекс 0–25)</span>
                            </div>
                            <div className="flex justify-between items-center py-1 border-b border-white/10">
                                <span className="opacity-80">1300 – 1200</span>
                                <span className="font-black text-amber-300">WILTING (Індекс 25–50)</span>
                            </div>
                            <div className="flex justify-between items-center py-1 border-b border-white/10">
                                <span className="opacity-80">1200 – 950</span>
                                <span className="font-black text-emerald-300">OPTIMAL (Індекс 50–80)</span>
                            </div>
                            <div className="flex justify-between items-center py-1 border-b border-white/10">
                                <span className="opacity-80">950 – 900</span>
                                <span className="font-black text-blue-300">OVERWET (Індекс 80–100)</span>
                            </div>
                            <div className="flex justify-between items-center py-1">
                                <span className="opacity-80">ADC &lt; 800</span>
                                <span className="font-black text-purple-300">OUT_OF_RANGE (КЗ / Помилка)</span>
                            </div>
                        </div>
                    </div>

                    {/* Model 2: SEN0308 */}
                    <div className="bg-white/10 backdrop-blur-md p-6 sm:p-8 rounded-[2rem] border border-white/15 shadow-inner space-y-4">
                        <div className="flex items-center justify-between border-b border-white/20 pb-3">
                            <span className="text-lg font-black">DFRobot SEN0308</span>
                            <span className="text-xs px-2.5 py-1 bg-white/20 rounded-lg font-black uppercase">Датчики №1, №5</span>
                        </div>
                        <div className="space-y-2.5 text-xs font-semibold">
                            <div className="flex justify-between items-center py-1 border-b border-white/10">
                                <span className="opacity-80">ADC &gt; 3000</span>
                                <span className="font-black text-red-300">AIR (Повітря)</span>
                            </div>
                            <div className="flex justify-between items-center py-1 border-b border-white/10">
                                <span className="opacity-80">3000 – 1000</span>
                                <span className="font-black text-red-400">DRY (Індекс 0–25)</span>
                            </div>
                            <div className="flex justify-between items-center py-1 border-b border-white/10">
                                <span className="opacity-80">1000 – 900</span>
                                <span className="font-black text-amber-300">WILTING (Індекс 25–50)</span>
                            </div>
                            <div className="flex justify-between items-center py-1 border-b border-white/10">
                                <span className="opacity-80">900 – 600</span>
                                <span className="font-black text-emerald-300">OPTIMAL (Індекс 50–80)</span>
                            </div>
                            <div className="flex justify-between items-center py-1 border-b border-white/10">
                                <span className="opacity-80">600 – 500</span>
                                <span className="font-black text-blue-300">OVERWET (Індекс 80–100)</span>
                            </div>
                            <div className="flex justify-between items-center py-1">
                                <span className="opacity-80">ADC &lt; 500</span>
                                <span className="font-black text-purple-300">OUT_OF_RANGE (Помилка)</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
          </section>

          {/* 4. Troubleshooting */}
          <section className="space-y-6">
              <div className="flex items-center gap-3 text-red-600">
                  <span className="w-8 h-1 bg-red-600 rounded-full"></span>
                  <span className="text-[10px] font-black uppercase tracking-[0.3em]">Діагностика</span>
              </div>
              <h3 className="text-2xl font-black text-gray-900 dark:text-white">Діагностика стану сенсорів</h3>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  <div className="p-6 bg-white dark:bg-gray-900 rounded-[2rem] border border-gray-200 dark:border-gray-800 space-y-2">
                      <span className="px-2.5 py-1 bg-red-50 dark:bg-red-900/30 text-red-600 text-[10px] font-black rounded-lg uppercase">AIR (Повітря)</span>
                      <h4 className="text-base font-black text-gray-900 dark:text-white">Втрата контакту</h4>
                      <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">Утворення повітряної порожнини навколо плати датчика. Щільно ущільніть ґрунт навколо сенсора.</p>
                  </div>

                  <div className="p-6 bg-white dark:bg-gray-900 rounded-[2rem] border border-gray-200 dark:border-gray-800 space-y-2">
                      <span className="px-2.5 py-1 bg-purple-50 dark:bg-purple-900/30 text-purple-600 text-[10px] font-black rounded-lg uppercase">OUT_OF_RANGE</span>
                      <h4 className="text-base font-black text-gray-900 dark:text-white">Поза діапазоном</h4>
                      <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">ADC виходить за допустимі робочі межі датчика. Перевірте цілісність кабелю та живлення.</p>
                  </div>

                  <div className="p-6 bg-white dark:bg-gray-900 rounded-[2rem] border border-gray-200 dark:border-gray-800 space-y-2">
                      <span className="px-2.5 py-1 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 text-[10px] font-black rounded-lg uppercase">OFFLINE</span>
                      <h4 className="text-base font-black text-gray-900 dark:text-white">Немає оновлень</h4>
                      <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">Контролер не передавав нові дані більше 2 годин. Перевірте інтернет та живлення ESP32.</p>
                  </div>
              </div>
          </section>

          {/* 5. Temperature alerts */}
          <section className="space-y-6">
              <div className="flex items-center gap-3 text-orange-600">
                  <span className="w-8 h-1 bg-orange-600 rounded-full"></span>
                  <span className="text-[10px] font-black uppercase tracking-[0.3em]">Сповіщення</span>
              </div>
              <div className="p-6 sm:p-8 bg-orange-50 dark:bg-orange-900/20 rounded-[2.5rem] border border-orange-100 dark:border-orange-900/40 space-y-4">
                  <h3 className="text-xl font-black text-gray-900 dark:text-white">Контроль температури кореневої зони</h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed font-medium">
                    Система цілодобово моніторить температуру кожного датчика та інформує про небезпечні відхилення:
                  </p>
                  <ul className="list-disc list-inside text-xs sm:text-sm text-gray-700 dark:text-gray-300 space-y-1.5 font-medium ml-2">
                      <li><strong>Заморозки:</strong> температура нижче <strong>3°C</strong> (для теплиць №1 та №4 поріг <strong>17°C</strong>).</li>
                      <li><strong>Перегрів:</strong> температура кореневої зони понад <strong>30°C</strong>.</li>
                  </ul>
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
