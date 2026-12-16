import React, { useState } from 'react';
import { CardBack } from './PlayingCard';

export interface PlayerProfile {
  id: number;
  name: string;
  avatarUrl: string;
  initials: string;
  isHuman: boolean;
}

interface OpponentSeatProps {
  player: PlayerProfile;
  xu: number;
  cardCount: number;
  isActiveTurn: boolean;
  hasPassed: boolean;
  finishRank: number | null;
  lastActionText: string | null;
  orientation: 'west' | 'north' | 'east';
  chatBubble?: string | null;
  isDisconnected?: boolean;
}

const RANK_LABELS_VI: Record<number, string> = {
  1: 'Về Nhất',
  2: 'Về Nhì',
  3: 'Về Ba',
  4: 'Về Bét',
};

export const OpponentSeat: React.FC<OpponentSeatProps> = ({
  player,
  xu,
  cardCount,
  isActiveTurn,
  hasPassed,
  finishRank,
  lastActionText,
  orientation,
  chatBubble,
  isDisconnected = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const visibleBacks = Math.min(cardCount, 5);
  const statusText = isDisconnected
    ? 'Mất kết nối'
    : finishRank
      ? RANK_LABELS_VI[finishRank]
      : isActiveTurn
        ? 'Đang suy nghĩ'
        : hasPassed
          ? 'Bỏ lượt'
          : lastActionText || 'Đang chờ';

  const statusStyle = isDisconnected
    ? 'text-rose-300'
    : finishRank
      ? finishRank === 1
        ? 'text-amber-300'
        : 'text-stone-300'
      : isActiveTurn
        ? 'text-amber-300 font-semibold'
        : hasPassed
          ? 'text-stone-400'
          : 'text-emerald-200/80';

  const isHorizontal = orientation === 'north';

  return (
    <div
      className={`relative flex ${
        isHorizontal
          ? 'flex-row items-center gap-3 sm:gap-4'
          : 'flex-col items-center gap-2'
      }`}
    >
      {chatBubble && (
        <div className="animate-callout-pop absolute -top-9 left-1/2 -translate-x-1/2 z-30 px-2.5 py-1 rounded-lg bg-stone-100 text-stone-900 text-xs font-medium shadow-lg whitespace-nowrap max-w-[180px] truncate">
          {chatBubble}
        </div>
      )}

      {/* Avatar + Name Card */}
      <div
        className={`relative flex items-center gap-2.5 px-3 py-2 rounded-xl border transition-colors duration-200 ${
          isActiveTurn
            ? 'bg-[#0c261c]/95 border-amber-400/90 shadow-[0_0_20px_rgba(251,191,36,0.22)]'
            : 'bg-[#091d15]/85 border-emerald-900/70'
        }`}
      >
        <div className="relative w-10 h-10 sm:w-12 sm:h-12 rounded-full overflow-hidden border border-amber-200/30 bg-slate-800 shrink-0 flex items-center justify-center">
          {!imgFailed && player.avatarUrl ? (
            <img
              src={player.avatarUrl}
              alt={player.name}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-sm font-bold text-amber-200">
              {player.initials}
            </span>
          )}
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs sm:text-sm font-semibold text-stone-100 truncate max-w-[96px] sm:max-w-[120px]">
              {player.name}
            </span>
          </div>
          <div className="text-[11px] sm:text-xs font-mono tabular-nums text-amber-300/90">
            {xu.toLocaleString('vi-VN')} xu
          </div>
          <div className={`text-[11px] truncate max-w-[120px] ${statusStyle}`}>
            {statusText}
          </div>
        </div>
      </div>

      {/* Card count fan */}
      {cardCount > 0 && (
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center -space-x-5">
            {Array.from({ length: visibleBacks }).map((_, idx) => (
              <CardBack key={idx} size="xs" />
            ))}
          </div>
          <span className="text-xs font-mono tabular-nums font-semibold text-stone-200 bg-[#071811]/85 border border-emerald-800/60 px-2 py-0.5 rounded">
            {cardCount} lá
          </span>
        </div>
      )}
    </div>
  );
};
