import React from 'react';
import { Card, GameMode } from '../game/tienLenEngine';
import { PlayingCard } from './PlayingCard';
import { PlayerProfile } from './OpponentSeat';

export interface PlayerRoundSummary {
  player: PlayerProfile;
  rank: number; // 1..4
  remainingCards: Card[];
  netChange: number;
  notes: string[];
  newBalance: number;
}

interface RoundSummaryModalProps {
  isOpen: boolean;
  roundNumber: number;
  mode: GameMode;
  instantWinReason: string | null;
  summaries: PlayerRoundSummary[];
  onNextRound: () => void;
  onReturnMenu: () => void;
  canStartNextRound?: boolean;
  returnLabel?: string;
}

const RANK_TEXT: Record<number, string> = {
  1: 'Hạng Nhất',
  2: 'Hạng Nhì',
  3: 'Hạng Ba',
  4: 'Hạng Bét',
};

export const RoundSummaryModal: React.FC<RoundSummaryModalProps> = ({
  isOpen,
  roundNumber,
  mode,
  instantWinReason,
  summaries,
  onNextRound,
  onReturnMenu,
  canStartNextRound = true,
  returnLabel = 'Về sảnh chính',
}) => {
  if (!isOpen) return null;

  const humanSummary = summaries.find((s) => s.player.isHuman);
  const humanWon = humanSummary?.rank === 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="round-summary-title"
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0c2219] border border-emerald-800/75 shadow-2xl text-stone-100">
        {/* Header */}
        <div className="px-6 py-5 border-b border-emerald-800/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <p className="text-xs text-stone-400">
              Ván {roundNumber} ·{' '}
              {mode === 'MIEN_NAM' ? 'Miền Nam Chuẩn' : 'Đếm Lá'}
            </p>
            <h2
              id="round-summary-title"
              className="font-display text-2xl font-bold text-amber-200 mt-0.5"
            >
              {instantWinReason
                ? `Tới Trắng — ${instantWinReason}`
                : humanWon
                  ? 'Chúc mừng! Bạn về Nhất'
                  : 'Kết thúc ván bài'}
            </h2>
          </div>
          {humanSummary && (
            <div
              className={`text-lg font-mono tabular-nums font-bold ${
                humanSummary.netChange >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {humanSummary.netChange >= 0 ? '+' : ''}
              {humanSummary.netChange.toLocaleString('vi-VN')} xu
            </div>
          )}
        </div>

        {/* Rows */}
        <div className="divide-y divide-emerald-900/60 px-6">
          {summaries.length === 0 ? (
            <div className="py-8 text-center text-sm text-stone-300">
              Đang tổng kết điểm ván bài...
            </div>
          ) : null}
          {summaries.map((item) => {
            const isFirst = item.rank === 1;
            return (
              <div
                key={item.player.id}
                className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 ${
                      isFirst
                        ? 'bg-amber-400 text-stone-950'
                        : 'bg-emerald-950 text-stone-300 border border-emerald-800/70'
                    }`}
                  >
                    {RANK_TEXT[item.rank]}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-stone-100">
                        {item.player.name}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-stone-400">
                        ({item.newBalance.toLocaleString('vi-VN')} xu)
                      </span>
                    </div>
                    {item.notes.length > 0 && (
                      <p className="text-xs text-stone-400 mt-0.5">
                        {item.notes.join(' · ')}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between md:justify-end gap-4">
                  {/* Remaining cards revealed */}
                  {item.remainingCards.length > 0 ? (
                    <div className="flex items-center -space-x-6 overflow-x-auto py-1 max-w-[260px]">
                      {item.remainingCards.map((c) => (
                        <PlayingCard
                          key={c.id}
                          card={c}
                          size="sm"
                          className="shrink-0"
                        />
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-emerald-300/80">
                      Hết bài
                    </span>
                  )}

                  <div
                    className={`font-mono tabular-nums font-semibold text-sm sm:text-base w-28 text-right shrink-0 ${
                      item.netChange > 0
                        ? 'text-emerald-400'
                        : item.netChange < 0
                          ? 'text-rose-400'
                          : 'text-stone-300'
                    }`}
                  >
                    {item.netChange > 0 ? '+' : ''}
                    {item.netChange.toLocaleString('vi-VN')} xu
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-[#091a13] border-t border-emerald-800/60 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onReturnMenu}
            className="px-4 py-2.5 rounded-lg text-sm font-medium text-stone-300 hover:text-white hover:bg-emerald-900/50 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
          >
            {returnLabel}
          </button>
          {canStartNextRound ? (
            <button
              type="button"
              onClick={onNextRound}
              className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-amber-400 text-stone-950 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
            >
              Chơi ván tiếp
            </button>
          ) : (
            <span className="text-sm text-amber-200/90 font-medium px-2">
              Đang chờ chủ phòng chia ván tiếp...
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
