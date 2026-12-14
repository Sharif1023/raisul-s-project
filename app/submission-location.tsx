'use client';

import { useEffect,useRef,useState } from 'react';
import { freshGpsLocation,type GpsLocation } from '../lib/location';

const locationField='rml_submission_location';

export function readSubmissionGps(form:HTMLFormElement) {
  const value=form.querySelector<HTMLInputElement>('input[name="'+locationField+'"]')?.value;
  if(!value)return undefined;
  try{return freshGpsLocation(JSON.parse(value));}catch{return undefined;}
}

export function SubmissionLocation({disabled=false}:{disabled?:boolean}) {
  const [gps,setGps]=useState<GpsLocation>();
  const [message,setMessage]=useState('');
  const [pending,setPending]=useState(false);
  const control=useRef<HTMLDivElement>(null);
  const generation=useRef(0);

  useEffect(()=>{
    const form=control.current?.closest('form');
    function clear() {
      generation.current+=1;
      setGps(undefined);
      setPending(false);
      setMessage('');
    }
    form?.addEventListener('rml:enquiry-sent',clear);
    return ()=>{
      generation.current+=1;
      form?.removeEventListener('rml:enquiry-sent',clear);
    };
  },[]);

  function share() {
    if(disabled||pending)return;
    if(!window.isSecureContext||!navigator.geolocation) {
      setMessage('Device location is unavailable here. You can still submit the form.');
      return;
    }
    const request=++generation.current;
    setPending(true);
    setMessage('Waiting for location permission and a position…');
    navigator.geolocation.getCurrentPosition((position)=>{
      if(generation.current!==request)return;
      const {latitude,longitude,accuracy}=position.coords;
      const location=freshGpsLocation({consent:true,latitude,longitude,accuracy,timestamp:new Date(position.timestamp).toISOString()});
      setGps(location);
      setPending(false);
      setMessage(location?'Device location will be shared with this submission.':'A usable position was not available. You can still submit the form.');
    },(error)=>{
      if(generation.current!==request)return;
      setPending(false);
      setMessage(error.code===1?'Location permission was declined. You can still submit the form.':'A position was not available. You can still submit the form.');
    },{enableHighAccuracy:true,maximumAge:0,timeout:12000});
  }

  function remove() {
    generation.current+=1;
    setGps(undefined);
    setPending(false);
    setMessage('Device location will not be shared.');
  }

  return <div className="rml-submission-location" ref={control}>
    <p>When you submit online, we save your IP address and any approximate location available from it.</p>
    <p>Sharing your precise device location is optional. It is attached only when you submit and can be viewed by an administrator, including in Google Maps.</p>
    {gps&&<input type="hidden" name={locationField} value={JSON.stringify(gps)}/>}
    {gps||pending?
      <button type="button" disabled={disabled} onClick={remove}>{pending?'Cancel location request':'Remove device location'}</button>:
      <button type="button" disabled={disabled} onClick={share}>Share precise device location</button>}
    <span role="status" className="rml-submission-location-status">{message}</span>
  </div>;
}
