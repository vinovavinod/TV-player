import { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Heart,
  LayoutGrid,
  ListPlus,
  Loader2,
  Play,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  CategoryInfo,
  Channel,
  CountryInfo,
} from '../types/iptv.ts';
import { ChannelLogo } from './ChannelLogo.tsx';

interface ChannelGuideProps {
  channels: Channel[];
  totalChannels: number;
  hasMore: boolean;
  loading: boolean;
  countries: CountryInfo[];
  categories: CategoryInfo[];
  searchQuery: string;
  selectedCountry: string;
  selectedCategory: string;
  selectedQuality: string;
  httpsOnly: boolean;
  activeChannelId: string | null;
  favoriteIds: Set<string>;
  onSearchChange: (q: string) => void;
  onCountryChange: (code: string) => void;
  onCategoryChange: (cat: string) => void;
  onQualityChange: (q: string) => void;
  onHttpsOnlyChange: (val: boolean) => void;
  onLoadMore: () => void;
  onSelectChannel: (channel: Channel) => void;
  onToggleFavorite: (channel: Channel) => void;
  onAddToPlaylist: (channel: Channel) => void;
}

type GuideLayout = 'timeline' | 'directory';

function formatSlotTime(date: Date): string {
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function getProgramLabel(group: string, slotIndex: number): string {
  const g = group.toLowerCase();
  if (g.includes('news')) {
    const slots = ['Live World Desk', 'Global Headlines', 'Evening Analysis', 'International Briefing'];
    return slots[slotIndex % slots.length];
  }
  if (g.includes('sport')) {
    const slots = ['Live Match Coverage', 'Post-Game Studio', 'Highlights & Recap', 'Championship Replay'];
    return slots[slotIndex % slots.length];
  }
  if (g.includes('movie') || g.includes('cinema')) {
    const slots = ['Feature Presentation', 'Director Spotlight', 'Late Cinema Showcase', 'Classic Encore'];
    return slots[slotIndex % slots.length];
  }
  if (g.includes('music')) {
    const slots = ['Live Video Rotation', 'Chart Countdown', 'Studio Sessions', 'Late Night Mix'];
    return slots[slotIndex % slots.length];
  }
  if (g.includes('business')) {
    const slots = ['Markets Live', 'Closing Bell Report', 'Global Economy', 'Tech & Finance'];
    return slots[slotIndex % slots.length];
  }
  if (g.includes('documentary') || g.includes('science')) {
    const slots = ['Feature Documentary', 'World Expeditions', 'Science & Discovery', 'Archive Series'];
    return slots[slotIndex % slots.length];
  }
  const defaults = ['Live Broadcast', 'Continuous Stream', 'Regional Programming', 'Prime Schedule'];
  return defaults[slotIndex % defaults.length];
}

export function ChannelGuide({
  channels,
  totalChannels,
  hasMore,
  loading,
  countries,
  categories,
  searchQuery,
  selectedCountry,
  selectedCategory,
  selectedQuality,
  httpsOnly,
  activeChannelId,
  favoriteIds,
  onSearchChange,
  onCountryChange,
  onCategoryChange,
  onQualityChange,
  onHttpsOnlyChange,
  onLoadMore,
  onSelectChannel,
  onToggleFavorite,
  onAddToPlaylist,
}: ChannelGuideProps) {
  const [layout, setLayout] = useState<GuideLayout>('timeline');
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(interval);
  }, []);

  const timeSlots = useMemo(() => {
    const base = new Date(now);
    base.setSeconds(0, 0);
    const mins = base.getMinutes();
    base.setMinutes(mins < 30 ? 0 : 30);

    return [0, 30, 60, 90].map((offset) => {
      const slotDate = new Date(base.getTime() + offset * 60000);
      return {
        label: formatSlotTime(slotDate),
        offset,
      };
    });
  }, [now]);

  const minuteProgressPercent = useMemo(() => {
    const mins = now.getMinutes() % 30;
    return Math.min(96, Math.max(4, Math.round((mins / 30) * 100)));
  }, [now]);

  return (
    <section className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-100 tracking-tight">
            Global Channel Guide
          </h1>
          <p className="text-sm text-neutral-400 mt-1">
            Browse <span className="font-mono tabular-nums text-neutral-200">{totalChannels.toLocaleString()}</span> live channels indexed from iptv-org across{' '}
            <span className="font-mono tabular-nums text-neutral-200">{countries.length}</span> countries and territories.
          </p>
        </div>

        {/* Segmented view toggle */}
        <div className="flex items-center gap-1 p-1 bg-[#111318] border border-white/[0.08] rounded-lg self-start">
          <button
            type="button"
            onClick={() => setLayout('timeline')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              layout === 'timeline'
                ? 'bg-[#1F2430] text-white'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Schedule Grid
          </button>
          <button
            type="button"
            onClick={() => setLayout('directory')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              layout === 'directory'
                ? 'bg-[#1F2430] text-white'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Directory View
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 p-4 rounded-xl bg-[#111318] border border-white/[0.08]">
        <div className="lg:col-span-4 relative">
          <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search station, country, or genre..."
            aria-label="Search channels"
            className="w-full bg-[#090A0D] border border-white/[0.09] rounded-lg pl-9 pr-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-[#E5A00D]/70"
          />
        </div>

        <div className="lg:col-span-3">
          <select
            value={selectedCountry}
            onChange={(e) => onCountryChange(e.target.value)}
            aria-label="Filter by country"
            className="w-full bg-[#090A0D] border border-white/[0.09] rounded-lg px-3 py-2 text-sm text-neutral-200 focus:outline-none focus:border-[#E5A00D]/70"
          >
            <option value="ALL">All Countries ({countries.length})</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.flag ? `${c.flag} ` : ''}
                {c.name} ({c.count})
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <select
            value={selectedCategory}
            onChange={(e) => onCategoryChange(e.target.value)}
            aria-label="Filter by category"
            className="w-full bg-[#090A0D] border border-white/[0.09] rounded-lg px-3 py-2 text-sm text-neutral-200 focus:outline-none focus:border-[#E5A00D]/70"
          >
            <option value="ALL">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.name}>
                {cat.name} ({cat.count})
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <select
            value={selectedQuality}
            onChange={(e) => onQualityChange(e.target.value)}
            aria-label="Filter by video quality"
            className="w-full bg-[#090A0D] border border-white/[0.09] rounded-lg px-3 py-2 text-sm text-neutral-200 focus:outline-none focus:border-[#E5A00D]/70"
          >
            <option value="ALL">Any Quality</option>
            <option value="hd">HD (720p+)</option>
            <option value="1080p">Full HD (1080p+)</option>
          </select>
        </div>

        <div className="lg:col-span-1 flex items-center justify-end">
          <button
            type="button"
            onClick={() => onHttpsOnlyChange(!httpsOnly)}
            className={`w-full h-[38px] px-2.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 ${
              httpsOnly
                ? 'bg-[#E5A00D]/15 text-[#FCD34D] border-[#E5A00D]/40'
                : 'bg-[#090A0D] text-neutral-400 border-white/[0.09] hover:text-neutral-200'
            }`}
            title="Show only native HTTPS streams"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            HTTPS
          </button>
        </div>
      </div>

      {/* Loading skeleton */}
      {loading && channels.length === 0 ? (
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] divide-y divide-white/[0.06]">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="h-16 px-4 flex items-center gap-4 animate-pulse">
              <div className="w-8 h-4 bg-white/[0.06] rounded" />
              <div className="w-10 h-10 bg-white/[0.06] rounded-md" />
              <div className="flex-1 space-y-2">
                <div className="w-44 h-3.5 bg-white/[0.07] rounded" />
                <div className="w-28 h-2.5 bg-white/[0.04] rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : channels.length === 0 ? (
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-12 text-center">
          <p className="text-base font-medium text-neutral-200">
            No matching channels found
          </p>
          <p className="text-xs text-neutral-400 mt-1">
            Try clearing your search filter or switching to All Countries.
          </p>
          <button
            type="button"
            onClick={() => {
              onSearchChange('');
              onCountryChange('ALL');
              onCategoryChange('ALL');
              onQualityChange('ALL');
              onHttpsOnlyChange(false);
            }}
            className="mt-4 px-4 py-2 rounded-lg text-xs font-medium bg-[#E5A00D] text-[#090A0D] hover:bg-[#F5B21F] transition-colors"
          >
            Reset Filters
          </button>
        </div>
      ) : layout === 'timeline' ? (
        /* EPG Schedule Timeline View */
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              {/* Time Ruler Header */}
              <div className="grid grid-cols-12 border-b border-white/[0.08] bg-[#0D0F14] text-xs font-mono tabular-nums text-neutral-400">
                <div className="col-span-4 px-4 py-3 flex items-center justify-between border-r border-white/[0.06]">
                  <span className="font-sans font-medium text-neutral-300">Station</span>
                  <span className="text-[#E5A00D]">Local {formatSlotTime(now)}</span>
                </div>
                {timeSlots.map((slot, idx) => (
                  <div
                    key={slot.offset}
                    className={`col-span-2 px-3 py-3 border-r last:border-r-0 border-white/[0.06] flex items-center justify-between ${
                      idx === 0 ? 'text-neutral-100' : ''
                    }`}
                  >
                    <span>{slot.label}</span>
                    {idx === 0 && (
                      <span className="text-[10px] font-sans text-[#E5A00D]">On Air</span>
                    )}
                  </div>
                ))}
              </div>

              {/* Channel Rows */}
              <div className="divide-y divide-white/[0.06]">
                {channels.map((ch, idx) => {
                  const isActive = ch.id === activeChannelId;
                  const isFav = favoriteIds.has(ch.id);

                  return (
                    <div
                      key={ch.id}
                      className={`grid grid-cols-12 items-stretch transition-colors ${
                        isActive ? 'bg-[#E5A00D]/[0.07]' : 'hover:bg-white/[0.025]'
                      }`}
                    >
                      {/* Station Identity Cell */}
                      <div className="col-span-4 px-4 py-3 border-r border-white/[0.06] flex items-center justify-between gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectChannel(ch)}
                          className="flex items-center gap-3 min-w-0 text-left flex-1 group"
                        >
                          <span className="w-7 text-right text-xs font-mono tabular-nums text-neutral-500 shrink-0">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <ChannelLogo name={ch.name} logo={ch.logo} size="sm" />
                          <div className="min-w-0">
                            <div
                              className={`text-sm font-medium truncate transition-colors ${
                                isActive
                                  ? 'text-[#FCD34D]'
                                  : 'text-neutral-100 group-hover:text-white'
                              }`}
                            >
                              {ch.name}
                            </div>
                            <div className="text-xs text-neutral-400 truncate flex items-center gap-1.5">
                              <span>{ch.countryName}</span>
                              <span aria-hidden="true">·</span>
                              <span>{ch.group}</span>
                              {ch.resolution && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">{ch.resolution}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(ch)}
                            className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors ${
                              isFav
                                ? 'text-[#E5A00D] bg-[#E5A00D]/10'
                                : 'text-neutral-500 hover:text-neutral-200 hover:bg-white/[0.06]'
                            }`}
                            aria-label={isFav ? `Remove ${ch.name} from favorites` : `Favorite ${ch.name}`}
                            title={isFav ? 'Remove Favorite' : 'Add to Favorites'}
                          >
                            <Heart className="w-3.5 h-3.5" fill={isFav ? 'currentColor' : 'none'} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onAddToPlaylist(ch)}
                            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:text-neutral-200 hover:bg-white/[0.06] transition-colors"
                            aria-label={`Add ${ch.name} to playlist`}
                            title="Add to Playlist"
                          >
                            <ListPlus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Broadcast Timeline Cells */}
                      {timeSlots.map((slot, sIdx) => (
                        <button
                          key={slot.offset}
                          type="button"
                          onClick={() => onSelectChannel(ch)}
                          className={`col-span-2 px-3 py-3 border-r last:border-r-0 border-white/[0.06] text-left relative flex flex-col justify-center transition-colors ${
                            sIdx === 0
                              ? 'bg-white/[0.02] hover:bg-white/[0.05]'
                              : 'hover:bg-white/[0.03]'
                          }`}
                        >
                          {sIdx === 0 && (
                            <span
                              className="absolute top-0 bottom-0 w-px bg-[#E5A00D]/70 pointer-events-none"
                              style={{ left: `${minuteProgressPercent}%` }}
                              aria-hidden="true"
                            />
                          )}
                          <span
                            className={`text-xs font-medium truncate ${
                              sIdx === 0 ? 'text-neutral-100' : 'text-neutral-400'
                            }`}
                          >
                            {getProgramLabel(ch.group, idx + sIdx)}
                          </span>
                          <span className="text-[11px] text-neutral-500 mt-0.5 truncate">
                            {sIdx === 0 ? 'Live Broadcast' : `${slot.label} · Scheduled`}
                          </span>
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Directory Grid View */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {channels.map((ch) => {
            const isActive = ch.id === activeChannelId;
            const isFav = favoriteIds.has(ch.id);

            return (
              <div
                key={ch.id}
                className={`rounded-xl p-4 border transition-colors flex flex-col justify-between gap-4 ${
                  isActive
                    ? 'bg-[#1A1D26] border-[#E5A00D]/50'
                    : 'bg-[#111318] border-white/[0.08] hover:border-white/[0.16]'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <ChannelLogo name={ch.name} logo={ch.logo} size="md" />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-neutral-100 truncate">
                      {ch.name}
                    </h3>
                    <div className="text-xs text-neutral-400 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span>{ch.countryName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ch.group}</span>
                      {ch.resolution && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-neutral-300">
                            {ch.resolution}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => onSelectChannel(ch)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#E5A00D] text-[#090A0D]'
                        : 'bg-[#1C202B] text-neutral-100 hover:bg-[#272D3C]'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5" fill="currentColor" />
                    {isActive ? 'Now Playing' : 'Watch Live'}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(ch)}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                        isFav
                          ? 'text-[#E5A00D] bg-[#E5A00D]/10'
                          : 'text-neutral-400 hover:text-neutral-100 hover:bg-white/[0.06]'
                      }`}
                      aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
                    >
                      <Heart className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddToPlaylist(ch)}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-400 hover:text-neutral-100 hover:bg-white/[0.06] transition-colors"
                      aria-label="Add to playlist"
                    >
                      <ListPlus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Load More Pagination */}
      {hasMore && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loading}
            className="px-5 py-2.5 rounded-lg text-xs font-medium bg-[#171A22] border border-white/[0.1] text-neutral-200 hover:bg-[#1F2430] hover:text-white flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Load More Channels ({channels.length.toLocaleString()} of {totalChannels.toLocaleString()})
          </button>
        </div>
      )}
    </section>
  );
}
