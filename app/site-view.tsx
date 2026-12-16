import { AnimatedMenuBar } from '../components/ui/animated-menu-bar';
import { AnimatedFeatureCard, type AnimatedFeatureCardProps } from '../components/ui/animated-feature-card';
import { createElement, ViewTransition, type ReactNode } from 'react';
import NextImage, { type ImageProps } from 'next/image';
import { PublicBack, PublicPageRuntime } from './public-navigation';
import design from '../generated/design.json';
import { caseStudiesHomeDestination, caseStudiesKey, caseStudiesPath } from '../lib/case-studies';
import { enquiryOnlineLabel, enquirySubmitField, fields, fonts, palettesFor, safeLink, type Site } from '../lib/site';
import { visibleContentField } from '../lib/site-content-fields';
import { PublicRuntime } from './tracking';
import { isServiceSlug, serviceSlugs, type ServiceSlug } from '../lib/service-model';
import { ServiceMenu } from './service-menu';
import { FloatingWhatsApp, WhatsAppContactLink } from './whatsapp';
import { PageArrow,PageBackdrop } from './detail-page';
import { HeroHeading } from './hero-heading';
import { ReviewsView } from './reviews-view';
import { FooterSocialLinks } from './social-links';

type TextNode = [value: string, field: string | null];
type Node = { tag: string; attrs: Record<string,string>; fields: Record<string,string>; children: (TextNode | Node)[]; section?: string };
const tree = design.tree as unknown as Node[];
const tags: Record<string,string> = { fecolormatrix:'feColorMatrix', lineargradient:'linearGradient', radialgradient:'radialGradient', clippath:'clipPath' };
const names: Record<string,string> = {
  class:'className', for:'htmlFor', tabindex:'tabIndex', maxlength:'maxLength', minlength:'minLength', inputmode:'inputMode',
  autocomplete:'autoComplete', autocapitalize:'autoCapitalize', readonly:'readOnly', spellcheck:'spellCheck',
  enctype:'encType', fetchpriority:'fetchPriority', viewbox:'viewBox',
  'stroke-width':'strokeWidth', 'stroke-linecap':'strokeLinecap','stroke-linejoin':'strokeLinejoin','stroke-opacity':'strokeOpacity',
  'color-interpolation-filters':'colorInterpolationFilters',
};
const flags = ['hidden','inert','required','readOnly','disabled','multiple'];
const portfolioImages:Record<string,string>={
  '/assets/images/E-commerce%20Growth%20Strategy.jpg':'featured-meta',
  '/assets/images/Google%20Ads%20Strategy.svg':'featured-google',
  '/assets/images/Conversion%20Tracking%20Setup.webp':'featured-analytics',
  '/assets/images/meta-ads-ecommerce.png':'work-meta',
  '/assets/images/Google%20Ads%20Campaigns.png':'work-google',
  '/assets/images/Analytics%20%26%20Tracking%20Solutions.jpg':'work-analytics',
};
const voidTags = new Set(['img','input','br','hr','meta','link','area','wbr','source','embed','col','param']);
export const safeJson = (data: unknown) => JSON.stringify(data).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');

