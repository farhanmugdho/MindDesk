import { byId, button } from '../dom';
import { load, save } from '../storage';
import type { Todo } from '../types';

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
      span.textContent = t.text;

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
    todos.push({ text: value, done: false });
    draw();
    closeComposer();
  };

  cancelBtn.onclick = closeComposer;
  draw();
}
