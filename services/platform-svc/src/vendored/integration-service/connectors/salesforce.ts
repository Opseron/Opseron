/**
 * Salesforce connector — REST API v59.0
 * Supports OAuth2 username-password flow (server-to-server) and token refresh.
 *
 * Required credentials (stored encrypted):
 *   instanceUrl, clientId, clientSecret, username, password, securityToken
 *   accessToken? (cached after first auth)
 */

export interface SalesforceCredentials {
  instanceUrl: string;       // e.g. https://yourorg.my.salesforce.com
  clientId: string;
  clientSecret: string;
  username: string;
  password: string;
  securityToken: string;     // appended to password for login
  accessToken?: string;
}

const API_VERSION = "v59.0";

// ─── Auth ─────────────────────────────────────────────────────────────────────

export async function getSFAccessToken(creds: SalesforceCredentials): Promise<{ token: string; instanceUrl: string }> {
  if (creds.accessToken) return { token: creds.accessToken, instanceUrl: creds.instanceUrl };

  const loginUrl = creds.instanceUrl.includes("sandbox")
    ? "https://test.salesforce.com"
    : "https://login.salesforce.com";

  const body = new URLSearchParams({
    grant_type: "password",
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    username: creds.username,
    password: `${creds.password}${creds.securityToken}`,
  });

  const res = await fetch(`${loginUrl}/services/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Salesforce auth error: ${res.status} ${err}`);
  }

  const data = (await res.json()) as { access_token: string; instance_url: string };
  return { token: data.access_token, instanceUrl: data.instance_url };
}

// ─── REST helpers ─────────────────────────────────────────────────────────────

async function sfGet(instanceUrl: string, token: string, path: string): Promise<unknown> {
  const res = await fetch(`${instanceUrl}/services/data/${API_VERSION}${path}`, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Salesforce API error ${res.status} on ${path}: ${err}`);
  }
  return res.json();
}

async function sfQuery(instanceUrl: string, token: string, soql: string): Promise<unknown[]> {
  const encoded = encodeURIComponent(soql);
  const data = (await sfGet(instanceUrl, token, `/query?q=${encoded}`)) as { records: unknown[] };
  return data.records ?? [];
}

// ─── Accounts ─────────────────────────────────────────────────────────────────

export interface SFAccount {
  Id: string;
  Name: string;
  Industry: string | null;
  Phone: string | null;
  Website: string | null;
  BillingCity: string | null;
  BillingCountry: string | null;
  NumberOfEmployees: number | null;
  AnnualRevenue: number | null;
  Type: string | null;
  OwnerId: string;
}

export async function listAccounts(instanceUrl: string, token: string, limit = 200): Promise<SFAccount[]> {
  return sfQuery(
    instanceUrl,
    token,
    `SELECT Id,Name,Industry,Phone,Website,BillingCity,BillingCountry,NumberOfEmployees,AnnualRevenue,Type,OwnerId FROM Account LIMIT ${limit}`,
  ) as Promise<SFAccount[]>;
}

// ─── Contacts ─────────────────────────────────────────────────────────────────

export interface SFContact {
  Id: string;
  FirstName: string | null;
  LastName: string;
  Email: string | null;
  Phone: string | null;
  Title: string | null;
  AccountId: string | null;
  Department: string | null;
  OwnerId: string;
}

export async function listContacts(instanceUrl: string, token: string, limit = 200): Promise<SFContact[]> {
  return sfQuery(
    instanceUrl,
    token,
    `SELECT Id,FirstName,LastName,Email,Phone,Title,AccountId,Department,OwnerId FROM Contact LIMIT ${limit}`,
  ) as Promise<SFContact[]>;
}

// ─── Opportunities ────────────────────────────────────────────────────────────

export interface SFOpportunity {
  Id: string;
  Name: string;
  StageName: string;
  Amount: number | null;
  CloseDate: string;
  AccountId: string | null;
  Probability: number | null;
  OwnerId: string;
  IsClosed: boolean;
  IsWon: boolean;
}

export async function listOpportunities(instanceUrl: string, token: string, limit = 200): Promise<SFOpportunity[]> {
  return sfQuery(
    instanceUrl,
    token,
    `SELECT Id,Name,StageName,Amount,CloseDate,AccountId,Probability,OwnerId,IsClosed,IsWon FROM Opportunity LIMIT ${limit}`,
  ) as Promise<SFOpportunity[]>;
}

// ─── Cases (support tickets) ──────────────────────────────────────────────────

export interface SFCase {
  Id: string;
  CaseNumber: string;
  Subject: string | null;
  Status: string;
  Priority: string;
  Origin: string;
  AccountId: string | null;
  ContactId: string | null;
  OwnerId: string;
  CreatedDate: string;
  ClosedDate: string | null;
  Description: string | null;
}

export async function listCases(instanceUrl: string, token: string, limit = 200): Promise<SFCase[]> {
  return sfQuery(
    instanceUrl,
    token,
    `SELECT Id,CaseNumber,Subject,Status,Priority,Origin,AccountId,ContactId,OwnerId,CreatedDate,ClosedDate,Description FROM Case LIMIT ${limit}`,
  ) as Promise<SFCase[]>;
}

// ─── Tasks ────────────────────────────────────────────────────────────────────

export interface SFTask {
  Id: string;
  Subject: string | null;
  Status: string;
  Priority: string;
  ActivityDate: string | null;
  WhoId: string | null;
  WhatId: string | null;
  OwnerId: string;
  Description: string | null;
}

export async function listTasks(instanceUrl: string, token: string, limit = 200): Promise<SFTask[]> {
  return sfQuery(
    instanceUrl,
    token,
    `SELECT Id,Subject,Status,Priority,ActivityDate,WhoId,WhatId,OwnerId,Description FROM Task LIMIT ${limit}`,
  ) as Promise<SFTask[]>;
}

// ─── Users ────────────────────────────────────────────────────────────────────

export interface SFUser {
  Id: string;
  Name: string;
  Email: string;
  Username: string;
  Title: string | null;
  Department: string | null;
  IsActive: boolean;
  ProfileId: string;
}

export async function listSFUsers(instanceUrl: string, token: string): Promise<SFUser[]> {
  return sfQuery(
    instanceUrl,
    token,
    "SELECT Id,Name,Email,Username,Title,Department,IsActive,ProfileId FROM User WHERE IsActive=true LIMIT 500",
  ) as Promise<SFUser[]>;
}
