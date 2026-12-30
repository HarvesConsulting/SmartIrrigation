import type { Language } from '../contexts/LanguageContext';

export type SpeechPlaybackState = 'idle' | 'speaking' | 'paused';

export interface SpeechSegment {
  id: string;
  text: string;
}

export interface SpeechVoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  isDefault: boolean;
}

export interface SpeechSupportInfo {
  supported: boolean;
  voicesLoaded: boolean;
  hasMatchingVoice: boolean;
  availableVoices: SpeechVoiceOption[];
  selectedVoiceURI: string | null;
  selectedVoiceName: string | null;
  selectedVoiceLang: string | null;
  totalSystemVoices: number;
}

export type SpeechErrorCode =
  | 'unsupported'
  | 'no_matching_voice'
  | 'synthesis_error'
  | 'interrupted';

export interface SpeechControllerCallbacks {
  onStateChange?: (state: SpeechPlaybackState) => void;
  onActiveSegmentChange?: (segmentId: string | null) => void;
  onVoicesChange?: (info: SpeechSupportInfo) => void;
  onError?: (errorCode: SpeechErrorCode) => void;
}

export const VOICE_TEST_PHRASE_UA =
  'Вітаю! Я ваш голосовий агроном. Сьогодні полив не потрібен';
export const VOICE_TEST_PHRASE_EN =
  'Hello! I am your Voice Agronomist. No irrigation is needed today.';

export const MISSING_UKRAINIAN_VOICE_MESSAGE =
  'На вашому пристрої не знайдено українського голосу. Додайте український голос у налаштуваннях операційної системи або скористайтеся текстовим звітом';

export const MISSING_ENGLISH_VOICE_MESSAGE =
  'No English voice was found on your device. Add an English voice in your operating system settings or use the text report.';

export const MIN_SPEECH_RATE = 0.75;
export const MAX_SPEECH_RATE = 1.35;
export const DEFAULT_SPEECH_RATE = 1.0;

const VOICE_STORAGE_KEY_PREFIX = 'smart_irrigation_voice_uri_v1_';
const RATE_STORAGE_KEY = 'smart_irrigation_voice_rate_v1';

/**
 * Normalizes a BCP-47 voice language tag (e.g. "uk_UA" -> "uk-ua", " UK-ua " -> "uk-ua").
 */
export function normalizeVoiceLang(rawLang: string | undefined | null): string {
  return (rawLang || '').trim().toLowerCase().replace(/_/g, '-');
}

/**
 * Strict language match for Web Speech API voices:
 * - For Ukrainian ('ua'): EXCLUSIVELY `uk-UA` or `uk` (never German, English, Russian, etc.).
 * - For English ('en'): EXCLUSIVELY `en` or `en-*` (e.g. `en-US`, `en-GB`, `en-AU`).
 */
export function isVoiceValidForLanguage(
  voice: Pick<SpeechSynthesisVoice, 'lang'>,
  lang: Language
): boolean {
  const normalized = normalizeVoiceLang(voice.lang);
  if (!normalized) return false;

  if (lang === 'ua') {
    return normalized === 'uk-ua' || normalized === 'uk';
  }

  return normalized === 'en' || normalized.startsWith('en-');
}

/**
 * Formats a voice's language tag cleanly for `utterance.lang` (e.g. `uk_UA` -> `uk-UA`).
 */
export function formatUtteranceLang(
  voice: Pick<SpeechSynthesisVoice, 'lang'>,
  lang: Language
): string {
  const normalized = normalizeVoiceLang(voice.lang);
  if (lang === 'ua') {
    return normalized === 'uk' ? 'uk' : 'uk-UA';
  }
  const parts = normalized.split('-');
  if (parts.length >= 2) {
    return `${parts[0]}-${parts[1].toUpperCase()}`;
  }
  return normalized || 'en-US';
}

/**
 * Filters and sorts system voices strictly for the requested UI language.
 */
export function getVoicesForLanguage(
  voices: ReadonlyArray<SpeechSynthesisVoice>,
  lang: Language
): SpeechSynthesisVoice[] {
  if (!voices || voices.length === 0) return [];

  const preferredLocales =
    lang === 'ua' ? ['uk-ua', 'uk'] : ['en-us', 'en-gb', 'en-au', 'en-ca', 'en'];

  const matching = voices.filter((voice) => isVoiceValidForLanguage(voice, lang));
  if (matching.length === 0) return [];

  const scored = matching.map((voice) => {
    const normalizedLang = normalizeVoiceLang(voice.lang);
    const nameLower = (voice.name || '').toLowerCase();
    let score = 0;

    const localeIdx = preferredLocales.findIndex((loc) => normalizedLang === loc);
    if (localeIdx >= 0) score += 50 - localeIdx * 8;

    if (
      nameLower.includes('natural') ||
      nameLower.includes('online') ||
      nameLower.includes('neural') ||
      nameLower.includes('enhanced')
    ) {
      score += 20;
    }
    if (
      nameLower.includes('google') ||
      nameLower.includes('microsoft') ||
      nameLower.includes('lesya') ||
      nameLower.includes('ostap') ||
      nameLower.includes('polina')
    ) {
      score += 15;
    }
    if (voice.localService) score += 5;
    if (voice.default) score += 3;

    return { voice, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.voice.name || '').localeCompare(b.voice.name || '');
  });

  return scored.map((entry) => entry.voice);
}

/**
 * Picks the active voice for the target UI language:
 * 1. Uses `preferredVoiceURI` ONLY if it is present among valid voices for `lang`.
 * 2. Otherwise selects the highest-ranked valid voice for `lang`.
 * 3. Returns `null` if no valid voice exists (NEVER falls back to another language!).
 */
