import type { Metadata } from 'next';
import { ReviewClient } from './components/ReviewClient';

export const metadata: Metadata = { title: 'Review — CardDesk', description: 'Review leads that need attention' };

export default function ReviewPage() { return <ReviewClient />; }
