import { TECHNICAL_VOICE_MESSAGE_CATALOG } from './technicalVoiceCatalog';

/**
 * Ukrainian Autonomous Voice Agronomist 2.0 — Static Audio Phrase Catalog.
 *
 * Single source of truth for:
 *  - public/audio/uk/manifest.json
 *  - audio_phrases.csv (used for batch synthesis in HolosTTS)
 *  - Runtime phrase ID sequencing & validation
 *
 * Categories match the directory layout under public/audio/uk/:
 *   common/ | numbers/ | crops/ | growth-stages/ | soil-types/ |
 *   irrigation-status/ | recommendations/ | units/ | technical/
 */

export type UkAudioCategory =
  | 'common'
  | 'numbers'
  | 'crops'
  | 'growth-stages'
  | 'soil-types'
  | 'irrigation-status'
  | 'recommendations'
  | 'units'
  | 'technical'
  | 'natural';

export interface UkAudioPhraseEntry {
  id: string;
  category: UkAudioCategory;
  filename: string;
  path: string;
  text: string;
}

export interface UkAudioManifest {
  version: string;
  language: 'uk-UA';
  format: 'mp3';
  basePath: string;
  generatedFor: 'HolosTTS';
  totalPhrases: number;
  categories: UkAudioCategory[];
  phrases: UkAudioPhraseEntry[];
}

export const UK_AUDIO_MANIFEST_VERSION = '2.2.2';
export const UK_AUDIO_BASE_PATH = '/audio/uk';
export const UK_AUDIO_MANIFEST_URL = `${UK_AUDIO_BASE_PATH}/manifest.json`;

export const UK_AUDIO_CATEGORIES: UkAudioCategory[] = [
  'common',
  'numbers',
  'crops',
  'growth-stages',
  'soil-types',
  'irrigation-status',
  'recommendations',
  'units',
  'technical',
  'natural',
];

function entry(category: UkAudioCategory, id: string, text: string): UkAudioPhraseEntry {
  const filename = `${category}/${id}.mp3`;
  return {
    id,
    category,
    filename,
    path: `${UK_AUDIO_BASE_PATH}/${filename}`,
    text,
  };
}

// ============================================================================
// 1. Common & summary phrases (common/)
// ============================================================================
const COMMON_PHRASES: UkAudioPhraseEntry[] = [
  entry('common', 'common_intro_short', 'Короткий агрономічний звіт про стан господарства.'),
  entry('common', 'common_intro_detailed', 'Детальний агрономічний звіт про стан господарства.'),
  entry(
    'common',
    'common_no_stations',
    'Наразі не підключено жодної станції моніторингу вологості ґрунту.'
  ),
  entry('common', 'common_in_system', 'У системі'),
  entry(
    'common',
    'common_all_optimal',
    'Усі ділянки перебувають в оптимальному стані, терміновий полив наразі не потрібен.'
  ),
  entry(
    'common',
    'common_all_unavailable',
    'Усі станції наразі без актуальних даних або потребують технічної перевірки.'
  ),
  entry('common', 'common_station_number', 'Станція номер'),
  entry('common', 'common_and', 'і'),
  entry('common', 'common_approx', 'орієнтовно'),
  entry('common', 'common_from_100', 'зі ста.'),

  // Summary status counts with exact Ukrainian noun/verb agreement
  entry('common', 'common_summary_urgent_1', 'Одна ділянка потребує термінового поливу.'),
  entry('common', 'common_summary_urgent_few', 'ділянки потребують термінового поливу.'),
  entry('common', 'common_summary_urgent_many', 'ділянок потребують термінового поливу.'),

  entry('common', 'common_summary_overwet_1', 'Одна ділянка має надлишок вологи.'),
  entry('common', 'common_summary_overwet_few', 'ділянки мають надлишок вологи.'),
  entry('common', 'common_summary_overwet_many', 'ділянок мають надлишок вологи.'),

  entry('common', 'common_summary_prepare_1', 'Одна ділянка готується до поливу.'),
  entry('common', 'common_summary_prepare_few', 'ділянки готуються до поливу.'),
  entry('common', 'common_summary_prepare_many', 'ділянок готуються до поливу.'),

  entry('common', 'common_summary_optimal_1', 'Одна ділянка в оптимальному стані.'),
  entry('common', 'common_summary_optimal_few', 'ділянки в оптимальному стані.'),
  entry('common', 'common_summary_optimal_many', 'ділянок в оптимальному стані.'),

  entry('common', 'common_summary_unavailable_1', 'Одна станція без актуальних даних.'),
  entry('common', 'common_summary_unavailable_few', 'станції без актуальних даних.'),
  entry('common', 'common_summary_unavailable_many', 'станцій без актуальних даних.'),

  // Station metric lead-in phrases
  entry('common', 'common_aw_is', 'Запас доступної води становить'),
  entry('common', 'common_threshold_is', 'Передполивний поріг становить'),
  entry('common', 'common_relative_index_is', 'Відносний індекс вологості становить'),
  entry('common', 'common_soil_temp_is', 'Температура ґрунту становить'),
  entry('common', 'common_daily_etc_is', 'Добова витрата вологи культурою становить'),
  entry('common', 'common_relative_mode', 'Відносний режим вимірювання.'),

  // Next irrigation forecast timing phrases
  entry('common', 'common_next_irrigation', 'Орієнтовний наступний полив'),
  entry('common', 'common_forecast_threshold', 'Прогноз досягнення передполивного порогу'),
  entry('common', 'common_today', 'сьогодні.'),
  entry('common', 'common_tomorrow', 'завтра.'),
  entry('common', 'common_day_after_tomorrow', 'післязавтра.'),
  entry('common', 'common_in_time', 'через'),
  entry('common', 'common_rain_expected', 'Очікуються опади, потреба в поливі може зміститися.'),
  entry('common', 'common_beyond_horizon', 'Полив у найближчі дні не прогнозується.'),
  entry('common', 'common_forecast_undetermined', 'Дата наступного поливу наразі не визначена.'),
  entry(
    'common',
    'common_forecast_insufficient_weather',
    'Недостатньо погодних даних для прогнозу дати наступного поливу.'
  ),
  entry(
    'common',
    'common_forecast_stale_weather',
    'Погодні дані застаріли, оновіть прогноз для визначення дати наступного поливу.'
  ),
  entry(
    'common',
    'common_forecast_enable_agronomic',
    'Для прогнозу дати наступного поливу увімкніть агрономічний режим.'
  ),
  entry('common', 'common_report_complete', 'Агрономічний звіт завершено.'),
];

