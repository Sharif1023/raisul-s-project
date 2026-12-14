export const smtpProviders = ['gmail', 'workspace', 'hosting', 'custom'] as const;
export type SmtpProvider = typeof smtpProviders[number];
export const smtpProviderLabels: Record<SmtpProvider, string> = {
  gmail: 'Personal Gmail',
  workspace: 'Google Workspace',
  hosting: 'Hosting / cPanel',
  custom: 'Custom SMTP',
};
export const googleSmtpDefaults = { host: 'smtp.gmail.com', port: 465, security: 'ssl' as const };
export type SmtpSettings = {
  provider: SmtpProvider;
  sender: string;
  host: string;
  port: number;
  security: 'ssl' | 'starttls';
  username: string;
};
export type SmtpAccountSummary = SmtpSettings & {
  id: string;
  revision: number;
  connectionStatus: 'untested' | 'connected' | 'failed';
  lastSuccessAt: string | null;
  lastError: string | null;
};
export type BookingDelivery = {
  id: string;
  kind: 'customer' | 'admin';
  address: string;
  status: 'queued' | 'sending' | 'retrying' | 'accepted' | 'failed';
  attempts: number;
  lastError: string | null;
};
export type BookingEmailSettings = {
  accounts: SmtpAccountSummary[];
  activeId: string | null;
  managed: boolean;
  encryptionConfigured: boolean;
  legacyGmailAddress: string | null;
  deliveries: BookingDelivery[];
};