export function selectBestVoice(
  voices: ReadonlyArray<SpeechSynthesisVoice>,
  lang: Language,
  preferredVoiceURI?: string | null
): SpeechSynthesisVoice | null {
  const validVoices = getVoicesForLanguage(voices, lang);
  if (validVoices.length === 0) return null;

  if (preferredVoiceURI) {
    const exactMatch = validVoices.find(
      (v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI
    );
    if (exactMatch) return exactMatch;
  }

  return validVoices[0] ?? null;
}

export function loadSavedVoiceURI(lang: Language): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const saved = window.localStorage.getItem(`${VOICE_STORAGE_KEY_PREFIX}${lang}`);
    return saved && saved.trim() ? saved.trim() : null;
  } catch {
    return null;
  }
}

export function saveVoiceURI(lang: Language, voiceURI: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const key = `${VOICE_STORAGE_KEY_PREFIX}${lang}`;
    if (voiceURI && voiceURI.trim()) {
      window.localStorage.setItem(key, voiceURI.trim());
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota or private mode errors
  }
}

export function clampSpeechRate(rate: number): number {
  if (!Number.isFinite(rate)) return DEFAULT_SPEECH_RATE;
  return Math.round(Math.max(MIN_SPEECH_RATE, Math.min(MAX_SPEECH_RATE, rate)) * 100) / 100;
}

export function loadSavedSpeechRate(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_SPEECH_RATE;
    const raw = window.localStorage.getItem(RATE_STORAGE_KEY);
    if (!raw) return DEFAULT_SPEECH_RATE;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampSpeechRate(parsed) : DEFAULT_SPEECH_RATE;
  } catch {
    return DEFAULT_SPEECH_RATE;
  }
}

export function saveSpeechRate(rate: number): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(RATE_STORAGE_KEY, String(clampSpeechRate(rate)));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Returns Ukrainian plural form for an integer count.
 */
export function ukPlural(count: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 19) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

/**
 * Formats an integer count together with its grammatically agreed Ukrainian noun.
 */
export function ukFormatCount(count: number, one: string, few: string, many: string): string {
  return `${count} ${ukPlural(count, one, few, many)}`;
}

/**
 * Formats a decimal number using Ukrainian comma separator (or dot for English).
 */
export function formatLocalizedDecimal(value: number, lang: Language, digits = 1): string {
  const fixed = value.toFixed(digits);
  return lang === 'ua' ? fixed.replace('.', ',') : fixed;
}

interface UkCropGrammar {
  nominative: string;
  genitive: string;
  stems: readonly string[];
}

const UK_CROP_GRAMMAR: Record<string, UkCropGrammar> = {
  tomato: { nominative: 'томати', genitive: 'томатів', stems: ['томат', 'помідор'] },
  pepper: { nominative: 'перець', genitive: 'перцю', stems: ['перц', 'перец'] },
  eggplant: { nominative: 'баклажан', genitive: 'баклажанів', stems: ['баклажан'] },
  cabbage: { nominative: 'капуста', genitive: 'капусти', stems: ['капуст'] },
  broccoli: { nominative: 'броколі', genitive: 'броколі', stems: ['броколі', 'брокколі'] },
  cucumber: { nominative: 'огірок', genitive: 'огірків', stems: ['огірк', 'огірок'] },
  zucchini: { nominative: 'кабачок', genitive: 'кабачків', stems: ['кабачк', 'кабачок'] },
  onion: { nominative: 'цибуля', genitive: 'цибулі', stems: ['цибул'] },
  carrot: { nominative: 'морква', genitive: 'моркви', stems: ['моркв'] },
  watermelon: { nominative: 'кавун', genitive: 'кавунів', stems: ['кавун'] },
  celery: { nominative: 'селера', genitive: 'селери', stems: ['селер'] },
};

/**
 * Checks whether a field heading already names the crop (including singular/plural stems,
 * e.g. "Поле №1 — Томат" already matches crop "Томати") to prevent duplicate crop names.
 */
export function titleAlreadyMentionsCrop(
  title: string,
  cropId?: string | null,
  cropName?: string | null
): boolean {
  const titleLower = title.toLowerCase();
  if (cropName && titleLower.includes(cropName.toLowerCase())) {
    return true;
  }
  if (cropId && UK_CROP_GRAMMAR[cropId]) {
    return UK_CROP_GRAMMAR[cropId].stems.some((stem) => titleLower.includes(stem));
  }
  if (cropName && cropName.trim().length >= 4) {
    const roughStem = cropName.trim().toLowerCase().slice(0, -1);
    return titleLower.includes(roughStem);
  }
  return false;
}

/**
 * Returns Ukrainian genitive form for known crops (used in phrases like "для томатів", "для перцю").
 */
export function getUkCropGenitive(
  cropId?: string | null,
  fallbackCropName?: string | null
): string | null {
  if (cropId && UK_CROP_GRAMMAR[cropId]) {
    return UK_CROP_GRAMMAR[cropId].genitive;
  }
  return fallbackCropName ? fallbackCropName.trim().toLowerCase() : null;
}

const UK_MONTHS_GENITIVE = [
  'січня',
  'лютого',
  'березня',
  'квітня',
  'травня',
  'червня',
  'липня',
  'серпня',
  'вересня',
  'жовтня',
  'листопада',
  'грудня',
] as const;

function ukUnitForNumber(
  rawNumber: string,
  one: string,
  few: string,
  many: string,
  fractional: string
): string {
  const cleaned = rawNumber.replace(/^[+-]/, '');
  if (cleaned.includes(',') || cleaned.includes('.')) {
    return fractional;
  }
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return many;
  return ukPlural(n, one, few, many);
}

function speakUkSignedNumber(rawNumber: string): string {
  const normalized = rawNumber.replace('.', ',');
  if (normalized.startsWith('-')) {
    return `мінус ${normalized.slice(1)}`;
  }
  if (normalized.startsWith('+')) {
    return normalized.slice(1);
  }
  return normalized;
}

