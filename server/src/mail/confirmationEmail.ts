// The sign-up confirmation email. Its only inputs are the recipient and the
// link, so nothing else from the sign-up form reaches the mail provider. The
// link is the site address plus a base64url token, so it needs no escaping in
// the HTML body.
import type { MailMessage } from './mailer.js'

const CONFIRMATION_SUBJECT = 'Confirm your email for Exquisite Chorus'

export function confirmationEmail(to: string, link: string): MailMessage {
  const text = [
    'Welcome to Exquisite Chorus!',
    '',
    'Open this link to confirm your email address, then enter your password:',
    link,
    '',
    'The link expires in 24 hours.',
    '',
    'If you didn’t sign up for Exquisite Chorus, you can ignore this email.',
  ].join('\n')
  const html = [
    '<p>Welcome to Exquisite Chorus!</p>',
    '<p>Open this link to confirm your email address, then enter your password:</p>',
    `<p><a href="${link}">${link}</a></p>`,
    '<p>The link expires in 24 hours.</p>',
    '<p>If you didn’t sign up for Exquisite Chorus, you can ignore this email.</p>',
  ].join('\n')
  return { to, subject: CONFIRMATION_SUBJECT, text, html }
}
