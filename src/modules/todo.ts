import { byId, button } from '../dom';
import { load, save } from '../storage';
import type { Todo } from '../types';

export function initTodos(): void {
  const list = byId<HTMLUListElement>('list');
  const form = byId<HTMLFormElement>('tf');
  const input = byId<HTMLInputElement>('ti');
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

      const del = button('×', 'Delete task');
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

  form.onsubmit = (e) => {
    e.preventDefault();
    todos.push({ text: input.value, done: false });
    input.value = '';
    draw();
  };

  draw();
}
