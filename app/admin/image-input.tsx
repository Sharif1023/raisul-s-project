'use client';
import { createContext, useContext, useId, useState } from 'react';
import { uploadMedia } from './media-upload';
import { editableImage } from '../../lib/urls';

export const imageAccept = 'image/jpeg,image/png,image/webp,image/avif,image/gif,.jpg,.jpeg,.png,.webp,.avif,.gif';
export const ImageUploadContext = createContext({ canUpload: false, uploading: (_value: boolean) => {} });

export const uploadImage = (file:File) => uploadMedia(file,'image');

export function ImageInput({id, label, value, onChange}: {id?: string; label: string; value: string; onChange: (image: string)=>void}) {
  const inputId = useId();
  const {canUpload, uploading} = useContext(ImageUploadContext);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [uploaded, setUploaded] = useState(false);
  const valid = editableImage.safeParse(value).success;

  async function choose(file: File) {
    setPending(true); setError(''); setUploaded(false); uploading(true);
    try {
      const {url} = await uploadImage(file);
      onChange(url); setUploaded(true);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setPending(false); uploading(false);
    }
  }

  return <div className="rml-image-input">
    <label htmlFor={id || inputId}>{label} URL</label>
    <input id={id || inputId} value={value} maxLength={1800} placeholder="https://…" disabled={pending} aria-invalid={!valid}
      onChange={(event)=>{onChange(event.target.value.trim());setError('');setUploaded(false);}}/>
    {canUpload && <label className="rml-image-picker">
      <span>Upload {label.toLowerCase()} from device</span>
      <input type="file" accept={imageAccept} disabled={pending} onChange={(event)=>{
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void choose(file);
      }}/>
    </label>}
    {valid && value && <img className="rml-preview-image" alt="" src={value} loading="lazy" referrerPolicy="no-referrer"/>}
    {!valid && <small>Enter an HTTPS image URL or a site image path.</small>}
    {pending && <small role="status">Uploading image…</small>}
    {uploaded && <small role="status">Image uploaded to the draft.</small>}
    {error && <small className="rml-error" role="alert">{error}</small>}
  </div>;
}
