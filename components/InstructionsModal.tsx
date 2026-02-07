
import React, { useEffect } from 'react';

interface InstructionsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const InstructionsModal: React.FC<InstructionsModalProps> = ({ isOpen, onClose }) => {
  // Блокування прокрутки фону при відкритому модальному вікні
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col relative animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
            📘 Довідка та Калібрування
          </h2>
          <button
            onClick={onClose}
            className="p-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-6 text-gray-800 dark:text-gray-200 space-y-8 leading-relaxed">
          
          {/* Section 1: Formula */}
          <section>
            <h3 className="text-lg font-bold mb-4 text-blue-600 dark:text-blue-400">1. 📐 Формула розрахунку (VWC)</h3>
            <p className="text-sm mb-4">Для перетворення сигналу датчика у відсотки використовується лінійна апроксимація з урахуванням типу ґрунту:</p>
            <div className="bg-gray-50 dark:bg-gray-900/50 p-6 rounded-2xl border border-gray-200 dark:border-gray-700 mb-4">
              <div className="flex flex-col md:flex-row items-center justify-center gap-4 text-center md:text-left">
                <div className="text-2xl md:text-3xl font-serif italic text-blue-600 dark:text-blue-400">
                  VWC = θ<sub className="text-xs">SAT</sub> × 
                </div>
                <div className="flex flex-col items-center">
                  <div className="border-b-2 border-gray-400 dark:border-gray-500 px-4 pb-1 text-lg md:text-xl font-serif">
                    Raw<sub className="text-xs">Air</sub> - Raw<sub className="text-xs">Value</sub>
                  </div>
                  <div className="pt-1 text-lg md:text-xl font-serif">
                    Raw<sub className="text-xs">Air</sub> - Raw<sub className="text-xs">Sat</sub>
                  </div>
                </div>
                <div className="text-2xl md:text-3xl font-serif italic text-blue-600 dark:text-blue-400">
                  × K
                </div>
              </div>
            </div>
            
            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div className="space-y-2">
                <p><strong>VWC</strong> — Об'ємний вміст вологи (%)</p>
                <p><strong>θ<sub className="text-xs italic">SAT</sub></strong> — Поріг насичення ґрунту (Saturation)</p>
                <p><strong>Raw<sub className="text-xs italic">Value</sub></strong> — Поточне значення з датчика</p>
              </div>
              <div className="space-y-2">
                <p><strong>Raw<sub className="text-xs italic">Air</sub></strong> — Значення "на повітрі" (0%)</p>
                <p><strong>Raw<sub className="text-xs italic">Sat</sub></strong> — Значення "у воді" (100%)</p>
                <p><strong>K</strong> — Коефіцієнт корекції (встановлено 1.0)</p>
              </div>
            </div>
          </section>

          {/* Section 2: Calibration */}
          <section>
            <h3 className="text-lg font-bold mb-4 text-blue-600 dark:text-blue-400">2. ⚙️ Калібрувальні параметри</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="text-xs text-gray-700 uppercase bg-gray-50 dark:bg-gray-700">
                  <tr>
                    <th className="px-4 py-3 border border-gray-200 dark:border-gray-600">Датчики</th>
                    <th className="px-4 py-3 border border-gray-200 dark:border-gray-600 text-center">Raw Air</th>
                    <th className="px-4 py-3 border border-gray-200 dark:border-gray-600 text-center">Raw Sat</th>
                    <th className="px-4 py-3 border border-gray-200 dark:border-gray-600">Тип</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
                    <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 font-bold">№1, №2</td>
                    <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 text-center font-mono">3600</td>
                    <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 text-center font-mono">275</td>
                    <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 text-xs">RS485 Industrial</td>
                  </tr>
                  <tr className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
                    <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 font-bold">№3, №4</td>
                    <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 text-center font-mono">2500</td>
                    <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 text-center font-mono">860</td>
                    <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 text-xs">Capacitive Analog</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 3: Configuration Guide */}
          <section className="bg-blue-50 dark:bg-blue-900/10 p-5 rounded-2xl border border-blue-100 dark:border-blue-900/30">
            <h3 className="text-lg font-bold mb-4 text-blue-600 dark:text-blue-400 flex items-center gap-2">
              🌿 3. Як змінити тип ґрунту
            </h3>
            <p className="text-sm mb-3">Ви можете обрати ґрунт окремо для кожного датчика:</p>
            <div className="space-y-3 text-xs">
              <div className="flex gap-3">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold flex-shrink-0">1</span>
                <p>Натисніть кнопку <strong>"Конфігурація"</strong> (іконка графіка) знизу.</p>
              </div>
              <div className="flex gap-3">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold flex-shrink-0">2</span>
                <p>Під назвою датчика натисніть на <strong>синій текст</strong> (назва поточного ґрунту).</p>
              </div>
              <div className="flex gap-3">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold flex-shrink-0">3</span>
                <p>Оберіть потрібний ґрунт зі списку, що з'явився нижче. Меню закриється автоматично, а графік оновиться.</p>
              </div>
            </div>
          </section>

          {/* Section 4: Soil Directory */}
          <section>
            <h3 className="text-lg font-bold mb-4 text-blue-600 dark:text-blue-400">4. 🌍 Відповідність ґрунтів</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="text-xs text-gray-700 uppercase bg-gray-50 dark:bg-gray-700">
                  <tr>
                    <th className="px-4 py-3 border border-gray-200 dark:border-gray-600">Назва</th>
                    <th className="px-4 py-3 border border-gray-200 dark:border-gray-600">Клас USDA</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['Чорнозем типовий', 'Silt loam / Silty clay loam'],
                    ['Чорнозем опідзолений', 'Loam / Sandy loam'],
                    ['Дерново-підзолисті', 'Sand / Loamy sand'],
                    ['Торф / Субстрати', 'Peat mix']
                  ].map(([ua, usda], idx) => (
                    <tr key={idx} className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
                      <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 font-bold italic">{ua}</td>
                      <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 text-blue-600 dark:text-blue-400">{usda}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

        </div>
        
        {/* Footer */}
        <div className="p-4 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 rounded-b-2xl flex justify-end">
             <button
                onClick={onClose}
                className="px-8 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-black rounded-xl transition-all shadow-lg active:scale-95"
              >
                ЗРОЗУМІЛО
              </button>
        </div>
      </div>
      
      {/* Backdrop click to close */}
      <div className="absolute inset-0 -z-10" onClick={onClose}></div>
    </div>
  );
};

export default InstructionsModal;
