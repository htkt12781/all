import { handleScan } from '../lib/scan.js';
export const config = { runtime: 'edge' };
export default async function handler(req) {
  try { return await handleScan(req, process.env); }
  catch (e) { return new Response(JSON.stringify({ error: e && e.message ? e.message : String(e) }), { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } }); }
}
