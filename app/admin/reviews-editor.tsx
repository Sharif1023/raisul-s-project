'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { newClientReview, newReviewPlaceholder, reviewKinds, reviewMediaUrl, reviewVideoEmbed, type ClientReview, type ClientReviews } from '../../lib/reviews';
import type { Site } from '../../lib/site';
import { ReviewVideo } from '../review-video';
import { ImageInput } from './image-input';
import { ReviewVideoInput } from './review-video-input';

export function ReviewsEditor({site,change,selected=[]}:{site:Site;change:(site:Site)=>void;selected?:string[]}) {
  const reviews=site.reviews;
  const editorId=useId();
  const [newReviewId,setNewReviewId]=useState('');
  const latest=useRef(site);
  latest.current=site;
  useEffect(()=>{
    if(!newReviewId)return;
    const added=document.getElementById(editorId+'-'+newReviewId);
    const otherReviews=added?.closest('details');
    if(otherReviews)otherReviews.open=true;
    const field=added?.querySelector<HTMLElement>('.rml-image-input input:not([type])')??added?.querySelector('textarea');
    field?.focus();
    setNewReviewId('');
  },[editorId,newReviewId]);
  function update(patch:Partial<ClientReviews>) {
    const current=latest.current;
    const next={...current,reviews:{...current.reviews,...patch}};
    latest.current=next;
    change(next);
  }
  const reviewsVisible=site.layout.some(({id,enabled})=>id==='reviews'&&enabled);
  const editItem=(id:string,patch:Partial<ClientReview>)=>update({
    items:latest.current.reviews.items.map((item)=>item.id===id?{...item,...patch}:item),
  });
  function add(kind:NonNullable<ClientReview['kind']>) {
    const items=latest.current.reviews.items;
    if(items.length>=20)return;
    const entry={...newClientReview(),kind,sample:false};
    update({items:[...items,kind==='text'?entry:{...entry,quote:''}]});
    setNewReviewId(entry.id);
  }
  const focusedIndex=selected.map((key)=>/^items\.(\d+)\./.exec(key)).find(Boolean)?.[1];
  const focused=focusedIndex===undefined?undefined:Number(focusedIndex);
  const hasFocused=focused!==undefined&&!!reviews.items[focused];
  function move(index:number,delta:number) {
    const items=[...reviews.items];
    [items[index],items[index+delta]]=[items[index+delta],items[index]];
    update({items});
  }
  function itemFields(index:number) {
    const item=reviews.items[index];
    const edit=(patch:Partial<ClientReview>)=>editItem(item.id,patch);
    const media=reviewMediaUrl(item);
    const mediaOnly=(item.kind==='image'||item.kind==='video')&&media&&!item.quote&&(!item.href||item.href===media);
    return <fieldset id={editorId+'-'+item.id} className="rml-field rml-stack rml-review-fields" key={item.id}>
      <legend>Review {index+1}</legend>
      <label>Review format {index+1}<select value={item.kind??'text'} onChange={(event)=>{
        const kind=event.target.value as typeof reviewKinds[number];
        edit({
          kind,
          mediaUrl:kind==='text'||!item.kind||item.kind==='text'?item.mediaUrl:'',
          quote:kind!=='text'&&item.quote===newReviewPlaceholder?'':item.quote,
        });
      }}>
        <option value="text">Text</option><option value="image">Image</option><option value="video">Video</option>
      </select></label>
      <label>Review {index+1} text {item.kind&&item.kind!=='text'&&<small>(optional caption)</small>}<textarea value={item.quote} maxLength={1800} rows={4} onChange={(event)=>edit({quote:event.target.value})}/></label>
      {item.kind==='image'&&<>
        <ImageInput label={'Review image '+(index+1)} value={item.mediaUrl??media} onChange={(mediaUrl)=>edit({mediaUrl})}/>
        <label>Image description {index+1}<input value={item.mediaAlt??''} maxLength={240} onChange={(event)=>edit({mediaAlt:event.target.value})}/></label>
      </>}
      {item.kind==='video'&&<>
        <ReviewVideoInput label={'Video URL '+(index+1)} value={item.mediaUrl??media} change={(mediaUrl)=>edit({mediaUrl})}/>
        <ImageInput label={'Video cover image '+(index+1)} value={item.posterUrl??''} onChange={(posterUrl)=>edit({posterUrl})}/>
        {media&&<div className="rml-review-editor-preview"><ReviewVideo key={media} source={media} embed={reviewVideoEmbed(media)} name={item.name} poster={item.posterUrl} editing={false}/></div>}
      </>}
      <label>Review link {index+1}<input value={item.href??''} maxLength={1800} onChange={(event)=>edit({href:event.target.value.trim()})}
        placeholder="Optional destination or media URL"/></label>
      <label>Client name {index+1}<input value={item.name} maxLength={100} onChange={(event)=>edit({name:event.target.value})}/></label>
      <label>Client role or company {index+1}<input value={item.role} maxLength={160} onChange={(event)=>edit({role:event.target.value})}/></label>
      {!mediaOnly&&<ImageInput label={'Client photo '+(index+1)} value={item.photo??''} onChange={(photo)=>edit({photo})}/>}
      <label>Project or service {index+1}<input value={item.project??''} maxLength={160} onChange={(event)=>edit({project:event.target.value})}/></label>
      <label>Review date {index+1}<input type="date" value={item.date??''} onChange={(event)=>edit({date:event.target.value})}/></label>
      <label className="rml-inline"><input type="checkbox" checked={item.visible!==false} onChange={(event)=>edit({visible:event.target.checked})}/> Show review {index+1} on Home</label>
      <label>Rating {index+1}<select value={item.rating} onChange={(event)=>edit({rating:Number(event.target.value)})}>
        {[5,4,3,2,1].map((rating)=><option key={rating} value={rating}>{rating} {rating===1?'star':'stars'}</option>)}
      </select></label>
      <label className="rml-inline"><input type="checkbox" checked={item.sample} onChange={(event)=>edit({sample:event.target.checked})}/> Mark review {index+1} as a sample</label>
      <div className="rml-actions">
        <button type="button" aria-label={'Move review '+(index+1)+' earlier'} disabled={index===0} onClick={()=>move(index,-1)}>Move up</button>
        <button type="button" aria-label={'Move review '+(index+1)+' later'} disabled={index===reviews.items.length-1} onClick={()=>move(index,1)}>Move down</button>
        <button type="button" className="rml-danger" aria-label={'Remove review '+(index+1)} onClick={()=>update({items:reviews.items.filter((_,i)=>i!==index)})}>Remove review</button>
      </div>
    </fieldset>;
  }
  return <section className="rml-panel rml-stack">
    <div><h2>Client reviews</h2><p className="rml-muted">Upload an image or video, or paste an HTTPS media URL. Select Publish when the reviews are ready to appear on Home.</p></div>
    <label className="rml-inline"><input type="checkbox" checked={reviewsVisible} onChange={(event)=>{
      const current=latest.current;
      const next={...current,layout:current.layout.map((section)=>section.id==='reviews'?{...section,enabled:event.target.checked}:section)};
      latest.current=next;
      change(next);
    }}/> Show client reviews on Home</label>
    <div className="rml-actions">
      <button type="button" disabled={reviews.items.length>=20} onClick={()=>add('image')}>Add image review</button>
      <button type="button" disabled={reviews.items.length>=20} onClick={()=>add('video')}>Add video review</button>
      <button type="button" disabled={reviews.items.length>=20} onClick={()=>add('text')}>Add text review</button>
    </div>
    <label>Review section label<input value={reviews.eyebrow} maxLength={100} onChange={(event)=>update({eyebrow:event.target.value})}/></label>
    <label>Review section heading<input value={reviews.title} maxLength={180} onChange={(event)=>update({title:event.target.value})}/></label>
    <label>Review introduction<textarea value={reviews.intro} maxLength={600} rows={3} onChange={(event)=>update({intro:event.target.value})}/></label>
    {hasFocused?itemFields(focused!):reviews.items.map((_,index)=>itemFields(index))}
    {hasFocused&&reviews.items.length>1&&<details className="rml-group"><summary>Other reviews</summary>
      <div className="rml-stack">{reviews.items.map((_,index)=>index!==focused&&itemFields(index))}</div>
    </details>}
    {!reviews.items.length&&<p className="rml-muted">Add a client review to show this section on Home.</p>}
  </section>;
}
