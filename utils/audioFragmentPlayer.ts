import type { Language } from '../contexts/LanguageContext';
import {
  DEFAULT_SPEECH_RATE,
  SpeechController,
  clampSpeechRate,
  detectSpeechSupport,
  type SpeechErrorCode,
  type SpeechPlaybackState,
  type SpeechSegment,
  type SpeechSupportInfo,
} from './speechController';
import {
  collectUniquePhraseIds,
  type AudioReportSegment,
  type AudioSequenceItem,
} from './ukAudioSequencer';
import { AudioLibraryCache, sharedAudioLibraryCache } from './audioLibraryCache';

export type VoicePlaybackState = SpeechPlaybackState | 'loading';

export type VoicePlaybackEngine = 'audio_library' | 'web_speech' | 'text_only';

export type AudioLibraryAvailability = 'checking' | 'ready' | 'missing';

export interface VoicePlayerCallbacks {
  onStateChange?: (state: VoicePlaybackState) => void;
  onActiveSegmentChange?: (segmentId: string | null) => void;
  onEngineChange?: (engine: VoicePlaybackEngine) => void;
  onLibraryStatusChange?: (status: AudioLibraryAvailability) => void;
  onBrowserSupportChange?: (info: SpeechSupportInfo) => void;
  onError?: (errorCode: SpeechErrorCode | 'audio_playback_error') => void;
}

interface FlatAudioStep {
  segmentId: string;
  item: AudioSequenceItem;
}

interface AudioElementWithPitch extends HTMLAudioElement {
  mozPreservesPitch?: boolean;
  webkitPreservesPitch?: boolean;
}

/**
 * Cross-platform sequential HTMLAudioElement player designed for Chrome, Safari,
 * Android, and iPhone (iOS Safari).
 *
 * Key mobile compatibility pattern:
 * Reuses a single persistent HTMLAudioElement unlocked synchronously inside the
 * user's Play click gesture so iOS Safari never blocks subsequent fragment playback.
 */
export class AudioFragmentPlayer {
  private cache: AudioLibraryCache;
  private audioEl: AudioElementWithPitch | null = null;
  private state: VoicePlaybackState = 'idle';
  private steps: FlatAudioStep[] = [];
  private stepIndex = 0;
  private currentRate = DEFAULT_SPEECH_RATE;
  private sessionId = 0;
  private pauseTimer: ReturnType<typeof setTimeout> | null = null;
  private pauseRemainingMs = 0;
  private pauseStartedAt = 0;
  private disposed = false;

  private onStateChange?: (state: VoicePlaybackState) => void;
  private onActiveSegmentChange?: (segmentId: string | null) => void;
  private onPlaybackError?: () => void;

  constructor(
    options: {
      cache?: AudioLibraryCache;
      onStateChange?: (state: VoicePlaybackState) => void;
      onActiveSegmentChange?: (segmentId: string | null) => void;
      onPlaybackError?: () => void;
    } = {}
  ) {
    this.cache = options.cache ?? sharedAudioLibraryCache;
    this.onStateChange = options.onStateChange;
    this.onActiveSegmentChange = options.onActiveSegmentChange;
    this.onPlaybackError = options.onPlaybackError;
  }

  public getState(): VoicePlaybackState {
    return this.state;
  }

  private setState(next: VoicePlaybackState): void {
    if (this.state === next) return;
    this.state = next;
    this.onStateChange?.(next);
  }

