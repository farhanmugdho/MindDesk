export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

export function button(text: string, ariaLabel?: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  if (ariaLabel) b.ariaLabel = ariaLabel;
  return b;
}

export function message(text: string): HTMLParagraphElement {
  const p = document.createElement('p');
  p.textContent = text;
  return p;
}
