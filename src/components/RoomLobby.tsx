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
import type { GameMode } from '../game/tienLenEngine';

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
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#071811] text-stone-100 flex flex-col">
      {/* Felt backdrop */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <img
          src="/src/assets/images/tien_len_felt_table_1797393936647.jpg"
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_rgba(16,68,45,0.4)_0%,_rgba(5,17,12,0.92)_100%)]" />
      </div>

      {/* Top Bar */}
      <header className="relative z-10 flex items-center justify-between gap-8 px-6 sm:px-10 py-4 border-b border-emerald-900/60 bg-[#071912]/85 backdrop-blur-sm">
        <span className="font-display text-xl font-bold tracking-tight text-amber-200 whitespace-nowrap shrink-0">
          Tiến Lên Quán
        </span>

        <nav className="flex items-center gap-6 text-sm text-stone-300">
          <button
            type="button"
            onClick={onOpenRules}
            className="hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
          >
            Luật chơi
          </button>
          <span className="hidden sm:inline text-stone-400 whitespace-nowrap shrink-0">
            Phòng {roomState.roomCode}
          </span>
        </nav>

        <button
          type="button"
          onClick={onLeaveRoom}
          className="px-4 py-2 text-sm font-medium rounded-lg border border-emerald-700/80 text-stone-200 hover:bg-emerald-900/60 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        >
          Rời phòng
        </button>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-8 py-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left: Room Code & 4 Seats */}
          <div className="lg:col-span-7 rounded-2xl bg-[#0b2319]/92 border border-emerald-800/70 p-6 sm:p-7 flex flex-col justify-between shadow-2xl space-y-6">
            <div>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-stone-400">
                    Phòng chờ trực tuyến · {humanCount} người thật
                    {!connected ? ' · Đang kết nối lại...' : ''}
                  </p>
                  <div className="flex items-center gap-3 mt-1">
                    <h1 className="font-mono tabular-nums text-3xl sm:text-4xl font-bold tracking-widest text-amber-300">
                      {roomState.roomCode}
                    </h1>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={copyCode}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#071811] border border-emerald-800/80 text-stone-200 hover:border-amber-400/70 transition-colors min-h-[40px]"
                  >
                    {copiedCode ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedCode ? 'Đã chép mã' : 'Chép mã'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={copyLink}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-amber-400 text-stone-950 hover:bg-amber-300 transition-colors min-h-[40px]"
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

              <p className="text-xs sm:text-sm text-stone-300 mt-2">
                Gửi mã phòng hoặc link mời cho bạn bè để cùng vào bàn. Nếu chưa đủ 4
                người, bạn có thể bật chế độ bù AI vào ghế trống.
              </p>

              {error && (
                <div className="mt-3 px-3.5 py-2.5 rounded-lg bg-rose-950/70 border border-rose-700/70 text-xs sm:text-sm text-rose-200">
                  {error}
                </div>
              )}

              {/* 4 Seats Grid */}
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {roomState.seats.map((seat) => {
                  const isMe = seat.seatIndex === roomState.mySeatIndex;
                  return (
                    <div
                      key={seat.seatIndex}
                      className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border ${
                        seat.occupied
                          ? isMe
                            ? 'bg-emerald-950/80 border-amber-400/70'
                            : 'bg-[#081a13] border-emerald-800/70'
                          : 'bg-[#071610]/60 border-dashed border-emerald-900/80'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full overflow-hidden border border-amber-200/25 bg-emerald-900/70 flex items-center justify-center shrink-0">
                          {seat.occupied && seat.avatarUrl ? (
                            <img
                              src={seat.avatarUrl}
                              alt={seat.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-xs font-bold text-amber-200">
                              {seat.occupied ? seat.initials : seat.seatIndex + 1}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-stone-100 truncate">
                            {seat.occupied ? seat.name : 'Ghế trống'}
                            {isMe ? ' (Bạn)' : ''}
                          </div>
                          <div className="text-xs text-stone-400">
                            {!seat.occupied
                              ? 'Đang chờ bạn bè vào...'
                              : seat.isHuman
                                ? seat.isHost
                                  ? 'Chủ phòng'
                                  : seat.isConnected
                                    ? 'Người chơi'
                                    : 'Mất kết nối tạm thời'
                                : 'Máy tự động (AI)'}
                          </div>
                        </div>
                      </div>

                      {seat.occupied && (
                        <span className="font-mono tabular-nums text-xs text-amber-300 shrink-0">
                          {seat.xu.toLocaleString('vi-VN')} xu
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Host Controls */}
            <div className="pt-5 border-t border-emerald-900/60 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <span className="block text-xs text-stone-400">Thể thức</span>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#071811] border border-emerald-900/70">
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
                        className={`py-1.5 px-2 rounded text-xs font-medium transition-colors disabled:cursor-default ${
                          roomState.mode === val
                            ? 'bg-emerald-800 text-amber-100'
                            : 'text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs text-stone-400">Mức cược</span>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#071811] border border-emerald-900/70">
                    {[100, 500, 1000].map((val) => (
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
                        className={`py-1.5 px-1.5 rounded text-xs font-mono tabular-nums font-medium transition-colors disabled:cursor-default ${
                          roomState.bet === val
                            ? 'bg-emerald-800 text-amber-100'
                            : 'text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs text-stone-400">
                    Ghế trống
                  </span>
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
                    className={`w-full py-2 px-3 rounded-lg text-xs font-medium border transition-colors disabled:cursor-default ${
                      roomState.fillWithAI
                        ? 'bg-emerald-900/70 border-emerald-600/70 text-emerald-100'
                        : 'bg-[#071811] border-emerald-900/70 text-stone-400'
                    }`}
                  >
                    {roomState.fillWithAI ? 'Bù AI đủ 4 tay' : 'Chỉ người thật'}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-stone-400">
                  <Users className="w-4 h-4" />
                  <span>
                    {occupiedCount}/4 ghế sẵn sàng
                  </span>
                </div>

                {isHost ? (
                  <button
                    type="button"
                    disabled={!canStart}
                    onClick={onStartGame}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-amber-400 text-stone-950 font-semibold text-sm sm:text-base hover:bg-amber-300 disabled:bg-stone-700 disabled:text-stone-400 disabled:cursor-not-allowed transition-colors min-h-[46px]"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Bắt đầu ván bài</span>
                  </button>
                ) : (
                  <span className="text-sm text-amber-200/90 font-medium">
                    Đang chờ chủ phòng chia bài...
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Room Chat */}
          <div className="lg:col-span-5 rounded-2xl bg-[#0b2319]/92 border border-emerald-800/70 p-6 flex flex-col justify-between shadow-2xl min-h-[340px]">
            <div>
              <h2 className="font-display text-lg font-bold text-amber-200">
                Trò chuyện trong phòng
              </h2>
              <p className="text-xs text-stone-400 mt-0.5">
                Nhắn tin rủ bạn bè sẵn sàng trước khi chia bài
              </p>
            </div>

            <div className="flex-1 my-4 overflow-y-auto max-h-[260px] space-y-2 pr-1">
              {chatHistory.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-stone-500 py-10">
                  Chưa có tin nhắn nào.
                </div>
              ) : (
                chatHistory.map((m) => (
                  <div
                    key={m.id}
                    className="text-xs sm:text-sm bg-[#071811]/80 border border-emerald-900/60 rounded-lg px-3 py-2"
                  >
                    <span className="font-semibold text-amber-200">
                      {m.senderName}:{' '}
                    </span>
                    <span className="text-stone-200">{m.text}</span>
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
                className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#071811] border border-emerald-800/80 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                aria-label="Gửi tin nhắn"
                className="p-2.5 rounded-lg bg-amber-400 text-stone-950 hover:bg-amber-300 transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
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
