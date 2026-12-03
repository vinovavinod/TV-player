import type { Channel } from '../types/iptv.ts';

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

export function isSafeHttpUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return ALLOWED_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

function extractAttr(line: string, attr: string): string {
  const regex = new RegExp(`${attr}="([^"]*)"`, 'i');
  const match = line.match(regex);
  return match ? match[1].trim() : '';
}

function extractResolution(rawName: string): { cleanName: string; resolution: string } {
  const resMatch = rawName.match(/\((2160p|1080p|720p|576p|480p|360p|270p|4K)\)/i);
  const resolution = resMatch ? resMatch[1].toUpperCase().replace('P', 'p') : '';
  const cleanName = rawName
    .replace(/\s*\((2160p|1080p|720p|576p|480p|360p|270p|4K)\)/gi, '')
    .replace(/\s*\[Not 24\/7\]/gi, '')
    .replace(/\s*\[Geo-blocked\]/gi, '')
    .trim();
  return { cleanName: cleanName || rawName.trim(), resolution };
}

function extractCountryCode(tvgId: string): string {
  if (!tvgId) return 'INT';
  const base = tvgId.split('@')[0];
  const parts = base.split('.');
  if (parts.length >= 2) {
    const cc = parts[parts.length - 1].toUpperCase();
    if (/^[A-Z]{2}$/.test(cc)) {
      return cc;
    }
  }
  return 'INT';
}

function hashId(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function parseM3U(
  content: string,
  countryLookup?: Map<string, string>,
  sourceLabel = 'iptv-org'
): Channel[] {
  const lines = content.split(/\r?\n/);
  const channels: Channel[] = [];
  const seenUrls = new Set<string>();

  let currentExtInf: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF')) {
      currentExtInf = line;
      continue;
    }

    if (line.startsWith('#')) {
      continue;
    }

    if (currentExtInf) {
      const url = line;
      const extInf = currentExtInf;
      currentExtInf = null;

      if (!isSafeHttpUrl(url)) continue;
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);

      const commaIdx = extInf.lastIndexOf(',');
      const rawName = commaIdx >= 0 ? extInf.slice(commaIdx + 1).trim() : 'Untitled Channel';
      const { cleanName, resolution } = extractResolution(rawName);
      const tvgId = extractAttr(extInf, 'tvg-id');
      const rawLogo = extractAttr(extInf, 'tvg-logo');
      const logo = isSafeHttpUrl(rawLogo) ? rawLogo : '';
      const rawGroup = extractAttr(extInf, 'group-title') || 'General';
      const groups = rawGroup
        .split(';')
        .map((g) => g.trim())
        .filter(Boolean);
      const primaryGroup = groups[0] || 'General';
      const countryCode = extractCountryCode(tvgId);
      const countryName =
        countryLookup?.get(countryCode) ||
        (countryCode === 'INT' ? 'International' : countryCode);

      channels.push({
        id: `${countryCode.toLowerCase()}-${hashId(`${tvgId}|${url}`)}`,
        tvgId,
        name: cleanName,
        logo,
        url,
        group: primaryGroup,
        groups: groups.length > 0 ? groups : ['General'],
        countryCode,
        countryName,
        resolution,
        isHttps: url.startsWith('https://'),
        source: sourceLabel,
      });
    }
  }

  return channels;
}

export function serializeM3U(channels: Channel[], playlistName?: string): string {
  const header = playlistName ? `#EXTM3U # ${playlistName.replace(/[\r\n]/g, ' ')}` : '#EXTM3U';
  const rows: string[] = [header];

  for (const ch of channels) {
    const safeName = ch.name.replace(/[\r\n]/g, ' ');
    const safeGroup = (ch.groups.length > 0 ? ch.groups.join(';') : ch.group || 'General').replace(
      /"/g,
      ''
    );
    const safeLogo = isSafeHttpUrl(ch.logo) ? ch.logo.replace(/"/g, '') : '';
    const safeTvgId = (ch.tvgId || '').replace(/"/g, '');
    const resSuffix = ch.resolution ? ` (${ch.resolution})` : '';
    rows.push(
      `#EXTINF:-1 tvg-id="${safeTvgId}" tvg-logo="${safeLogo}" group-title="${safeGroup}",${safeName}${resSuffix}`
    );
    rows.push(ch.url);
  }

  return rows.join('\n') + '\n';
}
