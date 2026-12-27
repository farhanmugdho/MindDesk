import { byId, button } from '../dom';
import { load, save } from '../storage';
import type { Todo } from '../types';

const formatSaved = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export function initTodos(): void {
  const list = byId<HTMLUListElement>('list');
  const add = byId<HTMLButtonElement>('addTask');
  const composer = byId<HTMLDivElement>('todoComposer');
  const label = byId<HTMLLabelElement>('todoLabel');
  const text = byId<HTMLTextAreaElement>('todoText');
  const saveBtn = byId<HTMLButtonElement>('saveTodo');
  const cancelBtn = byId<HTMLButtonElement>('cancelTodo');
  let todos = load<Todo[]>('todos', []);

  // Plans saved before dates were recorded get today's date/time.
  const now = new Date().toISOString();
  for (const t of todos) if (!t.savedAt) t.savedAt = now;
  let editingIndex: number | null = null;

  const draw = (): void => {
    const items = todos.map((t, i) => {
      const li = document.createElement('li');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = t.done;
      check.onchange = () => {
        t.done = check.checked;
        draw();
      };

      const span = document.createElement('span');
      span.className = 'todo-body';

      const body = document.createElement('div');
      body.className = 'todo-text';
      body.textContent = t.text;
      span.append(body);

      const date = document.createElement('small');
      date.className = 'todo-date';
      date.textContent = 'Saved on ' + formatSaved(t.savedAt ?? now);
      span.append(date);

      const edit = button('Edit', 'Edit plan');
      edit.onclick = () => openComposer(i);

      const del = button('A-', 'Delete task');
      del.onclick = () => {
        todos.splice(i, 1);
        if (editingIndex === i) editingIndex = null;
        draw();
      };

      li.className = t.done ? 'done' : '';
      li.append(check, span, edit, del);
      return li;
    });
    list.replaceChildren(...items);
    save('todos', todos);
  };

  const closeComposer = (): void => {
    composer.hidden = true;
    text.value = '';
    editingIndex = null;
  };

  const openComposer = (index: number | null): void => {
    editingIndex = index;
    if (index !== null && todos[index]) {
      label.textContent = 'Edit your plan - ' + formatSaved(todos[index].savedAt ?? now);
      text.value = todos[index].text;
    } else {
      label.textContent = 'Write your plan - ' + formatSaved(new Date().toISOString());
      text.value = '';
    }
    composer.hidden = false;
    text.focus();
  };

  add.onclick = () => openComposer(null);

  saveBtn.onclick = () => {
    const value = text.value.trim();
    if (!value) {
      text.focus();
      return;
    }
    const savedAt = new Date().toISOString();
    if (editingIndex !== null && todos[editingIndex]) {
      todos[editingIndex].text = value;
      todos[editingIndex].savedAt = savedAt;
    } else {
      todos.push({ text: value, done: false, savedAt });
    }
    draw();
    closeComposer();
  };

  cancelBtn.onclick = closeComposer;
  draw();
}
