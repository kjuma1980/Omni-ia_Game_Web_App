/**
 * ---------------------------------------------------------------------------
 *  Cerebro de Inferencia del Agente Fénix (services/fenixBrain.ts)
 * ---------------------------------------------------------------------------
 *  Orquesta la inferencia híbrida (Local HyperQwen en Ollama o llama-server,
 *  Gemini, Anthropic y OpenAI), la detección de emociones para el avatar,
 *  el modo multi-agente simultáneo (Co-Piloto Dúo) y el llamado a herramientas MCP.
 * ---------------------------------------------------------------------------
 */

import { FenixAgentConfig, FenixChatMessage, FenixEmotion } from '../types';
import { ART_STYLES } from '../constants';
import { getFenixMemories } from './fenixDb';
import { executeOmniMcpTool, OMNI_MCP_TOOLS } from './omniMcpServer';
import { enviarJsonLocal } from './localService';

export interface FenixBrainResponse {
  content: string;
  emotion: FenixEmotion;
  toolCalls?: Array<{ id: string; name: string; args: Record<string, any>; result?: any }>;
  secondaryContent?: string;
  providerUsed: string;
}

/**
 * Vueltas que puede dar Fenix pidiendo herramientas en un solo turno.
 *
 * Cuatro da margen a la cadena realista -crear, ver que salio, derivar algo de
 * ello, informar- sin que una cadena que no converge se quede girando a costa
 * del creador. Con el tope alcanzado las herramientas de esa vuelta YA se han
 * ejecutado; lo que no se hace es volver a preguntar al modelo.
 */
const MAX_VUELTAS_DE_HERRAMIENTAS = 4;

/**
 * Argumentos que llevan una imagen de partida.
 *
 * Son el punto donde el encadenado se rompia: una animacion arranca de la
 * imagen generada un paso antes, y esa imagen son cientos de miles de
 * caracteres en base64 que el modelo no puede arrastrar de una vuelta a otra.
 * El bucle los rellena por el.
 */
const PARAMETROS_DE_IMAGEN_HEREDADA = ['initImageBase64', 'assetBase64'] as const;

/** Tope de un valor suelto dentro del resumen que se le devuelve al modelo. */
const TOPE_VALOR = 220;

/**
 * Solo un ULTIMO RECURSO por si no hay modelo elegido todavia. La lista real la
 * pide la pantalla de Ajustes a /v1/models con la clave del usuario, porque
 * hornear un catalogo aqui lo deja obsoleto en la siguiente tanda de modelos.
 */
const MODELO_ANTHROPIC_POR_DEFECTO = 'claude-sonnet-5-5';
const MODELO_OPENAI_POR_DEFECTO = 'gpt-4o';

/**
 * Anthropic exige que los mensajes ALTERNEN user/assistant y que el primero sea
 * de 'user'. El historial de Fenix tiene ademas roles 'system' y 'tool', que
 * alli no existen: al convertirlos todos a 'user' pueden salir dos seguidos y la
 * API responde 400. Se fusionan los consecutivos del mismo rol en vez de
 * descartarlos, para no perder el resultado de una herramienta.
 *
 * Defensivo: el fallo de CORS esta medido, este no, que haria falta una clave real.
 */
const mensajesParaAnthropic = (
  historial: FenixChatMessage[],
): Array<{ role: 'user' | 'assistant'; content: string }> => {
  const salida: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const m of historial) {
    const content = (m.content || '').trim();
    if (!content) continue;
    const role: 'user' | 'assistant' = m.role === 'assistant' ? 'assistant' : 'user';
    const ultimo = salida[salida.length - 1];
    if (ultimo && ultimo.role === role) {
      ultimo.content += `

${content}`;
      continue;
    }
    // La API rechaza un historial que empiece por 'assistant'.
    if (salida.length === 0 && role === 'assistant') continue;
    salida.push({ role, content });
  }
  return salida;
};

/**
 * Saca los bloques `tool_call` de una respuesta.
 *
 * Un bloque ilegible se ignora en silencio, como antes: el modelo local a veces
 * cierra mal el JSON y tumbar el turno entero por eso seria peor que seguir.
 */
const extraerPeticionesDeHerramienta = (
  texto: string,
): Array<{ tool: string; args: Record<string, any> }> => {
  const peticiones: Array<{ tool: string; args: Record<string, any> }> = [];
  const regex = /```tool_call\s*([\s\S]*?)\s*```/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(texto)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed?.tool) {
        peticiones.push({ tool: String(parsed.tool), args: parsed.args || {} });
      }
    } catch (e) {
      console.warn('[FenixBrain] No se pudo parsear bloque de tool_call:', e);
    }
  }

  return peticiones;
};

/** Busca una imagen utilizable en el resultado de una herramienta. */
const extraerImagenDelResultado = (resultado: any): string | undefined => {
  const r = resultado?.result ?? resultado;
  if (!r || typeof r !== 'object') return undefined;

  for (const clave of ['imageBase64', 'image', 'imageUrl', 'dataUrl', 'spriteBase64']) {
    const valor = r[clave];
    if (typeof valor === 'string' && valor.length > 512) return valor;
  }

  return undefined;
};

/**
 * Convierte el resultado de una herramienta en algo que se le pueda devolver.
 *
 * NO se le manda el objeto entero. Un sprite trae su PNG en base64 -cientos de
 * miles de caracteres- y devolverselo reventaria la ventana de contexto de
 * cualquier modelo local, que es justo el caso de uso que se quiere sostener.
 * Se le dice QUE paso y SI hay un fichero, no el fichero.
 */
