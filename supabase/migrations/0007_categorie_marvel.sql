-- Nouvelle catégorie : « Marvel » (films et séries tirés des comics Marvel).

alter table public.clips drop constraint if exists clips_category_check;

alter table public.clips add constraint clips_category_check
  check (category in ('anime', 'musique', 'disney', 'film', 'marvel', 'replique', 'serie', 'emission', 'jeu', 'autre'));
