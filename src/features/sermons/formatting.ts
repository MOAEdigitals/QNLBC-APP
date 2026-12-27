import { outlineInk, outlineInkAttributes } from './ink.ts';
import { bibleReferences, isVerseLine } from './autoFormat.ts';
import DOMPurify from 'dompurify';

export function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
export function plainTextHtml(text: string): string {
  return text.split('\n').map(line => `<p>${escapeText(line) || '<br>'}</p>`).join('');
}
export function sanitizeOutline(html: string): string {
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['p', 'div', 'span', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h1', 'h2', 'h3', 'h4', 'ol', 'ul', 'li', 'blockquote', 'pre', 'code', 'hr'],
    ALLOWED_ATTR: ['style', 'start', 'type'],
    ALLOW_DATA_ATTR: false,
  });
  const root = document.createElement('div');
  root.innerHTML = clean;
  const properties = ['color', 'background-color', 'font-size', 'font-family', 'font-weight', 'font-style', 'text-decoration', 'text-align', 'margin-left', 'text-indent', 'line-height'];
  root.querySelectorAll<HTMLElement>('[style]').forEach(element => {
    const values = properties.map(property => [property, element.style.getPropertyValue(property)]);
    element.removeAttribute('style');
    for (const [property, value] of values) {
      if (value && !/url\s*\(|expression\s*\(|var\s*\(/i.test(value)) element.style.setProperty(property, value);
    }
    // Pasted black/white page backgrounds should follow the app surface.
    const background = outlineInk(element.style.backgroundColor);
    if (background?.neutral) element.style.removeProperty('background-color');
    const ink = outlineInkAttributes(element.style.color, element.style.backgroundColor);
    if (ink.style) {
      for (const [name, value] of Object.entries(ink)) if (name !== 'style') element.setAttribute(name, value);
      element.style.cssText += ';' + ink.style;
    }
  });
  return root.innerHTML;
}

/** What the Copy button puts on the clipboard: the sermon title, a blank line, then the outline. */
export function outlineCopy(title: string, html: string | null | undefined, text: string): { text: string; html?: string } {
  const heading = title.trim();
  const body = html ? sanitizeOutline(html) : undefined;
  const firstLine = text.split('\n').find(line => line.trim())?.trim() || '';
  // Many outlines already open with their title, so do not repeat it.
  if (!heading || !text.trim() || firstLine.toLowerCase() === heading.toLowerCase()) return { text, html: body };
  return {
    text: `${heading}\n\n${text}`,
    html: body && `<p><strong>${escapeText(heading)}</strong></p><p><br></p>${body}`,
  };
}

/** Display notation without changing the editable source or interpreting HTML. */
export function renderOutline(html: string | null | undefined, text: string): string {
  const root = document.createElement('div');
  root.innerHTML = html ? sanitizeOutline(html) : plainTextHtml(text);
  // Use the reader's font-relative spacing when pasted text wraps or changes size.
  root.querySelectorAll<HTMLElement>('[style]').forEach(element => {
    element.style.removeProperty('line-height');
  });
  const walker = document.createTreeWalker(root, 4);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    if (node.parentElement?.closest('pre, code')) continue;
    const source = node.data;
    const pattern = /(?<![\\*])(\*+)([^*\n]+?)\1(?!\*)/g;
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const match of source.matchAll(pattern)) {
      if (!match[2].trim()) continue;
      fragment.append(document.createTextNode(source.slice(cursor, match.index)));
      const strong = document.createElement('strong');
      strong.textContent = match[2];
      // Each additional pair increases size, capped to remain readable on phones.
      strong.style.fontSize = `${Math.min(2, 1 + (match[1].length - 1) * 0.2)}em`;
      fragment.append(strong);
      cursor = match.index! + match[0].length;
    }
    if (cursor) {
      fragment.append(document.createTextNode(source.slice(cursor)));
      node.replaceWith(fragment);
    }
  }
  return root.innerHTML;
}

