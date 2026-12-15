import { PerspectiveCarousel } from './perspective-carousel';
import NextImage from 'next/image';
import { ChartNoAxesCombined, Crosshair, Gauge } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { Site } from '../../lib/site';
import { aboutSectionIds,type AboutPage } from '../../lib/about';
import { orderedPageSections } from '../../lib/page-sections';
import { PageSections } from '../page-sections';
import { SiteView } from '../site-view';
import { PageArrow,PageBackdrop } from '../detail-page';
import { AboutAiLinks } from './ai-links';
import './about.css';

function AboutCardIcon({index}:{index:number}) {
  const paths=[
    'M4 17V7h6m-6 0 6 6 4-4 6 6m0-6v6h-6',
    'M4 19h16M7 15V9m5 6V5m5 10v-4',
    'M5 12h4l3-7 3 14 3-7h3',
  ];
  return <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[index%paths.length]}/>
  </svg>;
}

function ContactAction({page,editing}:{page:AboutPage;editing:boolean}) {
  if(!page.ctaHref)return null;
  return <a href={page.ctaHref} className="rml-page-button rml-page-button-primary" data-editor-fields={editing?'ctaLabel ctaHref':undefined}>
    {page.ctaLabel}<span className="rml-action-arrow"><PageArrow/></span>
  </a>;
}

