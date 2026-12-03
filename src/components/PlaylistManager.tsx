import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  FolderPlus,
  ListVideo,
  Pencil,
  Play,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Channel, CustomPlaylist } from '../types/iptv.ts';
import { serializeM3U } from '../utils/m3u.ts';
import { ChannelLogo } from './ChannelLogo.tsx';

interface PlaylistManagerProps {
  playlists: CustomPlaylist[];
  activeChannelId: string | null;
  onCreatePlaylist: (name: string, description: string) => void;
  onRenamePlaylist: (id: string, name: string, description: string) => void;
  onDeletePlaylist: (id: string) => void;
  onRemoveChannelFromPlaylist: (playlistId: string, channelId: string) => void;
  onMoveChannelInPlaylist: (playlistId: string, index: number, direction: -1 | 1) => void;
  onPlayPlaylistChannel: (playlist: CustomPlaylist, channel: Channel) => void;
  onOpenImportModal: () => void;
}

export function PlaylistManager({
  playlists,
  activeChannelId,
  onCreatePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onRemoveChannelFromPlaylist,
  onMoveChannelInPlaylist,
  onPlayPlaylistChannel,
  onOpenImportModal,
}: PlaylistManagerProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    playlists[0]?.id ?? null
  );
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const selectedPlaylist =
    playlists.find((p) => p.id === selectedId) || playlists[0] || null;

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onCreatePlaylist(newName.trim(), newDesc.trim());
    setNewName('');
    setNewDesc('');
    setCreating(false);
  };

  const handleExportM3U = (pl: CustomPlaylist) => {
    const content = serializeM3U(pl.channels, pl.name);
    const blob = new Blob([content], { type: 'audio/x-mpegurl' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pl.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'playlist'}.m3u`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const beginEdit = (pl: CustomPlaylist) => {
    setEditingId(pl.id);
    setEditName(pl.name);
    setEditDesc(pl.description);
  };

  const saveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editName.trim()) return;
    onRenamePlaylist(editingId, editName.trim(), editDesc.trim());
    setEditingId(null);
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-neutral-100 tracking-tight">
            Playlist Manager
          </h1>
          <p className="text-sm text-neutral-400 mt-1">
            Organize custom channel lineups, import external M3U collections, and export standard .m3u files.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#171A22] border border-white/[0.1] text-neutral-100 hover:bg-[#1F2430] flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            New Playlist
          </button>
          <button
            type="button"
            onClick={onOpenImportModal}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E5A00D] text-[#090A0D] hover:bg-[#F5B21F] flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Import M3U
          </button>
        </div>
      </div>

      {creating && (
        <form
          onSubmit={handleCreateSubmit}
          className="p-4 rounded-xl bg-[#111318] border border-white/[0.1] grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-4">
            <label htmlFor="new-pl-name" className="block text-xs font-medium text-neutral-300 mb-1.5">
              Playlist Name
            </label>
            <input
              id="new-pl-name"
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Morning News Lineup"
              className="w-full bg-[#090A0D] border border-white/[0.1] rounded-lg px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-[#E5A00D]/70"
            />
          </div>
          <div className="md:col-span-5">
            <label htmlFor="new-pl-desc" className="block text-xs font-medium text-neutral-300 mb-1.5">
              Description
            </label>
            <input
              id="new-pl-desc"
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="English & international news broadcasts"
              className="w-full bg-[#090A0D] border border-white/[0.1] rounded-lg px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-[#E5A00D]/70"
            />
          </div>
          <div className="md:col-span-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-neutral-400 hover:text-neutral-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#E5A00D] text-[#090A0D] hover:bg-[#F5B21F] flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Create
            </button>
          </div>
        </form>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List of Playlists */}
        <div className="lg:col-span-4 rounded-xl bg-[#111318] border border-white/[0.08] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-300">
              Your Lineups
            </span>
            <span className="text-xs font-mono tabular-nums text-neutral-500">
              {playlists.length}
            </span>
          </div>

          {playlists.length === 0 ? (
            <div className="p-8 text-center">
              <ListVideo className="w-6 h-6 text-neutral-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-neutral-300">No playlists yet</p>
              <p className="text-xs text-neutral-500 mt-1">
                Create a custom lineup or import an M3U playlist from iptv-org.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {playlists.map((pl) => {
                const isSelected = selectedPlaylist?.id === pl.id;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => setSelectedId(pl.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-[#1A1F2B] text-white'
                        : 'text-neutral-300 hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className={`text-sm font-medium truncate ${
                          isSelected ? 'text-[#FCD34D]' : 'text-neutral-100'
                        }`}
                      >
                        {pl.name}
                      </div>
                      <div className="text-xs text-neutral-500 truncate mt-0.5">
                        {pl.description || 'Custom channel lineup'}
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-neutral-400 shrink-0">
                      {pl.channels.length} ch
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Detail Editor */}
        <div className="lg:col-span-8 rounded-xl bg-[#111318] border border-white/[0.08] overflow-hidden">
          {!selectedPlaylist ? (
            <div className="p-12 text-center">
              <p className="text-sm font-medium text-neutral-200">
                Select or create a playlist to manage its channels
              </p>
            </div>
          ) : (
            <>
              <div className="p-5 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                {editingId === selectedPlaylist.id ? (
                  <form onSubmit={saveEdit} className="flex-1 flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="flex-1 bg-[#090A0D] border border-white/[0.12] rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-[#E5A00D]"
                    />
                    <input
                      type="text"
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      placeholder="Description"
                      className="flex-1 bg-[#090A0D] border border-white/[0.12] rounded-lg px-3 py-1.5 text-sm text-neutral-200 focus:outline-none focus:border-[#E5A00D]"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#E5A00D] text-[#090A0D] whitespace-nowrap"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="px-2.5 py-1.5 rounded-lg text-xs text-neutral-400 hover:text-white"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-semibold text-neutral-100 truncate">
                        {selectedPlaylist.name}
                      </h2>
                      <button
                        type="button"
                        onClick={() => beginEdit(selectedPlaylist)}
                        className="w-7 h-7 rounded-md flex items-center justify-center text-neutral-400 hover:text-neutral-100 hover:bg-white/[0.06]"
                        aria-label="Rename playlist"
                        title="Edit playlist details"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      {selectedPlaylist.description || 'Custom channel collection'} ·{' '}
                      <span className="font-mono tabular-nums">
                        {selectedPlaylist.channels.length} channels
                      </span>
                    </p>
                  </div>
                )}

                <div className="flex items-center gap-2 shrink-0">
                  {selectedPlaylist.channels.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onPlayPlaylistChannel(
                          selectedPlaylist,
                          selectedPlaylist.channels[0]
                        )
                      }
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#E5A00D] text-[#090A0D] hover:bg-[#F5B21F] flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" fill="currentColor" />
                      Play Lineup
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleExportM3U(selectedPlaylist)}
                    disabled={selectedPlaylist.channels.length === 0}
                    className="px-3 py-2 rounded-lg text-xs font-medium bg-[#181B24] border border-white/[0.1] text-neutral-200 hover:bg-[#222735] disabled:opacity-40 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    title="Export as .m3u file"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export M3U
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeletePlaylist(selectedPlaylist.id)}
                    className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-red-300 hover:bg-red-500/10 transition-colors"
                    aria-label={`Delete ${selectedPlaylist.name}`}
                    title="Delete playlist"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {selectedPlaylist.channels.length === 0 ? (
                <div className="p-12 text-center">
                  <p className="text-sm font-medium text-neutral-300">
                    This playlist has no channels yet
                  </p>
                  <p className="text-xs text-neutral-500 mt-1">
                    Browse Live TV or the Global Channel Guide and click the Add-to-Playlist icon on any station.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06] max-h-[540px] overflow-y-auto">
                  {selectedPlaylist.channels.map((ch, idx) => {
                    const isActive = ch.id === activeChannelId;
                    return (
                      <div
                        key={`${ch.id}-${idx}`}
                        className={`px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                          isActive ? 'bg-[#E5A00D]/[0.07]' : 'hover:bg-white/[0.025]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onPlayPlaylistChannel(selectedPlaylist, ch)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <span className="w-6 text-right text-xs font-mono tabular-nums text-neutral-500 shrink-0">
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
                            <div className="text-xs text-neutral-400 truncate">
                              {ch.countryName} · {ch.group}
                              {ch.resolution ? ` · ${ch.resolution}` : ''}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onMoveChannelInPlaylist(selectedPlaylist.id, idx, -1)}
                            disabled={idx === 0}
                            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-400 hover:text-neutral-100 hover:bg-white/[0.06] disabled:opacity-25"
                            aria-label="Move channel up"
                            title="Move up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onMoveChannelInPlaylist(selectedPlaylist.id, idx, 1)}
                            disabled={idx === selectedPlaylist.channels.length - 1}
                            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-400 hover:text-neutral-100 hover:bg-white/[0.06] disabled:opacity-25"
                            aria-label="Move channel down"
                            title="Move down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onRemoveChannelFromPlaylist(selectedPlaylist.id, ch.id)
                            }
                            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-400 hover:text-red-300 hover:bg-red-500/10"
                            aria-label={`Remove ${ch.name} from playlist`}
                            title="Remove channel"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