function Block({ block, editing }: { block: Site['blocks'][number]; editing?:boolean }) {
  return <section className="cms-block" id={'content-'+block.id} aria-label={block.title} data-editor-area={editing?'block:'+block.id:undefined}>
    <h2>{block.title}</h2>
    {block.body && <p>{block.body}</p>}
    {block.photo && <img src={block.photo} alt={block.alt} loading="lazy" decoding="async" />}
    {block.link && block.linkLabel && <a href={block.link}>{block.linkLabel}</a>}
  </section>;
}
type RenderOptions = { preview: boolean; service?: ServiceSlug; contactPage?:boolean; aboutPage?:boolean; blogPage?:boolean; caseStudiesPage?:boolean; editing?:boolean; heroStats?:ReactNode; featureCardIndex?:number };
function renderNode(node: Node, site: Site, key: string, options:RenderOptions): ReactNode {
  const {preview,service,contactPage,aboutPage,blogPage,caseStudiesPage,editing,heroStats}=options;
  const detailPage=service||contactPage||aboutPage||blogPage||caseStudiesPage;
  const classes=node.attrs.class?.split(' ')??[];
  if (classes.some((name)=>['theme-picker','floating-note','vertical-caption','portrait-blob','portrait-ring'].includes(name))) return null;
  const props: Record<string,unknown> = { key };
  for (const [name, fallback] of Object.entries(node.attrs)) {
    const value = site.fields[node.fields[name]] ?? fallback;
    const attr = names[name] ?? name;
    if (attr === 'value' && node.tag === 'input') props.defaultValue = value;
    else if (attr === 'src' && !value) continue;
    else props[attr] = flags.includes(attr) ? true : value;
  }
  if (props.src === '/assets/images/portrait.png') {
    props.src = '/assets/optimized/portrait-960.webp';
    props.srcSet='/assets/optimized/portrait-320.webp 320w, /assets/optimized/portrait-480.webp 480w, /assets/optimized/portrait-640.webp 640w, /assets/optimized/portrait-960.webp 960w';
    props.sizes=node.fields.src==='n3.1.3.1.2.0.src'?'(max-width: 767px) min(355px, 90vw), (max-width: 1100px) 47vw, 510px':'(max-width: 767px) 45vw, 440px';
  }
  if (node.tag==='img' && typeof props.src==='string') {
    const source=props.src;
    if(source==='/assets/images/logo.png')props.src='/assets/optimized/logo-394.webp';
    const group=fields[node.fields.src]?.group;
    if (group==='branding') delete props.fetchPriority;
    const optimized=portfolioImages[source];
    if (group==='work' || group==='previous-work') props.loading='lazy';
    if (optimized) {
      const base='/assets/optimized/'+optimized;
      props.src=base+'-760.webp';
      props.srcSet=base+'-400.webp 400w, '+base+'-760.webp '+(optimized==='work-analytics'?678:760)+'w';
      props.sizes=optimized.startsWith('featured-')?'(max-width: 600px) 66vw, (max-width: 960px) 45vw, 400px':'(max-width: 600px) 88vw, (max-width: 960px) 45vw, 400px';
    }
  }
  const linkGroup = node.tag==='a' ? fields[node.fields.href]?.group : undefined;
  const isSiteNavigation = linkGroup==='header'||linkGroup==='footer';
  const isServicesNavigation = linkGroup==='header' && node.attrs.href==='#services';
  const isContactNavigation = isSiteNavigation && node.attrs.href==='#contact';
  const isAboutNavigation = isSiteNavigation && node.attrs.href==='#about';
  const isCaseStudiesNavigation = isSiteNavigation && node.attrs.href==='#work';
  if (isContactNavigation && props.href==='#contact') props.href='/contact';
  if (isAboutNavigation && props.href==='#about') props.href='/about';
  const caseLink=linkGroup&&props.href===node.attrs.href?caseStudiesHomeDestination(site.caseStudiesPage,linkGroup,node.attrs.href):undefined;
  if (caseLink) {
    props.href=caseLink.href;
    if (classes.some((name)=>name==='cap-card-media'||name==='pw-card-media')&&props['aria-label']===node.attrs['aria-label']) {
      props['aria-label']=caseLink.study?`Read the ${caseLink.study.category||caseLink.study.title} case study`:'View case studies';
    }
  }
  if (typeof props.href==='string'&&(props.href===caseStudiesPath||props.href.startsWith(caseStudiesPath+'#'))) {
    delete props.target;
    delete props.rel;
    if (linkGroup==='home') props['data-case-studies-link']='';
  }
  if (typeof props.href==='string' && isServiceSlug(props.href.slice(1)) && props.href.startsWith('/')) {
    delete props.target;
    delete props.rel;
    props['data-service-link']='';
  }
  if (detailPage && typeof props.href==='string' && props.href.startsWith('#') && props.href!=='#') props.href='/'+props.href;
  const currentCaseStudies = caseStudiesPage&&isCaseStudiesNavigation&&props.href===caseStudiesPath;
  if (currentCaseStudies&&linkGroup==='header') props['aria-current']='page';
  if (detailPage && typeof props.className==='string' && props.className.split(' ').includes('nav-link')) {
    const active=(service&&isServicesNavigation)||(contactPage&&isContactNavigation)||(aboutPage&&isAboutNavigation)||currentCaseStudies;
    props.className=props.className.split(' ').filter((part)=>part!=='active').join(' ')+(active?' active':'');
    if ((contactPage&&isContactNavigation)||(aboutPage&&isAboutNavigation)) props['aria-current']='page';
  }
  if (props.id==='whatsappButton') return <FloatingWhatsApp key={key} settings={site.contactPage.whatsapp} href={String(props.href||'')}
    title={String(props.title||'')} label={site.fields[node.fields['aria-label']]||undefined} editing={!!editing}/>;
  if (!site.appearance.switcher && (props.id === 'appearanceToggle' || 'data-theme-option' in props)) props.style = { display:'none' };
  if (!site.appearance.tintLogo && node.fields.src === 'shared.logo') props.style = { filter:'none' };
  if (props.id === 'consultationForm') props['data-online'] = preview ? 'preview' : String(site.consultation.online);
  if (node.section && !site.layout.find((item) => item.id === node.section)?.enabled) props.style = { display:'none' };
  if (editing) {
    const area=node.section || (node.tag==='header'||node.tag==='footer'?node.tag:undefined) ||
      (props.id==='whatsappButton'||props.id==='backToTop'?'branding':undefined);
    if (area) props['data-editor-area']='home:'+area;
    const keys=[...new Set([...Object.values(node.fields),...node.children.flatMap((child)=>Array.isArray(child)&&child[1]?[child[1]]:[])])].filter(visibleContentField);
    if (keys.length) props['data-editor-fields']=keys.join(' ');
    if (props.id==='appearanceToggle') {
      props['aria-checked']=site.appearance.mode==='dark';
      props['data-mode']=site.appearance.mode;
    }
    if (props.id==='logoThemeMatrix'&&site.appearance.tintLogo) {
      const palette=palettesFor(site.appearance)[site.appearance.theme];
      const channels=palette.modes.light.colors.brand.slice(1).match(/.{2}/g)!.map((value)=>parseInt(value,16));
      props.values=channels.flatMap((channel)=>[0,0,(255-channel)/80,0,(channel-175)/80]).concat([0,0,0,1,0]).join(' ');
    }
  }
  const heroFieldIds=['n3.1.3.0.1.t0','n3.1.3.0.1.0.t0','n3.1.3.0.1.1.t0'] as const;
  if (node.tag==='h1'&&node.children.some((child)=>Array.isArray(child)&&child[1]===heroFieldIds[0])) {
    const lines=heroFieldIds.map((id)=>(site.fields[id]??fields[id].value).trim()) as [string,string,string];
    return <HeroHeading key={key} className={String(props.className||'')} lines={lines} fieldIds={[...heroFieldIds]} editing={!!editing}/>;
  }
  if (node.tag==='img' && typeof props.src==='string' && props.src.startsWith('/api/media/')) {
    const group=fields[node.fields.src]?.group;
    if (group==='home' || group==='work' || group==='previous-work') {
      const imageProps={...props};
      delete imageProps.key;
      const hero=group==='home';
      return <NextImage {...(imageProps as unknown as ImageProps)} key={key}
        width={Number(props.width)||960} height={Number(props.height)||600}
        sizes={hero?'(max-width: 767px) min(355px, 90vw), (max-width: 1100px) 47vw, 510px':'(max-width: 600px) 88vw, (max-width: 960px) 45vw, 400px'}
        quality={85} fetchPriority={hero?'high':undefined} loading={hero?'eager':'lazy'} decoding="async"/>;
    }
  }
  const tag = node.tag==='h4' && (contactPage||aboutPage||blogPage||caseStudiesPage) ? 'h2' : node.tag==='h4' && service ? 'h3' : tags[node.tag] ?? node.tag;
  if (voidTags.has(tag)) return createElement(tag, props);
  if (tag === 'textarea') return createElement(tag, { ...props, defaultValue: node.children.filter((part): part is TextNode => Array.isArray(part)).map((part) => part[0]).join('') });
  let featureCardCursor = 0;
  let children = node.children.map((child, index) => {
    if (!Array.isArray(child)) {
      if (classes.includes('service-offerings-grid') && child.tag === 'article') {
        const cardIndex = featureCardCursor++;
        return renderNode(child, site, key + '.' + index, { ...options, featureCardIndex: cardIndex });
      }
      return renderNode(child, site, key + '.' + index, options);
    }
    const [original, field] = child;
    if (editing && 'data-mode-label' in props) return site.appearance.mode==='dark'?'Night':'Light';
    if (!field) return original;
    const value=site.fields[field]??(field===enquirySubmitField&&site.consultation.online?enquiryOnlineLabel:undefined);
    if (value===undefined) return original;
    const leading = original.match(/^\s*/)?.[0] || '';
    const trailing = original.match(/\s*$/)?.[0] || '';
    return leading + value + trailing;
  });
  if(node.section==='home') {
    props.className=`${props.className} rml-page-surface rml-page-surface-fade`;
    children.unshift(<PageBackdrop key="home-backdrop"/>);
  }
  if(props.id==='backToTop')children.push(<svg key="scroll-ring" className="rml-scroll-ring" viewBox="0 0 56 56" aria-hidden="true" focusable="false">
    <circle className="rml-scroll-ring-track" cx="28" cy="28" r="25"/><circle className="rml-scroll-ring-value" pathLength="1" cx="28" cy="28" r="25"/>
  </svg>);
  if(props.id==='year')children.push(new Date().getUTCFullYear());
  if(classes.includes('hero-grid')&&heroStats)children.push(heroStats);
  if(node.section==='why-me') {
    const read=(id:string)=>site.fields[id]??fields[id].value;
    const advantageImage=read('home.why-me.image');
    const advantageAlt=read('home.why-me.alt');
    const defaultAdvantagePortrait=advantageImage==='/assets/images/portrait.png';
    const whatsapp=site.contactPage.whatsapp;
    const whatsappHref=read('shared.whatsapp');
    const imageFields='home.why-me.image home.why-me.alt';
    return <section {...props} key={key}>
      <div className="rml-why-panel">
        {children}
        {advantageImage&&<div className="rml-why-portrait" data-editor-area={editing?'home:why-me':undefined} data-editor-fields={editing?imageFields:undefined}>
          {advantageImage.startsWith('/api/media/')?<NextImage src={advantageImage} alt={advantageAlt} width={960} height={960}
            sizes="(max-width: 860px) 86vw, 420px" quality={85} loading="lazy" decoding="async"/>:
            <img src={defaultAdvantagePortrait?'/assets/optimized/portrait-960.webp':advantageImage}
              srcSet={defaultAdvantagePortrait?'/assets/optimized/portrait-320.webp 320w, /assets/optimized/portrait-480.webp 480w, /assets/optimized/portrait-640.webp 640w, /assets/optimized/portrait-960.webp 960w':undefined}
              sizes="(max-width: 860px) 86vw, 420px" alt={advantageAlt} width="960" height="960" loading="lazy" decoding="async"/>}
        </div>}
        {whatsapp.visible&&whatsappHref&&<div className="rml-why-contact">
          <WhatsAppContactLink settings={{...whatsapp,bookingTitle:whatsapp.title}} href={whatsappHref} editing={!!editing}/>
        </div>}
      </div>
    </section>;
  }
  if(classes.includes('footer-column')&&node.children.some((child)=>!Array.isArray(child)&&child.fields.href==='n4.0.0.3.2.href')) {
    children.push(<FooterSocialLinks key="footer-socials" settings={site.contactPage} editing={!!editing}/>);
  }
  if(tag==='nav'&&(classes.includes('desktop-nav')||props.id==='mobileMenu')) {
    const mobile=props.id==='mobileMenu';
    const isWhyMeLink=(child:TextNode|Node)=>!Array.isArray(child)&&child.tag==='a'&&child.attrs.href==='#why-me';
    const contactIndex=node.children.findIndex((child)=>!Array.isArray(child)&&child.attrs.href==='#contact');
    const blogIndex=contactIndex<0?children.length:node.children.slice(0,contactIndex).filter((child)=>!isWhyMeLink(child)).length;
    children=children.filter((_,index)=>!isWhyMeLink(node.children[index]));
    const example=node.children.find((child):child is Node=>!Array.isArray(child)&&child.tag==='a'&&!isWhyMeLink(child));
    const linkClass=example?.attrs.class;
    const blogLink=<a key="blog-nav" href="/blog" className={mobile?'rml-mobile-blog-link':(linkClass??'').replace(/\bactive\b(?=\s|$)/,'')+(blogPage?' active':'')}
      aria-current={blogPage?'page':undefined}>{site.blog.navLabel}</a>;
    children.splice(blogIndex,0,blogLink);
  }
  if (props.id === 'consultationForm') {
    if(site.consultation.online&&!preview&&!editing)children.push(
      <p key="location-notice" className="rml-ip-location-note">Your enquiry may include an approximate location based on your internet connection.</p>,
    );
    children.push(<label key="spam-check" hidden>Leave this empty <input name="company_url" autoComplete="off" tabIndex={-1}/></label>);
  }
  if (node.attrs.class?.startsWith('contact-intro ')) {
    children.push(<a key="contact-page" className="rml-contact-link rml-page-button rml-page-button-soft" href="/contact"
      data-editor-area={editing?'contact:home-link':undefined}>{site.contactPage.detailLink}<span className="rml-action-arrow"><PageArrow/></span></a>);
  }
  if (node.attrs.class?.split(' ').includes('about-content')) {
    children.push(<a key="about-page" className="rml-home-about-link rml-page-button rml-page-button-soft" href="/about">
      {site.aboutPage.homeLinkLabel}<span className="rml-action-arrow"><PageArrow/></span>
    </a>);
  }
  const {homeLinkLabel,homeLinkHref}=site.caseStudiesPage;
  if (classes.includes('section-heading')&&homeLinkLabel&&homeLinkHref&&safeLink(homeLinkHref)) {
    const actionIndex=node.children.findIndex((child)=>!Array.isArray(child)&&child.tag==='a'&&fields[child.fields.href]?.group==='work');
    if (actionIndex>=0) children[actionIndex]=<div key="case-studies-actions" className="rml-home-work-actions">
      {children[actionIndex]}
      <a href={homeLinkHref} className="rml-page-button rml-page-button-primary" data-case-studies-link=""
        data-editor-area={editing?caseStudiesKey+':links':undefined} data-editor-fields={editing?'homeLinkLabel homeLinkHref':undefined}>
        {homeLinkLabel}<span className="rml-action-arrow"><PageArrow/></span>
      </a>
    </div>;
  }
  if (tag === 'main') {
    const ordered = new Map<string,ReactNode>();
    const remaining: ReactNode[] = [];
    node.children.forEach((child,index) => {
      if (!Array.isArray(child) && child.section) ordered.set(child.section, children[index]);
      else remaining.push(children[index]);
    });
    const homeIndex=site.layout.findIndex((item)=>item.id==='home'&&item.enabled);
    if(homeIndex>=0&&site.layout[homeIndex+1]?.id==='expertise'&&site.layout[homeIndex+1].enabled&&
      !site.blocks.some((block)=>block.enabled&&block.after==='home')) {
      const home=node.children.find((child):child is Node=>!Array.isArray(child)&&child.section==='home');
      if(home&&ordered.has('expertise')){
        ordered.set('home',renderNode(home,site,key+'.home',{...options,heroStats:ordered.get('expertise')}));
        ordered.delete('expertise');
      }
    }
    if(site.layout.find((item)=>item.id==='reviews')?.enabled) ordered.set('reviews',<ReviewsView key="reviews" reviews={site.reviews} editing={!!editing}/>);
    children = [...remaining, ...site.layout.flatMap(({id}) => [
      ordered.get(id),
      ...site.blocks.filter((block) => block.enabled && block.after === id).map((block) => <Block block={block} key={block.id} editing={editing}/>),
    ])];
  }
  if (tag === 'article' && options.featureCardIndex !== undefined) {
    const cardProps = { ...props };
    delete cardProps.key;
    const featureColors = ['orange', 'purple', 'blue'] as const;

    return createElement(AnimatedFeatureCard, {
      ...cardProps,
      key,
      color: featureColors[options.featureCardIndex % featureColors.length],
    } as AnimatedFeatureCardProps, ...children);
  }

  const element=createElement(tag,props,...children);
  if (!isServicesNavigation) return element;
  const labels=Object.fromEntries(serviceSlugs.map((slug)=>[slug,site.servicePages[slug].label])) as Record<ServiceSlug,string>;
  return <ServiceMenu key={key} label={children} className={String(props.className||'')} fieldKeys={props['data-editor-fields'] as string|undefined}
    labels={labels} current={service}/>;
}
export function SiteView({site, preview=false, service, contactPage, aboutPage, blogPage, blogSlug, caseStudiesPage, routeVariant, children, editing=false}: {
  site:Site;preview?:boolean;service?:ServiceSlug;contactPage?:boolean;aboutPage?:boolean;blogPage?:boolean;blogSlug?:string;caseStudiesPage?:boolean;routeVariant?:string;children?:ReactNode;editing?:boolean;
}) {
  const detailPage=service||contactPage||aboutPage||blogPage||caseStudiesPage;
  const backFallback=blogSlug?'/blog':service?'/#services':caseStudiesPage&&site.layout.some(({id,enabled})=>id==='work'&&enabled)?'/#work':'/';
  const appearance = site.appearance;
  const palettes = palettesFor(appearance);
  const palette = palettes[appearance.theme];
  const mode = palette.modes[appearance.mode];
  const settings = {
    ...appearance, bodyFont: fonts[appearance.bodyFont],
    headingFont: appearance.headingFont === 'theme' ? '' : fonts[appearance.headingFont],
  };
  const values = {
    ...mode.values, ...palette.style, '--body-font': settings.bodyFont,
    '--heading-font': settings.headingFont || palette.style['--heading-font'] || fonts.manrope,
    'color-scheme': appearance.mode,
  };
  const css = ':root{' + Object.entries(values).map(([key,value]) => key+':'+value).join(';') + '}';
  const heading=values['--heading-font'];
  const loaded=Object.entries(fonts).filter(([name,family])=>name!=='system'&&name!=='georgia'&&(settings.bodyFont===family||heading===family)).map(([name])=>name);
  return <>
    {loaded.map((font)=><link key={font} rel="preload" as="font" type="font/woff2" crossOrigin="anonymous" href={'/assets/fonts/'+font+'.woff2'}/>)}
    <style dangerouslySetInnerHTML={{ __html: css }} />
    <script type="application/json" id="rml-appearance" dangerouslySetInnerHTML={{ __html: safeJson(settings) }} />
    <div data-site-layout="original" data-rml-public={!editing&&!preview?'':undefined} data-rml-reveal-scope={editing?undefined:''} data-rml-page={detailPage?'detail':'home'}>
    {service&&<a className="srv-skip" href="#service-main">Skip to content</a>}
    {contactPage&&<a className="srv-skip" href="#contact-main">Skip to content</a>}
    {aboutPage&&<a className="srv-skip" href="#about-main">Skip to content</a>}
    {blogPage&&<a className="srv-skip" href="#blog-main">Skip to content</a>}
    {caseStudiesPage&&<a className="srv-skip" href="#case-studies-main">Skip to content</a>}
    {preview && !editing && <div className="platform-preview">Draft preview · Changes are visible after publishing.</div>}
    {!editing&&!preview&&detailPage&&<PublicBack fallback={backFallback}/>}
    {tree.map((node,index) => {
      const content=node.tag==='main'&&children?<div key={index}>{children}</div>:
        renderNode(node,site,String(index),{preview,service,contactPage,aboutPage,blogPage,caseStudiesPage,editing});
      return node.tag==='main'&&!editing&&!preview?<ViewTransition key={index} name="rml-public-content"
        default={{'rml-navigation':'rml-navigation',default:'none'}}>{content}</ViewTransition>:content;
    })}
    {!editing&&!preview&&<AnimatedMenuBar caseStudiesLabel={site.caseStudiesPage.mobileNavLabel}/>}
    </div>
    {!editing&&<PublicPageRuntime detail={!!detailPage} routeKey={[service,contactPage,aboutPage,blogPage,blogSlug,caseStudiesPage,routeVariant].join(':')}/>}
    {!preview && !editing && <PublicRuntime tracking={site.tracking} successMessage={site.consultation.success}
      pageContext={blogPage?(blogSlug?'blog/'+blogSlug:'blog'):contactPage?'contact':aboutPage?'about':caseStudiesPage?caseStudiesKey:service} />}
  </>;
}
