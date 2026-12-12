import { CollectionListing } from '@/components/store/collection-listing'
import type { CatalogSearchParams } from '@/components/store/catalog-listing'

export default async function ExclusivePage({ searchParams }: { searchParams: Promise<CatalogSearchParams> }) {
  return <CollectionListing slug="exclusive" section="exclusive" searchParams={await searchParams} />
}
