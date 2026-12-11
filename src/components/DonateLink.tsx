import { Icon } from './Icon'

const DONATION_URL = 'https://ko-fi.com/derouckarredondofranciscohomero'

/** Lien Ko-fi pour soutenir le projet, discret, en bas des écrans. */
export function DonateLink() {
  return (
    <a className="donate" href={DONATION_URL} target="_blank" rel="noopener noreferrer">
      <Icon name="coffee" /> Un ptit don svp ?
    </a>
  )
}
