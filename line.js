import { handleLine } from '../lib/line.js';
export const config = { runtime: 'edge' };
export default async function handler(req) {
  try { return await handleLine(req, process.env); }
  catch (e) { return new Response(JSON.stringify({ error: e && e.message ? e.message : String(e) }), { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } }); }
}
