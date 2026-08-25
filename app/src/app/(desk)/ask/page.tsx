import type { Metadata } from 'next';
import { AskClient } from './components/AskClient';

export const metadata: Metadata = { title: 'Ask — CardDesk', description: 'Ask questions about your leads in natural language' };

export default function AskPage() {
  return <AskClient />;
}
