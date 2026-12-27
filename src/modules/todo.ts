import { byId, button } from '../dom';
import { load, save } from '../storage';
import type { Todo } from '../types';

const formatSaved = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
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
  const text = byId<HTMLTextAreaElement>('todoText');
  const saveBtn = byId<HTMLButtonElement>('saveTodo');
  const cancelBtn = byId<HTMLButtonElement>('cancelTodo');
  let todos = load<Todo[]>('todos', []);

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

      if (t.savedAt) {
        const date = document.createElement('small');
        date.className = 'todo-date';
        date.textContent = `Saved ${formatSaved(t.savedAt)}`;
        span.append(date);
      }

      const del = button('A-', 'Delete task');
      del.onclick = () => {
        todos.splice(i, 1);
        draw();
      };

      li.className = t.done ? 'done' : '';
      li.append(check, span, del);
      return li;
    });
    list.replaceChildren(...items);
    save('todos', todos);
  };

  const closeComposer = (): void => {
    composer.hidden = true;
    text.value = '';
  };

  add.onclick = () => {
    composer.hidden = false;
    text.focus();
  };

  saveBtn.onclick = () => {
    const value = text.value.trim();
    if (!value) {
      text.focus();
      return;
    }
    todos.push({ text: value, done: false, savedAt: new Date().toISOString() });
    draw();
    closeComposer();
  };

  cancelBtn.onclick = closeComposer;
  draw();
}
