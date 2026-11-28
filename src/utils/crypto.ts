/**
 * Utilidades AES-GCM 256-bit y hashes para Astra Drive.
 * El cifrado está disponible como utilidad; la subida no lo aplica aún de forma automática.
 */

export async function calculateSha256(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Derive a 256-bit AES-GCM key from user passphrase using PBKDF2
export async function deriveKeyFromPassword(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits', 'deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * AAD (Additional Authenticated Data) de una partición cifrada.
 * No se cifra, pero AES-GCM lo autentica: impide intercambiar particiones
 * entre archivos o reposicionarlas sin que falle la verificación.
 */
export function buildEncryptionAad(fileId: string, position: number | string): string {
  // Codificación sin ambigüedad: con separadores simples, (fileId="a", pos="b:c")
  // y (fileId="a:b", pos="c") producían el mismo AAD y permitían intercambiar
  // ciphertexts entre esas dos posiciones sin fallar la autenticación.
  return `disbox:v2:${JSON.stringify([String(fileId), String(position)])}`;
}

function aadBytes(aad?: string): Uint8Array | undefined {
  return typeof aad === 'string' && aad.length > 0 ? new TextEncoder().encode(aad) : undefined;
}

// Encrypt an ArrayBuffer with AES-GCM using passphrase.
// `aad` es opcional por compatibilidad con datos cifrados antes de su existencia.
export async function encryptBuffer(
  buffer: ArrayBuffer,
  passphrase: string,
  aad?: string
): Promise<{
  encryptedData: ArrayBuffer;
  ivHex: string;
  saltHex: string;
}> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKeyFromPassword(passphrase, salt);
  const additionalData = aadBytes(aad);

  const encryptedData = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv as unknown as BufferSource,
      ...(additionalData ? { additionalData: additionalData as unknown as BufferSource } : {}),
    },
    key,
    buffer
  );

  const ivHex = Array.from(iv).map(b => b.toString(16).padStart(2, '0')).join('');
  const saltHex = Array.from(salt).map(b => b.toString(16).padStart(2, '0')).join('');

  return { encryptedData, ivHex, saltHex };
}

function parseHexBytes(value: string, label: string): Uint8Array {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length % 2 !== 0 ||
    !/^[0-9a-fA-F]+$/.test(value)
  ) {
    throw new Error(
      `${label} no válido: debe ser una cadena hexadecimal de longitud par (recibido: ${
        typeof value === 'string' ? `"${value.slice(0, 32)}"` : String(value)
      }).`
    );
  }
  const bytes = new Uint8Array(value.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(value.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

// Decrypt an ArrayBuffer with AES-GCM. El AAD debe ser el mismo usado al cifrar.
export async function decryptBuffer(
  encryptedBuffer: ArrayBuffer,
  passphrase: string,
  ivHex: string,
  saltHex: string,
  aad?: string
): Promise<ArrayBuffer> {
  // Validar antes de parsear: un salt corrupto debe producir un error claro,
  // nunca un Uint8Array silenciosamente vacío o con NaN.
  const salt = parseHexBytes(saltHex, 'saltHex');
  const iv = parseHexBytes(ivHex, 'ivHex');
  const key = await deriveKeyFromPassword(passphrase, salt);
  const additionalData = aadBytes(aad);

  return crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: iv as unknown as BufferSource,
      ...(additionalData ? { additionalData: additionalData as unknown as BufferSource } : {}),
    },
    key,
    encryptedBuffer
  );
}

// Format bytes into human-readable representation
export function formatBytes(bytes: number, decimals = 1): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return '—';
  if (bytes === 0) return '0 B';

  const sign = bytes < 0 ? '-' : '';
  const value = Math.abs(bytes);
  const k = 1024;
  const dm = Number.isFinite(decimals)
    ? Math.min(10, Math.max(0, Math.trunc(decimals)))
    : 1;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
  const i = Math.min(Math.floor(Math.log(value) / Math.log(k)), sizes.length - 1);
  const scaled = value / Math.pow(k, i);
  return `${sign}${parseFloat(scaled.toFixed(dm))} ${sizes[i]}`;
}

/** Fechas consistentes en es-ES, con año de 4 dígitos. */
export function formatDate(timestamp: number | null | undefined, withTime = false): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return '—';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '—';

  return withTime
    ? date.toLocaleString('es-ES', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
    : date.toLocaleDateString('es-ES', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
}
