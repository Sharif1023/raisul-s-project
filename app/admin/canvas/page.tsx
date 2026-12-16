import '../../service.css';
import '../../contact/contact.css';
import '../../hero-heading.css';
import '../../home-refresh.css';
import '../../reviews.css';
import '../../case-studies/case-studies.css';
import { cookies } from 'next/headers';
import { draftSite, siteOrigin } from '../../../lib/server-api';
import { VisualCanvas } from './visual-canvas';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Visual page editor', robots: { index: false, follow: false } };

export default async function CanvasPage() {
  const {site}=await draftSite(await cookies());
  if (!site) return <p className="p-6" data-rml-reveal-item="">The draft preview is unavailable. Sign in or reload the editor.</p>;
  return <VisualCanvas initialSite={site} base={siteOrigin()}/>;
}
