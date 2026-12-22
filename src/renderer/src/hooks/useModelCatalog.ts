import { useCallback, useSyncExternalStore } from 'react';
import type { ModelCatalogSnapshot, ModelInfo } from '../../../shared/ipcContract';
import {
  getModelCatalog,
  onModelCatalogUpdated,
  refreshModelCatalog,
} from '../services/piAgentClient';

let catalogModels: ModelInfo[] = [];
let catalogVersion = 0;
let started = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

function applySnapshot(snapshot: ModelCatalogSnapshot): void {
  if (typeof snapshot.version === 'number') {
    if (snapshot.version <= catalogVersion) return;
    catalogVersion = snapshot.version;
  }
  catalogModels = snapshot.models;
  notify();
}

function ensureStarted(): void {
  if (started) return;
  started = true;
  void getModelCatalog()
    .then(applySnapshot)
    .catch((error) => console.error('Failed to load model catalog:', error));
  onModelCatalogUpdated(applySnapshot);
}

function subscribe(listener: () => void): () => void {
  ensureStarted();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ModelInfo[] {
  return catalogModels;
}

/** One catalog subscription shared by every chat's model picker. */
export function useModelCatalog(): {
  models: ModelInfo[];
  refresh: () => void;
} {
  const models = useSyncExternalStore(subscribe, getSnapshot);
  const refresh = useCallback(() => {
    void refreshModelCatalog()
      .then(applySnapshot)
      .catch((error) => console.error('Failed to refresh model catalog:', error));
  }, []);
  return { models, refresh };
}