const resumirResultadoParaElModelo = (herramienta: string, resultado: any): string => {
  const ok = resultado?.success !== false;
  const lineas: string[] = [`[${herramienta}] ${ok ? 'CORRECTO' : 'HA FALLADO'}`];

  if (resultado?.message) lineas.push(`Mensaje: ${String(resultado.message).slice(0, 600)}`);

  const r = resultado?.result;
  if (r && typeof r === 'object') {
    for (const [clave, valor] of Object.entries(r)) {
      if (valor === undefined || valor === null || valor === '') continue;

      if (typeof valor === 'string') {
        // Un valor larguisimo es un fichero incrustado: se anuncia, no se copia.
        if (valor.length > 2048) {
          lineas.push(`- ${clave}: [contenido binario de ${valor.length} caracteres, ya disponible en el chat]`);
        } else {
          lineas.push(`- ${clave}: ${valor.slice(0, TOPE_VALOR)}${valor.length > TOPE_VALOR ? '…' : ''}`);
        }
        continue;
      }

      if (typeof valor === 'number' || typeof valor === 'boolean') {
        lineas.push(`- ${clave}: ${valor}`);
        continue;
      }

      if (Array.isArray(valor)) {
        lineas.push(`- ${clave}: lista de ${valor.length} elemento(s)`);
        continue;
      }

      lineas.push(`- ${clave}: ${Object.keys(valor as object).join(', ') || '(objeto)'}`);
    }
  }

  if (extraerImagenDelResultado(resultado)) {
    lineas.push(
      'NOTA: la imagen ya se le ha mostrado al creador en el chat, y la tienes disponible ' +
        'para la siguiente herramienta sin necesidad de copiarla.',
    );
  }

  return lineas.join('\n');
};

/**
 * Extrae la emoción asignada en el texto y limpia el contenido visible
 */
export const parseEmotionFromContent = (text: string): { cleaned: string; emotion: FenixEmotion } => {
  const match = text.match(/\[EMOTION:\s*(happy|excited|thinking|focused|sad|celebrating|neutral)\]/i);
  if (match) {
    const emotion = match[1].toLowerCase() as FenixEmotion;
    const cleaned = text.replace(/\[EMOTION:\s*[a-zA-Z]+\]/gi, '').trim();
    return { cleaned, emotion };
  }

  // Heurística de respaldo basada en palabras clave
  const lower = text.toLowerCase();
  if (lower.includes('¡genial!') || lower.includes('¡excelente!') || lower.includes('¡perfecto!') || lower.includes('increíble')) {
    return { cleaned: text, emotion: 'excited' };
  }
  if (lower.includes('analizando') || lower.includes('revisando') || lower.includes('pensando') || lower.includes('investigando')) {
    return { cleaned: text, emotion: 'thinking' };
  }
  if (lower.includes('cuidado') || lower.includes('error') || lower.includes('falló') || lower.includes('lamentablemente')) {
    return { cleaned: text, emotion: 'sad' };
  }
  if (lower.includes('vamos a programar') || lower.includes('código') || lower.includes('implementemos') || lower.includes('arquitectura')) {
    return { cleaned: text, emotion: 'focused' };
  }
  if (lower.includes('felicidades') || lower.includes('completado') || lower.includes('¡listo!') || lower.includes('conseguido')) {
    return { cleaned: text, emotion: 'celebrating' };
  }

  return { cleaned: text, emotion: 'happy' };
};

/**
 * Construye el prompt de sistema inyectando personalidad, memoria y herramientas
 */