// ============================================================================
// 2. Numbers 0..100, feminine forms, hundreds, thousands, minus & decimals (numbers/)
// ============================================================================
const UK_UNITS_0_19 = [
  'нуль',
  'один',
  'два',
  'три',
  'чотири',
  "п'ять",
  'шість',
  'сім',
  'вісім',
  "дев'ять",
  'десять',
  'одинадцять',
  'дванадцять',
  'тринадцять',
  'чотирнадцять',
  "п'ятнадцять",
  'шістнадцять',
  'сімнадцять',
  'вісімнадцять',
  "дев'ятнадцять",
];

const UK_TENS: Record<number, string> = {
  20: 'двадцять',
  30: 'тридцять',
  40: 'сорок',
  50: "п'ятдесят",
  60: 'шістдесят',
  70: 'сімдесят',
  80: 'вісімдесят',
  90: "дев'яносто",
};

function buildUkNumberWord0To100(n: number): string {
  if (n < 20) return UK_UNITS_0_19[n];
  if (n === 100) return 'сто';
  const tens = Math.floor(n / 10) * 10;
  const ones = n % 10;
  return ones === 0 ? UK_TENS[tens] : `${UK_TENS[tens]} ${UK_UNITS_0_19[ones]}`;
}

const NUMBER_PHRASES: UkAudioPhraseEntry[] = [
  // Exact 0..100 individual recordings for natural prosody
  ...Array.from({ length: 101 }, (_, n) =>
    entry('numbers', `num_${n}`, buildUkNumberWord0To100(n))
  ),
  // Feminine / accusative agreement forms (одна станція, дві години, одну годину, одна ціла)
  entry('numbers', 'num_1_fem', 'одна'),
  entry('numbers', 'num_1_fem_acc', 'одну'),
  entry('numbers', 'num_2_fem', 'дві'),
  // Hundreds > 100 for compound numbers (norms m³/ha, total volumes m³)
  entry('numbers', 'num_200', 'двісті'),
  entry('numbers', 'num_300', 'триста'),
  entry('numbers', 'num_400', 'чотириста'),
  entry('numbers', 'num_500', "п'ятсот"),
  entry('numbers', 'num_600', 'шістсот'),
  entry('numbers', 'num_700', 'сімсот'),
  entry('numbers', 'num_800', 'вісімсот'),
  entry('numbers', 'num_900', "дев'ятсот"),
  // Thousands for large field irrigation volumes
  entry('numbers', 'num_1000_one', 'тисяча'),
  entry('numbers', 'num_1000_few', 'тисячі'),
  entry('numbers', 'num_1000_many', 'тисяч'),
  // Negative & decimal connectors
  entry('numbers', 'num_minus', 'мінус'),
  entry('numbers', 'num_whole_one', 'ціла'),
  entry('numbers', 'num_whole_few', 'цілі'),
  entry('numbers', 'num_whole_many', 'цілих'),
  entry('numbers', 'num_tenth_one', 'десята'),
  entry('numbers', 'num_tenth_few', 'десяті'),
  entry('numbers', 'num_tenth_many', 'десятих'),
];

// ============================================================================
// 3. Crops supported by CROPS_DATABASE (crops/)
// ============================================================================
const CROP_PHRASES: UkAudioPhraseEntry[] = [
  entry('crops', 'crop_tomato', 'Томати.'),
  entry('crops', 'crop_pepper', 'Перець.'),
  entry('crops', 'crop_eggplant', 'Баклажан.'),
  entry('crops', 'crop_cabbage', 'Капуста.'),
  entry('crops', 'crop_broccoli', 'Броколі.'),
  entry('crops', 'crop_cucumber', 'Огірок.'),
  entry('crops', 'crop_zucchini', 'Кабачок.'),
  entry('crops', 'crop_onion', 'Цибуля.'),
  entry('crops', 'crop_carrot', 'Морква.'),
  entry('crops', 'crop_watermelon', 'Кавун.'),
  entry('crops', 'crop_celery', 'Селера.'),
];

// ============================================================================
// 4. Growth stages for all crops + nursery stages (growth-stages/)
// ============================================================================
const GROWTH_STAGE_PHRASES: UkAudioPhraseEntry[] = [
  entry('growth-stages', 'stage_establishment_transplant', 'Фаза приживлення розсади.'),
  entry('growth-stages', 'stage_establishment_emergence', 'Фаза сходів і приживлення.'),
  entry('growth-stages', 'stage_establishment_rooting', 'Фаза сходів і вкорінення.'),
  entry('growth-stages', 'stage_emergence', 'Фаза сходів.'),
  entry('growth-stages', 'stage_vegetative', 'Фаза вегетативного розвитку.'),
  entry('growth-stages', 'stage_rosette', 'Фаза формування розетки.'),
  entry('growth-stages', 'stage_vine_growth', 'Фаза росту батогів.'),
  entry('growth-stages', 'stage_onion_leaf_growth', 'Фаза росту пера.'),
  entry('growth-stages', 'stage_carrot_leaf_growth', 'Фаза росту гички.'),
  entry('growth-stages', 'stage_flowering', 'Фаза цвітіння.'),
  entry('growth-stages', 'stage_head_start', "Фаза зав'язування головки."),
  entry('growth-stages', 'stage_head_init', 'Фаза закладання суцвіття.'),
  entry('growth-stages', 'stage_bulb_init', 'Фаза формування цибулини.'),
  entry('growth-stages', 'stage_root_thickening', 'Фаза потовщення коренеплоду.'),
  entry('growth-stages', 'stage_stalk_growth', 'Фаза формування черешків і коренеплоду.'),
  entry('growth-stages', 'stage_fruit_set', 'Фаза формування плодів.'),
  entry('growth-stages', 'stage_head_fill_cabbage', 'Фаза наливу головки.'),
  entry('growth-stages', 'stage_head_fill_broccoli', 'Фаза формування головки.'),
  entry('growth-stages', 'stage_fruiting', 'Фаза плодоношення.'),
  entry('growth-stages', 'stage_bulb_fill', 'Фаза наливу цибулини.'),
  entry('growth-stages', 'stage_root_fill', 'Фаза активного наливу коренеплоду.'),
  entry('growth-stages', 'stage_fruit_fill', 'Фаза наливу плодів.'),
  entry('growth-stages', 'stage_bulk_fill', 'Фаза наливу маси.'),
  entry('growth-stages', 'stage_ripening', 'Фаза дозрівання.'),
  entry('growth-stages', 'stage_maturity_cabbage', 'Фаза технічної стиглості.'),
  entry('growth-stages', 'stage_harvest', 'Фаза збирання врожаю.'),
  entry('growth-stages', 'stage_late_cucumber', 'Фаза пізнього збору.'),
  entry('growth-stages', 'stage_late_zucchini', 'Фаза завершення збору.'),
  entry('growth-stages', 'stage_ripening_onion', 'Фаза дозрівання та підсушування.'),
  entry('growth-stages', 'stage_maturity_celery', 'Передзбиральний період.'),
  // Nursery (greenhouse seedlings) stages
  entry('growth-stages', 'stage_nursery_germination', 'Розсадник, фаза проростання та сходів.'),
  entry('growth-stages', 'stage_nursery_cotyledon', "Розсадник, фаза сім'ядоль та пікірування."),
  entry('growth-stages', 'stage_nursery_active', 'Розсадник, фаза активного росту розсади.'),
  entry('growth-stages', 'stage_nursery_hardening', 'Розсадник, фаза загартування перед висадкою.'),
];

