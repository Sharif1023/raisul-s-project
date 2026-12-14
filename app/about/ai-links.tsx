'use client';

import { useRef, useState } from 'react';
import { aboutAiPrompt, aboutAiProviderIds, aboutAiUrl, type AboutPage } from '../../lib/about';

export function AboutAiLinks({page,editing}:{page:Pick<AboutPage,'name'|'role'|'ai'>;editing:boolean}) {
  const [status,setStatus]=useState('');
  const details=useRef<HTMLDetailsElement>(null);
  const prompt=aboutAiPrompt(page);
  const providers=aboutAiProviderIds.filter((id)=>page.ai.providers[id].enabled);
  if(!page.ai.enabled||!providers.length)return null;
  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus('Prompt copied.');
    } catch {
      if(details.current)details.current.open=true;
      setStatus('Select the prompt below to copy it.');
    }
  }
  return <div className="rml-about-ai" data-editor-fields={editing?'ai.title ai.prompt ai.website':undefined}>
    <h3>{page.ai.title}</h3>
    <ul>
      {providers.map((id)=>{
        const {label,icon}=page.ai.providers[id];
        return <li key={id}><a href={editing?undefined:aboutAiUrl(id,prompt)} target="_blank" rel="noopener noreferrer">
          {icon&&<img src={icon} alt="" width="23" height="23" loading="lazy" referrerPolicy="no-referrer"/>}
          <span>{label}</span>
        </a></li>;
      })}
    </ul>
    {!editing&&<>
      <details ref={details}><summary>View prompt</summary><textarea aria-label="AI prompt" value={prompt} readOnly rows={4} onFocus={(event)=>event.target.select()}/>
        <button type="button" onClick={()=>void copyPrompt()}>Copy prompt</button>
      </details>
      <span className="rml-about-ai-status" role="status">{status}</span>
    </>}
  </div>;
}
