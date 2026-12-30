export type TechnicalVoiceMessageId =
  | 'tech_diag_system_normal'
  | 'tech_diag_common_outage_fact'
  | 'tech_diag_common_outage_cause'
  | 'tech_diag_common_outage_action'
  | 'tech_diag_rx_offline_fact'
  | 'tech_diag_rx_offline_cause'
  | 'tech_diag_rx_offline_action'
  | 'tech_diag_rx_delayed_fact'
  | 'tech_diag_rx_delayed_cause'
  | 'tech_diag_rx_delayed_action'
  | 'tech_diag_station_offline_fact'
  | 'tech_diag_station_offline_cause'
  | 'tech_diag_station_offline_action'
  | 'tech_diag_station_sensor_fault_fact'
  | 'tech_diag_station_sensor_fault_cause'
  | 'tech_diag_station_sensor_fault_action'
  | 'tech_diag_radio_degraded_fact'
  | 'tech_diag_radio_degraded_cause'
  | 'tech_diag_radio_degraded_action'
  | 'tech_diag_battery_critical_fact'
  | 'tech_diag_battery_critical_cause'
  | 'tech_diag_battery_critical_action'
  | 'tech_diag_battery_low_fact'
  | 'tech_diag_battery_low_cause'
  | 'tech_diag_battery_low_action'
  | 'tech_diag_queue_accumulating_fact'
  | 'tech_diag_queue_accumulating_cause'
  | 'tech_diag_queue_accumulating_action'
  | 'tech_diag_buffer_overflow_fact'
  | 'tech_diag_buffer_overflow_cause'
  | 'tech_diag_buffer_overflow_action'
  | 'tech_diag_flash_usage_high_fact'
  | 'tech_diag_flash_usage_high_cause'
  | 'tech_diag_flash_usage_high_action'
  | 'tech_diag_flash_not_ready_fact'
  | 'tech_diag_flash_not_ready_cause'
  | 'tech_diag_flash_not_ready_action'
  | 'tech_diag_flash_corrupt_fact'
  | 'tech_diag_flash_corrupt_cause'
  | 'tech_diag_flash_corrupt_action'
  | 'tech_diag_flash_errors_fact'
  | 'tech_diag_flash_errors_cause'
  | 'tech_diag_flash_errors_action'
  | 'tech_diag_clock_invalid_fact'
  | 'tech_diag_clock_invalid_cause'
  | 'tech_diag_clock_invalid_action'
  | 'tech_diag_unknown_time_excluded_fact'
  | 'tech_diag_unknown_time_excluded_action'
  | 'tech_diag_upload_errors_fact'
  | 'tech_diag_upload_errors_cause'
  | 'tech_diag_upload_errors_action'
  | 'tech_diag_frequent_reboots_fact'
  | 'tech_diag_frequent_reboots_cause'
  | 'tech_diag_frequent_reboots_action'
  | 'tech_diag_wifi_events_fact'
  | 'tech_diag_wifi_events_cause'
  | 'tech_diag_wifi_events_action'
  | 'tech_diag_wifi_weak_fact'
  | 'tech_diag_wifi_weak_cause'
  | 'tech_diag_wifi_weak_action'
  | 'tech_diag_recovery_confirmed_fact'
  | 'tech_diag_recovery_confirmed_note';

export interface TechnicalVoiceMessageCatalogEntry {
  id: TechnicalVoiceMessageId;
  category: 'technical_diagnostics';
  level: 'fact' | 'cause' | 'action' | 'status';
  templateUk: string;
}

/**
 * Structured catalog of Ukrainian technical diagnostic phrases prepared for
 * future offline audio library expansion (HolosTTS / local audio fragments).
 */
export const TECHNICAL_VOICE_MESSAGE_CATALOG: Readonly<
  Record<TechnicalVoiceMessageId, TechnicalVoiceMessageCatalogEntry>
