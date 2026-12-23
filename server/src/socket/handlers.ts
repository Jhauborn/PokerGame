import { randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  ToastMessage
} from '@pokergame/shared';
import { buildRoomView } from '../rooms/player-view.js';
import type { RoomManager, RoomRecord } from '../rooms/room-manager.js';

export type TypedIOServer = Server<ClientToServerEvents, ServerToClientEvents>;

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  return '操作失败，请稍后重试';
}

export function broadcastRoomState(io: TypedIOServer, room: RoomRecord): void {
  for (const session of room.sessions.values()) {
    if (session.connected && session.socketId) {
      const view = buildRoomView(room, session.playerId);
      io.to(session.socketId).emit('room:state', view);
    }
  }
}

export function broadcastToast(
  io: TypedIOServer,
  room: RoomRecord,
  text: string,
  tone: ToastMessage['tone'] = 'info'
): void {
  const toast: ToastMessage = {
    id: randomUUID(),
    text,
    tone
  };
  for (const session of room.sessions.values()) {
    if (session.connected && session.socketId) {
      io.to(session.socketId).emit('room:toast', toast);
    }
  }
}

export function bindSocketHandlers(
  io: TypedIOServer,
  roomManager: RoomManager
): void {
  io.on('connection', (socket) => {
    socket.on('room:create', (payload, ack) => {
      try {
        const { room, playerId } = roomManager.createRoom({
          socketId: socket.id,
          nickname: payload?.nickname ?? '',
          sessionToken: payload?.sessionToken ?? '',
          config: payload?.config
        });
        const view = buildRoomView(room, playerId);
        ack?.({ ok: true, data: { roomCode: room.roomCode, playerId, view } });
        broadcastRoomState(io, room);
      } catch (err) {
        ack?.({ ok: false, error: getErrorMessage(err) });
      }
    });

    socket.on('room:join', (payload, ack) => {
      try {
        const { room, playerId, reconnected } = roomManager.joinRoom({
          socketId: socket.id,
          roomCode: payload?.roomCode ?? '',
          nickname: payload?.nickname ?? '',
          sessionToken: payload?.sessionToken ?? ''
        });
        const player = room.state.players.find((p) => p.id === playerId);
        const view = buildRoomView(room, playerId);
        ack?.({ ok: true, data: { roomCode: room.roomCode, playerId, view } });
        broadcastRoomState(io, room);
        if (player) {
          broadcastToast(
            io,
            room,
            reconnected
              ? `${player.nickname} 重新连回牌桌`
              : `${player.nickname} 加入了房间`,
            'info'
          );
        }
      } catch (err) {
        ack?.({ ok: false, error: getErrorMessage(err) });
      }
    });

    socket.on('room:reconnect', (payload, ack) => {
      try {
        const { room, playerId } = roomManager.reconnectRoom({
          socketId: socket.id,
          roomCode: payload?.roomCode ?? '',
          sessionToken: payload?.sessionToken ?? ''
        });
        const player = room.state.players.find((p) => p.id === playerId);
        const view = buildRoomView(room, playerId);
        ack?.({ ok: true, data: { roomCode: room.roomCode, playerId, view } });
        broadcastRoomState(io, room);
        if (player) {
          broadcastToast(io, room, `${player.nickname} 已恢复连接`, 'success');
        }
      } catch (err) {
        ack?.({ ok: false, error: getErrorMessage(err) });
      }
    });

    socket.on('room:leave', (ack) => {
      try {
        const result = roomManager.leaveRoom(socket.id);
        ack?.({ ok: true, data: null });
        if (result && result.room && !result.roomDeleted) {
          broadcastRoomState(io, result.room);
          broadcastToast(io, result.room, `${result.nickname} 离开了房间`, 'warning');
        }
      } catch (err) {
        ack?.({ ok: false, error: getErrorMessage(err) });
      }
    });

    socket.on('room:update_config', (payload, ack) => {
      try {
        const { room, appliedImmediately, config } = roomManager.updateConfig(
          socket.id,
          payload?.config ?? {}
        );
        ack?.({ ok: true, data: config });
        broadcastRoomState(io, room);
        broadcastToast(
          io,
          room,
          appliedImmediately
            ? `房主已更新参数：盲注 ${config.smallBlind}/${config.bigBlind}，初始筹码 ${config.startingChips}`
            : `房主已修改参数，将在下一手生效`,
          'info'
        );
      } catch (err) {
        ack?.({ ok: false, error: getErrorMessage(err) });
      }
    });

    socket.on('game:start', (ack) => {
      try {
        const room = roomManager.startGame(socket.id);
        ack?.({ ok: true, data: null });
        broadcastRoomState(io, room);
        broadcastToast(io, room, `第 ${room.state.handNumber} 手开始`, 'success');
      } catch (err) {
        ack?.({ ok: false, error: getErrorMessage(err) });
      }
    });

    socket.on('game:next_hand', (ack) => {
      try {
        const room = roomManager.nextHand(socket.id);
        ack?.({ ok: true, data: null });
        broadcastRoomState(io, room);
        broadcastToast(io, room, `第 ${room.state.handNumber} 手开始`, 'success');
      } catch (err) {
        ack?.({ ok: false, error: getErrorMessage(err) });
      }
    });

    socket.on('game:action', (payload, ack) => {
      try {
        const room = roomManager.performAction(socket.id, payload);
        ack?.({ ok: true, data: null });
        broadcastRoomState(io, room);
      } catch (err) {
        const message = getErrorMessage(err);
        ack?.({ ok: false, error: message });
        socket.emit('room:error', { message });
      }
    });

    socket.on('game:rebuy', (payload, ack) => {
      try {
        const { room, nickname, chips } = roomManager.rebuy(
          socket.id,
          payload?.amount
        );
        ack?.({ ok: true, data: { chips } });
        broadcastRoomState(io, room);
        broadcastToast(io, room, `${nickname} 已补充筹码至 ${chips}`, 'success');
      } catch (err) {
        ack?.({ ok: false, error: getErrorMessage(err) });
      }
    });

    socket.on('game:reveal_cards', (payload, ack) => {
      try {
        const { room, nickname, count } = roomManager.revealCards(
          socket.id,
          payload?.indices ?? []
        );
        ack?.({ ok: true, data: null });
        broadcastRoomState(io, room);
        broadcastToast(
          io,
          room,
          count >= 2 ? `${nickname} 亮出了两张底牌` : `${nickname} 亮出了一张底牌`,
          'info'
        );
      } catch (err) {
        ack?.({ ok: false, error: getErrorMessage(err) });
      }
    });

    socket.on('game:toggle_sit_out', (payload, ack) => {
      try {
        const { room, nickname, sittingOut } = roomManager.toggleSitOut(
          socket.id,
          Boolean(payload?.sittingOut)
        );
        ack?.({ ok: true, data: { sittingOut } });
        broadcastRoomState(io, room);
        broadcastToast(
          io,
          room,
          sittingOut ? `${nickname} 已留座暂离（下局不发牌）` : `${nickname} 已回到牌局`,
          'info'
        );
      } catch (err) {
        ack?.({ ok: false, error: getErrorMessage(err) });
      }
    });

    socket.on('room:kick_player', (payload, ack) => {
      try {
        const { room, kickedSocketId, kickedNickname } = roomManager.kickPlayer(
          socket.id,
          payload?.playerId ?? ''
        );
        ack?.({ ok: true, data: null });
        if (kickedSocketId) {
          io.to(kickedSocketId).emit('room:kicked', {
            reason: '你已被房主移出房间'
          });
        }
        broadcastRoomState(io, room);
        broadcastToast(io, room, `房主已将 ${kickedNickname} 移出房间`, 'warning');
      } catch (err) {
        ack?.({ ok: false, error: getErrorMessage(err) });
      }
    });

    socket.on('disconnect', () => {
      const result = roomManager.handleDisconnect(socket.id);
      if (result) {
        broadcastRoomState(io, result.room);
      }
    });
  });
}
