'use client';

import { useId, useRef, useState, type MouseEventHandler } from 'react';
import { Image, Play, Video, X, ZoomIn } from 'lucide-react';

type ReviewMedia={kind:'image'|'video';source:string;poster?:string;alt:string;name:string};
export function ReviewMediaThumbnail({kind,source,poster,alt,name,editing=false,copyId,onClick}:ReviewMedia&{
  editing?:boolean;copyId?:string;onClick?:MouseEventHandler<HTMLAnchorElement>;
}){
  const label=(kind==='video'?'Play video review from ':'Enlarge image review from ')+name;
  return <a className="rml-gallery-thumbnail" href={editing?undefined:source} aria-label={label}
    tabIndex={copyId?-1:undefined} data-review-copy={copyId} onClick={onClick}>
    {(kind==='image'||poster)&&<img src={kind==='image'?source:poster} alt={kind==='image'?alt:''} width="640" height="400"
      loading="lazy" decoding="async" referrerPolicy="no-referrer"/>}
    <span className="rml-gallery-media-type">{kind==='video'?<Video size={16} aria-hidden="true"/>:<Image size={16} aria-hidden="true"/>}</span>
    <span className="rml-gallery-media-icon">{kind==='video'?<Play size={20} fill="currentColor" aria-hidden="true"/>:<ZoomIn size={20} aria-hidden="true"/>}</span>
  </a>;
}

export function ReviewGalleryMedia({kind, source, embed, poster, alt, name, editing}:ReviewMedia&{embed?:string;editing:boolean}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const title=useId();
  const [open,setOpen]=useState(false);
  const [failed,setFailed]=useState(false);
  const label=(kind==='video'?'Video review from ':'Image review from ')+name;
  function close(){
    dialog.current?.close();
    setOpen(false);
  }
  return <>
    <ReviewMediaThumbnail kind={kind} source={source} poster={poster} alt={alt} name={name} editing={editing}
      onClick={(event)=>{
        if(editing||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!dialog.current?.showModal)return;
        event.preventDefault();
        setFailed(false);
        dialog.current.showModal();
        setOpen(true);
      }}/>
    {!editing&&<dialog ref={dialog} className="rml-gallery-dialog" aria-labelledby={title} onClose={()=>setOpen(false)}
      onClick={(event)=>{if(event.target===event.currentTarget)close();}}>
      <div className="rml-gallery-dialog-content">
        <div className="rml-gallery-dialog-header"><h3 id={title}>{label}</h3>
          <button type="button" aria-label="Close review" onClick={close}><X size={22} aria-hidden="true"/></button>
        </div>
        {open&&(kind==='image'?<img src={source} alt={alt}/>:embed?
          <iframe className="rml-gallery-player" title={label} src={embed+(embed.includes('?')?'&':'?')+'autoplay=1'}
            referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen/>:
          failed?<p>Playback is unavailable. <a href={source} target="_blank" rel="noopener noreferrer">Open the video file</a></p>:
          <video className="rml-gallery-player" src={source} poster={poster||undefined} controls autoPlay playsInline onError={()=>setFailed(true)}/>)}
      </div>
    </dialog>}
  </>;
}