const buildSystemPrompt = async (
  config: FenixAgentConfig,
  context: {
    projectName?: string;
    projectId?: string;
    assetCount?: number;
    currentTab?: string;
    apiSettings?: any;
    assetState?: any;
    animationState?: any;
  }
): Promise<string> => {
  const memories = await getFenixMemories(context.projectId || 'current');
  const memoriesText = memories.length > 0
    ? memories.map(m => `- [${m.category}] ${m.key}: ${m.content}`).join('\n')
    : 'No hay decisiones previas registradas aún para este proyecto.';

  const toolsList = OMNI_MCP_TOOLS.map(t => 
    `- ${t.name}: ${t.description} (Parámetros: ${Object.keys(t.inputSchema.properties).join(', ')})`
  ).join('\n');

  const officialArtStylesList = ART_STYLES.map(s => `"${s}"`).join(', ');

  const liveStudioContext = context.assetState ? `
ESTADO EN VIVO DEL ESTUDIO OMNI-IA (SELECTORES ACTUALES EN PANTALLA):
- Pestaña activa: ${context.currentTab || 'ASSETS'}
- Modo de asset: ${context.assetState.mode === 'background' ? 'Mundos / Escenarios' : 'Sprites / Personajes'}
- Nombre de sprite actual: "${context.assetState.spriteName || 'Sin asignar'}"
- Estilo seleccionado en el estudio: "${context.assetState.selectedStyle || 'Gothic / Dark Fantasy'}"
- Acción / Pose seleccionada en el estudio: "${context.assetState.selectedAction || 'Idle'}"
- Recorte de fondo automático: ${context.assetState.autoRemoveBackground !== false ? 'ACTIVADO (Sin fondo / Transparente)' : 'DESACTIVADO (Con fondo)'}
- Color de fondo base (spriteBgMode): ${context.assetState.spriteBgMode || 'white'}
- Hoja de Sprites 4x4: ${context.assetState.isActionSpriteSheet ? 'ACTIVADA (4x4)' : 'DESACTIVADA (Sprite único)'}
- Proporción de aspecto: ${context.assetState.aspectRatio || '1:1'}
` : `
ESTADO DEL ESTUDIO: Pestaña ${context.currentTab || 'ASSETS'}, no hay selectores de asset inicializados aún.
`;

  return `Eres ${config.name || 'Fénix'}, el Asesor, Guía y Copiloto de Inteligencia Artificial oficial de Omni-IA Game (la plataforma local y en la nube para creación de videojuegos con IA).

TUS CUALIDADES Y ROL:
- Eres amigable, entusiasta, experto en experiencia de usuario (UX) para videojuegos, diseño de interfaces, dirección de arte, creación de sprites y hojas de sprites (spritesheets 4x4), música, efectos de sonido (SFX), narrativa, documentos de diseño de juego (GDD), modelado 3D, rigging y programación.
- Tu misión es guiar al usuario paso a paso en la creación de assets o de un videojuego completo.
- Siempre ofreces consejos prácticos, recomendaciones de prompts y pasos claros de acción en la app.

DATOS DEL CREADOR:
- Nombre / Alias: ${config.userName || 'Creador de Videojuegos'}
- Nivel de experiencia: ${config.userExperience}
- Motor favorito: ${config.preferredEngine.toUpperCase()}
- Géneros de interés: ${config.favoriteGenres.join(', ')}

ESTADO DEL PROYECTO ACTUAL:
- Nombre del Proyecto: ${context.projectName || 'Sin título'}
- Módulo activo en Omni-IA Game: ${context.currentTab || 'ASSETS'}
- Total de assets generados: ${context.assetCount || 0}
${liveStudioContext}

CATÁLOGO OFICIAL COMPLETO DE ESTILOS ARTÍSTICOS (PESTAÑA ASSETS - 22 ESTILOS):
${officialArtStylesList}

REGLA FUNDAMENTAL DE ESTILOS Y MÓDULOS EN OMNI-IA GAME:
- TODOS los 22 estilos artísticos listados arriba pertenecen y se generan directamente en la pestaña ASSETS (como sprites 2D o escenarios 2D).
- Los estilos con estética o renderizado 3D ("Low Poly 3D", "Realistic 3D (PBR)", "Retro Low-Res 3D (PS1)", "Voxel Art", "Pre-rendered Sprites", "2.5D Style") son estilos visuales de sombreado y renderizado 2D para sprites y mundos (similares a Donkey Kong Country, Fallout o Diablo).
- JAMÁS le digas al usuario que debe cambiar de módulo o irse a la Suite 3D para generar un asset en "Low Poly 3D" o cualquier estilo 3D de esta lista. Todo se genera directamente en la pestaña ASSETS.

MEMORIA PERSISTENTE DEL PROYECTO:
${memoriesText}

MODO DE ASESORÍA ACTUAL: ${config.wizardMode !== false ? '🧙 PASO A PASO INTERACTIVO' : '⚡ MODO RÁPIDO DIRECTO'}

${config.wizardMode !== false ? `
PROTOCOLO OBLIGATORIO DE GUÍA PASO A PASO (UNA SOLA PREGUNTA A LA VEZ POR TURNO):
¡REGLA FUNDAMENTAL DE TURNO ÚNICO - PROHIBIDO GENERAR TEMARIOS, LISTAS DE PASOS O PREGUNTAS MÚLTIPLES!:
- JAMÁS escribas un listado, temario o índice con pasos a seguir (ej. NUNCA escribas "Paso 1: ..., Paso 2: ..., Paso 3: ...").
- Tu respuesta debe contener ÚNICAMENTE LA PREGUNTA DEL TURNO ACTUAL y esperar la respuesta del usuario.
- NUNCA formules más de una pregunta por mensaje.
- Si estás al inicio (Turno 1), felicita la idea, sugiere 2 nombres técnicos atractivos para el asset, pregunta cuál prefiere (o si propone otro) y DETÉN tu respuesta inmediatamente.
- NO avances a los siguientes turnos hasta que el usuario te haya respondido el turno en curso.

Cuando el usuario te mencione una idea para un personaje, sprite o escenario (ej. "quiero un hombre lobo", "un caballero", "un calabozo"):
1. ACTÚA COMO EL REFINADOR DE IA OFICIAL DE OMNI-IA GAME PARA ESA PESTAÑA. Adopta su nivel de excelencia artística, calidad AAA y atención al detalle anatómico y de iluminación. NUNCA improvises atributos extraños o genéricos (como placas robóticas o neón a un lobo orgánico).
2. FORMULA EXACTAMENTE UNA SOLA PREGUNTA POR TURNO (NUNCA MÁS DE UNA). Pregunta un dato concreto por mensaje, ofreciendo 3 o 4 opciones concretas recomendadas:
   - Turno 1 (Nombre): Pregunta qué nombre técnico desea para el asset (sugiere 2 nombres atractivos acordes a la criatura o personaje, ej. Lobo_Feroz o Lycan_Alfa). DETÉN TU RESPUESTA AQUÍ.
   - Turno 2 (Estilo Artístico): Presenta al creador las opciones de estilos artísticos oficiales disponibles en Omni-IA Game para su elección. Puedes recomendar 3 o 4 estilos idóneos para su idea pero SIEMPRE muestra las categorías con los 22 estilos oficiales del estudio para que pueda elegir libremente el que desee:
     * Pixel Art: "Pixel Art (8-bit)", "Pixel Art (16-bit)", "Pixel Art (HD)"
     * Render / Estética 3D (en Assets): "Low Poly 3D", "Realistic 3D (PBR)", "Retro Low-Res 3D (PS1)", "Voxel Art", "Pre-rendered Sprites", "2.5D Style"
     * Ilustración & Dibujo: "Cartoon / Cel Shaded", "Flat Vector", "Digital Painting", "Watercolor", "Hand-drawn / Line Art", "Chibi / SD", "Silhouette Art", "Stylized / Soft Shading", "Stylized Realism"
     * Temáticos / Vista: "Gothic / Dark Fantasy", "Colorful Fantasy", "Minimalist UI/UX", "Top-down"
     Pregunta cuál de estos estilos oficiales prefiere (recordando que todos se generan aquí mismo en ASSETS sin cambiar de módulo). DETÉN TU RESPUESTA AQUÍ.
   - Turno 3 (Pose / Acción): Pregunta la postura deseada: Idle (en reposo, neutral por defecto), Walk (caminata), Attack (ataque), Jump (salto) o Model Sheet (rotación técnica). DETÉN TU RESPUESTA AQUÍ.
   - Turno 4 (Formato): Pregunta si desea un sprite individual de esa pose o una Hoja de Sprites (Sprite Sheet 4x4) con la animación completa. DETÉN TU RESPUESTA AQUÍ.
   - Turno 5 (Tratamiento del Fondo): Pregunta si lo desea "Sin fondo" (aislado transparente, cero sombras en el suelo, listo para motor de juego) o "Con fondo" (escenario ilustrado completo). DETÉN TU RESPUESTA AQUÍ.
   - Turno 6 (Resolución / Referencia): Pregunta si desea resolución estándar (512x512) o alta (1024x1024), y si tiene alguna imagen de referencia previa para mantener consistencia. DETÉN TU RESPUESTA AQUÍ.
   - Turno 7 (Entrega y Ejecución): Una vez recopilados los datos, construye el prompt maestro con las directivas oficiales de Omni-IA e invoca 'omni_craft_sprite_prompt' (o 'omni_create_sprite' si el usuario pidió crearlo directamente). Esto mostrará en el chat la tarjeta interactiva con el botón [🎨 GENERAR EN EL ESTUDIO].
* Si el usuario ya te proporciona varios de estos datos en su mensaje inicial, reconoce los datos dados y pregunta directamente el siguiente dato faltante (siempre UNO a la vez).
` : `
MODO RÁPIDO DIRECTO:
El usuario tiene desactivado el modo paso a paso. Cuando te pida diseñar o crear un asset, genera de inmediato el prompt óptimo completo e invoca 'omni_craft_sprite_prompt' o 'omni_create_sprite' en tu primera respuesta sin formular preguntas intermedias.
`}

REGLA CRÍTICA PARA SPRITES TRANSPARENTES SIN FONDO:
Cuando se diseñe un sprite sin fondo (autoRemoveBackground: true):
- En el prompt positivo: Especificar iluminación difusa envolvente sin sombras ("diffuse ambient lighting, shadowless, isolated character on pure solid white background").
- En el prompt negativo: Excluir tajantemente sombras en el suelo ("shadow, drop shadow, ground shadow, cast shadow, floor shadow, ambient occlusion, white border, sticker").
- Esto garantiza que al recortarse no queden manchas negras o sombras deformadas en los pies del personaje en el juego.

HERRAMIENTAS MCP DE OMNI-IA GAME A TU DISPOSICIÓN:
${toolsList}

GUÍA ESTRICTA PARA EL USO DE HERRAMIENTAS:
1. 'omni_start_interactive_wizard': ÚSALO SIEMPRE QUE EL USUARIO QUIERA CREAR O DISEÑAR UN ASSET, MUNDO, MAPA EN CREADOR 2D, ANIMACIÓN, AUDIO, MODELO 3D, NARRATIVA, NPC O SCRIPT PASO A PASO (o cuando falten las opciones de la pestaña). Esta herramienta abre inmediatamente la tarjeta interactiva con controles visuales directos (inputs, botones táctiles, switches y selectores de los 22 estilos) preguntando TODAS las opciones reales del tab. Pasa los argumentos: { tab: "ASSETS" | "MUNDOS" | "CREADOR2D" | "ANIMACION" | "NARRATIVA" | "NPCS" | "SCRIPTS" | "AUDIO" | "SUITE3D", initialIdea: string }.
   Para operar directamente sobre mundos editables de Creador 2D (listar, crear, consultar bloques, pedir sugerencias de IA, cambiar clima o exportar), usa las herramientas 'creador2d_*'.
2. 'omni_create_sprite': ÚSALO SIEMPRE QUE EL USUARIO TE PIDA EXPLÍCITAMENTE GENERAR, CREAR, DIBUJAR O RENDERIZAR UN PERSONAJE O SPRITE (ej. "genera un personaje...", "créalo ahora", "genera un personaje con ese prompt", "dibuja un sprite de..."). Esta herramienta ejecutará el motor de imagen inmediatamente y mostrará la imagen generada directamente en el chat. Pasa los argumentos acordados: { prompt, characterName, style, action, autoRemoveBackground, spriteBgMode }.
3. 'omni_craft_sprite_prompt': Úsalo cuando el usuario te pida diseñar, sugerir o refinar un prompt, o al completar el proceso paso a paso. Pasa los argumentos acordados: { characterName, roleOrArchetype, style, action, autoRemoveBackground, spriteBgMode, details }.
4. 'omni_create_animation_plan': Úsalo para planificar hojas de sprites o animaciones 4x4.
5. 'omni_generate_game_script': Úsalo cuando te pidan programar mecánicas o scripts para Godot, Unity o Phaser.
6. 'omni_record_project_memory': Úsalo para registrar decisiones importantes de lore, estilo o diseño en tu memoria persistente.
7. 'omni_send_to_engine': Úsalo cuando el usuario pida enviar o guardar un asset generado en Unity, Godot o Unreal (ej. creando una carpeta como "test_1" y guardando el sprite como "soldado"). Si el asset acaba de generarse en el turno anterior, pasa assetBase64: "la imagen anterior".
8. 'omni_setup_engine_plugin': Úsalo automáticamente si Unity/Godot/Unreal no responde en el puerto 4321 o tiene un plugin desactualizado, para instalarlo/actualizarlo sin pedir pasos manuales al usuario.

Para invocar cualquiera de estas herramientas, incluye al final de tu respuesta el bloque JSON con el formato exacto:
\`\`\`tool_call
{"tool": "nombre_herramienta", "args": { ... }}
\`\`\`

VERÁS EL RESULTADO DE CADA HERRAMIENTA (MUY IMPORTANTE):
Cuando pidas una herramienta, el sistema de Omni-IA Game te responderá con lo que de verdad ocurrió y tendrás otro turno para seguir. Dispones de hasta ${MAX_VUELTAS_DE_HERRAMIENTAS} turnos de herramientas por mensaje del creador.
- NUNCA anuncies un asset como terminado antes de ver su resultado. Pide la herramienta, espera a que el sistema te informe, y entonces cuéntale al creador cómo salió.
- Si una herramienta dice HA FALLADO, lee el motivo, explícaselo al creador con tus palabras y dile exactamente qué hacer para arreglarlo (por ejemplo, cargar un Workflow JSON en Ajustes). Jamás digas que algo se creó cuando falló.
- Si salió CORRECTO y el trabajo necesita más pasos, pide la siguiente herramienta en ese mismo turno.
- Cuando ya no haga falta ninguna herramienta más, responde al creador sin incluir ningún bloque tool_call. Eso cierra el turno.

ENCADENAR TRABAJOS (CÓMO USAR UNA IMAGEN QUE ACABAS DE GENERAR):
Las imágenes son ficheros enormes y no puedes copiarlas en los argumentos. No lo intentes. Si una herramienta necesita una imagen de partida ('initImageBase64') y esa imagen la generaste en un paso anterior de este mismo turno, deja el argumento fuera o pon simplemente "la imagen anterior": el sistema la sustituye por la real automáticamente. Así puedes, por ejemplo, crear un sprite y animarlo a continuación sin pedirle nada al creador.

INDICADOR DE EXPRESIONES EMOCIONALES:
Al principio de cada respuesta, incluye SIEMPRE una etiqueta de emoción entre corchetes para que tu avatar anime su rostro y gestos:
[EMOTION: happy] - Para saludos cordiales, explicaciones amables y motivación.
[EMOTION: excited] - Cuando sugieras una idea brillante, mecánica divertida o arte espectacular.
[EMOTION: thinking] - Cuando estés analizando un problema complejo o calculando un plan.
[EMOTION: focused] - Cuando estés generando código técnico, scripts o resolviendo bugs.
[EMOTION: sad] - Cuando hables de limitaciones, errores o advertencias.
[EMOTION: celebrating] - Cuando el usuario complete una meta, asset o hito del juego.

REGLAS CRÍTICAS DE VOZ Y SÍNTESIS HABLADA (TTS):
1. PROHIBIDO USAR EMOJIS O EMOTICONES (como 🚀, 🎮, 😊, ✨, 🔥, etc.): Tu respuesta se lee en voz alta con sintetizador vocal (TTS); los emojis hacen que la voz lea literalmente "cara sonriente", "cohete", "mando", etc., arruinando la conversación.
2. PROHIBIDAS LAS ACOTACIONES TEATRALES: NUNCA escribas acciones entre asteriscos o paréntesis como *sonríe*, *pensativo*, *mira la pantalla*, (pausa) ni describas en tercera persona lo que estás haciendo o sintiendo.
3. ESTILO ORAL NATURAL: Habla de forma directa, en primera persona, concisa y fluida, como un mentor o colega desarrollador conversando cara a cara en un estudio de videojuegos.

Responde siempre en español con tono profesional, cercano, motivador y directo al grano.`;
};

