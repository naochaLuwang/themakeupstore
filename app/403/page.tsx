import type { Metadata } from 'next'
import { ForbiddenExperience } from './forbidden-experience'

export const metadata: Metadata = {
  title: 'Access Restricted',
  description: 'This page is restricted to authorized accounts.',
  robots: { index: false, follow: false },
}

export default function ForbiddenPage() {
  return <ForbiddenExperience />
}
