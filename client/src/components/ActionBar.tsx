import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { AllowedActions, PlayerAction } from '@pokergame/shared';

interface ActionBarProps {
  allowed: AllowedActions | null;
  potTotal: number;
  bigBlind: number;
  currentBet: number;
  statusMessage: string;
  compact?: boolean;
  onAction: (action: PlayerAction) => Promise<void>;
}

export function ActionBar({
  allowed,
  potTotal,
  bigBlind,
  currentBet,
  statusMessage,
  compact = false,
  onAction
}: ActionBarProps) {
  const [raiseOpen, setRaiseOpen] = useState(false);
  const [raiseTo, setRaiseTo] = useState(0);
  const [allInArmed, setAllInArmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (allowed?.canRaise) {
      setRaiseTo(allowed.minRaiseTo);
    }
    setRaiseOpen(false);
    setAllInArmed(false);
  }, [allowed?.minRaiseTo, allowed?.maxRaiseTo, allowed?.canRaise, allowed?.allInTo]);

  useEffect(() => {
    if (!allInArmed) return;
    const timer = window.setTimeout(() => setAllInArmed(false), 3500);
    return () => window.clearTimeout(timer);
  }, [allInArmed]);

  if (!allowed) {
    return (
      <div
        className={`flex items-center justify-center rounded-2xl border border-white/10 bg-slate-950/75 px-3 text-center font-medium text-emerald-100/80 backdrop-blur-md ${
          compact ? 'min-h-[44px] text-xs' : 'min-h-[56px] text-sm'
        }`}
      >
        {statusMessage}
      </div>
    );
  }

  const clampRaise = (val: number) =>
    Math.min(allowed.maxRaiseTo, Math.max(allowed.minRaiseTo, Math.round(val)));

  const submit = async (action: PlayerAction) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onAction(action);
      setRaiseOpen(false);
      setAllInArmed(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAllInClick = () => {
    if (!allInArmed) {
      setAllInArmed(true);
      return;
    }
    void submit({ type: 'allin' });
  };

  const effectivePot = Math.max(bigBlind, potTotal + allowed.callAmount);
  const presets = [
    { label: '最小', value: allowed.minRaiseTo },
    { label: '1/2池', value: clampRaise(currentBet + effectivePot * 0.5) },
    { label: '2/3池', value: clampRaise(currentBet + (effectivePot * 2) / 3) },
    { label: '满池', value: clampRaise(currentBet + effectivePot) }
  ];

  const isRaiseAllIn = allowed.canRaise && raiseTo >= allowed.maxRaiseTo;
  const btnHeight = compact ? 'min-h-[44px] py-1.5 text-xs' : 'min-h-[50px] py-2 text-sm';

  return (
    <div className="relative flex flex-col gap-2">
      {/* Expandable raise slider + quick presets (floats cleanly above in compact landscape) */}
      {allowed.canRaise && raiseOpen && (
        <div
          className={`rounded-2xl border border-amber-400/35 bg-slate-950/95 p-2.5 shadow-2xl backdrop-blur-md ${
            compact ? 'absolute bottom-full right-0 mb-2 w-full min-w-[280px] z-30' : ''
          }`}
        >
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="text-slate-300">
              {currentBet === 0 ? '下注金额' : '加注至总额'}
            </span>
            <span className="font-mono text-base font-bold tabular-nums text-amber-300">
              {raiseTo.toLocaleString()}
              {isRaiseAllIn ? ' (ALL-IN)' : ''}
            </span>
          </div>

          <div className="mb-2 grid grid-cols-5 gap-1">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setRaiseTo(p.value)}
                className={`rounded-lg py-1 text-[11px] font-semibold transition ${
                  raiseTo === p.value
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-slate-200 active:bg-slate-700'
                }`}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setRaiseTo(allowed.maxRaiseTo)}
              className={`rounded-lg py-1 text-[11px] font-bold transition ${
                isRaiseAllIn
                  ? 'bg-rose-500 text-white'
                  : 'border border-rose-500/40 bg-rose-950/80 text-rose-300'
              }`}
            >
              All-in
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRaiseTo((v) => clampRaise(v - bigBlind))}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-slate-200 active:bg-slate-700"
              aria-label="减少加注"
            >
              <Minus className="h-4 w-4" />
            </button>
            <input
              type="range"
              min={allowed.minRaiseTo}
              max={allowed.maxRaiseTo}
              step={1}
              value={raiseTo}
              onChange={(e) => setRaiseTo(Number(e.target.value))}
              className="h-2 w-full accent-amber-400"
            />
            <button
              type="button"
              onClick={() => setRaiseTo((v) => clampRaise(v + bigBlind))}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-slate-200 active:bg-slate-700"
              aria-label="增加加注"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Primary action buttons */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={submitting}
          onClick={() => void submit({ type: 'fold' })}
          className={`flex flex-col items-center justify-center rounded-2xl border border-rose-500/40 bg-rose-950/80 px-2 font-bold text-rose-200 shadow active:scale-[0.98] disabled:opacity-50 ${btnHeight}`}
        >
          <span>弃牌</span>
        </button>

        {allowed.canCheck ? (
          <button
            type="button"
            disabled={submitting}
            onClick={() => void submit({ type: 'check' })}
            className={`flex flex-col items-center justify-center rounded-2xl border border-emerald-400/50 bg-emerald-600 px-2 font-bold text-white shadow-lg shadow-emerald-900/40 active:scale-[0.98] disabled:opacity-50 ${btnHeight}`}
          >
            <span>过牌</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting || !allowed.canCall}
            onClick={() => void submit({ type: 'call' })}
            className={`flex flex-col items-center justify-center rounded-2xl border border-sky-400/50 bg-sky-600 px-2 font-bold text-white shadow-lg shadow-sky-900/40 active:scale-[0.98] disabled:opacity-50 ${btnHeight}`}
          >
            <span>跟注</span>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-sky-100">
              {allowed.callAmount.toLocaleString()}
            </span>
          </button>
        )}

        {allowed.canRaise ? (
          raiseOpen ? (
            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                isRaiseAllIn
                  ? handleAllInClick()
                  : void submit({ type: 'raise', amount: raiseTo })
              }
              className={`flex flex-col items-center justify-center rounded-2xl border px-2 font-bold shadow-lg active:scale-[0.98] disabled:opacity-50 ${btnHeight} ${
                isRaiseAllIn
                  ? allInArmed
                    ? 'border-rose-300 bg-rose-600 text-white animate-pulse'
                    : 'border-rose-400/70 bg-rose-700 text-white'
                  : 'border-amber-300/70 bg-amber-400 text-slate-950'
              }`}
            >
              <span>
                {isRaiseAllIn
                  ? allInArmed
                    ? '再次点击全下'
                    : '确认 All-in'
                  : currentBet === 0
                    ? '确认下注'
                    : '确认加注'}
              </span>
              <span className="font-mono text-[11px] font-bold tabular-nums">
                {raiseTo.toLocaleString()}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => setRaiseOpen(true)}
              className={`flex flex-col items-center justify-center rounded-2xl border border-amber-300/60 bg-amber-500 px-2 font-bold text-slate-950 shadow-lg active:scale-[0.98] disabled:opacity-50 ${btnHeight}`}
            >
              <span>{currentBet === 0 ? '下注' : '加注'}</span>
              <span className="font-mono text-[10px] font-semibold tabular-nums opacity-85">
                ≥ {allowed.minRaiseTo.toLocaleString()}
              </span>
            </button>
          )
        ) : allowed.canAllIn ? (
          <button
            type="button"
            disabled={submitting}
            onClick={handleAllInClick}
            className={`flex flex-col items-center justify-center rounded-2xl border px-2 font-bold text-white shadow-lg active:scale-[0.98] disabled:opacity-50 ${btnHeight} ${
              allInArmed
                ? 'border-rose-200 bg-rose-600 animate-pulse'
                : 'border-rose-400/60 bg-rose-700/90'
            }`}
          >
            <span>{allInArmed ? '再次点击确认' : 'ALL-IN'}</span>
            <span className="font-mono text-[11px] tabular-nums">
              {allowed.allInTo.toLocaleString()}
            </span>
          </button>
        ) : (
          <div
            className={`flex items-center justify-center rounded-2xl border border-white/10 bg-slate-900/60 text-xs text-slate-500 ${btnHeight}`}
          >
            不可加注
          </div>
        )}
      </div>
    </div>
  );
}
