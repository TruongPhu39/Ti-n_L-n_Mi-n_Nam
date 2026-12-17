import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  Copy,
  Lightbulb,
  MessageSquare,
  Send,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ChatBubbleMessage,
  ClientRoomState,
} from '../game/multiplayerTypes';
import {
  analyzeCombo,
  canBeat,
  formatVND,
  sortCardsByValue,
  sortCardsSmart,
} from '../game/tienLenEngine';
import { findAllValidPlays } from '../game/tienLenAI';
import { soundFX } from '../game/soundEffects';
import { PlayingCard } from './PlayingCard';
import { OpponentSeat } from './OpponentSeat';
import {
  PlayerRoundSummary,
  RoundSummaryModal,
} from './RoundSummaryModal';

interface MultiplayerTableProps {
  roomState: ClientRoomState;
  connected: boolean;
  callout: string | null;
  error: string | null;
  seatBubbles: Record<number, ChatBubbleMessage>;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onOpenRules: () => void;
  onPlayCards: (cardIds: string[]) => void;
  onPassTurn: () => void;
  onStartNextRound: () => void;
  onLeaveRoom: () => void;
  onSendChat: (text: string) => void;
  onClearError: () => void;
}

const QUICK_REACTIONS = ['Chặt nè!', 'Hay quá!', 'Lên bài đi!', 'Đỏ thế!'];

