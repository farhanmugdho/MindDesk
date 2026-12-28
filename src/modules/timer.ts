import { byId } from '../dom';

export function initTimer(): void {
  const time = byId('time');
  const dial = byId<HTMLButtonElement>('dial');
  const state = byId('state');

  let used = 0;
  let from = 0;
  let tick: number | undefined;
  let stopped = false;

  const elapsed = (): number => used + (tick ? Date.now() - from : 0);

  const show = (): void => {
    const ms = elapsed();
    const s = Math.floor(ms / 1000);
    const parts = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60];
    const text = parts.map((v) => String(v).padStart(2, '0')).join(':');
    time.textContent = text + '.' + String(Math.floor((ms % 1000) / 10)).padStart(2, '0');
    dial.style.setProperty('--a', `${(s % 60) * 6}deg`);
  };

  const halt = (): void => {
    if (tick) {
      used += Date.now() - from;
      window.clearInterval(tick);
      tick = undefined;
    }
    show();
  };

  const pause = (): void => {
    halt();
    stopped = false;
    state.textContent = 'Paused. Tap to resume';
  };

  const stop = (): void => {
    halt();
    stopped = true;
    state.textContent = 'Stopped at ' + time.textContent + '. Tap the clock to start again';
  };

  const reset = (): void => {
    halt();
    used = 0;
    stopped = false;
    show();
    state.textContent = 'Tap the clock to start';
  };

  const start = (): void => {
    if (stopped) reset();
    from = Date.now();
    tick = window.setInterval(show, 31);
    state.textContent = 'Focusing. Tap to pause';
    show();
  };

  dial.onclick = (): void => (tick ? pause() : start());

  byId<HTMLButtonElement>('stop').onclick = stop;
  byId<HTMLButtonElement>('reset').onclick = reset;

  start();
}
