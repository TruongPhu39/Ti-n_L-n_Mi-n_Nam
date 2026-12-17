export type Suit = 0 | 1 | 2 | 3; // 0: ♠, 1: ♣, 2: ♦, 3: ♥
export type Rank = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12; // 0: '3' ... 11: 'A', 12: '2'

export interface Card {
  id: string;
  rank: Rank;
  suit: Suit;
  value: number; // rank * 4 + suit (0..51)
}

export type ComboType =
  | 'SINGLE'
  | 'PAIR'
  | 'TRIPLE'
  | 'STRAIGHT'
  | 'FOUR_OF_A_KIND'
  | 'CONSECUTIVE_PAIRS';

export interface ComboInfo {
  type: ComboType;
  cards: Card[];
  topValue: number;
  topRank: Rank;
  length: number;
  pairCount?: number;
  label: string;
}

export type GameMode = 'MIEN_NAM' | 'DEM_LA';
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';

export const RANK_LABELS: Record<Rank, string> = {
  0: '3',
  1: '4',
  2: '5',
  3: '6',
  4: '7',
  5: '8',
  6: '9',
  7: '10',
  8: 'J',
  9: 'Q',
  10: 'K',
  11: 'A',
  12: '2',
};

export const SUIT_SYMBOLS: Record<Suit, string> = {
  0: '♠',
  1: '♣',
  2: '♦',
  3: '♥',
};

export const SUIT_NAMES: Record<Suit, string> = {
  0: 'Bích',
  1: 'Chuồn',
  2: 'Rô',
  3: 'Cơ',
};

export function isRedSuit(suit: Suit): boolean {
  return suit === 2 || suit === 3;
}

export function formatCardShort(card: Card): string {
  return `${RANK_LABELS[card.rank]}${SUIT_SYMBOLS[card.suit]}`;
}

export function formatVND(amount: number): string {
  return `${amount.toLocaleString('vi-VN')} VNĐ`;
}

export function formatVNDCompact(amount: number): string {
  return `${amount.toLocaleString('vi-VN')}₫`;
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (let r = 0; r <= 12; r++) {
    for (let s = 0; s <= 3; s++) {
      const rank = r as Rank;
      const suit = s as Suit;
      deck.push({
        id: `${RANK_LABELS[rank]}-${suit}`,
        rank,
        suit,
        value: rank * 4 + suit,
      });
    }
  }
  return deck;
}

export function shuffleDeck(deck: Card[]): Card[] {
  const arr = [...deck];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function sortCardsByValue(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => a.value - b.value);
}

/**
 * Smart hand sorting: keeps pairs/triples/four-of-a-kind together,
 * or sorts strictly by rank/suit.
 */
export function sortCardsSmart(cards: Card[]): Card[] {
  const sorted = sortCardsByValue(cards);
  const rankCounts = new Map<Rank, Card[]>();
  for (const c of sorted) {
    const list = rankCounts.get(c.rank) || [];
    list.push(c);
    rankCounts.set(c.rank, list);
  }

  // Group singles/straights vs pairs+
  const used = new Set<string>();
  const result: Card[] = [];

  // 1. Find straights of length >= 3 from single leftovers? Better:
  // Standard Tiến Lên smart sort orders by rank, but puts 2s at the end
  // and highlights straights first if user toggles smart mode.
  // Let's group: Singles & Straights first? Actually, placing pairs/triples/quads
  // cleanly or finding longest straights first makes hands super easy to read!
  const remaining = [...sorted];

  // Extract 4-of-a-kind first
  for (const [rank, group] of rankCounts) {
    if (group.length === 4 && rank < 12) {
      for (const c of group) {
        used.add(c.id);
        result.push(c);
      }
    }
  }

  // Extract straights of length >= 3 from remaining (excluding 2)
  let foundStraight = true;
  while (foundStraight) {
    foundStraight = false;
    const avail = remaining.filter((c) => !used.has(c.id) && c.rank < 12);
    const byRank = new Map<Rank, Card>();
    for (const c of avail) {
      if (!byRank.has(c.rank)) byRank.set(c.rank, c);
    }
    const ranks = Array.from(byRank.keys()).sort((a, b) => a - b);
    let bestRun: Rank[] = [];
    let currentRun: Rank[] = [];
    for (const r of ranks) {
      if (currentRun.length === 0 || r === currentRun[currentRun.length - 1] + 1) {
        currentRun.push(r);
      } else {
        if (currentRun.length >= 3 && currentRun.length > bestRun.length) {
          bestRun = [...currentRun];
        }
        currentRun = [r];
      }
    }
    if (currentRun.length >= 3 && currentRun.length > bestRun.length) {
      bestRun = [...currentRun];
    }
    if (bestRun.length >= 3) {
      foundStraight = true;
      for (const r of bestRun) {
        const card = byRank.get(r)!;
        used.add(card.id);
        result.push(card);
      }
    }
  }

  // Append remaining sorted cards (pairs, triples, singles, 2s)
  for (const c of sorted) {
    if (!used.has(c.id)) {
      result.push(c);
    }
  }

  return result;
}

