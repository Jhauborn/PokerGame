import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Coins,
  Copy,
  Crown,
  PauseCircle,
  Play,
  PlayCircle,
  Settings,
  Sparkles,
  Volume2,
  VolumeX,
  WifiOff
} from 'lucide-react';
import type {
  GamePhase,
  PlayerAction,
  PublicPlayer,
  RoomConfig,
  RoomView
} from '@pokergame/shared';
import { ActionBar } from '../components/ActionBar';
import { PlayerSeat } from '../components/PlayerSeat';
import { PokerCard } from '../components/PokerCard';
import { RoomSettingsModal } from '../components/RoomSettingsModal';
import { ShowdownModal } from '../components/ShowdownModal';
import { copyTextSafe } from '../services/clipboard';
import { buildInviteUrl } from '../services/session';
import {
  isSoundMuted,
  playAllInAlert,
  playCardDeal,
  playCheckTap,
  playChipClick,
  playFoldSound,
  playTurnChime,
  playWinFanfare,
  setSoundMuted
} from '../services/sound';
import type { ConnectionStatus } from '../stores/useGameStore';

interface TablePageProps {
  view: RoomView;
  connectionStatus: ConnectionStatus;
  onStartGame: () => Promise<void>;
  onNextHand: () => Promise<void>;
  onAction: (action: PlayerAction) => Promise<void>;
  onRebuy: (amount?: number) => Promise<void>;
  onRevealCards: (indices: number[]) => Promise<void>;
  onToggleSitOut: (sittingOut: boolean) => Promise<void>;
  onKickPlayer: (playerId: string) => Promise<void>;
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

/** Portrait oval seat positions (% left, % top) for 1..8 opponents */
const PORTRAIT_OPPONENT_POSITIONS: Readonly<
  Record<number, Array<{ left: string; top: string }>>
> = {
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

/** Wide landscape oval seat positions (% left, % top) for 1..8 opponents */
const LANDSCAPE_OPPONENT_POSITIONS: Readonly<
  Record<number, Array<{ left: string; top: string }>>
> = {
  1: [{ left: '50%', top: '14%' }],
  2: [
    { left: '28%', top: '16%' },
    { left: '72%', top: '16%' }
  ],
  3: [
    { left: '12%', top: '52%' },
    { left: '50%', top: '14%' },
    { left: '88%', top: '52%' }
  ],
  4: [
    { left: '12%', top: '54%' },
    { left: '30%', top: '14%' },
    { left: '70%', top: '14%' },
    { left: '88%', top: '54%' }
  ],
  5: [
    { left: '11%', top: '58%' },
    { left: '24%', top: '16%' },
    { left: '50%', top: '12%' },
    { left: '76%', top: '16%' },
    { left: '89%', top: '58%' }
  ],
  6: [
    { left: '10%', top: '62%' },
    { left: '16%', top: '22%' },
    { left: '38%', top: '12%' },
    { left: '62%', top: '12%' },
    { left: '84%', top: '22%' },
    { left: '90%', top: '62%' }
  ],
  7: [
    { left: '10%', top: '68%' },
    { left: '10%', top: '32%' },
    { left: '28%', top: '13%' },
    { left: '50%', top: '11%' },
    { left: '72%', top: '13%' },
    { left: '90%', top: '32%' },
    { left: '90%', top: '68%' }
  ],
  8: [
    { left: '10%', top: '72%' },
    { left: '9%', top: '36%' },
    { left: '22%', top: '14%' },
    { left: '40%', top: '11%' },
    { left: '60%', top: '11%' },
    { left: '78%', top: '14%' },
    { left: '91%', top: '36%' },
    { left: '90%', top: '72%' }
  ]
};

function useViewportLayout() {
  const getLayout = () => {
    if (typeof window === 'undefined') {
      return { isLandscape: false, isCompactHeight: false };
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    return {
      isLandscape: w > h && w >= 560,
      isCompactHeight: h <= 500
    };
  };

  const [layout, setLayout] = useState(getLayout);

  useEffect(() => {
    const onResize = () => setLayout(getLayout());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  return layout;
}

export function TablePage({
  view,
  connectionStatus,
  onStartGame,
  onNextHand,
  onAction,
  onRebuy,
  onRevealCards,
  onToggleSitOut,
  onKickPlayer,
  onUpdateConfig,
  onLeaveRoom,
  onToast
}: TablePageProps) {
  const { isLandscape, isCompactHeight } = useViewportLayout();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showdownMinimized, setShowdownMinimized] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [muted, setMuted] = useState<boolean>(() => isSoundMuted());

  const prevActingRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<GamePhase>(view.phase);
  const prevHandRef = useRef<number>(view.handNumber);
  const prevActionSigRef = useRef<string | null>(null);

  // Reset showdown modal to expanded whenever a new showdown arrives
  useEffect(() => {
    if (view.phase === 'showdown') {
      setShowdownMinimized(false);
    }
  }, [view.phase, view.handNumber]);

  // Sound & haptic cues driven by state transitions
  useEffect(() => {
    // 1. Deal / street transition sound
    if (
      view.handNumber !== prevHandRef.current ||
      (view.phase !== prevPhaseRef.current &&
        (view.phase === 'preflop' ||
          view.phase === 'flop' ||
          view.phase === 'turn' ||
          view.phase === 'river'))
    ) {
      playCardDeal();
    }

    // 2. Action sound
    const actionSig = view.lastAction
      ? `${view.handNumber}-${view.phase}-${view.lastAction.playerId}-${view.lastAction.type}-${view.lastAction.amount ?? ''}-${view.potTotal}`
      : null;
    if (actionSig && actionSig !== prevActionSigRef.current && view.lastAction) {
      switch (view.lastAction.type) {
        case 'check':
          playCheckTap();
          break;
        case 'fold':
          playFoldSound();
          break;
        case 'allin':
          playAllInAlert();
          break;
        case 'call':
        case 'raise':
          playChipClick();
          break;
      }
    }
    prevActionSigRef.current = actionSig;

    // 3. Turn notification when it becomes viewer's turn
    if (
      view.actingPlayerId === view.selfId &&
      prevActingRef.current !== view.selfId
    ) {
      playTurnChime();
    }
    prevActingRef.current = view.actingPlayerId;

    // 4. Win fanfare on showdown
    if (
      view.phase === 'showdown' &&
      prevPhaseRef.current !== 'showdown' &&
      view.showdown?.winnerIds.includes(view.selfId)
    ) {
      playWinFanfare();
    }

    prevPhaseRef.current = view.phase;
    prevHandRef.current = view.handNumber;
  }, [view]);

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

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
    onToast(next ? '已静音' : '已开启牌桌音效与提示震动', 'info');
  };

  const actingPlayer = view.players.find((p) => p.id === view.actingPlayerId);
  const statusMessage = (() => {
    if (selfPlayer?.sittingOut && (view.phase === 'waiting' || selfPlayer.status === 'waiting')) {
      return '你当前处于留座暂离状态，点击顶栏「回到牌局」即可参战';
    }
    if (view.phase === 'waiting') {
      return view.players.filter((p) => !p.sittingOut && p.chips > 0).length < 2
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
      return '筹码已归零，请点击「补码」继续参战';
    }
    if (actingPlayer) {
      return `等待 ${actingPlayer.nickname} 行动${
        remainingSec !== null ? ` (${remainingSec}s)` : '...'
      }`;
    }
    return '发牌中...';
  })();

  const posTable = isLandscape
    ? LANDSCAPE_OPPONENT_POSITIONS
    : PORTRAIT_OPPONENT_POSITIONS;
  const seatCoords = posTable[opponents.length] ?? posTable[8];
  const isSelfActing = view.actingPlayerId === view.selfId;

  const communityCardSize = isLandscape && isCompactHeight ? 'sm' : 'md';
  const selfCardSize = isLandscape && isCompactHeight ? 'md' : 'lg';

  return (
    <div
      className="flex h-[100dvh] w-full flex-col overflow-hidden text-white"
      style={{
        background:
          'radial-gradient(ellipse at 50% 35%, #064e3b 0%, #022c22 60%, #021411 100%)'
      }}
    >
      {/* Top Bar */}
      <header
        className={`flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-slate-950/60 px-3 backdrop-blur-md ${
          isCompactHeight ? 'py-1' : 'py-2'
        }`}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyInvite()}
            className="flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-950/80 px-2.5 py-1 text-xs font-bold tracking-wider text-emerald-200 active:scale-95"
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

        <div className="flex items-center gap-1.5">
          {/* Quick Sit-Back pill when sitting out */}
          {selfPlayer?.sittingOut && (
            <button
              type="button"
              onClick={() => void onToggleSitOut(false)}
              className="flex items-center gap-1 rounded-xl border border-emerald-400/50 bg-emerald-500/20 px-2 py-1 text-[11px] font-bold text-emerald-200 active:scale-95"
            >
              <PlayCircle className="h-3.5 w-3.5" />
              <span>回到牌局</span>
            </button>
          )}

          {/* Audio Mute Toggle */}
          <button
            type="button"
            onClick={handleToggleMute}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-slate-200 active:bg-white/10"
            aria-label={muted ? '开启音效' : '静音'}
            title={muted ? '开启音效' : '静音'}
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-slate-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-300" />
            )}
          </button>

          {/* Settings / Ledger */}
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 active:bg-white/10"
          >
            <Settings className="h-4 w-4" />
            <span>账本/设置</span>
          </button>
        </div>
      </header>

      {/* Reconnect Banner */}
      {connectionStatus !== 'connected' && (
        <div className="flex shrink-0 items-center justify-center gap-1.5 bg-amber-500/20 py-1 text-xs font-semibold text-amber-200">
          <WifiOff className="h-3.5 w-3.5 animate-pulse" />
          <span>网络波动，正在自动重连并同步牌局...</span>
        </div>
      )}

      {/* Center Felt Table Arena (adapts cleanly to Portrait & Landscape!) */}
      <main className="relative flex-1 overflow-hidden px-2 py-1">
        <div
          className={`relative mx-auto h-full w-full ${
            isLandscape ? 'max-w-4xl' : 'max-w-xl'
          }`}
        >
          {/* Oval felt table */}
          <div
            className={`absolute border-[6px] border-emerald-950/95 shadow-[inset_0_0_50px_rgba(0,0,0,0.55),0_12px_40px_rgba(0,0,0,0.6)] ${
              isLandscape
                ? 'inset-x-12 inset-y-4 rounded-[999px]'
                : 'inset-x-5 inset-y-8 rounded-[48%]'
            }`}
            style={{
              background:
                'radial-gradient(ellipse at 50% 45%, #0f766e 0%, #065f46 48%, #044736 100%)'
            }}
          >
            <div
              className={`pointer-events-none absolute inset-2.5 border border-amber-300/20 ${
                isLandscape ? 'rounded-[999px]' : 'rounded-[47%]'
              }`}
            />
          </div>

          {/* Opponents positioned around the oval */}
          {opponents.map((player, idx) => {
            const pos = seatCoords[idx] ?? { left: '50%', top: '12%' };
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
                  compact={isLandscape && isCompactHeight}
                  highlightCardKeys={winningCardKeys}
                />
              </div>
            );
          })}

