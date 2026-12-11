/**
 * ---------------------------------------------------------------------------
 *  Esquemas y Directivas del Wizard Interactivo Multimodal (constants/wizardSchemas.ts)
 * ---------------------------------------------------------------------------
 *  Define los pasos interactivos, campos nativos de formulario (inputs,
 *  textareas, números, selects categorizados, píldoras y switches) y
 *  compiladores de prompts oficiales para todos los módulos de Omni-IA Game:
 *  - ASSETS: Sprites y Personajes 2D
 *  - MUNDOS: Escenarios IA, Wang Tiles y Fondos Parallax
 *  - CREADOR2D: Mundos editables por bloques y chunks (WorldForge 2D)
 *  - ANIMACION: Hojas de Sprites y Animación Fluida
 *  - NARRATIVA: Documentos GDD, Lore y Diálogos + Mezclador de Voz
 *  - NPCS: Comportamiento, Arquetipos, Confianza y Voces
 *  - SCRIPTS: Código para Unity, Godot, Unreal, JSON
 *  - AUDIO: Música, Efectos SFX y Ambientes / Soundscapes
 *  - SUITE3D: Modelado, Texturizado, Rigging y Animación 3D
 * ---------------------------------------------------------------------------
 */

import { ACTIONS, ANIMATION_TYPES } from '../constants';
import {
  COMPOSITION_OPTIONS,
  PERSPECTIVE_LABEL,
  describeStyle,
  describeDensity,
  describePerspective,
} from './promptDirectives';
import { directPosePrompt } from './poseDirectives';
import { ASPECT_OPTIONS } from './imageSizing';
import { REMBG_MODELS } from '../services/workflowRembg';
import { BIOMES, WORLD_TYPE_LABEL, type WorldType } from '../modules/creador2d/types';

export type WizardTabType =
  | 'ASSETS'
  | 'MUNDOS'
  | 'CREADOR2D'
  | 'ANIMACION'
  | 'NARRATIVA'
  | 'NPCS'
  | 'SCRIPTS'
  | 'AUDIO'
  | 'SUITE3D';

export interface WizardOption {
  value: string;
  label: string;
  description?: string;
  icon?: string;
  badge?: string;
}

export interface WizardOptionCategory {
  category: string;
  options: WizardOption[];
}

export type WizardFieldType =
  | 'text-suggest'
  | 'textarea'
  | 'number'
  | 'select-categories'
  | 'radio-pills'
  | 'switch';

export interface WizardStepDefinition {
  id: string;
  title: string;
  subtitle: string;
  fieldType: WizardFieldType;
  placeholder?: string;
  suggestions?: string[];
  options?: WizardOption[];
  categories?: WizardOptionCategory[];
  switchLabels?: { on: string; off: string };
  switchDescriptions?: { on?: string; off?: string };
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: any;
  showIf?: (values: Record<string, any>) => boolean;
}

export interface WizardTabSchema {
  tab: WizardTabType;
  tabLabel: string;
  title: string;
  description: string;
  icon: string;
  steps: WizardStepDefinition[];
}

/** Catálogo categorizado oficial de los 22 estilos artísticos para ASSETS, MUNDOS y ANIMACIÓN */
export const ART_STYLE_CATEGORIES: WizardOptionCategory[] = [
  {
    category: 'Pixel Art',
    options: [
      { value: 'Pixel Art (8-bit)', label: 'Pixel Art (8-bit)', description: 'Estética retro NES/GameBoy, paleta restringida' },
      { value: 'Pixel Art (16-bit)', label: 'Pixel Art (16-bit)', description: 'Estilo SNES/Genesis, rico sombreado y dithering' },
      { value: 'Pixel Art (HD)', label: 'Pixel Art (HD)', description: 'Alta resolución pixelada, detallado y moderno' },
    ],
  },
  {
    category: 'Render / Estética 3D (en Assets 2D)',
    options: [
      { value: 'Low Poly 3D', label: 'Low Poly 3D', description: 'Faceteado geométrico plano, estilo indie 3D renderizado' },
      { value: 'Realistic 3D (PBR)', label: 'Realistic 3D (PBR)', description: 'Texturas PBR con oclusión y relieve, acabado pre-render' },
      { value: 'Retro Low-Res 3D (PS1)', label: 'Retro Low-Res PS1', description: 'Nostalgia PlayStation 1, texturas afines y polígonos crudos' },
      { value: 'Voxel Art', label: 'Voxel Art', description: 'Construcción basada en bloques 3D volumétricos' },
      { value: 'Pre-rendered Sprites', label: 'Pre-rendered Sprites', description: 'Estilo Donkey Kong Country / Diablo 2' },
      { value: '2.5D Style', label: '2.5D Style', description: 'Perspectiva con profundidad aparente y capas 2.5D' },
    ],
  },
  {
    category: 'Ilustración & Dibujo',
    options: [
      { value: 'Cartoon / Cel Shaded', label: 'Cartoon / Cel Shaded', description: 'Bordes limpios entintados y colores planos brillantes' },
      { value: 'Flat Vector', label: 'Flat Vector', description: 'Formas vectoriales nítidas, estilo contemporáneo' },
      { value: 'Digital Painting', label: 'Digital Painting', description: 'Pintura digital rica en pinceladas e iluminación suave' },
      { value: 'Watercolor', label: 'Watercolor', description: 'Acuarela tradicional con veladuras y transparencias' },
      { value: 'Hand-drawn / Line Art', label: 'Hand-drawn / Line Art', description: 'Trazos a mano alzada y boceto orgánico' },
      { value: 'Chibi / SD', label: 'Chibi / SD', description: 'Proporciones super-deformed adorables y expresivas' },
      { value: 'Silhouette Art', label: 'Silhouette Art', description: 'Siluetas de alto contraste y sombras dramáticas' },
      { value: 'Stylized / Soft Shading', label: 'Stylized / Soft Shading', description: 'Degradados suaves y estética pulida de videojuego' },
      { value: 'Stylized Realism', label: 'Stylized Realism', description: 'Anatomía proporcionada con estilizado artístico' },
    ],
  },
  {
    category: 'Temáticos & Perspectiva',
    options: [
      { value: 'Gothic / Dark Fantasy', label: 'Gothic / Dark Fantasy', description: 'Atmósfera lúgubre, tonos oscuros y niebla siniestra' },
      { value: 'Colorful Fantasy', label: 'Colorful Fantasy', description: 'Fantasía vibrante, saturada y mágica' },
      { value: 'Top-down', label: 'Top-down', description: 'Vista cenital optimizada para mazmorras y RPGs' },
      { value: 'Minimalist UI/UX', label: 'Minimalist UI/UX', description: 'Iconografía limpia para botones, cartas e interfaz' },
    ],
  },
];

const ASPECT_WIZARD_OPTIONS: WizardOption[] = ASPECT_OPTIONS.map((a) => ({
  value: a.key,
  label: a.label,
}));

const REMBG_WIZARD_OPTIONS: WizardOption[] = REMBG_MODELS.map((m) => ({
  value: m.key,
  label: m.label,
}));

