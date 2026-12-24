import { byId, message } from '../dom';
import { getSelectedContext } from './slides';
import type { ChatMessage, ChatRequest, ChatResponse } from '../types';

export function initAI(): void {
  const chat = byId('chat');
  const form = byId<HTMLFormElement>('cf');
  const input = byId<HTMLInputElement>('ci');

  let code = '';
  const hist: ChatMessage[] = [];

  const say = (text: string): void => {
    chat.append(message(text));
    chat.scrollTop = chat.scrollHeight;
  };

  const askAI = async (q: string): Promise<string> => {
    code ||= prompt('App passcode') || '';
    hist.push({ role: 'user', content: q });
    try {
      const req: ChatRequest = {
        code,
        messages: hist.slice(-9),
        context: getSelectedContext(),
      };
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(req),
      });
      if (!r.ok) throw r.status;
      const data = (await r.json()) as ChatResponse;
      const answer = data.answer ?? '';
      hist.push({ role: 'assistant', content: answer });
      return answer;
    } catch (status) {
      hist.pop();
      if (status === 401) {
        code = '';
        return 'Wrong passcode.';
      }
      return 'The assistant is not reachable. Set APP_PASSCODE and ANTHROPIC_API_KEY in Vercel.';
    }
  };

  form.onsubmit = async (e) => {
    e.preventDefault();
    const q = input.value;
    input.value = '';
    say('You: ' + q);
    say(await askAI(q));
  };
}
