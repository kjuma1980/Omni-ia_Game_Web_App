/**
 * ---------------------------------------------------------------------------
 *  Servicio de Sincronización en Tiempo Real con Motores (engineSyncService.ts)
 * ---------------------------------------------------------------------------
 *  Conecta Omni-IA Game con Unity, Godot y Unreal Engine mediante el puente
 *  local en http://127.0.0.1:4320 (src-tauri/src/engine_sync.rs).
 * ---------------------------------------------------------------------------
 */

import { showToast } from '../utils/toast';

export type EngineTarget = 'unity' | 'godot' | 'unreal';

export interface EngineSyncConfig {
  enabled: boolean;
  engine: EngineTarget;
  projectPath: string;
  autoSync: boolean;
}

export interface ConnectedEngineInfo {
  id: string;
  engine: string;
  project_name: string;
  project_path: string;
  editor_version: string;
  last_seen_ms: number;
}

export interface EngineSyncStatusResponse {
  server_running: boolean;
  port: number;
  connected_engines: ConnectedEngineInfo[];
  latest_seq: number;
}

export interface SyncJobInfo {
  id: string;
  engine: string;
  project_name: string;
  project_path: string;
  kind: 'model3d' | 'sprite' | 'world' | 'animation' | 'audio' | 'script' | string;
  name: string;
  prompt: string;
  style: string;
  status: string;
  relative_path: string;
  error: string;
  created_at_ms: number;
}

const STORAGE_KEY = 'omni_engine_sync_config_v1';

const DEFAULT_CONFIG: EngineSyncConfig = {
  enabled: false,
  engine: 'unity',
  projectPath: '',
  autoSync: true,
};

const getInvoke = () =>
  (window as any).__TAURI__?.invoke || (window as any).__TAURI_INTERNALS__?.invoke;

export function getEngineSyncConfig(): EngineSyncConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function saveEngineSyncConfig(updates: Partial<EngineSyncConfig>): EngineSyncConfig {
  const next = { ...getEngineSyncConfig(), ...updates };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}

export async function getEngineSyncStatus(): Promise<EngineSyncStatusResponse> {
  const invoke = getInvoke();
  if (!invoke) {
    return { server_running: false, port: 4320, connected_engines: [], latest_seq: 0 };
  }
  try {
    return await invoke('engine_sync_status');
  } catch {
    return { server_running: false, port: 4320, connected_engines: [], latest_seq: 0 };
  }
}

async function urlToBase64(url: string): Promise<string> {
  if (!url) return '';
  if (url.startsWith('data:')) {
    return url.split(',')[1] || '';
  }
  if (url.startsWith('blob:') || url.startsWith('http://') || url.startsWith('https://')) {
    const resp = await fetch(url);
    const blob = await resp.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
      reader.onerror = () => reject(new Error('No se pudo leer el recurso para sincronizar.'));
      reader.readAsDataURL(blob);
    });
  }
  return url;
}

export async function pollEngineSyncJobs(): Promise<SyncJobInfo[]> {
  const invoke = getInvoke();
  if (!invoke) return [];
  try {
    const res = await invoke('engine_sync_poll_jobs');
    return Array.isArray(res) ? res : [];
  } catch {
    return [];
  }
}

export async function updateEngineSyncJob(
  jobId: string,
  status: 'done' | 'error' | 'running',
  relativePath?: string,
  error?: string
): Promise<void> {
  const invoke = getInvoke();
  if (!invoke) return;
  try {
    await invoke('engine_sync_update_job', {
      jobId,
      status,
      relativePath: relativePath ?? null,
      error: error ?? null,
    });
  } catch {
    // ignore
  }
}

export async function syncAssetToEngine(params: {
  kind: 'sprite' | 'world' | 'animation' | 'audio' | 'model3d' | 'script';
  name: string;
  dataUrlOrBase64?: string;
  textContent?: string;
  extension: string;
  style?: string;
  force?: boolean;
  overrideEngine?: string;
  overrideProjectPath?: string;
}): Promise<{ ok: boolean; relativePath?: string; error?: string }> {
  const cfg = getEngineSyncConfig();
  if (!params.force && (!cfg.enabled || !cfg.autoSync)) {
    return { ok: false };
  }

  const invoke = getInvoke();
  if (!invoke) {
    return { ok: false, error: 'La sincronización en disco requiere la app de escritorio.' };
  }

  const targetEngine = params.overrideEngine || cfg.engine;
  const targetPath = params.overrideProjectPath || cfg.projectPath;

  try {
    let dataBase64: string | undefined;
    if (params.dataUrlOrBase64) {
      dataBase64 = await urlToBase64(params.dataUrlOrBase64);
    }

    const res: any = await invoke('engine_sync_push_asset', {
      engine: targetEngine,
      projectPath: targetPath,
      kind: params.kind,
      name: params.name,
      dataBase64: dataBase64 ?? null,
      textContent: params.textContent ?? null,
      extension: params.extension,
      style: params.style ?? null,
      pixelArt: /pixel/i.test(params.style || ''),
    });

    if (res?.ok) {
      showToast(`Sincronizado con ${targetEngine.toUpperCase()}: ${res.relative_path}`, 'success');
      return { ok: true, relativePath: res.relative_path };
    }
    return { ok: false };
  } catch (e: any) {
    const msg = e?.message || String(e);
    console.warn('[EngineSync] Error sincronizando asset:', msg);
    return { ok: false, error: msg };
  }
}