const PERSPECTIVE_WIZARD_OPTIONS: WizardOption[] = Object.entries(PERSPECTIVE_LABEL).map(
  ([key, label]) => ({
    value: key,
    label,
  })
);

const COMPOSITION_WIZARD_OPTIONS: WizardOption[] = COMPOSITION_OPTIONS.map((o) => ({
  value: o.key,
  label: o.label,
}));

const ACTION_DESCRIPTIONS: Record<string, string> = {
  Idle: 'Postura base de pie, perfecta como referencia',
  Walk: 'Caminata en movimiento lateral o 3/4',
  Attack: 'Golpe dinámico con arma, magia o impacto',
  Jump: 'Salto en el aire con impulso y dinamismo',
  'Static Object': 'Objeto, ítem, cofre o estructura aislada',
  'T-Pose': 'Brazos extendidos para Rigging 3D o Spine',
  'Model Sheet': 'Hoja multi-vista (Frente, Perfil, Espalda)',
};

const VOICE_OPTIONS: WizardOption[] = [
  'Heroic Male', 'Heroic Female', 'Villainous Dark',
  'Wise Elder', 'Young Adventurer', 'Mystical Entity',
  'Robot/AI', 'Normal Female', 'Normal Male',
  'Duende Male', 'Duende Female', 'Little Boy', 'Little Girl',
].map((v) => ({ value: v, label: v }));