// ============================================================================
// 5. Soil types from SOIL_TYPES (soil-types/)
// ============================================================================
const SOIL_TYPE_PHRASES: UkAudioPhraseEntry[] = [
  entry('soil-types', 'soil_sand', 'Тип ґрунту — піщаний.'),
  entry('soil-types', 'soil_sandy_loam', 'Тип ґрунту — супіщаний.'),
  entry('soil-types', 'soil_loam', 'Тип ґрунту — суглинковий.'),
  entry('soil-types', 'soil_clay_loam', 'Тип ґрунту — важкосуглинковий.'),
  entry('soil-types', 'soil_clay', 'Тип ґрунту — глинистий.'),
  entry('soil-types', 'soil_peat_mix', "Тип ґрунту — торф'яний субстрат."),
  entry('soil-types', 'soil_loamy_sand', 'Тип ґрунту — легкий супісок.'),
  entry('soil-types', 'soil_silt_loam', 'Тип ґрунту — пилуватий суглинок.'),
  entry('soil-types', 'soil_sandy_clay_loam', 'Тип ґрунту — піщано-глинистий суглинок.'),
  entry('soil-types', 'soil_silty_clay_loam', 'Тип ґрунту — пилувато-глинистий суглинок.'),
];

// ============================================================================
// 6. Moisture statuses & dynamics (irrigation-status/)
// ============================================================================
const IRRIGATION_STATUS_PHRASES: UkAudioPhraseEntry[] = [
  entry('irrigation-status', 'status_irrigate_now', 'Потрібен терміновий полив.'),
  entry('irrigation-status', 'status_overwet', 'Зафіксовано надлишок вологи в кореневій зоні.'),
  entry(
    'irrigation-status',
    'status_prepare',
    'Вологість наближається до передполивного порогу, підготуйтеся до поливу.'
  ),
  entry(
    'irrigation-status',
    'status_optimal',
    'Вологість у межах норми, полив наразі не потрібен.'
  ),
  entry('irrigation-status', 'status_no_irrigation_short', 'Полив наразі не потрібен.'),
  entry('irrigation-status', 'status_above_fc', 'Рівень вологи вище польової вологоємності.'),
  entry(
    'irrigation-status',
    'trend_rising_fast',
    'Зафіксовано помітне підвищення вологості ґрунту.'
  ),
  entry(
    'irrigation-status',
    'trend_falling_fast',
    'Вологість ґрунту знижується прискореними темпами.'
  ),
  entry(
    'irrigation-status',
    'trend_slow',
    'Вологість ґрунту змінюється без різких перепадів.'
  ),
];

// ============================================================================
// 7. Irrigation recommendations & norms (recommendations/)
// ============================================================================
const RECOMMENDATION_PHRASES: UkAudioPhraseEntry[] = [
  entry(
    'recommendations',
    'rec_irrigate_soon',
    'Рекомендується провести полив найближчим часом до відновлення оптимального запасу вологи.'
  ),
  entry(
    'recommendations',
    'rec_do_not_irrigate_overwet',
    'Полив наразі не потрібен, утримайтеся від зрошення до природного підсихання ґрунту.'
  ),
  entry(
    'recommendations',
    'rec_prepare_system',
    'Підготуйте систему зрошення, полив може знадобитися найближчим часом.'
  ),
  entry('recommendations', 'rec_norm_recommended', 'Рекомендована норма поливу становить'),
  entry('recommendations', 'rec_norm_indicative', 'Орієнтовна норма поливу становить'),
  entry('recommendations', 'rec_total_volume', "Загальний об'єм води на ділянку становить"),
  entry('recommendations', 'rec_duration', 'Орієнтовна тривалість поливу становить'),
  entry('recommendations', 'rec_split_prefix', 'Рекомендується розділити полив на'),
  entry('recommendations', 'rec_split_applications_few', 'прийоми по'),
  entry('recommendations', 'rec_split_applications_many', 'прийомів по'),
];

// ============================================================================
// 8. Measurement units with Ukrainian declensions (units/)
// ============================================================================
const UNIT_PHRASES: UkAudioPhraseEntry[] = [
  entry('units', 'unit_station_one', 'станція.'),
  entry('units', 'unit_station_few', 'станції.'),
  entry('units', 'unit_station_many', 'станцій.'),

  entry('units', 'unit_percent_one', 'відсоток.'),
  entry('units', 'unit_percent_few', 'відсотки.'),
  entry('units', 'unit_percent_many', 'відсотків.'),
  entry('units', 'unit_percent_frac', 'відсотка.'),

  entry('units', 'unit_degree_one', 'градус Цельсія.'),
  entry('units', 'unit_degree_few', 'градуси Цельсія.'),
  entry('units', 'unit_degree_many', 'градусів Цельсія.'),
  entry('units', 'unit_degree_frac', 'градуса Цельсія.'),

  entry('units', 'unit_m3_ha_one', 'кубометр на гектар.'),
  entry('units', 'unit_m3_ha_few', 'кубометри на гектар.'),
  entry('units', 'unit_m3_ha_many', 'кубометрів на гектар.'),
  entry('units', 'unit_m3_ha_frac', 'кубометра на гектар.'),

  entry('units', 'unit_m3_one', 'кубометр.'),
  entry('units', 'unit_m3_few', 'кубометри.'),
  entry('units', 'unit_m3_many', 'кубометрів.'),
  entry('units', 'unit_m3_frac', 'кубометра.'),

  entry('units', 'unit_mm_day_one', 'міліметр на добу.'),
  entry('units', 'unit_mm_day_few', 'міліметри на добу.'),
  entry('units', 'unit_mm_day_many', 'міліметрів на добу.'),
  entry('units', 'unit_mm_day_frac', 'міліметра на добу.'),

  entry('units', 'unit_mm_one', 'міліметр.'),
  entry('units', 'unit_mm_few', 'міліметри.'),
  entry('units', 'unit_mm_many', 'міліметрів.'),
  entry('units', 'unit_mm_frac', 'міліметра.'),

  entry('units', 'unit_hour_one', 'година'),
  entry('units', 'unit_hour_one_acc', 'годину.'),
  entry('units', 'unit_hour_few', 'години'),
  entry('units', 'unit_hour_many', 'годин'),

  entry('units', 'unit_minute_one', 'хвилина.'),
  entry('units', 'unit_minute_few', 'хвилини.'),
  entry('units', 'unit_minute_many', 'хвилин.'),

  entry('units', 'unit_day_one', 'День.'),
  entry('units', 'unit_day_few', 'Дні.'),
  entry('units', 'unit_day_many', 'Днів.'),
];

