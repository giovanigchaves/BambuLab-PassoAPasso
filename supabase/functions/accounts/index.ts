import { createClient } from 'npm:@supabase/supabase-js@2';

const url = Deno.env.get('SUPABASE_URL')!;
const publicKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function reply(body: object, status = 200) {
  return Response.json(body, { status, headers: { ...cors, 'Cache-Control': 'no-store' } });
}

async function hash(code: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply({ error: 'Método inválido.' }, 405);

  try {
    const { action, username: rawName, password, code } = await request.json();
    const username = typeof rawName === 'string' ? rawName.trim().toLowerCase() : '';
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
      return reply({ error: 'Use de 3 a 32 caracteres: letras, números, ponto, hífen ou sublinhado.' }, 400);
    }
    const email = username + '@accounts.example.com';

    if (action === 'create') {
      const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
      if (!token) return reply({ error: 'Acesso restrito ao administrador.' }, 403);
      const { data: { user } } = await admin.auth.getUser(token);
      if (user?.app_metadata.manual_role !== 'master') {
        return reply({ error: 'Acesso restrito ao administrador.' }, 403);
      }

      const activationCode = crypto.randomUUID().replaceAll('-', '');
      const codeHash = await hash(activationCode);
      const { error } = await admin.from('activation_codes').insert({ username, code_hash: codeHash });
      if (error?.code === '23505') {
        const { data: renewed, error: renewError } = await admin.from('activation_codes')
          .update({
            code_hash: codeHash,
            expires_at: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
          })
          .eq('username', username).is('claimed_at', null).select('username').maybeSingle();
        if (renewError) throw renewError;
        if (!renewed) return reply({ error: 'Esse nome de usuário já está em uso.' }, 409);
      } else if (error) {
        throw error;
      }
      return reply({ code: activationCode });
    }

    if (typeof password !== 'string' || password.length < 12 || password.length > 72 ||
        new TextEncoder().encode(password).length > 72) {
      return reply({ error: 'A senha deve ter pelo menos 12 caracteres e até 72 bytes.' }, 400);
    }
    const client = createClient(url, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    if (action === 'activate') {
      const normalizedCode = typeof code === 'string' ? code.trim().toLowerCase() : '';
      if (!/^[0-9a-f]{32}$/.test(normalizedCode)) return reply({ error: 'Código inválido ou expirado.' }, 400);

      const timestamp = new Date().toISOString();
      const { data: claim, error: claimError } = await admin.from('activation_codes')
        .update({ claimed_at: timestamp })
        .eq('username', username).eq('code_hash', await hash(normalizedCode))
        .is('claimed_at', null).gt('expires_at', timestamp).select('username').maybeSingle();
      if (claimError) throw claimError;
      if (!claim) return reply({ error: 'Código inválido, expirado ou já utilizado.' }, 400);

      const result = await admin.auth.admin.createUser({
        email, password, email_confirm: true, app_metadata: { manual_role: 'reader' },
      });
      if (result.error || !result.data.user) {
        await admin.from('activation_codes').update({ claimed_at: null })
          .eq('username', username).eq('claimed_at', timestamp);
        throw result.error ?? new Error('User creation failed');
      }
      const userId = result.data.user.id;
      const { error } = await admin.from('manual_readers').insert({ user_id: userId });
      if (error) {
        const rollback = await admin.auth.admin.deleteUser(userId);
        if (!rollback.error) {
          await admin.from('activation_codes').update({ claimed_at: null })
            .eq('username', username).eq('claimed_at', timestamp);
        }
        throw error;
      }
      return reply({ activated: true });
    }

    if (action === 'login') {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error || !data.session) return reply({ error: 'Usuário ou senha inválidos.' }, 401);
      return reply({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      });
    }
    return reply({ error: 'Operação inválida.' }, 400);
  } catch {
    return reply({ error: 'Não foi possível concluir a operação. Tente novamente.' }, 500);
  }
});
