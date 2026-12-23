import { Crown, PauseCircle, WifiOff } from 'lucide-react';
import type { ActionType, PublicPlayer } from '@pokergame/shared';
import { PokerCard } from './PokerCard';

interface PlayerSeatProps {
  player: PublicPlayer;
  isActing: boolean;
  isWinner: boolean;
  compact?: boolean;
  highlightCardKeys?: ReadonlySet<string>;
}

const ACTION_LABELS: Record<ActionType, string> = {
  fold: '弃牌',
  check: '过牌',
  call: '跟注',
  raise: '加注',
  allin: 'ALL-IN'
};

export function PlayerSeat({
  player,
  isActing,
  isWinner,
  compact = false,
  highlightCardKeys
}: PlayerSeatProps) {
  const isFolded = player.status === 'folded';
  const isAllIn = player.status === 'allin';
  const isBusted = player.status === 'busted';
  const isWaiting = player.status === 'waiting';

  const statusText = (() => {
    if (player.sittingOut && (isWaiting || isBusted)) return '暂离中';
    if (isFolded) return '已弃牌';
    if (isAllIn) return 'ALL-IN';
    if (isBusted) return '筹码归零';
    if (isWaiting) return '等待下局';
    if (player.lastAction) {
      const label = ACTION_LABELS[player.lastAction];
      return player.lastActionAmount &&
        player.lastAction !== 'check' &&
        player.lastAction !== 'fold'
        ? `${label} ${player.lastActionAmount}`
        : label;
    }
    return null;
  })();

  const cardKey = (rank: number, suit: string) => `${rank}-${suit}`;

  return (
    <div className="flex flex-col items-center gap-0.5">
      {/* Opponent cards (supports 0, 1, or 2 revealed cards!) */}
      {player.hasHoleCards && (
        <div className="flex -space-x-2 mb-[-6px] z-10">
          {player.revealedCards ? (
            player.revealedCards.map((c, idx) =>
              c ? (
                <PokerCard
                  key={idx}
                  card={c}
                  size="xs"
                  highlighted={highlightCardKeys?.has(cardKey(c.rank, c.suit))}
                  dimmed={isFolded && !player.revealedCards?.some(Boolean)}
                />
              ) : (
                <PokerCard key={idx} faceDown size="xs" dimmed={isFolded} />
              )
            )
          ) : (
            <>
              <PokerCard faceDown size="xs" dimmed={isFolded} />
              <PokerCard faceDown size="xs" dimmed={isFolded} />
            </>
          )}
        </div>
      )}

      {/* Seat capsule */}
      <div
        className={`relative rounded-xl border text-center backdrop-blur-md transition-all ${
          compact
            ? 'min-w-[74px] max-w-[94px] px-1.5 py-1'
            : 'min-w-[82px] max-w-[104px] px-2 py-1.5'
        } ${
          isWinner
            ? 'border-amber-400 bg-amber-950/85 ring-2 ring-amber-400/70 shadow-lg shadow-amber-500/20'
            : isActing
              ? 'border-emerald-300 bg-slate-900/90 ring-2 ring-emerald-400/80 shadow-lg shadow-emerald-500/25'
              : isFolded || player.sittingOut
                ? 'border-white/10 bg-slate-950/65 opacity-65'
                : 'border-white/15 bg-slate-900/80'
        }`}
      >
        {/* Role badges (D / SB / BB) */}
        <div className="absolute -top-2 -right-2 flex gap-0.5">
          {player.isDealer && (
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-[10px] font-black text-slate-950 shadow">
              D
            </span>
          )}
          {player.isSmallBlind && (
            <span className="flex h-4 items-center justify-center rounded-full bg-sky-500 px-1 text-[9px] font-bold text-white shadow">
              SB
            </span>
          )}
          {player.isBigBlind && (
            <span className="flex h-4 items-center justify-center rounded-full bg-orange-500 px-1 text-[9px] font-bold text-white shadow">
              BB
            </span>
          )}
        </div>

        {/* Name + host / sit-out / offline indicator */}
        <div className="flex items-center justify-center gap-1 text-[11px] font-medium text-slate-100">
          {player.isHost && <Crown className="h-3 w-3 shrink-0 text-amber-400" />}
          <span className="truncate">{player.nickname}</span>
          {player.sittingOut && (
            <PauseCircle className="h-3 w-3 shrink-0 text-slate-400" />
          )}
          {!player.connected && (
            <WifiOff className="h-3 w-3 shrink-0 text-amber-400 animate-pulse" />
          )}
        </div>

        {/* Chips */}
        <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-emerald-300">
          {player.chips.toLocaleString()}
        </div>

        {/* Status / last action */}
        {statusText && (
          <div
            className={`mt-0.5 truncate rounded px-1 py-0.5 text-[10px] font-semibold ${
              isAllIn
                ? 'bg-rose-500/25 text-rose-300'
                : player.sittingOut
                  ? 'bg-slate-800 text-slate-300'
                  : isFolded
                    ? 'bg-slate-800 text-slate-400'
                    : isBusted
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-emerald-500/15 text-emerald-200'
            }`}
          >
            {statusText}
          </div>
        )}
      </div>

      {/* Street bet chip pill */}
      {player.streetBet > 0 && (
        <div className="rounded-full border border-amber-400/40 bg-slate-950/85 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-amber-300 shadow">
          {player.streetBet}
        </div>
      )}
    </div>
  );
}