/**
 * Converts report display text with agronomic and technical symbols/units/abbreviations
 * into natural spoken text for voice synthesis (Ukrainian and English).
 */
export function formatTextForSpeech(text: string, lang: Language): string {
  if (!text) return '';

  let result = text
    .replace(/\s+[—–]\s+/g, ', ')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s*\|\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();

  if (lang === 'ua') {
    result = result
      // Protect sensor model V1.2 before decimal-dot normalization
      .replace(/\bV1\.2\b/g, 'версії один і два')
      .replace(/\bSEN0308\b/g, 'Сен 0308')
      // Expand numeric dash ranges (e.g. "10–20 хв" -> "від 10 до 20 хвилин") before punctuation cleanup
      .replace(
        /\b(\d+)\s*[–—]\s*(\d+)\s*хв\.?(?![а-яіїєґa-z])/gi,
        (_, a: string, b: string) =>
          `від ${a} до ${b} ${ukPlural(Number(b), 'хвилини', 'хвилин', 'хвилин')}`
      )
      .replace(
        /\b(\d+)\s*[–—]\s*(\d+)\s*год\.?(?![а-яіїєґa-z])/gi,
        (_, a: string, b: string) =>
          `від ${a} до ${b} ${ukPlural(Number(b), 'години', 'годин', 'годин')}`
      )
      .replace(/\b(\d+)\s*[–—]\s*(\d+)\b/g, 'від $1 до $2')
      .replace(/[—–]/g, ', ')
      // Expand DD.MM.YYYY HH:MM(:SS)? timestamps into natural spoken Ukrainian date and time
      .replace(
        /\b(\d{1,2})\.(\d{2})\.(\d{4})\s+(\d{1,2}):(\d{2})(?::\d{2})?\b/g,
        (_, dStr: string, mStr: string, _yStr: string, hStr: string, minStr: string) => {
          const day = Number(dStr);
          const monthIdx = Number(mStr) - 1;
          const hour = Number(hStr);
          const minute = Number(minStr);
          if (monthIdx < 0 || monthIdx > 11 || !Number.isFinite(day)) {
            return `${dStr}.${mStr} ${hStr}:${minStr}`;
          }
          const monthWord = UK_MONTHS_GENITIVE[monthIdx];
          const prep = hour === 11 ? 'об' : 'о';
          const spokenMinPart =
            minute > 0 ? ` ${minute} ${ukPlural(minute, 'хвилина', 'хвилини', 'хвилин')}` : '';
          return `${day} ${monthWord} ${prep} ${hour} годині${spokenMinPart}`;
        }
      )
      // Remove raw code tokens and replace with clear Ukrainian wording
      .replace(/\bflash_ready\s*=\s*false\b/gi, 'енергонезалежна пам’ять не готова')
      .replace(/\bflash_ready\s*=\s*true\b/gi, 'енергонезалежна пам’ять готова')
      .replace(/\bclock_valid\s*=\s*false\b/gi, 'годинник не синхронізовано')
      .replace(/\bclock_valid\s*=\s*true\b/gi, 'годинник синхронізовано')
      .replace(/\btime_quality\s*=\s*unknown\b/gi, 'невідомим часом вимірювання')
      .replace(/\bflash_corrupt\b/gi, 'пошкоджених записів пам’яті')
      .replace(/\bflash_errors\b/gi, 'помилок пам’яті')
      // Replace approximate tilde and leading plus before counts
      .replace(/(?:близько|приблизно|орієнтовно)\s*[~≈]\s*/gi, 'близько ')
      .replace(/[~≈]\s*(\d)/g, 'близько $1')
      .replace(/(^|[\s(])\+(\d+)/g, '$1$2')
      // Smooth slashes between paired metrics (e.g. "5% / 3,49 В" -> "5%, напруга 3,49 В", "72/100" -> "72 із 100")
      .replace(
        /(\d+(?:[.,]\d+)?\s*%)\s*\/\s*(\d+(?:[.,]\d+)?\s*[ВV](?![а-яіїєґa-z]))/g,
        '$1, напруга $2'
      )
      .replace(/\b(\d+)\s*\/\s*(\d+)\b/g, '$1 із $2')
      .replace(/читання\s*\/\s*запису/gi, 'читання та запису')
      // Station / plot numbers
      .replace(/№\s*(\d+)/g, 'номер $1')
      // Temperature
      .replace(/(-?\d+(?:[.,]\d+)?)\s*°\s*C(?![а-яіїєґa-z])/gi, (_, num: string) => {
        const spokenNum = speakUkSignedNumber(num);
        const unit = ukUnitForNumber(num, 'градус', 'градуси', 'градусів', 'градуса');
        return `${spokenNum} ${unit}`;
      })
      // Volume & irrigation rates
      .replace(/(\d+(?:[.,]\d+)?)\s*м[³3]\s*\/\s*га(?![а-яіїєґa-z])/gi, (_, num: string) => {
        const spokenNum = speakUkSignedNumber(num);
        const unit = ukUnitForNumber(
          num,
          'кубометр на гектар',
          'кубометри на гектар',
          'кубометрів на гектар',
          'кубометра на гектар'
        );
        return `${spokenNum} ${unit}`;
      })
      .replace(/(\d+(?:[.,]\d+)?)\s*м[³3](?![а-яіїєґa-z])/gi, (_, num: string) => {
        const spokenNum = speakUkSignedNumber(num);
        const unit = ukUnitForNumber(num, 'кубометр', 'кубометри', 'кубометрів', 'кубометра');
        return `${spokenNum} ${unit}`;
      })
      .replace(/(\d+(?:[.,]\d+)?)\s*мм\s*\/\s*(?:добу|д)(?![а-яіїєґa-z])/gi, (_, num: string) => {
        const spokenNum = speakUkSignedNumber(num);
        const unit = ukUnitForNumber(
          num,
          'міліметр на добу',
          'міліметри на добу',
          'міліметрів на добу',
          'міліметра на добу'
        );
        return `${spokenNum} ${unit}`;
      })
      .replace(/(\d+(?:[.,]\d+)?)\s*мм(?![а-яіїєґa-z])/gi, (_, num: string) => {
        const spokenNum = speakUkSignedNumber(num);
        const unit = ukUnitForNumber(num, 'міліметр', 'міліметри', 'міліметрів', 'міліметра');
        return `${spokenNum} ${unit}`;
      })
      .replace(/(\d+(?:[.,]\d+)?)\s*га(?![а-яіїєґa-z])/gi, (_, num: string) => {
        const spokenNum = speakUkSignedNumber(num);
        const unit = ukUnitForNumber(num, 'гектар', 'гектари', 'гектарів', 'гектара');
        return `${spokenNum} ${unit}`;
      })
      // Radio & electrical units (dBm, dB, V / В)
      .replace(/(-?\d+(?:[.,]\d+)?)\s*(?:dBm|дБм)(?![а-яіїєґa-z])/gi, (_, num: string) => {
        const spokenNum = speakUkSignedNumber(num);
        const unit = ukUnitForNumber(
          num,
          'децибел-міліват',
          'децибел-мілівати',
          'децибел-міліват',
          'децибел-мілівата'
        );
        return `${spokenNum} ${unit}`;
      })
      .replace(/(-?\d+(?:[.,]\d+)?)\s*(?:dB|дБ)(?![а-яіїєґa-z])/gi, (_, num: string) => {
        const spokenNum = speakUkSignedNumber(num);
        const unit = ukUnitForNumber(num, 'децибел', 'децибели', 'децибел', 'децибела');
        return `${spokenNum} ${unit}`;
      })
      .replace(/(\d+(?:[.,]\d+)?)\s*(?:В|V)(?![а-яіїєґa-z])/g, (_, num: string) => {
        const spokenNum = speakUkSignedNumber(num);
        const unit = ukUnitForNumber(num, 'вольт', 'вольти', 'вольт', 'вольта');
        return `${spokenNum} ${unit}`;
      })
      // Compact time units with genitive prepositions (близько/понад/більше/менше/до)
      .replace(
        /(?<![а-яіїєґa-z])(близько|понад|більше|менше|до)\s+(\d+)\s*дн?(?=\s+\d+\s*год|\s*[),.;]|$)/gi,
        (_, prep: string, num: string) =>
          `${prep} ${num} ${ukPlural(Number(num), 'доби', 'діб', 'діб')}`
      )
      .replace(
        /(?<![а-яіїєґa-z])(близько|понад|більше|менше|до)\s+(\d+)\s*год(?![а-яіїєґa-z])/gi,
        (_, prep: string, num: string) =>
          `${prep} ${num} ${ukPlural(Number(num), 'години', 'годин', 'годин')}`
      )
      .replace(
        /(?<![а-яіїєґa-z])(близько|понад|більше|менше|до)\s+(\d+)\s*хв(?![а-яіїєґa-z])/gi,
        (_, prep: string, num: string) =>
          `${prep} ${num} ${ukPlural(Number(num), 'хвилини', 'хвилин', 'хвилин')}`
      )
      // Compact time units (days, hours, minutes, seconds) — preserve trailing sentence periods
      .replace(/(\d+)\s*дн?(?=\s+\d+\s*год|\s*[),.;]|$)/gi, (_, num: string) => {
        const unit = ukPlural(Number(num), 'доба', 'доби', 'діб');
        return `${num} ${unit}`;
      })
      .replace(/(\d+)\s*год(?![а-яіїєґa-z])/gi, (_, num: string) => {
        const unit = ukPlural(Number(num), 'година', 'години', 'годин');
        return `${num} ${unit}`;
      })
      .replace(/(\d+)\s*хв(?![а-яіїєґa-z])/gi, (_, num: string) => {
        const unit = ukPlural(Number(num), 'хвилина', 'хвилини', 'хвилин');
        return `${num} ${unit}`;
      })
      .replace(/(\d+)\s*(?:сек|с)(?![а-яіїєґa-z])/gi, (_, num: string) => {
        const unit = ukPlural(Number(num), 'секунда', 'секунди', 'секунд');
        return `${num} ${unit}`;
      })
      // Percentages
      .replace(/(\d+(?:[.,]\d+)?)\s*%/g, (_, num: string) => {
        const spokenNum = speakUkSignedNumber(num);
        const unit = ukUnitForNumber(num, 'відсоток', 'відсотки', 'відсотків', 'відсотка');
        return `${spokenNum} ${unit}`;
      })
      // Word-to-word slashes (e.g. "сходи / приживлення") after all measurement units are expanded
      .replace(/([а-яіїєґ’']{3,})\s*\/\s*([а-яіїєґ’']{3,})/gi, '$1 або $2')
      // Common Ukrainian abbreviations (Unicode-safe left boundary)
      .replace(/(?<![а-яіїєґa-z])макс\.\s*затримка/gi, 'максимальна затримка')
      .replace(/(?<![а-яіїєґa-z])макс\.\s*/gi, 'максимум ')
      .replace(/(?<![а-яіїєґa-z])мін\.\s*/gi, 'мінімум ')
      .replace(/(?<![а-яіїєґa-z])орієнт\.\s*/gi, 'орієнтовно ')
      .replace(/(?<![а-яіїєґa-z])прибл\.\s*/gi, 'приблизно ')
      // Agronomic & technical acronyms -> natural Ukrainian words (preserving grammatical gender)
      .replace(/\bETc\b/g, 'добова витрата вологи')
      .replace(/\bET0\b/g, 'еталонна евапотранспірація')
      .replace(/\bAW\b/g, 'доступної води')
      .replace(/\bVWC\b/g, 'об’ємної вологості')
      .replace(/середній\s+RSSI/gi, 'середній рівень сигналу')
      .replace(/Wi-Fi\s+RSSI/gi, 'рівень сигналу Вай-Фай')
      .replace(/\bRSSI\b/g, 'рівень сигналу')
      .replace(/середній\s+SNR/gi, 'середнє співвідношення сигнал-шум')
      .replace(/\bSNR\b/g, 'співвідношення сигнал-шум')
      .replace(/\bWi-Fi\b/gi, 'Вай-Фай')
      .replace(/\bLoRa\b/gi, 'ЛоРа')
      .replace(/енергонезалежн(?:ої|а|у|ій)\s+пам’ят(?:і|ь|тю)\s+LittleFS/gi, (m) =>
        m.replace(/\s+LittleFS$/i, '')
      )
      .replace(/пам’яті\s+LittleFS/gi, 'енергонезалежної пам’яті')
      .replace(/розділу\s+LittleFS/gi, 'розділу енергонезалежної пам’яті')
      .replace(/(?:із|з)\s+LittleFS/gi, 'з енергонезалежної пам’яті')
      .replace(/(?:у|в)\s+LittleFS/gi, 'в енергонезалежній пам’яті')
      .replace(/\bLittleFS\b/g, 'енергонезалежної пам’яті')
      .replace(/код\s+HTTP\s*(\d+)/gi, 'код відповіді сервера $1')
      .replace(/\bHTTP\s*(\d+)/gi, 'код відповіді сервера $1')
      .replace(/\bHTTP\b/gi, 'мережевої відповіді')
      .replace(/\bNTP-сервера\s+точного\s+часу/gi, 'сервера точного часу')
      .replace(/\bNTP-сервера/gi, 'сервера точного часу')
      .replace(/\bNTP\b/g, 'точного часу')
      .replace(/флешпам’яті\s+ESP32/gi, 'вбудованої пам’яті приймача')
      .replace(/пам’яті\s+ESP32/gi, 'пам’яті приймача')
      .replace(/\bESP32\b/g, 'контролера приймача')
      .replace(/\bHeartbeat\b/gi, 'контрольний сигнал зв’язку')
      .replace(/\buptime\b/gi, 'час безперервної роботи')
      .replace(/\bGoogle Apps Script\b/gi, 'сервісу Google Таблиць')
      // Normalize any remaining decimal dots inside numbers
      .replace(/(\d)\.(\d)/g, '$1,$2')
      // Smooth receiver IDs like RX-DEMO-01 / RX-01 without duplicating "приймач"
      .replace(
        /(приймач[ауі]?|приймачем)\s+RX-DEMO-0*(\d+)\b/gi,
        '$1 номер $2'
      )
      .replace(
        /(приймач[ауі]?|приймачем)\s+RX-0*(\d+)\b/gi,
        '$1 номер $2'
      )
      .replace(/\bRX-DEMO-0*(\d+)\b/gi, 'приймач номер $1')
      .replace(/\bRX-0*(\d+)\b/gi, 'приймач номер $1')
      // Remove empty parentheses or leftover awkward punctuation
      .replace(/\(\s*\)/g, '')
      .replace(/\s*\(\s*/g, ', ')
      .replace(/\s*\)\s*/g, ', ');
  } else {
    result = result
      .replace(/\bflash_ready\s*=\s*false\b/gi, 'flash storage is not ready')
      .replace(/\bclock_valid\s*=\s*false\b/gi, 'receiver clock is not synchronized')
      .replace(/\btime_quality\s*=\s*unknown\b/gi, 'unknown measurement timestamp')
      .replace(/\bflash_corrupt\b/gi, 'corrupt memory records')
      .replace(/\bflash_errors\b/gi, 'flash memory errors')
      .replace(/#\s*(\d+)/g, 'number $1')
      .replace(/№\s*(\d+)/g, 'number $1')
      .replace(/(-?\d+(?:[.,]\d+)?)\s*°\s*C\b/gi, (_, num: string) => {
        const spokenNum = num.replace(',', '.');
        return `${spokenNum} degrees Celsius`;
      })
      .replace(/(\d+(?:[.,]\d+)?)\s*m[³3]\s*\/\s*ha\b/gi, (_, num: string) => {
        const spokenNum = num.replace(',', '.');
        return `${spokenNum} cubic meters per hectare`;
      })
      .replace(/(\d+(?:[.,]\d+)?)\s*m[³3]\b/gi, (_, num: string) => {
        const spokenNum = num.replace(',', '.');
        return `${spokenNum} cubic meters`;
      })
      .replace(/(\d+(?:[.,]\d+)?)\s*mm\s*\/\s*day\b/gi, (_, num: string) => {
        const spokenNum = num.replace(',', '.');
        return `${spokenNum} millimeters per day`;
      })
      .replace(/(\d+(?:[.,]\d+)?)\s*mm\b/gi, (_, num: string) => {
        const spokenNum = num.replace(',', '.');
        return `${spokenNum} millimeters`;
      })
      .replace(/(\d+(?:[.,]\d+)?)\s*ha\b/gi, (_, num: string) => {
        const spokenNum = num.replace(',', '.');
        return `${spokenNum} hectares`;
      })
      .replace(/(-?\d+(?:[.,]\d+)?)\s*dBm\b/gi, (_, num: string) => {
        const spokenNum = num.replace(',', '.');
        return `${spokenNum} decibel-milliwatts`;
      })
      .replace(/(-?\d+(?:[.,]\d+)?)\s*dB\b/gi, (_, num: string) => {
        const spokenNum = num.replace(',', '.');
        return `${spokenNum} decibels`;
      })
      .replace(/(\d+(?:[.,]\d+)?)\s*V\b/g, (_, num: string) => {
        const spokenNum = num.replace(',', '.');
        return `${spokenNum} volts`;
      })
      .replace(/(\d+(?:[.,]\d+)?)\s*%/g, (_, num: string) => {
        const spokenNum = num.replace(',', '.');
        return `${spokenNum} percent`;
      })
      .replace(/\bETc\b/g, 'crop evapotranspiration')
      .replace(/\bET0\b/g, 'reference evapotranspiration')
      .replace(/\bAW\b/g, 'available water')
      .replace(/\bVWC\b/g, 'volumetric water content')
      .replace(/\bRSSI\b/g, 'signal strength')
      .replace(/\bSNR\b/g, 'signal-to-noise ratio')
      .replace(/\bLittleFS\b/g, 'non-volatile flash storage')
      .replace(/\bNTP\b/g, 'network time');
  }

  return result
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/,\s*([.!?])/g, '$1')
    .replace(/([,;:]){2,}/g, '$1')
    .replace(/,\s*,+/g, ',')
    .replace(/:\s*,/g, ':')
    .replace(/([.!?])\s*,/g, '$1')
    .replace(/,\s*$/, '.')
    .trim();
}

