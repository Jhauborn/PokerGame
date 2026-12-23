import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  PlayerAction,
  RoomConfig,
  RoomJoinData,
  RoomView,
  ToastMessage
} from '@pokergame/shared';
import {
  getRoomCodeFromUrl,
  loadSession,
  saveSession,
  syncRoomCodeToUrl,
  type StoredSession
} from '../services/session';
import { emitWithAck, getSocket } from '../services/socket';

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export function useGameStore() {
  const [session, setSession] = useState<StoredSession>(() => loadSession());
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');
  const [roomView, setRoomView] = useState<RoomView | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [busy, setBusy] = useState(false);

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const roomViewRef = useRef(roomView);
  roomViewRef.current = roomView;
  const autoReconnectAttemptedRef = useRef(false);

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3000);
    },
    []
  );

  const updateStoredSession = useCallback((patch: Partial<StoredSession>) => {
    setSession((prev) => {
      const next = { ...prev, ...patch };
      saveSession(next);
      return next;
    });
  }, []);

  const attemptReconnect = useCallback(
    async (roomCode: string, silent = false): Promise<boolean> => {
      const res = await emitWithAck<RoomJoinData>('room:reconnect', {
        roomCode,
        sessionToken: sessionRef.current.sessionToken
      });
      if (res.ok) {
        setRoomView(res.data.view);
        updateStoredSession({ lastRoomCode: res.data.roomCode });
        syncRoomCodeToUrl(res.data.roomCode);
        return true;
      }
      if (!silent) {
        pushToast(res.error, 'warning');
      }
      if (res.error.includes('不存在') || res.error.includes('未在该房间')) {
        updateStoredSession({ lastRoomCode: null });
      }
      return false;
    },
    [pushToast, updateStoredSession]
  );

  useEffect(() => {
    const socket = getSocket();

    const handleConnect = () => {
      setConnectionStatus('connected');
      const activeRoomCode = roomViewRef.current?.roomCode;
      if (activeRoomCode) {
        void attemptReconnect(activeRoomCode, true);
        return;
      }

      // Auto-rejoin if the URL room matches our saved lastRoomCode on page refresh
      if (!autoReconnectAttemptedRef.current) {
        autoReconnectAttemptedRef.current = true;
        const urlRoom = getRoomCodeFromUrl();
        const savedRoom = sessionRef.current.lastRoomCode;
        if (urlRoom && savedRoom && urlRoom === savedRoom) {
          void attemptReconnect(savedRoom, true);
        }
      }
    };

    const handleDisconnect = () => {
      setConnectionStatus('reconnecting');
    };

    const handleConnectError = () => {
      setConnectionStatus('reconnecting');
    };

    const handleRoomState = (view: RoomView) => {
      setRoomView(view);
    };

    const handleToast = (toast: ToastMessage) => {
      setToasts((prev) => [...prev.slice(-2), toast]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== toast.id));
      }, 3000);
    };

    const handleError = (payload: { message: string }) => {
      pushToast(payload.message, 'warning');
    };

    const handleKicked = (payload: { reason: string }) => {
      setRoomView(null);
      updateStoredSession({ lastRoomCode: null });
      syncRoomCodeToUrl(null);
      pushToast(payload.reason || '你已被房主移出房间', 'warning');
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.on('room:state', handleRoomState);
    socket.on('room:toast', handleToast);
    socket.on('room:error', handleError);
    socket.on('room:kicked', handleKicked);

    if (socket.connected) {
      handleConnect();
    }

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.off('room:state', handleRoomState);
      socket.off('room:toast', handleToast);
      socket.off('room:error', handleError);
      socket.off('room:kicked', handleKicked);
    };
  }, [attemptReconnect, pushToast, updateStoredSession]);

  const createRoom = useCallback(
    async (nickname: string, config?: Partial<RoomConfig>): Promise<string | null> => {
      setBusy(true);
      try {
        updateStoredSession({ nickname });
        const res = await emitWithAck<RoomJoinData>('room:create', {
          nickname,
          sessionToken: sessionRef.current.sessionToken,
          config
        });
        if (!res.ok) {
          return res.error;
        }
        setRoomView(res.data.view);
        updateStoredSession({ nickname, lastRoomCode: res.data.roomCode });
        syncRoomCodeToUrl(res.data.roomCode);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [updateStoredSession]
  );

  const joinRoom = useCallback(
    async (roomCode: string, nickname: string): Promise<string | null> => {
      setBusy(true);
      try {
        updateStoredSession({ nickname });
        const res = await emitWithAck<RoomJoinData>('room:join', {
          roomCode,
          nickname,
          sessionToken: sessionRef.current.sessionToken
        });
        if (!res.ok) {
          return res.error;
        }
        setRoomView(res.data.view);
        updateStoredSession({ nickname, lastRoomCode: res.data.roomCode });
        syncRoomCodeToUrl(res.data.roomCode);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [updateStoredSession]
  );

  const leaveRoom = useCallback(async () => {
    setBusy(true);
    try {
      await emitWithAck<null>('room:leave');
      setRoomView(null);
      updateStoredSession({ lastRoomCode: null });
      syncRoomCodeToUrl(null);
    } finally {
      setBusy(false);
    }
  }, [updateStoredSession]);

  const updateConfig = useCallback(
    async (config: Partial<RoomConfig>): Promise<string | null> => {
      const res = await emitWithAck<RoomConfig>('room:update_config', { config });
      if (!res.ok) {
        pushToast(res.error, 'warning');
        return res.error;
      }
      return null;
    },
    [pushToast]
  );

  const startGame = useCallback(async () => {
    const res = await emitWithAck<null>('game:start');
    if (!res.ok) {
      pushToast(res.error, 'warning');
    }
  }, [pushToast]);

  const nextHand = useCallback(async () => {
    const res = await emitWithAck<null>('game:next_hand');
    if (!res.ok) {
      pushToast(res.error, 'warning');
    }
  }, [pushToast]);

  const sendAction = useCallback(
    async (action: PlayerAction) => {
      const res = await emitWithAck<null>('game:action', action);
      if (!res.ok) {
        pushToast(res.error, 'warning');
      }
    },
    [pushToast]
  );

  const rebuy = useCallback(
    async (amount?: number) => {
      const res = await emitWithAck<{ chips: number }>('game:rebuy', { amount });
      if (!res.ok) {
        pushToast(res.error, 'warning');
      }
    },
    [pushToast]
  );

  const revealCards = useCallback(
    async (indices: number[]) => {
      const res = await emitWithAck<null>('game:reveal_cards', { indices });
      if (!res.ok) {
        pushToast(res.error, 'warning');
      }
    },
    [pushToast]
  );

  const toggleSitOut = useCallback(
    async (sittingOut: boolean) => {
      const res = await emitWithAck<{ sittingOut: boolean }>('game:toggle_sit_out', {
        sittingOut
      });
      if (!res.ok) {
        pushToast(res.error, 'warning');
      }
    },
    [pushToast]
  );

  const kickPlayer = useCallback(
    async (playerId: string) => {
      const res = await emitWithAck<null>('room:kick_player', { playerId });
      if (!res.ok) {
        pushToast(res.error, 'warning');
      }
    },
    [pushToast]
  );

  return {
    session,
    connectionStatus,
    roomView,
    toasts,
    busy,
    pushToast,
    createRoom,
    joinRoom,
    reconnectRoom: attemptReconnect,
    leaveRoom,
    updateConfig,
    startGame,
    nextHand,
    sendAction,
    rebuy,
    revealCards,
    toggleSitOut,
    kickPlayer
  };
}