export const WIZARD_SCHEMAS: Record<WizardTabType, WizardTabSchema> = {
  ASSETS: {
    tab: 'ASSETS',
    tabLabel: 'Assets / Sprites',
    title: 'Crear Sprite o Personaje 2D',
    description: 'Configura todas las opciones del tab ASSETS paso a paso.',
    icon: 'Palette',
    steps: [
      {
        id: 'characterName',
        title: 'Entidad / Objeto',
        subtitle: 'Nombre del personaje, criatura o ítem que quieres generar.',
        fieldType: 'text-suggest',
        placeholder: 'Ej. Guerrero_Cibernetico, Espada_Runica, Dragon_Fuego...',
        suggestions: ['Caballero_Oscuro', 'Maga_Arcana', 'Cyber_Ninja', 'Golem_Piedra', 'Espada_Fuego', 'Pocion_Vida'],
        defaultValue: 'Personaje_Principal',
      },
      {
        id: 'style',
        title: 'Estilo Artístico',
        subtitle: 'Selecciona uno de los 22 estilos artísticos oficiales de Omni-IA Game.',
        fieldType: 'select-categories',
        categories: ART_STYLE_CATEGORIES,
        defaultValue: 'Pixel Art (16-bit)',
      },
      {
        id: 'action',
        title: 'Acción / Pose',
        subtitle: 'Define la postura o vista exacta del sprite.',
        fieldType: 'radio-pills',
        options: ACTIONS.map((a) => ({
          value: a,
          label: a,
          description: ACTION_DESCRIPTIONS[a] || '',
        })),
        defaultValue: 'Idle',
      },
      {
        id: 'isActionSpriteSheet',
        title: 'Secuencia Animada (Sprite Sheet)',
        subtitle: 'Elige entre sprite individual o hoja secuencial animada.',
        fieldType: 'switch',
        switchLabels: {
          on: '📊 Generar Secuencia Animada (Sprite Sheet)',
          off: '🖼️ Sprite Individual (1 fotograma)',
        },
        switchDescriptions: {
          on: 'Genera una cuadrícula secuencial de movimiento según la acción elegida.',
          off: 'Un solo fotograma de alta definición aislado.',
        },
        defaultValue: false,
      },
      {
        id: 'useConsistency',
        title: 'Consistencia Visual',
        subtitle: 'Mantener el mismo personaje usando la referencia activa del proyecto.',
        fieldType: 'switch',
        switchLabels: {
          on: '🔗 Consistencia Visual Activa',
          off: '🆕 Generación Libre (Sin referencia)',
        },
        defaultValue: false,
      },
      {
        id: 'spriteResolution',
        title: 'Resolución del Sprite',
        subtitle: 'Tamaño base inyectado en el workflow de ComfyUI.',
        fieldType: 'radio-pills',
        options: [
          { value: '0', label: 'La del workflow (no tocar)' },
          { value: '1024', label: '1024 — estándar', badge: 'Recomendado' },
          { value: '1536', label: '1536 — más detalle' },
          { value: '2048', label: '2048 — máximo' },
        ],
        defaultValue: '1024',
      },
      {
        id: 'spriteAspect',
        title: 'Proporción del Lienzo',
        subtitle: 'Relación de aspecto de la imagen generada.',
        fieldType: 'radio-pills',
        options: ASPECT_WIZARD_OPTIONS,
        defaultValue: '1:1',
      },
      {
        id: 'removeBgInWorkflow',
        title: 'Quitar Fondo en el Workflow',
        subtitle: 'Inserta un nodo BiRefNet dentro de ComfyUI para recorte de bordes suaves.',
        fieldType: 'switch',
        switchLabels: {
          on: '✂️ Recortar con BiRefNet en Workflow',
          off: 'Desactivado (recorte estándar de la app)',
        },
        defaultValue: false,
      },
      {
        id: 'rembgModel',
        title: 'Modelo de Recorte (BiRefNet)',
        subtitle: 'Elige el modelo de segmentación de fondo.',
        fieldType: 'radio-pills',
        options: REMBG_WIZARD_OPTIONS,
        defaultValue: REMBG_MODELS[0]?.key || 'BiRefNet-general',
        showIf: (v) => v.removeBgInWorkflow === true,
      },
      {
        id: 'useBasicBackgrounds',
        title: 'Fondos Básicos',
        subtitle: 'Activa para forzar fondo sólido/transparente o desactiva para escenario libre.',
        fieldType: 'switch',
        switchLabels: {
          on: '⬜ Usar Fondos Básicos (Blanco / Chroma / Sin Fondo)',
          off: '🌄 Fondo Libre Descrito en el Prompt',
        },
        defaultValue: true,
      },
      {
        id: 'spriteBgMode',
        title: 'Tipo de Fondo Básico',
        subtitle: 'Selecciona cómo se preparará el fondo del sprite.',
        fieldType: 'radio-pills',
        options: [
          { value: 'white', label: '⬜ Blanco', description: 'Fondo blanco puro ideal para recorte limpio' },
          { value: 'chromakey', label: '🟩 Chroma', description: 'Fondo verde chroma key para extracción precisa' },
          { value: 'transparent', label: '✨ Sin Fondo', description: 'Recorte automático transparente listo para motor' },
        ],
        defaultValue: 'transparent',
        showIf: (v) => v.useBasicBackgrounds !== false,
      },
      {
        id: 'details',
        title: 'Detalles Adicionales',
        subtitle: 'Describe vestimenta, armas, colores, iluminación o materiales.',
        fieldType: 'textarea',
        placeholder: 'Ej. Armadura oxidada, capa roja rasgada, ojos brillantes, espada rúnica...',
        defaultValue: '',
      },
      {
        id: 'negativePrompt',
        title: 'Prompt Negativo',
        subtitle: 'Elementos a excluir (ej. shadow, blurry, watermark, extra limbs).',
        fieldType: 'textarea',
        placeholder: 'Ej. shadow, off-center, sticker, blurry, deformed...',
        defaultValue: '',
      },
      {
        id: 'useRandomSeed',
        title: 'Semilla (Seed)',
        subtitle: 'Aleatoria para variar resultados o fija para comparar ajustes.',
        fieldType: 'switch',
        switchLabels: {
          on: '🎲 Semilla Aleatoria',
          off: '📌 Semilla Fija',
        },
        defaultValue: true,
      },
      {
        id: 'customSeed',
        title: 'Valor de Semilla Fija',
        subtitle: 'Número entero para reproducibilidad exacta.',
        fieldType: 'number',
        min: 0,
        step: 1,
        defaultValue: 798635,
        showIf: (v) => v.useRandomSeed === false,
      },
    ],
  },

  MUNDOS: {
    tab: 'MUNDOS',
    tabLabel: 'Mundos (Generador IA)',
    title: 'Crear Escenario o Tileset',
    description: 'Configura todas las opciones del subtab MUNDOS paso a paso.',
    icon: 'Globe',
    steps: [
      {
        id: 'worldName',
        title: 'Localización / Bioma',
        subtitle: 'Nombre o lugar del escenario de tu juego.',
        fieldType: 'text-suggest',
        placeholder: 'Ej. Mazmorra_Lava, Ciudad_Neon, Bosque_Sombras...',
        suggestions: ['Mazmorra_Lava', 'Ciudad_Cyberpunk', 'Bosque_Encantado', 'Ruinas_Templo', 'Cueva_Cristal', 'Tundra_Helada'],
        defaultValue: 'Escenario_Nivel1',
      },
      {
        id: 'style',
        title: 'Estilo Artístico del Mundo',
        subtitle: 'Mantén la coherencia visual con tus personajes.',
        fieldType: 'select-categories',
        categories: ART_STYLE_CATEGORIES,
        defaultValue: 'Pixel Art (16-bit)',
      },
      {
        id: 'useConsistency',
        title: 'Consistencia Visual',
        subtitle: 'Usa un boceto o imagen previa como referencia artística.',
        fieldType: 'switch',
        switchLabels: {
          on: '🔗 Consistencia Visual Activa',
          off: '🆕 Generación Libre',
        },
        defaultValue: false,
      },
      {
        id: 'useProceduralWorld',
        title: 'Configuración de Escena Avanzada',
        subtitle: 'Activa perspectiva de juego, composición por capas, resolución y proporción.',
        fieldType: 'switch',
        switchLabels: {
          on: '📐 Activar Configuración Avanzada',
          off: '⚡ Modo Estándar Rápido',
        },
        defaultValue: true,
      },
      {
        id: 'perspective',
        title: 'Perspectiva de Juego',
        subtitle: '¿Cómo verá el jugador el mundo en pantalla?',
        fieldType: 'radio-pills',
        options: PERSPECTIVE_WIZARD_OPTIONS,
        defaultValue: 'topdown_34',
        showIf: (v) => v.useProceduralWorld !== false,
      },
      {
        id: 'density',
        title: 'Composición / Capa de Escenario',
        subtitle: 'Elige si necesitas escena completa, fondo parallax o tileset.',
        fieldType: 'radio-pills',
        options: COMPOSITION_WIZARD_OPTIONS,
        defaultValue: 'full_scene',
        showIf: (v) => v.useProceduralWorld !== false,
      },
      {
        id: 'emptySceneOnly',
        title: 'Solo Escena Vacía (Sin NPCs)',
        subtitle: 'Evita que aparezcan personajes o criaturas en el escenario.',
        fieldType: 'switch',
        switchLabels: {
          on: '🚫 Solo Escena Vacía (Sin NPCs)',
          off: '👥 Permitir Entidades / Vida en Escena',
        },
        defaultValue: true,
        showIf: (v) => v.useProceduralWorld !== false,
      },
      {
        id: 'worldResolution',
        title: 'Resolución del Mundo',
        subtitle: 'Tamaño base inyectado en el latente de ComfyUI.',
        fieldType: 'radio-pills',
        options: [
          { value: '0', label: 'La del workflow (no tocar)' },
          { value: '1024', label: '1024 x 1024 — rápido' },
          { value: '1536', label: '1536 x 1536 — recomendado', badge: 'Recomendado' },
          { value: '2048', label: '2048 x 2048 — máximo detalle' },
        ],
        defaultValue: '1536',
        showIf: (v) => v.useProceduralWorld !== false,
      },
      {
        id: 'worldAspect',
        title: 'Proporción del Lienzo',
        subtitle: 'Relación de aspecto para el escenario.',
        fieldType: 'radio-pills',
        options: ASPECT_WIZARD_OPTIONS,
        defaultValue: '16:9',
        showIf: (v) => v.useProceduralWorld !== false,
      },
      {
        id: 'autoRemoveBackground',
        title: 'Quitar Fondo al Generar Escenario',
        subtitle: 'Opcional; normalmente desactivado para mundos completos.',
        fieldType: 'switch',
        switchLabels: {
          on: '✂️ Quitar Fondo (Opcional)',
          off: '🌄 Conservar Fondo Completo',
        },
        defaultValue: false,
      },
      {
        id: 'details',
        title: 'Detalles Adicionales',
        subtitle: 'Iluminación, clima, arquitectura, vegetación y elementos clave.',
        fieldType: 'textarea',
        placeholder: 'Ej. Caños de bambú, estanque con musgo, bosque espeso, luz entre hojas...',
        defaultValue: '',
      },
      {
        id: 'negativePrompt',
        title: 'Prompt Negativo',
        subtitle: 'Elementos a excluir del escenario.',
        fieldType: 'textarea',
        placeholder: 'Ej. characters, people, blurry, low quality, text, watermark...',
        defaultValue: '',
      },
      {
        id: 'useRandomSeed',
        title: 'Semilla (Seed)',
        subtitle: 'Aleatoria o fija para reproducir el mismo escenario.',
        fieldType: 'switch',
        switchLabels: {
          on: '🎲 Semilla Aleatoria',
          off: '📌 Semilla Fija',
        },
        defaultValue: true,
      },
      {
        id: 'customSeed',
        title: 'Valor de Semilla Fija',
        subtitle: 'Número entero para fijar la semilla.',
        fieldType: 'number',
        min: 0,
        step: 1,
        defaultValue: 798635,
        showIf: (v) => v.useRandomSeed === false,
      },
    ],
  },

  CREADOR2D: {
    tab: 'CREADOR2D',
    tabLabel: 'Creador 2D (WorldForge)',
    title: 'Crear Mundo Editable 2D / 2.5D',
    description: 'Crea un mundo por chunks, bioma y perspectiva en el módulo Creador 2D.',
    icon: 'Globe',
    steps: [
      {
        id: 'name',
        title: 'Nombre del Mundo',
        subtitle: 'Nombre visible en el navegador de mundos del Creador 2D.',
        fieldType: 'text-suggest',
        placeholder: 'Ej. Aldea_Inicial, Mazmorra_Oeste, Ciudad_Puerto...',
        suggestions: ['Aldea_Inicial', 'Bosque_Norte', 'Mazmorra_Oeste', 'Plataformas_Cielo'],
        defaultValue: 'Nuevo_Mundo_2D',
      },
      {
        id: 'description',
        title: 'Descripción del Mundo',
        subtitle: 'Breve nota sobre el propósito o ambientación de este mapa.',
        fieldType: 'textarea',
        placeholder: 'Ej. Zona inicial con río, puente de piedra y cabañas...',
        defaultValue: '',
      },
      {
        id: 'type',
        title: 'Perspectiva del Mundo',
        subtitle: 'Define las reglas de cámara, profundidad y física en Creador 2D.',
        fieldType: 'radio-pills',
        options: (Object.keys(WORLD_TYPE_LABEL) as WorldType[]).map((wt) => ({
          value: wt,
          label: WORLD_TYPE_LABEL[wt],
        })),
        defaultValue: 'TOP_DOWN_THREE_QUARTER',
      },
      {
        id: 'biome',
        title: 'Bioma del Catálogo',
        subtitle: 'Filtra los bloques de terreno, muros y vegetación disponibles.',
        fieldType: 'radio-pills',
        options: BIOMES.map((b) => ({
          value: b.key,
          label: b.label,
          description: b.hint,
        })),
        defaultValue: 'grassland',
      },
      {
        id: 'tileSize',
        title: 'Tamaño del Tile (px)',
        subtitle: 'Resolución base de cada celda de la rejilla.',
        fieldType: 'radio-pills',
        options: [
          { value: '16', label: '16 px (Retro)' },
          { value: '32', label: '32 px (Estándar)', badge: 'Recomendado' },
          { value: '48', label: '48 px (HD)' },
          { value: '64', label: '64 px (Alta Res)' },
        ],
        defaultValue: '32',
      },
      {
        id: 'chunkSize',
        title: 'Tamaño de Chunk (tiles)',
        subtitle: 'Cantidad de tiles por lado en cada chunk cargado.',
        fieldType: 'radio-pills',
        options: [
          { value: '16', label: '16 x 16 tiles', badge: 'Recomendado' },
          { value: '32', label: '32 x 32 tiles' },
        ],
        defaultValue: '16',
      },
      {
        id: 'background',
        title: 'Color de Fondo (Hex)',
        subtitle: 'Color base del lienzo detrás de los chunks y parallax.',
        fieldType: 'text-suggest',
        placeholder: '#0b1120',
        suggestions: ['#0b1120', '#0f172a', '#1e293b', '#000000'],
        defaultValue: '#0b1120',
      },
      {
        id: 'aiPrompt',
        title: 'Construcción Inicial con IA (Opcional)',
        subtitle: 'Si escribes una instrucción, Fénix pedirá al AiPanel que construya la zona inicial.',
        fieldType: 'textarea',
        placeholder: 'Opcional: ej. "construye una plaza de piedra rodeada de árboles y un pozo"',
        defaultValue: '',
      },
    ],
  },

  ANIMACION: {
    tab: 'ANIMACION',
    tabLabel: 'Animación',
    title: 'Configurar Animación y Sprite Sheet',
    description: 'Configura todas las opciones de ClassicAnimationStudio paso a paso.',
    icon: 'Film',
    steps: [
      {
        id: 'animName',
        title: 'Nombre de la Animación',
        subtitle: 'Identificador de la secuencia animada.',
        fieldType: 'text-suggest',
        placeholder: 'Ej. Heroe_Caminata, Boss_Ataque...',
        suggestions: ['Heroe_Caminata', 'Heroe_Salto', 'Enemigo_Ataque', 'Personaje_Muerte'],
        defaultValue: 'Animacion_Caminata',
      },
      {
        id: 'selectedType',
        title: 'Tipo de Animación',
        subtitle: 'Movimiento o acción oficial del estudio de animación.',
        fieldType: 'radio-pills',
        options: ANIMATION_TYPES.map((t) => ({ value: t, label: t })),
        defaultValue: 'Walk Cycle',
      },
      {
        id: 'style',
        title: 'Estilo Artístico',
        subtitle: 'Estilo visual del keyframe y la secuencia.',
        fieldType: 'select-categories',
        categories: ART_STYLE_CATEGORIES,
        defaultValue: 'Pixel Art (16-bit)',
      },
      {
        id: 'useConsistency',
        title: 'Consistencia Visual',
        subtitle: 'Usar sprite o imagen de referencia para mantener el personaje.',
        fieldType: 'switch',
        switchLabels: {
          on: '🔗 Consistencia Activa',
          off: '🆕 Sin Referencia Previa',
        },
        defaultValue: true,
      },
      {
        id: 'characterDesc',
        title: 'Descripción del Personaje y Movimiento',
        subtitle: 'Detalles de anatomía, armas, partículas y trayectoria.',
        fieldType: 'textarea',
        placeholder: 'Ej. Guerrero con espada pesada ejecutando un tajo horizontal...',
        defaultValue: '',
      },
      {
        id: 'negativePrompt',
        title: 'Prompt Negativo',
        subtitle: 'Defectos a evitar en los frames.',
        fieldType: 'textarea',
        placeholder: 'Ej. jitter, morphing, deformed anatomy, blurry...',
        defaultValue: '',
      },
      {
        id: 'useRandomSeed',
        title: 'Semilla (Seed)',
        subtitle: 'Aleatoria o fija para reproducir el movimiento.',
        fieldType: 'switch',
        switchLabels: {
          on: '🎲 Semilla Aleatoria',
          off: '📌 Semilla Fija',
        },
        defaultValue: true,
      },
      {
        id: 'customSeed',
        title: 'Valor de Semilla Fija',
        subtitle: 'Número entero para fijar la semilla.',
        fieldType: 'number',
        min: 0,
        step: 1,
        defaultValue: 798635,
        showIf: (v) => v.useRandomSeed === false,
      },
    ],
  },

  NARRATIVA: {
    tab: 'NARRATIVA',
    tabLabel: 'Narrativa y Voces',
    title: 'Diseñar GDD, Guión y Doblaje',
    description: 'Configura todas las opciones de NarrativeGenerator paso a paso.',
    icon: 'BookOpen',
    steps: [
      {
        id: 'gameTitle',
        title: 'Título / Escena',
        subtitle: 'Nombre del juego, misión o cinemática.',
        fieldType: 'text-suggest',
        placeholder: 'Ej. Batalla_Jefe_Final, Mision_Infiltracion...',
        suggestions: ['Boss Battle (Epic)', 'Stealth Mission', 'Horror Encounter', 'Intro_Juego'],
        defaultValue: 'Escena_Principal',
      },
      {
        id: 'idea',
        title: 'Idea o Premisa Narrativa',
        subtitle: 'Describe qué ocurre, personajes involucrados y tono.',
        fieldType: 'textarea',
        placeholder: 'Ej. Enfrentamiento en una montaña nevada con 3 fases y diálogo intimidante...',
        defaultValue: '',
      },
      {
        id: 'useAIExpansion',
        title: 'Expansión Automática con IA',
        subtitle: 'Genera guión dual ES/EN, mecánicas y descripciones sonoras.',
        fieldType: 'switch',
        switchLabels: {
          on: '✨ Expandir Guión y GDD con IA',
          off: '📝 Texto Directo sin Expansión',
        },
        defaultValue: true,
      },
      {
        id: 'selectedVoice',
        title: 'Voz del Personaje / Narrador',
        subtitle: 'Selecciona una de las 13 voces del estudio.',
        fieldType: 'radio-pills',
        options: VOICE_OPTIONS,
        defaultValue: 'Heroic Male',
      },
      {
        id: 'useSpainSpanish',
        title: 'Variante de Español',
        subtitle: 'Acento para la síntesis de voz en español.',
        fieldType: 'switch',
        switchLabels: {
          on: '🇪🇸 Español de España (ES-ES)',
          off: '🇲🇽 Español Latino (ES-MX)',
        },
        defaultValue: false,
      },
      {
        id: 'voiceEnthusiasm',
        title: 'Entusiasmo / Expresividad (0-100)',
        subtitle: 'Nivel de intensidad emocional de la voz.',
        fieldType: 'number',
        min: 0,
        max: 100,
        step: 5,
        defaultValue: 50,
      },
      {
        id: 'voiceSpeed',
        title: 'Velocidad de Voz (0.5 - 2.0)',
        subtitle: 'Ritmo de locución (1.0 es velocidad normal).',
        fieldType: 'number',
        min: 0.5,
        max: 2.0,
        step: 0.1,
        defaultValue: 1.0,
      },
      {
        id: 'sfxDesc',
        title: 'SFX de Escena (Opcional)',
        subtitle: 'Efecto ambiental para el mezclador de Narrativa.',
        fieldType: 'text-suggest',
        placeholder: 'Ej. viento gélido y truenos lejanos',
        defaultValue: '',
      },
      {
        id: 'musicDesc',
        title: 'Música de Escena (Opcional)',
        subtitle: 'Acompañamiento musical para el mezclador.',
        fieldType: 'text-suggest',
        placeholder: 'Ej. orquestal tensa con cuerdas graves',
        defaultValue: '',
      },
    ],
  },

  NPCS: {
    tab: 'NPCS',
    tabLabel: 'NPCs IA',
    title: 'Crear y Configurar NPC',
    description: 'Configura perfil, personalidad, confianza, voz y exportación de NPC.',
    icon: 'Users',
    steps: [
      {
        id: 'npcName',
        title: 'Nombre del NPC',
        subtitle: '¿Cómo se llama este personaje?',
        fieldType: 'text-suggest',
        placeholder: 'Ej. Garrick_Herrero, Lyra_Oraculo...',
        suggestions: ['Garrick_El_Herrero', 'Lyra_La_Vidente', 'Capitan_Vance', 'Mercader_Errante'],
        defaultValue: 'Mercader_NPC',
      },
      {
        id: 'role',
        title: 'Rol / Arquetipo',
        subtitle: 'Función dentro del mundo del juego.',
        fieldType: 'text-suggest',
        placeholder: 'Ej. Herrero veterano, Mercader sospechoso, Guardián...',
        suggestions: ['Mercader de Armas', 'Guardián Ancestral', 'Informante Secreto', 'Jefe de Mazmorra'],
        defaultValue: 'Mercader',
      },
      {
        id: 'personality',
        title: 'Personalidad y Trasfondo',
        subtitle: 'Rasgos psicológicos, secretos y forma de hablar.',
        fieldType: 'textarea',
        placeholder: 'Ej. Desconfiado al principio, habla con metáforas de forja...',
        defaultValue: '',
      },
      {
        id: 'trustLevel',
        title: 'Nivel de Confianza Inicial (0-100)',
        subtitle: 'Determina qué tan amigable o hostil empieza el diálogo.',
        fieldType: 'number',
        min: 0,
        max: 100,
        step: 5,
        defaultValue: 35,
      },
      {
        id: 'voice',
        title: 'Voz del NPC',
        subtitle: 'Voz asociada para síntesis de diálogos.',
        fieldType: 'radio-pills',
        options: VOICE_OPTIONS,
        defaultValue: 'Wise Elder',
      },
      {
        id: 'exportFormat',
        title: 'Formato de Exportación',
        subtitle: 'Motor destino del comportamiento y diálogo.',
        fieldType: 'radio-pills',
        options: [
          { value: 'unity', label: 'Unity (C#)' },
          { value: 'godot', label: 'Godot (GDScript)' },
          { value: 'unreal', label: 'Unreal Engine (C++)' },
          { value: 'json', label: 'JSON Universal' },
        ],
        defaultValue: 'unity',
      },
    ],
  },

  SCRIPTS: {
    tab: 'SCRIPTS',
    tabLabel: 'Scripts / Código',
    title: 'Programar Sistema o Script',
    description: 'Configura motor, nombre de archivo y lógica requerida.',
    icon: 'Code2',
    steps: [
      {
        id: 'exportFormat',
        title: 'Motor / Lenguaje Destino',
        subtitle: 'Selecciona el motor donde irá el script.',
        fieldType: 'radio-pills',
        options: [
          { value: 'unity', label: 'Unity (C#)', badge: 'C#' },
          { value: 'godot', label: 'Godot 4 (GDScript)', badge: 'GDScript' },
          { value: 'unreal', label: 'Unreal Engine (C++)', badge: 'C++' },
          { value: 'json', label: 'Estructura JSON', badge: 'JSON' },
        ],
        defaultValue: 'godot',
      },
      {
        id: 'filename',
        title: 'Nombre del Archivo / Clase',
        subtitle: 'Identificador del script a generar y exportar.',
        fieldType: 'text-suggest',
        placeholder: 'Ej. PlayerController, InventorySystem, EnemyAI...',
        suggestions: ['PlayerController', 'InventorySystem', 'EnemyAI', 'SaveLoadManager'],
        defaultValue: 'GameLogic',
      },
      {
        id: 'prompt',
        title: 'Descripción de la Lógica',
        subtitle: 'Detalla mecánicas, señales, colisiones o estados que debe implementar.',
        fieldType: 'textarea',
        placeholder: 'Ej. Controlador 2D con salto coyote time, dash con cooldown y máquina de estados...',
        defaultValue: '',
      },
    ],
  },

  AUDIO: {
    tab: 'AUDIO',
    tabLabel: 'Audio / Música / SFX',
    title: 'Diseñar Música o Efecto Sonoro',
    description: 'Configura todas las opciones de AudioDesigner paso a paso.',
    icon: 'Music',
    steps: [
      {
        id: 'category',
        title: 'Categoría de Audio',
        subtitle: 'Elige entre composición musical o efectos SFX / Ambiente.',
        fieldType: 'radio-pills',
        options: [
          { value: 'music', label: '🎵 Música / BSO', description: 'Pista musical con género, estilo, BPM y letra opcional' },
          { value: 'sfx', label: '⚡ Efectos SFX / Ambiente', description: 'Efectos puntuales (2s) o paisajes sonoros largos' },
        ],
        defaultValue: 'music',
      },
      {
        id: 'title',
        title: 'Título del Audio',
        subtitle: 'Nombre identificador para la pista o efecto.',
        fieldType: 'text-suggest',
        placeholder: 'Ej. Batalla_Final, Paso_Madera, Bosque_Noche...',
        suggestions: ['Tema_Principal', 'Combate_Jefe', 'Impacto_Espada', 'Lluvia_Bosque'],
        defaultValue: 'Audio_Juego',
      },
      {
        id: 'isSoundscape',
        title: 'Modo Ambiente / Soundscape',
        subtitle: 'Actívalo para paisajes sonoros largos sin instrumentos musicales.',
        fieldType: 'switch',
        switchLabels: {
          on: '🌲 Ambiente / Soundscape Largo',
          off: '⚡ SFX Puntual (Corto)',
        },
        defaultValue: false,
        showIf: (v) => v.category === 'sfx',
      },
      {
        id: 'genre',
        title: 'Género Musical',
        subtitle: 'Base rítmica y tímbrica de la composición.',
        fieldType: 'radio-pills',
        options: ['Ambient', 'Cinematic', 'Electronic', 'Rock', 'Jazz', 'Classical', 'Hip-Hop', 'Orchestral', 'Pop'].map(
          (g) => ({ value: g, label: g })
        ),
        defaultValue: 'Cinematic',
        showIf: (v) => v.category === 'music',
      },
      {
        id: 'style',
        title: 'Estilo / Mood Musical',
        subtitle: 'Carácter emocional de la pista.',
        fieldType: 'radio-pills',
        options: ['Dark', 'Upbeat', 'Minimalist', 'Epic', 'Retro', 'Futuristic', 'Calm', 'Intense', 'Balada', 'Balada Romántica'].map(
          (s) => ({ value: s, label: s })
        ),
        defaultValue: 'Epic',
        showIf: (v) => v.category === 'music',
      },
      {
        id: 'isInstrumental',
        title: 'Instrumental vs Cantada',
        subtitle: 'Define si la pista lleva voz y letra o solo instrumentos.',
        fieldType: 'switch',
        switchLabels: {
          on: '🎹 Solo Instrumental',
          off: '🎤 Con Voz y Letra',
        },
        defaultValue: true,
        showIf: (v) => v.category === 'music',
      },
      {
        id: 'singerGender',
        title: 'Voz del Cantante',
        subtitle: 'Registro vocal para pistas con letra.',
        fieldType: 'radio-pills',
        options: [
          { value: 'male', label: 'Voz Masculina' },
          { value: 'female', label: 'Voz Femenina' },
        ],
        defaultValue: 'female',
        showIf: (v) => v.category === 'music' && v.isInstrumental === false,
      },
      {
        id: 'language',
        title: 'Idioma de la Letra',
        subtitle: 'Idioma principal de la interpretación vocal.',
        fieldType: 'radio-pills',
        options: [
          { value: 'ES', label: 'Español' },
          { value: 'EN', label: 'English' },
          { value: 'PT', label: 'Português' },
          { value: 'FR', label: 'Français' },
          { value: 'JA', label: '日本語' },
          { value: 'KO', label: '한국어' },
          { value: 'ZH', label: '中文' },
        ],
        defaultValue: 'ES',
        showIf: (v) => v.category === 'music' && v.isInstrumental === false,
      },
      {
        id: 'lyrics',
        title: 'Letra de la Canción',
        subtitle: 'Escribe o pega los versos/estribillo.',
        fieldType: 'textarea',
        placeholder: 'Escribe aquí la letra...',
        defaultValue: '',
        showIf: (v) => v.category === 'music' && v.isInstrumental === false,
      },
      {
        id: 'bpm',
        title: 'Tempo (BPM)',
        subtitle: 'Pulsaciones por minuto (ej. 80 lento, 110 medio, 140 rápido).',
        fieldType: 'number',
        min: 40,
        max: 220,
        step: 5,
        defaultValue: 110,
        showIf: (v) => v.category === 'music' || v.isSoundscape === true,
      },
      {
        id: 'injectDuration',
        title: 'Controlar Duración en Workflow',
        subtitle: 'Inyecta la duración exacta en segundos en el motor de audio.',
        fieldType: 'switch',
        switchLabels: {
          on: '⏱️ Inyectar Duración Exacta',
          off: 'Usar duración por defecto del workflow',
        },
        defaultValue: true,
      },
      {
        id: 'duration',
        title: 'Duración (segundos)',
        subtitle: 'SFX puntual suele ser 2s; música o ambiente 30s-60s.',
        fieldType: 'number',
        min: 1,
        max: 180,
        step: 1,
        defaultValue: 30,
        showIf: (v) => v.injectDuration !== false,
      },
      {
        id: 'prompt',
        title: 'Descripción Sonora',
        subtitle: 'Instrumentos, texturas, energía o detalle del efecto.',
        fieldType: 'textarea',
        placeholder: 'Ej. Cuerdas graves épicas con percusión taiko y coro lejano...',
        defaultValue: '',
      },
      {
        id: 'useRandomSeed',
        title: 'Semilla (Seed)',
        subtitle: 'Aleatoria o fija para reproducibilidad.',
        fieldType: 'switch',
        switchLabels: {
          on: '🎲 Semilla Aleatoria',
          off: '📌 Semilla Fija',
        },
        defaultValue: true,
      },
      {
        id: 'customSeed',
        title: 'Valor de Semilla Fija',
        subtitle: 'Número entero para fijar la semilla.',
        fieldType: 'number',
        min: 0,
        step: 1,
        defaultValue: 798635,
        showIf: (v) => v.useRandomSeed === false,
      },
    ],
  },

  SUITE3D: {
    tab: 'SUITE3D',
    tabLabel: 'Suite 3D',
    title: 'Crear Modelo 3D (.glb / .obj)',
    description: 'Configura todas las opciones de ThreeDStudio paso a paso.',
    icon: 'Box',
    steps: [
      {
        id: 'meshName',
        title: 'Nombre del Modelo 3D',
        subtitle: 'Identificador de la malla exportable.',
        fieldType: 'text-suggest',
        placeholder: 'Ej. Cofre_Tesoro, Hacha_Enana, Torre_Magica...',
        suggestions: ['Cofre_Tesoro', 'Hacha_Enana', 'Robot_Explorador', 'Pocion_Cristal'],
        defaultValue: 'Modelo_3D',
      },
      {
        id: 'nestedTab',
        title: 'Modo de la Suite 3D',
        subtitle: 'Selecciona la etapa o sub-herramienta 3D.',
        fieldType: 'radio-pills',
        options: [
          { value: '3d_gen', label: '🧊 Generación 3D (Mesh)', description: 'Genera la geometría 3D desde texto o imagen' },
          { value: 'texturize', label: '🎨 Texturizado', description: 'Proyecta texturas sobre la malla' },
          { value: 'rigging', label: '🦴 Rigging', description: 'Prepara esqueleto para animación' },
          { value: 'animation', label: '🏃 Animación 3D', description: 'Aplica clips de movimiento al rig' },
        ],
        defaultValue: '3d_gen',
      },
      {
        id: 'textureQuality',
        title: 'Calidad de Textura',
        subtitle: 'Nivel de detalle del texturizado.',
        fieldType: 'radio-pills',
        options: [
          { value: 'standard', label: 'Estándar (Rápida)' },
          { value: 'detailed', label: 'Detallada (Alta Resolución)', badge: 'Recomendado' },
        ],
        defaultValue: 'detailed',
      },
      {
        id: 'enablePbr',
        title: 'Materiales PBR',
        subtitle: 'Generar mapas físicos de rugosidad y metalicidad.',
        fieldType: 'switch',
        switchLabels: {
          on: '✨ PBR Activado',
          off: 'Sin PBR (Albedo plano)',
        },
        defaultValue: true,
      },
      {
        id: 'rigSymmetry',
        title: 'Simetría de Rigging',
        subtitle: 'Espejar huesos izquierdo/derecho automáticamente.',
        fieldType: 'switch',
        switchLabels: {
          on: '⚖️ Rig Simétrico',
          off: 'Asimétrico',
        },
        defaultValue: true,
        showIf: (v) => v.nestedTab === 'rigging',
      },
      {
        id: 'rigBiped',
        title: 'Esqueleto Bípedo',
        subtitle: 'Usar plantilla estándar humanoide.',
        fieldType: 'switch',
        switchLabels: {
          on: '🧍 Bípedo Estándar',
          off: 'Criatura / Libre',
        },
        defaultValue: true,
        showIf: (v) => v.nestedTab === 'rigging',
      },
      {
        id: 'useConsistency',
        title: 'Usar Sprite Consistente / Referencia',
        subtitle: 'Tomar el último sprite de la bóveda como imagen base para el 3D.',
        fieldType: 'switch',
        switchLabels: {
          on: '🔗 Usar Referencia de Bóveda',
          off: '📝 Solo Texto (Text-to-3D)',
        },
        defaultValue: false,
      },
      {
        id: 'prompt',
        title: 'Descripción del Modelo 3D',
        subtitle: 'Forma, materiales, proporciones y estilo de malla.',
        fieldType: 'textarea',
        placeholder: 'Ej. Hacha de guerra enana con runas doradas brillantes, mango de cuero...',
        defaultValue: '',
      },
      {
        id: 'negativePrompt',
        title: 'Prompt Negativo',
        subtitle: 'Defectos geométricos o visuales a evitar.',
        fieldType: 'textarea',
        placeholder: 'Ej. holes, non-manifold geometry, inverted normals, blurry...',
        defaultValue: '',
      },
      {
        id: 'useRandomSeed',
        title: 'Semilla (Seed)',
        subtitle: 'Aleatoria o fija para reproducir el modelo.',
        fieldType: 'switch',
        switchLabels: {
          on: '🎲 Semilla Aleatoria',
          off: '📌 Semilla Fija',
        },
        defaultValue: true,
      },
      {
        id: 'customSeed',
        title: 'Valor de Semilla Fija',
        subtitle: 'Número entero para fijar la semilla.',
        fieldType: 'number',
        min: 0,
        step: 1,
        defaultValue: 798635,
        showIf: (v) => v.useRandomSeed === false,
      },
    ],
  },
};

