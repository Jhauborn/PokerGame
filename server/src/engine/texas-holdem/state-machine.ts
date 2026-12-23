import {
  DEFAULT_ROOM_CONFIG,
  type ActionType,
  type AllowedActions,
  type Card,
  type EvaluatedHand,
  type GamePhase,
  type LastActionInfo,
  type PlayerAction,
  type PlayerStatus,
  type RoomConfig,
  type ShowdownPlayerHand,
  type ShowdownResult,
  type SidePotView
} from '@pokergame/shared';
import { createShuffledDeck, type RandomIntFn } from './deck.js';
import { evaluateBestHand } from './evaluator.js';
import { calculateSidePots, distributePots } from './pots.js';

export interface EnginePlayer {
  id: string;
  nickname: string;
  seatIndex: number;
  chips: number;
  streetBet: number;
  totalContribution: number;
  totalBuyIn: number;
  status: PlayerStatus;
  sittingOut: boolean;
  holeCards: Card[];
  lastActedRaiseEpoch: number;
  lastAction: ActionType | null;
  lastActionAmount: number | null;
}

export interface DeadContributor {
  totalContribution: number;
}

export interface TexasHoldemState {
  config: RoomConfig;
  phase: GamePhase;
  handNumber: number;
  players: EnginePlayer[];
  deadContributors: DeadContributor[];
  deck: Card[];
  communityCards: Card[];
  currentBet: number;
  minRaiseIncrement: number;
  raiseEpoch: number;
  dealerSeatIndex: number | null;
  smallBlindSeatIndex: number | null;
  bigBlindSeatIndex: number | null;
  actingPlayerId: string | null;
  lastAction: LastActionInfo | null;
  showdown: ShowdownResult | null;
  /** Map of playerId -> card indices (0 and/or 1) voluntarily shown at showdown */
  voluntarilyRevealed: Record<string, number[]>;
}

export interface StartHandOptions {
  /** Optional custom deck (top of deck is index 0) for deterministic testing */
  customDeck?: readonly Card[];
  randomFn?: RandomIntFn;
}

export function createInitialTableState(
  config: Partial<RoomConfig> = {}
): TexasHoldemState {
  return {
    config: { ...DEFAULT_ROOM_CONFIG, ...config },
    phase: 'waiting',
    handNumber: 0,
    players: [],
    deadContributors: [],
    deck: [],
    communityCards: [],
    currentBet: 0,
    minRaiseIncrement: config.bigBlind ?? DEFAULT_ROOM_CONFIG.bigBlind,
    raiseEpoch: 0,
    dealerSeatIndex: null,
    smallBlindSeatIndex: null,
    bigBlindSeatIndex: null,
    actingPlayerId: null,
    lastAction: null,
    showdown: null,
    voluntarilyRevealed: {}
  };
}

function cloneState(state: TexasHoldemState): TexasHoldemState {
  return {
    ...state,
    config: { ...state.config },
    players: state.players.map((p) => ({
      ...p,
      holeCards: p.holeCards.map((c) => ({ ...c }))
    })),
    deadContributors: state.deadContributors.map((d) => ({ ...d })),
    deck: state.deck.map((c) => ({ ...c })),
    communityCards: state.communityCards.map((c) => ({ ...c })),
    lastAction: state.lastAction ? { ...state.lastAction } : null,
    showdown: state.showdown
      ? {
          ...state.showdown,
          pots: state.showdown.pots.map((p) => ({
            ...p,
            winnerIds: [...p.winnerIds],
            payouts: { ...p.payouts }
          })),
          revealedHands: state.showdown.revealedHands.map((h) => ({
            ...h,
            holeCards: h.holeCards.map((c) => ({ ...c }))
          })),
          totalWonByPlayer: { ...state.showdown.totalWonByPlayer },
          winnerIds: [...state.showdown.winnerIds]
        }
      : null,
    voluntarilyRevealed: Object.fromEntries(
      Object.entries(state.voluntarilyRevealed).map(([k, v]) => [k, [...v]])
    )
  };
}

