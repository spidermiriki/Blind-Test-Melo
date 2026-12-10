-- Droits d'accès de base à l'API (les nouveaux projets Supabase ne les donnent plus d'office).
-- Les règles RLS de 0001_init.sql filtrent ensuite ce que chacun voit et modifie :
-- les visiteurs ne lisent que les packs publiés, seuls les admins écrivent.

grant select on public.packs, public.clips to anon, authenticated;
grant insert, update, delete on public.packs, public.clips to authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- La table des admins reste inaccessible via l'API (aucun droit accordé).
