'use client';

import { ChevronLeft, ChevronRight, Pause, Play, X, ZoomIn } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { CaseStudyImage } from '../../lib/case-studies';

const slideDuration = 3000;
const stockImageHeights: Record<string, number> = { meta: 214, google: 358, analytics: 509 };
const screenshotSizes = '(max-width: 680px) calc(100vw - 68px), (max-width: 880px) calc(100vw - 96px), (max-width: 1264px) 43vw, 540px';

function stockImage(src: string) {
  const asset = /^\/assets\/service\/(meta|google|analytics)-case-960\.webp$/.exec(src)?.[1];
  if (!asset) return;
  return { width: 960, height: stockImageHeights[asset],
    srcSet: `${src.replace('-960.webp', '-480.webp')} 480w, ${src} 960w`, sizes: screenshotSizes };
}

export function CaseStudyGallery({ images, title, editing }: { images: CaseStudyImage[]; title: string; editing: boolean }) {
  const frame = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogTitle = useId();
  const [position, setPosition] = useState(0);
  const [playOverride, setPlayOverride] = useState<boolean | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [overImage, setOverImage] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [inView, setInView] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);
  const [open, setOpen] = useState(false);
  const count = images.length;
  const multiple = count > 1;
  const active = position < count ? position : 0;
  const playing = !editing && (playOverride ?? !reducedMotion);
  const canAdvance = multiple && playing && inView && tabVisible && !overImage && !keyboardFocus && !open;

  useEffect(() => {
    if (editing || !multiple) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setReducedMotion(motion.matches);
    const updateVisibility = () => setTabVisible(!document.hidden);
    updateMotion();
    updateVisibility();
    motion.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', updateVisibility);
    const target = frame.current;
    const observer = target && typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([entry]) => setInView(entry.isIntersecting)) : undefined;
    if (observer && target) observer.observe(target);
    else setInView(true);
    return () => {
      motion.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', updateVisibility);
      observer?.disconnect();
    };
  }, [editing, multiple]);

  useEffect(() => {
    if (!canAdvance) return;
    const next = (active + 1) % count;
    const source = images[next].image;
    const stock = stockImage(source);
    const preload = new window.Image();
    preload.referrerPolicy = 'no-referrer';
    if (stock) {
      preload.sizes = stock.sizes;
      preload.srcset = stock.srcSet;
    }
    preload.src = source;
    const timer = window.setTimeout(() => setPosition(next), slideDuration);
    return () => window.clearTimeout(timer);
  }, [active, canAdvance, count, images]);

  const current = images[active];
  if (!current) return null;
  const stock = stockImage(current.image);
  const fullImage = current.fullImage || (stock ? current.image.replace('-960.webp', '-full.webp') : current.image);
  const countText = `${active + 1} / ${count}`;
  const countLabel = `Image ${active + 1} of ${count}`;
  const move = (direction: number) => setPosition((active + direction + count) % count);
  const thumbnail = <img key={current.id} src={current.image} {...stock}
    loading="lazy" decoding="async" alt={current.alt} referrerPolicy="no-referrer"/>;
  const arrows = (viewer: boolean) => <>
    <button type="button" aria-label={viewer ? 'Previous full-size image' : 'Previous image'} onClick={() => move(-1)}>
      <ChevronLeft size={20} aria-hidden="true"/>
    </button>
    <span className="rml-case-image-count" aria-label={countLabel} aria-live={viewer || !canAdvance ? 'polite' : 'off'}>{countText}</span>
    <button type="button" aria-label={viewer ? 'Next full-size image' : 'Next image'} onClick={() => move(1)}>
      <ChevronRight size={20} aria-hidden="true"/>
    </button>
  </>;

  return <figure ref={frame} className="rml-case-gallery" data-multiple={multiple || undefined}
    aria-label={multiple ? `${title} images` : undefined} aria-roledescription={multiple ? 'carousel' : undefined}
    onFocus={(event) => { if (event.target.matches(':focus-visible')) setKeyboardFocus(true); }}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardFocus(false); }}
    onKeyDown={(event) => {
      if (!multiple || event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      move(event.key === 'ArrowRight' ? 1 : -1);
    }}>
    {editing ? <div className="rml-case-gallery-image">{thumbnail}</div> :
      <button type="button" className="rml-case-gallery-image" aria-haspopup="dialog"
        aria-label={`${current.viewLabel || 'View full image'}${multiple ? `, ${countLabel.toLowerCase()}` : ''}`}
        onPointerEnter={(event) => { if (event.pointerType === 'mouse') setOverImage(true); }}
        onPointerLeave={() => setOverImage(false)}
        onClick={() => {
          if (!dialog.current || dialog.current.open) return;
          dialog.current.showModal();
          setOpen(true);
        }}>
        {thumbnail}<span className="rml-case-gallery-zoom"><ZoomIn size={19} aria-hidden="true"/></span>
      </button>}
    {(current.caption || multiple) && <figcaption className="rml-case-gallery-bar">
      {current.caption && <span>{current.caption}</span>}
      {multiple && <div className="rml-case-gallery-controls">
        {arrows(false)}
        {!editing && <button type="button" aria-label={playing ? 'Pause slideshow' : 'Play slideshow'} onClick={() => {
          setPlayOverride(!playing);
          if (!playing) setKeyboardFocus(false);
        }}>
          {playing ? <Pause size={17} aria-hidden="true"/> : <Play size={17} aria-hidden="true"/>}
        </button>}
      </div>}
    </figcaption>}

    {!editing && <dialog ref={dialog} className="rml-case-image-dialog" aria-labelledby={dialogTitle}
      onClose={() => { setOpen(false); setOverImage(false); }}
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="rml-case-image-dialog-content">
        <div className="rml-case-image-dialog-header">
          <strong id={dialogTitle}>{title}</strong>
          <button type="button" aria-label="Close image viewer" onClick={() => dialog.current?.close()}><X size={22} aria-hidden="true"/></button>
        </div>
        {open && <img key={current.id} src={fullImage} alt={current.alt} referrerPolicy="no-referrer"
          onError={({ currentTarget }) => { if (currentTarget.getAttribute('src') !== current.image) currentTarget.src = current.image; }}/>}
        {(current.caption || multiple) && <div className="rml-case-gallery-bar">
          {current.caption && <span>{current.caption}</span>}
          {multiple && <div className="rml-case-gallery-controls">{arrows(true)}</div>}
        </div>}
      </div>
    </dialog>}
  </figure>;
}
