import { Page, PageHeader } from '../components/ui'
import { AccountSection } from '../features/settings/AccountSection'
import { AboutSection, InstallSection } from '../features/settings/AppSections'
import { DataSection } from '../features/settings/DataSection'
import { BodyweightSection, DefaultsSection, RestSection, StepsSection, UnitsSection } from '../features/settings/PreferenceSections'

export default function Settings() {
  return (
    <>
      <PageHeader title="Settings" back />
      <Page className="space-y-6">
        <UnitsSection />
        <DefaultsSection />
        <RestSection />
        <StepsSection />
        <BodyweightSection />
        <AccountSection />
        <DataSection />
        <InstallSection />
        <AboutSection />
      </Page>
    </>
  )
}
