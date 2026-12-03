export interface Channel {
  id: string;
  tvgId: string;
  name: string;
  logo: string;
  url: string;
  group: string;
  groups: string[];
  countryCode: string;
  countryName: string;
  resolution: string;
  isHttps: boolean;
  source?: string;
}

export interface CountryInfo {
  code: string;
  name: string;
  flag: string;
  count: number;
}

export interface CategoryInfo {
  id: string;
  name: string;
  count: number;
}

export interface CustomPlaylist {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  sourceUrl?: string;
  channels: Channel[];
}

export interface CatalogMeta {
  totalChannels: number;
  countries: CountryInfo[];
  categories: CategoryInfo[];
  featured: Channel[];
  updatedAt: string;
}

export interface ChannelPageResponse {
  channels: Channel[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

export type NavSection = 'live' | 'guide' | 'playlists' | 'favorites';

export interface QualityLevel {
  index: number;
  height: number;
  bitrate: number;
  label: string;
}

export interface CastDeviceStatus {
  chromecastAvailable: boolean;
  chromecastConnected: boolean;
  chromecastDeviceName: string | null;
  airplayAvailable: boolean;
  airplayConnected: boolean;
  remotePlaybackAvailable: boolean;
}
