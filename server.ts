import express from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { parseM3U } from './src/utils/m3u.ts';
import type { CategoryInfo, Channel, CountryInfo } from './src/types/iptv.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const IPTV_INDEX_URL = 'https://iptv-org.github.io/iptv/index.m3u';
const IPTV_COUNTRIES_URL = 'https://iptv-org.github.io/api/countries.json';
const IPTV_CATEGORIES_URL = 'https://iptv-org.github.io/api/categories.json';

const CATALOG_TTL_MS = 15 * 60 * 1000;
const MAX_M3U_BYTES = 6 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;

interface CachedCatalog {
  channels: Channel[];
  countries: CountryInfo[];
  categories: CategoryInfo[];
  featured: Channel[];
  updatedAt: number;
}

let catalogCache: CachedCatalog | null = null;
let catalogPromise: Promise<CachedCatalog> | null = null;

// --- Strict SSRF Protection Utilities ---

function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::' || lower === '0:0:0:0:0:0:0:1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA fc00::/7
  if (/^fe[89ab]/.test(lower)) return true; // link-local fe80::/10
  if (lower.startsWith('ff')) return true; // multicast
  if (lower.startsWith('::ffff:')) {
    const mapped = lower.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIPv4(mapped);
    }
    return true;
  }
  return false;
}

function isDisallowedIp(address: string): boolean {
  if (net.isIPv4(address)) return isPrivateOrReservedIPv4(address);
  if (net.isIPv6(address)) return isPrivateOrReservedIPv6(address);
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS URLs are allowed.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in URLs are not permitted.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Target host is restricted.');
  }

  if (net.isIP(host)) {
    if (isDisallowedIp(host)) {
      throw new Error('Private or reserved IP addresses are not permitted.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records.length) {
    throw new Error('Could not resolve host.');
  }
  for (const rec of records) {
    if (isDisallowedIp(rec.address)) {
      throw new Error('Resolved address is private or restricted.');
    }
  }

  return parsed;
}

async function safeFetchPublic(
  rawUrl: string,
  options: { timeoutMs?: number; headers?: Record<string, string> } = {}
): Promise<{ response: Response; finalUrl: string }> {
  const maxRedirects = 4;
  let currentUrl = rawUrl;
  const timeoutMs = options.timeoutMs ?? 12000;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const validated = await assertSafePublicUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(validated.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'MeridianTV/1.0 (+https://github.com/iptv-org/iptv)',
          Accept: '*/*',
          ...(options.headers || {}),
        },
      });
      clearTimeout(timer);

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new Error('Upstream redirect missing location.');
        }
        currentUrl = new URL(location, validated).toString();
        continue;
      }

      return { response, finalUrl: validated.toString() };
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  }

  throw new Error('Too many upstream redirects.');
}

// --- Catalog Loading & Featured Channel Selection ---

const FEATURED_PATTERNS = [
  /ABC News Live 1/i,
  /ABC News \(Australia\)/i,
  /Bloomberg TV \+/i,
  /Bloomberg TV Asia/i,
  /France 24 English/i,
  /DW English/i,
  /NHK World/i,
  /Al Jazeera English/i,
  /Euronews English/i,
  /Red Bull TV/i,
  /NASA/i,
  /CNA/i,
  /Sky News/i,
  /TRT World/i,
  /CBC News/i,
  /Tastemade/i,
];

