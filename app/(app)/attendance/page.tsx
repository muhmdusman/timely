import type { Metadata } from 'next'
import { AttendanceView } from '@/components/attendance/attendance-view'

export const metadata: Metadata = {
  title: 'Attendance',
  robots: { index: false },
}

export default function AttendancePage() {
  return <AttendanceView />
}