function getPlayersSortedBySeat(players: readonly EnginePlayer[]): EnginePlayer[] {
  return [...players].sort((a, b) => a.seatIndex - b.seatIndex);
}

/**
 * Returns players in clockwise order starting strictly AFTER `fromSeatIndex`.
 */
function getClockwisePlayersAfter(
  players: readonly EnginePlayer[],
  fromSeatIndex: number
): EnginePlayer[] {
  const sorted = getPlayersSortedBySeat(players);
  const after = sorted.filter((p) => p.seatIndex > fromSeatIndex);
  const beforeOrEqual = sorted.filter((p) => p.seatIndex <= fromSeatIndex);
  return [...after, ...beforeOrEqual];
}

/**
 * Returns players in clockwise order starting AT `startSeatIndex`.
 */
function getClockwisePlayersFrom(
  players: readonly EnginePlayer[],
  startSeatIndex: number
): EnginePlayer[] {
  const sorted = getPlayersSortedBySeat(players);
  const from = sorted.filter((p) => p.seatIndex >= startSeatIndex);
  const before = sorted.filter((p) => p.seatIndex < startSeatIndex);
  return [...from, ...before];
}

export function seatPlayer(
  state: TexasHoldemState,
  params: { id: string; nickname: string; seatIndex: number; chips?: number }
): TexasHoldemState {
  const next = cloneState(state);
  if (next.players.length >= next.config.maxPlayers) {
    throw new Error('Room is full');
  }
  if (next.players.some((p) => p.id === params.id)) {
    throw new Error(`Player ${params.id} is already seated`);
  }
  if (next.players.some((p) => p.seatIndex === params.seatIndex)) {
    throw new Error(`Seat ${params.seatIndex} is already taken`);
  }

  const startingChips = params.chips ?? next.config.startingChips;
  next.players.push({
    id: params.id,
    nickname: params.nickname,
    seatIndex: params.seatIndex,
    chips: startingChips,
    streetBet: 0,
    totalContribution: 0,
    totalBuyIn: startingChips,
    status: startingChips > 0 ? 'waiting' : 'busted',
    sittingOut: false,
    holeCards: [],
    lastActedRaiseEpoch: -1,
    lastAction: null,
    lastActionAmount: null
  });
  next.players = getPlayersSortedBySeat(next.players);
  return next;
}

export function rebuyPlayer(
  state: TexasHoldemState,
  playerId: string,
  targetAmount?: number
): TexasHoldemState {
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === playerId);
  if (!player) {
    throw new Error('Player not found');
  }
  const inActiveHand =
    next.phase !== 'waiting' &&
    next.phase !== 'showdown' &&
    (player.status === 'active' || player.status === 'allin');
  if (inActiveHand) {
    throw new Error('Cannot rebuy while active in an ongoing hand');
  }

  const desired = targetAmount ?? next.config.startingChips;
  if (!Number.isInteger(desired) || desired <= 0) {
    throw new Error('Invalid rebuy amount');
  }

  // Top-up to desired or add desired if player is busted
  const added = player.chips === 0 ? desired : Math.max(0, desired - player.chips);
  if (added <= 0) {
    throw new Error('Chips already at or above target amount');
  }

  player.chips += added;
  player.totalBuyIn += added;
  if (player.status === 'busted') {
    player.status = 'waiting';
  }
  return next;
}

export function getTableSidePots(state: TexasHoldemState): SidePotView[] {
  const playerContribs = state.players.map((p) => ({
    id: p.id,
    totalContribution: p.totalContribution,
    folded: p.status === 'folded' || p.status === 'waiting' || p.status === 'busted'
  }));
  const deadContribs = state.deadContributors.map((d, idx) => ({
    id: `__dead_${idx}`,
    totalContribution: d.totalContribution,
    folded: true
  }));
  return calculateSidePots([...playerContribs, ...deadContribs]);
}

