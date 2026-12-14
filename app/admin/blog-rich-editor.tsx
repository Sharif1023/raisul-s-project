'use client';

import {useEffect,useId,useMemo,useRef,useState,type ReactNode} from 'react';
import {Editor,Extension,Mark,Node} from '@tiptap/core';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import {Color,FontSize,TextStyle} from '@tiptap/extension-text-style';
import {Fragment,Slice,type Node as ProseMirrorNode} from '@tiptap/pm/model';
import {Plugin} from '@tiptap/pm/state';
import {EditorContent,useEditor,useEditorState} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  AlignCenter,AlignJustify,AlignLeft,AlignRight,Bold,Droplets,Eraser,Highlighter,Italic,Link2,List,ListOrdered,
  Palette,Redo2,Strikethrough,TextQuote,Underline,Undo2,
} from 'lucide-react';
import {blogRichPlainText,legacyBlogDocument,type BlogRichDocument} from '../../lib/blog-rich-text';
import {safeLink} from '../../lib/urls';
import '../blog/blog.css';
import './blog-rich-editor.css';

const headings=[1,2,3,4] as const;
const alignments=[['left',AlignLeft],['center',AlignCenter],['right',AlignRight],['justify',AlignJustify]] as const;
const fontSizes=[12,14,16,18,20,24,28,32,36,42,48];
const lineHeights=['1.2','1.4','1.6','1.8','2'];
const textColors=[['Ink','#162038'],['Blue','#2544a8'],['Red','#b42328'],['Green','#157247'],['Purple','#71399c'],['Orange','#ad4819']];
const highlights=[['Yellow','#fff1ad'],['Mint','#c8f0dd'],['Pink','#ffdbe7'],['Blue','#d7e7ff'],['Lavender','#e9ddff'],['Gray','#e5eaf1']];
const blockTypes=['paragraph','heading'];
const inlineDocument=Node.create({name:'doc',topNode:true,content:'paragraph'});
const lineHeight=Extension.create({
  name:'blogLineHeight',
  addGlobalAttributes() {
    return [{types:blockTypes,attributes:{lineHeight:{
      default:null,
      parseHTML:element=>lineHeights.find(height=>height===element.style.lineHeight)??null,
      renderHTML:attrs=>lineHeights.includes(attrs.lineHeight)?{style:`line-height: ${attrs.lineHeight}`}:{},
    }}}];
  },
});

function validBlur(radius:unknown):radius is number {
  return typeof radius==='number'&&Number.isFinite(radius)&&radius>=0.5&&radius<=4;
}

const blur=Mark.create({
  name:'blur',
  addAttributes() {
    return {radius:{default:1.5,parseHTML:element=>{
      const radius=Number(element.dataset.blogBlur);
      return validBlur(radius)?radius:1.5;
    },renderHTML:({radius})=>validBlur(radius)?{'data-blog-blur':radius,style:`filter: blur(${radius}px)`}:{}}};
  },
  parseHTML() { return [{tag:'span[data-blog-blur]'}]; },
  renderHTML({HTMLAttributes}) { return ['span',HTMLAttributes,0]; },
});

function editingLimits(maxLength:number,inline:boolean) {
  return Extension.create({
    name:'blogEditingLimits',
    addKeyboardShortcuts():Record<string,()=>boolean> {
      return inline?{Enter:()=>true,'Shift-Enter':()=>true,'Mod-Enter':()=>true}:{};
    },
    addProseMirrorPlugins() {
      const textLength=(doc:ProseMirrorNode)=>doc.textBetween(0,doc.content.size,'\n','\n').trim().length;
      return [new Plugin({
        filterTransaction(transaction,state) {
          if(!transaction.docChanged)return true;
          const after=textLength(transaction.doc);
          return after<=maxLength||after<=textLength(state.doc);
        },
        props:inline?{
          transformPastedText:text=>text.replace(/\s*[\r\n]+\s*/g,' '),
          transformPasted(slice,view) {
            const text:ProseMirrorNode[]=[];
            const space=view.state.schema.text(' ');
            function append(node:ProseMirrorNode) {
              if(node.isText)text.push(node);
              else if(node.type.name==='hardBreak')text.push(space);
              else {
                if(node.isBlock&&text.length)text.push(space);
                node.forEach(append);
              }
            }
            slice.content.forEach(append);
            return new Slice(Fragment.fromArray(text),0,0);
          },
        }:undefined,
      })];
    },
  });
}