  private ensureAudioElement(): AudioElementWithPitch | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.audioEl) {
      const el = new Audio() as AudioElementWithPitch;
      el.preload = 'auto';
      el.setAttribute('playsinline', 'true');
      el.setAttribute('webkit-playsinline', 'true');
      this.applyPitchPreservation(el);
      this.audioEl = el;
    }
    return this.audioEl;
  }

  private applyPitchPreservation(el: AudioElementWithPitch): void {
    try {
      if ('preservesPitch' in el) el.preservesPitch = true;
      if ('webkitPreservesPitch' in el) el.webkitPreservesPitch = true;
      if ('mozPreservesPitch' in el) el.mozPreservesPitch = true;
    } catch {
      // Ignore unsupported vendor properties
    }
  }

  /**
   * Must be called synchronously inside a user click/tap handler before any `await`
   * so iOS Safari and mobile Chrome grant audio playback permission for the queue.
   */
  public unlockInUserGesture(): void {
    const el = this.ensureAudioElement();
    if (!el) return;
    try {
      el.load();
    } catch {
      // Ignore unlock errors on environments without media backend
    }
  }

  public setRate(rate: number): void {
    this.currentRate = clampSpeechRate(rate);
    if (this.audioEl) {
      try {
        this.audioEl.playbackRate = this.currentRate;
      } catch {
        // Ignore playbackRate errors
      }
    }
  }

  private clearPauseTimer(): void {
    if (this.pauseTimer !== null) {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
  }

  private detachAudioHandlers(): void {
    if (!this.audioEl) return;
    this.audioEl.onended = null;
    this.audioEl.onerror = null;
  }

  /**
   * Starts playing a list of Ukrainian audio segments from `startIndex`.
   * Assumes required phrases have been verified available in `cache`.
   */
  public play(
    segments: ReadonlyArray<AudioReportSegment>,
    options: { startIndex?: number; rate?: number } = {}
  ): boolean {
    if (this.disposed) return false;
    const el = this.ensureAudioElement();
    if (!el) return false;

    const safeStart = Math.max(0, Math.min(options.startIndex ?? 0, Math.max(0, segments.length - 1)));
    const sliced = segments.slice(safeStart);
    const flat: FlatAudioStep[] = [];
    for (const seg of sliced) {
      for (const item of seg.items) {
        flat.push({ segmentId: seg.id, item });
      }
    }

    if (flat.length === 0) {
      this.stop();
      return false;
    }

    this.stopInternal(false);
    this.sessionId += 1;
    const expectedSession = this.sessionId;
    this.steps = flat;
    this.stepIndex = 0;
    this.currentRate = clampSpeechRate(options.rate ?? this.currentRate);
    this.setState('speaking');
    void this.runStep(expectedSession);
    return true;
  }

  public pause(): void {
    if (this.state !== 'speaking') return;

    if (this.pauseTimer !== null) {
      const elapsed = Date.now() - this.pauseStartedAt;
      this.pauseRemainingMs = Math.max(0, this.pauseRemainingMs - elapsed);
      this.clearPauseTimer();
    } else if (this.audioEl && !this.audioEl.paused) {
      try {
        this.audioEl.pause();
      } catch {
        // Ignore pause errors
      }
    }

    this.setState('paused');
  }

  public resume(): void {
    if (this.state !== 'paused') return;
    const expectedSession = this.sessionId;
    this.setState('speaking');

    if (this.pauseRemainingMs > 0) {
      const remaining = this.pauseRemainingMs;
      this.pauseRemainingMs = 0;
      this.pauseStartedAt = Date.now();
      this.pauseTimer = setTimeout(() => {
        this.pauseTimer = null;
        if (this.disposed || this.sessionId !== expectedSession) return;
        this.stepIndex += 1;
        void this.runStep(expectedSession);
      }, remaining);
      return;
    }

    if (this.audioEl && this.audioEl.src) {
      this.audioEl.playbackRate = this.currentRate;
      const playPromise = this.audioEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (this.disposed || this.sessionId !== expectedSession) return;
          this.stopInternal(true);
          this.onPlaybackError?.();
        });
      }
      return;
    }

    void this.runStep(expectedSession);
  }

  public stop(): void {
    this.stopInternal(true);
  }

  private stopInternal(notify: boolean): void {
    this.sessionId += 1;
    this.clearPauseTimer();
    this.pauseRemainingMs = 0;
    this.detachAudioHandlers();
    this.steps = [];
    this.stepIndex = 0;

    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.currentTime = 0;
        this.audioEl.removeAttribute('src');
        this.audioEl.load();
      } catch {
        // Ignore reset errors
      }
    }

    if (notify) {
      this.setState('idle');
      this.onActiveSegmentChange?.(null);
    }
  }

  private preloadUpcomingPhrase(fromIndex: number): void {
    for (let i = fromIndex + 1; i < Math.min(this.steps.length, fromIndex + 5); i++) {
      const candidate = this.steps[i].item;
      if (candidate.type === 'phrase') {
        this.cache.preloadPhrase(candidate.phraseId);
        return;
      }
    }
  }

  private async runStep(expectedSession: number): Promise<void> {
    if (this.disposed || this.sessionId !== expectedSession) return;

    if (this.stepIndex >= this.steps.length) {
      this.stopInternal(true);
      return;
    }

    const step = this.steps[this.stepIndex];
    this.onActiveSegmentChange?.(step.segmentId);
    this.preloadUpcomingPhrase(this.stepIndex);

    if (step.item.type === 'pause') {
      // Scale pauses slightly with speed so faster playback sounds natural
      const scaledMs = Math.max(80, Math.round(step.item.ms / Math.sqrt(this.currentRate)));
      this.pauseRemainingMs = scaledMs;
      this.pauseStartedAt = Date.now();
      this.pauseTimer = setTimeout(() => {
        this.pauseTimer = null;
        this.pauseRemainingMs = 0;
        if (this.disposed || this.sessionId !== expectedSession) return;
        this.stepIndex += 1;
        void this.runStep(expectedSession);
      }, scaledMs);
      return;
    }

    const objectUrl = await this.cache.getPhraseObjectUrl(step.item.phraseId);
    if (this.disposed || this.sessionId !== expectedSession || this.state !== 'speaking') {
      return;
    }

    if (!objectUrl) {
      this.stopInternal(true);
      this.onPlaybackError?.();
      return;
    }

    const el = this.ensureAudioElement();
    if (!el) {
      this.stopInternal(true);
      this.onPlaybackError?.();
      return;
    }

    this.detachAudioHandlers();
    this.applyPitchPreservation(el);
    el.src = objectUrl;
    el.playbackRate = this.currentRate;

    el.onended = () => {
      if (this.disposed || this.sessionId !== expectedSession) return;
      this.detachAudioHandlers();
      this.stepIndex += 1;
      void this.runStep(expectedSession);
    };

    el.onerror = () => {
      if (this.disposed || this.sessionId !== expectedSession) return;
      this.detachAudioHandlers();
      this.stopInternal(true);
      this.onPlaybackError?.();
    };

    try {
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          if (this.disposed || this.sessionId !== expectedSession) return;
          this.detachAudioHandlers();
          this.stopInternal(true);
          this.onPlaybackError?.();
        });
      }
    } catch {
      this.detachAudioHandlers();
      this.stopInternal(true);
      this.onPlaybackError?.();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.stopInternal(false);
    this.audioEl = null;
  }
}

