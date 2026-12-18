import type { PlayerScore, TeamScore } from '../lib/game'

/** Nom d'une équipe (celui qu'elle a choisi, sinon celui de sa couleur). */
export function teamName(teams: TeamScore[] | null | undefined, id: number | null | undefined): string {
  return teams?.find((t) => t.id === id)?.name ?? ''
}

/** Les joueurs connectés, rangés par équipe (salle d'attente de l'écran de la salle). */
export function TeamColumns({ players, teams }: { players: PlayerScore[]; teams: TeamScore[] }) {
  return (
    <div className="team-columns">
      {[...teams].sort((a, b) => a.id - b.id).map((team) => {
        const members = players.filter((p) => p.online && p.team === team.id)
        return (
          <div key={team.id} className={`team-column team-${team.id}`}>
            <h3>{team.name} <span className="count">{members.length}</span></h3>
            <ul className="player-chips">
              {members.map((p) => <li key={p.id}>{p.name}</li>)}
            </ul>
          </div>
        )
      })}
    </div>
  )
}

/** Le score de chaque équipe qui a des joueurs (moyenne de ses membres), de la meilleure à la moins bonne. */
export function TeamScores({ teams, mine }: { teams: TeamScore[]; mine?: number | null }) {
  return (
    <ol className="team-scores">
      {teams.filter((team) => team.members > 0).map((team) => (
        <li key={team.id} className={`team-${team.id}${team.id === mine ? ' team-mine' : ''}`}>
          <span>{team.name}</span>
          <strong>{team.score}</strong>
        </li>
      ))}
    </ol>
  )
}

/** Couleur d'une place au classement : or, argent, bronze, puis rouge grisé. */
export function rankClass(rank: number): string {
  return rank === 1 ? 'rank-gold' : rank === 2 ? 'rank-silver' : rank === 3 ? 'rank-bronze' : 'rank-rest'
}

/** « 1re », « 2e »… */
export function ordinal(rank: number): string {
  return `${rank}${rank === 1 ? 're' : 'e'}`
}
