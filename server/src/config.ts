export const SERVER_CONFIG = {
  port: Number(process.env.PORT ?? 3000),
  emptyRoomTtlMs: 30 * 60 * 1000,
  defaultStartingChips: 1000,
  defaultSmallBlind: 10,
  defaultBigBlind: 20,
  defaultActionTimeoutSec: 0,
  maxPlayers: 9,
  minPlayers: 2
} as const;
