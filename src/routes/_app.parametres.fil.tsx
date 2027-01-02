import { createFileRoute } from '@tanstack/react-router';
import { requireCapability } from '@/lib/capability-guard';
import { ReglagesFil } from '@/components/fil/ReglagesFil';
export const Route=createFileRoute('/_app/parametres/fil')({beforeLoad:()=>requireCapability('fil.gerer'),head:()=>({meta:[{title:'Réglages du fil — Setup Paris'},{name:'description',content:'Ouverture et accords écrits du fil privé Set Up.'},{property:'og:title',content:'Réglages du fil — Setup Paris'},{property:'og:description',content:'Ouverture et accords écrits du fil privé Set Up.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:ReglagesFil});
