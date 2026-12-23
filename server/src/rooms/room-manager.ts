import { randomInt, randomUUID } from 'node:crypto';
import {
  DEFAULT_ROOM_CONFIG,
  type PlayerAction,
  type RoomConfig
} from '@pokergame/shared';
import { SERVER_CONFIG } from '../config.js';
import {
  applyAction,
  createInitialTableState,
  getAllowedActions,
  rebuyPlayer,
  removePlayer,
  revealHoleCards,
  seatPlayer,
  setPlayerSittingOut,
  startHand,
  type TexasHoldemState
} from '../engine/texas-holdem/index.js';
import type { PlayerSessionInfo, RoomViewSource } from './player-view.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_LENGTH = 6;

export interface RoomRecord extends RoomViewSource {
  sessions: Map<string, PlayerSessionInfo>;
  lastActivityAt: number;
  actionTimer: ReturnType<typeof setTimeout> | null;
}

interface SocketMembership {
  roomCode: string;
  playerId: string;
}

export interface RoomManagerHooks {
  onRoomUpdated?: (room: RoomRecord, toastText?: string) => void;
}

function sanitizeNickname(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length === 0) {
    throw new Error('请输入昵称');
  }
  if (trimmed.length > 16) {
    return trimmed.slice(0, 16);
  }
  return trimmed;
}

function sanitizeRoomCode(raw: string): string {
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    throw new Error('请输入 6 位有效房间号');
  }
  return code;
}

function sanitizeSessionToken(raw: string): string {
  const token = raw.trim();
  if (token.length < 8 || token.length > 128) {
    throw new Error('无效的会话标识');
  }
  return token;
}

function validateAndMergeConfig(
  base: RoomConfig,
  partial?: Partial<RoomConfig>
): RoomConfig {
  const merged: RoomConfig = {
    startingChips: partial?.startingChips ?? base.startingChips,
    smallBlind: partial?.smallBlind ?? base.smallBlind,
    bigBlind: partial?.bigBlind ?? base.bigBlind,
    actionTimeoutSec: partial?.actionTimeoutSec ?? base.actionTimeoutSec,
    maxPlayers: partial?.maxPlayers ?? base.maxPlayers
  };

  if (
    !Number.isInteger(merged.startingChips) ||
    merged.startingChips < 100 ||
    merged.startingChips > 1_000_000
  ) {
    throw new Error('初始筹码需为 100 ~ 1,000,000 的整数');
  }
  if (
    !Number.isInteger(merged.smallBlind) ||
    merged.smallBlind < 1 ||
    merged.smallBlind > 100_000
  ) {
    throw new Error('小盲注需为正整数');
  }
  if (
    !Number.isInteger(merged.bigBlind) ||
    merged.bigBlind < merged.smallBlind ||
    merged.bigBlind > Math.floor(merged.startingChips / 2)
  ) {
    throw new Error('大盲注需不小于小盲注且不超过初始筹码的一半');
  }
  if (
    !Number.isInteger(merged.actionTimeoutSec) ||
    (merged.actionTimeoutSec !== 0 &&
      (merged.actionTimeoutSec < 10 || merged.actionTimeoutSec > 120))
  ) {
    throw new Error('行动倒计时需为 0（关闭）或 10 ~ 120 秒');
  }
  if (
    !Number.isInteger(merged.maxPlayers) ||
    merged.maxPlayers < SERVER_CONFIG.minPlayers ||
    merged.maxPlayers > SERVER_CONFIG.maxPlayers
  ) {
    throw new Error('最大人数需在 2 ~ 9 人之间');
  }

  return merged;
}

export class RoomManager {
  private readonly rooms = new Map<string, RoomRecord>();
  private readonly socketMembership = new Map<string, SocketMembership>();
  private readonly hooks: RoomManagerHooks;

  constructor(hooks: RoomManagerHooks = {}) {
    this.hooks = hooks;
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
        code += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('无法生成唯一房间号，请重试');
  }

  private findFreeSeat(room: RoomRecord): number {
    const taken = new Set(room.state.players.map((p) => p.seatIndex));
    for (let seat = 0; seat < room.state.config.maxPlayers; seat += 1) {
      if (!taken.has(seat)) {
        return seat;
      }
    }
    throw new Error('房间已满');
  }

  private clearActionTimer(room: RoomRecord): void {
    if (room.actionTimer) {
      clearTimeout(room.actionTimer);
      room.actionTimer = null;
    }
    room.actionDeadlineMs = null;
  }