export function getPotTotal(state: TexasHoldemState): number {
  const activeSum = state.players.reduce((sum, p) => sum + p.totalContribution, 0);
  const deadSum = state.deadContributors.reduce((sum, d) => sum + d.totalContribution, 0);
  return activeSum + deadSum;
}

export function getAllowedActions(
  state: TexasHoldemState,
  playerId: string
): AllowedActions | null {
  if (
    state.phase === 'waiting' ||
    state.phase === 'showdown' ||
    state.actingPlayerId !== playerId
  ) {
    return null;
  }

  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.status !== 'active') {
    return null;
  }

  const toCall = Math.max(0, state.currentBet - player.streetBet);
  const canCheck = toCall === 0;
  const canCall = toCall > 0;
  const callAmount = Math.min(toCall, player.chips);
  const allInTo = player.streetBet + player.chips;

  // Raising right is open if player has not yet acted at the current full-raise epoch
  // AND at least one other active player exists to contest a raise.
  const otherActiveCount = state.players.filter(
    (p) => p.id !== playerId && p.status === 'active'
  ).length;
  const raiseReopened =
    otherActiveCount > 0 && player.lastActedRaiseEpoch < state.raiseEpoch;
  const minRaiseTo =
    state.currentBet === 0
      ? state.config.bigBlind
      : state.currentBet + state.minRaiseIncrement;
  const maxRaiseTo = allInTo;

  const canRaise = raiseReopened && player.chips > toCall && maxRaiseTo >= minRaiseTo;
  // If raise is NOT reopened (short all-in after this player acted or no other active opponents),
  // player can only go all-in if their stack <= toCall (calling all-in).
  const canAllIn =
    player.chips > 0 && (raiseReopened || player.chips <= toCall);

  return {
    canFold: true,
    canCheck,
    canCall,
    callAmount,
    canRaise,
    minRaiseTo,
    maxRaiseTo,
    canAllIn,
    allInTo
  };
}

function commitChips(player: EnginePlayer, amount: number): number {
  const actual = Math.min(amount, player.chips);
  player.chips -= actual;
  player.streetBet += actual;
  player.totalContribution += actual;
  if (player.chips === 0) {
    player.status = 'allin';
  }
  return actual;
}

function getPlayersInHand(state: TexasHoldemState): EnginePlayer[] {
  return state.players.filter(
    (p) => p.status === 'active' || p.status === 'allin' || p.status === 'folded'
  );
}

function getNonFoldedInHand(state: TexasHoldemState): EnginePlayer[] {
  return state.players.filter((p) => p.status === 'active' || p.status === 'allin');
}

function getActivePlayers(state: TexasHoldemState): EnginePlayer[] {
  return state.players.filter((p) => p.status === 'active');
}

function findNextActivePlayer(
  state: TexasHoldemState,
  afterSeatIndex: number
): EnginePlayer | null {
  const clockwise = getClockwisePlayersAfter(state.players, afterSeatIndex);
  return clockwise.find((p) => p.status === 'active') ?? null;
}

function finalizeHandByFold(state: TexasHoldemState, winner: EnginePlayer): void {
  const potTotal = getPotTotal(state);
  winner.chips += potTotal;

  const payouts: Record<string, number> = { [winner.id]: potTotal };
  state.showdown = {
    handNumber: state.handNumber,
    byFold: true,
    pots: [
      {
        potIndex: 0,
        amount: potTotal,
        winnerIds: [winner.id],
        payouts
      }
    ],
    revealedHands: [],
    totalWonByPlayer: { [winner.id]: potTotal },
    winnerIds: [winner.id]
  };

  markBustedPlayers(state);
  state.phase = 'showdown';
  state.actingPlayerId = null;
}

