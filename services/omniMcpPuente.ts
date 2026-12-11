/**
 * ---------------------------------------------------------------------------
 *  Puente hacia los agentes externos  (services/omniMcpPuente.ts)
 * ---------------------------------------------------------------------------
 *  Conecta Omni-IA Game con `scripts/omni-mcp-bridge.mjs` para que Claude
 *  Desktop, Cursor o Antigravity puedan usar las herramientas de esta
 *  aplicacion: los mismos proveedores, los mismos workflows y las mismas
 *  opciones que el usuario tiene en Ajustes.
 *
 *  LA APLICACION PREGUNTA, NO ESCUCHA. Dos motivos:
 *
 *    - Empaquetada, la interfaz corre en `https://tauri.localhost` y una
 *      peticion a `http://127.0.0.1` es contenido mixto: el motor la bloquea
 *      antes de que salga. Por eso todo va por `pedirJsonLocal` y
 *      `enviarJsonLocal`, que pasan por el proxy nativo de Rust.
 *    - Abrir un puerto desde aqui exigiria un servidor HTTP en Rust, es decir
 *      tocar `lib.rs`, que esta en produccion y funcionando.
 *
 *  Es el mismo patron que el agente de OmniDeploy usa con su relay, y por las
 *  mismas razones.
 *
 *  NO ESTORBA SI EL PUENTE NO ESTA. Sin puente abierto cada intento falla al
 *  instante y el sondeo se espacia a un minuto. Quien no use agentes externos
 *  no nota que esto existe.
 * ---------------------------------------------------------------------------
 */

import { pedirJsonLocal, enviarJsonLocal } from './localService';
import { OMNI_MCP_TOOLS, executeOmniMcpTool } from './omniMcpServer';
import { ProjectData } from '../types';

const PUERTO = 4315;
const BASE = `http://127.0.0.1:${PUERTO}`;

/**
 * Espera entre intentos cuando el puente no responde.
 *
 * Eran 60 s, y se midio lo que costaba: al levantar el puente, la aplicacion
 * tardaba 54 s en reconectar. Claude Desktop pide el catalogo al conectarse y
 * se queda con el que recibe, asi que veia CERO herramientas y habia que
 * reiniciarlo: parecia que Omni no sabia hacer nada. Una conexion rechazada en
 * el bucle local es inmediata y no cuesta nada, de modo que reintentar cada
 * pocos segundos no gasta lo que ahorra.
 */
const ESPERA_SIN_PUENTE_MS = 4_000;

/** Respiro entre sondeos consecutivos con el puente vivo. */
const ESPERA_ENTRE_SONDEOS_MS = 250;

export interface ContextoPuente {
  projectName?: string;
  projectId?: string;
  assetCount?: number;
  preferredEngine?: string;
  apiSettings?: ProjectData['apiSettings'];
  currentTab?: string;
}

let corriendo = false;
let detener = false;

/** Lo ultimo que se supo del puente, para pintarlo en la interfaz si se quiere. */
export const estadoPuente: { conectado: boolean; ultimoError: string | null } = {
  conectado: false,
  ultimoError: null,
};

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Publica el catalogo de herramientas en el puente.
 *
 * El catalogo sale de `OMNI_MCP_TOOLS` y de ningun otro sitio. Es lo que evita
 * que vuelva a haber dos listas: antes el servidor MCP externo llevaba las
 * suyas escritas aparte y acabaron divergiendo -14 aqui contra 5 alli-, con
 * una que ademas prometia generar y devolvia un prompt.
 */
const saludar = async (): Promise<boolean> => {
  try {
    await enviarJsonLocal(`${BASE}/app/hello`, {
      tools: OMNI_MCP_TOOLS,
      app: 'Omni-IA Game',
    });
    return true;
  } catch {
    return false;
  }
};

/**
 * Arranca el sondeo. Llamar una sola vez al iniciar la aplicacion.
 *
 * `leerContexto` se invoca en CADA trabajo, no se captura al arrancar: asi una
 * herramienta lanzada desde fuera usa los ajustes y el proyecto que el usuario
 * tiene AHORA, no los que tenia cuando abrio el programa.
 */
export const iniciarPuenteMcp = (leerContexto: () => ContextoPuente): (() => void) => {
  if (corriendo) return () => {};
  corriendo = true;
  detener = false;

  (async () => {
    let saludado = false;

    while (!detener) {
      try {
        if (!saludado) {
          saludado = await saludar();
          if (!saludado) {
            estadoPuente.conectado = false;
            await dormir(ESPERA_SIN_PUENTE_MS);
            continue;
          }
          estadoPuente.conectado = true;
          estadoPuente.ultimoError = null;
          console.log('[Puente MCP] Conectado. Las herramientas de Omni-IA Game ya están disponibles para agentes externos.');
        }

        const respuesta = await pedirJsonLocal(`${BASE}/app/poll`);
        if (detener) break;

        const trabajo = respuesta?.job;
        if (!trabajo) {
          await dormir(ESPERA_ENTRE_SONDEOS_MS);
          continue;
        }

        console.log(`[Puente MCP] Trabajo externo: ${trabajo.tool}`);

        let salida: { success: boolean; result: any; message: string };
        try {
          salida = await executeOmniMcpTool(trabajo.tool, trabajo.args || {}, leerContexto());
        } catch (e: any) {
          // El motivo REAL vuelve al agente externo. Un "no se pudo" mudo le
          // deja sin nada que decirle al usuario ni con que decidir si
          // reintenta de otra forma.
          salida = {
            success: false,
            result: null,
            message: `Error ejecutando ${trabajo.tool}: ${e?.message || String(e)}`,
          };
        }

        await enviarJsonLocal(`${BASE}/app/result`, {
          id: trabajo.id,
          ok: salida.success,
          payload: salida,
        });
      } catch (e: any) {
        // El puente se cayo o nunca estuvo. Se vuelve a saludar en el proximo
        // intento, por si lo levantan mas tarde.
        saludado = false;
        estadoPuente.conectado = false;
        estadoPuente.ultimoError = e?.message || String(e);
        await dormir(ESPERA_SIN_PUENTE_MS);
      }
    }

    corriendo = false;
  })();

  return () => {
    detener = true;
  };
};