async function loadCatalog(): Promise<CachedCatalog> {
  if (catalogCache && Date.now() - catalogCache.updatedAt < CATALOG_TTL_MS) {
    return catalogCache;
  }

  if (catalogPromise) {
    return catalogPromise;
  }

  catalogPromise = (async () => {
    const [m3uRes, countriesRes, categoriesRes] = await Promise.all([
      fetch(IPTV_INDEX_URL, { headers: { 'User-Agent': 'MeridianTV/1.0' } }),
      fetch(IPTV_COUNTRIES_URL, { headers: { 'User-Agent': 'MeridianTV/1.0' } }),
      fetch(IPTV_CATEGORIES_URL, { headers: { 'User-Agent': 'MeridianTV/1.0' } }),
    ]);

    if (!m3uRes.ok) {
      throw new Error(`Failed to fetch iptv-org index (${m3uRes.status})`);
    }

    const m3uText = await m3uRes.text();
    const rawCountries: Array<{ code: string; name: string; flag: string }> = countriesRes.ok
      ? await countriesRes.json()
      : [];
    const rawCategories: Array<{ id: string; name: string }> = categoriesRes.ok
      ? await categoriesRes.json()
      : [];

    const countryNameMap = new Map<string, string>();
    const countryFlagMap = new Map<string, string>();
    for (const c of rawCountries) {
      const code = c.code.toUpperCase();
      countryNameMap.set(code, c.name);
      countryFlagMap.set(code, c.flag || '');
    }

    const channels = parseM3U(m3uText, countryNameMap, 'iptv-org');

    // Score and prioritize HTTPS channels with logos and high resolution for smoother UX
    channels.sort((a, b) => {
      const score = (ch: Channel) => {
        let s = 0;
        if (ch.isHttps) s += 4;
        if (ch.logo) s += 2;
        if (ch.resolution === '2160p' || ch.resolution === '1080p') s += 2;
        else if (ch.resolution === '720p') s += 1;
        return s;
      };
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    });

    const countryCounts = new Map<string, number>();
    const categoryCounts = new Map<string, number>();

    for (const ch of channels) {
      countryCounts.set(ch.countryCode, (countryCounts.get(ch.countryCode) || 0) + 1);
      for (const g of ch.groups) {
        categoryCounts.set(g, (categoryCounts.get(g) || 0) + 1);
      }
    }

    const countries: CountryInfo[] = Array.from(countryCounts.entries())
      .map(([code, count]) => ({
        code,
        name: countryNameMap.get(code) || (code === 'INT' ? 'International' : code),
        flag: countryFlagMap.get(code) || (code === 'INT' ? '🌐' : ''),
        count,
      }))
      .sort((a, b) => b.count - a.count);

    const knownCatNames = new Set(rawCategories.map((c) => c.name));
    const categories: CategoryInfo[] = Array.from(categoryCounts.entries())
      .filter(([name, count]) => count >= 5 || knownCatNames.has(name))
      .map(([name, count]) => ({
        id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name,
        count,
      }))
      .sort((a, b) => b.count - a.count);

    // Select reliable featured global channels (HTTPS + logo preferred)
    const featured: Channel[] = [];
    const usedIds = new Set<string>();
    for (const pattern of FEATURED_PATTERNS) {
      const match = channels.find(
        (ch) => ch.isHttps && !usedIds.has(ch.id) && pattern.test(ch.name)
      );
      if (match) {
        featured.push(match);
        usedIds.add(match.id);
      }
      if (featured.length >= 12) break;
    }

    if (featured.length < 12) {
      for (const ch of channels) {
        if (ch.isHttps && ch.logo && !usedIds.has(ch.id)) {
          featured.push(ch);
          usedIds.add(ch.id);
        }
        if (featured.length >= 12) break;
      }
    }

    const built: CachedCatalog = {
      channels,
      countries,
      categories,
      featured,
      updatedAt: Date.now(),
    };
    catalogCache = built;
    return built;
  })();

  try {
    return await catalogPromise;
  } finally {
    catalogPromise = null;
  }
}

