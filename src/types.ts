export type Theme = 'night' | 'rain' | 'forest' | 'paper';
export type PageId = 'home' | 'timer' | 'todo' | 'music' | 'slides' | 'note' | 'ai';
export type MusicTab = 'asmr' | 'spot' | 'yt';
export type SoundKind = 'birds' | 'rain' | 'stream' | 'fire';

export interface Todo {
  text: string;
  done: boolean;
}

export interface Note {
  t: string;
  b: string;
}

export interface SlideFile {
  name: string;
  text: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  code: string;
  messages: ChatMessage[];
  context: string;
}

export interface ChatResponse {
  answer?: string;
  error?: string;
}