export const MultiplayerTable: React.FC<MultiplayerTableProps> = ({
  roomState,
  connected,
  callout,
  error,
  seatBubbles,
  soundEnabled,
  onToggleSound,
  onOpenRules,
  onPlayCards,
  onPassTurn,
  onStartNextRound,
  onLeaveRoom,
  onSendChat,
  onClearError,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [hintedIds, setHintedIds] = useState<Set<string>>(new Set());
  const [hintIndex, setHintIndex] = useState(0);
  const [smartSortMode, setSmartSortMode] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const mySeat = roomState.seats[roomState.mySeatIndex];
  const isHost = roomState.mySeatIndex === roomState.hostSeatIndex;
  const isMyTurn =
    roomState.phase === 'PLAYING' &&
    roomState.currentTurn === roomState.mySeatIndex;
  const canPass = isMyTurn && roomState.lastPlay !== null;

  const displayedHand = useMemo(() => {
    return smartSortMode
      ? sortCardsSmart(roomState.myHand)
      : sortCardsByValue(roomState.myHand);
  }, [roomState.myHand, smartSortMode]);

  useEffect(() => {
    const handIds = new Set(roomState.myHand.map((c) => c.id));
    setSelectedIds((prev) => {
      const next = new Set<string>();
      for (const id of prev) {
        if (handIds.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
    setHintedIds(new Set());
    setHintIndex(0);
  }, [roomState.myHand]);

  const selectedCards = useMemo(
    () => displayedHand.filter((c) => selectedIds.has(c.id)),
    [displayedHand, selectedIds]
  );

  const selectedCombo = useMemo(
    () => analyzeCombo(selectedCards),
    [selectedCards]
  );

  const validationState = useMemo(() => {
    if (!isMyTurn) return { valid: false, reason: '' };
    if (selectedCards.length === 0) {
      return { valid: false, reason: 'Chọn bài để đánh' };
    }
    if (!selectedCombo) {
      return { valid: false, reason: 'Bộ bài không hợp lệ' };
    }
    if (
      roomState.mustInclude3Spade &&
      roomState.myHand.some((c) => c.value === 0) &&
      !selectedCards.some((c) => c.value === 0)
    ) {
      return { valid: false, reason: 'Lượt đầu phải có 3♠' };
    }
    if (
      roomState.lastPlay &&
      !canBeat(selectedCombo, roomState.lastPlay.combo)
    ) {
      return { valid: false, reason: 'Không chặt được bài trên bàn' };
    }
    return { valid: true, reason: `Đánh ${selectedCombo.label}` };
  }, [
    isMyTurn,
    roomState.lastPlay,
    roomState.mustInclude3Spade,
    roomState.myHand,
    selectedCards,
    selectedCombo,
  ]);

  const toggleCard = (id: string) => {
    if (roomState.phase !== 'PLAYING') return;
    soundFX.playSelect();
    onClearError();
    setHintedIds(new Set());
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleHint = useCallback(() => {
    if (!isMyTurn) return;
    const must3 =
      roomState.mustInclude3Spade && roomState.myHand.some((c) => c.value === 0)
        ? 0
        : undefined;
    const allValid = findAllValidPlays(
      displayedHand,
      roomState.lastPlay ? roomState.lastPlay.combo : null,
      must3
    );
    if (allValid.length === 0) {
      soundFX.playPass();
      return;
    }
    const sorted = [...allValid].sort((a, b) => {
      if (a.cards.length !== b.cards.length && !roomState.lastPlay) {
        return b.cards.length - a.cards.length;
      }
      return a.topValue - b.topValue;
    });
    const chosen = sorted[hintIndex % sorted.length];
    const ids = new Set(chosen.cards.map((c) => c.id));
    setSelectedIds(ids);
    setHintedIds(ids);
    setHintIndex((i) => i + 1);
    soundFX.playSelect();
  }, [
    displayedHand,
    hintIndex,
    isMyTurn,
    roomState.lastPlay,
    roomState.mustInclude3Spade,
    roomState.myHand,
  ]);

  const handlePlay = useCallback(() => {
    if (!validationState.valid) return;
    onPlayCards(selectedCards.map((c) => c.id));
  }, [onPlayCards, selectedCards, validationState.valid]);

  useEffect(() => {
    if (roomState.phase !== 'PLAYING') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'Enter' && validationState.valid) {
        e.preventDefault();
        handlePlay();
      } else if (e.key.toLowerCase() === 'p' && canPass) {
        e.preventDefault();
        onPassTurn();
      } else if (e.key.toLowerCase() === 'h' && isMyTurn) {
        e.preventDefault();
        handleHint();
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSmartSortMode((m) => !m);
      } else if (e.key === 'Escape') {
        setSelectedIds(new Set());
        setHintedIds(new Set());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canPass,
    handleHint,
    handlePlay,
    isMyTurn,
    onPassTurn,
    roomState.phase,
    validationState.valid,
  ]);

  const westSeat = roomState.seats[(roomState.mySeatIndex + 1) % 4];
  const northSeat = roomState.seats[(roomState.mySeatIndex + 2) % 4];
  const eastSeat = roomState.seats[(roomState.mySeatIndex + 3) % 4];

  const renderSeat = (
    seat: typeof westSeat,
    orientation: 'west' | 'north' | 'east' | 'mobile-strip'
  ) => {
    if (!seat.occupied) {
      return (
        <div className="px-2.5 py-2 rounded-2xl border border-dashed border-pink-400/25 bg-[#1d0714]/40 text-[11px] text-pink-200/45 text-center">
          Ghế trống
        </div>
      );
    }
    return (
      <OpponentSeat
        player={{
          id: seat.seatIndex,
          name: seat.name,
          avatarUrl: seat.avatarUrl,
          initials: seat.initials,
          isHuman: seat.isHuman,
        }}
        xu={seat.xu}
        cardCount={seat.cardCount}
        isActiveTurn={
          roomState.phase === 'PLAYING' &&
          roomState.currentTurn === seat.seatIndex
        }
        hasPassed={seat.hasPassed}
        finishRank={seat.finishRank}
        lastActionText={seat.lastActionText}
        orientation={orientation}
        chatBubble={seatBubbles[seat.seatIndex]?.text ?? null}
        isDisconnected={seat.isHuman && !seat.isConnected}
      />
    );
  };

  const summaryItems: PlayerRoundSummary[] = useMemo(() => {
    return roomState.roundSummaries.map((item) => ({
      player: {
        id: item.seatIndex,
        name:
          item.seatIndex === roomState.mySeatIndex
            ? `${item.name} (Bạn)`
            : item.name,
        avatarUrl: roomState.seats[item.seatIndex]?.avatarUrl ?? '',
        initials: roomState.seats[item.seatIndex]?.initials ?? 'P',
        isHuman: item.seatIndex === roomState.mySeatIndex,
      },
      rank: item.rank,
      remainingCards: item.remainingCards,
      netChange: item.netChange,
      notes: item.notes,
      newBalance: item.newBalance,
    }));
  }, [roomState.mySeatIndex, roomState.roundSummaries, roomState.seats]);

  const copyRoomCode = async () => {
    try {
      await navigator.clipboard.writeText(roomState.roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // ignore
    }
  };

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    onSendChat(chatText);
    setChatText('');
    setChatOpen(false);
  };

  const myBubble = seatBubbles[roomState.mySeatIndex]?.text ?? null;

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden velvet-pink-table text-pink-50 flex flex-col select-none">
      {/* Compact Mobile-First Top Bar */}
      <header className="relative z-20 flex items-center justify-between gap-3 px-3 sm:px-6 py-2.5 border-b border-pink-400/20 bg-[#220817]/90 backdrop-blur-md shrink-0">
        <span className="font-display text-base sm:text-lg font-bold tracking-tight text-pink-200 whitespace-nowrap shrink-0">
          Kim Chi Tiến Lên
        </span>

        <nav className="flex items-center gap-2 sm:gap-5 text-xs sm:text-sm text-pink-100/85">
          <button
            type="button"
            onClick={copyRoomCode}
            className="hover:text-pink-200 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 min-h-[38px] font-mono px-1.5"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{copiedCode ? 'Đã chép' : roomState.roomCode}</span>
          </button>
          <button
            type="button"
            onClick={onOpenRules}
            aria-label="Luật chơi"
            className="hover:text-pink-200 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-1.5"
          >
            <BookOpen className="w-4 h-4" />
            <span className="hidden sm:inline">Luật chơi</span>
          </button>
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
            className="hover:text-pink-200 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-1.5"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4 text-pink-300/40" />
            )}
          </button>
        </nav>

        <button
          type="button"
          onClick={onLeaveRoom}
          className="px-3 py-1.5 text-xs sm:text-sm font-medium rounded-xl border border-pink-400/35 text-pink-100 hover:bg-pink-900/50 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
        >
          Rời phòng
        </button>
      </header>

      {/* Quiet Table Metadata */}
      <div className="relative z-10 flex items-center justify-center gap-2 pt-1.5 px-4 text-[11px] sm:text-xs text-pink-200/80 shrink-0">
        <span>{roomState.mode === 'MIEN_NAM' ? 'Miền Nam Chuẩn' : 'Đếm Lá'}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">Ván {roomState.roundNumber}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">
          Cược {formatVND(roomState.bet)}
        </span>
        {!connected && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-pink-300">Đang kết nối lại...</span>
          </>
        )}
      </div>

      {/* Main Arena */}
      <main className="relative z-10 flex-1 flex flex-col justify-between px-2.5 sm:px-6 pb-safe min-h-0">
        {/* Mobile (< md): Top 3-column Opponent Strip */}
        <div className="grid grid-cols-3 gap-1.5 pt-1.5 md:hidden shrink-0">
          {renderSeat(westSeat, 'mobile-strip')}
          {renderSeat(northSeat, 'mobile-strip')}
          {renderSeat(eastSeat, 'mobile-strip')}
        </div>

        {/* Desktop (md+): Top Seat */}
        <div className="hidden md:flex justify-center pt-2 shrink-0">
          {renderSeat(northSeat, 'north')}
        </div>

        {/* Middle Row: Battle Zone (+ West/East on md+) */}
        <div className="flex-1 grid grid-cols-12 items-center gap-2 min-h-0 my-1">
          <div className="hidden md:flex md:col-span-2 justify-start">
            {renderSeat(westSeat, 'west')}
          </div>

          <div className="col-span-12 md:col-span-8 flex flex-col items-center justify-center relative min-h-[120px] sm:min-h-[180px]">
            {(callout || error) && (
              <div
                className={`animate-callout-pop absolute -top-1 sm:top-0 z-30 px-3.5 py-1.5 rounded-xl font-semibold text-xs sm:text-sm shadow-xl whitespace-nowrap max-w-[92vw] truncate ${
                  error ? 'bg-rose-600 text-white' : 'bg-pink-500 text-white'
                }`}
              >
                {error || callout}
              </div>
            )}

            {roomState.previousPlay && roomState.lastPlay && (
              <div className="flex items-center -space-x-6 sm:-space-x-8 opacity-35 scale-75 -mb-9 pointer-events-none">
                {roomState.previousPlay.combo.cards.map((c) => (
                  <PlayingCard key={`prev-${c.id}`} card={c} size="md" />
                ))}
              </div>
            )}

            {roomState.lastPlay ? (
              <div
                key={roomState.lastPlay.combo.cards.map((c) => c.id).join('-')}
                className="animate-card-enter flex flex-col items-center gap-1.5 sm:gap-2 z-10"
              >
                <div className="flex items-center justify-center -space-x-5 sm:-space-x-7">
                  {roomState.lastPlay.combo.cards.map((card, i) => (
                    <PlayingCard
                      key={card.id}
                      card={card}
                      size="md"
                      style={{
                        transform: `rotate(${(i - (roomState.lastPlay!.combo.cards.length - 1) / 2) * 2.5}deg)`,
                      }}
                    />
                  ))}
                </div>
                <div className="text-xs text-pink-100 bg-[#1d0714]/85 px-3 py-1 rounded-lg border border-pink-400/25">
                  <span className="font-semibold text-pink-300">
                    {roomState.seats[roomState.lastPlay.seatIndex]?.name}
                  </span>{' '}
                  · {roomState.lastPlay.combo.label}
                </div>
              </div>
            ) : (
              <div className="text-center px-4 py-5 rounded-2xl border border-dashed border-pink-400/30 bg-[#1d0714]/40">
                <p className="text-xs sm:text-sm text-pink-100/80 font-medium">
                  {isMyTurn
                    ? 'Vòng mới — Hãy đánh bộ bài bất kỳ'
                    : `Vòng mới — ${roomState.seats[roomState.currentTurn]?.name ?? ''} đang đi bài`}
                </p>
              </div>
            )}
          </div>

          <div className="hidden md:flex md:col-span-2 justify-end">
            {renderSeat(eastSeat, 'east')}
          </div>
        </div>

        {/* Bottom Player Thumb Zone */}
        <section className="relative flex flex-col items-center gap-2 shrink-0">
          {myBubble && (
            <div className="animate-callout-pop -mt-7 px-3 py-1 rounded-xl bg-pink-50 text-[#260618] text-xs font-medium shadow-lg">
              {mySeat.name}: {myBubble}
            </div>
          )}

          {/* Quick Chat Drawer */}
          {chatOpen && (
            <div className="w-full max-w-2xl rounded-2xl bg-[#2a0a1d]/95 border border-pink-400/30 p-2.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shadow-xl">
              <div className="flex items-center gap-1.5 flex-wrap">
                {QUICK_REACTIONS.map((txt) => (
                  <button
                    key={txt}
                    type="button"
                    onClick={() => {
                      onSendChat(txt);
                      setChatOpen(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#3c102a] hover:bg-pink-500 text-xs text-pink-100 hover:text-white border border-pink-400/25 whitespace-nowrap min-h-[36px]"
                  >
                    {txt}
                  </button>
                ))}
              </div>
              <form
                onSubmit={submitChat}
                className="flex-1 flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  maxLength={100}
                  placeholder="Nhắn nhanh..."
                  className="flex-1 px-3 py-2 rounded-lg bg-[#1a0612] border border-pink-400/30 text-xs text-pink-50 focus:outline-none focus:border-pink-400 min-h-[38px]"
                />
                <button
                  type="submit"
                  aria-label="Gửi"
                  className="p-2 rounded-lg bg-pink-500 text-white hover:bg-pink-400 min-w-[38px] min-h-[38px] flex items-center justify-center"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          )}

          {/* Player Info + Thumb Action Bar */}
          <div className="w-full max-w-4xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[#26091a]/92 border border-pink-400/25">
            <div className="flex items-center justify-between sm:justify-start gap-3">
              <div
                className={`px-3 py-1 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
                  isMyTurn
                    ? 'bg-pink-500 text-white border-pink-300'
                    : 'bg-[#360e26] text-pink-100 border-pink-400/25'
                }`}
              >
                {mySeat.finishRank
                  ? `${mySeat.name} · Hạng ${mySeat.finishRank}`
                  : isMyTurn
                    ? 'Đến lượt bạn'
                    : mySeat.hasPassed
                      ? 'Bỏ lượt'
                      : 'Đang chờ'}
              </div>
              <div className="text-xs sm:text-sm">
                <span className="font-mono tabular-nums font-semibold text-pink-300">
                  {formatVND(mySeat.xu)}
                </span>
                <span className="text-pink-200/40 mx-1.5">·</span>
                <span className="font-mono tabular-nums text-pink-100/80">
                  {displayedHand.length} lá
                </span>
              </div>
            </div>

            {/* Action Buttons (Mobile grid, Desktop flex) */}
            <div className="grid grid-cols-4 sm:flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setChatOpen((o) => !o)}
                aria-label="Nhắn tin bàn"
                className="inline-flex items-center justify-center gap-1 px-2 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#360e26] text-pink-100 hover:bg-pink-900/70 border border-pink-400/25 transition-colors whitespace-nowrap min-h-[44px]"
              >
                <MessageSquare className="w-4 h-4" />
                <span className="hidden sm:inline">Nhắn</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundFX.playSelect();
                  setSmartSortMode((m) => !m);
                }}
                className="inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#360e26] text-pink-100 hover:bg-pink-900/70 border border-pink-400/25 transition-colors whitespace-nowrap min-h-[44px]"
              >
                <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
                <span>{smartSortMode ? 'Theo số' : 'Xếp bộ'}</span>
              </button>

              <button
                type="button"
                onClick={handleHint}
                disabled={!isMyTurn}
                className="inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#360e26] text-pink-200 hover:bg-pink-900/70 border border-pink-400/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[44px]"
              >
                <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                <span>Gợi ý</span>
              </button>

              <button
                type="button"
                onClick={onPassTurn}
                disabled={!canPass}
                className="inline-flex items-center justify-center gap-1 px-2 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#3d172c] text-pink-100 hover:bg-[#521e3b] border border-pink-400/25 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[44px]"
              >
                <SkipForward className="w-3.5 h-3.5 shrink-0" />
                <span>Bỏ lượt</span>
              </button>

              <button
                type="button"
                onClick={handlePlay}
                disabled={!validationState.valid}
                className="col-span-4 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-pink-500 text-white hover:bg-pink-400 disabled:bg-[#3d1b2f] disabled:text-pink-200/45 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[46px] sm:min-h-[44px]"
              >
                <span className="truncate max-w-[240px]">
                  {validationState.valid
                    ? validationState.reason
                    : selectedCards.length > 0
                      ? validationState.reason
                      : 'Đánh bài'}
                </span>
              </button>
            </div>
          </div>

          {/* Mobile-Friendly 2-Row Wrap Hand (< sm) / Single Sweeping Fan (sm+) */}
          <div className="w-full flex justify-center pt-2 pb-1">
            {displayedHand.length > 0 ? (
              <div className="flex flex-wrap sm:flex-nowrap items-end justify-center gap-y-1.5 -space-x-2.5 sm:-space-x-6 md:-space-x-5 px-2 max-w-full">
                {displayedHand.map((card) => (
                  <PlayingCard
                    key={card.id}
                    card={card}
                    size="lg"
                    interactive
                    selected={selectedIds.has(card.id)}
                    hinted={hintedIds.has(card.id)}
                    onClick={() => toggleCard(card.id)}
                  />
                ))}
              </div>
            ) : (
              <div className="h-[88px] flex items-center text-sm text-pink-200/80 text-center px-4">
                Bạn đã đánh hết bài — Đang chờ các người chơi còn lại kết thúc ván.
              </div>
            )}
          </div>
        </section>
      </main>

      <RoundSummaryModal
        isOpen={roomState.phase === 'ROUND_SUMMARY'}
        roundNumber={roomState.roundNumber}
        mode={roomState.mode}
        instantWinReason={roomState.instantWinReason}
        summaries={summaryItems}
        onNextRound={onStartNextRound}
        onReturnMenu={onLeaveRoom}
        canStartNextRound={isHost}
        returnLabel="Rời phòng"
      />
    </div>
  );
};
