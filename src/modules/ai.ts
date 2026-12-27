import { byId, button, message } from '../dom';
import { extractText, getSelectedContext } from './slides';
import type { ChatMessage, ChatRequest, ChatResponse } from '../types';

interface AiDoc {
  name: string;
  text: string;
}

export function initAI(): void {
  const chat = byId('chat');
  const form = byId<HTMLFormElement>('cf');
  const input = byId<HTMLInputElement>('ci');
  const add = byId<HTMLButtonElement>('addAI');
  const fileInput = byId<HTMLInputElement>('aiFile');
  const fileList = byId<HTMLUListElement>('aiFiles');
  const aiChat = byId<HTMLDivElement>('aiChat');

  let code = '';
  let docs: AiDoc[] = [];
  const hist: ChatMessage[] = [];

  const say = (text: string): void => {
    chat.append(message(text));
    chat.scrollTop = chat.scrollHeight;
  };

  const getContext = (): string =>
    [getSelectedContext(), ...docs.map((d) => d.text)]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 100000);

  const askAI = async (q: string): Promise<string> => {
    code ||= prompt('App passcode') || '';
    hist.push({ role: 'user', content: q });
    try {
      const req: ChatRequest = {
        code,
        messages: hist.slice(-9),
        context: getContext(),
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

  const drawFiles = (): void => {
    fileList.replaceChildren(
      ...docs.map((d, i) => {
        const li = document.createElement('li');
        const span = document.createElement('span');
        span.textContent = `${d.name} (PDF)`;
        const del = button('A-', 'Remove PDF');
        del.onclick = () => {
          docs.splice(i, 1);
          drawFiles();
        };
        li.append(span, del);
        return li;
      }),
    );
    aiChat.hidden = docs.length === 0;
  };

  add.onclick = () => fileInput.click();

  fileInput.onchange = async () => {
    const files = Array.from(fileInput.files ?? []).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    const added: string[] = [];
    for (const f of files) {
      try {
        const text = (await extractText(f)).trim();
        if (!text) throw new Error('No text');
        docs.push({ name: f.name, text: text.slice(0, 100000) });
        added.push(f.name);
      } catch {
        alert('Could not read text from ' + f.name);
      }
    }
    fileInput.value = '';
    drawFiles();
    if (added.length) {
      const q = `Please review ${added.join(', ')} and summarize the key points.`;
      say('You: ' + q);
      say(await askAI(q));
    }
  };

  form.onsubmit = async (e) => {
    e.preventDefault();
    const q = input.value;
    input.value = '';
    say('You: ' + q);
    say(await askAI(q));
  };

  drawFiles();
}
