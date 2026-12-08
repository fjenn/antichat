/**
 * Switching connectors on: one store for the app, its tools in the tool
 * catalogue. Nothing here makes a request; the first one happens when the
 * user opens the Connectors screen or the model calls a connector tool
 * (or, for someone with connected apps, once per launch).
 */
import {createPlatformDeps} from './platform';
import {ConnectorsStore} from './store';
import {registerRequestProvider} from '../prompt/registry';
import {createConnectorHintProvider, registerConnectorTools} from './tools';

let store: ConnectorsStore | null = null;
let uninstall: (() => void) | null = null;

export interface ConnectorsOptions {
  /** The app's connectivity flag (observable, so screens follow it). */
  isOnline?: () => boolean;
}

/** Idempotent. Returns the app's connectors store. */
export function installConnectors(
  options: ConnectorsOptions = {},
): ConnectorsStore {
  if (!store) {
    const created = new ConnectorsStore(
      createPlatformDeps(options.isOnline ?? (() => true)),
    );
    store = created;
    created
      .load()
      .catch(() => {})
      .finally(() => {
        if (store === created) {
          const removeTools = registerConnectorTools(created);
          const removeHint = registerRequestProvider(
            createConnectorHintProvider(created),
          );
          uninstall = () => {
            removeTools();
            removeHint();
          };
          // Someone who has connected apps gets their state checked once
          // per launch (an app connected, expired or removed elsewhere);
          // nobody else makes a request until they open Connectors.
          if (created.connections.length > 0 && created.online) {
            created.refreshConnections().catch(() => {});
          }
        }
      });
  }
  return store;
}

export function getConnectors(): ConnectorsStore | null {
  return store;
}

/** Test helper. */
export function resetConnectors(): void {
  uninstall?.();
  uninstall = null;
  store = null;
}
