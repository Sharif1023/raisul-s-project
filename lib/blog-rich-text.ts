import { safeLink } from './urls';

// The editor and API share this document format. Rendering interprets only the
// supported nodes, marks and attributes through the allowlist below.
export type BlogRichDocument = {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: BlogRichDocument[];
  marks?: BlogRichMark[];
  text?: string;
};
type BlogRichMark = {type:string;attrs?:Record<string,unknown>};

const formats = new Set(['bold','italic','underline','strike']);
const blockTypes = new Set(['paragraph','heading','blockquote','bulletList','orderedList']);
const alignments = new Set(['left','center','right','justify']);
const maxDepth = 20;
const maxNodes = 6000;
const maxTextLength = 40000;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function color(value: unknown) {
  if (typeof value !== 'string' || value.length > 44) return undefined;
  if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(value)) return value.toLowerCase();
  const match = /^rgba?\(\s*(\d{1,3})[ ,]+(\d{1,3})[ ,]+(\d{1,3})(?:\s*[,/]\s*(0(?:\.\d+)?|1(?:\.0+)?))?\s*\)$/i.exec(value);
  if (!match || match.slice(1,4).some((channel)=>Number(channel)>255)) return undefined;
  const [,red,green,blue,alpha] = match;
  return alpha === undefined ? `rgb(${red}, ${green}, ${blue})` : `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function cleanMark(value: unknown, inline: boolean): BlogRichMark | undefined {
  const {type,attrs} = record(value);
  if (typeof type !== 'string') return undefined;
  if (formats.has(type)) return {type};
  const {href,color:rawColor,fontSize,radius} = record(attrs);
  const safeColor = color(rawColor);
  switch (type) {
    case 'link':
      return !inline && typeof href === 'string' && href && href.length <= 1800 && safeLink(href) ? {type,attrs:{href}} : undefined;
    case 'textStyle': {
      const validSize = !inline && typeof fontSize === 'string' && /^(?:1[2-9]|[2-4]\d)px$/.test(fontSize);
      return safeColor || validSize ? {type,attrs:{...(safeColor&&{color:safeColor}),...(validSize&&{fontSize})}} : undefined;
    }
    case 'highlight':
      return {type,...(safeColor&&{attrs:{color:safeColor}})};
    case 'blur':
      return typeof radius === 'number' && Number.isFinite(radius) && radius >= 0.5 && radius <= 4 ? {type,attrs:{radius}} : undefined;
    default:
      return undefined;
  }
}

function blockAttributes(type: string, value: unknown) {
  const {level,textAlign,lineHeight,start} = record(value);
  const attrs: Record<string, unknown> = {};
  if (type === 'heading') attrs.level = typeof level === 'number' && [1,2,3,4].includes(level) ? level : 2;
  if (type === 'paragraph' || type === 'heading') {
    if (typeof textAlign === 'string' && alignments.has(textAlign)) attrs.textAlign = textAlign;
    if (typeof lineHeight === 'string' && /^(?:1(?:\.\d)?|2(?:\.[0-5])?)$/.test(lineHeight)) attrs.lineHeight = lineHeight;
  }
  if (type === 'orderedList' && typeof start === 'number' && Number.isSafeInteger(start) && start >= 1 && start <= 10000) attrs.start = start;
  return Object.keys(attrs).length ? attrs : undefined;
}

/** Canonicalize rich content before saving or rendering. The limits also bound traversal of malformed documents. */
export function sanitizeBlogDocument(input: unknown, inline = false): BlogRichDocument | undefined {
  const root = record(input);
  if (root.type !== 'doc' || !Array.isArray(root.content)) return undefined;
  let nodes = 0;
  let length = 0;
  let exceeded = false;

  function visit(value: unknown, parent: string, depth: number): BlogRichDocument | undefined {
    if (exceeded) return undefined;
    if (++nodes > maxNodes || depth > maxDepth) { exceeded = true; return undefined; }
    const {type,attrs,text,marks,content} = record(value);
    if (typeof type !== 'string') return undefined;
    const inlineParent = parent === 'paragraph' || parent === 'heading';
    if (inlineParent && type === 'hardBreak') return inline ? {type:'text',text:' '} : {type};
    if (inlineParent && type === 'text' && typeof text === 'string' && text) {
      length += text.length;
      if (length > maxTextLength) { exceeded = true; return undefined; }
      const cleaned = new Map<string, BlogRichMark>();
      for (const value of Array.isArray(marks)?marks.slice(0,24):[]) {
        const mark = cleanMark(value,inline);
        if (mark) cleaned.set(mark.type,mark);
      }
      return {type,text:inline?text.replace(/[\r\n]+/g,' '):text,...(cleaned.size&&{marks:[...cleaned.values()]})};
    }
    if (inlineParent) return undefined;
    const inList = parent === 'bulletList' || parent === 'orderedList';
    if (inline ? type !== 'paragraph' : inList ? type !== 'listItem' : !blockTypes.has(type)) return undefined;
    const validAttrs = inline ? undefined : blockAttributes(type,attrs);
    const children = childrenOf(content,type,depth+1);
    if ((inList || type === 'blockquote') && !children.length) return undefined;
    if (type === 'listItem' && children[0]?.type !== 'paragraph') children.unshift({type:'paragraph'});
    if ((type === 'bulletList' || type === 'orderedList') && !children.length) return undefined;
    return {type,...(validAttrs&&{attrs:validAttrs}),...(children.length&&{content:children})};
  }

  function childrenOf(values: unknown, parent: string, depth: number) {
    const children: BlogRichDocument[] = [];
    if (Array.isArray(values)) for (const value of values) {
      const child = visit(value,parent,depth);
      if (child) children.push(child);
      if (exceeded) break;
    }
    return children;
  }

  const blocks = childrenOf(root.content,'doc',0);
  if (exceeded) return undefined;
  if (!inline) return {type:'doc',content:blocks.length?blocks:[{type:'paragraph'}]};
  const content = blocks.flatMap((block,index)=>[...(index?[{type:'text',text:' '}]:[]),...block.content??[]]);
  return {type:'doc',content:[{type:'paragraph',...(content.length&&{content})}]};
}

export function blogRichPlainText(document: BlogRichDocument) {
  function textOf(node: BlogRichDocument): string {
    if (node.type === 'text') return node.text ?? '';
    if (node.type === 'hardBreak') return '\n';
    const separator = node.type === 'paragraph' || node.type === 'heading' ? '' : '\n';
    return (node.content ?? []).map(textOf).join(separator);
  }
  return textOf(document).trim();
}

export function legacyBlogDocument(text: string, inline = false): BlogRichDocument {
  const plain = (value: string): BlogRichDocument[] => value ? [{type:'text',text:value}] : [];
  const paragraph = (value: string): BlogRichDocument => ({type:'paragraph',content:plain(value)});
  if (inline) return {type:'doc',content:[paragraph(text)]};
  const blocks = text.split(/\r?\n\s*\r?\n/).filter((block)=>block.trim()).map((block): BlogRichDocument=>{
    const heading = block.trim().match(/^(#{2,3})\s+([^\n]+)$/);
    if (heading) return {type:'heading',attrs:{level:heading[1].length},content:plain(heading[2])};
    const lines = block.trim().split(/\r?\n/);
    if (lines.every((line)=>/^>\s?/.test(line))) {
      return {type:'blockquote',content:[paragraph(lines.map((line)=>line.replace(/^>\s?/, '')).join('\n'))]};
    }
    if (lines.every((line)=>/^[-*]\s+/.test(line))) {
      return {type:'bulletList',content:lines.map((line)=>({type:'listItem',content:[paragraph(line.replace(/^[-*]\s+/,''))]}))};
    }
    return paragraph(block.trim());
  });
  return {type:'doc',content:blocks.length?blocks:[paragraph('')]};
}
