import type {
  ModMenuContribution,
  ModRenderContext,
  ModUiActionInput,
} from '@n8n-werk/protocol/host-api/mods';
import type {ComponentType, ReactNode} from 'react';

import {host} from '@/lib/host';
import {ipcErrorMessage} from '@/lib/ipc-error';
import {notify} from '@/lib/notify';

import {ModBoundary} from './mod-boundary';
import {modIcon} from './use-mod-ui';

/** The items mods add to one of the app's menus. `Item` is that menu's own item, so they look like the rest. */
export function ModMenuItems({
  items,
  kind,
  context,
  icons = true,
  Item,
}: {
  items: readonly ModMenuContribution[];
  kind: Exclude<ModUiActionInput['kind'], 'command'>;
  context: ModRenderContext;
  /** Off in menus whose own items have none. */
  icons?: boolean;
  Item: ComponentType<{onClick?: () => void; children?: ReactNode}>;
}) {
  return items.map(item => {
    const Icon = modIcon(item.icon);

    return (
      <ModBoundary
        key={`${item.modId}:${item.id}`}
        name={item.modId}
        resetKey={item}
      >
        <Item
          onClick={() => {
            void host
              .modsUiAction({
                modId: item.modId,
                kind,
                itemId: item.id,
                context,
              })
              .catch((err: unknown) =>
                notify(
                  ipcErrorMessage(err) || `Failed to run ${item.label}`,
                  'error',
                ),
              );
          }}
        >
          {icons && <Icon size={13} />}
          {item.label}
        </Item>
      </ModBoundary>
    );
  });
}
