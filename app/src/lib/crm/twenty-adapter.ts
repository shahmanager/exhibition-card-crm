export interface TwentyCompanyInput {
  name: string;
  domain: string | null;
  phone: string | null;
  addressFull: string | null;
  sourceCaptureId: string;
}

export interface TwentyPersonInput {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  companyName: string | null;
  sourceCaptureId: string;
}

export interface TwentyRef {
  id: string;
}

export interface TwentyPort {
  upsertCompany(input: TwentyCompanyInput): Promise<TwentyRef>;
  upsertPerson(input: TwentyPersonInput): Promise<TwentyRef>;
}

function restBase(): string {
  const base = process.env.TWENTY_REST_BASE_URL;
  if (!base) throw new Error('TWENTY_REST_BASE_URL is not configured.');
  return base.replace(/\/$/, '');
}

function authHeaders(): Record<string, string> {
  const token = process.env.TWENTY_API_KEY;
  if (!token) throw new Error('TWENTY_API_KEY is not configured.');
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
}

export function httpTwentyPort(): TwentyPort {
  return {
    async upsertCompany(input) {
      const res = await fetch(`${restBase()}/companies`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(`Twenty company upsert failed with status ${res.status}.`);
      return (await res.json()) as TwentyRef;
    },
    async upsertPerson(input) {
      const res = await fetch(`${restBase()}/people`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(`Twenty person upsert failed with status ${res.status}.`);
      return (await res.json()) as TwentyRef;
    },
  };
}

export function fakeTwentyPort(failWith: Error | null = null): TwentyPort & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    async upsertCompany(input) {
      calls.push({ object: 'company', input });
      if (failWith) throw failWith;
      return { id: 'twenty-company-1' };
    },
    async upsertPerson(input) {
      calls.push({ object: 'person', input });
      if (failWith) throw failWith;
      return { id: 'twenty-person-1' };
    },
  };
}
