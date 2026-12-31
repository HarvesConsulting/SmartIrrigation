import {
  UK_AUDIO_MANIFEST_URL,
  UK_AUDIO_MANIFEST_VERSION,
  UK_AUDIO_PHRASE_BY_ID,
  type UkAudioManifest,
  type UkAudioPhraseEntry,
} from './ukAudioManifest';

const CACHE_NAME_PREFIX = 'smart-irrigation-uk-audio-';
const MIN_VALID_AUDIO_BYTES = 128;
const FETCH_CONCURRENCY = 6;

export interface AudioAvailabilityResult {
  available: boolean;
  missingIds: string[];
  checkedCount: number;
}

/**
 * Verifies that a fetched Response actually contains binary audio and NOT an SPA
 * HTML fallback (e.g., index.html served with 200 OK by Vite/Vercel when a file is absent).
 */
export async function extractValidatedAudioBlob(response: Response): Promise<Blob | null> {
  if (!response.ok) return null;

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (
    contentType.includes('text/html') ||
    contentType.includes('text/plain') ||
    contentType.includes('application/json') ||
    contentType.includes('application/xml') ||
    contentType.includes('application/javascript')
  ) {
    return null;
  }

  const blob = await response.blob();
  if (!blob || blob.size < MIN_VALID_AUDIO_BYTES) {
    return null;
  }

  // Inspect leading bytes to guard against misconfigured servers sending HTML with octet-stream
  try {
    const headerSlice = await blob.slice(0, 16).arrayBuffer();
    const bytes = new Uint8Array(headerSlice);
    let prefix = '';
    for (let i = 0; i < bytes.length; i++) {
      prefix += String.fromCharCode(bytes[i]);
    }
    const trimmed = prefix.trimStart().toLowerCase();
    if (
      trimmed.startsWith('<!doctype') ||
      trimmed.startsWith('<html') ||
      trimmed.startsWith('<?xml') ||
      trimmed.startsWith('{')
    ) {
      return null;
    }
  } catch {
    // If arrayBuffer inspection isn't supported in a test mock, rely on content-type & size
  }

  return blob;
}

function hasCacheStorage(): boolean {
  return typeof window !== 'undefined' && 'caches' in window && typeof window.caches?.open === 'function';
}

/**
 * Local browser cache for static Ukrainian HolosTTS audio fragments (`/audio/uk/...`).
 * Uses:
 *  1. In-memory Object URL cache for instant zero-latency repeat playback within a session.
 *  2. Browser Cache Storage API (`caches`) keyed by manifest version so unchanged audio files
 *     are never re-downloaded across reloads (no external storage or paid APIs).
 */
export class AudioLibraryCache {
  private manifestPromise: Promise<Map<string, UkAudioPhraseEntry>> | null = null;
  private manifestVersion = UK_AUDIO_MANIFEST_VERSION;
  private objectUrls = new Map<string, string>();
  private inFlight = new Map<string, Promise<string | null>>();
  private missingIds = new Set<string>();
  private cacheCleanupDone = false;

  private getCacheName(): string {
    return `${CACHE_NAME_PREFIX}${this.manifestVersion}`;
  }

  /**
   * Loads `/audio/uk/manifest.json` once per session; falls back cleanly to the bundled catalog.
   */
  public async getPhraseMap(): Promise<Map<string, UkAudioPhraseEntry>> {
    if (!this.manifestPromise) {
      this.manifestPromise = this.loadManifestInternal();
    }
    return this.manifestPromise;
  }

  private async loadManifestInternal(): Promise<Map<string, UkAudioPhraseEntry>> {
    const map = new Map<string, UkAudioPhraseEntry>(UK_AUDIO_PHRASE_BY_ID);

    if (typeof fetch !== 'function') {
      return map;
    }

    try {
      const response = await fetch(UK_AUDIO_MANIFEST_URL, { cache: 'no-cache' });
      if (response.ok) {
        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('application/json') || contentType.includes('text/json') || !contentType.includes('text/html')) {
          const data = (await response.json()) as Partial<UkAudioManifest>;
          if (typeof data.version === 'string' && data.version.trim()) {
            this.manifestVersion = data.version.trim();
          }
          if (Array.isArray(data.phrases)) {
            for (const entry of data.phrases) {
              if (entry && typeof entry.id === 'string' && typeof entry.path === 'string') {
                map.set(entry.id, entry);
              }
            }
          }
        }
      }
    } catch {
      // Offline or manifest fetch failed: bundled catalog paths still work with Cache Storage
    }