function finalizeHandByShowdown(state: TexasHoldemState): void {
  // Ensure 5 community cards are dealt
  while (state.communityCards.length < 5) {
    const card = state.deck.shift();
    if (!card) {
      throw new Error('Deck ran out of cards');
    }
    state.communityCards.push(card);
  }

  const contenders = getNonFoldedInHand(state);
  const evaluations = new Map<string, EvaluatedHand>();
  const revealedHands: ShowdownPlayerHand[] = [];

  for (const player of contenders) {
    const evaluation = evaluateBestHand([...player.holeCards, ...state.communityCards]);
    evaluations.set(player.id, evaluation);
    revealedHands.push({
      playerId: player.id,
      nickname: player.nickname,
      holeCards: player.holeCards.map((c) => ({ ...c })),
      evaluation
    });
  }

  const pots = getTableSidePots(state);
  const dealerSeat = state.dealerSeatIndex ?? 0;
  const clockwiseIds = getClockwisePlayersAfter(state.players, dealerSeat).map(
    (p) => p.id
  );

  const { awards, totalWonByPlayer } = distributePots(pots, evaluations, clockwiseIds);

  for (const [playerId, won] of Object.entries(totalWonByPlayer)) {
    const player = state.players.find((p) => p.id === playerId);
    if (player) {
      player.chips += won;
    }
  }

  const winnerIds = Object.entries(totalWonByPlayer)
    .filter(([, amount]) => amount > 0)
    .map(([id]) => id);

  state.showdown = {
    handNumber: state.handNumber,
    byFold: false,
    pots: awards,
    revealedHands,
    totalWonByPlayer,
    winnerIds
  };

  markBustedPlayers(state);
  state.phase = 'showdown';
  state.actingPlayerId = null;
}

function markBustedPlayers(state: TexasHoldemState): void {
  for (const player of state.players) {
    if (player.chips === 0) {
      player.status = 'busted';
    }
  }
}

function isBettingRoundComplete(state: TexasHoldemState): boolean {
  const active = getActivePlayers(state);
  if (active.length === 0) {
    return true;
  }
  // If only 1 active player remains (others are all-in or folded) and they already match currentBet
  if (active.length === 1 && active[0].streetBet >= state.currentBet) {
    return true;
  }
  return active.every(
    (p) => p.streetBet === state.currentBet && p.lastActedRaiseEpoch >= 0
  );
}

function advanceStreetOrShowdown(state: TexasHoldemState): void {
  const nonFolded = getNonFoldedInHand(state);
  if (nonFolded.length <= 1) {
    if (nonFolded.length === 1) {
      finalizeHandByFold(state, nonFolded[0]);
    }
    return;
  }

  // Advance street phase
  const nextPhaseMap: Partial<Record<GamePhase, GamePhase>> = {
    preflop: 'flop',
    flop: 'turn',
    turn: 'river',
    river: 'showdown'
  };
  const nextPhase = nextPhaseMap[state.phase];
  if (!nextPhase || nextPhase === 'showdown') {
    finalizeHandByShowdown(state);
    return;
  }

  // Deal community cards for the new street
  const cardsToDeal = nextPhase === 'flop' ? 3 : 1;
  for (let i = 0; i < cardsToDeal; i += 1) {
    const card = state.deck.shift();
    if (!card) {
      throw new Error('Deck ran out of cards');
    }
    state.communityCards.push(card);
  }

  state.phase = nextPhase;
  state.currentBet = 0;
  state.minRaiseIncrement = state.config.bigBlind;
  state.raiseEpoch = 0;
  for (const p of state.players) {
    p.streetBet = 0;
    p.lastActedRaiseEpoch = -1;
    if (p.status === 'active') {
      p.lastAction = null;
      p.lastActionAmount = null;
    }
  }

  // If fewer than 2 active players can bet (everyone else is all-in), run out the board automatically
  const active = getActivePlayers(state);
  if (active.length <= 1) {
    advanceStreetOrShowdown(state);
    return;
  }

  // Post-flop action starts with the first active player clockwise after the dealer button.
  // For 2-player Heads-up (where BTN is SB), this naturally selects BB!
  const dealerSeat = state.dealerSeatIndex ?? 0;
  const firstActor = findNextActivePlayer(state, dealerSeat);
  if (!firstActor) {
    advanceStreetOrShowdown(state);
    return;
  }
  state.actingPlayerId = firstActor.id;
}

