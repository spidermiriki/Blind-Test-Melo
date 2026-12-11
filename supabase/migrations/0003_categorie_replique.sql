-- Nouvelle catégorie : « Réplique de film » (la réponse attendue est le titre du film).

alter table public.clips drop constraint if exists clips_category_check;

alter table public.clips add constraint clips_category_check
  check (category in ('anime', 'musique', 'disney', 'film', 'replique', 'serie', 'jeu', 'autre'));