// ============================================================================
// 9. Technical station status & battery warnings (technical/)
// ============================================================================
const TECHNICAL_PHRASES: UkAudioPhraseEntry[] = [
  entry(
    'technical',
    'tech_offline',
    'Станція наразі не передає актуальні дані. Агрономічна оцінка вологості тимчасово недоступна.'
  ),
  entry(
    'technical',
    'tech_offline_check',
    "Рекомендується перевірити зв'язок і живлення станції."
  ),
  entry(
    'technical',
    'tech_sensor_air',
    'Показники датчика можуть свідчити про контакт із повітрям. Агрономічна оцінка недоступна, перевірте щільність встановлення сенсора в ґрунті.'
  ),
  entry(
    'technical',
    'tech_sensor_out_of_range',
    "Зафіксовано некоректний сигнал поза робочим діапазоном датчика. Перевірте кабель, роз'єми та калібрування станції."
  ),
  entry(
    'technical',
    'tech_sensor_delay',
    'Виявлено технічну затримку або збій у передачі даних. Поточна агрономічна оцінка недоступна, перевірте станцію.'
  ),
  entry(
    'technical',
    'tech_battery_low',
    'Зверніть увагу: низький рівень заряду акумулятора станції. Залишилося'
  ),
  entry(
    'technical',
    'tech_battery_critical',
    'Увага: критично низький рівень заряду акумулятора станції. Залишилося'
  ),
  entry('technical', 'tech_battery_recharge', 'Потрібна термінова підзарядка.'),
  entry('technical', 'tech_battery_ok', 'Технічний стан станції в нормі.'),
  entry(
    'technical',
    'tech_summary_low_battery_1',
    'Зверніть увагу: на одній станції зафіксовано низький заряд акумулятора.'
  ),
  entry(
    'technical',
    'tech_summary_low_battery_many',
    'Зверніть увагу: на кількох станціях зафіксовано низький заряд акумулятора.'
  ),
];

