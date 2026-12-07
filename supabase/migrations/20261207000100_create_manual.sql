begin;

create table public.manual_readers (
    user_id uuid primary key references auth.users (id) on delete cascade
);

create table public.guides (
    slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    title text not null check (btrim(title) <> ''),
    section text not null,
    summary text not null default '',
    body_markdown text not null,
    source_urls text[] not null default '{}',
    search_document tsvector generated always as (
        setweight(to_tsvector('portuguese'::regconfig, title), 'A') ||
        setweight(to_tsvector('portuguese'::regconfig, section || ' ' || summary), 'B') ||
        setweight(to_tsvector('portuguese'::regconfig, body_markdown), 'C')
    ) stored
);

create index guides_search_idx on public.guides using gin (search_document);

alter table public.manual_readers enable row level security;
alter table public.guides enable row level security;

revoke all on public.manual_readers, public.guides from public, anon, authenticated;
grant select on public.manual_readers, public.guides to authenticated;
grant all on public.manual_readers, public.guides to service_role;

create policy "Readers can see their own access"
on public.manual_readers for select to authenticated
using (user_id = (select auth.uid()));

create policy "Authorized readers can read guides"
on public.guides for select to authenticated
using (exists (select 1 from public.manual_readers where user_id = (select auth.uid())));

insert into storage.buckets (id, name, public)
values ('manual-images', 'manual-images', false);

create policy "Authorized readers can read manual images"
on storage.objects for select to authenticated
using (
    bucket_id = 'manual-images'
    and exists (select 1 from public.manual_readers where user_id = (select auth.uid()))
);

commit;
