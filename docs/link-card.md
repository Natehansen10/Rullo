# The card a shared link shows

Dec 29, 2026. Nate asked for a polished card when he shares Rullo by text or on social media, and picked the living card with a second card for ride invites.

| Link | Page | Picture | Video |
|---|---|---|---|
| The app | `index.html` | `public/brand/share-card.jpg` | `public/brand/share-card.mp4`, 7 s, no sound |
| A ride invite, `/with/#<code>` | `with/index.html` | `public/brand/share-invite.jpg` | none |
| A road, `/road/#<code>` (Dec 31, 2026) | `road/index.html` | the app's `share-card.jpg`, with its own words | none |

## How it works

- Apps read the `og:` tags in the page and never run its code. They never see what is after a `#` either, so every address inside the app (`#/ride`, `#/welcome`) shows the app's card.
- That is why an invite has a page of its own. It holds the tags and sends the friend on to `#/with/<code>`. The code stays after the `#`, so no server sees it. Older `#/with/<code>` links still work.
- The invite page has no `og:url`: an app that opened that address instead of the link would lose the code.
- Apple's Messages plays an `og:video` file by itself (developer.apple.com, TN3156). Other apps show the picture, or the video with a play button.

## Limits to keep

- Messages: page, picture, video and icon under 10 MB together. The brand goes in `og:site_name`, not the title.
- WhatsApp: picture under 600 KB, description about 80 characters.
- The word fits the middle square of the stills, because some apps cut to one.
- Apps keep a card for days. **A changed picture or video needs a new file name.**

## Making them again

`npx vite --port 5199`, then with `f` a folder for the frames:

1. `node scripts/share/shoot.cjs stills f`, and save the two as JPEG under 600 KB in `public/brand`.
2. `node scripts/share/shoot.cjs day f` and `node scripts/share/shoot.cjs night f` (a few minutes; add `0/2` and `1/2` to split one). Do not edit `src` while they run.
3. `python3 scripts/share/pack.py f`

## Not checked

A real phone, and the card in each app. After a deploy, text yourself the link.

## Undo

Revert the pull request. Invites sent with the new address would then stop opening; send a new one.
