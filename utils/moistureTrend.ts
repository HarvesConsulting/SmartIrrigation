import type { Language } from '../contexts/LanguageContext';
import type { IrrigationForecastResult, SparklinePoint } from '../types';
import type { IrrigationDecisionCode } from './irrigationDecision';

export type MoistureChangeRateKind =
  | 'rising_fast'
  | 'falling_fast'
  | 'slow'
  | 'unavailable';

export interface MoistureChangeRateInfo {
  kind: MoistureChangeRateKind;
  title: string;
  subtitle: string;
  deltaDisplay: string | null;
  windowHours: number | null;
}

export interface ClassifyMoistureChangeRateParams {
  decisionCode: IrrigationDecisionCode;
  forecast?: Pick<
    IrrigationForecastResult,
    'status' | 'daysUntilIrrigation' | 'fallbackHoursToThreshold'
  >;
  recentPoints?: SparklinePoint[];
  isAgronomic: boolean;
  isUnavailable: boolean;
  lang: Language;
}

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

const formatSignedDelta = (
  delta: number,
  isAgronomic: boolean,
  lang: Language
): string => {
  const rounded = Math.abs(delta) < 0.05 ? 0 : delta;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  const fixed = Math.abs(rounded).toFixed(1);
  const localizedNum = lang === 'ua' ? fixed.replace('.', ',') : fixed;
  return `${sign}${localizedNum}${isAgronomic ? '%' : ''}`;
};

const formatDurationSpan = (hours: number, lang: Language): string => {
  if (hours < 1) {
    const mins = Math.max(10, Math.round(hours * 60));
    return lang === 'en' ? `${mins}m` : `${mins} хв`;
  }
  const roundedHours = Math.max(1, Math.round(hours));
  return lang === 'en' ? `${roundedHours}h` : `${roundedHours} год`;
};

const formatDeltaWithSpan = (
  delta: number,
  hours: number,
  isAgronomic: boolean,
  lang: Language
): string => {
  const valStr = formatSignedDelta(delta, isAgronomic, lang);
  const spanStr = formatDurationSpan(hours, lang);
  return lang === 'en' ? `${valStr} in ${spanStr}` : `${valStr} за ${spanStr}`;
};

/**
 * Classifies current moisture rate-of-change for the card speedometer indicator:
 * - 'rising_fast': rapid wetting over the last 6 hours (rain or active/recent irrigation) -> animated up arrow
 * - 'falling_fast': less than 24h left until forecasted irrigation (or threshold already reached) -> animated down arrow
 * - 'slow': gradual / steady moisture movement -> animated horizontal wave
 * - 'unavailable': offline or sensor reading issue -> muted/hidden
 */