export function startHand(
  state: TexasHoldemState,
  options: StartHandOptions = {}
): TexasHoldemState {
  const next = cloneState(state);

  if (next.phase !== 'waiting' && next.phase !== 'showdown') {
    throw new Error('Cannot start a new hand while a hand is already in progress');
  }

  // Mark 0-chip players as busted and find all eligible players with chips > 0
  const eligible: EnginePlayer[] = [];
  for (const player of next.players) {
    player.streetBet = 0;
    player.totalContribution = 0;
    player.holeCards = [];
    player.lastActedRaiseEpoch = -1;
    player.lastAction = null;
    player.lastActionAmount = null;

    if (player.chips > 0 && !player.sittingOut) {
      player.status = 'active';
      eligible.push(player);
    } else if (player.chips === 0) {
      player.status = 'busted';
    } else {
      player.status = 'waiting';
    }
  }

  if (eligible.length < 2) {
    throw new Error('至少需要 2 位未暂离且有筹码的玩家才能开始牌局');
  }

  const sortedEligible = getPlayersSortedBySeat(eligible);

  // Rotate dealer button clockwise
  let dealerPlayer: EnginePlayer;
  if (next.dealerSeatIndex === null) {
    dealerPlayer = sortedEligible[0];
  } else {
    const clockwiseEligible = getClockwisePlayersAfter(
      sortedEligible,
      next.dealerSeatIndex
    );
    dealerPlayer = clockwiseEligible[0];
  }

  const orderedFromDealer = getClockwisePlayersFrom(
    sortedEligible,
    dealerPlayer.seatIndex
  );

  // Assign blinds (Heads-up special case vs 3~9 players)
  let sbPlayer: EnginePlayer;
  let bbPlayer: EnginePlayer;
  if (orderedFromDealer.length === 2) {
    // Heads-up: BTN is also SB
    sbPlayer = orderedFromDealer[0];
    bbPlayer = orderedFromDealer[1];
  } else {
    sbPlayer = orderedFromDealer[1];
    bbPlayer = orderedFromDealer[2];
  }

  next.handNumber += 1;
  next.phase = 'preflop';
  next.deadContributors = [];
  next.communityCards = [];
  next.showdown = null;
  next.voluntarilyRevealed = {};
  next.lastAction = null;
  next.dealerSeatIndex = dealerPlayer.seatIndex;
  next.smallBlindSeatIndex = sbPlayer.seatIndex;
  next.bigBlindSeatIndex = bbPlayer.seatIndex;
  next.minRaiseIncrement = next.config.bigBlind;
  next.raiseEpoch = 0;

  // Prepare shuffled deck
  next.deck = options.customDeck
    ? options.customDeck.map((c) => ({ ...c }))
    : createShuffledDeck(options.randomFn);

  // Deal 2 hole cards to each eligible player starting from SB clockwise
  const dealOrder = getClockwisePlayersFrom(sortedEligible, sbPlayer.seatIndex);
  for (let round = 0; round < 2; round += 1) {
    for (const player of dealOrder) {
      const card = next.deck.shift();
      if (!card) {
        throw new Error('Deck does not have enough cards');
      }
      player.holeCards.push(card);
    }
  }

  // Post blinds
  const sbPosted = commitChips(sbPlayer, next.config.smallBlind);
  const bbPosted = commitChips(bbPlayer, next.config.bigBlind);
  next.currentBet = Math.max(sbPosted, bbPosted);

  // Check if betting round is already complete (e.g. players all-in from posting blinds)
  if (isBettingRoundComplete(next)) {
    advanceStreetOrShowdown(next);
    return next;
  }

  // Preflop first actor:
  // - Heads-up: BTN/SB acts first
  // - 3~9 players: UTG (immediately clockwise after BB) acts first
  const preflopOrder =
    orderedFromDealer.length === 2
      ? getClockwisePlayersFrom(sortedEligible, sbPlayer.seatIndex)
      : getClockwisePlayersAfter(sortedEligible, bbPlayer.seatIndex);

  const firstActor = preflopOrder.find((p) => p.status === 'active') ?? null;
  if (!firstActor) {
    advanceStreetOrShowdown(next);
    return next;
  }

  next.actingPlayerId = firstActor.id;
  return next;
}

