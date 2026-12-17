import React, { useEffect, useState } from 'react';
import { CheckCircle2, FolderOpen, Gamepad2, Link2, RefreshCw, X } from 'lucide-react';
import {
  EngineSyncConfig,
  EngineSyncStatusResponse,
  EngineTarget,
  getEngineSyncConfig,
  getEngineSyncStatus,
  saveEngineSyncConfig,
} from '../services/engineSyncService';

interface EngineSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigChanged?: (cfg: EngineSyncConfig) => void;
}

const PLUGIN_HINTS: Record<EngineTarget, { title: string; path: string; steps: string }> = {
  unity: {
    title: 'Paquete Unity (.unitypackage)',
    path: 'addons/unity/OmniIA_Suite_Unity.unitypackage',
    steps: 'Haz doble clic en OmniIA_Suite_Unity.unitypackage con Unity abierto (o usa "Instalar en Proyecto" aquí abajo) y abre Window -> Omni-IA -> Live Sync.',
  },
  godot: {
    title: 'Addon Godot 4',
    path: 'addons/godot/omni_ia_sync/ (y OmniIA_Suite_Godot4.zip)',
    steps: 'Usa "Instalar en Proyecto" o copia la carpeta en addons/ de tu proyecto Godot y actívala en Proyecto -> Ajustes -> Plugins.',
  },
  unreal: {
    title: 'Plugin Unreal Engine 5',
    path: 'addons/unreal/OmniIASync/ (y OmniIA_Suite_Unreal5.zip)',
    steps: 'Usa "Instalar en Proyecto" o copia OmniIASync en Plugins/ de tu proyecto Unreal (con Python Editor Script Plugin activo) y reinicia el editor.',
  },
};

