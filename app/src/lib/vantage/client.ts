export interface ClientModuleEnvironment {
  GOAL2_FOLLOWUP_ENABLED?: string;
  CLIENT_NAME?: string;
  CLIENT_CATALOG?: string;
  CLIENT_BUSINESS_OUTCOMES?: string;
}

export function clientModules(env: ClientModuleEnvironment = process.env as ClientModuleEnvironment) {
  return {
    capture: { enabled: true, capabilities: ['card_photo', 'voice_note', 'crm_update'] },
    followupDrafts: {
      enabled: env.GOAL2_FOLLOWUP_ENABLED === 'true',
      clientName: env.CLIENT_NAME?.trim() || 'Demo Industrials',
      catalog: env.CLIENT_CATALOG?.trim() || 'Use the relevant product catalogue selected by the sales manager.',
      businessOutcomes: env.CLIENT_BUSINESS_OUTCOMES?.trim() || 'Match the lead requirement to a concrete operational or commercial outcome.',
    },
    // The Vantage connector/outbox pattern is approval-first. Sending remains disabled
    // until the client supplies and tests its Google/Microsoft/SMTP connector.
    outboundEmail: { enabled: false, connector: null as string | null },
    policy: { approvalRequired: true, sendsAutomatically: false },
  } as const;
}
