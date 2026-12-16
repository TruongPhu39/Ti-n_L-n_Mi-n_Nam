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
  const [feltFailed, setFeltFailed] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const mySeat = roomState.seats[roomState.mySeatIndex];
  const isHost = roomState.mySeatIndex === roomState.hostSeatIndex;
  const isMyTurn =
    roomState.phase === 'PLAYING' &&
    roomState.currentTurn === roomState.mySeatIndex;
  const canPass = isMyTurn && roomState.lastPlay !== null;

  // Sort displayed hand according to player preference
  const displayedHand = useMemo(() => {
    return smartSortMode
      ? sortCardsSmart(roomState.myHand)
      : sortCardsByValue(roomState.myHand);
  }, [roomState.myHand, smartSortMode]);

  // Prune selectedIds if cards were played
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

  // Keyboard shortcuts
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

  // Relative seats: West (+1), North (+2), East (+3)
  const westSeat = roomState.seats[(roomState.mySeatIndex + 1) % 4];
  const northSeat = roomState.seats[(roomState.mySeatIndex + 2) % 4];
  const eastSeat = roomState.seats[(roomState.mySeatIndex + 3) % 4];

  const renderSeat = (
    seat: typeof westSeat,
    orientation: 'west' | 'north' | 'east'
  ) => {
    if (!seat.occupied) {
      return (
        <div className="px-3 py-2 rounded-xl border border-dashed border-emerald-900/60 bg-[#071811]/40 text-xs text-stone-500">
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
    <div className="relative h-screen w-full overflow-hidden bg-[#06150f] text-stone-100 flex flex-col select-none">
      {/* Felt Table Background */}
      <div className="absolute inset-0 z-0 pointer-events-none">
        {!feltFailed ? (
          <img
            src="/src/assets/images/tien_len_felt_table_1797393936647.jpg"
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setFeltFailed(true)}
            className="w-full h-full object-cover opacity-70"
          />
        ) : null}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(16,74,48,0.35)_0%,_rgba(4,16,11,0.88)_100%)]" />
      </div>

      {/* Top Bar Contract (3 zones) */}
      <header className="relative z-20 flex items-center justify-between gap-8 px-4 sm:px-8 py-3 border-b border-emerald-900/70 bg-[#071811]/85 backdrop-blur-sm shrink-0">
        <span className="font-display text-lg font-bold tracking-tight text-amber-200 whitespace-nowrap shrink-0">
          Tiến Lên Quán
        </span>

        <nav className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm text-stone-300">
          <button
            type="button"
            onClick={copyRoomCode}
            className="hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[36px] font-mono"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{copiedCode ? 'Đã chép' : `Phòng ${roomState.roomCode}`}</span>
          </button>
          <button
            type="button"
            onClick={onOpenRules}
            className="hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[36px]"
          >
            <BookOpen className="w-4 h-4" />
            <span className="hidden sm:inline">Luật chơi</span>
          </button>
          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
            className="hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[36px]"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4 text-stone-500" />
            )}
            <span className="hidden sm:inline">
              {soundEnabled ? 'Âm thanh' : 'Tắt tiếng'}
            </span>
          </button>
        </nav>

        <button
          type="button"
          onClick={onLeaveRoom}
          className="px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg border border-emerald-700/80 text-stone-200 hover:bg-emerald-900/60 transition-colors whitespace-nowrap shrink-0 min-h-[36px]"
        >
          Rời phòng
        </button>
      </header>

      {/* Quiet Table Metadata */}
      <div className="relative z-10 flex items-center justify-center gap-2 pt-2 px-4 text-xs text-stone-300/85 shrink-0">
        <span>{roomState.mode === 'MIEN_NAM' ? 'Miền Nam Chuẩn' : 'Đếm Lá'}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">Ván {roomState.roundNumber}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">
          Cược {roomState.bet.toLocaleString('vi-VN')} xu
        </span>
        {!connected && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-amber-300">Đang kết nối lại...</span>
          </>
        )}
      </div>

      {/* Main Felt Arena */}
      <main className="relative z-10 flex-1 flex flex-col justify-between px-3 sm:px-6 pb-3 sm:pb-5 min-h-0">
        {/* Top Seat */}
        <div className="flex justify-center pt-1 sm:pt-2 shrink-0">
          {renderSeat(northSeat, 'north')}
        </div>

        {/* Middle Row */}
        <div className="flex-1 grid grid-cols-12 items-center gap-2 min-h-0 my-1">
          <div className="col-span-3 sm:col-span-2 flex justify-start">
            {renderSeat(westSeat, 'west')}
          </div>

          <div className="col-span-6 sm:col-span-8 flex flex-col items-center justify-center relative min-h-[150px] sm:min-h-[200px]">
            {(callout || error) && (
              <div
                className={`animate-callout-pop absolute -top-2 sm:top-0 z-30 px-4 py-1.5 rounded-lg font-semibold text-xs sm:text-sm shadow-xl whitespace-nowrap ${
                  error
                    ? 'bg-rose-500 text-white'
                    : 'bg-amber-400 text-stone-950'
                }`}
              >
                {error || callout}
              </div>
            )}

            {roomState.previousPlay && roomState.lastPlay && (
              <div className="flex items-center -space-x-8 opacity-35 scale-75 -mb-10 pointer-events-none">
                {roomState.previousPlay.combo.cards.map((c) => (
                  <PlayingCard key={`prev-${c.id}`} card={c} size="md" />
                ))}
              </div>
            )}

            {roomState.lastPlay ? (
              <div
                key={roomState.lastPlay.combo.cards.map((c) => c.id).join('-')}
                className="animate-card-enter flex flex-col items-center gap-2 z-10"
              >
                <div className="flex items-center justify-center -space-x-6 sm:-space-x-7">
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
                <div className="text-xs text-stone-200/90 bg-[#071811]/80 px-3 py-1 rounded-md border border-emerald-800/50">
                  <span className="font-semibold text-amber-200">
                    {roomState.seats[roomState.lastPlay.seatIndex]?.name}
                  </span>{' '}
                  · {roomState.lastPlay.combo.label}
                </div>
              </div>
            ) : (
              <div className="text-center px-4 py-6 rounded-2xl border border-dashed border-emerald-700/45 bg-[#071a12]/35">
                <p className="text-xs sm:text-sm text-emerald-100/75 font-medium">
                  {isMyTurn
                    ? 'Vòng mới — Hãy đánh bộ bài bất kỳ'
                    : `Vòng mới — ${roomState.seats[roomState.currentTurn]?.name ?? ''} đang đi bài`}
                </p>
              </div>
            )}
          </div>

          <div className="col-span-3 sm:col-span-2 flex justify-end">
            {renderSeat(eastSeat, 'east')}
          </div>
        </div>

        {/* Bottom Player Zone */}
        <section className="relative flex flex-col items-center gap-2.5 sm:gap-3 shrink-0">
          {myBubble && (
            <div className="animate-callout-pop -mt-8 px-3 py-1 rounded-lg bg-stone-100 text-stone-900 text-xs font-medium shadow-lg">
              {mySeat.name}: {myBubble}
            </div>
          )}

          {/* Quick Chat Drawer */}
          {chatOpen && (
            <div className="w-full max-w-2xl rounded-xl bg-[#081c14]/95 border border-emerald-700/70 p-2.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shadow-xl">
              <div className="flex items-center gap-1.5 flex-wrap">
                {QUICK_REACTIONS.map((txt) => (
                  <button
                    key={txt}
                    type="button"
                    onClick={() => {
                      onSendChat(txt);
                      setChatOpen(false);
                    }}
                    className="px-2.5 py-1.5 rounded-md bg-[#0e2a1f] hover:bg-emerald-800 text-xs text-stone-200 border border-emerald-800/70 whitespace-nowrap"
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
                  className="flex-1 px-2.5 py-1.5 rounded-md bg-[#06140e] border border-emerald-800/80 text-xs text-stone-100 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  aria-label="Gửi"
                  className="p-1.5 rounded-md bg-amber-400 text-stone-950 hover:bg-amber-300"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          )}

          {/* Player Info + Controls */}
          <div className="w-full max-w-4xl flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#081c14]/90 border border-emerald-800/70">
            <div className="flex items-center gap-3">
              <div
                className={`px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-semibold transition-colors ${
                  isMyTurn
                    ? 'bg-amber-400 text-stone-950 border-amber-300'
                    : 'bg-[#0c261c] text-stone-200 border-emerald-800/70'
                }`}
              >
                {mySeat.finishRank
                  ? `${mySeat.name} · Hạng ${mySeat.finishRank}`
                  : isMyTurn
                    ? 'Đến lượt bạn'
                    : mySeat.hasPassed
                      ? `${mySeat.name} · Bỏ lượt`
                      : `${mySeat.name} · Đang chờ`}
              </div>
              <div className="text-xs sm:text-sm">
                <span className="font-mono tabular-nums font-semibold text-amber-300">
                  {mySeat.xu.toLocaleString('vi-VN')} xu
                </span>
                <span className="text-stone-400 mx-1.5">·</span>
                <span className="font-mono tabular-nums text-stone-300">
                  {displayedHand.length} lá
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setChatOpen((o) => !o)}
                aria-label="Nhắn tin bàn"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium bg-[#0e2a1f] text-stone-200 hover:bg-emerald-800/70 border border-emerald-800/70 transition-colors whitespace-nowrap min-h-[40px]"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Nhắn</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundFX.playSelect();
                  setSmartSortMode((m) => !m);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium bg-[#0e2a1f] text-stone-200 hover:bg-emerald-800/70 border border-emerald-800/70 transition-colors whitespace-nowrap min-h-[40px]"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>{smartSortMode ? 'Xếp theo số' : 'Xếp bộ'}</span>
              </button>

              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedIds(new Set());
                    setHintedIds(new Set());
                  }}
                  className="px-3 py-2 rounded-lg text-xs sm:text-sm font-medium bg-[#0e2a1f] text-stone-300 hover:text-white border border-emerald-800/70 transition-colors whitespace-nowrap min-h-[40px]"
                >
                  Bỏ chọn
                </button>
              )}

              <button
                type="button"
                onClick={handleHint}
                disabled={!isMyTurn}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium bg-[#0e2a1f] text-emerald-200 hover:bg-emerald-800/70 border border-emerald-700/60 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[40px]"
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span>Gợi ý</span>
              </button>

              <button
                type="button"
                onClick={onPassTurn}
                disabled={!canPass}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-stone-800 text-stone-200 hover:bg-stone-700 border border-stone-600/70 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[40px]"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Bỏ lượt</span>
              </button>

              <button
                type="button"
                onClick={handlePlay}
                disabled={!validationState.valid}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-amber-400 text-stone-950 hover:bg-amber-300 disabled:bg-stone-700 disabled:text-stone-400 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[40px]"
              >
                <span>
                  {validationState.valid
                    ? validationState.reason
                    : selectedCards.length > 0
                      ? validationState.reason
                      : 'Đánh bài'}
                </span>
              </button>
            </div>
          </div>

          {/* Player Card Hand */}
          <div className="w-full flex justify-center pt-5 pb-1 overflow-x-auto">
            {displayedHand.length > 0 ? (
              <div className="flex items-end justify-center -space-x-5 sm:-space-x-6 md:-space-x-5 px-4">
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
              <div className="h-[104px] flex items-center text-sm text-emerald-200/80">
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
