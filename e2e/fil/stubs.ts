import { useQuery } from '@tanstack/react-query';
import { createClient } from '@supabase/supabase-js';
const url='http://127.0.0.1:8103';
export const supabase=createClient(url,'essai-anon',{auth:{persistSession:false,autoRefreshToken:false}});
export const user={id:'00000000-0000-4000-8000-000000000001'};
export const useAuth=()=>({user,roles:['admin'],loading:false});
const absent=new URLSearchParams(window.location.search).has('absent');
export const useCapability=(_cap:string)=>!absent;
export async function initialiser(){const r=await fetch('/__banc/token');const x=await r.json();supabase.auth.getSession=async()=>({data:{session:{access_token:x.access_token,user} as never},error:null});}
