/**
 * ---------------------------------------------------------------------------
 *  Servidor MCP y Despachador de Herramientas para Omni-IA Game (omniMcpServer)
 * ---------------------------------------------------------------------------
 *  Define y ejecuta las herramientas estándar bajo la especificación
 *  Model Context Protocol (MCP) para que tanto el Agente Fénix como
 *  cualquier agente externo (Claude Desktop, Antigravity, Cursor) puedan
 *  interactuar con Omni-IA Game y construir videojuegos completos.
 * ---------------------------------------------------------------------------
 */

import { saveFenixMemory, getFenixMemories } from './fenixDb';
// Los generadores de las siete secciones, tal cual los usan las pestañas.
// Se importan, no se reescriben: quien decide el proveedor, inyecta el
// workflow y aplica las opciones del usuario sigue siendo `aiProvider`.
import {
  generateImage,
  generateVideo,
  generateTTS,
  generateAtmosphere,
  generate3DModel,
} from './aiProvider';
import { ProjectData } from '../types';
import { describeStyle } from '../constants/promptDirectives';
import { directPosePrompt } from '../constants/poseDirectives';
import { COMFY_PRO_TOOLS, executeComfyProTool } from './comfyProTools';
import { CREADOR2D_MCP_TOOLS, executeCreador2dMcpTool } from './creador2dMcpTools';
import { syncAssetToEngine, getEngineSyncStatus, getEngineSyncConfig } from './engineSyncService';

export const STYLE_ALIAS_MAP: Record<string, string> = {
  PIXEL_ART_8BIT: 'Pixel Art (8-bit)',
  PIXEL_ART_16BIT: 'Pixel Art (16-bit)',
  PIXEL_ART_HD: 'Pixel Art (HD)',
  PIXEL_ART: 'Pixel Art (16-bit)',
  RETRO_8BIT: 'Pixel Art (8-bit)',
  RETRO_16BIT: 'Pixel Art (16-bit)',
  LOW_POLY_3D: 'Low Poly 3D',
  LOW_POLY: 'Low Poly 3D',
  REALISTIC_3D: 'Realistic 3D (PBR)',
  REALISTIC_3D_PBR: 'Realistic 3D (PBR)',
  PBR_3D: 'Realistic 3D (PBR)',
  STYLE_2_5D: '2.5D Style',
  '2_5D_STYLE': '2.5D Style',
  '2_5D': '2.5D Style',
  FLAT_VECTOR: 'Flat Vector',
  VECTOR: 'Flat Vector',
  CARTOON: 'Cartoon / Cel Shaded',
  CARTOON_CEL_SHADED: 'Cartoon / Cel Shaded',
  CEL_SHADED: 'Cartoon / Cel Shaded',
  DIGITAL_PAINTING: 'Digital Painting',
  WATERCOLOR: 'Watercolor',
  HAND_DRAWN: 'Hand-drawn / Line Art',
  HAND_DRAWN_LINE_ART: 'Hand-drawn / Line Art',
  VOXEL_ART: 'Voxel Art',
  VOXEL: 'Voxel Art',
  RETRO_LOW_RES_3D: 'Retro Low-Res 3D (PS1)',
  RETRO_LOW_RES_3D_PS1: 'Retro Low-Res 3D (PS1)',
  PS1_3D: 'Retro Low-Res 3D (PS1)',
  MINIMALIST_UI_UX: 'Minimalist UI/UX',
  GOTHIC_DARK_FANTASY: 'Gothic / Dark Fantasy',
  DARK_FANTASY: 'Gothic / Dark Fantasy',
  COLORFUL_FANTASY: 'Colorful Fantasy',
  TOP_DOWN: 'Top-down',
  CHIBI_SD: 'Chibi / SD',
  CHIBI: 'Chibi / SD',
  STYLIZED_REALISM: 'Stylized Realism',
  PRE_RENDERED_SPRITES: 'Pre-rendered Sprites',
  PRE_RENDERED: 'Pre-rendered Sprites',
  SILHOUETTE_ART: 'Silhouette Art',
  STYLIZED_SOFT_SHADING: 'Stylized / Soft Shading',
  ANIME: 'Cartoon / Cel Shaded',
  CYBERPUNK: 'Gothic / Dark Fantasy'
};

export function resolveOfficialStyle(rawStyle?: string): string {
  if (!rawStyle) return 'Gothic / Dark Fantasy';
  const clean = rawStyle.trim();
  const normalizedKey = clean.toUpperCase().replace(/[\s\-/]+/g, '_');
  if (STYLE_ALIAS_MAP[normalizedKey]) {
    return STYLE_ALIAS_MAP[normalizedKey];
  }
  return clean;
}

export interface OmniMcpTool {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, {
      type: string;
      description: string;
      enum?: string[];
      default?: any;
    }>;
    required?: string[];
  };
}

/**
 * Catálogo oficial de herramientas MCP expuestas por Omni-IA Game
 */