export function AboutView({site,preview=false,editing=false}:{site:Site;preview?:boolean;editing?:boolean}) {
  const page=site.aboutPage;
  const heroHidden=orderedPageSections(aboutSectionIds,page.sectionOrder).find((item)=>item.enabled)?.id!=='hero';
  const area=(section:string)=>editing?'about:'+section:undefined;
  const field=(keys:string)=>editing?keys:undefined;
  const defaultPortrait=page.image==='/assets/optimized/portrait-960.webp';
  const paragraphs=page.storyBody.split(/\r?\n/).map((paragraph)=>paragraph.trim()).filter(Boolean);
  return <SiteView site={site} preview={preview} editing={editing} aboutPage>
    <main id="about-main" className="rml-about" tabIndex={-1} data-hero-hidden={heroHidden||undefined} data-page-animate={editing?undefined:''}>
      <PageSections ids={aboutSectionIds} value={page.sectionOrder} title={page.title} titleId="about-title" heroId="hero">
      <section data-page-section="hero" className="rml-about-hero rml-page-surface" aria-labelledby="about-title" data-editor-area={area('hero')}>
        <PageBackdrop/>
        <div className="rml-page-container">
          <div className="rml-about-hero-grid" data-with-image={page.image?true:undefined}>
            <header className="rml-about-intro rml-page-intro">
              <p className="rml-page-kicker" data-editor-fields={field('eyebrow')}>{page.eyebrow}</p>
              <h1 id="about-title" className="rml-page-title" data-editor-fields={field('title')}>{page.title}</h1>
              <p className="rml-page-lede" data-editor-fields={field('intro')}>{page.intro}</p>
              <div className="rml-about-identity" data-editor-fields={field('name role')}>
                <strong>{page.name}</strong><span>{page.role}</span>
              </div>
              <div className="rml-about-hero-action"><ContactAction page={page} editing={editing}/></div>
            </header>
            {page.image&&<figure className="rml-about-portrait rml-page-enter" data-editor-fields={field('image imageAlt')}>
              <div className="rml-about-portrait-scene" data-page-drift="0.025">
                <span className="rml-about-portrait-halo" aria-hidden="true"/>
                <span className="rml-about-portrait-ribbon" aria-hidden="true"/>
                <span className="rml-about-portrait-frame" aria-hidden="true"/>
                <div className="rml-about-portrait-photo">
                  {page.image.startsWith('/api/media/')?<NextImage src={page.image} alt={page.imageAlt} width={960} height={960}
                    sizes="(max-width: 820px) min(100vw - 54px, 420px), (max-width: 1240px) 40vw, 480px"
                    quality={85} decoding="async" fetchPriority="high" loading="eager"/>:
                    <img src={page.image} alt={page.imageAlt} width="960" height="960" decoding="async" fetchPriority="high"
                      srcSet={defaultPortrait?'/assets/optimized/portrait-320.webp 320w, /assets/optimized/portrait-480.webp 480w, /assets/optimized/portrait-640.webp 640w, /assets/optimized/portrait-960.webp 960w':undefined}
                      sizes={defaultPortrait?'(max-width: 820px) min(100vw - 54px, 420px), (max-width: 1240px) 40vw, 480px':undefined}/>}
                </div>
                <span className="rml-about-portrait-sparkle" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="23" height="23" fill="none" focusable="false"><path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z" fill="currentColor"/><path d="m18 2 .8 2.2L21 5l-2.2.8L18 8l-.8-2.2L15 5l2.2-.8Z" fill="currentColor" opacity=".55"/></svg>
                </span>
              </div>
            </figure>}
          </div>
          {page.stats.length>0&&<dl className="rml-about-stats" data-count={page.stats.length} data-editor-area={area('stats')}>
            {page.stats.map((stat,index)=><div key={index} data-editor-fields={field(`stats.${index}.value stats.${index}.label`)}>
              <dt>{stat.label}</dt><dd>{stat.value}</dd>
            </div>)}
          </dl>}
        </div>
      </section>
      <section data-page-section="story" className="rml-about-section" aria-labelledby="about-story-title" data-editor-area={area('story')}>
        <div className="rml-page-container rml-about-story">
          <div className="rml-about-story-heading">
            <h2 id="about-story-title" className="reveal" data-editor-fields={field('storyTitle')}>{page.storyTitle}</h2>
            <AboutAiLinks page={{name:page.name,role:page.role,ai:page.ai}} editing={editing}/>
          </div>
          <div className="rml-about-story-copy reveal" data-editor-fields={field('storyBody')}>
            {paragraphs.map((paragraph,index)=><p key={index}>{paragraph}</p>)}
          </div>
        </div>
      </section>
      {page.expertise.length>0&&<section data-page-section="expertise" className="rml-about-section rml-about-tinted" aria-labelledby="about-expertise-title" data-editor-area={area('expertise')}>
        <div className="rml-page-container">
          <header className="rml-about-section-intro reveal">
            <h2 id="about-expertise-title" data-editor-fields={field('expertiseTitle')}>{page.expertiseTitle}</h2>
            {page.expertiseIntro&&<p data-editor-fields={field('expertiseIntro')}>{page.expertiseIntro}</p>}
          </header>
          <PerspectiveCarousel labels={page.expertise.map((item)=>item.title)} editing={editing||preview}
            cards={page.expertise.map((item,index)=><article className="rml-about-card" key={index}>
              <span className="rml-about-icon"><AboutCardIcon index={index}/></span>
              <h3 data-editor-fields={field(`expertise.${index}.title`)}>{item.title}</h3>
              <p data-editor-fields={field(`expertise.${index}.body`)}>{item.body}</p>
            </article>)}/>
        </div>
      </section>}
      {page.process.length>0&&<section data-page-section="process" className="rml-about-section" aria-labelledby="about-process-title" data-editor-area={area('process')}>
        <div className="rml-page-container">
          <header className="rml-about-section-intro reveal">
            <h2 id="about-process-title" data-editor-fields={field('processTitle')}>{page.processTitle}</h2>
            {page.processIntro&&<p data-editor-fields={field('processIntro')}>{page.processIntro}</p>}
          </header>
          <ol className="rml-about-process rml-about-journey reveal">
            {page.process.map((item,index)=><li className="reveal" key={index} style={{'--srv-index':index%3} as CSSProperties}>
              <span className="rml-about-step-number" aria-hidden="true">{String(index+1).padStart(2,'0')}</span>
              <span className="rml-about-journey-icon" aria-hidden="true">{index%3===0?<Crosshair/>:index%3===1?<ChartNoAxesCombined/>:<Gauge/>}</span>
              <h3 data-editor-fields={field(`process.${index}.title`)}>{item.title}</h3>
              <p data-editor-fields={field(`process.${index}.body`)}>{item.body}</p>
            </li>)}
          </ol>
        </div>
      </section>}
      <section data-page-section="contact" className="rml-about-section rml-about-contact-section" aria-labelledby="about-contact-title" data-editor-area={area('contact')}>
        <div className="rml-page-container">
          <div className="rml-about-contact reveal">
            <div><h2 id="about-contact-title" data-editor-fields={field('ctaTitle')}>{page.ctaTitle}</h2>
              <p data-editor-fields={field('ctaBody')}>{page.ctaBody}</p></div>
            <ContactAction page={page} editing={editing}/>
          </div>
        </div>
      </section>
      </PageSections>
    </main>
  </SiteView>;
}
