/**
 * ---------------------------------------------------------------------------
 *  Herramientas MCP para Creador 2D (services/creador2dMcpTools.ts)
 * ---------------------------------------------------------------------------
 *  Expone el módulo Creador 2D / WorldForge 2D (127.0.0.1:4310) a través de
 *  OMNI_MCP_TOOLS para que tanto Fénix como clientes externos (Claude, Codex,
 *  Cursor, Antigravity) puedan consultar, crear, editar con IA y exportar
 *  mundos 2D/2.5D por chunks.
 * ---------------------------------------------------------------------------
 */

import { getServices } from '../modules/creador2d/state/services';
import { API_BASE_URL } from '../modules/creador2d/api/client';
import { BIOMES, type WorldType } from '../modules/creador2d/types';
import { OMNI_AUTH_EMAIL_KEY } from '../components/AuthScreen';
import type { OmniMcpTool } from './omniMcpServer';

const BIOME_KEYS = BIOMES.map((b) => b.key);
const WORLD_TYPES: WorldType[] = [
  'TOP_DOWN_THREE_QUARTER',
  'TOP_DOWN_CENITAL',
  'COUNTRYSIDE_RUNNER',
  'SIDE_PLATFORMER',
];

async function ensureCreador2dSession(): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { client } = getServices();

  try {
    await client.health();
  } catch (e: any) {
    return {
      ok: false,
      reason: `El backend de Creador 2D no responde en ${API_BASE_URL}: ${e?.message || e}`,
    };
  }

  if (client.isAuthenticated) {
    return { ok: true };
  }

  try {
    if (await client.restore()) {
      return { ok: true };
    }
  } catch {
    // Continuar con enlace automático de escritorio si hay Tauri disponible.
  }

  try {
    const invoke =
      (window as any).__TAURI__?.invoke || (window as any).__TAURI_INTERNALS__?.invoke;
    const email =
      localStorage.getItem(OMNI_AUTH_EMAIL_KEY) || sessionStorage.getItem(OMNI_AUTH_EMAIL_KEY);
    if (invoke && email) {
      const secret = (await invoke('creador2d_link_secret')) as string;
      if (secret) {
        await client.cloudSession(email, secret);
        return { ok: true };
      }
    }
  } catch {
    // Si falla el enlace automático, informamos abajo con claridad.
  }

  return {
    ok: false,
    reason:
      'Creador 2D requiere sesión activa. Abre la pestaña ASSETS -> MUNDOS -> Creador 2D una vez para iniciar sesión automáticamente.',
  };
}

