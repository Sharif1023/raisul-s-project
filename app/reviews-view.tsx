import type { CSSProperties } from 'react';
import { Star } from 'lucide-react';
import { reviewMediaUrl,reviewVideoEmbed,type ClientReview,type ClientReviews } from '../lib/reviews';
import { ReviewGalleryMedia,ReviewMediaThumbnail } from './review-gallery-media';
import { ReviewMarquee } from './review-marquee';

const dateFormat=new Intl.DateTimeFormat('en',{dateStyle:'medium',timeZone:'UTC'});

function ReviewCard({review,editing=false,copy=false,index=-1,desktop=false}:{review:ClientReview;editing?:boolean;copy?:boolean;index?:number;desktop?:boolean}){
  const kind=review.kind??'text';
  const source=kind==='text'?'':reviewMediaUrl(review);
  const link=!editing&&review.href!==source?review.href:undefined;
  const media=source&&kind!=='text'?{kind,source,poster:review.posterUrl,alt:review.mediaAlt||'Review from '+review.name,name:review.name}:null;
  return <figure className="rml-review-card" data-review-card={copy||desktop?undefined:''} data-review-id={copy||desktop?undefined:review.id} data-review-desktop-card={desktop||undefined}
    data-review-kind={kind} data-review-media={!!media||undefined} data-review-media-only={!!media&&!review.quote&&!link||undefined}
    data-review-hidden={review.visible===false||undefined}
    data-editor-fields={editing?`items.${index}.quote items.${index}.name items.${index}.role items.${index}.rating items.${index}.sample`:undefined}>
    {media&&(copy?<ReviewMediaThumbnail {...media} copyId={review.id}/>:
      <ReviewGalleryMedia {...media} embed={kind==='video'?reviewVideoEmbed(source):undefined} editing={editing}/>)}
    <figcaption className="rml-review-copy">
      <div className="rml-review-meta">
        <span className="rml-review-rating" role="img" aria-label={`${review.rating} out of 5 stars`}>
          {Array.from({length:5},(_,i)=><Star key={i} size={15} fill={i<review.rating?'currentColor':'none'} aria-hidden="true"/>)}
        </span>
        {review.sample&&<span className="rml-review-sample">Sample review</span>}
      </div>
      {review.quote&&<blockquote><p>{review.quote}</p></blockquote>}
      {link&&<a className="rml-review-link" href={link} tabIndex={copy?-1:undefined} target="_blank" rel="noopener noreferrer">Open review link</a>}
      <div className="rml-review-byline">
        {review.photo?<img className="rml-review-avatar" src={review.photo} alt="" width="40" height="40" loading="lazy" referrerPolicy="no-referrer"/>:
          <span className="rml-review-initial" aria-hidden="true">{review.name.trim().slice(0,1)}</span>}
        <span><strong>{review.name}</strong>{review.role&&<span className="rml-review-role">{review.role}</span>}
          {(review.project||review.date)&&<span className="rml-review-role">{review.project}{review.project&&review.date?' · ':''}
            {review.date&&<time dateTime={review.date}>{dateFormat.format(new Date(review.date))}</time>}</span>}</span>
      </div>
    </figcaption>
  </figure>;
}

function ReviewRow({items,reverse=false}:{items:ClientReview[];reverse?:boolean}){
  const repeats=Math.ceil(6/items.length);
  const sequence=Array.from({length:repeats},()=>items).flat();
  return <div className="rml-review-row">
    <div className="rml-review-track" data-reverse={reverse||undefined} style={{'--review-duration':`${sequence.length*8}s`} as CSSProperties}>
      <div className="rml-review-sequence">
        {items.map((item)=><ReviewCard key={item.id} review={item}/>)}
        {sequence.slice(items.length).map((item,index)=><div key={index} className="rml-review-copy-tile" aria-hidden="true">
          <ReviewCard review={item} copy/>
        </div>)}
      </div>
      <div className="rml-review-sequence rml-review-repeat" aria-hidden="true">
        {sequence.map((item,index)=><ReviewCard key={index} review={item} copy/>)}
      </div>
    </div>
  </div>;
}

export function ReviewsView({reviews,editing=false}:{reviews:ClientReviews;editing?:boolean}) {
  const items=reviews.items.filter((item)=>item.visible!==false||editing);
  if(!items.length)return null;
  return <section id="reviews" className="rml-reviews" aria-labelledby="reviews-title" data-review-gallery=""
    data-editor-area={editing?'home:reviews':undefined}>
    <div className="rml-reviews-container">
      <header className="rml-reviews-heading reveal">
        {reviews.eyebrow&&<p className="rml-reviews-eyebrow" data-editor-fields={editing?'eyebrow':undefined}>{reviews.eyebrow}</p>}
        <h2 id="reviews-title" data-editor-fields={editing?'title':undefined}>{reviews.title}</h2>
        {reviews.intro&&<p className="rml-reviews-intro" data-editor-fields={editing?'intro':undefined}>{reviews.intro}</p>}
      </header>
      {!editing&&items.length>1?<ReviewMarquee pausedCards={items.map((item)=><ReviewCard key={item.id} review={item} desktop/>)}>
        <ReviewRow items={items.filter((_,index)=>index%2===0)}/>
        <ReviewRow items={items.filter((_,index)=>index%2===1)} reverse/>
      </ReviewMarquee>:<div className="rml-reviews-gallery">
        {items.map((review,index)=><ReviewCard key={review.id} review={review} editing={editing} index={index}/>)}
      </div>}
    </div>
  </section>;
}