export const OMNI_MCP_TOOLS: OmniMcpTool[] = [
  {
    name: 'omni_start_interactive_wizard',
    description: 'Abre el Asistente Interactivo en pantalla con controles visuales directos (inputs, menús desplegables y botones táctiles) para guiar al creador un paso a la vez en cualquier pestaña del estudio.',
    inputSchema: {
      type: 'object',
      properties: {
        tab: {
          type: 'string',
          description: 'Pestaña del estudio',
          enum: ['ASSETS', 'MUNDOS', 'CREADOR2D', 'ANIMACION', 'NARRATIVA', 'NPCS', 'SCRIPTS', 'AUDIO', 'SUITE3D']
        },
        initialIdea: {
          type: 'string',
          description: 'Idea o concepto inicial del usuario (ej. "hombre lobo", "castillo gótico")'
        }
      },
      required: ['tab']
    }
  },
  {
    name: 'omni_create_sprite',
    description: 'Genera directamente un sprite 2D en segundo plano usando el motor de IA activo (ComfyUI local o Cloud) y devuelve la imagen renderizada (en base64) para previsualizar y guardar en el proyecto.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Descripción detallada del personaje, criatura o item a generar'
        },
        characterName: {
          type: 'string',
          description: 'Nombre identificador del asset (ej. Lobo_Alfa, Caballero_Sombra)'
        },
        style: {
          type: 'string',
          description: 'Estilo artístico oficial de Omni-IA Game (ej. "Gothic / Dark Fantasy", "Pixel Art (16-bit)", "Anime / Manga", "Low Poly 3D", etc.)'
        },
        action: {
          type: 'string',
          description: 'Pose o acción del personaje (ej. "Idle", "Walk", "Attack", "Jump", "T-Pose", "Model Sheet")',
          enum: ['Idle', 'Walk', 'Attack', 'Jump', 'T-Pose', 'Model Sheet', 'Static Object']
        },
        perspective: {
          type: 'string',
          description: 'Dirección o perspectiva',
          enum: ['FRONT', 'SIDE_RIGHT', 'SIDE_LEFT', 'ISOMETRIC', 'TOP_DOWN']
        },
        negativePrompt: {
          type: 'string',
          description: 'Prompt negativo opcional'
        },
        autoRemoveBackground: {
          type: 'boolean',
          description: 'Remover el fondo automáticamente y aislar el sprite con transparencia (cero sombras proyectadas)'
        },
        spriteBgMode: {
          type: 'string',
          description: 'Color de fondo base para recorte óptimo ("white" o "green")',
          enum: ['white', 'green']
        }
      },
      required: ['prompt']
    }
  },
  {
    name: 'omni_generate_sprite',
    description: 'Alias de omni_create_sprite. Genera directamente un sprite 2D con el motor de IA activo y devuelve la imagen en base64.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Descripción detallada del personaje o asset'
        },
        characterName: {
          type: 'string',
          description: 'Nombre del asset'
        },
        style: {
          type: 'string',
          description: 'Estilo artístico oficial'
        },
        action: {
          type: 'string',
          description: 'Pose o acción',
          enum: ['Idle', 'Walk', 'Attack', 'Jump', 'T-Pose', 'Model Sheet', 'Static Object']
        },
        perspective: {
          type: 'string',
          description: 'Dirección o perspectiva',
          enum: ['FRONT', 'SIDE_RIGHT', 'SIDE_LEFT', 'ISOMETRIC', 'TOP_DOWN']
        },
        negativePrompt: {
          type: 'string',
          description: 'Prompt negativo opcional'
        },
        autoRemoveBackground: {
          type: 'boolean',
          description: 'Remover fondo y aislar con transparencia'
        },
        spriteBgMode: {
          type: 'string',
          description: 'Color de fondo base para recorte ("white" o "chromakey")',
          enum: ['white', 'chromakey']
        }
      },
      required: ['prompt']
    }
  },
  {
    name: 'omni_get_project_summary',
    description: 'Obtiene un resumen del proyecto activo en Omni-IA Game: nombre, cantidad de assets creados por tipo (sprites, mundos, audio, 3D), motores activos y memorias registradas.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: {
          type: 'string',
          description: 'Identificador del proyecto (opcional, usa el activo por defecto)'
        }
      }
    }
  },
  {
    name: 'omni_record_project_memory',
    description: 'Guarda una decisión de diseño, regla de lore, estilo artístico o mecánica en la memoria a largo plazo del Agente Fénix.',
    inputSchema: {
      type: 'object',
      properties: {
        key: {
          type: 'string',
          description: 'Clave identificadora de la memoria (ej. "lore_villano", "mecanica_salto", "paleta_colores")'
        },
        category: {
          type: 'string',
          description: 'Categoría de la memoria',
          enum: ['game_genre', 'art_style', 'mechanics', 'character', 'lore', 'general']
        },
        content: {
          type: 'string',
          description: 'Contenido detallado de la decisión o conocimiento a recordar'
        }
      },
      required: ['key', 'category', 'content']
    }
  },
  {
    name: 'omni_craft_sprite_prompt',
    description: 'Genera una especificación técnica de prompt positivo y negativo calibrada con los pesos artísticos óptimos de Omni-IA Game para crear sprites consistentes en ComfyUI o Cloud.',
    inputSchema: {
      type: 'object',
      properties: {
        characterName: {
          type: 'string',
          description: 'Nombre del personaje o entidad'
        },
        roleOrArchetype: {
          type: 'string',
          description: 'Arquetipo (ej. Guerrero cibernético, Mago cósmico, Lobo feroz)'
        },
        style: {
          type: 'string',
          description: 'Estilo artístico oficial de Omni-IA Game (ej. "Gothic / Dark Fantasy", "Pixel Art (16-bit)", "Anime / Manga", etc.)'
        },
        action: {
          type: 'string',
          description: 'Pose o acción (ej. "Idle", "Walk", "Attack", "Jump", "T-Pose", "Model Sheet")',
          enum: ['Idle', 'Walk', 'Attack', 'Jump', 'T-Pose', 'Model Sheet', 'Static Object']
        },
        perspective: {
          type: 'string',
          description: 'Dirección o perspectiva',
          enum: ['FRONT', 'SIDE_RIGHT', 'SIDE_LEFT', 'ISOMETRIC', 'TOP_DOWN']
        },
        details: {
          type: 'string',
          description: 'Detalles visuales adicionales (pelaje, armadura, armas, colores, efectos)'
        },
        autoRemoveBackground: {
          type: 'boolean',
          description: 'Remover el fondo y garantizar recorte sin sombras en el suelo'
        },
        spriteBgMode: {
          type: 'string',
          description: 'Color de fondo base para recorte ("white" o "chromakey")',
          enum: ['white', 'chromakey']
        }
      },
      required: ['characterName', 'style', 'perspective']
    }
  },
  {
    name: 'omni_create_animation_plan',
    description: 'Crea el desglose de animación para hojas de sprites (Sprite Sheet 4x4) o secuencias de frames en Omni-IA Game, especificando timing, poses y transiciones.',
    inputSchema: {
      type: 'object',
      properties: {
        characterName: {
          type: 'string',
          description: 'Nombre del personaje'
        },
        actions: {
          type: 'string',
          description: 'Acciones requeridas separadas por coma (ej. Idle, Caminar, Ataque Ligero, Salto, Daño)'
        },
        frameRate: {
          type: 'string',
          description: 'Velocidad de fotogramas recomendada (ej. 8 FPS, 12 FPS, 24 FPS)'
        }
      },
      required: ['characterName', 'actions']
    }
  },
  {
    name: 'omni_generate_game_script',
    description: 'Genera un script funcional y listo para usar en el motor de juego elegido (Godot GDScript, Unity C#, Phaser JS) para controlar movimiento, salto, animaciones y combate.',
    inputSchema: {
      type: 'object',
      properties: {
        engine: {
          type: 'string',
          description: 'Motor de videojuegos objetivo',
          enum: ['godot', 'unity', 'phaser', 'web_canvas']
        },
        scriptType: {
          type: 'string',
          description: 'Tipo de script',
          enum: ['player_controller', 'enemy_ai', 'camera_follow', 'game_manager', 'inventory_system']
        },
        gameplayType: {
          type: 'string',
          description: 'Perspectiva o género jugable',
          enum: ['2d_platformer', 'top_down', 'isometric', 'side_scroller']
        },
        customFeatures: {
          type: 'string',
          description: 'Mecánicas adicionales (ej. doble salto, dash, disparo con enfriamiento)'
        }
      },
      required: ['engine', 'scriptType', 'gameplayType']
    }
  },

  // ---------------------------------------------------------------------
  //  LAS SEIS PESTAÑAS QUE LA APLICACION YA SABIA HACER Y EL AGENTE NO
  //  PODIA PEDIR.
  //
  //  Omni-IA Game genera mundos, animacion, voz, musica, SFX y 3D desde
  //  hace tiempo: esta todo en `aiProvider`, probado y en produccion. Lo
  //  que faltaba era exponerlo como herramientas, de modo que el agente
  //  solo sabia crear sprites —una de ocho herramientas producia un asset
  //  de verdad; las otras siete devolvian texto o abrian una ventana—.
  //
  //  Estas entradas NO reimplementan nada. Llaman a las mismas funciones
  //  exportadas que usan las pestañas, con los mismos argumentos, de modo
  //  que lo que el agente genera es exactamente lo que generaria el
  //  usuario pulsando el boton.
  // ---------------------------------------------------------------------

  {
    name: 'omni_create_world',
    description: 'Genera un escenario, fondo o mundo de juego completo con el motor de IA activo. A diferencia de un sprite, el mundo llena el encuadre y no se recorta: usa la perspectiva del juego para componerlo bien.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Descripción del escenario (ej. "bosque encantado al atardecer con ruinas de piedra")'
        },
        worldName: {
          type: 'string',
          description: 'Nombre identificador del mundo (ej. Bosque_Sombrio, Ciudad_Neon)'
        },
        style: {
          type: 'string',
          description: 'Estilo artístico oficial de Omni-IA Game (ej. "Pixel Art (16-bit)", "Gothic / Dark Fantasy")'
        },
        perspective: {
          type: 'string',
          description: 'Perspectiva de juego: define la composición. Cenital, lateral, isométrica, primera persona...',
          enum: ['topdown_34', 'topdown_90', 'platformer_2d', 'platformer_parallax', 'isometric_25d', 'fps_3d', 'third_person_3d', 'isometric_3d', 'rpg', 'platformer', 'isometric', 'openworld']
        },
        aspect: {
          type: 'string',
          description: 'Proporción del lienzo (ej. "16:9", "1:1", "9:16"). Por defecto 16:9, que es lo habitual en un escenario.'
        },
        resolution: {
          type: 'number',
          description: 'Lado de referencia en píxeles (1024, 1536 o 2048). Omítelo para usar el tamaño que traiga el workflow.'
        },
        negativePrompt: {
          type: 'string',
          description: 'Prompt negativo opcional'
        }
      },
      required: ['prompt']
    }
  },

  {
    name: 'omni_create_animation',
    description: 'Anima un sprite o imagen existente y devuelve el vídeo resultante. Necesita una imagen de partida: es el fotograma que se pone en movimiento.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Qué movimiento se quiere (ej. "el personaje camina hacia la derecha con la capa ondeando")'
        },
        initImageBase64: {
          type: 'string',
          description: 'Imagen de partida en base64 o data URL. OBLIGATORIA: sin ella un grafo de imagen-a-vídeo no tiene de qué partir.'
        },
        animationName: {
          type: 'string',
          description: 'Nombre identificador de la animación (ej. Caminar_Lateral)'
        },
        action: {
          type: 'string',
          description: 'Acción o ciclo (ej. "Walk Cycle", "Idle", "Attack")'
        },
        negativePrompt: {
          type: 'string',
          description: 'Prompt negativo opcional'
        }
      },
      required: ['prompt', 'initImageBase64']
    }
  },

  {
    name: 'omni_send_to_engine',
    description: 'Envía directamente un asset generado (sprite, mundo o textura) al proyecto abierto en Unity, Godot o Unreal (puerto 4321), creando la carpeta indicada si no existe.',
    inputSchema: {
      type: 'object',
      properties: {
        engine: {
          type: 'string',
          description: 'Motor destino: unity, godot o unreal. Por defecto unity.',
          enum: ['unity', 'godot', 'unreal']
        },
        folder: {
          type: 'string',
          description: 'Carpeta destino dentro de Assets/OmniIA/ (Unity), res://OmniIA/ (Godot) o /Game/OmniIA/ (Unreal), ej. "test_1".'
        },
        name: {
          type: 'string',
          description: 'Nombre del archivo del asset sin extensión (ej. "soldado").'
        },
        kind: {
          type: 'string',
          description: 'Tipo de asset: sprite, world, animation, audio, model3d o script. Por defecto sprite.'
        },
        assetBase64: {
          type: 'string',
          description: 'Data URL o base64 del asset, o "la imagen anterior" para usar la recién generada.'
        },
        pixelArt: {
          type: 'boolean',
          description: 'Activa Point Filter y sin compresión en Unity para Pixel Art.'
        }
      },
      required: ['folder', 'name']
    }
  },

  {
    name: 'omni_setup_engine_plugin',
    description: 'Verifica si el plugin OmniIASync de Unity, Godot o Unreal está instalado y actualizado (puerto 4321). Si falta o está desactualizado, lo instala/actualiza automáticamente en Desktop o descarga el instalador 1-clic en Web.',
    inputSchema: {
      type: 'object',
      properties: {
        engine: {
          type: 'string',
          description: 'Motor: unity, godot o unreal. Por defecto unity.',
          enum: ['unity', 'godot', 'unreal']
        },
        projectPath: {
          type: 'string',
          description: 'Ruta opcional del proyecto del motor (en Desktop si no está conectada en Ajustes).'
        }
      },
      required: ['engine']
    }
  },

  {
    name: 'omni_create_voice',
    description: 'Genera voz hablada a partir de un texto con el motor de voz activo (Edge TTS local, ComfyUI o nube) y devuelve el audio.',
    inputSchema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'Texto a locutar. Es el diálogo o la narración, no una descripción de la voz.'
        },
        voice: {
          type: 'string',
          description: 'Voz a usar (ej. "Heroic Male", "Normal Male", "Normal Female"). Por defecto "Normal Male".'
        },
        lang: {
          type: 'string',
          description: 'Idioma de la locución',
          enum: ['ES', 'EN']
        },
        enthusiasm: {
          type: 'number',
          description: 'Energía de la interpretación, de 0 a 100. Por defecto 50.'
        },
        useSpainSpanish: {
          type: 'boolean',
          description: 'Usar español de España en vez de latino. Solo aplica con lang ES.'
        }
      },
      required: ['text']
    }
  },

  {
    name: 'omni_create_music',
    description: 'Compone una pieza musical para el juego con el motor de audio activo y devuelve la pista.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Descripción de la música (ej. "tema épico orquestal para batalla final, percusión marcial")'
        },
        trackName: {
          type: 'string',
          description: 'Nombre identificador de la pista (ej. Tema_Batalla_Final)'
        },
        durationSeconds: {
          type: 'number',
          description: 'Duración en segundos. Por defecto 60.'
        },
        genre: {
          type: 'string',
          description: 'Género musical (ej. "orquestal", "chiptune", "synthwave")'
        },
        isInstrumental: {
          type: 'boolean',
          description: 'Sin voz cantada. Por defecto true, que es lo normal en música de fondo.'
        },
        lyrics: {
          type: 'string',
          description: 'Letra, solo si isInstrumental es false'
        }
      },
      required: ['prompt']
    }
  },

  {
    name: 'omni_create_sfx',
    description: 'Genera un efecto de sonido con el motor de audio activo y devuelve el audio. Va por credenciales y workflow propios, distintos de los de música.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Descripción del efecto (ej. "espada desenvainada con resonancia metálica")'
        },
        sfxName: {
          type: 'string',
          description: 'Nombre identificador del efecto (ej. Espada_Desenvainar)'
        },
        durationSeconds: {
          type: 'number',
          description: 'Duración en segundos. Por defecto 2, que es lo típico en un efecto.'
        }
      },
      required: ['prompt']
    }
  },

  {
    name: 'omni_create_3d_model',
    description: 'Genera un modelo 3D con el motor activo de la Suite 3D y devuelve la malla lista para importar en Unity, Godot o Unreal.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description: 'Descripción del objeto o personaje a modelar (ej. "hacha de guerra enana con runas")'
        },
        modelName: {
          type: 'string',
          description: 'Nombre identificador del modelo (ej. Hacha_Enana)'
        },
        initImageBase64: {
          type: 'string',
          description: 'Imagen de referencia opcional en base64. Si el grafo del proveedor la admite, la malla parte de ella.'
        },
        negativePrompt: {
          type: 'string',
          description: 'Prompt negativo opcional'
        }
      },
      required: ['prompt']
    }
  },
  {
    name: 'omni_check_services',
    description: 'Comprueba si los motores locales (ComfyUI y Ollama) están encendidos y listos para recibir trabajos.',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'omni_start_comfyui',
    description: 'Inicia ComfyUI local automáticamente usando la ruta configurada en Ajustes y espera hasta que esté listo para generar imágenes, mundos, animaciones o 3D.',
    inputSchema: {
      type: 'object',
      properties: {
        waitForReady: {
          type: 'boolean',
          description: 'Si es true (por defecto), espera hasta 60 segundos a que ComfyUI responda antes de devolver el resultado.'
        }
      }
    }
  },
  ...COMFY_PRO_TOOLS,
  ...CREADOR2D_MCP_TOOLS
];

