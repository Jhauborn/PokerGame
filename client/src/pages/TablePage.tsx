import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Coins,
  Copy,
  Crown,
  Play,
  Settings,
  Sparkles,
  WifiOff
} from 'lucide-react';
import type { GamePhase, PlayerAction, PublicPlayer, RoomConfig, RoomView } from '@pokergame/shared';
import { ActionBar } from '../components/ActionBar';
import { PlayerSeat } from '../components/PlayerSeat';
import { PokerCard } from '../components/PokerCard';
import { RoomSettingsModal } from '../components/RoomSettingsModal';
import { ShowdownModal } from '../components/ShowdownModal';
import { buildInviteUrl } from '../services/session';
import type { ConnectionStatus } from '../stores/useGameStore';

interface TablePageProps {
  view: RoomView;
  connectionStatus: ConnectionStatus;
  onStartGame: () => Promise<void>;
  onNextHand: () => Promise<void>;
  onAction: (action: PlayerAction) => Promise<void>;
  onRebuy: (amount?: number) => Promise<void>;
  onUpdateConfig: (config: Partial<RoomConfig>) => Promise<string | null>;
  onLeaveRoom: () => Promise<void>;
  onToast: (text: string, tone?: 'info' | 'success' | 'warning') => void;
}

const PHASE_LABELS: Record<GamePhase, string> = {
  waiting: '等待开局',
  preflop: '翻牌前',
  flop: '翻牌',
  turn: '转牌',
  river: '河牌',
  showdown: '摊牌结算'
};

/**
 * Responsive oval seat positions (% left, % top) for 1..8 opponents,
 * arranged clockwise starting from left-bottom going up around the top to right-bottom.
 */
