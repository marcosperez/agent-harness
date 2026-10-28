/**
 * Utilidades de files/JSON compartidas. KISS: nada de librerías.
 */
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  renameSync,
} from "node:fs";
import { dirname } from "node:path";

/** Lee y parsea un JSON; devuelve `fallback` si no existe o es inválido. */
export function readJson<T>(path: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return fallback;
  }
}

/** Escribe JSON con formato legible, creando la carpeta padre si falta. */
export function writeJson(path: string, data: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n", "utf8");
}

/** Lee texto; devuelve `fallback` si no existe. */
export function readText(path: string, fallback = ""): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return fallback;
  }
}

/** Escritura atómica: tmp + rename. Borra el tmp si falla. */
export function writeTextAtomic(path: string, data: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = path + ".tmp";
  try {
    writeFileSync(tmp, data, "utf8");
    renameSync(tmp, path);
  } catch (err) {
    try {
      if (existsSync(tmp)) renameSync(tmp, path); // último intento directo
    } catch {
      /* dejar que el error original se propague */
    }
    throw err;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** Genera ids cortos legibles: t-1a2b3c */
export function shortId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}