export const UK_AUDIO_PHRASES: UkAudioPhraseEntry[] = [
  ...COMMON_PHRASES,
  ...NUMBER_PHRASES,
  ...CROP_PHRASES,
  ...GROWTH_STAGE_PHRASES,
  ...SOIL_TYPE_PHRASES,
  ...IRRIGATION_STATUS_PHRASES,
  ...RECOMMENDATION_PHRASES,
  ...UNIT_PHRASES,
  ...TECHNICAL_PHRASES,
  entry('technical', 'tech_intro', 'Технічний звіт про стан господарства.'),
  entry('technical', 'tech_no_data', 'Технічні діагностичні дані наразі недоступні.'),
  entry('technical', 'tech_summary_issues', 'За результатами діагностики зафіксовано проблеми, що потребують уваги.'),
  entry('technical', 'tech_summary_info', 'Зафіксовано інформаційні події. Докладні показники доступні в текстовому звіті.'),
  entry('technical', 'tech_target_receiver', 'Приймач номер'),
  entry('technical', 'tech_target_receiver_generic', 'Стосовно приймача, зазначеного в текстовому звіті.'),
  entry('technical', 'tech_target_station_generic', 'Стосовно станції, зазначеної в текстовому звіті.'),
  entry('technical', 'tech_details_on_screen', 'Додаткові дані та точні показники наведено у текстовому звіті.'),
  entry('technical', 'tech_morning_alerts', 'Технічні попередження, що впливають на планування поливу.'),
  entry('technical', 'tech_reliability_note', 'Зверніть увагу на достовірність даних цієї станції. Подробиці наведено в текстовому звіті.'),
  entry('common', 'common_summary_urgent_one_tail', 'ділянка потребує термінового поливу.'),
  entry('common', 'common_summary_overwet_one_tail', 'ділянка має надлишок вологи.'),
  entry('common', 'common_summary_prepare_one_tail', 'ділянка готується до поливу.'),
  entry('common', 'common_summary_optimal_one_tail', 'ділянка в оптимальному стані.'),
  entry('common', 'common_summary_unavailable_one_tail', 'станція без актуальних даних.'),
  entry('common', 'common_intro_morning', 'Ранковий звіт про стан господарства.'),
  ...Object.values(TECHNICAL_VOICE_MESSAGE_CATALOG).map(p => entry('technical', p.id, p.templateUk)),
  entry('natural', "natural_station_1", "Станція номер один."),
  entry('natural', "natural_station_2", "Станція номер два."),
  entry('natural', "natural_station_3", "Станція номер три."),
  entry('natural', "natural_station_4", "Станція номер чотири."),
  entry('natural', "natural_station_5", "Станція номер п'ять."),
  entry('natural', "natural_station_6", "Станція номер шість."),
  entry('natural', "natural_station_7", "Станція номер сім."),
  entry('natural', "natural_station_8", "Станція номер вісім."),
  entry('natural', "natural_station_9", "Станція номер дев'ять."),
  entry('natural', "natural_station_10", "Станція номер десять."),
  entry('natural', "natural_station_11", "Станція номер одинадцять."),
  entry('natural', "natural_station_12", "Станція номер дванадцять."),
  entry('natural', "natural_station_13", "Станція номер тринадцять."),
  entry('natural', "natural_station_14", "Станція номер чотирнадцять."),
  entry('natural', "natural_station_15", "Станція номер п'ятнадцять."),
  entry('natural', "natural_station_16", "Станція номер шістнадцять."),
  entry('natural', "natural_station_17", "Станція номер сімнадцять."),
  entry('natural', "natural_station_18", "Станція номер вісімнадцять."),
  entry('natural', "natural_station_19", "Станція номер дев'ятнадцять."),
  entry('natural', "natural_station_20", "Станція номер двадцять."),
  entry('natural', "natural_station_21", "Станція номер двадцять один."),
  entry('natural', "natural_station_22", "Станція номер двадцять два."),
  entry('natural', "natural_station_23", "Станція номер двадцять три."),
  entry('natural', "natural_station_24", "Станція номер двадцять чотири."),
  entry('natural', "natural_station_25", "Станція номер двадцять п'ять."),
  entry('natural', "natural_station_26", "Станція номер двадцять шість."),
  entry('natural', "natural_station_27", "Станція номер двадцять сім."),
  entry('natural', "natural_station_28", "Станція номер двадцять вісім."),
  entry('natural', "natural_station_29", "Станція номер двадцять дев'ять."),
  entry('natural', "natural_station_30", "Станція номер тридцять."),
  entry('natural', "natural_crop_tomato", "Культура томати."),
  entry('natural', "natural_crop_pepper", "Культура перець."),
  entry('natural', "natural_crop_eggplant", "Культура баклажан."),
  entry('natural', "natural_crop_cabbage", "Культура капуста."),
  entry('natural', "natural_crop_broccoli", "Культура броколі."),
  entry('natural', "natural_crop_cucumber", "Культура огірок."),
  entry('natural', "natural_crop_zucchini", "Культура кабачок."),
  entry('natural', "natural_crop_onion", "Культура цибуля."),
  entry('natural', "natural_crop_carrot", "Культура морква."),
  entry('natural', "natural_crop_watermelon", "Культура кавун."),
  entry('natural', "natural_crop_celery", "Культура селера."),
  entry('natural', "natural_aw_0", "Запас доступної води становить нуль відсотків."),
  entry('natural', "natural_aw_1", "Запас доступної води становить один відсоток."),
  entry('natural', "natural_aw_2", "Запас доступної води становить два відсотки."),
  entry('natural', "natural_aw_3", "Запас доступної води становить три відсотки."),
  entry('natural', "natural_aw_4", "Запас доступної води становить чотири відсотки."),
  entry('natural', "natural_aw_5", "Запас доступної води становить п'ять відсотків."),
  entry('natural', "natural_aw_6", "Запас доступної води становить шість відсотків."),
  entry('natural', "natural_aw_7", "Запас доступної води становить сім відсотків."),
  entry('natural', "natural_aw_8", "Запас доступної води становить вісім відсотків."),
  entry('natural', "natural_aw_9", "Запас доступної води становить дев'ять відсотків."),
  entry('natural', "natural_aw_10", "Запас доступної води становить десять відсотків."),
  entry('natural', "natural_aw_11", "Запас доступної води становить одинадцять відсотків."),
  entry('natural', "natural_aw_12", "Запас доступної води становить дванадцять відсотків."),
  entry('natural', "natural_aw_13", "Запас доступної води становить тринадцять відсотків."),
  entry('natural', "natural_aw_14", "Запас доступної води становить чотирнадцять відсотків."),
  entry('natural', "natural_aw_15", "Запас доступної води становить п'ятнадцять відсотків."),
  entry('natural', "natural_aw_16", "Запас доступної води становить шістнадцять відсотків."),
  entry('natural', "natural_aw_17", "Запас доступної води становить сімнадцять відсотків."),
  entry('natural', "natural_aw_18", "Запас доступної води становить вісімнадцять відсотків."),
  entry('natural', "natural_aw_19", "Запас доступної води становить дев'ятнадцять відсотків."),
  entry('natural', "natural_aw_20", "Запас доступної води становить двадцять відсотків."),
  entry('natural', "natural_aw_21", "Запас доступної води становить двадцять один відсоток."),
  entry('natural', "natural_aw_22", "Запас доступної води становить двадцять два відсотки."),
  entry('natural', "natural_aw_23", "Запас доступної води становить двадцять три відсотки."),
  entry('natural', "natural_aw_24", "Запас доступної води становить двадцять чотири відсотки."),
  entry('natural', "natural_aw_25", "Запас доступної води становить двадцять п'ять відсотків."),
  entry('natural', "natural_aw_26", "Запас доступної води становить двадцять шість відсотків."),
  entry('natural', "natural_aw_27", "Запас доступної води становить двадцять сім відсотків."),
  entry('natural', "natural_aw_28", "Запас доступної води становить двадцять вісім відсотків."),
  entry('natural', "natural_aw_29", "Запас доступної води становить двадцять дев'ять відсотків."),
  entry('natural', "natural_aw_30", "Запас доступної води становить тридцять відсотків."),
  entry('natural', "natural_aw_31", "Запас доступної води становить тридцять один відсоток."),
  entry('natural', "natural_aw_32", "Запас доступної води становить тридцять два відсотки."),
  entry('natural', "natural_aw_33", "Запас доступної води становить тридцять три відсотки."),
  entry('natural', "natural_aw_34", "Запас доступної води становить тридцять чотири відсотки."),
  entry('natural', "natural_aw_35", "Запас доступної води становить тридцять п'ять відсотків."),
  entry('natural', "natural_aw_36", "Запас доступної води становить тридцять шість відсотків."),
  entry('natural', "natural_aw_37", "Запас доступної води становить тридцять сім відсотків."),
  entry('natural', "natural_aw_38", "Запас доступної води становить тридцять вісім відсотків."),
  entry('natural', "natural_aw_39", "Запас доступної води становить тридцять дев'ять відсотків."),
  entry('natural', "natural_aw_40", "Запас доступної води становить сорок відсотків."),
  entry('natural', "natural_aw_41", "Запас доступної води становить сорок один відсоток."),
  entry('natural', "natural_aw_42", "Запас доступної води становить сорок два відсотки."),
  entry('natural', "natural_aw_43", "Запас доступної води становить сорок три відсотки."),
  entry('natural', "natural_aw_44", "Запас доступної води становить сорок чотири відсотки."),
  entry('natural', "natural_aw_45", "Запас доступної води становить сорок п'ять відсотків."),
  entry('natural', "natural_aw_46", "Запас доступної води становить сорок шість відсотків."),
  entry('natural', "natural_aw_47", "Запас доступної води становить сорок сім відсотків."),
  entry('natural', "natural_aw_48", "Запас доступної води становить сорок вісім відсотків."),
  entry('natural', "natural_aw_49", "Запас доступної води становить сорок дев'ять відсотків."),
  entry('natural', "natural_aw_50", "Запас доступної води становить п'ятдесят відсотків."),
  entry('natural', "natural_aw_51", "Запас доступної води становить п'ятдесят один відсоток."),
  entry('natural', "natural_aw_52", "Запас доступної води становить п'ятдесят два відсотки."),
  entry('natural', "natural_aw_53", "Запас доступної води становить п'ятдесят три відсотки."),
  entry('natural', "natural_aw_54", "Запас доступної води становить п'ятдесят чотири відсотки."),
  entry('natural', "natural_aw_55", "Запас доступної води становить п'ятдесят п'ять відсотків."),
  entry('natural', "natural_aw_56", "Запас доступної води становить п'ятдесят шість відсотків."),
  entry('natural', "natural_aw_57", "Запас доступної води становить п'ятдесят сім відсотків."),
  entry('natural', "natural_aw_58", "Запас доступної води становить п'ятдесят вісім відсотків."),
  entry('natural', "natural_aw_59", "Запас доступної води становить п'ятдесят дев'ять відсотків."),
  entry('natural', "natural_aw_60", "Запас доступної води становить шістдесят відсотків."),
  entry('natural', "natural_aw_61", "Запас доступної води становить шістдесят один відсоток."),
  entry('natural', "natural_aw_62", "Запас доступної води становить шістдесят два відсотки."),
  entry('natural', "natural_aw_63", "Запас доступної води становить шістдесят три відсотки."),
  entry('natural', "natural_aw_64", "Запас доступної води становить шістдесят чотири відсотки."),
  entry('natural', "natural_aw_65", "Запас доступної води становить шістдесят п'ять відсотків."),
  entry('natural', "natural_aw_66", "Запас доступної води становить шістдесят шість відсотків."),
  entry('natural', "natural_aw_67", "Запас доступної води становить шістдесят сім відсотків."),
  entry('natural', "natural_aw_68", "Запас доступної води становить шістдесят вісім відсотків."),
  entry('natural', "natural_aw_69", "Запас доступної води становить шістдесят дев'ять відсотків."),
  entry('natural', "natural_aw_70", "Запас доступної води становить сімдесят відсотків."),
  entry('natural', "natural_aw_71", "Запас доступної води становить сімдесят один відсоток."),
  entry('natural', "natural_aw_72", "Запас доступної води становить сімдесят два відсотки."),
  entry('natural', "natural_aw_73", "Запас доступної води становить сімдесят три відсотки."),
  entry('natural', "natural_aw_74", "Запас доступної води становить сімдесят чотири відсотки."),
  entry('natural', "natural_aw_75", "Запас доступної води становить сімдесят п'ять відсотків."),
  entry('natural', "natural_aw_76", "Запас доступної води становить сімдесят шість відсотків."),
  entry('natural', "natural_aw_77", "Запас доступної води становить сімдесят сім відсотків."),
  entry('natural', "natural_aw_78", "Запас доступної води становить сімдесят вісім відсотків."),
  entry('natural', "natural_aw_79", "Запас доступної води становить сімдесят дев'ять відсотків."),
  entry('natural', "natural_aw_80", "Запас доступної води становить вісімдесят відсотків."),
  entry('natural', "natural_aw_81", "Запас доступної води становить вісімдесят один відсоток."),
  entry('natural', "natural_aw_82", "Запас доступної води становить вісімдесят два відсотки."),
  entry('natural', "natural_aw_83", "Запас доступної води становить вісімдесят три відсотки."),
  entry('natural', "natural_aw_84", "Запас доступної води становить вісімдесят чотири відсотки."),
  entry('natural', "natural_aw_85", "Запас доступної води становить вісімдесят п'ять відсотків."),
  entry('natural', "natural_aw_86", "Запас доступної води становить вісімдесят шість відсотків."),
  entry('natural', "natural_aw_87", "Запас доступної води становить вісімдесят сім відсотків."),
  entry('natural', "natural_aw_88", "Запас доступної води становить вісімдесят вісім відсотків."),
  entry('natural', "natural_aw_89", "Запас доступної води становить вісімдесят дев'ять відсотків."),
  entry('natural', "natural_aw_90", "Запас доступної води становить дев'яносто відсотків."),
  entry('natural', "natural_aw_91", "Запас доступної води становить дев'яносто один відсоток."),
  entry('natural', "natural_aw_92", "Запас доступної води становить дев'яносто два відсотки."),
  entry('natural', "natural_aw_93", "Запас доступної води становить дев'яносто три відсотки."),
  entry('natural', "natural_aw_94", "Запас доступної води становить дев'яносто чотири відсотки."),
  entry('natural', "natural_aw_95", "Запас доступної води становить дев'яносто п'ять відсотків."),
  entry('natural', "natural_aw_96", "Запас доступної води становить дев'яносто шість відсотків."),
  entry('natural', "natural_aw_97", "Запас доступної води становить дев'яносто сім відсотків."),
  entry('natural', "natural_aw_98", "Запас доступної води становить дев'яносто вісім відсотків."),
  entry('natural', "natural_aw_99", "Запас доступної води становить дев'яносто дев'ять відсотків."),
  entry('natural', "natural_aw_100", "Запас доступної води становить сто відсотків."),
  entry('natural', "natural_temp_neg_10", "Температура ґрунту становить мінус десять градусів Цельсія."),
  entry('natural', "natural_temp_neg_9", "Температура ґрунту становить мінус дев'ять градусів Цельсія."),
  entry('natural', "natural_temp_neg_8", "Температура ґрунту становить мінус вісім градусів Цельсія."),
  entry('natural', "natural_temp_neg_7", "Температура ґрунту становить мінус сім градусів Цельсія."),
  entry('natural', "natural_temp_neg_6", "Температура ґрунту становить мінус шість градусів Цельсія."),
  entry('natural', "natural_temp_neg_5", "Температура ґрунту становить мінус п'ять градусів Цельсія."),
  entry('natural', "natural_temp_neg_4", "Температура ґрунту становить мінус чотири градуси Цельсія."),
  entry('natural', "natural_temp_neg_3", "Температура ґрунту становить мінус три градуси Цельсія."),
  entry('natural', "natural_temp_neg_2", "Температура ґрунту становить мінус два градуси Цельсія."),
  entry('natural', "natural_temp_neg_1", "Температура ґрунту становить мінус один градус Цельсія."),
  entry('natural', "natural_temp_0", "Температура ґрунту становить нуль градусів Цельсія."),
  entry('natural', "natural_temp_1", "Температура ґрунту становить один градус Цельсія."),
  entry('natural', "natural_temp_2", "Температура ґрунту становить два градуси Цельсія."),
  entry('natural', "natural_temp_3", "Температура ґрунту становить три градуси Цельсія."),
  entry('natural', "natural_temp_4", "Температура ґрунту становить чотири градуси Цельсія."),
  entry('natural', "natural_temp_5", "Температура ґрунту становить п'ять градусів Цельсія."),
  entry('natural', "natural_temp_6", "Температура ґрунту становить шість градусів Цельсія."),
  entry('natural', "natural_temp_7", "Температура ґрунту становить сім градусів Цельсія."),
  entry('natural', "natural_temp_8", "Температура ґрунту становить вісім градусів Цельсія."),
  entry('natural', "natural_temp_9", "Температура ґрунту становить дев'ять градусів Цельсія."),
  entry('natural', "natural_temp_10", "Температура ґрунту становить десять градусів Цельсія."),
  entry('natural', "natural_temp_11", "Температура ґрунту становить одинадцять градусів Цельсія."),
  entry('natural', "natural_temp_12", "Температура ґрунту становить дванадцять градусів Цельсія."),
  entry('natural', "natural_temp_13", "Температура ґрунту становить тринадцять градусів Цельсія."),
  entry('natural', "natural_temp_14", "Температура ґрунту становить чотирнадцять градусів Цельсія."),
  entry('natural', "natural_temp_15", "Температура ґрунту становить п'ятнадцять градусів Цельсія."),
  entry('natural', "natural_temp_16", "Температура ґрунту становить шістнадцять градусів Цельсія."),
  entry('natural', "natural_temp_17", "Температура ґрунту становить сімнадцять градусів Цельсія."),
  entry('natural', "natural_temp_18", "Температура ґрунту становить вісімнадцять градусів Цельсія."),
  entry('natural', "natural_temp_19", "Температура ґрунту становить дев'ятнадцять градусів Цельсія."),
  entry('natural', "natural_temp_20", "Температура ґрунту становить двадцять градусів Цельсія."),
  entry('natural', "natural_temp_21", "Температура ґрунту становить двадцять один градус Цельсія."),
  entry('natural', "natural_temp_22", "Температура ґрунту становить двадцять два градуси Цельсія."),
  entry('natural', "natural_temp_23", "Температура ґрунту становить двадцять три градуси Цельсія."),
  entry('natural', "natural_temp_24", "Температура ґрунту становить двадцять чотири градуси Цельсія."),
  entry('natural', "natural_temp_25", "Температура ґрунту становить двадцять п'ять градусів Цельсія."),
  entry('natural', "natural_temp_26", "Температура ґрунту становить двадцять шість градусів Цельсія."),
  entry('natural', "natural_temp_27", "Температура ґрунту становить двадцять сім градусів Цельсія."),
  entry('natural', "natural_temp_28", "Температура ґрунту становить двадцять вісім градусів Цельсія."),
  entry('natural', "natural_temp_29", "Температура ґрунту становить двадцять дев'ять градусів Цельсія."),
  entry('natural', "natural_temp_30", "Температура ґрунту становить тридцять градусів Цельсія."),
  entry('natural', "natural_temp_31", "Температура ґрунту становить тридцять один градус Цельсія."),
  entry('natural', "natural_temp_32", "Температура ґрунту становить тридцять два градуси Цельсія."),
  entry('natural', "natural_temp_33", "Температура ґрунту становить тридцять три градуси Цельсія."),
  entry('natural', "natural_temp_34", "Температура ґрунту становить тридцять чотири градуси Цельсія."),
  entry('natural', "natural_temp_35", "Температура ґрунту становить тридцять п'ять градусів Цельсія."),
  entry('natural', "natural_temp_36", "Температура ґрунту становить тридцять шість градусів Цельсія."),
  entry('natural', "natural_temp_37", "Температура ґрунту становить тридцять сім градусів Цельсія."),
  entry('natural', "natural_temp_38", "Температура ґрунту становить тридцять вісім градусів Цельсія."),
  entry('natural', "natural_temp_39", "Температура ґрунту становить тридцять дев'ять градусів Цельсія."),
  entry('natural', "natural_temp_40", "Температура ґрунту становить сорок градусів Цельсія."),
  entry('natural', "natural_temp_41", "Температура ґрунту становить сорок один градус Цельсія."),
  entry('natural', "natural_temp_42", "Температура ґрунту становить сорок два градуси Цельсія."),
  entry('natural', "natural_temp_43", "Температура ґрунту становить сорок три градуси Цельсія."),
  entry('natural', "natural_temp_44", "Температура ґрунту становить сорок чотири градуси Цельсія."),
  entry('natural', "natural_temp_45", "Температура ґрунту становить сорок п'ять градусів Цельсія."),
  entry('natural', "natural_temp_46", "Температура ґрунту становить сорок шість градусів Цельсія."),
  entry('natural', "natural_temp_47", "Температура ґрунту становить сорок сім градусів Цельсія."),
  entry('natural', "natural_temp_48", "Температура ґрунту становить сорок вісім градусів Цельсія."),
  entry('natural', "natural_temp_49", "Температура ґрунту становить сорок дев'ять градусів Цельсія."),
  entry('natural', "natural_temp_50", "Температура ґрунту становить п'ятдесят градусів Цельсія."),
  entry('natural', "natural_count_stations_2", "У системі дві станції."),
  entry('natural', "natural_summary_urgent_2", "Дві ділянки потребують термінового поливу."),
  entry('natural', "natural_summary_overwet_2", "Дві ділянки мають надлишок вологи."),
  entry('natural', "natural_summary_prepare_2", "Дві ділянки готуються до поливу."),
  entry('natural', "natural_summary_optimal_2", "Дві ділянки в оптимальному стані."),
  entry('natural', "natural_summary_unavailable_2", "Дві станції без актуальних даних."),
  entry('natural', "natural_in_days_1", "через один день."),
  entry('natural', "natural_in_days_2", "через два дні."),
  entry('natural', "natural_in_days_3", "через три дні."),
  entry('natural', "natural_in_days_4", "через чотири дні."),
  entry('natural', "natural_in_days_5", "через п'ять днів."),
  entry('natural', "natural_in_days_6", "через шість днів."),
  entry('natural', "natural_in_days_7", "через сім днів."),
  entry('natural', "natural_in_days_8", "через вісім днів."),
  entry('natural', "natural_in_days_9", "через дев'ять днів."),
  entry('natural', "natural_in_days_10", "через десять днів."),
  entry('natural', "natural_in_days_11", "через одинадцять днів."),
  entry('natural', "natural_in_days_12", "через дванадцять днів."),
  entry('natural', "natural_in_days_13", "через тринадцять днів."),
  entry('natural', "natural_in_days_14", "через чотирнадцять днів."),
  entry('natural', "natural_in_days_15", "через п'ятнадцять днів."),
  entry('natural', "natural_in_days_16", "через шістнадцять днів."),
  entry('natural', "natural_in_days_17", "через сімнадцять днів."),
  entry('natural', "natural_in_days_18", "через вісімнадцять днів."),
  entry('natural', "natural_in_days_19", "через дев'ятнадцять днів."),
  entry('natural', "natural_in_days_20", "через двадцять днів."),
  entry('natural', "natural_in_days_21", "через двадцять один день."),
  entry('natural', "natural_in_days_22", "через двадцять два дні."),
  entry('natural', "natural_in_days_23", "через двадцять три дні."),
  entry('natural', "natural_in_days_24", "через двадцять чотири дні."),
  entry('natural', "natural_in_days_25", "через двадцять п'ять днів."),
  entry('natural', "natural_in_days_26", "через двадцять шість днів."),
  entry('natural', "natural_in_days_27", "через двадцять сім днів."),
  entry('natural', "natural_in_days_28", "через двадцять вісім днів."),
  entry('natural', "natural_in_days_29", "через двадцять дев'ять днів."),
  entry('natural', "natural_in_days_30", "через тридцять днів."),
];

