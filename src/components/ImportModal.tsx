import { useState } from 'react';
import { FileUp, Globe, Link2, Loader2, Text, X } from 'lucide-react';
import type { Channel } from '../types/iptv.ts';
import { parseM3U } from '../utils/m3u.ts';

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImportPlaylist: (
    name: string,
    description: string,
    channels: Channel[],
    sourceUrl?: string
  ) => void;
}

const PRESET_IPTV_URLS = [
  {
    label: 'World News',
    url: 'https://iptv-org.github.io/iptv/categories/news.m3u',
  },
  {
    label: 'Global Sports',
    url: 'https://iptv-org.github.io/iptv/categories/sports.m3u',
  },
  {
    label: 'Movies & Cinema',
    url: 'https://iptv-org.github.io/iptv/categories/movies.m3u',
  },
  {
    label: 'United States',
    url: 'https://iptv-org.github.io/iptv/countries/us.m3u',
  },
  {
    label: 'United Kingdom',
    url: 'https://iptv-org.github.io/iptv/countries/uk.m3u',
  },
  {
    label: 'Japan',
    url: 'https://iptv-org.github.io/iptv/countries/jp.m3u',
  },
];

type ImportTab = 'url' | 'file' | 'paste';

export function ImportModal({ open, onClose, onImportPlaylist }: ImportModalProps) {
  const [tab, setTab] = useState<ImportTab>('url');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [rawText, setRawText] = useState('');
  const [fileChannels, setFileChannels] = useState<Channel[] | null>(null);
  const [fileName, setFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const resetAndClose = () => {
    setError(null);
    setLoading(false);
    setFileChannels(null);
    setFileName('');
    onClose();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const parsed = parseM3U(text, undefined, file.name);
      if (!parsed.length) {
        setError('No valid streams found in that file. Make sure it is a standard #EXTM3U playlist.');
        setFileChannels(null);
        return;
      }
      setFileName(file.name);
      setFileChannels(parsed);
      if (!name.trim()) {
        setName(file.name.replace(/\.(m3u8?|txt)$/i, ''));
      }
    } catch {
      setError('Could not read the selected file.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (tab === 'url') {
      const trimmedUrl = urlInput.trim();
      if (!trimmedUrl) {
        setError('Enter a public M3U or M3U8 playlist URL.');
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(
          `/api/proxy/m3u?url=${encodeURIComponent(trimmedUrl)}`
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Could not load playlist from URL.');
        }
        const channels: Channel[] = data.channels || [];
        if (!channels.length) {
          throw new Error('No playable streams found in this playlist.');
        }
        const finalName =
          name.trim() ||
          trimmedUrl
            .split('/')
            .pop()
            ?.replace(/\.(m3u8?)$/i, '') ||
          'Imported Playlist';
        onImportPlaylist(
          finalName,
          description.trim() || `Imported from ${new URL(trimmedUrl).hostname}`,
          channels,
          trimmedUrl
        );
        setName('');
        setDescription('');
        setUrlInput('');
        resetAndClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch playlist.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (tab === 'file') {
      if (!fileChannels || !fileChannels.length) {
        setError('Select a local .m3u or .m3u8 file first.');
        return;
      }
      onImportPlaylist(
        name.trim() || fileName.replace(/\.(m3u8?|txt)$/i, '') || 'Uploaded Playlist',
        description.trim() || `Imported from local file ${fileName}`,
        fileChannels
      );
      setName('');
      setDescription('');
      resetAndClose();
      return;
    }

    // Paste raw M3U
    const parsed = parseM3U(rawText, undefined, 'Custom M3U');
    if (!parsed.length) {
      setError('Paste valid #EXTM3U entries containing #EXTINF metadata and stream URLs.');
      return;
    }
    onImportPlaylist(
      name.trim() || 'Custom M3U Playlist',
      description.trim() || 'Created from pasted M3U text',
      parsed
    );
    setName('');
    setDescription('');
    setRawText('');
    resetAndClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      onClick={resetAndClose}
    >
      <div
        className="w-full max-w-xl rounded-xl bg-[#111318] border border-white/[0.1] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08]">
          <div>
            <h2 id="import-modal-title" className="text-base font-semibold text-neutral-100">
              Import M3U Playlist
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Load regional iptv-org playlists, custom M3U URLs, or local .m3u files
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-neutral-100 hover:bg-white/[0.06] transition-colors"
            aria-label="Close import dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Segmented source tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#090A0D] rounded-lg border border-white/[0.06]">
            <button
              type="button"
              onClick={() => {
                setTab('url');
                setError(null);
              }}
              className={`py-2 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                tab === 'url'
                  ? 'bg-[#1D212D] text-white'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              From URL
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('file');
                setError(null);
              }}
              className={`py-2 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                tab === 'file'
                  ? 'bg-[#1D212D] text-white'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <FileUp className="w-3.5 h-3.5" />
              Upload File
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('paste');
                setError(null);
              }}
              className={`py-2 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                tab === 'paste'
                  ? 'bg-[#1D212D] text-white'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Text className="w-3.5 h-3.5" />
              Paste M3U
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="playlist-name-input"
                className="block text-xs font-medium text-neutral-300 mb-1.5"
              >
                Playlist Name
              </label>
              <input
                id="playlist-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Evening World News"
                className="w-full bg-[#090A0D] border border-white/[0.1] rounded-lg px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-[#E5A00D]/70"
              />
            </div>
            <div>
              <label
                htmlFor="playlist-desc-input"
                className="block text-xs font-medium text-neutral-300 mb-1.5"
              >
                Description (optional)
              </label>
              <input
                id="playlist-desc-input"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Curated international feeds"
                className="w-full bg-[#090A0D] border border-white/[0.1] rounded-lg px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-[#E5A00D]/70"
              />
            </div>
          </div>

          {tab === 'url' && (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="m3u-url-input"
                  className="block text-xs font-medium text-neutral-300 mb-1.5"
                >
                  Public M3U / M3U8 URL
                </label>
                <input
                  id="m3u-url-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://iptv-org.github.io/iptv/categories/news.m3u"
                  className="w-full bg-[#090A0D] border border-white/[0.1] rounded-lg px-3 py-2 text-sm font-mono text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-[#E5A00D]/70"
                />
              </div>

              <div>
                <div className="flex items-center gap-1.5 text-xs text-neutral-400 mb-2">
                  <Globe className="w-3.5 h-3.5" />
                  Quick-fill iptv-org collections
                </div>
                <div className="flex flex-wrap gap-2">
                  {PRESET_IPTV_URLS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => {
                        setUrlInput(preset.url);
                        setName(preset.label);
                        setDescription(`Live ${preset.label} streams from iptv-org`);
                      }}
                      className="px-2.5 py-1.5 rounded-md text-xs bg-[#181B24] border border-white/[0.08] text-neutral-300 hover:text-white hover:border-white/[0.2] transition-colors whitespace-nowrap"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'file' && (
            <div>
              <label
                htmlFor="m3u-file-upload"
                className="flex flex-col items-center justify-center border border-dashed border-white/[0.15] rounded-xl p-6 bg-[#090A0D]/70 hover:border-[#E5A00D]/50 transition-colors cursor-pointer text-center"
              >
                <FileUp className="w-6 h-6 text-neutral-400 mb-2" />
                <span className="text-sm font-medium text-neutral-200">
                  {fileName || 'Choose a .m3u or .m3u8 playlist file'}
                </span>
                <span className="text-xs text-neutral-500 mt-1">
                  {fileChannels
                    ? `${fileChannels.length.toLocaleString()} valid streams ready to import`
                    : 'Parsed locally in your browser'}
                </span>
                <input
                  id="m3u-file-upload"
                  type="file"
                  accept=".m3u,.m3u8,.txt"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>
          )}

          {tab === 'paste' && (
            <div>
              <label
                htmlFor="m3u-paste-input"
                className="block text-xs font-medium text-neutral-300 mb-1.5"
              >
                Raw #EXTM3U Content
              </label>
              <textarea
                id="m3u-paste-input"
                rows={6}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={`#EXTM3U\n#EXTINF:-1 tvg-logo="https://..." group-title="News",Channel Name\nhttps://example.com/live/stream.m3u8`}
                className="w-full bg-[#090A0D] border border-white/[0.1] rounded-lg px-3 py-2 text-xs font-mono text-neutral-200 placeholder:text-neutral-600 focus:outline-none focus:border-[#E5A00D]/70"
              />
            </div>
          )}

          {error && (
            <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3.5 py-2.5">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={resetAndClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-neutral-300 hover:text-white hover:bg-white/[0.06] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#E5A00D] text-[#090A0D] hover:bg-[#F5B21F] disabled:opacity-50 flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {loading ? 'Importing...' : 'Save & Load Playlist'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