function rewriteHlsManifest(manifestText: string, baseUrl: string): string {
  const lines = manifestText.split(/\r?\n/);
  const proxyPrefix = '/api/proxy/stream?url=';

  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      // Rewrite URI="..." attributes inside HLS tags (e.g., #EXT-X-MEDIA, #EXT-X-KEY, #EXT-X-MAP)
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, uriValue: string) => {
          try {
            const resolved = new URL(uriValue, baseUrl).toString();
            return `URI="${proxyPrefix}${encodeURIComponent(resolved)}"`;
          } catch {
            return `URI="${uriValue}"`;
          }
        });
      }

      try {
        const resolved = new URL(trimmed, baseUrl).toString();
        return `${proxyPrefix}${encodeURIComponent(resolved)}`;
      } catch {
        return line;
      }
    })
    .join('\n');
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Catalog metadata: countries, categories, featured global channels
  app.get('/api/catalog/meta', async (_req, res) => {
    try {
      const catalog = await loadCatalog();
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({
        totalChannels: catalog.channels.length,
        countries: catalog.countries,
        categories: catalog.categories,
        featured: catalog.featured,
        updatedAt: new Date(catalog.updatedAt).toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load iptv-org catalog.';
      res.status(502).json({ error: message });
    }
  });

  // Paginated, searchable channel directory
  app.get('/api/catalog/channels', async (req, res) => {
    try {
      const catalog = await loadCatalog();
      const q = String(req.query.q || '').trim().toLowerCase();
      const country = String(req.query.country || 'ALL').trim().toUpperCase();
      const category = String(req.query.category || 'ALL').trim().toLowerCase();
      const quality = String(req.query.quality || 'ALL').trim().toLowerCase();
      const httpsOnly = req.query.httpsOnly === 'true';
      const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.min(120, Math.max(12, Number.parseInt(String(req.query.limit || '60'), 10) || 60));

      let list = catalog.channels;

      if (httpsOnly) {
        list = list.filter((ch) => ch.isHttps);
      }

      if (country && country !== 'ALL') {
        list = list.filter((ch) => ch.countryCode === country);
      }

      if (category && category !== 'all') {
        list = list.filter((ch) =>
          ch.groups.some((g) => g.toLowerCase() === category)
        );
      }

      if (quality === 'hd') {
        list = list.filter(
          (ch) => ch.resolution === '720p' || ch.resolution === '1080p' || ch.resolution === '2160p' || ch.resolution === '4K'
        );
      } else if (quality === '1080p') {
        list = list.filter((ch) => ch.resolution === '1080p' || ch.resolution === '2160p' || ch.resolution === '4K');
      }

      if (q) {
        list = list.filter(
          (ch) =>
            ch.name.toLowerCase().includes(q) ||
            ch.countryName.toLowerCase().includes(q) ||
            ch.group.toLowerCase().includes(q)
        );
      }

      const total = list.length;
      const start = (page - 1) * limit;
      const sliced = list.slice(start, start + limit);

      res.json({
        channels: sliced,
        total,
        page,
        limit,
        hasMore: start + sliced.length < total,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to query channels.';
      res.status(502).json({ error: message });
    }
  });

  // SSRF-protected external M3U playlist fetcher
  app.get('/api/proxy/m3u', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url parameter.' });
      return;
    }

    try {
      const { response } = await safeFetchPublic(rawUrl, { timeoutMs: 12000 });
      if (!response.ok) {
        res.status(502).json({ error: `Upstream server responded with ${response.status}.` });
        return;
      }

      const contentLength = Number(response.headers.get('content-length') || 0);
      if (contentLength > MAX_M3U_BYTES) {
        res.status(413).json({ error: 'Playlist file exceeds 6MB limit.' });
        return;
      }

      const text = await response.text();
      if (Buffer.byteLength(text, 'utf8') > MAX_M3U_BYTES) {
        res.status(413).json({ error: 'Playlist content exceeds 6MB limit.' });
        return;
      }

      const channels = parseM3U(text, undefined, new URL(rawUrl).hostname);
      if (!channels.length) {
        res.status(422).json({ error: 'No valid HLS or HTTP stream entries were found in this M3U playlist.' });
        return;
      }

      res.json({ channels: channels.slice(0, 1000), totalFound: channels.length });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch playlist.';
      res.status(400).json({ error: message });
    }
  });

  // SSRF-protected HLS compatibility relay for CORS / mixed-content fallback
  app.get('/api/proxy/stream', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url parameter.' });
      return;
    }

    try {
      const { response, finalUrl } = await safeFetchPublic(rawUrl, { timeoutMs: 14000 });
      if (!response.ok) {
        res.status(response.status).send(`Upstream stream returned ${response.status}`);
        return;
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const lowerUrl = finalUrl.toLowerCase();
      const isPlaylist =
        contentType.includes('mpegurl') ||
        contentType.includes('m3u') ||
        lowerUrl.includes('.m3u8') ||
        lowerUrl.includes('.m3u');

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', 'sandbox');

      if (isPlaylist) {
        const text = await response.text();
        if (Buffer.byteLength(text, 'utf8') > MAX_MANIFEST_BYTES) {
          res.status(413).send('Manifest too large');
          return;
        }
        const rewritten = rewriteHlsManifest(text, finalUrl);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(rewritten);
        return;
      }

      const safeMediaTypes = [
        'video/mp2t',
        'video/mp4',
        'video/iso.segment',
        'video/webm',
        'audio/aac',
        'audio/mp4',
        'audio/mpeg',
        'application/octet-stream',
      ];
      const baseType = contentType.split(';')[0].trim();
      res.setHeader(
        'Content-Type',
        safeMediaTypes.includes(baseType) ? baseType : 'application/octet-stream'
      );
      res.setHeader('Cache-Control', 'no-store');

      if (!response.body) {
        res.status(502).send('Empty stream response');
        return;
      }

      const nodeStream = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);
      nodeStream.on('error', () => {
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.end();
        }
      });
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.pipe(res);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Stream relay failed.';
      if (!res.headersSent) {
        res.status(502).json({ error: message });
      }
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian TV server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Meridian TV server:', err);
  process.exit(1);
});