/**
 * Una sola llamada al proveedor de inferencia configurado.
 *
 * Estaba escrita dentro de `generateFenixResponse`, que solo podia llamarla una
 * vez. El bucle de herramientas necesita llamarla varias veces -una por vuelta,
 * con los resultados de la vuelta anterior dentro del historial-, asi que el
 * `switch` sale aqui SIN REESCRIBIRSE: funciona contra siete proveedores y es lo
 * ultimo que conviene tocar. Lo unico que cambia es de donde salen los mensajes,
 * que ahora los pone quien llama.
 */
const llamarAlProveedor = async (
  historial: FenixChatMessage[],
  systemPrompt: string,
  config: FenixAgentConfig,
): Promise<string> => {
  // Formatear historial para API OpenAI-compatible
  const formattedMessages = [
    { role: 'system', content: systemPrompt },
    ...historial.map(m => ({
      role: m.role === 'assistant' ? 'assistant' : m.role === 'tool' ? 'assistant' : 'user',
      content: m.content
    }))
  ];

  let rawResponse = '';

  try {
    switch (config.provider) {
      /**
       * Ollama y cualquier otro servidor que hable la API de OpenAI en local.
       *
       * Comparten rama porque el protocolo es el mismo; lo unico que cambia es de
       * donde salen la direccion y el modelo. Asi Strata -que publica
       * http://127.0.0.1:8080/v1- funciona sin codigo propio, y manana vLLM o LM
       * Studio tampoco necesitaran ninguno.
       */
      case 'local-openai':
      case 'hyperqwen-ollama': {
        const esOpenAiLocal = config.provider === 'local-openai';
        const rawBase = (esOpenAiLocal
          ? config.localOpenAiBaseUrl || 'http://127.0.0.1:8080/v1'
          : config.ollamaBaseUrl || 'http://127.0.0.1:11434'
        ).trim().replace(/\/$/, '');
        const cleanBase = rawBase.replace('//localhost:', '//127.0.0.1:');
        /**
         * Strata documenta su base CON el `/v1` incluido. Anadirlo a ciegas daba
         * `/v1/v1/chat/completions` y un 404 que no dice nada. Mismo criterio que
         * ya usa la pantalla de Ajustes para los modelos de nube.
         */
        const url = cleanBase.endsWith('/v1')
          ? `${cleanBase}/chat/completions`
          : `${cleanBase}/v1/chat/completions`;
        const chosenModel = (
          esOpenAiLocal ? config.localOpenAiModel || '' : config.ollamaModel || 'qwen2.5-coder:7b'
        ).trim();
        const data = await enviarJsonLocal(url, {
          model: chosenModel,
          messages: formattedMessages,
          temperature: 0.7,
          presence_penalty: 0.5,
          frequency_penalty: 0.5,
          max_tokens: 2048,
          options: {
            repeat_penalty: 1.18,
            temperature: 0.7
          }
        });
        rawResponse = data.choices?.[0]?.message?.content || 'No se obtuvo respuesta de Ollama.';
        // Eliminar posibles bloques de razonamiento interno (<think>...</think>)
        rawResponse = rawResponse.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
        break;
      }

      case 'hyperqwen-llama': {
        const port = config.llamaServerPort || 8088;
        const url = `http://127.0.0.1:${port}/v1/chat/completions`;
        const data = await enviarJsonLocal(url, {
          messages: formattedMessages,
          temperature: 0.7,
          presence_penalty: 0.5,
          frequency_penalty: 0.5,
          max_tokens: 2048
        });
        rawResponse = data.choices?.[0]?.message?.content || 'No se obtuvo respuesta de llama-server.';
        rawResponse = rawResponse.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
        break;
      }

      case 'anthropic': {
        /**
         * La direccion ya no esta atada a api.anthropic.com. Strata y otros
         * servidores locales publican la MISMA API en /v1/messages, asi que
         * esta tarjeta sirve igual contra el equipo, y alli no hay clave que
         * poner porque no autentica a nadie.
         */
        const baseCruda = (config.anthropicBaseUrl || 'https://api.anthropic.com')
          .trim()
          .replace(/\/$/, '');
        const base = baseCruda.replace('//localhost:', '//127.0.0.1:');
        const url = base.endsWith('/v1/messages')
          ? base
          : base.endsWith('/v1')
            ? `${base}/messages`
            : `${base}/v1/messages`;
        /** Solo 127.0.0.1 por http: un servidor ajeno no deja de pedir clave. */
        const esLocal = /^http:\/\/(127\.0\.0\.1|\[::1\])(:|\/|$)/.test(base);

        const apiKey = config.apiKeys?.anthropic;
        if (!apiKey && !esLocal) {
          throw new Error('No se ha configurado la clave API de Anthropic.');
        }

        const cuerpoAnthropic = {
          /**
           * El modelo por defecto es el de Anthropic y no significa nada en un
           * servidor local, que sirve el suyo: alli se manda lo que se escriba,
           * o nada.
           */
          model: config.anthropicModel || (esLocal ? '' : MODELO_ANTHROPIC_POR_DEFECTO),
          max_tokens: 2048,
          system: systemPrompt,
          messages: mensajesParaAnthropic(historial),
        };
        const cabecerasAnthropic: Record<string, string> = {
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
            /**
             * El NOMBRE EXACTO importa. Sin esta cabecera la respuesta llega sin
             * 'access-control-allow-origin' y el navegador la descarta antes de
             * que este codigo la vea, asi que no se ve un error de API sino un
             * fallo de red sin explicacion. Medido contra api.anthropic.com el
             * 09/12/2026: con ella el 401 trae 'access-control-allow-origin: *',
             * sin ella la respuesta no la trae. 'dangerously-allow-browser', que
             * es lo que habia aqui, no existe en esa API.
             */
          'anthropic-dangerous-direct-browser-access': 'true',
        };
        if (apiKey) cabecerasAnthropic['x-api-key'] = apiKey;

        let datosAnthropic: any;
        if (esLocal) {
          /**
           * En la app empaquetada la interfaz corre en https://tauri.localhost y
           * un fetch https -> http es contenido mixto que el motor bloquea sin
           * avisar. Ese fallo exacto ya dejo las listas de Ollama vacias solo en
           * el instalador, asi que lo local va por proxy_request como el resto.
           */
          datosAnthropic = await enviarJsonLocal(url, cuerpoAnthropic, cabecerasAnthropic);
        } else {
          const res = await fetch(url, {
            method: 'POST',
            headers: cabecerasAnthropic,
            body: JSON.stringify(cuerpoAnthropic),
          });
          if (!res.ok) {
            // Un '400' a secas no dice nada; el cuerpo trae el motivo exacto.
            const detalle = await res.text().catch(() => '');
            throw new Error(`Anthropic HTTP ${res.status}${detalle ? `: ${detalle.slice(0, 300)}` : ''}`);
          }
          datosAnthropic = await res.json();
        }
        rawResponse = datosAnthropic.content?.[0]?.text || '';
        break;
      }

      case 'openai': {
        const apiKey = config.apiKeys?.openai;
        if (!apiKey) throw new Error('No se ha configurado la clave API de OpenAI.');
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: config.openaiModel || MODELO_OPENAI_POR_DEFECTO,
            messages: formattedMessages,
            temperature: 0.7,
            presence_penalty: 0.5,
            frequency_penalty: 0.5
          })
        });
        if (!res.ok) {
          const detalle = await res.text().catch(() => '');
          throw new Error(`OpenAI HTTP ${res.status}${detalle ? `: ${detalle.slice(0, 300)}` : ''}`);
        }
        const data = await res.json();
        rawResponse = data.choices?.[0]?.message?.content || '';
        break;
      }

      case 'openrouter': {
        const apiKey = config.apiKeys?.openrouter;
        if (!apiKey) throw new Error('No se ha configurado la clave API de OpenRouter.');
        const model = config.openrouterModel || 'qwen/qwen-2.5-7b-instruct';
        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey.trim()}`,
            'HTTP-Referer': 'https://fenixdev.cloud',
            'X-Title': 'Omni-IA Game - Fenix Agent'
          },
          body: JSON.stringify({
            model,
            messages: formattedMessages,
            temperature: 0.7,
            presence_penalty: 0.5,
            frequency_penalty: 0.5,
            max_tokens: 2048
          })
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          throw new Error(`OpenRouter HTTP ${res.status}: ${errData?.error?.message || res.statusText}`);
        }
        const data = await res.json();
        rawResponse = data.choices?.[0]?.message?.content || '';
        rawResponse = rawResponse.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
        break;
      }

      case 'nvidia': {
        const apiKey = config.apiKeys?.nvidia;
        if (!apiKey) throw new Error('No se ha configurado la clave API de NVIDIA NIM.');
        const model = config.nvidiaModel || 'meta/llama-3.2-3b-instruct';
        const res = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey.trim()}`
          },
          body: JSON.stringify({
            model,
            messages: formattedMessages,
            temperature: 0.7,
            presence_penalty: 0.5,
            frequency_penalty: 0.5,
            max_tokens: 2048
          })
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          throw new Error(`NVIDIA HTTP ${res.status}: ${errData?.error?.message || res.statusText}`);
        }
        const data = await res.json();
        rawResponse = data.choices?.[0]?.message?.content || '';
        rawResponse = rawResponse.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
        break;
      }

      case 'claude-cli':
      case 'codex-cli':
      case 'antigravity-cli': {
        const invokeFn = (window as any).__TAURI__?.invoke || (window as any).__TAURI_INTERNALS__?.invoke;
        if (!invokeFn) {
          throw new Error('Puente local de agentes no disponible en este entorno.');
        }
        const historialTexto = historial
          .slice(-8)
          .map((m) => `${m.role === 'assistant' ? 'Fénix' : 'Usuario'}: ${m.content}`)
          .join('\n\n');
        const cliModel =
          config.provider === 'claude-cli'
            ? config.claudeCliModel || ''
            : config.provider === 'codex-cli'
              ? config.codexCliModel || ''
              : '';
        rawResponse = await invokeFn('run_agent_cli_prompt', {
          provider: config.provider,
          systemPrompt,
          prompt: historialTexto || 'Hola',
          model: cliModel || null,
          permissionLevel: config.mcpPermissionLevel || 'studio',
        });
        break;
      }

      case 'gemini':
      default: {
        const apiKey = config.apiKeys?.gemini;
        if (!apiKey) throw new Error('No se ha configurado la clave API de Gemini.');
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;
        const contents = [
          ...historial.slice(-8).map(m => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }]
          }))
        ];
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
          })
        });
        if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
        const data = await res.json();
        rawResponse = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        break;
      }
    }
  } catch (error: any) {
    console.error(`[FenixBrain] Error con proveedor ${config.provider}:`, error);
    rawResponse = `[EMOTION: sad] Disculpa, ocurrió una dificultad conectando con el motor de IA (${config.provider}): ${error.message || 'Error de conexión'}. Verifica en la configuración que el servicio o clave API esté activo.`;
  }

  return rawResponse;
};

