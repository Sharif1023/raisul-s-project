import { forwardRef, type HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { getImageProps } from 'next/image';
import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export const cardVariants=cva('rml-gradient-card relative isolate flex h-full min-w-0 flex-col overflow-hidden', {
  variants:{
    gradient:{
      orange:'rml-gradient-card-amber',
      gray:'rml-gradient-card-slate',
      purple:'rml-gradient-card-brand',
      green:'rml-gradient-card-growth',
    },
  },
  defaultVariants:{gradient:'gray'},
});

export interface GradientCardProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof cardVariants> {
  badgeText:string;
  badgeColor:string;
  title:string;
  description:string;
  ctaText:string;
  ctaHref:string;
  imageUrl:string;
  imageAlt?:string;
  imageField?:string;
  badgeField?:string;
  ctaField?:string;
  titleField?:string;
  descriptionField?:string;
}

export const GradientCard=forwardRef<HTMLDivElement,GradientCardProps>(function GradientCard({
  className,gradient,badgeText,badgeColor,title,description,ctaText,ctaHref,imageUrl,imageAlt='',imageField,badgeField,ctaField,titleField,descriptionField,...props
},ref) {
  const uploadedImage=/^\/api\/media\/[0-9a-f-]{36}$/i.test(imageUrl);
  const backdrop=imageUrl?getImageProps({src:imageUrl,alt:imageAlt,fill:true,loading:'lazy',
    sizes:'(max-width: 620px) 48vw, (max-width: 1280px) 33vw, 410px',unoptimized:!uploadedImage,referrerPolicy:'no-referrer'}).props:null;
  return <div ref={ref} className={cn(cardVariants({gradient}),className)} data-editor-fields={imageField} {...props}>
      {backdrop&&<div className="rml-offering-image"><img {...backdrop}/></div>}
      <div className="relative z-10 flex h-full flex-col items-start">
        {badgeText&&<span className="rml-gradient-card-badge" data-editor-fields={badgeField}><span aria-hidden="true" style={{backgroundColor:badgeColor}}/>{badgeText}</span>}
        <div className="rml-gradient-card-copy flex-grow">
          <h3 data-editor-fields={titleField}>{title}</h3>
          {description&&<p data-editor-fields={descriptionField}>{description}</p>}
        </div>
        {ctaText&&ctaHref&&<a href={ctaHref} className="rml-gradient-card-cta group inline-flex items-center gap-2" aria-label={ctaText+' · '+title} data-editor-fields={ctaField}>
          {ctaText}<ArrowRight className="h-4 w-4 transition-transform motion-safe:group-hover:translate-x-1" aria-hidden="true"/>
        </a>}
      </div>
    </div>;
});