export function analyzeCombo(rawCards: Card[]): ComboInfo | null {
  if (rawCards.length === 0) return null;
  const cards = sortCardsByValue(rawCards);
  const n = cards.length;
  const topCard = cards[n - 1];

  if (n === 1) {
    const label =
      topCard.rank === 12
        ? `Heo ${SUIT_SYMBOLS[topCard.suit]}`
        : `Lẻ ${formatCardShort(topCard)}`;
    return {
      type: 'SINGLE',
      cards,
      topValue: topCard.value,
      topRank: topCard.rank,
      length: 1,
      label,
    };
  }

  const allSameRank = cards.every((c) => c.rank === cards[0].rank);

  if (n === 2 && allSameRank) {
    const label =
      topCard.rank === 12 ? 'Đôi Heo' : `Đôi ${RANK_LABELS[topCard.rank]}`;
    return {
      type: 'PAIR',
      cards,
      topValue: topCard.value,
      topRank: topCard.rank,
      length: 2,
      label,
    };
  }

  if (n === 3 && allSameRank) {
    const label =
      topCard.rank === 12 ? 'Sám Heo' : `Sám ${RANK_LABELS[topCard.rank]}`;
    return {
      type: 'TRIPLE',
      cards,
      topValue: topCard.value,
      topRank: topCard.rank,
      length: 3,
      label,
    };
  }

  if (n === 4 && allSameRank) {
    return {
      type: 'FOUR_OF_A_KIND',
      cards,
      topValue: topCard.value,
      topRank: topCard.rank,
      length: 4,
      label: `Tứ quý ${RANK_LABELS[topCard.rank]}`,
    };
  }

  // Straight check: >= 3 cards, no '2' (rank 12), strictly consecutive ranks
  const hasTwo = cards.some((c) => c.rank === 12);
  if (n >= 3 && !hasTwo) {
    let isStraight = true;
    for (let i = 1; i < n; i++) {
      if (cards[i].rank !== cards[i - 1].rank + 1) {
        isStraight = false;
        break;
      }
    }
    if (isStraight) {
      return {
        type: 'STRAIGHT',
        cards,
        topValue: topCard.value,
        topRank: topCard.rank,
        length: n,
        label: `Sảnh ${n} lá (${RANK_LABELS[cards[0].rank]}→${RANK_LABELS[topCard.rank]})`,
      };
    }
  }

  // Consecutive pairs (Đôi thông): even >= 6 cards, no '2', consecutive pairs
  if (n >= 6 && n % 2 === 0 && !hasTwo) {
    let isConsecutivePairs = true;
    for (let i = 0; i < n; i += 2) {
      if (cards[i].rank !== cards[i + 1].rank) {
        isConsecutivePairs = false;
        break;
      }
      if (i > 0 && cards[i].rank !== cards[i - 2].rank + 1) {
        isConsecutivePairs = false;
        break;
      }
    }
    if (isConsecutivePairs) {
      const pairCount = n / 2;
      return {
        type: 'CONSECUTIVE_PAIRS',
        cards,
        topValue: topCard.value,
        topRank: topCard.rank,
        length: n,
        pairCount,
        label: `${pairCount} Đôi thông`,
      };
    }
  }

  return null;
}

