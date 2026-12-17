import { homeCard } from '../lib/og';
export const GET = async () => new Response(new Uint8Array(await homeCard()), { headers: { 'Content-Type': 'image/jpeg' } });
