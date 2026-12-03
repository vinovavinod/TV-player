import { useCallback, useEffect, useRef, useState } from 'react';
import type { CastDeviceStatus, Channel } from '../types/iptv.ts';

interface CastFrameworkContext {
  setOptions: (options: Record<string, unknown>) => void;
  getCastState: () => string;
  getCurrentSession: () => CastSession | null;
  requestSession: () => Promise<void>;
  endCurrentSession: (stopCasting: boolean) => void;
  addEventListener: (type: string, handler: () => void) => void;
  removeEventListener: (type: string, handler: () => void) => void;
}

interface CastSession {
  getCastDevice: () => { friendlyName?: string };
  loadMedia: (request: unknown) => Promise<void>;
}

interface CastGlobal {
  framework: {
    CastContext: { getInstance: () => CastFrameworkContext };
    CastContextEventType: {
      CAST_STATE_CHANGED: string;
      SESSION_STATE_CHANGED: string;
    };
    CastState: {
      NO_DEVICES_AVAILABLE: string;
      NOT_CONNECTED: string;
      CONNECTING: string;
      CONNECTED: string;
    };
  };
}

interface ChromeCastGlobal {
  cast: {
    AutoJoinPolicy: { ORIGIN_SCOPED: string };
    media: {
      DEFAULT_MEDIA_RECEIVER_APP_ID: string;
      StreamType: { LIVE: string };
      MediaInfo: new (contentId: string, contentType: string) => {
        streamType: string;
        metadata: unknown;
      };
      GenericMediaMetadata: new () => {
        title: string;
        subtitle: string;
        images: Array<{ url: string }>;
      };
      LoadRequest: new (mediaInfo: unknown) => unknown;
    };
    Image: new (url: string) => { url: string };
  };
}

export interface WebKitVideoElement extends HTMLVideoElement {
  webkitShowPlaybackTargetPicker?: () => void;
  webkitCurrentPlaybackTargetIsWireless?: boolean;
}

declare global {
  interface Window {
    __onGCastApiAvailable?: (isAvailable: boolean) => void;
    cast?: CastGlobal;
    chrome?: ChromeCastGlobal;
    WebKitPlaybackTargetAvailabilityEvent?: unknown;
  }
}

