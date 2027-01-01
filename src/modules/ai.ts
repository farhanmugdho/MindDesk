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

  const localAnswer = (q: string): string => {
    const ctx = getContext().replace(/\s+/g, ' ').trim();
    const ql = q.toLowerCase();
    const wantsSummary = /summar|overview|main|key|important|tl;?dr|about/.test(ql);
    if (!ctx) {
      if (wantsSummary) return 'No PDF text is loaded yet. Click +Add to upload a PDF, then ask me to summarize it.';
      return 'I can help with your uploaded PDF. Click +Add to upload one, or ask me to generate a photo.';
    }
    const sentences = ctx.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map((s) => s.trim()).filter((s) => s.length > 30) ?? [];
    if (wantsSummary || q.trim().length < 4) {
      const picked: string[] = [];
      let total = 0;
      for (const s of sentences) {
        if (picked.length >= 8 || total > 1400) break;
        picked.push(s);
        total += s.length;
      }
      const summary = picked.length ? picked.join(' ') : ctx.slice(0, 1400);
      return `Summary (from the uploaded PDF):\n\n${summary}`;
    }
    const terms = ql.split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !['what','when','where','which','about','with','from','that','this','have','does','into','your','please','explain','tell'].includes(w));
    const scored = sentences.map((s) => {
      const sl = s.toLowerCase();
      const score = terms.reduce((n, t) => n + (sl.includes(t) ? 1 : 0), 0);
      return { s, score };
    }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 6);
    if (scored.length) {
      return `From the uploaded PDF:\n\n${scored.map((x) => '- ' + x.s).join('\n')}`;
    }
    const fallback = sentences.slice(0, 5).join(' ');
    return `I couldn't find an exact match in the PDF text. Here are the opening points:\n\n${fallback || ctx.slice(0, 1200)}`;
  };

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
      const data = (await r.json().catch(() => ({}))) as ChatResponse & { error?: string };
      if (!r.ok) {
        const msg = (typeof data.error === 'string' && data.error && !/key|gemini|token|secret|configured/i.test(data.error))
          ? data.error
          : '';
        throw new Error(msg || 'unavailable');
      }
      const answer = (data.answer ?? '').trim();
      if (!answer) throw new Error('empty');
      hist.push({ role: 'assistant', content: answer });
      return answer;
    } catch (err) {
      hist.pop();
      // Fallback to local PDF Q&A/summarization so the feature works without server setup.
      return localAnswer(q);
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