  private refreshActionTimer(room: RoomRecord): void {
    this.clearActionTimer(room);

    const timeoutSec = room.state.config.actionTimeoutSec;
    const actingId = room.state.actingPlayerId;
    if (
      timeoutSec <= 0 ||
      !actingId ||
      room.state.phase === 'waiting' ||
      room.state.phase === 'showdown'
    ) {
      return;
    }

    room.actionDeadlineMs = Date.now() + timeoutSec * 1000;
    room.actionTimer = setTimeout(() => {
      const currentRoom = this.rooms.get(room.roomCode);
      if (!currentRoom || currentRoom.state.actingPlayerId !== actingId) {
        return;
      }
      const allowed = getAllowedActions(currentRoom.state, actingId);
      if (!allowed) {
        return;
      }
      const player = currentRoom.state.players.find((p) => p.id === actingId);
      const autoAction: PlayerAction = allowed.canCheck
        ? { type: 'check' }
        : { type: 'fold' };
      currentRoom.state = applyAction(currentRoom.state, actingId, autoAction);
      currentRoom.lastActivityAt = Date.now();
      this.refreshActionTimer(currentRoom);
      const actionLabel = autoAction.type === 'check' ? '自动过牌' : '超时弃牌';
      this.hooks.onRoomUpdated?.(
        currentRoom,
        player ? `${player.nickname} ${actionLabel}` : undefined
      );
    }, timeoutSec * 1000);
  }

  getRoom(roomCode: string): RoomRecord | undefined {
    return this.rooms.get(roomCode.toUpperCase());
  }

  getMembership(socketId: string): SocketMembership | undefined {
    return this.socketMembership.get(socketId);
  }

  createRoom(params: {
    socketId: string;
    nickname: string;
    sessionToken: string;
    config?: Partial<RoomConfig>;
  }): { room: RoomRecord; playerId: string } {
    const nickname = sanitizeNickname(params.nickname);
    const sessionToken = sanitizeSessionToken(params.sessionToken);
    const config = validateAndMergeConfig(DEFAULT_ROOM_CONFIG, params.config);

    // Detach socket from any previous room first
    this.detachSocketOnly(params.socketId);

    const roomCode = this.generateRoomCode();
    const playerId = randomUUID();
    let state = createInitialTableState(config);
    state = seatPlayer(state, {
      id: playerId,
      nickname,
      seatIndex: 0,
      chips: config.startingChips
    });

    const sessions = new Map<string, PlayerSessionInfo>();
    sessions.set(playerId, {
      playerId,
      sessionToken,
      socketId: params.socketId,
      connected: true,
      disconnectedAt: null
    });

    const room: RoomRecord = {
      roomCode,
      hostId: playerId,
      state,
      pendingConfig: null,
      sessions,
      lastActivityAt: Date.now(),
      actionTimer: null,
      actionDeadlineMs: null
    };

    this.rooms.set(roomCode, room);
    this.socketMembership.set(params.socketId, { roomCode, playerId });
    return { room, playerId };
  }

  joinRoom(params: {
    socketId: string;
    roomCode: string;
    nickname: string;
    sessionToken: string;
  }): { room: RoomRecord; playerId: string; reconnected: boolean } {
    const roomCode = sanitizeRoomCode(params.roomCode);
    const nickname = sanitizeNickname(params.nickname);
    const sessionToken = sanitizeSessionToken(params.sessionToken);

    const room = this.rooms.get(roomCode);
    if (!room) {
      throw new Error('房间不存在或已解散');
    }

    // If the same sessionToken already belongs to this room, reconnect cleanly
    for (const session of room.sessions.values()) {
      if (session.sessionToken === sessionToken) {
        return {
          ...this.bindSocketToSession(room, session, params.socketId),
          reconnected: true
        };
      }
    }

    this.detachSocketOnly(params.socketId);

    const seatIndex = this.findFreeSeat(room);
    const playerId = randomUUID();
    room.state = seatPlayer(room.state, {
      id: playerId,
      nickname,
      seatIndex,
      chips: room.state.config.startingChips
    });

    room.sessions.set(playerId, {
      playerId,
      sessionToken,
      socketId: params.socketId,
      connected: true,
      disconnectedAt: null
    });
    room.lastActivityAt = Date.now();
    this.socketMembership.set(params.socketId, { roomCode, playerId });
    return { room, playerId, reconnected: false };
  }

  reconnectRoom(params: {
    socketId: string;
    roomCode: string;
    sessionToken: string;
  }): { room: RoomRecord; playerId: string } {
    const roomCode = sanitizeRoomCode(params.roomCode);
    const sessionToken = sanitizeSessionToken(params.sessionToken);

    const room = this.rooms.get(roomCode);
    if (!room) {
      throw new Error('房间不存在或已结束');
    }

    let matched: PlayerSessionInfo | undefined;
    for (const session of room.sessions.values()) {
      if (session.sessionToken === sessionToken) {
        matched = session;
        break;
      }
    }
    if (!matched) {
      throw new Error('未在该房间找到你的座位，请重新加入');
    }

    return this.bindSocketToSession(room, matched, params.socketId);
  }

