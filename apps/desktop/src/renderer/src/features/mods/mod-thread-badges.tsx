import type {ModUiTone} from '@n8n-werk/protocol/host-api/mods';

import {cn} from '@/lib/utils';

import {ModBoundary} from './mod-boundary';
import {modIcon, useModUiContext} from './use-mod-ui';

const BADGE_TONE: Record<ModUiTone, string> = {
  neutral: 'bg-surface-soft text-muted-ink',
  good: 'bg-success-soft text-success-ink',
  warn: 'bg-warning-soft text-warning-ink',
  bad: 'bg-error-soft text-error-ink',
};

/** The badges mods put on a thread, wherever it's listed: its sidebar row and its board card. */
export function ModThreadBadges({
  threadId,
  className,
}: {
  threadId: string;
  className?: string;
}) {
  const {snapshot} = useModUiContext();
  const badges = snapshot.threadBadges.filter(b => b.threadId === threadId);
  if (badges.length === 0) return null;

  return (
    <span className={cn('flex min-w-0 items-center gap-1', className)}>
      {badges.map(badge => {
        const Icon = badge.icon ? modIcon(badge.icon) : null;

        return (
          <ModBoundary
            key={`${badge.modId}:${badge.id}`}
            name={badge.modId}
            resetKey={badge}
          >
            <span
              title={badge.tooltip ?? badge.label}
              data-mod-thread-badge={`${badge.modId}:${badge.id}`}
              className={cn(
                'inline-flex max-w-[84px] min-w-0 shrink items-center gap-1 rounded-(--radius-xs) px-1.5 py-0.5 type-badge',
                BADGE_TONE[badge.tone ?? 'neutral'],
              )}
            >
              {Icon && <Icon size={10} className="shrink-0" aria-hidden />}
              <span className="truncate">{badge.label}</span>
            </span>
          </ModBoundary>
        );
      })}
    </span>
  );
}
