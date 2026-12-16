import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  analyzeCombo,
  calculateThoiPenalty,
  canBeat,
  Card,
  checkInstantWin,
  ComboInfo,
  createDeck,
  GameMode,
  getChopPenaltyMultiplier,
  isChopPlay,
  shuffleDeck,
  sortCardsByValue,
} from './src/game/tienLenEngine.ts';
import { chooseBestPlay } from './src/game/tienLenAI.ts';
import type {
  ClientRoomState,
  ClientToServerMessage,
  PublicSeatState,
  RoomPhase,
  RoomRoundSummaryItem,
  ServerToClientMessage,
} from './src/game/multiplayerTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AI_PRESETS = [
  {
    name: 'Minh Anh',
    avatarUrl: '/src/assets/images/avatar_minh_anh_1797393935979.jpg',
    initials: 'MA',
  },
  {
    name: 'Tuấn Kiệt',
    avatarUrl: '/src/assets/images/avatar_tuan_kiet_1797393937303.jpg',
    initials: 'TK',
  },
  {
    name: 'Chú Bảy',
    avatarUrl: '/src/assets/images/avatar_chu_bay_1797393937934.jpg',
    initials: 'CB',
  },
];

interface ServerSeat {
  seatIndex: number;
  occupied: boolean;
  isHuman: boolean;
  playerToken: string | null;
  name: string;
  avatarUrl: string;
  initials: string;
  xu: number;
  hand: Card[];
  hasPassed: boolean;
  finishRank: number | null;
  lastActionText: string | null;
  ws: WebSocket | null;
}

interface ServerRoom {
  roomCode: string;
  phase: RoomPhase;
  mode: GameMode;
  bet: number;
  fillWithAI: boolean;
  roundNumber: number;
  hostSeatIndex: number;
  seats: ServerSeat[];
  currentTurn: number;
  lastPlay: { seatIndex: number; combo: ComboInfo } | null;
  previousPlay: { seatIndex: number; combo: ComboInfo } | null;
  finishOrder: number[];
  mustInclude3Spade: boolean;
  lastWinnerSeat: number | null;
  midRoundChopNet: number[];
  chopNotes: string[][];
  instantWinReason: string | null;
  roundSummaries: RoomRoundSummaryItem[];
  aiTimer: NodeJS.Timeout | null;
  cleanupTimer: NodeJS.Timeout | null;
}

const rooms = new Map<string, ServerRoom>();
const socketMeta = new WeakMap<
  WebSocket,
  { roomCode: string; playerToken: string }
>();

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `TL${Math.floor(1000 + Math.random() * 8999)}`;
}

function createEmptySeats(): ServerSeat[] {
  return [0, 1, 2, 3].map((seatIndex) => ({
    seatIndex,
    occupied: false,
    isHuman: false,
    playerToken: null,
    name: `Ghế ${seatIndex + 1}`,
    avatarUrl: '',
    initials: `G${seatIndex + 1}`,
    xu: 20000,
    hand: [],
    hasPassed: false,
    finishRank: null,
    lastActionText: null,
    ws: null,
  }));
}

function sendToSocket(ws: WebSocket | null, payload: ServerToClientMessage) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function buildClientState(room: ServerRoom, mySeatIndex: number): ClientRoomState {
  const publicSeats: PublicSeatState[] = room.seats.map((s) => ({
    seatIndex: s.seatIndex,
    occupied: s.occupied,
    isHuman: s.isHuman,
    isHost: s.seatIndex === room.hostSeatIndex,
    isConnected: s.isHuman ? Boolean(s.ws && s.ws.readyState === WebSocket.OPEN) : true,
    name: s.name,
    avatarUrl: s.avatarUrl,
    initials: s.initials,
    xu: s.xu,
    cardCount: s.hand.length,
    hasPassed: s.hasPassed,
    finishRank: s.finishRank,
    lastActionText: s.lastActionText,
  }));

  return {
    roomCode: room.roomCode,
    phase: room.phase,
    mode: room.mode,
    bet: room.bet,
    fillWithAI: room.fillWithAI,
    roundNumber: room.roundNumber,
    hostSeatIndex: room.hostSeatIndex,
    mySeatIndex,
    myHand: room.seats[mySeatIndex]?.hand ?? [],
    seats: publicSeats,
    currentTurn: room.currentTurn,
    lastPlay: room.lastPlay,
    previousPlay: room.previousPlay,
    mustInclude3Spade: room.mustInclude3Spade,
    instantWinReason: room.instantWinReason,
    roundSummaries: room.roundSummaries,
  };
}

