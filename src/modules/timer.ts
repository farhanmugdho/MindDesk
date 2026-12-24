import { byId } from '../dom';

export function initTimer(): void {
  const time = byId('time');
  const dial = byId<HTMLButtonElement>('dial');
  const state = byId('state');

  let used = 0;
  let from = 0;
  let tick: number | undefined;

  const show = (): void => {
    const ms = used + (tick ? Date.now() - from : 0);
    const s = Math.floor(ms / 1000);
    const parts = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60];
    time.textContent = parts.map((v) => String(v).padStart(2, '0')).join(':');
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

  dial.onclick = (): void => {
    if (tick) return pause();
    from = Date.now();
    tick = window.setInterval(show, 250);
    state.textContent = 'Focusing. Tap to pause';
  };

  byId<HTMLButtonElement>('reset').onclick = (): void => {
    pause();
    used = 0;
    show();
    state.textContent = 'Tap the clock to start';
  };

  show();
}
