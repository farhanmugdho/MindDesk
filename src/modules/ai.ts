import { byId, button } from '../dom';
import { extractText, getSelectedContext } from './slides';
import type { ChatMessage, ChatRequest, ChatResponse } from '../types';

interface AiDoc { name: string; text: string; }

type ChatBlock =
  | { kind: 'text'; role: 'user' | 'assistant'; text: string }
  | { kind: 'image'; role: 'assistant'; url: string; alt: string }
  | { kind: 'file'; role: 'assistant'; name: string; url: string; note: string };

function isImageRequest(text: string): boolean {
  const t = text.toLowerCase();
  return /\b(generate|create|make|draw|design)\b.*\b(image|photo|picture|illustration|poster|logo|art)\b/.test(t)
    || /^(image|photo|picture|illustration)\s*[:\-]/.test(t)
    || /\bimage of\b|\bphoto of\b|\bpicture of\b/.test(t);
}

function cleanText(input: string): string {
  return input.replace(/\r/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').replace(/ \n/g, '\n').trim();
}
function sentencesOf(text: string): string[] {
  const flat = cleanText(text).replace(/\n+/g, ' ');
  const parts = flat.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [];
  return parts.map((s) => s.trim()).filter((s) => s.length > 25);
}
function pickSummary(text: string, maxSentences = 10, maxChars = 1800): string {
  const sents = sentencesOf(text);
  if (!sents.length) return cleanText(text).slice(0, maxChars);
  const words = cleanText(text).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 4);
  const freq = new Map<string, number>();
  for (const w of words) freq.set(w, (freq.get(w) ?? 0) + 1);
  const scores = new Map<string, number>();
  sents.forEach((s, idx) => {
    const sw = s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 4);
    let score = 0;
    for (const w of sw) score += freq.get(w) ?? 0;
    score += Math.max(0, 3 - idx * 0.15);
    scores.set(s, score);
  });
  const chosen = [...sents].sort((a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0)).slice(0, maxSentences).sort((a, b) => sents.indexOf(a) - sents.indexOf(b));
  const out: string[] = []; let total = 0;
  for (const s of chosen) { if (total + s.length > maxChars) break; out.push(s); total += s.length; }
  return out.join(' ');
}
function keyPoints(text: string, max = 6): string[] {
  const picked = pickSummary(text, max + 2, 1200);
  const pickSents = sentencesOf(picked);
  const sents = sentencesOf(text);
  return (pickSents.length ? pickSents : sents).slice(0, max).map((s) => s.replace(/\s+/g, ' ').trim());
}
function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
    .replace(/[^\x20-\x7E]/g, (ch) => ({ '\u201c': '"', '\u201d': '"', '\u2018': "'", '\u2019': "'", '\u2013': '-', '\u2014': '-', '\u2022': '-', '\u2026': '...', '\u00A0': ' ' } as Record<string,string>)[ch] ?? '?');
}
function wrapLines(text: string, maxChars = 92): string[] {
  const out: string[] = [];
  for (const para of cleanText(text).split(/\n+/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = '';
    for (const w of words) {
      const next = line ? line + ' ' + w : w;
      if (next.length > maxChars) {
        if (line) out.push(line);
        if (w.length > maxChars) { for (let i = 0; i < w.length; i += maxChars) out.push(w.slice(i, i + maxChars)); line = ''; }
        else line = w;
      } else line = next;
    }
    if (line) out.push(line);
    out.push('');
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  return out;
}
function makeSimplePdf(title: string, body: string): Blob {
  const lines = wrapLines(body, 95);
  const pages: string[][] = [];
  const linesPerPage = 44;
  for (let i = 0; i < lines.length; i += linesPerPage) pages.push(lines.slice(i, i + linesPerPage));
  if (!pages.length) pages.push(['(No content)']);

  const objects: string[] = [];
  const add = (s: string) => { objects.push(s); return objects.length; };
  const fontObj = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontBoldObj = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const contentObjNums: number[] = [];

  const safeTitle = escapePdfText(cleanText(title).slice(0, 110)) || 'Easy Summary';
  pages.forEach((pageLines, pageIndex) => {
    const parts: string[] = [];
    parts.push('BT');
    parts.push('1 0 0 1 50 800 Tm');
    if (pageIndex === 0) {
      parts.push('/F2 16 Tf');
      parts.push(`(${safeTitle}) Tj`);
      parts.push('0 -22 Td');
      parts.push('/F1 10 Tf');
      parts.push(`(${escapePdfText('Easy summary PDF - made by MindDesk')}) Tj`);
      parts.push('0 -18 Td');
      parts.push('/F1 11 Tf');
    } else {
      parts.push('/F2 12 Tf');
      parts.push(`(${safeTitle} (continued)) Tj`);
      parts.push('0 -20 Td');
      parts.push('/F1 11 Tf');
    }
    for (const line of pageLines) {
      const safe = escapePdfText(line);
      if (!safe) { parts.push('0 -10 Td'); continue; }
      const heading = /^(Key points:|Simple explanation:|What this document is about \(simple\):|Summary:|Overview:|Summary \(easy version\):)/.test(line);
      if (heading) {
        parts.push('/F2 12 Tf');
        parts.push(`(${safe}) Tj`);
        parts.push('0 -16 Td');
        parts.push('/F1 11 Tf');
      } else {
        parts.push(`(${safe}) Tj`);
        parts.push('0 -14 Td');
      }
    }
    parts.push('ET');
    const stream = parts.join('\n');
    const len = new TextEncoder().encode(stream).length;
    contentObjNums.push(add(`<< /Length ${len} >>\nstream\n${stream}\nendstream`));
  });

  const pagesObjNum = objects.length + pages.length + 1;
  const pageObjNums = pages.map((_, i) =>
    add(`<< /Type /Page /Parent ${pagesObjNum} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObj} 0 R /F2 ${fontBoldObj} 0 R >> >> /Contents ${contentObjNums[i]} 0 R >>`),
  );
  const kids = pageObjNums.map((n) => `${n} 0 R`).join(' ');
  const pagesObj = add(`<< /Type /Pages /Kids [${kids}] /Count ${pageObjNums.length} >>`);
  const catalogObj = add(`<< /Type /Catalog /Pages ${pagesObj} 0 R >>`);

  const enc = new TextEncoder();
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(enc.encode(pdf).length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefPos = enc.encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogObj} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return new Blob([enc.encode(pdf)], { type: 'application/pdf' });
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
  const blocks: ChatBlock[] = [{ kind: 'text', role: 'assistant', text: "Hi - I'm your MindDesk assistant. Upload a PDF and I'll summarize it, explain it simply, answer questions, or turn it into an easier smaller PDF. I can also generate photos." }];

  const render = (): void => {
    chat.replaceChildren(...blocks.map((b) => {
      if (b.kind === 'image') {
        const wrap = document.createElement('div'); wrap.className = 'chat-msg assistant';
        const label = document.createElement('p'); label.textContent = b.alt;
        const img = document.createElement('img'); img.className = 'chat-image'; img.src = b.url; img.alt = b.alt; img.loading = 'lazy';
        const actions = document.createElement('div'); actions.className = 'row chat-image-actions';
        const open = document.createElement('a'); open.className = 'chip'; open.href = b.url; open.target = '_blank'; open.rel = 'noopener noreferrer'; open.textContent = 'Open image';
        actions.append(open); wrap.append(label, img, actions); return wrap;
      }
      if (b.kind === 'file') {
        const wrap = document.createElement('div'); wrap.className = 'chat-msg assistant';
        const label = document.createElement('p'); label.textContent = b.note;
        const actions = document.createElement('div'); actions.className = 'row chat-image-actions';
        const a = document.createElement('a'); a.className = 'chip'; a.href = b.url; a.download = b.name; a.textContent = `Download ${b.name}`;
        const open = document.createElement('a'); open.className = 'chip'; open.href = b.url; open.target = '_blank'; open.rel = 'noopener noreferrer'; open.textContent = 'Open';
        actions.append(a, open); wrap.append(label, actions); return wrap;
      }
      const p = document.createElement('p'); p.className = `chat-msg ${b.role}`; p.textContent = b.role === 'user' ? `You: ${b.text}` : b.text; return p;
    }));
    chat.scrollTop = chat.scrollHeight;
  };
  const say = (role: 'user' | 'assistant', text: string): void => { blocks.push({ kind: 'text', role, text }); render(); };
  const sayImage = (url: string, alt: string): void => { blocks.push({ kind: 'image', role: 'assistant', url, alt }); render(); };
  const sayFile = (name: string, url: string, note: string): void => { blocks.push({ kind: 'file', role: 'assistant', name, url, note }); render(); };

  const getContext = (): string => [getSelectedContext(), ...docs.map((d) => `Document: ${d.name}\n${d.text}`)].filter(Boolean).join('\n\n').slice(0, 120000);

  const localAnswer = (q: string): string => {
    const ctx = getContext().replace(/\s+/g, ' ').trim();
    const ql = q.toLowerCase();
    const wantsSummary = /summar|overview|main|key|important|tl;?dr|about|explain|simple|easy|make.*easier/.test(ql);
    if (!ctx) return wantsSummary ? 'No PDF loaded yet. Click +Add to upload a PDF and I will summarize it.' : 'Upload a PDF with +Add and I can summarize/explain it, or ask me to generate a photo.';
    const body = docs.map((d) => d.text).join('\n\n') || getSelectedContext();
    if (wantsSummary || q.trim().length < 4) {
      const summary = pickSummary(body, 10, 1800);
      const pts = keyPoints(body, 6);
      return `Summary (easy version):\n\n${summary}${pts.length ? `\n\nKey points:\n${pts.map((p) => `- ${p}`).join('\n')}` : ''}`;
    }
    const terms = ql.split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !['what','when','where','which','about','with','from','that','this','have','does','into','your','please','explain','tell','make','easy','easier','simple','simpler'].includes(w));
    const scored = sentencesOf(body).map((s) => { const sl = s.toLowerCase(); return { s, score: terms.reduce((n, t) => n + (sl.includes(t) ? 1 : 0), 0) }; }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 7);
    if (scored.length) return `From your PDF:\n\n${scored.map((x) => `- ${x.s}`).join('\n')}`;
    return `Here's the closest easy summary from your PDF:\n\n${pickSummary(body, 6, 1200)}`;
  };

  const askAI = async (q: string): Promise<string> => {
    hist.push({ role: 'user', content: q });
    try {
      const req: ChatRequest = { messages: hist.slice(-11), context: getContext() };
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req) });
      const data = (await r.json().catch(() => ({}))) as ChatResponse & { error?: string };
      if (!r.ok) throw new Error((typeof data.error === 'string' && data.error && !/key|gemini|token|secret|configured/i.test(data.error)) ? data.error : 'unavailable');
      const answer = (data.answer ?? '').trim();
      if (!answer) throw new Error('empty');
      hist.push({ role: 'assistant', content: answer });
      return answer;
    } catch {
      hist.pop();
      return localAnswer(q);
    }
  };

  const generateImage = async (prompt: string): Promise<string> => {
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&nologo=true&seed=${Date.now()}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error('Image generation failed');
    return URL.createObjectURL(await r.blob());
  };

  const makeEasyPdf = (sourceName: string): { name: string; url: string } => {
    const body = docs.map((d) => d.text).join('\n\n') || getSelectedContext();
    if (!body.trim()) throw new Error('No PDF text');
    const title = sourceName.replace(/\.pdf$/i, '') + ' - Easy Summary';
    const summary = pickSummary(body, 12, 2200);
    const pts = keyPoints(body, 8);
    const easy = [
      'What this document is about (simple):',
      summary,
      '',
      'Key points:',
      ...pts.map((p, i) => `${i + 1}. ${p}`),
      '',
      'Simple explanation:',
      'This version keeps the main ideas and removes hard or extra wording. Read the key points first, then the summary.',
    ].join('\n');
    const blob = makeSimplePdf(title, easy);
    return { name: (sourceName.replace(/\.pdf$/i, '') || 'document') + '-easy-summary.pdf', url: URL.createObjectURL(blob) };
  };

  const drawFiles = (): void => {
    fileList.replaceChildren(...docs.map((d, i) => {
      const li = document.createElement('li');
      const span = document.createElement('span'); span.textContent = `${d.name} (PDF)`;
      const easy = button('Easy PDF', 'Create easy PDF');
      easy.onclick = () => { try { const out = makeEasyPdf(d.name); sayFile(out.name, out.url, `Easy PDF ready for "${d.name}".`); } catch { say('assistant', 'Could not create the easy PDF for that file.'); } };
      const del = button('A-', 'Remove PDF');
      del.onclick = () => { docs.splice(i, 1); drawFiles(); };
      li.append(span, easy, del); return li;
    }));
  };

  add.onclick = () => fileInput.click();

  fileInput.onchange = async () => {
    const files = Array.from(fileInput.files ?? []).filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    for (const f of files) {
      try {
        const text = cleanText((await extractText(f)).trim());
        if (!text) throw new Error('No text');
        docs.push({ name: f.name, text: text.slice(0, 120000) });
        const out = makeEasyPdf(f.name);
        say('assistant', `I read "${f.name}". Here\'s a quick easy summary:\n\n${pickSummary(text, 7, 1200)}\n\nKey points:\n${keyPoints(text,5).map((p)=>`- ${p}`).join('\n')}`);
        sayFile(out.name, out.url, `Easy, smaller PDF version is ready for "${f.name}" (download started).`);
        const auto = document.createElement('a'); auto.href = out.url; auto.download = out.name; document.body.append(auto); auto.click(); auto.remove();
      } catch { alert('Could not read text from ' + f.name); }
    }
    fileInput.value = ''; drawFiles();
  };

  form.onsubmit = async (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    input.value = '';
    say('user', q);
    sendBtn.disabled = true; sendBtn.textContent = '...';
    try {
      const ql = q.toLowerCase();
      const wantsEasyPdf = /\b(make|create|turn|convert|generate)\b.*\b(easy|easier|simple|simpler|smaller|summary)\b.*\bpdf\b/.test(ql) || /\bpdf\b.*\b(easy|easier|simple|simpler|smaller|summary)\b/.test(ql);
      if (wantsEasyPdf) {
        if (!docs.length && !getSelectedContext()) { say('assistant', 'Upload a PDF first (use +Add), then I can turn it into an easier, smaller PDF.'); }
        else { const name = docs.length ? docs[docs.length - 1].name : 'document.pdf'; const out = makeEasyPdf(name); sayFile(out.name, out.url, 'Here is your easier, smaller PDF summary.'); }
      } else if (isImageRequest(q)) {
        say('assistant', 'Generating photo...');
        const url = await generateImage(q);
        blocks.pop();
        sayImage(url, q);
      } else {
        const answer = await askAI(q);
        say('assistant', answer);
      }
    } catch { say('assistant', 'Something went wrong. Please try again.'); }
    finally { sendBtn.disabled = false; sendBtn.textContent = 'Send'; }
  };

  render();
  drawFiles();
}
