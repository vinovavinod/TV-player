import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Airplay,
  Cast,
  Check,
  Clock,
  Copy,
  Download,
  Heart,
  ListPlus,
  Loader2,
  Play,
  Search,
  Tv,
  X,
} from 'lucide-react';
import type {
  CatalogMeta,
  Channel,
  ChannelPageResponse,
  CustomPlaylist,
  NavSection,
} from './types/iptv.ts';
import { useCast, type WebKitVideoElement } from './hooks/useCast.ts';
import { VideoPlayer } from './components/VideoPlayer.tsx';
import { ChannelLogo } from './components/ChannelLogo.tsx';
import { CastSheet } from './components/CastSheet.tsx';
import { ImportModal } from './components/ImportModal.tsx';
import { ChannelGuide } from './components/ChannelGuide.tsx';
import { PlaylistManager } from './components/PlaylistManager.tsx';
import { serializeM3U } from './utils/m3u.ts';

const STORAGE_KEYS = {
  favorites: 'meridian_tv_favorites_v1',
  playlists: 'meridian_tv_playlists_v1',
  recent: 'meridian_tv_recent_v1',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const videoRef = useRef<WebKitVideoElement | null>(null);

  // Navigation & layout
  const [navSection, setNavSection] = useState<NavSection>('live');
  const [theaterMode, setTheaterMode] = useState(false);
  const [castSheetOpen, setCastSheetOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [playlistPickerChannel, setPlaylistPickerChannel] = useState<Channel | null>(null);
  const [copiedActiveUrl, setCopiedActiveUrl] = useState(false);

  // Catalog state
  const [meta, setMeta] = useState<CatalogMeta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [totalFiltered, setTotalFiltered] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [loadingChannels, setLoadingChannels] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedCountry, setSelectedCountry] = useState('ALL');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedQuality, setSelectedQuality] = useState('ALL');
  const [httpsOnly, setHttpsOnly] = useState(true);

  // Active playback queue & channel
  const [activeChannel, setActiveChannel] = useState<Channel | null>(null);
  const [activePlaylistQueue, setActivePlaylistQueue] = useState<{
    name: string;
    channels: Channel[];
  } | null>(null);

  // Persisted user collections
  const [favorites, setFavorites] = useState<Channel[]>(() =>
    readStorage<Channel[]>(STORAGE_KEYS.favorites, [])
  );
  const [recentChannels, setRecentChannels] = useState<Channel[]>(() =>
    readStorage<Channel[]>(STORAGE_KEYS.recent, [])
  );
  const [playlists, setPlaylists] = useState<CustomPlaylist[]>(() =>
    readStorage<CustomPlaylist[]>(STORAGE_KEYS.playlists, [])
  );

  // Casting hook
  const {
    status: castStatus,
    castNotice,
    startChromecast,
    stopChromecast,
    triggerAirPlay,
    triggerRemotePlayback,
  } = useCast(videoRef, activeChannel);

  // Persist user data
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
    } catch {
      // Ignore quota errors
    }
  }, [favorites]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.recent, JSON.stringify(recentChannels));
    } catch {
      // Ignore quota errors
    }
  }, [recentChannels]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.playlists, JSON.stringify(playlists));
    } catch {
      // Ignore quota errors
    }
  }, [playlists]);

  // Debounce search query
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Fetch catalog metadata on mount
  useEffect(() => {
    let cancelled = false;
    async function fetchMeta() {
      try {
        const res = await fetch('/api/catalog/meta');
        if (!res.ok) throw new Error('Unable to load iptv-org channel index.');
        const data: CatalogMeta = await res.json();
        if (cancelled) return;
        setMeta(data);
        setMetaError(null);

        // Seed initial featured channel and starter playlist if user has none yet
        if (data.featured.length > 0) {
          setActiveChannel((prev) => prev || data.featured[0]);
          setPlaylists((prev) => {
            if (prev.length > 0) return prev;
            return [
              {
                id: 'starter-global-featured',
                name: 'World Broadcast Essentials',
                description: 'Curated live international news and general feeds from iptv-org',
                createdAt: new Date().toISOString(),
                channels: data.featured,
              },
            ];
          });
        }
      } catch (err) {
        if (!cancelled) {
          setMetaError(
            err instanceof Error ? err.message : 'Unable to reach iptv-org catalog.'
          );
        }
      }
    }
    fetchMeta();
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch filtered channels whenever filters or page change
  const fetchChannels = useCallback(
    async (targetPage: number, append: boolean) => {
      setLoadingChannels(true);
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          limit: '48',
          country: selectedCountry,
          category: selectedCategory,
          quality: selectedQuality,
          httpsOnly: String(httpsOnly),
        });
        if (debouncedQuery.trim()) {
          params.set('q', debouncedQuery.trim());
        }
        const res = await fetch(`/api/catalog/channels?${params.toString()}`);
        if (!res.ok) throw new Error('Failed to load channels.');
        const data: ChannelPageResponse = await res.json();
        setChannels((prev) => (append ? [...prev, ...data.channels] : data.channels));
        setTotalFiltered(data.total);
        setHasMore(data.hasMore);
        setPage(targetPage);
      } catch {
        // Handled cleanly by empty state if needed
      } finally {
        setLoadingChannels(false);
      }
    },
    [debouncedQuery, selectedCountry, selectedCategory, selectedQuality, httpsOnly]
  );

  useEffect(() => {
    fetchChannels(1, false);
  }, [fetchChannels]);

  const favoriteIds = useMemo(
    () => new Set(favorites.map((f) => f.id)),
    [favorites]
  );

  const selectChannel = useCallback(
    (channel: Channel, switchToTheater = false) => {
      setActiveChannel(channel);
      setRecentChannels((prev) => {
        const filtered = prev.filter((c) => c.id !== channel.id);
        return [channel, ...filtered].slice(0, 24);
      });
      if (switchToTheater) {
        setNavSection('live');
      }
    },
    []
  );

  // Current channel navigation queue (either active custom playlist or current filtered rail)
  const navQueue = useMemo(() => {
    if (activePlaylistQueue && activePlaylistQueue.channels.length > 0) {
      return activePlaylistQueue.channels;
    }
    if (channels.length > 0) return channels;
    return meta?.featured || [];
  }, [activePlaylistQueue, channels, meta]);

  const handleStepChannel = useCallback(
    (delta: -1 | 1) => {
      if (!navQueue.length) return;
      const idx = activeChannel
        ? navQueue.findIndex((c) => c.id === activeChannel.id)
        : -1;
      const nextIdx =
        idx === -1
          ? 0
          : (idx + delta + navQueue.length) % navQueue.length;
      selectChannel(navQueue[nextIdx]);
    },
    [navQueue, activeChannel, selectChannel]
  );

  const toggleFavorite = useCallback((channel: Channel) => {
    setFavorites((prev) => {
      const exists = prev.some((c) => c.id === channel.id);
      if (exists) {
        return prev.filter((c) => c.id !== channel.id);
      }
      return [channel, ...prev];
    });
  }, []);

  // Playlist operations
  const handleCreatePlaylist = useCallback((name: string, description: string) => {
    const created: CustomPlaylist = {
      id: `pl-${Date.now().toString(36)}`,
      name,
      description,
      createdAt: new Date().toISOString(),
      channels: [],
    };
    setPlaylists((prev) => [created, ...prev]);
  }, []);

  const handleImportPlaylist = useCallback(
    (name: string, description: string, importedChannels: Channel[], sourceUrl?: string) => {
      const created: CustomPlaylist = {
        id: `pl-${Date.now().toString(36)}`,
        name,
        description,
        createdAt: new Date().toISOString(),
        sourceUrl,
        channels: importedChannels,
      };
      setPlaylists((prev) => [created, ...prev]);
      setActivePlaylistQueue({ name: created.name, channels: created.channels });
      if (importedChannels.length > 0) {
        selectChannel(importedChannels[0], true);
      }
    },
    [selectChannel]
  );

  const handleRenamePlaylist = useCallback(
    (id: string, name: string, description: string) => {
      setPlaylists((prev) =>
        prev.map((p) => (p.id === id ? { ...p, name, description } : p))
      );
    },
    []
  );

  const handleDeletePlaylist = useCallback((id: string) => {
    setPlaylists((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleAddChannelToSpecificPlaylist = useCallback(
    (playlistId: string, channel: Channel) => {
      setPlaylists((prev) =>
        prev.map((p) => {
          if (p.id !== playlistId) return p;
          if (p.channels.some((c) => c.id === channel.id)) return p;
          return { ...p, channels: [...p.channels, channel] };
        })
      );
      setPlaylistPickerChannel(null);
    },
    []
  );

  const handleRemoveChannelFromPlaylist = useCallback(
    (playlistId: string, channelId: string) => {
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId
            ? { ...p, channels: p.channels.filter((c) => c.id !== channelId) }
            : p
        )
      );
    },
    []
  );

  const handleMoveChannelInPlaylist = useCallback(
    (playlistId: string, index: number, direction: -1 | 1) => {
      setPlaylists((prev) =>
        prev.map((p) => {
          if (p.id !== playlistId) return p;
          const next = [...p.channels];
          const target = index + direction;
          if (target < 0 || target >= next.length) return p;
          const [moved] = next.splice(index, 1);
          next.splice(target, 0, moved);
          return { ...p, channels: next };
        })
      );
    },
    []
  );

  const handlePlayPlaylistChannel = useCallback(
    (playlist: CustomPlaylist, channel: Channel) => {
      setActivePlaylistQueue({ name: playlist.name, channels: playlist.channels });
      selectChannel(channel, true);
    },
    [selectChannel]
  );

  const handleCopyActiveStreamUrl = async () => {
    if (!activeChannel) return;
    try {
      await navigator.clipboard.writeText(activeChannel.url);
      setCopiedActiveUrl(true);
      window.setTimeout(() => setCopiedActiveUrl(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleExportFavoritesM3U = () => {
    if (!favorites.length) return;
    const content = serializeM3U(favorites, 'Meridian TV Favorites');
    const blob = new Blob([content], { type: 'audio/x-mpegurl' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'meridian-tv-favorites.m3u';
    a.click();
    URL.revokeObjectURL(url);
  };

  const quickCategories = useMemo(() => {
    const preferred = ['News', 'Sports', 'Movies', 'Music', 'Entertainment', 'Business', 'Documentary'];
    const available = new Set((meta?.categories || []).map((c) => c.name));
    return preferred.filter((name) => available.has(name));
  }, [meta]);

  const railChannels = activePlaylistQueue ? activePlaylistQueue.channels : channels;

  return (
    <div className="min-h-screen bg-[#090A0D] text-[#F3F4F6] flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-16 bg-[#090A0D]/92 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-[1440px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setNavSection('live')}
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-[family-name:var(--font-display)]"
          >
            Meridian TV
          </button>

          {/* Zone 2: 4 single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-5 sm:gap-7 text-sm font-medium overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: 'live', label: 'Live TV' },
                { id: 'guide', label: 'Channel Guide' },
                { id: 'playlists', label: 'Playlists' },
                { id: 'favorites', label: 'Favorites' },
              ] as const
            ).map((item) => {
              const active = navSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setNavSection(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? 'text-white border-[#E5A00D]'
                      : 'text-neutral-400 border-transparent hover:text-neutral-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#E5A00D] text-[#090A0D] hover:bg-[#F5B21F] transition-colors whitespace-nowrap shrink-0"
            >
              Import Playlist
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {metaError && (
          <div className="mb-5 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 flex items-center justify-between gap-4">
            <span>{metaError} You can still import any local or remote M3U playlist.</span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="underline font-medium shrink-0"
            >
              Reload
            </button>
          </div>
        )}

        {/* Persistent Video Player Mount (full theater in Live TV, hidden cleanly only visually when away while keeping audio/cast alive in mini bar) */}
        <div className={navSection === 'live' ? 'block' : 'hidden'}>
          <div
            className={`grid grid-cols-1 gap-6 items-start ${
              theaterMode ? '' : 'xl:grid-cols-12'
            }`}
          >
            {/* Primary Stage Column */}
            <div className={theaterMode ? 'w-full space-y-5' : 'xl:col-span-8 space-y-5'}>
              <VideoPlayer
                channel={activeChannel}
                videoRef={videoRef}
                castStatus={castStatus}
                castNotice={castNotice}
                theaterMode={theaterMode}
                onToggleTheater={() => setTheaterMode((v) => !v)}
                onPrevChannel={() => handleStepChannel(-1)}
                onNextChannel={() => handleStepChannel(1)}
                onOpenCastSheet={() => setCastSheetOpen(true)}
                onTriggerAirPlay={triggerAirPlay}
                onStartChromecast={startChromecast}
                onStopChromecast={stopChromecast}
              />

              {/* Active Channel Details & Actions Bar */}
              {activeChannel && (
                <div className="p-5 rounded-xl bg-[#111318] border border-white/[0.08] flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <ChannelLogo
                      name={activeChannel.name}
                      logo={activeChannel.logo}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <h1 className="text-lg font-bold text-white truncate">
                        {activeChannel.name}
                      </h1>
                      <div className="text-xs text-neutral-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{activeChannel.countryName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{activeChannel.group}</span>
                        {activeChannel.resolution && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-neutral-300">
                              {activeChannel.resolution}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>Source: {activeChannel.source || 'iptv-org'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleFavorite(activeChannel)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        favoriteIds.has(activeChannel.id)
                          ? 'bg-[#E5A00D]/15 text-[#FCD34D] border-[#E5A00D]/40'
                          : 'bg-[#171A22] text-neutral-200 border-white/[0.1] hover:bg-[#1F2430]'
                      }`}
                    >
                      <Heart
                        className="w-3.5 h-3.5"
                        fill={favoriteIds.has(activeChannel.id) ? 'currentColor' : 'none'}
                      />
                      {favoriteIds.has(activeChannel.id) ? 'Favorited' : 'Favorite'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setPlaylistPickerChannel(activeChannel)}
                      className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#171A22] text-neutral-200 border border-white/[0.1] hover:bg-[#1F2430] flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                      Add to Playlist
                    </button>

                    <button
                      type="button"
                      onClick={() => setCastSheetOpen(true)}
                      className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#171A22] text-neutral-200 border border-white/[0.1] hover:bg-[#1F2430] flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Cast className="w-3.5 h-3.5 text-[#E5A00D]" />
                      AirPlay / Cast
                    </button>

                    <button
                      type="button"
                      onClick={handleCopyActiveStreamUrl}
                      className="px-3 py-2 rounded-lg text-xs font-medium bg-[#171A22] text-neutral-300 border border-white/[0.1] hover:bg-[#1F2430] flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      title="Copy direct HLS .m3u8 URL"
                    >
                      {copiedActiveUrl ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Stream URL
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Featured Global Broadcasts Strip */}
              {meta && meta.featured.length > 0 && (
                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-neutral-200">
                      Featured Global Broadcasts
                    </h2>
                    <button
                      type="button"
                      onClick={() => setNavSection('guide')}
                      className="text-xs text-neutral-400 hover:text-[#FCD34D] transition-colors"
                    >
                      Open full guide ({meta.totalChannels.toLocaleString()} channels)
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {meta.featured.slice(0, 6).map((ch) => {
                      const isCurrent = activeChannel?.id === ch.id;
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                            setActivePlaylistQueue(null);
                            selectChannel(ch);
                          }}
                          className={`p-3.5 rounded-xl border text-left flex items-center gap-3 transition-colors min-w-0 ${
                            isCurrent
                              ? 'bg-[#191D28] border-[#E5A00D]/55'
                              : 'bg-[#111318] border-white/[0.08] hover:border-white/[0.18]'
                          }`}
                        >
                          <ChannelLogo name={ch.name} logo={ch.logo} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div
                              className={`text-sm font-medium truncate ${
                                isCurrent ? 'text-[#FCD34D]' : 'text-neutral-100'
                              }`}
                            >
                              {ch.name}
                            </div>
                            <div className="text-xs text-neutral-400 truncate mt-0.5">
                              {ch.countryName} · {ch.group}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Right Live Channel Browser Rail */}
            {!theaterMode && (
              <aside className="xl:col-span-4 rounded-xl bg-[#111318] border border-white/[0.08] flex flex-col xl:max-h-[calc(100vh-7.5rem)] overflow-hidden">
                <div className="p-4 border-b border-white/[0.08] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-neutral-100 truncate">
                        {activePlaylistQueue ? activePlaylistQueue.name : 'Global Channels'}
                      </h2>
                      <p className="text-xs text-neutral-500 font-mono tabular-nums mt-0.5">
                        {activePlaylistQueue
                          ? `${activePlaylistQueue.channels.length} in playlist`
                          : `${totalFiltered.toLocaleString()} live streams`}
                      </p>
                    </div>
                    {activePlaylistQueue && (
                      <button
                        type="button"
                        onClick={() => setActivePlaylistQueue(null)}
                        className="text-xs text-[#E5A00D] hover:underline whitespace-nowrap shrink-0"
                      >
                        All Global
                      </button>
                    )}
                  </div>

                  {!activePlaylistQueue && (
                    <>
                      <div className="relative">
                        <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search channels or countries..."
                          aria-label="Search live channels"
                          className="w-full bg-[#090A0D] border border-white/[0.09] rounded-lg pl-9 pr-3 py-2 text-xs text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-[#E5A00D]/70"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={selectedCountry}
                          onChange={(e) => setSelectedCountry(e.target.value)}
                          aria-label="Country filter"
                          className="bg-[#090A0D] border border-white/[0.09] rounded-lg px-2.5 py-1.5 text-xs text-neutral-200 focus:outline-none focus:border-[#E5A00D]/70"
                        >
                          <option value="ALL">All Countries</option>
                          {(meta?.countries || []).map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.flag ? `${c.flag} ` : ''}
                              {c.name} ({c.count})
                            </option>
                          ))}
                        </select>

                        <select
                          value={selectedCategory}
                          onChange={(e) => setSelectedCategory(e.target.value)}
                          aria-label="Category filter"
                          className="bg-[#090A0D] border border-white/[0.09] rounded-lg px-2.5 py-1.5 text-xs text-neutral-200 focus:outline-none focus:border-[#E5A00D]/70"
                        >
                          <option value="ALL">All Genres</option>
                          {(meta?.categories || []).map((cat) => (
                            <option key={cat.id} value={cat.name}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Quick category filter buttons */}
                      {quickCategories.length > 0 && (
                        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                          <button
                            type="button"
                            onClick={() => setSelectedCategory('ALL')}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                              selectedCategory === 'ALL'
                                ? 'bg-[#1F2430] text-white'
                                : 'text-neutral-400 hover:text-neutral-200'
                            }`}
                          >
                            All
                          </button>
                          {quickCategories.map((cat) => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setSelectedCategory(cat)}
                              className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                                selectedCategory === cat
                                  ? 'bg-[#1F2430] text-white'
                                  : 'text-neutral-400 hover:text-neutral-200'
                              }`}
                            >
                              {cat}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Scrollable Channel Rows */}
                <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
                  {loadingChannels && railChannels.length === 0 ? (
                    <div className="p-6 flex items-center justify-center gap-2 text-xs text-neutral-400">
                      <Loader2 className="w-4 h-4 animate-spin text-[#E5A00D]" />
                      Loading iptv-org streams...
                    </div>
                  ) : railChannels.length === 0 ? (
                    <div className="p-8 text-center">
                      <p className="text-sm text-neutral-300">No channels match your filter</p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedCountry('ALL');
                          setSelectedCategory('ALL');
                          setHttpsOnly(false);
                        }}
                        className="mt-3 text-xs text-[#E5A00D] hover:underline"
                      >
                        Reset filters
                      </button>
                    </div>
                  ) : (
                    railChannels.map((ch, idx) => {
                      const isActive = activeChannel?.id === ch.id;
                      const isFav = favoriteIds.has(ch.id);
                      return (
                        <div
                          key={`${ch.id}-${idx}`}
                          className={`px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors ${
                            isActive ? 'bg-[#E5A00D]/[0.09]' : 'hover:bg-white/[0.03]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => selectChannel(ch)}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left"
                          >
                            <span className="w-6 text-right text-[11px] font-mono tabular-nums text-neutral-500 shrink-0">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <ChannelLogo name={ch.name} logo={ch.logo} size="sm" />
                            <div className="min-w-0">
                              <div
                                className={`text-sm font-medium truncate ${
                                  isActive ? 'text-[#FCD34D]' : 'text-neutral-100'
                                }`}
                              >
                                {ch.name}
                              </div>
                              <div className="text-xs text-neutral-500 truncate">
                                {ch.countryName} · {ch.group}
                                {ch.resolution ? ` · ${ch.resolution}` : ''}
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleFavorite(ch)}
                            className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                              isFav
                                ? 'text-[#E5A00D]'
                                : 'text-neutral-600 hover:text-neutral-300'
                            }`}
                            aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
                          >
                            <Heart className="w-3.5 h-3.5" fill={isFav ? 'currentColor' : 'none'} />
                          </button>
                        </div>
                      );
                    })
                  )}

                  {!activePlaylistQueue && hasMore && (
                    <div className="p-3 text-center">
                      <button
                        type="button"
                        onClick={() => fetchChannels(page + 1, true)}
                        disabled={loadingChannels}
                        className="w-full py-2 rounded-lg text-xs font-medium bg-[#181B24] text-neutral-300 hover:text-white hover:bg-[#222735] transition-colors disabled:opacity-50"
                      >
                        {loadingChannels ? 'Loading...' : 'Load More Channels'}
                      </button>
                    </div>
                  )}
                </div>
              </aside>
            )}
          </div>
        </div>

        {/* Channel Guide View */}
        {navSection === 'guide' && (
          <ChannelGuide
            channels={channels}
            totalChannels={totalFiltered}
            hasMore={hasMore}
            loading={loadingChannels}
            countries={meta?.countries || []}
            categories={meta?.categories || []}
            searchQuery={searchQuery}
            selectedCountry={selectedCountry}
            selectedCategory={selectedCategory}
            selectedQuality={selectedQuality}
            httpsOnly={httpsOnly}
            activeChannelId={activeChannel?.id ?? null}
            favoriteIds={favoriteIds}
            onSearchChange={setSearchQuery}
            onCountryChange={setSelectedCountry}
            onCategoryChange={setSelectedCategory}
            onQualityChange={setSelectedQuality}
            onHttpsOnlyChange={setHttpsOnly}
            onLoadMore={() => fetchChannels(page + 1, true)}
            onSelectChannel={(ch) => {
              setActivePlaylistQueue(null);
              selectChannel(ch, true);
            }}
            onToggleFavorite={toggleFavorite}
            onAddToPlaylist={setPlaylistPickerChannel}
          />
        )}

        {/* Playlist Manager View */}
        {navSection === 'playlists' && (
          <PlaylistManager
            playlists={playlists}
            activeChannelId={activeChannel?.id ?? null}
            onCreatePlaylist={handleCreatePlaylist}
            onRenamePlaylist={handleRenamePlaylist}
            onDeletePlaylist={handleDeletePlaylist}
            onRemoveChannelFromPlaylist={handleRemoveChannelFromPlaylist}
            onMoveChannelInPlaylist={handleMoveChannelInPlaylist}
            onPlayPlaylistChannel={handlePlayPlaylistChannel}
            onOpenImportModal={() => setImportModalOpen(true)}
          />
        )}

        {/* Favorites & Recently Watched View */}
        {navSection === 'favorites' && (
          <section className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-neutral-100 tracking-tight">
                  Favorites &amp; History
                </h1>
                <p className="text-sm text-neutral-400 mt-1">
                  Quick access to your pinned global broadcasts and recently watched channels.
                </p>
              </div>
              {favorites.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportFavoritesM3U}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#171A22] border border-white/[0.1] text-neutral-200 hover:bg-[#1F2430] flex items-center gap-1.5 transition-colors whitespace-nowrap self-start"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Favorites (.m3u)
                </button>
              )}
            </div>

            {/* Favorites Grid */}
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-neutral-200">
                Pinned Favorites ({favorites.length})
              </h2>
              {favorites.length === 0 ? (
                <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-10 text-center">
                  <Heart className="w-6 h-6 text-neutral-500 mx-auto mb-2" />
                  <p className="text-sm font-medium text-neutral-200">No favorite channels yet</p>
                  <p className="text-xs text-neutral-400 mt-1">
                    Click the heart icon on any station in Live TV or the Channel Guide to pin it here.
                  </p>
                  <button
                    type="button"
                    onClick={() => setNavSection('guide')}
                    className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold bg-[#E5A00D] text-[#090A0D] hover:bg-[#F5B21F] transition-colors"
                  >
                    Browse Channel Guide
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {favorites.map((ch) => (
                    <div
                      key={ch.id}
                      className="rounded-xl p-4 bg-[#111318] border border-white/[0.08] flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => selectChannel(ch, true)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        <ChannelLogo name={ch.name} logo={ch.logo} size="md" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-neutral-100 truncate">
                            {ch.name}
                          </div>
                          <div className="text-xs text-neutral-400 truncate mt-0.5">
                            {ch.countryName} · {ch.group}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => selectChannel(ch, true)}
                          className="w-8 h-8 rounded-lg flex items-center justify-center bg-[#1C202B] text-neutral-100 hover:bg-[#E5A00D] hover:text-[#090A0D] transition-colors"
                          aria-label={`Watch ${ch.name}`}
                        >
                          <Play className="w-3.5 h-3.5" fill="currentColor" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleFavorite(ch)}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#E5A00D] hover:bg-white/[0.06]"
                          aria-label={`Unfavorite ${ch.name}`}
                        >
                          <Heart className="w-4 h-4" fill="currentColor" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recently Watched */}
            {recentChannels.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-neutral-200 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-neutral-400" />
                    Recently Watched
                  </h2>
                  <button
                    type="button"
                    onClick={() => setRecentChannels([])}
                    className="text-xs text-neutral-500 hover:text-neutral-300"
                  >
                    Clear History
                  </button>
                </div>

                <div className="rounded-xl bg-[#111318] border border-white/[0.08] divide-y divide-white/[0.06]">
                  {recentChannels.map((ch) => (
                    <div
                      key={ch.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.025]"
                    >
                      <button
                        type="button"
                        onClick={() => selectChannel(ch, true)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        <ChannelLogo name={ch.name} logo={ch.logo} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-neutral-100 truncate">
                            {ch.name}
                          </div>
                          <div className="text-xs text-neutral-400 truncate">
                            {ch.countryName} · {ch.group}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => selectChannel(ch, true)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1C202B] text-neutral-200 hover:bg-[#262C3B] whitespace-nowrap"
                      >
                        Tune In
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Docked Now-Playing Continuity Bar when browsing Guide / Playlists / Favorites */}
      {navSection !== 'live' && activeChannel && (
        <div className="sticky bottom-0 z-30 bg-[#111318]/95 backdrop-blur-md border-t border-white/[0.1]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setNavSection('live')}
              className="flex items-center gap-3 min-w-0 text-left group"
            >
              <ChannelLogo name={activeChannel.name} logo={activeChannel.logo} size="sm" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate group-hover:text-[#FCD34D] transition-colors">
                  {activeChannel.name}
                </div>
                <div className="text-xs text-neutral-400 truncate">
                  {castStatus.chromecastConnected
                    ? `Casting to ${castStatus.chromecastDeviceName}`
                    : `${activeChannel.countryName} · ${activeChannel.group}`}
                </div>
              </div>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const ok = triggerAirPlay();
                  if (!ok) setCastSheetOpen(true);
                }}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-300 hover:text-white hover:bg-white/[0.08]"
                aria-label="AirPlay"
                title="AirPlay"
              >
                <Airplay className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCastSheetOpen(true)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-300 hover:text-white hover:bg-white/[0.08]"
                aria-label="Chromecast"
                title="Cast"
              >
                <Cast className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setNavSection('live')}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E5A00D] text-[#090A0D] hover:bg-[#F5B21F] flex items-center gap-1.5 whitespace-nowrap"
              >
                <Tv className="w-3.5 h-3.5" />
                Return to Player
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-white/[0.06] py-5 mt-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-neutral-500">
          <span>Meridian TV · Open Global Broadcast Directory</span>
          <a
            href="https://github.com/iptv-org/iptv"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-neutral-300 transition-colors"
          >
            Powered by iptv-org/iptv community playlists
          </a>
        </div>
      </footer>

      {/* Add-to-Playlist Picker Modal */}
      {playlistPickerChannel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-to-playlist-title"
          onClick={() => setPlaylistPickerChannel(null)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-[#111318] border border-white/[0.1] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
              <div className="min-w-0">
                <h2 id="add-to-playlist-title" className="text-sm font-semibold text-white">
                  Add to Playlist
                </h2>
                <p className="text-xs text-neutral-400 truncate mt-0.5">
                  {playlistPickerChannel.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPlaylistPickerChannel(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-white/[0.06]"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-2 max-h-80 overflow-y-auto">
              {playlists.length === 0 ? (
                <p className="text-xs text-neutral-400 text-center py-6">
                  Create a playlist first from the Playlists tab.
                </p>
              ) : (
                playlists.map((pl) => {
                  const alreadyIn = pl.channels.some(
                    (c) => c.id === playlistPickerChannel.id
                  );
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() =>
                        handleAddChannelToSpecificPlaylist(pl.id, playlistPickerChannel)
                      }
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#171A22] border border-white/[0.08] hover:border-white/[0.2] flex items-center justify-between gap-3 text-left transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-neutral-100 truncate">
                          {pl.name}
                        </div>
                        <div className="text-xs text-neutral-500 font-mono tabular-nums">
                          {pl.channels.length} channels
                        </div>
                      </div>
                      {alreadyIn ? (
                        <span className="text-xs text-emerald-400 flex items-center gap-1 shrink-0">
                          <Check className="w-3.5 h-3.5" />
                          Added
                        </span>
                      ) : (
                        <span className="text-xs text-[#E5A00D] shrink-0">Add</span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Cast & AirPlay Sheet */}
      <CastSheet
        open={castSheetOpen}
        onClose={() => setCastSheetOpen(false)}
        channel={activeChannel}
        status={castStatus}
        onStartChromecast={startChromecast}
        onStopChromecast={stopChromecast}
        onTriggerAirPlay={triggerAirPlay}
        onTriggerRemotePlayback={triggerRemotePlayback}
      />

      {/* Import M3U Modal */}
      <ImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImportPlaylist={handleImportPlaylist}
      />
    </div>
  );
}
