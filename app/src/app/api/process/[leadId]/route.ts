/**
 * Asynchronous Lead Processing Route.
 *
 * SPEC_AI_PIPELINE & DECISIONS.md D5 rules:
 * - Triggered by POST /api/process/[leadId] with header x-internal-token matching INTERNAL_TOKEN env var.
 * - Runs processLead(leadId) asynchronously behind internal authentication.
 * - Never runs inside a capture request a user is waiting on.
 */

import { NextRequest, NextResponse } from 'next/server';
import { processLead } from '@/lib/ai/pipeline';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ leadId: string }> }
) {
  const { leadId } = await params;

  if (!leadId) {
    return NextResponse.json(
      { code: 'INVALID_INPUT', message: 'leadId parameter is required.' },
      { status: 400 }
    );
  }

  // Security check: internal token header
  const internalToken = req.headers.get('x-internal-token');
  const expectedToken = process.env.INTERNAL_TOKEN;

  if (expectedToken && internalToken !== expectedToken) {
    console.warn(`[API /api/process] Unauthorized attempt to trigger processing for lead ${leadId}`);
    return NextResponse.json(
      { code: 'UNAUTHENTICATED', message: 'Invalid or missing x-internal-token header.' },
      { status: 401 }
    );
  }

  try {
    const result = await processLead(leadId);
    return NextResponse.json({
      success: result.success,
      leadId: result.leadId,
      status: result.status,
      error: result.error || null,
    });
  } catch (err: any) {
    console.error(`[API /api/process] Unhandled error processing lead ${leadId}:`, err);
    return NextResponse.json(
      {
        code: 'UPSTREAM_FAILURE',
        message: err?.message || 'Failed to process lead due to internal error.',
      },
      { status: 500 }
    );
  }
}