function broadcastRoomState(room: ServerRoom) {
  for (const seat of room.seats) {
    if (seat.isHuman && seat.ws) {
      sendToSocket(seat.ws, {
        type: 'room:state',
        state: buildClientState(room, seat.seatIndex),
      });
    }
  }
}

function broadcastRoomEvent(room: ServerRoom, payload: ServerToClientMessage) {
  for (const seat of room.seats) {
    if (seat.isHuman && seat.ws) {
      sendToSocket(seat.ws, payload);
    }
  }
}

function clearRoomTimers(room: ServerRoom) {
  if (room.aiTimer) {
    clearTimeout(room.aiTimer);
    room.aiTimer = null;
  }
  if (room.cleanupTimer) {
    clearTimeout(room.cleanupTimer);
    room.cleanupTimer = null;
  }
}

function scheduleCleanupIfEmpty(room: ServerRoom) {
  const anyConnectedHuman = room.seats.some(
    (s) => s.isHuman && s.ws && s.ws.readyState === WebSocket.OPEN
  );
  if (anyConnectedHuman) {
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }
    return;
  }
  if (!room.cleanupTimer) {
    room.cleanupTimer = setTimeout(() => {
      clearRoomTimers(room);
      rooms.delete(room.roomCode);
    }, 5 * 60 * 1000);
  }
}

function populateAISeatsForMatch(room: ServerRoom) {
  // Remove previous AI seats first if fillWithAI is false
  let aiPresetIdx = 0;
  for (const seat of room.seats) {
    if (!seat.isHuman) {
      if (room.fillWithAI) {
        const preset = AI_PRESETS[aiPresetIdx % AI_PRESETS.length];
        aiPresetIdx++;
        seat.occupied = true;
        seat.name = preset.name;
        seat.avatarUrl = preset.avatarUrl;
        seat.initials = preset.initials;
        if (seat.xu < room.bet) seat.xu = 20000;
      } else {
        seat.occupied = false;
        seat.name = `Ghế ${seat.seatIndex + 1}`;
        seat.avatarUrl = '';
        seat.initials = `G${seat.seatIndex + 1}`;
      }
      seat.hand = [];
      seat.hasPassed = false;
      seat.finishRank = null;
      seat.lastActionText = null;
    }
  }
}

