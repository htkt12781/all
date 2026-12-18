import { handleOrders } from '../lib/orders.js';
export const config = { runtime: 'edge' };
export default async function handler(req) {
  try { return await handleOrders(req, process.env); }
  catch (e) { return new Response(JSON.stringify({ error: e && e.message ? e.message : String(e) }), { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } }); }
}
