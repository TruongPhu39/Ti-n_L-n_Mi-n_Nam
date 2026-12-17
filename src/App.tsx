import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  Lightbulb,
  LogIn,
  Play,
  RotateCcw,
  SkipForward,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  analyzeCombo,
  calculateThoiPenalty,
  canBeat,
  Card,
  checkInstantWin,
  ComboInfo,
  createDeck,
  Difficulty,
  findThreeSpadeOwner,
  formatVND,
  formatVNDCompact,
  GameMode,
  getChopPenaltyMultiplier,
  isChopPlay,
  shuffleDeck,
  sortCardsByValue,
  sortCardsSmart,
} from './game/tienLenEngine';
import { chooseBestPlay, findAllValidPlays } from './game/tienLenAI';
import { soundFX } from './game/soundEffects';
import { useMultiplayerRoom } from './hooks/useMultiplayerRoom';
import { PlayingCard } from './components/PlayingCard';
import { OpponentSeat, PlayerProfile } from './components/OpponentSeat';
import { RulesModal } from './components/RulesModal';
import { RoomLobby } from './components/RoomLobby';
import { MultiplayerTable } from './components/MultiplayerTable';
import {
  PlayerRoundSummary,
  RoundSummaryModal,
} from './components/RoundSummaryModal';

type GameState = 'TITLE_MENU' | 'PLAYING' | 'ROUND_SUMMARY';
type MenuTab = 'SOLO' | 'CREATE_ROOM' | 'JOIN_ROOM';

interface PersistedStats {
  xu: number[];
  gamesPlayed: number;
  wins: number;
  mode: GameMode;
  difficulty: Difficulty;
  bet: number;
  soundEnabled: boolean;
  playerName?: string;
}

const STORAGE_KEY = 'kim_chi_tien_len_state_v2';
const LEGACY_STORAGE_KEY = 'kim_chi_tien_len_state_v1';
const DEFAULT_XU = [100_000_000, 100_000_000, 100_000_000, 100_000_000];

const PLAYERS: PlayerProfile[] = [
  {
    id: 0,
    name: 'Bạn',
    avatarUrl: '',
    initials: 'B',
    isHuman: true,
  },
  {
    id: 1,
    name: 'Minh Anh',
    avatarUrl: '/src/assets/images/avatar_minh_anh_1797393935979.jpg',
    initials: 'MA',
    isHuman: false,
  },
  {
    id: 2,
    name: 'Tuấn Kiệt',
    avatarUrl: '/src/assets/images/avatar_tuan_kiet_1797393937303.jpg',
    initials: 'TK',
    isHuman: false,
  },
  {
    id: 3,
    name: 'Chú Bảy',
    avatarUrl: '/src/assets/images/avatar_chu_bay_1797393937934.jpg',
    initials: 'CB',
    isHuman: false,
  },
];

function loadSavedStats(): PersistedStats {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<PersistedStats>;
      return {
        xu:
          Array.isArray(parsed.xu) && parsed.xu.length === 4
            ? parsed.xu
            : [...DEFAULT_XU],
        gamesPlayed: parsed.gamesPlayed ?? 0,
        wins: parsed.wins ?? 0,
        mode: parsed.mode === 'DEM_LA' ? 'DEM_LA' : 'MIEN_NAM',
        difficulty:
          parsed.difficulty === 'EASY' || parsed.difficulty === 'HARD'
            ? parsed.difficulty
            : 'MEDIUM',
        bet: [1000, 5000, 10000].includes(parsed.bet ?? 1000)
          ? parsed.bet!
          : 1000,
        soundEnabled: parsed.soundEnabled ?? true,
        playerName:
          typeof parsed.playerName === 'string' && parsed.playerName.trim()
            ? parsed.playerName.trim()
            : 'Người chơi',
      };
    }
    const rawV1 = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV1) {
      const parsed = JSON.parse(rawV1) as Partial<PersistedStats>;
      return {
        xu: [...DEFAULT_XU],
        gamesPlayed: parsed.gamesPlayed ?? 0,
        wins: parsed.wins ?? 0,
        mode: parsed.mode === 'DEM_LA' ? 'DEM_LA' : 'MIEN_NAM',
        difficulty:
          parsed.difficulty === 'EASY' || parsed.difficulty === 'HARD'
            ? parsed.difficulty
            : 'MEDIUM',
        bet: [1000, 5000, 10000].includes(parsed.bet ?? 1000)
          ? parsed.bet!
          : 1000,
        soundEnabled: parsed.soundEnabled ?? true,
        playerName:
          typeof parsed.playerName === 'string' && parsed.playerName.trim()
            ? parsed.playerName.trim()
            : 'Người chơi',
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    xu: [...DEFAULT_XU],
    gamesPlayed: 0,
    wins: 0,
    mode: 'MIEN_NAM',
    difficulty: 'MEDIUM',
    bet: 1000,
    soundEnabled: true,
    playerName: 'Người chơi',
  };
}

function getRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').trim().toUpperCase().slice(0, 8);
  } catch {
    return '';
  }
}

