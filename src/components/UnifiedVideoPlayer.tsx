import type Hls from 'hls.js';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  STANDARD_QUALITY_TIERS,
  type PlayerHandle,
  type VideoQualityOption,
  type VideoQualityTier,
  type VideoSource,
} from '../types/trivia';
import {
  getAvailableQualityTiers,
  normalizeVideoQualityHeight,
} from '../utils/cloudinary';
import { buildDrivePreviewUrl } from '../utils/urlParsers';
import { SlidersIcon } from './Icons';

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: {
          data: number;
          target: YTPlayerInstance;
        }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let hlsModulePromise: Promise<typeof Hls> | null = null;

function loadHlsClass(): Promise<typeof Hls> {
  if (!hlsModulePromise) {
    hlsModulePromise = import('hls.js').then((mod) => mod.default);
  }
  return hlsModulePromise;
}

function browserHasMseSupport(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as Window & { ManagedMediaSource?: unknown };
  return (
    typeof window.MediaSource !== 'undefined' ||
    typeof win.ManagedMediaSource !== 'undefined'
  );
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT) resolve(window.YT);
    };

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Failed to load YouTube IFrame API'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

function snapHeightToStandardTier(height?: number): VideoQualityTier | null {
  if (!height || height <= 0) return null;
  let best: VideoQualityTier | null = null;
  let bestDiff = Infinity;
  for (const tier of STANDARD_QUALITY_TIERS) {
    const diff = Math.abs(tier - height);
    if (diff <= 80 && diff < bestDiff) {
      best = tier;
      bestDiff = diff;
    }
  }
  return best;
}

interface PendingPlaybackRestore {
  time: number;
  shouldPlay: boolean;
}

interface UnifiedVideoPlayerProps {
  source: VideoSource;
  onTimeUpdate: (seconds: number) => void;
  onDurationChange?: (seconds: number) => void;
  onEnded?: () => void;
  onSwitchDriveFallback?: (previewUrl: string) => void;
}

export const UnifiedVideoPlayer = forwardRef<
  PlayerHandle,
  UnifiedVideoPlayerProps
