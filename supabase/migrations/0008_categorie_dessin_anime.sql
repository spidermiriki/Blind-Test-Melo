-- Nouvelle catégorie : « Dessin animé » (dessins animés et films d'animation hors Disney).

alter table public.clips drop constraint if exists clips_category_check;

alter table public.clips add constraint clips_category_check
  check (category in ('anime', 'musique', 'disney', 'dessin', 'film', 'marvel', 'replique', 'serie', 'emission', 'jeu', 'autre'));