/**
 * Inspects browser Web Speech API support and strictly filtered voices for the active language.
 * Accepts optional `overrideVoices` and `preferredVoiceURI` for deterministic unit testing.
 */
export function detectSpeechSupport(
  lang: Language,
  overrideVoices?: ReadonlyArray<SpeechSynthesisVoice>,
  preferredVoiceURI?: string | null
): SpeechSupportInfo {
  const hasBrowserApi =
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  if (!hasBrowserApi && !overrideVoices) {
    return {
      supported: false,
      voicesLoaded: false,
      hasMatchingVoice: false,
      availableVoices: [],
      selectedVoiceURI: null,
      selectedVoiceName: null,
      selectedVoiceLang: null,
      totalSystemVoices: 0,
    };
  }

  let voices: ReadonlyArray<SpeechSynthesisVoice> = overrideVoices ?? [];
  if (!overrideVoices && hasBrowserApi) {
    try {
      voices = window.speechSynthesis.getVoices() || [];
    } catch {
      voices = [];
    }
  }

  const validVoices = getVoicesForLanguage(voices, lang);
  const selected = selectBestVoice(voices, lang, preferredVoiceURI);

  return {
    supported: true,
    voicesLoaded: voices.length > 0,
    hasMatchingVoice: selected !== null,
    availableVoices: validVoices.map((v) => ({
      voiceURI: v.voiceURI || v.name,
      name: v.name,
      lang: formatUtteranceLang(v, lang),
      localService: Boolean(v.localService),
      isDefault: Boolean(v.default),
    })),
    selectedVoiceURI: selected ? selected.voiceURI || selected.name : null,
    selectedVoiceName: selected?.name ?? null,
    selectedVoiceLang: selected ? formatUtteranceLang(selected, lang) : null,
    totalSystemVoices: voices.length,
  };
}

