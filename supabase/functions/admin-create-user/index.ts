// @ts-nocheck Supabase Edge Function runs in Deno, outside the Vite TypeScript runtime.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.116.0';
import { issueAccountCode, randomAccountSecret } from '../_shared/accountCodes.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Cache-Control': 'no-store',
};

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: caller } = await admin.auth.getUser(token);
    if (!caller.user) throw new Error('Not signed in.');
    const { data: callerProfile } = await admin.from('profiles').select('role, active').eq('id', caller.user.id).maybeSingle();
    if (!callerProfile?.active || callerProfile.role !== 'admin') throw new Error('Administrator access required.');
    const body = await request.json();
    const username = String(body.username || '').trim().toLowerCase();
    if (body.password) throw new Error('Update QNLBC to create accounts with a setup code.');
    const directoryMemberId = String(body.directoryMemberId || '').trim();
    // Accounts are independent; validate a directory identity only when supplied.
    let displayName = String(body.displayName || username).trim();
    if (directoryMemberId) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(directoryMemberId)) throw new Error('Choose a church directory person.');
      const { data: person, error: personError } = await admin.from('directory_members').select('id,name,active').eq('id', directoryMemberId).maybeSingle();
      if (personError || !person?.active) throw new Error('Choose an active church directory person.');
      displayName = person.name;
    }
    if (!displayName || displayName.length > 160) throw new Error('Name must contain 1–160 characters.');
    if (!/^[a-z0-9_.-]{3,40}$/.test(username)) throw new Error('Username must be 3–40 letters, numbers, dots, dashes, or underscores.');
    const { data, error } = await admin.auth.admin.createUser({
      email: `${username}@qnlbc.local`,
      password: randomAccountSecret(32),
      email_confirm: true,
      user_metadata: { username, display_name: displayName },
      app_metadata: directoryMemberId ? { directory_member_id: directoryMemberId } : {},
    });
    if (error || !data.user) throw error || new Error('Could not create account.');
    const access = await issueAccountCode(admin, caller.user.id, data.user.id).catch(() => null);
    return Response.json({ id: data.user.id, access }, { headers: cors });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Could not create account.' }, { status: 400, headers: cors });
  }
});