const OPPONENT_POSITIONS: Readonly<Record<number, Array<{ left: string; top: string }>>> = {
  1: [{ left: '50%', top: '8%' }],
  2: [
    { left: '22%', top: '16%' },
    { left: '78%', top: '16%' }
  ],
  3: [
    { left: '16%', top: '44%' },
    { left: '50%', top: '8%' },
    { left: '84%', top: '44%' }
  ],
  4: [
    { left: '15%', top: '52%' },
    { left: '25%', top: '14%' },
    { left: '75%', top: '14%' },
    { left: '85%', top: '52%' }
  ],
  5: [
    { left: '15%', top: '56%' },
    { left: '18%', top: '20%' },
    { left: '50%', top: '7%' },
    { left: '82%', top: '20%' },
    { left: '85%', top: '56%' }
  ],
  6: [
    { left: '14%', top: '60%' },
    { left: '14%', top: '26%' },
    { left: '36%', top: '8%' },
    { left: '64%', top: '8%' },
    { left: '86%', top: '26%' },
    { left: '86%', top: '60%' }
  ],
  7: [
    { left: '14%', top: '64%' },
    { left: '13%', top: '34%' },
    { left: '24%', top: '11%' },
    { left: '50%', top: '6%' },
    { left: '76%', top: '11%' },
    { left: '87%', top: '34%' },
    { left: '86%', top: '64%' }
  ],
  8: [
    { left: '14%', top: '66%' },
    { left: '12%', top: '40%' },
    { left: '18%', top: '16%' },
    { left: '38%', top: '6%' },
    { left: '62%', top: '6%' },
    { left: '82%', top: '16%' },
    { left: '88%', top: '40%' },
    { left: '86%', top: '66%' }
  ]
};

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function TablePage({
  view,
  connectionStatus,
  onStartGame,
  onNextHand,
  onAction,
  onRebuy,
  onUpdateConfig,
  onLeaveRoom,
  onToast
}: TablePageProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showdownMinimized, setShowdownMinimized] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);

  // Reset showdown modal to expanded whenever a new showdown arrives
  useEffect(() => {
    if (view.phase === 'showdown') {
      setShowdownMinimized(false);
    }
  }, [view.phase, view.handNumber]);

  // Action countdown tick
  useEffect(() => {
    if (!view.actionDeadlineMs) {
      setRemainingSec(null);
      return;
    }
    const update = () => {
      const left = Math.max(0, Math.ceil((view.actionDeadlineMs! - Date.now()) / 1000));
      setRemainingSec(left);
    };
    update();
    const interval = window.setInterval(update, 500);
    return () => window.clearInterval(interval);
  }, [view.actionDeadlineMs]);

  const selfPlayer = useMemo(
    () => view.players.find((p) => p.id === view.selfId) ?? null,
    [view.players, view.selfId]
  );

  // Arrange opponents clockwise starting after selfPlayer
  const opponents = useMemo<PublicPlayer[]>(() => {
    const sorted = [...view.players].sort((a, b) => a.seatIndex - b.seatIndex);
    const selfIdx = sorted.findIndex((p) => p.id === view.selfId);
    if (selfIdx === -1) {
      return sorted;
    }
    return [...sorted.slice(selfIdx + 1), ...sorted.slice(0, selfIdx)];
  }, [view.players, view.selfId]);

  const winnerSet = useMemo(
    () => new Set(view.showdown?.winnerIds ?? []),
    [view.showdown]
  );

  const winningCardKeys = useMemo(() => {
    const keys = new Set<string>();
    if (view.showdown && !view.showdown.byFold) {
      for (const h of view.showdown.revealedHands) {
        if (winnerSet.has(h.playerId) && h.evaluation) {
          for (const c of h.evaluation.bestFive) {
            keys.add(`${c.rank}-${c.suit}`);
          }
        }
      }
    }
    return keys;
  }, [view.showdown, winnerSet]);

  const handleCopyInvite = async () => {
    const inviteUrl = buildInviteUrl(view.roomCode);
    const ok = await copyTextSafe(inviteUrl);
    if (ok) {
      setCopied(true);
      onToast(`已复制邀请链接（房号 ${view.roomCode}）`, 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      onToast(`请手动分享房号：${view.roomCode}`, 'info');
    }
  };

  const actingPlayer = view.players.find((p) => p.id === view.actingPlayerId);
  const statusMessage = (() => {
    if (view.phase === 'waiting') {
      return view.players.length < 2
        ? '分享房号邀请好友加入（至少 2 人开局）'
        : view.selfId === view.hostId
          ? '人数已就绪，点击牌桌中央「开始牌局」'
          : '等待房主开始牌局...';
    }
    if (view.phase === 'showdown') {
      return '本手已结算，准备进入下一手';
    }
    if (selfPlayer?.status === 'folded') {
      return '你已弃牌，观战本手剩余对局';
    }
    if (selfPlayer?.status === 'allin') {
      return '你已全下 ALL-IN，等待发牌结算';
    }
    if (selfPlayer?.status === 'waiting') {
      return '观战中，下一手自动入座发牌';
    }
    if (selfPlayer?.status === 'busted') {
      return '筹码已归零，请点击「补充筹码」继续参战';
    }
    if (actingPlayer) {
      return `等待 ${actingPlayer.nickname} 行动${
        remainingSec !== null ? ` (${remainingSec}s)` : '...'
      }`;
    }
    return '发牌中...';
  })();

  const seatCoords = OPPONENT_POSITIONS[opponents.length] ?? OPPONENT_POSITIONS[8];
  const isSelfActing = view.actingPlayerId === view.selfId;

  return (
    <div
      className="flex h-[100dvh] w-full flex-col overflow-hidden text-white"
      style={{
        background:
          'radial-gradient(ellipse at 50% 35%, #064e3b 0%, #022c22 60%, #021411 100%)'
      }}
    >
      {/* Top Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-slate-950/60 px-3 py-2 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-950/80 px-2.5 py-1.5 text-xs font-bold tracking-wider text-emerald-200 active:scale-95"
          >
            <span className="font-mono text-amber-300">{view.roomCode}</span>
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-emerald-300" />
            )}
          </button>
          <div className="text-[11px] leading-tight text-slate-300">
            <div className="font-semibold text-white">
              盲注 {view.config.smallBlind}/{view.config.bigBlind}
            </div>
            <div className="text-[10px] text-emerald-300/80">
              {view.handNumber > 0 ? `第 ${view.handNumber} 手 · ` : ''}
              {PHASE_LABELS[view.phase]}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 active:bg-white/10"
        >
          <Settings className="h-4 w-4" />
          <span>账本/设置</span>
        </button>
      </header>

      {/* Reconnect Banner */}
      {connectionStatus !== 'connected' && (
        <div className="flex shrink-0 items-center justify-center gap-1.5 bg-amber-500/20 py-1 text-xs font-semibold text-amber-200">
          <WifiOff className="h-3.5 w-3.5 animate-pulse" />
          <span>网络波动，正在自动重连并同步牌局...</span>
        </div>
      )}

      {/* Center Felt Table Arena */}
      <main className="relative flex-1 overflow-hidden px-2 py-2">
        <div className="relative mx-auto h-full w-full max-w-xl">
          {/* Oval felt table */}
          <div
            className="absolute inset-x-5 inset-y-8 rounded-[48%] border-[6px] border-emerald-950/95 shadow-[inset_0_0_50px_rgba(0,0,0,0.55),0_12px_40px_rgba(0,0,0,0.6)]"
            style={{
              background:
                'radial-gradient(ellipse at 50% 45%, #0f766e 0%, #065f46 48%, #044736 100%)'
            }}
          >
            <div className="absolute inset-2.5 rounded-[47%] border border-amber-300/20 pointer-events-none" />
          </div>

          {/* Opponents positioned around the oval */}
          {opponents.map((player, idx) => {
            const pos = seatCoords[idx] ?? { left: '50%', top: '10%' };
            return (
              <div
                key={player.id}
                className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
                style={{ left: pos.left, top: pos.top }}
              >
                <PlayerSeat
                  player={player}
                  isActing={view.actingPlayerId === player.id}
                  isWinner={winnerSet.has(player.id)}
                  highlightCardKeys={winningCardKeys}
                />
              </div>
            );
          })}

          {/* Center Board: Pot + Community Cards + Start Button */}
          <div className="absolute left-1/2 top-1/2 z-10 flex w-[82%] max-w-[320px] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2.5">
            {/* Pot Display */}
            {view.phase !== 'waiting' && (
              <div className="flex flex-col items-center gap-1">
                <div className="flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-slate-950/75 px-3.5 py-1 shadow-lg backdrop-blur-sm">
                  <Coins className="h-3.5 w-3.5 text-amber-400" />
                  <span className="text-xs text-slate-300">底池</span>
                  <span className="font-mono text-sm font-extrabold tabular-nums text-amber-300">
                    {view.potTotal.toLocaleString()}
                  </span>
                </div>
                {view.pots.length > 1 && (
                  <div className="flex flex-wrap justify-center gap-1">
                    {view.pots.map((pot, i) => (
                      <span
                        key={i}
                        className="rounded-full bg-slate-950/70 px-2 py-0.5 font-mono text-[10px] text-amber-200/90 border border-white/10"
                      >
                        {i === 0 ? '主池' : `边池${i}`} {pot.amount}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Community Cards (5 slots) */}
            {view.phase !== 'waiting' ? (
              <div className="flex items-center justify-center gap-1.5">
                {Array.from({ length: 5 }).map((_, i) => {
                  const card = view.communityCards[i];
                  return card ? (
                    <PokerCard
                      key={`${card.rank}-${card.suit}`}
                      card={card}
                      size="md"
                      highlighted={winningCardKeys.has(`${card.rank}-${card.suit}`)}
                    />
                  ) : (
                    <div
                      key={i}
                      className="h-[68px] w-12 rounded-lg border border-dashed border-white/15 bg-black/15"
                    />
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2.5 rounded-3xl border border-white/15 bg-slate-950/65 px-5 py-4 text-center backdrop-blur-md">
                <div className="text-xs text-emerald-200">
                  已入座 {view.players.length} / {view.config.maxPlayers} 人
                </div>
                {view.canStartGame ? (
                  <button
                    type="button"
                    onClick={() => void onStartGame()}
                    className="flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-300 px-6 py-2.5 text-sm font-extrabold text-slate-950 shadow-lg active:scale-95"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    开始牌局
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite()}
                    className="flex items-center gap-1.5 rounded-2xl border border-emerald-400/40 bg-emerald-500/20 px-4 py-2 text-xs font-bold text-emerald-200 active:scale-95"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    复制链接邀请好友
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Bottom Dock: Self Seat + Large Hole Cards + Single-Hand Action Bar */}
      <footer className="shrink-0 border-t border-white/10 bg-slate-950/80 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-md flex-col gap-2.5">
          {/* Minimized showdown bar when user inspects the board */}
          {view.phase === 'showdown' && showdownMinimized && (
            <ShowdownModal
              view={view}
              minimized
              onToggleMinimize={() => setShowdownMinimized(false)}
              onNextHand={onNextHand}
              onRebuy={() => onRebuy(view.config.startingChips)}
            />
          )}

          {/* Self info + Large Hole Cards */}
          {selfPlayer && (
            <div
              className={`flex items-center justify-between gap-3 rounded-2xl border px-3 py-2 transition ${
                isSelfActing
                  ? 'border-emerald-400 bg-emerald-950/70 ring-1 ring-emerald-400/60'
                  : 'border-white/10 bg-white/[0.04]'
              }`}
            >
              {/* Left: Self hole cards */}
              <div className="flex items-center gap-2.5">
                {view.myHoleCards.length > 0 ? (
                  <div className="flex -space-x-2">
                    {view.myHoleCards.map((c, idx) => (
                      <PokerCard
                        key={idx}
                        card={c}
                        size="lg"
                        highlighted={winningCardKeys.has(`${c.rank}-${c.suit}`)}
                        dimmed={selfPlayer.status === 'folded'}
                        className={idx === 0 ? '-rotate-3' : 'rotate-3'}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex -space-x-2 opacity-40">
                    <PokerCard faceDown size="md" />
                    <PokerCard faceDown size="md" />
                  </div>
                )}

                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    {selfPlayer.isHost && (
                      <Crown className="h-3.5 w-3.5 text-amber-400" />
                    )}
                    <span className="truncate text-sm font-bold">
                      {selfPlayer.nickname}
                    </span>
                    {selfPlayer.isDealer && (
                      <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-black text-slate-950">
                        D
                      </span>
                    )}
                    {selfPlayer.isSmallBlind && (
                      <span className="rounded-full bg-sky-500 px-1.5 text-[10px] font-bold text-white">
                        SB
                      </span>
                    )}
                    {selfPlayer.isBigBlind && (
                      <span className="rounded-full bg-orange-500 px-1.5 text-[10px] font-bold text-white">
                        BB
                      </span>
                    )}
                  </div>

                  <div className="mt-0.5 flex items-baseline gap-2">
                    <span className="font-mono text-base font-extrabold tabular-nums text-emerald-300">
                      {selfPlayer.chips.toLocaleString()}
                    </span>
                    {selfPlayer.streetBet > 0 && (
                      <span className="font-mono text-xs text-amber-300">
                        已下注 {selfPlayer.streetBet}
                      </span>
                    )}
                  </div>

                  {view.myHandHint && (
                    <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                      <Sparkles className="h-3 w-3 text-amber-300" />
                      <span>{view.myHandHint}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Quick Rebuy or Countdown pill */}
              <div className="flex shrink-0 flex-col items-end gap-1">
                {isSelfActing && remainingSec !== null && (
                  <span className="rounded-full bg-amber-400 px-2 py-0.5 font-mono text-xs font-black text-slate-950">
                    {remainingSec}s
                  </span>
                )}
                {view.canRebuy && (
                  <button
                    type="button"
                    onClick={() => void onRebuy(view.config.startingChips)}
                    className="flex items-center gap-1 rounded-xl border border-amber-400/50 bg-amber-400/20 px-2.5 py-1.5 text-xs font-bold text-amber-300 active:scale-95"
                  >
                    <Coins className="h-3.5 w-3.5" />
                    补码
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Action Bar */}
          <ActionBar
            allowed={view.myAllowedActions}
            potTotal={view.potTotal}
            bigBlind={view.config.bigBlind}
            currentBet={view.currentBet}
            statusMessage={statusMessage}
            onAction={onAction}
          />
        </div>
      </footer>

      {/* Expanded Showdown Modal */}
      {view.phase === 'showdown' && !showdownMinimized && (
        <ShowdownModal
          view={view}
          minimized={false}
          onToggleMinimize={() => setShowdownMinimized(true)}
          onNextHand={onNextHand}
          onRebuy={() => onRebuy(view.config.startingChips)}
        />
      )}

      {/* Room Settings & Ledger Modal */}
      {settingsOpen && (
        <RoomSettingsModal
          view={view}
          onClose={() => setSettingsOpen(false)}
          onUpdateConfig={onUpdateConfig}
          onRebuy={onRebuy}
          onLeaveRoom={onLeaveRoom}
        />
      )}
    </div>
  );
}
