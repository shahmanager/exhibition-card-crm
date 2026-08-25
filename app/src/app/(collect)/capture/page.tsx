import CollectScreen from '@/components/capture/CollectScreen';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/session';

export default async function CapturePage() {
  if (!(await getSession())) redirect('/login?next=%2Fcapture');
  return <CollectScreen />;
}