  private bindSocketToSession(
    room: RoomRecord,
    session: PlayerSessionInfo,
    newSocketId: string
  ): { room: RoomRecord; playerId: string } {
    this.detachSocketOnly(newSocketId);
    if (session.socketId && session.socketId !== newSocketId) {
      this.socketMembership.delete(session.socketId);
    }
    session.socketId = newSocketId;
    session.connected = true;
    session.disconnectedAt = null;
    room.lastActivityAt = Date.now();
    this.socketMembership.set(newSocketId, {
      roomCode: room.roomCode,
      playerId: session.playerId
    });
    return { room, playerId: session.playerId };
  }

  private detachSocketOnly(socketId: string): void {
    const existing = this.socketMembership.get(socketId);
    if (!existing) {
      return;
    }
    const room = this.rooms.get(existing.roomCode);
    if (room) {
      const session = room.sessions.get(existing.playerId);
      if (session && session.socketId === socketId) {
        session.socketId = null;
        session.connected = false;
        session.disconnectedAt = Date.now();
      }
    }
    this.socketMembership.delete(socketId);
  }

  handleDisconnect(socketId: string): { room: RoomRecord; playerId: string } | null {
    const membership = this.socketMembership.get(socketId);
    if (!membership) {
      return null;
    }
    this.socketMembership.delete(socketId);
    const room = this.rooms.get(membership.roomCode);
    if (!room) {
      return null;
    }
    const session = room.sessions.get(membership.playerId);
    if (session && session.socketId === socketId) {
      session.socketId = null;
      session.connected = false;
      session.disconnectedAt = Date.now();
    }
    room.lastActivityAt = Date.now();
    return { room, playerId: membership.playerId };
  }

  leaveRoom(socketId: string): {
    room: RoomRecord | null;
    playerId: string;
    nickname: string;
    roomDeleted: boolean;
  } | null {
    const membership = this.socketMembership.get(socketId);
    if (!membership) {
      return null;
    }
    this.socketMembership.delete(socketId);

    const room = this.rooms.get(membership.roomCode);
    if (!room) {
      return null;
    }

    const leavingPlayer = room.state.players.find(
      (p) => p.id === membership.playerId
    );
    const nickname = leavingPlayer?.nickname ?? '玩家';

    room.state = removePlayer(room.state, membership.playerId);
    room.sessions.delete(membership.playerId);
    room.lastActivityAt = Date.now();

    if (room.state.players.length === 0) {
      this.clearActionTimer(room);
      this.rooms.delete(room.roomCode);
      return {
        room: null,
        playerId: membership.playerId,
        nickname,
        roomDeleted: true
      };
    }

    // Transfer host if needed
    if (room.hostId === membership.playerId) {
      const nextConnected = room.state.players.find(
        (p) => room.sessions.get(p.id)?.connected
      );
      room.hostId = nextConnected?.id ?? room.state.players[0].id;
    }

    this.refreshActionTimer(room);
    return {
      room,
      playerId: membership.playerId,
      nickname,
      roomDeleted: false
    };
  }

  updateConfig(
    socketId: string,
    partial: Partial<RoomConfig>
  ): { room: RoomRecord; appliedImmediately: boolean; config: RoomConfig } {
    const { room, playerId } = this.requireRoomAndPlayer(socketId);
    if (room.hostId !== playerId) {
      throw new Error('仅房主可以修改房间设置');
    }

    const nextConfig = validateAndMergeConfig(
      room.pendingConfig ?? room.state.config,
      partial
    );

    if (room.state.phase === 'waiting') {
      room.state = {
        ...room.state,
        config: nextConfig,
        minRaiseIncrement: nextConfig.bigBlind,
        // Before the very first hand, sync seated players' chips to the updated startingChips
        players:
          room.state.handNumber === 0
            ? room.state.players.map((p) => ({
                ...p,
                chips: nextConfig.startingChips,
                totalBuyIn: nextConfig.startingChips,
                status: 'waiting'
              }))
            : room.state.players
      };
      room.pendingConfig = null;
      room.lastActivityAt = Date.now();
      return { room, appliedImmediately: true, config: nextConfig };
    }

    room.pendingConfig = nextConfig;
    room.lastActivityAt = Date.now();
    return { room, appliedImmediately: false, config: nextConfig };
  }

  startGame(socketId: string): RoomRecord {
    const { room, playerId } = this.requireRoomAndPlayer(socketId);
    if (room.hostId !== playerId) {
      throw new Error('仅房主可以开始牌局');
    }
    if (room.state.phase !== 'waiting') {
      throw new Error('牌局已经开始');
    }
    this.applyPendingConfigIfAny(room);
    room.state = startHand(room.state);
    room.lastActivityAt = Date.now();
    this.refreshActionTimer(room);
    return room;
  }