export const CREADOR2D_MCP_TOOLS: OmniMcpTool[] = [
  {
    name: 'creador2d_status',
    description: 'Comprueba si el backend de Creador 2D (WorldForge 2D en 127.0.0.1:4310) está activo y si la sesión está autenticada.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'creador2d_list_worlds',
    description: 'Lista todos los mundos 2D/2.5D guardados en Creador 2D (nombre, id, perspectiva, bioma, tileSize, chunkSize).',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'creador2d_create_world',
    description: 'Crea un nuevo mundo editable por bloques y chunks en Creador 2D.',
    inputSchema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'Nombre del mundo (ej. "Aldea_Bosque", "Mazmorra_Norte")',
        },
        description: {
          type: 'string',
          description: 'Descripción opcional del mundo o nivel',
        },
        type: {
          type: 'string',
          description: 'Tipo de perspectiva de Creador 2D',
          enum: WORLD_TYPES,
        },
        biome: {
          type: 'string',
          description: 'Bioma del catálogo de Creador 2D',
          enum: BIOME_KEYS,
        },
        tileSize: {
          type: 'number',
          description: 'Tamaño de cada tile en píxeles (ej. 16, 32, 48, 64). Por defecto 32.',
        },
        chunkSize: {
          type: 'number',
          description: 'Tamaño de chunk en tiles (ej. 16, 32). Por defecto 16.',
        },
        background: {
          type: 'string',
          description: 'Color de fondo hexadecimal (ej. "#0b1120").',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'creador2d_get_world',
    description: 'Obtiene el detalle y estadísticas (chunks, límites) de un mundo de Creador 2D por su ID.',
    inputSchema: {
      type: 'object',
      properties: {
        worldId: {
          type: 'string',
          description: 'ID del mundo en Creador 2D',
        },
      },
      required: ['worldId'],
    },
  },
  {
    name: 'creador2d_delete_world',
    description: 'Elimina permanentemente un mundo de Creador 2D por su ID.',
    inputSchema: {
      type: 'object',
      properties: {
        worldId: {
          type: 'string',
          description: 'ID del mundo a eliminar',
        },
      },
      required: ['worldId'],
    },
  },
  {
    name: 'creador2d_list_blocks',
    description: 'Lista los bloques disponibles en la paleta de Creador 2D, filtrables por tipo de mundo y bioma.',
    inputSchema: {
      type: 'object',
      properties: {
        worldType: {
          type: 'string',
          description: 'Filtrar por perspectiva de mundo',
          enum: WORLD_TYPES,
        },
        biome: {
          type: 'string',
          description: 'Filtrar por bioma',
          enum: BIOME_KEYS,
        },
      },
    },
  },
  {
    name: 'creador2d_ai_suggest',
    description: 'Solicita al asistente IA de Creador 2D que genere o modifique un área de tiles dentro de un mundo.',
    inputSchema: {
      type: 'object',
      properties: {
        worldId: {
          type: 'string',
          description: 'ID del mundo destino',
        },
        prompt: {
          type: 'string',
          description: 'Instrucción de construcción (ej. "construye una aldea con camino de piedra y árboles alrededor")',
        },
        tileX: {
          type: 'number',
          description: 'Coordenada X inicial en tiles (por defecto 0)',
        },
        tileY: {
          type: 'number',
          description: 'Coordenada Y inicial en tiles (por defecto 0)',
        },
        width: {
          type: 'number',
          description: 'Ancho del área en tiles (por defecto 16)',
        },
        height: {
          type: 'number',
          description: 'Alto del área en tiles (por defecto 16)',
        },
        provider: {
          type: 'string',
          description: 'Proveedor opcional para la sugerencia IA',
        },
        autoAccept: {
          type: 'boolean',
          description: 'Si es true, aplica la sugerencia directamente en el mundo sin esperar confirmación manual',
        },
      },
      required: ['worldId', 'prompt'],
    },
  },
  {
    name: 'creador2d_list_parallax',
    description: 'Lista las capas de fondo parallax configuradas en un mundo de Creador 2D.',
    inputSchema: {
      type: 'object',
      properties: {
        worldId: {
          type: 'string',
          description: 'ID del mundo en Creador 2D',
        },
      },
      required: ['worldId'],
    },
  },
  {
    name: 'creador2d_update_weather',
    description: 'Actualiza la configuración de clima (lluvia, nieve, niebla, viento, etc.) de un mundo de Creador 2D.',
    inputSchema: {
      type: 'object',
      properties: {
        worldId: {
          type: 'string',
          description: 'ID del mundo en Creador 2D',
        },
        kind: {
          type: 'string',
          description: 'Tipo de clima (ej. "CLEAR", "RAIN", "SNOW", "FOG", "STORM")',
        },
        intensity: {
          type: 'number',
          description: 'Intensidad entre 0 y 1',
        },
        wind: {
          type: 'number',
          description: 'Fuerza del viento',
        },
      },
      required: ['worldId'],
    },
  },
  {
    name: 'creador2d_export_world',
    description: 'Exporta un mundo de Creador 2D en formato chunks, matrix o collision para integrarlo en un motor de videojuegos.',
    inputSchema: {
      type: 'object',
      properties: {
        worldId: {
          type: 'string',
          description: 'ID del mundo a exportar',
        },
        format: {
          type: 'string',
          description: 'Formato de exportación',
          enum: ['chunks', 'matrix', 'collision'],
        },
      },
      required: ['worldId'],
    },
  },
];

