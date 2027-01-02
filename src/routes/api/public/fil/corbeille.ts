import { createFileRoute } from '@tanstack/react-router';
import { corbeilleFil } from '@/lib/fil/routes.server';
export const Route = createFileRoute('/api/public/fil/corbeille')({server:{handlers:{POST:({request})=>corbeilleFil(request)}}});