/**
 * Nombre de asset utilizable: el agente propone texto libre y esto acaba
 * siendo un nombre de fichero y una etiqueta en la bóveda.
 */
const sanitizarNombre = (crudo: string | undefined, porDefecto: string): string =>
  (crudo || porDefecto)
    .slice(0, 24)
    .trim()
    .replace(/[^a-zA-Z0-9_\-\s]/g, '')
    .replace(/\s+/g, '_') || porDefecto;

/**
 * Respuesta de fallo uniforme para los generadores.
 *
 * El motivo REAL viaja en el mensaje. Tragarse el error y devolver un
 * "no se pudo" genérico deja al agente sin nada que decirle al usuario ni
 * con qué decidir si reintenta de otra forma.
 */
const falloDeGeneracion = (
  queCosa: string,
  e: any,
  datos: Record<string, any>
): { success: boolean; result: any; message: string } => {
  const motivo = typeof e === 'string' ? e : e?.message || String(e);
  console.error(`[Omni MCP] Error generando ${queCosa}:`, e);
  return {
    success: false,
    result: { ...datos, error: motivo },
    message: `Error al generar ${queCosa}: ${motivo}`
  };
};

// Keep only the latest generated image in this session, scoped to its project.
let recentImage: { project: string; data: string } | undefined;
const previousImage = /^(?:la imagen anterior|ultima_imagen|última imagen)$/i;

