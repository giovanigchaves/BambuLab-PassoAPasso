# BambuLab Passo a Passo

A interface usa React, TypeScript e Vite. O Supabase gerencia a autenticação e o conteúdo privado.

## Rodar a interface

Copie `.env.example` para `.env.local` e preencha a chave publicável do projeto. Execute `npm ci` e `npm run dev`. Para gerar os arquivos estáticos, execute `npm run build`.

## Configurar o acesso no Supabase

1. Aplique as migrações pendentes em ordem. A primeira migração já foi executada no editor SQL deste projeto e precisa ser reconciliada no histórico antes de usar um comando que aplique todas as migrações pendentes.
2. Em **Authentication → Sign In / Providers**, desative o cadastro público e mantenha o provedor Email habilitado. O servidor usa endereços internos sob `accounts.example.com` para mapear os nomes de usuário para o Supabase Auth. O fluxo confirma a conta no servidor e não envia e-mail.
3. Publique a função `accounts`. Ela recebe chamadas de login e ativação sem sessão. O comando de criação de acesso exige um token válido de administrador, verificado dentro da função.
4. Para provisionar o primeiro administrador, crie pelo painel Auth uma conta confirmada no formato `usuario@accounts.example.com`, com uma senha exclusiva de pelo menos 12 caracteres. No editor SQL, substitua o UUID abaixo pelo ID dessa conta:

```sql
begin;
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
    || '{"manual_role":"master"}'::jsonb
where id = '<UUID do administrador>'::uuid;

insert into public.manual_readers (user_id)
values ('<UUID do administrador>'::uuid);
commit;
```

5. Entre na interface com o nome de usuário e a senha. No painel **Usuários**, gere um código para o leitor. Gerar outro para o mesmo nome invalida o código anterior enquanto a conta estiver pendente. O código vale por 48 horas e só pode ser utilizado uma vez.
