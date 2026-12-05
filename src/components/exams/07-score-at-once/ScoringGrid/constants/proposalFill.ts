/**
 * 未確定の提案（AI の判定など）の塗り。確定の塗りつぶしと同じ状態の色を斜線にする。
 *
 * 斜線 = 提案（未確定）、塗り = 確定。色相は同じなので、どちらでも状態は読める。
 * 状態の背景色は淡く、白地の斜線にすると見えなくなるので、状態の濃い色（アイコンの色）を
 * 半透明にして引く
 */
export function hatchedFill(statusColor: string): string {
  // 細い線を細かく引く（何度も見るので、目を奪わない程度に。線 1px・間 4px）
  const stripeColor = `color-mix(in srgb, ${statusColor} 30%, transparent)`
  return `repeating-linear-gradient(45deg, ${stripeColor} 0 1px, transparent 1px 5px)`
}
