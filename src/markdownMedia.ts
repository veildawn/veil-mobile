import type { MarkedToken, Token } from 'marked';
import { safeLink } from './message.ts';

export type Media = {
  kind: 'image' | 'video' | 'audio';
  target: string;
  remote: boolean;
  label: string;
};

// A relative path is an identifier in a Mac reply, never a device URI.
// Decode once, before the native bridge hashes it for the paired host.
export function mediaTarget(href: string, label: string, hint?: Media['kind']): Media | undefined {
  const remote = safeLink(href);
  let path: string;
  try {
    const raw = remote ? new URL(href).pathname : href.replace(/^file:\/\/\//i, '/').split(/[?#]/, 1)[0]!;
    path = decodeURIComponent(raw);
  } catch { return; }
  if (!remote && (!path || /[:\\\u0000-\u001f]/.test(path) || path.startsWith('//') ||
    path.startsWith('~/') || path.split('/').includes('..'))) return;
  const kind = /\.(mp4|m4v|mov|webm|mkv)$/i.test(path) ? 'video' :
    /\.(mp3|m4a|wav|aac|aif|aiff|caf|flac|ogg|opus)$/i.test(path) ? 'audio' :
    /\.(png|jpe?g|gif|webp|bmp|heic|heif|avif|tiff?)$/i.test(path) ? 'image' : remote ? hint : undefined;
  if (!kind) return;
  return { kind, remote, target: remote ? href : path, label: label.trim() || path.split('/').at(-1) || '' };
}

export function mediaTime(seconds: number) {
  const value = Number.isFinite(seconds) ? Math.floor(Math.max(0, seconds)) : 0;
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
}

type Part = { tokens: Token[] } | { media: Media };

// Extract only media attributes. Never mount HTML or run scripts in a web view.
function htmlParts(raw: string): Part[] {
  const result: Part[] = [];
  function literal(text: string) {
    if (text.trim()) result.push({ tokens: [{ type: 'text', raw: text, text }] });
  }
  let start = 0;
  for (const tag of raw.matchAll(/<\/?(img|video|audio|source)\b[^>]*>/gi)) {
    literal(raw.slice(start, tag.index));
    start = tag.index + tag[0].length;
    if (tag[0].startsWith('</')) continue;
    const src = /\ssrc\s*=\s*(["'])(.*?)\1/i.exec(tag[0])?.[2];
    if (!src) continue;
    const alt = /\salt\s*=\s*(["'])(.*?)\1/i.exec(tag[0])?.[2] ?? '';
    const type = tag[1]!.toLowerCase();
    const media = mediaTarget(src, alt, type === 'video' || type === 'audio' ? type : type === 'img' ? 'image' : undefined);
    if (media) result.push({ media });
    else literal(alt || src);
  }
  literal(raw.slice(start));
  return result;
}

// Preserve emphasis around media while keeping native players outside <Text>.
export function splitMedia(items: Token[], depth = 0): Part[] {
  const parts: Part[] = [];
  function append(part: Part) {
    const previous = parts.at(-1);
    if ('tokens' in part && previous && 'tokens' in previous) previous.tokens.push(...part.tokens);
    else parts.push(part);
  }
  for (const item of items) {
    const token = item as MarkedToken;
    if (token.type === 'html') {
      htmlParts(token.raw).forEach(append);
      continue;
    }
    if (token.type === 'image' || token.type === 'link') {
      const media = mediaTarget(token.href, token.text, token.type === 'image' ? 'image' : undefined);
      if (media) { append({ media }); continue; }
    }
    if (depth < 12 && token.type !== 'image' && 'tokens' in token && token.tokens) {
      for (const part of splitMedia(token.tokens, depth + 1)) {
        append('media' in part ? part : { tokens: [{ ...token, tokens: part.tokens }] });
      }
    } else append({ tokens: [token] });
  }
  return parts;
}
