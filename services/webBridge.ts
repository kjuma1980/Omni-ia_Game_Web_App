/**
 * Omni Web Bridge — Capa Adaptadora Universal para Navegador Web
 * Abstrae y emula comandos IPC de Tauri cuando la aplicación se ejecuta
 * directamente en un navegador web (Chrome, Edge, Firefox, Safari, etc.).
 */

export const isTauriEnv = (): boolean => {
  return typeof window !== 'undefined' && !!((window as any).__TAURI__?.invoke || (window as any).__TAURI_INTERNALS__?.invoke);
};

// Identificador universal para navegadores web y clientes macOS/Linux Web
const getWebHardwareId = (): string => {
  return 'OMNI-HW-WEB-CLIENT';
};

const serviceStatusCache = new Map<string, { result: boolean, time: number }>();

let webComfyLogsBuffer: string[] = [
  '[Omni Web Bridge] 🌐 Entorno Web Universal iniciado.',
  '[Omni Web Bridge] ℹ️ En la App Web, ComfyUI se conecta a través del puerto http://127.0.0.1:8188 de tu PC.'
];

/**
 * Adaptador principal que intercepta invocaciones IPC de Tauri en el Navegador Web
 */
export const webBridgeInvoke = async (cmd: string, args: any = {}): Promise<any> => {
  // Evitar spammear la consola con comandos de sondeo constante (polling)
  const isSilentPoll =
    cmd === 'get_comfyui_logs' ||
    cmd === 'check_service_status' ||
    cmd === 'engine_sync_status' ||
    cmd === 'engine_sync_poll_jobs' ||
    cmd === 'get_license_info' ||
    (cmd === 'proxy_request' && typeof args?.url === 'string' && args.url.includes('127.0.0.1:4315/app/poll'));
  if (!isSilentPoll) {
    // Log de consola sanitizado para visibilidad del usuario sin exponer tokens de licencias
    const sanitized = { ...args };
    if (sanitized.licenseKey) sanitized.licenseKey = '***LICENCIA_PROTEGIDA***';
    if (sanitized.license_key) sanitized.license_key = '***LICENCIA_PROTEGIDA***';
    if (typeof sanitized.body === 'string' && sanitized.body.includes('license_key')) {
      sanitized.body = '{"license_key":"***LICENCIA_PROTEGIDA***"}';
    }
    console.log(`[Omni Web Bridge] 🌐 Invocando comando web: "${cmd}"`, sanitized);
  }

  switch (cmd) {
    case 'get_hardware_id':
      return getWebHardwareId();

    case 'launch_creador2d':
      return 'El Creador 2D está activo en modo cliente web';

    case 'creador2d_link_secret':
      return 'WEB_CREADOR2D_SECRET';

    case 'check_license_status': {
      const savedKey = localStorage.getItem('omni_license_key');
      return !!savedKey;
    }

    case 'get_license_info': {
      const savedKey = localStorage.getItem('omni_license_key') || '';
      const hwId = getWebHardwareId();
      const isLicensed = !!savedKey;
      return {
        is_licensed: isLicensed,
        license_key: savedKey,
        expiration: 'UNLIMITED',
        uptime_limit: 0,
        uptime_used: 0,
        hardware_id: hwId,
        cap: 'full',
        email: localStorage.getItem('omni_user_email') || null,
        mods: ['creador2d', 'audio', '3d', 'npc']
      };
    }

    case 'verify_license':
    case 'save_license_key': {
      const key = args.license_key || args.licenseKey || '';
      if (key) {
        localStorage.setItem('omni_license_key', key);
        return 'Licencia guardada activada con éxito en la versión web';
      }
      localStorage.removeItem('omni_license_key');
      return 'Licencia eliminada';
    }

    case 'delete_license': {
      localStorage.removeItem('omni_license_key');
      return 'Licencia eliminada';
    }

    case 'check_service_status': {
      const targetUrl = typeof args === 'string' ? args : (args?.url || '');
      if (!targetUrl) return false;

      const isComfyUrl = targetUrl.includes('8188');
      const isOllamaUrl = targetUrl.includes('11434');

      const cached = serviceStatusCache.get(targetUrl);
      const cacheTTL = cached?.result ? 10000 : 30000;
      if (cached && Date.now() - cached.time < cacheTTL) {
        return cached.result;
      }

      let statusResult = false;

      if (isComfyUrl) {
        const testComfy = async (base: string): Promise<boolean> => {
          try {
            const clean = base.replace(/\/$/, '');
            const controller = new AbortController();
            const t = setTimeout(() => controller.abort(), 1500);
            await fetch(`${clean}/system_stats`, { method: 'GET', mode: 'no-cors', signal: controller.signal });
            clearTimeout(t);
            return true;
          } catch {
            try {
              const clean = base.replace(/\/$/, '');
              const controller = new AbortController();
              const t = setTimeout(() => controller.abort(), 1500);
              await fetch(clean, { method: 'GET', mode: 'no-cors', signal: controller.signal });
              clearTimeout(t);
              return true;
            } catch {
              return false;
            }
          }
        };

        statusResult = await testComfy(targetUrl);
        if (!statusResult) {
          const alt = targetUrl.includes('localhost')
            ? targetUrl.replace('localhost', '127.0.0.1')
            : targetUrl.replace('127.0.0.1', 'localhost');
          statusResult = await testComfy(alt);
        }
      } else if (isOllamaUrl) {
        const testOllama = async (base: string): Promise<boolean> => {
          try {
            const clean = base.replace(/\/$/, '');
            const controller = new AbortController();
            const t = setTimeout(() => controller.abort(), 8000);
            await fetch(`${clean}/api/tags`, { method: 'GET', mode: 'no-cors', signal: controller.signal });
            clearTimeout(t);
            return true;
          } catch {
            return false;
          }
        };

        statusResult = await testOllama(targetUrl);
        if (!statusResult) {
          const alt = targetUrl.includes('localhost')
            ? targetUrl.replace('localhost', '127.0.0.1')
            : targetUrl.replace('127.0.0.1', 'localhost');
          statusResult = await testOllama(alt);
        }
      } else {
        try {
          const controller = new AbortController();
          const t = setTimeout(() => controller.abort(), 1500);
          await fetch(targetUrl, { method: 'GET', mode: 'no-cors', signal: controller.signal });
          clearTimeout(t);
          statusResult = true;
        } catch {
          statusResult = false;
        }
      }

      serviceStatusCache.set(targetUrl, { result: statusResult, time: Date.now() });
      return statusResult;
    }

    case 'proxy_request': {
      const { url, method = 'GET', headers = {} } = args;
      const payload = args.payload !== undefined ? args.payload : args.body;
      if (!url) throw new Error('URL requerida para proxy_request');

      const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
      const isImageResponse = url.includes('/view') || /\.(png|jpg|jpeg|webp)($|\?)/i.test(url);
      if (isLocal) {
        try {
          const fetchHeaders: Record<string, string> = { ...headers };
          let body: any = undefined;
          if (payload) {
            body = typeof payload === 'string' ? payload : JSON.stringify(payload);
            if (!fetchHeaders['Content-Type']) {
              fetchHeaders['Content-Type'] = 'application/json';
            }
          }
          const res = await fetch(url, {
            method,
            headers: fetchHeaders,
            body
          });
          if (res.status === 403) {
            return JSON.stringify({ status: 'running', active: true, message: 'Servidor local respondiendo en puerto' });
          }
          if (isImageResponse) {
            const arrayBuffer = await res.arrayBuffer();
            const bytes = new Uint8Array(arrayBuffer);
            let binary = '';
            for (let i = 0; i < bytes.byteLength; i++) {
              binary += String.fromCharCode(bytes[i]);
            }
            const b64 = btoa(binary);
            const mime = url.includes('.jpg') || url.includes('.jpeg') ? 'image/jpeg' : 'image/png';
            return `data:${mime};base64,${b64}`;
          }
          return await res.text();
        } catch {
          const altUrl = url.includes('localhost')
            ? url.replace('localhost', '127.0.0.1')
            : url.replace('127.0.0.1', 'localhost');
          try {
            const fetchHeaders: Record<string, string> = { ...headers };
            let body: any = undefined;
            if (payload) {
              body = typeof payload === 'string' ? payload : JSON.stringify(payload);
              if (!fetchHeaders['Content-Type']) {
                fetchHeaders['Content-Type'] = 'application/json';
              }
            }
            const res = await fetch(altUrl, { method, headers: fetchHeaders, body });
            if (res.status === 403) {
              return JSON.stringify({ status: 'running', active: true, message: 'Servidor local respondiendo en puerto' });
            }
            if (isImageResponse) {
              const arrayBuffer = await res.arrayBuffer();
              const bytes = new Uint8Array(arrayBuffer);
              let binary = '';
              for (let i = 0; i < bytes.byteLength; i++) {
                binary += String.fromCharCode(bytes[i]);
              }
              const b64 = btoa(binary);
              const mime = url.includes('.jpg') || url.includes('.jpeg') ? 'image/jpeg' : 'image/png';
              return `data:${mime};base64,${b64}`;
            }
            return await res.text();
          } catch (e: any) {
            const isLocalHost = typeof window !== 'undefined' && ['127.0.0.1', 'localhost'].includes(window.location.hostname);
            if (isLocalHost) {
              try {
                const fetchHeaders: Record<string, string> = { ...headers };
                let body: any = undefined;
                if (payload) {
                  body = typeof payload === 'string' ? payload : JSON.stringify(payload);
                }
                const lpRes = await fetch('/__agent-auth/local-proxy', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ url, method, headers: fetchHeaders, body, isBinary: isImageResponse }),
                });
                if (lpRes.ok) {
                  const lpData = await lpRes.json();
                  if (isImageResponse && lpData?.base64) {
                    const mime = url.includes('.jpg') || url.includes('.jpeg') ? 'image/jpeg' : 'image/png';
                    return `data:${mime};base64,${lpData.base64}`;
                  }
                  if (typeof lpData?.text === 'string') {
                    return lpData.text;
                  }
                }
              } catch { /* cae al mensaje CORS */ }
            }
            if (url.includes('11434')) {
              throw new Error("CORS bloqueado por Ollama (11434): Configura OLLAMA_ORIGINS=* y reinicia Ollama.");
            }
            throw new Error("CORS bloqueado por ComfyUI: Reinicia ComfyUI usando OMNI-IA_START.bat (que incluye --enable-cors-header *), o en local recarga tras actualizar.");
          }
        }
      }

      // Para URLs Cloud, hacer fetch directo o a través del proxy si el proveedor restringe CORS (ej: NVIDIA)
      let requestUrl = url;
      const isLocalDev = typeof window !== 'undefined' && (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost');
      if (isLocalDev && /^https?:\/\/(www\.)?fenixdev\.cloud\/api\//i.test(url)) {
        try {
          const parsed = new URL(url);
          requestUrl = `${parsed.pathname}${parsed.search}`;
        } catch { /* mantener url original */ }
      }
      if (url.includes('integrate.api.nvidia.com')) {
        if (!isLocalDev) {
          // En producción (fenixdev.cloud), enviar siempre al proxy del servidor Express
          return await (async () => {
            const fetchHeaders: Record<string, string> = { ...headers };
            if (payload && !fetchHeaders['Content-Type']) fetchHeaders['Content-Type'] = 'application/json';
            const proxyRes = await fetch('/api/proxy', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                targetUrl: url,
                method,
                headers: fetchHeaders,
                payload
              })
            });
            const textResult = await proxyRes.text();
            if (!proxyRes.ok) {
              let errObj: any;
              try { errObj = JSON.parse(textResult); } catch {
                errObj = { error: { message: textResult.substring(0, 250) || `Error HTTP ${proxyRes.status}` } };
              }
              return JSON.stringify(errObj);
            }
            return textResult;
          })();
        }
      }

      const fetchHeaders: Record<string, string> = { ...headers };
      let body: any = undefined;
      if (payload) {
        body = typeof payload === 'string' ? payload : JSON.stringify(payload);
        if (!fetchHeaders['Content-Type']) fetchHeaders['Content-Type'] = 'application/json';
      }
      try {
        const directRes = await fetch(requestUrl, { method, headers: fetchHeaders, body });
        if (isImageResponse) {
          const arrayBuffer = await directRes.arrayBuffer();
          const bytes = new Uint8Array(arrayBuffer);
          let binary = '';
          for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          const b64 = btoa(binary);
          const mime = url.includes('.jpg') || url.includes('.jpeg') ? 'image/jpeg' : 'image/png';
          return `data:${mime};base64,${b64}`;
        }
        const textResult = await directRes.text();
        if (!directRes.ok) {
          let errObj: any;
          try {
            errObj = JSON.parse(textResult);
          } catch {
            errObj = { error: { message: `HTTP ${directRes.status} (${directRes.statusText || 'Error'}): ${textResult.substring(0, 250) || 'El proveedor no respondió'}` } };
          }
          return JSON.stringify(errObj);
        }
        return textResult;
      } catch (e: any) {
        return JSON.stringify({ error: { message: `Error de conexión proxy (${e?.message || String(e)})` } });
      }
    }

    case 'preferencia_comfyui':
    case 'preferencia_ollama':
      return {};

    case 'marcar_comfyui_resuelto':
    case 'marcar_ollama_resuelto':
    case 'launch_edge_tts':
    case 'stop_edge_tts':
    case 'launch_vibevoice':
    case 'stop_vibevoice':
      return true;

    case 'clear_comfyui_logs': {
      webComfyLogsBuffer = ['[Omni Web Bridge] 🧹 Consola de logs limpiada.'];
      return true;
    }

    case 'check_default_model_status':
      return false;

    case 'get_comfyui_logs': {
      const isComfyOnline = serviceStatusCache.get('http://127.0.0.1:8188')?.result ?? false;
      const statusLine = isComfyOnline
        ? '[Omni Web Bridge] ✅ Servidor API REST ComfyUI (http://127.0.0.1:8188) CONECTADO Y EN LÍNEA.'
        : '[Omni Web Bridge] 📡 Escuchando respuestas HTTP REST en http://127.0.0.1:8188...';
      return [...webComfyLogsBuffer, statusLine].join('\n');
    }

    case 'launch_comfyui': {
      const scriptPath = String(args?.comfyuiPath || '').trim();
      const isLocalHost = typeof window !== 'undefined' && ['127.0.0.1', 'localhost'].includes(window.location.hostname);
      if (isLocalHost) {
        const res = await fetch('/__agent-auth/comfy/launch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ comfyuiPath: scriptPath }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        webComfyLogsBuffer.push(`[Omni Web Bridge] 🚀 ${data.message}`);
        webComfyLogsBuffer.push(`[Omni Web Bridge] 🌐 Enlazando con http://127.0.0.1:8188...`);
        return data.message || 'ComfyUI iniciado';
      }
      throw new Error('En producción web (fenixdev.cloud), inicia ComfyUI manualmente en tu PC (con --enable-cors-header *) o usando Omni-IA Game Desktop.');
    }

    case 'stop_comfyui': {
      const isLocalHost = typeof window !== 'undefined' && ['127.0.0.1', 'localhost'].includes(window.location.hostname);
      if (isLocalHost) {
        const res = await fetch('/__agent-auth/comfy/stop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
        webComfyLogsBuffer.push(`[Omni Web Bridge] 🛑 ${data.message}`);
        return data.message || 'ComfyUI detenido';
      }
      return 'En producción web, detén ComfyUI desde su ventana en tu PC.';
    }

    case 'save_project_file': {
      const { content, filename = 'proyecto_omni.json' } = args || {};
      if (content && typeof document !== 'undefined') {
        const blob = new Blob([content], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        return 'Proyecto guardado con éxito (descarga web)';
      }
      return 'Proyecto guardado con éxito';
    }

    case 'select_directory':
    case 'select_file':
      return null;

    case 'list_gguf_models':
      return [];

    case 'check_llama_server_status':
      return false;

    case 'detect_agent_auth_status': {
      const endpoints = ['/__agent-auth/status', 'http://127.0.0.1:4315/agent-auth/status'];
      for (const ep of endpoints) {
        try {
          if (ep.startsWith('/') && typeof window !== 'undefined' && !['127.0.0.1', 'localhost'].includes(window.location.hostname)) {
            continue;
          }
          const controller = new AbortController();
          const t = setTimeout(() => controller.abort(), 4000);
          const res = await fetch(ep, { method: 'GET', signal: controller.signal });
          clearTimeout(t);
          if (res.ok) {
            const data = await res.json();
            if (data && (data.claude || data.codex || data.antigravity)) {
              return data;
            }
          }
        } catch {}
      }
      return {
        claude: { installed: false, executable: '', logged_in: false, account_label: '', mcp_connected: false, models: [] },
        codex: { installed: false, executable: '', logged_in: false, account_label: '', mcp_connected: false, models: [] },
        antigravity: { installed: false, executable: '', logged_in: false, account_label: '', mcp_connected: false, models: [] },
      };
    }

    case 'login_agent_cli': {
      const endpoints = ['/__agent-auth/login', 'http://127.0.0.1:4315/agent-auth/login'];
      for (const ep of endpoints) {
        try {
          if (ep.startsWith('/') && typeof window !== 'undefined' && !['127.0.0.1', 'localhost'].includes(window.location.hostname)) {
            continue;
          }
          const res = await fetch(ep, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(args || {}),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
          return data?.message || 'Iniciando sesión...';
        } catch (e: any) {
          if (ep === endpoints[endpoints.length - 1]) {
            throw new Error(e?.message || 'El modo Login Auth / CLI local requiere Omni-IA Game Desktop o el puente local en 127.0.0.1.');
          }
        }
      }
      throw new Error('El modo Login Auth / CLI local requiere Omni-IA Game Desktop.');
    }

    case 'run_agent_cli_prompt': {
      const endpoints = ['/__agent-auth/prompt', 'http://127.0.0.1:4315/agent-auth/prompt'];
      let lastErr = '';
      for (const ep of endpoints) {
        try {
          if (ep.startsWith('/') && typeof window !== 'undefined' && !['127.0.0.1', 'localhost'].includes(window.location.hostname)) {
            continue;
          }
          const res = await fetch(ep, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(args || {}),
          });
          if (res.status === 404) continue;
          const data = await res.json();
          if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
          return data?.text ?? '';
        } catch (e: any) {
          lastErr = e?.message || String(e);
          if (ep === '/__agent-auth/prompt' && lastErr && !lastErr.includes('Failed to fetch') && !lastErr.includes('Unexpected token')) {
            throw new Error(lastErr);
          }
        }
      }
      throw new Error(
        lastErr && !lastErr.includes('Ruta desconocida')
          ? lastErr
          : 'La ejecución por CLI local (Login Auth) en Web Dev requiere reiniciar `npm run dev` en Omni-ia_Game_Web_App, o usar Ollama / API Key.'
      );
    }

    case 'connect_agent_mcp': {
      const lvl = String(args?.permissionLevel || 'studio').trim().toLowerCase();
      if (lvl === 'full' || lvl === '3' || lvl === '#3') {
        return 'Permiso #3 Acceso Total aplicado en la sesión Web (CLI locales con herramientas/MCP habilitados).';
      }
      if (lvl === 'read_only' || lvl === '1' || lvl === '#1') {
        return 'Permiso #1 Solo Lectura aplicado en la sesión Web.';
      }
      return 'Permiso #2 Estudio Estándar aplicado en la sesión Web.';
    }

    case 'engine_sync_status': {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 1200);
        const res = await fetch('http://127.0.0.1:4321/health', { signal: ctrl.signal });
        clearTimeout(t);
        if (res.ok) {
          const h = await res.json();
          if (h?.ok && h?.engine) {
            return {
              server_running: true,
              port: 4321,
              connected_engines: [
                {
                  id: `direct_${h.engine}`,
                  engine: String(h.engine),
                  project_name: String(h.project || h.engine),
                  project_path: String(h.projectPath || ''),
                  editor_version: String(h.editorVersion || ''),
                  last_seen_ms: Date.now(),
                },
              ],
              latest_seq: 0,
            };
          }
        }
      } catch {}
      return { server_running: false, port: 4321, connected_engines: [], latest_seq: 0 };
    }

    case 'engine_sync_poll_jobs':
      return [];

    case 'engine_sync_push_asset': {
      try {
        const res = await fetch('http://127.0.0.1:4321/push-asset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            folder: args?.folder || (args?.kind === 'sprite' ? 'Sprites' : args?.kind || 'Sprites'),
            name: args?.name || 'OmniAsset',
            extension: args?.extension || 'png',
            kind: args?.kind || 'sprite',
            base64: args?.dataBase64 || '',
            pixel_art: Boolean(args?.pixelArt),
          }),
        });
        if (res.ok) return await res.json();
      } catch {}
      return { ok: false, webFallback: true, message: 'No se detectó Unity/Godot/Unreal en 127.0.0.1:4321. Instala el plugin OmniIASync actualizado en tu proyecto.' };
    }

    case 'install_engine_plugin': {
      const engine = String(args?.engine || 'unity').toLowerCase();
      const fileMap: Record<string, string> = {
        unity: 'OmniIA_Suite_Unity.unitypackage',
        godot: 'OmniIA_Suite_Godot4.zip',
        unreal: 'OmniIA_Suite_Unreal5.zip',
      };
      const fileName = fileMap[engine] || fileMap.unity;
      const url = `/downloads/plugins/${fileName}`;
      if (typeof document !== 'undefined') {
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      return {
        ok: true,
        webFallback: true,
        fileName,
        downloadUrl: `${origin}${url}`,
        message: `Descargando instalador 1-clic "${fileName}" para ${engine.toUpperCase()} (sirve para Web y Desktop). Haz doble clic en el archivo descargado para instalarlo en tu proyecto.`,
      };
    }

    case 'engine_sync_update_job':
    case 'open_addons_folder':
      return { ok: false, webFallback: true, message: 'Sincronización en disco disponible en Omni-IA Game Desktop.' };

    case 'save_image': {
      const dataUrl = args?.b64Data || args?.imageData || '';
      const filename = args?.filename || args?.defaultPath || `omni_asset_${Date.now()}.png`;
      if (!dataUrl || typeof document === 'undefined') return null;
      const a = document.createElement('a');
      a.href = dataUrl.startsWith('data:') || dataUrl.startsWith('blob:') || dataUrl.startsWith('http')
        ? dataUrl
        : `data:image/png;base64,${dataUrl}`;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return `Imagen descargada: ${filename}`;
    }

    case 'save_audio_file': {
      const dataUrl = args?.b64Data || '';
      const format = args?.format || 'wav';
      const filename = args?.filename || `omni_audio_${Date.now()}.${format}`;
      if (!dataUrl || typeof document === 'undefined') return null;
      const a = document.createElement('a');
      a.href = dataUrl.startsWith('data:') || dataUrl.startsWith('blob:') || dataUrl.startsWith('http')
        ? dataUrl
        : `data:audio/${format};base64,${dataUrl}`;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return `Audio descargado: ${filename}`;
    }

    case 'save_3d_file': {
      const dataUrl = args?.b64Data || '';
      const format = args?.format || 'glb';
      const filename = args?.filename || `omni_3d_${Date.now()}.${format}`;
      if (!dataUrl || typeof document === 'undefined') return null;
      const a = document.createElement('a');
      a.href = dataUrl.startsWith('data:') || dataUrl.startsWith('blob:') || dataUrl.startsWith('http')
        ? dataUrl
        : `data:application/octet-stream;base64,${dataUrl}`;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return `Modelo 3D descargado: ${filename}`;
    }

    case 'save_text_file': {
      const content = args?.content ?? '';
      const filename = args?.filename || `omni_script_${Date.now()}.${args?.extension || 'txt'}`;
      if (typeof document === 'undefined') return null;
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return `Archivo descargado: ${filename}`;
    }

    case 'upload_image_to_comfyui': {
      const baseUrl = String(args?.baseUrl || 'http://127.0.0.1:8188').replace(/\/+$/, '');
      const b64Data = String(args?.b64Data || '');
      if (!b64Data) throw new Error('No hay imagen para subir a ComfyUI.');
      const pureB64 = b64Data.includes(',') ? b64Data.split(',')[1] : b64Data;
      const mimeMatch = b64Data.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
      const mime = mimeMatch ? mimeMatch[1] : 'image/png';
      const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
      const byteStr = atob(pureB64);
      const bytes = new Uint8Array(byteStr.length);
      for (let i = 0; i < byteStr.length; i++) bytes[i] = byteStr.charCodeAt(i);
      const blob = new Blob([bytes], { type: mime });
      const formData = new FormData();
      formData.append('image', blob, `omni_ref_${Date.now()}.${ext}`);
      formData.append('overwrite', 'true');

      const tryUpload = async (targetBase: string) => {
        const res = await fetch(`${targetBase}/upload/image`, { method: 'POST', body: formData });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.text();
      };
      try {
        return await tryUpload(baseUrl);
      } catch {
        const altBase = baseUrl.includes('localhost')
          ? baseUrl.replace('localhost', '127.0.0.1')
          : baseUrl.replace('127.0.0.1', 'localhost');
        return await tryUpload(altBase);
      }
    }

    case 'resolve_asset_image':
      return args?.url || args?.path || args?.assetUrl || '';

    case 'remove_background_and_defringe':
    case 'extract_gif_frames':
      throw new Error('Esta función nativa de procesamiento en Rust solo está disponible en Omni-IA Game Desktop.');

    case 'download_and_run_installer': {
      const url = args?.url || 'https://fenixdev.cloud/downloads/';
      if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer');
      return 'Descarga abierta en el navegador';
    }

    case 'download_comfy_model':
    case 'download_default_gguf_model':
    case 'launch_piper_tts':
    case 'start_llama_server':
    case 'stop_llama_server':
      return false;

    case 'get_default_models_dir':
    case 'select_gguf_file':
      return null;

    default:
      return null;
  }
};

/**
 * Inicializa automáticamente el puente Web si `window.__TAURI__` no existe.
 */
export const initOmniWebBridge = () => {
  if (typeof window !== 'undefined' && !(window as any).__TAURI__) {
    (window as any).__TAURI__ = {
      invoke: webBridgeInvoke
    };
    (window as any).__OMNI_IS_WEB__ = true;
  }
};

// Auto-inicializar al importar
initOmniWebBridge();
