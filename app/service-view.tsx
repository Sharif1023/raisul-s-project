import type { CSSProperties } from 'react';
import NextImage from 'next/image';
import { fields, type Site } from '../lib/site';
import { offeringBookingHref,serviceOfferingDefaults,serviceSlugs,serviceSectionIds,type ServiceSlug } from '../lib/service-model';
import { orderedPageSections } from '../lib/page-sections';
import { PageSections } from './page-sections';
import { ServiceWorkCarousel } from './service-work-carousel';
import { safeJson, SiteView } from './site-view';
import { PageArrow, PageBackdrop } from './detail-page';
import { GradientCard } from '../components/ui/gradient-card';

const contact = '/contact';
const emailAction = Object.entries(fields).find(([key,field])=>field.group==='contact'&&key.endsWith('.action'))?.[0];
const titleLeads:Record<ServiceSlug,string>={
  'facebook-ads-2':'Facebook & Instagram Ads',
  'google-ads':'Google Ads',
  'web-analytics':'Web analytics',
};
const offeringTones=[
  {gradient:'purple',color:'#6ea9ce'},
  {gradient:'green',color:'#eac879'},
  {gradient:'gray',color:'#a5c5d8'},
  {gradient:'orange',color:'#d69856'},
] as const;
const glyphs = [
  'M4 17V7h6m-6 0 6 6 4-4 6 6m0-6v6h-6',
  'M4 18h16M7 15V9m5 6V5m5 10v-4',
  'M4 12l5 5L20 6',
  'M5 5h14v14H5zM8 9h8m-8 4h5',
];
function Icon({index=0}:{index?:number}) {
  return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={glyphs[index%glyphs.length]}/>
  </svg>;
}
function HeroImage({path,alt}:{path:string;alt:string}) {
  const bundled=path.match(/^\/assets\/service\/(?:meta|google|analytics)(?:-case)?-(650|960)\.webp$/);
  const width=bundled?Number(bundled[1]):960;
  const sizes='(max-width: 820px) min(600px, calc(100vw - 75px)), (max-width: 1240px) 43vw, 520px';
  if(path.startsWith('/api/media/')) return <NextImage src={path} alt={alt} width={width} height={400} sizes={sizes}
    quality={85} fetchPriority="high" decoding="async" loading="eager"/>;
  return <img src={path} srcSet={bundled?path.replace(/-(650|960)\.webp$/,'-480.webp')+' 480w, '+path+' '+width+'w':undefined}
    sizes={bundled?sizes:undefined} width={width} height={400} alt={alt} fetchPriority="high" decoding="async" loading="eager"/>;
}
type Card={title:string;body:string};
function Cards({items,kind='',editGroup}:{items:Card[];kind?:string;editGroup?:string}) {
  return <div className={'srv-cards '+kind}>
    {items.map((item,index)=><article className="srv-card reveal" key={index} style={{'--srv-index':index%4} as CSSProperties}>
      <span className="srv-icon"><Icon index={index}/></span><h3 data-editor-fields={editGroup&&`${editGroup}.${index}.title`}>{item.title}</h3><p data-editor-fields={editGroup&&`${editGroup}.${index}.body`}>{item.body}</p>
    </article>)}
  </div>;
}
function Heading({id,children,edit}:{id:string;children:React.ReactNode;edit?:string}) {
  return <h2 className="reveal" id={id} data-editor-fields={edit}>{children}</h2>;
}

