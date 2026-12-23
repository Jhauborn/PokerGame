import { io, type Socket } from 'socket.io-client';
import type {
  AckResponse,
  ClientToServerEvents,
  ServerToClientEvents
} from '@pokergame/shared';

export type TypedClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socketInstance: TypedClientSocket | null = null;

export function getSocket(): TypedClientSocket {
  if (!socketInstance) {
    socketInstance = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 4000,
      timeout: 10000
    });
  }
  return socketInstance;
}

export function emitWithAck<T>(
  event: keyof ClientToServerEvents,
  payload?: unknown,
  timeoutMs = 8000
): Promise<AckResponse<T>> {
  const socket = getSocket();
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ ok: false, error: '网络响应超时，请检查连接后重试' });
      }
    }, timeoutMs);

    const callback = (res: AckResponse<T>) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(res);
      }
    };

    if (payload === undefined) {
      (socket as unknown as { emit: (e: string, cb: unknown) => void }).emit(
        event,
        callback
      );
    } else {
      (
        socket as unknown as { emit: (e: string, p: unknown, cb: unknown) => void }
      ).emit(event, payload, callback);
    }
  });
}