function finalizeRoomRound(room: ServerRoom, instantReason: string | null) {
  if (room.aiTimer) {
    clearTimeout(room.aiTimer);
    room.aiTimer = null;
  }

  const occupiedSeats = room.seats.filter((s) => s.occupied);
  const fullRanking = [...room.finishOrder];

  const remainingSeats = occupiedSeats
    .filter((s) => !fullRanking.includes(s.seatIndex))
    .sort((a, b) => a.hand.length - b.hand.length)
    .map((s) => s.seatIndex);
  fullRanking.push(...remainingSeats);

  const winnerSeat = fullRanking[0];
  const netChanges = [0, 0, 0, 0];
  const notesBySeat: string[][] = [[], [], [], []];

  for (let i = 0; i < 4; i++) {
    netChanges[i] += room.midRoundChopNet[i];
    notesBySeat[i].push(...room.chopNotes[i]);
  }

  if (instantReason) {
    const mult = 4;
    for (const s of occupiedSeats) {
      if (s.seatIndex !== winnerSeat) {
        const penalty = room.bet * mult;
        netChanges[s.seatIndex] -= penalty;
        netChanges[winnerSeat] += penalty;
        notesBySeat[s.seatIndex].push(
          `Thua Tới Trắng (-${penalty.toLocaleString('vi-VN')})`
        );
      }
    }
    notesBySeat[winnerSeat].push(`Tới Trắng: ${instantReason}`);
  } else if (room.mode === 'DEM_LA') {
    for (const s of occupiedSeats) {
      if (s.seatIndex === winnerSeat) continue;
      const count = s.hand.length;
      const isCong = count === 13;
      const cardPenalty = count * room.bet * (isCong ? 2 : 1);
      const thoi = calculateThoiPenalty(s.hand);
      const thoiPenalty = thoi.totalMultiplier * room.bet;
      const totalLoss = cardPenalty + thoiPenalty;

      netChanges[s.seatIndex] -= totalLoss;
      netChanges[winnerSeat] += totalLoss;

      if (isCong) {
        notesBySeat[s.seatIndex].push(
          `Cóng 13 lá x2 (-${cardPenalty.toLocaleString('vi-VN')})`
        );
      } else {
        notesBySeat[s.seatIndex].push(
          `Còn ${count} lá (-${cardPenalty.toLocaleString('vi-VN')})`
        );
      }
      for (const detail of thoi.details) {
        notesBySeat[s.seatIndex].push(
          `${detail.label} (-${(detail.multiplier * room.bet).toLocaleString('vi-VN')})`
        );
      }
    }
    notesBySeat[winnerSeat].push('Về Nhất Đếm Lá');
  } else {
    const n = fullRanking.length;
    const rankPayouts =
      n === 2
        ? [room.bet, -room.bet]
        : n === 3
          ? [2 * room.bet, 0, -2 * room.bet]
          : [2 * room.bet, room.bet, -room.bet, -2 * room.bet];

    const rankTitles = ['Về Nhất', 'Về Nhì', 'Về Ba', 'Về Bét'];
    fullRanking.forEach((seatIdx, rankIdx) => {
      const delta = rankPayouts[rankIdx] ?? 0;
      netChanges[seatIdx] += delta;
      const label =
        n === 2 && rankIdx === 1
          ? 'Về Bét'
          : n === 3 && rankIdx === 2
            ? 'Về Bét'
            : rankTitles[rankIdx];
      notesBySeat[seatIdx].push(label);
    });

    for (const s of occupiedSeats) {
      if (s.seatIndex === winnerSeat) continue;
      if (s.hand.length === 13) {
        const congPenalty = 2 * room.bet;
        netChanges[s.seatIndex] -= congPenalty;
        netChanges[winnerSeat] += congPenalty;
        notesBySeat[s.seatIndex].push(
          `Cóng (-${congPenalty.toLocaleString('vi-VN')})`
        );
      }
      const thoi = calculateThoiPenalty(s.hand);
      if (thoi.totalMultiplier > 0) {
        const thoiPenalty = thoi.totalMultiplier * room.bet;
        netChanges[s.seatIndex] -= thoiPenalty;
        netChanges[winnerSeat] += thoiPenalty;
        for (const detail of thoi.details) {
          notesBySeat[s.seatIndex].push(
            `${detail.label} (-${(detail.multiplier * room.bet).toLocaleString('vi-VN')})`
          );
        }
      }
    }
  }

  for (const s of occupiedSeats) {
    s.xu = Math.max(0, s.xu + netChanges[s.seatIndex]);
    if (s.xu < room.bet) {
      // Replenish when low so friends never get locked out of a room
      s.xu = s.isHuman ? Math.max(s.xu, 5000) : 10000;
    }
  }

  const summaries: RoomRoundSummaryItem[] = fullRanking.map((seatIdx, idx) => {
    const seat = room.seats[seatIdx];
    seat.finishRank = idx + 1;
    return {
      seatIndex: seatIdx,
      name: seat.name,
      isHuman: seat.isHuman,
      rank: idx + 1,
      remainingCards: seat.hand,
      netChange: netChanges[seatIdx],
      notes: notesBySeat[seatIdx],
      newBalance: seat.xu,
    };
  });

  room.lastWinnerSeat = winnerSeat;
  room.instantWinReason = instantReason;
  room.roundSummaries = summaries;
  room.phase = 'ROUND_SUMMARY';

  broadcastRoomState(room);
}

function scheduleRoomAITurn(room: ServerRoom) {
  if (room.aiTimer) {
    clearTimeout(room.aiTimer);
    room.aiTimer = null;
  }
  if (room.phase !== 'PLAYING') return;
  const activeSeat = room.seats[room.currentTurn];
  if (!activeSeat || !activeSeat.occupied || activeSeat.isHuman) return;

  room.aiTimer = setTimeout(() => {
    if (room.phase !== 'PLAYING') return;
    const seat = room.seats[room.currentTurn];
    if (!seat || seat.isHuman || seat.hand.length === 0) return;

    const otherCounts = room.seats.map((s) =>
      !s.occupied || s.seatIndex === seat.seatIndex || s.hand.length === 0
        ? 99
        : s.hand.length
    );

    const must3 =
      room.mustInclude3Spade && seat.hand.some((c) => c.value === 0)
        ? 0
        : undefined;

    const chosen = chooseBestPlay(
      seat.hand,
      room.lastPlay ? room.lastPlay.combo : null,
      'MEDIUM',
      otherCounts,
      must3
    );

    if (chosen) {
      applyPlayInRoom(room, seat.seatIndex, chosen);
    } else {
      applyPassInRoom(room, seat.seatIndex);
    }
  }, 700);
}

