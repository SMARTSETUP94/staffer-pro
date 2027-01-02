import { createFileRoute } from '@tanstack/react-router';
import { fichierFil } from '@/lib/fil/routes.server';
export const Route = createFileRoute('/api/public/fil/photo')({server:{handlers:{GET:({request})=>fichierFil(request)}}});