/**
 * Unified Voice Agronomist 2.0 playback orchestrator.
 *
 * Strategy:
 *  - Ukrainian ('ua'):
 *      1. Static autonomous HolosTTS audio library (`/audio/uk/`) with local browser caching.
 *      2. Automatic fallback to strict Ukrainian (`uk-UA` / `uk`) browser Web Speech API if
 *         any required audio fragment is missing.
 *      3. Clean text-only mode if neither the audio library nor a Ukrainian browser voice exists
 *         (NEVER substitutes German, Russian, or English voices for Ukrainian!).
 *  - English ('en'):
 *      1. English (`en*`) browser Web Speech API if available.
 *      2. Text-only mode until an English static audio library is added.
 */
export class VoiceAgronomistPlayer {
  private callbacks: VoicePlayerCallbacks;
  private cache: AudioLibraryCache;
  private audioPlayer: AudioFragmentPlayer;
  private speechController: SpeechController;

  private state: VoicePlaybackState = 'idle';
  private activeEngine: VoicePlaybackEngine = 'text_only';
  private libraryStatus: AudioLibraryAvailability = 'checking';
  private currentLang: Language = 'ua';
  private currentRate = DEFAULT_SPEECH_RATE;
  private playSessionId = 0;
  private disposed = false;

  constructor(callbacks: VoicePlayerCallbacks = {}, cache: AudioLibraryCache = sharedAudioLibraryCache) {
    this.callbacks = callbacks;
    this.cache = cache;

    this.audioPlayer = new AudioFragmentPlayer({
      cache: this.cache,
      onStateChange: (next) => {
        if (this.activeEngine === 'audio_library') {
          this.setState(next);
        }
      },
      onActiveSegmentChange: (segId) => {
        if (this.activeEngine === 'audio_library') {
          this.callbacks.onActiveSegmentChange?.(segId);
        }
      },
      onPlaybackError: () => {
        if (this.activeEngine === 'audio_library') {
          this.callbacks.onError?.('audio_playback_error');
        }
      },
    });

    this.speechController = new SpeechController({
      onStateChange: (next) => {
        if (this.activeEngine === 'web_speech') {
          this.setState(next);
        }
      },
      onActiveSegmentChange: (segId) => {
        if (this.activeEngine === 'web_speech') {
          this.callbacks.onActiveSegmentChange?.(segId);
        }
      },
      onVoicesChange: (info) => {
        this.callbacks.onBrowserSupportChange?.(info);
        this.reconcileIdleEngine(info);
      },
      onError: (errCode) => {
        if (this.activeEngine === 'web_speech') {
          this.callbacks.onError?.(errCode);
        }
      },
    });
  }

