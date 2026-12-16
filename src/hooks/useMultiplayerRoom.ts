import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
} from '../firebase';
import type {
  ChatBubbleMessage,
  ClientRoomState,
  FirestorePlayRecord,
  FirestoreRoomDoc,
  FirestoreSeatRecord,
  FirestoreSummaryRecord,
} from '../game/multiplayerTypes';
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
  Rank,
  shuffleDeck,
  sortCardsByValue,
} from '../game/tienLenEngine';
import { chooseBestPlay } from '../game/tienLenAI';
import { soundFX } from '../game/soundEffects';

const ACTIVE_ROOM_KEY = 'tien_len_active_room_v2';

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

const CARD_BY_ID = new Map<string, Card>(
  createDeck().map((c) => [c.id, c])
);

function cardsFromIds(ids: string[]): Card[] {
  return ids
    .map((id) => CARD_BY_ID.get(id))
    .filter((c): c is Card => Boolean(c));
}

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function toPlayRecord(
  seatIndex: number,
  combo: ComboInfo
): FirestorePlayRecord {
  return {
    seatIndex,
    cardIds: combo.cards.map((c) => c.id),
    type: combo.type,
    topValue: combo.topValue,
    topRank: combo.topRank,
    length: combo.length,
    pairCount: combo.pairCount ?? 0,
    label: combo.label,
  };
}

function fromPlayRecord(
  record: FirestorePlayRecord | null
): { seatIndex: number; combo: ComboInfo } | null {
  if (!record) return null;
  const cards = cardsFromIds(record.cardIds);
  return {
    seatIndex: record.seatIndex,
    combo: {
      type: record.type,
      cards,
      topValue: record.topValue,
      topRank: record.topRank as Rank,
      length: record.length,
      pairCount: record.pairCount > 0 ? record.pairCount : undefined,
      label: record.label,
    },
  };
}

function applyAIFillToSeats(
  seats: FirestoreSeatRecord[],
  fillWithAI: boolean,
  bet: number
): FirestoreSeatRecord[] {
  let aiIdx = 0;
  return seats.map((s) => {
    if (s.isHuman) {
      return {
        ...s,
        cardCount: 0,
        hasPassed: false,
        finishRank: 0,
        lastActionText: '',
      };
    }
    if (fillWithAI) {
      const preset = AI_PRESETS[aiIdx % AI_PRESETS.length];
      aiIdx++;
      return {
        seatIndex: s.seatIndex,
        occupied: true,
        isHuman: false,
        uid: '',
        name: preset.name,
        avatarUrl: preset.avatarUrl,
        initials: preset.initials,
        xu: s.xu >= bet ? s.xu : 20000,
        cardCount: 0,
        hasPassed: false,
        finishRank: 0,
        lastActionText: '',
      };
    }
    return {
      seatIndex: s.seatIndex,
      occupied: false,
      isHuman: false,
      uid: '',
      name: `Ghế ${s.seatIndex + 1}`,
      avatarUrl: '',
      initials: `G${s.seatIndex + 1}`,
      xu: 20000,
      cardCount: 0,
      hasPassed: false,
      finishRank: 0,
      lastActionText: '',
    };
  });
}

