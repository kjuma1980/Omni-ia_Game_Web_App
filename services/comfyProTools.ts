/**
 * ---------------------------------------------------------------------------
 *  Suite Nativa ComfyUI Pro para Omni-IA Game (services/comfyProTools.ts)
 * ---------------------------------------------------------------------------
 *  Implementa de forma portable (TypeScript + Tauri IPC / WebBridge) las
 *  capacidades completas de administración, introspección, composición,
 *  validación, depuración, ejecución y búsqueda de modelos de ComfyUI Pro.
 * ---------------------------------------------------------------------------
 */

import type { OmniMcpTool } from './omniMcpServer';
import type { ProjectData } from '../types';

export interface ComfyToolContext {
  projectName?: string;
  projectId?: string;
  assetCount?: number;
  preferredEngine?: string;
  apiSettings?: ProjectData['apiSettings'];
  currentTab?: string;
}

export interface ComfyToolResult {
  success: boolean;
  result: any;
  message: string;
}

const getInvoke = () =>
  (window as any).__TAURI__?.invoke || (window as any).__TAURI_INTERNALS__?.invoke;

const resolveComfyBase = (ctx: ComfyToolContext, overrideUrl?: string): string =>
  (overrideUrl || ctx.apiSettings?.image?.baseUrl || 'http://127.0.0.1:8188')
    .trim()
    .replace(/\/$/, '');

