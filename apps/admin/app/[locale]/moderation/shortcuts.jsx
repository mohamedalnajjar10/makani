'use client';
import {useEffect,useRef} from 'react';

/** @param {{action:(form:FormData)=>void|Promise<void>,children:import('react').ReactNode}} props */
export function ReviewShortcuts({action,children}) {
  const form=useRef(/** @type {HTMLFormElement|null} */ (null));
  useEffect(()=>{
    /** @param {KeyboardEvent} event */
    function choose(event) {
      const target=event.target;
      if(event.altKey||event.metaKey||event.ctrlKey||event.repeat||
        (target instanceof HTMLElement&&target.closest('input, textarea, select, [contenteditable]'))) return;
      const decision={a:'APPROVE',r:'REJECT',c:'REQUEST_CHANGES'}[/** @type {'a'|'r'|'c'} */ (event.key.toLowerCase())];
      if(!decision) return;
      const button=form.current?.querySelector(`button[value="${decision}"]`);
      if(button instanceof HTMLButtonElement) {event.preventDefault();form.current?.requestSubmit(button);}
    }
    window.addEventListener('keydown',choose);
    return ()=>window.removeEventListener('keydown',choose);
  },[]);
  return <form ref={form} action={action} className="grid gap-3">{children}</form>;
}
