'use client';
import { useEffect, useState } from 'react';
import {
  caseStudiesPath, caseStudyHomeProjects, caseStudyIconLabels, caseStudyLimit, caseStudyMetricLimit,
  caseStudySectionIds, newCaseStudy, newCaseStudyImage, type CaseStudiesPage, type CaseStudy, type CaseStudyImage,
} from '../../lib/case-studies';
import type { Site } from '../../lib/site';
import { HomeField } from './editor';
import { ImageInput } from './image-input';
import { PageSectionEditor } from './page-section-editor';

export const caseStudiesEditorSections = {
  hero: 'Page introduction', cases: 'Case studies', contact: 'Contact invitation', links: 'Home links and navigation',
} as const;
export type CaseStudiesEditorSection = keyof typeof caseStudiesEditorSections;

const caseTextSections = [
  { text: 'challenge', label: 'challengeLabel', name: 'Challenge' },
  { text: 'approach', label: 'approachLabel', name: 'Approach' },
  { text: 'outcome', label: 'outcomeLabel', name: 'Outcome' },
] as const;
const sharedCaseLinks = [
  { label: 'Home hero', fields: ['n3.1.3.0.3.1.0.t0', 'n3.1.3.0.3.1.href'] },
  { label: 'Desktop header', fields: ['n2.0.1.3.t0', 'n2.0.1.3.href'] },
  { label: 'Mobile header', fields: ['n2.1.3.t0', 'n2.1.3.href'] },
  { label: 'Footer', fields: ['n4.0.0.1.4.t0', 'n4.0.0.1.4.href'] },
];

function StudyImages({ images, change }: { images: CaseStudyImage[]; change: (images: CaseStudyImage[]) => void }) {
  const [open, setOpen] = useState<string | null>(images[0]?.id ?? null);
  function addImage() {
    const image = newCaseStudyImage();
    setOpen(image.id);
    change([...images, image]);
  }
  function moveImage(from: number, to: number) {
    const next = [...images];
    [next[from], next[to]] = [next[to], next[from]];
    change(next);
  }
  return <div className="rml-stack">
    <div className="rml-head">
      <div><h3>Image gallery</h3><p className="rml-muted">Images appear in the order shown here.</p></div>
      <button type="button" onClick={addImage}>Add image</button>
    </div>
    <div className="rml-project-list">
      {images.map((item, index) => {
        const number = index + 1;
        const edit = (patch: Partial<CaseStudyImage>) => change(images.map((image) => image.id === item.id ? { ...image, ...patch } : image));
        return <details key={item.id} className="rml-field rml-group" open={open === item.id} onToggle={(event) => {
          if (event.currentTarget.open) setOpen(item.id);
          else setOpen((current) => current === item.id ? null : current);
        }}>
          <summary>{`Image ${number}${item.caption ? ' · ' + item.caption : ''}`}</summary>
          <div className="rml-stack">
            <div className="rml-grid">
              <ImageInput label={`Image ${number}`} value={item.image} onChange={(image) => edit({ image })}/>
              <div className="rml-stack">
                <label>Image alt text<input value={item.alt} maxLength={240} onChange={(event) => edit({ alt: event.target.value })}/></label>
                <label>Image caption<input value={item.caption} maxLength={120} onChange={(event) => edit({ caption: event.target.value })}/></label>
                <label>Enlarge button label<input value={item.viewLabel} maxLength={120} placeholder="View full image"
                  onChange={(event) => edit({ viewLabel: event.target.value })}/></label>
                <label>Full-size image URL<input value={item.fullImage} maxLength={1800} placeholder="Uses the gallery image"
                  onChange={(event) => edit({ fullImage: event.target.value.trim() })}/></label>
              </div>
            </div>
            <div className="rml-actions">
              <button type="button" disabled={index === 0} aria-label={`Move image ${number} up`} onClick={() => moveImage(index, index - 1)}>Move up</button>
              <button type="button" disabled={index === images.length - 1} aria-label={`Move image ${number} down`} onClick={() => moveImage(index, index + 1)}>Move down</button>
              <button type="button" className="rml-danger" aria-label={`Remove image ${number}`}
                onClick={() => change(images.filter((image) => image.id !== item.id))}>Remove image</button>
            </div>
          </div>
        </details>;
      })}
    </div>
  </div>;
}

