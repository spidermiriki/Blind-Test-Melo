import { answerKeys, normalize, sameWork } from './answers'
import type { Category, Clip } from './types'

export const OPTION_COUNT = 4

/** Réserve de titres connus, pour compléter le QCM quand les packs choisis n'ont pas assez de réponses. */
export const FALLBACK_TITLES: Record<Category, string[]> = {
  anime: [
    'Naruto', 'One Piece', 'Dragon Ball Z', 'L’Attaque des Titans', 'Death Note', 'My Hero Academia',
    'Demon Slayer', 'Fullmetal Alchemist', 'Hunter x Hunter', 'Jujutsu Kaisen', 'Bleach', 'Tokyo Ghoul',
    'Sailor Moon', 'Cowboy Bebop', 'Neon Genesis Evangelion', 'One Punch Man', 'Chainsaw Man', 'Pokémon',
  ],
  musique: [
    'Bohemian Rhapsody', 'Billie Jean', 'Smells Like Teen Spirit', 'Rolling in the Deep', 'Shape of You',
    'Blinding Lights', 'Thriller', 'Hotel California', 'Uptown Funk', 'Wonderwall', 'Bad Guy', 'Despacito',
    'Get Lucky', 'Alors on danse', 'Dernière danse', 'Papaoutai', 'Formidable', 'Djadja',
  ],
  disney: [
    'Le Roi Lion', 'La Reine des neiges', 'Aladdin', 'La Petite Sirène', 'La Belle et la Bête', 'Mulan',
    'Hercule', 'Raiponce', 'Vaiana', 'Encanto', 'Coco', 'Toy Story', 'Le Livre de la jungle', 'Pocahontas',
    'Tarzan', 'Zootopie', 'Lilo et Stitch', 'Blanche-Neige',
  ],
  dessin: [
    'Bob l’éponge', 'Tom et Jerry', 'Scooby-Doo', 'Les Razmoket', 'Totally Spies', 'Code Lyoko', 'Oggy et les Cafards',
    'Les Looney Tunes', 'Inspecteur Gadget', 'Kim Possible', 'Phinéas et Ferb', 'Les Schtroumpfs', 'Shrek',
    'Kung Fu Panda', 'Moi, moche et méchant', 'Dragons', 'L’Âge de glace', 'Madagascar',
  ],
  film: [
    'Titanic', 'Star Wars', 'Le Seigneur des anneaux', 'Harry Potter', 'Retour vers le futur', 'Jurassic Park',
    'Pulp Fiction', 'Le Parrain', 'Matrix', 'Inception', 'Gladiator', 'Forrest Gump', 'Les Bronzés',
    'Le Dîner de cons', 'Intouchables', 'La Cité de la peur', 'Bienvenue chez les Ch’tis', 'Interstellar',
  ],
  marvel: [
    'Iron Man', 'Thor', 'Captain America', 'Les Gardiens de la Galaxie', 'Black Panther', 'Doctor Strange',
    'Spider-Man', 'X-Men', 'Avengers', 'Captain Marvel', 'Ant-Man', 'Hulk', 'Les 4 Fantastiques', 'Deadpool',
    'Venom', 'Wolverine', 'Shang-Chi', 'Les Éternels',
  ],
  // Pour une réplique, on devine le film : les mauvaises propositions sont des films cultes pour leurs répliques.
  replique: [
    'Les Visiteurs', 'OSS 117', 'Astérix et Obélix : Mission Cléopâtre', 'La Cité de la peur', 'Le Dîner de cons',
    'Les Tontons flingueurs', 'Les Bronzés font du ski', 'Kaamelott : Premier Volet', 'Taxi', 'Le Père Noël est une ordure',
    'Star Wars : L’Empire contre-attaque', 'Terminator', 'Le Parrain', 'Scarface', 'Titanic', 'Le Seigneur des anneaux',
    'Pulp Fiction', 'Fight Club',
  ],
  serie: [
    'Friends', 'Game of Thrones', 'Breaking Bad', 'Stranger Things', 'The Office', 'Kaamelott',
    'Les Simpson', 'La Casa de Papel', 'Prison Break', 'Lost', 'Dr House', 'How I Met Your Mother',
    'The Witcher', 'Squid Game', 'Mercredi', 'Lupin', 'Peaky Blinders', 'Sherlock',
  ],
  emission: [
    'Koh-Lanta', 'Fort Boyard', 'Questions pour un champion', 'Qui veut gagner des millions ?', 'Le Juste Prix',
    'Des chiffres et des lettres', 'Star Academy', 'The Voice', 'Pékin Express', 'Top Chef', 'Le Maillon faible',
    'N’oubliez pas les paroles', 'Motus', 'Intervilles', 'Secret Story', 'Le Bigdil', 'Les Z’amours', 'Slam',
  ],
  jeu: [
    'Super Mario Bros', 'The Legend of Zelda', 'Pokémon Rouge et Bleu', 'Tetris', 'Minecraft', 'Fortnite',
    'Final Fantasy VII', 'Sonic the Hedgehog', 'Halo', 'The Last of Us', 'Undertale', 'Skyrim',
    'League of Legends', 'Street Fighter II', 'Pac-Man', 'Animal Crossing', 'Kingdom Hearts', 'Overwatch',
  ],
  autre: [
    'Le Roi Lion', 'Friends', 'Naruto', 'Titanic', 'Super Mario Bros', 'Bohemian Rhapsody',
    'Star Wars', 'Pokémon', 'La Reine des neiges', 'Game of Thrones', 'Harry Potter', 'Thriller',
  ],
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/** Mélange paresseux : les éléments sortent un par un, sans tout mélanger si l'on s'arrête tôt. */
function* shuffled<T>(items: T[], random: () => number): Generator<T> {
  const result = [...items]
  for (let i = result.length - 1; i >= 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
    yield result[i]
  }
}

/**
 * Regroupe les extraits par œuvre (au moins une réponse acceptée en commun), en un seul passage :
 * les trois openings de JoJo forment un seul groupe.
 */
export function groupByWork(clips: Clip[]): Clip[][] {
  const groups: Clip[][] = []
  const byKey = new Map<string, Clip[]>()
  for (const clip of clips) {
    const keys = answerKeys(clip)
    let group = keys.map((key) => byKey.get(key)).find((g) => g !== undefined)
    if (!group) {
      group = []
      groups.push(group)
    }
    group.push(clip)
    for (const key of keys) if (!byKey.has(key)) byKey.set(key, group)
  }
  return groups
}

/**
 * Prépare le tirage des propositions pour toute une partie : les extraits ne sont regroupés
 * par œuvre qu'une fois par catégorie, et non à chaque manche (sinon la partie met des
 * minutes à se lancer quand la base compte des centaines d'extraits).
 *
 * Les 4 propositions d'un QCM, mélangées : la bonne réponse et 3 mauvaises, prises
 * d'abord dans la même catégorie des packs joués, puis dans les autres extraits,
 * puis dans la réserve de titres connus. Jamais deux propositions équivalentes.
 */
export function optionPicker(pool: Clip[]): (clip: Clip, random?: () => number) => string[] {
  const sameCategory = new Map<Category, Clip[][]>()
  const otherCategories = new Map<Category, Clip[][]>()
  const works = (cache: Map<Category, Clip[][]>, category: Category, keep: (c: Clip) => boolean) => {
    let groups = cache.get(category)
    if (!groups) {
      groups = groupByWork(pool.filter(keep))
      cache.set(category, groups)
    }
    return groups
  }

  return (clip, random = Math.random) => {
    const chosen: { answer: string; accepted_answers: string[] }[] = [clip]
    const asTitle = (title: string) => ({ answer: title, accepted_answers: [] })
    // Une seule proposition par œuvre : pas deux JoJo parmi les 4 réponses. Et chaque œuvre a
    // la même chance d'être proposée, qu'elle ait un extrait ou douze.
    function* oneByWork(groups: Clip[][]) {
      for (const group of shuffled(groups, random)) {
        const others = group.filter((c) => c.id !== clip.id)
        if (others.length > 0) yield others[Math.floor(random() * others.length)]
      }
    }
    function* candidates() {
      yield* oneByWork(works(sameCategory, clip.category, (c) => c.category === clip.category))
      yield* oneByWork(works(otherCategories, clip.category, (c) => c.category !== clip.category))
      for (const title of shuffled(FALLBACK_TITLES[clip.category], random)) yield asTitle(title)
      for (const title of shuffled(FALLBACK_TITLES.autre, random)) yield asTitle(title)
    }

    for (const candidate of candidates()) {
      if (chosen.length === OPTION_COUNT) break
      if (normalize(candidate.answer) && !chosen.some((c) => sameWork(c, candidate))) chosen.push(candidate)
    }
    return shuffle(chosen.map((c) => c.answer), random)
  }
}

/** Les 4 propositions d'un seul QCM (voir optionPicker pour toute une partie). */
export function pickOptions(clip: Clip, pool: Clip[], random: () => number = Math.random): string[] {
  return optionPicker(pool)(clip, random)
}
