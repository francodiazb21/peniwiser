/* ============================ licencia (Pro) ============================ */
/*
 * Clave numérica de 16 dígitos, NNNN-NNNN-NNNN-NNNN: 10 de número de serie + 6 de control =
 * HMAC-SHA256(secreto, serie) mod 1.000.000. Se comprueba al instante y sin conexión.
 * Las claves se generan con tools/keygen.js (solo en el equipo del autor).
 *
 * Límite asumido: el secreto va dentro de la app; alguien con conocimientos podría sacarlo.
 * A este precio no compensa protegerlo más. Si se filtra: secreto nuevo en una versión nueva y
 * las series ya vendidas en LEGACY_SERIALS siguen valiendo.
 */
import { prefs, savePrefs } from './prefs.js';

export const LICENSE_SECRET = '83c0aec8c1a86028c32d30de1e33c0c9fd878fc725340031';
/** Mientras sea false (beta gratuita) todo está incluido y no se bloquea nada. */
export const PRO_ENFORCED = false;
/** Series anuladas (reembolsos o claves filtradas). Se actualiza en cada versión. */
export const REVOKED_SERIALS = new Set([]);
/** Series legítimas de un secreto anterior (si algún día hay que cambiarlo). */
export const LEGACY_SERIALS = new Set([]);

/** Solo los dígitos de lo que escribió el usuario (admite espacios y guiones). */
export const keyDigits = (s) => String(s || '').replace(/[\s-]/g, '');
export const formatKey = (d) => d.replace(/(\d{4})(?=\d)/g, '$1-');

/** Dígitos de control de una serie (también lo usa tools/keygen.js, en Node). */
export async function checkDigits(serial, secret = LICENSE_SECRET) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(serial)));
  let n = 0n;
  for (const b of mac.slice(0, 8)) n = (n << 8n) | BigInt(b);
  return String(n % 1000000n).padStart(6, '0');
}
/** { ok, serial, reason } — reason: 'formato' | 'clave' | 'anulada'. */
export async function verifyKey(input) {
  const d = keyDigits(input);
  if (!/^\d{16}$/.test(d)) return { ok: false, reason: 'formato' };
  const serial = d.slice(0, 10), check = d.slice(10);
  if (REVOKED_SERIALS.has(serial)) return { ok: false, serial, reason: 'anulada' };
  if (LEGACY_SERIALS.has(serial)) return { ok: true, serial };
  return (await checkDigits(serial)) === check ? { ok: true, serial } : { ok: false, serial, reason: 'clave' };
}

let pro = false; // clave válida activada
/** El único sitio que decide si algo de Pro está disponible. */
export const isPro = () => !PRO_ENFORCED || pro || inTrial();
/** Prueba gratuita de Pro completo los primeros 14 días. */
export const TRIAL_DAYS = 14;
export const inTrial = () => !!prefs.backupSince && Date.now() - prefs.backupSince < TRIAL_DAYS * 86400000;
export const licenseKey = () => prefs.licenseKey || '';
export const hasLicense = () => pro;

export async function loadLicense() {
  pro = !!prefs.licenseKey && (await verifyKey(prefs.licenseKey)).ok;
  if (prefs.licenseKey && !pro) { prefs.licenseKey = ''; savePrefs(); } // anulada en esta versión
  return pro;
}
/** Activa una clave; devuelve el resultado de verifyKey. */
export async function activateKey(input) {
  const r = await verifyKey(input);
  if (r.ok) { prefs.licenseKey = formatKey(keyDigits(input)); savePrefs(); pro = true; }
  return r;
}
export function removeLicense() { prefs.licenseKey = ''; savePrefs(); pro = false; }