/**
 * Splits a long segment into smaller sentence chunks (~220 chars max) so Chrome, Edge,
 * and Safari (desktop & mobile) never silently stall on long utterances.
 */
function splitIntoUtteranceChunks(text: string, maxLength = 220): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLength) return [trimmed];

  const sentences = trimmed.match(/[^.!?]+[.!?]*/g) || [trimmed];
  const chunks: string[] = [];
  let buffer = '';

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    if (!buffer) {
      buffer = sentence;
    } else if (buffer.length + 1 + sentence.length <= maxLength) {
      buffer = `${buffer} ${sentence}`;
    } else {
      chunks.push(buffer);
      buffer = sentence;
    }
  }
  if (buffer) chunks.push(buffer);

  return chunks;
}

/**
 * Dedicated controller around the native browser Web Speech API (`SpeechSynthesis`).
 * Strictly binds matching language voices (`uk-UA`/`uk` for Ukrainian, `en*` for English),
 * never falls back to foreign accents, handles async `voiceschanged`, and handles
 * Chrome, Edge, and Safari desktop/mobile quirks.
 */
export class SpeechController {
  private callbacks: SpeechControllerCallbacks;
  private state: SpeechPlaybackState = 'idle';
  private segments: SpeechSegment[] = [];
  private activeSegmentIndex = -1;
  private activeChunkIndex = 0;
  private activeChunks: string[] = [];
  private currentLang: Language = 'ua';
  private currentRate = DEFAULT_SPEECH_RATE;
  private preferredVoiceURI: string | null = null;
  private sessionId = 0;
  private pauseTimer: ReturnType<typeof setTimeout> | null = null;
  private chromeKeepAliveTimer: ReturnType<typeof setInterval> | null = null;
  private voicePollTimers: Array<ReturnType<typeof setTimeout>> = [];
  private activeUtterance: SpeechSynthesisUtterance | null = null;
  private manualSoftPause = false;
  private boundVoicesChanged: (() => void) | null = null;
  private disposed = false;