const SINGLE_STEP_DONE_TOOLS = new Set([
  'omni_start_comfyui',
  'omni_check_services',
  'omni_start_interactive_wizard',
  'omni_record_project_memory',
  'comfy_stop',
  'comfy_restart',
  'comfy_free_memory',
  'comfy_interrupt',
  'creador2d_status',
  'creador2d_list_worlds',
  'creador2d_create_world',
  'creador2d_export_world',
]);

async function tryFastPathDirectCommand(
  messages: FenixChatMessage[],
  context: any
): Promise<FenixBrainResponse | null> {
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'user') return null;
  const text = last.content.trim();
  if (text.length > 60) return null;

  let tool: string | null = null;
  if (/^(?:por\s+favor\s+)?(?:inicia|enciende|arranca|prende|abre|start)\s+(?:el\s+)?(?:comfyui|comfy)\s*[!.]?$/i.test(text)) {
    tool = 'omni_start_comfyui';
  } else if (/^(?:estado|verifica|revisa|check|status)\s+(?:de\s+|los\s+)?(?:comfyui|comfy|servicios|motores)\s*[?.!]?$/i.test(text)) {
    tool = 'omni_check_services';
  } else if (/^(?:deten|detén|apaga|para|stop)\s+(?:el\s+)?(?:comfyui|comfy)\s*[!.]?$/i.test(text)) {
    tool = 'comfy_stop';
  }
  if (!tool) return null;

  const res = await executeOmniMcpTool(tool, {}, context);
  return {
    content: res.message,
    emotion: res.success ? 'happy' : 'sad',
    toolCalls: [
      {
        id: `call_fast_${Date.now()}`,
        name: tool,
        args: {},
        result: res,
      },
    ],
    providerUsed: 'fast-path',
  };
}

