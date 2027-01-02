import { createFileRoute } from '@tanstack/react-router';
import { recevoirFil } from '@/lib/fil/routes.server';
export const Route = createFileRoute('/api/public/fil/envoi')({server:{handlers:{POST:({request})=>recevoirFil(request)}}});
