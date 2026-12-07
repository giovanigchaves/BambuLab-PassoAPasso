begin;

create table public.activation_codes (
    username text primary key check (username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
    code_hash text not null,
    expires_at timestamptz not null default (now() + interval '48 hours'),
    claimed_at timestamptz
);

alter table public.activation_codes enable row level security;
revoke all on public.activation_codes from public, anon, authenticated;
grant all on public.activation_codes to service_role;

commit;
