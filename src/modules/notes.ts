import { byId, button } from '../dom';
import { load } from '../storage';

interface SavedPdf {
  id?: number;
  name: string;
  blob: Blob;
  savedAt: string;
}

interface LegacyPdf {
  name: string;
  data: string;
  savedAt: string;
}

const DB_NAME = 'minddesk-pdfs';
const STORE = 'files';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllPdfs(): Promise<SavedPdf[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result as SavedPdf[]);
    req.onerror = () => reject(req.error);
  });
}

async function putPdf(pdf: SavedPdf): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).add(pdf);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deletePdf(id: number): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const [head, body] = dataUrl.split(',');
    if (!body) return null;
    const mime = /data:([^;]+)/.exec(head)?.[1] || 'application/pdf';
    const bin = atob(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

async function migrateLegacy(): Promise<void> {
  const oldPdfs = load<LegacyPdf[]>('pdfNotes', []);
  const oldItems = load<{ kind: string; name: string; data?: string }[]>('noteItems', []);
  const legacy = [
    ...oldPdfs,
    ...oldItems.filter((x) => x.kind === 'pdf' && x.data).map((x) => ({ name: x.name, data: x.data as string, savedAt: '' })),
  ];
  for (const item of legacy) {
    const blob = dataUrlToBlob(item.data);
    if (blob) await putPdf({ name: item.name, blob, savedAt: item.savedAt || new Date().toISOString() });
  }
  if (legacy.length) {
    localStorage.removeItem('pdfNotes');
    localStorage.removeItem('noteItems');
  }
}

export function initNotes(): void {
  const add = byId<HTMLButtonElement>('addNote');
  const fileInput = byId<HTMLInputElement>('noteFile');
  const list = byId<HTMLUListElement>('noteList');
  let urls: string[] = [];
  let notes: SavedPdf[] = [];

  const draw = (): void => {
    urls.forEach((u) => URL.revokeObjectURL(u));
    urls = [];

    const items = notes.map((note) => {
      const li = document.createElement('li');

      const span = document.createElement('span');
      if (note.id !== undefined) {
        const url = URL.createObjectURL(note.blob);
        urls.push(url);
        const link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener';
        link.download = note.name;
        link.textContent = `${note.name} (PDF)`;
        span.append(link);
      } else {
        span.textContent = `${note.name} (PDF)`;
      }

      const del = button('A-', 'Delete PDF');
      del.onclick = async () => {
        if (note.id !== undefined) await deletePdf(note.id);
        notes = notes.filter((n) => n !== note);
        draw();
      };

      li.append(span, del);
      return li;
    });
    list.replaceChildren(...items);
  };

  add.onclick = () => fileInput.click();

  fileInput.onchange = async () => {
    const files = Array.from(fileInput.files ?? []).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    for (const file of files) {
      const pdf: SavedPdf = { name: file.name, blob: file, savedAt: new Date().toISOString() };
      await putPdf(pdf);
      notes.push(pdf);
    }
    fileInput.value = '';
    await refresh();
  };

  const refresh = async (): Promise<void> => {
    await migrateLegacy();
    notes = await getAllPdfs();
    draw();
  };

  void refresh();
}
