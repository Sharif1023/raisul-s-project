import { AnimatedTestimonials } from '../components/ui/animated-testimonials';
import type { ServicePage } from '../lib/service-model';
import './service-work-carousel.css';

export function ServiceWorkCarousel({projects,label,fallbackImage,editing=false,autoplay=false}:{
  projects:ServicePage['examples'];
  label:string;
  fallbackImage:string;
  editing?:boolean;
  autoplay?:boolean;
}) {
  const testimonials=projects.map((item,index)=>{
    const src=item.image||fallbackImage;
    const srcSet=/^\/assets\/service\/(?:meta|google|analytics)-case-960\.webp$/.test(src)
      ?src.replace('-960.webp','-480.webp')+' 480w, '+src+' 960w'
      :undefined;
    return {
      name:item.title,quote:item.body,href:item.href,src,srcSet,alt:item.image?item.alt:'',
      fieldPath:editing?'examples.'+index:undefined,
    };
  });
  return <AnimatedTestimonials testimonials={testimonials} label={label} autoplay={autoplay}/>;
}
