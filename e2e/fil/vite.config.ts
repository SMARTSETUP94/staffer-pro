import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'node:path';
const root=resolve('e2e/fil');const stub=resolve(root,'stubs.ts');
export default defineConfig({root,plugins:[react(),tailwindcss()],resolve:{alias:[{find:'@/hooks/use-capability',replacement:stub},{find:'@/lib/auth-context',replacement:stub},{find:'@/integrations/supabase/client',replacement:stub},{find:'@',replacement:resolve('src')}]},server:{host:'127.0.0.1',port:8103,strictPort:true,fs:{allow:[resolve('.')]},proxy:{'/rest': 'http://127.0.0.1:8102','/__banc':'http://127.0.0.1:8102','/api':'http://127.0.0.1:8102','/auth':'http://127.0.0.1:8102'}}});