function StudyFields({ study, edit }: { study: CaseStudy; edit: (patch: Partial<CaseStudy>) => void }) {
  function moveMetric(from: number, to: number) {
    const metrics = [...study.metrics];
    [metrics[from], metrics[to]] = [metrics[to], metrics[from]];
    edit({ metrics });
  }
  return <div className="rml-stack">
    <label className="rml-inline"><input type="checkbox" checked={study.visible} onChange={(event) => edit({ visible: event.target.checked })}/>
      Show this case study on the website</label>
    <label>Project title<input value={study.title} maxLength={180} onChange={(event) => edit({ title: event.target.value })}/></label>
    <div className="rml-grid">
      <label>URL anchor<input value={study.slug} maxLength={72} onChange={(event) => edit({ slug: event.target.value })}/>
        <small>{caseStudiesPath}#{study.slug}</small></label>
      <label>Category<input value={study.category} maxLength={120} onChange={(event) => edit({ category: event.target.value })}/></label>
      <label>Subtitle in case navigation<input value={study.context} maxLength={120} onChange={(event) => edit({ context: event.target.value })}/></label>
      <label>Navigation icon<select value={study.icon} onChange={(event) => edit({ icon: event.target.value as CaseStudy['icon'] })}>
        {Object.entries(caseStudyIconLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
    </div>
    {caseTextSections.map(({ text, label, name }) => <div key={text} className="rml-grid">
      <label>{name} heading<input value={study[label]} maxLength={120} onChange={(event) => edit({ [label]: event.target.value })}/></label>
      <label>{name} text<textarea value={study[text]} maxLength={1800} rows={3} onChange={(event) => edit({ [text]: event.target.value })}/></label>
    </div>)}
    <div className="rml-stack">
      <div className="rml-head">
        <h3>Reported metrics</h3>
        <button type="button" disabled={study.metrics.length >= caseStudyMetricLimit}
          onClick={() => edit({ metrics: [...study.metrics, { label: '', value: '' }] })}>Add metric</button>
      </div>
      {study.metrics.map((metric, index) => {
        const update = (patch: Partial<typeof metric>) => edit({ metrics: study.metrics.map((item, i) => i === index ? { ...item, ...patch } : item) });
        return <div className="rml-field rml-stack" key={index}>
          <div className="rml-grid">
            <label>Metric label {index + 1}<input value={metric.label} maxLength={120} onChange={(event) => update({ label: event.target.value })}/></label>
            <label>Metric value {index + 1}<input value={metric.value} maxLength={60} onChange={(event) => update({ value: event.target.value })}/></label>
          </div>
          <div className="rml-actions">
            <button type="button" disabled={index === 0} aria-label={`Move metric ${index + 1} up`} onClick={() => moveMetric(index, index - 1)}>Move up</button>
            <button type="button" disabled={index === study.metrics.length - 1} aria-label={`Move metric ${index + 1} down`} onClick={() => moveMetric(index, index + 1)}>Move down</button>
            <button type="button" className="rml-danger" aria-label={`Remove metric ${index + 1}`}
              onClick={() => edit({ metrics: study.metrics.filter((_, i) => index !== i) })}>Remove metric</button>
          </div>
        </div>;
      })}
    </div>
    <StudyImages images={study.images} change={(images) => edit({ images })}/>
    <div className="rml-grid">
      <label>Related service link text<input value={study.serviceLabel} maxLength={120} onChange={(event) => edit({ serviceLabel: event.target.value })}/></label>
      <label>Related service URL<input value={study.serviceHref} maxLength={1800} onChange={(event) => edit({ serviceHref: event.target.value })}/></label>
    </div>
  </div>;
}

export function CaseStudiesEditor({ site, change, canEditContent, canEditSeo, section, selected }: {
  site: Site; change: (site: Site) => void; canEditContent: boolean; canEditSeo: boolean;
  section?: CaseStudiesEditorSection; selected?: string[];
}) {
  const page = site.caseStudiesPage;
  const [activeTab, setTab] = useState<'content' | 'cases' | 'links' | 'seo'>('content');
  const [open, setOpen] = useState<string | null>(page.studies[0]?.id ?? null);
  const selectedStudy = selected?.find((key) => key.startsWith('study.'))?.slice('study.'.length);
  useEffect(() => { if (selectedStudy) setOpen(selectedStudy); }, [selectedStudy, selected]);
  const tab = canEditContent ? activeTab === 'seo' && !canEditSeo ? 'content' : activeTab : 'seo';
  const show = (area: CaseStudiesEditorSection) => canEditContent && (section ? section === area :
    tab === area || (tab === 'content' && (area === 'hero' || area === 'contact')));
  const update = (patch: Partial<CaseStudiesPage>) => change({ ...site, caseStudiesPage: { ...page, ...patch } });
  const seo = (patch: Partial<CaseStudiesPage['seo']>) => update({ seo: { ...page.seo, ...patch } });

  function addStudy() {
    const study = newCaseStudy();
    setOpen(study.id);
    update({ studies: [...page.studies, study] });
  }
  function moveStudy(from: number, to: number) {
    const studies = [...page.studies];
    [studies[from], studies[to]] = [studies[to], studies[from]];
    update({ studies });
  }
  function removeStudy(id: string) {
    const homeProjects = { ...page.homeProjects };
    for (const project of caseStudyHomeProjects) if (homeProjects[project.key] === id) homeProjects[project.key] = '';
    update({ studies: page.studies.filter((study) => study.id !== id), homeProjects });
    setOpen(null);
  }

  if (!canEditContent && !canEditSeo) return null;
  return <div className="rml-stack">
    {!section && <nav className="rml-tabs" aria-label="Case Studies page settings">
      {canEditContent && <>
        <button type="button" aria-pressed={tab === 'content'} onClick={() => setTab('content')}>Page content</button>
        <button type="button" aria-pressed={tab === 'cases'} onClick={() => setTab('cases')}>Case studies</button>
        <button type="button" aria-pressed={tab === 'links'} onClick={() => setTab('links')}>Home links and navigation</button>
      </>}
      {canEditSeo && <button type="button" aria-pressed={tab === 'seo'} onClick={() => setTab('seo')}>Page SEO</button>}
    </nav>}
    {!section && canEditContent && tab === 'content' && <PageSectionEditor ids={caseStudySectionIds} labels={caseStudiesEditorSections}
      value={page.sectionOrder} onChange={(sectionOrder) => update({ sectionOrder })}/>}
    {show('hero') && <section className="rml-panel rml-stack">
      <h2>Case Studies introduction</h2>
      <label>Main heading<input value={page.title} maxLength={180} onChange={(event) => update({ title: event.target.value })}/></label>
      <label>Introduction<textarea value={page.intro} rows={3} maxLength={650} onChange={(event) => update({ intro: event.target.value })}/></label>
      <ImageInput label="Hero background" value={page.heroImage} onChange={(heroImage) => update({ heroImage })}/>
      <label className="rml-inline"><input type="checkbox" checked={page.showJumpLinks} onChange={(event) => update({ showJumpLinks: event.target.checked })}/>
        Show quick links to case studies</label>
      <label>Accessible name for quick links<input value={page.jumpLabel} maxLength={120} onChange={(event) => update({ jumpLabel: event.target.value })}/></label>
    </section>}
    {show('cases') && <section className="rml-panel rml-stack">
      <div className="rml-head">
        <div><h2>Case studies</h2><p className="rml-muted">{page.studies.length} of {caseStudyLimit} case studies</p></div>
        <button type="button" className="rml-primary" disabled={page.studies.length >= caseStudyLimit} onClick={addStudy}>Add case study</button>
      </div>
      <label>Message when no case studies are visible<input value={page.emptyMessage} maxLength={320} onChange={(event) => update({ emptyMessage: event.target.value })}/></label>
      <div className="rml-project-list">{page.studies.map((study, index) => <details key={study.id} className="rml-field rml-group"
        open={open === study.id} onToggle={(event) => {
          if (event.currentTarget.open) setOpen(study.id);
          else setOpen((current) => current === study.id ? null : current);
        }}>
        <summary>{study.title || 'Untitled case study'}{!study.visible && <small>Hidden</small>}</summary>
        <StudyFields study={study} edit={(patch) => update({ studies: page.studies.map((item) => item.id === study.id ? { ...item, ...patch } : item) })}/>
        <div className="rml-actions">
          <button type="button" disabled={index === 0} aria-label={'Move ' + study.title + ' up'} onClick={() => moveStudy(index, index - 1)}>Move case up</button>
          <button type="button" disabled={index === page.studies.length - 1} aria-label={'Move ' + study.title + ' down'} onClick={() => moveStudy(index, index + 1)}>Move case down</button>
          <button type="button" className="rml-danger" onClick={() => removeStudy(study.id)}>Remove case study</button>
        </div>
      </details>)}</div>
    </section>}
    {show('contact') && <section className="rml-panel rml-stack">
      <h2>Contact invitation</h2>
      <label>Heading<input value={page.ctaTitle} maxLength={180} onChange={(event) => update({ ctaTitle: event.target.value })}/></label>
      <label>Text<textarea value={page.ctaBody} rows={3} maxLength={650} onChange={(event) => update({ ctaBody: event.target.value })}/></label>
      <label>Button text<input value={page.ctaLabel} maxLength={120} onChange={(event) => update({ ctaLabel: event.target.value })}/></label>
      <label>Button destination<input value={page.ctaHref} maxLength={1800} onChange={(event) => update({ ctaHref: event.target.value })}/></label>
    </section>}
    {show('links') && <section className="rml-panel rml-stack">
      <h2>Home links and navigation</h2>
      <div className="rml-grid">
        <label>Featured work button text<input value={page.homeLinkLabel} maxLength={120} onChange={(event) => update({ homeLinkLabel: event.target.value })}/></label>
        <label>Featured work button destination<input value={page.homeLinkHref} maxLength={1800} onChange={(event) => update({ homeLinkHref: event.target.value })}/></label>
        <label>Mobile bottom menu label<input value={page.mobileNavLabel} maxLength={32} onChange={(event) => update({ mobileNavLabel: event.target.value })}/>
          <small>Leave blank to hide this menu item.</small></label>
      </div>
      <h3>Default homepage project destinations</h3>
      <p className="rml-muted">Cards assigned to a hidden or removed case open the Case Studies page.</p>
      <div className="rml-grid">{caseStudyHomeProjects.map(({ key, label }) => <label key={key}>Home {label} project
        <select value={page.homeProjects[key]} onChange={(event) => update({ homeProjects: { ...page.homeProjects, [key]: event.target.value } })}>
          <option value="">Case Studies page</option>
          {page.studies.map((study) => <option key={study.id} value={study.id}>{study.title}{study.visible ? '' : ' (hidden)'}</option>)}
        </select>
      </label>)}</div>
      <details className="rml-field rml-group">
        <summary>Home hero, header and footer links</summary>
        <div className="rml-grid">{sharedCaseLinks.map(({ label, fields }) => <div className="rml-stack" key={label}>
          <h3>{label}</h3>
          {fields.map((key) => <HomeField key={key} fieldId={key} site={site} change={change}/>)}
        </div>)}</div>
      </details>
    </section>}
    {!section && tab === 'seo' && canEditSeo && <section className="rml-panel rml-stack">
      <h2>Case Studies page SEO</h2>
      <label>Page title<input value={page.seo.title} maxLength={150} onChange={(event) => seo({ title: event.target.value })}/></label>
      <label>Meta description<textarea value={page.seo.description} rows={3} maxLength={320} onChange={(event) => seo({ description: event.target.value })}/></label>
      <label>Canonical URL<input value={page.seo.canonical} maxLength={500} placeholder={'Defaults to ' + caseStudiesPath + ' on this site'}
        onChange={(event) => seo({ canonical: event.target.value })}/></label>
      <ImageInput label="Share image" value={page.seo.shareImage} onChange={(shareImage) => seo({ shareImage })}/>
      <label className="rml-inline"><input type="checkbox" checked={page.seo.index} onChange={(event) => seo({ index: event.target.checked })}/>
        Include Case Studies in search indexing and sitemap</label>
    </section>}
  </div>;
}