function advanceRoomTurn(room: ServerRoom, actorSeatIdx: number) {
  const occupiedCount = room.seats.filter((s) => s.occupied).length;
  const isRoundOver =
    room.mode === 'DEM_LA'
      ? room.finishOrder.length >= 1
      : room.finishOrder.length >= Math.max(1, occupiedCount - 1);

  if (isRoundOver) {
    finalizeRoomRound(room, null);
    return;
  }

  const isActive = (idx: number) =>
    room.seats[idx].occupied && room.seats[idx].hand.length > 0;

  let nextSeatIdx: number | null = null;
  for (let offset = 1; offset <= 4; offset++) {
    const cand = (actorSeatIdx + offset) % 4;
    if (isActive(cand) && !room.seats[cand].hasPassed) {
      nextSeatIdx = cand;
      break;
    }
  }

  const ownerIdx = room.lastPlay?.seatIndex ?? null;
  const trickWon =
    room.lastPlay !== null &&
    (nextSeatIdx === null || nextSeatIdx === ownerIdx);

  if (trickWon && ownerIdx !== null) {
    let leader = ownerIdx;
    if (!isActive(leader)) {
      for (let offset = 1; offset <= 4; offset++) {
        const cand = (ownerIdx + offset) % 4;
        if (isActive(cand)) {
          leader = cand;
          break;
        }
      }
    }
    room.lastPlay = null;
    room.previousPlay = null;
    for (const s of room.seats) {
      s.hasPassed = false;
      if (s.hand.length > 0) s.lastActionText = null;
    }
    room.currentTurn = leader;
  } else if (nextSeatIdx !== null) {
    room.currentTurn = nextSeatIdx;
  }

  broadcastRoomState(room);
  scheduleRoomAITurn(room);
}

function applyPlayInRoom(
  room: ServerRoom,
  seatIndex: number,
  combo: ComboInfo
) {
  const seat = room.seats[seatIndex];
  const prevPlay = room.lastPlay;
  const playedIds = new Set(combo.cards.map((c) => c.id));
  seat.hand = seat.hand.filter((c) => !playedIds.has(c.id));

  if (prevPlay && isChopPlay(combo, prevPlay.combo)) {
    const mult = getChopPenaltyMultiplier(prevPlay.combo);
    if (mult > 0) {
      const amount = mult * room.bet;
      const victimId = prevPlay.seatIndex;
      room.midRoundChopNet[victimId] -= amount;
      room.midRoundChopNet[seatIndex] += amount;
      room.chopNotes[seatIndex].push(
        `Chặt ${prevPlay.combo.label} (+${amount.toLocaleString('vi-VN')})`
      );
      room.chopNotes[victimId].push(
        `Bị chặt ${prevPlay.combo.label} (-${amount.toLocaleString('vi-VN')})`
      );
      broadcastRoomEvent(room, {
        type: 'room:callout',
        kind: 'chop',
        text: `CHẶT! ${seat.name} chặt ${prevPlay.combo.label} (+${amount.toLocaleString('vi-VN')} xu)`,
      });
    }
  }

  if (seat.hand.length === 0) {
    room.finishOrder.push(seatIndex);
    seat.finishRank = room.finishOrder.length;
    const occupiedCount = room.seats.filter((s) => s.occupied).length;
    if (
      (room.mode === 'MIEN_NAM' && room.finishOrder.length < occupiedCount - 1) ||
      false
    ) {
      broadcastRoomEvent(room, {
        type: 'room:callout',
        kind: 'win',
        text: `${seat.name} hết bài!`,
      });
    }
  }

  room.previousPlay = prevPlay;
  room.lastPlay = { seatIndex, combo };
  room.mustInclude3Spade = false;
  seat.lastActionText = `Đánh ${combo.label}`;

  advanceRoomTurn(room, seatIndex);
}

