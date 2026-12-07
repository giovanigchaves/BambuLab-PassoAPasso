import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient, FunctionsHttpError } from '@supabase/supabase-js';
import type { Session } from '@supabase/supabase-js';
import './styles.css';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabase = url && key ? createClient(url, key, { auth: { detectSessionInUrl: false } }) : null;

async function account(client: NonNullable<typeof supabase>, body: object) {
  const { data, error } = await client.functions.invoke('accounts', { body });
  if (error instanceof FunctionsHttpError) {
    const payload = await error.context.json().catch(() => ({}));
    throw new Error(payload.error ?? 'Não foi possível concluir a operação.');
  }
  if (error) throw new Error('A conexão com o serviço de acesso falhou.');
  return data;
}

function App({ client }: { client: NonNullable<typeof supabase> }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [mode, setMode] = useState<'login' | 'activate'>('login');
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const [issuedCode, setIssuedCode] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, [client]);

  async function submit(event: FormEvent<HTMLFormElement>, action: 'login' | 'activate' | 'create') {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setPending(true);
    setFailure('');
    setNotice('');
    setIssuedCode('');
    try {
      if (action === 'activate' && fields.get('password') !== fields.get('confirm')) {
        throw new Error('As senhas precisam ser iguais.');
      }
      const result = await account(client, {
        action,
        username: fields.get('username'),
        password: fields.get('password'),
        code: fields.get('code'),
      });
      if (action === 'login') {
        const { error } = await client.auth.setSession(result);
        if (error) throw new Error('Não foi possível iniciar a sessão.');
      } else if (action === 'activate') {
        setMode('login');
        setNotice('Senha definida. Agora você pode entrar.');
      } else {
        setIssuedCode(result.code);
      }
      form.reset();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'Não foi possível concluir a operação.');
    } finally {
      setPending(false);
    }
  }

  function switchMode(next: typeof mode) {
    setMode(next);
    setFailure('');
    setNotice('');
  }

  if (session === undefined) return <p role="status">Carregando…</p>;

  if (session) {
    const master = session.user.app_metadata.manual_role === 'master';
    return (
      <section className="card">
        <header className="page-header">
          <h1>{master ? 'Usuários' : 'Seu manual'}</h1>
          <button className="quiet" onClick={async () => {
            const { error } = await client.auth.signOut();
            if (error) {
              setFailure('Não foi possível sair.');
              return;
            }
            setIssuedCode('');
            setFailure('');
          }}>Sair</button>
        </header>
        {master ? <>
          <p>Crie um acesso e entregue o código de ativação ao leitor.</p>
          <form onSubmit={(event) => submit(event, 'create')}>
            <label>Nome de usuário<input name="username" required minLength={3} maxLength={32} /></label>
            <button disabled={pending}>Gerar código</button>
          </form>
          {issuedCode && <div className="code" role="status">
            <strong>Código de primeiro acesso</strong>
            <input aria-label="Código de primeiro acesso" value={issuedCode} readOnly onFocus={(event) => event.currentTarget.select()} />
            <small>Válido por 48 horas e exibido apenas agora.</small>
          </div>}
        </> : <p>Seu acesso está ativo. Os guias serão disponibilizados aqui.</p>}
        {failure && <p role="alert" className="error">{failure}</p>}
      </section>
    );
  }

  return (
    <section className="card">
      <nav aria-label="Acesso">
        <button aria-pressed={mode === 'login'} disabled={pending} onClick={() => switchMode('login')}>Entrar</button>
        <button aria-pressed={mode === 'activate'} disabled={pending} onClick={() => switchMode('activate')}>Primeiro acesso</button>
      </nav>
      <h1>{mode === 'login' ? 'Entre no manual' : 'Ative seu acesso'}</h1>
      <p>{mode === 'login' ? 'Acesse o manual visual do Bambu Studio.' : 'Use o código entregue pelo administrador e escolha sua senha.'}</p>
      {notice && <p role="status">{notice}</p>}
      <form key={mode} onSubmit={(event) => submit(event, mode)}>
        <label>Nome de usuário<input name="username" autoComplete="username" autoCapitalize="none" required minLength={3} maxLength={32} /></label>
        {mode === 'activate' && <label>Código de ativação<input name="code" autoComplete="off" spellCheck={false} required maxLength={32} /></label>}
        <label>Senha<input name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={12} maxLength={72} /></label>
        {mode === 'activate' && <label>Confirme sua senha<input name="confirm" type="password" autoComplete="new-password" required /></label>}
        <button disabled={pending}>{pending ? 'Aguarde…' : mode === 'login' ? 'Entrar' : 'Definir senha'}</button>
      </form>
      {failure && <p role="alert" className="error">{failure}</p>}
    </section>
  );
}

createRoot(document.getElementById('root')!).render(
  <main className="layout">
    <header className="brand"><span aria-hidden="true">▰</span> BambuLab Passo a Passo</header>
    {supabase ? <App client={supabase} /> : <section className="card"><h1>Configuração pendente</h1><p>Configure a URL e a chave pública do Supabase para habilitar o acesso.</p></section>}
  </main>,
);
