# Blind Test Melo

Blind test en ligne, tous genres (openings d'animés, clips, Disney, répliques de films…), dans une ambiance de salle de cinéma.

- **Écran de la salle** (TV ou ordinateur) : le rideau est fermé pendant l'écoute de l'extrait ; à la révélation, il s'ouvre sur la vidéo, au moment exact de l'extrait.
- **Téléphones des joueurs** : ils rejoignent avec un code à 4 lettres ou un QR code et répondent en QCM ou en tapant la réponse.
- **Espace admin** : création des packs d'extraits à partir de liens YouTube.

## Technique

- React + TypeScript + Vite, hébergé sur Vercel
- Supabase : base de données (packs, extraits), connexion admin et temps réel pour les parties

## Lancer en local

```bash
npm install
cp .env.example .env   # puis renseigner l'URL et la clé « anon public » du projet Supabase
npm run dev
```

## Base de données

1. Dans le tableau de bord Supabase, **SQL Editor** : exécuter les fichiers de `supabase/migrations/` dans l'ordre (`0001_init.sql`, puis `0002_grants.sql`).
2. **Authentication → URL Configuration** : ajouter `http://localhost:5173/**` (et plus tard l'adresse du site en ligne) dans **Redirect URLs**, pour que le lien de connexion envoyé par email ramène sur le site.
3. Se connecter une première fois à l'espace admin du site (`/admin`).
4. Se déclarer admin (une seule fois), dans le SQL Editor :

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'ton.email@exemple.com';
   ```

Tout le monde peut lire les packs publiés ; seuls les admins peuvent créer ou modifier des packs (règles RLS).

## Tests

```bash
npm test
```
