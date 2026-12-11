import { TEAM_NAMES, type PlayerScore, type TeamScore } from '../lib/game'

/** Les joueurs connectés, rangés par équipe (salle d'attente de l'écran de la salle). */
export function TeamColumns({ players, teamCount }: { players: PlayerScore[]; teamCount: number }) {
  return (
    <div className="team-columns">
      {TEAM_NAMES.slice(0, teamCount).map((name, id) => {
        const members = players.filter((p) => p.online && p.team === id)
        return (
          <div key={id} className={`team-column team-${id}`}>
            <h3>{name} <span className="count">{members.length}</span></h3>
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

/** « 1re », « 2e »… */
export function ordinal(rank: number): string {
  return `${rank}${rank === 1 ? 're' : 'e'}`
}
