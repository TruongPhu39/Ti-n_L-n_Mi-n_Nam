import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatBubbleMessage,
  ClientRoomState,
  ClientToServerMessage,
  ServerToClientMessage,
} from '../game/multiplayerTypes';
import type { GameMode } from '../game/tienLenEngine';
import { soundFX } from '../game/soundEffects';

const TOKEN_KEY = 'tien_len_player_token_v1';
const ACTIVE_ROOM_KEY = 'tien_len_active_room_v1';

function getOrCreatePlayerToken(): string {
  try {
    const existing = sessionStorage.getItem(TOKEN_KEY);
    if (existing) return existing;
    const token =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(TOKEN_KEY, token);
    return token;
  } catch {
    return `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function useMultiplayerRoom() {
  const playerTokenRef = useRef<string>(getOrCreatePlayerToken());
  const wsRef = useRef<WebSocket | null>(null);
  const pendingQueueRef = useRef<ClientToServerMessage[]>([]);
  const reconnectTimerRef = useRef<number | null>(null);
  const calloutTimerRef = useRef<number | null>(null);
  const manualLeaveRef = useRef<boolean>(false);

  const [connected, setConnected] = useState(false);
  const [roomState, setRoomState] = useState<ClientRoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [callout, setCallout] = useState<string | null>(null);
  const [chatHistory, setChatHistory] = useState<ChatBubbleMessage[]>([]);
  const [seatBubbles, setSeatBubbles] = useState<
    Record<number, ChatBubbleMessage>
  >({});

  const roomStateRef = useRef<ClientRoomState | null>(null);
  roomStateRef.current = roomState;

  const connect = useCallback(() => {
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      setError(null);

      // Rejoin active room if disconnected mid-session
      const activeRoom =
        roomStateRef.current?.roomCode ||
        (() => {
          try {
            return sessionStorage.getItem(ACTIVE_ROOM_KEY);
          } catch {
            return null;
          }
        })();

      if (activeRoom && pendingQueueRef.current.length === 0) {
        ws.send(
          JSON.stringify({
            type: 'room:rejoin',
            roomCode: activeRoom,
            playerToken: playerTokenRef.current,
          } satisfies ClientToServerMessage)
        );
      }

      while (pendingQueueRef.current.length > 0) {
        const msg = pendingQueueRef.current.shift()!;
        ws.send(JSON.stringify(msg));
      }
    };

    ws.onmessage = (event) => {
      let msg: ServerToClientMessage;
      try {
        msg = JSON.parse(event.data) as ServerToClientMessage;
      } catch {
        return;
      }

      if (msg.type === 'room:state') {
        const prev = roomStateRef.current;
        setRoomState(msg.state);
        setError(null);
        try {
          sessionStorage.setItem(ACTIVE_ROOM_KEY, msg.state.roomCode);
        } catch {
          // ignore
        }

        // Play subtle audio feedback on state transitions
        if (prev) {
          if (
            prev.phase !== 'PLAYING' &&
            msg.state.phase === 'PLAYING'
          ) {
            soundFX.playDeal();
          } else if (
            prev.phase === 'PLAYING' &&
            msg.state.phase === 'ROUND_SUMMARY'
          ) {
            const myRank = msg.state.roundSummaries.find(
              (s) => s.seatIndex === msg.state.mySeatIndex
            )?.rank;
            if (myRank === 1) soundFX.playWin();
            else soundFX.playLose();
          } else if (
            msg.state.lastPlay &&
            (!prev.lastPlay ||
              prev.lastPlay.seatIndex !== msg.state.lastPlay.seatIndex ||
              prev.lastPlay.combo.topValue !== msg.state.lastPlay.combo.topValue)
          ) {
            soundFX.playCard();
          }
        }
        return;
      }

      if (msg.type === 'room:error') {
        setError(msg.message);
        return;
      }

      if (msg.type === 'room:callout') {
        setCallout(msg.text);
        if (msg.kind === 'chop') {
          soundFX.playChop();
        }
        if (calloutTimerRef.current !== null) {
          window.clearTimeout(calloutTimerRef.current);
        }
        calloutTimerRef.current = window.setTimeout(() => {
          setCallout(null);
        }, 2500);
        return;
      }

      if (msg.type === 'room:chat') {
        const chatMsg = msg.message;
        setChatHistory((prev) => [...prev.slice(-24), chatMsg]);
        setSeatBubbles((prev) => ({ ...prev, [chatMsg.seatIndex]: chatMsg }));
        window.setTimeout(() => {
          setSeatBubbles((prev) => {
            if (prev[chatMsg.seatIndex]?.id !== chatMsg.id) return prev;
            const copy = { ...prev };
            delete copy[chatMsg.seatIndex];
            return copy;
          });
        }, 4000);
        return;
      }

      if (msg.type === 'room:left') {
        setRoomState(null);
        setChatHistory([]);
        setSeatBubbles({});
        try {
          sessionStorage.removeItem(ACTIVE_ROOM_KEY);
        } catch {
          // ignore
        }
      }
    };

    ws.onclose = () => {
      setConnected(false);
      wsRef.current = null;
      if (!manualLeaveRef.current && roomStateRef.current) {
        if (reconnectTimerRef.current !== null) {
          window.clearTimeout(reconnectTimerRef.current);
        }
        reconnectTimerRef.current = window.setTimeout(() => {
          connect();
        }, 1200);
      }
    };
  }, []);

  useEffect(() => {
    // Auto-rejoin if user refreshed inside an active room
    try {
      const savedRoom = sessionStorage.getItem(ACTIVE_ROOM_KEY);
      if (savedRoom) {
        connect();
      }
    } catch {
      // ignore
    }

    return () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (calloutTimerRef.current !== null) {
        window.clearTimeout(calloutTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [connect]);

  const sendMessage = useCallback(
    (msg: ClientToServerMessage) => {
      manualLeaveRef.current = false;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(msg));
      } else {
        pendingQueueRef.current.push(msg);
        connect();
      }
    },
    [connect]
  );

  const createRoom = useCallback(
    (params: {
      playerName: string;
      mode: GameMode;
      bet: number;
      fillWithAI: boolean;
    }) => {
      setError(null);
      setChatHistory([]);
      sendMessage({
        type: 'room:create',
        playerName: params.playerName,
        playerToken: playerTokenRef.current,
        mode: params.mode,
        bet: params.bet,
        fillWithAI: params.fillWithAI,
      });
    },
    [sendMessage]
  );

  const joinRoom = useCallback(
    (params: { roomCode: string; playerName: string }) => {
      setError(null);
      setChatHistory([]);
      sendMessage({
        type: 'room:join',
        roomCode: params.roomCode.trim().toUpperCase(),
        playerName: params.playerName,
        playerToken: playerTokenRef.current,
      });
    },
    [sendMessage]
  );

  const leaveRoom = useCallback(() => {
    manualLeaveRef.current = true;
    const code = roomStateRef.current?.roomCode;
    if (code) {
      sendMessage({
        type: 'room:leave',
        roomCode: code,
        playerToken: playerTokenRef.current,
      });
    }
    setRoomState(null);
    setChatHistory([]);
    setSeatBubbles({});
    try {
      sessionStorage.removeItem(ACTIVE_ROOM_KEY);
    } catch {
      // ignore
    }
  }, [sendMessage]);

  const updateSettings = useCallback(
    (params: { mode: GameMode; bet: number; fillWithAI: boolean }) => {
      const code = roomStateRef.current?.roomCode;
      if (!code) return;
      sendMessage({
        type: 'room:updateSettings',
        roomCode: code,
        playerToken: playerTokenRef.current,
        mode: params.mode,
        bet: params.bet,
        fillWithAI: params.fillWithAI,
      });
    },
    [sendMessage]
  );

  const startGame = useCallback(() => {
    const code = roomStateRef.current?.roomCode;
    if (!code) return;
    sendMessage({
      type: 'game:start',
      roomCode: code,
      playerToken: playerTokenRef.current,
    });
  }, [sendMessage]);

  const playCards = useCallback(
    (cardIds: string[]) => {
      const code = roomStateRef.current?.roomCode;
      if (!code) return;
      sendMessage({
        type: 'game:play',
        roomCode: code,
        playerToken: playerTokenRef.current,
        cardIds,
      });
    },
    [sendMessage]
  );

  const passTurn = useCallback(() => {
    const code = roomStateRef.current?.roomCode;
    if (!code) return;
    soundFX.playPass();
    sendMessage({
      type: 'game:pass',
      roomCode: code,
      playerToken: playerTokenRef.current,
    });
  }, [sendMessage]);

  const sendChat = useCallback(
    (text: string) => {
      const code = roomStateRef.current?.roomCode;
      if (!code || !text.trim()) return;
      sendMessage({
        type: 'room:chat',
        roomCode: code,
        playerToken: playerTokenRef.current,
        text: text.trim(),
      });
    },
    [sendMessage]
  );

  const clearError = useCallback(() => setError(null), []);

  return {
    connected,
    roomState,
    error,
    callout,
    chatHistory,
    seatBubbles,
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
