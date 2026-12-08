import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type { PlayerHandle, VideoSource } from '../types/trivia';
import { buildDrivePreviewUrl } from '../utils/urlParsers';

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
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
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

interface UnifiedVideoPlayerProps {
  source: VideoSource;
  onTimeUpdate: (seconds: number) => void;
  onDurationChange?: (seconds: number) => void;
  onEnded?: () => void;
  onSwitchDriveFallback?: (previewUrl: string) => void;
}

export const UnifiedVideoPlayer = forwardRef<PlayerHandle, UnifiedVideoPlayerProps>(
  function UnifiedVideoPlayer(
    { source, onTimeUpdate, onDurationChange, onEnded, onSwitchDriveFallback },
    ref
  ) {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const ytHostRef = useRef<HTMLDivElement | null>(null);
    const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
    const ytReadyRef = useRef(false);
    const wakeLockRef = useRef<WakeLockSentinel | null>(null);

    const [mediaError, setMediaError] = useState<string | null>(null);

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

    // Clear errors when source changes
    useEffect(() => {
      setMediaError(null);
    }, [source.id, source.url, source.drivePreviewOnly]);

    // Ensure webkit-playsinline is set on iOS Safari alongside standard playsInline
    useEffect(() => {
      const el = videoRef.current;
      if (el) {
        el.setAttribute('webkit-playsinline', 'true');
      }
    }, [source.type, source.drivePreviewOnly]);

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
            setMediaError('Could not load YouTube player. Check your internet connection.');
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
          return videoRef.current?.currentTime ?? 0;
        },
      }),
      [source.type]
    );

    const isNativeVideo =
      source.type === 'demo' ||
      source.type === 'local' ||
      (source.type === 'drive' && !source.drivePreviewOnly);

    return (
      <div className="player-shell">
        <div className="player-aspect-box">
          {isNativeVideo && (
            <video
              key={source.url}
              ref={videoRef}
              src={source.url}
              controls
              playsInline
              preload="metadata"
              className="native-video-el"
              onTimeUpdate={(e) => onTimeUpdate(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => {
                if (Number.isFinite(e.currentTarget.duration)) {
                  onDurationChange?.(e.currentTarget.duration);
                }
              }}
              onPlay={() => void requestWakeLock()}
              onPause={() => void releaseWakeLock()}
              onEnded={() => {
                void releaseWakeLock();
                onEnded?.();
              }}
              onError={() => {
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

        {mediaError && (
          <div className="player-error-below" role="alert">
            <p>{mediaError}</p>
            {source.type === 'drive' && !source.drivePreviewOnly && onSwitchDriveFallback && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => onSwitchDriveFallback(buildDrivePreviewUrl(source.id))}
              >
                Open in Google Drive Preview Mode Instead
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
);
