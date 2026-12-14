import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { initialSite } from '../lib/site';
import { ReviewsView } from '../app/reviews-view';
import { SiteView } from '../app/site-view';
import { reviewsSchema, reviewVideoEmbed } from '../lib/reviews';

test('media reviews accept a linked image and a video without a written quote',()=>{
  const reviews=structuredClone(initialSite.reviews);
  reviews.items=[{...reviews.items[0],kind:'image',quote:'',href:'https://example.test/review.webp',mediaAlt:'Screenshot of feedback'},
    {...reviews.items[1],kind:'video',quote:'',mediaUrl:'https://example.test/review.mp4',posterUrl:'/media/cover.webp',href:'https://example.test/client'},
    {...reviews.items[2],kind:'image',quote:'',mediaUrl:'/media/uploaded.webp'}];
  assert.equal(reviewsSchema.safeParse(reviews).success,true);
  const html=renderToStaticMarkup(createElement(ReviewsView,{reviews}));
  assert.match(html,/href="https:\/\/example\.test\/review\.webp"/);
  assert.match(html,/href="\/media\/uploaded\.webp"/);
  assert.match(html,/href="https:\/\/example\.test\/review\.mp4"/);
  assert.doesNotMatch(html,/<video /);
  assert.match(html,/src="\/media\/cover\.webp"/);
  assert.match(html,/<dialog/);
  assert.match(html,/href="https:\/\/example\.test\/client"/);
  assert.equal(reviewVideoEmbed('https://youtu.be/kJQP7kiw5Fk'),'https://www.youtube-nocookie.com/embed/kJQP7kiw5Fk');
  assert.equal(reviewVideoEmbed('https://youtube.com.example.test/watch?v=kJQP7kiw5Fk'),undefined);
});

test('Vimeo review embeds keep unlisted hashes from share and player links',()=>{
  const player='https://player.vimeo.com/video/123456789';
  assert.equal(reviewVideoEmbed('https://vimeo.com/123456789'),player+'?dnt=1');
  assert.equal(reviewVideoEmbed('https://vimeo.com/123456789/abc1234567?share=copy'),player+'?h=abc1234567&dnt=1');
  assert.equal(reviewVideoEmbed(player+'?h=abc1234567&autoplay=1'),player+'?h=abc1234567&dnt=1');
  assert.equal(reviewVideoEmbed(player+'?h=invalid%26autoplay%3D1'),undefined);
});

test('Home renders editable reviews once in layout order and respects visibility and empty content',()=>{
  const site=structuredClone(initialSite);
  const render=()=>renderToStaticMarkup(createElement(SiteView,{site}));
  const html=render();
  assert.equal((html.match(/data-review-gallery=/g)||[]).length,1);
  assert.ok(html.indexOf('id="reviews"')<html.indexOf('id="contact"'));
  assert.equal((html.match(/data-review-card=/g)||[]).length,3);
  assert.equal((html.match(/class="rml-review-track"/g)||[]).length,2);
  assert.match(html,/class="rml-review-track" data-reverse="true"/);
  assert.match(html,/class="rml-review-sequence rml-review-repeat" aria-hidden="true"/);
  assert.ok(html.includes('Sample review'));
  site.layout=site.layout.map((item)=>item.id==='reviews'?{...item,enabled:false}:item);
  assert.ok(!render().includes('data-review-gallery'));
  site.layout=site.layout.map((item)=>({...item,enabled:true}));
  site.reviews.items=[];
  assert.ok(!render().includes('data-review-gallery'));
});

test('Review content is escaped, ratings are accessible and editor hooks stay in the visual canvas',()=>{
  const reviews=structuredClone(initialSite.reviews);
  reviews.items=[{...reviews.items[0],quote:'<script>alert("review")</script>',name:'A & B',sample:false,rating:3,role:''}];
  const html=renderToStaticMarkup(createElement(ReviewsView,{reviews}));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('A &amp; B'));
  assert.ok(html.includes('3 out of 5 stars'));
  assert.ok(!html.includes('Sample review'));
  assert.ok(!html.includes('data-editor-area'));
  assert.ok(!html.includes('rml-review-role'));
  const editor=renderToStaticMarkup(createElement(ReviewsView,{reviews,editing:true}));
  assert.ok(editor.includes('data-editor-area="home:reviews"'));
  assert.ok(editor.includes('items.0.quote items.0.name'));
  assert.ok(editor.includes('data-editor-fields='));
});
