import { ArrowDown, BriefcaseBusiness, ChartNoAxesCombined, Search, ShoppingBag } from 'lucide-react';
import { useId } from 'react';
import { caseStudiesKey, caseStudySectionIds, visibleCaseStudies, type CaseStudy } from '../../lib/case-studies';
import { orderedPageSections } from '../../lib/page-sections';
import type { Site } from '../../lib/site';
import { editableImage, safeLink } from '../../lib/urls';
import { PageArrow, PageBackdrop } from '../detail-page';
import { PageSections } from '../page-sections';
import { SiteView } from '../site-view';
import { CaseStudyGallery } from './case-study-gallery';

const caseIcons = { briefcase: BriefcaseBusiness, shopping: ShoppingBag, search: Search, analytics: ChartNoAxesCombined };

function CaseArticle({ study, editing }: { study: CaseStudy; editing: boolean }) {
  const titleId = useId();
  const metrics = study.metrics.filter(({ label, value }) => label.trim() && value.trim());
  const images = study.images.filter(({ image }) => image && editableImage.safeParse(image).success);
  const showProof = metrics.length > 0 || images.length > 0;
  const paragraphs = [
    { key: 'challenge', label: study.challengeLabel, body: study.challenge },
    { key: 'approach', label: study.approachLabel, body: study.approach },
    { key: 'outcome', label: study.outcomeLabel, body: study.outcome },
  ];
  return <article id={study.slug} aria-labelledby={titleId} className="rml-case-study" tabIndex={-1} data-case-study
    data-with-proof={showProof || undefined} data-editor-area={editing ? caseStudiesKey + ':cases' : undefined}
    data-editor-fields={editing ? 'study.' + study.id : undefined}>
    <header className="rml-case-heading">
      {study.category && <p className="rml-case-category">{study.category}</p>}
      <h2 id={titleId}>{study.title}</h2>
    </header>
    <div className="rml-case-copy">
      {paragraphs.map(({ key, label, body }) => body && <div key={key}>
        {label && <h3>{label}</h3>}<p>{body}</p>
      </div>)}
      {study.serviceLabel && study.serviceHref && safeLink(study.serviceHref) && <a className="rml-case-text-link" href={study.serviceHref}>
        {study.serviceLabel}<PageArrow/>
      </a>}
    </div>
    {showProof && <div className="rml-case-proof">
      {metrics.length > 0 && <dl className="rml-case-metrics">
        {metrics.map(({ value, label }, index) => <div key={index}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>}
      {images.length > 0 && <CaseStudyGallery images={images} title={study.title} editing={editing}/>}
    </div>}
  </article>;
}

export function CaseStudiesView({ site, preview = false, editing = false }: { site: Site; preview?: boolean; editing?: boolean }) {
  const page = site.caseStudiesPage;
  const studies = visibleCaseStudies(page);
  const showJumpLinks = page.showJumpLinks && studies.length > 0;
  const heroImage = editableImage.safeParse(page.heroImage).success ? page.heroImage : '';
  const first = orderedPageSections(caseStudySectionIds, page.sectionOrder).find(({ enabled }) => enabled)?.id;
  const area = (section: string) => editing ? caseStudiesKey + ':' + section : undefined;
  const field = (keys: string) => editing ? keys : undefined;
  return <SiteView site={site} preview={preview} editing={editing} caseStudiesPage>
    <main id="case-studies-main" className="rml-cases" tabIndex={-1} data-start-without-hero={first !== 'hero' || undefined}>
      <PageSections ids={caseStudySectionIds} value={page.sectionOrder} title={page.title} titleId="case-studies-title" heroId="hero">
        <section data-page-section="hero" className="rml-case-hero rml-page-surface rml-page-surface-fade" aria-labelledby="case-studies-title"
          data-editor-area={area('hero')}>
          <PageBackdrop image={heroImage}/>
          <div className="rml-page-container rml-case-hero-inner" data-with-jumps={showJumpLinks || undefined}>
            <div>
              <h1 id="case-studies-title" className="rml-page-title" data-editor-fields={field('title')}>{page.title}</h1>
              {page.intro && <p className="rml-page-lede" data-editor-fields={field('intro')}>{page.intro}</p>}
            </div>
            {showJumpLinks && <nav className="rml-case-jump" aria-label={page.jumpLabel || 'Case studies'}>
              <ul>{studies.map((study) => {
                const Icon = caseIcons[study.icon];
                return <li key={study.id}>
                  <a href={'#' + study.slug} data-editor-area={area('cases')} data-editor-fields={field('study.' + study.id)}>
                    <span className="rml-case-jump-icon"><Icon size={19} aria-hidden="true"/></span>
                    <span><strong>{study.category || study.title}</strong>{study.context && <small>{study.context}</small>}</span>
                    <ArrowDown size={16} aria-hidden="true"/>
                  </a>
                </li>;
              })}</ul>
            </nav>}
          </div>
        </section>

        <div data-page-section="cases" className="rml-page-container rml-case-list" data-editor-area={area('cases')}>
          {studies.map((study) => <CaseArticle key={study.id} study={study} editing={editing}/>)}
          {!studies.length && page.emptyMessage && <p className="rml-case-empty" data-editor-fields={field('emptyMessage')}>{page.emptyMessage}</p>}
        </div>

        <section data-page-section="contact" className="rml-page-container rml-case-contact" aria-labelledby="case-contact-title"
          data-editor-area={area('contact')}>
          <div>
            <h2 id="case-contact-title" data-editor-fields={field('ctaTitle')}>{page.ctaTitle}</h2>
            {page.ctaBody && <p data-editor-fields={field('ctaBody')}>{page.ctaBody}</p>}
          </div>
          {page.ctaLabel && page.ctaHref && safeLink(page.ctaHref) && <a className="rml-page-button rml-page-button-primary"
            href={page.ctaHref} data-editor-fields={field('ctaLabel ctaHref')}>
            {page.ctaLabel}<span className="rml-action-arrow"><PageArrow/></span>
          </a>}
        </section>
      </PageSections>
    </main>
  </SiteView>;
}
