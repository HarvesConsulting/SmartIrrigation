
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
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-300"
      onClick={onClose}
    >
      <div 
        className="bg-white dark:bg-gray-900 rounded-[2.5rem] shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col relative animate-in zoom-in-95 duration-300 border border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-600 rounded-xl shadow-lg shadow-blue-500/30">
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z"/><path d="M8 7h6"/><path d="M8 11h8"/>
              </svg>
            </div>
            <h2 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">Посібник користувача</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto p-8 space-y-10 custom-scrollbar">
          
          {/* Section 1: Chart Zones */}
          <section>
            <h3 className="text-sm font-black uppercase tracking-[0.2em] text-blue-600 dark:text-blue-400 mb-4">1. Розуміння графіку</h3>
            <p className="text-gray-600 dark:text-gray-400 text-sm mb-4 leading-relaxed">
              Графік відображає об'ємний вміст вологи у ґрунті (VWC) у відсотках. Кольорові зони на фоні допомагають швидко оцінити стан:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center gap-3 p-3 bg-red-50 dark:bg-red-900/10 rounded-2xl border border-red-100 dark:border-red-900/20">
                <div className="w-4 h-4 rounded-full bg-red-500"></div>
                <span className="text-xs font-black text-red-700 dark:text-red-400">Сухо: критичний дефіцит</span>
              </div>
              <div className="flex items-center gap-3 p-3 bg-amber-50 dark:bg-amber-900/10 rounded-2xl border border-amber-100 dark:border-amber-900/20">
                <div className="w-4 h-4 rounded-full bg-amber-500"></div>
                <span className="text-xs font-black text-amber-700 dark:text-amber-400">Стрес: початок в'янення</span>
              </div>
              <div className="flex items-center gap-3 p-3 bg-green-50 dark:bg-green-900/10 rounded-2xl border border-green-100 dark:border-green-900/20">
                <div className="w-4 h-4 rounded-full bg-green-500"></div>
                <span className="text-xs font-black text-green-700 dark:text-green-400">Оптимум: ідеально для росту</span>
              </div>
              <div className="flex items-center gap-3 p-3 bg-blue-50 dark:bg-blue-900/10 rounded-2xl border border-blue-100 dark:border-blue-900/20">
                <div className="w-4 h-4 rounded-full bg-blue-500"></div>
                <span className="text-xs font-black text-blue-700 dark:text-blue-400">Волого: повна вологоємність</span>
              </div>
            </div>
          </section>

          {/* Section Calibration Table */}
          <section>
            <h3 className="text-sm font-black uppercase tracking-[0.2em] text-blue-600 dark:text-blue-400 mb-4">2. Калібрувальні параметри</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] text-left border-collapse bg-gray-50 dark:bg-gray-800/50 rounded-2xl overflow-hidden">
                <thead className="bg-gray-100 dark:bg-gray-700 text-gray-400 uppercase">
                  <tr>
                    <th className="px-4 py-2">Датчики</th>
                    <th className="px-4 py-2 text-center">Raw Dry (Сухо)</th>
                    <th className="px-4 py-2 text-center">Raw Sat (Мокро)</th>
                  </tr>
                </thead>
                <tbody className="text-gray-600 dark:text-gray-300">
                  <tr className="border-b border-gray-100 dark:border-gray-700">
                    <td className="px-4 py-2 font-black">№1, №2, №5</td>
                    <td className="px-4 py-2 text-center font-mono">3000</td>
                    <td className="px-4 py-2 text-center font-mono">275</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2 font-black">№3, №4</td>
                    <td className="px-4 py-2 text-center font-mono">2300</td>
                    <td className="px-4 py-2 text-center font-mono">860</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 2: Interactions */}
          <section className="bg-gray-50 dark:bg-gray-800/50 p-6 rounded-[2rem]">
            <h3 className="text-sm font-black uppercase tracking-[0.2em] text-gray-500 mb-4">3. Інтерактивні можливості</h3>
            <ul className="space-y-4">
              <li className="flex gap-4">
                <div className="flex-shrink-0 w-8 h-8 bg-white dark:bg-gray-700 rounded-lg shadow-sm flex items-center justify-center text-blue-600 font-black">🔍</div>
                <p className="text-sm text-gray-600 dark:text-gray-400"><strong>Масштабування:</strong> затисніть ліву кнопку миші на графіку та проведіть вбік, щоб збільшити конкретний часовий проміжок.</p>
              </li>
              <li className="flex gap-4">
                <div className="flex-shrink-0 w-8 h-8 bg-white dark:bg-gray-700 rounded-lg shadow-sm flex items-center justify-center text-blue-600 font-black">🎯</div>
                <p className="text-sm text-gray-600 dark:text-gray-400"><strong>Фокусування:</strong> натисніть на картку датчика у верхній панелі, щоб залишити на графіку тільки його лінію. Повторне натискання поверне всі датчики.</p>
              </li>
            </ul>
          </section>

          {/* Section 3: Configuration */}
          <section>
            <h3 className="text-sm font-black uppercase tracking-[0.2em] text-blue-600 dark:text-blue-400 mb-4">4. Налаштування ґрунту</h3>
            <p className="text-gray-600 dark:text-gray-400 text-sm mb-4">
              Для точного розрахунку вологості у % необхідно вказати тип ґрунту, в якому встановлено датчик:
            </p>
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 text-[10px] font-black flex items-center justify-center">1</span>
                <p className="text-xs font-bold text-gray-700 dark:text-gray-300">Натисніть "Конфігурація" в нижньому меню.</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 text-[10px] font-black flex items-center justify-center">2</span>
                <p className="text-xs font-bold text-gray-700 dark:text-gray-300">Натисніть на назву ґрунту під потрібним датчиком.</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-600 text-[10px] font-black flex items-center justify-center">3</span>
                <p className="text-xs font-bold text-gray-700 dark:text-gray-300">Оберіть відповідний тип (наприклад, "Суглинок" або "Пісок").</p>
              </div>
            </div>
          </section>

          {/* Section 4: ET0 */}
          <section className="border-t border-gray-100 dark:border-gray-800 pt-8">
            <h3 className="text-sm font-black uppercase tracking-[0.2em] text-orange-600 mb-4">5. Що таке ET0?</h3>
            <div className="p-5 bg-orange-50 dark:bg-orange-900/10 rounded-[2rem] border border-orange-100 dark:border-orange-900/20">
              <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed italic">
                <strong>Евапотранспірація (ET0)</strong> — це сумарна кількість води, яка випаровується з поверхні ґрунту та рослин за добу. 
                <br/><br/>
                Якщо показник високий (наприклад, > 5 мм), вологість на графіку буде падати швидше. Це сигнал до того, що полив знадобиться раніше. Прогноз ET0 можна побачити, натиснувши на іконку сонця/хмаринки праворуч.
              </p>
            </div>
          </section>

        </div>

        {/* Footer */}
        <div className="p-6 border-t border-gray-100 dark:border-gray-800 flex justify-center bg-gray-50/50 dark:bg-gray-800/20 rounded-b-[2.5rem]">
          <button
            onClick={onClose}
            className="w-full sm:w-auto px-12 py-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-black rounded-2xl transition-all shadow-xl shadow-blue-500/20 active:scale-95 uppercase tracking-widest"
          >
            Зрозуміло
          </button>
        </div>
      </div>
    </div>
  );
};

export default InstructionsModal;
