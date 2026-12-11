# Blind Test Melo

Blind test en ligne, tous genres (openings d'animés, clips, Disney, répliques de films…), dans une ambiance de salle de cinéma.

- **Écran de la salle** (TV ou ordinateur) : le rideau est fermé pendant l'écoute de l'extrait ; à la révélation, il s'ouvre sur la vidéo, au moment exact de l'extrait.
- **Téléphones des joueurs** : ils rejoignent avec un code à 4 lettres ou un QR code et répondent en QCM ou en tapant la réponse.
- **Espace admin** : ajout d'extraits à partir de liens YouTube, rangés par catégorie (Animé, Musique, Disney, Film, Réplique de film, Série, Jeu vidéo, Autre).

## Technique

- React + TypeScript + Vite, hébergé sur Vercel
- Supabase : base de données (extraits), connexion admin et temps réel pour les parties

## Lancer en local

```bash
npm install
cp .env.example .env   # puis renseigner l'URL et la clé « anon public » du projet Supabase
npm run dev
```

## Base de données

1. Dans le tableau de bord Supabase, **SQL Editor** : exécuter les fichiers de `supabase/migrations/` dans l'ordre de leur numéro (`0001_…`, `0002_…`, `0003_…`…).
2. **Authentication → Users → Add user → Create new user** : créer son compte avec email et mot de passe, en cochant **Auto Confirm User** (aucun email n'est envoyé).
3. Se déclarer admin (une seule fois), dans le SQL Editor :

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'ton.email@exemple.com';
   ```

4. Se connecter sur `/admin` avec cet email et ce mot de passe.

Tout le monde peut lire les extraits ; seuls les admins peuvent en ajouter, modifier ou supprimer (règles RLS).

## Jouer

1. Sur l'écran de la salle (TV, ordinateur) : **Lancer une partie**, choisir une ou plusieurs catégories, le mode (QCM ou réponse libre) et le nombre de manches, puis **Ouvrir la salle**.
2. Les joueurs scannent le QR code ou entrent le code à 4 lettres sur la page d'accueil, depuis leur téléphone.
3. **Lancer la séance** : à chaque manche, l'extrait se joue rideau fermé, les joueurs répondent sur leur téléphone, puis le rideau s'ouvre sur la vidéo.

Pendant qu'on devine, la catégorie est annoncée (« Quel film ? », « Quelle chanson ? »…) : un même morceau peut être une chanson ou la musique d'un film.

## Mise en ligne (Vercel)

Le projet Vercel est relié au dépôt GitHub : chaque fusion dans `main` met le site à jour.
Variables à définir dans Vercel : `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (clé publique « publishable »).

## Tests

```bash
npm test
```
