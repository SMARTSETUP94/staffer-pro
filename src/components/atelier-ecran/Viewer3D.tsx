import { useEffect,useRef,useState } from 'react';
import { Button } from '@/components/ui/button';
import { Maximize,ExternalLink } from 'lucide-react';
export default function Viewer3D({url,filename}:{url:string;filename:string}) {
 const host=useRef<HTMLDivElement>(null);const [error,setError]=useState('');
 useEffect(()=>{
  const element=host.current;if(!element)return;
  let disposed=false;let cleanup=()=>{};
  setError('');
  void (async()=>{
   const THREE=await import('three');const {OrbitControls}=await import('three/addons/controls/OrbitControls.js');
   const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));element.appendChild(renderer.domElement);
   const scene=new THREE.Scene();const camera=new THREE.PerspectiveCamera(40,1,0.01,10000);const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;
   const palette=document.createElement('canvas').getContext('2d');const css=getComputedStyle(document.documentElement);const color=(token:string)=>{if(!palette)return new THREE.Color();palette.fillStyle=css.getPropertyValue(token).trim();palette.fillRect(0,0,1,1);const rgba=palette.getImageData(0,0,1,1).data;return new THREE.Color((rgba[0]??0)/255,(rgba[1]??0)/255,(rgba[2]??0)/255);};
   scene.background=color('--card');scene.add(new THREE.HemisphereLight(color('--card'),color('--muted'),2));const light=new THREE.DirectionalLight(color('--card'),3);light.position.set(3,5,4);scene.add(light);
   let object:InstanceType<typeof THREE.Object3D>|undefined;
   const resize=()=>{const {width,height}=element.getBoundingClientRect();renderer.setSize(width,height);camera.aspect=width/Math.max(height,1);camera.updateProjectionMatrix();};
   const observer=new ResizeObserver(resize);observer.observe(element);resize();
   cleanup=()=>{observer.disconnect();renderer.setAnimationLoop(null);controls.dispose();scene.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>m.dispose());}});renderer.dispose();renderer.domElement.remove();};
   if(disposed){cleanup();return;}
   if(/\.stl$/i.test(filename)){const {STLLoader}=await import('three/addons/loaders/STLLoader.js');const geometry=await new STLLoader().loadAsync(url);object=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:color('--primary'),roughness:0.6,metalness:0.15}));}
   else {const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');object=(await new GLTFLoader().loadAsync(url)).scene;}
   if(disposed){cleanup();return;}scene.add(object);const box=new THREE.Box3().setFromObject(object);if(box.isEmpty())throw new Error('Modèle vide');
   const center=box.getCenter(new THREE.Vector3());const size=box.getSize(new THREE.Vector3());const distance=Math.max(size.x,size.y,size.z,0.1)*2.1;
   camera.position.copy(center).add(new THREE.Vector3(distance, distance*0.6,distance));camera.near=distance/1000;camera.far=distance*100;camera.updateProjectionMatrix();controls.target.copy(center);controls.update();
   renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});
  })().catch(()=>{if(!disposed)setError('Ce modèle ne peut pas être affiché.');cleanup();});
  return()=>{disposed=true;cleanup();};
 },[url,filename]);
 return <div className="ae-3d"><div ref={host} className="ae-3d-scene"/>{error&&<div className="ae-viewer-error"><p>{error}</p><Button asChild variant="outline"><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink/>Ouvrir le fichier</a></Button></div>}<Button className="ae-viewer-full" variant="secondary" size="icon" title="Plein écran" aria-label="Modèle 3D en plein écran" onClick={()=>{void host.current?.parentElement?.requestFullscreen().catch(()=>{});}}><Maximize/></Button></div>;
}
