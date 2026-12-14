import { mediaPartSize,mediaUploadLimit,type MediaKind } from '../../lib/media-upload';

type Uploaded = { id:string;url:string };
const root='/api/admin/media';
async function request<T>(path:string,method:string,body?:BodyInit,type='application/json'):Promise<T> {
  const response=await fetch(root+path,{method,...(body?{headers:{'Content-Type':type},body}:{})});
  if (response.status===204) return undefined as T;
  const result=await response.json().catch(()=>null);
  if (!response.ok||!result) throw new Error(result?.error||'The file could not be uploaded.');
  return result as T;
}
export async function uploadMedia(file:File,kind:MediaKind) {
  if (file.size>mediaUploadLimit[kind]) throw new Error(kind==='image'?'Choose an image up to 7 MB.':'Choose an MP4 or WebM video up to 12 MB.');
  const name=file.name.slice(0,160);
  if (file.size<=4*1024*1024) return request<Uploaded>((kind==='video'?'/video':'')+'?name='+encodeURIComponent(name),
    'POST',file,file.type||'application/octet-stream');
  const {id}=await request<{id:string}>('/uploads','POST',JSON.stringify({name,kind,size:file.size}));
  const session='/uploads/'+id;
  try {
    for (let offset=0;offset<file.size;offset+=mediaPartSize) {
      await request(session+'/parts/'+offset/mediaPartSize,'PUT',file.slice(offset,offset+mediaPartSize),'application/octet-stream');
    }
    return await request<Uploaded>(session+'/finish','POST');
  } catch (error) {
    // A completed upload is retained even if its response was lost.
    void request(session,'DELETE').catch(()=>{});
    throw error;
  }
}
