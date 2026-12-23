import { Card } from '../../components/ui'

/** One figure in a finished workout's stat row: Duration, Volume, Sets. */
export function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <Card className="px-3 py-2.5">
      <div className="text-xs font-semibold tracking-[0.07em] text-muted uppercase">{label}</div>
      <div className="text-[1.0625rem] font-bold tracking-tight tabular-nums">{value}</div>
    </Card>
  )
}
