import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
export const releverDemandesLogistique = createServerFn({method:'POST'})
 .middleware([requireSupabaseAuth])
 .handler(async ({context})=>{
  const {releverDepuisCompte}=await import('./releve.server');
  return releverDepuisCompte(context.supabase,context.userId,context.claims);
 });
