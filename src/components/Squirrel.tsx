import { useEffect, useRef } from 'react'

export default function Squirrel() {
  const svgRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    const svgElement = svgRef.current
    if (!svgElement) return
    const svg = svgElement

    const part = (id: string) => svg.querySelector<SVGElement>(`#${id}`)
    const rotate = (id: string, angle: number, x: number, y: number) => {
      part(id)?.setAttribute('transform', `rotate(${angle} ${x} ${y})`)
    }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (reducedMotion.matches) return

    let x = 0
    let direction = 1
    let facing = 1
    let phase = 0
    let walk = 1
    let sit = 0
    let jump = 0
    let previous = 0
    let time = 0
    let pause = 0
    let nextPause = 5 + Math.random() * 4
    let frame = 0

    const setJump = () => {
      if (!jump) jump = 0.001
    }
    const body = part('ek-alles')
    const shadow = part('ek-schaduw')
    const acorn = part('ek-eikel')
    const eye = part('ek-oog')
    const clickable = part('ek-alles')
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        setJump()
      }
    }
    clickable?.addEventListener('click', setJump)
    svg.addEventListener('keydown', onKeyDown)

    function draw(now: number) {
      const dt = Math.min((now - previous) / 1000 || 0, 0.05)
      previous = now
      const width = svg.clientWidth || 150
      const max = Math.max(0, document.documentElement.clientWidth - width)

      time += dt
      if (pause > 0) pause -= dt
      else if ((nextPause -= dt) <= 0) {
        pause = 2.5 + Math.random() * 1.5
        nextPause = 6 + Math.random() * 6
      }
      walk += ((pause > 0 ? 0 : 1) - walk) * Math.min(1, dt * 8)
      sit += ((pause > 0 ? 1 : 0) - sit) * Math.min(1, dt * 7)
      facing += (direction - facing) * Math.min(1, dt * 12)

      const step = 95 * walk * dt
      x += direction * step
      phase += (step / width) * 200 / 64 * Math.PI * 2
      if (x >= max) { x = max; direction = -1 }
      if (x <= 0) { x = 0; direction = 1 }
      if (jump) {
        jump += dt / 0.55
        if (jump >= 1) jump = 0
      }

      const swing = Math.sin(phase) * 27 * walk
      const nibble = Math.sin(time * 22) * sit
      const height = Math.sin(jump * Math.PI) * 55 + Math.abs(Math.cos(phase)) * 3 * walk
      svg.style.transform = `translateX(${x}px) scaleX(${Math.abs(facing) < 0.08 ? 0.08 : facing})`
      body?.setAttribute('transform', `translate(0 ${-height})`)
      shadow?.setAttribute('rx', String(58 - height * 0.4))
      rotate('ek-romp', -20 * sit, 86, 118)
      rotate('ek-staart', Math.sin(phase - 0.8) * 5 * walk + Math.sin(time * 2.2) * 3 + 12 * sit, 78, 112)
      rotate('ek-achter1', swing, 86, 114)
      rotate('ek-achter2', -swing, 88, 114)
      rotate('ek-voor1', -swing - (88 + nibble * 4) * sit, 137, 112)
      rotate('ek-voor2', swing - (92 + nibble * 4) * sit, 132, 112)
      acorn?.setAttribute('opacity', String(Math.max(0, sit * 2 - 1)))
      acorn?.setAttribute('transform', `translate(0 ${nibble * 1.2})`)
      const eyeOpen = time % 3.7 > 3.55 ? 0.1 : 1
      eye?.setAttribute('transform', `translate(0 ${70 * (1 - eyeOpen)}) scale(1 ${eyeOpen})`)
      frame = requestAnimationFrame(draw)
    }

    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      clickable?.removeEventListener('click', setJump)
      svg.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  return (
    <svg
      ref={svgRef} className="squirrel" viewBox="0 0 200 160" role="button" aria-label="Laat de eekhoorn springen" tabIndex={0}
      // Aantikken geeft geen focus, dus ook geen rand eromheen; met het toetsenbord blijft die rand wel
      onMouseDown={(event) => event.preventDefault()}
    >
      <ellipse id="ek-schaduw" cx="106" cy="153" rx="58" ry="5" fill="#000" opacity=".14" />
      <g id="ek-alles" className="squirrel-touch">
        <g id="ek-achter2"><path d="M80 112 L78 142 Q78 150 86 150 L97 150 Q98 143 89 142 L96 114Z" fill="#8f4519" /></g>
        <g id="ek-romp">
          <g id="ek-voor2"><path d="M126 112 L129 143 Q129 150 135 150 L144 150 Q145 144 137 142 L138 112Z" fill="#8f4519" /></g>
          <g id="ek-staart">
            <path d="M80 122 C38 132 10 102 16 62 C20 28 50 8 72 22 C90 34 84 60 65 57 C58 74 66 90 90 98Z" fill="#b85a20" />
            <path d="M70 112 C42 112 26 92 30 64 C33 42 50 27 64 32" fill="none" stroke="#e08a45" strokeWidth="8" strokeLinecap="round" />
          </g>
          <path d="M66 114 C64 88 88 78 110 82 C124 84 132 74 142 74 L156 98 C152 122 134 132 108 132 C84 133 67 130 66 114Z" fill="#c9682a" />
          <path d="M152 98 C150 120 132 131 106 131 C120 122 134 116 140 98Z" fill="#fbe6cc" />
          <path d="M140 58 L137 34 Q148 40 152 56Z" fill="#8f4519" />
          <path d="M133 80 C130 60 144 50 158 53 C170 56 176 68 183 76 C187 82 182 90 174 92 C158 98 136 96 133 80Z" fill="#c9682a" />
          <path d="M183 78 C186 83 181 90 174 92 C165 95 156 95 150 92 C156 82 170 84 183 78Z" fill="#fbe6cc" />
          <path d="M146 60 L148 32 Q162 42 161 58Z" fill="#c9682a" />
          <path d="M151 56 L152 41 Q158 47 157 56Z" fill="#f0b58a" />
          <ellipse cx="183" cy="77" rx="4" ry="3.4" fill="#3a2015" />
          <g id="ek-oog"><circle cx="163" cy="70" r="4.6" fill="#2a1710" /><circle cx="164.6" cy="68.3" r="1.5" fill="#fff" /></g>
          <path d="M179 87 Q174 89 170 86" fill="none" stroke="#7a3c18" strokeWidth="1.6" strokeLinecap="round" />
          <g id="ek-eikel" opacity="0">
            <path d="M173 98 Q174 113 181 115 Q188 112 188 98Z" fill="#d9a441" />
            <path d="M171 99 Q172 90 181 90 Q190 90 190 99Z" fill="#6f4a26" />
          </g>
          <g id="ek-voor1"><path d="M130 110 L134 143 Q134 150 140 150 L149 150 Q150 144 142 142 L145 110 Q137 102 130 110Z" fill="#b85a20" /></g>
        </g>
        <g id="ek-achter1"><path d="M70 112 C72 98 98 98 101 114 C102 126 92 132 88 141 L99 143 Q102 150 95 150 L80 150 Q75 149 77 141 C78 132 69 126 70 112Z" fill="#b85a20" /></g>
      </g>
    </svg>
  )
}
