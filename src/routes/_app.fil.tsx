import { createFileRoute } from '@tanstack/react-router';
import { requireCapability } from '@/lib/capability-guard';
import { Fil } from '@/components/fil/Fil';
export const Route=createFileRoute('/_app/fil')({beforeLoad:()=>requireCapability('fil.voir'),head:()=>({meta:[{title:'Le fil — Setup Paris'},{name:'description',content:'Les photos privées de l’équipe, chantier par chantier.'},{property:'og:title',content:'Le fil — Setup Paris'},{property:'og:description',content:'Les photos privées de l’équipe, chantier par chantier.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:()=> <Fil/>});
