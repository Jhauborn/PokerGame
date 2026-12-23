import { RANK_LABELS, SUIT_SYMBOLS, type Card } from '@pokergame/shared';

interface PokerCardProps {
  card?: Card;
  faceDown?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  highlighted?: boolean;
  dimmed?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PokerCardProps['size']>, string> = {
  xs: 'w-7 h-10 rounded text-[10px]',
  sm: 'w-9 h-[52px] rounded-md text-xs',
  md: 'w-12 h-[68px] rounded-lg text-sm',
  lg: 'w-[58px] h-[82px] rounded-xl text-base'
};

export function PokerCard({
  card,
  faceDown = false,
  size = 'md',
  highlighted = false,
  dimmed = false,
  className = ''
}: PokerCardProps) {
  const sizeClass = SIZE_CLASSES[size];

  if (faceDown || !card) {
    return (
      <div
        className={`relative select-none overflow-hidden border border-emerald-300/40 bg-gradient-to-br from-emerald-700 via-emerald-800 to-teal-950 shadow-md ${sizeClass} ${
          dimmed ? 'opacity-50' : ''
        } ${className}`}
      >
        <div
          className="absolute inset-1 rounded-sm border border-amber-300/35"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, rgba(251,191,36,0.12) 0px, rgba(251,191,36,0.12) 3px, transparent 3px, transparent 7px)'
          }}
        />
        <div className="flex h-full w-full items-center justify-center text-amber-200/60 font-serif">
          ♠
        </div>
      </div>
    );
  }

  const isRed = card.suit === 'h' || card.suit === 'd';
  const colorClass = isRed ? 'text-rose-600' : 'text-slate-900';
  const rankLabel = RANK_LABELS[card.rank];
  const suitSymbol = SUIT_SYMBOLS[card.suit];

  return (
    <div
      className={`relative flex select-none flex-col justify-between border bg-gradient-to-b from-white to-slate-100 p-1 shadow-md transition-transform ${sizeClass} ${
        highlighted
          ? 'border-amber-400 ring-2 ring-amber-400/90 -translate-y-1 shadow-amber-400/30'
          : 'border-slate-300/90'
      } ${dimmed ? 'opacity-45 grayscale-[30%]' : ''} ${className}`}
    >
      <div className={`flex flex-col items-start leading-none font-bold ${colorClass}`}>
        <span className="tracking-tighter">{rankLabel}</span>
        <span className="text-[0.85em] -mt-0.5">{suitSymbol}</span>
      </div>
      <div
        className={`self-center leading-none ${colorClass} ${
          size === 'lg'
            ? 'text-2xl -mt-2'
            : size === 'md'
              ? 'text-xl -mt-1.5'
              : size === 'sm'
                ? 'text-base -mt-1'
                : 'text-xs -mt-1'
        }`}
      >
        {suitSymbol}
      </div>
    </div>
  );
}
