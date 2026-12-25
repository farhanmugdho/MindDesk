import { byId } from '../dom';

export function initTimer(): void {
  const time = byId('time');
  const dial = byId<HTMLButtonElement>('dial');
  const state = byId('state');
  const msToggle = byId<HTMLInputElement>('ms');

  let used = 0;
  let from = 0;
  let tick: number | undefined;

  const elapsed = (): number => used + (tick ? Date.now() - from : 0);

  const show = (): void => {
    const ms = elapsed();
    const s = Math.floor(ms / 1000);
    const parts = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60];
    let text = parts.map((v) => String(v).padStart(2, '0')).join(':');
    if (msToggle.checked) text += '.' + String(Math.floor(ms % 1000)).padStart(3, '0');
    time.textContent = text;
    dial.style.setProperty('--a', `${(s % 60) * 6}deg`);
  };

  const pause = (): void => {
    if (!tick) return;
    used += Date.now() - from;
    window.clearInterval(tick);
    tick = undefined;
    state.textContent = 'Paused. Tap to resume';
    show();
  };

  const reset = (): void => {
    pause();
    used = 0;
    show();
    state.textContent = 'Tap the clock to start';
  };

  dial.onclick = (): void => {
    if (tick) return pause();
    from = Date.now();
    const delay = msToggle.checked ? 31 : 250;
    tick = window.setInterval(show, delay);
    state.textContent = 'Focusing. Tap to pause';
  };

  msToggle.onchange = (): void => {
    if (tick) {
      window.clearInterval(tick);
      tick = window.setInterval(show, msToggle.checked ? 31 : 250);
    }
    show();
  };

  byId<HTMLButtonElement>('stop').onclick = reset;
  byId<HTMLButtonElement>('reset').onclick = reset;

  show();
}