>(function UnifiedVideoPlayer(
  { source, onTimeUpdate, onDurationChange, onEnded, onSwitchDriveFallback },
  ref
) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const pendingRestoreRef = useRef<PendingPlaybackRestore | null>(null);

  const [mediaError, setMediaError] = useState<string | null>(null);
  const [selectedQuality, setSelectedQuality] =
    useState<VideoQualityOption>('auto');
  const [hlsFailed, setHlsFailed] = useState(false);
  const [hlsLevelMap, setHlsLevelMap] = useState<
    Partial<Record<VideoQualityTier, number>>
  >({});
  const [activeAutoHeight, setActiveAutoHeight] = useState<number | null>(null);
  const [detectedSourceMaxHeight, setDetectedSourceMaxHeight] = useState<
    number | undefined
  >(source.maxHeight);

  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onDurationRef = useRef(onDurationChange);
  const onEndedRef = useRef(onEnded);

  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdate;
    onDurationRef.current = onDurationChange;
    onEndedRef.current = onEnded;
  });

  const requestWakeLock = async () => {
    try {
      if ('wakeLock' in navigator && !wakeLockRef.current) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
      }
    } catch {
      // Ignore wakeLock errors on browsers that restrict it
    }
  };

  const releaseWakeLock = async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {
      wakeLockRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      void releaseWakeLock();
    };
  }, []);

  const effectiveHlsUrl = useMemo(() => {
    if (source.hlsUrl) return source.hlsUrl;
    if (/\.m3u8(\?|$)/i.test(source.url)) return source.url;
    return undefined;
  }, [source.hlsUrl, source.url]);

  const hasMultiQuality = Boolean(
    effectiveHlsUrl ||
      (source.qualityUrls && Object.keys(source.qualityUrls).length > 0)
  );

  // Compute selectable quality tiers capped at the uploaded video's resolution
  const availableManualTiers = useMemo<VideoQualityTier[]>(() => {
    if (!hasMultiQuality) return [];

    const capHeight = source.maxHeight ?? detectedSourceMaxHeight;
    const allowedSet = new Set<VideoQualityTier>(
      getAvailableQualityTiers(capHeight)
    );

    const tiers = new Set<VideoQualityTier>();

    if (source.qualityUrls) {
      for (const tier of STANDARD_QUALITY_TIERS) {
        if (source.qualityUrls[tier] && allowedSet.has(tier)) {
          tiers.add(tier);
        }
      }
    }

    for (const tier of STANDARD_QUALITY_TIERS) {
      if (hlsLevelMap[tier] !== undefined && allowedSet.has(tier)) {
        tiers.add(tier);
      }
    }

    return STANDARD_QUALITY_TIERS.filter((tier) => tiers.has(tier));
  }, [
    detectedSourceMaxHeight,
    hasMultiQuality,
    hlsLevelMap,
    source.maxHeight,
    source.qualityUrls,
  ]);

  const canUseAutoHls = Boolean(effectiveHlsUrl && !hlsFailed);

  // Reset quality & error states whenever a new video source is selected
  useEffect(() => {
    setMediaError(null);
    setHlsFailed(false);
    setHlsLevelMap({});
    setActiveAutoHeight(null);
    setDetectedSourceMaxHeight(source.maxHeight);
    pendingRestoreRef.current = null;

    if (effectiveHlsUrl) {
      setSelectedQuality('auto');
    } else if (source.qualityUrls) {
      const initialTier =
        (source.qualityUrls[720] ? 720 : undefined) ??
        STANDARD_QUALITY_TIERS.find((t) => Boolean(source.qualityUrls?.[t])) ??
        'auto';
      setSelectedQuality(initialTier);
    } else {
      setSelectedQuality('auto');
    }
  }, [effectiveHlsUrl, source.drivePreviewOnly, source.id, source.maxHeight, source.qualityUrls, source.url]);

  // Ensure webkit-playsinline is set on iOS Safari alongside standard playsInline
  useEffect(() => {
    const el = videoRef.current;
    if (el) {
      el.setAttribute('webkit-playsinline', 'true');
    }
  }, [source.type, source.drivePreviewOnly]);

  const isNativeVideo =
    source.type === 'demo' ||
    source.type === 'local' ||
    source.type === 'cloud' ||
    (source.type === 'drive' && !source.drivePreviewOnly);

  // Determine whether current playback should use HLS stream or a direct MP4 URL
  const shouldDriveViaHls = useMemo(() => {
    if (!isNativeVideo || !canUseAutoHls || !effectiveHlsUrl) return false;
    if (selectedQuality === 'auto') return true;
    // Use hls.js level lock if MSE is supported and has this exact tier loaded
    if (browserHasMseSupport() && hlsLevelMap[selectedQuality] !== undefined) {
      return true;
    }
    // Otherwise (e.g. iOS Safari without MSE or tier only exists in Cloudinary MP4 URLs), use direct MP4 URL
    return !source.qualityUrls?.[selectedQuality];
  }, [
    canUseAutoHls,
    effectiveHlsUrl,
    hlsLevelMap,
    isNativeVideo,
    selectedQuality,
    source.qualityUrls,
  ]);

  const activeDirectVideoUrl = useMemo(() => {
    if (!isNativeVideo || shouldDriveViaHls) return undefined;
    if (selectedQuality !== 'auto' && source.qualityUrls?.[selectedQuality]) {
      return source.qualityUrls[selectedQuality];
    }
    if (source.qualityUrls) {
      const fallbackTier =
        (source.qualityUrls[720] ? 720 : undefined) ??
        STANDARD_QUALITY_TIERS.find((t) => Boolean(source.qualityUrls?.[t]));
      if (fallbackTier && source.qualityUrls[fallbackTier]) {
        return source.qualityUrls[fallbackTier];
      }
    }
    return source.url;
  }, [
    isNativeVideo,
    selectedQuality,
    shouldDriveViaHls,
    source.qualityUrls,
    source.url,
  ]);

  // Manage HLS attachment (hls.js on MSE browsers, native HLS on Safari)
  useEffect(() => {
    if (!shouldDriveViaHls || !effectiveHlsUrl) {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      return;
    }

    const videoEl = videoRef.current;
    if (!videoEl) return;

    let cancelled = false;
    const restore = pendingRestoreRef.current;

    if (browserHasMseSupport()) {
      void loadHlsClass()
        .then((HlsClass) => {
          if (cancelled) return;

          if (!HlsClass.isSupported()) {
            if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
              if (videoEl.src !== effectiveHlsUrl) {
                videoEl.src = effectiveHlsUrl;
                videoEl.load();
              }
            } else {
              setHlsFailed(true);
            }
            return;
          }

          const hls = new HlsClass({
            enableWorker: true,
            startPosition: restore && restore.time > 0 ? restore.time : -1,
          });
          hlsRef.current = hls;

          hls.on(HlsClass.Events.MANIFEST_PARSED, (_event, data) => {
            if (cancelled) return;
            const nextMap: Partial<Record<VideoQualityTier, number>> = {};
            let highestDetected = 0;

            data.levels.forEach((lvl, idx) => {
              const normH = normalizeVideoQualityHeight(lvl.width, lvl.height);
              if (normH && normH > highestDetected) {
                highestDetected = normH;
              }
              const snapped = snapHeightToStandardTier(normH);
              if (snapped && nextMap[snapped] === undefined) {
                nextMap[snapped] = idx;
              }
            });

            setHlsLevelMap(nextMap);
            if (!source.maxHeight && highestDetected > 0) {
              setDetectedSourceMaxHeight(highestDetected);
            }

            if (pendingRestoreRef.current) {
              const { time, shouldPlay } = pendingRestoreRef.current;
              pendingRestoreRef.current = null;
              if (time > 0 && Math.abs(videoEl.currentTime - time) > 0.5) {
                videoEl.currentTime = time;
              }
              if (shouldPlay) {
                void videoEl.play().catch(() => {});
              }
            }
          });

          hls.on(HlsClass.Events.LEVEL_SWITCHED, (_event, data) => {
            if (cancelled) return;
            const level = hls.levels[data.level];
            if (level) {
              const normH = normalizeVideoQualityHeight(
                level.width,
                level.height
              );
              const snapped = snapHeightToStandardTier(normH);
              setActiveAutoHeight(snapped ?? normH ?? null);
            }
          });

          hls.on(HlsClass.Events.ERROR, (_event, data) => {
            if (cancelled || !data.fatal) return;

            if (data.type === HlsClass.ErrorTypes.MEDIA_ERROR) {
              hls.recoverMediaError();
              return;
            }

            const currentTime = videoEl.currentTime || 0;
            const wasPlaying = !videoEl.paused && !videoEl.ended;
            hls.destroy();
            hlsRef.current = null;
            setHlsFailed(true);

            if (source.qualityUrls) {
              const fallbackTier =
                (source.qualityUrls[720] ? 720 : undefined) ??
                STANDARD_QUALITY_TIERS.find((t) =>
                  Boolean(source.qualityUrls?.[t])
                );
              if (fallbackTier) {
                pendingRestoreRef.current = {
                  time: currentTime,
                  shouldPlay: wasPlaying,
                };
                setSelectedQuality(fallbackTier);
                return;
              }
            }

            setMediaError('Adaptive HLS stream could not be loaded.');
          });

          hls.loadSource(effectiveHlsUrl);
          hls.attachMedia(videoEl);
        })
        .catch(() => {
          if (!cancelled) {
            setHlsFailed(true);
          }
        });

      return () => {
        cancelled = true;
        if (hlsRef.current) {
          hlsRef.current.destroy();
          hlsRef.current = null;
        }
      };
    }

    // Native HLS fallback (iOS Safari / macOS Safari)
    if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      if (videoEl.src !== effectiveHlsUrl) {
        videoEl.src = effectiveHlsUrl;
        videoEl.load();
      }
      return;
    }

    // Browser supports neither MSE nor native HLS: fall back to progressive MP4
    setHlsFailed(true);
  }, [
    effectiveHlsUrl,
    shouldDriveViaHls,
    source.id,
    source.maxHeight,
    source.qualityUrls,
  ]);

  // Apply hls.js level lock dynamically when switching between Auto and HLS-backed manual tiers
  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls || !shouldDriveViaHls) return;

    if (selectedQuality === 'auto') {
      hls.currentLevel = -1;
      return;
    }

    const targetLevelIdx = hlsLevelMap[selectedQuality];
    if (targetLevelIdx !== undefined) {
      hls.currentLevel = targetLevelIdx;
    }
  }, [hlsLevelMap, selectedQuality, shouldDriveViaHls]);

  // Sync direct progressive MP4 src when not driving via HLS
  useEffect(() => {
    if (!isNativeVideo || shouldDriveViaHls || !activeDirectVideoUrl) return;
    const videoEl = videoRef.current;
    if (!videoEl) return;

    if (videoEl.getAttribute('src') !== activeDirectVideoUrl) {
      videoEl.src = activeDirectVideoUrl;
      videoEl.load();
    }
  }, [activeDirectVideoUrl, isNativeVideo, shouldDriveViaHls, source.id]);

  const handleSelectQuality = (nextQuality: VideoQualityOption) => {
    if (nextQuality === selectedQuality) return;

    const videoEl = videoRef.current;
    setMediaError(null);

    // Check if both current and next quality stay on the same live hls.js instance
    const staysOnSameHlsInstance =
      Boolean(hlsRef.current) &&
      shouldDriveViaHls &&
      (nextQuality === 'auto' ||
        (browserHasMseSupport() && hlsLevelMap[nextQuality] !== undefined));

    if (!staysOnSameHlsInstance && videoEl) {
      pendingRestoreRef.current = {
        time: videoEl.currentTime || 0,
        shouldPlay: !videoEl.paused && !videoEl.ended,
      };
    }

    setSelectedQuality(nextQuality);
  };

  // Setup YouTube IFrame API when source.type === 'youtube'
  useEffect(() => {
    if (source.type !== 'youtube') return;

    let cancelled = false;
    let pollTimer: number | null = null;
    ytReadyRef.current = false;

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !ytHostRef.current) return;

        ytHostRef.current.innerHTML = '';
        const mountNode = document.createElement('div');
        ytHostRef.current.appendChild(mountNode);

        const player = new YT.Player(mountNode, {
          videoId: source.id,
          playerVars: {
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: ({ target }) => {
              if (cancelled) return;
              ytReadyRef.current = true;
              const dur = target.getDuration?.() ?? 0;
              if (dur > 0) onDurationRef.current?.(dur);
            },
            onStateChange: ({ data, target }) => {
              if (cancelled) return;
              if (data === YT.PlayerState.PLAYING) {
                void requestWakeLock();
                const dur = target.getDuration?.() ?? 0;
                if (dur > 0) onDurationRef.current?.(dur);
              } else if (data === YT.PlayerState.PAUSED) {
                void releaseWakeLock();
              } else if (data === YT.PlayerState.ENDED) {
                void releaseWakeLock();
                onEndedRef.current?.();
              }
            },
            onError: () => {
              if (!cancelled) {
                setMediaError(
                  'This YouTube video blocks playback on external sites or is unavailable.'
                );
              }
            },
          },
        });

        ytPlayerRef.current = player;

        pollTimer = window.setInterval(() => {
          if (ytReadyRef.current && ytPlayerRef.current) {
            try {
              const t = ytPlayerRef.current.getCurrentTime();
              if (typeof t === 'number' && Number.isFinite(t)) {
                onTimeUpdateRef.current(t);
              }
            } catch {
              // Ignore transient iframe state errors
            }
          }
        }, 250);
      })
      .catch(() => {
        if (!cancelled) {
          setMediaError(
            'Could not load YouTube player. Check your internet connection.'
          );
        }
      });

    return () => {
      cancelled = true;
      ytReadyRef.current = false;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore cleanup errors
        }
        ytPlayerRef.current = null;
      }
    };
  }, [source.type, source.id]);

  useImperativeHandle(
    ref,
    () => ({
      play: () => {
        if (source.type === 'youtube') {
          if (ytReadyRef.current) ytPlayerRef.current?.playVideo();
          return;
        }
        if (videoRef.current) {
          void videoRef.current.play().catch(() => {
            // Autoplay blocked until user interacts
          });
        }
      },
      pause: () => {
        if (source.type === 'youtube') {
          if (ytReadyRef.current) ytPlayerRef.current?.pauseVideo();
          return;
        }
        videoRef.current?.pause();
      },
      seekTo: (seconds: number) => {
        if (source.type === 'youtube') {
          if (ytReadyRef.current) ytPlayerRef.current?.seekTo(seconds, true);
          return;
        }
        if (videoRef.current) {
          videoRef.current.currentTime = seconds;
        }
      },
      getCurrentTime: () => {
        if (source.type === 'youtube') {
          return ytReadyRef.current && ytPlayerRef.current
            ? ytPlayerRef.current.getCurrentTime() || 0
            : 0;
        }
        if (pendingRestoreRef.current) {
          return pendingRestoreRef.current.time;
        }
        return videoRef.current?.currentTime ?? 0;
      },
    }),
    [source.type]
  );

  const showQualityBar =
    isNativeVideo &&
    hasMultiQuality &&
    (canUseAutoHls || availableManualTiers.length > 0);

  return (
    <div className="player-shell">
      <div className="player-aspect-box">
        {isNativeVideo && (
          <video
            key={source.id}
            ref={videoRef}
            controls
            playsInline
            preload="metadata"
            className="native-video-el"
            onTimeUpdate={(e) => {
              // Suppress transient 0:00 updates while swapping quality renditions
              if (pendingRestoreRef.current) return;
              onTimeUpdate(e.currentTarget.currentTime);
            }}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              if (Number.isFinite(el.duration)) {
                onDurationChange?.(el.duration);
              }
              if (!source.maxHeight && el.videoWidth && el.videoHeight) {
                const norm = normalizeVideoQualityHeight(
                  el.videoWidth,
                  el.videoHeight
                );
                if (norm) {
                  setDetectedSourceMaxHeight((prev) =>
                    prev && prev > norm ? prev : norm
                  );
                }
              }
              if (pendingRestoreRef.current) {
                const { time, shouldPlay } = pendingRestoreRef.current;
                pendingRestoreRef.current = null;
                if (time > 0) {
                  el.currentTime = time;
                }
                if (shouldPlay) {
                  void el.play().catch(() => {});
                }
              }
            }}
            onPlay={() => void requestWakeLock()}
            onPause={() => void releaseWakeLock()}
            onEnded={() => {
              void releaseWakeLock();
              onEnded?.();
            }}
            onError={() => {
              // If HLS native stream failed on Safari, try progressive MP4 fallback first
              if (shouldDriveViaHls && source.qualityUrls) {
                const fallbackTier =
                  (source.qualityUrls[720] ? 720 : undefined) ??
                  STANDARD_QUALITY_TIERS.find((t) =>
                    Boolean(source.qualityUrls?.[t])
                  );
                if (fallbackTier) {
                  setHlsFailed(true);
                  setSelectedQuality(fallbackTier);
                  return;
                }
              }

              if (source.type === 'drive') {
                setMediaError(
                  'Direct Google Drive stream could not load (check that file sharing is set to "Anyone with the link" or verify your API key).'
                );
              } else if (source.type === 'local') {
                setMediaError(
                  'Your mobile browser cannot decode this video codec. MP4 (H.264) works on both Android & iOS; WebM also works on Android.'
                );
              } else {
                setMediaError('Video stream could not be loaded.');
              }
            }}
          />
        )}

        {source.type === 'youtube' && (
          <div ref={ytHostRef} className="yt-iframe-host" />
        )}

        {source.type === 'drive' && source.drivePreviewOnly && (
          <iframe
            key={source.url}
            src={source.url}
            title={source.title}
            className="drive-preview-iframe"
            allow="autoplay; fullscreen"
          />
        )}
      </div>

      {showQualityBar && (
        <div
          className="quality-selector-bar"
          role="group"
          aria-label="Video Quality"
        >
          <div className="quality-bar-label">
            <SlidersIcon className="icon-xs" />
            <span>Quality</span>
            {selectedQuality === 'auto' && activeAutoHeight && (
              <span className="quality-auto-badge">{activeAutoHeight}p</span>
            )}
          </div>

          <div className="quality-pills-row">
            {canUseAutoHls && (
              <button
                type="button"
                className={`quality-pill ${
                  selectedQuality === 'auto' ? 'active' : ''
                }`}
                aria-pressed={selectedQuality === 'auto'}
                onClick={() => handleSelectQuality('auto')}
              >
                Auto
              </button>
            )}

            {availableManualTiers.map((tier) => (
              <button
                key={tier}
                type="button"
                className={`quality-pill ${
                  selectedQuality === tier ? 'active' : ''
                }`}
                aria-pressed={selectedQuality === tier}
                onClick={() => handleSelectQuality(tier)}
              >
                {tier}p
              </button>
            ))}
          </div>
        </div>
      )}

      {mediaError && (
        <div className="player-error-below" role="alert">
          <p>{mediaError}</p>
          {source.type === 'drive' &&
            !source.drivePreviewOnly &&
            onSwitchDriveFallback && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() =>
                  onSwitchDriveFallback(buildDrivePreviewUrl(source.id))
                }
              >
                Open in Google Drive Preview Mode Instead
              </button>
            )}
        </div>
      )}
    </div>
  );
});
