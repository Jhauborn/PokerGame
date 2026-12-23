import { Coins, Eye, Play, Trophy, X } from 'lucide-react';
import type { RoomView } from '@pokergame/shared';
import { PokerCard } from './PokerCard';

interface ShowdownModalProps {
  view: RoomView;
  minimized: boolean;
  onToggleMinimize: () => void;
  onNextHand: () => Promise<void>;
  onRebuy: () => Promise<void>;
  onRevealCards: (indices: number[]) => Promise<void>;
}

export function ShowdownModal({
  view,
  minimized,
  onToggleMinimize,
  onNextHand,
  onRebuy,
  onRevealCards
}: ShowdownModalProps) {
  const showdown = view.showdown;
  if (!showdown || view.phase !== 'showdown') {
    return null;
  }

  const playerMap = new Map(view.players.map((p) => [p.id, p]));
  const winnerSummary = showdown.winnerIds
    .map((id) => {
      const p = playerMap.get(id);
      const won = showdown.totalWonByPlayer[id] ?? 0;
      return `${p?.nickname ?? '玩家'} +${won.toLocaleString()}`;
    })
    .join(' · ');

  if (minimized) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-400/50 bg-slate-950/90 px-3 py-1.5 shadow-xl backdrop-blur-md">
        <button
          type="button"
          onClick={onToggleMinimize}
          className="flex min-w-0 items-center gap-2 text-left text-xs text-amber-200"
        >
          <Trophy className="h-4 w-4 shrink-0 text-amber-400" />
          <span className="truncate font-semibold">{winnerSummary}</span>
        </button>
        <div className="flex shrink-0 items-center gap-1.5">
          {view.canRevealCards && (
            <button
              type="button"
              onClick={() => void onRevealCards([0, 1])}
              className="rounded-xl border border-sky-400/40 bg-sky-500/20 px-2.5 py-1 text-xs font-bold text-sky-200"
            >
              亮牌
            </button>
          )}
          {view.canRebuy && (
            <button
              type="button"
              onClick={() => void onRebuy()}
              className="rounded-xl border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 text-xs font-bold text-amber-300"
            >
              补码
            </button>
          )}
          {view.canNextHand && (
            <button
              type="button"
              onClick={() => void onNextHand()}
              className="rounded-xl bg-emerald-500 px-3 py-1 text-xs font-bold text-slate-950"
            >
              下一手
            </button>
          )}
        </div>
      </div>
    );
  }

  const bestCardKeys = new Set<string>();
  for (const hand of showdown.revealedHands) {
    if (showdown.winnerIds.includes(hand.playerId) && hand.evaluation) {
      for (const c of hand.evaluation.bestFive) {
        bestCardKeys.add(`${c.rank}-${c.suit}`);
      }
    }
  }

  // Also include players who voluntarily revealed 1 or 2 cards on fold-win hands
  const revealedIdsInShowdown = new Set(showdown.revealedHands.map((h) => h.playerId));
  const voluntaryShows = view.players.filter(
    (p) => !revealedIdsInShowdown.has(p.id) && p.revealedCards?.some(Boolean)
  );

  const hasLeftRevealed = view.myRevealedIndices.includes(0);
  const hasRightRevealed = view.myRevealedIndices.includes(1);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/55 p-3 sm:items-center">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-amber-400/40 bg-slate-950/95 p-4 text-white shadow-2xl backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-400/20 text-amber-400">
              <Trophy className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-amber-300">
                第 {showdown.handNumber} 手结算
              </h3>
              <p className="text-xs text-slate-400">
                {showdown.byFold ? '其余玩家弃牌，直接赢得底池' : '摊牌比牌结算'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleMinimize}
            className="rounded-full p-1.5 text-slate-400 hover:bg-white/10"
            aria-label="收起查看牌桌"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Winners & pot breakdown */}
        <div className="mt-3 space-y-1.5 rounded-2xl border border-white/10 bg-white/5 p-3">
          {showdown.pots.map((pot) => {
            const potLabel = pot.potIndex === 0 ? '主池' : `边池 ${pot.potIndex}`;
            return (
              <div
                key={pot.potIndex}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span className="text-slate-300">
                  {potLabel}（{pot.amount.toLocaleString()}）
                </span>
                <span className="text-right font-semibold text-amber-300">
                  {pot.winnerIds
                    .map((id) => {
                      const name = playerMap.get(id)?.nickname ?? '玩家';
                      const won = pot.payouts[id] ?? 0;
                      return `${name} +${won.toLocaleString()}`;
                    })
                    .join(' / ')}
                </span>
              </div>
            );
          })}
        </div>

        {/* Voluntary Show / Muck controls */}
        {view.canRevealCards && (
          <div className="mt-3 rounded-2xl border border-sky-400/30 bg-sky-500/10 p-2.5">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-sky-200">
              <Eye className="h-3.5 w-3.5" />
              <span>自主亮牌（秀一手）</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={hasLeftRevealed}
                onClick={() => void onRevealCards([0])}
                className="rounded-xl border border-sky-400/35 bg-slate-900/80 py-1.5 text-xs font-semibold text-sky-200 active:scale-95 disabled:opacity-40"
              >
                {hasLeftRevealed ? '左牌已亮' : '亮左牌'}
              </button>
              <button
                type="button"
                disabled={hasRightRevealed}
                onClick={() => void onRevealCards([1])}
                className="rounded-xl border border-sky-400/35 bg-slate-900/80 py-1.5 text-xs font-semibold text-sky-200 active:scale-95 disabled:opacity-40"
              >
                {hasRightRevealed ? '右牌已亮' : '亮右牌'}
              </button>
              <button
                type="button"
                onClick={() => void onRevealCards([0, 1])}
                className="rounded-xl bg-sky-400 py-1.5 text-xs font-bold text-slate-950 active:scale-95"
              >
                全部亮出
              </button>
            </div>
          </div>
        )}

        {/* Revealed hands (both mandatory showdown & voluntary shows) */}
        {(showdown.revealedHands.length > 0 || voluntaryShows.length > 0) && (
          <div className="mt-3 max-h-44 space-y-2 overflow-y-auto pr-1">
            {showdown.revealedHands.map((hand) => {
              const won = showdown.totalWonByPlayer[hand.playerId] ?? 0;
              const isWinner = won > 0;
              return (
                <div
                  key={hand.playerId}
                  className={`flex items-center justify-between rounded-2xl border px-3 py-2 ${
                    isWinner
                      ? 'border-amber-400/50 bg-amber-400/10'
                      : 'border-white/10 bg-white/[0.03]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold">
                        {hand.nickname}
                      </span>
                      {isWinner && (
                        <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                          赢 +{won.toLocaleString()}
                        </span>
                      )}
                    </div>
                    {hand.evaluation && (
                      <div className="mt-0.5 text-xs text-emerald-300">
                        {hand.evaluation.categoryName}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-1">
                    {hand.holeCards.map((c, idx) => (
                      <PokerCard
                        key={idx}
                        card={c}
                        size="sm"
                        highlighted={
                          isWinner && bestCardKeys.has(`${c.rank}-${c.suit}`)
                        }
                      />
                    ))}
                  </div>
                </div>
              );
            })}

            {voluntaryShows.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-2xl border border-sky-400/40 bg-sky-500/10 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-semibold">
                      {p.nickname}
                    </span>
                    <span className="rounded-full bg-sky-400/25 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200">
                      主动亮牌
                    </span>
                  </div>
                </div>
                <div className="flex gap-1">
                  {p.revealedCards!.map((c, idx) =>
                    c ? (
                      <PokerCard key={idx} card={c} size="sm" />
                    ) : (
                      <PokerCard key={idx} faceDown size="sm" />
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Action buttons */}
        <div className="mt-4 flex gap-2">
          {view.canRebuy && (
            <button
              type="button"
              onClick={() => void onRebuy()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-amber-400/50 bg-amber-500/20 py-2.5 text-sm font-bold text-amber-300 active:scale-[0.98]"
            >
              <Coins className="h-4 w-4" />
              补充筹码
            </button>
          )}
          {view.canNextHand ? (
            <button
              type="button"
              onClick={() => void onNextHand()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-emerald-500 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-900/40 active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-current" />
              开始下一手
            </button>
          ) : (
            <div className="flex flex-1 items-center justify-center rounded-2xl border border-white/10 bg-white/5 py-2.5 text-center text-xs text-slate-300">
              等待至少 2 位未暂离且有筹码的玩家
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
