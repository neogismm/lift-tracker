import { EmptyState, Page, PageHeader } from '../components/ui'
import { BodyweightCard } from '../features/bodyweight/BodyweightCard'

// Stub — progress ticket builds this page. Keep <BodyweightCard /> on it.
export default function Progress() {
  return (
    <>
      <PageHeader title="Progress" />
      <Page className="space-y-5">
        <EmptyState title="Coming soon" />
        <BodyweightCard />
      </Page>
    </>
  )
}
