/**
 * Lets the page do what is waiting (a click, a trainer reading, the next picture), then goes on. setTimeout would do that
 * too, but a browser holds each one back for 4 ms, and building the riding world stops for breath dozens of times.
 */
const pipe = new MessageChannel()
const waiting: (() => void)[] = []
pipe.port1.onmessage = () => waiting.shift()?.()

export const breathe = (): Promise<void> =>
  new Promise((go) => {
    waiting.push(go)
    pipe.port2.postMessage(0)
  })
