import type { Card, ComboInfo, ComboType, GameMode } from './tienLenEngine';

export type RoomPhase = 'LOBBY' | 'PLAYING' | 'ROUND_SUMMARY';

export interface PublicSeatState {
  seatIndex: number;
  occupied: boolean;
  isHuman: boolean;
  isHost: boolean;
  isConnected: boolean;
  uid: string;
  name: string;
  avatarUrl: string;
  initials: string;
  xu: number;
  cardCount: number;
  hasPassed: boolean;
  finishRank: number | null;
  lastActionText: string | null;
}

export interface RoomRoundSummaryItem {
  seatIndex: number;
  name: string;
  isHuman: boolean;
  rank: number;
  remainingCards: Card[];
  netChange: number;
  notes: string[];
  newBalance: number;
}

export interface ClientRoomState {
  roomCode: string;
  phase: RoomPhase;
  mode: GameMode;
  bet: number;
  fillWithAI: boolean;
  roundNumber: number;
  hostSeatIndex: number;
  mySeatIndex: number;
  myHand: Card[];
  seats: PublicSeatState[];
  currentTurn: number;
  lastPlay: {
    seatIndex: number;
    combo: ComboInfo;
  } | null;
  previousPlay: {
    seatIndex: number;
    combo: ComboInfo;
  } | null;
  mustInclude3Spade: boolean;
  instantWinReason: string | null;
  roundSummaries: RoomRoundSummaryItem[];
}

export interface ChatBubbleMessage {
  id: string;
  seatIndex: number;
  senderName: string;
  text: string;
  timestamp: number;
}

export interface FirestorePlayRecord {
  seatIndex: number;
  cardIds: string[];
  type: ComboType;
  topValue: number;
  topRank: number;
  length: number;
  pairCount: number;
  label: string;
}

export interface FirestoreSeatRecord {
  seatIndex: number;
  occupied: boolean;
  isHuman: boolean;
  uid: string;
  name: string;
  avatarUrl: string;
  initials: string;
  xu: number;
  cardCount: number;
  hasPassed: boolean;
  finishRank: number;
  lastActionText: string;
}

export interface FirestoreSummaryRecord {
  seatIndex: number;
  name: string;
  isHuman: boolean;
  rank: number;
  remainingCardIds: string[];
  netChange: number;
  notes: string[];
  newBalance: number;
}

export interface FirestoreRoomDoc {
  roomCode: string;
  hostUid: string;
  phase: RoomPhase;
  mode: GameMode;
  bet: number;
  fillWithAI: boolean;
  roundNumber: number;
  hostSeatIndex: number;
  currentTurn: number;
  memberUids: string[];
  seats: FirestoreSeatRecord[];
  lastPlay: FirestorePlayRecord | null;
  previousPlay: FirestorePlayRecord | null;
  finishOrder: number[];
  mustInclude3Spade: boolean;
  lastWinnerSeat: number;
  midRoundChopNet: number[];
  chopNotes: string[];
  calloutText: string;
  instantWinReason: string;
  roundSummaries: FirestoreSummaryRecord[];
  createdAt?: unknown;
  updatedAt?: unknown;
}
