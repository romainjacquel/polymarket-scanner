import { describe, expect, it } from 'vitest';

import { renderAlertEmail } from '@polymarket-scanner/email';

describe('renderAlertEmail', () => {
  it('includes the top score reasons in the email body', () => {
    const email = renderAlertEmail({
      opportunityId: 'opp-1',
      uiBaseUrl: 'http://localhost:5173',
      market: 'Test market',
      theme: 'Politics',
      grade: 'A',
      score: 91,
      targetSizeUsd: '100',
      netEdge: '0.02',
      feeCost: '0.001',
      persistenceMs: 9000,
      detectedAt: new Date().toISOString(),
      reasons: ['Reason 1', 'Reason 2', 'Reason 3', 'Reason 4'],
    });

    expect(email.subject).toContain('[A]');
    expect(email.html).toContain('Reason 1');
    expect(email.html).toContain('/opportunities/opp-1');
  });
});
