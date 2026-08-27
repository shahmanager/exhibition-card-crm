import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Settings — CardDesk',
};

/**
 * Settings page — placeholder for v1.
 * Org management, user management, and event config will be built here.
 * Currently points users to manage collectors via the API docs.
 */
export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-figure text-display text-text">Settings</h1>
        <p className="text-body text-text-muted mt-1">
          Organisation settings and collector management.
        </p>
      </div>

      <div className="rounded-card border border-border bg-surface px-6 py-8 text-center space-y-2">
        <p className="text-card-title text-text">Coming soon</p>
        <p className="text-body text-text-muted max-w-sm mx-auto">
          Manage collectors, events, and organisation settings here. For now, use the API directly.
        </p>
      </div>
    </div>
  );
}
