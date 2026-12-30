import type { Language } from '../contexts/LanguageContext';
import type { SensorCalibration } from '../types';
import type {
  DiagnosticAlert,
  DiagnosticsDataset,
  DiagnosticsPeriod,
  ReceiverDiagnosticsSummary,
  StationDiagnosticSummary,
} from '../types/diagnostics';
import {
  buildReceiverDiagnosticsSummaries,
  buildStationDiagnosticsSummaries,
  formatAgeMinutes,
  formatDelaySeconds,
  formatReserveDuration,
  formatUptime,
  generateDiagnosticAlerts,
} from './diagnosticsEngine';
import {
  formatLocalizedDecimal,
  formatTextForSpeech,
  ukFormatCount,
  ukPlural,
} from './speechController';
import type { VoiceStationSnapshot } from './voiceAgronomistReport';

// ============================================================================
// Priority, Findings & Structured Audio Message ID Catalog
// ============================================================================

export type TechnicalDiagnosticPriority = 'critical' | 'attention' | 'info' | 'normal';

export const TECHNICAL_PRIORITY_RANK: Record<TechnicalDiagnosticPriority, number> = {
  critical: 1,
  attention: 2,
  info: 3,
  normal: 4,
};

export type TechnicalFindingCode =
  | 'system_normal'
  | 'all_stations_offline_common_cause'
  | 'receiver_offline'
  | 'receiver_delayed'
  | 'receiver_flash_not_ready'
  | 'receiver_flash_corrupt'
  | 'receiver_flash_errors'
  | 'receiver_clock_invalid'
  | 'receiver_buffer_overflow'
  | 'receiver_queue_accumulating'
  | 'receiver_flash_usage_high'
  | 'receiver_upload_errors'
  | 'receiver_frequent_reboots'
  | 'receiver_wifi_events'
  | 'receiver_wifi_weak'
  | 'receiver_recovery_confirmed'
  | 'station_offline_local'
  | 'station_sensor_fault'
  | 'station_radio_degraded'
  | 'station_battery_critical'
  | 'station_battery_low'
  | 'station_unknown_time_excluded';

/**
 * Stable structured message IDs prepared for future local Ukrainian audio library recording.
 */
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
    templateUk: 'Обладнання та зв’язок працюють у штатному режимі в межах доступних діагностичних даних.',
  },
  tech_diag_common_outage_fact: {
    id: 'tech_diag_common_outage_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Одночасно перестали надходити дані від усіх датчиків господарства.',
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
    templateUk: 'Приймач не виходить на зв’язок понад двадцять хвилин.',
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
    templateUk: 'Можливий нестабільний зв’язок Wi-Fi або короткочасна затримка передавання.',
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
    templateUk: 'Окрема станція не передає актуальні вимірювання, тоді як інші елементи системи працюють.',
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
    templateUk: 'Зафіксовано некоректний сигнал сенсора вологості або контакт із повітрям.',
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
    templateUk: 'Поступовий розряд елемента живлення станції під час експлуатації.',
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
    templateUk: 'Тривала відсутність передавання даних перевищила місткість черги буфера.',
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
    templateUk: 'Зафіксовано високий рівень заповнення енергонезалежної пам’яті LittleFS.',
  },
  tech_diag_flash_usage_high_cause: {
    id: 'tech_diag_flash_usage_high_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Тривале накопичення буферизованих пакетів без передавання на сервер.',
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
    templateUk: 'Енергонезалежна пам’ять LittleFS не готова — захист від втрати накопичених даних обмежений.',
  },
  tech_diag_flash_not_ready_cause: {
    id: 'tech_diag_flash_not_ready_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Можливий збій ініціалізації розділу LittleFS або нестабільне живлення приймача.',
  },
  tech_diag_flash_not_ready_action: {
    id: 'tech_diag_flash_not_ready_action',
    category: 'technical_diagnostics',
    level: 'action',
    templateUk: 'Перевірте стан пам’яті LittleFS та стабільність живлення приймача.',
  },
  tech_diag_flash_corrupt_fact: {
    id: 'tech_diag_flash_corrupt_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано нові пошкоджені записи в енергонезалежній пам’яті LittleFS — захист даних обмежений.',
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
    templateUk: 'Перевірте стан LittleFS та блок живлення приймача.',
  },
  tech_diag_flash_errors_fact: {
    id: 'tech_diag_flash_errors_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано нові помилки читання або запису пам’яті LittleFS — захист даних може бути обмежений.',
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
    templateUk: 'Перевірте стан LittleFS та проконтролюйте, чи не зростає кількість помилок.',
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
    templateUk: 'Перевірте стабільність Wi-Fi та код відповіді передавання в розділі діагностики.',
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
  tech_diag_wifi_weak_fact: {
    id: 'tech_diag_wifi_weak_fact',
    category: 'technical_diagnostics',
    level: 'fact',
    templateUk: 'Зафіксовано слабкий рівень сигналу Wi-Fi на приймачі.',
  },
  tech_diag_wifi_weak_cause: {
    id: 'tech_diag_wifi_weak_cause',
    category: 'technical_diagnostics',
    level: 'cause',
    templateUk: 'Значна відстань до маршрутизатора або екранування сигналу стінами.',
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
    templateUk: 'Підтверджено відновлення зв’язку та передавання накопичених записів після збою.',
  },
  tech_diag_recovery_confirmed_note: {
    id: 'tech_diag_recovery_confirmed_note',
    category: 'technical_diagnostics',
    level: 'status',
    templateUk: 'Повнота збереження даних оцінюється лише в межах підтвердженої телеметрії приймача.',
  },
};

export interface TechnicalDiagnosticFinding {
  id: string;
  code: TechnicalFindingCode;
  priority: TechnicalDiagnosticPriority;
  targetType: 'system' | 'receiver' | 'station';
  targetId: string;
  targetLabel: string;
  /** True when the issue affects moisture data reliability or irrigation planning (used in Morning/Agronomic reports) */
  affectsAgronomicReliability: boolean;
  /** True when this finding reports confirmed recovery after a fault */
  isRecovery: boolean;
  title: string;
  confirmedFact: string;
  probableCause: string | null;
  recommendedAction: string | null;
  displayText: string;
  speechText: string;
  messageIds: TechnicalVoiceMessageId[];
}

export interface VoiceTechnicalDiagnosticsReport {
  overallPriority: TechnicalDiagnosticPriority;
  hasDetailedTelemetry: boolean;
  hasReceiverTelemetry: boolean;
  hasDataProtectionTelemetry: boolean;
  period: DiagnosticsPeriod;
  counts: {
    critical: number;
    attention: number;
    info: number;
    recovery: number;
  };
  /** Concise summary paragraph for Technical Report header */
  summaryDisplayText: string;
  summarySpeechText: string;
  /** All findings ordered by priority (critical -> attention -> info -> normal) */
  findings: TechnicalDiagnosticFinding[];
  /** Subset of critical/important findings affecting irrigation planning or data reliability (for Morning Report) */
  morningFindings: TechnicalDiagnosticFinding[];
  /** Confirmed recovery items (for Technical Report) */
  recoveryFindings: TechnicalDiagnosticFinding[];
  /** Per-station data reliability warnings keyed by sensorKey (for Agronomic Report) */
  stationReliabilityNotes: Record<string, string>;
  /** All structured audio message IDs collected across findings */
  messageIds: TechnicalVoiceMessageId[];
}

export interface BuildVoiceTechnicalDiagnosticsParams {
  /** Existing cached DiagnosticsDataset (zero extra Google Sheets queries) */
  dataset?: DiagnosticsDataset | null;
  /** Optional pre-computed summaries/alerts (for direct injection or testing) */
  receivers?: ReceiverDiagnosticsSummary[];
  stations?: StationDiagnosticSummary[];
  alerts?: DiagnosticAlert[];
  hasReceiverStatusSheet?: boolean;
  /** Live station snapshots already computed on the main dashboard */
  stationSnapshots?: ReadonlyArray<VoiceStationSnapshot>;
  sensorColumns?: string[];
  sensorLabels?: Record<string, string>;
  sensorCalibrations?: Record<string, SensorCalibration>;
  isAdmin?: boolean;
  isDemoMode?: boolean;
  verifiedBoundReceiverIds?: readonly string[];
  period?: DiagnosticsPeriod;
  lang: Language;
}

// ============================================================================
// Formatting Helpers
// ============================================================================

function composeThreePartText(
  confirmedFact: string,
  probableCause: string | null,
  recommendedAction: string | null,
  lang: Language
): string {
  const parts: string[] = [];
  if (lang === 'ua') {
    parts.push(`Підтверджений факт: ${confirmedFact}`);
    if (probableCause) parts.push(`Ймовірна причина: ${probableCause}`);
    if (recommendedAction) parts.push(`Рекомендована дія: ${recommendedAction}`);
  } else {
    parts.push(`Confirmed fact: ${confirmedFact}`);
    if (probableCause) parts.push(`Probable cause: ${probableCause}`);
    if (recommendedAction) parts.push(`Recommended action: ${recommendedAction}`);
  }
  return parts.join(' ');
}