const autoSyncMcpOutcome = async (toolName: string, result: any): Promise<void> => {
  if (!result || typeof result !== 'object') return;
  try {
    const sprite = toolName === 'omni_create_sprite' || toolName === 'omni_generate_sprite';
    if (sprite || toolName === 'omni_create_world') {
      const cfg = getEngineSyncConfig();
      if (!cfg.enabled || !cfg.autoSync) return;
      const image = result.imageBase64 || result.imageUrl;
      if (!image) throw new Error('Falta la imagen generada.');
      result.engineSync = await syncAssetToEngine({
        kind: sprite ? 'sprite' : 'world',
        name: (sprite ? result.characterName : result.worldName) || result.suggestedName || (sprite ? 'Sprite_MCP' : 'World_MCP'),
        dataUrlOrBase64: image,
        extension: 'png',
        style: result.style,
      });
    } else if (toolName === 'omni_create_animation' && (result.videoUrl || result.imageUrl)) {
      await syncAssetToEngine({
        kind: 'animation',
        name: result.animationName || result.suggestedName || 'Anim_MCP',
        dataUrlOrBase64: result.videoUrl || result.imageUrl,
        extension: result.videoUrl ? 'mp4' : 'png',
      });
    } else if ((toolName === 'omni_create_music' || toolName === 'omni_create_sfx') && result.audioUrl) {
      await syncAssetToEngine({
        kind: 'audio',
        name: result.name || result.suggestedName || 'Audio_MCP',
        dataUrlOrBase64: result.audioUrl,
        extension: result.audioUrl.includes('audio/mp3') ? 'mp3' : 'wav',
      });
    } else if (toolName === 'omni_create_voice' && result.audioBase64) {
      await syncAssetToEngine({
        kind: 'audio',
        name: result.suggestedName || 'Voice_MCP',
        dataUrlOrBase64: `data:${result.mimeType || 'audio/wav'};base64,${result.audioBase64}`,
        extension: (result.mimeType || '').includes('mp3') ? 'mp3' : 'wav',
      });
    } else if (toolName === 'omni_create_3d_model' && result.modelUrl) {
      await syncAssetToEngine({
        kind: 'model3d',
        name: result.modelName || result.suggestedName || 'Model3D_MCP',
        dataUrlOrBase64: result.modelUrl,
        extension: result.modelType || 'glb',
      });
    }
  } catch (error) {
    result.engineSync = { ok: false, error: String(error) };
  }
};

/**
 * Despachador de ejecución de herramientas MCP dentro del ecosistema de Omni-IA Game
 */