export const UK_AUDIO_PHRASE_BY_ID: ReadonlyMap<string, UkAudioPhraseEntry> = new Map(
  UK_AUDIO_PHRASES.map((phrase) => [phrase.id, phrase])
);

export function buildUkAudioManifest(): UkAudioManifest {
  return {
    version: UK_AUDIO_MANIFEST_VERSION,
    language: 'uk-UA',
    format: 'mp3',
    basePath: UK_AUDIO_BASE_PATH,
    generatedFor: 'HolosTTS',
    totalPhrases: UK_AUDIO_PHRASES.length,
    categories: [...UK_AUDIO_CATEGORIES],
    phrases: UK_AUDIO_PHRASES,
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildUkAudioPhrasesCsv(): string {
  const header = 'id,category,filename,text';
  const rows = UK_AUDIO_PHRASES.map((p) =>
    [p.id, p.category, p.filename, p.text].map(escapeCsvCell).join(',')
  );
  return `${header}\n${rows.join('\n')}\n`;
}

/**
 * Resolves a cropId from CROPS_DATABASE to its Ukrainian audio phrase ID.
 */
export function resolveCropPhraseId(cropId: string | null | undefined): string | null {
  if (!cropId) return null;
  const candidate = `crop_${cropId}`;
  return UK_AUDIO_PHRASE_BY_ID.has(candidate) ? candidate : null;
}

/**
 * Resolves a soilId from SOIL_TYPES to its Ukrainian audio phrase ID.
 */
export function resolveSoilPhraseId(soilId: string | null | undefined): string | null {
  if (!soilId) return null;
  const candidate = `soil_${soilId}`;
  return UK_AUDIO_PHRASE_BY_ID.has(candidate) ? candidate : null;
}

/**
 * Resolves (cropId, stageId, isNurseryMode) to the exact Ukrainian growth-stage audio phrase ID.
 * Handles stages that share an ID across crops with different Ukrainian phrasing (e.g., `establishment`,
 * `leaf_growth`, `head_fill`, `maturity`, `late`, `ripening`).
 */
export function resolveGrowthStagePhraseId(
  cropId: string | null | undefined,
  stageId: string | null | undefined,
  isNurseryMode = false
): string | null {
  if (!stageId) return null;

  if (isNurseryMode || stageId.startsWith('nursery_')) {
    const nurseryCandidate = `stage_${stageId}`;
    return UK_AUDIO_PHRASE_BY_ID.has(nurseryCandidate) ? nurseryCandidate : null;
  }

  switch (stageId) {
    case 'establishment':
      if (cropId === 'cucumber' || cropId === 'zucchini' || cropId === 'watermelon') {
        return 'stage_establishment_emergence';
      }
      if (cropId === 'onion') {
        return 'stage_establishment_rooting';
      }
      return 'stage_establishment_transplant';

    case 'emergence':
      return 'stage_emergence';

    case 'vegetative':
      if (cropId === 'cucumber') return 'stage_vine_growth';
      return 'stage_vegetative';

    case 'vine_growth':
      return 'stage_vine_growth';

    case 'rosette':
      return 'stage_rosette';

    case 'leaf_growth':
      return cropId === 'carrot' ? 'stage_carrot_leaf_growth' : 'stage_onion_leaf_growth';

    case 'flowering':
      return 'stage_flowering';

    case 'head_start':
      return 'stage_head_start';

    case 'head_init':
      return 'stage_head_init';

    case 'bulb_init':
      return 'stage_bulb_init';

    case 'root_thickening':
      return 'stage_root_thickening';

    case 'stalk_growth':
      return 'stage_stalk_growth';

    case 'fruit_set':
      return 'stage_fruit_set';

    case 'head_fill':
      return cropId === 'broccoli' ? 'stage_head_fill_broccoli' : 'stage_head_fill_cabbage';

    case 'fruiting':
      return 'stage_fruiting';

    case 'bulb_fill':
      return 'stage_bulb_fill';

    case 'root_fill':
      return 'stage_root_fill';

    case 'fruit_fill':
      return 'stage_fruit_fill';

    case 'bulk_fill':
      return 'stage_bulk_fill';

    case 'ripening':
      return cropId === 'onion' ? 'stage_ripening_onion' : 'stage_ripening';

    case 'maturity':
      if (cropId === 'cabbage') return 'stage_maturity_cabbage';
      if (cropId === 'celery') return 'stage_maturity_celery';
      return 'stage_ripening';

    case 'harvest':
      return 'stage_harvest';

    case 'late':
      return cropId === 'zucchini' ? 'stage_late_zucchini' : 'stage_late_cucumber';

    default:
      return null;
  }
}
