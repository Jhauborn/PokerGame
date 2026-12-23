import type { Card, EvaluatedHand } from './cards.js';

export interface RoomConfig {
  startingChips: number;
  smallBlind: number;
  bigBlind: number;
  /** Action timeout in seconds; 0 disables automatic fold/check timer */
  actionTimeoutSec: number;
  maxPlayers: number;
}

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  startingChips: 1000,
  smallBlind: 10,
  bigBlind: 20,
  actionTimeoutSec: 0,
  maxPlayers: 9
};

export type GamePhase = 'waiting' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

export type PlayerStatus = 'waiting' | 'active' | 'folded' | 'allin' | 'busted';

export type ActionType = 'fold' | 'check' | 'call' | 'raise' | 'allin';

export interface PlayerAction {
  type: ActionType;
  /**
   * Required when type === 'raise'.
   * Represents the target TOTAL bet for the current betting street (raise TO amount).
   */
  amount?: number;
}

export interface AllowedActions {
  canFold: boolean;
  canCheck: boolean;
  canCall: boolean;
  /** Additional chips required to call (0 when canCheck is true) */
  callAmount: number;
  canRaise: boolean;
  /** Minimum legal target total street bet for a raise */
  minRaiseTo: number;
  /** Maximum legal target total street bet (player's streetBet + remaining chips) */
  maxRaiseTo: number;
  canAllIn: boolean;
  /** Target total street bet if player pushes all-in */
  allInTo: number;
}

export interface SidePotView {
  amount: number;
  eligiblePlayerIds: string[];
}

export interface PotAward {
  potIndex: number;
  amount: number;
  winnerIds: string[];
  payouts: Record<string, number>;
}

export interface ShowdownPlayerHand {
  playerId: string;
  nickname: string;
  holeCards: Card[];
  evaluation: EvaluatedHand | null;
}

export interface ShowdownResult {
  handNumber: number;
  byFold: boolean;
  pots: PotAward[];
  revealedHands: ShowdownPlayerHand[];
  totalWonByPlayer: Record<string, number>;
  winnerIds: string[];
}

export interface LastActionInfo {
  playerId: string;
  nickname: string;
  type: ActionType;
  amount: number | null;
}

export interface PublicPlayer {
  id: string;
  nickname: string;
  seatIndex: number;
  chips: number;
  streetBet: number;
  totalContribution: number;
  totalBuyIn: number;
  status: PlayerStatus;
  connected: boolean;
  isHost: boolean;
  isDealer: boolean;
  isSmallBlind: boolean;
  isBigBlind: boolean;
  /** True when the player opted to sit out upcoming hands */
  sittingOut: boolean;
  /** True when the player holds 2 hole cards (used to render card backs for opponents) */
  hasHoleCards: boolean;
  /**
   * Populated at showdown for revealed hands, or when a player voluntarily shows 1 or 2 cards.
   * Individual entries may be null when only one of the two cards is revealed.
   */
  revealedCards: Array<Card | null> | null;
  lastAction: ActionType | null;
  lastActionAmount: number | null;
}

export interface RoomView {
  roomCode: string;
  selfId: string;
  hostId: string;
  config: RoomConfig;
  pendingConfig: RoomConfig | null;
  phase: GamePhase;
  handNumber: number;
  players: PublicPlayer[];
  communityCards: Card[];
  potTotal: number;
  pots: SidePotView[];
  currentBet: number;
  minRaiseIncrement: number;
  dealerSeatIndex: number | null;
  actingPlayerId: string | null;
  actionDeadlineMs: number | null;
  /** Only the viewing player's own 2 hole cards */
  myHoleCards: Card[];
  /** Human-readable Chinese label of the viewer's current best hand */
  myHandHint: string | null;
  /** Legal action constraints for the viewer; non-null only when it is their turn */
  myAllowedActions: AllowedActions | null;
  showdown: ShowdownResult | null;
  lastAction: LastActionInfo | null;
  canStartGame: boolean;
  canNextHand: boolean;
  canRebuy: boolean;
  /** True at showdown when viewer still has unrevealed hole cards they may optionally show */
  canRevealCards: boolean;
  /** Card indices (0 and/or 1) the viewer has already revealed at showdown */
  myRevealedIndices: number[];
}
