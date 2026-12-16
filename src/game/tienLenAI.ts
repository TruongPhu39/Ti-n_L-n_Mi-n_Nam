import {
  analyzeCombo,
  canBeat,
  Card,
  ComboInfo,
  Difficulty,
  isChopPlay,
  Rank,
  sortCardsByValue,
} from './tienLenEngine.ts';

/**
 * Generates all valid combos in `hand` that can be played given `target`
 * and optional `mustIncludeCardValue` (e.g. 0 for 3♠ on first turn).
 */
export function findAllValidPlays(
  hand: Card[],
  target: ComboInfo | null,
  mustIncludeCardValue?: number
): ComboInfo[] {
  const sorted = sortCardsByValue(hand);
  const candidates: ComboInfo[] = [];

  const rankMap = new Map<Rank, Card[]>();
  for (const c of sorted) {
    const arr = rankMap.get(c.rank) || [];
    arr.push(c);
    rankMap.set(c.rank, arr);
  }

  // Helper to push if valid
  const tryPush = (cards: Card[]) => {
    if (
      mustIncludeCardValue !== undefined &&
      !cards.some((c) => c.value === mustIncludeCardValue)
    ) {
      return;
    }
    const combo = analyzeCombo(cards);
    if (combo && canBeat(combo, target)) {
      candidates.push(combo);
    }
  };

  // 1. Singles
  if (!target || target.type === 'SINGLE') {
    for (const c of sorted) {
      tryPush([c]);
    }
  }

  // 2. Pairs
  if (!target || target.type === 'PAIR') {
    for (const [, grp] of rankMap) {
      if (grp.length >= 2) {
        // Generate all 2-card combinations of this rank so suit-based beating works
        for (let i = 0; i < grp.length; i++) {
          for (let j = i + 1; j < grp.length; j++) {
            tryPush([grp[i], grp[j]]);
          }
        }
      }
    }
  }

  // 3. Triples
  if (!target || target.type === 'TRIPLE') {
    for (const [, grp] of rankMap) {
      if (grp.length >= 3) {
        for (let i = 0; i < grp.length; i++) {
          for (let j = i + 1; j < grp.length; j++) {
            for (let k = j + 1; k < grp.length; k++) {
              tryPush([grp[i], grp[j], grp[k]]);
            }
          }
        }
      }
    }
  }

  // 4. Four of a kind (Tứ quý) - can always beat singles/pairs of 2 or 3-đôi-thông
  for (const [, grp] of rankMap) {
    if (grp.length === 4) {
      tryPush(grp);
    }
  }

  // 5. Straights (Sảnh)
  if (!target || target.type === 'STRAIGHT') {
    const minLen = target ? target.length : 3;
    const maxLen = target ? target.length : 12;

    for (let startRank = 0; startRank <= 11 - minLen + 1; startRank++) {
      for (let len = minLen; len <= maxLen; len++) {
        if (startRank + len - 1 > 11) break;
        let hasAll = true;
        for (let r = startRank; r < startRank + len; r++) {
          if (!rankMap.has(r as Rank)) {
            hasAll = false;
            break;
          }
        }
        if (!hasAll) continue;

        // Build straight picking lowest card for each rank, except highest rank
        // where we try every available suit to beat target's top suit if needed,
        // and also ensure mustIncludeCardValue is included if required.
        const baseCards: Card[] = [];
        for (let r = startRank; r < startRank + len - 1; r++) {
          const grp = rankMap.get(r as Rank)!;
          const forced =
            mustIncludeCardValue !== undefined
              ? grp.find((c) => c.value === mustIncludeCardValue)
              : undefined;
          baseCards.push(forced ?? grp[0]);
        }

        const topGrp = rankMap.get((startRank + len - 1) as Rank)!;
        for (const topCard of topGrp) {
          tryPush([...baseCards, topCard]);
        }
      }
    }
  }

  // 6. Consecutive Pairs (Đôi thông) - 3, 4, 5 pairs
  for (let pairLen = 3; pairLen <= 5; pairLen++) {
    for (let startRank = 0; startRank <= 11 - pairLen + 1; startRank++) {
      let hasAllPairs = true;
      for (let r = startRank; r < startRank + pairLen; r++) {
        if ((rankMap.get(r as Rank)?.length ?? 0) < 2) {
          hasAllPairs = false;
          break;
        }
      }
      if (!hasAllPairs) continue;

      const basePairs: Card[] = [];
      for (let r = startRank; r < startRank + pairLen - 1; r++) {
        const grp = rankMap.get(r as Rank)!;
        const forcedIdx =
          mustIncludeCardValue !== undefined
            ? grp.findIndex((c) => c.value === mustIncludeCardValue)
            : -1;
        if (forcedIdx > 0) {
          basePairs.push(grp[0], grp[forcedIdx]);
        } else {
          basePairs.push(grp[0], grp[1]);
        }
      }

      const topGrp = rankMap.get((startRank + pairLen - 1) as Rank)!;
      for (let i = 0; i < topGrp.length; i++) {
        for (let j = i + 1; j < topGrp.length; j++) {
          tryPush([...basePairs, topGrp[i], topGrp[j]]);
        }
      }
    }
  }

  // Deduplicate identical card ID sets
  const seen = new Set<string>();
  const unique: ComboInfo[] = [];
  for (const combo of candidates) {
    const key = combo.cards.map((c) => c.id).join('|');
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(combo);
    }
  }

  return unique;
}

