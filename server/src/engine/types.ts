/**
 * Generic game engine contract reserved for future card game modes
 * (e.g., Dou Dizhu, Zha Jin Hua) without coupling to networking layers.
 */
export interface GameEngine<TState, TAction, TConfig> {
  readonly gameType: string;
  createInitialState(config: TConfig): TState;
  startHand(state: TState): TState;
  applyAction(state: TState, playerId: string, action: TAction): TState;
}
