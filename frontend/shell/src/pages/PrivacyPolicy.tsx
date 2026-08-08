import React from "react";
import { Box, Paper, Typography, List, ListItem, ListItemText, Divider, Link } from "@mui/material";
import { useTranslation } from "react-i18next";

/**
 * Public privacy policy page (GDPR / ePrivacy).
 *
 * Registered at /privacy outside the AuthGuard — visible without a session.
 * Data-subject rights reference the compliance-service endpoints mounted on
 * the api-gateway under /api/compliance/*.
 */
export default function PrivacyPolicy() {
  const { t } = useTranslation();

  return (
    <Box
      sx={{
        maxWidth: 820,
        mx: "auto",
        px: { xs: 2, md: 4 },
        py: { xs: 4, md: 6 },
        fontFamily: "inherit",
      }}
    >
      <Typography variant="h4" component="h1" gutterBottom sx={{ fontWeight: 700 }}>
        {t("privacy.title", "Privacy Policy")}
      </Typography>
      <Typography variant="body2" color="text.secondary" gutterBottom>
        {t("privacy.lastUpdated", "Last updated: August 1, 2026")}
      </Typography>

      <Paper sx={{ p: { xs: 2, md: 4 }, mt: 2 }} elevation={0} variant="outlined">
        <Section
          title={t("privacy.controller.title", "1. Data controller")}
          body={t(
            "privacy.controller.body",
            "Opseron provides a business-operations platform to organisations (the “customers”). For customer-account data, the customer is the data controller and Opseron acts as a data processor under a Data Processing Agreement. For visitor and account-holder data handled by Opseron directly (e.g. support interactions, trial sign-ups), the controller is Opseron, contactable at privacy@opseron.io.",
          )}
        />

        <Section
          title={t("privacy.purposes.title", "2. Purposes of processing")}
          body={t(
            "privacy.purposes.body",
            "We process personal data to operate and secure the platform: account authentication and session management, tenant-scoped access control and auditing, billing, support, incident response, security monitoring (rate limiting, intrusion detection), and, where configured, email notifications and AI-assisted features.",
          )}
        />

        <Section
          title={t("privacy.bases.title", "3. Lawful bases")}
          body={t(
            "privacy.bases.body",
            "Processing is based on: performance of a contract (providing the service to your organisation), legitimate interest (security, abuse prevention, service improvement — always outweighed against your rights), legal obligation (audit and compliance records), and consent where we ask for it (e.g. optional marketing communications), which you may withdraw at any time.",
          )}
        />

        <Section
          title={t("privacy.retention.title", "4. Retention summary")}
          body={t(
            "privacy.retention.body",
            "Account data is retained for the duration of the account and deleted per the customer's erasure request. Operational data is retained as follows: database backups 14 days (rolling), recycle-bin snapshots 30 days, audit logs in tamper-evident storage per the compliance policy, session/refresh tokens as documented (15-minute access tokens, 7-day refresh cookies), Kafka events per topic retention (default 7 days).",
          )}
        />

        <Section
          title={t("privacy.rights.title", "5. Your rights (DSAR / erasure / portability)")}
          body={t(
            "privacy.rights.body",
            "Under the GDPR you have the right to access, rectify, erase, restrict and object to processing, and to data portability. You can exercise these rights through the compliance workflows exposed by the platform:",
          )}
        />

        <List dense disablePadding sx={{ pl: 2, mt: 1 }}>
          <ListItem disableGutters>
            <ListItemText
              primary={
                <Link href="/api/compliance/dsar-requests" underline="hover" color="primary">
                  {t("privacy.rights.dsar", "Access / portability request — POST /api/compliance/dsar-requests")}
                </Link>
              }
              secondary={t(
                "privacy.rights.dsarDesc",
                "Request a copy or export of personal data concerning you.",
              )}
            />
          </ListItem>
          <ListItem disableGutters>
            <ListItemText
              primary={
                <Link href="/api/compliance/erasure-requests" underline="hover" color="primary">
                  {t("privacy.rights.erasure", "Erasure request — POST /api/compliance/erasure-requests")}
                </Link>
              }
              secondary={t(
                "privacy.rights.erasureDesc",
                "Request deletion of personal data (subject to statutory retention).",
              )}
            />
          </ListItem>
          <ListItem disableGutters>
            <ListItemText
              primary={
                <Link href="/api/compliance/consent-records" underline="hover" color="primary">
                  {t("privacy.rights.consent", "Consent preferences — POST /api/compliance/consent-records")}
                </Link>
              }
              secondary={t(
                "privacy.rights.consentDesc",
                "Record or withdraw consent for optional processing.",
              )}
            />
          </ListItem>
        </List>

        <Divider sx={{ my: 2 }} />

        <Typography variant="body2">
          {t(
            "privacy.contact",
            "For any privacy question, complaint, or to reach our EU representative: privacy@opseron.io. You also have the right to lodge a complaint with your supervisory authority.",
          )}
        </Typography>
      </Paper>
    </Box>
  );
}

function Section({ title, body }: { title: string; body: string }) {
  return (
    <Box sx={{ mb: 2.5 }}>
      <Typography variant="h6" component="h2" gutterBottom sx={{ fontWeight: 600 }}>
        {title}
      </Typography>
      <Typography variant="body1" component="p">
        {body}
      </Typography>
    </Box>
  );
}
