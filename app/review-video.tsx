'use client';

import { useState } from 'react';
import { Play } from 'lucide-react';

export function ReviewVideo({source,embed,name,poster,editing}:{source:string;embed?:string;name:string;poster?:string;editing:boolean}) {
  const [open,setOpen]=useState(false);
  const [failedSource,setFailedSource]=useState('');
  const label='Video review from '+name;
  if (!embed) {
    if (!editing&&failedSource===source) return <p className="rml-review-media-error">
      This video could not play here. <a className="rml-review-link" href={source} target="_blank" rel="noopener noreferrer">Open the video source</a>
    </p>;
    return <video className="rml-review-media" src={source} poster={poster||undefined} controls={!editing} preload="none"
      playsInline aria-label={label} onError={()=>{if(!editing)setFailedSource(source);}}/>;
  }
  return <div className="rml-review-embed" data-review-video-open={open?'true':undefined}>
    {open&&!editing&&<iframe className="rml-review-media" src={embed} title={label} referrerPolicy="strict-origin-when-cross-origin" allow="fullscreen; picture-in-picture" allowFullScreen/>}
    {open?<button type="button" onClick={()=>setOpen(false)}>Close video</button>:
      <button type="button" className="rml-review-media rml-review-play" disabled={editing} onClick={()=>setOpen(true)}>
        {poster&&<img src={poster} alt="" loading="lazy" referrerPolicy="no-referrer"/>}
        <span><Play size={18} aria-hidden="true"/> Load video review</span>
      </button>}
  </div>;
}
