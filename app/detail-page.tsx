export function PageBackdrop({image}:{image?:string}) {
  return <div className="rml-page-backdrop" aria-hidden="true">
    {image&&<img className="rml-page-backdrop-image" src={image} alt="" decoding="async" fetchPriority="low"/>}
    <span className="rml-page-grid"/>
    <span className="rml-page-orb rml-page-orb-start" data-page-drift="-0.024"/>
    <span className="rml-page-orb rml-page-orb-end" data-page-drift="0.032"/>
  </div>;
}

export function PageArrow({direction='right'}:{direction?:'right'|'down'}) {
  return <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d={direction==='down'?'M12 5v14m-6-6 6 6 6-6':'M5 12h13m-6-6 6 6-6 6'}/>
  </svg>;
}