async function comfyRequest(
  baseUrl: string,
  path: string,
  method: 'GET' | 'POST' = 'GET',
  payload?: any
): Promise<any> {
  const invokeFn = getInvoke();
  if (!invokeFn) throw new Error('Puente de red no disponible.');
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const raw = await invokeFn('proxy_request', {
    url,
    method,
    payload: payload ?? null,
    headers: payload ? { 'Content-Type': 'application/json' } : {},
  });
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

async function cloudGetJson(url: string): Promise<any> {
  const invokeFn = getInvoke();
  if (invokeFn) {
    const raw = await invokeFn('proxy_request', {
      url,
      method: 'GET',
      payload: null,
      headers: {},
    });
    if (typeof raw === 'string') {
      try { return JSON.parse(raw); } catch { return raw; }
    }
    return raw;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export const COMFY_PRO_TOOLS: OmniMcpTool[] = [
  {
    name: 'comfy_get_status',
    description: 'Obtiene estado completo de ComfyUI: online, GPU/VRAM (system_stats) y trabajos en cola/ejecución.',
    inputSchema: { type: 'object', properties: { baseUrl: { type: 'string', description: 'URL opcional de ComfyUI' } } }
  },
  {
    name: 'comfy_stop',
    description: 'Detiene el proceso local de ComfyUI usando la ruta configurada en Ajustes.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'comfy_restart',
    description: 'Reinicia ComfyUI local (detiene, vuelve a lanzar y espera hasta que esté listo).',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'comfy_get_logs',
    description: 'Lee las últimas líneas del log de consola de ComfyUI local (comfyui_launcher.log).',
    inputSchema: { type: 'object', properties: { tailLines: { type: 'number', description: 'Cantidad de líneas finales (por defecto 80)' } } }
  },
  {
    name: 'comfy_free_memory',
    description: 'Libera VRAM y descarga modelos cacheados en ComfyUI (/free).',
    inputSchema: { type: 'object', properties: { unloadModels: { type: 'boolean', description: 'Descargar modelos de VRAM (true por defecto)' } } }
  },
  {
    name: 'comfy_interrupt',
    description: 'Interrumpe inmediatamente la generación en curso en ComfyUI (/interrupt).',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'comfy_get_queue',
    description: 'Lista los trabajos actualmente en ejecución y pendientes en la cola de ComfyUI.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'comfy_cancel_job',
    description: 'Cancela/elimina un promptId pendiente de la cola de ComfyUI.',
    inputSchema: { type: 'object', properties: { promptId: { type: 'string', description: 'ID del trabajo en cola' } }, required: ['promptId'] }
  },
  {
    name: 'comfy_get_history',
    description: 'Consulta el historial de ejecuciones de ComfyUI (por promptId específico o últimos trabajos).',
    inputSchema: { type: 'object', properties: { promptId: { type: 'string', description: 'ID opcional del trabajo' }, maxItems: { type: 'number', description: 'Máximo de registros (defecto 5)' } } }
  },
  {
    name: 'comfy_get_outputs',
    description: 'Extrae archivos de salida (imágenes/videos/audio/3D) de un promptId terminado en ComfyUI.',
    inputSchema: { type: 'object', properties: { promptId: { type: 'string', description: 'ID del prompt completado' } }, required: ['promptId'] }
  },
  {
    name: 'comfy_list_model_categories',
    description: 'Lista las categorías de modelos disponibles en ComfyUI (checkpoints, loras, vae, controlnet, unet, etc.).',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'comfy_list_models',
    description: 'Lista todos los modelos instalados en una categoría de ComfyUI (checkpoints, loras, vae, controlnet, unet, diffusion_models, upscale_models).',
    inputSchema: { type: 'object', properties: { category: { type: 'string', description: 'Categoría de modelo (defecto checkpoints)' } } }
  },
  {
    name: 'comfy_list_loras',
    description: 'Lista todos los archivos LoRA instalados en ComfyUI.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'comfy_get_embeddings',
    description: 'Lista todos los embeddings / textual inversions instalados en ComfyUI.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'comfy_search_models',
    description: 'Busca modelos instalados en ComfyUI por palabra clave en checkpoints, loras, unet, vae y controlnet.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Texto a buscar (ej. flux, sdxl, juggernaut)' } }, required: ['query'] }
  },
  {
    name: 'comfy_list_nodes',
    description: 'Busca o lista los tipos de nodos instalados en ComfyUI (/object_info).',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Filtro opcional por nombre o categoría' }, limit: { type: 'number', description: 'Máximo de resultados (defecto 40)' } } }
  },
  {
    name: 'comfy_get_node_info',
    description: 'Obtiene el esquema completo de entradas, salidas y valores válidos de un nodo de ComfyUI.',
    inputSchema: { type: 'object', properties: { nodeType: { type: 'string', description: 'Nombre exacto del nodo (class_type, ej. KSampler)' } }, required: ['nodeType'] }
  },
  {
    name: 'comfy_find_nodes_by_type',
    description: 'Encuentra nodos de ComfyUI que aceptan o devuelven un tipo de dato (IMAGE, LATENT, MODEL, CONDITIONING, MASK, AUDIO, MESH).',
    inputSchema: { type: 'object', properties: { dataType: { type: 'string', description: 'Tipo de dato (ej. IMAGE, MODEL, LATENT)' }, direction: { type: 'string', description: 'input o output (defecto both)' } }, required: ['dataType'] }
  },
  {
    name: 'comfy_validate_workflow',
    description: 'Valida un workflow JSON API contra los nodos y modelos realmente instalados en ComfyUI antes de ejecutarlo.',
    inputSchema: { type: 'object', properties: { workflow: { type: 'object', description: 'Objeto JSON API del workflow de ComfyUI' } }, required: ['workflow'] }
  },
  {
    name: 'comfy_compose_workflow',
    description: 'Construye automáticamente un workflow JSON API válido de txt2img/img2img usando un checkpoint instalado en ComfyUI.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Prompt positivo' },
        negativePrompt: { type: 'string', description: 'Prompt negativo' },
        checkpoint: { type: 'string', description: 'Nombre exacto del checkpoint (opcional, usa el primero disponible si se omite)' },
        width: { type: 'number', description: 'Ancho (defecto 1024)' },
        height: { type: 'number', description: 'Alto (defecto 1024)' },
        steps: { type: 'number', description: 'Pasos (defecto 20)' },
        cfg: { type: 'number', description: 'CFG (defecto 7.0)' },
        seed: { type: 'number', description: 'Semilla (aleatoria si se omite)' },
        loraName: { type: 'string', description: 'LoRA opcional a encadenar' },
        loraStrength: { type: 'number', description: 'Fuerza del LoRA (defecto 0.8)' }
      },
      required: ['prompt']
    }
  },
  {
    name: 'comfy_add_node_to_workflow',
    description: 'Agrega o actualiza un nodo en un workflow JSON API de ComfyUI.',
    inputSchema: {
      type: 'object',
      properties: {
        workflow: { type: 'object', description: 'Workflow JSON actual' },
        nodeId: { type: 'string', description: 'ID del nodo (opcional, autogenerado si se omite)' },
        classType: { type: 'string', description: 'class_type del nodo' },
        inputs: { type: 'object', description: 'Diccionario de inputs del nodo' },
        title: { type: 'string', description: 'Título opcional (_meta.title)' }
      },
      required: ['workflow', 'classType']
    }
  },
  {
    name: 'comfy_connect_nodes',
    description: 'Conecta la salida de un nodo con la entrada de otro en un workflow JSON API de ComfyUI.',
    inputSchema: {
      type: 'object',
      properties: {
        workflow: { type: 'object', description: 'Workflow JSON' },
        fromNodeId: { type: 'string', description: 'ID del nodo origen' },
        outputIndex: { type: 'number', description: 'Índice de salida (defecto 0)' },
        toNodeId: { type: 'string', description: 'ID del nodo destino' },
        inputName: { type: 'string', description: 'Nombre del input en el nodo destino' }
      },
      required: ['workflow', 'fromNodeId', 'toNodeId', 'inputName']
    }
  },
  {
    name: 'comfy_remove_node_from_workflow',
    description: 'Elimina un nodo de un workflow JSON API de ComfyUI y limpia referencias huérfanas.',
    inputSchema: {
      type: 'object',
      properties: {
        workflow: { type: 'object', description: 'Workflow JSON' },
        nodeId: { type: 'string', description: 'ID del nodo a eliminar' }
      },
      required: ['workflow', 'nodeId']
    }
  },
  {
    name: 'comfy_run_workflow',
    description: 'Envía un workflow JSON API completo a ComfyUI (/prompt), espera su finalización y devuelve los resultados.',
    inputSchema: {
      type: 'object',
      properties: {
        workflow: { type: 'object', description: 'Workflow JSON API completo' },
        waitForResult: { type: 'boolean', description: 'Esperar hasta que termine (true por defecto)' },
        timeoutSeconds: { type: 'number', description: 'Tiempo máximo de espera (defecto 180s)' }
      },
      required: ['workflow']
    }
  },
  {
    name: 'comfy_debug_error',
    description: 'Diagnostica automáticamente el último error de ejecución en ComfyUI (historial, nodos faltantes, logs y VRAM).',
    inputSchema: { type: 'object', properties: { promptId: { type: 'string', description: 'ID opcional del trabajo fallido' } } }
  },
  {
    name: 'comfy_search_huggingface',
    description: 'Busca modelos y archivos GGUF/Safetensors en Hugging Face.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Término de búsqueda' }, limit: { type: 'number', description: 'Máximo de resultados (defecto 8)' } }, required: ['query'] }
  },
  {
    name: 'comfy_search_civitai',
    description: 'Busca checkpoints, LoRAs y modelos en CivitAI.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Término de búsqueda' }, type: { type: 'string', description: 'Filtro opcional: Checkpoint, LORA, VAE, TextualInversion' }, limit: { type: 'number', description: 'Máximo de resultados (defecto 8)' } }, required: ['query'] }
  },
  {
    name: 'comfy_download_model',
    description: 'Descarga de forma segura un modelo HTTPS desde huggingface.co o civitai.com directamente a la carpeta models/<category> de ComfyUI.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL directa HTTPS del archivo (.safetensors, .gguf, .pt)' },
        category: { type: 'string', description: 'Carpeta destino: checkpoints, loras, vae, controlnet, embeddings, unet, clip, upscale_models, diffusion_models, text_encoders' },
        filename: { type: 'string', description: 'Nombre de archivo destino (ej. mi_lora.safetensors)' }
      },
      required: ['url', 'category', 'filename']
    }
  }
];