    void this.cleanupStaleCacheVersions();
    return map;
  }

  private async cleanupStaleCacheVersions(): Promise<void> {
    if (this.cacheCleanupDone || !hasCacheStorage()) return;
    this.cacheCleanupDone = true;
    const activeCacheName = this.getCacheName();
    try {
      const keys = await window.caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_NAME_PREFIX) && key !== activeCacheName)
          .map((oldKey) => window.caches.delete(oldKey))
      );
    } catch {
      // Ignore storage permission errors in private browsing
    }
  }

  /**
   * Resolves a phrase ID to a local playable `blob:` URL, reading from:
   *  1) in-memory Object URL cache
   *  2) browser Cache Storage API
   *  3) static same-origin fetch (`/audio/uk/...`) -> validated & persisted into Cache Storage
   *
   * Returns `null` if the audio file does not exist or is invalid.
   */
  public async getPhraseObjectUrl(phraseId: string): Promise<string | null> {
    const cachedUrl = this.objectUrls.get(phraseId);
    if (cachedUrl) return cachedUrl;

    if (this.missingIds.has(phraseId)) return null;

    const existingPromise = this.inFlight.get(phraseId);
    if (existingPromise) return existingPromise;

    const loader = this.fetchAndCachePhrase(phraseId).finally(() => {
      this.inFlight.delete(phraseId);
    });
    this.inFlight.set(phraseId, loader);
    return loader;
  }

  private async fetchAndCachePhrase(phraseId: string): Promise<string | null> {
    const phraseMap = await this.getPhraseMap();
    const entry = phraseMap.get(phraseId);
    if (!entry) {
      this.missingIds.add(phraseId);
      return null;
    }

    const url = entry.path;

    // 1. Check browser Cache Storage API first (avoids re-downloading unchanged files)
    let cache: Cache | null = null;
    if (hasCacheStorage()) {
      try {
        cache = await window.caches.open(this.getCacheName());
        const cachedResp = await cache.match(url);
        if (cachedResp) {
          const blob = await extractValidatedAudioBlob(cachedResp);
          if (blob) {
            return this.registerObjectUrl(phraseId, blob);
          }
          // Corrupted/invalid cache entry: evict it
          await cache.delete(url);
        }
      } catch {
        cache = null;
      }
    }

    // 2. Fetch static file from app origin
    if (typeof fetch !== 'function') {
      this.missingIds.add(phraseId);
      return null;
    }

    try {
      const response = await fetch(url, { cache: 'no-cache' }); // Revalidate HTTP cache after a manifest-version change.
      const responseClone = cache && response.ok ? response.clone() : null;
      const blob = await extractValidatedAudioBlob(response);
      if (!blob) {
        this.missingIds.add(phraseId);
        return null;
      }

      if (cache && responseClone) {
        try {
          await cache.put(url, responseClone);
        } catch {
          // Quota or private mode — in-memory playback still works
        }
      }

      return this.registerObjectUrl(phraseId, blob);
    } catch {
      this.missingIds.add(phraseId);
      return null;
    }
  }

  private registerObjectUrl(phraseId: string, blob: Blob): string {
    const existing = this.objectUrls.get(phraseId);
    if (existing) return existing;

    const url =
      typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(blob)
        : `blob:audio/${phraseId}`;
    this.objectUrls.set(phraseId, url);
    return url;
  }

  /**
   * Pre-verifies and caches all phrase IDs required for the current report.
   * Short-circuits on the very first missing phrase so an unpopulated audio library
   * fails fast in a single request instead of issuing dozens of 404 requests.
   */
  public async ensurePhrasesAvailable(phraseIds: ReadonlyArray<string>): Promise<AudioAvailabilityResult> {
    const unique = Array.from(new Set(phraseIds));
    if (unique.length === 0) {
      return { available: true, missingIds: [], checkedCount: 0 };
    }

    // Fast-fail if any required phrase was already confirmed missing in this session
    const knownMissing = unique.filter((id) => this.missingIds.has(id));
    if (knownMissing.length > 0) {
      return { available: false, missingIds: knownMissing, checkedCount: 0 };
    }

    const toFetch = unique.filter((id) => !this.objectUrls.has(id));
    if (toFetch.length === 0) {
      return { available: true, missingIds: [], checkedCount: unique.length };
    }

    // Probe the first uncached phrase first to avoid request storms when library isn't uploaded yet
    const firstId = toFetch[0];
    const firstUrl = await this.getPhraseObjectUrl(firstId);
    if (!firstUrl) {
      return { available: false, missingIds: [firstId], checkedCount: 1 };
    }

    const remaining = toFetch.slice(1);
    const missingIds: string[] = [];
    let checkedCount = 1;
    let cursor = 0;
    let aborted = false;

    const worker = async () => {
      while (!aborted && cursor < remaining.length) {
        const nextId = remaining[cursor++];
        const loadedUrl = await this.getPhraseObjectUrl(nextId);
        checkedCount += 1;
        if (!loadedUrl) {
          missingIds.push(nextId);
          aborted = true;
          return;
        }
      }
    };

    const workerCount = Math.min(FETCH_CONCURRENCY, remaining.length);
    if (workerCount > 0) {
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    }

    return {
      available: missingIds.length === 0,
      missingIds,
      checkedCount,
    };
  }

  /**
   * Non-blocking preload hint for the next phrase in the playback queue.
   */
  public preloadPhrase(phraseId: string | null | undefined): void {
    if (!phraseId || this.objectUrls.has(phraseId) || this.missingIds.has(phraseId)) return;
    void this.getPhraseObjectUrl(phraseId);
  }

  /**
   * Clears negative availability flags (e.g., if user refreshes or uploads library).
   */
  public resetMissingCache(): void {
    this.missingIds.clear();
  }

  /**
   * Releases in-memory Object URLs (Cache Storage remains persisted across sessions).
   */
  public dispose(): void {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const url of this.objectUrls.values()) {
        if (url.startsWith('blob:')) {
          try {
            URL.revokeObjectURL(url);
          } catch {
            // Ignore revoke errors
          }
        }
      }
    }
    this.objectUrls.clear();
    this.inFlight.clear();
  }
}

/**
 * Shared singleton cache so audio fragments cached when opening the modal once
 * stay hot across modal open/close cycles without re-fetching.
 */
export const sharedAudioLibraryCache = new AudioLibraryCache();
