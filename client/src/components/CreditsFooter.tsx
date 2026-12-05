// The icon credits the Noun Project's CC BY 3.0 license requires, as in the
// prototype's footer. Every icon in the app is listed in credits.json.
import credits from '../assets/icons/credits.json'

const external = { target: '_blank', rel: 'noopener noreferrer' }

export default function CreditsFooter() {
  return (
    <footer className="credits">
      <details>
        <summary>Icon credits</summary>
        <p>
          Icons from the{' '}
          <a href="https://thenounproject.com/" {...external}>
            Noun Project
          </a>
          , licensed{' '}
          <a href="https://creativecommons.org/licenses/by/3.0/" {...external}>
            CC BY 3.0
          </a>
          .
        </p>
        <ul>
          {credits.map((c) => (
            <li key={c.icon_url}>
              <a href={c.icon_url} {...external}>
                {c.icon_title}
              </a>{' '}
              by {c.creator}
            </li>
          ))}
        </ul>
      </details>
    </footer>
  )
}
