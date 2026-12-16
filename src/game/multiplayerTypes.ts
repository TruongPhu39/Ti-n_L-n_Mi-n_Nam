import type { Card, ComboInfo, GameMode } from './tienLenEngine';

export type RoomPhase = 'LOBBY' | 'PLAYING' | 'ROUND_SUMMARY';

export interface PublicSeatState {
  seatIndex: number;
  occupied: boolean;
  isHuman: boolean;
  isHost: boolean;
  isConnected: boolean;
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

export type ClientToServerMessage =
  | {
      type: 'room:create';
      playerName: string;
      playerToken: string;
      mode: GameMode;
      bet: number;
      fillWithAI: boolean;
    }
  | {
      type: 'room:join';
      roomCode: string;
      playerName: string;
      playerToken: string;
    }
  | {
      type: 'room:rejoin';
      roomCode: string;
      playerToken: string;
    }
  | {
      type: 'room:leave';
      roomCode: string;
      playerToken: string;
    }
  | {
      type: 'room:updateSettings';
      roomCode: string;
      playerToken: string;
      mode: GameMode;
      bet: number;
      fillWithAI: boolean;
    }
  | {
      type: 'game:start';
      roomCode: string;
      playerToken: string;
    }
  | {
      type: 'game:play';
      roomCode: string;
      playerToken: string;
      cardIds: string[];
    }
  | {
      type: 'game:pass';
      roomCode: string;
      playerToken: string;
    }
  | {
      type: 'room:chat';
      roomCode: string;
      playerToken: string;
      text: string;
    };

export type ServerToClientMessage =
  | {
      type: 'room:state';
      state: ClientRoomState;
    }
  | {
      type: 'room:error';
      message: string;
    }
  | {
      type: 'room:callout';
      text: string;
      kind?: 'chop' | 'info' | 'win';
    }
  | {
      type: 'room:chat';
      message: ChatBubbleMessage;
    }
  | {
      type: 'room:left';
    };