  public updateCallbacks(callbacks: VoicePlayerCallbacks): void {
    this.callbacks = callbacks;
  }

  public getState(): VoicePlaybackState {
    return this.state;
  }

  public getActiveEngine(): VoicePlaybackEngine {
    return this.activeEngine;
  }

  public getLibraryStatus(): AudioLibraryAvailability {
    return this.libraryStatus;
  }

  public getBrowserSupport(lang: Language): SpeechSupportInfo {
    this.currentLang = lang;
    return this.speechController.getSupportInfo(lang, null);
  }

  private setState(next: VoicePlaybackState): void {
    if (this.state === next) return;
    this.state = next;
    this.callbacks.onStateChange?.(next);
  }

  private setEngine(next: VoicePlaybackEngine): void {
    if (this.activeEngine === next) return;
    this.activeEngine = next;
    this.callbacks.onEngineChange?.(next);
  }

  private setLibraryStatus(next: AudioLibraryAvailability): void {
    if (this.libraryStatus === next) return;
    this.libraryStatus = next;
    this.callbacks.onLibraryStatusChange?.(next);
  }

  private reconcileIdleEngine(browserInfo: SpeechSupportInfo): void {
    if (this.state !== 'idle') return;
    if (this.currentLang === 'ua' && this.libraryStatus === 'ready') {
      this.setEngine('audio_library');
    } else if (browserInfo.supported && browserInfo.hasMatchingVoice) {
      this.setEngine('web_speech');
    } else {
      this.setEngine('text_only');
    }
  }

  /**
   * Probes whether the Ukrainian static audio library is uploaded and updates
   * the recommended active engine without playing audio yet.
   */
  public async probeAvailability(lang: Language, samplePhraseIds: string[] = ['common_intro_short']): Promise<void> {
    this.currentLang = lang;
    const browserInfo = this.speechController.getSupportInfo(lang, null);
    this.callbacks.onBrowserSupportChange?.(browserInfo);

    if (lang !== 'ua') {
      this.setLibraryStatus('missing');
      this.reconcileIdleEngine(browserInfo);
      return;
    }

    this.setLibraryStatus('checking');
    const result = await this.cache.ensurePhrasesAvailable(samplePhraseIds);
    if (this.disposed || this.currentLang !== 'ua') return;

    this.setLibraryStatus(result.available ? 'ready' : 'missing');
    const refreshedBrowser = this.speechController.getSupportInfo('ua', null);
    this.callbacks.onBrowserSupportChange?.(refreshedBrowser);
    this.reconcileIdleEngine(refreshedBrowser);
  }

