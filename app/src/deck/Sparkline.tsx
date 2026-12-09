import type { ChartPoint } from '../api/client'
import { memo } from 'react'
import { View } from 'react-native'
import Svg, { Circle, Polygon, Polyline } from 'react-native-svg'
import { useTheme } from '../useTheme'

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

/** Room left at the top and right for the end dot (radius 4) so it is never clipped. */
const AREA_PAD = 5

/**
 * The line, a closed polygon from it down to the baseline (for a flat translucent fill) and the last point
 * (for the end dot). `end` is null with fewer than 2 points.
 */
export function sparklineArea(points: ChartPoint[], width: number, height: number) {
  const closes = points.map((p) => p.c)
  if (closes.length < 2) {
    const y = height / 2
    return { line: `0,${y} ${width},${y}`, area: '', end: null, up: true }
  }
  const min = Math.min(...closes)
  const max = Math.max(...closes)
  const span = max - min || 1
  const w = width - AREA_PAD
  const step = w / (closes.length - 1)
  const xy = closes.map((c, i) => ({
    x: i * step,
    y: AREA_PAD + (1 - (c - min) / span) * (height - AREA_PAD * 2),
  }))
  const line = xy.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const end = xy[xy.length - 1]
  return {
    line,
    area: `${line} ${end.x.toFixed(1)},${height} 0.0,${height}`,
    end,
    up: closes[closes.length - 1] >= closes[0],
  }
}

interface Props {
  points: ChartPoint[]
  width?: number
  height?: number
  /** Flat translucent fill under the line and a dot on the last point (the card's price page). */
  area?: boolean
}

export const Sparkline = memo(function Sparkline({ points, width = 280, height = 56, area }: Props) {
  const { colors } = useTheme()

  if (area) return <AreaSparkline points={points} width={width} height={height} />
  const { points: pts, up } = sparklinePath(points, width, height)
  const placeholder = points.length < 2
  const stroke = placeholder ? colors.line : up ? colors.up : colors.down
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

/** Fill opacity of the tint under the price line. */
export const AREA_OPACITY = 0.1

function AreaSparkline({ points, width, height }: { points: ChartPoint[]; width: number; height: number }) {
  const { colors } = useTheme()

  const a = sparklineArea(points, width, height)
  const stroke = a.end === null ? colors.line : a.up ? colors.up : colors.down
  return (
    <View style={{ height, width: '100%' }} testID="sparkline-area">
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        {a.end ? <Polygon testID="sparkline-fill" points={a.area} fill={stroke} fillOpacity={AREA_OPACITY} /> : null}
        <Polyline
          points={a.line}
          fill="none"
          stroke={stroke}
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={a.end ? undefined : '4 6'}
        />
        {a.end ? <Circle testID="sparkline-dot" cx={a.end.x} cy={a.end.y} r={4} fill={stroke} /> : null}
      </Svg>
    </View>
  )
}
