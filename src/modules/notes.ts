import { byId, button } from '../dom';
import { load, save } from '../storage';

interface SavedPdf {
  name: string;
  data: string;
  savedAt: string;
}

export function initNotes(): void {
  const add = byId<HTMLButtonElement>('addNote');
  const fileInput = byId<HTMLInputElement>('noteFile');
  const list = byId<HTMLUListElement>('noteList');
  let notes = load<SavedPdf[]>('pdfNotes', []);

  const draw = (): void => {
    const items = notes.map((note, i) => {
      const li = document.createElement('li');
      li.className = 'file-item';

      const link = document.createElement('a');
      link.href = note.data;
      link.target = '_blank';
      link.rel = 'noopener';
      link.download = note.name;
      link.textContent = note.name;
      link.className = 'file-link';

      const meta = document.createElement('small');
      meta.textContent = 'Saved PDF';

      const del = button('A-', 'Remove PDF');
      del.onclick = () => {
        notes.splice(i, 1);
        draw();
      };

      const left = document.createElement('div');
      left.className = 'file-main';
      left.append(link, meta);
      li.append(left, del);
      return li;
    });
    list.replaceChildren(...items);
    save('pdfNotes', notes);
  };

  const readAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });

  add.onclick = () => fileInput.click();

  fileInput.onchange = async () => {
    const files = Array.from(fileInput.files ?? []);
    for (const file of files) {
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) continue;
      const data = await readAsDataUrl(file);
      notes.push({ name: file.name, data, savedAt: new Date().toISOString() });
    }
    fileInput.value = '';
    draw();
  };

  draw();
}