function applyPassInRoom(room: ServerRoom, seatIndex: number) {
  if (!room.lastPlay) return;
  const seat = room.seats[seatIndex];
  seat.hasPassed = true;
  seat.lastActionText = 'Bỏ lượt';
  advanceRoomTurn(room, seatIndex);
}

function startRoomRound(room: ServerRoom) {
  if (room.aiTimer) {
    clearTimeout(room.aiTimer);
    room.aiTimer = null;
  }

  populateAISeatsForMatch(room);

  const occupiedSeats = room.seats.filter((s) => s.occupied);
  if (occupiedSeats.length < 2) {
    return 'Cần ít nhất 2 người chơi (hoặc bật Bù AI) để bắt đầu.';
  }

  const deck = shuffleDeck(createDeck());
  let deckOffset = 0;
  for (const s of room.seats) {
    if (s.occupied) {
      s.hand = sortCardsByValue(deck.slice(deckOffset, deckOffset + 13));
      deckOffset += 13;
    } else {
      s.hand = [];
    }
    s.hasPassed = false;
    s.finishRank = null;
    s.lastActionText = null;
  }

  room.roundNumber += 1;
  const isFirstGame = room.roundNumber === 1 || room.lastWinnerSeat === null;

  // Determine starter: 3♠ holder if first game and present, else lowest card holder or lastWinner
  let starter = occupiedSeats[0].seatIndex;
  let hasThreeSpade = false;
  if (isFirstGame) {
    const threeOwner = occupiedSeats.find((s) =>
      s.hand.some((c) => c.value === 0)
    );
    if (threeOwner) {
      starter = threeOwner.seatIndex;
      hasThreeSpade = true;
    } else {
      // Find lowest card across dealt hands
      let minVal = 999;
      for (const s of occupiedSeats) {
        if (s.hand[0] && s.hand[0].value < minVal) {
          minVal = s.hand[0].value;
          starter = s.seatIndex;
        }
      }
    }
  } else if (
    room.lastWinnerSeat !== null &&
    room.seats[room.lastWinnerSeat]?.occupied
  ) {
    starter = room.lastWinnerSeat;
  }

  room.lastPlay = null;
  room.previousPlay = null;
  room.finishOrder = [];
  room.mustInclude3Spade = isFirstGame && hasThreeSpade;
  room.midRoundChopNet = [0, 0, 0, 0];
  room.chopNotes = [[], [], [], []];
  room.instantWinReason = null;
  room.roundSummaries = [];
  room.currentTurn = starter;
  room.phase = 'PLAYING';

  // Check Tới Trắng
  for (let offset = 0; offset < 4; offset++) {
    const seatIdx = (starter + offset) % 4;
    const seat = room.seats[seatIdx];
    if (!seat.occupied) continue;
    const instant = checkInstantWin(seat.hand, isFirstGame && hasThreeSpade);
    if (instant) {
      room.finishOrder = [seatIdx];
      finalizeRoomRound(room, `${seat.name}: ${instant.reason}`);
      return null;
    }
  }

  broadcastRoomState(room);
  broadcastRoomEvent(room, {
    type: 'room:callout',
    kind: 'info',
    text:
      isFirstGame && hasThreeSpade
        ? `${room.seats[starter].name} cầm 3♠ — Đi trước!`
        : `${room.seats[starter].name} đi trước!`,
  });
  scheduleRoomAITurn(room);
  return null;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ exists: false });
      return;
    }
    res.json({
      exists: true,
      roomCode: room.roomCode,
      phase: room.phase,
      mode: room.mode,
      bet: room.bet,
      humanCount: room.seats.filter((s) => s.isHuman).length,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientToServerMessage;
      } catch {
        sendToSocket(ws, { type: 'room:error', message: 'Dữ liệu không hợp lệ.' });
        return;
      }

      if (msg.type === 'room:create') {
        const cleanName =
          (msg.playerName || 'Chủ phòng').trim().slice(0, 20) || 'Chủ phòng';
        const roomCode = generateRoomCode();
        const seats = createEmptySeats();
        seats[0] = {
          seatIndex: 0,
          occupied: true,
          isHuman: true,
          playerToken: msg.playerToken,
          name: cleanName,
          avatarUrl: '',
          initials: makeInitials(cleanName),
          xu: 20000,
          hand: [],
          hasPassed: false,
          finishRank: null,
          lastActionText: null,
          ws,
        };

        const room: ServerRoom = {
          roomCode,
          phase: 'LOBBY',
          mode: msg.mode === 'DEM_LA' ? 'DEM_LA' : 'MIEN_NAM',
          bet: [100, 500, 1000].includes(msg.bet) ? msg.bet : 500,
          fillWithAI: Boolean(msg.fillWithAI),
          roundNumber: 0,
          hostSeatIndex: 0,
          seats,
          currentTurn: 0,
          lastPlay: null,
          previousPlay: null,
          finishOrder: [],
          mustInclude3Spade: false,
          lastWinnerSeat: null,
          midRoundChopNet: [0, 0, 0, 0],
          chopNotes: [[], [], [], []],
          instantWinReason: null,
          roundSummaries: [],
          aiTimer: null,
          cleanupTimer: null,
        };

        populateAISeatsForMatch(room);
        rooms.set(roomCode, room);
        socketMeta.set(ws, { roomCode, playerToken: msg.playerToken });
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'room:join') {
        const code = (msg.roomCode || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendToSocket(ws, {
            type: 'room:error',
            message: `Không tìm thấy phòng "${code}".`,
          });
          return;
        }

        const cleanName =
          (msg.playerName || 'Người chơi').trim().slice(0, 20) || 'Người chơi';

        // Check if this playerToken is already seated (rejoin!)
        const existingSeat = room.seats.find(
          (s) => s.isHuman && s.playerToken === msg.playerToken
        );
        if (existingSeat) {
          existingSeat.ws = ws;
          existingSeat.name = cleanName;
          existingSeat.initials = makeInitials(cleanName);
          socketMeta.set(ws, { roomCode: code, playerToken: msg.playerToken });
          scheduleCleanupIfEmpty(room);
          broadcastRoomState(room);
          return;
        }

        if (room.phase !== 'LOBBY') {
          sendToSocket(ws, {
            type: 'room:error',
            message: 'Phòng đang trong ván đấu, vui lòng đợi ván mới hoặc tạo phòng khác.',
          });
          return;
        }

        const freeSeat = room.seats.find((s) => !s.isHuman);
        if (!freeSeat) {
          sendToSocket(ws, {
            type: 'room:error',
            message: 'Phòng đã đủ 4 người chơi.',
          });
          return;
        }

        freeSeat.occupied = true;
        freeSeat.isHuman = true;
        freeSeat.playerToken = msg.playerToken;
        freeSeat.name = cleanName;
        freeSeat.avatarUrl = '';
        freeSeat.initials = makeInitials(cleanName);
        freeSeat.xu = 20000;
        freeSeat.ws = ws;

        socketMeta.set(ws, { roomCode: code, playerToken: msg.playerToken });
        scheduleCleanupIfEmpty(room);
        broadcastRoomState(room);
        broadcastRoomEvent(room, {
          type: 'room:callout',
          kind: 'info',
          text: `${cleanName} đã vào phòng!`,
        });
        return;
      }

      if (msg.type === 'room:rejoin') {
        const code = (msg.roomCode || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendToSocket(ws, { type: 'room:left' });
          return;
        }
        const seat = room.seats.find(
          (s) => s.isHuman && s.playerToken === msg.playerToken
        );
        if (!seat) {
          sendToSocket(ws, { type: 'room:left' });
          return;
        }
        seat.ws = ws;
        socketMeta.set(ws, { roomCode: code, playerToken: msg.playerToken });
        scheduleCleanupIfEmpty(room);
        broadcastRoomState(room);
        return;
      }

      const code = (msg.roomCode || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        sendToSocket(ws, { type: 'room:error', message: 'Phòng không còn tồn tại.' });
        return;
      }

      const actorSeat = room.seats.find(
        (s) => s.isHuman && s.playerToken === msg.playerToken
      );
      if (!actorSeat) {
        sendToSocket(ws, {
          type: 'room:error',
          message: 'Bạn không thuộc phòng này.',
        });
        return;
      }

      if (msg.type === 'room:leave') {
        const leavingName = actorSeat.name;
        actorSeat.occupied = false;
        actorSeat.isHuman = false;
        actorSeat.playerToken = null;
        actorSeat.ws = null;
        actorSeat.hand = [];
        actorSeat.hasPassed = false;
        actorSeat.finishRank = null;
        actorSeat.lastActionText = null;

        if (actorSeat.seatIndex === room.hostSeatIndex) {
          const nextHost = room.seats.find((s) => s.isHuman);
          if (nextHost) {
            room.hostSeatIndex = nextHost.seatIndex;
          }
        }

        const remainingHumans = room.seats.filter((s) => s.isHuman);
        if (remainingHumans.length === 0) {
          clearRoomTimers(room);
          rooms.delete(room.roomCode);
        } else {
          if (room.phase === 'LOBBY') {
            populateAISeatsForMatch(room);
          } else if (room.phase === 'PLAYING' && room.currentTurn === actorSeat.seatIndex) {
            // Convert vacated seat or advance turn if mid-game
            advanceRoomTurn(room, actorSeat.seatIndex);
          }
          broadcastRoomState(room);
          broadcastRoomEvent(room, {
            type: 'room:callout',
            kind: 'info',
            text: `${leavingName} đã rời phòng.`,
          });
        }

        sendToSocket(ws, { type: 'room:left' });
        return;
      }

      if (msg.type === 'room:updateSettings') {
        if (actorSeat.seatIndex !== room.hostSeatIndex) return;
        if (room.phase !== 'LOBBY') return;
        room.mode = msg.mode === 'DEM_LA' ? 'DEM_LA' : 'MIEN_NAM';
        room.bet = [100, 500, 1000].includes(msg.bet) ? msg.bet : 500;
        room.fillWithAI = Boolean(msg.fillWithAI);
        populateAISeatsForMatch(room);
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'game:start') {
        if (actorSeat.seatIndex !== room.hostSeatIndex) {
          sendToSocket(ws, {
            type: 'room:error',
            message: 'Chỉ chủ phòng mới có thể chia bài bắt đầu.',
          });
          return;
        }
        const err = startRoomRound(room);
        if (err) {
          sendToSocket(ws, { type: 'room:error', message: err });
        }
        return;
      }

      if (msg.type === 'game:play') {
        if (room.phase !== 'PLAYING' || room.currentTurn !== actorSeat.seatIndex) {
          sendToSocket(ws, {
            type: 'room:error',
            message: 'Chưa tới lượt của bạn.',
          });
          return;
        }
        const idSet = new Set(msg.cardIds || []);
        const chosenCards = actorSeat.hand.filter((c) => idSet.has(c.id));
        if (chosenCards.length !== idSet.size || chosenCards.length === 0) {
          sendToSocket(ws, {
            type: 'room:error',
            message: 'Bài chọn không hợp lệ.',
          });
          return;
        }
        const combo = analyzeCombo(chosenCards);
        if (!combo) {
          sendToSocket(ws, {
            type: 'room:error',
            message: 'Bộ bài không hợp lệ.',
          });
          return;
        }
        if (
          room.mustInclude3Spade &&
          !chosenCards.some((c) => c.value === 0)
        ) {
          sendToSocket(ws, {
            type: 'room:error',
            message: 'Lượt đầu tiên phải đánh kèm lá 3♠.',
          });
          return;
        }
        if (room.lastPlay && !canBeat(combo, room.lastPlay.combo)) {
          sendToSocket(ws, {
            type: 'room:error',
            message: 'Bộ bài không chặt được bài trên bàn.',
          });
          return;
        }

        applyPlayInRoom(room, actorSeat.seatIndex, combo);
        return;
      }

      if (msg.type === 'game:pass') {
        if (room.phase !== 'PLAYING' || room.currentTurn !== actorSeat.seatIndex) {
          return;
        }
        if (!room.lastPlay) {
          sendToSocket(ws, {
            type: 'room:error',
            message: 'Bạn đang dẫn vòng mới, không thể bỏ lượt.',
          });
          return;
        }
        applyPassInRoom(room, actorSeat.seatIndex);
        return;
      }

      if (msg.type === 'room:chat') {
        const cleanText = (msg.text || '').trim().slice(0, 100);
        if (!cleanText) return;
        broadcastRoomEvent(room, {
          type: 'room:chat',
          message: {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            seatIndex: actorSeat.seatIndex,
            senderName: actorSeat.name,
            text: cleanText,
            timestamp: Date.now(),
          },
        });
      }
    });

    ws.on('close', () => {
      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const seat = room.seats.find(
        (s) => s.isHuman && s.playerToken === meta.playerToken
      );
      if (seat && seat.ws === ws) {
        seat.ws = null;
        broadcastRoomState(room);
        scheduleCleanupIfEmpty(room);
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Tien Len server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