function hexColor(value:string) {
  const hex=value.trim().replace(/^#/,'').toLowerCase();
  if(/^[0-9a-f]{6}$/.test(hex))return '#'+hex;
  if(/^[0-9a-f]{3}$/.test(hex))return '#'+Array.from(hex,(digit)=>digit+digit).join('');
  return null;
}

function FormatButton({label,active,expanded,disabled,children,action}:{
  label:string;active?:boolean;expanded?:boolean;disabled?:boolean;children:ReactNode;action:()=>void;
}) {
  return <button type="button" className="rml-blog-format-button" aria-label={label} title={label} aria-pressed={active}
    aria-expanded={expanded} disabled={disabled} onMouseDown={event=>event.preventDefault()} onClick={action}>{children}</button>;
}

type Panel='color'|'highlight'|'blur'|'link';

function EditingToolbar({editor,inline,label}:{editor:Editor;inline:boolean;label:string}) {
  const [panel,setPanel]=useState<Panel|null>(null);
  const [value,setValue]=useState('');
  const [radius,setRadius]=useState(1.5);
  const [error,setError]=useState('');
  const inputRef=useRef<HTMLInputElement>(null);
  const controlsId=useId();
  const status=useEditorState({editor,selector:({editor:current})=>({
    bold:current.isActive('bold'),italic:current.isActive('italic'),underline:current.isActive('underline'),
    strike:current.isActive('strike'),bulletList:current.isActive('bulletList'),orderedList:current.isActive('orderedList'),
    blockquote:current.isActive('blockquote'),
    heading:headings.find(level=>current.isActive('heading',{level})),
    alignment:alignments.find(([textAlign])=>current.isActive({textAlign}))?.[0],
    lineHeight:current.getAttributes('paragraph').lineHeight??current.getAttributes('heading').lineHeight??'',
    fontSize:current.getAttributes('textStyle').fontSize??'',color:current.getAttributes('textStyle').color,
    highlight:current.getAttributes('highlight').color,blur:current.getAttributes('blur').radius,
    href:current.getAttributes('link').href,
    canLink:!current.state.selection.empty||current.isActive('link'),canUndo:current.can().undo(),canRedo:current.can().redo(),
  })});

  useEffect(()=>{if(panel)inputRef.current?.focus();},[panel]);

  function open(next:Panel) {
    if(panel===next) {
      setPanel(null);
      editor.commands.focus();
      return;
    }
    setError('');
    setValue(next==='link'?status.href||'':next==='highlight'?hexColor(status.highlight||'')||highlights[0][1]:
      hexColor(status.color||'')||textColors[0][1]);
    if(next==='blur')setRadius(status.blur??1.5);
    setPanel(next);
  }

  function close() {
    setPanel(null);
    editor.commands.focus();
  }

  function applyColor(color:string) {
    const normalized=hexColor(color);
    if(!normalized) {
      setError('Enter a valid HEX color such as #2544A8.');
      return;
    }
    const chain=editor.chain().focus();
    if(panel==='color')chain.setColor(normalized).run();
    else chain.setHighlight({color:normalized}).run();
    setPanel(null);
  }

  function apply() {
    if(panel==='color'||panel==='highlight')return applyColor(value);
    if(panel==='blur')editor.chain().focus().setMark('blur',{radius}).run();
    if(panel==='link') {
      const href=value.trim();
      if(!href||href.length>1800||!safeLink(href)) {
        setError('Enter an HTTP(S) address, site path, anchor, email link or phone link.');
        return;
      }
      const chain=editor.chain().focus();
      if(editor.state.selection.empty)chain.extendMarkRange('link');
      chain.setLink({href}).run();
    }
    setPanel(null);
  }

  function remove() {
    const chain=editor.chain().focus();
    if(panel==='color')chain.unsetColor().run();
    if(panel==='highlight')chain.unsetHighlight().run();
    if(panel==='blur')chain.unsetMark('blur',{extendEmptyMarkRange:true}).run();
    if(panel==='link')chain.unsetLink().run();
    setPanel(null);
  }

  function clear() {
    const chain=editor.chain().focus().unsetAllMarks();
    if(!inline)chain.clearNodes();
    chain.run();
  }

  function applyLineHeight(value:string) {
    editor.chain().focus().command(({tr})=>{
      const {from,to}=tr.selection;
      tr.doc.nodesBetween(from,to,(node,position)=>{
        if(blockTypes.includes(node.type.name))tr.setNodeMarkup(position,undefined,{...node.attrs,lineHeight:value||null});
      });
      return true;
    }).run();
  }

  const colorPanel=panel==='color'||panel==='highlight';
  const panelLabel=panel==='color'?'Text color':panel==='highlight'?'Highlight':panel==='blur'?'Blur':'Link';
  return <>
    <div className="rml-blog-toolbar" role="group" aria-label={`${label} formatting`}>
      {!inline&&<div className="rml-blog-toolbar-group">
        <select aria-label="Paragraph or heading" value={status.heading??'paragraph'} onChange={event=>{
          const level=headings.find(item=>String(item)===event.target.value);
          const chain=editor.chain().focus();
          if(level)chain.setHeading({level}).run();
          else chain.setParagraph().run();
        }}>
          <option value="paragraph">Paragraph</option>
          {headings.map(level=><option key={level} value={level}>Heading {level}</option>)}
        </select>
        <select aria-label="Font size" value={status.fontSize} onChange={event=>{
          const size=event.target.value;
          const chain=editor.chain().focus();
          if(size)chain.setFontSize(size).run();
          else chain.unsetFontSize().run();
        }}>
          <option value="">Font size</option>
          {fontSizes.map(size=><option key={size} value={`${size}px`}>{size} px</option>)}
        </select>
        <select aria-label="Line spacing" value={status.lineHeight} onChange={event=>applyLineHeight(event.target.value)}>
          <option value="">Line spacing</option>
          {lineHeights.map(height=><option key={height} value={height}>{height}×</option>)}
        </select>
      </div>}
      <div className="rml-blog-toolbar-group">
        <FormatButton label="Bold" active={status.bold} action={()=>editor.chain().focus().toggleBold().run()}><Bold/></FormatButton>
        <FormatButton label="Italic" active={status.italic} action={()=>editor.chain().focus().toggleItalic().run()}><Italic/></FormatButton>
        <FormatButton label="Underline" active={status.underline} action={()=>editor.chain().focus().toggleUnderline().run()}><Underline/></FormatButton>
        <FormatButton label="Strikethrough" active={status.strike} action={()=>editor.chain().focus().toggleStrike().run()}><Strikethrough/></FormatButton>
      </div>
      <div className="rml-blog-toolbar-group">
        <FormatButton label="Text color" active={Boolean(status.color)} expanded={panel==='color'} action={()=>open('color')}><Palette/></FormatButton>
        <FormatButton label="Highlight" active={Boolean(status.highlight)} expanded={panel==='highlight'} action={()=>open('highlight')}><Highlighter/></FormatButton>
        <FormatButton label="Blur" active={Boolean(status.blur)} expanded={panel==='blur'} action={()=>open('blur')}><Droplets/></FormatButton>
      </div>
      {!inline&&<>
        <div className="rml-blog-toolbar-group">
          {alignments.map(([alignment,Icon])=><FormatButton key={alignment} label={`Align ${alignment}`} active={status.alignment===alignment||alignment==='left'&&!status.alignment}
            action={()=>editor.chain().focus().setTextAlign(alignment).run()}><Icon/></FormatButton>)}
        </div>
        <div className="rml-blog-toolbar-group">
          <FormatButton label="Bulleted list" active={status.bulletList} action={()=>editor.chain().focus().toggleBulletList().run()}><List/></FormatButton>
          <FormatButton label="Numbered list" active={status.orderedList} action={()=>editor.chain().focus().toggleOrderedList().run()}><ListOrdered/></FormatButton>
          <FormatButton label="Blockquote" active={status.blockquote} action={()=>editor.chain().focus().toggleBlockquote().run()}><TextQuote/></FormatButton>
          <FormatButton label="Link" active={Boolean(status.href)} expanded={panel==='link'} disabled={!status.canLink&&panel!=='link'} action={()=>open('link')}><Link2/></FormatButton>
        </div>
      </>}
      <div className="rml-blog-toolbar-group">
        <FormatButton label="Clear formatting" action={clear}><Eraser/></FormatButton>
        <FormatButton label="Undo" disabled={!status.canUndo} action={()=>editor.chain().focus().undo().run()}><Undo2/></FormatButton>
        <FormatButton label="Redo" disabled={!status.canRedo} action={()=>editor.chain().focus().redo().run()}><Redo2/></FormatButton>
      </div>
    </div>
    {panel&&<div className="rml-blog-format-panel" role="group" aria-label={panelLabel} onKeyDown={event=>{
      if(event.key==='Escape'){event.preventDefault();close();}
      if(event.key==='Enter'&&event.target instanceof HTMLInputElement){event.preventDefault();apply();}
    }}>
      {colorPanel&&<>
        <div className="rml-blog-swatches" role="group" aria-label={`${panelLabel} presets`}>
          {(panel==='color'?textColors:highlights).map(([name,color])=><button type="button" key={color} aria-label={name} title={name}
            style={{backgroundColor:color}} onClick={()=>applyColor(color)}/>)}
        </div>
        <label className="rml-blog-hex">HEX color<input ref={inputRef} value={value} maxLength={7} spellCheck={false} autoComplete="off"
          aria-invalid={Boolean(error)} aria-describedby={error?controlsId:undefined} onChange={event=>{setValue(event.target.value);setError('');}}/></label>
        <label className="rml-blog-picker">Color picker<input type="color" value={hexColor(value)||'#000000'}
          onChange={event=>{setValue(event.target.value);setError('');}}/></label>
      </>}
      {panel==='blur'&&<label className="rml-blog-blur">Blur intensity <span>{radius} px</span>
        <input ref={inputRef} type="range" value={radius} min={0.5} max={4} step={0.5} onChange={event=>setRadius(Number(event.target.value))}/>
      </label>}
      {panel==='link'&&<label className="rml-blog-link">Link address<input ref={inputRef} value={value} maxLength={1800}
        inputMode="url" spellCheck={false} aria-invalid={Boolean(error)} aria-describedby={error?controlsId:undefined}
        placeholder="https://example.com" onChange={event=>{setValue(event.target.value);setError('');}}/></label>}
      <div className="rml-blog-toolbar-group">
        <button type="button" className="rml-primary" onClick={apply}>Apply</button>
        <button type="button" onClick={remove}>Remove</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
      {error&&<small id={controlsId} className="rml-blog-format-error" role="alert">{error}</small>}
    </div>}
  </>;
}

export function BlogRichEditor({label,labelId,plain,document,inline=false,disabled,maxLength,change}:{
  label:string;labelId:string;plain:string;document?:BlogRichDocument;inline?:boolean;disabled:boolean;maxLength:number;
  change:(plain:string,document?:BlogRichDocument)=>void;
}) {
  const emitted=useRef<BlogRichDocument|null>(null);
  const limitId=useId();
  const extensions=useMemo(()=>[
    StarterKit.configure({
      document:inline?false:undefined,blockquote:inline?false:undefined,
      heading:inline?false:{levels:[...headings]},bulletList:inline?false:undefined,orderedList:inline?false:undefined,
      listItem:inline?false:undefined,listKeymap:inline?false:undefined,hardBreak:inline?false:undefined,
      code:false,codeBlock:false,horizontalRule:false,trailingNode:false,
      link:inline?false:{openOnClick:false,autolink:false,linkOnPaste:false,isAllowedUri:safeLink,
        HTMLAttributes:{target:null,rel:null,class:null}},
    }),
    ...(inline?[inlineDocument]:[TextAlign.configure({types:blockTypes}),lineHeight,FontSize]),
    TextStyle,Color,Highlight.configure({multicolor:true}),blur,editingLimits(maxLength,inline),
  ],[inline,maxLength]);

  const editor=useEditor({
    immediatelyRender:false,
    extensions,
    editable:!disabled,
    content:document??legacyBlogDocument(plain,inline),
    editorProps:{attributes:{role:'textbox','aria-labelledby':labelId,'aria-multiline':String(!inline),'aria-describedby':limitId}},
    onUpdate:({editor:current})=>{
      const next=current.getJSON();
      emitted.current=next;
      change(blogRichPlainText(next),next);
    },
  });

  useEffect(()=>{editor?.setEditable(!disabled,false);},[editor,disabled]);
  useEffect(()=>{
    if(!editor||document===emitted.current)return;
    const incoming=editor.schema.nodeFromJSON(document??legacyBlogDocument(plain,inline));
    if(!incoming.eq(editor.state.doc))editor.chain().setContent(incoming,{emitUpdate:false}).setMeta('addToHistory',false).run();
  },[editor,document,plain,inline]);

  return <div className="rml-blog-editor" data-inline={inline||undefined} aria-busy={!editor}>
    {editor?<EditingToolbar editor={editor} inline={inline} label={label}/>:<div className="rml-blog-editor-loading">Loading formatting controls…</div>}
    <EditorContent editor={editor} className={inline?'rml-blog-editor-content':'rml-blog-editor-content rml-blog-body'}/>
    <small className="rml-blog-editor-count" id={limitId}>{plain.trim().length.toLocaleString()} / {maxLength.toLocaleString()} characters</small>
  </div>;
}
