// @ts-nocheck Supabase Edge Function runs in Deno.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.116.0';
import { issueAccountCode } from '../_shared/accountCodes.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Cache-Control': 'no-store',
};

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: cors });
  try {
    const token = (request.headers.get('Authorization') || '').match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return Response.json({ error: 'Please sign in again.' }, { status: 401, headers: cors });
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return Response.json({ error: 'Please sign in again.' }, { status: 401, headers: cors });
    const { data: caller } = await admin.from('profiles').select('role,active').eq('id', data.user.id).maybeSingle();
    if (caller?.role !== 'admin' || !caller.active) return Response.json({ error: 'Administrator access required.' }, { status: 403, headers: cors });
    const { userId } = await request.json();
    if (typeof userId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(userId)) {
      return Response.json({ error: 'Choose an account.' }, { status: 400, headers: cors });
    }
    return Response.json({ success: true, ...await issueAccountCode(admin, data.user.id, userId) }, { headers: cors });
  } catch {
    return Response.json({ error: 'Could not issue a reset code. Check that the account is active and try again.' }, { status: 400, headers: cors });
  }
});