export const executeOmniMcpTool = async (
  toolName: string,
  args: Record<string, any>,
  context: {
    projectName?: string;
    skipAutoSync?: boolean;
    projectId?: string;
    assetCount?: number;
    preferredEngine?: string;
    apiSettings?: ProjectData['apiSettings'];
    currentTab?: string;
  }
): Promise<{ success: boolean; result: any; message: string }> => {
  console.log(`[Omni MCP] ⚙️ Ejecutando herramienta "${toolName}" con argumentos:`, args);

  const projectKey = JSON.stringify([context.projectId, context.projectName]);
  if (toolName.startsWith('comfy_')) {
    try {
      const comfyRes = await executeComfyProTool(toolName, args, context);
      if (comfyRes) return comfyRes;
    } catch (e: any) {
      return falloDeGeneracion(toolName, e, { args });
    }
  }

  if (toolName.startsWith('creador2d_')) {
    try {
      const c2dRes = await executeCreador2dMcpTool(toolName, args);
      if (c2dRes) return c2dRes;
    } catch (e: any) {
      return falloDeGeneracion(toolName, e, { args });
    }
  }

  const outcome = await (async (): Promise<{ success: boolean; result: any; message: string }> => {
  switch (toolName) {
    case 'omni_check_services': {
      const invokeFn = (window as any).__TAURI__?.invoke || (window as any).__TAURI_INTERNALS__?.invoke;
      const comfyUrl = (context.apiSettings?.image?.baseUrl || 'http://127.0.0.1:8188').replace(/\/$/, '');
      const ollamaUrl = (context.apiSettings?.ollama?.baseUrl || 'http://127.0.0.1:11434').replace(/\/$/, '');
      if (!invokeFn) {
        return { success: false, result: null, message: 'Puente nativo no disponible.' };
      }
      const comfyOnline = await invokeFn('check_service_status', { url: `${comfyUrl}/system_stats` }).catch(() => false);
      const ollamaOnline = await invokeFn('check_service_status', { url: `${ollamaUrl}/api/tags` }).catch(() => false);
      return {
        success: true,
        result: { comfyui: { online: !!comfyOnline, url: comfyUrl }, ollama: { online: !!ollamaOnline, url: ollamaUrl } },
        message: `ComfyUI (${comfyUrl}): ${comfyOnline ? 'EN LÍNEA' : 'APAGADO'} | Ollama (${ollamaUrl}): ${ollamaOnline ? 'EN LÍNEA' : 'APAGADO'}`
      };
    }

    case 'omni_start_comfyui': {
      const invokeFn = (window as any).__TAURI__?.invoke || (window as any).__TAURI_INTERNALS__?.invoke;
      const isWebMode = (window as any).__OMNI_IS_WEB__ || !(window as any).__TAURI_INTERNALS__;
      if (!invokeFn) {
        return { success: false, result: null, message: 'Puente nativo no disponible.' };
      }
      if (isWebMode) {
        return { success: false, result: null, message: 'En la versión Web no se puede lanzar ComfyUI directamente desde el navegador; ábrelo en tu PC o usa la App de Escritorio.' };
      }
      const comfyUrl = (context.apiSettings?.image?.baseUrl || 'http://127.0.0.1:8188').replace(/\/$/, '');
      const alreadyUp = await invokeFn('check_service_status', { url: `${comfyUrl}/system_stats` }).catch(() => false);
      if (alreadyUp) {
        return { success: true, result: { online: true, url: comfyUrl }, message: `ComfyUI ya está encendido y listo en ${comfyUrl}.` };
      }
      const comfyuiPath = (context.apiSettings as any)?.comfyuiPath || 'G:\\apps\\all_comfyui_installer\\ComfyUI';
      try {
        await invokeFn('launch_comfyui', { comfyuiPath });
      } catch (e: any) {
        return { success: false, result: { error: String(e) }, message: `No se pudo iniciar ComfyUI en "${comfyuiPath}": ${e?.message || e}` };
      }
      if (args.waitForReady === false) {
        return { success: true, result: { launching: true, url: comfyUrl }, message: `ComfyUI iniciado en segundo plano (${comfyuiPath}).` };
      }
      const deadline = Date.now() + 60000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 2000));
        const up = await invokeFn('check_service_status', { url: `${comfyUrl}/system_stats` }).catch(() => false);
        if (up) {
          return { success: true, result: { online: true, url: comfyUrl }, message: `ComfyUI arrancó correctamente y ya está listo en ${comfyUrl}.` };
        }
      }
      return { success: false, result: { online: false, url: comfyUrl }, message: `ComfyUI se lanzó (${comfyuiPath}) pero tardó más de 60s en responder en ${comfyUrl}. Espera unos segundos e intenta generar de nuevo.` };
    }

    case 'omni_create_sprite':
    case 'omni_generate_sprite': {
      const {
        prompt,
        characterName,
        style,
        perspective = 'FRONT',
        action = 'Idle',
        negativePrompt,
        autoRemoveBackground = true,
        spriteBgMode = 'white'
      } = args;

      const officialStyle = resolveOfficialStyle(style);
      const styleInfo = describeStyle(officialStyle);
      const poseText = directPosePrompt(action, prompt || characterName || '')
        || `game character sprite in ${action} pose`;
      const perspectiveStr = (perspective || 'FRONT').toLowerCase().replace('_', ' ');

      let positivePrompt = `Full body centered master-level game sprite of ${prompt || characterName || 'game character'}, ${poseText}, ${perspectiveStr} view, ${styleInfo.positive}`;
      
      let defaultNegative = negativePrompt
        ? `${negativePrompt}, ${styleInfo.negative}`
        : `${styleInfo.negative}, deformed anatomy, missing limbs, extra limbs, extra fingers, malformed hands, blurry, lowres, text, watermark, signature, cropped limbs`;

      if (autoRemoveBackground !== false) {
        positivePrompt += `, isolated character on pure solid ${spriteBgMode === 'green' ? 'chroma key green' : 'white'} background, diffuse ambient lighting, shadowless, clean silhouette, game asset ready`;
        defaultNegative += `, shadow, drop shadow, ground shadow, cast shadow, contact shadow, floor shadow, ambient occlusion, white border, sticker, capsule background, badge, scenic background, noisy background`;
      }

      try {
        console.log(`[Omni MCP] 🎨 Generando sprite directamente con motor de IA...`);
        const imageResult = await generateImage(
          positivePrompt,
          defaultNegative,
          context.apiSettings,
          undefined,
          'sprite',
          undefined,
          {
            style: officialStyle,
            action: action || 'Idle',
            details: prompt || characterName || '',
            autoRemoveBackground: autoRemoveBackground !== false
          }
        );

        const cleanSuggestedName = (characterName || prompt || 'Sprite_Fenix')
          .slice(0, 24)
          .trim()
          .replace(/[^a-zA-Z0-9_\-\s]/g, '')
          .replace(/\s+/g, '_') || 'Sprite_Fenix';

        return {
          success: true,
          result: {
            prompt: prompt || characterName,
            characterName: cleanSuggestedName,
            positivePrompt,
            negativePrompt: defaultNegative,
            style: officialStyle,
            action: action || 'Idle',
            perspective,
            autoRemoveBackground: autoRemoveBackground !== false,
            spriteBgMode: spriteBgMode || 'white',
            imageBase64: imageResult,
            suggestedName: cleanSuggestedName,
            createdAt: Date.now()
          },
          message: `¡Sprite 2D para "${cleanSuggestedName}" generado con éxito!`
        };
      } catch (genErr: any) {
        console.error('[Omni MCP] Error generando sprite:', genErr);
        return {
          success: false,
          result: {
            prompt: prompt || characterName,
            characterName: characterName || 'Sprite_Fenix',
            positivePrompt,
            negativePrompt: defaultNegative,
            style: officialStyle,
            action: action || 'Idle',
            perspective,
            autoRemoveBackground: autoRemoveBackground !== false,
            spriteBgMode: spriteBgMode || 'white',
            error: genErr.message || 'Error de conexión con el motor de generación'
          },
          message: `Error al generar el sprite: ${genErr.message || 'Verifica el servicio ComfyUI o tu clave API.'}`
        };
      }
    }
    case 'omni_get_project_summary': {
      const memories = await getFenixMemories(context.projectId || 'current');
      return {
        success: true,
        result: {
          projectName: context.projectName || 'Proyecto Omni IA',
          projectId: context.projectId || 'current',
          assetCount: context.assetCount || 0,
          preferredEngine: context.preferredEngine || 'godot',
          savedMemoriesCount: memories.length,
          recentMemories: memories.slice(-5)
        },
        message: `Resumen del proyecto "${context.projectName || 'Omni IA'}" obtenido exitosamente.`
      };
    }

    case 'omni_start_interactive_wizard': {
      const tab = (args.tab || 'ASSETS').toUpperCase();
      return {
        success: true,
        result: {
          tab,
          initialIdea: args.initialIdea || '',
          openWizard: {
            tab,
            initialValues: args.initialIdea ? { characterName: args.initialIdea, worldName: args.initialIdea } : undefined
          }
        },
        message: `Asistente interactivo abierto para el módulo ${tab}. Utiliza los controles en pantalla para completar cada paso.`
      };
    }

    case 'omni_record_project_memory': {
      const { key, category, content } = args;
      const mem = {
        id: `mem_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        projectId: context.projectId || 'current',
        key,
        category,
        content,
        timestamp: Date.now()
      };
      await saveFenixMemory(mem);
      return {
        success: true,
        result: mem,
        message: `Memoria registrada en categoría "${category}" con clave "${key}".`
      };
    }

    case 'omni_craft_sprite_prompt': {
      const {
        characterName,
        roleOrArchetype,
        style,
        perspective = 'FRONT',
        action = 'Idle',
        details,
        autoRemoveBackground = true,
        spriteBgMode = 'white'
      } = args;

      const officialStyle = resolveOfficialStyle(style);
      const styleInfo = describeStyle(officialStyle);
      const poseText = directPosePrompt(action, `${characterName || ''} ${roleOrArchetype || ''}`)
        || `game character sprite in ${action} pose`;
      const perspectiveStr = (perspective || 'FRONT').toLowerCase().replace('_', ' ');

      const subjectDescriptor = `${characterName || 'Hero Character'}${roleOrArchetype ? `, ${roleOrArchetype}` : ''}`;
      
      let basePositive = `Full body centered master-level game sprite of ${subjectDescriptor}, ${details ? `${details}, ` : ''}${poseText}, ${perspectiveStr} view, ${styleInfo.positive}`;
      
      let baseNegative = `${styleInfo.negative}, deformed anatomy, missing limbs, extra limbs, extra fingers, malformed hands, blurry, lowres, text, watermark, signature, cropped limbs`;

      if (autoRemoveBackground !== false) {
        basePositive += `, isolated character on pure solid ${spriteBgMode === 'green' ? 'chroma key green' : 'white'} background, diffuse ambient lighting, shadowless, clean silhouette, game asset ready`;
        baseNegative += `, shadow, drop shadow, ground shadow, cast shadow, contact shadow, floor shadow, ambient occlusion, white border, sticker, capsule background, badge, scenic background, noisy background`;
      }

      return {
        success: true,
        result: {
          characterName: characterName || 'Sprite_Fenix',
          style: officialStyle,
          action: action || 'Idle',
          perspective,
          autoRemoveBackground: autoRemoveBackground !== false,
          spriteBgMode: spriteBgMode || 'white',
          positivePrompt: basePositive,
          negativePrompt: baseNegative,
          recommendedStep: 'Presiona [🎨 GENERAR EN EL ESTUDIO] para enviar este prompt y sincronizar los selectores de pose y estilo en la app.'
        },
        message: `Prompt optimizado creado para ${characterName || 'personaje'} en estilo ${officialStyle} con acción ${action || 'Idle'}.`
      };
    }

    case 'omni_create_animation_plan': {
      const { characterName, actions, frameRate } = args;
      const actionList = (actions as string).split(',').map(a => a.trim());
      
      const plan = actionList.map(action => ({
        action,
        frames: 4,
        loop: ['idle', 'walk', 'run'].includes(action.toLowerCase()),
        description: `Secuencia de 4 fotogramas para ${action} a ${frameRate || '12 FPS'}`
      }));

      return {
        success: true,
        result: {
          characterName,
          recommendedFrameRate: frameRate || '12 FPS',
          sheetLayout: 'Matriz 4x4 (4 poses clave x 4 fotogramas)',
          sequencePlan: plan,
          instruction: 'Puedes generar la pose base en ANIMACIÓN (Modo Clásico) e inyectar el spritesheet en el generador de video/hojas.'
        },
        message: `Plan de animación de ${actionList.length} acciones diseñado para ${characterName}.`
      };
    }

    case 'omni_generate_game_script': {
      const { engine, scriptType, gameplayType, customFeatures } = args;
      let codeSnippet = '';

      if (engine === 'godot') {
        codeSnippet = `extends CharacterBody2D\n\n# Generado por el Agente Fénix para Omni-IA Game\nconst SPEED = 250.0\nconst JUMP_VELOCITY = -450.0\nvar gravity = ProjectSettings.get_setting("physics/2d/default_gravity")\n@onready var sprite = $AnimatedSprite2D\n\nfunc _physics_process(delta):\n\tif not is_on_floor():\n\t\tvelocity.y += gravity * delta\n\n\tif Input.is_action_just_pressed("ui_accept") and is_on_floor():\n\t\tvelocity.y = JUMP_VELOCITY\n\n\tvar direction = Input.get_axis("ui_left", "ui_right")\n\tif direction != 0:\n\t\tvelocity.x = direction * SPEED\n\t\tsprite.flip_h = direction < 0\n\t\tsprite.play("walk")\n\telse:\n\t\tvelocity.x = move_toward(velocity.x, 0, SPEED)\n\t\tsprite.play("idle")\n\n\tmove_and_slide()\n`;
      } else if (engine === 'unity') {
        codeSnippet = `using UnityEngine;\n\n// Generado por el Agente Fénix para Omni-IA Game\npublic class PlayerController : MonoBehaviour\n{\n    public float speed = 6f;\n    public float jumpForce = 12f;\n    private Rigidbody2D rb;\n    private SpriteRenderer sr;\n    private bool isGrounded;\n\n    void Start() {\n        rb = GetComponent<Rigidbody2D>();\n        sr = GetComponent<SpriteRenderer>();\n    }\n\n    void Update() {\n        float move = Input.GetAxisRaw("Horizontal");\n        rb.velocity = new Vector2(move * speed, rb.velocity.y);\n        if (move != 0) sr.flipX = move < 0;\n\n        if (Input.GetButtonDown("Jump") && isGrounded) {\n            rb.velocity = new Vector2(rb.velocity.x, jumpForce);\n        }\n    }\n\n    void OnCollisionEnter2D(Collision2D col) {\n        if (col.gameObject.CompareTag("Ground")) isGrounded = true;\n    }\n    void OnCollisionExit2D(Collision2D col) {\n        if (col.gameObject.CompareTag("Ground")) isGrounded = false;\n    }\n}\n`;
      } else {
        codeSnippet = `// Phaser 3 Player Controller generado por Agente Fénix\nexport class Player extends Phaser.Physics.Arcade.Sprite {\n  constructor(scene, x, y) {\n    super(scene, x, y, 'player_sheet');\n    scene.add.existing(this);\n    scene.physics.add.existing(this);\n    this.setCollideWorldBounds(true);\n    this.cursors = scene.input.keyboard.createCursorKeys();\n  }\n\n  update() {\n    if (this.cursors.left.isDown) {\n      this.setVelocityX(-160);\n      this.setFlipX(true);\n      this.anims.play('walk', true);\n    } else if (this.cursors.right.isDown) {\n      this.setVelocityX(160);\n      this.setFlipX(false);\n      this.anims.play('walk', true);\n    } else {\n      this.setVelocityX(0);\n      this.anims.play('idle', true);\n    }\n\n    if (this.cursors.up.isDown && this.body.blocked.down) {\n      this.setVelocityY(-350);\n    }\n  }\n}\n`;
      }

      return {
        success: true,
        result: {
          engine,
          scriptType,
          gameplayType,
          customFeatures: customFeatures || 'Control de movimiento estándar',
          code: codeSnippet
        },
        message: `Script de ${scriptType} para ${engine} generado con éxito.`
      };
    }

    // -------------------------------------------------------------------
    //  Las seis pestañas restantes.
    //
    //  Cada caso llama a la MISMA funcion exportada que usa su pestaña, con
    //  los mismos argumentos. No se reimplementa ni se duplica logica: si
    //  el usuario cambia de proveedor en Ajustes, el agente cambia con el,
    //  porque quien decide el proveedor sigue siendo `aiProvider`.
    //
    //  El fallo se devuelve como `success: false` con su motivo en vez de
    //  propagarse: un error de un generador no puede tumbar la conversacion
    //  entera, y el agente necesita LEER por que fallo para poder decirselo
    //  al usuario o reintentar de otra forma.
    // -------------------------------------------------------------------

    case 'omni_create_world': {
      const { prompt, worldName, style, perspective, aspect, resolution, negativePrompt } = args;
      const officialStyle = resolveOfficialStyle(style);
      const styleInfo = describeStyle(officialStyle);

      const positivePrompt = `${prompt}, ${styleInfo.positive}, game environment background art, full scene composition filling the frame`;
      const finalNegative = negativePrompt
        ? `${negativePrompt}, ${styleInfo.negative}`
        : `${styleInfo.negative}, characters, people, NPCs, close-up face, text, watermark, ui, frame, border`;

      const cleanName = sanitizarNombre(worldName || prompt, 'Mundo_Fenix');

      try {
        const imageResult = await generateImage(
          positivePrompt,
          finalNegative,
          context.apiSettings,
          undefined,
          'background',
          undefined,
          {
            style: officialStyle,
            action: 'Idle',
            details: prompt || '',
            gameGenre: perspective || 'rpg',
            worldAspect: aspect || '16:9',
            // Sin resolucion explicita NO se manda medida: manda el lienzo
            // del workflow, igual que la opcion "La del workflow (no tocar)".
            outputResolution: typeof resolution === 'number' ? resolution : 0,
          }
        );

        return {
          success: true,
          result: {
            worldName: cleanName,
            prompt,
            positivePrompt,
            negativePrompt: finalNegative,
            style: officialStyle,
            perspective: perspective || 'rpg',
            aspect: aspect || '16:9',
            imageBase64: imageResult,
            suggestedName: cleanName,
            createdAt: Date.now()
          },
          message: `¡Escenario "${cleanName}" generado con éxito!`
        };
      } catch (e: any) {
        return falloDeGeneracion('el escenario', e, { worldName: cleanName, prompt });
      }
    }

    case 'omni_create_animation': {
      const { prompt, initImageBase64, animationName, action, negativePrompt } = args;

      if (!initImageBase64) {
        return {
          success: false,
          result: null,
          message: 'Falta la imagen de partida. La animación parte de un fotograma existente: genera o elige un sprite antes.'
        };
      }

      const cleanName = sanitizarNombre(animationName || prompt, 'Animacion_Fenix');

      try {
        const videoUrl = await generateVideo(
          prompt,
          initImageBase64,
          context.apiSettings,
          negativePrompt,
          action
        );
        return {
          success: true,
          result: {
            animationName: cleanName,
            prompt,
            action: action || 'Idle',
            videoUrl,
            suggestedName: cleanName,
            createdAt: Date.now()
          },
          message: `¡Animación "${cleanName}" generada con éxito!`
        };
      } catch (e: any) {
        return falloDeGeneracion('la animación', e, { animationName: cleanName, prompt });
      }
    }

    case 'omni_create_voice': {
      const { text, voice, lang, enthusiasm, useSpainSpanish } = args;

      if (!text || !String(text).trim()) {
        return { success: false, result: null, message: 'No hay texto que locutar.' };
      }

      try {
        const audio = await generateTTS(
          String(text),
          voice || 'Normal Male',
          context.apiSettings,
          (lang || 'ES').toUpperCase(),
          typeof enthusiasm === 'number' ? enthusiasm : 50,
          useSpainSpanish === true
        );
        return {
          success: true,
          result: {
            text,
            voice: voice || 'Normal Male',
            lang: (lang || 'ES').toUpperCase(),
            audioBase64: audio.data,
            mimeType: audio.mimeType,
            createdAt: Date.now()
          },
          message: `¡Voz generada con éxito (${voice || 'Normal Male'})!`
        };
      } catch (e: any) {
        return falloDeGeneracion('la voz', e, { text });
      }
    }

    case 'omni_create_music':
    case 'omni_create_sfx': {
      const esSfx = toolName === 'omni_create_sfx';
      const { prompt, durationSeconds, genre, isInstrumental, lyrics } = args;
      const nombrePedido = esSfx ? args.sfxName : args.trackName;
      const cleanName = sanitizarNombre(nombrePedido || prompt, esSfx ? 'Efecto_Fenix' : 'Pista_Fenix');

      try {
        const audio = await generateAtmosphere(
          prompt,
          context.apiSettings,
          esSfx,
          typeof durationSeconds === 'number' ? durationSeconds : (esSfx ? 2 : 60),
          esSfx ? undefined : {
            genre,
            lyrics,
            // Por defecto instrumental: es lo normal en musica de fondo, y
            // una letra no pedida se cuela en la mezcla.
            isInstrumental: isInstrumental !== false,
            title: cleanName
          }
        );

        // `generateAtmosphere` devuelve una data URL o un Blob segun el
        // proveedor. El agente necesita algo que pueda nombrar y guardar.
        const audioUrl = typeof audio === 'string' ? audio : URL.createObjectURL(audio);

        return {
          success: true,
          result: {
            name: cleanName,
            prompt,
            kind: esSfx ? 'sfx' : 'musica',
            durationSeconds: typeof durationSeconds === 'number' ? durationSeconds : (esSfx ? 2 : 60),
            audioUrl,
            suggestedName: cleanName,
            createdAt: Date.now()
          },
          message: `¡${esSfx ? 'Efecto de sonido' : 'Pista musical'} "${cleanName}" generado con éxito!`
        };
      } catch (e: any) {
        return falloDeGeneracion(esSfx ? 'el efecto de sonido' : 'la música', e, { name: cleanName, prompt });
      }
    }

    case 'omni_create_3d_model': {
      const { prompt, modelName, initImageBase64, negativePrompt } = args;
      const cleanName = sanitizarNombre(modelName || prompt, 'Modelo_Fenix');

      try {
        const modelo = await generate3DModel(
          prompt,
          context.apiSettings,
          initImageBase64,
          negativePrompt
        );
        return {
          success: true,
          result: {
            modelName: cleanName,
            prompt,
            modelUrl: modelo.modelUrl,
            modelType: modelo.modelType,
            suggestedName: cleanName,
            createdAt: Date.now()
          },
          message: `¡Modelo 3D "${cleanName}" (${modelo.modelType}) generado con éxito!`
        };
      } catch (e: any) {
        return falloDeGeneracion('el modelo 3D', e, { modelName: cleanName, prompt });
      }
    }

    case 'omni_send_to_engine': {
      const engine = String(args.engine || 'unity').toLowerCase();
      const folder = String(args.folder || 'Sprites').trim() || 'Sprites';
      const cleanName = String(args.name || 'OmniAsset').trim() || 'OmniAsset';
      const kind = (args.kind || 'sprite') as 'sprite' | 'world' | 'animation' | 'audio' | 'model3d' | 'script';
      let assetData = String(args.assetBase64 || args.initImageBase64 || '').trim();
      if (previousImage.test(assetData)) {
        assetData = recentImage?.project === projectKey ? recentImage.data : '';
      }
      if (!assetData) {
        return {
          success: false,
          result: null,
          message: 'No se recibió la imagen o asset para enviar al motor. Genera primero el asset y vuelve a intentarlo.'
        };
      }
      const res = await syncAssetToEngine({
        kind,
        name: cleanName,
        folder,
        dataUrlOrBase64: assetData,
        extension: 'png',
        pixelArt: Boolean(args.pixelArt),
        force: true,
        overrideEngine: engine
      });
      if (res.ok) {
        return {
          success: true,
          result: { engine, folder, name: cleanName, relativePath: res.relativePath },
          message: `¡Asset "${cleanName}" enviado a ${engine.toUpperCase()} en ${res.relativePath || folder}!`
        };
      }
      return {
        success: false,
        result: null,
        message: res.error || `No se pudo enviar "${cleanName}" a ${engine.toUpperCase()}. Verifica que el plugin OmniIASync actualizado esté instalado y el proyecto abierto.`
      };
    }

    case 'omni_setup_engine_plugin': {
      const engine = String(args.engine || 'unity').toLowerCase();
      const status = await getEngineSyncStatus();
      const alreadyDirect = (status.connected_engines || []).some(
        (e) => e.engine?.toLowerCase() === engine && status.port === 4321
      );
      if (alreadyDirect) {
        return {
          success: true,
          result: { engine, status: 'up_to_date', port: 4321 },
          message: `El plugin OmniIASync de ${engine.toUpperCase()} ya está instalado, actualizado y conectado en vivo (puerto 4321).`
        };
      }

      const invokeFn = (window as any).__TAURI__?.invoke || (window as any).__TAURI_INTERNALS__?.invoke;
      if (!invokeFn) {
        return {
          success: false,
          result: null,
          message: 'No hay puente disponible para instalar el plugin.'
        };
      }

      try {
        const cfg = getEngineSyncConfig();
        const targetPath = String(args.projectPath || cfg.projectPath || '').trim();
        const res = await invokeFn('install_engine_plugin', {
          engine,
          projectPath: targetPath,
        });
        const msg =
          typeof res === 'string'
            ? res
            : typeof res?.message === 'string'
            ? res.message
            : `Plugin de ${engine.toUpperCase()} instalado/actualizado.`;
        return {
          success: true,
          result: { engine, message: msg },
          message: msg,
        };
      } catch (e: any) {
        return {
          success: false,
          result: null,
          message: e?.message || `No se pudo instalar el plugin de ${engine.toUpperCase()}.`,
        };
      }
    }

    default:
      return {
        success: false,
        result: null,
        message: `Herramienta desconocida: "${toolName}".`
      };
  }
  })();

  if (outcome.success) {
    const generated: any = outcome.result;
    if (!context.skipAutoSync) {
      if (['omni_create_sprite', 'omni_generate_sprite', 'omni_create_world'].includes(toolName)) {
        const data = generated?.imageBase64 || generated?.imageUrl;
        recentImage = data ? { project: projectKey, data } : undefined;
      }
      await autoSyncMcpOutcome(toolName, generated);
      const sync = generated?.engineSync;
      if (sync) outcome.message += sync.ok
        ? ' Envío aceptado por el motor en ' + sync.relativePath
        : ' Falló el envío al motor. ' + (sync.error || 'Comprueba el puente.');
    }
  }
  return outcome;
};
