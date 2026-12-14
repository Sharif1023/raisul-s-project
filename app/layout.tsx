import './fonts.css';
import './global.css';
import './site-designs.css';
import './site-actions.css';
import './detail-page.css';
import './hero-heading.css';
import './home-refresh.css';
import './reviews.css';
import './public-motion.css';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Suspense } from 'react';
import { PublicNavigationController } from './public-navigation';
import design from '../generated/design.json';

const scrollReveal = readFileSync(join(process.cwd(), 'public/scroll-reveal.js'), 'utf8');

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={design.htmlClass} suppressHydrationWarning>
    <head><script id="rml-scroll-reveal" dangerouslySetInnerHTML={{ __html: scrollReveal }} /></head>
    <body className={design.bodyClass}>{children}<Suspense fallback={null}><PublicNavigationController/></Suspense></body>
  </html>;
}