  constructor(callbacks: SpeechControllerCallbacks = {}) {
    this.callbacks = callbacks;
    this.attachVoicesListener();
    this.scheduleAsyncVoiceChecks();
  }

  public getState(): SpeechPlaybackState {
    return this.state;
  }

  public setPreferredVoiceURI(voiceURI: string | null): void {
    this.preferredVoiceURI = voiceURI;
  }

  public getSupportInfo(lang: Language, preferredVoiceURI?: string | null): SpeechSupportInfo {
    this.currentLang = lang;
    if (preferredVoiceURI !== undefined) {
      this.preferredVoiceURI = preferredVoiceURI;
    }
    return detectSpeechSupport(lang, undefined, this.preferredVoiceURI);
  }

  public updateCallbacks(callbacks: SpeechControllerCallbacks): void {
    this.callbacks = callbacks;
  }

  private isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.speechSynthesis !== 'undefined' &&
      typeof SpeechSynthesisUtterance !== 'undefined'
    );
  }

  private getSystemVoices(): SpeechSynthesisVoice[] {
    if (!this.isSupported()) return [];
    try {
      return window.speechSynthesis.getVoices() || [];
    } catch {
      return [];
    }
  }

  private attachVoicesListener(): void {
    if (!this.isSupported()) return;
    const synth = window.speechSynthesis;
    this.boundVoicesChanged = () => {
      if (this.disposed) return;
      this.callbacks.onVoicesChange?.(
        detectSpeechSupport(this.currentLang, undefined, this.preferredVoiceURI)
      );
    };
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', this.boundVoicesChanged);
    } else {
      synth.onvoiceschanged = this.boundVoicesChanged;
    }
  }

  /**
   * Safari (macOS/iOS) and some Edge builds populate `getVoices()` asynchronously
   * and occasionally skip firing `voiceschanged`. Trigger a couple of lightweight
   * reads shortly after initialization so the UI updates promptly.
   */
  private scheduleAsyncVoiceChecks(): void {
    if (!this.isSupported()) return;
    const delays = [150, 500, 1200];
    for (const delay of delays) {
      const timer = setTimeout(() => {
        if (this.disposed) return;
        const info = detectSpeechSupport(this.currentLang, undefined, this.preferredVoiceURI);
        if (info.voicesLoaded) {
          this.callbacks.onVoicesChange?.(info);
        }
      }, delay);
      this.voicePollTimers.push(timer);
    }
  }

  private clearTimers(): void {
    if (this.pauseTimer !== null) {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
    if (this.chromeKeepAliveTimer !== null) {
      clearInterval(this.chromeKeepAliveTimer);
      this.chromeKeepAliveTimer = null;
    }
  }

  private clearVoicePollTimers(): void {
    for (const t of this.voicePollTimers) {
      clearTimeout(t);
    }
    this.voicePollTimers = [];
  }

  private setState(next: SpeechPlaybackState): void {
    if (this.state === next) return;
    this.state = next;
    this.callbacks.onStateChange?.(next);
  }

  private emitActiveSegment(segmentId: string | null): void {
    this.callbacks.onActiveSegmentChange?.(segmentId);
  }

  private startChromeKeepAlive(expectedSession: number): void {
    if (this.chromeKeepAliveTimer !== null) {
      clearInterval(this.chromeKeepAliveTimer);
    }
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isIOS = /iP(hone|ad|od)/i.test(ua);
    // Do not nudge pause/resume on iOS Safari (can break playback)
    if (isIOS) return;

    this.chromeKeepAliveTimer = setInterval(() => {
      if (this.disposed || this.sessionId !== expectedSession || this.state !== 'speaking') {
        if (this.chromeKeepAliveTimer !== null) {
          clearInterval(this.chromeKeepAliveTimer);
          this.chromeKeepAliveTimer = null;
        }
        return;
      }
      if (this.isSupported()) {
        const synth = window.speechSynthesis;
        if (synth.speaking && !synth.paused) {
          try {
            synth.pause();
            synth.resume();
          } catch {
            // Ignore browser quirks
          }
        }
      }
    }, 11000);
  }

  /**
   * Resolves a strictly validated voice for `lang`. Returns `null` if none exists
   * so foreign voices (German, English, Russian, etc.) are NEVER substituted.
   */
  private resolveStrictVoice(lang: Language, voiceURI?: string | null): SpeechSynthesisVoice | null {
    const voices = this.getSystemVoices();
    return selectBestVoice(voices, lang, voiceURI ?? this.preferredVoiceURI);
  }

  /**
   * Speaks a single voice test phrase using the strictly selected voice.
   * Refuses to speak if no matching language voice is available.
   */
  public speakTestPhrase(
    lang: Language,
    options?: { voiceURI?: string | null; rate?: number }
  ): boolean {
    const phrase = lang === 'ua' ? VOICE_TEST_PHRASE_UA : VOICE_TEST_PHRASE_EN;
    return this.play([{ id: '__voice_test__', text: phrase }], lang, {
      startIndex: 0,
      rate: options?.rate,
      voiceURI: options?.voiceURI,
    });
  }

  /**
   * Starts speaking a sequence of segments from the given index (default 0).
   * Always cancels any existing playback first and strictly requires a matching voice for `lang`.
   */
  public play(
    segments: SpeechSegment[],
    lang: Language,
    options?: { startIndex?: number; rate?: number; voiceURI?: string | null }
  ): boolean {
    if (this.disposed) return false;
    if (!this.isSupported()) {
      this.callbacks.onError?.('unsupported');
      return false;
    }

    if (options?.voiceURI !== undefined) {
      this.preferredVoiceURI = options.voiceURI;
    }

    // Strictly verify that a matching voice exists for the active language before speaking
    const strictVoice = this.resolveStrictVoice(lang, this.preferredVoiceURI);
    if (!strictVoice) {
      this.stopInternal(true);
      this.callbacks.onVoicesChange?.(detectSpeechSupport(lang, undefined, this.preferredVoiceURI));
      this.callbacks.onError?.('no_matching_voice');
      return false;
    }

    const filtered = segments.filter((seg) => seg.text.trim().length > 0);
    if (filtered.length === 0) {
      this.stop();
      return false;
    }

    // Cancel any active speech before starting
    this.stopInternal(false);

    this.sessionId += 1;
    const expectedSession = this.sessionId;
    this.segments = filtered;
    this.currentLang = lang;
    this.currentRate = clampSpeechRate(options?.rate ?? this.currentRate);
    this.manualSoftPause = false;

    const startIdx = Math.max(0, Math.min(options?.startIndex ?? 0, filtered.length - 1));
    this.setState('speaking');
    this.startChromeKeepAlive(expectedSession);
    this.speakSegmentAt(startIdx, expectedSession);
    return true;
  }

  public pause(): void {
    if (!this.isSupported() || this.state !== 'speaking') return;
    this.clearTimers();

    const synth = window.speechSynthesis;
    try {
      synth.pause();
    } catch {
      // Fall through to soft pause handling
    }

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isIOS = /iP(hone|ad|od)/i.test(ua);
    if (isIOS || !synth.paused) {
      this.manualSoftPause = true;
      this.sessionId += 1;
      this.activeUtterance = null;
      try {
        synth.cancel();
      } catch {
        // Ignore cancel errors
      }
    } else {
      this.manualSoftPause = false;
    }

    this.setState('paused');
  }

  public resume(): void {
    if (!this.isSupported() || this.state !== 'paused') return;

    if (this.manualSoftPause) {
      this.manualSoftPause = false;
      this.sessionId += 1;
      const expectedSession = this.sessionId;
      this.setState('speaking');
      this.startChromeKeepAlive(expectedSession);
      if (this.activeSegmentIndex >= 0 && this.activeSegmentIndex < this.segments.length) {
        this.speakCurrentChunk(expectedSession);
      } else {
        this.stop();
      }
      return;
    }

    const synth = window.speechSynthesis;
    this.setState('speaking');
    this.startChromeKeepAlive(this.sessionId);
    try {
      synth.resume();
    } catch {
      this.sessionId += 1;
      this.speakCurrentChunk(this.sessionId);
    }
  }

  public stop(): void {
    this.stopInternal(true);
  }

  private stopInternal(notify: boolean): void {
    this.sessionId += 1;
    this.manualSoftPause = false;
    this.clearTimers();
    this.activeSegmentIndex = -1;
    this.activeChunkIndex = 0;
    this.activeChunks = [];
    this.activeUtterance = null;

    if (this.isSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser cancel errors
      }
    }

    if (notify) {
      this.setState('idle');
      this.emitActiveSegment(null);
    }
  }

  private speakSegmentAt(segmentIndex: number, expectedSession: number): void {
    if (this.disposed || this.sessionId !== expectedSession) return;

    if (segmentIndex >= this.segments.length) {
      this.clearTimers();
      this.activeSegmentIndex = -1;
      this.activeChunks = [];
      this.activeChunkIndex = 0;
      this.activeUtterance = null;
      this.setState('idle');
      this.emitActiveSegment(null);
      return;
    }

    const segment = this.segments[segmentIndex];
    this.activeSegmentIndex = segmentIndex;
    this.activeChunks = splitIntoUtteranceChunks(segment.text);
    this.activeChunkIndex = 0;
    this.emitActiveSegment(segment.id);

    if (this.activeChunks.length === 0) {
      this.speakSegmentAt(segmentIndex + 1, expectedSession);
      return;
    }

    this.speakCurrentChunk(expectedSession);
  }

  private speakCurrentChunk(expectedSession: number): void {
    if (this.disposed || this.sessionId !== expectedSession || !this.isSupported()) return;

    if (this.activeChunkIndex >= this.activeChunks.length) {
      const nextIndex = this.activeSegmentIndex + 1;
      if (nextIndex >= this.segments.length) {
        this.speakSegmentAt(nextIndex, expectedSession);
      } else {
        this.pauseTimer = setTimeout(() => {
          this.pauseTimer = null;
          this.speakSegmentAt(nextIndex, expectedSession);
        }, 380);
      }
      return;
    }

    const selectedVoice = this.resolveStrictVoice(this.currentLang, this.preferredVoiceURI);
    if (!selectedVoice) {
      // Strictly forbid speaking without a matching language voice
      this.clearTimers();
      this.activeUtterance = null;
      this.setState('idle');
      this.emitActiveSegment(null);
      this.callbacks.onError?.('no_matching_voice');
      return;
    }

    const chunkText = this.activeChunks[this.activeChunkIndex];
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(chunkText);

    // Explicitly bind both utterance.voice and utterance.lang
    utterance.voice = selectedVoice;
    utterance.lang = formatUtteranceLang(selectedVoice, this.currentLang);
    utterance.rate = this.currentRate;
    utterance.pitch = 1.0;

    // Pin active utterance reference to avoid Safari/Chromium premature GC
    this.activeUtterance = utterance;

    utterance.onend = () => {
      if (this.disposed || this.sessionId !== expectedSession) return;
      this.activeUtterance = null;
      this.activeChunkIndex += 1;
      this.speakCurrentChunk(expectedSession);
    };

    utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
      if (this.disposed || this.sessionId !== expectedSession) return;
      this.activeUtterance = null;
      const errType = event?.error;
      if (errType === 'canceled' || errType === 'interrupted') {
        return;
      }
      this.clearTimers();
      this.setState('idle');
      this.emitActiveSegment(null);
      this.callbacks.onError?.('synthesis_error');
    };

    try {
      synth.speak(utterance);
    } catch {
      this.activeUtterance = null;
      this.clearTimers();
      this.setState('idle');
      this.emitActiveSegment(null);
      this.callbacks.onError?.('synthesis_error');
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.clearVoicePollTimers();
    this.stopInternal(false);
    if (this.isSupported() && this.boundVoicesChanged) {
      const synth = window.speechSynthesis;
      if (typeof synth.removeEventListener === 'function') {
        synth.removeEventListener('voiceschanged', this.boundVoicesChanged);
      } else if (synth.onvoiceschanged === this.boundVoicesChanged) {
        synth.onvoiceschanged = null;
      }
    }
    this.boundVoicesChanged = null;
  }
}