export default function App() {
  const initialStats = useMemo(() => loadSavedStats(), []);
  const urlRoomCode = useMemo(() => getRoomCodeFromUrl(), []);
  const mp = useMultiplayerRoom();

  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [menuTab, setMenuTab] = useState<MenuTab>(
    urlRoomCode ? 'JOIN_ROOM' : 'SOLO'
  );
  const [playerName, setPlayerName] = useState<string>(
    initialStats.playerName || 'Người chơi'
  );
  const [joinCodeInput, setJoinCodeInput] = useState<string>(urlRoomCode);
  const [fillWithAI, setFillWithAI] = useState<boolean>(true);
  const [mode, setMode] = useState<GameMode>(initialStats.mode);
  const [difficulty, setDifficulty] = useState<Difficulty>(
    initialStats.difficulty
  );
  const [bet, setBet] = useState<number>(initialStats.bet);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    initialStats.soundEnabled
  );
  const [playerXu, setPlayerXu] = useState<number[]>(initialStats.xu);
  const [gamesPlayed, setGamesPlayed] = useState<number>(
    initialStats.gamesPlayed
  );
  const [wins, setWins] = useState<number>(initialStats.wins);

  // Table state
  const [roundNumber, setRoundNumber] = useState<number>(1);
  const [hands, setHands] = useState<Card[][]>([[], [], [], []]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [hintedIds, setHintedIds] = useState<Set<string>>(new Set());
  const [hintIndex, setHintIndex] = useState<number>(0);
  const [smartSortMode, setSmartSortMode] = useState<boolean>(false);

  const [currentTurn, setCurrentTurn] = useState<number>(0);
  const [lastPlay, setLastPlay] = useState<{
    playerId: number;
    combo: ComboInfo;
  } | null>(null);
  const [previousPlay, setPreviousPlay] = useState<{
    playerId: number;
    combo: ComboInfo;
  } | null>(null);
  const [passedPlayers, setPassedPlayers] = useState<Set<number>>(new Set());
  const [finishOrder, setFinishOrder] = useState<number[]>([]);
  const [mustInclude3Spade, setMustInclude3Spade] = useState<boolean>(true);
  const [lastWinnerId, setLastWinnerId] = useState<number | null>(null);
  const [lastActions, setLastActions] = useState<(string | null)[]>([
    null,
    null,
    null,
    null,
  ]);
  const [calloutText, setCalloutText] = useState<string | null>(null);

  const [roundSummaries, setRoundSummaries] = useState<PlayerRoundSummary[]>(
    []
  );
  const [instantWinReason, setInstantWinReason] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState<boolean>(false);

  const calloutTimerRef = useRef<number | null>(null);

  // Sync sound setting
  useEffect(() => {
    soundFX.enabled = soundEnabled;
  }, [soundEnabled]);

  // Persist stats to localStorage
  useEffect(() => {
    try {
      const payload: PersistedStats = {
        xu: playerXu,
        gamesPlayed,
        wins,
        mode,
        difficulty,
        bet,
        soundEnabled,
        playerName,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [playerXu, gamesPlayed, wins, mode, difficulty, bet, soundEnabled, playerName]);

  const showCallout = useCallback((text: string) => {
    setCalloutText(text);
    if (calloutTimerRef.current !== null) {
      window.clearTimeout(calloutTimerRef.current);
    }
    calloutTimerRef.current = window.setTimeout(() => {
      setCalloutText(null);
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (calloutTimerRef.current !== null) {
        window.clearTimeout(calloutTimerRef.current);
      }
    };
  }, []);

  const finalizeRound = useCallback(
    (
      finalHands: Card[][],
      orderedFinishers: number[],
      baseBalances: number[],
      instantReason: string | null
    ) => {
      const fullRanking = [...orderedFinishers];
      // Add remaining unfinished players sorted by fewest remaining cards
      const remainingIds = [0, 1, 2, 3]
        .filter((id) => !fullRanking.includes(id))
        .sort((a, b) => finalHands[a].length - finalHands[b].length);
      fullRanking.push(...remainingIds);

      const winnerId = fullRanking[0];
      const netChanges = [0, 0, 0, 0];
      const notesByPlayer: string[][] = [[], [], [], []];

      if (instantReason) {
        const mult = 4;
        for (const id of [0, 1, 2, 3]) {
          if (id !== winnerId) {
            const penalty = bet * mult;
            netChanges[id] -= penalty;
            netChanges[winnerId] += penalty;
            notesByPlayer[id].push(`Thua Tới Trắng (-${penalty.toLocaleString('vi-VN')})`);
          }
        }
        notesByPlayer[winnerId].push(`Tới Trắng: ${instantReason}`);
      } else if (mode === 'DEM_LA') {
        for (const id of [0, 1, 2, 3]) {
          if (id === winnerId) continue;
          const count = finalHands[id].length;
          const isCong = count === 13;
          const cardPenalty = count * bet * (isCong ? 2 : 1);
          const thoi = calculateThoiPenalty(finalHands[id]);
          const thoiPenalty = thoi.totalMultiplier * bet;
          const totalLoss = cardPenalty + thoiPenalty;

          netChanges[id] -= totalLoss;
          netChanges[winnerId] += totalLoss;

          if (isCong) {
            notesByPlayer[id].push(`Cóng 13 lá x2 (-${cardPenalty.toLocaleString('vi-VN')})`);
          } else {
            notesByPlayer[id].push(`Còn ${count} lá (-${cardPenalty.toLocaleString('vi-VN')})`);
          }
          for (const detail of thoi.details) {
            notesByPlayer[id].push(
              `${detail.label} (-${(detail.multiplier * bet).toLocaleString('vi-VN')})`
            );
          }
        }
        notesByPlayer[winnerId].push('Về Nhất Đếm Lá');
      } else {
        // MIEN_NAM: Nhất +2*bet, Nhì +1*bet, Ba -1*bet, Bét -2*bet
        const rankPayouts = [2 * bet, 1 * bet, -1 * bet, -2 * bet];
        fullRanking.forEach((playerId, idx) => {
          const delta = rankPayouts[idx];
          netChanges[playerId] += delta;
          if (idx === 0) notesByPlayer[playerId].push('Về Nhất');
          else if (idx === 1) notesByPlayer[playerId].push('Về Nhì');
          else if (idx === 2) notesByPlayer[playerId].push('Về Ba');
          else notesByPlayer[playerId].push('Về Bét');
        });

        // Check Thối & Cóng on remaining cards of losers
        for (const id of [0, 1, 2, 3]) {
          if (id === winnerId) continue;
          const count = finalHands[id].length;
          if (count === 13) {
            const congPenalty = 2 * bet;
            netChanges[id] -= congPenalty;
            netChanges[winnerId] += congPenalty;
            notesByPlayer[id].push(`Cóng (-${congPenalty.toLocaleString('vi-VN')})`);
          }
          const thoi = calculateThoiPenalty(finalHands[id]);
          if (thoi.totalMultiplier > 0) {
            const thoiPenalty = thoi.totalMultiplier * bet;
            netChanges[id] -= thoiPenalty;
            netChanges[winnerId] += thoiPenalty;
            for (const detail of thoi.details) {
              notesByPlayer[id].push(
                `${detail.label} (-${(detail.multiplier * bet).toLocaleString('vi-VN')})`
              );
            }
          }
        }
      }

      const updatedXu = baseBalances.map((val, idx) =>
        Math.max(0, val + netChanges[idx])
      );

      // Replenish AI opponents automatically if they hit 0 so the table stays fun
      for (let i = 1; i < 4; i++) {
        if (updatedXu[i] < bet) {
          updatedXu[i] = 100_000_000;
        }
      }

      const summaries: PlayerRoundSummary[] = fullRanking.map((playerId, idx) => ({
        player: PLAYERS[playerId],
        rank: idx + 1,
        remainingCards: finalHands[playerId],
        netChange: netChanges[playerId],
        notes: notesByPlayer[playerId],
        newBalance: updatedXu[playerId],
      }));

      setPlayerXu(updatedXu);
      setLastWinnerId(winnerId);
      setGamesPlayed((g) => g + 1);
      if (winnerId === 0) {
        setWins((w) => w + 1);
        soundFX.playWin();
      } else {
        soundFX.playLose();
      }
      setInstantWinReason(instantReason);
      setRoundSummaries(summaries);
      setGameState('ROUND_SUMMARY');
    },
    [bet, mode]
  );

  const startRound = useCallback(
    (isFreshSession: boolean) => {
      const deck = shuffleDeck(createDeck());
      const dealtHands: Card[][] = [
        sortCardsByValue(deck.slice(0, 13)),
        sortCardsByValue(deck.slice(13, 26)),
        sortCardsByValue(deck.slice(26, 39)),
        sortCardsByValue(deck.slice(39, 52)),
      ];

      const nextRoundNum = isFreshSession ? 1 : roundNumber + 1;
      const isFirstGame = isFreshSession || lastWinnerId === null;
      const starter = isFirstGame ? findThreeSpadeOwner(dealtHands) : lastWinnerId!;

      setHands(dealtHands);
      setSelectedIds(new Set());
      setHintedIds(new Set());
      setHintIndex(0);
      setSmartSortMode(false);
      setLastPlay(null);
      setPreviousPlay(null);
      setPassedPlayers(new Set());
      setFinishOrder([]);
      setMustInclude3Spade(isFirstGame);
      setLastActions([null, null, null, null]);
      setRoundNumber(nextRoundNum);
      setInstantWinReason(null);
      setRoundSummaries([]);

      soundFX.playDeal();

      // Check Tới Trắng starting from starter
      for (let offset = 0; offset < 4; offset++) {
        const pid = (starter + offset) % 4;
        const instant = checkInstantWin(dealtHands[pid], isFirstGame);
        if (instant) {
          setCurrentTurn(pid);
          setGameState('PLAYING');
          finalizeRound(
            dealtHands,
            [pid],
            playerXu,
            `${PLAYERS[pid].name}: ${instant.reason}`
          );
          return;
        }
      }

      setCurrentTurn(starter);
      setGameState('PLAYING');
      if (isFirstGame) {
        showCallout(
          starter === 0
            ? 'Bạn cầm 3♠ — Đi trước!'
            : `${PLAYERS[starter].name} cầm 3♠ — Đi trước`
        );
      } else {
        showCallout(
          starter === 0
            ? 'Bạn về Nhất ván trước — Đi trước!'
            : `${PLAYERS[starter].name} đi trước`
        );
      }
    },
    [finalizeRound, lastWinnerId, playerXu, roundNumber, showCallout]
  );

  // Advance turn or finish trick
  const advanceAfterAction = useCallback(
    (
      nextHands: Card[][],
      nextFinishOrder: number[],
      nextLastPlay: { playerId: number; combo: ComboInfo } | null,
      nextPassed: Set<number>,
      actorId: number,
      currentBalances: number[]
    ) => {
      // Check round end condition
      const isRoundOver =
        mode === 'DEM_LA'
          ? nextFinishOrder.length >= 1
          : nextFinishOrder.length >= 3;

      if (isRoundOver) {
        finalizeRound(nextHands, nextFinishOrder, currentBalances, null);
        return;
      }

      // Find next active (not finished, not passed) player clockwise after actorId
      const isActive = (id: number) => nextHands[id].length > 0;
      let nextPlayer: number | null = null;

      for (let offset = 1; offset <= 4; offset++) {
        const cand = (actorId + offset) % 4;
        if (isActive(cand) && !nextPassed.has(cand)) {
          nextPlayer = cand;
          break;
        }
      }

      // Check if trick has returned to lastPlay.playerId (or nobody else can play)
      const ownerId = nextLastPlay?.playerId ?? null;
      const trickWon =
        nextLastPlay !== null &&
        (nextPlayer === null || nextPlayer === ownerId);

      if (trickWon && ownerId !== null) {
        // Start fresh round! Leader is ownerId if still active, else next active after ownerId
        let leader = ownerId;
        if (!isActive(leader)) {
          for (let offset = 1; offset <= 4; offset++) {
            const cand = (ownerId + offset) % 4;
            if (isActive(cand)) {
              leader = cand;
              break;
            }
          }
        }
        setLastPlay(null);
        setPreviousPlay(null);
        setPassedPlayers(new Set());
        setCurrentTurn(leader);
        setLastActions((prev) =>
          prev.map((_, idx) =>
            nextHands[idx].length === 0 ? prev[idx] : null
          )
        );
        return;
      }

      if (nextPlayer !== null) {
        setCurrentTurn(nextPlayer);
      }
    },
    [finalizeRound, mode]
  );

  const executePlay = useCallback(
    (playerId: number, combo: ComboInfo) => {
      const prevPlay = lastPlay;
      const playedIds = new Set(combo.cards.map((c) => c.id));
      const updatedHands = hands.map((h, idx) =>
        idx === playerId ? h.filter((c) => !playedIds.has(c.id)) : h
      );

      let nextBalances = playerXu;
      let choppedVictim: { id: number; amount: number } | null = null;

      // Check Chặt Heo / Hàng — cộng trừ tiền ngay lập tức tại lượt chặt
      if (prevPlay && isChopPlay(combo, prevPlay.combo)) {
        const mult = getChopPenaltyMultiplier(prevPlay.combo);
        if (mult > 0) {
          const amount = mult * bet;
          const victimId = prevPlay.playerId;
          nextBalances = playerXu.map((val, idx) => {
            if (idx === victimId) return Math.max(0, val - amount);
            if (idx === playerId) return val + amount;
            return val;
          });
          setPlayerXu(nextBalances);
          choppedVictim = { id: victimId, amount };
          soundFX.playChop();
          showCallout(
            `CHẶT! ${PLAYERS[playerId].name} chặt ${prevPlay.combo.label} (+${formatVND(amount)})`
          );
        } else {
          soundFX.playCard();
        }
      } else {
        soundFX.playCard();
      }

      const nextFinishOrder =
        updatedHands[playerId].length === 0
          ? [...finishOrder, playerId]
          : [...finishOrder];

      if (updatedHands[playerId].length === 0 && nextFinishOrder.length < 3) {
        showCallout(`${PLAYERS[playerId].name} hết bài!`);
      }

      const nextPlayObj = { playerId, combo };
      setHands(updatedHands);
      setPreviousPlay(prevPlay);
      setLastPlay(nextPlayObj);
      setMustInclude3Spade(false);
      setFinishOrder(nextFinishOrder);
      setLastActions((prev) => {
        const copy = [...prev];
        copy[playerId] = `Đánh ${combo.label}`;
        if (choppedVictim) {
          copy[choppedVictim.id] =
            `Bị chặt (-${formatVNDCompact(choppedVictim.amount)})`;
        }
        return copy;
      });

      if (playerId === 0) {
        setSelectedIds(new Set());
        setHintedIds(new Set());
        setHintIndex(0);
      }

      advanceAfterAction(
        updatedHands,
        nextFinishOrder,
        nextPlayObj,
        passedPlayers,
        playerId,
        nextBalances
      );
    },
    [
      advanceAfterAction,
      bet,
      finishOrder,
      hands,
      lastPlay,
      passedPlayers,
      playerXu,
      showCallout,
    ]
  );

  const executePass = useCallback(
    (playerId: number) => {
      if (!lastPlay) return;
      soundFX.playPass();
      const nextPassed = new Set(passedPlayers);
      nextPassed.add(playerId);
      setPassedPlayers(nextPassed);
      setLastActions((prev) => {
        const copy = [...prev];
        copy[playerId] = 'Bỏ lượt';
        return copy;
      });

      if (playerId === 0) {
        setSelectedIds(new Set());
        setHintedIds(new Set());
      }

      advanceAfterAction(
        hands,
        finishOrder,
        lastPlay,
        nextPassed,
        playerId,
        playerXu
      );
    },
    [
      advanceAfterAction,
      finishOrder,
      hands,
      lastPlay,
      passedPlayers,
      playerXu,
    ]
  );

  // AI Turn Loop
  useEffect(() => {
    if (gameState !== 'PLAYING' || currentTurn === 0) return;

    const timer = window.setTimeout(() => {
      const aiHand = hands[currentTurn];
      if (!aiHand || aiHand.length === 0) return;

      const otherCounts = hands
        .map((h, idx) => (idx === currentTurn || h.length === 0 ? 99 : h.length));
      const must3 = mustInclude3Spade ? 0 : undefined;

      const chosen = chooseBestPlay(
        aiHand,
        lastPlay ? lastPlay.combo : null,
        difficulty,
        otherCounts,
        must3
      );

      if (chosen) {
        executePlay(currentTurn, chosen);
      } else {
        executePass(currentTurn);
      }
    }, 680);

    return () => window.clearTimeout(timer);
  }, [
    currentTurn,
    difficulty,
    executePass,
    executePlay,
    gameState,
    hands,
    lastPlay,
    mustInclude3Spade,
  ]);

  // Human selected cards & validation
  const humanHand = hands[0] || [];
  const selectedCards = useMemo(
    () => humanHand.filter((c) => selectedIds.has(c.id)),
    [humanHand, selectedIds]
  );

  const selectedCombo = useMemo(
    () => analyzeCombo(selectedCards),
    [selectedCards]
  );

  const validationState = useMemo(() => {
    if (currentTurn !== 0 || gameState !== 'PLAYING') {
      return { valid: false, reason: '' };
    }
    if (selectedCards.length === 0) {
      return { valid: false, reason: 'Chọn bài để đánh' };
    }
    if (!selectedCombo) {
      return { valid: false, reason: 'Bộ bài không hợp lệ' };
    }
    if (mustInclude3Spade && !selectedCards.some((c) => c.value === 0)) {
      return { valid: false, reason: 'Lượt đầu phải có 3♠' };
    }
    if (lastPlay && !canBeat(selectedCombo, lastPlay.combo)) {
      return { valid: false, reason: 'Không chặt được bài trên bàn' };
    }
    return { valid: true, reason: `Đánh ${selectedCombo.label}` };
  }, [
    currentTurn,
    gameState,
    lastPlay,
    mustInclude3Spade,
    selectedCards,
    selectedCombo,
  ]);

  const toggleCard = (cardId: string) => {
    if (gameState !== 'PLAYING') return;
    soundFX.playSelect();
    setHintedIds(new Set());
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  const handleSortHand = useCallback(() => {
    soundFX.playSelect();
    setHands((prev) => {
      const copy = [...prev];
      const nextSmart = !smartSortMode;
      copy[0] = nextSmart
        ? sortCardsSmart(copy[0])
        : sortCardsByValue(copy[0]);
      setSmartSortMode(nextSmart);
      return copy;
    });
  }, [smartSortMode]);

  const handleHint = useCallback(() => {
    if (currentTurn !== 0 || gameState !== 'PLAYING') return;
    const must3 = mustInclude3Spade ? 0 : undefined;
    const allValid = findAllValidPlays(
      humanHand,
      lastPlay ? lastPlay.combo : null,
      must3
    );

    if (allValid.length === 0) {
      showCallout('Không có bộ bài chặn được — Hãy Bỏ lượt');
      soundFX.playPass();
      return;
    }

    // Put smartest play first, then cycle
    const sortedHints = [...allValid].sort((a, b) => {
      if (a.cards.length !== b.cards.length && lastPlay === null) {
        return b.cards.length - a.cards.length;
      }
      return a.topValue - b.topValue;
    });

    const chosen = sortedHints[hintIndex % sortedHints.length];
    const ids = new Set(chosen.cards.map((c) => c.id));
    setSelectedIds(ids);
    setHintedIds(ids);
    setHintIndex((i) => i + 1);
    soundFX.playSelect();
  }, [
    currentTurn,
    gameState,
    hintIndex,
    humanHand,
    lastPlay,
    mustInclude3Spade,
    showCallout,
  ]);

  const handleHumanPlay = useCallback(() => {
    if (!validationState.valid || !selectedCombo) return;
    executePlay(0, selectedCombo);
  }, [executePlay, selectedCombo, validationState.valid]);

  const handleHumanPass = useCallback(() => {
    if (currentTurn !== 0 || !lastPlay) return;
    executePass(0);
  }, [currentTurn, executePass, lastPlay]);

  // Keyboard shortcuts
  useEffect(() => {
    if (gameState !== 'PLAYING' || rulesOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        if (validationState.valid) {
          e.preventDefault();
          handleHumanPlay();
        }
      } else if (e.key.toLowerCase() === 'p') {
        if (currentTurn === 0 && lastPlay) {
          e.preventDefault();
          handleHumanPass();
        }
      } else if (e.key.toLowerCase() === 'h') {
        if (currentTurn === 0) {
          e.preventDefault();
          handleHint();
        }
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSortHand();
      } else if (e.key === 'Escape') {
        setSelectedIds(new Set());
        setHintedIds(new Set());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentTurn,
    gameState,
    handleHint,
    handleHumanPass,
    handleHumanPlay,
    handleSortHand,
    lastPlay,
    rulesOpen,
    validationState.valid,
  ]);

  const handleTopUpXu = () => {
    setPlayerXu((prev) => [prev[0] + 50_000_000, prev[1], prev[2], prev[3]]);
    soundFX.playWin();
  };

  // MULTIPLAYER ROOM VIEWS (take priority when inside a room)
  if (mp.roomState) {
    if (mp.roomState.phase === 'LOBBY') {
      return (
        <>
          <RoomLobby
            roomState={mp.roomState}
            connected={mp.connected}
            error={mp.error}
            chatHistory={mp.chatHistory}
            onUpdateSettings={mp.updateSettings}
            onStartGame={mp.startGame}
            onLeaveRoom={mp.leaveRoom}
            onSendChat={mp.sendChat}
            onOpenRules={() => setRulesOpen(true)}
          />
          <RulesModal isOpen={rulesOpen} onClose={() => setRulesOpen(false)} />
        </>
      );
    }

    return (
      <>
        <MultiplayerTable
          roomState={mp.roomState}
          connected={mp.connected}
          callout={mp.callout}
          error={mp.error}
          seatBubbles={mp.seatBubbles}
          soundEnabled={soundEnabled}
          onToggleSound={() => setSoundEnabled((s) => !s)}
          onOpenRules={() => setRulesOpen(true)}
          onPlayCards={mp.playCards}
          onPassTurn={mp.passTurn}
          onStartNextRound={mp.startGame}
          onLeaveRoom={mp.leaveRoom}
          onSendChat={mp.sendChat}
          onClearError={mp.clearError}
        />
        <RulesModal isOpen={rulesOpen} onClose={() => setRulesOpen(false)} />
      </>
    );
  }

  // TITLE MENU
  if (gameState === 'TITLE_MENU') {
    const winRate =
      gamesPlayed > 0 ? Math.round((wins / gamesPlayed) * 100) : 0;

    return (
      <div className="relative min-h-screen w-full overflow-x-hidden velvet-pink-table text-pink-50 flex flex-col">
        {/* Compact Mobile-First Header */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 px-4 sm:px-8 py-3 border-b border-pink-400/20 bg-[#220817]/90 backdrop-blur-md">
          <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-pink-200 whitespace-nowrap shrink-0">
            Kim Chi Tiến Lên
          </span>

          <nav className="flex items-center gap-3 sm:gap-6 text-xs sm:text-sm text-pink-100/85">
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="hover:text-pink-200 transition-colors whitespace-nowrap shrink-0 min-h-[40px] px-1"
            >
              Luật chơi
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
              className="hover:text-pink-200 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[40px] px-1"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4 text-pink-300/45" />
              )}
              <span className="hidden sm:inline">
                {soundEnabled ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'}
              </span>
            </button>
          </nav>

          <button
            type="button"
            onClick={() => {
              setMenuTab('CREATE_ROOM');
              mp.clearError();
            }}
            className="px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-pink-500 text-white hover:bg-pink-400 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            Tạo phòng
          </button>
        </header>

        {/* Main Content */}
        <main className="relative z-10 flex-1 flex items-center justify-center px-3.5 sm:px-8 py-5 sm:py-8 pb-safe">
          <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-7 items-stretch">
            {/* Left: Title & Config */}
            <div className="lg:col-span-7 rounded-3xl bg-[#2d0c20]/90 border border-pink-400/25 p-5 sm:p-8 flex flex-col justify-between shadow-2xl">
              <div className="space-y-4 sm:space-y-5">
                <div>
                  <p className="text-xs text-pink-300 font-medium">
                    Tiến Lên Miền Nam · Chơi Đơn & Tạo Phòng Bạn Bè
                  </p>
                  <h1 className="font-display text-3xl sm:text-4xl font-bold text-pink-50 mt-1 [text-wrap:balance]">
                    Kim Chi Tiến Lên
                  </h1>
                  <p className="text-xs sm:text-sm text-pink-100/80 mt-1.5 leading-relaxed">
                    Giao diện tối ưu cho điện thoại. Đánh với máy hoặc tạo phòng
                    mời bạn bè cùng so tài, tính điểm VNĐ từng lá cực nét.
                  </p>
                </div>

                {/* 3-Tab Play Mode Switch */}
                <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#1d0714] border border-pink-400/20">
                  {(
                    [
                      ['SOLO', 'Chơi với Máy'],
                      ['CREATE_ROOM', 'Tạo phòng'],
                      ['JOIN_ROOM', 'Vào phòng'],
                    ] as const
                  ).map(([tab, label]) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => {
                        setMenuTab(tab);
                        mp.clearError();
                      }}
                      className={`py-2.5 px-2 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap min-h-[42px] ${
                        menuTab === tab
                          ? 'bg-pink-500 text-white shadow-sm'
                          : 'text-pink-200/70 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {mp.error && menuTab !== 'SOLO' && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-xs sm:text-sm text-rose-200">
                    {mp.error}
                  </div>
                )}

                {/* Tab 1: Solo */}
                {menuTab === 'SOLO' && (
                  <>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-pink-200/80">
                        Thể thức chơi
                      </label>
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#1d0714] border border-pink-400/20">
                        <button
                          type="button"
                          onClick={() => setMode('MIEN_NAM')}
                          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap min-h-[42px] ${
                            mode === 'MIEN_NAM'
                              ? 'bg-pink-500 text-white shadow-sm'
                              : 'text-pink-200/70 hover:text-white'
                          }`}
                        >
                          Miền Nam Chuẩn
                        </button>
                        <button
                          type="button"
                          onClick={() => setMode('DEM_LA')}
                          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap min-h-[42px] ${
                            mode === 'DEM_LA'
                              ? 'bg-pink-500 text-white shadow-sm'
                              : 'text-pink-200/70 hover:text-white'
                          }`}
                        >
                          Đếm Lá
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-medium text-pink-200/80">
                          Trình độ đối thủ
                        </label>
                        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#1d0714] border border-pink-400/20">
                          {(
                            [
                              ['EASY', 'Dễ'],
                              ['MEDIUM', 'Vừa'],
                              ['HARD', 'Cao thủ'],
                            ] as const
                          ).map(([val, label]) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setDifficulty(val)}
                              className={`py-2 px-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap min-h-[40px] ${
                                difficulty === val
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
                        <label className="block text-xs font-medium text-pink-200/80">
                          Mức cược (1 lá)
                        </label>
                        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#1d0714] border border-pink-400/20">
                          {[1000, 5000, 10000].map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setBet(val)}
                              className={`py-2 px-1.5 rounded-xl text-xs font-mono tabular-nums font-medium transition-colors whitespace-nowrap min-h-[40px] ${
                                bet === val
                                  ? 'bg-pink-500 text-white'
                                  : 'text-pink-200/70 hover:text-white'
                              }`}
                            >
                              {val === 1000
                                ? '1.000₫'
                                : val === 5000
                                  ? '5.000₫'
                                  : '10.000₫'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* Tab 2: Create Room */}
                {menuTab === 'CREATE_ROOM' && (
                  <div className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="host-name-input"
                        className="block text-xs font-medium text-pink-200/80"
                      >
                        Tên hiển thị của bạn
                      </label>
                      <input
                        id="host-name-input"
                        type="text"
                        value={playerName}
                        onChange={(e) => setPlayerName(e.target.value)}
                        maxLength={20}
                        placeholder="Nhập tên của bạn..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#1d0714] border border-pink-400/30 text-sm text-pink-50 placeholder:text-pink-200/40 focus:outline-none focus:border-pink-400 min-h-[44px]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-medium text-pink-200/80">
                          Thể thức
                        </label>
                        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#1d0714] border border-pink-400/20">
                          <button
                            type="button"
                            onClick={() => setMode('MIEN_NAM')}
                            className={`py-2 px-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap min-h-[40px] ${
                              mode === 'MIEN_NAM'
                                ? 'bg-pink-500 text-white'
                                : 'text-pink-200/70 hover:text-white'
                            }`}
                          >
                            Miền Nam
                          </button>
                          <button
                            type="button"
                            onClick={() => setMode('DEM_LA')}
                            className={`py-2 px-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap min-h-[40px] ${
                              mode === 'DEM_LA'
                                ? 'bg-pink-500 text-white'
                                : 'text-pink-200/70 hover:text-white'
                            }`}
                          >
                            Đếm Lá
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-medium text-pink-200/80">
                          Mức cược (1 lá)
                        </label>
                        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#1d0714] border border-pink-400/20">
                          {[1000, 5000, 10000].map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setBet(val)}
                              className={`py-2 px-1.5 rounded-xl text-xs font-mono tabular-nums font-medium transition-colors whitespace-nowrap min-h-[40px] ${
                                bet === val
                                  ? 'bg-pink-500 text-white'
                                  : 'text-pink-200/70 hover:text-white'
                              }`}
                            >
                              {val === 1000
                                ? '1.000₫'
                                : val === 5000
                                  ? '5.000₫'
                                  : '10.000₫'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setFillWithAI((f) => !f)}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm transition-colors min-h-[44px] ${
                        fillWithAI
                          ? 'bg-pink-500/20 border-pink-400/60 text-pink-100'
                          : 'bg-[#1d0714] border-pink-400/20 text-pink-200/60'
                      }`}
                    >
                      <span>Bù AI vào ghế trống nếu chưa đủ 4 người</span>
                      <span className="font-semibold">
                        {fillWithAI ? 'Đang bật' : 'Tắt'}
                      </span>
                    </button>
                  </div>
                )}

                {/* Tab 3: Join Room */}
                {menuTab === 'JOIN_ROOM' && (
                  <div className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="join-name-input"
                        className="block text-xs font-medium text-pink-200/80"
                      >
                        Tên hiển thị của bạn
                      </label>
                      <input
                        id="join-name-input"
                        type="text"
                        value={playerName}
                        onChange={(e) => setPlayerName(e.target.value)}
                        maxLength={20}
                        placeholder="Nhập tên của bạn..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#1d0714] border border-pink-400/30 text-sm text-pink-50 placeholder:text-pink-200/40 focus:outline-none focus:border-pink-400 min-h-[44px]"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="join-code-input"
                        className="block text-xs font-medium text-pink-200/80"
                      >
                        Mã phòng 6 ký tự từ bạn bè
                      </label>
                      <input
                        id="join-code-input"
                        type="text"
                        value={joinCodeInput}
                        onChange={(e) =>
                          setJoinCodeInput(e.target.value.toUpperCase())
                        }
                        maxLength={8}
                        placeholder="Ví dụ: TL842K"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#1d0714] border border-pink-400/30 font-mono uppercase tracking-widest text-base text-pink-200 placeholder:text-pink-200/40 placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:border-pink-400 min-h-[44px]"
                      />
                    </div>
                  </div>
                )}

                {menuTab !== 'SOLO' && (
                  <p className="text-xs text-pink-200/70">
                    {mp.user
                      ? `Tài khoản phòng: ${mp.user.displayName || mp.user.email}`
                      : 'Khi bấm sẽ mở cửa sổ đăng nhập Google để đồng bộ phòng trực tuyến.'}
                  </p>
                )}
              </div>

              <div className="mt-5 pt-4 border-t border-pink-400/15 flex flex-wrap items-center gap-3">
                {menuTab === 'SOLO' && (
                  <button
                    type="button"
                    onClick={() => startRound(true)}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-pink-500 text-white font-semibold text-base hover:bg-pink-400 transition-colors whitespace-nowrap min-h-[48px]"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Bắt đầu ván bài
                  </button>
                )}

                {menuTab === 'CREATE_ROOM' && (
                  <button
                    type="button"
                    disabled={mp.authBusy || mp.actionBusy}
                    onClick={() =>
                      mp.createRoom({
                        playerName,
                        mode,
                        bet,
                        fillWithAI,
                      })
                    }
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-pink-500 text-white font-semibold text-base hover:bg-pink-400 disabled:bg-[#4b1a36] disabled:text-pink-200/60 disabled:cursor-wait transition-colors whitespace-nowrap min-h-[48px]"
                  >
                    <Users className="w-4 h-4" />
                    {mp.authBusy
                      ? 'Đang đăng nhập...'
                      : mp.actionBusy
                        ? 'Đang tạo phòng...'
                        : 'Tạo phòng ngay'}
                  </button>
                )}

                {menuTab === 'JOIN_ROOM' && (
                  <button
                    type="button"
                    disabled={
                      joinCodeInput.trim().length < 6 ||
                      mp.authBusy ||
                      mp.actionBusy
                    }
                    onClick={() =>
                      mp.joinRoom({
                        roomCode: joinCodeInput,
                        playerName,
                      })
                    }
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-pink-500 text-white font-semibold text-base hover:bg-pink-400 disabled:bg-[#4b1a36] disabled:text-pink-200/60 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[48px]"
                  >
                    <LogIn className="w-4 h-4" />
                    {mp.authBusy
                      ? 'Đang đăng nhập...'
                      : mp.actionBusy
                        ? 'Đang vào phòng...'
                        : 'Vào phòng'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setRulesOpen(true)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-pink-400/30 text-pink-100 hover:bg-pink-900/50 transition-colors text-sm font-medium whitespace-nowrap min-h-[48px]"
                >
                  <BookOpen className="w-4 h-4" />
                  Xem luật chơi
                </button>
              </div>
            </div>

            {/* Right: Player Ledger & Opponents Preview */}
            <div className="lg:col-span-5 rounded-3xl bg-[#2d0c20]/90 border border-pink-400/25 p-5 sm:p-8 flex flex-col justify-between shadow-2xl">
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-xl font-bold text-pink-200">
                    Ví người chơi
                  </h2>
                  <div className="mt-3.5 grid grid-cols-2 gap-3 py-3.5 border-y border-pink-400/15">
                    <div className="col-span-2">
                      <div className="text-xs text-pink-200/65">Số dư</div>
                      <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-pink-300 mt-0.5">
                        {formatVND(playerXu[0])}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-pink-200/65">Số ván</div>
                      <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-pink-50 mt-0.5">
                        {gamesPlayed}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-pink-200/65">Tỉ lệ Nhất</div>
                      <div className="font-mono tabular-nums text-base sm:text-lg font-bold text-emerald-300 mt-0.5">
                        {winRate}%
                      </div>
                    </div>
                  </div>
                  {playerXu[0] < 10000 && (
                    <button
                      type="button"
                      onClick={handleTopUpXu}
                      className="mt-3 text-xs font-medium text-pink-300 hover:text-pink-200 underline underline-offset-4"
                    >
                      Nhận thêm 50.000.000 VNĐ hỗ trợ miễn phí
                    </button>
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-medium text-pink-200/70 mb-3">
                    Ba đối thủ cùng bàn
                  </h3>
                  <div className="space-y-3">
                    {PLAYERS.slice(1).map((opp) => (
                      <div
                        key={opp.id}
                        className="flex items-center justify-between gap-3 py-1"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={opp.avatarUrl}
                            alt={opp.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-full object-cover border border-pink-300/40 bg-[#3d102a] shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-pink-50 truncate">
                              {opp.name}
                            </div>
                            <div className="text-xs text-pink-200/65 truncate">
                              {opp.id === 1
                                ? 'Lối đánh chắc tay'
                                : opp.id === 2
                                  ? 'Tấn công sảnh sớm'
                                  : 'Kinh nghiệm giữ Heo'}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-xs text-pink-300 shrink-0">
                          {formatVND(playerXu[opp.id])}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-pink-400/15 text-xs text-pink-200/65">
                Tiến trình và số dư VNĐ được lưu tự động trên trình duyệt của bạn.
              </div>
            </div>
          </div>
        </main>

        <RulesModal isOpen={rulesOpen} onClose={() => setRulesOpen(false)} />
      </div>
    );
  }

  // ACTIVE PLAYING / ROUND SUMMARY VIEW
  const isHumanTurn = currentTurn === 0 && gameState === 'PLAYING';
  const canHumanPass = isHumanTurn && lastPlay !== null;
  const humanFinishRank =
    finishOrder.indexOf(0) !== -1 ? finishOrder.indexOf(0) + 1 : null;

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden velvet-pink-table text-pink-50 flex flex-col select-none">
      {/* Compact Mobile-First Header */}
      <header className="relative z-20 flex items-center justify-between gap-3 px-3 sm:px-6 py-2.5 border-b border-pink-400/20 bg-[#220817]/90 backdrop-blur-md shrink-0">
        <span className="font-display text-base sm:text-lg font-bold tracking-tight text-pink-200 whitespace-nowrap shrink-0">
          Kim Chi Tiến Lên
        </span>

        <nav className="flex items-center gap-2 sm:gap-5 text-xs sm:text-sm text-pink-100/85">
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            aria-label="Luật chơi"
            className="hover:text-pink-200 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-1.5"
          >
            <BookOpen className="w-4 h-4" />
            <span className="hidden sm:inline">Luật chơi</span>
          </button>
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
            className="hover:text-pink-200 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-1.5"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4 text-pink-300/40" />
            )}
            <span className="hidden sm:inline">
              {soundEnabled ? 'Âm thanh' : 'Tắt tiếng'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => startRound(false)}
            className="hover:text-pink-200 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 min-h-[38px] px-1.5"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Chia lại</span>
          </button>
        </nav>

        <button
          type="button"
          onClick={() => setGameState('TITLE_MENU')}
          className="px-3 py-1.5 text-xs sm:text-sm font-medium rounded-xl border border-pink-400/35 text-pink-100 hover:bg-pink-900/50 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
        >
          Về sảnh
        </button>
      </header>

      {/* Quiet Unboxed Table Metadata */}
      <div className="relative z-10 flex items-center justify-center gap-2 pt-1.5 px-4 text-[11px] sm:text-xs text-pink-200/80 shrink-0">
        <span>{mode === 'MIEN_NAM' ? 'Miền Nam Chuẩn' : 'Đếm Lá'}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">Ván {roundNumber}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">
          Cược {formatVND(bet)}
        </span>
      </div>

      {/* Main Felt Arena */}
      <main className="relative z-10 flex-1 flex flex-col justify-between px-2.5 sm:px-6 pb-safe min-h-0">
        {/* Mobile (< md): Top 3-column Opponent Strip */}
        <div className="grid grid-cols-3 gap-1.5 pt-1.5 md:hidden shrink-0">
          <OpponentSeat
            player={PLAYERS[1]}
            xu={playerXu[1]}
            cardCount={hands[1]?.length ?? 0}
            isActiveTurn={gameState === 'PLAYING' && currentTurn === 1}
            hasPassed={passedPlayers.has(1)}
            finishRank={
              finishOrder.indexOf(1) !== -1 ? finishOrder.indexOf(1) + 1 : null
            }
            lastActionText={lastActions[1]}
            orientation="mobile-strip"
          />
          <OpponentSeat
            player={PLAYERS[2]}
            xu={playerXu[2]}
            cardCount={hands[2]?.length ?? 0}
            isActiveTurn={gameState === 'PLAYING' && currentTurn === 2}
            hasPassed={passedPlayers.has(2)}
            finishRank={
              finishOrder.indexOf(2) !== -1 ? finishOrder.indexOf(2) + 1 : null
            }
            lastActionText={lastActions[2]}
            orientation="mobile-strip"
          />
          <OpponentSeat
            player={PLAYERS[3]}
            xu={playerXu[3]}
            cardCount={hands[3]?.length ?? 0}
            isActiveTurn={gameState === 'PLAYING' && currentTurn === 3}
            hasPassed={passedPlayers.has(3)}
            finishRank={
              finishOrder.indexOf(3) !== -1 ? finishOrder.indexOf(3) + 1 : null
            }
            lastActionText={lastActions[3]}
            orientation="mobile-strip"
          />
        </div>

        {/* Desktop (md+): Top Opponent (Tuấn Kiệt) */}
        <div className="hidden md:flex justify-center pt-2 shrink-0">
          <OpponentSeat
            player={PLAYERS[2]}
            xu={playerXu[2]}
            cardCount={hands[2]?.length ?? 0}
            isActiveTurn={gameState === 'PLAYING' && currentTurn === 2}
            hasPassed={passedPlayers.has(2)}
            finishRank={
              finishOrder.indexOf(2) !== -1 ? finishOrder.indexOf(2) + 1 : null
            }
            lastActionText={lastActions[2]}
            orientation="north"
          />
        </div>

        {/* Middle Row: Battle Zone (+ West/East on md+) */}
        <div className="flex-1 grid grid-cols-12 items-center gap-2 min-h-0 my-1">
          <div className="hidden md:flex md:col-span-2 justify-start">
            <OpponentSeat
              player={PLAYERS[1]}
              xu={playerXu[1]}
              cardCount={hands[1]?.length ?? 0}
              isActiveTurn={gameState === 'PLAYING' && currentTurn === 1}
              hasPassed={passedPlayers.has(1)}
              finishRank={
                finishOrder.indexOf(1) !== -1
                  ? finishOrder.indexOf(1) + 1
                  : null
              }
              lastActionText={lastActions[1]}
              orientation="west"
            />
          </div>

          {/* Center Battle Zone */}
          <div className="col-span-12 md:col-span-8 flex flex-col items-center justify-center relative min-h-[120px] sm:min-h-[180px]">
            {calloutText && (
              <div className="animate-callout-pop absolute -top-1 sm:top-0 z-30 px-3.5 py-1.5 rounded-xl bg-pink-500 text-white font-semibold text-xs sm:text-sm shadow-xl whitespace-nowrap max-w-[92vw] truncate">
                {calloutText}
              </div>
            )}

            {previousPlay && lastPlay && (
              <div className="flex items-center -space-x-6 sm:-space-x-8 opacity-35 scale-75 -mb-9 pointer-events-none">
                {previousPlay.combo.cards.map((c) => (
                  <PlayingCard key={`prev-${c.id}`} card={c} size="md" />
                ))}
              </div>
            )}

            {lastPlay ? (
              <div
                key={lastPlay.combo.cards.map((c) => c.id).join('-')}
                className="animate-card-enter flex flex-col items-center gap-1.5 sm:gap-2 z-10"
              >
                <div className="flex items-center justify-center -space-x-5 sm:-space-x-7">
                  {lastPlay.combo.cards.map((card, i) => (
                    <PlayingCard
                      key={card.id}
                      card={card}
                      size="md"
                      style={{
                        transform: `rotate(${(i - (lastPlay.combo.cards.length - 1) / 2) * 2.5}deg)`,
                      }}
                    />
                  ))}
                </div>
                <div className="text-xs text-pink-100 bg-[#1d0714]/85 px-3 py-1 rounded-lg border border-pink-400/25">
                  <span className="font-semibold text-pink-300">
                    {PLAYERS[lastPlay.playerId].name}
                  </span>{' '}
                  · {lastPlay.combo.label}
                </div>
              </div>
            ) : (
              <div className="text-center px-4 py-5 rounded-2xl border border-dashed border-pink-400/30 bg-[#1d0714]/40">
                <p className="text-xs sm:text-sm text-pink-100/80 font-medium">
                  {currentTurn === 0
                    ? 'Vòng mới — Hãy đánh bộ bài bất kỳ'
                    : `Vòng mới — ${PLAYERS[currentTurn].name} đang đi bài`}
                </p>
              </div>
            )}
          </div>

          <div className="hidden md:flex md:col-span-2 justify-end">
            <OpponentSeat
              player={PLAYERS[3]}
              xu={playerXu[3]}
              cardCount={hands[3]?.length ?? 0}
              isActiveTurn={gameState === 'PLAYING' && currentTurn === 3}
              hasPassed={passedPlayers.has(3)}
              finishRank={
                finishOrder.indexOf(3) !== -1
                  ? finishOrder.indexOf(3) + 1
                  : null
              }
              lastActionText={lastActions[3]}
              orientation="east"
            />
          </div>
        </div>

        {/* Bottom Player Thumb Zone */}
        <section className="flex flex-col items-center gap-2 shrink-0">
          <div className="w-full max-w-4xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[#26091a]/92 border border-pink-400/25">
            <div className="flex items-center justify-between sm:justify-start gap-3">
              <div
                className={`px-3 py-1 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
                  isHumanTurn
                    ? 'bg-pink-500 text-white border-pink-300'
                    : 'bg-[#360e26] text-pink-100 border-pink-400/25'
                }`}
              >
                {humanFinishRank
                  ? `Bạn · Hạng ${humanFinishRank}`
                  : isHumanTurn
                    ? 'Đến lượt bạn'
                    : passedPlayers.has(0)
                      ? 'Bạn · Bỏ lượt'
                      : 'Bạn · Đang chờ'}
              </div>
              <div className="text-xs sm:text-sm">
                <span className="font-mono tabular-nums font-semibold text-pink-300">
                  {formatVND(playerXu[0])}
                </span>
                <span className="text-pink-200/40 mx-1.5">·</span>
                <span className="font-mono tabular-nums text-pink-100/80">
                  {humanHand.length} lá
                </span>
              </div>
            </div>

            {/* Action Buttons (Mobile grid, Desktop flex) */}
            <div className="grid grid-cols-4 sm:flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={handleSortHand}
                className="inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#360e26] text-pink-100 hover:bg-pink-900/70 border border-pink-400/25 transition-colors whitespace-nowrap min-h-[44px]"
              >
                <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
                <span>{smartSortMode ? 'Theo số' : 'Xếp bộ'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedIds(new Set());
                  setHintedIds(new Set());
                }}
                disabled={selectedIds.size === 0}
                className="inline-flex items-center justify-center px-2 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#360e26] text-pink-100 hover:bg-pink-900/70 border border-pink-400/25 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[44px]"
              >
                Bỏ chọn
              </button>

              <button
                type="button"
                onClick={handleHint}
                disabled={!isHumanTurn}
                className="inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#360e26] text-pink-200 hover:bg-pink-900/70 border border-pink-400/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[44px]"
              >
                <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                <span>Gợi ý</span>
              </button>

              <button
                type="button"
                onClick={handleHumanPass}
                disabled={!canHumanPass}
                className="inline-flex items-center justify-center gap-1 px-2 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#3d172c] text-pink-100 hover:bg-[#521e3b] border border-pink-400/25 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[44px]"
              >
                <SkipForward className="w-3.5 h-3.5 shrink-0" />
                <span>Bỏ lượt</span>
              </button>

              <button
                type="button"
                onClick={handleHumanPlay}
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
            {humanHand.length > 0 ? (
              <div className="flex flex-wrap sm:flex-nowrap items-end justify-center gap-y-1.5 -space-x-2.5 sm:-space-x-6 md:-space-x-5 px-2 max-w-full">
                {humanHand.map((card) => (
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

      <RulesModal isOpen={rulesOpen} onClose={() => setRulesOpen(false)} />

      <RoundSummaryModal
        isOpen={gameState === 'ROUND_SUMMARY'}
        roundNumber={roundNumber}
        mode={mode}
        instantWinReason={instantWinReason}
        summaries={roundSummaries}
        onNextRound={() => startRound(false)}
        onReturnMenu={() => setGameState('TITLE_MENU')}
      />
    </div>
  );
}