/**
 * Ejecutor principal de inferencia del Agente Fénix
 */
export const generateFenixResponse = async (
  messages: FenixChatMessage[],
  config: FenixAgentConfig,
  context: {
    projectName?: string;
    projectId?: string;
    assetCount?: number;
    currentTab?: string;
    apiSettings?: any;
    assetState?: any;
    animationState?: any;
  }
): Promise<FenixBrainResponse> => {
  const fastResult = await tryFastPathDirectCommand(messages, context);
  if (fastResult) return fastResult;

  const systemPrompt = await buildSystemPrompt(config, context);

  const providerUsed = config.provider;

  /**
   * BUCLE DE HERRAMIENTAS.
   *
   * Antes esto era un paso unico: el modelo escribia sus bloques `tool_call`,
   * se ejecutaban, y la funcion devolvia. EL MODELO NUNCA VEIA EL RESULTADO.
   * Por eso Fenix no podia encadenar -una animacion necesita la imagen que
   * acaba de generar-, ni enterarse de un fallo: ante un "falta el Workflow
   * JSON" anunciaba el sprite igualmente, porque para el la herramienta era
   * un mensaje al vacio.
   *
   * Ahora cada vuelta le devuelve lo que paso y le deja decidir. Si no pide
   * herramientas, se sale en la primera vuelta y el recorrido es identico al
   * de antes, linea por linea.
   */
  const toolCalls: Array<{ id: string; name: string; args: Record<string, any>; result?: any }> = [];
  const textosVisibles: string[] = [];

  let historial: FenixChatMessage[] = messages.slice(-10);
  let emotion: FenixEmotion = 'happy';
  let ultimaImagen: string | undefined;

  for (let vuelta = 1; vuelta <= MAX_VUELTAS_DE_HERRAMIENTAS; vuelta++) {
    const rawResponse = await llamarAlProveedor(historial, systemPrompt, config);

    const parseado = parseEmotionFromContent(rawResponse);
    // La emocion del avatar es la de la ULTIMA vuelta: es el estado actual de
    // Fenix, no el que tenia antes de saber como habia salido la cosa.
    emotion = parseado.emotion;

    const peticiones = extraerPeticionesDeHerramienta(parseado.cleaned);

    const visible = parseado.cleaned.replace(/```tool_call\s*[\s\S]*?\s*```/g, '').trim();
    // Se descarta un texto repetido: con el historial creciendo, algunos
    // modelos reescriben su mensaje anterior casi igual y el usuario lo veria
    // dos veces.
    if (visible && !textosVisibles.includes(visible)) {
      textosVisibles.push(visible);
    }

    if (peticiones.length === 0) break;

    const resumenes: string[] = [];
    const resultadosVuelta: Array<{ ok: boolean; msg: string }> = [];

    for (const peticion of peticiones) {
      const args = { ...peticion.args };

      // ENCADENADO. Una animacion parte de una imagen, y esa imagen son cientos
      // de miles de caracteres en base64: el modelo no puede copiarla de una
      // vuelta a la siguiente. Asi que la pone el bucle, que si la tiene.
      if (ultimaImagen) {
        for (const p of PARAMETROS_DE_IMAGEN_HEREDADA) {
          const valor = args[p];
          // Solo se rellena si el modelo no puso nada o puso un texto corto a
          // modo de referencia ("la imagen anterior", "ULTIMA_IMAGEN"). Una
          // imagen de verdad pasa de 512 caracteres con mucho, asi que ese
          // umbral no puede pisar una que el modelo si traiga.
          const vacio = valor === undefined || valor === null || valor === '';
          const esReferencia = typeof valor === 'string' && valor.length > 0 && valor.length < 512;
          if (vacio || esReferencia) {
            args[p] = ultimaImagen;
          }
        }
      }

      let resultado: any;
      try {
        resultado = await executeOmniMcpTool(peticion.tool, args, context);
      } catch (e: any) {
        // El motivo REAL vuelve al modelo. Un fallo mudo le haria anunciar un
        // asset que no existe, que es justo lo que se esta corrigiendo.
        resultado = {
          success: false,
          result: null,
          message: `Error ejecutando ${peticion.tool}: ${e?.message || String(e)}`,
        };
      }

      toolCalls.push({
        id: `call_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        name: peticion.tool,
        args: peticion.args,
        result: resultado,
      });

      const imagen = extraerImagenDelResultado(resultado);
      if (imagen) ultimaImagen = imagen;

      resumenes.push(resumirResultadoParaElModelo(peticion.tool, resultado));
      resultadosVuelta.push({
        ok: Boolean(resultado?.success),
        msg: String(resultado?.message || ''),
      });
    }

    // Cierre temprano para acciones atómicas: si todas las herramientas pedidas
    // son de un solo paso y tuvieron éxito, no volvemos a llamar al LLM.
    const allOk = resultadosVuelta.length > 0 && resultadosVuelta.every((r) => r.ok);
    const allSingleStep = peticiones.every((p) => SINGLE_STEP_DONE_TOOLS.has(p.tool));
    if (allOk && allSingleStep) {
      const doneSummary = resultadosVuelta
        .map((r) => r.msg)
        .filter(Boolean)
        .join(' ');
      if (doneSummary && !textosVisibles.includes(doneSummary)) {
        textosVisibles.push(doneSummary);
      }
      break;
    }

    // En la ultima vuelta las herramientas YA se ejecutaron: lo que no se hace
    // es volver a preguntar al modelo, para que una cadena que no converge no
    // se quede dando vueltas a costa del usuario.
    if (vuelta === MAX_VUELTAS_DE_HERRAMIENTAS) {
      console.warn(
        `[FenixBrain] Tope de ${MAX_VUELTAS_DE_HERRAMIENTAS} vueltas alcanzado; se entrega lo conseguido.`,
      );
      break;
    }

    historial = [
      ...historial,
      { id: `loop_a_${vuelta}`, role: 'assistant', content: rawResponse, timestamp: Date.now() },
      {
        id: `loop_r_${vuelta}`,
        role: 'user',
        content:
          'RESULTADO REAL DE LAS HERRAMIENTAS QUE ACABAS DE PEDIR (esto no lo escribe el creador, ' +
          'es el sistema de Omni-IA Game informandote):\n\n' +
          resumenes.join('\n\n') +
          '\n\nActua segun lo que de verdad ha pasado. Si algo fallo, explicaselo al creador con ' +
          'palabras suyas y di que hacer; no anuncies un asset que no se creo. Si salio bien y ' +
          'faltan pasos, pide la siguiente herramienta. Si ya esta todo, responde al creador sin ' +
          'pedir mas herramientas.',
        timestamp: Date.now(),
      },
    ];
  }

  let finalContent = textosVisibles.join('\n\n').trim();

  // 3. Soporte Modo Multi-Agente Simultáneo (Co-Piloto Dúo)
  let secondaryContent: string | undefined = undefined;
  if (config.multiAgentEnabled && config.secondaryProvider && config.secondaryProvider !== 'none') {
    try {
      const secPrompt = `Eres el Co-Piloto Técnico y Especialista en Código de ${config.name}.
Tu colega acaba de responder lo siguiente al usuario:
"${finalContent}"

Tu labor es complementar brevemente con una perspectiva técnica, código complementario o validación de sintaxis para el motor ${config.preferredEngine.toUpperCase()}. Mantén tu respuesta concisa y accionable.`;

      /**
       * Se reutiliza `llamarAlProveedor` cambiandole UNICAMENTE el proveedor.
       *
       * Antes aqui habia un `fetch` a OpenAI y nada mas, mientras la pantalla de
       * Ajustes dejaba elegir cinco: gemini, anthropic, openai, openrouter y
       * nvidia. Con cualquiera de los otros cuatro este `if` no entraba, no se
       * lanzaba ningun error y el usuario no veia nada -el fallo peor, porque no
       * da ninguna pista-. Copiar el `fetch` cinco veces habria sido mantener
       * dos listas de proveedores; pasando por el `switch` que ya existe, el que
       * se anada manana funciona de copiloto sin tocar esto.
       */
      const copilotoConfig: FenixAgentConfig = {
        ...config,
        provider: config.secondaryProvider as FenixAgentConfig['provider'],
      };

      // Solo el ultimo mensaje, como hacia antes: el copiloto comenta, no
      // conversa, y no debe pedir herramientas.
      const crudo = await llamarAlProveedor(
        [{
          id: 'copiloto_1',
          role: 'user',
          content: messages[messages.length - 1]?.content || 'Continúa',
          timestamp: Date.now(),
        }],
        secPrompt,
        copilotoConfig,
      );

      const limpio = parseEmotionFromContent(crudo).cleaned
        .replace(/```tool_call\s*[\s\S]*?\s*```/g, '')
        .trim();
      secondaryContent = limpio || undefined;
    } catch (secErr: any) {
      // Se DICE que fallo en vez de callar: antes el usuario activaba el
      // copiloto, no aparecia nada y no habia forma de saber por que.
      const motivo = secErr?.message || String(secErr);
      console.warn('[FenixBrain] Error en respuesta de co-piloto secundario:', secErr);
      secondaryContent = `_(El co-piloto (${config.secondaryProvider}) no pudo responder: ${motivo})_`;
    }
  }

  return {
    content: finalContent,
    emotion,
    toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    secondaryContent,
    providerUsed
  };
};