export async function executeComfyProTool(
  toolName: string,
  args: Record<string, any>,
  context: ComfyToolContext
): Promise<ComfyToolResult | null> {
  const baseUrl = resolveComfyBase(context, args?.baseUrl);
  const invokeFn = getInvoke();

  switch (toolName) {
    case 'comfy_get_status': {
      try {
        const [stats, queue] = await Promise.all([
          comfyRequest(baseUrl, '/system_stats'),
          comfyRequest(baseUrl, '/queue'),
        ]);
        const running = Array.isArray(queue?.queue_running) ? queue.queue_running.length : 0;
        const pending = Array.isArray(queue?.queue_pending) ? queue.queue_pending.length : 0;
        return {
          success: true,
          result: { online: true, baseUrl, system_stats: stats, queue: { running, pending } },
          message: `ComfyUI en línea (${baseUrl}) — En ejecución: ${running}, En cola: ${pending}.`,
        };
      } catch (e: any) {
        return {
          success: false,
          result: { online: false, baseUrl, error: e?.message || String(e) },
          message: `ComfyUI no responde en ${baseUrl}: ${e?.message || e}`,
        };
      }
    }

    case 'comfy_stop': {
      if (!invokeFn) return { success: false, result: null, message: 'Puente nativo no disponible.' };
      const comfyuiPath = (context.apiSettings as any)?.comfyuiPath || 'G:\\apps\\all_comfyui_installer\\ComfyUI';
      const msg = await invokeFn('stop_comfyui', { comfyuiPath });
      return { success: true, result: { message: msg }, message: String(msg) };
    }

    case 'comfy_restart': {
      if (!invokeFn) return { success: false, result: null, message: 'Puente nativo no disponible.' };
      const comfyuiPath = (context.apiSettings as any)?.comfyuiPath || 'G:\\apps\\all_comfyui_installer\\ComfyUI';
      await invokeFn('stop_comfyui', { comfyuiPath }).catch(() => {});
      await new Promise((r) => setTimeout(r, 1500));
      await invokeFn('launch_comfyui', { comfyuiPath });
      const deadline = Date.now() + 60000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 2000));
        const up = await invokeFn('check_service_status', { url: `${baseUrl}/system_stats` }).catch(() => false);
        if (up) {
          return { success: true, result: { restarted: true, baseUrl }, message: `ComfyUI reiniciado y listo en ${baseUrl}.` };
        }
      }
      return { success: false, result: { restarted: false }, message: 'ComfyUI se relanzó pero aún no responde tras 60s.' };
    }

    case 'comfy_get_logs': {
      if (!invokeFn) return { success: false, result: null, message: 'Puente nativo no disponible.' };
      const comfyuiPath = (context.apiSettings as any)?.comfyuiPath || 'G:\\apps\\all_comfyui_installer\\ComfyUI';
      const logs = String(await invokeFn('get_comfyui_logs', { comfyuiPath }));
      const tail = Number(args.tailLines) > 0 ? Number(args.tailLines) : 80;
      const lines = logs.split(/\r?\n/).slice(-tail).join('\n');
      return { success: true, result: { logs: lines }, message: lines || 'Sin logs recientes.' };
    }

    case 'comfy_free_memory': {
      const unload = args.unloadModels !== false;
      const res = await comfyRequest(baseUrl, '/free', 'POST', { unload_models: unload, free_memory: true });
      return { success: true, result: res, message: `Memoria VRAM liberada en ComfyUI (unload_models=${unload}).` };
    }

    case 'comfy_interrupt': {
      const res = await comfyRequest(baseUrl, '/interrupt', 'POST', {});
      return { success: true, result: res, message: 'Generación actual interrumpida en ComfyUI.' };
    }

    case 'comfy_get_queue': {
      const q = await comfyRequest(baseUrl, '/queue');
      const running = (q?.queue_running || []).map((item: any) => item?.[1]);
      const pending = (q?.queue_pending || []).map((item: any) => item?.[1]);
      return {
        success: true,
        result: { running, pending, raw: q },
        message: `Cola ComfyUI — Ejecutando: ${running.length}, Pendientes: ${pending.length}.`,
      };
    }

    case 'comfy_cancel_job': {
      const res = await comfyRequest(baseUrl, '/queue', 'POST', { delete: [String(args.promptId)] });
      return { success: true, result: res, message: `Solicitud de cancelación enviada para ${args.promptId}.` };
    }

    case 'comfy_get_history': {
      const path = args.promptId
        ? `/history/${encodeURIComponent(String(args.promptId))}`
        : `/history?max_items=${Math.min(Number(args.maxItems) || 5, 25)}`;
      const hist = await comfyRequest(baseUrl, path);
      return { success: true, result: hist, message: `Historial obtenido (${Object.keys(hist || {}).length} entradas).` };
    }

    case 'comfy_get_outputs': {
      const id = String(args.promptId);
      const hist = await comfyRequest(baseUrl, `/history/${encodeURIComponent(id)}`);
      const entry = hist?.[id];
      if (!entry) return { success: false, result: null, message: `No se encontró el promptId ${id} en el historial.` };
      const outputs: Array<{ nodeId: string; kind: string; filename: string; subfolder: string; type: string; viewUrl: string }> = [];
      for (const [nodeId, outObj] of Object.entries<any>(entry.outputs || {})) {
        for (const kind of ['images', 'gifs', 'videos', 'audio', 'meshes']) {
          if (Array.isArray(outObj?.[kind])) {
            for (const f of outObj[kind]) {
              if (f?.filename) {
                const viewUrl = `${baseUrl}/view?filename=${encodeURIComponent(f.filename)}&subfolder=${encodeURIComponent(f.subfolder || '')}&type=${encodeURIComponent(f.type || 'output')}`;
                outputs.push({ nodeId, kind, filename: f.filename, subfolder: f.subfolder || '', type: f.type || 'output', viewUrl });
              }
            }
          }
        }
      }
      return {
        success: true,
        result: { status: entry.status, outputs },
        message: `${outputs.length} archivo(s) de salida encontrados para ${id}.`,
      };
    }

    case 'comfy_list_model_categories': {
      const cats = await comfyRequest(baseUrl, '/models');
      return { success: true, result: cats, message: `Categorías disponibles: ${Array.isArray(cats) ? cats.join(', ') : JSON.stringify(cats)}` };
    }

    case 'comfy_list_models': {
      const cat = String(args.category || 'checkpoints').trim();
      const list = await comfyRequest(baseUrl, `/models/${encodeURIComponent(cat)}`);
      const arr = Array.isArray(list) ? list : [];
      return {
        success: true,
        result: { category: cat, count: arr.length, models: arr },
        message: `${arr.length} modelo(s) en "${cat}": ${arr.slice(0, 20).join(', ')}${arr.length > 20 ? ' ...' : ''}`,
      };
    }

    case 'comfy_list_loras': {
      const list = await comfyRequest(baseUrl, '/models/loras');
      const arr = Array.isArray(list) ? list : [];
      return {
        success: true,
        result: { count: arr.length, loras: arr },
        message: `${arr.length} LoRA(s) instalados: ${arr.slice(0, 20).join(', ')}${arr.length > 20 ? ' ...' : ''}`,
      };
    }

    case 'comfy_get_embeddings': {
      const emb = await comfyRequest(baseUrl, '/embeddings');
      const arr = Array.isArray(emb) ? emb : [];
      return { success: true, result: { count: arr.length, embeddings: arr }, message: `${arr.length} embeddings disponibles.` };
    }

    case 'comfy_search_models': {
      const q = String(args.query || '').toLowerCase();
      const cats = ['checkpoints', 'loras', 'unet', 'diffusion_models', 'vae', 'controlnet', 'upscale_models'];
      const matches: Array<{ category: string; name: string }> = [];
      for (const c of cats) {
        try {
          const list = await comfyRequest(baseUrl, `/models/${c}`);
          if (Array.isArray(list)) {
            for (const item of list) {
              if (String(item).toLowerCase().includes(q)) matches.push({ category: c, name: item });
            }
          }
        } catch {}
      }
      return {
        success: true,
        result: { query: args.query, count: matches.length, matches },
        message: `${matches.length} coincidencia(s) para "${args.query}": ${matches.slice(0, 15).map(m => `[${m.category}] ${m.name}`).join(', ')}`,
      };
    }

    case 'comfy_list_nodes': {
      const info = await comfyRequest(baseUrl, '/object_info');
      const q = String(args.query || '').toLowerCase();
      const limit = Math.min(Number(args.limit) || 40, 100);
      const all = Object.entries<any>(info || {}).map(([name, meta]) => ({
        name,
        category: meta?.category || '',
        display_name: meta?.display_name || name,
      }));
      const filtered = q
        ? all.filter(n => n.name.toLowerCase().includes(q) || n.category.toLowerCase().includes(q) || n.display_name.toLowerCase().includes(q))
        : all;
      return {
        success: true,
        result: { total: filtered.length, nodes: filtered.slice(0, limit) },
        message: `${filtered.length} nodos encontrados (mostrando ${Math.min(filtered.length, limit)}): ${filtered.slice(0, 20).map(n => n.name).join(', ')}`,
      };
    }

    case 'comfy_get_node_info': {
      const nodeType = String(args.nodeType || '').trim();
      const info = await comfyRequest(baseUrl, `/object_info/${encodeURIComponent(nodeType)}`);
      const node = info?.[nodeType];
      if (!node) return { success: false, result: null, message: `El nodo "${nodeType}" no está instalado en ComfyUI.` };
      return { success: true, result: node, message: `Esquema del nodo "${nodeType}" (${node.category || 'sin categoría'}) obtenido.` };
    }

    case 'comfy_find_nodes_by_type': {
      const dt = String(args.dataType || '').toUpperCase();
      const dir = String(args.direction || 'both').toLowerCase();
      const info = await comfyRequest(baseUrl, '/object_info');
      const found: string[] = [];
      for (const [name, meta] of Object.entries<any>(info || {})) {
        let match = false;
        if (dir === 'both' || dir === 'output') {
          const outs = Array.isArray(meta?.output) ? meta.output : [];
          if (outs.some((o: any) => String(o).toUpperCase() === dt)) match = true;
        }
        if (!match && (dir === 'both' || dir === 'input')) {
          const req = meta?.input?.required || {};
          const opt = meta?.input?.optional || {};
          for (const spec of [...Object.values(req), ...Object.values(opt)]) {
            if (Array.isArray(spec) && String(spec[0]).toUpperCase() === dt) { match = true; break; }
          }
        }
        if (match) found.push(name);
      }
      return {
        success: true,
        result: { dataType: dt, count: found.length, nodes: found.slice(0, 50) },
        message: `${found.length} nodos compatibles con ${dt}: ${found.slice(0, 20).join(', ')}`,
      };
    }

    case 'comfy_validate_workflow': {
      const wf = args.workflow || {};
      const info = await comfyRequest(baseUrl, '/object_info');
      const missingNodes: string[] = [];
      const missingInputs: string[] = [];
      for (const [id, node] of Object.entries<any>(wf)) {
        if (!node || typeof node !== 'object' || !node.class_type) continue;
        const spec = info?.[node.class_type];
        if (!spec) {
          missingNodes.push(`${id}:${node.class_type}`);
          continue;
        }
        const req = spec.input?.required || {};
        for (const reqKey of Object.keys(req)) {
          if (node.inputs?.[reqKey] === undefined) {
            missingInputs.push(`${id}.${reqKey} (${node.class_type})`);
          }
        }
      }
      const valid = missingNodes.length === 0 && missingInputs.length === 0;
      return {
        success: valid,
        result: { valid, missingNodes, missingInputs },
        message: valid
          ? 'Workflow válido: todos los nodos y entradas requeridas existen en ComfyUI.'
          : `Workflow inválido — Nodos faltantes: [${missingNodes.join(', ')}], Inputs faltantes: [${missingInputs.join(', ')}].`,
      };
    }

    case 'comfy_compose_workflow': {
      let ckpt = args.checkpoint ? String(args.checkpoint) : '';
      if (!ckpt) {
        const list = await comfyRequest(baseUrl, '/models/checkpoints').catch(() => []);
        ckpt = Array.isArray(list) && list.length > 0 ? list[0] : 'v1-5-pruned-emaonly.safetensors';
      }
      const seed = Number.isFinite(Number(args.seed)) ? Number(args.seed) : Math.floor(Math.random() * 1_000_000_000);
      const wf: Record<string, any> = {
        '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: ckpt } },
        '2': { class_type: 'CLIPTextEncode', inputs: { text: String(args.prompt), clip: ['1', 1] } },
        '3': { class_type: 'CLIPTextEncode', inputs: { text: String(args.negativePrompt || 'blurry, lowres, watermark'), clip: ['1', 1] } },
        '4': { class_type: 'EmptyLatentImage', inputs: { width: Number(args.width) || 1024, height: Number(args.height) || 1024, batch_size: 1 } },
        '5': {
          class_type: 'KSampler',
          inputs: {
            seed,
            steps: Number(args.steps) || 20,
            cfg: Number(args.cfg) || 7.0,
            sampler_name: 'euler',
            scheduler: 'normal',
            denoise: 1.0,
            model: ['1', 0],
            positive: ['2', 0],
            negative: ['3', 0],
            latent_image: ['4', 0],
          },
        },
        '6': { class_type: 'VAEDecode', inputs: { samples: ['5', 0], vae: ['1', 2] } },
        '7': { class_type: 'SaveImage', inputs: { filename_prefix: 'OmniPro', images: ['6', 0] } },
      };
      if (args.loraName) {
        const strength = Number(args.loraStrength) || 0.8;
        wf['8'] = {
          class_type: 'LoraLoader',
          inputs: { model: ['1', 0], clip: ['1', 1], lora_name: String(args.loraName), strength_model: strength, strength_clip: strength },
        };
        wf['2'].inputs.clip = ['8', 1];
        wf['3'].inputs.clip = ['8', 1];
        wf['5'].inputs.model = ['8', 0];
      }
      return {
        success: true,
        result: { checkpoint: ckpt, seed, workflow: wf },
        message: `Workflow compuesto con checkpoint "${ckpt}" (seed=${seed}). Puedes ejecutarlo con comfy_run_workflow.`,
      };
    }

    case 'comfy_add_node_to_workflow': {
      const wf = { ...(args.workflow || {}) };
      const existingIds = Object.keys(wf).map(Number).filter(Number.isFinite);
      const nextId = args.nodeId ? String(args.nodeId) : String((existingIds.length ? Math.max(...existingIds) : 0) + 1);
      wf[nextId] = {
        class_type: String(args.classType),
        inputs: { ...(args.inputs || {}) },
        ...(args.title ? { _meta: { title: String(args.title) } } : {}),
      };
      return { success: true, result: { nodeId: nextId, workflow: wf }, message: `Nodo ${nextId} (${args.classType}) agregado al workflow.` };
    }

    case 'comfy_connect_nodes': {
      const wf = JSON.parse(JSON.stringify(args.workflow || {}));
      const toId = String(args.toNodeId);
      if (!wf[toId]) return { success: false, result: null, message: `El nodo destino ${toId} no existe en el workflow.` };
      wf[toId].inputs = wf[toId].inputs || {};
      wf[toId].inputs[String(args.inputName)] = [String(args.fromNodeId), Number(args.outputIndex) || 0];
      return { success: true, result: { workflow: wf }, message: `Conectado ${args.fromNodeId}[${Number(args.outputIndex) || 0}] -> ${toId}.${args.inputName}.` };
    }

    case 'comfy_remove_node_from_workflow': {
      const wf = JSON.parse(JSON.stringify(args.workflow || {}));
      const target = String(args.nodeId);
      delete wf[target];
      for (const node of Object.values<any>(wf)) {
        if (node?.inputs && typeof node.inputs === 'object') {
          for (const [k, v] of Object.entries(node.inputs)) {
            if (Array.isArray(v) && String(v[0]) === target) delete node.inputs[k];
          }
        }
      }
      return { success: true, result: { workflow: wf }, message: `Nodo ${target} eliminado y referencias limpiadas.` };
    }

    case 'comfy_run_workflow': {
      const wf = args.workflow;
      const queued = await comfyRequest(baseUrl, '/prompt', 'POST', { prompt: wf });
      if (queued?.error || !queued?.prompt_id) {
        return {
          success: false,
          result: queued,
          message: `ComfyUI rechazó el workflow: ${JSON.stringify(queued?.error || queued?.node_errors || queued)}`,
        };
      }
      const promptId = queued.prompt_id;
      if (args.waitForResult === false) {
        return { success: true, result: { prompt_id: promptId }, message: `Workflow encolado con prompt_id=${promptId}.` };
      }
      const timeoutMs = (Number(args.timeoutSeconds) || 180) * 1000;
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1500));
        const hist = await comfyRequest(baseUrl, `/history/${encodeURIComponent(promptId)}`).catch(() => null);
        const entry = hist?.[promptId];
        if (entry) {
          if (entry.status?.status_str === 'error') {
            return {
              success: false,
              result: { prompt_id: promptId, status: entry.status },
              message: `El workflow falló en ejecución: ${JSON.stringify(entry.status?.messages || entry.status)}`,
            };
          }
          const outRes = await executeComfyProTool('comfy_get_outputs', { promptId, baseUrl }, context);
          return {
            success: true,
            result: { prompt_id: promptId, ...(outRes?.result || {}) },
            message: `Workflow ${promptId} completado. ${outRes?.message || ''}`,
          };
        }
      }
      return { success: false, result: { prompt_id: promptId }, message: `Timeout esperando prompt_id=${promptId}.` };
    }

    case 'comfy_debug_error': {
      const hist = await comfyRequest(baseUrl, args.promptId ? `/history/${encodeURIComponent(String(args.promptId))}` : '/history?max_items=5').catch(() => ({}));
      let lastErr: any = null;
      for (const [id, entry] of Object.entries<any>(hist || {})) {
        if (entry?.status?.status_str === 'error') {
          lastErr = { promptId: id, messages: entry.status?.messages || [] };
          break;
        }
      }
      let logTail = '';
      if (invokeFn) {
        const comfyuiPath = (context.apiSettings as any)?.comfyuiPath || 'G:\\apps\\all_comfyui_installer\\ComfyUI';
        const rawLogs = String(await invokeFn('get_comfyui_logs', { comfyuiPath }).catch(() => ''));
        logTail = rawLogs.split(/\r?\n/).slice(-40).join('\n');
      }
      return {
        success: true,
        result: { lastError: lastErr, logTail },
        message: lastErr
          ? `Error detectado en prompt ${lastErr.promptId}: ${JSON.stringify(lastErr.messages)}`
          : `No se encontraron errores recientes en /history. Últimos logs:\n${logTail.slice(0, 600)}`,
      };
    }

    case 'comfy_search_huggingface': {
      const q = encodeURIComponent(String(args.query || ''));
      const limit = Math.min(Number(args.limit) || 8, 20);
      const data = await cloudGetJson(`https://huggingface.co/api/models?search=${q}&limit=${limit}&sort=downloads&direction=-1`);
      const items = (Array.isArray(data) ? data : []).map((m: any) => ({
        id: m.id || m.modelId,
        downloads: m.downloads,
        likes: m.likes,
        pipeline_tag: m.pipeline_tag,
        url: `https://huggingface.co/${m.id || m.modelId}`,
      }));
      return {
        success: true,
        result: items,
        message: `${items.length} modelos en HuggingFace para "${args.query}": ${items.map((i: any) => i.id).join(', ')}`,
      };
    }

    case 'comfy_search_civitai': {
      const q = encodeURIComponent(String(args.query || ''));
      const limit = Math.min(Number(args.limit) || 8, 20);
      const typeParam = args.type ? `&types=${encodeURIComponent(String(args.type))}` : '';
      const data = await cloudGetJson(`https://civitai.com/api/v1/models?query=${q}&limit=${limit}${typeParam}`);
      const items = (data?.items || []).map((m: any) => ({
        id: m.id,
        name: m.name,
        type: m.type,
        downloadUrl: m.modelVersions?.[0]?.files?.[0]?.downloadUrl,
        filename: m.modelVersions?.[0]?.files?.[0]?.name,
      }));
      return {
        success: true,
        result: items,
        message: `${items.length} modelos en CivitAI para "${args.query}": ${items.map((i: any) => `${i.name} (${i.type})`).join(', ')}`,
      };
    }

    case 'comfy_download_model': {
      if (!invokeFn) return { success: false, result: null, message: 'Descarga de modelos requiere el backend nativo de escritorio.' };
      const comfyuiPath = (context.apiSettings as any)?.comfyuiPath || 'G:\\apps\\all_comfyui_installer\\ComfyUI';
      const msg = await invokeFn('download_comfy_model', {
        url: String(args.url),
        category: String(args.category),
        filename: String(args.filename),
        comfyuiPath,
      });
      return { success: true, result: { message: msg }, message: String(msg) };
    }

    default:
      return null;
  }
}