> = {
  tech_diag_system_normal: {
    id: 'tech_diag_system_normal',
    category: 'technical_diagnostics',
    level: 'status',
    templateUk: 'У межах доступних діагностичних даних активних несправностей не виявлено.',
  },
  tech_diag_common_outage_fact: {
    id: 'tech_diag_common_outage_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Від усіх датчиків господарства немає актуальних даних.',
  },
  tech_diag_common_outage_cause: {
    id: 'tech_diag_common_outage_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Імовірна спільна причина пов’язана з приймачем, живленням або каналом передавання даних.',
  },
  tech_diag_common_outage_action: {
    id: 'tech_diag_common_outage_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Насамперед перевірте електроживлення приймача, доступність мережі Інтернет та стан антени.',
  },
  tech_diag_rx_offline_fact: {
    id: 'tech_diag_rx_offline_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Немає актуального контрольного повідомлення від приймача.',
  },
  tech_diag_rx_offline_cause: {
    id: 'tech_diag_rx_offline_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можлива відсутність мережі Інтернет, збій живлення або тимчасова помилка передавання даних.',
  },
  tech_diag_rx_offline_action: {
    id: 'tech_diag_rx_offline_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте електроживлення приймача та доступність мережі Інтернет.',
  },
  tech_diag_rx_delayed_fact: {
    id: 'tech_diag_rx_delayed_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано затримку діагностичного звіту приймача.',
  },
  tech_diag_rx_delayed_cause: {
    id: 'tech_diag_rx_delayed_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можливий нестабільний зв’язок вайфай або короткочасна затримка передавання.',
  },
  tech_diag_rx_delayed_action: {
    id: 'tech_diag_rx_delayed_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Проконтролюйте наступний цикл зв’язку та стабільність інтернет-каналу.',
  },
  tech_diag_station_offline_fact: {
    id: 'tech_diag_station_offline_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Станція не передає актуальні вимірювання.',
  },
  tech_diag_station_offline_cause: {
    id: 'tech_diag_station_offline_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Імовірна локальна проблема живлення датчика, антени або умов радіозв’язку.',
  },
  tech_diag_station_offline_action: {
    id: 'tech_diag_station_offline_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте живлення датчика, антену та умови радіозв’язку на ділянці.',
  },
  tech_diag_station_sensor_fault_fact: {
    id: 'tech_diag_station_sensor_fault_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано некоректний сигнал сенсора вологості. Агрономічна оцінка недоступна.',
  },
  tech_diag_station_sensor_fault_cause: {
    id: 'tech_diag_station_sensor_fault_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можливе порушення контакту зонда з ґрунтом, пошкодження кабелю або збій роз’єму.',
  },
  tech_diag_station_sensor_fault_action: {
    id: 'tech_diag_station_sensor_fault_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте щільність встановлення сенсора в ґрунті, кабель та роз’єми.',
  },
  tech_diag_radio_degraded_fact: {
    id: 'tech_diag_radio_degraded_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'За період спостереження зафіксовано стійке погіршення якості радіозв’язку датчика.',
  },
  tech_diag_radio_degraded_cause: {
    id: 'tech_diag_radio_degraded_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можливе екранування сигналу рослинністю, зміщення антени або вплив перешкод.',
  },
  tech_diag_radio_degraded_action: {
    id: 'tech_diag_radio_degraded_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте орієнтацію антени, висоту встановлення та відсутність перешкод на трасі сигналу.',
  },
  tech_diag_battery_critical_fact: {
    id: 'tech_diag_battery_critical_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано критично низький скоригований заряд акумулятора станції.',
  },
  tech_diag_battery_critical_cause: {
    id: 'tech_diag_battery_critical_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можливе виснаження акумулятора або недостатнє підзаряджання елемента живлення.',
  },
  tech_diag_battery_critical_action: {
    id: 'tech_diag_battery_critical_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Заплануйте невідкладне обслуговування або заміну акумулятора станції.',
  },
  tech_diag_battery_low_fact: {
    id: 'tech_diag_battery_low_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано знижений скоригований заряд акумулятора станції.',
  },
  tech_diag_battery_low_cause: {
    id: 'tech_diag_battery_low_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можлива причина — розряд акумулятора або недостатнє підзаряджання.',
  },
  tech_diag_battery_low_action: {
    id: 'tech_diag_battery_low_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Заплануйте планову перевірку та підзаряджання акумулятора.',
  },
  tech_diag_queue_accumulating_fact: {
    id: 'tech_diag_queue_accumulating_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'У буфері приймача накопичуються непередані пакети даних.',
  },
  tech_diag_queue_accumulating_cause: {
    id: 'tech_diag_queue_accumulating_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можлива тимчасова недоступність Інтернету або затримка запису в таблицю.',
  },
  tech_diag_queue_accumulating_action: {
    id: 'tech_diag_queue_accumulating_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте інтернет-канал приймача та проконтролюйте розвантаження буфера.',
  },
  tech_diag_buffer_overflow_fact: {
    id: 'tech_diag_buffer_overflow_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано відкидання пакетів через переповнення буфера приймача.',
  },
  tech_diag_buffer_overflow_cause: {
    id: 'tech_diag_buffer_overflow_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можливо, накопичення непереданих даних перевищило місткість черги.',
  },
  tech_diag_buffer_overflow_action: {
    id: 'tech_diag_buffer_overflow_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Невідкладно відновіть інтернет-з’єднання приймача для запобігання подальшим втратам даних.',
  },
  tech_diag_flash_usage_high_fact: {
    id: 'tech_diag_flash_usage_high_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано високий рівень заповнення енергонезалежної пам’яті.',
  },
  tech_diag_flash_usage_high_cause: {
    id: 'tech_diag_flash_usage_high_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можлива причина — накопичення пакетів без передавання на сервер.',
  },
  tech_diag_flash_usage_high_action: {
    id: 'tech_diag_flash_usage_high_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте інтернет-з’єднання приймача, щоб накопичені дані передалися до таблиці.',
  },
  tech_diag_flash_not_ready_fact: {
    id: 'tech_diag_flash_not_ready_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Енергонезалежна пам’ять не готова — захист від втрати накопичених даних обмежений.',
  },
  tech_diag_flash_not_ready_cause: {
    id: 'tech_diag_flash_not_ready_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можливий збій ініціалізації розділу пам’яті або нестабільне живлення приймача.',
  },
  tech_diag_flash_not_ready_action: {
    id: 'tech_diag_flash_not_ready_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте стан пам’яті та стабільність живлення приймача.',
  },
  tech_diag_flash_corrupt_fact: {
    id: 'tech_diag_flash_corrupt_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано нові пошкоджені записи в енергонезалежній пам’яті — захист даних обмежений.',
  },
  tech_diag_flash_corrupt_cause: {
    id: 'tech_diag_flash_corrupt_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можливе аварійне знеструмлення під час запису або зношення флешпам’яті.',
  },
  tech_diag_flash_corrupt_action: {
    id: 'tech_diag_flash_corrupt_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте стан пам’яті та блок живлення приймача.',
  },
  tech_diag_flash_errors_fact: {
    id: 'tech_diag_flash_errors_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано нові помилки читання або запису пам’яті — захист даних може бути обмежений.',
  },
  tech_diag_flash_errors_cause: {
    id: 'tech_diag_flash_errors_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можливе просідання живлення або короткочасний збій доступу до флешпам’яті.',
  },
  tech_diag_flash_errors_action: {
    id: 'tech_diag_flash_errors_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте стан пам’яті та проконтролюйте, чи не зростає кількість помилок.',
  },
  tech_diag_clock_invalid_fact: {
    id: 'tech_diag_clock_invalid_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Годинник приймача не синхронізований — достовірність часових позначок обмежена.',
  },
  tech_diag_clock_invalid_cause: {
    id: 'tech_diag_clock_invalid_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можлива відсутність доступу до сервера точного часу або затримка мережі після перезапуску.',
  },
  tech_diag_clock_invalid_action: {
    id: 'tech_diag_clock_invalid_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте доступ приймача до Інтернету; пакети з невідомим часом не використовуються для рекомендацій поливу.',
  },
  tech_diag_unknown_time_excluded_fact: {
    id: 'tech_diag_unknown_time_excluded_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Виявлено пакети з невідомим часом вимірювання, які виключено з актуальних рекомендацій поливу.',
  },
  tech_diag_unknown_time_excluded_action: {
    id: 'tech_diag_unknown_time_excluded_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте синхронізацію часу приймача для збереження повноти часової шкали.',
  },
  tech_diag_upload_errors_fact: {
    id: 'tech_diag_upload_errors_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано помилки передавання даних від приймача до таблиці.',
  },
  tech_diag_upload_errors_cause: {
    id: 'tech_diag_upload_errors_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можливі тимчасові збої інтернет-з’єднання або обмеження відповіді сервера.',
  },
  tech_diag_upload_errors_action: {
    id: 'tech_diag_upload_errors_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте стабільність вайфай та код відповіді передавання в розділі діагностики.',
  },
  tech_diag_frequent_reboots_fact: {
    id: 'tech_diag_frequent_reboots_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано багаторазові перезапуски приймача за обраний період.',
  },
  tech_diag_frequent_reboots_cause: {
    id: 'tech_diag_frequent_reboots_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можливе нестабільне живлення, перевантаження по пам’яті або спрацювання сторожового таймера.',
  },
  tech_diag_frequent_reboots_action: {
    id: 'tech_diag_frequent_reboots_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте блок живлення, кабель та причину останнього перезапуску.',
  },
  tech_diag_wifi_events_fact: {
    id: 'tech_diag_wifi_events_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано мережеві події бездротового зв’язку приймача.',
  },
  tech_diag_wifi_events_cause: {
    id: 'tech_diag_wifi_events_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можливі перемикання точки доступу, перешкоди або нестабільність роутера.',
  },
  tech_diag_wifi_events_action: {
    id: 'tech_diag_wifi_events_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перегляньте історію мережевих подій та затримки доставки в технічній діагностиці.',
  },
  tech_diag_wifi_weak_fact: {
    id: 'tech_diag_wifi_weak_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано слабкий рівень сигналу вайфай на приймачі.',
  },
  tech_diag_wifi_weak_cause: {
    id: 'tech_diag_wifi_weak_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можливі причини — відстань до маршрутизатора або екранування сигналу.',
  },
  tech_diag_wifi_weak_action: {
    id: 'tech_diag_wifi_weak_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Поліпшіть розташування приймача або роутера для стабільнішого передавання даних.',
  },
  tech_diag_recovery_confirmed_fact: {
    id: 'tech_diag_recovery_confirmed_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'За телеметрією підтверджено відновлення окремих функцій приймача.',
  },
  tech_diag_recovery_confirmed_note: {
    id: 'tech_diag_recovery_confirmed_note',
    category: 'technical_diagnostics',
    level: 'status',
    templateUk: 'Це не гарантує збереження всіх вимірювань. Докладні результати наведено у звіті.',
  },
};
