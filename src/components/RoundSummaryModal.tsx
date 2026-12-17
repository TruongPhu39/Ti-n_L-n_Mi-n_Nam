import React from 'react';
import { Card, formatVND, GameMode } from '../game/tienLenEngine';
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="round-summary-title"
    >
      <div className="w-full sm:max-w-3xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#2a0a1d] border-t sm:border border-pink-400/30 shadow-2xl text-pink-50">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-pink-400/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <p className="text-xs text-pink-200/70">
              Ván {roundNumber} ·{' '}
              {mode === 'MIEN_NAM' ? 'Miền Nam Chuẩn' : 'Đếm Lá'}
            </p>
            <h2
              id="round-summary-title"
              className="font-display text-xl sm:text-2xl font-bold text-pink-200 mt-0.5"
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
                humanSummary.netChange >= 0 ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {humanSummary.netChange >= 0 ? '+' : ''}
              {formatVND(humanSummary.netChange)}
            </div>
          )}
        </div>

        {/* Rows */}
        <div className="divide-y divide-pink-400/15 px-5 sm:px-6">
          {summaries.length === 0 ? (
            <div className="py-8 text-center text-sm text-pink-200/80">
              Đang tổng kết tiền ván bài...
            </div>
          ) : null}
          {summaries.map((item) => {
            const isFirst = item.rank === 1;
            return (
              <div
                key={item.player.id}
                className="py-3.5 sm:py-4 flex flex-col md:flex-row md:items-center justify-between gap-2.5"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 ${
                      isFirst
                        ? 'bg-pink-500 text-white'
                        : 'bg-[#1d0714] text-pink-100/80 border border-pink-400/25'
                    }`}
                  >
                    {RANK_TEXT[item.rank]}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-pink-50">
                        {item.player.name}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-pink-200/70">
                        ({formatVND(item.newBalance)})
                      </span>
                    </div>
                    {item.notes.length > 0 && (
                      <p className="text-xs text-pink-200/70 mt-0.5">
                        {item.notes.join(' · ')}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between md:justify-end gap-3">
                  {item.remainingCards.length > 0 ? (
                    <div className="flex items-center -space-x-5 overflow-x-auto py-1 max-w-[230px]">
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
                    <span className="text-xs text-pink-300">Hết bài</span>
                  )}

                  <div
                    className={`font-mono tabular-nums font-semibold text-sm sm:text-base text-right shrink-0 ${
                      item.netChange > 0
                        ? 'text-emerald-300'
                        : item.netChange < 0
                          ? 'text-rose-300'
                          : 'text-pink-100'
                    }`}
                  >
                    {item.netChange > 0 ? '+' : ''}
                    {formatVND(item.netChange)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-6 py-4 bg-[#1d0714] border-t border-pink-400/20 flex items-center justify-end gap-3 pb-safe">
          <button
            type="button"
            onClick={onReturnMenu}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-pink-100/85 hover:text-white hover:bg-pink-900/50 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
          >
            {returnLabel}
          </button>
          {canStartNextRound ? (
            <button
              type="button"
              onClick={onNextRound}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-pink-500 text-white hover:bg-pink-400 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
            >
              Chơi ván tiếp
            </button>
          ) : (
            <span className="text-sm text-pink-200 font-medium px-2">
              Đang chờ chủ phòng chia ván tiếp...
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
