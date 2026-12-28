import { byId } from '../dom';

export function initTimer(): void {
  const time = byId('time');
  const dial = byId<HTMLButtonElement>('dial');
  const state = byId('state');
  const homeState = byId('homeState');
  const homeToggle = byId<HTMLButtonElement>('homeToggle');
  const times = Array.from(document.querySelectorAll<HTMLElement>('[data-timer-time]'));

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
    for (const el of times) {
      el.textContent = text + '.' + String(Math.floor((ms % 1000) / 10)).padStart(2, '0');
    }
    dial.style.setProperty('--a', `${(s % 60) * 6}deg`);
  };

  const setState = (text: string, homeText: string): void => {
    state.textContent = text;
    homeState.textContent = homeText;
    homeToggle.textContent = tick ? 'Pause' : 'Resume';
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
    setState('Paused. Tap to resume', 'Paused');
  };

  const stop = (): void => {
    halt();
    stopped = true;
    setState('Stopped at ' + time.textContent + '. Tap the clock to start again', 'Stopped');
  };

  const reset = (): void => {
    halt();
    used = 0;
    stopped = false;
    show();
    setState('Tap the clock to start', 'Ready to start');
  };

  const start = (): void => {
    if (stopped) reset();
    from = Date.now();
    tick = window.setInterval(show, 31);
    setState('Focusing. Tap to pause', 'Focusing…');
    show();
  };

  const toggle = (): void => (tick ? pause() : start());

  dial.onclick = toggle;
  homeToggle.onclick = toggle;
  byId<HTMLButtonElement>('stop').onclick = stop;
  byId<HTMLButtonElement>('reset').onclick = reset;

  start();
}
