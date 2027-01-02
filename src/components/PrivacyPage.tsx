import type { ReactNode } from 'react'
import { PRIVACY_CONTACT } from '../config'
import { profileHref } from '../hooks/useRoute'
import { Button } from './Button'

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-t border-line px-6 py-4 first:border-t-0">
      <h2 className="font-semibold text-fg">{title}</h2>
      {children}
    </section>
  )
}

const Item = ({ children }: { children: ReactNode }) => <li className="text-fg-muted">{children}</li>

/**
 * What a Rullo account keeps, where, and who can see it. Plain words, kept in
 * step with what the app does (docs/accounts.md). Opened from the Account
 * section; not a tab.
 */
export function PrivacyPage({ onBack }: { onBack: () => void }) {
  const contact = PRIVACY_CONTACT.trim()
  const contactLink = contact.includes('@') ? `mailto:${contact}` : contact.startsWith('https://') ? contact : null
  return (
    <div className="flex max-w-3xl flex-col items-start gap-6">
      <Button onClick={onBack}>Back</Button>
      <div className="flex flex-col gap-1">
        <h1 className="text-title font-semibold text-fg">Privacy</h1>
        <p className="text-fg-muted">What Rullo keeps when you make an account, and what it never does. Riding needs a free account. Only what you choose to share goes to anyone else.</p>
      </div>
      <div className="w-full rounded-lg border border-line bg-surface">
        <Part title="Before you sign in">
          <ul className="flex list-disc flex-col gap-1 pl-5">
            <Item>Rides, courses, workouts and settings made here before you had an account are saved in this browser only. They go into your account the first time you sign in.</Item>
            <Item>The demo ride is not kept: it is thrown away each time.</Item>
          </ul>
        </Part>
        <Part title="With an account">
          <ul className="flex list-disc flex-col gap-1 pl-5">
            <Item>Your email address and password, to sign you in. The password is kept only as a one-way hash by Rullo's account service (Supabase): nobody can read it back, Rullo included.</Item>
            <Item>Your finished rides: power, cadence, speed, distance, heart rate and course position for each second, and the ride's name and start time.</Item>
            <Item>The courses and workouts you imported or built, your profile (name, weight, bike weight, riding position, FTP and its history; your picture, the line about you, where you ride, and how your rider looks: face, skin, hair, build, kit and bike), your training plan (the race, its date and the time you have each day) and your app settings.</Item>
            <Item>If you use a photo as your picture, a small square cut from it. The rest of the photo, and where it was taken, never leaves your computer.</Item>
            <Item>If you connect Strava, the permission it gives Rullo to upload, and your name and athlete number there. The permission is kept on the server and never sent to a browser.</Item>
          </ul>
        </Part>
        <Part title="If you connect Strava">
          <ul className="flex list-disc flex-col gap-1 pl-5">
            <Item>You approve it on Strava's own page. Strava then gives Rullo permission to upload, and your name and athlete number. Rullo reads nothing else.</Item>
            <Item>
              When you press Post to Strava, or when a ride ends if you let every ride post itself, Rullo sends Strava the ride: the name and note you gave it, its start time, and power, cadence, speed, distance, elevation, calories and, with a sensor, heart rate. Strava
              keeps it under{' '}
              <a className="ww-link" href="https://www.strava.com/legal/privacy" target="_blank" rel="noopener noreferrer">
                its own privacy policy
              </a>
              .
            </Item>
            <Item>Strava may collect data about how Rullo and its riders use Strava's service, and may use it for any business purpose, inside or outside Strava.</Item>
            <Item>
              To stop, press Disconnect under{' '}
              <a className="ww-link" href={profileHref('data')}>
                Profile, Data and connections
              </a>
              , or remove Rullo in{' '}
              <a className="ww-link" href="https://www.strava.com/settings/apps" target="_blank" rel="noopener noreferrer">
                your Strava settings
              </a>
              . Rullo then deletes the permission, your name and your athlete number from its servers. Rides already on Strava stay there until you delete them there.
            </Item>
          </ul>
        </Part>
        <Part title="Using your phone as a remote">
          <p className="text-fg-muted">
            While a phone is connected, your computer sends it your power, cadence, FTP, target and workout interval about once a second, through
            Supabase. The code on your screen is the key: anyone who has it can control your ride, and New code shuts them out. None of it is stored, and
            your heart rate, weight, name and email are never sent.
          </p>
        </Part>
        <Part title="Riding with a friend">
          <ul className="flex list-disc flex-col gap-1 pl-5">
            <Item>
              While you ride together, your friend's browser gets the name you typed, your picture, how your rider and bike look, the road and workout, and about once a second your place on the road,
              speed, power, cadence and FTP. Never your heart rate, weight, email, the line about you or where you ride.
            </Item>
            <Item>It passes through Supabase and is not stored there by Rullo. It stops when either of you leaves or ends the ride.</Item>
            <Item>Anyone who has the link can open that ride, so send it only to the person you ride with. Every invite has a new link.</Item>
          </ul>
        </Part>
        <Part title="Planning a road, and the real land around it">
          <ul className="flex list-disc flex-col gap-1 pl-5">
            <Item>
              The map services below answer your browser directly, so each sees your internet address and what you ask for. None of them gets your name, your email or
              your rides.
            </Item>
            <Item>A ride you type is read on your device. The name of the place in it, or a place you search for, goes to Nominatim, the search of OpenStreetMap, when you press Enter or Find it.</Item>
            <Item>The places you tap go to a route finder run by FOSSGIS, a German OpenStreetMap group, to find the road between them.</Item>
            <Item>The piece of the map you look at comes from OpenFreeMap, and how high the ground is from a public set on Amazon's servers.</Item>
            <Item>Start where I am, and a ride typed "from here", ask your browser where you are, only then. That place starts your road, so it goes to the services above, and nowhere else.</Item>
            <Item>Riding an imported or planned course asks Amazon's servers for the ground around that road, so the mountains are the real ones.</Item>
            <Item>A road you save is kept like any other course.</Item>
            <Item>
              Send it puts the whole road, its name and your rider name inside the link itself. Rullo stores none of it. Anyone with the link can see the road, so one that starts at your
              door shows where that is.
            </Item>
          </ul>
        </Part>
        <Part title="Where it is kept">
          <p className="text-fg-muted">
            In Rullo's database and file storage at Supabase, a hosting service, in the United States. It is sent over an encrypted connection. Each
            person's data can be read only with their own sign-in: the database refuses everyone else's.
          </p>
        </Part>
        <Part title="What Rullo never does">
          <ul className="flex list-disc flex-col gap-1 pl-5">
            <Item>Sell or share your data, or show ads.</Item>
            <Item>Read anything from your Strava account, or use Strava data for AI.</Item>
            <Item>Show your rides to other people. There are no public profiles. Only a friend you ride with sees your name, picture and numbers, while you ride.</Item>
          </ul>
        </Part>
        <Part title="Deleting your data">
          <p className="text-fg-muted">
            Delete account, under{' '}
            <a className="ww-link" href={profileHref('account')}>
              Profile, Account
            </a>
            , deletes your account and every ride, file and setting in it from Rullo's servers, at once and for good. What is saved in your browser
            stays there until you delete it or clear the site's data. The app tells you when it is done.
          </p>
          <p className="text-fg-muted">
            You can also write to the address below to ask for a copy of your data, or to have it deleted. It is deleted within 30 days, and you get a reply that
            says so.
          </p>
        </Part>
        <Part title="Help and questions">
          <p className="text-fg-muted">
            {contact ? (
              <>
                Write to{' '}
                {contactLink ? (
                  <a className="ww-link" href={contactLink}>
                    {contact}
                  </a>
                ) : (
                  contact
                )}{' '}
                for help with Rullo, or about your account or your data. Strava does not provide support for Rullo.
              </>
            ) : (
              'Ask the person who runs this copy of Rullo for help, or about your account or your data.'
            )}
          </p>
        </Part>
      </div>
      <p className="font-mono text-mono text-fg-subtle">Last changed December 31, 2026</p>
    </div>
  )
}