export function useCast(
  videoRef: React.RefObject<WebKitVideoElement | null>,
  activeChannel: Channel | null
) {
  const [status, setStatus] = useState<CastDeviceStatus>({
    chromecastAvailable: false,
    chromecastConnected: false,
    chromecastDeviceName: null,
    airplayAvailable: false,
    airplayConnected: false,
    remotePlaybackAvailable: false,
  });
  const [castNotice, setCastNotice] = useState<string | null>(null);
  const castInitRef = useRef(false);

  const clearNoticeSoon = useCallback((msg: string) => {
    setCastNotice(msg);
    window.setTimeout(() => {
      setCastNotice((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const loadChannelOnSession = useCallback(
    async (session: CastSession, channel: Channel) => {
      const chromeCast = window.chrome?.cast;
      if (!chromeCast) return;
      const mediaInfo = new chromeCast.media.MediaInfo(
        channel.url,
        'application/x-mpegURL'
      );
      mediaInfo.streamType = chromeCast.media.StreamType.LIVE;
      const metadata = new chromeCast.media.GenericMediaMetadata();
      metadata.title = channel.name;
      metadata.subtitle = `${channel.countryName} · ${channel.group}`;
      if (channel.logo) {
        metadata.images = [new chromeCast.Image(channel.logo)];
      }
      mediaInfo.metadata = metadata;
      const request = new chromeCast.media.LoadRequest(mediaInfo);
      await session.loadMedia(request);
      const deviceName = session.getCastDevice()?.friendlyName || 'Chromecast';
      clearNoticeSoon(`Streaming ${channel.name} to ${deviceName}`);
    },
    [clearNoticeSoon]
  );

  // Initialize Google Cast Web Sender SDK
  useEffect(() => {
    const syncCastState = () => {
      const castGlobal = window.cast;
      if (!castGlobal?.framework) return;
      try {
        const ctx = castGlobal.framework.CastContext.getInstance();
        const castState = ctx.getCastState();
        const session = ctx.getCurrentSession();
        const connected = castState === castGlobal.framework.CastState.CONNECTED;
        const available = castState !== castGlobal.framework.CastState.NO_DEVICES_AVAILABLE;
        const deviceName = session?.getCastDevice()?.friendlyName || null;

        setStatus((prev) => ({
          ...prev,
          chromecastAvailable: available,
          chromecastConnected: connected,
          chromecastDeviceName: connected ? deviceName : null,
        }));
      } catch {
        // Ignore in browsers where CastContext isn't supported
      }
    };

    const initCast = () => {
      if (castInitRef.current) return;
      const castGlobal = window.cast;
      const chromeCast = window.chrome?.cast;
      if (!castGlobal?.framework || !chromeCast) return;

      try {
        castInitRef.current = true;
        const ctx = castGlobal.framework.CastContext.getInstance();
        ctx.setOptions({
          receiverApplicationId: chromeCast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
          autoJoinPolicy: chromeCast.AutoJoinPolicy.ORIGIN_SCOPED,
        });
        ctx.addEventListener(
          castGlobal.framework.CastContextEventType.CAST_STATE_CHANGED,
          syncCastState
        );
        ctx.addEventListener(
          castGlobal.framework.CastContextEventType.SESSION_STATE_CHANGED,
          syncCastState
        );
        syncCastState();
      } catch {
        castInitRef.current = false;
      }
    };

    window.__onGCastApiAvailable = (isAvailable: boolean) => {
      if (isAvailable) {
        initCast();
      }
    };

    if (window.cast?.framework && window.chrome?.cast) {
      initCast();
    }
  }, []);

  // Automatically push channel changes to active Chromecast session
  useEffect(() => {
    if (!status.chromecastConnected || !activeChannel) return;
    const session = window.cast?.framework?.CastContext.getInstance().getCurrentSession();
    if (session) {
      loadChannelOnSession(session, activeChannel).catch(() => {
        clearNoticeSoon('Could not load this stream on the Cast receiver.');
      });
    }
  }, [activeChannel, status.chromecastConnected, loadChannelOnSession, clearNoticeSoon]);

  // Monitor Apple AirPlay & W3C Remote Playback API on <video>
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let remoteWatchId: number | undefined;
    const hasWebKitAirPlay =
      typeof window.WebKitPlaybackTargetAvailabilityEvent !== 'undefined' ||
      typeof video.webkitShowPlaybackTargetPicker === 'function';

    const onAirPlayAvailability = (event: Event) => {
      const availability = (event as Event & { availability?: string }).availability;
      setStatus((prev) => ({
        ...prev,
        airplayAvailable: availability === 'available',
      }));
    };

    const onWirelessChange = () => {
      setStatus((prev) => ({
        ...prev,
        airplayConnected: Boolean(video.webkitCurrentPlaybackTargetIsWireless),
      }));
    };

    if (hasWebKitAirPlay) {
      setStatus((prev) => ({ ...prev, airplayAvailable: true }));
      video.addEventListener('webkitplaybacktargetavailabilitychanged', onAirPlayAvailability);
      video.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', onWirelessChange);
    }

    if (video.remote && typeof video.remote.watchAvailability === 'function') {
      video.remote
        .watchAvailability((available) => {
          setStatus((prev) => ({ ...prev, remotePlaybackAvailable: available }));
        })
        .then((id) => {
          remoteWatchId = id;
        })
        .catch(() => {
          // Some browsers disable watchAvailability while still allowing prompt()
          if (typeof video.remote?.prompt === 'function') {
            setStatus((prev) => ({ ...prev, remotePlaybackAvailable: true }));
          }
        });
    }

    return () => {
      if (hasWebKitAirPlay) {
        video.removeEventListener('webkitplaybacktargetavailabilitychanged', onAirPlayAvailability);
        video.removeEventListener('webkitcurrentplaybacktargetiswirelesschanged', onWirelessChange);
      }
      if (remoteWatchId !== undefined && video.remote?.cancelWatchAvailability) {
        video.remote.cancelWatchAvailability(remoteWatchId).catch(() => {});
      }
    };
  }, [videoRef]);

  const startChromecast = useCallback(async (): Promise<boolean> => {
    const castGlobal = window.cast;
    if (!castGlobal?.framework) {
      return false;
    }
    try {
      const ctx = castGlobal.framework.CastContext.getInstance();
      await ctx.requestSession();
      const session = ctx.getCurrentSession();
      if (session && activeChannel) {
        await loadChannelOnSession(session, activeChannel);
      }
      return true;
    } catch {
      return false;
    }
  }, [activeChannel, loadChannelOnSession]);

  const stopChromecast = useCallback(() => {
    try {
      const ctx = window.cast?.framework?.CastContext.getInstance();
      ctx?.endCurrentSession(true);
      clearNoticeSoon('Disconnected from Chromecast');
    } catch {
      // Ignore
    }
  }, [clearNoticeSoon]);

  const triggerAirPlay = useCallback((): boolean => {
    const video = videoRef.current;
    if (video && typeof video.webkitShowPlaybackTargetPicker === 'function') {
      video.webkitShowPlaybackTargetPicker();
      return true;
    }
    return false;
  }, [videoRef]);

  const triggerRemotePlayback = useCallback(async (): Promise<boolean> => {
    const video = videoRef.current;
    if (video?.remote && typeof video.remote.prompt === 'function') {
      try {
        await video.remote.prompt();
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }, [videoRef]);

  return {
    status,
    castNotice,
    startChromecast,
    stopChromecast,
    triggerAirPlay,
    triggerRemotePlayback,
  };
}