          {/* Center Board: Pot + Community Cards + Start Button */}
          <div
            className={`absolute left-1/2 top-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center ${
              isCompactHeight ? 'gap-1.5' : 'gap-2.5'
            } ${isLandscape ? 'w-[60%] max-w-[380px]' : 'w-[82%] max-w-[320px]'}`}
          >
            {view.phase !== 'waiting' && (
              <div className="flex flex-col items-center gap-1">
                <div className="flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-slate-950/75 px-3 py-0.5 shadow-lg backdrop-blur-sm">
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
                        className="rounded-full border border-white/10 bg-slate-950/70 px-2 py-0.5 font-mono text-[10px] text-amber-200/90"
                      >
                        {i === 0 ? '主池' : `边池${i}`} {pot.amount}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {view.phase !== 'waiting' ? (
              <div className="flex items-center justify-center gap-1.5">
                {Array.from({ length: 5 }).map((_, i) => {
                  const card = view.communityCards[i];
                  return card ? (
                    <PokerCard
                      key={`${card.rank}-${card.suit}`}
                      card={card}
                      size={communityCardSize}
                      highlighted={winningCardKeys.has(`${card.rank}-${card.suit}`)}
                    />
                  ) : (
                    <div
                      key={i}
                      className={`rounded-lg border border-dashed border-white/15 bg-black/15 ${
                        communityCardSize === 'sm'
                          ? 'h-[52px] w-9'
                          : 'h-[68px] w-12'
                      }`}
                    />
                  );
                })}
              </div>
            ) : (
              <div
                className={`flex flex-col items-center rounded-3xl border border-white/15 bg-slate-950/65 text-center backdrop-blur-md ${
                  isCompactHeight ? 'gap-1.5 px-4 py-2.5' : 'gap-2.5 px-5 py-4'
                }`}
              >
                <div className="text-xs text-emerald-200">
                  已入座 {view.players.length} / {view.config.maxPlayers} 人
                </div>
                {view.canStartGame ? (
                  <button
                    type="button"
                    onClick={() => void onStartGame()}
                    className="flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-400 to-yellow-300 px-6 py-2 text-sm font-extrabold text-slate-950 shadow-lg active:scale-95"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    开始牌局
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite()}
                    className="flex items-center gap-1.5 rounded-2xl border border-emerald-400/40 bg-emerald-500/20 px-4 py-1.5 text-xs font-bold text-emerald-200 active:scale-95"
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

      {/* Bottom Dock: Portrait (stacked) vs Landscape (split left-cards / right-actions) */}
      <footer
        className={`shrink-0 border-t border-white/10 bg-slate-950/85 px-3 backdrop-blur-xl ${
          isCompactHeight
            ? 'pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1.5'
            : 'pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5'
        }`}
      >
        <div
          className={`mx-auto w-full ${
            isLandscape
              ? 'flex max-w-4xl items-center justify-between gap-3'
              : 'flex max-w-md flex-col gap-2.5'
          }`}
        >
          {/* Minimized showdown bar */}
          {view.phase === 'showdown' && showdownMinimized && !isLandscape && (
            <ShowdownModal
              view={view}
              minimized
              onToggleMinimize={() => setShowdownMinimized(false)}
              onNextHand={onNextHand}
              onRebuy={() => onRebuy(view.config.startingChips)}
              onRevealCards={onRevealCards}
            />
          )}

          {/* Self info + Hole Cards */}
          {selfPlayer && (
            <div
              className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3 transition ${
                isCompactHeight ? 'py-1.5' : 'py-2'
              } ${isLandscape ? 'min-w-[270px] shrink-0' : ''} ${
                isSelfActing
                  ? 'border-emerald-400 bg-emerald-950/70 ring-1 ring-emerald-400/60'
                  : 'border-white/10 bg-white/[0.04]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {view.myHoleCards.length > 0 ? (
                  <div className="flex -space-x-2">
                    {view.myHoleCards.map((c, idx) => (
                      <PokerCard
                        key={idx}
                        card={c}
                        size={selfCardSize}
                        highlighted={winningCardKeys.has(`${c.rank}-${c.suit}`)}
                        dimmed={selfPlayer.status === 'folded'}
                        className={idx === 0 ? '-rotate-3' : 'rotate-3'}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex -space-x-2 opacity-40">
                    <PokerCard faceDown size={isCompactHeight ? 'sm' : 'md'} />
                    <PokerCard faceDown size={isCompactHeight ? 'sm' : 'md'} />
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
                    {selfPlayer.sittingOut && (
                      <PauseCircle className="h-3.5 w-3.5 text-slate-400" />
                    )}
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
                    <div className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                      <Sparkles className="h-3 w-3 text-amber-300" />
                      <span>{view.myHandHint}</span>
                    </div>
                  )}
                </div>
              </div>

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
                    className="flex items-center gap-1 rounded-xl border border-amber-400/50 bg-amber-400/20 px-2.5 py-1 text-xs font-bold text-amber-300 active:scale-95"
                  >
                    <Coins className="h-3.5 w-3.5" />
                    补码
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Action Bar (takes right half in landscape) */}
          <div className={isLandscape ? 'min-w-0 flex-1 max-w-md' : 'w-full'}>
            {view.phase === 'showdown' && showdownMinimized && isLandscape ? (
              <ShowdownModal
                view={view}
                minimized
                onToggleMinimize={() => setShowdownMinimized(false)}
                onNextHand={onNextHand}
                onRebuy={() => onRebuy(view.config.startingChips)}
                onRevealCards={onRevealCards}
              />
            ) : (
              <ActionBar
                allowed={view.myAllowedActions}
                potTotal={view.potTotal}
                bigBlind={view.config.bigBlind}
                currentBet={view.currentBet}
                statusMessage={statusMessage}
                compact={isLandscape && isCompactHeight}
                onAction={onAction}
              />
            )}
          </div>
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
          onRevealCards={onRevealCards}
        />
      )}

      {/* Room Settings & Ledger Modal */}
      {settingsOpen && (
        <RoomSettingsModal
          view={view}
          onClose={() => setSettingsOpen(false)}
          onUpdateConfig={onUpdateConfig}
          onRebuy={onRebuy}
          onToggleSitOut={onToggleSitOut}
          onKickPlayer={onKickPlayer}
          onLeaveRoom={onLeaveRoom}
          onToast={onToast}
        />
      )}
    </div>
  );
}
