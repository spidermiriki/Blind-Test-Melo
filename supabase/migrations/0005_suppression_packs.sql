-- Fin des packs : les extraits sont rangés uniquement par catégorie (voir 0004).
-- Les extraits ne sont pas touchés ; seuls disparaissent la table des packs
-- et les deux colonnes qui servaient à ranger les extraits dans un pack.

alter table public.clips drop column if exists pack_id;
alter table public.clips drop column if exists position;

drop table if exists public.packs;
