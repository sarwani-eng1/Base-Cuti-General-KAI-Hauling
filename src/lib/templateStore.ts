const DB_NAME = 'kai_iprsyr_pdf_templates';
const STORE_NAME = 'templates';
const DB_VERSION = 1;

export type TemplateKey = 'form_cuti_kosong' | 'sarana_kosong';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export interface StoredTemplate {
  key: TemplateKey;
  fileName: string;
  sizeBytes: number;
  bytes: ArrayBuffer;
  updatedAt: string;
}

export async function savePdfTemplate(key: TemplateKey, file: File): Promise<StoredTemplate> {
  const bytes = await file.arrayBuffer();
  const record: StoredTemplate = {
    key,
    fileName: file.name,
    sizeBytes: file.size,
    bytes,
    updatedAt: new Date().toISOString(),
  };
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record, key);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPdfTemplate(key: TemplateKey): Promise<StoredTemplate | null> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as StoredTemplate) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deletePdfTemplate(key: TemplateKey): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
