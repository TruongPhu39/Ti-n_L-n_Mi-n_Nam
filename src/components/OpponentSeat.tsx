import React, { useState } from 'react';
import { CardBack } from './PlayingCard';
import { formatVND, formatVNDCompact } from '../game/tienLenEngine';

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
  orientation: 'west' | 'north' | 'east' | 'mobile-strip';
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
        ? 'Đang đánh'
        : hasPassed
          ? 'Bỏ lượt'
          : lastActionText || 'Đang chờ';

  const statusStyle = isDisconnected
    ? 'text-rose-300'
    : finishRank
      ? finishRank === 1
        ? 'text-pink-200 font-semibold'
        : 'text-pink-100/70'
      : isActiveTurn
        ? 'text-pink-200 font-semibold'
        : hasPassed
          ? 'text-pink-200/50'
          : 'text-pink-200/80';

  if (orientation === 'mobile-strip') {
    return (
      <div
        className={`relative flex flex-col justify-between p-2 rounded-2xl border transition-colors duration-200 min-w-0 ${
          isActiveTurn
            ? 'bg-[#461230]/95 border-pink-400 shadow-[0_0_16px_rgba(244,114,182,0.35)]'
            : 'bg-[#2a0b1d]/85 border-pink-400/20'
        }`}
      >
        {chatBubble && (
          <div className="animate-callout-pop absolute -bottom-7 left-1/2 -translate-x-1/2 z-30 px-2 py-0.5 rounded-lg bg-pink-50 text-[#260618] text-[11px] font-medium shadow-lg whitespace-nowrap max-w-[130px] truncate">
            {chatBubble}
          </div>
        )}

        <div className="flex items-center gap-1.5 min-w-0">
          <div className="w-6 h-6 rounded-full overflow-hidden border border-pink-300/35 bg-[#3d102a] shrink-0 flex items-center justify-center">
            {!imgFailed && player.avatarUrl ? (
              <img
                src={player.avatarUrl}
                alt={player.name}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-[9px] font-bold text-pink-200">
                {player.initials}
              </span>
            )}
          </div>
          <div className="text-[11px] font-semibold text-pink-50 truncate min-w-0 flex-1">
            {player.name}
          </div>
        </div>

        <div className="mt-1 text-[10px] font-mono tabular-nums font-semibold text-pink-300 truncate">
          {formatVNDCompact(xu)}
        </div>

        <div className="mt-1 flex items-center justify-between gap-1 text-[10px]">
          <span className={`truncate ${statusStyle}`}>{statusText}</span>
          {cardCount > 0 && (
            <span className="font-mono tabular-nums font-semibold text-pink-100 bg-[#1d0714]/90 border border-pink-400/25 px-1.5 py-0.5 rounded shrink-0">
              {cardCount} lá
            </span>
          )}
        </div>
      </div>
    );
  }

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
        <div className="animate-callout-pop absolute -top-9 left-1/2 -translate-x-1/2 z-30 px-2.5 py-1 rounded-lg bg-pink-50 text-[#260618] text-xs font-medium shadow-lg whitespace-nowrap max-w-[180px] truncate">
          {chatBubble}
        </div>
      )}

      {/* Avatar + Name Card */}
      <div
        className={`relative flex items-center gap-2.5 px-3 py-2 rounded-2xl border transition-colors duration-200 ${
          isActiveTurn
            ? 'bg-[#461230]/95 border-pink-400 shadow-[0_0_20px_rgba(244,114,182,0.32)]'
            : 'bg-[#2a0b1d]/85 border-pink-400/25'
        }`}
      >
        <div className="relative w-11 h-11 rounded-full overflow-hidden border border-pink-300/35 bg-[#3d102a] shrink-0 flex items-center justify-center">
          {!imgFailed && player.avatarUrl ? (
            <img
              src={player.avatarUrl}
              alt={player.name}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-sm font-bold text-pink-200">
              {player.initials}
            </span>
          )}
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-pink-50 truncate max-w-[120px]">
              {player.name}
            </span>
          </div>
          <div className="text-xs font-mono tabular-nums text-pink-300">
            {formatVND(xu)}
          </div>
          <div className={`text-[11px] truncate max-w-[130px] ${statusStyle}`}>
            {statusText}
          </div>
        </div>
      </div>

      {/* Card count fan */}
      {cardCount > 0 && (
        <div className="flex items-center gap-2">
          <div className="flex items-center -space-x-4">
            {Array.from({ length: visibleBacks }).map((_, idx) => (
              <CardBack key={idx} size="xs" />
            ))}
          </div>
          <span className="text-xs font-mono tabular-nums font-semibold text-pink-100 bg-[#1d0714]/85 border border-pink-400/30 px-2 py-0.5 rounded">
            {cardCount} lá
          </span>
        </div>
      )}
    </div>
  );
};
