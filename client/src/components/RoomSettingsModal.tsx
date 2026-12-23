import { useState } from 'react';
import { Coins, LogOut, Settings, Users, X } from 'lucide-react';
import type { RoomConfig, RoomView } from '@pokergame/shared';

interface RoomSettingsModalProps {
  view: RoomView;
  onClose: () => void;
  onUpdateConfig: (config: Partial<RoomConfig>) => Promise<string | null>;
  onRebuy: (amount?: number) => Promise<void>;
  onLeaveRoom: () => Promise<void>;
}

export function RoomSettingsModal({
  view,
  onClose,
  onUpdateConfig,
  onRebuy,
  onLeaveRoom
}: RoomSettingsModalProps) {
  const isHost = view.selfId === view.hostId;
  const activeConfig = view.pendingConfig ?? view.config;

  const [startingChips, setStartingChips] = useState(activeConfig.startingChips);
  const [smallBlind, setSmallBlind] = useState(activeConfig.smallBlind);
  const [bigBlind, setBigBlind] = useState(activeConfig.bigBlind);
  const [actionTimeoutSec, setActionTimeoutSec] = useState(activeConfig.actionTimeoutSec);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const err = await onUpdateConfig({
        startingChips,
        smallBlind,
        bigBlind,
        actionTimeoutSec
      });
      if (err) {
        setError(err);
      } else {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-3 sm:items-center">
      <div className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/15 bg-slate-950 p-5 text-white shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-emerald-400" />
            <h2 className="text-lg font-bold">房间设置与账本</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Friends P&L Ledger */}
        <div className="mt-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
            <Users className="h-3.5 w-3.5 text-emerald-400" />
            <span>本场筹码流水（总带入 / 盈亏）</span>
          </div>
          <div className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[0.03]">
            {view.players.map((p) => {
              const net = p.chips - p.totalBuyIn;
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate font-semibold text-slate-100">
                      {p.nickname}
                    </span>
                    {p.id === view.selfId && (
                      <span className="rounded bg-emerald-500/20 px-1 text-[10px] text-emerald-300">
                        我
                      </span>
                    )}
                    {!p.connected && (
                      <span className="rounded bg-amber-500/20 px-1 text-[10px] text-amber-300">
                        断线
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums">
                    <span className="text-slate-400">带入 {p.totalBuyIn}</span>
                    <span className="text-slate-200 font-semibold">{p.chips}</span>
                    <span
                      className={`w-14 text-right font-bold ${
                        net > 0
                          ? 'text-emerald-400'
                          : net < 0
                            ? 'text-rose-400'
                            : 'text-slate-400'
                      }`}
                    >
                      {net > 0 ? `+${net}` : net}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Quick Rebuy */}
        {view.canRebuy && (
          <div className="mt-4 rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-amber-300">补充筹码（Rebuy）</div>
                <div className="text-xs text-amber-200/75">
                  补充至初始筹码 {view.config.startingChips.toLocaleString()}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void onRebuy(view.config.startingChips);
                  onClose();
                }}
                className="flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950"
              >
                <Coins className="h-3.5 w-3.5" />
                一键补满
              </button>
            </div>
          </div>
        )}

        {/* Host Config Form */}
        {isHost && (
          <form onSubmit={handleSaveConfig} className="mt-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">房主牌局参数</span>
              {view.phase !== 'waiting' && (
                <span className="text-[11px] text-amber-300">修改将在下一手生效</span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[11px] text-slate-400">初始筹码</span>
                <input
                  type="number"
                  min={100}
                  max={1000000}
                  step={100}
                  value={startingChips}
                  onChange={(e) => setStartingChips(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 px-2.5 py-2 font-mono text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-slate-400">小盲 (SB)</span>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={smallBlind}
                  onChange={(e) => setSmallBlind(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 px-2.5 py-2 font-mono text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-slate-400">大盲 (BB)</span>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={bigBlind}
                  onChange={(e) => setBigBlind(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 px-2.5 py-2 font-mono text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </label>
            </div>

            <div>
              <span className="text-[11px] text-slate-400">行动倒计时（方便熟人聊天可关闭）</span>
              <div className="mt-1 grid grid-cols-4 gap-1.5">
                {[
                  { label: '关闭', value: 0 },
                  { label: '15秒', value: 15 },
                  { label: '30秒', value: 30 },
                  { label: '60秒', value: 60 }
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setActionTimeoutSec(opt.value)}
                    className={`rounded-xl py-1.5 text-xs font-semibold transition ${
                      actionTimeoutSec === opt.value
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300 border border-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-2xl bg-emerald-500 py-2.5 text-sm font-bold text-slate-950 active:scale-[0.99] disabled:opacity-50"
            >
              {saving ? '保存中...' : '保存房间设置'}
            </button>
          </form>
        )}

        {/* Leave Room */}
        <div className="mt-5 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => {
              void onLeaveRoom();
              onClose();
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-rose-500/40 bg-rose-950/60 py-2.5 text-sm font-semibold text-rose-300 active:scale-[0.99]"
          >
            <LogOut className="h-4 w-4" />
            退出当前房间
          </button>
        </div>
      </div>
    </div>
  );
}