  nextHand(socketId: string): RoomRecord {
    const { room } = this.requireRoomAndPlayer(socketId);
    if (room.state.phase !== 'showdown') {
      throw new Error('当前手牌尚未结束');
    }
    this.applyPendingConfigIfAny(room);
    room.state = startHand(room.state);
    room.lastActivityAt = Date.now();
    this.refreshActionTimer(room);
    return room;
  }

  performAction(socketId: string, action: PlayerAction): RoomRecord {
    const { room, playerId } = this.requireRoomAndPlayer(socketId);
    room.state = applyAction(room.state, playerId, action);
    room.lastActivityAt = Date.now();
    this.refreshActionTimer(room);
    return room;
  }

  rebuy(
    socketId: string,
    amount?: number
  ): { room: RoomRecord; playerId: string; nickname: string; chips: number } {
    const { room, playerId } = this.requireRoomAndPlayer(socketId);
    const before = room.state.players.find((p) => p.id === playerId);
    if (!before) {
      throw new Error('玩家不在房间中');
    }
    room.state = rebuyPlayer(room.state, playerId, amount);
    const after = room.state.players.find((p) => p.id === playerId);
    room.lastActivityAt = Date.now();
    return {
      room,
      playerId,
      nickname: before.nickname,
      chips: after?.chips ?? before.chips
    };
  }

  toggleSitOut(
    socketId: string,
    sittingOut: boolean
  ): { room: RoomRecord; nickname: string; sittingOut: boolean } {
    const { room, playerId } = this.requireRoomAndPlayer(socketId);
    const player = room.state.players.find((p) => p.id === playerId);
    if (!player) {
      throw new Error('玩家不在房间中');
    }
    room.state = setPlayerSittingOut(room.state, playerId, sittingOut);
    room.lastActivityAt = Date.now();
    return { room, nickname: player.nickname, sittingOut };
  }

  revealCards(
    socketId: string,
    indices: readonly number[]
  ): { room: RoomRecord; nickname: string; count: number } {
    const { room, playerId } = this.requireRoomAndPlayer(socketId);
    const player = room.state.players.find((p) => p.id === playerId);
    if (!player) {
      throw new Error('玩家不在房间中');
    }
    room.state = revealHoleCards(room.state, playerId, indices);
    room.lastActivityAt = Date.now();
    const count = room.state.voluntarilyRevealed[playerId]?.length ?? indices.length;
    return { room, nickname: player.nickname, count };
  }

  kickPlayer(
    socketId: string,
    targetPlayerId: string
  ): { room: RoomRecord; kickedSocketId: string | null; kickedNickname: string } {
    const { room, playerId } = this.requireRoomAndPlayer(socketId);
    if (room.hostId !== playerId) {
      throw new Error('仅房主可以移出玩家');
    }
    if (targetPlayerId === playerId) {
      throw new Error('不能移出自己，如需离开请点击退出房间');
    }
    const target = room.state.players.find((p) => p.id === targetPlayerId);
    if (!target) {
      throw new Error('目标玩家不在房间中');
    }

    const targetSession = room.sessions.get(targetPlayerId);
    const kickedSocketId = targetSession?.socketId ?? null;
    if (kickedSocketId) {
      this.socketMembership.delete(kickedSocketId);
    }

    room.state = removePlayer(room.state, targetPlayerId);
    room.sessions.delete(targetPlayerId);
    room.lastActivityAt = Date.now();
    this.refreshActionTimer(room);

    return {
      room,
      kickedSocketId,
      kickedNickname: target.nickname
    };
  }

  cleanupExpiredRooms(nowMs: number = Date.now()): number {
    let removed = 0;
    for (const [code, room] of this.rooms.entries()) {
      const anyConnected = [...room.sessions.values()].some((s) => s.connected);
      if (
        !anyConnected &&
        nowMs - room.lastActivityAt >= SERVER_CONFIG.emptyRoomTtlMs
      ) {
        this.clearActionTimer(room);
        this.rooms.delete(code);
        removed += 1;
      }
    }
    return removed;
  }

  dispose(): void {
    for (const room of this.rooms.values()) {
      this.clearActionTimer(room);
    }
    this.rooms.clear();
    this.socketMembership.clear();
  }

  private applyPendingConfigIfAny(room: RoomRecord): void {
    if (room.pendingConfig) {
      room.state = {
        ...room.state,
        config: { ...room.pendingConfig }
      };
      room.pendingConfig = null;
    }
  }

  private requireRoomAndPlayer(socketId: string): {
    room: RoomRecord;
    playerId: string;
  } {
    const membership = this.socketMembership.get(socketId);
    if (!membership) {
      throw new Error('你当前不在任何房间内');
    }
    const room = this.rooms.get(membership.roomCode);
    if (!room) {
      throw new Error('房间不存在或已解散');
    }
    return { room, playerId: membership.playerId };
  }
}
