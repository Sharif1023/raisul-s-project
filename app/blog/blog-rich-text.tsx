import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { legacyBlogDocument, sanitizeBlogDocument, type BlogRichDocument } from '../../lib/blog-rich-text';

const headingTags = ['h1','h2','h3','h4'] as const;

function renderNode(node: BlogRichDocument, key: number, allowLinks: boolean): ReactNode {
  const attrs = node.attrs ?? {};
  if (node.type === 'text') {
    const text = (node.marks ?? []).reduce<ReactNode>((contents,mark)=>{
      const values = mark.attrs ?? {};
      switch (mark.type) {
        case 'bold': return <strong>{contents}</strong>;
        case 'italic': return <em>{contents}</em>;
        case 'underline': return <u>{contents}</u>;
        case 'strike': return <s>{contents}</s>;
        case 'link': return allowLinks ? <a href={String(values.href)}>{contents}</a> : contents;
        case 'highlight': return <mark style={values.color?{backgroundColor:String(values.color)}:undefined}>{contents}</mark>;
        case 'blur': return <span className="rml-blog-text-effect" style={{filter:`blur(${values.radius}px)`}}>{contents}</span>;
        case 'textStyle': return <span style={{color:values.color as string|undefined,fontSize:values.fontSize as string|undefined}}>{contents}</span>;
        default: return contents;
      }
    },node.text);
    return <Fragment key={key}>{text}</Fragment>;
  }
  const children = node.content?.map((child,index)=>renderNode(child,index,allowLinks));
  const style: CSSProperties | undefined = attrs.textAlign || attrs.lineHeight
    ? {textAlign:attrs.textAlign as CSSProperties['textAlign'],lineHeight:attrs.lineHeight as string|undefined}
    : undefined;
  switch (node.type) {
    case 'paragraph': return <p key={key} style={style}>{children}</p>;
    case 'heading': {
      const Heading = headingTags[Number(attrs.level)-1] ?? 'h2';
      return <Heading key={key} style={style}>{children}</Heading>;
    }
    case 'blockquote': return <blockquote key={key}>{children}</blockquote>;
    case 'bulletList': return <ul key={key}>{children}</ul>;
    case 'orderedList': return <ol key={key} start={attrs.start as number|undefined}>{children}</ol>;
    case 'listItem': return <li key={key}>{children}</li>;
    case 'hardBreak': return <br key={key}/>;
    default: return <Fragment key={key}>{children}</Fragment>;
  }
}

export function BlogRichText({document,fallback='',inline=false,allowLinks=true}:{
  document?: BlogRichDocument; fallback?: string; inline?: boolean; allowLinks?: boolean;
}) {
  const safe = sanitizeBlogDocument(document,inline) ?? legacyBlogDocument(fallback,inline);
  const nodes = inline ? safe.content?.[0]?.content : safe.content;
  return <>{nodes?.map((node,index)=>renderNode(node,index,allowLinks))}</>;
}