/**
 * Compila los valores del Wizard en un Prompt Maestro y parámetros estructurados oficiales de Omni-IA Game
 */
export function compileWizardOutput(
  tab: WizardTabType,
  values: Record<string, any>
): {
  tab: WizardTabType;
  prompt: string;
  negativePrompt: string;
  suggestedName: string;
  style?: string;
  action?: string;
  autoRemoveBackground?: boolean;
  extraSettings?: Record<string, any>;
} {
  const seed = values.useRandomSeed === false ? Number(values.customSeed ?? 798635) : undefined;

  switch (tab) {
    case 'ASSETS': {
      const name = values.characterName || 'Personaje_Sprite';
      const style = values.style || 'Pixel Art (16-bit)';
      const action = values.action || 'Idle';
      const isActionSpriteSheet = Boolean(values.isActionSpriteSheet);
      const useBasicBackgrounds = values.useBasicBackgrounds !== false;
      const spriteBgMode = useBasicBackgrounds ? (values.spriteBgMode || 'transparent') : 'none';
      const noBg = spriteBgMode === 'transparent';

      const styleDesc = describeStyle(style);
      const poseDesc = directPosePrompt(action, name) || `${action} pose`;

      const promptParts: string[] = [
        `${name}, video game character sprite`,
        poseDesc,
        styleDesc.positive,
      ];

      if (values.details?.trim()) {
        promptParts.push(values.details.trim());
      }

      if (isActionSpriteSheet) {
        promptParts.push('animated sprite sheet sequence organized in clean grid layout');
      }

      if (spriteBgMode === 'white' || spriteBgMode === 'transparent') {
        promptParts.push('diffuse ambient lighting, shadowless, completely isolated on pure solid white background');
      } else if (spriteBgMode === 'chromakey') {
        promptParts.push('isolated on flat solid bright chroma key green background (#00FF00), shadowless');
      }

      const negativeParts: string[] = [
        styleDesc.negative,
        'blurry, low quality, artifacts, watermark, signature, text, cropped',
        'distorted anatomy, deformed limbs',
      ];
      if (useBasicBackgrounds) {
        negativeParts.push('shadow, drop shadow, ground shadow, cast shadow, floor shadow, ambient occlusion, white border, sticker outline, background elements');
      }
      if (values.negativePrompt?.trim()) {
        negativeParts.push(values.negativePrompt.trim());
      }

      return {
        tab,
        prompt: promptParts.join(', '),
        negativePrompt: negativeParts.filter(Boolean).join(', '),
        suggestedName: name,
        style,
        action,
        autoRemoveBackground: noBg,
        extraSettings: {
          isActionSpriteSheet,
          useConsistency: Boolean(values.useConsistency),
          spriteResolution: Number(values.spriteResolution ?? 1024),
          spriteAspect: values.spriteAspect || '1:1',
          removeBgInWorkflow: Boolean(values.removeBgInWorkflow),
          rembgModel: values.rembgModel,
          useBasicBackgrounds,
          spriteBgMode,
          seed,
        },
      };
    }

    case 'MUNDOS': {
      const name = values.worldName || 'Escenario_Mundo';
      const style = values.style || 'Pixel Art (16-bit)';
      const useProceduralWorld = values.useProceduralWorld !== false;
      const perspective = values.perspective || 'topdown_34';
      const density = values.density || 'full_scene';
      const emptySceneOnly = values.emptySceneOnly !== false;
      const autoRemoveBackground = Boolean(values.autoRemoveBackground);
      const styleDesc = describeStyle(style);

      const promptParts: string[] = [
        `${name}, video game environment`,
        styleDesc.positive,
      ];

      if (useProceduralWorld) {
        const pDesc = describePerspective(perspective as any);
        const dDesc = describeDensity(density as any);
        if (pDesc) promptParts.push(pDesc);
        if (dDesc) promptParts.push(dDesc);
      }

      if (values.details?.trim()) {
        promptParts.push(values.details.trim());
      }

      const negativeParts: string[] = [styleDesc.negative, 'blurry, text, watermark, low quality'];
      if (useProceduralWorld && emptySceneOnly) {
        negativeParts.push('characters, people, NPCs, creatures, sprites');
      }
      if (values.negativePrompt?.trim()) {
        negativeParts.push(values.negativePrompt.trim());
      }

      return {
        tab,
        prompt: promptParts.filter(Boolean).join(', '),
        negativePrompt: negativeParts.filter(Boolean).join(', '),
        suggestedName: name,
        style,
        autoRemoveBackground,
        extraSettings: {
          useConsistency: Boolean(values.useConsistency),
          useProceduralWorld,
          perspective,
          density,
          emptySceneOnly,
          worldResolution: Number(values.worldResolution ?? 1536),
          worldAspect: values.worldAspect || '16:9',
          seed,
        },
      };
    }

    case 'CREADOR2D': {
      const name = values.name || 'Nuevo_Mundo_2D';
      const type = (values.type as WorldType) || 'TOP_DOWN_THREE_QUARTER';
      const biome = values.biome || 'grassland';
      const tileSize = Number(values.tileSize ?? 32);
      const chunkSize = Number(values.chunkSize ?? 16);
      const background = values.background || '#0b1120';
      const description = values.description || '';
      const aiPrompt = values.aiPrompt || '';

      return {
        tab,
        prompt: aiPrompt
          ? `Crear mundo "${name}" (${type}, bioma ${biome}, tile ${tileSize}px, chunk ${chunkSize}) y construir: ${aiPrompt}`
          : `Crear mundo "${name}" en Creador 2D (${type}, bioma ${biome}, tile ${tileSize}px, chunk ${chunkSize}, fondo ${background}).`,
        negativePrompt: '',
        suggestedName: name,
        extraSettings: {
          name,
          description,
          type,
          biome,
          tileSize,
          chunkSize,
          background,
          aiPrompt,
        },
      };
    }

    case 'ANIMACION': {
      const name = values.animName || 'Animacion_Sprite';
      const selectedType = values.selectedType || 'Walk Cycle';
      const style = values.style || 'Pixel Art (16-bit)';
      const styleDesc = describeStyle(style);
      const desc = values.characterDesc?.trim() ? `, ${values.characterDesc.trim()}` : '';

      return {
        tab,
        prompt: `${name}, animated game sequence, ${selectedType}, ${styleDesc.positive}${desc}, fluid movement, keyframe poses`,
        negativePrompt: [styleDesc.negative, 'jitter, morphing, deformed anatomy, blurry, artifacts', values.negativePrompt].filter(Boolean).join(', '),
        suggestedName: name,
        style,
        action: selectedType,
        extraSettings: {
          selectedType,
          useConsistency: values.useConsistency !== false,
          seed,
        },
      };
    }

    case 'NARRATIVA': {
      const title = values.gameTitle || 'Escena_Principal';
      const idea = values.idea?.trim() || title;
      return {
        tab,
        prompt: `Título: ${title}. Premisa: ${idea}. Expansión IA: ${values.useAIExpansion !== false ? 'Sí (GDD + Guión dual ES/EN)' : 'No'}. Voz: ${values.selectedVoice || 'Heroic Male'} (${values.useSpainSpanish ? 'ES-ES' : 'ES-MX'}, entusiasmo ${values.voiceEnthusiasm ?? 50}%, velocidad ${values.voiceSpeed ?? 1.0}x).`,
        negativePrompt: '',
        suggestedName: title,
        extraSettings: {
          idea,
          useAIExpansion: values.useAIExpansion !== false,
          selectedVoice: values.selectedVoice || 'Heroic Male',
          useSpainSpanish: Boolean(values.useSpainSpanish),
          voiceEnthusiasm: Number(values.voiceEnthusiasm ?? 50),
          voiceSpeed: Number(values.voiceSpeed ?? 1.0),
          sfxDesc: values.sfxDesc || '',
          musicDesc: values.musicDesc || '',
        },
      };
    }

    case 'NPCS': {
      const name = values.npcName || 'Mercader_NPC';
      const role = values.role || 'Mercader';
      const personality = values.personality || '';
      const trustLevel = Number(values.trustLevel ?? 35);
      const voice = values.voice || 'Wise Elder';
      const exportFormat = values.exportFormat || 'unity';

      return {
        tab,
        prompt: `NPC: ${name}. Rol: ${role}. Personalidad: ${personality || 'Por definir'}. Confianza inicial: ${trustLevel}/100. Voz: ${voice}. Formato exportación: ${exportFormat}.`,
        negativePrompt: '',
        suggestedName: name,
        extraSettings: { role, personality, trustLevel, voice, exportFormat },
      };
    }

    case 'SCRIPTS': {
      const exportFormat = values.exportFormat || 'godot';
      const filename = values.filename || 'GameLogic';
      const details = values.prompt?.trim() || 'Sistema modular del juego';

      return {
        tab,
        prompt: `Motor: ${exportFormat}. Archivo: ${filename}. Requerimiento: ${details}`,
        negativePrompt: '',
        suggestedName: filename,
        extraSettings: { exportFormat, filename, details },
      };
    }

    case 'AUDIO': {
      const category = values.category || 'music';
      const title = values.title || 'Audio_Juego';
      const isSoundscape = Boolean(values.isSoundscape);
      const isInstrumental = values.isInstrumental !== false;
      const duration = Number(values.duration ?? (category === 'sfx' && !isSoundscape ? 2 : 30));
      const bpm = Number(values.bpm ?? 110);

      const promptParts = [
        values.prompt?.trim() || title,
        category === 'music' ? `genre: ${values.genre || 'Cinematic'}, style: ${values.style || 'Epic'}, ${bpm} BPM` : (isSoundscape ? `ambient soundscape, ${bpm} BPM` : 'crisp game sound effect'),
      ];
      if (category === 'music' && !isInstrumental) {
        promptParts.push(`vocals: ${values.singerGender || 'female'}, language: ${values.language || 'ES'}`);
      }

      return {
        tab,
        prompt: promptParts.join(', '),
        negativePrompt: isInstrumental || category === 'sfx' ? 'vocals, speaking, clipping, distortion, low quality hiss' : 'clipping, distortion, low quality hiss',
        suggestedName: title,
        extraSettings: {
          category,
          title,
          isSoundscape,
          genre: values.genre,
          style: values.style,
          isInstrumental,
          singerGender: values.singerGender,
          language: values.language,
          lyrics: values.lyrics,
          bpm,
          injectDuration: values.injectDuration !== false,
          duration,
          seed,
        },
      };
    }

    case 'SUITE3D': {
      const name = values.meshName || 'Modelo_3D';
      const nestedTab = values.nestedTab || '3d_gen';
      const desc = values.prompt?.trim() || name;

      return {
        tab,
        prompt: `3D asset (${nestedTab}): ${desc}, textureQuality: ${values.textureQuality || 'detailed'}, PBR: ${values.enablePbr !== false}`,
        negativePrompt: values.negativePrompt?.trim() || 'holes, non-manifold geometry, inverted normals, chaotic mesh',
        suggestedName: name,
        extraSettings: {
          nestedTab,
          textureQuality: values.textureQuality || 'detailed',
          enablePbr: values.enablePbr !== false,
          rigSymmetry: Boolean(values.rigSymmetry),
          rigBiped: Boolean(values.rigBiped),
          useConsistency: Boolean(values.useConsistency),
          seed,
        },
      };
    }
  }
}
