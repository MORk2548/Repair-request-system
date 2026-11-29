import { redirect } from 'next/navigation';

// the register moved to /equipment, which technicians use too
export default function AdminEquipmentPage() {
  redirect('/equipment');
}
