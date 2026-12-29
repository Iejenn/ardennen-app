import { useEffect, useState } from 'react'

type ForestLayerConfig = { name: string; spacing: number; height: number; ground: number }

const LAYERS: ForestLayerConfig[] = [
  { name: 'far', spacing: 85, height: 300, ground: 92 },
  { name: 'mid', spacing: 150, height: 310, ground: 66 },
  { name: 'near', spacing: 290, height: 350, ground: 40 },
]

function seededRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function OakTree({ random }: { random: () => number }) {
  const crown = [[-19, -52, 15], [19, -54, 15], [-12, -70, 16], [13, -72, 16], [0, -84, 15], [0, -60, 19]]
    .map(([x, y, radius]) => [x + random() * 6 - 3, y + random() * 6 - 3, radius + random() * 4 - 1])

  return (
    <>
      <path d="M-7 1 Q-3 -8 -3.5 -28 L-15 -46 L-12 -48 L-2 -36 L-1.5 -60 L2 -60 L2.5 -33 L13 -48 L16 -46 L4 -26 Q3.5 -8 8 1Z" fill="var(--forest-trunk)" />
      <g className="forest-crown" style={{ animationDelay: `-${random() * 9}s` }}>
        {crown.map(([x, y, radius], index) => <circle key={index} cx={x} cy={y} r={radius} fill="var(--forest-leaf)" />)}
        {crown.slice(0, 5).map(([x, y, radius], index) => <circle key={index} cx={x - radius * 0.2} cy={y - radius * 0.25} r={radius * 0.55} fill="var(--forest-light)" />)}
      </g>
    </>
  )
}

function FirTree({ random }: { random: () => number }) {
  const baseWidth = 20 + random() * 5
  const tier = (y: number, width: number, height: number) => (
    <g key={y}>
      <path d={`M0 ${y - height} L${width} ${y} Q0 ${y + 6} ${-width} ${y}Z`} fill="var(--forest-leaf)" stroke="var(--forest-leaf)" strokeWidth="3" strokeLinejoin="round" />
      <path d={`M0 ${y - height + 3} L${-width * 0.85} ${y - 1} Q${-width * 0.5} ${y + 1} ${-width * 0.3} ${y + 1}Z`} fill="var(--forest-light)" />
    </g>
  )

  return (
    <>
      <path d="M-4 1 L-2.5 -20 L2.5 -20 L4 1Z" fill="var(--forest-trunk)" />
      <g className="forest-crown" style={{ animationDelay: `-${random() * 9}s` }}>
        {tier(-14, baseWidth, 34)}
        {tier(-34, baseWidth * 0.8, 32)}
        {tier(-54, baseWidth * 0.6, 30)}
        {tier(-72, baseWidth * 0.4, 25)}
      </g>
    </>
  )
}

function groundPath(width: number, height: number, scale: number, layerIndex: number, ground: number) {
  const yAt = (x: number) => height - ground * scale + Math.sin(x / scale / (170 + layerIndex * 60) + layerIndex * 2) * 9 * scale
  let path = `M0 ${height} L0 ${yAt(0)}`
  for (let x = 20; x <= width + 20; x += 20) path += ` L${x} ${yAt(x)}`
  return `${path} L${width + 20} ${height}Z`
}

