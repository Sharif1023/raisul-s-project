'use client';
import { fields, type Site } from '../../lib/site';
import { visibleContentField } from '../../lib/site-content-fields';
import { HomeField } from './editor';

export function FooterEditor({site,change}:{site:Site;change:(site:Site)=>void}) {
  const footerFields=['shared.logo',...Object.keys(fields).filter((key)=>fields[key].group==='footer'&&visibleContentField(key))];
  return <section className="rml-panel rml-stack">
    <div><h2>Shared footer</h2><p className="rml-muted">Manage the footer headings, links, contact details and copyright shown across the website. The shared logo also updates the header.</p></div>
    <div className="rml-field-list">{footerFields.map((fieldId)=><HomeField key={fieldId} fieldId={fieldId} site={site} change={change}/>)}</div>
  </section>;
}
