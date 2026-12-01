export const APP_NAME = 'Timely'
export const APP_FULL_NAME = 'The Timely'
export const APP_TAGLINE = 'Know where your hours actually go.'
export const APP_DESCRIPTION =
  'Log your day hour by hour, tag what you did, and see where your time is productive, necessary, idle or wasted. Works offline.'
export const APP_VERSION = '2.0.0'
export const GITHUB_URL = 'https://github.com/muhmdusman/timely'

/**
 * Comma separated list of admin emails. Admins see the attendance helper.
 * This is a convenience gate for a client-only tool, not a security boundary.
 */
const adminEmailsEnv = process.env.NEXT_PUBLIC_ADMIN_EMAILS

export const ADMIN_EMAILS = (adminEmailsEnv ? adminEmailsEnv.split(',') : ['amusman9705@gmail.com'])
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean)

export function isAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email) && ADMIN_EMAILS.includes(String(email).toLowerCase())
}

/** Web3Forms access keys are public by design (they are used from the browser). */
export const FEEDBACK_ACCESS_KEY =
  process.env.NEXT_PUBLIC_WEB3FORMS_KEY || '413091d7-34c6-4dda-908a-4b4180b3e381'