export const EngineSyncModal: React.FC<EngineSyncModalProps> = ({ isOpen, onClose, onConfigChanged }) => {
  const [cfg, setCfg] = useState<EngineSyncConfig>(() => getEngineSyncConfig());
  const [status, setStatus] = useState<EngineSyncStatusResponse | null>(null);
  const [checking, setChecking] = useState(false);
  const [pluginMsg, setPluginMsg] = useState<string>('');

  const refreshStatus = async () => {
    setChecking(true);
    try {
      const s = await getEngineSyncStatus();
      setStatus(s);
      // Si un editor conectado reporta ruta y aún no tenemos una guardada, autocompletarla
      const match = s.connected_engines.find((e) => e.engine === cfg.engine && e.project_path);
      if (match && !cfg.projectPath) {
        const next = saveEngineSyncConfig({ projectPath: match.project_path });
        setCfg(next);
        onConfigChanged?.(next);
      }
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setCfg(getEngineSyncConfig());
      refreshStatus();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const updateCfg = (updates: Partial<EngineSyncConfig>) => {
    const next = saveEngineSyncConfig(updates);
    setCfg(next);
    onConfigChanged?.(next);
  };

  const handleBrowseFolder = async () => {
    const isWeb = (window as any).__OMNI_IS_WEB__ || !(window as any).__TAURI_INTERNALS__;
    const invoke = (window as any).__TAURI__?.invoke || (window as any).__TAURI_INTERNALS__?.invoke;
    if (isWeb || !invoke) {
      const input = prompt(
        `📁 Pega la ruta raíz del proyecto en ${cfg.engine.toUpperCase()}:\n\nEjemplo: G:\\apps\\StreetSkateUnity`,
        cfg.projectPath || ''
      );
      if (input !== null && input.trim()) {
        updateCfg({ projectPath: input.trim(), enabled: true });
      }
      return;
    }
    try {
      const dir = await invoke('select_directory');
      if (dir && typeof dir === 'string') {
        updateCfg({ projectPath: dir, enabled: true });
      }
    } catch {
      // Cancelled
    }
  };

  const handleInstallPlugin = async () => {
    const invoke = (window as any).__TAURI__?.invoke || (window as any).__TAURI_INTERNALS__?.invoke;
    if (!invoke) return;
    setPluginMsg('');
    try {
      const msg = await invoke('install_engine_plugin', {
        engine: cfg.engine,
        projectPath: cfg.projectPath,
      });
      setPluginMsg(String(msg));
    } catch (e: any) {
      setPluginMsg(`Error: ${e?.message || String(e)}`);
    }
  };

  const handleOpenAddons = async () => {
    const invoke = (window as any).__TAURI__?.invoke || (window as any).__TAURI_INTERNALS__?.invoke;
    if (!invoke) return;
    try {
      await invoke('open_addons_folder', { engine: cfg.engine });
    } catch (e: any) {
      setPluginMsg(`Error: ${e?.message || String(e)}`);
    }
  };

  const hint = PLUGIN_HINTS[cfg.engine];
  const onlineEngines = status?.connected_engines || [];

  return (
    <div className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-slate-950 border border-emerald-500/40 rounded-2xl shadow-2xl overflow-hidden text-slate-200">
        <div className="px-5 py-3.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Gamepad2 className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold text-white">Engine Live Sync (Unity / Godot / Unreal)</h3>
              <p className="text-[11px] text-slate-400">
                Bridge local en <span className="font-mono text-emerald-300">http://127.0.0.1:4320</span>
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Estado en vivo */}
          <div className="p-3 bg-slate-900/70 border border-slate-800 rounded-xl flex items-center justify-between gap-2">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-bold">
                <span className={`w-2 h-2 rounded-full ${status?.server_running ? 'bg-emerald-400 animate-pulse' : 'bg-red-500'}`} />
                <span>{status?.server_running ? 'Bridge Activo (Puerto 4320)' : 'Bridge Inactivo'}</span>
              </div>
              {onlineEngines.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {onlineEngines.map((eng) => {
                    const isSelected =
                      cfg.engine === eng.engine &&
                      (!eng.project_path || cfg.projectPath.toLowerCase() === eng.project_path.toLowerCase());
                    return (
                      <button
                        key={eng.id}
                        type="button"
                        title={eng.project_path ? `Seleccionar proyecto: ${eng.project_path}` : 'Seleccionar este editor'}
                        onClick={() =>
                          updateCfg({
                            engine: (eng.engine as EngineTarget) || cfg.engine,
                            projectPath: eng.project_path || cfg.projectPath,
                            enabled: true,
                            autoSync: true,
                          })
                        }
                        className={`px-2 py-1 rounded text-[10px] font-mono flex items-center gap-1 transition-all border ${
                          isSelected
                            ? 'bg-emerald-900/70 border-emerald-400 text-emerald-200 shadow-sm'
                            : 'bg-emerald-950/60 border-emerald-600/40 text-emerald-300 hover:bg-emerald-900/60'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {eng.engine.toUpperCase()}: {eng.project_name}
                        {!isSelected && <span className="ml-1 text-[9px] underline">Usar</span>}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[10px] text-slate-500">
                  Ningún editor conectado en vivo todavía. (La sincronización en carpeta sigue funcionando si eliges ruta).
                </p>
              )}
            </div>
            <button
              onClick={refreshStatus}
              disabled={checking}
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg border border-slate-700 flex items-center gap-1.5 font-semibold"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              Comprobar
            </button>
          </div>

          {/* Toggle principal */}
          <div className="flex items-center justify-between p-3 bg-slate-900/50 border border-slate-800 rounded-xl">
            <div>
              <p className="font-bold text-slate-100">Sincronización Automática al Generar</p>
              <p className="text-[10px] text-slate-400">
                Cada sprite, mundo, audio, modelo 3D o script generado se enviará al proyecto del motor.
              </p>
            </div>
            <button
              onClick={() => updateCfg({ enabled: !cfg.enabled, autoSync: true })}
              className={`px-3 py-1.5 rounded-full font-bold transition-all ${
                cfg.enabled
                  ? 'bg-emerald-600 text-white shadow'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              {cfg.enabled ? 'ACTIVO' : 'INACTIVO'}
            </button>
          </div>

          {/* Motor destino */}
          <div>
            <label className="block text-[10px] text-slate-400 uppercase font-bold mb-1.5">Motor Destino</label>
            <div className="grid grid-cols-3 gap-2">
              {(['unity', 'godot', 'unreal'] as EngineTarget[]).map((eng) => (
                <button
                  key={eng}
                  onClick={() => updateCfg({ engine: eng })}
                  className={`py-2 px-3 rounded-xl border font-bold uppercase transition-all ${
                    cfg.engine === eng
                      ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {eng}
                </button>
              ))}
            </div>
          </div>

          {/* Ruta del proyecto */}
          <div>
            <label className="block text-[10px] text-slate-400 uppercase font-bold mb-1.5">
              Carpeta Raíz del Proyecto en {cfg.engine.toUpperCase()}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={cfg.projectPath}
                onChange={(e) => updateCfg({ projectPath: e.target.value })}
                placeholder={`Ej. C:\\Proyectos\\MiJuego_${cfg.engine}`}
                className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 font-mono text-xs text-slate-200 focus:border-emerald-500 outline-none"
              />
              <button
                onClick={handleBrowseFolder}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl text-slate-200 font-semibold flex items-center gap-1.5"
              >
                <FolderOpen className="w-4 h-4 text-amber-400" />
                Elegir
              </button>
            </div>
          </div>

          {/* Carpeta destino explícita (opcional) */}
          <div>
            <label className="block text-[10px] text-slate-400 uppercase font-bold mb-1.5">
              Carpeta Destino en {cfg.engine.toUpperCase()} (opcional)
            </label>
            <input
              type="text"
              value={cfg.defaultFolder || ''}
              onChange={(e) => updateCfg({ defaultFolder: e.target.value })}
              placeholder={cfg.engine === 'unity' ? 'Ej. Assets/Sprites (vacío = Assets/OmniIA/Sprites)' : 'Ej. Sprites'}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 font-mono text-xs text-slate-200 focus:border-emerald-500 outline-none"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              En Unity, si empieza por <code className="text-emerald-400">Assets/</code> guarda directo ahí sin crear carpeta <code className="text-slate-400">OmniIA</code>.
            </p>
          </div>

          {/* Instrucciones y acceso a addons/ */}
          <div className="p-3 bg-blue-950/30 border border-blue-800/40 rounded-xl space-y-2">
            <p className="font-bold text-blue-300 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5" /> {hint.title}
            </p>
            <p className="font-mono text-[10px] text-cyan-300">{hint.path}</p>
            <p className="text-[11px] text-slate-400 leading-relaxed">{hint.steps}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleInstallPlugin}
                disabled={!cfg.projectPath.trim()}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-lg font-bold transition-colors"
              >
                📦 Instalar Plugin en Proyecto (1-Clic)
              </button>
              <button
                type="button"
                onClick={handleOpenAddons}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-lg font-semibold transition-colors"
              >
                📂 Abrir carpeta addons/
              </button>
            </div>
            {pluginMsg && (
              <p className="text-[10px] text-emerald-300 font-mono pt-1">{pluginMsg}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
