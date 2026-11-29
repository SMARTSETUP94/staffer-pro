import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { lirePlanningSimpleAvec } from "./planning-simple.server";

export const lirePlanningSimple=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async({context})=>lirePlanningSimpleAvec(context.supabase));
export type PlanningSimpleData=Awaited<ReturnType<typeof lirePlanningSimple>>;