export function applyAction(
  state: TexasHoldemState,
  playerId: string,
  action: PlayerAction
): TexasHoldemState {
  const allowed = getAllowedActions(state, playerId);
  if (!allowed) {
    throw new Error('Not this player’s turn or hand is not active');
  }

  const next = cloneState(state);
  const player = next.players.find((p) => p.id === playerId);
  if (!player) {
    throw new Error('Player not found');
  }

  let recordedType: ActionType = action.type;
  let recordedAmount: number | null = null;

  switch (action.type) {
    case 'fold': {
      player.status = 'folded';
      player.lastActedRaiseEpoch = next.raiseEpoch;
      break;
    }
    case 'check': {
      if (!allowed.canCheck) {
        throw new Error('Cannot check when facing a bet');
      }
      player.lastActedRaiseEpoch = next.raiseEpoch;
      break;
    }
    case 'call': {
      if (!allowed.canCall) {
        throw new Error('Nothing to call');
      }
      const paid = commitChips(player, allowed.callAmount);
      recordedAmount = paid;
      if (player.chips === 0) {
        recordedType = 'allin';
      }
      player.lastActedRaiseEpoch = next.raiseEpoch;
      break;
    }
    case 'raise': {
      if (!allowed.canRaise) {
        throw new Error('Raising is not allowed right now');
      }
      const targetBet = action.amount;
      if (
        targetBet === undefined ||
        !Number.isInteger(targetBet) ||
        targetBet < allowed.minRaiseTo ||
        targetBet > allowed.maxRaiseTo
      ) {
        throw new Error(
          `Raise amount must be an integer between ${allowed.minRaiseTo} and ${allowed.maxRaiseTo}`
        );
      }
      const additional = targetBet - player.streetBet;
      commitChips(player, additional);
      const increment = player.streetBet - next.currentBet;
      next.minRaiseIncrement = Math.max(next.minRaiseIncrement, increment);
      next.currentBet = player.streetBet;
      next.raiseEpoch += 1;
      player.lastActedRaiseEpoch = next.raiseEpoch;
      recordedAmount = player.streetBet;
      if (player.chips === 0) {
        recordedType = 'allin';
      }
      break;
    }
    case 'allin': {
      if (!allowed.canAllIn) {
        throw new Error('All-in is not allowed right now');
      }
      const prevCurrentBet = next.currentBet;
      commitChips(player, player.chips);
      recordedAmount = player.streetBet;

      if (player.streetBet > prevCurrentBet) {
        const increment = player.streetBet - prevCurrentBet;
        next.currentBet = player.streetBet;
        // Only a FULL raise reopens raising rights for players who already acted
        if (increment >= next.minRaiseIncrement) {
          next.minRaiseIncrement = increment;
          next.raiseEpoch += 1;
        }
      }
      player.lastActedRaiseEpoch = next.raiseEpoch;
      break;
    }
    default: {
      const exhaustiveCheck: never = action.type;
      throw new Error(`Unsupported action type: ${String(exhaustiveCheck)}`);
    }
  }

  player.lastAction = recordedType;
  player.lastActionAmount = recordedAmount;
  next.lastAction = {
    playerId: player.id,
    nickname: player.nickname,
    type: recordedType,
    amount: recordedAmount
  };

  // Check if everyone else folded
  const nonFolded = getNonFoldedInHand(next);
  if (nonFolded.length === 1) {
    finalizeHandByFold(next, nonFolded[0]);
    return next;
  }

  // Check if current betting round is complete
  if (isBettingRoundComplete(next)) {
    advanceStreetOrShowdown(next);
    return next;
  }

  // Otherwise advance to next active player clockwise
  const nextActor = findNextActivePlayer(next, player.seatIndex);
  if (!nextActor) {
    advanceStreetOrShowdown(next);
    return next;
  }

  next.actingPlayerId = nextActor.id;
  return next;
}