export const classifyMoistureChangeRate = (
  params: ClassifyMoistureChangeRateParams
): MoistureChangeRateInfo => {
  const {
    decisionCode,
    forecast,
    recentPoints,
    isAgronomic,
    isUnavailable,
    lang,
  } = params;
  const isEn = lang === 'en';

  if (
    isUnavailable ||
    decisionCode === 'offline' ||
    decisionCode === 'sensor_issue'
  ) {
    return {
      kind: 'unavailable',
      title: isEn ? 'Trend unavailable' : 'Динаміка недоступна',
      subtitle: isEn
        ? 'Waiting for valid sensor telemetry'
        : 'Очікування коректних даних датчика',
      deltaDisplay: null,
      windowHours: null,
    };
  }

  const validSorted = (recentPoints ?? [])
    .filter(
      (p) => p && Number.isFinite(p.timestamp) && Number.isFinite(p.value)
    )
    .sort((a, b) => a.timestamp - b.timestamp);

  // 1. Check for rapid moisture rise (rain or irrigation) within the last 6 hours
  if (validSorted.length >= 2) {
    const latest = validSorted[validSorted.length - 1];
    const pts6h = validSorted.filter(
      (p) => p.timestamp >= latest.timestamp - SIX_HOURS_MS
    );

    if (pts6h.length >= 2) {
      let peakIdx = pts6h.length - 1;
      let peakVal = pts6h[peakIdx].value;
      for (let i = pts6h.length - 2; i >= 0; i--) {
        if (pts6h[i].value > peakVal) {
          peakVal = pts6h[i].value;
          peakIdx = i;
        }
      }

      let preMinVal = pts6h[peakIdx].value;
      let preMinTs = pts6h[peakIdx].timestamp;
      for (let i = 0; i <= peakIdx; i++) {
        if (pts6h[i].value < preMinVal) {
          preMinVal = pts6h[i].value;
          preMinTs = pts6h[i].timestamp;
        }
      }

      const riseGain = peakVal - preMinVal;
      const netGainFromPreMin = latest.value - preMinVal;
      const dropAfterPeak = peakVal - latest.value;

      const minRise = isAgronomic ? 1.2 : 4.0;
      const maxDropAfterPeak = isAgronomic ? 0.6 : 2.0;

      if (
        riseGain >= minRise &&
        dropAfterPeak <= maxDropAfterPeak &&
        netGainFromPreMin >= minRise * 0.7
      ) {
        const spanHours = Math.max(
          0.25,
          (latest.timestamp - preMinTs) / 3600000
        );
        return {
          kind: 'rising_fast',
          title: isEn
            ? 'Rising rapidly (rain or irrigation)'
            : 'Швидко росте (дощ або полив)',
          subtitle: isEn
            ? 'Active soil wetting detected by sensor'
            : 'Зафіксовано активне зволоження ґрунту',
          deltaDisplay: formatDeltaWithSpan(
            netGainFromPreMin,
            spanHours,
            isAgronomic,
            lang
          ),
          windowHours: parseFloat(spanHours.toFixed(1)),
        };
      }
    }
  }

  // Compute general recent net change (prefer ~6h window if >= 1h span, else up to 24h)
  let recentDeltaDisplay: string | null = null;
  let recentWindowHours: number | null = null;
  if (validSorted.length >= 2) {
    const latest = validSorted[validSorted.length - 1];
    const pts6h = validSorted.filter(
      (p) => p.timestamp >= latest.timestamp - SIX_HOURS_MS
    );
    const pts24h = validSorted.filter(
      (p) => p.timestamp >= latest.timestamp - TWENTY_FOUR_HOURS_MS
    );

    const candidatePts =
      pts6h.length >= 2 &&
      latest.timestamp - pts6h[0].timestamp >= 60 * 60 * 1000
        ? pts6h
        : pts24h.length >= 2
        ? pts24h
        : validSorted;

    const first = candidatePts[0];
    const spanHours = (latest.timestamp - first.timestamp) / 3600000;
    if (spanHours >= 0.5) {
      recentDeltaDisplay = formatDeltaWithSpan(
        latest.value - first.value,
        spanHours,
        isAgronomic,
        lang
      );
      recentWindowHours = parseFloat(spanHours.toFixed(1));
    }
  }

  // 2. Check for fast drop (< 24h left until forecasted irrigation, or threshold already reached)
  const hasForecastUnder24h = Boolean(
    forecast &&
      forecast.status !== 'not_calibrated' &&
      forecast.status !== 'sensor_error' &&
      ((typeof forecast.daysUntilIrrigation === 'number' &&
        forecast.daysUntilIrrigation <= 1) ||
        (typeof forecast.fallbackHoursToThreshold === 'number' &&
          forecast.fallbackHoursToThreshold < 24))
  );

  if (
    decisionCode === 'irrigate_now' ||
    decisionCode === 'prepare' ||
    hasForecastUnder24h
  ) {
    const isNow = decisionCode === 'irrigate_now';
    return {
      kind: 'falling_fast',
      title: isNow
        ? isEn
          ? 'Moisture depleted'
          : 'Швидко падає · потрібен полив'
        : isEn
        ? 'Falling rapidly (< 24h to irrigation)'
        : 'Швидко падає (< 24 год до поливу)',
      subtitle: isNow
        ? isEn
          ? 'Pre-irrigation threshold reached'
          : 'Досягнуто передполивного порогу'
        : isEn
        ? 'Less than one day left until forecasted irrigation'
        : 'До поливу за прогнозом залишилось менше доби',
      deltaDisplay: recentDeltaDisplay,
      windowHours: recentWindowHours,
    };
  }

  // 3. Slow / steady moisture movement
  return {
    kind: 'slow',
    title: isEn ? 'Slow moisture change' : 'Повільна зміна вологості',
    subtitle:
      decisionCode === 'overwet'
        ? isEn
          ? 'Excess moisture — gradual drainage'
          : 'Надлишок вологи — поступовий дренаж'
        : isEn
        ? 'Gradual drying — no irrigation needed soon'
        : 'Повільне висихання — полив найближчим часом не потрібен',
    deltaDisplay: recentDeltaDisplay,
    windowHours: recentWindowHours,
  };
};
