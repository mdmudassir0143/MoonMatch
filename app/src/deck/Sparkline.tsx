import type { ChartPoint } from '../api/client'
import { memo } from 'react'
import { View } from 'react-native'
import Svg, { Polyline } from 'react-native-svg'
import { colors } from '../theme'

export function sparklinePath(points: ChartPoint[], width: number, height: number) {
  const pad = 3
  if (points.length < 2) {
    const y = height / 2
    return { points: `0,${y} ${width},${y}`, up: true, flat: true }
  }
  const closes = points.map((p) => p.c)
  const min = Math.min(...closes)
  const max = Math.max(...closes)
  const span = max - min || 1
  const step = width / (points.length - 1)
  const pts = closes.map(
    (c, i) => `${(i * step).toFixed(1)},${(pad + (1 - (c - min) / span) * (height - pad * 2)).toFixed(1)}`,
  )
  return { points: pts.join(' '), up: closes[closes.length - 1] >= closes[0], flat: max === min }
}

interface Props {
  points: ChartPoint[]
  width?: number
  height?: number
}

export const Sparkline = memo(function Sparkline({ points, width = 280, height = 56 }: Props) {
  const { points: pts, up } = sparklinePath(points, width, height)
  const placeholder = points.length < 2
  const stroke = placeholder ? colors.border : up ? colors.green : colors.red
  return (
    <View style={{ height, width: '100%' }}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <Polyline
          points={pts}
          fill="none"
          stroke={stroke}
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={placeholder ? '4 6' : undefined}
        />
      </Svg>
    </View>
  )
})
