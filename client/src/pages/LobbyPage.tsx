import { useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, PlusCircle, RotateCcw, Spade } from 'lucide-react';
import { DEFAULT_ROOM_CONFIG, type RoomConfig } from '@pokergame/shared';
import { getRoomCodeFromUrl } from '../services/session';
import type { ConnectionStatus } from '../stores/useGameStore';

interface LobbyPageProps {
  initialNickname: string;
  lastRoomCode: string | null;
  connectionStatus: ConnectionStatus;
  busy: boolean;
  onCreateRoom: (nickname: string, config?: Partial<RoomConfig>) => Promise<string | null>;
  onJoinRoom: (roomCode: string, nickname: string) => Promise<string | null>;
  onReconnectLastRoom: (roomCode: string) => Promise<boolean>;
}

export function LobbyPage({
  initialNickname,
  lastRoomCode,
  connectionStatus,
  busy,
  onCreateRoom,
  onJoinRoom,
  onReconnectLastRoom
}: LobbyPageProps) {
  const urlRoom = getRoomCodeFromUrl();
  const [mode, setMode] = useState<'join' | 'create'>(urlRoom ? 'join' : 'create');
  const [nickname, setNickname] = useState(initialNickname);
  const [roomCode, setRoomCode] = useState(urlRoom ?? '');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [startingChips, setStartingChips] = useState(DEFAULT_ROOM_CONFIG.startingChips);
  const [smallBlind, setSmallBlind] = useState(DEFAULT_ROOM_CONFIG.smallBlind);
  const [bigBlind, setBigBlind] = useState(DEFAULT_ROOM_CONFIG.bigBlind);
  const [actionTimeoutSec, setActionTimeoutSec] = useState(
    DEFAULT_ROOM_CONFIG.actionTimeoutSec
  );

  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!nickname.trim()) {
      setError('请先输入你的昵称');
      return;
    }

    if (mode === 'create') {
      const err = await onCreateRoom(nickname.trim(), {
        startingChips,
        smallBlind,
        bigBlind,
        actionTimeoutSec
      });
      if (err) setError(err);
    } else {
      const code = roomCode.trim().toUpperCase();
      if (code.length !== 6) {
        setError('请输入 6 位房间号');
        return;
      }
      const err = await onJoinRoom(code, nickname.trim());
      if (err) setError(err);
    }
  };

  return (
    <div
      className="flex min-h-[100dvh] flex-col items-center justify-center px-4 py-8 text-white"
      style={{
        background:
          'radial-gradient(circle at 50% 0%, #065f46 0%, #022c22 55%, #021814 100%)'
      }}
    >
      <div className="w-full max-w-sm">
        {/* Brand header */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/35 bg-emerald-900/70 shadow-lg shadow-emerald-950/60">
            <Spade className="h-7 w-7 fill-amber-300 text-amber-300" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">PokerGame 德州扑克</h1>
          <p className="mt-1 text-xs text-emerald-200/75">
            好友私密局 · 2~9 人无限制德州 · 手机即开即玩
          </p>
        </div>

        {/* Connection warning */}
        {connectionStatus !== 'connected' && (
          <div className="mb-3 rounded-2xl border border-amber-400/30 bg-amber-500/15 px-3 py-2 text-center text-xs text-amber-200">
            正在连接牌桌服务器...
          </div>
        )}

        {/* Quick Reconnect banner if previous session exists */}
        {lastRoomCode && (
          <button
            type="button"
            disabled={busy || connectionStatus !== 'connected'}
            onClick={() => void onReconnectLastRoom(lastRoomCode)}
            className="mb-4 flex w-full items-center justify-between rounded-2xl border border-amber-400/45 bg-amber-500/15 px-4 py-3 text-left transition active:scale-[0.99] disabled:opacity-50"
          >
            <div>
              <div className="text-xs text-amber-200/80">检测到上次未结束房间</div>
              <div className="mt-0.5 font-mono text-sm font-bold tracking-wider text-amber-300">
                一键回到牌桌 #{lastRoomCode}
              </div>
            </div>
            <RotateCcw className="h-5 w-5 text-amber-300" />
          </button>
        )}

        {/* Main Card */}
        <div className="rounded-3xl border border-white/15 bg-slate-950/75 p-5 shadow-2xl backdrop-blur-xl">
          {/* Mode Tabs */}
          <div className="mb-4 grid grid-cols-2 rounded-2xl bg-slate-900/90 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setError(null);
              }}
              className={`rounded-xl py-2 text-sm font-bold transition ${
                mode === 'create'
                  ? 'bg-emerald-500 text-slate-950 shadow'
                  : 'text-slate-300'
              }`}
            >
              创建房间
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('join');
                setError(null);
              }}
              className={`rounded-xl py-2 text-sm font-bold transition ${
                mode === 'join'
                  ? 'bg-emerald-500 text-slate-950 shadow'
                  : 'text-slate-300'
              }`}
            >
              加入房间
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Nickname */}
            <div>
              <label className="block text-xs font-medium text-slate-300">你的昵称</label>
              <input
                type="text"
                maxLength={16}
                placeholder="例如：老王 / Alex"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="mt-1.5 w-full rounded-2xl border border-white/15 bg-slate-900/90 px-3.5 py-3 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            {/* Join Room Code */}
            {mode === 'join' && (
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  6 位房间号
                </label>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="例如：A7K9M2"
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  className="mt-1.5 w-full rounded-2xl border border-white/15 bg-slate-900/90 px-3.5 py-3 font-mono text-lg font-bold tracking-[0.25em] text-amber-300 placeholder-slate-600 focus:border-emerald-400 focus:outline-none"
                />
              </div>
            )}

            {/* Create Room Advanced Settings */}
            {mode === 'create' && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-300"
                >
                  <span>
                    盲注 {smallBlind}/{bigBlind} · 初始筹码 {startingChips}
                    {actionTimeoutSec > 0 ? ` · ${actionTimeoutSec}s` : ' · 不限时'}
                  </span>
                  {showAdvanced ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>

                {showAdvanced && (
                  <div className="mt-2.5 space-y-3 rounded-2xl border border-white/10 bg-slate-900/70 p-3">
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
                          className="mt-1 w-full rounded-xl border border-white/10 bg-slate-950 px-2 py-1.5 font-mono text-sm text-white"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-400">小盲</span>
                        <input
                          type="number"
                          min={1}
                          value={smallBlind}
                          onChange={(e) => setSmallBlind(Number(e.target.value))}
                          className="mt-1 w-full rounded-xl border border-white/10 bg-slate-950 px-2 py-1.5 font-mono text-sm text-white"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-400">大盲</span>
                        <input
                          type="number"
                          min={1}
                          value={bigBlind}
                          onChange={(e) => setBigBlind(Number(e.target.value))}
                          className="mt-1 w-full rounded-xl border border-white/10 bg-slate-950 px-2 py-1.5 font-mono text-sm text-white"
                        />
                      </label>
                    </div>

                    <div>
                      <span className="text-[11px] text-slate-400">行动倒计时</span>
                      <div className="mt-1 grid grid-cols-4 gap-1.5">
                        {[
                          { label: '不限时', value: 0 },
                          { label: '15秒', value: 15 },
                          { label: '30秒', value: 30 },
                          { label: '60秒', value: 60 }
                        ].map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setActionTimeoutSec(opt.value)}
                            className={`rounded-lg py-1 text-xs font-semibold ${
                              actionTimeoutSec === opt.value
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-slate-950 text-slate-300 border border-white/10'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || connectionStatus !== 'connected'}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-400 py-3.5 text-sm font-extrabold text-slate-950 shadow-lg shadow-emerald-900/50 transition active:scale-[0.99] disabled:opacity-50"
            >
              {mode === 'create' ? (
                <>
                  <PlusCircle className="h-4 w-4" />
                  <span>{busy ? '创建中...' : '立即创建房间'}</span>
                </>
              ) : (
                <>
                  <span>{busy ? '加入中...' : '进入牌桌'}</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
