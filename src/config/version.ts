export type AstraVersion = 'estable' | 'nueva' | 'v3';

const RAW_VERSION = String(import.meta.env.VITE_ASTRA_VERSION || '').trim().toLowerCase();

export const ASTRA_VERSION: AstraVersion =
  RAW_VERSION === 'estable' || RAW_VERSION === 'nueva' || RAW_VERSION === 'v3'
    ? RAW_VERSION
    : 'nueva';

/** La copia de todo el dispositivo solo existe en la v3. */
export const DEVICE_BACKUP_ENABLED = ASTRA_VERSION === 'v3';

export const VERSION_LABEL: Record<AstraVersion, string> = {
  estable: 'ESTABLE 1.0.0',
  nueva: 'NUEVA',
  v3: 'V3',
};
