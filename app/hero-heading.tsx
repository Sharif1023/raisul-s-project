'use client';

import { useLayoutEffect, useRef, type CSSProperties } from 'react';

type ThreeLines = readonly [string, string, string];
type HeroHeadingProps = {
  lines: ThreeLines;
  className?: string;
  fieldIds?: readonly [string | undefined, string | undefined, string | undefined];
  editing?: boolean;
};

// Measure at one common size so a longer CMS line cannot change the three-line hierarchy.
export function fitHeroFontSize(availableWidth: number, preferredSize: number, measuredWidths: readonly number[]): number {
  const widest = Math.max(0, ...measuredWidths.filter(Number.isFinite));
  if (!(availableWidth > 0) || !(preferredSize > 0) || !Number.isFinite(availableWidth) || !Number.isFinite(preferredSize)) return preferredSize;
  if (!widest || widest <= availableWidth - 2) return preferredSize;
  return preferredSize * Math.min(1, Math.max(0, availableWidth - 2) / widest);
}

function fallbackLineUnits(value: string) {
  // A conservative visible fallback before hydration; actual font metrics replace it on mount.
  return [...value].reduce((width, character) => width + (
    /\s/.test(character) ? .45 : /[ilI.,'!:;|]/.test(character) ? .55 : /[mwMW@%&]/.test(character) ? 1.2 : /[a-z]/.test(character) ? .8 : 1.1
  ), 0);
}

function fitHeading(heading: HTMLHeadingElement | null) {
  if (!heading || heading.clientWidth <= 2) return;
  const preferredSize = Number.parseFloat(getComputedStyle(heading).fontSize);
  if (!(preferredSize > 0)) return;
  const lines = [...heading.querySelectorAll<HTMLElement>('.rml-hero-heading-line')];
  let size = preferredSize;
  heading.style.setProperty('--rml-hero-fit-size', `${size}px`);
  for (let attempt = 0; attempt < 3; attempt++) {
    // Layout widths stay accurate inside the editor's scaled preview, unlike transformed rects.
    const next = fitHeroFontSize(heading.clientWidth, size, lines.map((line) => line.scrollWidth));
    if (next === size) break;
    size = next;
    heading.style.setProperty('--rml-hero-fit-size', `${size}px`);
  }
}

export function HeroHeading({ lines, className = '', fieldIds, editing = false }: HeroHeadingProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { fitHeading(heading.current); });
  useLayoutEffect(() => {
    const element = heading.current;
    if (!element) return;
    let frame = 0;
    let disposed = false;
    let width = element.clientWidth;
    const schedule = () => {
      if (disposed || frame) return;
      frame = requestAnimationFrame(() => { frame = 0; fitHeading(element); });
    };
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => {
      if (element.clientWidth !== width) { width = element.clientWidth; schedule(); }
    });
    resize?.observe(element);
    const appearance = new MutationObserver(schedule);
    appearance.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme', 'data-mode'] });
    const layout = element.closest('[data-site-layout]');
    if (layout) appearance.observe(layout, { attributes: true, attributeFilter: ['data-site-layout'] });
    const appearanceStyle = document.getElementById('rml-appearance')?.previousElementSibling;
    if (appearanceStyle?.tagName === 'STYLE') appearance.observe(appearanceStyle, { childList: true, characterData: true, subtree: true });
    window.addEventListener('resize', schedule);
    document.fonts?.addEventListener('loadingdone', schedule);
    void document.fonts?.ready.then(schedule);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resize?.disconnect();
      appearance.disconnect();
      window.removeEventListener('resize', schedule);
      document.fonts?.removeEventListener('loadingdone', schedule);
    };
  }, []);


  const headingLines = lines.map((line) => {
    if (editing || line.trim() !== 'Return on Investment') return line;

    return (
      <span className="rml-roi-typewriter">
        {[...line].map((character, index) => {
          const visibleCharacter = character === ' ' ? '\u00a0' : character;

          return (
            <span
              key={index}
              className="rml-roi-char"
              style={{ '--rml-roi-char-index': index } as CSSProperties}
            >
              <span className="rml-roi-char-base">{visibleCharacter}</span>
              <span className="rml-roi-char-fill" aria-hidden="true">{visibleCharacter}</span>
            </span>
          );
        })}
      </span>
    );
  });

  const style = {
    '--rml-hero-fallback-units': Math.max(1, ...lines.map(fallbackLineUnits)),
  } as CSSProperties;
  const classes = editing ? className : className.split(/\s+/).filter((name) => name !== 'reveal').join(' ');
  return <h1 ref={heading} className={`rml-hero-heading ${classes}`} style={style} aria-label={editing ? undefined : lines.join(' ')}
    data-editor-fields={editing ? fieldIds?.filter(Boolean).join(' ') : undefined}>
    {headingLines.map((line, index) => <span key={index}
      className={'rml-hero-heading-line' + (index === 1 ? ' brand-text text-brand' : index === 2 ? ' ink-text text-ink' : '')}
      data-editor-fields={editing ? fieldIds?.[index] : undefined}>{line}{index < 2 ? ' ' : ''}</span>)}
  </h1>;
}
