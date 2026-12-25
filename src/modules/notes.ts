import { byId } from '../dom';
import { load, save } from '../storage';
import type { Note } from '../types';

export function initNotes(): void {
  const select = byId<HTMLSelectElement>('notes');
  const title = byId<HTMLInputElement>('nt');
  const body = byId<HTMLTextAreaElement>('nb');
  const nameBox = byId<HTMLDivElement>('name-box');
  const nameInput = byId<HTMLInputElement>('nn');

  let notes = load<Note[]>('notes', [{ t: 'My first note', b: '' }]);
  let current = 0;

  const open = (): void => {
    if (!notes[current]) current = 0;
    select.replaceChildren(...notes.map((n, i) => new Option(n.t || 'Untitled', String(i))));
    select.value = String(current);
    title.value = notes[current]?.t ?? '';
    body.value = notes[current]?.b ?? '';
  };

  const update = (): void => {
    if (!notes[current]) return;
    notes[current] = { t: title.value, b: body.value };
    const option = select.options[current];
    if (option) option.text = title.value || 'Untitled';
    save('notes', notes);
  };

  const showNameBox = (value: string): void => {
    nameBox.hidden = false;
    nameInput.value = value;
    nameInput.focus();
    nameInput.select();
  };

  const hideNameBox = (): void => {
    nameBox.hidden = true;
    nameInput.value = '';
  };

  const saveName = (): void => {
    const name = nameInput.value.trim();
    if (!name) {
      nameInput.focus();
      return;
    }
    notes[current].t = name;
    title.value = name;
    save('notes', notes);
    open();
    hideNameBox();
  };

  select.onchange = () => {
    current = Number(select.value);
    open();
  };
  title.oninput = update;
  body.oninput = update;

  byId<HTMLButtonElement>('new').onclick = () => {
    notes.push({ t: '', b: '' });
    current = notes.length - 1;
    save('notes', notes);
    open();
    showNameBox('');
  };

  byId<HTMLButtonElement>('ren').onclick = () => {
    showNameBox(notes[current]?.t ?? '');
  };

  byId<HTMLButtonElement>('ns').onclick = saveName;
  byId<HTMLButtonElement>('nc').onclick = hideNameBox;
  nameInput.onkeydown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); saveName(); }
    if (e.key === 'Escape') hideNameBox();
  };

  byId<HTMLButtonElement>('del').onclick = () => {
    if (!confirm('Delete this note?')) return;
    notes.splice(current, 1);
    if (notes.length === 0) notes = [{ t: '', b: '' }];
    current = 0;
    save('notes', notes);
    open();
  };

  open();
}
