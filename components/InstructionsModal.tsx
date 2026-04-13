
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
              <p className="text-[10px] sm:text-xs font-bold text-blue-600 dark:text-blue-400 uppercase tracking-[0.2em] mt-0.5">Система Розумного Полив v2.6</p>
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
          
          {/* 1. Introduction */}
          <section className="space-y-4">
              <div className="flex items-center gap-3 text-blue-600">
                  <span className="w-8 h-1 bg-blue-600 rounded-full"></span>
                  <span className="text-[10px] font-black uppercase tracking-[0.3em]">Розділ 1</span>
              </div>
              <h3 className="text-2xl sm:text-4xl font-black text-gray-900 dark:text-white leading-tight">Аналіз графіку вологості</h3>
              <p className="text-base sm:text-lg text-gray-600 dark:text-gray-400 leading-relaxed max-w-3xl">
                Дані на графіку відображають об'ємний вміст вологи <strong>VWC (%)</strong>. 
                Використовуйте кольорові зони як індикатор стану кореневої системи рослин.
              </p>
          </section>

          {/* 2. Status Cards Grid */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[
                { name: 'Сухо', desc: 'Критична нестача вологи. Рослина припиняє ріст.', color: 'bg-red-500', bg: 'bg-red-50 dark:bg-red-900/10', text: 'text-red-800 dark:text-red-400' },
                { name: 'Стрес', desc: 'Точка в’янення. Необхідно терміново почати полив.', color: 'bg-amber-500', bg: 'bg-amber-50 dark:bg-amber-900/10', text: 'text-amber-800 dark:text-amber-400' },
                { name: 'Оптимум', desc: 'Ідеальні умови для розвитку та вегетації.', color: 'bg-green-500', bg: 'bg-green-50 dark:bg-green-900/10', text: 'text-green-800 dark:text-green-400' },
                { name: 'Волого', desc: 'Повна вологоємність ґрунту. Полив не потрібен.', color: 'bg-blue-500', bg: 'bg-blue-50 dark:bg-blue-900/10', text: 'text-blue-800 dark:text-blue-400' },
                { name: 'Перезволоження', desc: 'Надлишок води витісняє кисень. Полив може завдати шкоди рослинам.', color: 'bg-indigo-700', bg: 'bg-indigo-50 dark:bg-indigo-900/10', text: 'text-indigo-800 dark:text-indigo-400' },
              ].map(card => (
                <div key={card.name} className={`${card.bg} p-6 sm:p-8 rounded-[2rem] border border-gray-100 dark:border-gray-800/50 hover:shadow-lg transition-all flex gap-5 items-start`}>
                    <div className={`w-10 h-10 rounded-xl ${card.color} shadow-md shrink-0 mt-1`}></div>
                    <div>
                        <h4 className={`text-lg font-black uppercase mb-1 ${card.text}`}>{card.name}</h4>
                        <p className="text-sm sm:text-base text-gray-600 dark:text-gray-400 leading-snug font-medium">{card.desc}</p>
                    </div>
                </div>
              ))}
          </section>

          {/* 3. Mathematical Formula & Calibration Block */}
          <section className="bg-blue-600 dark:bg-blue-700 p-8 sm:p-12 rounded-[2.5rem] text-white shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full blur-[80px] -mr-32 -mt-32"></div>
            <div className="relative z-10 space-y-10">
                <header>
                    <h5 className="text-[10px] font-black uppercase tracking-[0.4em] text-blue-100 mb-2">Технічні деталі та калібрування</h5>
                    <h3 className="text-2xl sm:text-3xl font-black">Розрахунок VWC %</h3>
                </header>

                <div className="flex flex-col items-center">
                    <div className="bg-white/10 backdrop-blur-md p-6 sm:p-10 rounded-[2rem] border border-white/10 inline-block shadow-lg">
                        <div className="text-xl sm:text-3xl font-black flex items-center gap-4">
                            <span className="opacity-70 text-blue-100">θ<sub>SAT</sub> ×</span>
                            <div className="flex flex-col items-center">
                                <span className="border-b-2 border-white/30 pb-2 px-4 leading-none text-center">Raw<sub>Air</sub> - Raw<sub>Value</sub></span>
                                <span className="pt-2 px-4 leading-none opacity-80 text-center">Raw<sub>Air</sub> - Raw<sub>Sat</sub></span>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-6">
                    <div className="bg-black/10 p-8 rounded-[2rem] border border-white/5 shadow-inner">
                        <p className="text-xs font-black mb-5 flex items-center gap-2 uppercase tracking-widest text-blue-100">
                            <span className="w-2.5 h-2.5 bg-blue-300 rounded-full shadow-[0_0_8px_rgba(147,197,253,0.8)]"></span>
                            Константи датчиків
                        </p>
                        <div className="space-y-4">
                            <div className="flex justify-between items-center border-b border-white/10 pb-3">
                                <span className="text-sm font-black">Датчик №1</span>
                                <span className="text-xs font-medium text-blue-200">Air: 3000 | Sat: 275</span>
                            </div>
                            <div className="flex justify-between items-center border-b border-white/10 pb-3">
                                <span className="text-sm font-black">Датчик №2</span>
                                <span className="text-xs font-medium text-blue-200">Air: 3000 | Sat: 275</span>
                            </div>
                            <div className="flex justify-between items-center border-b border-white/10 pb-3">
                                <span className="text-sm font-black">Датчик №3</span>
                                <span className="text-xs font-medium text-blue-200">Air: 2500 | Sat: 900</span>
                            </div>
                            <div className="flex justify-between items-center border-b border-white/10 pb-3">
                                <span className="text-sm font-black">Датчик №4</span>
                                <span className="text-xs font-medium text-blue-200">Air: 2300 | Sat: 860</span>
                            </div>
                            <div className="flex justify-between items-center border-b border-white/10 pb-3">
                                <span className="text-sm font-black">Датчик №5</span>
                                <span className="text-xs font-medium text-blue-200">Air: 3000 | Sat: 275</span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span className="text-sm font-black italic">Інші моделі</span>
                                <span className="text-xs font-medium text-blue-200">Air: 3000 | Sat: 300</span>
                            </div>
                        </div>
                    </div>
                    <div className="flex flex-col justify-center gap-4">
                        <div className="p-5 bg-white/5 rounded-2xl border border-white/10">
                            <p className="text-[10px] font-black uppercase text-blue-200 mb-2 tracking-widest">Цифрова фільтрація</p>
                            <p className="text-sm font-bold text-blue-50 leading-relaxed italic">
                                "Застосовується адаптивний алгоритм Moving Average. Якщо зміна вологості {'>'} 1%, фільтрація вимикається для точної детекції поливу."
                            </p>
                        </div>
                        <p className="text-xs text-blue-200 font-medium">
                            * θ<sub>SAT</sub> — поріг насичення, що залежить від обраного вами типу ґрунту (див. таблицю нижче).
                        </p>
                    </div>
                </div>
            </div>
          </section>

          {/* 4. Soil Types Reference Table */}
          <section className="space-y-6">
              <div className="flex items-center gap-3 text-blue-600">
                  <span className="w-8 h-1 bg-blue-600 rounded-full"></span>
                  <span className="text-[10px] font-black uppercase tracking-[0.3em]">Довідник ґрунтів</span>
              </div>
              <h3 className="text-2xl font-black text-gray-900 dark:text-white">Характеристики типів ґрунту</h3>
              <div className="overflow-x-auto rounded-[2rem] border border-gray-100 dark:border-gray-800 shadow-sm">
                  <table className="w-full text-left border-collapse">
                      <thead className="bg-gray-50 dark:bg-gray-900">
                          <tr>
                              <th className="px-5 py-4 text-[10px] font-black uppercase text-gray-400 tracking-wider">Тип ґрунту</th>
                              <th className="px-5 py-4 text-[10px] font-black uppercase text-blue-600 tracking-wider text-center">SAT (%)</th>
                              <th className="px-5 py-4 text-[10px] font-black uppercase text-green-600 tracking-wider text-center">FC (%)</th>
                              <th className="px-5 py-4 text-[10px] font-black uppercase text-red-600 tracking-wider text-center">PWP (%)</th>
                          </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                          {[
                              { name: 'Торфосуміш (Peat mix)', sat: 85, fc: 65, pwp: 35 },
                              { name: 'Пісок (Sand)', sat: 36, fc: 13, pwp: 6 },
                              { name: 'Супісок (Loamy sand)', sat: 38, fc: 16, pwp: 8 },
                              { name: 'Піщаний суглинок (Sandy loam)', sat: 41, fc: 22, pwp: 10 },
                              { name: 'Суглинок (Loam)', sat: 46, fc: 31, pwp: 15 },
                              { name: 'Пилуватий суглинок (Silt loam)', sat: 46, fc: 33, pwp: 13 },
                              { name: 'Пил (Silt)', sat: 43, fc: 33, pwp: 9 },
                              { name: 'Піщ.-глинистий суглинок', sat: 47, fc: 32, pwp: 20 },
                              { name: 'Глинистий суглинок', sat: 50, fc: 39, pwp: 23 },
                              { name: 'Пил.-глинистий суглинок', sat: 52, fc: 44, pwp: 23 },
                              { name: 'Піщана глина (Sandy clay)', sat: 50, fc: 39, pwp: 27 },
                              { name: 'Пилувата глина (Silty clay)', sat: 54, fc: 50, pwp: 32 },
                              { name: 'Глина (Clay)', sat: 55, fc: 54, pwp: 39 },
                          ].map((soil, i) => (
                              <tr key={soil.name} className={i % 2 === 0 ? 'bg-white dark:bg-gray-950' : 'bg-gray-50/30 dark:bg-gray-900/20'}>
                                  <td className="px-5 py-3 text-sm font-bold text-gray-700 dark:text-gray-300">{soil.name}</td>
                                  <td className="px-5 py-3 text-sm font-black text-blue-600 text-center">{soil.sat}%</td>
                                  <td className="px-5 py-3 text-sm font-black text-green-600 text-center">{soil.fc}%</td>
                                  <td className="px-5 py-3 text-sm font-black text-red-600 text-center">{soil.pwp}%</td>
                              </tr>
                          ))}
                      </tbody>
                  </table>
              </div>
          </section>

          {/* New: Troubleshooting Section */}
          <section className="space-y-8">
              <div className="flex items-center gap-3 text-red-600">
                  <span className="w-8 h-1 bg-red-600 rounded-full"></span>
                  <span className="text-[10px] font-black uppercase tracking-[0.3em]">Розв'язання проблем</span>
              </div>
              <h3 className="text-2xl sm:text-3xl font-black text-gray-900 dark:text-white">Виправлення несправностей</h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Problem: Offline */}
                  <div className="p-6 bg-white dark:bg-gray-900 rounded-[2rem] border-2 border-gray-100 dark:border-gray-800 space-y-3">
                      <div className="flex items-center gap-3 mb-2">
                          <span className="px-3 py-1 bg-gray-200 dark:bg-gray-800 text-gray-600 dark:text-gray-400 text-[10px] font-black rounded-lg uppercase">Status: OFFLINE</span>
                      </div>
                      <h4 className="text-lg font-black text-gray-900 dark:text-white leading-tight">Відсутність нових даних</h4>
                      <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed font-medium">
                        Виникає, якщо контролер не надсилав дані більше 2 годин. Перевірте живлення станції та наявність сигналу Wi-Fi на місці встановлення.
                      </p>
                  </div>

                  {/* Problem: Error/Stale */}
                  <div className="p-6 bg-white dark:bg-gray-900 rounded-[2rem] border-2 border-red-50 dark:border-red-900/10 space-y-3">
                      <div className="flex items-center gap-3 mb-2">
                          <span className="px-3 py-1 bg-red-100 dark:bg-red-900/30 text-red-600 text-[10px] font-black rounded-lg uppercase">Status: ERROR / STALE</span>
                      </div>
                      <h4 className="text-lg font-black text-gray-900 dark:text-white leading-tight">Зависання показників</h4>
                      <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed font-medium">
                        Якщо останні 80 значень ідентичні до біта — сенсор може бути пошкоджений або кабель від’єднався від плати. Потрібен фізичний огляд.
                      </p>
                  </div>

                  {/* Problem: Air */}
                  <div className="p-6 bg-white dark:bg-gray-900 rounded-[2rem] border-2 border-amber-50 dark:border-amber-900/10 space-y-3">
                      <div className="flex items-center gap-3 mb-2">
                          <span className="px-3 py-1 bg-amber-100 dark:bg-amber-900/30 text-amber-600 text-[10px] font-black rounded-lg uppercase">Status: AIR / ПОВІТРЯ</span>
                      </div>
                      <h4 className="text-lg font-black text-gray-900 dark:text-white leading-tight">Втрата контакту</h4>
                      <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed font-medium">
                        Виникає, коли сирі показники датчика перевищують критичний поріг (№1, №2, №5 {'>'}= 3500; №3, №4 {'>'}= 2500). Це ознака утворення повітряної камери навколо сенсора. Щільно перевстановіть датчик у ґрунт.
                      </p>
                  </div>

                  {/* Problem: Calibration */}
                  <div className="p-6 bg-blue-50 dark:bg-blue-900/10 rounded-[2rem] border-2 border-blue-100 dark:border-blue-900/20 space-y-3">
                      <div className="flex items-center gap-3 mb-2">
                          <span className="px-3 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-600 text-[10px] font-black rounded-lg uppercase">Порада: КАЛІБРУВАННЯ</span>
                      </div>
                      <h4 className="text-lg font-black text-gray-900 dark:text-white leading-tight">Невідповідність графіку</h4>
                      <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed font-medium">
                        Якщо візуально ґрунт вологий, а графік у "Червоній зоні" — ви обрали занадто важкий тип ґрунту (напр. Глина замість Піску). Змініть тип у налаштуваннях.
                      </p>
                  </div>
              </div>

              <div className="bg-gray-50 dark:bg-gray-900/50 p-6 rounded-[2rem] border border-gray-100 dark:border-gray-800">
                  <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-white dark:bg-gray-800 rounded-2xl flex items-center justify-center text-xl shadow-sm">🔄</div>
                      <div className="flex-grow">
                          <h5 className="text-sm font-black text-gray-900 dark:text-white uppercase mb-1">Автоматичне оновлення</h5>
                          <p className="text-xs text-gray-500 dark:text-gray-400 font-medium leading-relaxed">
                            Додаток самостійно перевіряє Google Таблицю <strong>кожні 5 хвилин</strong>. Ви можете примусово оновити дані кнопкою зі стрілкою в панелі керування.
                          </p>
                      </div>
                  </div>
              </div>
          </section>

          {/* 5. Trends Explanation */}
          <section className="space-y-6">
              <div className="flex items-center gap-3 text-blue-600">
                  <span className="w-8 h-1 bg-blue-600 rounded-full"></span>
                  <span className="text-[10px] font-black uppercase tracking-[0.3em]">Робота з індикаторами</span>
              </div>
              <h3 className="text-2xl font-black text-gray-900 dark:text-white">Інтелектуальні іконки стану</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  <div className="p-6 bg-gray-50 dark:bg-gray-900 rounded-[2rem] border border-gray-100 dark:border-gray-800 flex flex-col items-center text-center">
                      <div className="w-10 h-10 flex items-center justify-center text-blue-600 mb-3">
                          <svg viewBox="0 0 24 24" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="m18 15-6-6-6 6"/></svg>
                      </div>
                      <h4 className="text-sm font-black uppercase mb-1">Плавний ріст</h4>
                      <p className="text-xs text-gray-500 font-medium">Вологість зростає на <strong>0.1% – 0.5%</strong>. Стрілка фарбується в колір поточної зони.</p>
                  </div>
                  <div className="p-6 bg-gray-50 dark:bg-gray-900 rounded-[2rem] border border-gray-100 dark:border-gray-800 flex flex-col items-center text-center">
                      <div className="w-10 h-10 flex items-center justify-center text-blue-600 mb-3 rotate-0">
                          <div className="flex flex-col gap-[-4px]">
                            <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="m18 15-6-6-6 6"/></svg>
                            <svg viewBox="0 0 24 24" className="w-6 h-6 -mt-4" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="m18 15-6-6-6 6"/></svg>
                          </div>
                      </div>
                      <h4 className="text-sm font-black uppercase mb-1">Інтенсивний полив</h4>
                      <p className="text-xs text-gray-500 font-medium">Вологість зростає на <strong>більше ніж 0.5%</strong>. Вказує на активне зволоження.</p>
                  </div>
                  <div className="p-6 bg-gray-50 dark:bg-gray-900 rounded-[2rem] border border-gray-100 dark:border-gray-800 flex flex-col items-center text-center">
                      <div className="w-1.5 h-10 bg-green-500 rounded-full mb-3 opacity-60"></div>
                      <h4 className="text-sm font-black uppercase mb-1">Стабільність</h4>
                      <p className="text-xs text-gray-500 font-medium">Показник майже не змінився (менше <strong>0.1%</strong>) з моменту минулого заміру.</p>
                  </div>
                  <div className="p-6 bg-red-50 dark:bg-red-900/10 rounded-[2rem] border border-red-100 dark:border-red-900/30 flex flex-col items-center text-center">
                      <div className="text-2xl mb-3 animate-pulse">💨</div>
                      <h4 className="text-sm font-black uppercase mb-1 text-red-600">Повітря</h4>
                      <p className="text-xs text-gray-500 font-medium">Датчик зафіксував критично високі сирі показники. Перевірте контакт із ґрунтом.</p>
                  </div>
                  <div className="p-6 bg-gray-100 dark:bg-gray-800 rounded-[2rem] border border-gray-200 dark:border-gray-700 flex flex-col items-center text-center">
                      <div className="w-10 h-10 flex items-center justify-center text-gray-400 dark:text-gray-500 mb-3">
                          <svg viewBox="0 0 24 24" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                      </div>
                      <h4 className="text-sm font-black uppercase mb-1 text-gray-600 dark:text-gray-400">Offline</h4>
                      <p className="text-xs text-gray-500 font-medium">Дані не надходили більше 2 годин. Можливі проблеми з мережею або живленням.</p>
                  </div>
                  <div className="p-6 bg-red-100 dark:bg-red-900/20 rounded-[2rem] border border-red-200 dark:border-red-800 flex flex-col items-center text-center">
                      <div className="w-10 h-10 flex items-center justify-center text-red-600 mb-3">
                          <svg viewBox="0 0 24 24" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                      </div>
                      <h4 className="text-sm font-black uppercase mb-1 text-red-600">Error</h4>
                      <p className="text-xs text-gray-500 font-medium">Показники датчика не змінюються (зависли). Ймовірна апаратна несправність.</p>
                  </div>
              </div>

              <div className="bg-gray-50 dark:bg-gray-900/50 p-6 rounded-[2rem] border border-gray-100 dark:border-gray-800">
                  <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-white dark:bg-gray-800 rounded-2xl flex items-center justify-center text-xl shadow-sm animate-pulse">💓</div>
                      <div className="flex-grow">
                          <h5 className="text-sm font-black text-gray-900 dark:text-white uppercase mb-1">Пульсація віджетів</h5>
                          <p className="text-xs text-gray-500 dark:text-gray-400 font-medium leading-relaxed">
                            Віджети датчиків починають <strong>пульсувати</strong> та підсвічувати рамку при наближенні до критичних значень: 
                            <span className="text-amber-600 font-bold"> Жовта пульсація</span> — пора планувати полив, 
                            <span className="text-red-600 font-bold"> Червона пульсація</span> — критичне пересихання.
                          </p>
                      </div>
                  </div>
              </div>
          </section>

          {/* 6. Terminology Explanations */}
          <section className="space-y-6">
              <div className="flex items-center gap-3 text-gray-400">
                  <span className="w-8 h-1 bg-gray-300 dark:bg-gray-700 rounded-full"></span>
                  <span className="text-[10px] font-black uppercase tracking-[0.3em]">Значення показників</span>
              </div>
              <div className="grid grid-cols-1 gap-6">
                  {/* SAT */}
                  <div className="p-6 rounded-[2rem] bg-blue-50/50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-900/30 space-y-3">
                      <h4 className="text-lg font-black text-blue-700 dark:text-blue-400 flex items-center gap-2">
                          <span className="w-2 h-6 bg-blue-600 rounded-full"></span>
                          SAT (%) — Насичення ґрунту вологою (Saturation)
                      </h4>
                      <p className="text-sm font-medium text-gray-700 dark:text-gray-300 leading-relaxed">
                          <strong className="text-blue-600">Що це:</strong> Максимальна кількість води, яку може вмістити ґрунт, коли всі пори повністю заповнені водою. 
                          Це як губка, повністю занурена у воду. <strong>SAT = 100% заповнення пор водою.</strong>
                      </p>
                  </div>

                  {/* FC */}
                  <div className="p-6 rounded-[2rem] bg-green-50/50 dark:bg-green-900/10 border border-green-100 dark:border-green-900/30 space-y-3">
                      <h4 className="text-lg font-black text-green-700 dark:text-green-400 flex items-center gap-2">
                          <span className="w-2 h-6 bg-green-600 rounded-full"></span>
                          FC (%) — Польова вологомісткість (Field Capacity)
                      </h4>
                      <p className="text-sm font-medium text-gray-700 dark:text-gray-300 leading-relaxed">
                          <strong className="text-green-600">Що це:</strong> Кількість води, яка залишається у ґрунті після стікання надлишкової води вниз (після SAT). 
                          Це оптимальний стан для росту рослин: великі пори заповнені повітрям, а менші — утримують воду.
                      </p>
                  </div>

                  {/* PWP */}
                  <div className="p-6 rounded-[2rem] bg-red-50/50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/30 space-y-3">
                      <h4 className="text-lg font-black text-red-700 dark:text-red-400 flex items-center gap-2">
                          <span className="w-2 h-6 bg-red-600 rounded-full"></span>
                          PWP (%) — В’януча вологість (Permanent Wilting Point)
                      </h4>
                      <p className="text-sm font-medium text-gray-700 dark:text-gray-300 leading-relaxed">
                          <strong className="text-red-600">Що це:</strong> Вміст вологи, при якому рослини вже не можуть засвоювати воду й починають в’янути. 
                          Вода в ґрунті ще є, але вона надто міцно утримується частинками ґрунту. <strong>PWP = "мертва" вода для рослини.</strong>
                      </p>
                  </div>
              </div>
          </section>

          {/* 7. Frost Alerts Section */}
          <section className="space-y-6">
              <div className="flex items-center gap-3 text-orange-600">
                  <span className="w-8 h-1 bg-orange-600 rounded-full"></span>
                  <span className="text-[10px] font-black uppercase tracking-[0.3em]">Розділ 7</span>
              </div>
              <div className="flex flex-col lg:flex-row gap-10 items-start">
                  <div className="flex-1 space-y-6">
                      <h3 className="text-2xl sm:text-4xl font-black text-gray-900 dark:text-white leading-tight">Температурні сповіщення</h3>
                      <p className="text-base sm:text-lg text-gray-600 dark:text-gray-400 leading-relaxed">
                        Система автоматично відстежує температуру ґрунту та надсилає пуш-сповіщення у наступних випадках:
                      </p>
                      <ul className="list-disc list-inside text-sm text-gray-600 dark:text-gray-400 space-y-2 ml-4">
                        <li><strong>Заморозки:</strong> при зниженні температури нижче <strong>3°C</strong> (для датчиків №1 та №4 поріг встановлено на <strong>17°C</strong>).</li>
                        <li><strong>Перегрів:</strong> при підвищенні температури понад <strong>30°C</strong>.</li>
                      </ul>
                      <div className="space-y-4">
                          <div className="flex items-center gap-4 p-4 bg-orange-50 dark:bg-orange-900/10 rounded-2xl border border-orange-100 dark:border-orange-900/30">
                              <div className="w-10 h-10 bg-orange-600 rounded-xl flex items-center justify-center text-white shadow-lg">
                                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
                              </div>
                              <div>
                                  <p className="font-black text-gray-900 dark:text-white text-sm">Як увімкнути на смартфоні:</p>
                                  <p className="text-xs text-gray-500 dark:text-gray-400">Натисніть іконку дзвоника на панелі керування та дозвольте сповіщення.</p>
                              </div>
                          </div>
                          <div className="flex items-center gap-4 p-4 bg-blue-50 dark:bg-blue-900/10 rounded-2xl border border-blue-100 dark:border-blue-900/30">
                              <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-lg">
                                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/></svg>
                              </div>
                              <div>
                                  <p className="font-black text-gray-900 dark:text-white text-sm">Для роботи у фоні:</p>
                                  <p className="text-xs text-gray-500 dark:text-gray-400">Додайте додаток на "Головний екран" (Add to Home Screen) через меню браузера.</p>
                              </div>
                          </div>
                      </div>
                  </div>
              </div>
          </section>

          {/* 8. Tips & Gestures */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-8 pb-16">
              <div className="bg-gray-50 dark:bg-gray-900 p-8 rounded-[2.5rem] border border-gray-100 dark:border-gray-800 space-y-8">
                  <h4 className="text-[10px] font-black uppercase tracking-[0.4em] text-gray-400">Керування</h4>
                  <div className="space-y-8">
                      <div className="flex gap-5">
                          <div className="w-12 h-12 bg-white dark:bg-gray-800 rounded-xl shadow-sm flex items-center justify-center text-2xl shrink-0">🔍</div>
                          <div>
                              <h5 className="text-lg font-black mb-1 text-gray-900 dark:text-white">Збільшення масштабу</h5>
                              <p className="text-sm text-gray-500 dark:text-gray-400">Виділіть область на графіку для детального аналізу часу.</p>
                          </div>
                      </div>
                      <div className="flex gap-5">
                          <div className="w-12 h-12 bg-white dark:bg-gray-800 rounded-xl shadow-sm flex items-center justify-center text-2xl shrink-0">🎯</div>
                          <div>
                              <h5 className="text-lg font-black mb-1 text-gray-900 dark:text-white">Ізоляція сенсора</h5>
                              <p className="text-sm text-gray-500 dark:text-gray-400">Натисніть на картку датчика вгорі, щоб виділити його лінію.</p>
                          </div>
                      </div>
                  </div>
              </div>

              <div className="bg-orange-600 p-8 sm:p-10 rounded-[2.5rem] text-white shadow-lg space-y-6">
                  <h4 className="text-[10px] font-black uppercase tracking-[0.4em] text-orange-200">Погода (ET0)</h4>
                  <div className="flex flex-col gap-4">
                      <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center text-3xl">☀️</div>
                      <p className="text-xl font-black leading-tight">ET0 відображає інтенсивність випаровування.</p>
                      <p className="text-sm text-orange-100 leading-relaxed font-medium">
                          Високі значення (<strong>{'>'} 5.5 мм</strong>) вказують на швидке пересихання верхнього шару ґрунту через спеку або вітер.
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