function ForestLayer({ width, height, config, layerIndex }: { width: number; height: number; config: ForestLayerConfig; layerIndex: number }) {
  const scale = height / 460
  const step = config.spacing * scale
  const trees = []

  for (let index = 0; index * step < width + step; index++) {
    const random = seededRandom(7000 + layerIndex * 331 + index * 17)
    const x = (index + 0.15 + random() * 0.6) * step
    const treeScale = config.height * scale * (0.78 + random() * 0.3) / 100
    const groundY = height - config.ground * scale + Math.sin(x / scale / (170 + layerIndex * 60) + layerIndex * 2) * 9 * scale
    const tree = random() < 0.36 ? <FirTree random={random} /> : <OakTree random={random} />
    trees.push(<g key={index} transform={`translate(${x.toFixed(1)} ${ (groundY + 5 * scale).toFixed(1)}) scale(${treeScale.toFixed(3)})`}>{tree}</g>)
  }

  return (
    <g className={`forest-layer forest-layer--${config.name}`}>
      {trees}
      <path d={groundPath(width, height, scale, layerIndex, config.ground)} fill="var(--forest-ground)" />
      {layerIndex === 2 && <Grass width={width} height={height} scale={scale} />}
    </g>
  )
}

function Grass({ width, height, scale }: { width: number; height: number; scale: number }) {
  const random = seededRandom(7)
  const blades = []
  let x = 20
  let index = 0
  while (x < width) {
    const size = 0.8 + random() * 0.5
    const y = height - (8 + random() * 20) * scale
    blades.push(<path key={index} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${size.toFixed(2)})`} d="M-7 0 Q-7 -7 -10 -10 Q-4 -7 -3 0 Q-2 -9 1 -14 Q2 -7 2 0 Q4 -7 9 -9 Q6 -5 6 0Z" fill="var(--forest-leaf)" />)
    x += 45 + random() * 90
    index++
  }
  return <g aria-hidden="true">{blades}</g>
}

function viewportSize() {
  if (typeof window === 'undefined') return { width: 1200, height: 460 }
  return { width: Math.max(1, window.innerWidth), height: Math.max(1, Math.min(window.innerHeight * 0.7, 460)) }
}

export default function ForestBackdrop() {
  const [size, setSize] = useState(viewportSize)

  useEffect(() => {
    const resize = () => setSize(viewportSize())
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  return (
    <div className="forest-backdrop" aria-hidden="true">
      <div className="forest-floating">
        <svg className="leaf-a" viewBox="0 0 100 100" fill="currentColor"><path d="M14 67 5 58l16-3-7-13 18 2 3-20 15 14 15-24 4 25 24-9-13 24 11 8-20 6 2 19-17-12-13 19-4-21-25 8Z" /><path d="m14 78 69-54" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
        <svg className="acorn-a" viewBox="0 0 100 100" fill="currentColor"><path d="M48 13c-1-8 7-13 16-10-6 2-8 6-7 11 10 1 19 8 22 18H27c3-11 11-18 21-19Z" /><path d="M27 37h52c8 17 1 47-19 59-5 3-10 3-15 0C25 84 19 55 27 37Z" /></svg>
        <svg className="leaf-b" viewBox="0 0 100 100" fill="currentColor"><path d="M12 67C22 30 55 9 91 12 86 48 62 82 25 88l9-22-22 1Z" /><path d="M18 82 78 22M42 57l-4-20m20 1 2 15m-4 23-19-3" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
        <svg className="acorn-b" viewBox="0 0 100 100" fill="currentColor"><path d="M48 13c-1-8 7-13 16-10-6 2-8 6-7 11 10 1 19 8 22 18H27c3-11 11-18 21-19Z" /><path d="M27 37h52c8 17 1 47-19 59-5 3-10 3-15 0C25 84 19 55 27 37Z" /></svg>
        <svg className="leaf-c" viewBox="0 0 100 100" fill="currentColor"><path d="M14 67 5 58l16-3-7-13 18 2 3-20 15 14 15-24 4 25 24-9-13 24 11 8-20 6 2 19-17-12-13 19-4-21-25 8Z" /><path d="m14 78 69-54" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>
      </div>
      <svg className="forest-treeline" viewBox={`0 0 ${size.width} ${size.height}`} preserveAspectRatio="none">
        {LAYERS.map((layer, index) => <ForestLayer key={layer.name} width={size.width} height={size.height} config={layer} layerIndex={index} />)}
      </svg>
    </div>
  )
}
