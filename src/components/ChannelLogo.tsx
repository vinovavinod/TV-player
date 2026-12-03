import { useState } from 'react';

interface ChannelLogoProps {
  name: string;
  logo?: string;
  size?: 'sm' | 'md' | 'lg';
}

function getInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'TV';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function ChannelLogo({ name, logo, size = 'md' }: ChannelLogoProps) {
  const [failed, setFailed] = useState(false);

  const dims =
    size === 'sm'
      ? 'w-8 h-8 text-[11px] rounded-md'
      : size === 'lg'
        ? 'w-12 h-12 text-sm rounded-lg'
        : 'w-10 h-10 text-xs rounded-md';

  if (!logo || failed) {
    return (
      <div
        className={`${dims} shrink-0 bg-[#1B1F2A] border border-white/[0.08] flex items-center justify-center font-mono font-semibold text-neutral-300 tracking-tight select-none`}
        aria-hidden="true"
      >
        {getInitials(name)}
      </div>
    );
  }

  return (
    <div
      className={`${dims} shrink-0 bg-[#161922] border border-white/[0.08] flex items-center justify-center overflow-hidden p-1.5`}
    >
      <img
        src={logo}
        alt={`${name} logo`}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain"
      />
    </div>
  );
}
