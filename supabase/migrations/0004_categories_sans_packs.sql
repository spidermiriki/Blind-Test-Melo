-- Fonctionnement simplifié : les extraits sont rangés par catégorie, sans packs.
-- Rien n'est effacé : les extraits existants gardent leur catégorie et deviennent jouables.
-- La table des packs n'est plus utilisée (elle pourra être supprimée plus tard).

alter table public.clips alter column pack_id drop not null;

drop policy if exists "extraits lisibles si leur pack est publié" on public.clips;
create policy "extraits lisibles par tous" on public.clips for select using (true);

create index if not exists clips_category on public.clips (category);
