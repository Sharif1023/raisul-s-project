import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import express, { type Request,type Response } from 'express';
import type { PoolConnection } from 'mysql2/promise';
import sharp from 'sharp';
import { z } from 'zod';
import { mediaPartSize,mediaUploadLimit,type MediaKind } from '../lib/media-upload';
import { audit,execute,rows,transaction } from './db';
import { HttpError } from './http-error';
import { limit,requirePermission } from './security';

const nameInput=z.string().trim().min(1).max(160);
const imageTypes=['image/png','image/jpeg','image/webp','image/gif','image/avif','application/octet-stream'];
const videoTypes=['video/mp4','video/webm','application/octet-stream'];
type Media = { bytes:Buffer; mime:string; width:number; height:number };
type Upload = { id:string; name:string; mime_type:string; size_bytes:number; upload_pending:number };
const mediaUrl=(id:string)=>({id,url:'/api/media/'+id});

async function prepareImage(file:unknown):Promise<Media> {
  if (!Buffer.isBuffer(file)) throw new HttpError(415,'Upload a JPEG, PNG, WebP, AVIF or GIF image.');
  try {
    const input=sharp(file,{limitInputPixels:32_000_000});
    const metadata=await input.metadata();
    if (!['jpeg','png','webp','gif','heif'].includes(metadata.format||'')) throw new Error('Unsupported image format');
    const {data,info}=await input.rotate().resize({width:2048,height:2048,fit:'inside',withoutEnlargement:true})
      .webp({quality:86}).toBuffer({resolveWithObject:true});
    return {bytes:data,mime:'image/webp',width:info.width,height:info.height};
  } catch {
    throw new HttpError(415,'Could not decode this image. Try a supported raster image under 32 megapixels.');
  }
}
function videoMime(file:unknown) {
  if (Buffer.isBuffer(file)&&file.length>=16) {
    if (file.toString('ascii',4,8)==='ftyp') return 'video/mp4';
    if (file.readUInt32BE(0)===0x1a45dfa3&&file.subarray(4,256).includes('webm')) return 'video/webm';
  }
  throw new HttpError(415,'Upload an MP4 or WebM video.');
}
async function insertParts(id:string,bytes:Buffer,db:PoolConnection) {
  for (let offset=0;offset<bytes.length;offset+=mediaPartSize) {
    await execute('INSERT INTO media_file_parts (media_id,part_index,bytes) VALUES (?,?,?)',
      [id,offset/mediaPartSize,bytes.subarray(offset,offset+mediaPartSize)],db);
  }
}
const inline=(bytes:Buffer)=>bytes.length<=mediaPartSize?bytes:Buffer.alloc(0);
async function saveMedia(name:string,media:Media,actor:number) {
  const id=randomUUID();
  await transaction(async(db)=>{
    await execute('INSERT INTO media_files (id,name,width,height,size_bytes,image,mime_type) VALUES (?,?,?,?,?,?,?)',
      [id,name,media.width,media.height,media.bytes.length,inline(media.bytes),media.mime],db);
    if (media.bytes.length>mediaPartSize) await insertParts(id,media.bytes,db);
    await audit(actor,media.mime.startsWith('video/')?'review_video_uploaded':'media_uploaded',id,db);
  });
  return mediaUrl(id);
}
async function lockUpload(id:string,user:number,db:PoolConnection) {
  const [upload]=await rows<Upload>(`SELECT id,name,mime_type,size_bytes,upload_pending FROM media_files
    WHERE id=? AND upload_user_id=? AND (upload_pending=FALSE OR created_at>TIMESTAMPADD(HOUR,-1,UTC_TIMESTAMP())) FOR UPDATE`,[id,user],db);
  if (!upload) throw new HttpError(404,'Upload session expired. Choose the file again.');
  return upload;
}

