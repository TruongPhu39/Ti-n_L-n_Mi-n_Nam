import React from 'react';
import {
  Card,
  isRedSuit,
  RANK_LABELS,
  SUIT_SYMBOLS,
} from '../game/tienLenEngine';

interface PlayingCardProps {
  card: Card;
  selected?: boolean;
  hinted?: boolean;
  interactive?: boolean;
  size?: 'sm' | 'md' | 'lg';
  onClick?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

const SIZE_CLASSES = {
  sm: 'w-11 h-16 rounded-md text-xs',
  md: 'w-14 h-20 sm:w-16 sm:h-[92px] rounded-lg text-sm',
  lg: 'w-[58px] h-[84px] sm:w-[70px] sm:h-[102px] md:w-[78px] md:h-[112px] rounded-xl text-base',
};

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  selected = false,
  hinted = false,
  interactive = false,
  size = 'lg',
  onClick,
  className = '',
  style,
}) => {
  const red = isRedSuit(card.suit);
  const rankLabel = RANK_LABELS[card.rank];
  const suitSymbol = SUIT_SYMBOLS[card.suit];
  const isTwo = card.rank === 12;
  const isFace = card.rank >= 8 && card.rank <= 11;

  const colorClass = red ? 'text-[#DC2626]' : 'text-[#18181B]';

  const interactiveClasses = interactive
    ? 'cursor-pointer select-none transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400'
    : 'select-none';

  const selectedClasses = selected
    ? '-translate-y-5 sm:-translate-y-6 ring-2 ring-amber-400 shadow-[0_12px_24px_rgba(0,0,0,0.45)]'
    : hinted
      ? '-translate-y-2 ring-2 ring-emerald-400 shadow-[0_8px_18px_rgba(16,185,129,0.35)]'
      : 'shadow-[0_4px_12px_rgba(0,0,0,0.32)]';

  const Tag = interactive ? 'button' : 'div';

  return (
    <Tag
      type={interactive ? 'button' : undefined}
      onClick={interactive ? onClick : undefined}
      aria-pressed={interactive ? selected : undefined}
      aria-label={`${rankLabel} ${suitSymbol}`}
      style={style}
      className={`relative bg-[#FFFDF9] border border-stone-300/90 flex flex-col justify-between p-1.5 sm:p-2 ${SIZE_CLASSES[size]} ${colorClass} ${interactiveClasses} ${selectedClasses} ${className}`}
    >
      {/* Top-left rank & suit */}
      <div className="flex flex-col items-center leading-none w-fit">
        <span
          className={`font-bold tracking-tighter tabular-nums ${
            size === 'sm'
              ? 'text-[11px]'
              : size === 'md'
                ? 'text-xs sm:text-sm'
                : 'text-sm sm:text-base md:text-lg'
          }`}
        >
          {rankLabel}
        </span>
        <span
          className={`${
            size === 'sm'
              ? 'text-[10px]'
              : size === 'md'
                ? 'text-xs'
                : 'text-xs sm:text-sm'
          }`}
        >
          {suitSymbol}
        </span>
      </div>

      {/* Center emblem */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        {isTwo ? (
          <div className="flex flex-col items-center">
            <span
              className={`${
                size === 'sm'
                  ? 'text-lg'
                  : size === 'md'
                    ? 'text-2xl'
                    : 'text-2xl sm:text-3xl'
              } leading-none`}
            >
              {suitSymbol}
            </span>
          </div>
        ) : isFace ? (
          <div className="flex flex-col items-center">
            <span
              className={`font-display font-bold leading-none opacity-85 ${
                size === 'sm'
                  ? 'text-base'
                  : size === 'md'
                    ? 'text-xl'
                    : 'text-xl sm:text-2xl'
              }`}
            >
              {rankLabel}
            </span>
            <span
              className={`leading-none opacity-75 ${
                size === 'sm' ? 'text-[10px]' : 'text-xs sm:text-sm'
              }`}
            >
              {suitSymbol}
            </span>
          </div>
        ) : (
          <span
            className={`leading-none ${
              size === 'sm'
                ? 'text-lg'
                : size === 'md'
                  ? 'text-2xl'
                  : 'text-2xl sm:text-3xl'
            }`}
          >
            {suitSymbol}
          </span>
        )}
      </div>

      {/* Bottom-right inverted rank & suit (hidden on sm to avoid crowding) */}
      {size !== 'sm' && (
        <div className="flex flex-col items-center leading-none w-fit self-end rotate-180">
          <span
            className={`font-bold tracking-tighter tabular-nums ${
              size === 'md' ? 'text-xs sm:text-sm' : 'text-sm sm:text-base md:text-lg'
            }`}
          >
            {rankLabel}
          </span>
          <span className="text-xs sm:text-sm">{suitSymbol}</span>
        </div>
      )}
    </Tag>
  );
};

interface CardBackProps {
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export const CardBack: React.FC<CardBackProps> = ({
  size = 'sm',
  className = '',
}) => {
  const dims =
    size === 'xs'
      ? 'w-7 h-10 rounded'
      : size === 'sm'
        ? 'w-10 h-14 rounded-md'
        : 'w-14 h-20 rounded-lg';

  return (
    <div
      className={`${dims} bg-[#7f1d1d] border border-amber-200/70 shadow-md p-0.5 flex items-center justify-center ${className}`}
      aria-hidden="true"
    >
      <div className="w-full h-full rounded-[3px] border border-amber-300/40 bg-[radial-gradient(circle_at_center,_rgba(251,191,36,0.22)_1px,_transparent_1px)] bg-[length:6px_6px]" />
    </div>
  );
};
