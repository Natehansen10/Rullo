# The card a shared link shows

Dec 29, 2026. Nate asked for a polished card when he shares Rullo by text or on social media, and picked the living card with a second card for ride invites.

| Link | Page | Picture | Video |
|---|---|---|---|
| The app | `index.html` | `public/brand/share-card-3.jpg` | `public/brand/share-card-3.mp4`, 7 s, no sound |
| A ride invite, `/with/#<code>` | `with/index.html` | `public/brand/share-invite-3.jpg` | none |
| A road, `/road/#<code>` (Dec 31, 2026) | `road/index.html` | the app's `share-card-3.jpg`, with its own words | none |

## How it works

- Apps read the `og:` tags in the page and never run its code. They never see what is after a `#` either, so every address inside the app (`#/ride`, `#/welcome`) shows the app's card.
- That is why an invite has a page of its own. It holds the tags and sends the friend on to `#/with/<code>`. The code stays after the `#`, so no server sees it. Older `#/with/<code>` links still work.
- The invite page has no `og:url`: an app that opened that address instead of the link would lose the code.
- Apple's Messages plays an `og:video` file by itself (developer.apple.com, TN3156). Other apps show the picture, or the video with a play button.

## Limits to keep

- Messages: page, picture, video and icon under 10 MB together. The brand goes in `og:site_name`, not the title.
- WhatsApp: picture under 600 KB, description about 80 characters.
- The word fits the middle square of the stills, because some apps cut to one.
- Apps keep a card for days. **A changed picture or video needs a new file name.** The old name then points to the new one in `vercel.json`, so links sent before keep a picture. The `-3` files, with the full moon, are from Jan 2, 2027. In the video night now spreads from the moon: the ring of light that left the rider is gone, because Nate did not like rings around the rider.

## Making them again

`npx vite --port 5199`, then with `f` a folder for the frames:

1. `node scripts/share/shoot.cjs stills f`, then `day` and `night` in place of `stills` (a few minutes). Do not edit `src` while they run.
2. `node scripts/share/pack.cjs f` writes the two pictures and the video into `public/brand`. It needs ffmpeg.

## Not checked

A real phone, and the card in each app. After a deploy, text yourself the link.

## Undo

Revert the pull request. Invites sent with the new address would then stop opening; send a new one.
