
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
            📘 Інструкція з експлуатації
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
          
          <section>
            <h3 className="text-lg font-bold mb-4 text-blue-600 dark:text-blue-400">1. 📦 Склад системи</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="text-xs text-gray-700 uppercase bg-gray-50 dark:bg-gray-700 dark:text-gray-400">
                  <tr>
                    <th className="px-4 py-3 border border-gray-200 dark:border-gray-600">№</th>
                    <th className="px-4 py-3 border border-gray-200 dark:border-gray-600">Компонент</th>
                    <th className="px-4 py-3 border border-gray-200 dark:border-gray-600">Призначення</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['1', 'LilyGO LoRa32 V2.1 ESP32 з SX1276', 'Контролер станції, передає дані через LoRa та Wi-Fi'],
                    ['2', 'Сонячна панель EP-0606A 6V 6W', 'Заряджання акумулятора енергією сонця'],
                    ['3', 'Акумулятор Li-Pol 2500 мА·год', 'Живлення системи вночі або за хмарної погоди'],
                    ['4', 'Корпус Sonoff IP66', 'Захист електроніки від води та пилу (IP66)'],
                    ['5', 'Кабель сигнальний UL2464 3x22AWG', 'Підключення сенсора до контролера'],
                    ['6', 'Датчик вологості ґрунту DFRobot SEN0308 (водонепроникний)', 'Аналогове вимірювання вологості ґрунту'],
                    ['7', 'Приймач LoRa, під’єднаний до мережі Інтернет (серверна частина)', 'Отримання сигналу від станції та передача в інтернет'],
                    ['8', 'Вебзастосунок', 'Візуалізація даних VWC (Volumetric Water Content)']
                  ].map(([num, comp, desc], idx) => (
                    <tr key={idx} className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
                      <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 font-medium">{num}</td>
                      <td className="px-4 py-3 border border-gray-200 dark:border-gray-600">{comp}</td>
                      <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-400">{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h3 className="text-lg font-bold mb-4 text-blue-600 dark:text-blue-400">2. ⚙️ Принцип роботи</h3>
            <ol className="list-decimal pl-5 space-y-2 marker:font-bold marker:text-gray-500">
              <li><strong>Датчик SEN0308</strong> вимірює вологість ґрунту за ємнісним принципом.</li>
              <li><strong>Контролер ESP32 LoRa</strong> зчитує аналоговий сигнал і перетворює його в цифрові значення VWC.</li>
              <li>Дані передаються через <strong>LoRa-модем SX1276 (868 МГц)</strong> на приймач (LoRa Gateway).</li>
              <li>Приймач надсилає інформацію у <strong>веб-застосунок через інтернет</strong>.</li>
              <li>У застосунку ви бачите графіки в реальному часі, де вологість класифікується як:
                <ul className="list-disc pl-5 mt-2 space-y-1">
                  <li><span className="inline-block w-3 h-3 rounded-full bg-blue-500 mr-2"></span>Перезволоження (&gt;SAT)</li>
                  <li><span className="inline-block w-3 h-3 rounded-full bg-green-500 mr-2"></span>Волого / Опт. (FC–SAT)</li>
                  <li><span className="inline-block w-3 h-3 rounded-full bg-yellow-500 mr-2"></span>Розрив капілярів (PWP–FC)</li>
                  <li><span className="inline-block w-3 h-3 rounded-full bg-red-500 mr-2"></span>Сухо (&lt;PWP)</li>
                </ul>
                <p className="mt-2 text-sm italic text-gray-500">Для кожного типу ґрунту в системі встановлено індивідуальні порогові значення.</p>
              </li>
            </ol>
          </section>

          <section>
            <h3 className="text-lg font-bold mb-4 text-blue-600 dark:text-blue-400">3. 🔌 Установка та запуск</h3>
            <div className="space-y-4">
              <div>
                <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-2">Крок 1: Збірка</h4>
                <ul className="list-disc pl-5 space-y-1 text-gray-700 dark:text-gray-300">
                  <li>Змонтуйте контролер, датчик, акумулятор і сонячну панель у корпус Sonoff IP66.</li>
                  <li>Під’єднайте сенсор до контролера згідно схеми.</li>
                </ul>
              </div>
              <div>
                <h4 className="font-bold text-gray-900 dark:text-gray-100 mb-2">Крок 2: Розміщення в полі</h4>
                <ul className="list-disc pl-5 space-y-1 text-gray-700 dark:text-gray-300">
                  <li>Розташуйте станцію <strong>в зоні, що добре освітлюється сонцем</strong>.</li>
                  <li>Встроміть датчик вологості <strong>повністю в ґрунт</strong> до контрольної позначки.</li>
                </ul>
              </div>
            </div>
          </section>

          {/* New Section for Soil Mapping */}
          <section id="soil-guide">
            <h3 className="text-lg font-bold mb-4 text-blue-600 dark:text-blue-400">10. 🌍 Довідник типів ґрунтів (Україна vs USDA)</h3>
            <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
              Використовуйте цю таблицю, щоб обрати найбільш відповідний клас ґрунту в налаштуваннях додатка (кнопка "Ґрунт" на панелі керування).
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="text-xs text-gray-700 uppercase bg-gray-50 dark:bg-gray-700 dark:text-gray-400">
                  <tr>
                    <th className="px-4 py-3 border border-gray-200 dark:border-gray-600">Тип ґрунту (Україна)</th>
                    <th className="px-4 py-3 border border-gray-200 dark:border-gray-600">Відповідні класи USDA (для вибору в додатку)</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['Чорнозем типовий, потужний', 'Silt loam / Silty clay loam / Clay loam'],
                    ['Чорнозем опідзолений', 'Loam / Sandy loam'],
                    ['Чорнозем південний', 'Sandy loam / Loam'],
                    ['Сірі лісові', 'Loam / Sandy loam'],
                    ['Дерново-підзолисті', 'Sand / Loamy sand / Sandy loam'],
                    ['Лучні', 'Silt loam / Loam'],
                    ['Торфові', 'Peat / Peat mix'],
                    ['Глейові', 'Clay / Silty clay'],
                    ['Каштанові', 'Sandy loam / Loam'],
                    ['Солонці, солончаки', 'Clay / Silty clay / змішані']
                  ].map(([ua, usda], idx) => (
                    <tr key={idx} className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50">
                      <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 font-bold text-gray-900 dark:text-gray-100">{ua}</td>
                      <td className="px-4 py-3 border border-gray-200 dark:border-gray-600 italic text-blue-600 dark:text-blue-400">{usda}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-gray-500 italic">
              * Примітка: якщо ваш ґрунт має змішаний склад, рекомендується обирати середнє значення або орієнтуватися на механічний склад (вміст піску/глини).
            </p>
          </section>

          <div className="grid md:grid-cols-2 gap-6">
            <section>
              <h3 className="text-lg font-bold mb-4 text-blue-600 dark:text-blue-400">5. 🔋 Живлення</h3>
              <ul className="list-disc pl-5 space-y-1">
                <li>Сонячна панель 6W.</li>
                <li>Акумулятор 2500 мА·год.</li>
              </ul>
            </section>
            <section>
              <h3 className="text-lg font-bold mb-4 text-blue-600 dark:text-blue-400">6. 📡 Зв’язок</h3>
              <ul className="list-disc pl-5 space-y-1">
                <li>LoRa 868 МГц (до 10 км).</li>
              </ul>
            </section>
          </div>

        </div>
        
        {/* Footer */}
        <div className="p-4 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 rounded-b-2xl flex justify-end">
             <button
                onClick={onClose}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg transition-colors shadow-sm"
              >
                Зрозуміло
              </button>
        </div>
      </div>
      
      {/* Backdrop click to close */}
      <div className="absolute inset-0 -z-10" onClick={onClose}></div>
    </div>
  );
};

export default InstructionsModal;