/**
 * Chooses the smartest move for AI (or for the player Hint system).
 */
export function chooseBestPlay(
  hand: Card[],
  target: ComboInfo | null,
  difficulty: Difficulty,
  otherCardCounts: number[],
  mustIncludeCardValue?: number
): ComboInfo | null {
  const validPlays = findAllValidPlays(hand, target, mustIncludeCardValue);
  if (validPlays.length === 0) return null;

  // Immediate win!
  const winningPlay = validPlays.find((p) => p.cards.length === hand.length);
  if (winningPlay) return winningPlay;

  // Count rank frequencies to avoid breaking Tứ quý / Sám / Đôi thông unnecessarily
  const rankCounts = new Map<Rank, number>();
  for (const c of hand) {
    rankCounts.set(c.rank, (rankCounts.get(c.rank) || 0) + 1);
  }

  const minOpponentCards = Math.min(...otherCardCounts, 13);
  const opponentCloseToWin = minOpponentCards <= 3;

  // Easy AI: picks a valid play somewhat randomly from the lower half
  if (difficulty === 'EASY' && target !== null) {
    const sortedByTop = [...validPlays].sort((a, b) => a.topValue - b.topValue);
    const maxIdx = Math.min(sortedByTop.length, 3);
    return sortedByTop[Math.floor(Math.random() * maxIdx)];
  }

  // Score each play
  const scored = validPlays.map((play) => {
    let score = 0;

    // 1. When leading a fresh round: prefer multi-card combos (straights, pairs, triples)
    if (target === null) {
      score += play.cards.length * 18;
      if (play.type === 'STRAIGHT') score += 16;
      if (play.type === 'PAIR') score += 8;
      if (play.type === 'TRIPLE') score += 12;
      // Prefer shedding lower cards first
      score -= play.topRank * 3;
      // Avoid leading with 2s early unless opponent is about to win or hand is small
      if (play.topRank === 12 && hand.length > 4) {
        score -= 45;
      }
      // Avoid wasting Tứ quý / Đôi thông as a lead unless needed
      if (
        (play.type === 'FOUR_OF_A_KIND' || play.type === 'CONSECUTIVE_PAIRS') &&
        hand.length > play.cards.length + 1
      ) {
        score -= 30;
      }
    } else {
      // Countering an existing trick
      // Prefer lower winning play to conserve strong cards
      score -= play.topValue * 1.2;

      // Chặt Heo / Hàng bonus!
      if (isChopPlay(play, target)) {
        score += 120;
      }

      // If opponent is close to winning (<= 3 cards), play aggressively!
      if (opponentCloseToWin && play.topRank >= 10) {
        score += 35;
      }

      // Penalize breaking triples/quads for a single or pair
      if (play.type === 'SINGLE') {
        const count = rankCounts.get(play.topRank) || 1;
        if (count === 4) score -= 50;
        else if (count === 3) score -= 24;
        else if (count === 2) score -= 12;
      } else if (play.type === 'PAIR') {
        const count = rankCounts.get(play.topRank) || 2;
        if (count === 4) score -= 45;
        else if (count === 3) score -= 18;
      }
    }

    // Slight bonus if play leaves 1 strong card or clean pairs
    if (hand.length - play.cards.length <= 2) {
      score += 20;
    }

    return { play, score };
  });

  scored.sort((a, b) => b.score - a.score);

  // Hard AI always picks top; Medium AI occasionally passes if it would break a bomb/2 unnecessarily
  if (
    difficulty === 'MEDIUM' &&
    target !== null &&
    hand.length > 5 &&
    !opponentCloseToWin &&
    scored[0].play.topRank === 12 &&
    target.topRank < 10 &&
    Math.random() < 0.35
  ) {
    return null;
  }

  return scored[0].play;
}
