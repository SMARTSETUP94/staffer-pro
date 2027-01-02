import { createFileRoute } from '@tanstack/react-router';
import { requireCapability } from '@/lib/capability-guard';
import { Fil } from '@/components/fil/Fil';
export const Route=createFileRoute('/_app/affaires/$affaireId/photos-equipe')({beforeLoad:()=>requireCapability('fil.voir'),head:()=>({meta:[{title:'Photos de l’équipe — Setup Paris'},{name:'description',content:'Le fil photo privé de ce chantier.'},{property:'og:title',content:'Photos de l’équipe — Setup Paris'},{property:'og:description',content:'Le fil photo privé de ce chantier.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:PhotosEquipe});
function PhotosEquipe(){const {affaireId}=Route.useParams();return <Fil affaire={affaireId}/>;}