export function canBeat(candidate: ComboInfo, target: ComboInfo | null): boolean {
  if (!target) return true;

  // Normal beats
  if (candidate.type === target.type) {
    if (candidate.type === 'STRAIGHT') {
      return (
        candidate.length === target.length && candidate.topValue > target.topValue
      );
    }
    if (candidate.type === 'CONSECUTIVE_PAIRS') {
      if (candidate.pairCount === target.pairCount) {
        return candidate.topValue > target.topValue;
      }
      // Larger đôi thông beats smaller đôi thông
      return (candidate.pairCount ?? 0) > (target.pairCount ?? 0);
    }
    return candidate.topValue > target.topValue;
  }

  // Special Chặt Heo / Chặt Hàng rules (Tiến Lên Miền Nam)
  const isTargetSingleTwo = target.type === 'SINGLE' && target.topRank === 12;
  const isTargetPairTwo = target.type === 'PAIR' && target.topRank === 12;
  const isTargetThreePairs =
    target.type === 'CONSECUTIVE_PAIRS' && target.pairCount === 3;
  const isTargetFourKind = target.type === 'FOUR_OF_A_KIND';

  // 3 đôi thông beats a single 2
  if (
    candidate.type === 'CONSECUTIVE_PAIRS' &&
    candidate.pairCount === 3 &&
    isTargetSingleTwo
  ) {
    return true;
  }

  // Tứ quý beats single 2, pair of 2s, or 3 đôi thông
  if (
    candidate.type === 'FOUR_OF_A_KIND' &&
    (isTargetSingleTwo || isTargetPairTwo || isTargetThreePairs)
  ) {
    return true;
  }

  // 4 đôi thông beats single 2, pair of 2s, 3 đôi thông, tứ quý
  if (
    candidate.type === 'CONSECUTIVE_PAIRS' &&
    (candidate.pairCount ?? 0) >= 4 &&
    (isTargetSingleTwo ||
      isTargetPairTwo ||
      isTargetThreePairs ||
      isTargetFourKind)
  ) {
    return true;
  }

  return false;
}

export function isChopPlay(
  candidate: ComboInfo,
  target: ComboInfo | null
): boolean {
  if (!target) return false;
  if (target.topRank === 12 && (target.type === 'SINGLE' || target.type === 'PAIR')) {
    return (
      candidate.type === 'FOUR_OF_A_KIND' ||
      candidate.type === 'CONSECUTIVE_PAIRS'
    );
  }
  if (
    (target.type === 'CONSECUTIVE_PAIRS' && (target.pairCount ?? 0) >= 3) ||
    target.type === 'FOUR_OF_A_KIND'
  ) {
    return true;
  }
  return false;
}

/**
 * Calculates penalty multiplier (in units of `bet`) when `target` gets chopped.
 */
export function getChopPenaltyMultiplier(target: ComboInfo): number {
  if (target.type === 'SINGLE' && target.topRank === 12) {
    return isRedSuit(target.cards[0].suit) ? 2 : 1;
  }
  if (target.type === 'PAIR' && target.topRank === 12) {
    return target.cards.reduce((sum, c) => sum + (isRedSuit(c.suit) ? 2 : 1), 0);
  }
  if (target.type === 'CONSECUTIVE_PAIRS' && target.pairCount === 3) {
    return 3;
  }
  if (target.type === 'FOUR_OF_A_KIND') {
    return 4;
  }
  if (target.type === 'CONSECUTIVE_PAIRS' && (target.pairCount ?? 0) >= 4) {
    return 5;
  }
  return 0;
}

export interface InstantWinResult {
  reason: string;
  multiplier: number;
}

/**
 * Checks "Tới Trắng" (Instant Win upon deal)
 */