export function mediaUploadRouter() {
  const router=express.Router();
  const manageMedia=requirePermission('media');
  router.post('/',manageMedia,limit(60,600000),express.raw({type:imageTypes,limit:'7mb'}),async(req,res)=>{
    const name=nameInput.parse(req.query.name);
    res.status(201).json(await saveMedia(name,await prepareImage(req.body),req.adminUser!.id));
  });
  router.post('/video',manageMedia,limit(30,600000),express.raw({type:videoTypes,limit:'12mb'}),async(req,res)=>{
    const name=nameInput.parse(req.query.name);
    const mime=videoMime(req.body);
    res.status(201).json(await saveMedia(name,{bytes:req.body,mime,width:0,height:0},req.adminUser!.id));
  });
  router.post('/uploads',manageMedia,limit(45,600000),async(req,res)=>{
    const input=z.object({name:nameInput,kind:z.enum(['image','video']),size:z.number().int().min(1).max(mediaUploadLimit.video)}).parse(req.body);
    if (input.size>mediaUploadLimit[input.kind]) throw new HttpError(413,'This file exceeds the upload limit.');
    const id=randomUUID();
    const user=req.adminUser!.id;
    await transaction(async(db)=>{
      // Ordering concurrent starts by owner bounds abandoned upload space.
      await rows('SELECT id FROM team_users WHERE id=? FOR UPDATE',[user],db);
      const [pending]=await rows<{count:number}>(`SELECT COUNT(*) AS count FROM media_files
        WHERE upload_user_id=? AND upload_pending=TRUE AND created_at>TIMESTAMPADD(HOUR,-1,UTC_TIMESTAMP())`,[user],db);
      if (Number(pending.count)>=8) throw new HttpError(429,'Finish or cancel another upload before starting a new one.');
      await execute(`INSERT INTO media_files (id,name,width,height,size_bytes,image,mime_type,upload_pending,upload_user_id)
        VALUES (?,?,0,0,?,?,?,TRUE,?)`,[id,input.name,input.size,Buffer.alloc(0),input.kind==='video'?'video/mp4':'image/webp',user],db);
    });
    res.status(201).json({id});
  });
  router.put('/uploads/:id/parts/:part',manageMedia,limit(300,600000),express.raw({type:'application/octet-stream',limit:mediaPartSize}),async(req,res)=>{
    const id=z.uuid().parse(req.params.id);
    const part=z.coerce.number().int().min(0).max(5).parse(req.params.part);
    await transaction(async(db)=>{
      const upload=await lockUpload(id,req.adminUser!.id,db);
      if (!upload.upload_pending) throw new HttpError(409,'This upload is already complete.');
      const expected=Math.min(mediaPartSize,upload.size_bytes-part*mediaPartSize);
      if (expected<=0||!Buffer.isBuffer(req.body)||req.body.length!==expected) throw new HttpError(400,'Upload part has an unexpected length.');
      await execute(`INSERT INTO media_file_parts (media_id,part_index,bytes) VALUES (?,?,?)
        ON DUPLICATE KEY UPDATE bytes=?`,[id,part,req.body,req.body],db);
    });
    res.sendStatus(204);
  });
  router.post('/uploads/:id/finish',manageMedia,limit(45,600000),async(req,res)=>{
    const id=z.uuid().parse(req.params.id);
    const user=req.adminUser!.id;
    await transaction(async(db)=>{
      const upload=await lockUpload(id,user,db);
      if (!upload.upload_pending) return;
      const parts=await rows<{part_index:number;size:number}>(`SELECT part_index,OCTET_LENGTH(bytes) AS size
        FROM media_file_parts WHERE media_id=? ORDER BY part_index`,[id],db);
      const count=Math.ceil(upload.size_bytes/mediaPartSize);
      if (parts.length!==count||parts.some(({part_index,size},index)=>part_index!==index
        ||size!==Math.min(mediaPartSize,upload.size_bytes-index*mediaPartSize))) {
        throw new HttpError(409,'The upload is incomplete. Try uploading the file again.');
      }
      if (upload.mime_type.startsWith('video/')) {
        const [header]=await rows<{bytes:Buffer}>('SELECT LEFT(bytes,256) AS bytes FROM media_file_parts WHERE media_id=? AND part_index=0',[id],db);
        await execute('UPDATE media_files SET mime_type=?,upload_pending=FALSE WHERE id=?',[videoMime(header?.bytes),id],db);
        await audit(user,'review_video_uploaded',id,db);
      } else {
        const bytes=await rows<{bytes:Buffer}>('SELECT bytes FROM media_file_parts WHERE media_id=? ORDER BY part_index',[id],db);
        const media=await prepareImage(Buffer.concat(bytes.map((part)=>part.bytes),upload.size_bytes));
        await execute('DELETE FROM media_file_parts WHERE media_id=?',[id],db);
        await execute('UPDATE media_files SET width=?,height=?,size_bytes=?,image=?,mime_type=?,upload_pending=FALSE WHERE id=?',
          [media.width,media.height,media.bytes.length,inline(media.bytes),media.mime,id],db);
        if (media.bytes.length>mediaPartSize) await insertParts(id,media.bytes,db);
        await audit(user,'media_uploaded',id,db);
      }
    });
    res.status(201).json(mediaUrl(id));
  });
  router.delete('/uploads/:id',manageMedia,async(req,res)=>{
    await execute('DELETE FROM media_files WHERE id=? AND upload_user_id=? AND upload_pending=TRUE',
      [z.uuid().parse(req.params.id),req.adminUser!.id]);
    res.sendStatus(204);
  });
  return router;
}