/**
 * Removes a player from the table. If they are active in an ongoing hand,
 * they are folded automatically so the hand never stalls.
 */
export function removePlayer(
  state: TexasHoldemState,
  playerId: string
): TexasHoldemState {
  let working = cloneState(state);
  const existing = working.players.find((p) => p.id === playerId);
  if (!existing) {
    return working;
  }

  const inOngoingHand =
    working.phase !== 'waiting' && working.phase !== 'showdown';

  if (inOngoingHand && existing.status === 'active') {
    if (working.actingPlayerId === playerId) {
      working = applyAction(working, playerId, { type: 'fold' });
    } else {
      existing.status = 'folded';
      const nonFolded = getNonFoldedInHand(working);
      if (nonFolded.length === 1) {
        finalizeHandByFold(working, nonFolded[0]);
      } else if (isBettingRoundComplete(working)) {
        advanceStreetOrShowdown(working);
      }
    }
  } else if (inOngoingHand && existing.status === 'allin') {
    // Keep their chips in the pot; mark folded if they voluntarily left the room
    existing.status = 'folded';
    const nonFolded = getNonFoldedInHand(working);
    if (nonFolded.length === 1) {
      finalizeHandByFold(working, nonFolded[0]);
    }
  }

  // Preserve any contributed chips as dead money if hand is still ongoing, then remove player
  const updatedPlayer = working.players.find((p) => p.id === playerId);
  if (
    updatedPlayer &&
    working.phase !== 'waiting' &&
    working.phase !== 'showdown' &&
    updatedPlayer.totalContribution > 0
  ) {
    working.deadContributors.push({
      totalContribution: updatedPlayer.totalContribution
    });
  }
  working.players = working.players.filter((p) => p.id !== playerId);

  // If no players remain in hand, return to waiting
  if (getPlayersInHand(working).length === 0 && working.phase !== 'waiting') {
    working.phase = 'waiting';
    working.actingPlayerId = null;
  }

  return working;
}

export function setPlayerSittingOut(
  state: TexasHoldemState,
  playerId: string,
  sittingOut: boolean
): TexasHoldemState {
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === playerId);
  if (!player) {
    throw new Error('Player not found');
  }
  player.sittingOut = sittingOut;
  return next;
}

export function revealHoleCards(
  state: TexasHoldemState,
  playerId: string,
  indices: readonly number[]
): TexasHoldemState {
  if (state.phase !== 'showdown') {
    throw new Error('仅可在结算阶段亮牌');
  }
  const next = cloneState(state);
  const player = next.players.find((p) => p.id === playerId);
  if (!player || player.holeCards.length !== 2) {
    throw new Error('当前没有可亮出的底牌');
  }

  const validIndices = Array.from(
    new Set(indices.filter((i) => i === 0 || i === 1))
  ).sort((a, b) => a - b);
  if (validIndices.length === 0) {
    throw new Error('请选择要亮出的底牌');
  }

  const existing = next.voluntarilyRevealed[playerId] ?? [];
  next.voluntarilyRevealed[playerId] = Array.from(
    new Set([...existing, ...validIndices])
  ).sort((a, b) => a - b);

  return next;
}
