'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import {useEffect,useRef} from 'react';
import {configureMapLibreWorker} from '@makani/ui/lib/maplibre-worker';

const egypt=/** @type {[number,number,number,number]} */ ([24.7,22,37,31.7]);
const defaultStyle=/** @type {import('maplibre-gl').StyleSpecification} */ ({
  version:8,
  sources:{osm:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,maxzoom:11,
    attribution:'© OpenStreetMap contributors'}},
  layers:[{id:'osm',type:'raster',source:'osm'}],
});

/** @param {{label:string,lat?:number,lng?:number,onPick?:(lat:number,lng:number)=>void}} props */
export function StaffLocationMap({label,lat,lng,onPick}) {
  const container=useRef(/** @type {HTMLDivElement|null} */(null));
  const pick=useRef(onPick);
  useEffect(()=>{pick.current=onPick;},[onPick]);
  useEffect(()=>{
    let disposed=false;
    /** @type {import('maplibre-gl').Map | undefined} */
    let map;
    void import('maplibre-gl').then(maplibregl=>{
      if(disposed || !container.current) return;
      configureMapLibreWorker(maplibregl);
      const {Map,Marker,NavigationControl}=maplibregl;
      const marker=new Marker();
      try {
        map=new Map({container:container.current,style:process.env.NEXT_PUBLIC_MAP_STYLE_URL||defaultStyle,
          center:[lng??30.8,lat??27],zoom:lat===undefined?5:14,maxBounds:egypt});
      } catch {
        return;
      }
      const activeMap = map;
      activeMap.addControl(new NavigationControl(),'top-right');
      if(lat!==undefined&&lng!==undefined) marker.setLngLat([lng,lat]).addTo(activeMap);
      activeMap.on('click',({lngLat})=>{
        if(!pick.current) return;
        marker.setLngLat(lngLat).addTo(activeMap);
        pick.current(lngLat.lat,lngLat.lng);
      });
    }).catch(()=>undefined);
    return ()=>{
      disposed=true;
      map?.remove();
    };
  },[lat,lng]);
  return <div ref={container} aria-label={label} role="region" className="h-60 w-full rounded-md border bg-neutral-100" />;
}
