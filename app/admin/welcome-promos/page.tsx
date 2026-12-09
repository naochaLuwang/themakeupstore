import { getWelcomePromosReport } from "@/app/actions/welcome-promos-admin"
import { WelcomePromosClient } from "./welcome-promos-client"

export const dynamic = "force-dynamic"

export default async function AdminWelcomePromosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const report = await getWelcomePromosReport(params)

  return (
    <WelcomePromosClient
      filters={report.filters}
      vouchers={report.vouchers}
      blocked={report.blocked}
      telemetryMigrationPending={report.telemetryMigrationPending}
    />
  )
}
