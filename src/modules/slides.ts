import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { byId, button } from '../dom';
import { load, save } from '../storage';
import type { SlideFile } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export async function extractText(file: File): Promise<string> {
  if (/\.txt$/i.test(file.name)) return file.text();

  const data = await file.arrayBuffer();
  let out = '';

  if (/\.pdf$/i.test(file.name)) {
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(data) }).promise;
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      out += content.items.map((item) => ('str' in item ? item.str : '')).join(' ') + '\n';
    }
  } else {
    const zip = await JSZip.loadAsync(data);
    const slides = Object.keys(zip.files)
      .filter((k) => /slides\/slide\d+\.xml$/.test(k))
      .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
    for (const key of slides) {
      const xml = await zip.file(key)!.async('string');
      out += [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join(' ') + '\n';
    }
  }

  return out;
}

let files: SlideFile[] = load<SlideFile[]>('files', []);
let ctxSelect: HTMLSelectElement | null = null;

export function getSelectedContext(): string {
  if (!ctxSelect || ctxSelect.value === '') return '';
  return files[Number(ctxSelect.value)]?.text ?? '';
}

export function initSlides(): void {
  const fileList = byId<HTMLUListElement>('files');
  ctxSelect = document.getElementById('ctx') as HTMLSelectElement | null;

  const draw = (): void => {
    fileList.replaceChildren(
      ...files.map((f, i) => {
        const li = document.createElement('li');
        const span = document.createElement('span');
        span.textContent = f.name;
        const del = button('×', 'Delete slide');
        del.onclick = () => {
          files.splice(i, 1);
          save('files', files);
          draw();
        };
        li.append(span, del);
        return li;
      }),
    );
    if (ctxSelect) {
      ctxSelect.replaceChildren(new Option('None', ''), ...files.map((f, i) => new Option(f.name, String(i))));
    }
  };

  byId<HTMLButtonElement>('addSlides').onclick = () => byId<HTMLInputElement>('add').click();

  byId<HTMLInputElement>('add').onchange = async (e) => {
    const input = e.currentTarget as HTMLInputElement;
    const picked = Array.from(input.files ?? []);
    for (const f of picked) {
      try {
        const text = (await extractText(f)).trim();
        if (!text) throw new Error('No text');
        files.push({ name: f.name, text: text.slice(0, 100000) });
      } catch {
        alert('Could not read text from ' + f.name);
      }
    }
    save('files', files);
    draw();
    input.value = '';
  };

  draw();
}
