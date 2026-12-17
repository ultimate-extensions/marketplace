import type { APIRoute } from 'astro';
import { everything, badgeOf } from '../../lib/data';
import { extCard } from '../../lib/og';
export const getStaticPaths = () => everything.map((e) => ({ params: { id: e.id }, props: { e } }));
export const GET: APIRoute = async ({ props }) => {
  const b = badgeOf(props.e);
  const jpg = await extCard(props.e, { ok: b.tone === 'ok', label: b.label });
  return new Response(new Uint8Array(jpg), { headers: { 'Content-Type': 'image/jpeg' } });
};
