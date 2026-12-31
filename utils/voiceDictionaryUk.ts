import { CROPS_DATABASE, NURSERY_STAGES } from '../constants/crops';
import { SOIL_TYPES } from '../constants/soilTypes';

export const VOICE_DICTIONARY_CATEGORIES = [
  'greetings',
  'overview',
  'fields',
  'crops',
  'growth_stages',
  'moisture',
  'irrigation',
  'forecast',
  'trends',
  'technical',
  'warnings',
  'recovery',
  'numbers',
  'units',
  'summary',
] as const;

export type VoiceDictionaryCategory = (typeof VOICE_DICTIONARY_CATEGORIES)[number];

export interface VoiceDictionaryEntry {
  id: string;
  category: VoiceDictionaryCategory;
  text: string;
  filename: string;
  variables: string[];
}

export interface VoiceDictionaryDocument {
  version: string;
  language: 'uk';
  description: string;
  totalPhrases: number;
  categoryCounts: Record<VoiceDictionaryCategory, number>;
  categories: readonly VoiceDictionaryCategory[];
  phrases: VoiceDictionaryEntry[];
}

interface RawPhraseDef {
  id: string;
  category: VoiceDictionaryCategory;
  text: string;
  variables?: string[];
}

function normalizeSpokenForDedup(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[’'`]/g, "'")
    .replace(/[—–-]/g, '-')
    .replace(/\s+/g, ' ');
}

function sanitizeSpokenStage(nameUk: string): string {
  return nameUk
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\/\s*/g, ' або ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeSpokenSoilName(nameUk: string): string {
  return nameUk
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/'/g, '’')
    .replace(/\s+/g, ' ')
    .trim();
}

function toSlugId(value: string): string {
  const map: Record<string, string> = {
    а: 'a',
    б: 'b',
    в: 'v',
    г: 'h',
    ґ: 'g',
    д: 'd',
    е: 'e',
    є: 'ye',
    ж: 'zh',
    з: 'z',
    и: 'y',
    і: 'i',
    ї: 'yi',
    й: 'y',
    к: 'k',
    л: 'l',
    м: 'm',
    н: 'n',
    о: 'o',
    п: 'p',
    р: 'r',
    с: 's',
    т: 't',
    у: 'u',
    ф: 'f',
    х: 'kh',
    ц: 'ts',
    ч: 'ch',
    ш: 'sh',
    щ: 'shch',
    ь: '',
    ю: 'yu',
    я: 'ya',
  };
  return value
    .toLowerCase()
    .split('')
    .map((ch) => (ch in map ? map[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const STATIC_PHRASES: RawPhraseDef[] = [
  // =========================================================================
  // 1. greetings — привітання та вступи звітів
  // =========================================================================
  {
    id: 'greeting_good_morning',
    category: 'greetings',
    text: 'Доброго ранку.',
  },
  {
    id: 'greeting_good_afternoon',
    category: 'greetings',
    text: 'Доброго дня.',
  },
  {
    id: 'greeting_good_evening',
    category: 'greetings',
    text: 'Доброго вечора.',
  },
  {
    id: 'greeting_voice_agronomist_ready',
    category: 'greetings',
    text: 'Голосовий агроном системи «Розумний полив» готовий до звіту.',
  },
  {
    id: 'greeting_morning_report_intro',
    category: 'greetings',
    text: 'Ранковий звіт по господарству.',
  },
  {
    id: 'greeting_morning_report_farm',
    category: 'greetings',
    text: 'Ранковий звіт по господарству {enterprise_name}.',
    variables: ['enterprise_name'],
  },
  {
    id: 'greeting_short_agronomic_intro',
    category: 'greetings',
    text: 'Короткий агрономічний звіт по господарству.',
  },
  {
    id: 'greeting_short_agronomic_farm',
    category: 'greetings',
    text: 'Короткий агрономічний звіт по господарству {enterprise_name}.',
    variables: ['enterprise_name'],
  },
  {
    id: 'greeting_detailed_agronomic_intro',
    category: 'greetings',
    text: 'Детальний агрономічний звіт по господарству.',
  },
  {
    id: 'greeting_detailed_agronomic_farm',
    category: 'greetings',
    text: 'Детальний агрономічний звіт по господарству {enterprise_name}.',
    variables: ['enterprise_name'],
  },
  {
    id: 'greeting_technical_report_intro',
    category: 'greetings',
    text: 'Технічний звіт по господарству.',
  },
  {
    id: 'greeting_technical_report_farm',
    category: 'greetings',
    text: 'Технічний звіт по господарству {enterprise_name}.',
    variables: ['enterprise_name'],
  },

  // =========================================================================
  // 2. overview — загальний стан господарства
  // =========================================================================
  {
    id: 'overview_in_system_stations',
    category: 'overview',
    text: 'У системі {count} {station_unit}.',
    variables: ['count', 'station_unit'],
  },
  {
    id: 'overview_no_stations_connected',
    category: 'overview',
    text: 'Наразі не підключено жодної станції моніторингу вологості ґрунту.',
  },
  {
    id: 'overview_add_station_prompt',
    category: 'overview',
    text: 'Додайте станцію або підключіть Google Таблицю, щоб отримати агрономічний звіт.',
  },
  {
    id: 'overview_urgent_count_one',
    category: 'overview',
    text: '{count} ділянка потребує термінового поливу.',
    variables: ['count'],
  },
  {
    id: 'overview_urgent_count_few',
    category: 'overview',
    text: '{count} ділянки потребують термінового поливу.',
    variables: ['count'],
  },
  {
    id: 'overview_urgent_count_many',
    category: 'overview',
    text: '{count} ділянок потребують термінового поливу.',
    variables: ['count'],
  },
  {
    id: 'overview_overwet_count_one',
    category: 'overview',
    text: '{count} ділянка має надлишок вологи.',
    variables: ['count'],
  },
  {
    id: 'overview_overwet_count_few',
    category: 'overview',
    text: '{count} ділянки мають надлишок вологи.',
    variables: ['count'],
  },
  {
    id: 'overview_overwet_count_many',
    category: 'overview',
    text: '{count} ділянок мають надлишок вологи.',
    variables: ['count'],
  },
  {
    id: 'overview_prepare_count_one',
    category: 'overview',
    text: '{count} ділянка готується до поливу.',
    variables: ['count'],
  },
  {
    id: 'overview_prepare_count_few',
    category: 'overview',
    text: '{count} ділянки готуються до поливу.',
    variables: ['count'],
  },
  {
    id: 'overview_prepare_count_many',
    category: 'overview',
    text: '{count} ділянок готуються до поливу.',
    variables: ['count'],
  },
  {
    id: 'overview_optimal_count',
    category: 'overview',
    text: '{count} {plot_unit} в оптимальному стані.',
    variables: ['count', 'plot_unit'],
  },
  {
    id: 'overview_unavailable_count',
    category: 'overview',
    text: '{count} {station_unit} без актуальних даних.',
    variables: ['count', 'station_unit'],
  },
  {
    id: 'overview_morning_tech_events_one',
    category: 'overview',
    text: 'Зафіксовано {count} технічну подію, що впливає на достовірність даних або планування поливу.',
    variables: ['count'],
  },
  {
    id: 'overview_morning_tech_events_few',
    category: 'overview',
    text: 'Зафіксовано {count} технічні події, що впливають на достовірність даних або планування поливу.',
    variables: ['count'],
  },
  {
    id: 'overview_morning_tech_events_many',
    category: 'overview',
    text: 'Зафіксовано {count} технічних подій, що впливають на достовірність даних або планування поливу.',
    variables: ['count'],
  },
  {
    id: 'overview_morning_no_tech_issues',
    category: 'overview',
    text: 'Технічних проблем, які обмежують достовірність даних чи планування поливу, не виявлено.',
  },
  {
    id: 'overview_tech_critical_and_attention',
    category: 'overview',
    text: 'Виявлено {critical_count} {critical_unit} та {attention_count} {attention_unit} для перевірки.',
    variables: ['critical_count', 'critical_unit', 'attention_count', 'attention_unit'],
  },
  {
    id: 'overview_tech_only_attention',
    category: 'overview',
    text: 'Критичних аварій не виявлено, але є {attention_count} {attention_unit}, що потребують уваги.',
    variables: ['attention_count', 'attention_unit'],
  },

  // =========================================================================
  // 3. fields — назви типів ділянок, станцій та об'єктів
  // =========================================================================
  {
    id: 'field_station_number',
    category: 'fields',
    text: 'Станція номер {station_number}.',
    variables: ['station_number'],
  },
  {
    id: 'field_sensor_number',
    category: 'fields',
    text: 'Датчик номер {sensor_number}.',
    variables: ['sensor_number'],
  },
  {
    id: 'field_plot_number',
    category: 'fields',
    text: 'Ділянка номер {plot_number}.',
    variables: ['plot_number'],
  },
  {
    id: 'field_open_ground',
    category: 'fields',
    text: 'Відкритий ґрунт.',
  },
  {
    id: 'field_greenhouse',
    category: 'fields',
    text: 'Теплиця.',
  },
  {
    id: 'field_greenhouse_number',
    category: 'fields',
    text: 'Теплиця номер {greenhouse_number}.',
    variables: ['greenhouse_number'],
  },
  {
    id: 'field_tunnel',
    category: 'fields',
    text: 'Плівковий тунель.',
  },
  {
    id: 'field_nursery',
    category: 'fields',
    text: 'Розсадник.',
  },
  {
    id: 'field_nursery_department',
    category: 'fields',
    text: 'Розсадне відділення.',
  },
  {
    id: 'field_sector_number',
    category: 'fields',
    text: 'Поливний сектор номер {sector_number}.',
    variables: ['sector_number'],
  },
  {
    id: 'field_block_number',
    category: 'fields',
    text: 'Блок номер {block_number}.',
    variables: ['block_number'],
  },
  {
    id: 'field_field_number',
    category: 'fields',
    text: 'Поле номер {field_number}.',
    variables: ['field_number'],
  },
  {
    id: 'field_orchard',
    category: 'fields',
    text: 'Садова ділянка.',
  },
  {
    id: 'field_berry_plot',
    category: 'fields',
    text: 'Ягідник.',
  },
  {
    id: 'field_receiver_channel',
    category: 'fields',
    text: 'Приймач і канал передавання даних.',
  },
  {
    id: 'field_receiver_id',
    category: 'fields',
    text: 'Приймач {receiver_id}.',
    variables: ['receiver_id'],
  },
  {
    id: 'field_relative_mode',
    category: 'fields',
    text: 'Відносний режим вимірювання.',
  },
  {
    id: 'field_agronomic_mode',
    category: 'fields',
    text: 'Агрономічний режим вимірювання.',
  },

  // =========================================================================
  // 4. crops — додаткові відмінкові форми культур (базові додаються з CROPS_LIST)
  // =========================================================================
  {
    id: 'crop_label_prefix',
    category: 'crops',
    text: 'Культура {crop_name}.',
    variables: ['crop_name'],
  },
  {
    id: 'crop_tomato_gen',
    category: 'crops',
    text: 'томатів',
  },
  {
    id: 'crop_pepper_gen',
    category: 'crops',
    text: 'перцю',
  },
  {
    id: 'crop_eggplant_gen',
    category: 'crops',
    text: 'баклажанів',
  },
  {
    id: 'crop_cabbage_gen',
    category: 'crops',
    text: 'капусти',
  },
  {
    id: 'crop_cucumber_gen',
    category: 'crops',
    text: 'огірків',
  },
  {
    id: 'crop_zucchini_gen',
    category: 'crops',
    text: 'кабачків',
  },
  {
    id: 'crop_onion_gen',
    category: 'crops',
    text: 'цибулі',
  },
  {
    id: 'crop_carrot_gen',
    category: 'crops',
    text: 'моркви',
  },
  {
    id: 'crop_watermelon_gen',
    category: 'crops',
    text: 'кавуна',
  },
  {
    id: 'crop_celery_gen',
    category: 'crops',
    text: 'селери',
  },

  // =========================================================================
  // 5. growth_stages — конструкції фаз (самі фази додаються з CROPS_LIST та NURSERY_STAGES)
  // =========================================================================
  {
    id: 'stage_prefix_regular',
    category: 'growth_stages',
    text: 'Фаза розвитку — {stage_name}.',
    variables: ['stage_name'],
  },
  {
    id: 'stage_prefix_nursery',
    category: 'growth_stages',
    text: 'Розсада, фаза — {stage_name}.',
    variables: ['stage_name'],
  },
  {
    id: 'stage_vegetation_day',
    category: 'growth_stages',
    text: '{day_ordinal} день вегетації.',
    variables: ['day_ordinal'],
  },

  // =========================================================================
  // 6. moisture — стан вологозабезпечення та типи ґрунтів
  // =========================================================================
  {
    id: 'moisture_soil_type_prefix',
    category: 'moisture',
    text: 'Тип ґрунту — {soil_name}.',
    variables: ['soil_name'],
  },
  {
    id: 'moisture_aw_with_threshold',
    category: 'moisture',
    text: 'Доступна вода становить {aw_percent} {percent_unit} при передполивному порозі {threshold_percent} {threshold_percent_unit}.',
    variables: ['aw_percent', 'percent_unit', 'threshold_percent', 'threshold_percent_unit'],
  },
  {
    id: 'moisture_aw_only',
    category: 'moisture',
    text: 'Доступна вода становить {aw_percent} {percent_unit}.',
    variables: ['aw_percent', 'percent_unit'],
  },
  {
    id: 'moisture_pre_irrigation_threshold',
    category: 'moisture',
    text: 'Передполивний поріг становить {threshold_percent} {percent_unit}.',
    variables: ['threshold_percent', 'percent_unit'],
  },
  {
    id: 'moisture_above_fc_excess',
    category: 'moisture',
    text: 'Вище польової вологоємності, є надлишок вологи.',
  },
  {
    id: 'moisture_relative_index_with_threshold',
    category: 'moisture',
    text: 'Відносний індекс вологості становить {index_value} зі ста при порозі поливу {threshold_value}.',
    variables: ['index_value', 'threshold_value'],
  },
  {
    id: 'moisture_volumetric_content',
    category: 'moisture',
    text: 'Об’ємна вологість ґрунту становить {vwc_percent} {percent_unit}.',
    variables: ['vwc_percent', 'percent_unit'],
  },
  {
    id: 'moisture_below_threshold',
    category: 'moisture',
    text: 'Вологість опустилася нижче передполивного порогу.',
  },
  {
    id: 'moisture_approaching_threshold',
    category: 'moisture',
    text: 'Вологість наближається до передполивного порогу.',
  },
  {
    id: 'moisture_optimal_in_norm',
    category: 'moisture',
    text: 'Вологість у межах норми, полив наразі не потрібен.',
  },
  {
    id: 'moisture_optimal_reserve',
    category: 'moisture',
    text: 'Запас вологи оптимальний, полив не потрібен.',
  },
  {
    id: 'moisture_excess_detected',
    category: 'moisture',
    text: 'Зафіксовано надлишок вологи, утримайтеся від поливу до підсихання ґрунту.',
  },
  {
    id: 'moisture_root_zone_excess_hold',
    category: 'moisture',
    text: 'У кореневій зоні надлишок вологи, полив наразі заборонений до природного підсихання ґрунту.',
  },
  {
    id: 'moisture_soil_temperature',
    category: 'moisture',
    text: 'Температура ґрунту становить {temperature_c} {degree_unit}.',
    variables: ['temperature_c', 'degree_unit'],
  },
  {
    id: 'moisture_daily_etc',
    category: 'moisture',
    text: 'Добова витрата вологи культурою становить {etc_mm} {mm_per_day_unit}.',
    variables: ['etc_mm', 'mm_per_day_unit'],
  },

  // =========================================================================
  // 7. irrigation — рекомендації щодо поливу
  // =========================================================================
  {
    id: 'irrigation_urgent_needed',
    category: 'irrigation',
    text: 'Потрібен терміновий полив.',
  },
  {
    id: 'irrigation_urgent_restore_optimal',
    category: 'irrigation',
    text: 'Потрібен терміновий полив до відновлення оптимального запасу вологи.',
  },
  {
    id: 'irrigation_urgent_below_threshold',
    category: 'irrigation',
    text: 'Потрібен терміновий полив, вологість опустилася нижче передполивного порогу.',
  },
  {
    id: 'irrigation_prepare_system',
    category: 'irrigation',
    text: 'Вологість наближається до порогу, підготуйте систему зрошення.',
  },
  {
    id: 'irrigation_prepare_soon',
    category: 'irrigation',
    text: 'Підготуйтеся до поливу найближчим часом.',
  },
  {
    id: 'irrigation_not_needed_now',
    category: 'irrigation',
    text: 'Полив наразі не потрібен.',
  },
  {
    id: 'irrigation_recommended_norm',
    category: 'irrigation',
    text: 'Рекомендована норма поливу становить {norm_m3_ha} {m3_ha_unit}.',
    variables: ['norm_m3_ha', 'm3_ha_unit'],
  },
  {
    id: 'irrigation_indicative_norm',
    category: 'irrigation',
    text: 'Орієнтовна норма поливу становить {norm_m3_ha} {m3_ha_unit}.',
    variables: ['norm_m3_ha', 'm3_ha_unit'],
  },
  {
    id: 'irrigation_total_volume_plot',
    category: 'irrigation',
    text: 'Загальний об’єм води на ділянку становить {volume_m3} {m3_unit}.',
    variables: ['volume_m3', 'm3_unit'],
  },
  {
    id: 'irrigation_total_volume_sector',
    category: 'irrigation',
    text: 'Загальний об’єм води на поливний сектор становить {volume_m3} {m3_unit}.',
    variables: ['volume_m3', 'm3_unit'],
  },
  {
    id: 'irrigation_duration_hours_minutes',
    category: 'irrigation',
    text: 'Орієнтовна тривалість поливу — {hours} {hour_unit} {minutes} {minute_unit}.',
    variables: ['hours', 'hour_unit', 'minutes', 'minute_unit'],
  },
  {
    id: 'irrigation_duration_hours_only',
    category: 'irrigation',
    text: 'Орієнтовна тривалість поливу — {hours} {hour_unit}.',
    variables: ['hours', 'hour_unit'],
  },
  {
    id: 'irrigation_duration_minutes_only',
    category: 'irrigation',
    text: 'Орієнтовна тривалість поливу — {minutes} {minute_unit}.',
    variables: ['minutes', 'minute_unit'],
  },
  {
    id: 'irrigation_split_applications',
    category: 'irrigation',
    text: 'Рекомендується розділити полив на {split_count} {application_unit} по {per_application_m3_ha} {m3_ha_unit}.',
    variables: ['split_count', 'application_unit', 'per_application_m3_ha', 'm3_ha_unit'],
  },
  {
    id: 'irrigation_missing_area_or_flow',
    category: 'irrigation',
    text: 'Для розрахунку загального об’єму та тривалості поливу вкажіть площу ділянки і витрату води.',
  },
  {
    id: 'irrigation_sector_config_conflict',
    category: 'irrigation',
    text: 'Виявлено розбіжність налаштувань поливного сектора — уточніть площу та витрату води.',
  },

  // =========================================================================
  // 8. forecast — прогнозування
  // =========================================================================
  {
    id: 'forecast_next_irrigation_today',
    category: 'forecast',
    text: 'Орієнтовний наступний полив сьогодні.',
  },
  {
    id: 'forecast_next_irrigation_tomorrow',
    category: 'forecast',
    text: 'Орієнтовний наступний полив завтра.',
  },
  {
    id: 'forecast_next_irrigation_in_days',
    category: 'forecast',
    text: 'Орієнтовний наступний полив через {days} {day_unit}.',
    variables: ['days', 'day_unit'],
  },
  {
    id: 'forecast_next_irrigation_date',
    category: 'forecast',
    text: 'Наступний полив орієнтовно {day_number} {month_genitive}.',
    variables: ['day_number', 'month_genitive'],
  },
  {
    id: 'forecast_threshold_reach_prefix',
    category: 'forecast',
    text: 'Прогноз досягнення передполивного порогу — {when_label}.',
    variables: ['when_label'],
  },
  {
    id: 'forecast_prepare_no_exact_date',
    category: 'forecast',
    text: 'Підготуйтеся до поливу: для точної дати наразі недостатньо прогнозних даних.',
  },
  {
    id: 'forecast_enable_agronomic_mode',
    category: 'forecast',
    text: 'Для прогнозу дати наступного поливу увімкніть агрономічний режим.',
  },
  {
    id: 'forecast_weather_stale',
    category: 'forecast',
    text: 'Погодні дані застаріли — оновіть прогноз для визначення дати наступного поливу.',
  },
  {
    id: 'forecast_weather_insufficient',
    category: 'forecast',
    text: 'Недостатньо погодних даних для прогнозу дати наступного поливу.',
  },
  {
    id: 'forecast_date_undetermined',
    category: 'forecast',
    text: 'Дата наступного поливу за поточним прогнозом ще не визначена.',
  },
  {
    id: 'forecast_effective_rain',
    category: 'forecast',
    text: 'За прогнозом очікуються ефективні опади обсягом {rain_mm} {mm_unit}.',
    variables: ['rain_mm', 'mm_unit'],
  },
  { id: 'forecast_month_january', category: 'forecast', text: 'січня' },
  { id: 'forecast_month_february', category: 'forecast', text: 'лютого' },
  { id: 'forecast_month_march', category: 'forecast', text: 'березня' },
  { id: 'forecast_month_april', category: 'forecast', text: 'квітня' },
  { id: 'forecast_month_may', category: 'forecast', text: 'травня' },
  { id: 'forecast_month_june', category: 'forecast', text: 'червня' },
  { id: 'forecast_month_july', category: 'forecast', text: 'липня' },
  { id: 'forecast_month_august', category: 'forecast', text: 'серпня' },
  { id: 'forecast_month_september', category: 'forecast', text: 'вересня' },
  { id: 'forecast_month_october', category: 'forecast', text: 'жовтня' },
  { id: 'forecast_month_november', category: 'forecast', text: 'листопада' },
  { id: 'forecast_month_december', category: 'forecast', text: 'грудня' },

  // =========================================================================
  // 9. trends — динаміка показників
  // =========================================================================
  {
    id: 'trend_moisture_rising_fast',
    category: 'trends',
    text: 'Вологість ґрунту помітно зростає після поливу або опадів.',
  },
  {
    id: 'trend_moisture_falling_fast',
    category: 'trends',
    text: 'Вологість ґрунту знижується прискореними темпами.',
  },
  {
    id: 'trend_moisture_steady',
    category: 'trends',
    text: 'Динаміка вологості спокійна, без різких перепадів.',
  },
  {
    id: 'trend_moisture_unavailable',
    category: 'trends',
    text: 'Динаміка вологості наразі недоступна.',
  },
  {
    id: 'trend_signal_weakening',
    category: 'trends',
    text: 'Спостерігається тенденція до подальшого ослаблення радіосигналу.',
  },
  {
    id: 'trend_soil_warming',
    category: 'trends',
    text: 'Температура ґрунту поступово підвищується.',
  },
  {
    id: 'trend_soil_cooling',
    category: 'trends',
    text: 'Температура ґрунту поступово знижується.',
  },
  {
    id: 'trend_soil_temp_stable',
    category: 'trends',
    text: 'Температура ґрунту залишається стабільною.',
  },

  // =========================================================================
  // 10. technical — технічна діагностика обладнання та RX v7.4 Data Protection
  // =========================================================================
  {
    id: 'tech_system_normal',
    category: 'technical',
    text: 'Обладнання та канали зв’язку працюють у штатному режимі в межах доступних діагностичних даних.',
  },
  {
    id: 'tech_confirmed_fact_prefix',
    category: 'technical',
    text: 'Підтверджений факт.',
  },
  {
    id: 'tech_probable_cause_prefix',
    category: 'technical',
    text: 'Ймовірна причина.',
  },
  {
    id: 'tech_recommended_action_prefix',
    category: 'technical',
    text: 'Рекомендована дія.',
  },
  {
    id: 'tech_rx_offline_fact',
    category: 'technical',
    text: 'Приймач не виходить на зв’язок понад двадцять хвилин.',
  },
  {
    id: 'tech_rx_offline_cause',
    category: 'technical',
    text: 'Можлива втрата електроживлення, відсутність Вай-Фай чи Інтернету або тимчасова помилка запису в таблицю.',
  },
  {
    id: 'tech_rx_offline_action',
    category: 'technical',
    text: 'Перевірте електроживлення приймача та доступність мережі Інтернет.',
  },
  {
    id: 'tech_rx_delayed_fact',
    category: 'technical',
    text: 'Зафіксовано затримку діагностичного звіту приймача.',
  },
  {
    id: 'tech_rx_delayed_cause',
    category: 'technical',
    text: 'Можливий нестабільний зв’язок Вай-Фай, короткочасна затримка мережі або перезапуск приймача.',
  },
  {
    id: 'tech_rx_delayed_action',
    category: 'technical',
    text: 'Проконтролюйте наступний цикл зв’язку та перевірте рівень сигналу Вай-Фай.',
  },
  {
    id: 'tech_rx_wifi_weak_fact',
    category: 'technical',
    text: 'Зафіксовано слабкий рівень сигналу Вай-Фай на приймачі — {wifi_rssi} {dbm_unit}.',
    variables: ['wifi_rssi', 'dbm_unit'],
  },
  {
    id: 'tech_rx_wifi_weak_cause',
    category: 'technical',
    text: 'Значна відстань до маршрутизатора або екранування сигналу стінами та конструкціями.',
  },
  {
    id: 'tech_rx_wifi_weak_action',
    category: 'technical',
    text: 'Поліпшіть розташування приймача або маршрутизатора для стабільного передавання даних.',
  },
  {
    id: 'tech_rx_upload_errors_fact',
    category: 'technical',
    text: 'За період зафіксовано {error_count} {error_unit} передавання даних від приймача до таблиці.',
    variables: ['error_count', 'error_unit'],
  },
  {
    id: 'tech_rx_upload_errors_cause',
    category: 'technical',
    text: 'Тимчасова нестабільність інтернет-каналу, завади Вай-Фай або обмеження відповіді сервера.',
  },
  {
    id: 'tech_rx_upload_errors_action',
    category: 'technical',
    text: 'Проконтролюйте якість Вай-Фай та своєчасне розвантаження буфера приймача.',
  },
  {
    id: 'tech_rx_frequent_reboots_fact',
    category: 'technical',
    text: 'За період зафіксовано {reboot_count} {reboot_unit} приймача.',
    variables: ['reboot_count', 'reboot_unit'],
  },
  {
    id: 'tech_rx_frequent_reboots_cause',
    category: 'technical',
    text: 'Нестабільне електроживлення, просідання напруги, спрацювання сторожового таймера або нестача оперативної пам’яті контролера.',
  },
  {
    id: 'tech_rx_frequent_reboots_action',
    category: 'technical',
    text: 'Перевірте блок живлення, кабель та причину останнього перезапуску.',
  },
  {
    id: 'tech_rx_queue_accumulating_fact',
    category: 'technical',
    text: 'У черзі приймача накопичено {queue_count} {packet_unit}, заповнення буфера становить {fill_percent} {percent_unit}.',
    variables: ['queue_count', 'packet_unit', 'fill_percent', 'percent_unit'],
  },
  {
    id: 'tech_rx_queue_reserve_info',
    category: 'technical',
    text: 'Орієнтовний резерв буферного накопичення без Інтернету становить близько {reserve_duration}, це не є резервом електроживлення.',
    variables: ['reserve_duration'],
  },
  {
    id: 'tech_rx_queue_accumulating_cause',
    category: 'technical',
    text: 'Нестабільне інтернет-з’єднання, тимчасові помилки запису в Google Таблицю або затримка відповіді сервера.',
  },
  {
    id: 'tech_rx_queue_accumulating_action',
    category: 'technical',
    text: 'Перевірте рівень Вай-Фай та доступ приймача до Інтернету, щоб накопичені пакети передалися до таблиці.',
  },
  {
    id: 'tech_rx_flash_usage_high_fact',
    category: 'technical',
    text: 'Енергонезалежна пам’ять приймача заповнена на {fill_percent} {percent_unit}.',
    variables: ['fill_percent', 'percent_unit'],
  },
  {
    id: 'tech_rx_flash_usage_high_cause',
    category: 'technical',
    text: 'Тривале накопичення буферизованих пакетів без можливості передавання на сервер.',
  },
  {
    id: 'tech_rx_flash_usage_high_action',
    category: 'technical',
    text: 'Відновіть інтернет-з’єднання приймача, щоб звільнити енергонезалежну пам’ять після передавання даних.',
  },
  {
    id: 'tech_rx_flash_not_ready_fact',
    category: 'technical',
    text: 'Енергонезалежна пам’ять приймача не готова — захист від втрати накопичених даних при збої зв’язку обмежений.',
  },
  {
    id: 'tech_rx_flash_not_ready_cause',
    category: 'technical',
    text: 'Збій ініціалізації розділу флешпам’яті, аварійне знеструмлення або зношення носія.',
  },
  {
    id: 'tech_rx_flash_not_ready_action',
    category: 'technical',
    text: 'Перевірте стан енергонезалежної пам’яті та стабільність живлення приймача.',
  },
  {
    id: 'tech_rx_flash_corrupt_fact',
    category: 'technical',
    text: 'За активний період виявлено {corrupt_count} пошкоджені {record_unit} у пам’яті приймача — захист даних обмежений.',
    variables: ['corrupt_count', 'record_unit'],
  },
  {
    id: 'tech_rx_flash_corrupt_cause',
    category: 'technical',
    text: 'Раптове вимкнення живлення під час запису у пам’ять, просідання напруги або дефектні сектори флешпам’яті.',
  },
  {
    id: 'tech_rx_flash_corrupt_action',
    category: 'technical',
    text: 'Перевірте стан енергонезалежної пам’яті та стабільність блока живлення приймача.',
  },
  {
    id: 'tech_rx_flash_errors_fact',
    category: 'technical',
    text: 'За активний період зафіксовано {error_count} {error_unit} читання та запису енергонезалежної пам’яті приймача.',
    variables: ['error_count', 'error_unit'],
  },
  {
    id: 'tech_rx_flash_errors_cause',
    category: 'technical',
    text: 'Короткочасне просідання живлення під час запису або зношення флешпам’яті.',
  },
  {
    id: 'tech_rx_flash_errors_action',
    category: 'technical',
    text: 'Перевірте стан флешпам’яті та проконтролюйте, чи не зростає лічильник помилок надалі.',
  },
  {
    id: 'tech_rx_clock_invalid_fact',
    category: 'technical',
    text: 'Годинник приймача не синхронізований уже близько {minutes} {minute_unit} — достовірність часових позначок обмежена.',
    variables: ['minutes', 'minute_unit'],
  },
  {
    id: 'tech_rx_clock_invalid_cause',
    category: 'technical',
    text: 'Відсутність доступу до сервера точного часу, обмеження мережі або затримка синхронізації після перезапуску.',
  },
  {
    id: 'tech_rx_clock_invalid_action',
    category: 'technical',
    text: 'Перевірте доступ приймача до Інтернету; пакети з невідомим часом не використовуються для актуальних рекомендацій поливу.',
  },
  {
    id: 'tech_station_radio_degraded_fact',
    category: 'technical',
    text: 'За період зафіксовано стійке погіршення якості радіозв’язку Лора: середній рівень сигналу {rssi} {dbm_unit}, співвідношення сигнал-шум {snr} {db_unit}.',
    variables: ['rssi', 'dbm_unit', 'snr', 'db_unit'],
  },
  {
    id: 'tech_station_radio_missed_packets',
    category: 'technical',
    text: 'Орієнтовна частка пропущених пакетів становить близько {loss_percent} {percent_unit}.',
    variables: ['loss_percent', 'percent_unit'],
  },
  {
    id: 'tech_station_radio_degraded_cause',
    category: 'technical',
    text: 'Послаблення сигналу через ріст рослинності, нахил антени, вологу в роз’ємі або локальні радіоперешкоди.',
  },
  {
    id: 'tech_station_radio_degraded_action',
    category: 'technical',
    text: 'Перевірте орієнтацію антени датчика, висоту її встановлення та відсутність перешкод у напрямку приймача.',
  },
  {
    id: 'tech_station_offline_local_fact',
    category: 'technical',
    text: 'Окрема станція не передає актуальні вимірювання, тоді як приймач та інші станції продовжують працювати.',
  },
  {
    id: 'tech_station_offline_local_cause',
    category: 'technical',
    text: 'Локальна проблема конкретної станції: розряд або відсутність живлення датчика, пошкодження антени чи умови радіозв’язку.',
  },
  {
    id: 'tech_station_offline_local_action',
    category: 'technical',
    text: 'Перевірте живлення датчика, антену та умови радіозв’язку на ділянці.',
  },
  {
    id: 'tech_station_uptime_info',
    category: 'technical',
    text: 'Час безперервної роботи приймача становить {uptime_duration}.',
    variables: ['uptime_duration'],
  },

  // =========================================================================
  // 11. warnings — попередження та аварійні повідомлення
  // =========================================================================
  {
    id: 'warning_common_outage_fact',
    category: 'warnings',
    text: 'Наразі одночасно перестали надходити свіжі дані від усіх датчиків господарства.',
  },
  {
    id: 'warning_common_outage_cause',
    category: 'warnings',
    text: 'Ймовірна спільна причина на рівні приймача, його електроживлення, інтернет-каналу або приймальної антени Лора.',
  },
  {
    id: 'warning_common_outage_action',
    category: 'warnings',
    text: 'Насамперед перевірте електроживлення приймача, доступність мережі Інтернет та підключення антени Лора.',
  },
  {
    id: 'warning_station_offline',
    category: 'warnings',
    text: 'Станція не передає актуальні дані, оцінка вологості тимчасово недоступна.',
  },
  {
    id: 'warning_check_connection_and_power',
    category: 'warnings',
    text: 'Рекомендується перевірити зв’язок і живлення датчика.',
  },
  {
    id: 'warning_sensor_air_contact',
    category: 'warnings',
    text: 'Датчик показує контакт із повітрям, агрономічна оцінка недоступна.',
  },
  {
    id: 'warning_check_probe_seating',
    category: 'warnings',
    text: 'Перевірте щільність встановлення сенсора в ґрунті.',
  },
  {
    id: 'warning_sensor_out_of_range',
    category: 'warnings',
    text: 'Сигнал поза робочим діапазоном датчика, агрономічна оцінка недоступна.',
  },
  {
    id: 'warning_check_cable_and_calibration',
    category: 'warnings',
    text: 'Перевірте кабель, роз’єми та калібрування станції.',
  },
  {
    id: 'warning_sensor_delay_or_fault',
    category: 'warnings',
    text: 'Зафіксовано затримку або збій передавання даних, оцінка вологості недоступна.',
  },
  {
    id: 'warning_inspect_station',
    category: 'warnings',
    text: 'Рекомендується перевірити станцію.',
  },
  {
    id: 'warning_battery_critical_percent',
    category: 'warnings',
    text: 'Критично низький заряд акумулятора — {battery_percent} {percent_unit}, потрібна термінова підзарядка.',
    variables: ['battery_percent', 'percent_unit'],
  },
  {
    id: 'warning_battery_critical_voltage',
    category: 'warnings',
    text: 'Скоригована напруга акумулятора критично низька — {voltage} {volt_unit}.',
    variables: ['voltage', 'volt_unit'],
  },
  {
    id: 'warning_battery_low_percent',
    category: 'warnings',
    text: 'Низький заряд акумулятора — {battery_percent} {percent_unit}.',
    variables: ['battery_percent', 'percent_unit'],
  },
  {
    id: 'warning_battery_low_schedule',
    category: 'warnings',
    text: 'Заплануйте планову перевірку та підзаряджання акумулятора.',
  },
  {
    id: 'warning_battery_low_count',
    category: 'warnings',
    text: 'Зверніть увагу: на {count} {station_locative_unit} зафіксовано низький заряд акумулятора.',
    variables: ['count', 'station_locative_unit'],
  },
  {
    id: 'warning_buffer_overflow_loss',
    category: 'warnings',
    text: 'Зафіксовано відкидання {dropped_count} {packet_unit} через переповнення буфера приймача.',
    variables: ['dropped_count', 'packet_unit'],
  },
  {
    id: 'warning_buffer_overflow_action',
    category: 'warnings',
    text: 'Невідкладно відновіть інтернет-з’єднання приймача для запобігання подальшим втратам даних.',
  },
  {
    id: 'warning_unknown_time_excluded',
    category: 'warnings',
    text: 'Виявлено {packet_count} {packet_unit} із невідомим часом вимірювання — ці записи виключено з актуальних рекомендацій поливу.',
    variables: ['packet_count', 'packet_unit'],
  },
  {
    id: 'warning_calibration_unverified',
    category: 'warnings',
    text: 'Увага: калібрування датчика не підтверджено в польових умовах, показники мають орієнтовний характер.',
  },
  {
    id: 'warning_cold_soil',
    category: 'warnings',
    text: 'Температура ґрунту знижена — врахуйте ризик холодового стресу кореневої системи під час поливу.',
  },

  // =========================================================================
  // 12. recovery — відновлення роботи після збоїв
  // =========================================================================
  {
    id: 'recovery_confirmed_general',
    category: 'recovery',
    text: 'Підтверджено відновлення зв’язку та передавання накопичених записів після збою.',
  },
  {
    id: 'recovery_receiver_back_online',
    category: 'recovery',
    text: 'Зв’язок із приймачем актуальний, передавання даних відновлено.',
  },
  {
    id: 'recovery_flash_records_restored',
    category: 'recovery',
    text: 'Відновлено {record_count} {record_unit} із енергонезалежної пам’яті після перезапуску.',
    variables: ['record_count', 'record_unit'],
  },
  {
    id: 'recovery_catchup_uploaded',
    category: 'recovery',
    text: 'Дозавантажено {packet_count} буферизованих {packet_unit} після відновлення зв’язку.',
    variables: ['packet_count', 'packet_unit'],
  },
  {
    id: 'recovery_lora_module_restored',
    category: 'recovery',
    text: 'Виконано {recovery_count} {recovery_unit} радіомодуля Лора, приймання пакетів відновлено.',
    variables: ['recovery_count', 'recovery_unit'],
  },
  {
    id: 'recovery_no_buffer_drops_disclaimer',
    category: 'recovery',
    text: 'За підтвердженою телеметрією приймача відкинутих пакетів у буфері за період не зафіксовано.',
  },
  {
    id: 'recovery_completeness_bounded_disclaimer',
    category: 'recovery',
    text: 'Повнота збереження даних оцінюється лише в межах підтвердженої телеметрії приймача.',
  },
  {
    id: 'recovery_partial_loss_disclaimer',
    category: 'recovery',
    text: 'Повне збереження всіх вимірювань не підтверджено через зафіксовані втрати або залишок у черзі.',
  },

  // =========================================================================
  // 14. units — одиниці вимірювання (всі граматичні форми узгодження)
  // =========================================================================
  // Відсотки
  { id: 'unit_percent_one', category: 'units', text: 'відсоток' },
  { id: 'unit_percent_few', category: 'units', text: 'відсотки' },
  { id: 'unit_percent_many', category: 'units', text: 'відсотків' },
  { id: 'unit_percent_gen', category: 'units', text: 'відсотка' },
  // Градуси Цельсія
  { id: 'unit_degree_c_one', category: 'units', text: 'градус Цельсія' },
  { id: 'unit_degree_c_few', category: 'units', text: 'градуси Цельсія' },
  { id: 'unit_degree_c_many', category: 'units', text: 'градусів Цельсія' },
  { id: 'unit_degree_c_gen', category: 'units', text: 'градуса Цельсія' },
  // Кубічні метри на гектар
  { id: 'unit_m3_ha_one', category: 'units', text: 'кубічний метр на гектар' },
  { id: 'unit_m3_ha_few', category: 'units', text: 'кубічні метри на гектар' },
  { id: 'unit_m3_ha_many', category: 'units', text: 'кубічних метрів на гектар' },
  { id: 'unit_m3_ha_gen', category: 'units', text: 'кубічного метра на гектар' },
  // Кубічні метри
  { id: 'unit_m3_one', category: 'units', text: 'кубічний метр' },
  { id: 'unit_m3_few', category: 'units', text: 'кубічні метри' },
  { id: 'unit_m3_many', category: 'units', text: 'кубічних метрів' },
  { id: 'unit_m3_gen', category: 'units', text: 'кубічного метра' },
  // Міліметри на добу
  { id: 'unit_mm_day_one', category: 'units', text: 'міліметр на добу' },
  { id: 'unit_mm_day_few', category: 'units', text: 'міліметри на добу' },
  { id: 'unit_mm_day_many', category: 'units', text: 'міліметрів на добу' },
  { id: 'unit_mm_day_gen', category: 'units', text: 'міліметра на добу' },
  // Міліметри
  { id: 'unit_mm_one', category: 'units', text: 'міліметр' },
  { id: 'unit_mm_few', category: 'units', text: 'міліметри' },
  { id: 'unit_mm_many', category: 'units', text: 'міліметрів' },
  { id: 'unit_mm_gen', category: 'units', text: 'міліметра' },
  // Гектари
  { id: 'unit_ha_one', category: 'units', text: 'гектар' },
  { id: 'unit_ha_few', category: 'units', text: 'гектари' },
  { id: 'unit_ha_many', category: 'units', text: 'гектарів' },
  { id: 'unit_ha_gen', category: 'units', text: 'гектара' },
  // Децибел-мілівати та децибели
  { id: 'unit_dbm_one', category: 'units', text: 'децибел-міліват' },
  { id: 'unit_dbm_few', category: 'units', text: 'децибел-мілівати' },
  { id: 'unit_dbm_many', category: 'units', text: 'децибел-міліват' },
  { id: 'unit_db_one', category: 'units', text: 'децибел' },
  { id: 'unit_db_few', category: 'units', text: 'децибели' },
  { id: 'unit_db_many', category: 'units', text: 'децибелів' },
  { id: 'unit_db_gen', category: 'units', text: 'децибела' },
  // Вольти
  { id: 'unit_volt_one', category: 'units', text: 'вольт' },
  { id: 'unit_volt_few', category: 'units', text: 'вольти' },
  { id: 'unit_volt_many', category: 'units', text: 'вольтів' },
  { id: 'unit_volt_gen', category: 'units', text: 'вольта' },
  // Час: доби, дні, години, хвилини, секунди
  { id: 'unit_doba_one', category: 'units', text: 'доба' },
  { id: 'unit_doba_few', category: 'units', text: 'доби' },
  { id: 'unit_doba_many', category: 'units', text: 'діб' },
  { id: 'unit_day_one', category: 'units', text: 'день' },
  { id: 'unit_day_few', category: 'units', text: 'дні' },
  { id: 'unit_day_many', category: 'units', text: 'днів' },
  { id: 'unit_hour_one', category: 'units', text: 'година' },
  { id: 'unit_hour_few', category: 'units', text: 'години' },
  { id: 'unit_hour_many', category: 'units', text: 'годин' },
  { id: 'unit_hour_acc_one', category: 'units', text: 'годину' },
  { id: 'unit_minute_one', category: 'units', text: 'хвилина' },
  { id: 'unit_minute_few', category: 'units', text: 'хвилини' },
  { id: 'unit_minute_many', category: 'units', text: 'хвилин' },
  { id: 'unit_minute_acc_one', category: 'units', text: 'хвилину' },
  { id: 'unit_second_one', category: 'units', text: 'секунда' },
  { id: 'unit_second_few', category: 'units', text: 'секунди' },
  { id: 'unit_second_many', category: 'units', text: 'секунд' },
  { id: 'unit_second_acc_one', category: 'units', text: 'секунду' },
  // Лічильники сутностей
  { id: 'unit_station_one', category: 'units', text: 'станція' },
  { id: 'unit_station_few', category: 'units', text: 'станції' },
  { id: 'unit_station_many', category: 'units', text: 'станцій' },
  { id: 'unit_station_loc_many', category: 'units', text: 'станціях' },
  { id: 'unit_plot_one', category: 'units', text: 'ділянка' },
  { id: 'unit_plot_few', category: 'units', text: 'ділянки' },
  { id: 'unit_plot_many', category: 'units', text: 'ділянок' },
  { id: 'unit_sensor_one', category: 'units', text: 'датчик' },
  { id: 'unit_sensor_few', category: 'units', text: 'датчики' },
  { id: 'unit_sensor_many', category: 'units', text: 'датчиків' },
  { id: 'unit_sensor_gen_one', category: 'units', text: 'датчика' },
  { id: 'unit_packet_one', category: 'units', text: 'пакет' },
  { id: 'unit_packet_few', category: 'units', text: 'пакети' },
  { id: 'unit_packet_many', category: 'units', text: 'пакетів' },
  { id: 'unit_application_one', category: 'units', text: 'прийом' },
  { id: 'unit_application_few', category: 'units', text: 'прийоми' },
  { id: 'unit_application_many', category: 'units', text: 'прийомів' },
  { id: 'unit_error_one', category: 'units', text: 'помилка' },
  { id: 'unit_error_acc_one', category: 'units', text: 'помилку' },
  { id: 'unit_error_few', category: 'units', text: 'помилки' },
  { id: 'unit_error_many', category: 'units', text: 'помилок' },
  { id: 'unit_record_one', category: 'units', text: 'запис' },
  { id: 'unit_record_few', category: 'units', text: 'записи' },
  { id: 'unit_record_many', category: 'units', text: 'записів' },
  { id: 'unit_reboot_one', category: 'units', text: 'перезапуск' },
  { id: 'unit_reboot_few', category: 'units', text: 'перезапуски' },
  { id: 'unit_reboot_many', category: 'units', text: 'перезапусків' },
  { id: 'unit_recovery_one', category: 'units', text: 'відновлення' },
  { id: 'unit_recovery_many', category: 'units', text: 'відновлень' },
  { id: 'unit_event_one', category: 'units', text: 'подія' },
  { id: 'unit_event_acc_one', category: 'units', text: 'подію' },
  { id: 'unit_event_few', category: 'units', text: 'події' },
  { id: 'unit_event_many', category: 'units', text: 'подій' },
  { id: 'unit_problem_one', category: 'units', text: 'проблема' },
  { id: 'unit_problem_acc_one', category: 'units', text: 'проблему' },
  { id: 'unit_problem_few', category: 'units', text: 'проблеми' },
  { id: 'unit_problem_many', category: 'units', text: 'проблем' },

  // =========================================================================
  // 15. summary — підсумкові повідомлення звітів
  // =========================================================================
  {
    id: 'summary_all_optimal',
    category: 'summary',
    text: 'Усі ділянки перебувають в оптимальному стані, терміновий полив наразі не потрібен.',
  },
  {
    id: 'summary_all_unavailable',
    category: 'summary',
    text: 'Усі станції наразі без актуальних даних або потребують технічної перевірки.',
  },
  {
    id: 'summary_action_required_urgent',
    category: 'summary',
    text: 'Першочергова рекомендація: запустіть полив на ділянках із дефіцитом вологи.',
  },
  {
    id: 'summary_action_required_prepare',
    category: 'summary',
    text: 'Підготуйте поливну систему до запланованих запусків найближчими днями.',
  },
  {
    id: 'summary_action_required_overwet',
    category: 'summary',
    text: 'На перезволожених ділянках утримайтеся від поливу до стабілізації вологості.',
  },
  {
    id: 'summary_technical_attention_needed',
    category: 'summary',
    text: 'Перевірте виявлені технічні зауваження в розділі технічної діагностики.',
  },
  {
    id: 'summary_morning_complete',
    category: 'summary',
    text: 'Ранковий звіт завершено. Гарного робочого дня.',
  },
  {
    id: 'summary_agronomic_complete',
    category: 'summary',
    text: 'Агрономічний звіт завершено.',
  },
  {
    id: 'summary_technical_complete',
    category: 'summary',
    text: 'Технічний звіт завершено.',
  },
];

// ===========================================================================
// Number fragments (0..99, hundreds 100..900, 1000, gender variants, ordinals 1..31, decimal/sign)
// ===========================================================================

const CARDINAL_UNITS_MASC = [
  'нуль',
  'один',
  'два',
  'три',
  'чотири',
  'п’ять',
  'шість',
  'сім',
  'вісім',
  'дев’ять',
];

const CARDINAL_TEENS = [
  'десять',
  'одинадцять',
  'дванадцять',
  'тринадцять',
  'чотирнадцять',
  'п’ятнадцять',
  'шістнадцять',
  'сімнадцять',
  'вісімнадцять',
  'дев’ятнадцять',
];

const CARDINAL_TENS = [
  '',
  '',
  'двадцять',
  'тридцять',
  'сорок',
  'п’ятдесят',
  'шістдесят',
  'сімдесят',
  'вісімдесят',
  'дев’яносто',
];

const CARDINAL_HUNDREDS: Array<[number, string]> = [
  [100, 'сто'],
  [200, 'двісті'],
  [300, 'триста'],
  [400, 'чотириста'],
  [500, 'п’ятсот'],
  [600, 'шістсот'],
  [700, 'сімсот'],
  [800, 'вісімсот'],
  [900, 'дев’ятсот'],
];

const ORDINAL_DAYS_1_TO_31: string[] = [
  'перший',
  'другий',
  'третій',
  'четвертий',
  'п’ятий',
  'шостий',
  'сьомий',
  'восьмий',
  'дев’ятий',
  'десятий',
  'одинадцятий',
  'дванадцятий',
  'тринадцятий',
  'чотирнадцятий',
  'п’ятнадцятий',
  'шістнадцятий',
  'сімнадцятий',
  'вісімнадцятий',
  'дев’ятнадцятий',
  'двадцятий',
  'двадцять перший',
  'двадцять другий',
  'двадцять третій',
  'двадцять четвертий',
  'двадцять п’ятий',
  'двадцять шостий',
  'двадцять сьомий',
  'двадцять восьмий',
  'двадцять дев’ятий',
  'тридцятий',
  'тридцять перший',
];

function buildNumberPhrases(): RawPhraseDef[] {
  const list: RawPhraseDef[] = [];

  // 0..19
  for (let n = 0; n <= 9; n++) {
    list.push({ id: `num_${n}`, category: 'numbers', text: CARDINAL_UNITS_MASC[n] });
  }
  for (let n = 10; n <= 19; n++) {
    list.push({ id: `num_${n}`, category: 'numbers', text: CARDINAL_TEENS[n - 10] });
  }

  // 20..99 (standalone tens and compound 21..99 for natural Ukrainian prosody)
  for (let t = 2; t <= 9; t++) {
    const tensWord = CARDINAL_TENS[t];
    list.push({ id: `num_${t * 10}`, category: 'numbers', text: tensWord });
    for (let u = 1; u <= 9; u++) {
      const value = t * 10 + u;
      list.push({
        id: `num_${value}`,
        category: 'numbers',
        text: `${tensWord} ${CARDINAL_UNITS_MASC[u]}`,
      });
    }
  }

  // Hundreds 100..900
  for (const [value, word] of CARDINAL_HUNDREDS) {
    list.push({ id: `num_${value}`, category: 'numbers', text: word });
  }

  // Thousands & feminine/neuter/case agreement forms needed for Ukrainian numerals
  list.push(
    { id: 'num_1000_one', category: 'numbers', text: 'тисяча' },
    { id: 'num_1000_few', category: 'numbers', text: 'тисячі' },
    { id: 'num_1000_many', category: 'numbers', text: 'тисяч' },
    { id: 'num_1_fem', category: 'numbers', text: 'одна' },
    { id: 'num_1_fem_acc', category: 'numbers', text: 'одну' },
    { id: 'num_1_neut', category: 'numbers', text: 'одне' },
    { id: 'num_1_loc', category: 'numbers', text: 'одній' },
    { id: 'num_2_fem', category: 'numbers', text: 'дві' },
    { id: 'num_2_loc', category: 'numbers', text: 'двох' },
    { id: 'num_minus', category: 'numbers', text: 'мінус' },
    { id: 'num_comma', category: 'numbers', text: 'кома' },
    { id: 'num_and_half', category: 'numbers', text: 'з половиною' }
  );

  // Ordinals 1..31 (for calendar dates and vegetation days)
  ORDINAL_DAYS_1_TO_31.forEach((word, idx) => {
    list.push({
      id: `num_ord_${idx + 1}`,
      category: 'numbers',
      text: word,
    });
  });

  return list;
}

function buildCropPhrases(): RawPhraseDef[] {
  return CROPS_DATABASE.map((crop) => ({
    id: `crop_${crop.id}`,
    category: 'crops',
    text: crop.name,
  }));
}

function buildGrowthStagePhrases(): RawPhraseDef[] {
  const seen = new Set<string>();
  const list: RawPhraseDef[] = [];

  for (const crop of CROPS_DATABASE) {
    for (const stage of crop.stages) {
      const spoken = sanitizeSpokenStage(stage.name);
      const norm = normalizeSpokenForDedup(spoken);
      if (seen.has(norm)) continue;
      seen.add(norm);
      list.push({
        id: `stage_${toSlugId(spoken)}`,
        category: 'growth_stages',
        text: spoken,
      });
    }
  }

  for (const stage of NURSERY_STAGES) {
    const spoken = sanitizeSpokenStage(stage.name);
    const norm = normalizeSpokenForDedup(spoken);
    if (seen.has(norm)) continue;
    seen.add(norm);
    list.push({
      id: `stage_nursery_${toSlugId(spoken)}`,
      category: 'growth_stages',
      text: spoken,
    });
  }

  return list;
}

function buildSoilMoisturePhrases(): RawPhraseDef[] {
  return SOIL_TYPES.map((soil) => ({
    id: `moisture_soil_${soil.id}`,
    category: 'moisture',
    text: sanitizeSpokenSoilName(soil.name),
  }));
}

/**
 * Builds the complete, deduplicated Ukrainian voice audio library dictionary
 * derived from the actual Voice Agronomist report constructions (morning,
 * agronomic short & detailed, and technical diagnostics reports).
 */
export function buildUkrainianVoiceDictionary(): VoiceDictionaryDocument {
  const combinedRaw: RawPhraseDef[] = [
    ...STATIC_PHRASES,
    ...buildCropPhrases(),
    ...buildGrowthStagePhrases(),
    ...buildSoilMoisturePhrases(),
    ...buildNumberPhrases(),
  ];

  const usedIds = new Set<string>();
  const usedFilenames = new Set<string>();
  const usedNormalizedTexts = new Set<string>();

  const entriesByCategory: Record<VoiceDictionaryCategory, VoiceDictionaryEntry[]> = {
    greetings: [],
    overview: [],
    fields: [],
    crops: [],
    growth_stages: [],
    moisture: [],
    irrigation: [],
    forecast: [],
    trends: [],
    technical: [],
    warnings: [],
    recovery: [],
    numbers: [],
    units: [],
    summary: [],
  };

  for (const raw of combinedRaw) {
    const cleanText = raw.text.replace(/\s+/g, ' ').trim();
    if (!cleanText) continue;

    const normText = normalizeSpokenForDedup(cleanText);
    const filename = `${raw.category}/${raw.id}.mp3`;

    if (usedIds.has(raw.id) || usedFilenames.has(filename) || usedNormalizedTexts.has(normText)) {
      continue;
    }

    usedIds.add(raw.id);
    usedFilenames.add(filename);
    usedNormalizedTexts.add(normText);

    entriesByCategory[raw.category].push({
      id: raw.id,
      category: raw.category,
      text: cleanText,
      filename,
      variables: raw.variables ? [...raw.variables] : [],
    });
  }

  const phrases: VoiceDictionaryEntry[] = [];
  const categoryCounts = {} as Record<VoiceDictionaryCategory, number>;

  for (const category of VOICE_DICTIONARY_CATEGORIES) {
    const catEntries = entriesByCategory[category];
    categoryCounts[category] = catEntries.length;
    phrases.push(...catEntries);
  }

  return {
    version: '1.0.0',
    language: 'uk',
    description:
      'Український словник аудіофрагментів модуля «Голосовий агроном» програми «Розумний полив 2.0» для майбутньої локальної аудіобібліотеки.',
    totalPhrases: phrases.length,
    categoryCounts,
    categories: VOICE_DICTIONARY_CATEGORIES,
    phrases,
  };
}

export function serializeUkrainianVoiceDictionary(): string {
  return `${JSON.stringify(buildUkrainianVoiceDictionary(), null, 2)}\n`;
}

/**
 * Triggers browser download of `voice_dictionary_uk.json` (intended for administrators).
 */
export function downloadUkrainianVoiceDictionary(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const jsonContent = serializeUkrainianVoiceDictionary();
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'voice_dictionary_uk.json';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