export function checkInstantWin(
  hand: Card[],
  isFirstGame: boolean
): InstantWinResult | null {
  const rankMap = new Map<Rank, Card[]>();
  for (const c of hand) {
    const arr = rankMap.get(c.rank) || [];
    arr.push(c);
    rankMap.set(c.rank, arr);
  }

  // 1. Tứ quý 2
  if ((rankMap.get(12)?.length ?? 0) === 4) {
    return { reason: 'Tứ quý Heo (4 lá 2)', multiplier: 4 };
  }

  // 2. Tứ quý 3 on first game
  if (isFirstGame && (rankMap.get(0)?.length ?? 0) === 4) {
    return { reason: 'Tứ quý 3 (Ván đầu)', multiplier: 4 };
  }

  // 3. Sảnh rồng (3 -> A)
  let hasDragon = true;
  for (let r = 0; r <= 11; r++) {
    if (!rankMap.has(r as Rank)) {
      hasDragon = false;
      break;
    }
  }
  if (hasDragon) {
    return { reason: 'Sảnh rồng (3 đến A)', multiplier: 4 };
  }

  // 4. 5 đôi thông
  let consecPairs = 0;
  let maxConsecPairs = 0;
  for (let r = 0; r <= 11; r++) {
    if ((rankMap.get(r as Rank)?.length ?? 0) >= 2) {
      consecPairs++;
      if (consecPairs > maxConsecPairs) maxConsecPairs = consecPairs;
    } else {
      consecPairs = 0;
    }
  }
  if (maxConsecPairs >= 5) {
    return { reason: '5 Đôi thông', multiplier: 4 };
  }

  // 5. 6 Đôi
  let totalPairs = 0;
  for (const [, cards] of rankMap) {
    totalPairs += Math.floor(cards.length / 2);
  }
  if (totalPairs >= 6) {
    return { reason: '6 Đôi', multiplier: 3 };
  }

  return null;
}

export interface ThoiPenaltyDetail {
  label: string;
  multiplier: number;
}

/**
 * Checks remaining hand for "Thối Heo / Thối Hàng" at round end.
 */
export function calculateThoiPenalty(hand: Card[]): {
  totalMultiplier: number;
  details: ThoiPenaltyDetail[];
} {
  if (hand.length === 0) return { totalMultiplier: 0, details: [] };

  const details: ThoiPenaltyDetail[] = [];
  const usedIds = new Set<string>();
  const rankMap = new Map<Rank, Card[]>();

  for (const c of hand) {
    const arr = rankMap.get(c.rank) || [];
    arr.push(c);
    rankMap.set(c.rank, arr);
  }

  // Check Heo (2)
  const twos = rankMap.get(12) || [];
  for (const two of twos) {
    usedIds.add(two.id);
    if (isRedSuit(two.suit)) {
      details.push({ label: `Thối Heo đỏ (${formatCardShort(two)})`, multiplier: 2 });
    } else {
      details.push({ label: `Thối Heo đen (${formatCardShort(two)})`, multiplier: 1 });
    }
  }

  // Check Tứ quý (non-2)
  for (const [rank, group] of rankMap) {
    if (rank < 12 && group.length === 4) {
      for (const c of group) usedIds.add(c.id);
      details.push({
        label: `Thối Tứ quý ${RANK_LABELS[rank]}`,
        multiplier: 4,
      });
    }
  }

  // Check 4 Đôi thông / 3 Đôi thông in remaining unused cards
  const pairRanks: Rank[] = [];
  for (let r = 0; r <= 11; r++) {
    const grp = (rankMap.get(r as Rank) || []).filter((c) => !usedIds.has(c.id));
    if (grp.length >= 2) {
      pairRanks.push(r as Rank);
    }
  }

  let run: Rank[] = [];
  const flushRun = () => {
    if (run.length >= 4) {
      details.push({
        label: `Thối ${run.length} Đôi thông`,
        multiplier: 5,
      });
    } else if (run.length === 3) {
      details.push({
        label: 'Thối 3 Đôi thông',
        multiplier: 3,
      });
    }
    run = [];
  };

  for (const r of pairRanks) {
    if (run.length === 0 || r === run[run.length - 1] + 1) {
      run.push(r);
    } else {
      flushRun();
      run = [r];
    }
  }
  flushRun();

  const totalMultiplier = details.reduce((s, d) => s + d.multiplier, 0);
  return { totalMultiplier, details };
}

export function findThreeSpadeOwner(hands: Card[][]): number {
  for (let i = 0; i < hands.length; i++) {
    if (hands[i].some((c) => c.value === 0)) {
      return i;
    }
  }
  return 0;
}