  public setRate(rate: number): void {
    this.currentRate = clampSpeechRate(rate);
    this.audioPlayer.setRate(this.currentRate);
  }

  /**
   * Plays the report from `startIndex`, automatically selecting:
   *  - Ukrainian static HolosTTS audio library (if all required fragments exist)
   *  - Strict matching browser voice (fallback for UA, primary for EN)
   *  - Clean text-only mode if neither is available.
   */
  public async play(params: {
    lang: Language;
    audioSegments: ReadonlyArray<AudioReportSegment>;
    speechSegments: SpeechSegment[];
    startIndex?: number;
    rate?: number;
  }): Promise<boolean> {
    if (this.disposed) return false;

    const { lang, audioSegments, speechSegments, startIndex = 0 } = params;
    const rate = clampSpeechRate(params.rate ?? this.currentRate);
    this.currentLang = lang;
    this.currentRate = rate;

    // Unlock audio element synchronously inside the user click gesture (critical for iOS Safari)
    if (lang === 'ua') {
      this.audioPlayer.unlockInUserGesture();
    }

    this.stopInternal(false);
    this.playSessionId += 1;
    const expectedSession = this.playSessionId;

    // 1. Ukrainian autonomous static audio library
    if (lang === 'ua' && audioSegments.length > 0) {
      const targetSegments = audioSegments.slice(Math.max(0, startIndex));
      const requiredIds = collectUniquePhraseIds(targetSegments);

      if (requiredIds.length > 0) {
        this.setState('loading');
        const check = await this.cache.ensurePhrasesAvailable(requiredIds);
        if (this.disposed || this.playSessionId !== expectedSession) {
          return false;
        }

        if (check.available) {
          this.setLibraryStatus('ready');
          this.setEngine('audio_library');
          const started = this.audioPlayer.play(audioSegments, { startIndex, rate });
          if (started) return true;
        } else {
          this.setLibraryStatus('missing');
        }
      }
    }

    if (this.disposed || this.playSessionId !== expectedSession) {
      return false;
    }

    // 2. Fallback to strict matching browser voice (uk-UA/uk for UA, en* for EN)
    const browserInfo = this.speechController.getSupportInfo(lang, null);
    this.callbacks.onBrowserSupportChange?.(browserInfo);

    if (browserInfo.supported && browserInfo.hasMatchingVoice) {
      this.setEngine('web_speech');
      const started = this.speechController.play(speechSegments, lang, {
        startIndex,
        rate,
        voiceURI: null,
      });
      if (started) return true;
    }

    // 3. Clean text-only mode (never substitute foreign accent)
    this.setEngine('text_only');
    this.setState('idle');
    this.callbacks.onActiveSegmentChange?.(null);
    return false;
  }

  public pause(): void {
    if (this.activeEngine === 'audio_library') {
      this.audioPlayer.pause();
    } else if (this.activeEngine === 'web_speech') {
      this.speechController.pause();
    }
  }

  public resume(): void {
    if (this.activeEngine === 'audio_library') {
      this.audioPlayer.resume();
    } else if (this.activeEngine === 'web_speech') {
      this.speechController.resume();
    }
  }

  public stop(): void {
    this.stopInternal(true);
  }

  private stopInternal(notify: boolean): void {
    this.playSessionId += 1;
    this.audioPlayer.stop();
    this.speechController.stop();
    if (notify) {
      this.setState('idle');
      this.callbacks.onActiveSegmentChange?.(null);
      const info = detectSpeechSupport(this.currentLang, undefined, null);
      this.reconcileIdleEngine(info);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.playSessionId += 1;
    this.audioPlayer.dispose();
    this.speechController.dispose();
  }
}
