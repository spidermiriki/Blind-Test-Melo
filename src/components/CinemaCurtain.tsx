import { useEffect, useRef, useState } from 'react'
import { Curtain } from './Curtain'
import { FRAGMENT_SHADER, VERTEX_SHADER } from './curtainShader'

const OPEN_DURATION_MS = 2600
// Le rideau est flou par nature : un rendu en résolution réduite suffit et ménage les téléphones.
const RENDER_SCALE = 0.75

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)!
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn(gl.getShaderInfoLog(shader))
    return null
  }
  return shader
}

function easeInOut(x: number) {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

/** Rideau de velours en WebGL ; repli sur le rideau CSS si WebGL n'est pas disponible. */
export function CinemaCurtain({ open }: { open: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const openRef = useRef(open)
  const [fallback, setFallback] = useState(false)

  openRef.current = open

  useEffect(() => {
    const canvas = canvasRef.current!
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false })
    const vs = gl && compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
    const fs = gl && compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
    if (!gl || !vs || !fs) {
      setFallback(true)
      return
    }

    const program = gl.createProgram()!
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    gl.useProgram(program)

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const position = gl.getAttribLocation(program, 'a_pos')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

    const uniform = (name: string) => gl.getUniformLocation(program, name)
    const u = {
      res: uniform('u_res'), scale: uniform('u_scale'), time: uniform('u_time'),
      open: uniform('u_open'), motion: uniform('u_motion'),
    }

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    gl.uniform1f(u.motion, reduceMotion ? 0 : 1)

    const resize = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2) * RENDER_SCALE
      canvas.width = Math.round(window.innerWidth * scale)
      canvas.height = Math.round(window.innerHeight * scale)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(u.res, canvas.width, canvas.height)
      gl.uniform1f(u.scale, scale)
    }
    resize()
    window.addEventListener('resize', resize)

    // Ouverture progressive : on suit la consigne `open` avec une courbe adoucie.
    let progress = openRef.current ? 1 : 0
    let last = performance.now()
    let frame = 0
    const render = (now: number) => {
      const step = (now - last) / OPEN_DURATION_MS
      last = now
      const target = openRef.current ? 1 : 0
      progress = reduceMotion ? target : progress + Math.sign(target - progress) * Math.min(step, Math.abs(target - progress))
      gl.uniform1f(u.open, easeInOut(progress))
      gl.uniform1f(u.time, now / 1000)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      frame = requestAnimationFrame(render)
    }
    frame = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
    }
  }, [])

  if (fallback) return <Curtain open={open} />
  return <canvas ref={canvasRef} className="curtain-canvas" aria-hidden="true" />
}
