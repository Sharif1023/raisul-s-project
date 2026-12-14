import type { Metadata } from 'next';
import type { BlogPost } from '../../lib/blog';
import { blogPostPath } from '../../lib/blog';
import type { Site } from '../../lib/site';

export function blogMetadata(site:Site,base:string,post?:BlogPost):Metadata {
  const settings=post?.seo??site.blog.seo;
  const title=settings.title||(post?post.title:site.blog.title);
  const description=settings.description||(post?post.excerpt:site.blog.intro);
  const canonical=settings.canonical||new URL(post?blogPostPath(post):'/blog',base).href;
  const image=settings.shareImage||post?.image||site.blog.seo.shareImage;
  const index=site.seo.index&&site.blog.seo.index&&settings.index&&!post?.sample;
  const author=post?(post.author||site.blog.articleLayout?.authorName||site.aboutPage.name):'';
  return {
    metadataBase:new URL(base),title,description,alternates:{canonical},robots:{index,follow:index},
    icons:{icon:site.seo.favicon||site.fields['shared.logo']||'/assets/images/logo.png'},
    openGraph:{type:post?'article':'website',url:canonical,title,description,images:image?[image]:[],
      ...(post?.publishedAt?{publishedTime:post.publishedAt}:{}),...(author?{authors:[author]}:{})},
    twitter:{card:image?'summary_large_image':'summary',title,description,images:image?[image]:[]},
  };
}
