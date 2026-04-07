import { getConfig, type AppConfig } from '@polymarket-scanner/config';
import { renderAlertEmail, sendSmtpEmail } from '@polymarket-scanner/email';
import { createLogger } from '@polymarket-scanner/logger';
import type { PersistenceService } from '@polymarket-scanner/persistence-service';
import type { OpportunityRecord } from '@polymarket-scanner/types';

const gradeRank = new Map([
  ['A', 0],
  ['B', 1],
  ['C', 2],
  ['D', 3],
  ['E', 4],
  ['F', 5],
  ['Z', 6],
]);

async function sendResendEmail(input: {
  apiKey: string;
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
}): Promise<{ messageId: string }> {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${input.apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: input.from,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    }),
  });

  if (!response.ok) {
    throw new Error(`Resend error ${response.status}: ${await response.text()}`);
  }

  const payload = (await response.json()) as { id: string };
  return {
    messageId: payload.id,
  };
}

export class AlertService {
  private readonly config: AppConfig;

  private readonly logger = createLogger({ service: 'alert-service' });

  public constructor(
    private readonly persistence: PersistenceService,
    config = getConfig(),
  ) {
    this.config = config;
  }

  public async maybeSendOpportunityAlert(opportunity: OpportunityRecord): Promise<void> {
    if (!this.config.alerting.enabled) {
      return;
    }

    const minGradeRank = gradeRank.get(this.config.alerting.minGradeForEmail) ?? 0;
    const gradeValue = gradeRank.get(opportunity.grade) ?? 6;

    if (gradeValue > minGradeRank || !['A', 'B'].includes(opportunity.grade)) {
      return;
    }

    if (opportunity.stale || opportunity.persistenceMs < this.config.scan.minPersistenceMs) {
      return;
    }

    if ((Number(opportunity.netEdge ?? 0) * 10_000) < this.config.alerting.minNetEdgeBps) {
      return;
    }

    if (Number(opportunity.expectedNetProfitUsd ?? 0) < this.config.alerting.minExpectedProfitUsd) {
      return;
    }

    if (Number(opportunity.executionConfidence ?? 0) < this.config.alerting.minExecutionConfidence) {
      return;
    }

    if (Number(opportunity.persistenceConfidence ?? 0) < this.config.alerting.minPersistenceConfidence) {
      return;
    }

    if (Number(opportunity.marketQuality ?? 0) < this.config.alerting.minMarketQuality) {
      return;
    }

    const alreadySent = await this.persistence.hasRecentSuccessfulAlert(
      opportunity.id,
      this.config.alerting.cooldownSeconds,
    );

    if (alreadySent) {
      return;
    }

    const email = renderAlertEmail({
      opportunityId: opportunity.id,
      uiBaseUrl: this.config.urls.webAppUrl,
      market: opportunity.question,
      theme: opportunity.theme ?? null,
      grade: opportunity.grade,
      score: opportunity.score,
      targetSizeUsd: opportunity.targetSizeUsd,
      netEdge: opportunity.netEdge ?? null,
      feeCost: opportunity.feeCost ?? null,
      expectedNetProfitUsd: opportunity.expectedNetProfitUsd ?? null,
      persistenceMs: opportunity.persistenceMs,
      detectedAt: opportunity.detectedAt,
      reasons: opportunity.reasons,
    });

    try {
      const recipients = this.config.email.recipients;
      const delivery =
        this.config.email.provider === 'resend'
          ? await sendResendEmail({
              apiKey: this.config.email.resendApiKey ?? '',
              from: this.config.email.from,
              to: recipients,
              subject: email.subject,
              html: email.html,
              text: email.text,
            })
          : await sendSmtpEmail({
              host: this.config.email.smtp.host,
              port: this.config.email.smtp.port,
              user: this.config.email.smtp.user,
              pass: this.config.email.smtp.pass,
              from: this.config.email.from,
              to: recipients,
              subject: email.subject,
              html: email.html,
              text: email.text,
            });

      for (const recipient of recipients) {
        await this.persistence.recordAlertEvent({
          opportunityId: opportunity.id,
          recipient,
          success: true,
          externalMessageId: delivery.messageId,
        });
      }
    } catch (error) {
      this.logger.error({ error, opportunityId: opportunity.id }, 'Failed to send alert email');
      for (const recipient of this.config.email.recipients) {
        await this.persistence.recordAlertEvent({
          opportunityId: opportunity.id,
          recipient,
          success: false,
          errorMessage: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }
  }
}
