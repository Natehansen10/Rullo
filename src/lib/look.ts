/** MOCKUP ONLY: which of the two directions to draw, from ?look=road or ?look=studio. Goes away once Nate picks. */
const v = new URLSearchParams(window.location.search).get('look')
export const LOOK: 'road' | 'studio' | null = v === 'road' || v === 'studio' ? v : null
if (LOOK) {
  document.documentElement.dataset.look = LOOK
}
