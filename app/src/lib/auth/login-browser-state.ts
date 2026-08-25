interface ServiceWorkerRegistrationLike {
  unregister(): Promise<boolean>;
}

interface LoginBrowserState {
  serviceWorker?: {
    getRegistrations(): Promise<readonly ServiceWorkerRegistrationLike[]>;
  };
  cacheStorage?: {
    keys(): Promise<string[]>;
    delete(key: string): Promise<boolean>;
  };
}

export async function clearCardDeskBrowserState(state: LoginBrowserState): Promise<void> {
  const registrations = await state.serviceWorker?.getRegistrations().catch(() => []) ?? [];
  await Promise.all(registrations.map((registration) => registration.unregister().catch(() => false)));

  const cacheKeys = await state.cacheStorage?.keys().catch(() => []) ?? [];
  await Promise.all(
    cacheKeys
      .filter((key) => key.startsWith('carddesk-shell-'))
      .map((key) => state.cacheStorage!.delete(key).catch(() => false)),
  );
}