type Asset = { mime_type:string;size_bytes:number;inline_size:number };
async function* mediaBytes(asset:Asset,id:string,start:number,end:number) {
  let offset=start;
  while (offset<=end) {
    const partIndex=Math.floor(offset/mediaPartSize);
    const localOffset=offset%mediaPartSize;
    const length=Math.min(end-offset+1,mediaPartSize-localOffset);
    const [part]=asset.inline_size
      ?await rows<{bytes:Buffer}>('SELECT SUBSTRING(image,?,?) AS bytes FROM media_files WHERE id=?',[offset+1,length,id])
      :await rows<{bytes:Buffer}>('SELECT SUBSTRING(bytes,?,?) AS bytes FROM media_file_parts WHERE media_id=? AND part_index=?',
        [localOffset+1,length,id,partIndex]);
    if (!part||part.bytes.length!==length) throw new Error('Stored media length does not match its metadata.');
    yield part.bytes;
    offset+=length;
  }
}
export async function serveMedia(req:Request,res:Response) {
  const id=z.uuid().parse(req.params.id).toLowerCase();
  const [asset]=await rows<Asset>(`SELECT mime_type,size_bytes,OCTET_LENGTH(image) AS inline_size
    FROM media_files WHERE id=? AND upload_pending=FALSE`,[id]);
  if (!asset) throw new HttpError(404,'Media item not found.');
  const etag=`"media-${id}"`;
  const video=asset.mime_type.startsWith('video/');
  res.set({'Cache-Control':'public, max-age=31536000, immutable','Content-Type':asset.mime_type,
    'Cross-Origin-Resource-Policy':'same-origin',ETag:etag});
  if (video) res.set('Accept-Ranges','bytes');
  if (req.get('If-None-Match')?.split(',').some((tag)=>tag.trim()==='*'||tag.trim().replace(/^W\//,'')===etag)) {
    res.status(304).end();return;
  }
  let start=0,end=asset.size_bytes-1;
  if (video&&req.headers.range&&(!req.headers['if-range']||req.headers['if-range']===etag)) {
    const range=req.range(asset.size_bytes);
    if (range===-1) {res.status(416).set('Content-Range','bytes */'+asset.size_bytes).end();return;}
    if (range&&typeof range==='object'&&range.type==='bytes'&&range.length===1) {
      [{start,end}]=range;
      res.status(206).set('Content-Range',`bytes ${start}-${end}/${asset.size_bytes}`);
    }
  }
  const length=end-start+1;
  if (req.method==='HEAD'||!length) {res.set('Content-Length',String(length)).end();return;}
  if (length<=mediaPartSize&&Math.floor(start/mediaPartSize)===Math.floor(end/mediaPartSize)) {
    const {value}=await mediaBytes(asset,id,start,end).next();
    if (!value) throw new Error('Stored media slice was empty.');
    res.send(value);
    return;
  }
  // Send large DB media as a stream so it does not hit the buffered function response limit.
  // Content-Range still carries the exact bounds for video players.
  try { await pipeline(Readable.from(mediaBytes(asset,id,start,end)),res); }
  catch (error) { if (!res.destroyed) throw error; }
}

export async function prunePendingMedia() {
  await execute('DELETE FROM media_files WHERE upload_pending=TRUE AND created_at<TIMESTAMPADD(HOUR,-1,UTC_TIMESTAMP())');
}

export async function splitExistingMedia() {
  let after='';
  let moved=0;
  while(true) {
    const [candidate]=await rows<{id:string}>(`SELECT id FROM media_files
      WHERE id>? AND OCTET_LENGTH(image)>? AND upload_pending=FALSE ORDER BY id LIMIT 1`,[after,mediaPartSize]);
    if (!candidate) return moved;
    after=candidate.id;
    await transaction(async(db)=>{
      const [media]=await rows<{image:Buffer}>('SELECT image FROM media_files WHERE id=? FOR UPDATE',[candidate.id],db);
      if (!media||media.image.length<=mediaPartSize) return;
      await insertParts(candidate.id,media.image,db);
      await execute('UPDATE media_files SET image=? WHERE id=?',[Buffer.alloc(0),candidate.id],db);
      moved++;
    });
  }
}
