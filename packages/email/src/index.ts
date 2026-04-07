import nodemailer from 'nodemailer';

import type { AlertEmailPayload } from '@polymarket-scanner/types';

export function renderAlertEmail(payload: AlertEmailPayload): { subject: string; html: string; text: string } {
  const detailUrl = `${payload.uiBaseUrl.replace(/\/$/, '')}/opportunities/${payload.opportunityId}`;
  const subject = `[${payload.grade}] ${payload.market} | ${payload.score}/100`;
  const topReasons = payload.reasons.slice(0, 3).map((reason) => `<li>${reason}</li>`).join('');

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #0f172a;">
      <h2 style="margin-bottom: 4px;">Polymarket Arbitrage Alert</h2>
      <p style="margin-top: 0; color: #475569;">Grade ${payload.grade} opportunity detected.</p>
      <table style="border-collapse: collapse;">
        <tr><td style="padding: 4px 12px 4px 0;"><strong>Market</strong></td><td>${payload.market}</td></tr>
        <tr><td style="padding: 4px 12px 4px 0;"><strong>Theme</strong></td><td>${payload.theme ?? 'Unknown'}</td></tr>
        <tr><td style="padding: 4px 12px 4px 0;"><strong>Score</strong></td><td>${payload.score}</td></tr>
        <tr><td style="padding: 4px 12px 4px 0;"><strong>Target size</strong></td><td>${payload.targetSizeUsd} USDC</td></tr>
        <tr><td style="padding: 4px 12px 4px 0;"><strong>Net edge</strong></td><td>${payload.netEdge ?? 'n/a'}</td></tr>
        <tr><td style="padding: 4px 12px 4px 0;"><strong>Expected profit</strong></td><td>${payload.expectedNetProfitUsd ?? 'n/a'}</td></tr>
        <tr><td style="padding: 4px 12px 4px 0;"><strong>Fees</strong></td><td>${payload.feeCost ?? 'n/a'}</td></tr>
        <tr><td style="padding: 4px 12px 4px 0;"><strong>Persistence</strong></td><td>${payload.persistenceMs} ms</td></tr>
        <tr><td style="padding: 4px 12px 4px 0;"><strong>Detected at</strong></td><td>${payload.detectedAt}</td></tr>
      </table>
      <h3>Top reasons</h3>
      <ol>${topReasons}</ol>
      <p><a href="${detailUrl}">Open opportunity details</a></p>
    </div>
  `;

  const text = [
    `Polymarket Arbitrage Alert`,
    `Grade: ${payload.grade}`,
    `Market: ${payload.market}`,
    `Theme: ${payload.theme ?? 'Unknown'}`,
    `Score: ${payload.score}`,
    `Target size: ${payload.targetSizeUsd} USDC`,
    `Net edge: ${payload.netEdge ?? 'n/a'}`,
    `Expected profit: ${payload.expectedNetProfitUsd ?? 'n/a'}`,
    `Fees: ${payload.feeCost ?? 'n/a'}`,
    `Persistence: ${payload.persistenceMs} ms`,
    `Detected at: ${payload.detectedAt}`,
    `Reasons: ${payload.reasons.slice(0, 3).join(' | ')}`,
    `Details: ${detailUrl}`,
  ].join('\n');

  return { subject, html, text };
}

export async function sendSmtpEmail(input: {
  host: string;
  port: number;
  user?: string;
  pass?: string;
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
}): Promise<{ messageId: string }> {
  const transporter = nodemailer.createTransport({
    host: input.host,
    port: input.port,
    secure: false,
    auth: input.user ? { user: input.user, pass: input.pass } : undefined,
  });

  const result = await transporter.sendMail({
    from: input.from,
    to: input.to.join(','),
    subject: input.subject,
    html: input.html,
    text: input.text,
  });

  return {
    messageId: result.messageId,
  };
}
