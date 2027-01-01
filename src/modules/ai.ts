import { byId, button } from '../dom';
import { extractText, getSelectedContext } from './slides';
import type { ChatMessage, ChatRequest, ChatResponse } from '../types';

interface AiDoc {
  name: string;
  text: string;
}

type ChatBlock =
  | { kind: 'text'; role: 'user' | 'assistant'; text: string }
  | { kind: 'image'; role: 'assistant'; url: string; alt: string };

function isImageRequest(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(generate|create|make|draw|design)\b.*\b(image|photo|picture|illustration|poster|logo|art)\b/.test(t)
    || /^(image|photo|picture|illustration)\s*[:\-]/.test(t)
    || /\bimage of\b|\bphoto of\b|\bpicture of\b/.test(t);
}

export function initAI(): void {
  const chat = byId('chat');
  const form = byId<HTMLFormElement>('cf');
  const input = byId<HTMLInputElement>('ci');
  const sendBtn = byId<HTMLButtonElement>('aiSend');
  const add = byId<HTMLButtonElement>('addAI');
  const fileInput = byId<HTMLInputElement>('aiFile');
  const fileList = byId<HTMLUListElement>('aiFiles');

  let docs: AiDoc[] = [];
  const hist: ChatMessage[] = [];
  const blocks: ChatBlock[] = [{ kind: 'text', role: 'assistant', text: 'Ask me to summarize your PDF, explain a topic, or generate a photo.' }];

  const render = (): void => {
    chat.replaceChildren(...blocks.map((b) => {
      if (b.kind === 'image') {
        const wrap = document.createElement('div');
        wrap.className = 'chat-msg assistant';
        const label = document.createElement('p');
        label.textContent = b.alt;
        const img = document.createElement('img');
        img.className = 'chat-image';
        img.src = b.url;
        img.alt = b.alt;
        img.loading = 'lazy';
        const actions = document.createElement('div');
        actions.className = 'row chat-image-actions';
        const open = document.createElement('a');
        open.className = 'chip';
        open.href = b.url;
        open.target = '_blank';
        open.rel = 'noopener noreferrer';
        open.textContent = 'Open image';
        actions.append(open);
        wrap.append(label, img, actions);
        return wrap;
      }
      const p = document.createElement('p');
      p.className = `chat-msg ${b.role}`;
      p.textContent = b.role === 'user' ? `You: ${b.text}` : b.text;
      return p;
    }));
    chat.scrollTop = chat.scrollHeight;
  };

  const say = (role: 'user' | 'assistant', text: string): void => {
    blocks.push({ kind: 'text', role, text });
    render();
  };

  const sayImage = (url: string, alt: string): void => {
    blocks.push({ kind: 'image', role: 'assistant', url, alt });
    render();
  };

  const getContext = (): string =>
    [getSelectedContext(), ...docs.map((d) => d.text)]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 100000);

  const askAI = async (q: string): Promise<string> => {
    hist.push({ role: 'user', content: q });
    try {
      const req: ChatRequest = {
        messages: hist.slice(-9),
        context: getContext(),
      };
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(req),
      });
      if (!r.ok) throw new Error(String(r.status));
      const data = (await r.json()) as ChatResponse;
      const answer = data.answer ?? '';
      hist.push({ role: 'assistant', content: answer });
      return answer;
    } catch {
      hist.pop();
      return 'The assistant is not reachable right now. Try again in a moment.';
    }
  };

  const generateImage = async (prompt: string): Promise<string> => {
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&nologo=true&seed=${Date.now()}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error('Image generation failed');
    const blob = await r.blob();
    return URL.createObjectURL(blob);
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
  };

  add.onclick = () => fileInput.click();

  fileInput.onchange = async () => {
    const files = Array.from(fileInput.files ?? []).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    for (const f of files) {
      try {
        const text = (await extractText(f)).trim();
        if (!text) throw new Error('No text');
        docs.push({ name: f.name, text: text.slice(0, 100000) });
      } catch {
        alert('Could not read text from ' + f.name);
      }
    }
    fileInput.value = '';
    drawFiles();
    if (docs.length) {
      say('assistant', 'PDF ready. Ask me to summarize it or ask any question about it.');
    }
  };

  form.onsubmit = async (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    input.value = '';
    say('user', q);
    sendBtn.disabled = true;
    sendBtn.textContent = '...';
    try {
      if (isImageRequest(q)) {
        say('assistant', 'Generating photo...');
        const url = await generateImage(q);
        // replace the "Generating photo..." message
        blocks.pop();
        sayImage(url, q);
      } else {
        const answer = await askAI(q);
        say('assistant', answer);
      }
    } catch {
      say('assistant', 'Could not generate that photo right now. Try a different prompt.');
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = 'Send';
    }
  };

  render();
  drawFiles();
}
