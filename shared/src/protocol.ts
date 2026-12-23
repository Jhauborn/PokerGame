import type { PlayerAction, RoomConfig, RoomView } from './texas-holdem.js';

export type AckResponse<T = null> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface CreateRoomPayload {
  nickname: string;
  sessionToken: string;
  config?: Partial<RoomConfig>;
}

export interface JoinRoomPayload {
  roomCode: string;
  nickname: string;
  sessionToken: string;
}

export interface ReconnectRoomPayload {
  roomCode: string;
  sessionToken: string;
}

export interface UpdateConfigPayload {
  config: Partial<RoomConfig>;
}

export interface RebuyPayload {
  amount?: number;
}

export interface RevealCardsPayload {
  /** Indices of hole cards to reveal: [0], [1], or [0, 1] */
  indices: number[];
}

export interface ToggleSitOutPayload {
  sittingOut: boolean;
}

export interface KickPlayerPayload {
  playerId: string;
}

export interface RoomJoinData {
  roomCode: string;
  playerId: string;
  view: RoomView;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'info' | 'success' | 'warning';
}

export interface ClientToServerEvents {
  'room:create': (
    payload: CreateRoomPayload,
    ack: (res: AckResponse<RoomJoinData>) => void
  ) => void;
  'room:join': (
    payload: JoinRoomPayload,
    ack: (res: AckResponse<RoomJoinData>) => void
  ) => void;
  'room:reconnect': (
    payload: ReconnectRoomPayload,
    ack: (res: AckResponse<RoomJoinData>) => void
  ) => void;
  'room:leave': (ack?: (res: AckResponse<null>) => void) => void;
  'room:update_config': (
    payload: UpdateConfigPayload,
    ack: (res: AckResponse<RoomConfig>) => void
  ) => void;
  'game:start': (ack: (res: AckResponse<null>) => void) => void;
  'game:action': (
    payload: PlayerAction,
    ack: (res: AckResponse<null>) => void
  ) => void;
  'game:rebuy': (
    payload: RebuyPayload,
    ack: (res: AckResponse<{ chips: number }>) => void
  ) => void;
  'game:next_hand': (ack: (res: AckResponse<null>) => void) => void;
  'game:reveal_cards': (
    payload: RevealCardsPayload,
    ack: (res: AckResponse<null>) => void
  ) => void;
  'game:toggle_sit_out': (
    payload: ToggleSitOutPayload,
    ack: (res: AckResponse<{ sittingOut: boolean }>) => void
  ) => void;
  'room:kick_player': (
    payload: KickPlayerPayload,
    ack: (res: AckResponse<null>) => void
  ) => void;
}

export interface ServerToClientEvents {
  'room:state': (view: RoomView) => void;
  'room:toast': (toast: ToastMessage) => void;
  'room:error': (payload: { message: string }) => void;
  'room:kicked': (payload: { reason: string }) => void;
}
