import { useState } from 'react';
import {
  Airplay,
  Cast,
  Check,
  Copy,
  Download,
  MonitorSpeaker,
  X,
} from 'lucide-react';
import type { CastDeviceStatus, Channel } from '../types/iptv.ts';
import { serializeM3U } from '../utils/m3u.ts';

interface CastSheetProps {
  open: boolean;
  onClose: () => void;
  channel: Channel | null;
  status: CastDeviceStatus;
  onStartChromecast: () => Promise<boolean>;
  onStopChromecast: () => void;
  onTriggerAirPlay: () => boolean;
  onTriggerRemotePlayback: () => Promise<boolean>;
}

export function CastSheet({
  open,
  onClose,
  channel,
  status,
  onStartChromecast,
  onStopChromecast,
  onTriggerAirPlay,
  onTriggerRemotePlayback,
}: CastSheetProps) {
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!open) return null;

  const handleCopyUrl = async () => {
    if (!channel) return;
    try {
      await navigator.clipboard.writeText(channel.url);
      setCopied(true);
      setFeedback('Stream URL copied. Paste into VLC, Apple TV, or Infuse.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setFeedback('Clipboard access unavailable in this browser context.');
    }
  };

  const handleDownloadSingleM3U = () => {
    if (!channel) return;
    const content = serializeM3U([channel], channel.name);
    const blob = new Blob([content], { type: 'audio/x-mpegurl' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${channel.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.m3u`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback('Downloaded single-channel .m3u file.');
  };

  const handleChromecastClick = async () => {
    if (status.chromecastConnected) {
      onStopChromecast();
      setFeedback('Chromecast session ended.');
      return;
    }
    const ok = await onStartChromecast();
    if (!ok) {
      setFeedback(
        'No Chromecast receiver responded in this browser window. Use Chrome on the same Wi-Fi network as your TV, or hand off via the stream URL below.'
      );
    }
  };

  const handleAirPlayClick = () => {
    const ok = onTriggerAirPlay();
    if (!ok) {
      setFeedback(
        'Native AirPlay picker requires Safari on macOS, iPhone, or iPad. On other browsers, download the .m3u or copy the stream URL below.'
      );
    }
  };

  const handleRemotePlaybackClick = async () => {
    const ok = await onTriggerRemotePlayback();
    if (!ok) {
      setFeedback('No wireless remote displays were discovered by the browser.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cast-sheet-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-[#111318] border border-white/[0.1] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div>
            <h2 id="cast-sheet-title" className="text-base font-semibold text-neutral-100">
              Cast &amp; Wireless Playback
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              {channel
                ? `${channel.name} · ${channel.countryName}`
                : 'Select a live channel to cast'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-neutral-100 hover:bg-white/[0.06] transition-colors"
            aria-label="Close cast dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Chromecast row */}
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-[#1A1E28] border border-white/[0.08] flex items-center justify-center text-[#E5A00D] shrink-0">
                <Cast className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-neutral-100">
                  Google Cast (Chromecast)
                </div>
                <p className="text-xs text-neutral-400 mt-0.5">
                  {status.chromecastConnected
                    ? `Connected to ${status.chromecastDeviceName || 'Chromecast'}`
                    : status.chromecastAvailable
                      ? 'Receiver detected on your local network'
                      : 'Requires Chrome or Edge with Cast receivers on local Wi-Fi'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleChromecastClick}
              disabled={!channel}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 ${
                status.chromecastConnected
                  ? 'bg-red-500/15 text-red-300 border border-red-500/30 hover:bg-red-500/25'
                  : 'bg-[#E5A00D] text-[#090A0D] hover:bg-[#F5B21F]'
              }`}
            >
              {status.chromecastConnected ? 'Disconnect' : 'Cast Now'}
            </button>
          </div>

          {/* AirPlay row */}
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-[#1A1E28] border border-white/[0.08] flex items-center justify-center text-neutral-200 shrink-0">
                <Airplay className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-neutral-100">Apple AirPlay</div>
                <p className="text-xs text-neutral-400 mt-0.5">
                  {status.airplayConnected
                    ? 'Streaming wirelessly via AirPlay'
                    : status.airplayAvailable
                      ? 'AirPlay picker ready for Apple TV and AirPlay 2 displays'
                      : 'Available natively in Safari on macOS, iOS, and iPadOS'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleAirPlayClick}
              disabled={!channel}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#1C202B] text-neutral-100 border border-white/[0.1] hover:bg-[#252A38] whitespace-nowrap shrink-0 transition-colors disabled:opacity-40"
            >
              Open Picker
            </button>
          </div>

          {/* Remote Playback row */}
          {status.remotePlaybackAvailable && (
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-[#1A1E28] border border-white/[0.08] flex items-center justify-center text-neutral-200 shrink-0">
                  <MonitorSpeaker className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-neutral-100">
                    Browser Remote Display
                  </div>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Native W3C Remote Playback bridge for compatible smart TVs
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRemotePlaybackClick}
                disabled={!channel}
                className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#1C202B] text-neutral-100 border border-white/[0.1] hover:bg-[#252A38] whitespace-nowrap shrink-0 transition-colors disabled:opacity-40"
              >
                Select TV
              </button>
            </div>
          )}

          {/* Direct stream handoff */}
          {channel && (
            <div className="space-y-2.5 pt-1">
              <div className="text-xs font-medium text-neutral-300">
                External Player Handoff (Apple TV · VLC · Infuse · Kodi)
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={channel.url}
                  aria-label="Direct HLS stream URL"
                  className="flex-1 min-w-0 bg-[#090A0D] border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-neutral-300 focus:outline-none focus:border-[#E5A00D]/60"
                />
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="px-3 py-2 rounded-lg text-xs font-medium bg-[#1C202B] text-neutral-100 border border-white/[0.1] hover:bg-[#252A38] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy URL
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSingleM3U}
                  className="px-3 py-2 rounded-lg text-xs font-medium bg-[#1C202B] text-neutral-100 border border-white/[0.1] hover:bg-[#252A38] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  title="Download single-channel .m3u file"
                >
                  <Download className="w-3.5 h-3.5" />
                  M3U
                </button>
              </div>
            </div>
          )}

          {feedback && (
            <p className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3.5 py-2.5">
              {feedback}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
