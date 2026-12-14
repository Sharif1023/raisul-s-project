'use client';

import { useContext, useState } from 'react';
import { uploadMedia } from './media-upload';
import { ImageUploadContext } from './image-input';

export function ReviewVideoInput({label,value,change}:{label:string;value:string;change:(value:string)=>void}) {
  const {canUpload,uploading}=useContext(ImageUploadContext);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  async function upload(file:File) {
    setError('');
    if(file.size>12*1024*1024) {
      setError('Choose an MP4 or WebM video up to 12 MB.');
      return;
    }
    setPending(true);
    uploading(true);
    try {
      change((await uploadMedia(file,'video')).url);
    } catch(error) {
      setError((error as Error).message);
    } finally {
      setPending(false);
      uploading(false);
    }
  }
  return <div className="rml-image-input">
    <label>{label}<input value={value} maxLength={1800} disabled={pending} placeholder="HTTPS video, YouTube or Vimeo URL"
      onChange={(event)=>change(event.target.value.trim())}/></label>
    {canUpload&&<label className="rml-image-picker">
      <span>Upload MP4 or WebM (up to 12 MB)</span>
      <input type="file" accept="video/mp4,video/webm,.mp4,.webm" disabled={pending} onChange={(event)=>{
        const file=event.currentTarget.files?.[0];
        event.currentTarget.value='';
        if(file)void upload(file);
      }}/>
    </label>}
    {pending&&<small role="status">Uploading video…</small>}
    {error&&<small className="rml-error" role="alert">{error}</small>}
  </div>;
}
