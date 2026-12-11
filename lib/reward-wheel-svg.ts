function pointOnWheel(angle: number, radius: number) {
  const radians = ((angle - 90) * Math.PI) / 180
  return { x: 100 + radius * Math.cos(radians), y: 100 + radius * Math.sin(radians) }
}

export function wheelSegmentPath(index: number, count: number, radius = 100): string {
  const segment = 360 / count
  const start = pointOnWheel(index * segment, radius)
  const end = pointOnWheel((index + 1) * segment, radius)
  return `M 100 100 L ${start.x} ${start.y} A ${radius} ${radius} 0 0 1 ${end.x} ${end.y} Z`
}

export function wheelLabelPlacement(index: number, count: number) {
  const angle = index * (360 / count) + 180 / count
  const point = pointOnWheel(angle, 62)
  return {
    ...point,
    rotation: angle > 90 && angle < 270 ? angle + 180 : angle,
  }
}

export function wheelTextColor(hex: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!match) return "#FFFFFF"
  const value = Number.parseInt(match[1], 16)
  const red = (value >> 16) & 255
  const green = (value >> 8) & 255
  const blue = value & 255
  return red * 0.299 + green * 0.587 + blue * 0.114 > 160 ? "#2D1423" : "#FFFFFF"
}
