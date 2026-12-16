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

const STORAGE_KEY = 'tien_len_quan_state_v1';
const DEFAULT_XU = [20000, 20000, 20000, 20000];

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
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedStats>;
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
        bet: [100, 500, 1000].includes(parsed.bet ?? 500) ? parsed.bet! : 500,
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
    bet: 500,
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
  const [midRoundChopNet, setMidRoundChopNet] = useState<number[]>([0, 0, 0, 0]);
  const [chopNotes, setChopNotes] = useState<string[][]>([[], [], [], []]);
  const [calloutText, setCalloutText] = useState<string | null>(null);

  const [roundSummaries, setRoundSummaries] = useState<PlayerRoundSummary[]>(
    []
  );
  const [instantWinReason, setInstantWinReason] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState<boolean>(false);
  const [feltFailed, setFeltFailed] = useState<boolean>(false);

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
      chopNet: number[],
      perPlayerChopNotes: string[][],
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

      for (let i = 0; i < 4; i++) {
        netChanges[i] += chopNet[i];
        notesByPlayer[i].push(...perPlayerChopNotes[i]);
      }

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

      const updatedXu = playerXu.map((val, idx) =>
        Math.max(0, val + netChanges[idx])
      );

      // Replenish AI opponents automatically if they hit 0 so the table stays fun
      for (let i = 1; i < 4; i++) {
        if (updatedXu[i] < bet) {
          updatedXu[i] = 10000;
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
    [bet, mode, playerXu]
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
      setMidRoundChopNet([0, 0, 0, 0]);
      setChopNotes([[], [], [], []]);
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
            [0, 0, 0, 0],
            [[], [], [], []],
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
    [finalizeRound, lastWinnerId, roundNumber, showCallout]
  );

  // Advance turn or finish trick
  const advanceAfterAction = useCallback(
    (
      nextHands: Card[][],
      nextFinishOrder: number[],
      nextLastPlay: { playerId: number; combo: ComboInfo } | null,
      nextPassed: Set<number>,
      actorId: number,
      nextChopNet: number[],
      nextChopNotes: string[][]
    ) => {
      // Check round end condition
      const isRoundOver =
        mode === 'DEM_LA'
          ? nextFinishOrder.length >= 1
          : nextFinishOrder.length >= 3;

      if (isRoundOver) {
        finalizeRound(
          nextHands,
          nextFinishOrder,
          nextChopNet,
          nextChopNotes,
          null
        );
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

      const nextChopNet = [...midRoundChopNet];
      const nextChopNotes = chopNotes.map((arr) => [...arr]);

      // Check Chặt Heo / Hàng
      if (prevPlay && isChopPlay(combo, prevPlay.combo)) {
        const mult = getChopPenaltyMultiplier(prevPlay.combo);
        if (mult > 0) {
          const amount = mult * bet;
          const victimId = prevPlay.playerId;
          nextChopNet[victimId] -= amount;
          nextChopNet[playerId] += amount;
          nextChopNotes[playerId].push(
            `Chặt ${prevPlay.combo.label} (+${amount.toLocaleString('vi-VN')})`
          );
          nextChopNotes[victimId].push(
            `Bị chặt ${prevPlay.combo.label} (-${amount.toLocaleString('vi-VN')})`
          );
          soundFX.playChop();
          showCallout(
            `CHẶT! ${PLAYERS[playerId].name} chặt ${prevPlay.combo.label} (+${amount.toLocaleString('vi-VN')} xu)`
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
      setMidRoundChopNet(nextChopNet);
      setChopNotes(nextChopNotes);
      setLastActions((prev) => {
        const copy = [...prev];
        copy[playerId] = `Đánh ${combo.label}`;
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
        nextChopNet,
        nextChopNotes
      );
    },
    [
      advanceAfterAction,
      bet,
      chopNotes,
      finishOrder,
      hands,
      lastPlay,
      midRoundChopNet,
      passedPlayers,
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
        midRoundChopNet,
        chopNotes
      );
    },
    [
      advanceAfterAction,
      chopNotes,
      finishOrder,
      hands,
      lastPlay,
      midRoundChopNet,
      passedPlayers,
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
    setPlayerXu((prev) => [prev[0] + 5000, prev[1], prev[2], prev[3]]);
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
      <div className="relative min-h-screen w-full overflow-x-hidden bg-[#071811] text-stone-100 flex flex-col">
        {/* Background Felt Table Image */}
        <div className="fixed inset-0 z-0 pointer-events-none">
          {!feltFailed ? (
            <img
              src="/src/assets/images/tien_len_felt_table_1797393936647.jpg"
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setFeltFailed(true)}
              className="w-full h-full object-cover opacity-55"
            />
          ) : null}
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_rgba(16,68,45,0.45)_0%,_rgba(5,17,12,0.92)_100%)]" />
        </div>

        {/* 3-Zone Top Bar */}
        <header className="relative z-10 flex items-center justify-between gap-8 px-6 sm:px-10 py-4 border-b border-emerald-900/60 bg-[#071912]/80 backdrop-blur-sm">
          <span className="font-display text-xl font-bold tracking-tight text-amber-200 whitespace-nowrap shrink-0">
            Tiến Lên Quán
          </span>

          <nav className="hidden sm:flex items-center gap-6 text-sm text-stone-300">
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
            >
              Luật chơi
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="hover:text-amber-200 transition-colors whitespace-nowrap shrink-0"
            >
              Âm thanh: {soundEnabled ? 'Bật' : 'Tắt'}
            </button>
          </nav>

          <button
            type="button"
            onClick={() => {
              setMenuTab('CREATE_ROOM');
              mp.clearError();
            }}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-amber-400 text-stone-950 hover:bg-amber-300 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            Tạo phòng bạn bè
          </button>
        </header>

        {/* Main Content */}
        <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-8 py-10">
          <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            {/* Left: Title & Config */}
            <div className="lg:col-span-7 rounded-2xl bg-[#0b2319]/90 border border-emerald-800/70 p-6 sm:p-8 flex flex-col justify-between shadow-2xl">
              <div className="space-y-5">
                <div>
                  <p className="text-xs text-amber-300/90 font-medium">
                    Bài Lá Truyền Thống · Chơi Đơn & Chơi Phòng Online
                  </p>
                  <h1 className="font-display text-3xl sm:text-4xl font-bold text-stone-50 mt-1.5 [text-wrap:balance]">
                    Tiến Lên Miền Nam
                  </h1>
                  <p className="text-sm sm:text-base text-stone-300 mt-2 leading-relaxed">
                    Đánh bài cùng máy hoặc tạo phòng gửi mã mời bạn bè vào so tài
                    trực tiếp trên cùng một bàn.
                  </p>
                </div>

                {/* 3-Tab Play Mode Switch */}
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#071811] border border-emerald-900/70">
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
                      className={`py-2.5 px-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                        menuTab === tab
                          ? 'bg-emerald-800 text-amber-100 shadow-sm'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {mp.error && menuTab !== 'SOLO' && (
                  <div className="px-3.5 py-2.5 rounded-lg bg-rose-950/70 border border-rose-700/70 text-xs sm:text-sm text-rose-200">
                    {mp.error}
                  </div>
                )}

                {/* Tab 1: Solo */}
                {menuTab === 'SOLO' && (
                  <>
                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-stone-300">
                        Thể thức chơi
                      </label>
                      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#071811] border border-emerald-900/70">
                        <button
                          type="button"
                          onClick={() => setMode('MIEN_NAM')}
                          className={`py-2.5 px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                            mode === 'MIEN_NAM'
                              ? 'bg-emerald-800 text-amber-100 shadow-sm'
                              : 'text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          Miền Nam Chuẩn
                        </button>
                        <button
                          type="button"
                          onClick={() => setMode('DEM_LA')}
                          className={`py-2.5 px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                            mode === 'DEM_LA'
                              ? 'bg-emerald-800 text-amber-100 shadow-sm'
                              : 'text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          Đếm Lá
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="block text-xs font-medium text-stone-300">
                          Trình độ đối thủ
                        </label>
                        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#071811] border border-emerald-900/70">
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
                              className={`py-2 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                                difficulty === val
                                  ? 'bg-emerald-800 text-amber-100'
                                  : 'text-stone-400 hover:text-stone-200'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="block text-xs font-medium text-stone-300">
                          Mức cược mỗi ván
                        </label>
                        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#071811] border border-emerald-900/70">
                          {[100, 500, 1000].map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setBet(val)}
                              className={`py-2 px-2 rounded-lg text-xs font-mono tabular-nums font-medium transition-colors whitespace-nowrap ${
                                bet === val
                                  ? 'bg-emerald-800 text-amber-100'
                                  : 'text-stone-400 hover:text-stone-200'
                              }`}
                            >
                              {val.toLocaleString('vi-VN')}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* Tab 2: Create Room */}
                {menuTab === 'CREATE_ROOM' && (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="host-name-input"
                        className="block text-xs font-medium text-stone-300"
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
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#071811] border border-emerald-800/80 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-medium text-stone-300">
                          Thể thức
                        </label>
                        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#071811] border border-emerald-900/70">
                          <button
                            type="button"
                            onClick={() => setMode('MIEN_NAM')}
                            className={`py-2 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                              mode === 'MIEN_NAM'
                                ? 'bg-emerald-800 text-amber-100'
                                : 'text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            Miền Nam
                          </button>
                          <button
                            type="button"
                            onClick={() => setMode('DEM_LA')}
                            className={`py-2 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                              mode === 'DEM_LA'
                                ? 'bg-emerald-800 text-amber-100'
                                : 'text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            Đếm Lá
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-medium text-stone-300">
                          Mức cược
                        </label>
                        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#071811] border border-emerald-900/70">
                          {[100, 500, 1000].map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setBet(val)}
                              className={`py-2 px-2 rounded-lg text-xs font-mono tabular-nums font-medium transition-colors whitespace-nowrap ${
                                bet === val
                                  ? 'bg-emerald-800 text-amber-100'
                                  : 'text-stone-400 hover:text-stone-200'
                              }`}
                            >
                              {val}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setFillWithAI((f) => !f)}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm transition-colors ${
                        fillWithAI
                          ? 'bg-emerald-950/80 border-emerald-600/70 text-emerald-100'
                          : 'bg-[#071811] border-emerald-900/70 text-stone-400'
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
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="join-name-input"
                        className="block text-xs font-medium text-stone-300"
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
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#071811] border border-emerald-800/80 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="join-code-input"
                        className="block text-xs font-medium text-stone-300"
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
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#071811] border border-emerald-800/80 font-mono uppercase tracking-widest text-base text-amber-200 placeholder:text-stone-500 placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>
                )}

                {menuTab !== 'SOLO' && (
                  <p className="text-xs text-stone-400">
                    {mp.user
                      ? `Tài khoản phòng: ${mp.user.displayName || mp.user.email}`
                      : 'Khi bấm sẽ mở cửa sổ đăng nhập Google để đồng bộ phòng trực tuyến.'}
                  </p>
                )}
              </div>

              <div className="mt-6 pt-5 border-t border-emerald-900/60 flex flex-wrap items-center gap-3">
                {menuTab === 'SOLO' && (
                  <button
                    type="button"
                    onClick={() => startRound(true)}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-amber-400 text-stone-950 font-semibold text-base hover:bg-amber-300 transition-colors whitespace-nowrap min-h-[48px]"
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
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-amber-400 text-stone-950 font-semibold text-base hover:bg-amber-300 disabled:bg-stone-700 disabled:text-stone-300 disabled:cursor-wait transition-colors whitespace-nowrap min-h-[48px]"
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
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-amber-400 text-stone-950 font-semibold text-base hover:bg-amber-300 disabled:bg-stone-700 disabled:text-stone-400 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[48px]"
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
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-emerald-700/70 text-stone-200 hover:bg-emerald-900/50 transition-colors text-sm font-medium whitespace-nowrap min-h-[48px]"
                >
                  <BookOpen className="w-4 h-4" />
                  Xem luật chơi
                </button>
              </div>
            </div>

            {/* Right: Player Ledger & Opponents Preview */}
            <div className="lg:col-span-5 rounded-2xl bg-[#0b2319]/90 border border-emerald-800/70 p-6 sm:p-8 flex flex-col justify-between shadow-2xl">
              <div className="space-y-6">
                <div>
                  <h2 className="font-display text-xl font-bold text-amber-200">
                    Hồ sơ người chơi
                  </h2>
                  <div className="mt-4 grid grid-cols-3 gap-3 py-4 border-y border-emerald-900/70">
                    <div>
                      <div className="text-xs text-stone-400">Số xu</div>
                      <div className="font-mono tabular-nums text-lg font-bold text-amber-300 mt-0.5">
                        {playerXu[0].toLocaleString('vi-VN')}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-stone-400">Số ván</div>
                      <div className="font-mono tabular-nums text-lg font-bold text-stone-100 mt-0.5">
                        {gamesPlayed}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-stone-400">Tỉ lệ Nhất</div>
                      <div className="font-mono tabular-nums text-lg font-bold text-emerald-300 mt-0.5">
                        {winRate}%
                      </div>
                    </div>
                  </div>
                  {playerXu[0] < 1000 && (
                    <button
                      type="button"
                      onClick={handleTopUpXu}
                      className="mt-3 text-xs font-medium text-amber-300 hover:text-amber-200 underline underline-offset-4"
                    >
                      Nhận thêm 5,000 xu hỗ trợ miễn phí
                    </button>
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-medium text-stone-400 mb-3">
                    Ba đối thủ cùng bàn
                  </h3>
                  <div className="space-y-3">
                    {PLAYERS.slice(1).map((opp) => (
                      <div
                        key={opp.id}
                        className="flex items-center justify-between gap-3 py-1.5"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={opp.avatarUrl}
                            alt={opp.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-full object-cover border border-amber-200/30 bg-slate-800"
                          />
                          <div>
                            <div className="text-sm font-semibold text-stone-100">
                              {opp.name}
                            </div>
                            <div className="text-xs text-stone-400">
                              {opp.id === 1
                                ? 'Lối đánh chắc tay'
                                : opp.id === 2
                                  ? 'Tấn công sảnh sớm'
                                  : 'Kinh nghiệm giữ Heo'}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-xs text-amber-300/90">
                          {playerXu[opp.id].toLocaleString('vi-VN')} xu
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-emerald-900/60 text-xs text-stone-400">
                Tiến trình và số xu được lưu tự động trên trình duyệt của bạn.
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
    <div className="relative h-screen w-full overflow-hidden bg-[#06150f] text-stone-100 flex flex-col select-none">
      {/* Felt Table Surface Background */}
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
            onClick={() => setRulesOpen(true)}
            className="hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[36px]"
          >
            <BookOpen className="w-4 h-4" />
            <span className="hidden sm:inline">Luật chơi</span>
          </button>
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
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
          <button
            type="button"
            onClick={() => startRound(false)}
            className="hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 min-h-[36px]"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Chia lại</span>
          </button>
        </nav>

        <button
          type="button"
          onClick={() => setGameState('TITLE_MENU')}
          className="px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg border border-emerald-700/80 text-stone-200 hover:bg-emerald-900/60 transition-colors whitespace-nowrap shrink-0 min-h-[36px]"
        >
          Về sảnh
        </button>
      </header>

      {/* Quiet Unboxed Table Metadata */}
      <div className="relative z-10 flex items-center justify-center gap-2 pt-2 px-4 text-xs text-stone-300/85 shrink-0">
        <span>{mode === 'MIEN_NAM' ? 'Miền Nam Chuẩn' : 'Đếm Lá'}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">Ván {roundNumber}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">
          Cược {bet.toLocaleString('vi-VN')} xu
        </span>
      </div>

      {/* Main Felt Arena */}
      <main className="relative z-10 flex-1 flex flex-col justify-between px-3 sm:px-6 pb-3 sm:pb-5 min-h-0">
        {/* Top Opponent (Tuấn Kiệt) */}
        <div className="flex justify-center pt-1 sm:pt-2 shrink-0">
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

        {/* Middle Row: West Opponent | Center Battle Zone | East Opponent */}
        <div className="flex-1 grid grid-cols-12 items-center gap-2 min-h-0 my-1">
          {/* West: Minh Anh */}
          <div className="col-span-3 sm:col-span-2 flex justify-start">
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
          <div className="col-span-6 sm:col-span-8 flex flex-col items-center justify-center relative min-h-[150px] sm:min-h-[200px]">
            {/* Callout Banner (Chặt / 3♠ / Hết bài) */}
            {calloutText && (
              <div className="animate-callout-pop absolute -top-2 sm:top-0 z-30 px-4 py-1.5 rounded-lg bg-amber-400 text-stone-950 font-semibold text-xs sm:text-sm shadow-xl whitespace-nowrap">
                {calloutText}
              </div>
            )}

            {/* Faded Previous Play */}
            {previousPlay && lastPlay && (
              <div className="flex items-center -space-x-8 opacity-35 scale-75 -mb-10 pointer-events-none">
                {previousPlay.combo.cards.map((c) => (
                  <PlayingCard key={`prev-${c.id}`} card={c} size="md" />
                ))}
              </div>
            )}

            {/* Current Active Combo */}
            {lastPlay ? (
              <div
                key={lastPlay.combo.cards.map((c) => c.id).join('-')}
                className="animate-card-enter flex flex-col items-center gap-2 z-10"
              >
                <div className="flex items-center justify-center -space-x-6 sm:-space-x-7">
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
                <div className="text-xs text-stone-200/90 bg-[#071811]/80 px-3 py-1 rounded-md border border-emerald-800/50">
                  <span className="font-semibold text-amber-200">
                    {PLAYERS[lastPlay.playerId].name}
                  </span>{' '}
                  · {lastPlay.combo.label}
                </div>
              </div>
            ) : (
              <div className="text-center px-4 py-6 rounded-2xl border border-dashed border-emerald-700/45 bg-[#071a12]/35">
                <p className="text-xs sm:text-sm text-emerald-100/75 font-medium">
                  {currentTurn === 0
                    ? 'Vòng mới — Hãy đánh bộ bài bất kỳ'
                    : `Vòng mới — ${PLAYERS[currentTurn].name} đang đi bài`}
                </p>
              </div>
            )}
          </div>

          {/* East: Chú Bảy */}
          <div className="col-span-3 sm:col-span-2 flex justify-end">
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

        {/* Bottom Player Zone */}
        <section className="flex flex-col items-center gap-2.5 sm:gap-3 shrink-0">
          {/* Player Info + Action Controls */}
          <div className="w-full max-w-4xl flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#081c14]/90 border border-emerald-800/70">
            {/* Left: Player identity & turn state */}
            <div className="flex items-center gap-3">
              <div
                className={`px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-semibold transition-colors ${
                  isHumanTurn
                    ? 'bg-amber-400 text-stone-950 border-amber-300'
                    : 'bg-[#0c261c] text-stone-200 border-emerald-800/70'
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
                <span className="font-mono tabular-nums font-semibold text-amber-300">
                  {playerXu[0].toLocaleString('vi-VN')} xu
                </span>
                <span className="text-stone-400 mx-1.5">·</span>
                <span className="font-mono tabular-nums text-stone-300">
                  {humanHand.length} lá
                </span>
              </div>
            </div>

            {/* Right: Gameplay Buttons */}
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleSortHand}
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
                disabled={!isHumanTurn}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium bg-[#0e2a1f] text-emerald-200 hover:bg-emerald-800/70 border border-emerald-700/60 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[40px]"
              >
                <Lightbulb className="w-3.5 h-3.5" />
                <span>Gợi ý</span>
              </button>

              <button
                type="button"
                onClick={handleHumanPass}
                disabled={!canHumanPass}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-stone-800 text-stone-200 hover:bg-stone-700 border border-stone-600/70 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap min-h-[40px]"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Bỏ lượt</span>
              </button>

              <button
                type="button"
                onClick={handleHumanPlay}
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
            {humanHand.length > 0 ? (
              <div className="flex items-end justify-center -space-x-5 sm:-space-x-6 md:-space-x-5 px-4">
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
              <div className="h-[104px] flex items-center text-sm text-emerald-200/80">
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
