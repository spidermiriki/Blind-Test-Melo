-- Blind Test Melo : packs d'extraits YouTube.
-- Tout le monde peut lire les packs publiés ; seuls les admins peuvent écrire.

create table public.packs (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 1 and 80),
  description  text not null default '' check (char_length(description) <= 300),
  is_published boolean not null default false,
  created_at   timestamptz not null default now()
);

create table public.clips (
  id               uuid primary key default gen_random_uuid(),
  pack_id          uuid not null references public.packs (id) on delete cascade,
  youtube_id       text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  start_seconds    numeric(8, 2) not null default 0 check (start_seconds >= 0),
  duration_seconds integer not null default 20 check (duration_seconds between 5 and 60),
  category         text not null check (category in ('anime', 'musique', 'disney', 'film', 'serie', 'jeu', 'autre')),
  answer           text not null check (char_length(answer) between 1 and 120),
  accepted_answers text[] not null default '{}',
  position         integer not null default 0,
  created_at       timestamptz not null default now()
);

create index clips_pack_id_position on public.clips (pack_id, position);

-- Les admins sont désignés à la main (voir README), jamais par l'API.
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create function public.is_admin() returns boolean
  language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

alter table public.packs  enable row level security;
alter table public.clips  enable row level security;
alter table public.admins enable row level security;  -- aucune règle : inaccessible via l'API

create policy "packs lisibles si publiés" on public.packs
  for select using (is_published or public.is_admin());

create policy "packs modifiables par les admins" on public.packs
  for all using (public.is_admin()) with check (public.is_admin());

create policy "extraits lisibles si leur pack est publié" on public.clips
  for select using (
    public.is_admin()
    or exists (select 1 from public.packs p where p.id = pack_id and p.is_published)
  );

create policy "extraits modifiables par les admins" on public.clips
  for all using (public.is_admin()) with check (public.is_admin());
