import React, { useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Play,
  Send,
  Users,
} from 'lucide-react';
import type {
  ChatBubbleMessage,
  ClientRoomState,
} from '../game/multiplayerTypes';
import { formatVND, GameMode } from '../game/tienLenEngine';

interface RoomLobbyProps {
  roomState: ClientRoomState;
  connected: boolean;
  error: string | null;
  chatHistory: ChatBubbleMessage[];
  onUpdateSettings: (params: {
    mode: GameMode;
    bet: number;
    fillWithAI: boolean;
  }) => void;
  onStartGame: () => void;
  onLeaveRoom: () => void;
  onSendChat: (text: string) => void;
  onOpenRules: () => void;
}

export const RoomLobby: React.FC<RoomLobbyProps> = ({
  roomState,
  connected,
  error,
  chatHistory,
  onUpdateSettings,
  onStartGame,
  onLeaveRoom,
  onSendChat,
  onOpenRules,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [chatInput, setChatInput] = useState('');

  const isHost = roomState.mySeatIndex === roomState.hostSeatIndex;
  const occupiedCount = roomState.seats.filter((s) => s.occupied).length;
  const humanCount = roomState.seats.filter((s) => s.isHuman).length;
  const canStart = isHost && occupiedCount >= 2;

  const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${roomState.roomCode}`;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomState.roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput);
    setChatInput('');
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden velvet-pink-table text-pink-50 flex flex-col">
      {/* Compact Mobile-First Top Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-4 px-4 sm:px-8 py-3 border-b border-pink-400/20 bg-[#220817]/90 backdrop-blur-md">
        <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-pink-200 whitespace-nowrap shrink-0">
          Kim Chi Tiến Lên
        </span>

        <nav className="flex items-center gap-4 text-xs sm:text-sm text-pink-100/80">
          <button
            type="button"
            onClick={onOpenRules}
            className="hover:text-pink-200 transition-colors whitespace-nowrap shrink-0 min-h-[40px] px-1"
          >
            Luật chơi
          </button>
          <span className="hidden sm:inline text-pink-200/60 whitespace-nowrap shrink-0">
            Phòng {roomState.roomCode}
          </span>
        </nav>

        <button
          type="button"
          onClick={onLeaveRoom}
          className="px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl border border-pink-400/35 text-pink-100 hover:bg-pink-900/50 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        >
          Rời phòng
        </button>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-8 py-6 sm:py-8 pb-safe">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
          {/* Left: Room Code & 4 Seats */}
          <div className="lg:col-span-7 rounded-3xl bg-[#2d0c20]/90 border border-pink-400/25 p-5 sm:p-7 flex flex-col justify-between shadow-2xl space-y-5">
            <div>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-pink-200/70">
                    Phòng chờ trực tuyến · {humanCount} người thật
                    {!connected ? ' · Đang kết nối lại...' : ''}
                  </p>
                  <h1 className="font-mono tabular-nums text-3xl sm:text-4xl font-bold tracking-widest text-pink-300 mt-1">
                    {roomState.roomCode}
                  </h1>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={copyCode}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-[#1d0714] border border-pink-400/30 text-pink-100 hover:border-pink-300 transition-colors min-h-[44px]"
                  >
                    {copiedCode ? (
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedCode ? 'Đã chép' : 'Chép mã'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={copyLink}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-pink-500 text-white hover:bg-pink-400 transition-colors min-h-[44px]"
                  >
                    {copiedLink ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedLink ? 'Đã chép link' : 'Chép link mời'}</span>
                  </button>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-pink-100/80 mt-2">
                Gửi mã phòng hoặc link mời cho bạn bè để cùng vào bàn. Nếu chưa đủ 4
                người, bạn có thể bật bù AI vào ghế trống.
              </p>

              {error && (
                <div className="mt-3 px-3.5 py-2.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-xs sm:text-sm text-rose-200">
                  {error}
                </div>
              )}

              {/* 4 Seats Grid */}
              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                {roomState.seats.map((seat) => {
                  const isMe = seat.seatIndex === roomState.mySeatIndex;
                  return (
                    <div
                      key={seat.seatIndex}
                      className={`flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl border ${
                        seat.occupied
                          ? isMe
                            ? 'bg-[#461230]/85 border-pink-400/70'
                            : 'bg-[#210817] border-pink-400/20'
                          : 'bg-[#1a0612]/60 border-dashed border-pink-400/25'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full overflow-hidden border border-pink-300/35 bg-[#3d102a] flex items-center justify-center shrink-0">
                          {seat.occupied && seat.avatarUrl ? (
                            <img
                              src={seat.avatarUrl}
                              alt={seat.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-xs font-bold text-pink-200">
                              {seat.occupied ? seat.initials : seat.seatIndex + 1}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-pink-50 truncate">
                            {seat.occupied ? seat.name : 'Ghế trống'}
                            {isMe ? ' (Bạn)' : ''}
                          </div>
                          <div className="text-xs text-pink-200/65">
                            {!seat.occupied
                              ? 'Đang chờ bạn bè vào...'
                              : seat.isHuman
                                ? seat.isHost
                                  ? 'Chủ phòng'
                                  : 'Người chơi'
                                : 'Máy tự động (AI)'}
                          </div>
                        </div>
                      </div>

                      {seat.occupied && (
                        <span className="font-mono tabular-nums text-xs text-pink-300 shrink-0">
                          {formatVND(seat.xu)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Host Controls */}
            <div className="pt-4 border-t border-pink-400/15 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <span className="block text-xs text-pink-200/70">Thể thức</span>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#1d0714] border border-pink-400/20">
                    {(
                      [
                        ['MIEN_NAM', 'Chuẩn'],
                        ['DEM_LA', 'Đếm lá'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        disabled={!isHost}
                        onClick={() =>
                          onUpdateSettings({
                            mode: val,
                            bet: roomState.bet,
                            fillWithAI: roomState.fillWithAI,
                          })
                        }
                        className={`py-2 px-2 rounded-lg text-xs font-medium transition-colors min-h-[38px] ${
                          roomState.mode === val
                            ? 'bg-pink-500 text-white'
                            : 'text-pink-200/70 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs text-pink-200/70">Mức cược / lá</span>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#1d0714] border border-pink-400/20">
                    {[1000, 5000, 10000].map((val) => (
                      <button
                        key={val}
                        type="button"
                        disabled={!isHost}
                        onClick={() =>
                          onUpdateSettings({
                            mode: roomState.mode,
                            bet: val,
                            fillWithAI: roomState.fillWithAI,
                          })
                        }
                        className={`py-2 px-1 rounded-lg text-[11px] font-mono tabular-nums font-medium transition-colors min-h-[38px] ${
                          roomState.bet === val
                            ? 'bg-pink-500 text-white'
                            : 'text-pink-200/70 hover:text-white'
                        }`}
                      >
                        {val / 1000}K
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs text-pink-200/70">Ghế trống</span>
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() =>
                      onUpdateSettings({
                        mode: roomState.mode,
                        bet: roomState.bet,
                        fillWithAI: !roomState.fillWithAI,
                      })
                    }
                    className={`w-full py-2 px-3 rounded-xl text-xs font-medium border transition-colors min-h-[46px] ${
                      roomState.fillWithAI
                        ? 'bg-pink-500/20 border-pink-400/60 text-pink-100'
                        : 'bg-[#1d0714] border-pink-400/20 text-pink-200/60'
                    }`}
                  >
                    {roomState.fillWithAI ? 'Bù AI đủ 4 tay' : 'Chỉ người thật'}
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-pink-200/75">
                  <Users className="w-4 h-4" />
                  <span>{occupiedCount}/4 ghế sẵn sàng</span>
                </div>

                {isHost ? (
                  <button
                    type="button"
                    disabled={!canStart}
                    onClick={onStartGame}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-pink-500 text-white font-semibold text-sm sm:text-base hover:bg-pink-400 disabled:bg-stone-700 disabled:text-stone-400 disabled:cursor-not-allowed transition-colors min-h-[48px]"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Bắt đầu ván bài</span>
                  </button>
                ) : (
                  <span className="text-sm text-pink-200 font-medium text-center">
                    Đang chờ chủ phòng chia bài...
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Room Chat */}
          <div className="lg:col-span-5 rounded-3xl bg-[#2d0c20]/90 border border-pink-400/25 p-5 sm:p-6 flex flex-col justify-between shadow-2xl min-h-[280px]">
            <div>
              <h2 className="font-display text-lg font-bold text-pink-200">
                Trò chuyện trong phòng
              </h2>
              <p className="text-xs text-pink-200/65 mt-0.5">
                Nhắn tin rủ bạn bè sẵn sàng trước khi chia bài
              </p>
            </div>

            <div className="flex-1 my-4 overflow-y-auto max-h-[220px] space-y-2 pr-1">
              {chatHistory.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-pink-200/45 py-8">
                  Chưa có tin nhắn nào.
                </div>
              ) : (
                chatHistory.map((m) => (
                  <div
                    key={m.id}
                    className="text-xs sm:text-sm bg-[#1d0714]/85 border border-pink-400/20 rounded-xl px-3 py-2"
                  >
                    <span className="font-semibold text-pink-300">
                      {m.senderName}:{' '}
                    </span>
                    <span className="text-pink-50">{m.text}</span>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={submitChat} className="flex items-center gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={100}
                placeholder="Nhắn tin cho cả bàn..."
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#1d0714] border border-pink-400/30 text-sm text-pink-50 placeholder:text-pink-200/40 focus:outline-none focus:border-pink-400 min-h-[44px]"
              />
              <button
                type="submit"
                aria-label="Gửi tin nhắn"
                className="p-2.5 rounded-xl bg-pink-500 text-white hover:bg-pink-400 transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};