function computeSummariesFromHands(
  room: FirestoreRoomDoc,
  handsBySeat: Map<number, Card[]>,
  instantReason: string
): {
  summaries: FirestoreSummaryRecord[];
  updatedSeats: FirestoreSeatRecord[];
  winnerSeat: number;
} {
  const occupiedSeats = room.seats.filter((s) => s.occupied);
  const fullRanking = [...room.finishOrder];

  const remainingSeats = occupiedSeats
    .filter((s) => !fullRanking.includes(s.seatIndex))
    .sort((a, b) => {
      const lenA = handsBySeat.get(a.seatIndex)?.length ?? a.cardCount;
      const lenB = handsBySeat.get(b.seatIndex)?.length ?? b.cardCount;
      return lenA - lenB;
    })
    .map((s) => s.seatIndex);
  fullRanking.push(...remainingSeats);

  const winnerSeat = fullRanking[0] ?? 0;
  const netChanges = [0, 0, 0, 0];
  const notesBySeat: string[][] = [[], [], [], []];

  for (let i = 0; i < 4; i++) {
    netChanges[i] += room.midRoundChopNet[i] || 0;
  }
  for (const entry of room.chopNotes || []) {
    const sep = entry.indexOf('|');
    if (sep > 0) {
      const idx = Number(entry.slice(0, sep));
      const note = entry.slice(sep + 1);
      if (idx >= 0 && idx <= 3) notesBySeat[idx].push(note);
    }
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
      const hand = handsBySeat.get(s.seatIndex) ?? [];
      const count = hand.length;
      const isCong = count === 13;
      const cardPenalty = count * room.bet * (isCong ? 2 : 1);
      const thoi = calculateThoiPenalty(hand);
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
      const hand = handsBySeat.get(s.seatIndex) ?? [];
      if (hand.length === 13) {
        const congPenalty = 2 * room.bet;
        netChanges[s.seatIndex] -= congPenalty;
        netChanges[winnerSeat] += congPenalty;
        notesBySeat[s.seatIndex].push(
          `Cóng (-${congPenalty.toLocaleString('vi-VN')})`
        );
      }
      const thoi = calculateThoiPenalty(hand);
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

  const updatedSeats = room.seats.map((s) => {
    if (!s.occupied) return s;
    const rankIdx = fullRanking.indexOf(s.seatIndex);
    let nextXu = Math.max(0, s.xu + netChanges[s.seatIndex]);
    if (nextXu < room.bet) {
      nextXu = s.isHuman ? Math.max(nextXu, 5000) : 10000;
    }
    return {
      ...s,
      xu: nextXu,
      finishRank: rankIdx >= 0 ? rankIdx + 1 : 0,
    };
  });

  const summaries: FirestoreSummaryRecord[] = fullRanking.map((seatIdx, idx) => {
    const seat = updatedSeats[seatIdx];
    const hand = handsBySeat.get(seatIdx) ?? [];
    return {
      seatIndex: seatIdx,
      name: seat.name,
      isHuman: seat.isHuman,
      rank: idx + 1,
      remainingCardIds: hand.map((c) => c.id),
      netChange: netChanges[seatIdx],
      notes: notesBySeat[seatIdx],
      newBalance: seat.xu,
    };
  });

  return { summaries, updatedSeats, winnerSeat };
}

export function useMultiplayerRoom() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(ACTIVE_ROOM_KEY);
    } catch {
      return null;
    }
  });

  const [roomDoc, setRoomDoc] = useState<FirestoreRoomDoc | null>(null);
  const [myHand, setMyHand] = useState<Card[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [callout, setCallout] = useState<string | null>(null);
  const [chatHistory, setChatHistory] = useState<ChatBubbleMessage[]>([]);
  const [seatBubbles, setSeatBubbles] = useState<
    Record<number, ChatBubbleMessage>
  >({});

  const lastCalloutRef = useRef<string>('');
  const calloutTimerRef = useRef<number | null>(null);
  const aiTurnLockRef = useRef<string>('');
  const summaryLockRef = useRef<string>('');
  const prevPhaseRef = useRef<string | null>(null);
  const prevPlayKeyRef = useRef<string>('');

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const ensureSignedIn = useCallback(async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    setAuthBusy(true);
    setError(null);
    try {
      const cred = await signInWithGoogle();
      return cred.user;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setError('Bạn đã đóng cửa sổ đăng nhập Google.');
      } else if (msg.includes('unauthorized-domain')) {
        setError(
          `Tên miền "${window.location.hostname}" chưa được thêm vào Authorized domains trong Firebase Console (project: psyched-branch-sg33w).`
        );
      } else {
        setError('Không thể đăng nhập Google. Vui lòng thử lại.');
      }
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  // Sync activeRoomCode to sessionStorage
  useEffect(() => {
    try {
      if (activeRoomCode) {
        sessionStorage.setItem(ACTIVE_ROOM_KEY, activeRoomCode);
      } else {
        sessionStorage.removeItem(ACTIVE_ROOM_KEY);
      }
    } catch {
      // ignore
    }
  }, [activeRoomCode]);

  // Listen to active room document
  useEffect(() => {
    if (!authReady || !user || !activeRoomCode) {
      setRoomDoc(null);
      setMyHand([]);
      setChatHistory([]);
      return;
    }

    const path = `rooms/${activeRoomCode}`;
    const unsub = onSnapshot(
      doc(db, 'rooms', activeRoomCode),
      (snap) => {
        if (!snap.exists()) {
          setRoomDoc(null);
          setActiveRoomCode(null);
          setError('Phòng đã đóng hoặc không còn tồn tại.');
          return;
        }
        const data = snap.data() as FirestoreRoomDoc;
        if (!data.memberUids.includes(user.uid)) {
          setRoomDoc(null);
          setActiveRoomCode(null);
          return;
        }
        setRoomDoc(data);

        // Audio & callout cues
        if (prevPhaseRef.current && prevPhaseRef.current !== data.phase) {
          if (data.phase === 'PLAYING') soundFX.playDeal();
        }
        prevPhaseRef.current = data.phase;

        const playKey = data.lastPlay
          ? `${data.roundNumber}-${data.lastPlay.seatIndex}-${data.lastPlay.cardIds.join(',')}`
          : '';
        if (playKey && playKey !== prevPlayKeyRef.current) {
          soundFX.playCard();
        }
        prevPlayKeyRef.current = playKey;

        if (data.calloutText && data.calloutText !== lastCalloutRef.current) {
          lastCalloutRef.current = data.calloutText;
          setCallout(data.calloutText);
          if (data.calloutText.startsWith('CHẶT!')) {
            soundFX.playChop();
          }
          if (calloutTimerRef.current !== null) {
            window.clearTimeout(calloutTimerRef.current);
          }
          calloutTimerRef.current = window.setTimeout(() => {
            setCallout(null);
          }, 2600);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, path);
      }
    );

    return () => {
      unsub();
    };
  }, [activeRoomCode, authReady, user]);

  const mySeatIndex = useMemo(() => {
    if (!roomDoc || !user) return -1;
    return roomDoc.seats.findIndex((s) => s.isHuman && s.uid === user.uid);
  }, [roomDoc, user]);

  // Listen to my own private hand subcollection doc
  useEffect(() => {
    if (
      !authReady ||
      !user ||
      !activeRoomCode ||
      mySeatIndex < 0 ||
      roomDoc?.phase === 'LOBBY'
    ) {
      if (roomDoc?.phase === 'LOBBY') setMyHand([]);
      return;
    }

    const handPath = `rooms/${activeRoomCode}/hands/${mySeatIndex}`;
    const unsub = onSnapshot(
      doc(db, 'rooms', activeRoomCode, 'hands', String(mySeatIndex)),
      (snap) => {
        if (!snap.exists()) {
          setMyHand([]);
          return;
        }
        const data = snap.data() as { cardIds?: string[] };
        setMyHand(sortCardsByValue(cardsFromIds(data.cardIds || [])));
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, handPath);
      }
    );

    return unsub;
  }, [activeRoomCode, authReady, mySeatIndex, roomDoc?.phase, user]);

  // Listen to room chat messages (bounded to 25)
  useEffect(() => {
    if (!authReady || !user || !activeRoomCode) return;
    const msgPath = `rooms/${activeRoomCode}/messages`;
    const q = query(
      collection(db, 'rooms', activeRoomCode, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(25)
    );

    let initialized = false;
    const seenIds = new Set<string>();

    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: ChatBubbleMessage[] = snap.docs
          .map((d) => {
            const m = d.data() as {
              seatIndex: number;
              senderName: string;
              text: string;
            };
            return {
              id: d.id,
              seatIndex: m.seatIndex,
              senderName: m.senderName,
              text: m.text,
              timestamp: Date.now(),
            };
          })
          .reverse();

        setChatHistory(items);

        if (!initialized) {
          items.forEach((it) => seenIds.add(it.id));
          initialized = true;
          return;
        }

        for (const it of items) {
          if (!seenIds.has(it.id)) {
            seenIds.add(it.id);
            setSeatBubbles((prev) => ({ ...prev, [it.seatIndex]: it }));
            window.setTimeout(() => {
              setSeatBubbles((prev) => {
                if (prev[it.seatIndex]?.id !== it.id) return prev;
                const copy = { ...prev };
                delete copy[it.seatIndex];
                return copy;
              });
            }, 4000);
          }
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, msgPath);
      }
    );

    return unsub;
  }, [activeRoomCode, authReady, user]);

  // Internal helper: apply a play or pass in Firestore
  const commitMove = useCallback(
    async (
      room: FirestoreRoomDoc,
      actorSeatIdx: number,
      handCards: Card[],
      combo: ComboInfo | null // null = pass
    ) => {
      const batch = writeBatch(db);
      const roomRef = doc(db, 'rooms', room.roomCode);
      const handRef = doc(
        db,
        'rooms',
        room.roomCode,
        'hands',
        String(actorSeatIdx)
      );

      let nextSeats = room.seats.map((s) => ({ ...s }));
      let nextLastPlay = room.lastPlay;
      let nextPrevPlay = room.previousPlay;
      let nextFinishOrder = [...room.finishOrder];
      let nextMust3 = room.mustInclude3Spade;
      let nextChopNet = [...room.midRoundChopNet];
      let nextChopNotes = [...room.chopNotes];
      let nextCallout = room.calloutText;

      if (combo) {
        const playedSet = new Set(combo.cards.map((c) => c.id));
        const remainingCards = handCards.filter((c) => !playedSet.has(c.id));
        const prevCombo = fromPlayRecord(room.lastPlay);

        if (prevCombo && isChopPlay(combo, prevCombo.combo)) {
          const mult = getChopPenaltyMultiplier(prevCombo.combo);
          if (mult > 0) {
            const amount = mult * room.bet;
            const victimIdx = prevCombo.seatIndex;
            nextChopNet[victimIdx] -= amount;
            nextChopNet[actorSeatIdx] += amount;
            nextChopNotes.push(
              `${actorSeatIdx}|Chặt ${prevCombo.combo.label} (+${amount.toLocaleString('vi-VN')})`
            );
            nextChopNotes.push(
              `${victimIdx}|Bị chặt ${prevCombo.combo.label} (-${amount.toLocaleString('vi-VN')})`
            );
            if (nextChopNotes.length > 24) {
              nextChopNotes = nextChopNotes.slice(-24);
            }
            nextCallout = `CHẶT! ${nextSeats[actorSeatIdx].name} chặt ${prevCombo.combo.label} (+${amount.toLocaleString('vi-VN')} xu)`;
          }
        }

        nextSeats[actorSeatIdx].cardCount = remainingCards.length;
        nextSeats[actorSeatIdx].lastActionText = `Đánh ${combo.label}`;

        if (remainingCards.length === 0) {
          nextFinishOrder.push(actorSeatIdx);
          nextSeats[actorSeatIdx].finishRank = nextFinishOrder.length;
          const occupiedCount = nextSeats.filter((s) => s.occupied).length;
          if (
            room.mode === 'MIEN_NAM' &&
            nextFinishOrder.length < occupiedCount - 1
          ) {
            nextCallout = `${nextSeats[actorSeatIdx].name} hết bài!`;
          }
        }

        nextPrevPlay = room.lastPlay;
        nextLastPlay = toPlayRecord(actorSeatIdx, combo);
        nextMust3 = false;

        batch.update(handRef, {
          cardIds: remainingCards.map((c) => c.id),
          updatedAt: serverTimestamp(),
        });
      } else {
        nextSeats[actorSeatIdx].hasPassed = true;
        nextSeats[actorSeatIdx].lastActionText = 'Bỏ lượt';
      }

      // Check round over
      const occupiedCount = nextSeats.filter((s) => s.occupied).length;
      const isRoundOver =
        room.mode === 'DEM_LA'
          ? nextFinishOrder.length >= 1
          : nextFinishOrder.length >= Math.max(1, occupiedCount - 1);

      if (isRoundOver) {
        batch.update(roomRef, {
          phase: 'ROUND_SUMMARY',
          seats: nextSeats,
          lastPlay: nextLastPlay,
          previousPlay: nextPrevPlay,
          finishOrder: nextFinishOrder,
          mustInclude3Spade: nextMust3,
          lastWinnerSeat: nextFinishOrder[0] ?? room.lastWinnerSeat,
          midRoundChopNet: nextChopNet,
          chopNotes: nextChopNotes,
          calloutText: nextCallout.slice(0, 120),
          roundSummaries: [],
          updatedAt: serverTimestamp(),
        });
      } else {
        const isActive = (idx: number) =>
          nextSeats[idx].occupied && nextSeats[idx].cardCount > 0;

        let nextTurn: number | null = null;
        for (let offset = 1; offset <= 4; offset++) {
          const cand = (actorSeatIdx + offset) % 4;
          if (isActive(cand) && !nextSeats[cand].hasPassed) {
            nextTurn = cand;
            break;
          }
        }

        const ownerIdx = nextLastPlay?.seatIndex ?? null;
        const trickWon =
          nextLastPlay !== null &&
          (nextTurn === null || nextTurn === ownerIdx);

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
          nextLastPlay = null;
          nextPrevPlay = null;
          nextSeats = nextSeats.map((s) => ({
            ...s,
            hasPassed: false,
            lastActionText: s.cardCount > 0 ? '' : s.lastActionText,
          }));
          nextTurn = leader;
        }

        batch.update(roomRef, {
          seats: nextSeats,
          currentTurn: nextTurn ?? room.currentTurn,
          lastPlay: nextLastPlay,
          previousPlay: nextPrevPlay,
          finishOrder: nextFinishOrder,
          mustInclude3Spade: nextMust3,
          midRoundChopNet: nextChopNet,
          chopNotes: nextChopNotes,
          calloutText: nextCallout.slice(0, 120),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `rooms/${room.roomCode}`);
      }
    },
    []
  );

  // Host-only effect: run AI turns
  useEffect(() => {
    if (!roomDoc || !user || roomDoc.hostUid !== user.uid) return;
    if (roomDoc.phase !== 'PLAYING') return;

    const activeSeat = roomDoc.seats[roomDoc.currentTurn];
    if (!activeSeat || !activeSeat.occupied || activeSeat.isHuman) return;

    const turnKey = `${roomDoc.roomCode}-${roomDoc.roundNumber}-${roomDoc.currentTurn}-${activeSeat.cardCount}-${roomDoc.lastPlay?.cardIds.join(',') || 'lead'}-${roomDoc.seats.filter((s) => s.hasPassed).length}`;
    if (aiTurnLockRef.current === turnKey) return;

    const timer = window.setTimeout(async () => {
      aiTurnLockRef.current = turnKey;
      try {
        const handSnap = await getDoc(
          doc(
            db,
            'rooms',
            roomDoc.roomCode,
            'hands',
            String(activeSeat.seatIndex)
          )
        );
        if (!handSnap.exists()) return;
        const aiHand = sortCardsByValue(
          cardsFromIds((handSnap.data() as { cardIds: string[] }).cardIds || [])
        );
        if (aiHand.length === 0) return;

        const otherCounts = roomDoc.seats.map((s) =>
          !s.occupied ||
          s.seatIndex === activeSeat.seatIndex ||
          s.cardCount === 0
            ? 99
            : s.cardCount
        );
        const must3 =
          roomDoc.mustInclude3Spade && aiHand.some((c) => c.value === 0)
            ? 0
            : undefined;
        const target = fromPlayRecord(roomDoc.lastPlay)?.combo ?? null;

        const chosen = chooseBestPlay(
          aiHand,
          target,
          'MEDIUM',
          otherCounts,
          must3
        );
        await commitMove(roomDoc, activeSeat.seatIndex, aiHand, chosen);
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `rooms/${roomDoc.roomCode}`
        );
      }
    }, 700);

    return () => {
      window.clearTimeout(timer);
    };
  }, [commitMove, roomDoc, user]);

  // Host-only effect: compute & write roundSummaries once when ROUND_SUMMARY starts
  useEffect(() => {
    if (!roomDoc || !user || roomDoc.hostUid !== user.uid) return;
    if (
      roomDoc.phase !== 'ROUND_SUMMARY' ||
      roomDoc.roundSummaries.length > 0
    ) {
      return;
    }

    const key = `${roomDoc.roomCode}-${roomDoc.roundNumber}`;
    if (summaryLockRef.current === key) return;
    summaryLockRef.current = key;

    (async () => {
      try {
        const handsSnap = await getDocs(
          collection(db, 'rooms', roomDoc.roomCode, 'hands')
        );
        const handsMap = new Map<number, Card[]>();
        handsSnap.forEach((d) => {
          const data = d.data() as { seatIndex: number; cardIds: string[] };
          handsMap.set(
            data.seatIndex,
            sortCardsByValue(cardsFromIds(data.cardIds || []))
          );
        });

        const { summaries, updatedSeats, winnerSeat } =
          computeSummariesFromHands(roomDoc, handsMap, roomDoc.instantWinReason);

        await updateDoc(doc(db, 'rooms', roomDoc.roomCode), {
          roundSummaries: summaries,
          seats: updatedSeats,
          lastWinnerSeat: winnerSeat,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `rooms/${roomDoc.roomCode}`
        );
      }
    })();
  }, [roomDoc, user]);

  // Play win/lose sound when summaries populate
  useEffect(() => {
    if (
      roomDoc?.phase === 'ROUND_SUMMARY' &&
      roomDoc.roundSummaries.length > 0 &&
      mySeatIndex >= 0
    ) {
      const mySummary = roomDoc.roundSummaries.find(
        (s) => s.seatIndex === mySeatIndex
      );
      if (mySummary) {
        if (mySummary.rank === 1) soundFX.playWin();
        else soundFX.playLose();
      }
    }
  }, [mySeatIndex, roomDoc?.phase, roomDoc?.roundSummaries]);

  const createRoom = useCallback(
    async (params: {
      playerName: string;
      mode: GameMode;
      bet: number;
      fillWithAI: boolean;
    }) => {
      setError(null);
      setActionBusy(true);
      try {
        const currentUser = await ensureSignedIn();
        if (!currentUser) return;

        const cleanName =
          (
            params.playerName ||
            currentUser.displayName ||
            'Chủ phòng'
          )
            .trim()
            .slice(0, 20) || 'Chủ phòng';

        let roomCode = generateRoomCode();
        for (let i = 0; i < 6; i++) {
          const existing = await getDoc(doc(db, 'rooms', roomCode));
          if (!existing.exists()) break;
          roomCode = generateRoomCode();
        }

        const baseSeats: FirestoreSeatRecord[] = [0, 1, 2, 3].map((idx) =>
          idx === 0
            ? {
                seatIndex: 0,
                occupied: true,
                isHuman: true,
                uid: currentUser.uid,
                name: cleanName,
                avatarUrl: '',
                initials: makeInitials(cleanName),
                xu: 20000,
                cardCount: 0,
                hasPassed: false,
                finishRank: 0,
                lastActionText: '',
              }
            : {
                seatIndex: idx,
                occupied: false,
                isHuman: false,
                uid: '',
                name: `Ghế ${idx + 1}`,
                avatarUrl: '',
                initials: `G${idx + 1}`,
                xu: 20000,
                cardCount: 0,
                hasPassed: false,
                finishRank: 0,
                lastActionText: '',
              }
        );

        const initialDoc: FirestoreRoomDoc = {
          roomCode,
          hostUid: currentUser.uid,
          phase: 'LOBBY',
          mode: params.mode,
          bet: params.bet,
          fillWithAI: params.fillWithAI,
          roundNumber: 0,
          hostSeatIndex: 0,
          currentTurn: 0,
          memberUids: [currentUser.uid],
          seats: applyAIFillToSeats(baseSeats, params.fillWithAI, params.bet),
          lastPlay: null,
          previousPlay: null,
          finishOrder: [],
          mustInclude3Spade: false,
          lastWinnerSeat: -1,
          midRoundChopNet: [0, 0, 0, 0],
          chopNotes: [],
          calloutText: '',
          instantWinReason: '',
          roundSummaries: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        await setDoc(doc(db, 'rooms', roomCode), initialDoc);
        setActiveRoomCode(roomCode);
      } catch (err) {
        if (err instanceof Error && err.message.includes('permission')) {
          handleFirestoreError(err, OperationType.CREATE, 'rooms');
        }
        setError('Không thể tạo phòng. Vui lòng thử lại.');
      } finally {
        setActionBusy(false);
      }
    },
    [ensureSignedIn]
  );

  const joinRoom = useCallback(
    async (params: { roomCode: string; playerName: string }) => {
      const code = params.roomCode.trim().toUpperCase();
      if (code.length !== 6) {
        setError('Mã phòng phải gồm 6 ký tự.');
        return;
      }

      setError(null);
      setActionBusy(true);
      try {
        const currentUser = await ensureSignedIn();
        if (!currentUser) return;

        const roomRef = doc(db, 'rooms', code);
        const snap = await getDoc(roomRef);
        if (!snap.exists()) {
          setError(`Không tìm thấy phòng "${code}".`);
          return;
        }

        const room = snap.data() as FirestoreRoomDoc;
        if (room.memberUids.includes(currentUser.uid)) {
          setActiveRoomCode(code);
          return;
        }

        if (room.phase !== 'LOBBY') {
          setError('Phòng đang trong ván đấu, vui lòng đợi ván mới.');
          return;
        }

        const freeIdx = room.seats.findIndex((s) => !s.isHuman);
        if (freeIdx === -1 || room.memberUids.length >= 4) {
          setError('Phòng đã đủ 4 người chơi.');
          return;
        }

        const cleanName =
          (
            params.playerName ||
            currentUser.displayName ||
            'Người chơi'
          )
            .trim()
            .slice(0, 20) || 'Người chơi';

        const updatedSeats = room.seats.map((s, idx) =>
          idx === freeIdx
            ? {
                seatIndex: idx,
                occupied: true,
                isHuman: true,
                uid: currentUser.uid,
                name: cleanName,
                avatarUrl: '',
                initials: makeInitials(cleanName),
                xu: 20000,
                cardCount: 0,
                hasPassed: false,
                finishRank: 0,
                lastActionText: '',
              }
            : s
        );

        await updateDoc(roomRef, {
          memberUids: [...room.memberUids, currentUser.uid],
          seats: updatedSeats,
          calloutText: `${cleanName} đã vào phòng!`.slice(0, 120),
          updatedAt: serverTimestamp(),
        });

        setActiveRoomCode(code);
      } catch (err) {
        if (err instanceof Error && err.message.includes('permission')) {
          handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}`);
        }
        setError('Không thể vào phòng. Kiểm tra lại mã phòng.');
      } finally {
        setActionBusy(false);
      }
    },
    [ensureSignedIn]
  );

  const leaveRoom = useCallback(async () => {
    if (!roomDoc || !user) {
      setActiveRoomCode(null);
      setRoomDoc(null);
      return;
    }

    const code = roomDoc.roomCode;
    const myIdx = roomDoc.seats.findIndex((s) => s.isHuman && s.uid === user.uid);
    const remainingUids = roomDoc.memberUids.filter((u) => u !== user.uid);

    setActiveRoomCode(null);
    setRoomDoc(null);
    setMyHand([]);
    setChatHistory([]);
    setSeatBubbles({});

    try {
      if (remainingUids.length === 0) {
        await deleteDoc(doc(db, 'rooms', code));
        return;
      }

      const updatedSeats = roomDoc.seats.map((s, idx) =>
        idx === myIdx
          ? {
              seatIndex: idx,
              occupied: false,
              isHuman: false,
              uid: '',
              name: `Ghế ${idx + 1}`,
              avatarUrl: '',
              initials: `G${idx + 1}`,
              xu: 20000,
              cardCount: 0,
              hasPassed: false,
              finishRank: 0,
              lastActionText: '',
            }
          : s
      );

      let nextHostUid = roomDoc.hostUid;
      let nextHostSeat = roomDoc.hostSeatIndex;
      if (user.uid === roomDoc.hostUid) {
        const nextHost = updatedSeats.find((s) => s.isHuman);
        if (nextHost) {
          nextHostUid = nextHost.uid;
          nextHostSeat = nextHost.seatIndex;
        }
      }

      const finalSeats =
        roomDoc.phase === 'LOBBY'
          ? applyAIFillToSeats(updatedSeats, roomDoc.fillWithAI, roomDoc.bet)
          : updatedSeats;

      await updateDoc(doc(db, 'rooms', code), {
        memberUids: remainingUids,
        seats: finalSeats,
        hostUid: nextHostUid,
        hostSeatIndex: nextHostSeat,
        calloutText: `${roomDoc.seats[myIdx]?.name || 'Người chơi'} đã rời phòng.`,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}`);
    }
  }, [roomDoc, user]);

  const updateSettings = useCallback(
    async (params: { mode: GameMode; bet: number; fillWithAI: boolean }) => {
      if (!roomDoc || !user || roomDoc.hostUid !== user.uid) return;
      if (roomDoc.phase !== 'LOBBY') return;

      const updatedSeats = applyAIFillToSeats(
        roomDoc.seats,
        params.fillWithAI,
        params.bet
      );

      try {
        await updateDoc(doc(db, 'rooms', roomDoc.roomCode), {
          mode: params.mode,
          bet: params.bet,
          fillWithAI: params.fillWithAI,
          seats: updatedSeats,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `rooms/${roomDoc.roomCode}`
        );
      }
    },
    [roomDoc, user]
  );

  const startGame = useCallback(async () => {
    if (!roomDoc || !user || roomDoc.hostUid !== user.uid) return;
    setError(null);

    const preparedSeats = applyAIFillToSeats(
      roomDoc.seats,
      roomDoc.fillWithAI,
      roomDoc.bet
    );
    const occupiedSeats = preparedSeats.filter((s) => s.occupied);
    if (occupiedSeats.length < 2) {
      setError('Cần ít nhất 2 người chơi (hoặc bật Bù AI) để bắt đầu.');
      return;
    }

    const deck = shuffleDeck(createDeck());
    const handsMap = new Map<number, Card[]>();
    let offset = 0;

    for (const s of preparedSeats) {
      if (s.occupied) {
        const hand = sortCardsByValue(deck.slice(offset, offset + 13));
        offset += 13;
        handsMap.set(s.seatIndex, hand);
        s.cardCount = hand.length;
      } else {
        handsMap.set(s.seatIndex, []);
        s.cardCount = 0;
      }
      s.hasPassed = false;
      s.finishRank = 0;
      s.lastActionText = '';
    }

    const nextRoundNum = roomDoc.roundNumber + 1;
    const isFirstGame = nextRoundNum === 1 || roomDoc.lastWinnerSeat < 0;

    let starter = occupiedSeats[0].seatIndex;
    let hasThreeSpade = false;
    if (isFirstGame) {
      const threeOwner = occupiedSeats.find((s) =>
        (handsMap.get(s.seatIndex) || []).some((c) => c.value === 0)
      );
      if (threeOwner) {
        starter = threeOwner.seatIndex;
        hasThreeSpade = true;
      } else {
        let minVal = 999;
        for (const s of occupiedSeats) {
          const firstCard = (handsMap.get(s.seatIndex) || [])[0];
          if (firstCard && firstCard.value < minVal) {
            minVal = firstCard.value;
            starter = s.seatIndex;
          }
        }
      }
    } else if (preparedSeats[roomDoc.lastWinnerSeat]?.occupied) {
      starter = roomDoc.lastWinnerSeat;
    }

    // Check Tới Trắng
    let instantReason = '';
    let instantWinnerSeat = -1;
    for (let i = 0; i < 4; i++) {
      const seatIdx = (starter + i) % 4;
      const seat = preparedSeats[seatIdx];
      if (!seat.occupied) continue;
      const instant = checkInstantWin(
        handsMap.get(seatIdx) || [],
        isFirstGame && hasThreeSpade
      );
      if (instant) {
        instantReason = `${seat.name}: ${instant.reason}`;
        instantWinnerSeat = seatIdx;
        break;
      }
    }

    const batch = writeBatch(db);
    const roomRef = doc(db, 'rooms', roomDoc.roomCode);

    for (const s of preparedSeats) {
      const handRef = doc(
        db,
        'rooms',
        roomDoc.roomCode,
        'hands',
        String(s.seatIndex)
      );
      batch.set(handRef, {
        roomCode: roomDoc.roomCode,
        seatIndex: s.seatIndex,
        ownerUid: s.isHuman ? s.uid : user.uid,
        cardIds: (handsMap.get(s.seatIndex) || []).map((c) => c.id),
        updatedAt: serverTimestamp(),
      });
    }

    if (instantWinnerSeat >= 0) {
      const tempRoom: FirestoreRoomDoc = {
        ...roomDoc,
        roundNumber: nextRoundNum,
        seats: preparedSeats,
        finishOrder: [instantWinnerSeat],
        midRoundChopNet: [0, 0, 0, 0],
        chopNotes: [],
      };
      const { summaries, updatedSeats, winnerSeat } =
        computeSummariesFromHands(tempRoom, handsMap, instantReason);

      batch.update(roomRef, {
        phase: 'ROUND_SUMMARY',
        roundNumber: nextRoundNum,
        seats: updatedSeats,
        currentTurn: instantWinnerSeat,
        lastPlay: null,
        previousPlay: null,
        finishOrder: [instantWinnerSeat],
        mustInclude3Spade: false,
        lastWinnerSeat: winnerSeat,
        midRoundChopNet: [0, 0, 0, 0],
        chopNotes: [],
        calloutText: `TỚI TRẮNG! ${instantReason}`.slice(0, 120),
        instantWinReason: instantReason.slice(0, 120),
        roundSummaries: summaries,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(roomRef, {
        phase: 'PLAYING',
        roundNumber: nextRoundNum,
        seats: preparedSeats,
        currentTurn: starter,
        lastPlay: null,
        previousPlay: null,
        finishOrder: [],
        mustInclude3Spade: isFirstGame && hasThreeSpade,
        midRoundChopNet: [0, 0, 0, 0],
        chopNotes: [],
        calloutText:
          isFirstGame && hasThreeSpade
            ? `${preparedSeats[starter].name} cầm 3♠ — Đi trước!`
            : `${preparedSeats[starter].name} đi trước!`,
        instantWinReason: '',
        roundSummaries: [],
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `rooms/${roomDoc.roomCode}`
      );
    }
  }, [roomDoc, user]);

  const playCards = useCallback(
    async (cardIds: string[]) => {
      if (!roomDoc || !user || mySeatIndex < 0) return;
      if (roomDoc.phase !== 'PLAYING' || roomDoc.currentTurn !== mySeatIndex) {
        setError('Chưa tới lượt của bạn.');
        return;
      }

      const idSet = new Set(cardIds);
      const chosen = myHand.filter((c) => idSet.has(c.id));
      const combo = analyzeCombo(chosen);
      if (!combo) {
        setError('Bộ bài không hợp lệ.');
        return;
      }
      if (
        roomDoc.mustInclude3Spade &&
        myHand.some((c) => c.value === 0) &&
        !chosen.some((c) => c.value === 0)
      ) {
        setError('Lượt đầu tiên phải đánh kèm lá 3♠.');
        return;
      }
      const target = fromPlayRecord(roomDoc.lastPlay)?.combo ?? null;
      if (target && !canBeat(combo, target)) {
        setError('Bộ bài không chặt được bài trên bàn.');
        return;
      }

      soundFX.playCard();
      await commitMove(roomDoc, mySeatIndex, myHand, combo);
    },
    [commitMove, myHand, mySeatIndex, roomDoc, user]
  );

  const passTurn = useCallback(async () => {
    if (!roomDoc || !user || mySeatIndex < 0) return;
    if (roomDoc.phase !== 'PLAYING' || roomDoc.currentTurn !== mySeatIndex) {
      return;
    }
    if (!roomDoc.lastPlay) {
      setError('Bạn đang dẫn vòng mới, không thể bỏ lượt.');
      return;
    }
    soundFX.playPass();
    await commitMove(roomDoc, mySeatIndex, myHand, null);
  }, [commitMove, myHand, mySeatIndex, roomDoc, user]);

  const sendChat = useCallback(
    async (text: string) => {
      if (!roomDoc || !user || mySeatIndex < 0) return;
      const cleanText = text.trim().slice(0, 100);
      if (!cleanText) return;

      const msgId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const mySeat = roomDoc.seats[mySeatIndex];

      try {
        await setDoc(
          doc(db, 'rooms', roomDoc.roomCode, 'messages', msgId),
          {
            roomCode: roomDoc.roomCode,
            senderUid: user.uid,
            seatIndex: mySeatIndex,
            senderName: (mySeat?.name || 'Người chơi').slice(0, 24),
            text: cleanText,
            createdAt: serverTimestamp(),
          }
        );
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `rooms/${roomDoc.roomCode}/messages/${msgId}`
        );
      }
    },
    [mySeatIndex, roomDoc, user]
  );

  const roomState: ClientRoomState | null = useMemo(() => {
    if (!roomDoc || mySeatIndex < 0) return null;
    return {
      roomCode: roomDoc.roomCode,
      phase: roomDoc.phase,
      mode: roomDoc.mode,
      bet: roomDoc.bet,
      fillWithAI: roomDoc.fillWithAI,
      roundNumber: roomDoc.roundNumber,
      hostSeatIndex: roomDoc.hostSeatIndex,
      mySeatIndex,
      myHand,
      seats: roomDoc.seats.map((s) => ({
        seatIndex: s.seatIndex,
        occupied: s.occupied,
        isHuman: s.isHuman,
        isHost: s.seatIndex === roomDoc.hostSeatIndex,
        isConnected: true,
        uid: s.uid,
        name: s.name,
        avatarUrl: s.avatarUrl,
        initials: s.initials,
        xu: s.xu,
        cardCount: s.cardCount,
        hasPassed: s.hasPassed,
        finishRank: s.finishRank > 0 ? s.finishRank : null,
        lastActionText: s.lastActionText || null,
      })),
      currentTurn: roomDoc.currentTurn,
      lastPlay: fromPlayRecord(roomDoc.lastPlay),
      previousPlay: fromPlayRecord(roomDoc.previousPlay),
      mustInclude3Spade: roomDoc.mustInclude3Spade,
      instantWinReason: roomDoc.instantWinReason || null,
      roundSummaries: roomDoc.roundSummaries.map((item) => ({
        seatIndex: item.seatIndex,
        name: item.name,
        isHuman: item.isHuman,
        rank: item.rank,
        remainingCards: sortCardsByValue(cardsFromIds(item.remainingCardIds)),
        netChange: item.netChange,
        notes: item.notes,
        newBalance: item.newBalance,
      })),
    };
  }, [myHand, mySeatIndex, roomDoc]);

  const clearError = useCallback(() => setError(null), []);

  return {
    user,
    authReady,
    authBusy,
    actionBusy,
    connected: Boolean(authReady && user),
    roomState,
    error,
    callout,
    chatHistory,
    seatBubbles,
    signInWithGoogle: ensureSignedIn,
    createRoom,
    joinRoom,
    leaveRoom,
    updateSettings,
    startGame,
    playCards,
    passTurn,
    sendChat,
    clearError,
  };
}
