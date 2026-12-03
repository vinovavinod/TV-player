import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Airplay,
  AlertTriangle,
  Cast,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Tv,
  Volume2,
  VolumeX,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import type { CastDeviceStatus, Channel, QualityLevel } from '../types/iptv.ts';
import type { WebKitVideoElement } from '../hooks/useCast.ts';

const STANDBY_BACKDROP =
  '/src/assets/images/broadcast_standby_backdrop_1796223514825.jpg';

interface VideoPlayerProps {
  channel: Channel | null;
  videoRef: React.RefObject<WebKitVideoElement | null>;
  castStatus: CastDeviceStatus;
  castNotice: string | null;
  theaterMode: boolean;
  onToggleTheater: () => void;
  onPrevChannel: () => void;
  onNextChannel: () => void;
  onOpenCastSheet: () => void;
  onTriggerAirPlay: () => boolean;
  onStartChromecast: () => Promise<boolean>;
  onStopChromecast: () => void;
}

export function VideoPlayer({
  channel,
  videoRef,
  castStatus,
  castNotice,
  theaterMode,
  onToggleTheater,
  onPrevChannel,
  onNextChannel,
  onOpenCastSheet,
  onTriggerAirPlay,
  onStartChromecast,
  onStopChromecast,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [useRelay, setUseRelay] = useState(false);
  const [relayAutoTriggered, setRelayAutoTriggered] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [levels, setLevels] = useState<QualityLevel[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(-1);
  const [activeResolution, setActiveResolution] = useState<string>('');
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);

  // Reset relay & error state on channel switch
  useEffect(() => {
    if (!channel) return;
    const isPageHttps = window.location.protocol === 'https:';
    const needsRelay = isPageHttps && !channel.isHttps;
    setUseRelay(needsRelay);
    setRelayAutoTriggered(needsRelay);
    setStreamError(null);
    setLevels([]);
    setSelectedLevel(-1);
    setActiveResolution(channel.resolution || '');
    setQualityMenuOpen(false);
  }, [channel]);

  // Attach HLS.js or native HLS playback
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !channel) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    // If Chromecast is connected, pause local video so audio doesn't double-play
    if (castStatus.chromecastConnected) {
      video.pause();
      setIsPlaying(false);
      setIsBuffering(false);
      return;
    }

    const sourceUrl = useRelay
      ? `/api/proxy/stream?url=${encodeURIComponent(channel.url)}`
      : channel.url;

    setIsBuffering(true);
    setStreamError(null);

    const attemptPlay = () => {
      const playPromise = video.play();
      if (playPromise) {
        playPromise.catch(() => {
          // Autoplay blocked with sound — retry muted so live stream starts smoothly
          video.muted = true;
          setIsMuted(true);
          video.play().catch(() => {
            setIsBuffering(false);
          });
        });
      }
    };

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 30,
        maxBufferLength: 24,
        manifestLoadingTimeOut: 12000,
        levelLoadingTimeOut: 12000,
        fragLoadingTimeOut: 14000,
      });
      hlsRef.current = hls;

      hls.loadSource(sourceUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        const parsedLevels: QualityLevel[] = data.levels
          .map((lvl, idx) => ({
            index: idx,
            height: lvl.height || 0,
            bitrate: lvl.bitrate || 0,
            label: lvl.height
              ? `${lvl.height}p`
              : `${Math.round((lvl.bitrate || 0) / 1000)} kbps`,
          }))
          .sort((a, b) => b.height - a.height || b.bitrate - a.bitrate);

        setLevels(parsedLevels);
        attemptPlay();
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        const lvl = hls.levels[data.level];
        if (lvl?.height) {
          setActiveResolution(`${lvl.height}p`);
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
          return;
        }

        // Automatic fallback to SSRF-safe server relay when direct HTTPS stream fails CORS/network
        if (!useRelay) {
          hls.destroy();
          hlsRef.current = null;
          setRelayAutoTriggered(true);
          setUseRelay(true);
          return;
        }

        hls.destroy();
        hlsRef.current = null;
        setIsBuffering(false);
        setIsPlaying(false);
        setStreamError(
          'This broadcast feed is currently offline, geo-restricted, or unreachable from your region.'
        );
      });

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = sourceUrl;
      const onLoaded = () => attemptPlay();
      const onError = () => {
        if (!useRelay) {
          setRelayAutoTriggered(true);
          setUseRelay(true);
        } else {
          setIsBuffering(false);
          setStreamError(
            'Unable to decode this broadcast feed. It may be temporarily offline or geo-blocked.'
          );
        }
      };
      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onError);
      return () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
        video.removeAttribute('src');
        video.load();
      };
    }

    setIsBuffering(false);
    setStreamError('Your browser does not support HLS live playback.');
  }, [channel, useRelay, reloadNonce, castStatus.chromecastConnected, videoRef]);

  // Sync native video events
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onPlay = () => {
      setIsPlaying(true);
      setIsBuffering(false);
    };
    const onPause = () => setIsPlaying(false);
    const onWaiting = () => setIsBuffering(true);
    const onPlaying = () => {
      setIsPlaying(true);
      setIsBuffering(false);
      if (video.videoHeight) {
        setActiveResolution(`${video.videoHeight}p`);
      }
    };
    const onVolumeChange = () => {
      setIsMuted(video.muted || video.volume === 0);
      setVolume(video.volume);
    };

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('volumechange', onVolumeChange);

    return () => {
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('volumechange', onVolumeChange);
    };
  }, [videoRef]);

  // Fullscreen state listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      if (isPlaying && !qualityMenuOpen) {
        setControlsVisible(false);
      }
    }, 3200);
  }, [isPlaying, qualityMenuOpen]);

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video || !channel) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [channel, videoRef]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.muted || video.volume === 0) {
      video.muted = false;
      if (video.volume === 0) video.volume = 0.7;
    } else {
      video.muted = true;
    }
  }, [videoRef]);

  const handleVolumeSlider = (value: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = value;
    video.muted = value === 0;
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore
    }
  };

  const togglePiP = async () => {
    const video = videoRef.current;
    if (!video || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore
    }
  };

  const handleSelectQuality = (levelIndex: number) => {
    setSelectedLevel(levelIndex);
    setQualityMenuOpen(false);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  };

  const handleAirPlayButton = () => {
    const triggered = onTriggerAirPlay();
    if (!triggered) {
      onOpenCastSheet();
    }
  };

  const handleChromecastButton = async () => {
    if (castStatus.chromecastConnected) {
      onOpenCastSheet();
      return;
    }
    const ok = await onStartChromecast();
    if (!ok) {
      onOpenCastSheet();
    }
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={revealControls}
      onMouseLeave={() => {
        if (isPlaying && !qualityMenuOpen) setControlsVisible(false);
      }}
      className="relative w-full aspect-video bg-[#060709] rounded-xl overflow-hidden border border-white/[0.08] select-none group"
    >
      {/* Standby studio backdrop when no channel or buffering/error */}
      {(!channel || !isPlaying || streamError || castStatus.chromecastConnected) && (
        <div className="absolute inset-0">
          <img
            src={STANDBY_BACKDROP}
            alt="Broadcast studio standby monitor"
            className="w-full h-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090A0D] via-[#090A0D]/70 to-[#090A0D]/45" />
        </div>
      )}

      {/* Video surface */}
      <video
        ref={videoRef}
        playsInline
        crossOrigin="anonymous"
        {...({ 'x-webkit-airplay': 'allow' } as Record<string, string>)}
        onClick={togglePlayPause}
        className={`relative z-10 w-full h-full object-contain transition-opacity duration-200 ${
          channel && !streamError && !castStatus.chromecastConnected
            ? 'opacity-100'
            : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Standby prompt when no channel selected */}
      {!channel && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center p-6">
          <div className="w-12 h-12 rounded-xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center text-[#E5A00D] mb-4">
            <Tv className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-semibold text-neutral-100 tracking-tight">
            Select a Live Global Broadcast
          </h2>
          <p className="text-sm text-neutral-400 mt-1.5 max-w-md">
            Choose any station from the channel rail or Global Guide to begin real-time HLS
            playback, AirPlay, or Chromecast streaming.
          </p>
        </div>
      )}

      {/* Buffering indicator */}
      {channel && isBuffering && !streamError && !castStatus.chromecastConnected && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center pointer-events-none">
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-lg bg-[#090A0D]/85 border border-white/[0.1] backdrop-blur-md">
            <Loader2 className="w-4 h-4 text-[#E5A00D] animate-spin" />
            <span className="text-xs font-medium text-neutral-200">
              Tuning {channel.name}
              {useRelay ? ' via compatibility relay' : ''}...
            </span>
          </div>
        </div>
      )}

      {/* Chromecast Active Viewport Overlay */}
      {channel && castStatus.chromecastConnected && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center p-6">
          <div className="w-14 h-14 rounded-2xl bg-[#E5A00D]/15 border border-[#E5A00D]/35 flex items-center justify-center text-[#E5A00D] mb-4">
            <Cast className="w-7 h-7" />
          </div>
          <p className="text-xs font-medium text-[#E5A00D] mb-1">
            Casting to {castStatus.chromecastDeviceName || 'Chromecast'}
          </p>
          <h3 className="text-xl font-semibold text-neutral-100">{channel.name}</h3>
          <p className="text-xs text-neutral-400 mt-1">
            {channel.countryName} · {channel.group}
          </p>
          <div className="flex items-center gap-3 mt-5">
            <button
              type="button"
              onClick={onNextChannel}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-[#1C202B] text-neutral-100 border border-white/[0.1] hover:bg-[#252A38] transition-colors"
            >
              Next Channel
            </button>
            <button
              type="button"
              onClick={onStopChromecast}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-red-500/15 text-red-200 border border-red-500/30 hover:bg-red-500/25 transition-colors"
            >
              Stop Casting
            </button>
          </div>
        </div>
      )}

      {/* Stream Error Overlay */}
      {channel && streamError && !castStatus.chromecastConnected && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center p-6">
          <div className="max-w-md bg-[#111318]/92 border border-white/[0.1] rounded-xl p-6 backdrop-blur-md">
            <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/25 flex items-center justify-center text-amber-400 mx-auto mb-3">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-neutral-100">
              Stream Unavailable
            </h3>
            <p className="text-xs text-neutral-400 mt-1.5 leading-relaxed">
              {streamError}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 mt-4">
              <button
                type="button"
                onClick={() => {
                  setStreamError(null);
                  setReloadNonce((n) => n + 1);
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#E5A00D] text-[#090A0D] hover:bg-[#F5B21F] flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry Stream
              </button>
              <button
                type="button"
                onClick={() => {
                  setStreamError(null);
                  setUseRelay((prev) => !prev);
                }}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#1C202B] text-neutral-200 border border-white/[0.1] hover:bg-[#262B38] transition-colors"
              >
                {useRelay ? 'Try Direct Mode' : 'Try Relay Mode'}
              </button>
              <button
                type="button"
                onClick={onNextChannel}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#1C202B] text-neutral-200 border border-white/[0.1] hover:bg-[#262B38] transition-colors"
              >
                Next Channel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top OSD overlay */}
      {channel && (
        <div
          className={`absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-4 px-5 pt-4 pb-10 bg-gradient-to-b from-black/80 via-black/40 to-transparent transition-opacity duration-200 ${
            controlsVisible || !isPlaying || streamError
              ? 'opacity-100'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              {isPlaying && !streamError && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold tracking-wider text-red-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                  LIVE
                </span>
              )}
              <h2 className="text-sm sm:text-base font-semibold text-white truncate">
                {channel.name}
              </h2>
            </div>
            <div className="flex items-center gap-2 text-xs text-neutral-300/90 mt-0.5">
              <span>{channel.countryName}</span>
              <span aria-hidden="true">·</span>
              <span>{channel.group}</span>
              {activeResolution && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-neutral-200">
                    {activeResolution}
                  </span>
                </>
              )}
              {useRelay && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300/90">
                    {relayAutoTriggered ? 'Auto Relay' : 'Relay'}
                  </span>
                </>
              )}
            </div>
          </div>

          {castNotice && (
            <div className="text-xs text-amber-200 bg-[#090A0D]/85 border border-amber-500/30 rounded-lg px-3 py-1.5 backdrop-blur-md shrink-0">
              {castNotice}
            </div>
          )}
        </div>
      )}

      {/* Bottom Transport Controls */}
      {channel && (
        <div
          className={`absolute inset-x-0 bottom-0 z-30 px-4 sm:px-5 pt-12 pb-3.5 bg-gradient-to-t from-black/90 via-black/55 to-transparent transition-opacity duration-200 ${
            controlsVisible || !isPlaying || streamError
              ? 'opacity-100'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            {/* Left playback & volume */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={togglePlayPause}
                className="w-10 h-10 rounded-lg flex items-center justify-center text-white hover:bg-white/15 transition-colors"
                aria-label={isPlaying ? 'Pause stream' : 'Play stream'}
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              </button>

              <button
                type="button"
                onClick={onPrevChannel}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-200 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Previous channel"
                title="Previous channel"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={onNextChannel}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-200 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Next channel"
                title="Next channel"
              >
                <ChevronRight className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-2 ml-1">
                <button
                  type="button"
                  onClick={toggleMute}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-200 hover:text-white hover:bg-white/10 transition-colors"
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  title={isMuted ? 'Unmute' : 'Mute'}
                >
                  {isMuted ? (
                    <VolumeX className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => handleVolumeSlider(Number(e.target.value))}
                  aria-label="Volume"
                  className="hidden sm:block w-20 h-1 accent-[#E5A00D] bg-white/25 rounded-lg cursor-pointer"
                />
              </div>
            </div>

            {/* Right quality, casting, PiP, theater, fullscreen */}
            <div className="flex items-center gap-1 sm:gap-1.5 relative">
              {/* Quality & Relay menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setQualityMenuOpen((v) => !v)}
                  className="h-9 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-mono tabular-nums text-neutral-200 hover:text-white hover:bg-white/10 transition-colors"
                  aria-label="Stream quality and relay settings"
                  title="Quality & Relay"
                >
                  <Settings2 className="w-4 h-4" />
                  <span className="hidden md:inline">
                    {selectedLevel === -1
                      ? activeResolution || 'Auto'
                      : levels.find((l) => l.index === selectedLevel)?.label || 'Auto'}
                  </span>
                </button>

                {qualityMenuOpen && (
                  <div className="absolute right-0 bottom-11 w-52 rounded-lg bg-[#111318] border border-white/[0.12] shadow-2xl py-1.5 z-40">
                    <div className="px-3 py-1.5 text-[11px] font-medium text-neutral-400 border-b border-white/[0.06]">
                      Video Quality
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSelectQuality(-1)}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-white/[0.06] ${
                        selectedLevel === -1 ? 'text-[#E5A00D] font-medium' : 'text-neutral-200'
                      }`}
                    >
                      <span>Auto (Adaptive)</span>
                      {selectedLevel === -1 && <span className="font-mono text-[10px]">ON</span>}
                    </button>
                    {levels.map((lvl) => (
                      <button
                        key={lvl.index}
                        type="button"
                        onClick={() => handleSelectQuality(lvl.index)}
                        className={`w-full text-left px-3 py-2 text-xs font-mono tabular-nums flex items-center justify-between hover:bg-white/[0.06] ${
                          selectedLevel === lvl.index
                            ? 'text-[#E5A00D] font-medium'
                            : 'text-neutral-200'
                        }`}
                      >
                        <span>{lvl.label}</span>
                        {lvl.bitrate > 0 && (
                          <span className="text-[10px] text-neutral-500">
                            {(lvl.bitrate / 1000000).toFixed(1)} Mbps
                          </span>
                        )}
                      </button>
                    ))}
                    <div className="border-t border-white/[0.06] mt-1 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRelayAutoTriggered(false);
                          setUseRelay((v) => !v);
                          setQualityMenuOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 text-xs flex items-center justify-between text-neutral-200 hover:bg-white/[0.06]"
                      >
                        <span className="flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-neutral-400" />
                          CORS Relay
                        </span>
                        <span
                          className={`font-mono text-[10px] ${
                            useRelay ? 'text-[#E5A00D]' : 'text-neutral-500'
                          }`}
                        >
                          {useRelay ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* AirPlay */}
              <button
                type="button"
                onClick={handleAirPlayButton}
                className={`h-9 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  castStatus.airplayConnected
                    ? 'bg-[#E5A00D]/20 text-[#E5A00D]'
                    : 'text-neutral-200 hover:text-white hover:bg-white/10'
                }`}
                aria-label="Stream with Apple AirPlay"
                title="AirPlay"
              >
                <Airplay className="w-4 h-4" />
                <span className="hidden lg:inline">AirPlay</span>
              </button>

              {/* Chromecast */}
              <button
                type="button"
                onClick={handleChromecastButton}
                className={`h-9 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  castStatus.chromecastConnected
                    ? 'bg-[#E5A00D]/20 text-[#E5A00D]'
                    : 'text-neutral-200 hover:text-white hover:bg-white/10'
                }`}
                aria-label="Cast with Chromecast"
                title="Chromecast"
              >
                <Cast className="w-4 h-4" />
                <span className="hidden lg:inline">
                  {castStatus.chromecastConnected ? 'Casting' : 'Cast'}
                </span>
              </button>

              {/* Picture-in-Picture */}
              <button
                type="button"
                onClick={togglePiP}
                className="w-9 h-9 rounded-lg hidden sm:flex items-center justify-center text-neutral-200 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Picture in Picture"
                title="Picture-in-Picture"
              >
                <PictureInPicture2 className="w-4 h-4" />
              </button>

              {/* Theater Mode */}
              <button
                type="button"
                onClick={onToggleTheater}
                className="w-9 h-9 rounded-lg hidden xl:flex items-center justify-center text-neutral-200 hover:text-white hover:bg-white/10 transition-colors"
                aria-label={theaterMode ? 'Show channel guide sidebar' : 'Theater mode'}
                title={theaterMode ? 'Show Channel Rail' : 'Theater Mode'}
              >
                {theaterMode ? (
                  <PanelRightOpen className="w-4 h-4" />
                ) : (
                  <PanelRightClose className="w-4 h-4" />
                )}
              </button>

              {/* Fullscreen */}
              <button
                type="button"
                onClick={toggleFullscreen}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-200 hover:text-white hover:bg-white/10 transition-colors"
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              >
                {isFullscreen ? (
                  <Minimize className="w-4 h-4" />
                ) : (
                  <Maximize className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
