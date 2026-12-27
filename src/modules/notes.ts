import { byId, button } from '../dom';
import { load, save } from '../storage';

type NoteItem =
  | { kind: 'text'; name: string; text: string; savedAt: string }
  | { kind: 'pdf'; name: string; data: string; savedAt: string };

export function initNotes(): void {
  const add = byId<HTMLButtonElement>('addNote');
  const composer = byId<HTMLDivElement>('noteComposer');
  const text = byId<HTMLTextAreaElement>('noteText');
  const fileInput = byId<HTMLInputElement>('noteFile');
  const saveBtn = byId<HTMLButtonElement>('saveNote');
  const cancelBtn = byId<HTMLButtonElement>('cancelNote');
  const list = byId<HTMLUListElement>('noteList');

  const stored = load<NoteItem[]>('noteItems', []);
  const oldPdf = load<{ name: string; data: string; savedAt: string }[]>('pdfNotes', []);
  let notes: NoteItem[] = stored.length
    ? stored
    : oldPdf.map((n) => ({ kind: 'pdf', name: n.name, data: n.data, savedAt: n.savedAt }));

  const draw = (): void => {
    const items = notes.map((note, i) => {
      const li = document.createElement('li');
      li.className = 'file-item';

      const left = document.createElement('div');
      left.className = 'file-main';

      if (note.kind === 'pdf') {
        const link = document.createElement('a');
        link.href = note.data;
        link.target = '_blank';
        link.rel = 'noopener';
        link.download = note.name;
        link.textContent = note.name;
        link.className = 'file-link';
        const meta = document.createElement('small');
        meta.textContent = 'Saved PDF';
        left.append(link, meta);
      } else {
        const title = document.createElement('span');
        title.textContent = note.name;
        const meta = document.createElement('small');
        meta.textContent = note.text;
        left.append(title, meta);
      }

      const del = button('A-', 'Delete note');
      del.onclick = () => {
        notes.splice(i, 1);
        draw();
      };

      li.append(left, del);
      return li;
    });
    list.replaceChildren(...items);
    save('noteItems', notes);
  };

  const closeComposer = (): void => {
    composer.hidden = true;
    text.value = '';
    fileInput.value = '';
  };

  const readAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });

  add.onclick = () => {
    composer.hidden = false;
    text.focus();
  };

  saveBtn.onclick = async () => {
    const value = text.value.trim();
    const files = Array.from(fileInput.files ?? []).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );

    if (!value && files.length === 0) {
      text.focus();
      return;
    }

    for (const file of files) {
      const data = await readAsDataUrl(file);
      notes.push({ kind: 'pdf', name: file.name, data, savedAt: new Date().toISOString() });
    }

    if (value) {
      notes.push({
        kind: 'text',
        name: value.split('\n')[0].slice(0, 60) || 'Note',
        text: value,
        savedAt: new Date().toISOString(),
      });
    }

    draw();
    closeComposer();
  };

  cancelBtn.onclick = closeComposer;
  draw();
}
