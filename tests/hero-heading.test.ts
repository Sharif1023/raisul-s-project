import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fitHeroFontSize, HeroHeading } from '../app/hero-heading';

test('hero sizing fits the widest configured line at one shared font size', () => {
  const measurements = [588, 540, 510];
  for (const available of [204, 244, 284, 354, 480, 650]) {
    const fitted = fitHeroFontSize(available, 60, measurements);
    assert.ok(fitted <= 60);
    for (const measurement of measurements) assert.ok(measurement * fitted / 60 <= available);
  }
  assert.equal(fitHeroFontSize(650, 60, measurements), 60);
});

test('long edited lines fit without replacing words or upscaling shorter headings', () => {
  const fitted = fitHeroFontSize(284, 40, [240, 2300, 180]);
  assert.ok(fitted > 0 && fitted < 5);
  assert.ok(2300 * fitted / 40 <= 282);
  assert.equal(fitHeroFontSize(284, 40, [80, 120, 100]), 40);
  assert.equal(fitHeroFontSize(0, 40, [80, 120, 100]), 40);
});

test('server markup retains all three semantic lines, brand emphasis and individual editing keys', () => {
  const lines = ["Ensure Your Business's", 'Return on Investment', '(ROI), Not Just ROAS.'] as const;
  const fieldIds = ['hero.first', 'hero.brand', 'hero.last'] as const;
  const markup = renderToStaticMarkup(createElement(HeroHeading, { lines, fieldIds, editing: true }));
  assert.equal((markup.match(/<h1\b/g) || []).length, 1);
  assert.equal((markup.match(/<span\b/g) || []).length, 3);
  for (const id of fieldIds) assert.ok(markup.includes(`data-editor-fields="${id}"`));
  assert.ok(markup.includes('data-editor-fields="hero.first hero.brand hero.last"'));
  assert.ok(markup.includes('brand-text text-brand'));
  const text = markup.replace(/<[^>]*>/g, '').replace(/&#x27;/g, "'");
  assert.equal(text, lines.join(' '));
  assert.ok(!markup.includes('hidden'));
});

test('edited CMS text is escaped and public headings do not expose editor hooks', () => {
  const markup = renderToStaticMarkup(createElement(HeroHeading, { lines: ['<script>alert(1)</script>', 'Revenue & growth', 'Final line'] }));
  assert.ok(markup.includes('&lt;script&gt;'));
  assert.ok(markup.includes('Revenue &amp; growth'));
  assert.ok(!markup.includes('<script>'));
  assert.ok(!markup.includes('data-editor-fields'));
});
