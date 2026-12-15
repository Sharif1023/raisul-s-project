import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const assets=fileURLToPath(new URL('../public/assets/',import.meta.url));
const optimized=join(assets,'optimized');
const services=join(assets,'service');
await Promise.all([mkdir(optimized,{recursive:true}),mkdir(services,{recursive:true})]);

async function convert(input,output,width,quality) {
  const image=sharp(input,input.endsWith('.svg')?{density:144}:undefined).rotate();
  if (width) image.resize({width,withoutEnlargement:true});
  await image.webp({quality,alphaQuality:100}).toFile(output);
}
await Promise.all([320,480,640,960].map((width)=>convert(join(assets,'images','portrait.png'),join(optimized,'portrait-'+width+'.webp'),width,88)));

const portfolio={
  'featured-meta':'E-commerce Growth Strategy.jpg',
  'featured-google':'Google Ads Strategy.svg',
  'featured-analytics':'Conversion Tracking Setup.webp',
  'work-meta':'meta-ads-ecommerce.png',
  'work-google':'Google Ads Campaigns.png',
  'work-analytics':'Analytics & Tracking Solutions.jpg',
};
await Promise.all(Object.entries(portfolio).flatMap(([id,file])=>[400,760].map((width)=>
  convert(join(assets,'images',file),join(optimized,id+'-'+width+'.webp'),width,80)
)));

if (process.argv[2]) {
  const originals=resolve(process.argv[2]);
  await Promise.all(['meta','google','analytics'].flatMap((id)=>[
    ...[480,650].map((width)=>convert(join(originals,id+'.jpg'),join(services,id+'-'+width+'.webp'),width,78)),
    ...[480,960].map((width)=>convert(join(originals,id+'-case.jpg'),join(services,id+'-case-'+width+'.webp'),width,80)),
    convert(join(originals,id+'-case.jpg'),join(services,id+'-case-full.webp'),null,88),
  ]));
}
