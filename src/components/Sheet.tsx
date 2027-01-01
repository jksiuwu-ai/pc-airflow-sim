import {useEffect,useRef,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import './studio.css';

export type Panel = 'config'|'results'|'fans'|'optimize'|'display'|'more'|null;

// Native modal provides focus containment, background inertness and Escape handling.
export function Sheet({open,title,close,children,summary,inline}:{open:boolean; title:string; close:()=>void;children:ReactNode;summary?:string;inline?:boolean}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current!;
    if(inline)return;
    if(open){
      dialog.showModal();
      dialog.querySelector('.sheet-scroll')?.scrollTo(0,0);
    }
    return ()=>dialog.close();
  },[open,inline]);
  if(inline)return open?<>{children}</>:null;
  if(typeof document==='undefined')return null;
  return createPortal(<dialog ref={ref} className="ui-sheet" aria-label={title}
    onCancel={e=>{e.preventDefault();close()}}
    onClick={e=>{if(e.target===ref.current)close()}}>
    <div className="sheet-body">
      <div className="sheet-title"><div>{title}{summary&&<small>{summary}</small>}</div>
        <button type="button" data-sheet-close aria-label="✕" onClick={close}>×</button>
      </div>
      <div className="sheet-scroll nice-scroll">{children}</div>
    </div>
  </dialog>,document.body);
}

const paths={
 config:'M4 4h16v12H4z M9 20h6 M12 16v4',
 fans:'M12 10c-6-9 6-10 4-4l-2 5c9-6 10 6 4 4l-5-2c6 9-6 10-4 4l2-5c-9 6-10-6-4-4z',
 results:'M4 19V9m6 10V4m6 15v-6m5 6H2',
 optimize:'M10 3l2.5 6.5L19 12l-6.5 2.5L10 21l-2.5-6.5L1 12l6.5-2.5z M19 2v6m-3-3h6',
 display:'M3 6h5m4 0h9M3 18h10m4 0h4M8 4h4v4H8zM13 16h4v4h-4z',
 expand:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
 more:'M3 6h18M3 12h18M3 18h18'
};
export function Icon({name}:{name:keyof typeof paths}){
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}
