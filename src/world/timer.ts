/** How long the graphics card itself takes over a frame, where the browser says. Null where it does not. */
interface TimerExt {
  TIME_ELAPSED_EXT: number
  GPU_DISJOINT_EXT: number
}

/** One frame in this many is timed. */
const EVERY = 6

export class GpuTimer {
  /** Smoothed, milliseconds. */
  ms: number | null = null
  private readonly gl: WebGL2RenderingContext
  private readonly ext: TimerExt | null
  private query: WebGLQuery | null = null
  private open = false
  private n = 0

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null
  }

  begin(): void {
    const { gl, ext } = this
    if (!ext) return
    if (this.query) {
      if (!gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return
      const ms = (gl.getQueryParameter(this.query, gl.QUERY_RESULT) as number) / 1e6
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT) && ms > 0) this.ms = this.ms === null ? ms : this.ms + (ms - this.ms) * 0.15
      gl.deleteQuery(this.query)
      this.query = null
    }
    if (this.n++ % EVERY) return
    this.query = gl.createQuery()
    if (!this.query) return
    gl.beginQuery(ext.TIME_ELAPSED_EXT, this.query)
    this.open = true
  }

  end(): void {
    if (!this.open || !this.ext) return
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT)
    this.open = false
  }

  /** The picture changed size or detail: what was measured no longer holds. */
  reset(): void {
    this.ms = null
  }
}