function stripParentheticalSensorSubtitle(text: string): string {
  return text.replace(/\s*\((?:Датчик\s*№\s*\d+|Sensor\s*#\s*\d+|№\s*\d+|#\s*\d+)\)/gi, '');
}

function lowercaseFirstUnlessAcronym(text: string): string {
  if (!text) return text;
  if (/^(?:Wi-Fi|LoRa|NTP|ESP32|HTTP|LittleFS|Google|RSSI|SNR)\b/i.test(text)) {
    return text;
  }
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function composeNaturalFindingSpeech(params: {
  targetType: 'system' | 'receiver' | 'station';
  targetLabel: string;
  confirmedFact: string;
  probableCause: string | null;
  recommendedAction: string | null;
  lang: Language;
}): string {
  const { targetType, targetLabel, confirmedFact, probableCause, recommendedAction, lang } = params;
  const cleanTarget = stripParentheticalSensorSubtitle(targetLabel).trim();

  // Strip code-style parenthetical tokens & noisy sensor subtitles from spoken fact
  let speechFact = stripParentheticalSensorSubtitle(confirmedFact)
    .replace(/\s*\(\s*clock_valid\s*=\s*false\s*\)/gi, '')
    .replace(/повідомляє\s+flash_ready\s*=\s*false\s*[—–-]\s*/gi, 'повідомляє, що енергонезалежна пам’ять не готова, тому ')
    .replace(/reports\s+flash_ready\s*=\s*false,\s*so\s*/gi, 'reports that non-volatile flash storage is not ready, so ')
    .replace(/із\s+time_quality\s*=\s*unknown/gi, 'із невідомим часом вимірювання')
    .replace(/had\s+time_quality\s*=\s*unknown/gi, 'had an unknown measurement timestamp')
    .replace(/\s+/g, ' ')
    .trim();

  // Prefix target context ONLY when the fact does not already name the station or receiver
  if (targetType !== 'system' && cleanTarget) {
    const factLower = speechFact.toLowerCase();
    const targetLower = cleanTarget.toLowerCase();
    if (!factLower.includes(targetLower)) {
      const loweredFact = lowercaseFirstUnlessAcronym(speechFact);
      if (targetType === 'receiver') {
        speechFact =
          lang === 'ua'
            ? `Приймач ${cleanTarget}: ${loweredFact}`
            : `Receiver ${cleanTarget}: ${loweredFact}`;
      } else {
        speechFact = `${cleanTarget}: ${loweredFact}`;
      }
    }
  }

  const sentences: string[] = [speechFact];
  if (probableCause) {
    const cleanCause = lowercaseFirstUnlessAcronym(probableCause.trim());
    sentences.push(
      lang === 'ua' ? `Ймовірна причина — ${cleanCause}` : `Probable cause: ${cleanCause}`
    );
  }
  if (recommendedAction) {
    sentences.push(recommendedAction.trim());
  }

  return formatTextForSpeech(sentences.join(' '), lang);
}

function makeFinding(params: {
  id: string;
  code: TechnicalFindingCode;
  priority: TechnicalDiagnosticPriority;
  targetType: 'system' | 'receiver' | 'station';
  targetId: string;
  targetLabel: string;
  affectsAgronomicReliability: boolean;
  isRecovery?: boolean;
  title: string;
  confirmedFact: string;
  probableCause: string | null;
  recommendedAction: string | null;
  messageIds: TechnicalVoiceMessageId[];
  lang: Language;
}): TechnicalDiagnosticFinding {
  const displayText = composeThreePartText(
    params.confirmedFact,
    params.probableCause,
    params.recommendedAction,
    params.lang
  );
  const speechText = composeNaturalFindingSpeech({
    targetType: params.targetType,
    targetLabel: params.targetLabel,
    confirmedFact: params.confirmedFact,
    probableCause: params.probableCause,
    recommendedAction: params.recommendedAction,
    lang: params.lang,
  });
  return {
    id: params.id,
    code: params.code,
    priority: params.priority,
    targetType: params.targetType,
    targetId: params.targetId,
    targetLabel: params.targetLabel,
    affectsAgronomicReliability: params.affectsAgronomicReliability,
    isRecovery: Boolean(params.isRecovery),
    title: params.title,
    confirmedFact: params.confirmedFact,
    probableCause: params.probableCause,
    recommendedAction: params.recommendedAction,
    displayText,
    speechText,
    messageIds: params.messageIds,
  };
}

function resolveFriendlyStationLabel(
  sensorKey: string,
  stationSummaryLabel: string | undefined,
  snapshotByKey: Map<string, VoiceStationSnapshot>
): string {
  const snap = snapshotByKey.get(sensorKey);
  if (snap) {
    return `${snap.title} (${snap.sensorSubtitle})`;
  }
  return stationSummaryLabel || sensorKey;
}

// ============================================================================
// Core Intelligent Technical Diagnostics Engine for Voice Agronomist
// ============================================================================

/**
 * Interprets existing Technical Diagnostics results (including RX v7.4 Data Protection)
 * into prioritized, root-cause-grouped, 3-level (Fact / Probable Cause / Action)
 * voice diagnostics without duplicating diagnostic algorithms or issuing extra Sheet queries.
 */
export function buildVoiceTechnicalDiagnostics(
  params: BuildVoiceTechnicalDiagnosticsParams
): VoiceTechnicalDiagnosticsReport {
  const {
    dataset = null,
    stationSnapshots = [],
    sensorColumns = [],
    sensorLabels = {},
    sensorCalibrations = {},
    isAdmin = false,
    isDemoMode = false,
    verifiedBoundReceiverIds = [],
    lang,
  } = params;

  const isEn = lang === 'en';
  const period: DiagnosticsPeriod = params.period ?? dataset?.period ?? '24h';

  const snapshotByKey = new Map<string, VoiceStationSnapshot>();
  for (const snap of stationSnapshots) {
    snapshotByKey.set(snap.sensorKey, snap);
  }

  // 1. Obtain existing diagnostics summaries & alerts using ONLY the existing engine (zero duplication)
  let stations: StationDiagnosticSummary[] = params.stations ?? [];
  let visibleReceivers: ReceiverDiagnosticsSummary[] = params.receivers ?? [];
  let hasReceiverStatusSheet =
    params.hasReceiverStatusSheet ?? Boolean(dataset?.hasReceiverStatusSheet || visibleReceivers.length > 0);
  let alerts: DiagnosticAlert[] = params.alerts ?? [];

  const hasDetailedTelemetry = Boolean(dataset || params.stations || params.receivers);

  if (dataset && !params.stations) {
    stations = buildStationDiagnosticsSummaries({
      rows: dataset.sensorRows,
      sensorColumns:
        sensorColumns.length > 0 ? sensorColumns : stationSnapshots.map((s) => s.sensorKey),
      sensorLabels,
      sensorCalibrations,
      period,
      referenceNowMs: dataset.referenceNowMs,
    });
  }

  if (dataset && !params.receivers && dataset.hasReceiverStatusSheet) {
    const withPackets = stations.filter((s) => s.packetCountInPeriod > 0).length;
    const activeSensorCount =
      withPackets > 0 ? withPackets : Math.max(sensorColumns.length, stations.length, stationSnapshots.length);

    const allReceivers = buildReceiverDiagnosticsSummaries({
      rows: dataset.receiverRows,
      sensorRows: dataset.sensorRows,
      activeSensorCount,
      period,
      referenceNowMs: dataset.referenceNowMs,
      verifiedBoundReceiverIds,
    });

    // Preserve strict farm isolation policy: non-admin users see ONLY verified bound receivers
    visibleReceivers =
      isDemoMode || isAdmin ? allReceivers : allReceivers.filter((rx) => rx.isVerifiedBinding);
    hasReceiverStatusSheet = dataset.hasReceiverStatusSheet;
  }

  if (!params.alerts && (visibleReceivers.length > 0 || stations.length > 0)) {
    alerts = generateDiagnosticAlerts({
      receivers: visibleReceivers,
      stations,
      period,
      includeReceivers: visibleReceivers.length > 0,
      hasReceiverStatusSheet,
    });
  }

  const alertByKey = new Map<string, DiagnosticAlert>();
  for (const a of alerts) {
    alertByKey.set(`${a.code}::${a.targetId}`, a);
  }
  const findAlert = (code: DiagnosticAlert['code'], targetId: string) =>
    alertByKey.get(`${code}::${targetId}`);

  const findings: TechnicalDiagnosticFinding[] = [];
  const stationReliabilityNotes: Record<string, string[]> = {};
  const addReliabilityNote = (sensorKey: string, note: string) => {
    if (!stationReliabilityNotes[sensorKey]) {
      stationReliabilityNotes[sensorKey] = [];
    }
    if (!stationReliabilityNotes[sensorKey].includes(note)) {
      stationReliabilityNotes[sensorKey].push(note);
    }
  };

  // 2. Determine farm-wide simultaneous station outage for Root-Cause Grouping (Section 3)
  const totalMonitoredStations =
    stations.length > 0 ? stations.length : stationSnapshots.length;
  const offlineStationKeys = new Set<string>();
  if (stations.length > 0) {
    for (const st of stations) {
      if (st.isOffline) offlineStationKeys.add(st.sensorKey);
    }
  } else {
    for (const snap of stationSnapshots) {
      if (snap.isOffline || snap.decision.code === 'offline') {
        offlineStationKeys.add(snap.sensorKey);
      }
    }
  }

  const allStationsOfflineSimultaneously =
    totalMonitoredStations >= 2 && offlineStationKeys.size === totalMonitoredStations;
  const anyReceiverOffline = visibleReceivers.some((rx) => rx.heartbeatStatus === 'offline');
  const anyReceiverOnline = visibleReceivers.some((rx) => rx.heartbeatStatus === 'fresh');

  if (allStationsOfflineSimultaneously) {
    const offlineRx = visibleReceivers.find(
      (rx) => rx.heartbeatStatus === 'offline' || rx.heartbeatStatus === 'delayed'
    );
    const loraFaultRx = visibleReceivers.find((rx) => rx.loraStatusOk === false);
    const rxContextUk = offlineRx
      ? `Приймач ${offlineRx.receiverId} також не передає Heartbeat (останній зв’язок: ${
          offlineRx.lastHeartbeatDateStr || formatAgeMinutes(offlineRx.heartbeatAgeMinutes, false)
        }).`
      : loraFaultRx
        ? `На приймачі ${loraFaultRx.receiverId} зафіксовано статус LoRa «${loraFaultRx.loraStatus}».`
        : anyReceiverOnline
          ? 'Водночас приймач виходить на зв’язок, що може вказувати на спільний збій радіоканалу LoRa або антени приймача.'
          : 'Стан приймача наразі недоступний у діагностиці, тому насамперед слід перевірити сам приймач і канал передавання.';

    const rxContextEn = offlineRx
      ? `Receiver ${offlineRx.receiverId} is also missing Heartbeat reports (last contact: ${
          offlineRx.lastHeartbeatDateStr || formatAgeMinutes(offlineRx.heartbeatAgeMinutes, true)
        }).`
      : loraFaultRx
        ? `Receiver ${loraFaultRx.receiverId} reports LoRa status "${loraFaultRx.loraStatus}".`
        : anyReceiverOnline
          ? 'However, the receiver is still sending Heartbeats, pointing toward a shared LoRa radio or receiver antenna issue.'
          : 'Receiver telemetry is not currently available, so the receiver and uplink channel should be checked first.';

    findings.push(
      makeFinding({
        id: 'common_outage_all_stations',
        code: 'all_stations_offline_common_cause',
        priority: 'critical',
        targetType: 'system',
        targetId: 'farm_channel',
        targetLabel: isEn ? 'Receiver & Data Channel' : 'Приймач і канал передавання',
        affectsAgronomicReliability: true,
        title: isEn
          ? `All ${totalMonitoredStations} stations stopped reporting simultaneously`
          : `Одночасна втрата даних від усіх ${totalMonitoredStations} ${ukPlural(
              totalMonitoredStations,
              'датчика',
              'датчиків',
              'датчиків'
            )}`,
        confirmedFact: isEn
          ? `No recent measurements are arriving from any of the ${totalMonitoredStations} farm stations. ${rxContextEn}`
          : `Наразі не надходять свіжі вимірювання одночасно від усіх ${totalMonitoredStations} ${ukPlural(
              totalMonitoredStations,
              'станції',
              'станцій',
              'станцій'
            )} господарства. ${rxContextUk}`,
        probableCause: isEn
          ? 'A shared upstream issue at the receiver, power supply, internet uplink, or LoRa antenna — rather than independent simultaneous failures of every field sensor.'
          : 'Спільна причина на рівні приймача, його електроживлення, інтернет-каналу або приймальної антени LoRa, а не одночасна незалежна несправність усіх датчиків у полі.',
        recommendedAction: isEn
          ? 'Check receiver power, internet connectivity, and the LoRa antenna before inspecting individual field sensors.'
          : 'Насамперед перевірте електроживлення приймача, доступність мережі Інтернет та підключення антени LoRa, перш ніж оглядати окремі датчики в полі.',
        messageIds: [
          'tech_diag_common_outage_fact',
          'tech_diag_common_outage_cause',
          'tech_diag_common_outage_action',
        ],
        lang,
      })
    );

    const commonNote = isEn
      ? 'Data stopped arriving simultaneously across all farm stations — check the receiver and uplink channel first.'
      : 'Припинилися дані одночасно по всіх датчиках господарства — насамперед перевірте приймач і канал передавання.';
    for (const key of offlineStationKeys) {
      addReliabilityNote(key, commonNote);
    }
  }

  // 3. Analyze Visible Receivers (strictly driven by existing diagnosticsEngine summaries & alerts)
  let hasDataProtectionTelemetry = false;

  for (const rx of visibleReceivers) {
    const dp = rx.dataProtection;
    if (dp.hasDataProtectionTelemetry) {
      hasDataProtectionTelemetry = true;
    }

    // 3a. Receiver Offline (>20 min) or Delayed (10..20 min)
    if (rx.heartbeatStatus === 'offline') {
      const lastTimeText = rx.lastHeartbeatDateStr
        ? `${rx.lastHeartbeatDateStr} (${formatAgeMinutes(rx.heartbeatAgeMinutes, isEn)})`
        : formatAgeMinutes(rx.heartbeatAgeMinutes, isEn);

      findings.push(
        makeFinding({
          id: `vtd_rx_offline_${rx.receiverId}`,
          code: 'receiver_offline',
          priority: 'critical',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: true,
          title: isEn
            ? `Receiver ${rx.receiverId} is not communicating`
            : `Приймач ${rx.receiverId} не виходить на зв’язок`,
          confirmedFact: isEn
            ? `Last confirmed Heartbeat from ${rx.receiverId} was recorded at ${lastTimeText}.`
            : `Останній підтверджений зв’язок із приймачем ${rx.receiverId} зафіксовано ${lastTimeText}.`,
          probableCause: isEn
            ? 'Possible loss of power, Wi-Fi/internet interruption, or a temporary Google Sheets upload issue. The exact cause is not confirmed, so this does not prove the receiver is powered off or faulty.'
            : 'Можлива втрата електроживлення, відсутність Wi-Fi чи Інтернету або тимчасова помилка запису в таблицю. Точна причина наразі не встановлена, тому це не підтверджує вимкнення чи апаратну поломку приймача.',
          recommendedAction: isEn
            ? 'Check the receiver power supply and internet connectivity at the site.'
            : 'Перевірте електроживлення приймача та доступність мережі Інтернет.',
          messageIds: [
            'tech_diag_rx_offline_fact',
            'tech_diag_rx_offline_cause',
            'tech_diag_rx_offline_action',
          ],
          lang,
        })
      );
    } else if (rx.heartbeatStatus === 'delayed') {
      const ageText = formatAgeMinutes(rx.heartbeatAgeMinutes, isEn);
      findings.push(
        makeFinding({
          id: `vtd_rx_delayed_${rx.receiverId}`,
          code: 'receiver_delayed',
          priority: 'attention',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `Delayed diagnostic report from receiver ${rx.receiverId}`
            : `Затримка зв’язку приймача ${rx.receiverId}`,
          confirmedFact: isEn
            ? `Last Heartbeat arrived ${ageText} (10–20 min delay window).`
            : `Останній Heartbeat приймача ${rx.receiverId} надійшов ${ageText} (діапазон затримки 10–20 хв).`,
          probableCause: isEn
            ? 'Unstable Wi-Fi signal, brief internet delay, or receiver restart.'
            : 'Нестабільний сигнал Wi-Fi, короткочасна затримка мережі або перезапуск приймача.',
          recommendedAction: isEn
            ? 'Monitor the next Heartbeat cycle and check Wi-Fi signal strength.'
            : 'Спостерігайте за наступним циклом передавання та перевірте рівень Wi-Fi.',
          messageIds: [
            'tech_diag_rx_delayed_fact',
            'tech_diag_rx_delayed_cause',
            'tech_diag_rx_delayed_action',
          ],
          lang,
        })
      );
    }

    // 3b. LittleFS Non-Volatile Memory Faults (ONLY when RX v7.4 telemetry is present; never on null; NEVER recommend auto-format)
    if (dp.flashReady === false) {
      findings.push(
        makeFinding({
          id: `vtd_flash_not_ready_${rx.receiverId}`,
          code: 'receiver_flash_not_ready',
          priority: 'critical',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `LittleFS non-volatile storage unavailable (${rx.receiverId})`
            : `Помилка енергонезалежної пам’яті LittleFS (${rx.receiverId})`,
          confirmedFact: isEn
            ? `Receiver ${rx.receiverId} reports flash_ready = false, so protection against buffered data loss during outages is limited.`
            : `Приймач ${rx.receiverId} повідомляє flash_ready = false — захист від втрати накопичених даних при збої зв’язку обмежений.`,
          probableCause: isEn
            ? 'LittleFS partition mount error, sudden power interruption, or ESP32 flash wear.'
            : 'Збій ініціалізації розділу LittleFS, аварійне знеструмлення або зношення флешпам’яті ESP32.',
          recommendedAction: isEn
            ? 'Inspect LittleFS status and verify stable receiver power supply during scheduled maintenance.'
            : 'Перевірте стан енергонезалежної пам’яті LittleFS та стабільність живлення приймача.',
          messageIds: [
            'tech_diag_flash_not_ready_fact',
            'tech_diag_flash_not_ready_cause',
            'tech_diag_flash_not_ready_action',
          ],
          lang,
        })
      );
    }

    if (dp.periodFlashDeltas.flashCorrupt > 0) {
      findings.push(
        makeFinding({
          id: `vtd_flash_corrupt_${rx.receiverId}`,
          code: 'receiver_flash_corrupt',
          priority: 'critical',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `New corrupt LittleFS records detected (${rx.receiverId})`
            : `Нові пошкоджені записи в пам’яті LittleFS (${rx.receiverId})`,
          confirmedFact: isEn
            ? `flash_corrupt increased by +${dp.periodFlashDeltas.flashCorrupt} in the active period (boot-aware); protection against buffered data loss is limited.`
            : `За активний період виявлено ${ukFormatCount(
                dp.periodFlashDeltas.flashCorrupt,
                'новий пошкоджений запис',
                'нові пошкоджені записи',
                'нових пошкоджених записів'
              )} у пам’яті LittleFS — захист від втрати накопичених даних обмежений.`,
          probableCause: isEn
            ? 'Sudden power loss during flash write, power brownout, or degraded flash memory blocks.'
            : 'Раптове вимкнення живлення під час запису у пам’ять, просідання напруги або дефектні сектори флешпам’яті.',
          recommendedAction: isEn
            ? 'Inspect LittleFS status and check the 5V power supply stability.'
            : 'Перевірте стан LittleFS та стабільність блока живлення приймача.',
          messageIds: [
            'tech_diag_flash_corrupt_fact',
            'tech_diag_flash_corrupt_cause',
            'tech_diag_flash_corrupt_action',
          ],
          lang,
        })
      );
    }

    if (dp.periodFlashDeltas.flashErrors > 0) {
      findings.push(
        makeFinding({
          id: `vtd_flash_errors_${rx.receiverId}`,
          code: 'receiver_flash_errors',
          priority: 'attention',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `New LittleFS read/write errors (${rx.receiverId})`
            : `Нові помилки пам’яті LittleFS (${rx.receiverId})`,
          confirmedFact: isEn
            ? `flash_errors increased by +${dp.periodFlashDeltas.flashErrors} in the active period; protection against buffered data loss may be limited.`
            : `За активний період зафіксовано ${ukFormatCount(
                dp.periodFlashDeltas.flashErrors,
                'нову помилку',
                'нові помилки',
                'нових помилок'
              )} читання та запису пам’яті LittleFS — захист від втрати накопичених даних може бути обмежений.`,
          probableCause: isEn
            ? 'Brief power dip during flash operations or flash memory wear.'
            : 'Короткочасне просідання живлення під час запису або зношення флешпам’яті.',
          recommendedAction: isEn
            ? 'Check LittleFS status and monitor whether the error counter keeps growing.'
            : 'Перевірте стан LittleFS та проконтролюйте, чи не зростає лічильник помилок надалі.',
          messageIds: [
            'tech_diag_flash_errors_fact',
            'tech_diag_flash_errors_cause',
            'tech_diag_flash_errors_action',
          ],
          lang,
        })
      );
    }

    // 3c. Clock Synchronization Error (strictly using existing receiver_clock_invalid alert thresholds >5m / >20m)
    const clockAlert = findAlert('receiver_clock_invalid', rx.receiverId);
    if (clockAlert) {
      const durMin = Math.round(dp.clockInvalidDurationMinutes ?? 0);
      const priority: TechnicalDiagnosticPriority =
        clockAlert.severity === 'critical' ? 'critical' : 'attention';

      findings.push(
        makeFinding({
          id: `vtd_clock_invalid_${rx.receiverId}`,
          code: 'receiver_clock_invalid',
          priority,
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: true,
          title: isEn
            ? `Receiver clock not synchronized (${rx.receiverId})`
            : `Помилка синхронізації часу приймача (${rx.receiverId})`,
          confirmedFact: isEn
            ? `Receiver ${rx.receiverId} has reported clock_valid = false for ~${durMin} min — timestamp reliability may be limited.`
            : `Годинник приймача ${rx.receiverId} не синхронізований уже близько ${durMin} хв (clock_valid = false) — достовірність часових позначок може бути обмежена.`,
          probableCause: isEn
            ? 'No NTP server reachability, internet restriction, or delayed time sync after reboot.'
            : 'Відсутність доступу до NTP-сервера точного часу, обмеження мережі або затримка синхронізації після перезапуску.',
          recommendedAction: isEn
            ? 'Verify internet access for NTP synchronization. Packets with unknown measurement time are excluded from current irrigation recommendations.'
            : 'Перевірте доступ приймача до Інтернету для синхронізації часу; пакети з невідомим часом вимірювання не використовуються для актуальних рекомендацій щодо поливу.',
          messageIds: [
            'tech_diag_clock_invalid_fact',
            'tech_diag_clock_invalid_cause',
            'tech_diag_clock_invalid_action',
          ],
          lang,
        })
      );
    }

    // 3d. Buffer Overflow (dropped_packets delta > 0) & Queue / Flash Accumulation (strictly using existing alerts — short-term small queue is NEVER a fault!)
    const overflowAlert = findAlert('receiver_buffer_overflow_loss', rx.receiverId);
    if (overflowAlert) {
      findings.push(
        makeFinding({
          id: `vtd_buffer_overflow_${rx.receiverId}`,
          code: 'receiver_buffer_overflow',
          priority: 'critical',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: true,
          title: isEn
            ? `Buffer overflow — packets dropped (${rx.receiverId})`
            : `Переповнення буфера приймача (${rx.receiverId})`,
          confirmedFact: isEn
            ? `Receiver ${rx.receiverId} dropped ${rx.periodDeltas.droppedPackets} ${rx.periodDeltas.droppedPackets === 1 ? 'packet' : 'packets'} during the period (current queue: ${rx.queueSize ?? '—'}/${rx.queueCapacity ?? '—'}).`
            : `За період приймач ${rx.receiverId} відкинув ${ukFormatCount(
                rx.periodDeltas.droppedPackets,
                'пакет',
                'пакети',
                'пакетів'
              )} через переповнення буфера (поточна черга: ${rx.queueSize ?? '—'}/${rx.queueCapacity ?? '—'}).`,
          probableCause: isEn
            ? 'Prolonged inability to upload measurements to Google Sheets exceeded buffer capacity.'
            : 'Тривала відсутність передавання даних до Google Таблиці перевищила місткість буфера.',
          recommendedAction: isEn
            ? 'Restore receiver internet connectivity immediately and verify upload logs.'
            : 'Невідкладно відновіть інтернет-з’єднання приймача та перевірте стан передавання даних.',
          messageIds: [
            'tech_diag_buffer_overflow_fact',
            'tech_diag_buffer_overflow_cause',
            'tech_diag_buffer_overflow_action',
          ],
          lang,
        })
      );
    }

    const queueAlert = findAlert('receiver_queue_accumulating', rx.receiverId);
    if (queueAlert) {
      const priority: TechnicalDiagnosticPriority =
        queueAlert.severity === 'critical' ? 'critical' : 'attention';
      const pctText = rx.queueFillPct !== null ? `${Math.round(rx.queueFillPct)}%` : '—';
      const queueDetailsEn = [
        pctText !== '—' ? pctText : null,
        dp.flashPending !== null
          ? `${dp.flashPending} ${dp.flashPending === 1 ? 'packet' : 'packets'} in LittleFS`
          : null,
      ].filter(Boolean);
      const queueDetailsUk = [
        pctText !== '—' ? pctText : null,
        dp.flashPending !== null
          ? `з них ${ukFormatCount(dp.flashPending, 'пакет', 'пакети', 'пакетів')} у LittleFS`
          : null,
      ].filter(Boolean);
      const queueCountTextUk =
        rx.queueSize !== null
          ? ukFormatCount(rx.queueSize, 'пакет', 'пакети', 'пакетів')
          : '—';
      const reserveStr = formatReserveDuration(dp.reserve.reserveMinutes, isEn);
      const reserveText =
        dp.reserve.reserveMinutes !== null
          ? isEn
            ? ` Estimated buffering reserve during internet outage: ~${reserveStr} (not power backup).`
            : ` Орієнтовний резерв буферного накопичення без Інтернету: близько ${reserveStr} (не є резервом електроживлення).`
          : '';

      findings.push(
        makeFinding({
          id: `vtd_queue_accum_${rx.receiverId}`,
          code: 'receiver_queue_accumulating',
          priority,
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: priority === 'critical',
          title: isEn
            ? `Packet backlog accumulating in buffer (${rx.receiverId})`
            : `Накопичення пакетів у буфері приймача (${rx.receiverId})`,
          confirmedFact: isEn
            ? `Queue holds ${rx.queueSize ?? '—'}${rx.queueCapacity !== null ? ` of ${rx.queueCapacity}` : ''} packets${queueDetailsEn.length > 0 ? ` (${queueDetailsEn.join(', ')})` : ''}.${reserveText}`
            : `У черзі приймача накопичено ${queueCountTextUk}${rx.queueCapacity !== null ? ` із ${rx.queueCapacity}` : ''}${queueDetailsUk.length > 0 ? ` (${queueDetailsUk.join(', ')})` : ''}.${reserveText}`,
          probableCause: isEn
            ? 'Unstable internet connection, temporary Google Sheets write errors, or slow upload response.'
            : 'Нестабільне інтернет-з’єднання, тимчасові помилки запису в Google Таблицю або затримка відповіді сервера.',
          recommendedAction: isEn
            ? 'Check Wi-Fi signal and internet access on the receiver so buffered packets can drain.'
            : 'Перевірте рівень Wi-Fi та доступ приймача до Інтернету, щоб накопичені пакети передалися до таблиці.',
          messageIds: [
            'tech_diag_queue_accumulating_fact',
            'tech_diag_queue_accumulating_cause',
            'tech_diag_queue_accumulating_action',
          ],
          lang,
        })
      );
    }

    const flashUsageAlert = findAlert('receiver_flash_usage_high', rx.receiverId);
    if (flashUsageAlert) {
      const priority: TechnicalDiagnosticPriority =
        flashUsageAlert.severity === 'critical' ? 'critical' : 'attention';
      const pctText = dp.flashFillPct !== null ? `${Math.round(dp.flashFillPct)}%` : '—';
      const reserveStr = formatReserveDuration(dp.reserve.reserveMinutes, isEn);
      const pendingFlashUk =
        dp.flashPending !== null
          ? ukFormatCount(dp.flashPending, 'пакет', 'пакети', 'пакетів')
          : '—';

      findings.push(
        makeFinding({
          id: `vtd_flash_usage_${rx.receiverId}`,
          code: 'receiver_flash_usage_high',
          priority,
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: priority === 'critical',
          title: isEn
            ? `High LittleFS storage utilization (${rx.receiverId})`
            : `Високе заповнення пам’яті LittleFS (${rx.receiverId})`,
          confirmedFact: isEn
            ? `LittleFS storage is ${pctText} full (${dp.flashPending ?? '—'} pending packets; estimated buffering reserve: ${reserveStr}).`
            : `Енергонезалежна пам’ять LittleFS заповнена на ${pctText} (у буфері ${pendingFlashUk}; орієнтовний резерв накопичення: ${reserveStr}).`,
          probableCause: isEn
            ? 'Prolonged offline accumulation without upload to Google Sheets.'
            : 'Тривале накопичення пакетів без можливості передавання в Google Таблицю.',
          recommendedAction: isEn
            ? 'Restore receiver internet connectivity so stored LittleFS packets can be uploaded.'
            : 'Відновіть інтернет-з’єднання приймача, щоб звільнити енергонезалежну пам’ять після передавання даних.',
          messageIds: [
            'tech_diag_flash_usage_high_fact',
            'tech_diag_flash_usage_high_cause',
            'tech_diag_flash_usage_high_action',
          ],
          lang,
        })
      );
    }

    // 3e. Upload Errors & Frequent Reboots (from existing alerts)
    const uploadAlert = findAlert('receiver_upload_errors', rx.receiverId);
    if (uploadAlert && rx.heartbeatStatus !== 'offline') {
      findings.push(
        makeFinding({
          id: `vtd_upload_err_${rx.receiverId}`,
          code: 'receiver_upload_errors',
          priority: 'attention',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `Data upload errors on receiver ${rx.receiverId}`
            : `Помилки передавання даних (${rx.receiverId})`,
          confirmedFact: isEn
            ? `${rx.periodDeltas.uploadErrors} upload ${rx.periodDeltas.uploadErrors === 1 ? 'error' : 'errors'} recorded in the period${
                rx.lastHttpCode !== null ? ` (last HTTP ${rx.lastHttpCode})` : ''
              }.`
            : `За період зафіксовано ${ukFormatCount(
                rx.periodDeltas.uploadErrors,
                'помилку',
                'помилки',
                'помилок'
              )} передавання даних${
                rx.lastHttpCode !== null ? ` (останній код HTTP ${rx.lastHttpCode})` : ''
              }.`,
          probableCause: isEn
            ? 'Temporary internet instability, Wi-Fi interference, or Google Apps Script rate limit.'
            : 'Тимчасова нестабільність інтернет-каналу, завади Wi-Fi або обмеження відповіді Google Apps Script.',
          recommendedAction: isEn
            ? 'Monitor Wi-Fi quality and verify that the upload queue drains properly.'
            : 'Проконтролюйте якість Wi-Fi та своєчасне розвантаження буфера приймача.',
          messageIds: [
            'tech_diag_upload_errors_fact',
            'tech_diag_upload_errors_cause',
            'tech_diag_upload_errors_action',
          ],
          lang,
        })
      );
    }

    const rebootAlert = findAlert('receiver_frequent_reboots', rx.receiverId);
    if (rebootAlert) {
      const reason = rx.resetReasonText || rx.resetReason;
      findings.push(
        makeFinding({
          id: `vtd_reboots_${rx.receiverId}`,
          code: 'receiver_frequent_reboots',
          priority: rebootAlert.severity === 'critical' ? 'critical' : 'attention',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `Frequent receiver restarts (${rx.receiverId})`
            : `Часті перезапуски приймача (${rx.receiverId})`,
          confirmedFact: isEn
            ? `${rx.periodDeltas.rebootCount} ${rx.periodDeltas.rebootCount === 1 ? 'restart' : 'restarts'} detected in the period (uptime: ${formatUptime(
                rx.uptimeSec,
                true
              )}${reason ? `, last reset reason: ${reason}` : ''}).`
            : `За період зафіксовано ${ukFormatCount(
                rx.periodDeltas.rebootCount,
                'перезапуск',
                'перезапуски',
                'перезапусків'
              )} (час безперервної роботи: ${formatUptime(
                rx.uptimeSec,
                false
              )}${reason ? `, причина останнього перезапуску: ${reason}` : ''}).`,
          probableCause: isEn
            ? 'Unstable 5 V power supply, brownout events, watchdog resets, or low ESP32 heap memory.'
            : 'Нестабільне електроживлення 5 В, просідання напруги, спрацювання сторожового таймера або нестача оперативної пам’яті ESP32.',
          recommendedAction: isEn
            ? 'Inspect the power adapter, cable connections, and ESP32 free heap trend.'
            : 'Перевірте блок живлення, контакти кабелю та динаміку вільної пам’яті ESP32.',
          messageIds: [
            'tech_diag_frequent_reboots_fact',
            'tech_diag_frequent_reboots_cause',
            'tech_diag_frequent_reboots_action',
          ],
          lang,
        })
      );
    }

    // 3f. Weak Wi-Fi Signal (strictly using existing classifyWifiQuality grade)
    if (
      rx.wifiRssi !== null &&
      (rx.wifiQuality === 'weak' || rx.wifiQuality === 'critical')
    ) {
      findings.push(
        makeFinding({
          id: `vtd_wifi_weak_${rx.receiverId}`,
          code: 'receiver_wifi_weak',
          priority: 'attention',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          title: isEn
            ? `Weak Wi-Fi signal on receiver ${rx.receiverId}`
            : `Слабкий сигнал Wi-Fi приймача ${rx.receiverId}`,
          confirmedFact: isEn
            ? `Current Wi-Fi RSSI is ${rx.wifiRssi} dBm (${rx.wifiQuality}).`
            : `Поточний рівень сигналу Wi-Fi становить ${rx.wifiRssi} dBm.`,
          probableCause: isEn
            ? 'Distance from the router or physical obstructions shielding the Wi-Fi antenna.'
            : 'Значна відстань до маршрутизатора або екранування сигналу стінами та конструкціями.',
          recommendedAction: isEn
            ? 'Improve receiver placement or Wi-Fi router coverage to prevent upload delays.'
            : 'Поліпшіть розташування приймача або маршрутизатора для стабільного передавання даних.',
          messageIds: [
            'tech_diag_wifi_weak_fact',
            'tech_diag_wifi_weak_cause',
            'tech_diag_wifi_weak_action',
          ],
          lang,
        })
      );
    }

    // v7.5 Wi-Fi event telemetry: counters since boot, increments only with a known baseline.
    const network = rx.wifiNetwork;
    if (network && ((network.periodDisconnects ?? 0) > 0 || (network.periodReconnects ?? 0) > 0 ||
      (network.periodBssidChanges ?? 0) > 0 || network.events.some(e => e.identityChanged))) {
      const counts = [network.periodDisconnects, network.periodReconnects, network.periodBssidChanges]
        .map(v => v === null ? (isEn ? 'unknown' : 'невідомо') : String(v));
      findings.push(makeFinding({
        id: `vtd_wifi_events_${rx.receiverId}`,
        code: 'receiver_wifi_events',
        priority: 'attention',
        targetType: 'receiver',
        targetId: rx.receiverId,
        targetLabel: rx.receiverId,
        affectsAgronomicReliability: false,
        title: isEn ? 'Wi-Fi network events' : 'Мережеві події Wi-Fi',
        confirmedFact: isEn
          ? `Observed period increments: disconnects ${counts[0]}, reconnects ${counts[1]}, BSSID changes ${counts[2]}. Last reported disconnect reason code: ${network.lastDisconnectReason ?? 'unknown'}. Events are reported at heartbeat time.`
          : `За період виявлено: роз’єднань ${counts[0]}, перепідключень ${counts[1]}, змін BSSID ${counts[2]}. Код останнього роз’єднання: ${network.lastDisconnectReason ?? 'невідомо'}. Події зафіксовано за часом Heartbeat.`,
        probableCause: isEn
          ? 'Access point changes, radio interference, authentication or router instability are possible; the counters do not identify the root cause.'
          : 'Можливі перемикання точки доступу, перешкоди, помилки автентифікації чи нестабільність роутера. Лічильники не доводять першопричину.',
        recommendedAction: isEn
          ? 'Compare BSSID history, RSSI and packet delivery delays; distinguish a Wi-Fi link outage from upstream internet loss.'
          : 'Зіставте історію BSSID, RSSI та затримки доставки пакетів. Відокремте розрив Wi-Fi від зникнення інтернету.',
        messageIds: [], // Dynamic text, no prerecorded fragments available.
        lang,
      }));
    }

    // 3g. Confirmed Recovery After Outage / Reboot (strictly confirmed telemetry; NEVER claim all data saved unconditionally!)
    const hasRecoveredFlash = dp.periodFlashDeltas.flashRecovered > 0;
    const hasCatchupUpload =
      dp.deliveryDelay.hasData &&
      dp.deliveryDelay.delayedOver60sCount > 0 &&
      (rx.queueSize === null || rx.queueSize <= 2) &&
      (dp.deliveryDelay.latestDelaySec === null || dp.deliveryDelay.latestDelaySec <= 60);
    const hasLoraRecovery = rx.periodDeltas.loraRecoveries > 0 && rx.loraStatusOk !== false;

    if (
      rx.heartbeatStatus === 'fresh' &&
      (hasRecoveredFlash || hasCatchupUpload || hasLoraRecovery)
    ) {
      const recoveryDetailsUk: string[] = [];
      const recoveryDetailsEn: string[] = [];

      if (hasRecoveredFlash) {
        recoveryDetailsUk.push(
          `відновлено ${dp.periodFlashDeltas.flashRecovered} ${ukPlural(
            dp.periodFlashDeltas.flashRecovered,
            'запис',
            'записи',
            'записів'
          )} із LittleFS після перезапуску`
        );
        recoveryDetailsEn.push(
          `recovered ${dp.periodFlashDeltas.flashRecovered} record(s) from LittleFS after restart`
        );
      }
      if (hasCatchupUpload) {
        const maxDel = formatDelaySeconds(dp.deliveryDelay.maxDelaySec, false);
        const maxDelEn = formatDelaySeconds(dp.deliveryDelay.maxDelaySec, true);
        recoveryDetailsUk.push(
          `дозавантажено ${ukFormatCount(
            dp.deliveryDelay.delayedOver60sCount,
            'буферизований пакет',
            'буферизовані пакети',
            'буферизованих пакетів'
          )} (макс. затримка ${maxDel}, поточна черга: ${ukFormatCount(
            rx.queueSize ?? 0,
            'пакет',
            'пакети',
            'пакетів'
          )})`
        );
        recoveryDetailsEn.push(
          `uploaded ${dp.deliveryDelay.delayedOver60sCount} buffered ${
            dp.deliveryDelay.delayedOver60sCount === 1 ? 'packet' : 'packets'
          } (max delay ${maxDelEn}, current queue: ${rx.queueSize ?? 0})`
        );
      }
      if (hasLoraRecovery) {
        recoveryDetailsUk.push(
          `виконано ${ukFormatCount(
            rx.periodDeltas.loraRecoveries,
            'відновлення',
            'відновлення',
            'відновлень'
          )} модуля LoRa`
        );
        recoveryDetailsEn.push(
          `completed ${rx.periodDeltas.loraRecoveries} LoRa recovery ${
            rx.periodDeltas.loraRecoveries === 1 ? 'cycle' : 'cycles'
          }`
        );
      }

      const hasKnownLossOrUncertainty =
        rx.periodDeltas.droppedPackets > 0 ||
        dp.periodFlashDeltas.flashCorrupt > 0 ||
        dp.periodFlashDeltas.flashErrors > 0 ||
        dp.timeQuality.unknownCount > 0 ||
        (rx.queueSize ?? 0) > 0;

      const completenessDisclaimerUk = hasKnownLossOrUncertainty
        ? 'Повне збереження всіх вимірювань не підтверджено через зафіксовані втрати або залишок у черзі.'
        : 'За підтвердженою телеметрією приймача відкинутих пакетів у буфері за період не зафіксовано (оцінка обмежується даними приймача).';
      const completenessDisclaimerEn = hasKnownLossOrUncertainty
        ? 'Full data preservation is not guaranteed due to recorded drops, corrupt records, or remaining queue items.'
        : 'No buffer drops were recorded by the receiver during this period (completeness is bounded to confirmed receiver telemetry).';

      findings.push(
        makeFinding({
          id: `vtd_recovery_${rx.receiverId}`,
          code: 'receiver_recovery_confirmed',
          priority: 'info',
          targetType: 'receiver',
          targetId: rx.receiverId,
          targetLabel: rx.receiverId,
          affectsAgronomicReliability: false,
          isRecovery: true,
          title: isEn
            ? `Confirmed recovery on receiver ${rx.receiverId}`
            : `Підтверджене відновлення роботи приймача ${rx.receiverId}`,
          confirmedFact: isEn
            ? `Receiver ${rx.receiverId} is back online: ${recoveryDetailsEn.join('; ')}. ${completenessDisclaimerEn}`
            : `Зв’язок із приймачем ${rx.receiverId} актуальний: ${recoveryDetailsUk.join('; ')}. ${completenessDisclaimerUk}`,
          probableCause: null,
          recommendedAction: null,
          messageIds: [
            'tech_diag_recovery_confirmed_fact',
            'tech_diag_recovery_confirmed_note',
          ],
          lang,
        })
      );
    }
  }

  // 4. Analyze Individual Stations (from detailed DiagnosticsDataset if available, else live snapshots)
  if (stations.length > 0) {
    for (const st of stations) {
      const friendlyLabel = resolveFriendlyStationLabel(st.sensorKey, st.label, snapshotByKey);

      // 4a. Local Station Offline (SUPPRESSED if all stations went offline together due to common cause!)
      if (st.isOffline && !allStationsOfflineSimultaneously) {
        const lastSeenText = st.lastMeasurementDateStr
          ? `${st.lastMeasurementDateStr} (${formatAgeMinutes(st.lastMeasurementAgeMinutes, isEn)})`
          : formatAgeMinutes(st.lastMeasurementAgeMinutes, isEn);

        const peerContextUk = anyReceiverOnline
          ? 'Приймач та інші станції при цьому працюють у штатному режимі.'
          : totalMonitoredStations > 1 && offlineStationKeys.size < totalMonitoredStations
            ? 'Інші станції господарства продовжують передавати дані.'
            : '';
        const peerContextEn = anyReceiverOnline
          ? 'The receiver and other stations continue operating normally.'
          : totalMonitoredStations > 1 && offlineStationKeys.size < totalMonitoredStations
            ? 'Other farm stations continue transmitting data.'
            : '';

        findings.push(
          makeFinding({
            id: `vtd_st_offline_${st.sensorKey}`,
            code: 'station_offline_local',
            priority: anyReceiverOffline ? 'attention' : 'critical',
            targetType: 'station',
            targetId: st.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: true,
            title: isEn
              ? `Station not transmitting data: ${friendlyLabel}`
              : `Станція не передає дані: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `No new packets from ${friendlyLabel} (last measurement: ${lastSeenText}). ${peerContextEn}`.trim()
              : `Відсутні свіжі вимірювання від ${friendlyLabel} (останній пакет: ${lastSeenText}). ${peerContextUk}`.trim(),
            probableCause: isEn
              ? 'Local station issue: depleted sensor battery, damaged/shifted antenna, or local radio obstruction.'
              : 'Локальна проблема конкретної станції: розряд або відсутність живлення датчика, пошкодження антени чи локальні умови радіозв’язку.',
            recommendedAction: isEn
              ? 'Check the sensor power supply, antenna, and local radio link conditions.'
              : 'Перевірте живлення датчика, антену та умови радіозв’язку.',
            messageIds: [
              'tech_diag_station_offline_fact',
              'tech_diag_station_offline_cause',
              'tech_diag_station_offline_action',
            ],
            lang,
          })
        );
        addReliabilityNote(
          st.sensorKey,
          isEn
            ? 'Station is currently offline — moisture readings are unavailable.'
            : 'Станція не передає свіжі дані — актуальна оцінка вологості недоступна.'
        );
      }

      // 4b. Radio Degradation — strictly via existing `station_radio_degraded` alert AND >= 2 packets (NEVER from 1 isolated weak reading!)
      const radioAlert = findAlert('station_radio_degraded', st.sensorKey);
      if (radioAlert && st.hasRadioMetrics && st.packetCountInPeriod >= 2) {
        const dynamicTrendUk =
          st.currentRssi !== null && st.avgRssi !== null && st.currentRssi < st.avgRssi - 4
            ? ' із тенденцією до подальшого ослаблення'
            : '';
        const dynamicTrendEn =
          st.currentRssi !== null && st.avgRssi !== null && st.currentRssi < st.avgRssi - 4
            ? ' with a downward trend'
            : '';
        const lossPartUk =
          st.estimatedLossPct !== null && st.estimatedLossPct > 0
            ? `, орієнтовні пропуски ~${st.estimatedLossPct}%`
            : '';
        const lossPartEn =
          st.estimatedLossPct !== null && st.estimatedLossPct > 0
            ? `, approx. missed packets ~${st.estimatedLossPct}%`
            : '';

        const avgRssiStr =
          st.avgRssi !== null
            ? formatLocalizedDecimal(st.avgRssi, lang, Number.isInteger(st.avgRssi) ? 0 : 1)
            : '—';
        const minRssiStr =
          st.minRssi !== null
            ? formatLocalizedDecimal(st.minRssi, lang, Number.isInteger(st.minRssi) ? 0 : 1)
            : '—';
        const avgSnrStr =
          st.avgSnr !== null ? formatLocalizedDecimal(st.avgSnr, lang, 1) : '—';
        const minSnrStr =
          st.minSnr !== null ? formatLocalizedDecimal(st.minSnr, lang, 1) : '—';

        findings.push(
          makeFinding({
            id: `vtd_st_radio_${st.sensorKey}`,
            code: 'station_radio_degraded',
            priority: radioAlert.severity === 'critical' ? 'critical' : 'attention',
            targetType: 'station',
            targetId: st.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: radioAlert.severity === 'critical',
            title: isEn
              ? `Degraded LoRa radio link: ${friendlyLabel}`
              : `Погіршення радіозв’язку: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `Across ${st.packetCountInPeriod} packets: avg RSSI ${avgRssiStr} dBm (min ${minRssiStr} dBm), avg SNR ${avgSnrStr} dB (min ${minSnrStr} dB)${dynamicTrendEn}${lossPartEn}.`
              : `За ${ukFormatCount(st.packetCountInPeriod, 'пакет', 'пакети', 'пакетів')}: середній RSSI ${avgRssiStr} dBm (мін. ${minRssiStr} dBm), середній SNR ${avgSnrStr} dB (мін. ${minSnrStr} dB)${dynamicTrendUk}${lossPartUk}.`,
            probableCause: isEn
              ? 'Signal attenuation by growing canopy, antenna tilt, moisture in connector, or local RF interference.'
              : 'Послаблення сигналу через ріст рослинності, нахил антени, вологу в роз’ємі або локальні радіоперешкоди.',
            recommendedAction: isEn
              ? 'Inspect the station antenna orientation, mounting height, and line-of-sight toward the receiver.'
              : 'Перевірте антену датчика, висоту її встановлення та відсутність перешкод у напрямку приймача.',
            messageIds: [
              'tech_diag_radio_degraded_fact',
              'tech_diag_radio_degraded_cause',
              'tech_diag_radio_degraded_action',
            ],
            lang,
          })
        );
        addReliabilityNote(
          st.sensorKey,
          isEn
            ? `Unstable LoRa radio link (avg RSSI ${avgRssiStr} dBm, SNR ${avgSnrStr} dB).`
            : `Нестабільний радіозв’язок LoRa (середній RSSI ${avgRssiStr} dBm, SNR ${avgSnrStr} dB).`
        );
      }

      // 4c. Low / Critical Battery — strictly existing corrected evaluation; NEVER forecast time-to-empty!
      if (st.battery.status === 'critical' || st.battery.status === 'low') {
        const isCritical = st.battery.status === 'critical';
        const voltText =
          st.battery.correctedVoltage !== null
            ? `${formatLocalizedDecimal(st.battery.correctedVoltage, lang, 2)} ${isEn ? 'V' : 'В'}`
            : null;
        const pctText = st.battery.percent !== null ? `${st.battery.percent}%` : null;
        const batteryMetricText = [pctText, voltText].filter(Boolean).join(' / ');

        findings.push(
          makeFinding({
            id: `vtd_st_batt_${st.sensorKey}`,
            code: isCritical ? 'station_battery_critical' : 'station_battery_low',
            priority: isCritical ? 'critical' : 'attention',
            targetType: 'station',
            targetId: st.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: isCritical,
            title: isEn
              ? `${isCritical ? 'Critically low' : 'Low'} battery: ${friendlyLabel}`
              : `${isCritical ? 'Критично низький' : 'Низький'} заряд акумулятора: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `Corrected battery reading for ${friendlyLabel} is ${batteryMetricText || 'below threshold'}.`
              : `Скоригований показник акумулятора станції ${friendlyLabel} становить ${batteryMetricText || 'нижче порогу'}.`,
            probableCause: isEn
              ? 'Battery depletion during operation or insufficient solar/charging recovery.'
              : 'Вичерпання ресурсу заряду під час роботи або недостатнє підзаряджання акумулятора.',
            recommendedAction: isEn
              ? isCritical
                ? 'Service or recharge/replace the station battery promptly to avoid losing readings.'
                : 'Schedule routine battery recharging or inspection for this station.'
              : isCritical
                ? 'Заплануйте невідкладне обслуговування та заряджання або заміну акумулятора станції.'
                : 'Заплануйте планове обслуговування та підзаряджання акумулятора цієї станції.',
            messageIds: isCritical
              ? [
                  'tech_diag_battery_critical_fact',
                  'tech_diag_battery_critical_cause',
                  'tech_diag_battery_critical_action',
                ]
              : [
                  'tech_diag_battery_low_fact',
                  'tech_diag_battery_low_cause',
                  'tech_diag_battery_low_action',
                ],
            lang,
          })
        );
        if (isCritical) {
          addReliabilityNote(
            st.sensorKey,
            isEn
              ? `Critically low battery (${batteryMetricText}) — risk of sudden telemetry loss.`
              : `Критично низький заряд акумулятора (${batteryMetricText}) — можливе припинення передавання даних.`
          );
        }
      }

      // 4d. Unknown Time Quality Packets Excluded (RX v7.4)
      if (st.unknownTimePacketCount > 0) {
        findings.push(
          makeFinding({
            id: `vtd_st_unknown_ts_${st.sensorKey}`,
            code: 'station_unknown_time_excluded',
            priority: 'attention',
            targetType: 'station',
            targetId: st.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: true,
            title: isEn
              ? `Packets with unknown timestamp excluded: ${friendlyLabel}`
              : `Виключено пакети з невідомим часом: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `${st.unknownTimePacketCount} packet(s) from ${friendlyLabel} had time_quality = unknown and were excluded from live moisture and irrigation calculations.`
              : `Для станції ${friendlyLabel} виявлено ${st.unknownTimePacketCount} ${ukPlural(
                  st.unknownTimePacketCount,
                  'пакет',
                  'пакети',
                  'пакетів'
                )} із time_quality = unknown — ці записи виключено з актуальних рекомендацій щодо поливу.`,
            probableCause: isEn
              ? 'Receiver clock was not synchronized when these packets were received.'
              : 'Годинник приймача не був синхронізований у момент приймання цих пакетів.',
            recommendedAction: isEn
              ? 'Check receiver time synchronization so new measurements receive verified timestamps.'
              : 'Перевірте синхронізацію годинника приймача для збереження достовірності часових позначок.',
            messageIds: [
              'tech_diag_unknown_time_excluded_fact',
              'tech_diag_unknown_time_excluded_action',
            ],
            lang,
          })
        );
        addReliabilityNote(
          st.sensorKey,
          isEn
            ? `Excluded ${st.unknownTimePacketCount} packet(s) with unknown measurement time from live recommendations.`
            : `Виключено ${st.unknownTimePacketCount} ${ukPlural(
                st.unknownTimePacketCount,
                'пакет',
                'пакети',
                'пакетів'
              )} із невідомим часом вимірювання з актуальних рекомендацій.`
        );
      }

      // 4e. Sensor Air Contact / Out-of-Range (from live dashboard snapshot if available)
      const liveSnap = snapshotByKey.get(st.sensorKey);
      if (
        liveSnap &&
        !st.isOffline &&
        (liveSnap.evaluation.state === 'AIR' || liveSnap.evaluation.state === 'OUT_OF_RANGE')
      ) {
        const isAir = liveSnap.evaluation.state === 'AIR';
        findings.push(
          makeFinding({
            id: `vtd_st_probe_${st.sensorKey}`,
            code: 'station_sensor_fault',
            priority: 'critical',
            targetType: 'station',
            targetId: st.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: true,
            title: isEn
              ? `${isAir ? 'Sensor air contact' : 'Signal out of range'}: ${friendlyLabel}`
              : `${isAir ? 'Контакт сенсора з повітрям' : 'Сигнал поза діапазоном'}: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `${friendlyLabel} reports ${isAir ? 'air contact' : 'an out-of-range raw value'}, making soil moisture assessment unavailable.`
              : `Станція ${friendlyLabel} передає ${isAir ? 'ознаку контакту з повітрям' : 'сигнал поза робочим діапазоном'}, тому оцінка вологості недоступна.`,
            probableCause: isEn
              ? isAir
                ? 'Loose soil contact around the probe or probe pulled out of the root zone.'
                : 'Cable damage, wet connector, or probe calibration/hardware fault.'
              : isAir
                ? 'Нещільний контакт зонда з ґрунтом або витягування датчика з кореневої зони.'
                : 'Пошкодження кабелю, окиснення роз’єму або збій самого сенсора.',
            recommendedAction: isEn
              ? 'Inspect probe seating in soil, wiring, and connectors.'
              : 'Перевірте щільність встановлення зонда в ґрунті, кабель і роз’єми.',
            messageIds: [
              'tech_diag_station_sensor_fault_fact',
              'tech_diag_station_sensor_fault_cause',
              'tech_diag_station_sensor_fault_action',
            ],
            lang,
          })
        );
      }
    }
  } else if (stationSnapshots.length > 0) {
    // Fallback when DiagnosticsDataset has NOT been loaded/cached yet (zero extra Google Sheets queries!)
    // Use ONLY already-loaded live dashboard state — never fabricate radio/receiver/LittleFS metrics.
    for (const snap of stationSnapshots) {
      const friendlyLabel = `${snap.title} (${snap.sensorSubtitle})`;

      if ((snap.isOffline || snap.decision.code === 'offline') && !allStationsOfflineSimultaneously) {
        findings.push(
          makeFinding({
            id: `vtd_live_offline_${snap.sensorKey}`,
            code: 'station_offline_local',
            priority: 'critical',
            targetType: 'station',
            targetId: snap.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: true,
            title: isEn
              ? `Station not transmitting data: ${friendlyLabel}`
              : `Станція не передає дані: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `${friendlyLabel} has no fresh measurement on the dashboard while other farm stations remain online.`
              : `Станція ${friendlyLabel} не передає актуальні вимірювання, тоді як інші станції працюють.`,
            probableCause: isEn
              ? 'Local station issue: sensor battery, antenna, or local radio conditions.'
              : 'Локальна проблема станції: живлення датчика, антена або умови радіозв’язку.',
            recommendedAction: isEn
              ? 'Check sensor power, antenna, and radio link conditions.'
              : 'Перевірте живлення датчика, антену та умови радіозв’язку.',
            messageIds: [
              'tech_diag_station_offline_fact',
              'tech_diag_station_offline_cause',
              'tech_diag_station_offline_action',
            ],
            lang,
          })
        );
      } else if (snap.evaluation.state === 'AIR' || snap.evaluation.state === 'OUT_OF_RANGE') {
        const isAir = snap.evaluation.state === 'AIR';
        findings.push(
          makeFinding({
            id: `vtd_live_probe_${snap.sensorKey}`,
            code: 'station_sensor_fault',
            priority: 'critical',
            targetType: 'station',
            targetId: snap.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: true,
            title: isEn
              ? `${isAir ? 'Sensor air contact' : 'Signal out of range'}: ${friendlyLabel}`
              : `${isAir ? 'Контакт сенсора з повітрям' : 'Сигнал поза діапазоном'}: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `${friendlyLabel} reports ${isAir ? 'air contact' : 'an out-of-range reading'}.`
              : `Станція ${friendlyLabel} передає ${isAir ? 'контакт із повітрям' : 'сигнал поза робочим діапазоном'}.`,
            probableCause: isEn
              ? 'Loose soil seating, cable damage, or connector issue.'
              : 'Порушення контакту зонда з ґрунтом, пошкодження кабелю або збій роз’єму.',
            recommendedAction: isEn
              ? 'Inspect probe installation in soil, cable, and connectors.'
              : 'Перевірте встановлення сенсора в ґрунті, кабель і роз’єми.',
            messageIds: [
              'tech_diag_station_sensor_fault_fact',
              'tech_diag_station_sensor_fault_cause',
              'tech_diag_station_sensor_fault_action',
            ],
            lang,
          })
        );
      }

      if (snap.battery.status === 'critical' || snap.battery.status === 'low') {
        const isCritical = snap.battery.status === 'critical';
        const voltText =
          snap.battery.correctedVoltage !== null
            ? `${formatLocalizedDecimal(snap.battery.correctedVoltage, lang, 2)} ${isEn ? 'V' : 'В'}`
            : null;
        const pctText = snap.battery.percent !== null ? `${snap.battery.percent}%` : null;
        const batteryMetricText = [pctText, voltText].filter(Boolean).join(' / ');

        findings.push(
          makeFinding({
            id: `vtd_live_batt_${snap.sensorKey}`,
            code: isCritical ? 'station_battery_critical' : 'station_battery_low',
            priority: isCritical ? 'critical' : 'attention',
            targetType: 'station',
            targetId: snap.sensorKey,
            targetLabel: friendlyLabel,
            affectsAgronomicReliability: isCritical,
            title: isEn
              ? `${isCritical ? 'Critically low' : 'Low'} battery: ${friendlyLabel}`
              : `${isCritical ? 'Критично низький' : 'Низький'} заряд акумулятора: ${friendlyLabel}`,
            confirmedFact: isEn
              ? `Corrected battery level is ${batteryMetricText || 'below threshold'}.`
              : `Скоригований заряд акумулятора становить ${batteryMetricText || 'нижче порогу'}.`,
            probableCause: isEn
              ? 'Battery depletion or insufficient recharging.'
              : 'Розряд акумулятора або недостатнє підзаряджання.',
            recommendedAction: isEn
              ? isCritical
                ? 'Recharge or replace the battery promptly.'
                : 'Plan routine battery servicing for this station.'
              : isCritical
                ? 'Невідкладно обслужіть або замініть акумулятор станції.'
                : 'Заплануйте планове обслуговування акумулятора цієї станції.',
            messageIds: isCritical
              ? [
                  'tech_diag_battery_critical_fact',
                  'tech_diag_battery_critical_cause',
                  'tech_diag_battery_critical_action',
                ]
              : [
                  'tech_diag_battery_low_fact',
                  'tech_diag_battery_low_cause',
                  'tech_diag_battery_low_action',
                ],
            lang,
          })
        );
      }
    }
  }

  // 5. Sort strictly by priority (critical -> attention -> info -> normal)
  findings.sort((a, b) => TECHNICAL_PRIORITY_RANK[a.priority] - TECHNICAL_PRIORITY_RANK[b.priority]);

  const criticalCount = findings.filter((f) => f.priority === 'critical').length;
  const attentionCount = findings.filter((f) => f.priority === 'attention').length;
  const infoCount = findings.filter((f) => f.priority === 'info').length;
  const recoveryFindings = findings.filter((f) => f.isRecovery);
  const morningFindings = findings.filter(
    (f) => f.affectsAgronomicReliability && (f.priority === 'critical' || f.priority === 'attention')
  );

  // If no faults exist, emit concise normal-operation status within available telemetry bounds
  const overallPriority: TechnicalDiagnosticPriority =
    criticalCount > 0
      ? 'critical'
      : attentionCount > 0
        ? 'attention'
        : infoCount > 0
          ? 'info'
          : 'normal';

  if (criticalCount === 0 && attentionCount === 0) {
    findings.push(
      makeFinding({
        id: 'vtd_system_normal',
        code: 'system_normal',
        priority: 'normal',
        targetType: 'system',
        targetId: 'system',
        targetLabel: isEn ? 'System Status' : 'Стан системи',
        affectsAgronomicReliability: false,
        title: isEn ? 'Normal system operation' : 'Штатна робота системи',
        confirmedFact: isEn
          ? 'No active hardware, connectivity, or data protection faults were detected within the available diagnostic data.'
          : 'У межах доступних діагностичних даних активних несправностей обладнання, зв’язку чи захисту даних не виявлено.',
        probableCause: null,
        recommendedAction: null,
        messageIds: ['tech_diag_system_normal'],
        lang,
      })
    );
  }

  // Build concise technical summary text
  const summaryDisplayText = (() => {
    if (criticalCount === 0 && attentionCount === 0) {
      if (recoveryFindings.length > 0) {
        return isEn
          ? `Hardware and communication are operating normally within available diagnostic data. Confirmed recovery events recorded: ${recoveryFindings.length}.`
          : `Обладнання та зв’язок працюють у штатному режимі в межах доступних діагностичних даних. Зафіксовано ${ukFormatCount(
              recoveryFindings.length,
              'підтверджене відновлення',
              'підтверджені відновлення',
              'підтверджених відновлень'
            )} після збою.`;
      }
      return isEn
        ? 'All monitored equipment and communication channels are operating normally within the available diagnostic data.'
        : 'Обладнання та канали зв’язку працюють у штатному режимі в межах доступних діагностичних даних.';
    }

    const parts: string[] = [];
    if (isEn) {
      if (criticalCount > 0) {
        parts.push(`${criticalCount} critical ${criticalCount === 1 ? 'issue' : 'issues'}`);
      }
      if (attentionCount > 0) {
        parts.push(`${attentionCount} ${attentionCount === 1 ? 'item' : 'items'} needing attention`);
      }
      if (recoveryFindings.length > 0) {
        parts.push(
          `${recoveryFindings.length} confirmed recovery ${
            recoveryFindings.length === 1 ? 'event' : 'events'
          }`
        );
      }
      return `Technical diagnostics summary: ${parts.join(', ')}.`;
    }

    if (criticalCount > 0) {
      parts.push(
        ukFormatCount(criticalCount, 'критичну проблему', 'критичні проблеми', 'критичних проблем')
      );
    }
    if (attentionCount > 0) {
      parts.push(
        ukFormatCount(
          attentionCount,
          'подію, що потребує уваги',
          'події, що потребують уваги',
          'подій, що потребують уваги'
        )
      );
    }
    if (recoveryFindings.length > 0) {
      parts.push(
        ukFormatCount(
          recoveryFindings.length,
          'підтверджене відновлення',
          'підтверджені відновлення',
          'підтверджених відновлень'
        )
      );
    }
    return `За результатами технічної діагностики зафіксовано: ${parts.join(', ')}.`;
  })();

  const flattenedReliabilityNotes: Record<string, string> = {};
  for (const [k, notes] of Object.entries(stationReliabilityNotes)) {
    flattenedReliabilityNotes[k] = notes.join(' ');
  }

  const allMessageIds = Array.from(
    new Set(findings.flatMap((f) => f.messageIds))
  );

  return {
    overallPriority,
    hasDetailedTelemetry,
    hasReceiverTelemetry: visibleReceivers.length > 0,
    hasDataProtectionTelemetry,
    period,
    counts: {
      critical: criticalCount,
      attention: attentionCount,
      info: infoCount,
      recovery: recoveryFindings.length,
    },
    summaryDisplayText,
    summarySpeechText: formatTextForSpeech(summaryDisplayText, lang),
    findings,
    morningFindings,
    recoveryFindings,
    stationReliabilityNotes: flattenedReliabilityNotes,
    messageIds: allMessageIds,
  };
}

