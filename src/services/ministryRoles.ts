import { supabase } from '../supabase';

/** Ministry roles are labels the admin keeps (Pastor, Preacher, Worship team...). They never grant access. */
export interface MinistryRole { id: string; name: string; sort_order: number }

const friendly = (message: string) => /does not exist|schema cache/i.test(message)
  ? 'Roles need the latest database update. Ask the developer to apply it.'
  : message;

export async function fetchMinistryRoles(): Promise<MinistryRole[]> {
  const { data, error } = await supabase.from('ministry_roles').select('id,name,sort_order').order('sort_order').order('name');
  if (error) throw new Error(friendly(error.message));
  return data || [];
}

/** Every person's role ids, keyed by profile id. */
export async function fetchProfileRoleMap(): Promise<Record<string, string[]>> {
  const { data, error } = await supabase.from('profile_ministry_roles').select('profile_id,role_id');
  if (error) throw new Error(friendly(error.message));
  const map: Record<string, string[]> = {};
  for (const row of data || []) (map[row.profile_id] ||= []).push(row.role_id);
  return map;
}

export async function saveMinistryRole(id: string | null, name: string, sortOrder?: number): Promise<void> {
  const clean = name.trim();
  if (!clean) throw new Error('Enter a role name.');
  const { error } = id
    ? await supabase.from('ministry_roles').update({ name: clean }).eq('id', id)
    : await supabase.from('ministry_roles').insert({ name: clean, sort_order: sortOrder ?? 100 });
  if (error) throw new Error(/duplicate|unique/i.test(error.message) ? 'That role already exists.' : friendly(error.message));
}

export async function deleteMinistryRole(id: string): Promise<void> {
  const { error } = await supabase.from('ministry_roles').delete().eq('id', id);
  if (error) throw new Error(friendly(error.message));
}

export async function setProfileRoles(profileId: string, roleIds: string[]): Promise<void> {
  const { error } = await supabase.rpc('set_profile_ministry_roles', { target: profileId, role_ids: roleIds });
  if (error) throw new Error(friendly(error.message));
}