/** Apply reference/verse color without rewriting text, indentation or rich marks. */
export function colorOutlineVerses(html: string | null | undefined, text: string): string {
  const root = document.createElement('div');
  root.innerHTML = html ? sanitizeOutline(html) : plainTextHtml(text);
  const blocks = root.querySelectorAll<HTMLElement>('p, h1, h2, h3, h4, li, div, blockquote');
  let verseBlock = false;
  for (const block of blocks) {
    if (block.querySelector('p, h1, h2, h3, h4, li, div, blockquote') || block.closest('pre, code')) continue;
    const value = block.textContent || '';
    const references = bibleReferences(value);
    if (isVerseLine(value, verseBlock)) {
      block.style.color = '#197aa3';
      // Existing inline colors must not override verse blue.
      block.querySelectorAll<HTMLElement>('[style]').forEach(child => child.style.removeProperty('color'));
      verseBlock = true;
      continue;
    }
    verseBlock = false;
    if (!references.length) continue;
    const walker = document.createTreeWalker(block, 4);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    let offset = 0;
    for (const node of nodes) {
      const start = offset;
      offset += node.length;
      if (node.parentElement?.closest('code')) continue;
      if (node.parentElement?.style.color === 'rgb(25, 122, 163)') continue;
      const fragment = document.createDocumentFragment();
      let cursor = 0;
      for (const reference of references) {
        const from = Math.max(0, reference.from - start);
        const to = Math.min(node.length, reference.to - start);
        if (to <= from) continue;
        fragment.append(document.createTextNode(node.data.slice(cursor, from)));
        const span = document.createElement('span');
        span.style.color = '#197aa3';
        span.textContent = node.data.slice(from, to);
        fragment.append(span);
        cursor = to;
      }
      if (cursor) {
        fragment.append(document.createTextNode(node.data.slice(cursor)));
        node.replaceWith(fragment);
      }
    }
  }
  return sanitizeOutline(root.innerHTML);
}

/**
 * Splits a rendered outline into projection slides: a heading starts a slide, and a blank line or a rule ends one.
 * Very long slides are cut into parts of six blocks so text stays large on the TV.
 */
export function outlineSlides(renderedHtml: string, maxBlocks = 6): string[] {
  const root = document.createElement('div');
  root.innerHTML = renderedHtml;
  // On the black projection screen, sizes come from the slide; dark pasted text colors would vanish.
  root.querySelectorAll<HTMLElement>('[style]').forEach(element => {
    for (const property of ['font-size', 'font-family', 'line-height', 'background-color']) element.style.removeProperty(property);
    if (isDarkColor(element.style.getPropertyValue('color'))) element.style.removeProperty('color');
  });
  root.querySelectorAll<HTMLElement>('strong[style]').forEach(element => element.style.removeProperty('font-size'));
  const slides: Element[][] = [];
  let current: Element[] = [];
  const end = () => { if (current.length) slides.push(current); current = []; };
  for (const child of Array.from(root.children)) {
    const empty = child.tagName === 'HR' || (!child.textContent?.trim() && !child.querySelector('img'));
    if (empty) { end(); continue; }
    if (/^H[1-4]$/.test(child.tagName)) end();
    current.push(child);
  }
  end();
  return slides.flatMap(blocks => {
    const parts: string[] = [];
    for (let index = 0; index < blocks.length; index += maxBlocks) parts.push(blocks.slice(index, index + maxBlocks).map(block => block.outerHTML).join(''));
    return parts;
  });
}

/** True for colors too dark to read on black (rgb or hex). Unknown values count as readable. */
export function isDarkColor(value: string): boolean {
  const text = value.trim().toLowerCase();
  if (!text) return false;
  if (text === 'black') return true;
  let rgb: number[] | null = null;
  const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    const digits = hex[1].length === 3 ? hex[1].split('').map(digit => digit + digit) : hex[1].match(/../g)!;
    rgb = digits.map(pair => parseInt(pair, 16));
  }
  const fn = text.match(/^rgba?\(([^)]+)\)$/);
  if (fn) rgb = fn[1].split(/[ ,/]+/).slice(0, 3).map(Number);
  if (!rgb || rgb.some(Number.isNaN)) return false;
  const [r, g, b] = rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 90;
}