export const executeCreador2dMcpTool = async (
  toolName: string,
  args: Record<string, any>
): Promise<{ success: boolean; result: any; message: string } | null> => {
  if (!toolName.startsWith('creador2d_')) return null;

  const { client } = getServices();

  if (toolName === 'creador2d_status') {
    const auth = await ensureCreador2dSession();
    if (auth.ok === false) {
      return {
        success: false,
        result: {
          apiBaseUrl: API_BASE_URL,
          authenticated: client.isAuthenticated,
          ready: false,
          reason: auth.reason,
        },
        message: auth.reason,
      };
    }
    return {
      success: true,
      result: {
        apiBaseUrl: API_BASE_URL,
        authenticated: client.isAuthenticated,
        ready: true,
      },
      message: `Creador 2D conectado y autenticado en ${API_BASE_URL}.`,
    };
  }

  const session = await ensureCreador2dSession();
  if (session.ok === false) {
    return {
      success: false,
      result: { error: session.reason },
      message: session.reason,
    };
  }

  try {
    switch (toolName) {
      case 'creador2d_list_worlds': {
        const worlds = await client.listWorlds();
        return {
          success: true,
          result: { count: worlds.length, worlds },
          message: worlds.length
            ? `Se encontraron ${worlds.length} mundos en Creador 2D: ${worlds.map((w) => `${w.name} (${w.id})`).join(', ')}.`
            : 'No hay mundos creados todavía en Creador 2D.',
        };
      }

      case 'creador2d_create_world': {
        const payload = {
          name: String(args.name || 'Mundo_2D').trim(),
          description: args.description ? String(args.description) : '',
          type: (args.type as WorldType) || 'TOP_DOWN_THREE_QUARTER',
          biome: args.biome ? String(args.biome) : 'grassland',
          tileSize: typeof args.tileSize === 'number' ? args.tileSize : 32,
          chunkSize: typeof args.chunkSize === 'number' ? args.chunkSize : 16,
          background: args.background ? String(args.background) : '#0b1120',
        };
        const created = await client.createWorld(payload);
        return {
          success: true,
          result: created,
          message: `Mundo "${created.name}" (ID: ${created.id}, ${created.type}, bioma ${created.biome}) creado en Creador 2D.`,
        };
      }

      case 'creador2d_get_world': {
        const detail = await client.getWorld(String(args.worldId));
        return {
          success: true,
          result: detail,
          message: `Mundo "${detail.name}" (${detail.type}, bioma ${detail.biome}) con ${detail.stats.chunkCount} chunks.`,
        };
      }

      case 'creador2d_delete_world': {
        const res = await client.deleteWorld(String(args.worldId));
        return {
          success: true,
          result: res,
          message: `Mundo ${args.worldId} eliminado de Creador 2D.`,
        };
      }

      case 'creador2d_list_blocks': {
        const blocks = await client.listBlocks(
          args.worldType as WorldType | undefined,
          args.biome ? String(args.biome) : undefined
        );
        return {
          success: true,
          result: {
            count: blocks.length,
            blocks: blocks.slice(0, 80).map((b) => ({
              key: b.key,
              name: b.name,
              layer: b.layer,
              category: b.category,
              biome: b.biome,
            })),
          },
          message: `Catálogo Creador 2D: ${blocks.length} bloques disponibles.`,
        };
      }

      case 'creador2d_ai_suggest': {
        const worldId = String(args.worldId);
        const suggestion = await client.aiSuggest(worldId, {
          prompt: String(args.prompt),
          ...(args.provider ? { provider: String(args.provider) } : {}),
          area: {
            tileX: typeof args.tileX === 'number' ? args.tileX : 0,
            tileY: typeof args.tileY === 'number' ? args.tileY : 0,
            width: typeof args.width === 'number' ? args.width : 16,
            height: typeof args.height === 'number' ? args.height : 16,
          },
        });
        if (args.autoAccept && suggestion?.id) {
          const applied = await client.aiAccept(worldId, suggestion.id);
          return {
            success: true,
            result: { suggestion, applied },
            message: `Sugerencia IA generada y aplicada en el mundo (${applied.cellsChanged} celdas modificadas).`,
          };
        }
        return {
          success: true,
          result: suggestion,
          message: `Sugerencia IA generada (ID: ${suggestion.id}) para el mundo ${worldId}.`,
        };
      }

      case 'creador2d_list_parallax': {
        const layers = await client.listParallax(String(args.worldId));
        return {
          success: true,
          result: { count: layers.length, layers },
          message: `${layers.length} capas parallax en el mundo ${args.worldId}.`,
        };
      }

      case 'creador2d_update_weather': {
        const { worldId, ...rest } = args;
        const weather = await client.updateWeather(String(worldId), rest);
        return {
          success: true,
          result: weather,
          message: `Clima actualizado en el mundo ${worldId}.`,
        };
      }

      case 'creador2d_export_world': {
        const format = (args.format as 'chunks' | 'matrix' | 'collision') || 'chunks';
        const data = await client.exportWorld(String(args.worldId), format);
        return {
          success: true,
          result: { format, data },
          message: `Mundo ${args.worldId} exportado en formato "${format}".`,
        };
      }

      default:
        return null;
    }
  } catch (e: any) {
    const msg = e?.message || String(e);
    return {
      success: false,
      result: { error: msg },
      message: `Error en Creador 2D (${toolName}): ${msg}`,
    };
  }
};