export function ServiceView({site,slug,base,preview=false,editing=false}:{site:Site;slug:ServiceSlug;base:string;preview?:boolean;editing?:boolean}) {
  const page=site.servicePages[slug];
  const offeringDefaults=serviceOfferingDefaults[slug];
  const ordered=orderedPageSections(serviceSectionIds,page.sectionOrder);
  const enabled=new Set(ordered.filter((item)=>item.enabled).map((item)=>item.id));
  const jumps=[
    enabled.has('offerings')&&(page.offerings.some((item)=>item.visible!==false)||page.tools.length)?{href:'#service-offerings',label:page.headings.offerings}:null,
    enabled.has('process')&&page.process.length?{href:'#srv-process',label:page.headings.process}:null,
    enabled.has('examples')&&page.examples.length?{href:'#srv-work',label:page.headings.examples}:null,
    enabled.has('faqs')&&page.faqs.length?{href:'#srv-faq',label:page.headings.faqs}:null,
  ].filter((item)=>item!==null);
  const jumpNav=jumps.length>0?<nav className="srv-jump-nav" aria-label="On this page"><ul className="rml-page-container">
    {jumps.map((item)=><li key={item.href}><a href={item.href}>{item.label}<PageArrow direction="down"/></a></li>)}
  </ul></nav>:null;
  const url=page.seo.canonical || new URL('/'+slug,base).href;
  const schema=preview||editing?[]:[
    {
      '@context':'https://schema.org','@type':'Service',name:page.label,serviceType:page.eyebrow,
      description:page.seo.description,url,provider:{'@type':'Organization',name:"Raisul's Marketing Lab",url:new URL('/',base).href},
      ...(page.heroImage?{image:new URL(page.heroImage,base).href}:{}),
    },
    {
      '@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[
        {'@type':'ListItem',position:1,name:'Home',item:new URL('/',base).href},
        {'@type':'ListItem',position:2,name:'Services',item:new URL('/#services',base).href},
        {'@type':'ListItem',position:3,name:page.label,item:url},
      ],
    },
  ];
  const email=emailAction ? site.fields[emailAction]??fields[emailAction].value : '';
  const whatsapp=site.fields['shared.whatsapp']??fields['shared.whatsapp'].value;
  const serviceHref=(next:ServiceSlug)=>preview?'/preview?service='+next:'/'+next;
  const area=(section:string)=>editing?'service:'+section:undefined;
  const field=(keys:string)=>editing?keys:undefined;
  const lead=titleLeads[slug];
  const hasLead=page.title.toLowerCase().startsWith(lead.toLowerCase())&&page.title.length>lead.length;
  return <SiteView site={site} service={slug} preview={preview} editing={editing}>
    <main id="service-main" className="rml-service" tabIndex={-1} data-service-page={slug} data-service-mode={site.appearance.mode}
      data-start-without-hero={ordered.find((item)=>item.enabled)?.id!=='hero'||undefined} data-page-animate={editing?undefined:''}>
      {schema.map((item,index)=><script key={index} type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJson(item)}}/>)}
      <PageSections ids={serviceSectionIds} value={page.sectionOrder} title={page.title} titleId="srv-title" heroId="hero" afterSection={{hero:jumpNav}}>
      <section data-page-section="hero" className="srv-hero rml-page-surface" id="service-overview" aria-labelledby="srv-title" data-editor-area={area('hero')}>
        <PageBackdrop/>
        <div className="rml-page-container">
          <nav className="srv-breadcrumb" aria-label="Breadcrumb"><ol>
            <li><a href="/">Home</a></li>
            <li><a href="/#services">Services</a></li>
            <li aria-current="page" data-editor-fields={field('label')}>{page.label}</li>
          </ol></nav>
          <div className="srv-hero-grid" data-with-image={page.heroImage?true:undefined}>
            <div className="srv-hero-copy rml-page-intro">
              <p className="rml-page-kicker" data-editor-fields={field('eyebrow')}>{page.eyebrow}</p>
              <h1 className="rml-page-title" id="srv-title" data-editor-fields={field('title')}>{hasLead?
                <><span>{page.title.slice(0,lead.length)}</span>{page.title.slice(lead.length)}</>:page.title}</h1>
              <p className="rml-page-lede" data-editor-fields={field('intro')}>{page.intro}</p>
              <div className="srv-actions">
                <a href={contact} className="rml-page-button rml-page-button-primary" data-editor-fields={field('consultationLabel')}>{page.consultationLabel}<span className="rml-action-arrow"><PageArrow/></span></a>
                {jumps.some((item)=>item.href==='#service-offerings')&&<a href="#service-offerings" className="rml-page-button">Explore the service<span className="rml-action-arrow"><PageArrow direction="down"/></span></a>}
              </div>
            </div>
            {page.heroImage&&<figure className="srv-hero-art rml-page-enter" data-editor-fields={field('heroImage heroAlt')}>
              <div className="srv-hero-frame" data-page-drift="0.035">
                <div className="srv-image"><HeroImage path={page.heroImage} alt={page.heroAlt}/></div>
              </div>
            </figure>}
          </div>
        </div>
      </section>
      <section data-page-section="overview" className="srv-section" aria-labelledby="srv-overview" data-editor-area={area('overview')}>
        <div className="rml-page-container srv-split">
          <div><Heading id="srv-overview" edit={field('overviewTitle')}>{page.overviewTitle}</Heading><p className="srv-summary reveal" data-editor-fields={field('overview')}>{page.overview}</p></div>
          {page.benefits.length>0&&<div className="srv-benefits reveal" data-editor-area={area('benefits')}>
            <h3 data-editor-fields={field('headings.benefits')}>{page.headings.benefits}</h3>
            <ul>{page.benefits.map((item,index)=><li key={index}><Icon index={2}/><div><strong data-editor-fields={field(`benefits.${index}.title`)}>{item.title}</strong><p data-editor-fields={field(`benefits.${index}.body`)}>{item.body}</p></div></li>)}</ul>
          </div>}
        </div>
      </section>
      {page.deliverables.length>0&&<section data-page-section="deliverables" className="srv-section srv-tinted" aria-labelledby="srv-deliverables" data-editor-area={area('deliverables')}>
        <div className="rml-page-container"><Heading id="srv-deliverables" edit={field('headings.deliverables')}>{page.headings.deliverables}</Heading><Cards items={page.deliverables} editGroup={field('deliverables')}/></div>
      </section>}
      {(page.offerings.some((item)=>item.visible!==false)||page.tools.length>0||editing)&&<section data-page-section="offerings" className="srv-section" id="service-offerings" aria-labelledby="srv-offerings" data-editor-area={area('offerings')}>
        <div className="rml-page-container">
          <Heading id="srv-offerings" edit={field('headings.offerings')}>{page.headings.offerings}</Heading>
          <div className="srv-offering-cards">
            {page.offerings.map((item,index)=>{
              if(item.visible===false&&!editing)return null;
              const tone=offeringTones[index%offeringTones.length];
              return <article key={index} className="reveal" data-offering-hidden={item.visible===false||undefined} style={{'--srv-index':index%4} as CSSProperties}>
                <GradientCard title={item.title} description={item.body} badgeText={item.badge??offeringDefaults.badge} badgeColor={item.badgeColor||tone.color}
                  gradient={tone.gradient} imageUrl={item.image??offeringDefaults.image} imageAlt={item.alt??''}
                  imageField={field(`offerings.${index}.image offerings.${index}.alt`)}
                  badgeField={field(`offerings.${index}.badge offerings.${index}.badgeColor`)}
                  ctaText={item.ctaLabel??page.consultationLabel} ctaHref={item.ctaHref??offeringBookingHref}
                  ctaField={field(`offerings.${index}.ctaLabel offerings.${index}.ctaHref`)}
                  titleField={field(`offerings.${index}.title`)} descriptionField={field(`offerings.${index}.body`)}/>
              </article>;
            })}
          </div>
          {page.tools.length>0&&<div className="srv-tools reveal" data-editor-area={area('tools')}><h3 data-editor-fields={field('headings.tools')}>{page.headings.tools}</h3>
            <ul>{page.tools.map((item,index)=><li key={index} data-editor-fields={field(`tools.${index}`)}>{item}</li>)}</ul>
          </div>}
        </div>
      </section>}
      {page.process.length>0&&<section data-page-section="process" className="srv-section srv-tinted" aria-labelledby="srv-process" data-editor-area={area('process')}>
        <div className="rml-page-container"><Heading id="srv-process" edit={field('headings.process')}>{page.headings.process}</Heading>
          <ol className="srv-steps">{page.process.map((item,index)=><li key={index} className="srv-step reveal" style={{'--srv-index':index%4} as CSSProperties}>
            <span className="srv-step-index" aria-hidden="true">{String(index+1).padStart(2,'0')}</span><h3 data-editor-fields={field(`process.${index}.title`)}>{item.title}</h3><p data-editor-fields={field(`process.${index}.body`)}>{item.body}</p>
          </li>)}</ol>
        </div>
      </section>}
      {page.approach.length>0&&<section data-page-section="approach" className="srv-section" aria-labelledby="srv-approach" data-editor-area={area('approach')}>
        <div className="rml-page-container"><Heading id="srv-approach" edit={field('headings.approach')}>{page.headings.approach}</Heading><Cards items={page.approach} kind="srv-two" editGroup={field('approach')}/></div>
      </section>}
      {page.examples.length>0&&<section data-page-section="examples" className="srv-section srv-tinted" aria-labelledby="srv-work" data-editor-area={area('examples')}>
        <div className="rml-page-container"><Heading id="srv-work" edit={field('headings.examples')}>{page.headings.examples}</Heading>
          <ServiceWorkCarousel label={page.headings.examples} projects={page.examples} fallbackImage={offeringDefaults.image}
            editing={editing} autoplay={!editing&&!preview}/>
        </div>
      </section>}
      {page.faqs.length>0&&<section data-page-section="faqs" className="srv-section" aria-labelledby="srv-faq" data-editor-area={area('faqs')}>
        <div className="rml-page-container srv-split srv-faq-layout">
          <Heading id="srv-faq" edit={field('headings.faqs')}>{page.headings.faqs}</Heading>
          <div className="srv-faq">
            {page.faqs.map((faq,index)=><details key={index} className="reveal">
              <summary data-editor-fields={field(`faqs.${index}.title faqs.${index}.body`)}>{faq.title}<span aria-hidden="true">+</span></summary>
              <p data-editor-fields={field(`faqs.${index}.body`)}>{faq.body}</p>
            </details>)}
          </div>
        </div>
      </section>}
      <section data-page-section="related" className="srv-section srv-tinted" aria-labelledby="srv-related" data-editor-area={area('related')}>
        <div className="rml-page-container"><Heading id="srv-related" edit={field('headings.related')}>{page.headings.related}</Heading>
          <div className="srv-cards srv-two">{serviceSlugs.filter((next)=>next!==slug).map((next)=>{
            const related=site.servicePages[next];
            return <a key={next} href={serviceHref(next)} className="srv-card srv-related reveal" data-service-link="">
              <span className="srv-icon"><Icon index={1}/></span><h3>{related.label}</h3><p>{related.intro}</p>
              <span className="srv-detail-action rml-page-button rml-page-button-soft">Explore {related.label}<span className="rml-action-arrow"><PageArrow/></span></span>
            </a>;
          })}</div>
        </div>
      </section>
      <section data-page-section="contact" className="srv-section" id="service-contact" aria-labelledby="srv-contact" data-editor-area={area('contact')}>
        <div className="rml-page-container">
          <div className="srv-contact reveal">
            <div><Heading id="srv-contact" edit={field('consultationTitle')}>{page.consultationTitle}</Heading><p data-editor-fields={field('consultationBody')}>{page.consultationBody}</p></div>
            <a href={contact} className="rml-page-button rml-page-button-primary" data-editor-fields={field('consultationLabel')}>{page.consultationLabel}<span className="rml-action-arrow"><PageArrow/></span></a>
            <div className="srv-contact-links">
              {email&&<a className="rml-page-button rml-page-button-soft" href={email}>Email me<span className="rml-action-arrow"><PageArrow/></span></a>}
              {whatsapp&&<a className="rml-page-button rml-page-button-soft" href={whatsapp} target="_blank" rel="noreferrer">Chat on WhatsApp<span className="rml-action-arrow"><PageArrow/></span></a>}
            </div>
          </div>
        </div>
      </section>
      </PageSections>
    </main>
  </SiteView>;
}
