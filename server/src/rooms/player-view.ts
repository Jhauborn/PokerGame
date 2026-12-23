import type { Card, PublicPlayer, RoomConfig, RoomView } from '@pokergame/shared';
import {
  describeHandHint,
  getAllowedActions,
  getPotTotal,
  getTableSidePots,
  type TexasHoldemState
} from '../engine/texas-holdem/index.js';

export interface PlayerSessionInfo {
  playerId: string;
  sessionToken: string;
  socketId: string | null;
  connected: boolean;
  disconnectedAt: number | null;
}

export interface RoomViewSource {
  roomCode: string;
  hostId: string;
  state: TexasHoldemState;
  pendingConfig: RoomConfig | null;
  sessions: ReadonlyMap<string, PlayerSessionInfo>;
  actionDeadlineMs: number | null;
}

/**
 * Builds a strictly isolated per-player snapshot (RoomView).
 * Guarantees that no opponent's unrevealed hole cards are ever included in network payloads.
 */
export function buildRoomView(room: RoomViewSource, viewerId: string): RoomView {
  const { state } = room;
  const revealedMap = new Map<string, Array<Card | null>>();

  if (state.phase === 'showdown' && state.showdown && !state.showdown.byFold) {
    for (const hand of state.showdown.revealedHands) {
      revealedMap.set(
        hand.playerId,
        hand.holeCards.map((c) => ({ ...c }))
      );
    }
  }

  if (state.phase === 'showdown') {
    for (const [pid, indices] of Object.entries(state.voluntarilyRevealed)) {
      if (revealedMap.has(pid) || indices.length === 0) {
        continue;
      }
      const p = state.players.find((pl) => pl.id === pid);
      if (p && p.holeCards.length === 2) {
        revealedMap.set(pid, [
          indices.includes(0) ? { ...p.holeCards[0] } : null,
          indices.includes(1) ? { ...p.holeCards[1] } : null
        ]);
      }
    }
  }

  const players: PublicPlayer[] = state.players.map((p) => {
    const session = room.sessions.get(p.id);
    const revealedCards = revealedMap.get(p.id) ?? null;

    return {
      id: p.id,
      nickname: p.nickname,
      seatIndex: p.seatIndex,
      chips: p.chips,
      streetBet: p.streetBet,
      totalContribution: p.totalContribution,
      totalBuyIn: p.totalBuyIn,
      status: p.status,
      connected: session?.connected ?? false,
      isHost: p.id === room.hostId,
      isDealer: state.dealerSeatIndex === p.seatIndex,
      isSmallBlind: state.smallBlindSeatIndex === p.seatIndex,
      isBigBlind: state.bigBlindSeatIndex === p.seatIndex,
      sittingOut: p.sittingOut,
      hasHoleCards: p.holeCards.length === 2,
      revealedCards,
      lastAction: p.lastAction,
      lastActionAmount: p.lastActionAmount
    };
  });

  const viewer = state.players.find((p) => p.id === viewerId);
  const myHoleCards = viewer ? viewer.holeCards.map((c) => ({ ...c })) : [];
  const myHandHint =
    viewer && myHoleCards.length > 0 && viewer.status !== 'folded'
      ? describeHandHint(myHoleCards, state.communityCards)
      : null;

  const eligibleForNextHand = state.players.filter(
    (p) => p.chips > 0 && !p.sittingOut
  ).length;
  const canStartGame =
    viewerId === room.hostId &&
    state.phase === 'waiting' &&
    eligibleForNextHand >= 2;
  const canNextHand =
    viewer !== undefined &&
    state.phase === 'showdown' &&
    eligibleForNextHand >= 2;

  const viewerInActiveHand =
    viewer !== undefined &&
    state.phase !== 'waiting' &&
    state.phase !== 'showdown' &&
    (viewer.status === 'active' || viewer.status === 'allin');

  const canRebuy =
    viewer !== undefined &&
    !viewerInActiveHand &&
    viewer.chips < state.config.startingChips;

  const autoRevealed =
    state.phase === 'showdown' &&
    state.showdown !== null &&
    !state.showdown.byFold &&
    state.showdown.revealedHands.some((h) => h.playerId === viewerId);
  const myRevealedIndices =
    state.phase === 'showdown'
      ? autoRevealed
        ? [0, 1]
        : [...(state.voluntarilyRevealed[viewerId] ?? [])]
      : [];
  const canRevealCards =
    state.phase === 'showdown' &&
    viewer !== undefined &&
    viewer.holeCards.length === 2 &&
    myRevealedIndices.length < 2;

  return {
    roomCode: room.roomCode,
    selfId: viewerId,
    hostId: room.hostId,
    config: { ...state.config },
    pendingConfig: room.pendingConfig ? { ...room.pendingConfig } : null,
    phase: state.phase,
    handNumber: state.handNumber,
    players,
    communityCards: state.communityCards.map((c) => ({ ...c })),
    potTotal: getPotTotal(state),
    pots: getTableSidePots(state),
    currentBet: state.currentBet,
    minRaiseIncrement: state.minRaiseIncrement,
    dealerSeatIndex: state.dealerSeatIndex,
    actingPlayerId: state.actingPlayerId,
    actionDeadlineMs: room.actionDeadlineMs,
    myHoleCards,
    myHandHint,
    myAllowedActions: getAllowedActions(state, viewerId),
    showdown: state.showdown,
    lastAction: state.lastAction,
    canStartGame,
    canNextHand,
    canRebuy,
    canRevealCards,
    myRevealedIndices
  };
}
