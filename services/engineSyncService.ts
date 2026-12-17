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
  defaultFolder?: string;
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
  defaultFolder: '',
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
  let base: EngineSyncStatusResponse = { server_running: false, port: 4320, connected_engines: [], latest_seq: 0 };
  const invoke = getInvoke();
  if (invoke) {
    try {
      base = await invoke('engine_sync_status');
    } catch {}
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 1200);
    const res = await fetch('http://127.0.0.1:4321/health', { signal: ctrl.signal });
    clearTimeout(t);
    if (res.ok) {
      const h = await res.json();
      if (h?.ok && h?.engine) {
        const already = (base.connected_engines || []).some((e) => e.engine === h.engine);
        return {
          ...base,
          server_running: true,
          connected_engines: already
            ? base.connected_engines
            : [
                ...(base.connected_engines || []),
                {
                  engine: String(h.engine),
                  project_name: String(h.project || h.engine),
                  project_path: '',
                  editor_version: String(h.editorVersion || ''),
                  last_seen_ms: Date.now(),
                },
              ],
        };
      }
    }
  } catch {}
  return base;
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
  folder?: string;
  dataUrlOrBase64?: string;
  textContent?: string;
  extension: string;
  style?: string;
  pixelArt?: boolean;
  force?: boolean;
  overrideEngine?: string;
  overrideProjectPath?: string;
}): Promise<{ ok: boolean; relativePath?: string; error?: string }> {
  const cfg = getEngineSyncConfig();
  if (!params.force && (!cfg.enabled || !cfg.autoSync)) {
    console.info('[EngineSync] Omitido: sincronización automática desactivada en configuración.', { enabled: cfg.enabled, autoSync: cfg.autoSync });
    return { ok: false };
  }

  const targetEngine = params.overrideEngine || cfg.engine;
  const targetPath = params.overrideProjectPath || cfg.projectPath;
  const resolvedFolder = (params.folder || cfg.defaultFolder || (params.kind === 'sprite' ? 'Sprites' : params.kind)).trim();
  const isPixelArt = params.pixelArt ?? /pixel/i.test(params.style || '');

  let dataBase64: string | undefined;
  if (params.dataUrlOrBase64) {
    dataBase64 = await urlToBase64(params.dataUrlOrBase64);
  }

  // 1. Conexión HTTP directa al plugin del motor (puerto 4321: Unity / Godot / Unreal)
  const payloadBase64 =
    dataBase64 ||
    (params.textContent ? btoa(unescape(encodeURIComponent(params.textContent))) : '');
  const isWebEnv = typeof window !== 'undefined' && Boolean((window as any).__OMNI_IS_WEB__);
  let directMismatchError: string | undefined;
  if (payloadBase64 && (params.kind === 'sprite' || params.folder || isWebEnv)) {
    try {
      let canPushDirect = true;
      if (params.kind === 'sprite') {
        const health = await fetch('http://127.0.0.1:4321/health', { signal: AbortSignal.timeout(2500) });
        const peer = await health.json();
        const expected = targetPath?.split(/[\\/]/).filter(Boolean).pop();
        if (!peer.ok || peer.engine !== targetEngine ||
            (expected && peer.project?.toLowerCase() !== expected.toLowerCase())) {
          canPushDirect = false;
          directMismatchError = 'El motor o proyecto abierto no coincide con el configurado en Omni-IA.';
        }
      }
      if (canPushDirect) {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 12000);
        const res = await fetch('http://127.0.0.1:4321/push-asset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            folder: resolvedFolder,
            name: params.name,
            extension: params.extension,
            kind: params.kind,
            base64: payloadBase64,
            pixel_art: isPixelArt,
          }),
        });
        clearTimeout(t);
        if (!res.ok && params.kind === 'sprite') {
          directMismatchError = 'El puente rechazó el sprite (HTTP ' + res.status + ').';
        } else if (res.ok) {
          const data = await res.json();
          if (data?.ok) {
            showToast(`Sincronizado directo con ${targetEngine.toUpperCase()}: ${data.relative_path}`, 'success');
            return { ok: true, relativePath: data.relative_path };
          }
        }
      }
    } catch {
      // Si :4321 no responde, intentar puente de escritorio (:4320)
    }
  }

  const invoke = getInvoke();
  if (!invoke || (isWebEnv && directMismatchError)) {
    return {
      ok: false,
      error: directMismatchError || 'No se detectó Unity/Godot/Unreal escuchando en 127.0.0.1:4321. Instala/actualiza el plugin OmniIASync en tu proyecto del motor.',
    };
  }

  try {
    const res: any = await invoke('engine_sync_push_asset', {
      engine: targetEngine,
      projectPath: targetPath,
      kind: params.kind,
      name: params.name,
      dataBase64: dataBase64 ?? null,
      textContent: params.textContent ?? null,
      extension: params.extension,
      style: params.style ?? null,
      pixelArt: isPixelArt,
      folder: resolvedFolder,
    });

    if (res?.ok) {
      showToast(`Sincronizado con ${targetEngine.toUpperCase()}: ${res.relative_path}`, 'success');
      return { ok: true, relativePath: res.relative_path };
    }
    return { ok: false, error: res?.message || 'No se pudo sincronizar con el motor.' };
  } catch (e: any) {
    const msg = e?.message || String(e);
    console.warn('[EngineSync] Error sincronizando asset:', msg);
    return { ok: false, error: msg };
  }
}
