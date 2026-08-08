import React from "react";

type IntegrationProvider =
  | "microsoft_365"
  | "outlook"
  | "teams"
  | "salesforce"
  | "slack"
  | "stripe"
  | "xero"
  | "discord"
  | "telegram"
  | "whatsapp"
  | "gmail"
  | "custom_rest";

interface IntegrationIconProps {
  provider: IntegrationProvider;
  size?: number;
  className?: string;
}

const icons: Record<IntegrationProvider, React.ReactNode> = {
  microsoft_365: (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="6" fill="currentColor" />
      <path
        d="M16 4L4 20h8l6-12 6 12h8L16 4z"
        fill="#fff"
      />
      <path
        d="M16 4L24 20H16L10 8 16 4z"
        fill="#fff"
        opacity="0.6"
      />
    </svg>
  ),
  outlook: (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="6" fill="currentColor" />
      <path
        d="M10 12h12v8H10v-8zm0 10h12v8H10v-8z"
        fill="#fff"
        opacity="0.15"
      />
      <rect x="10" y="12" width="12" height="8" rx="2" fill="none" stroke="#fff" strokeWidth="1.5" opacity="0.4" />
      <text x="16" y="23" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="10" fill="#fff" textAnchor="middle" dominantBaseline="middle">O</text>
      <rect x="18" y="14" width="8" height="6" rx="1" fill="#fff" />
      <line x1="18" y1="14" x2="22" y2="18" stroke="currentColor" strokeWidth="1.5" />
      <line x1="26" y1="14" x2="22" y2="18" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),
  teams: (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="6" fill="currentColor" />
      <circle cx="20" cy="10" r="3.5" fill="#fff" opacity="0.9" />
      <rect x="16" y="16" width="11" height="7" rx="2" fill="#fff" opacity="0.9" />
      <circle cx="12" cy="11" r="4.5" fill="#fff" />
      <rect x="6" y="18" width="12" height="8" rx="2.5" fill="#fff" />
      <circle cx="12" cy="11" r="4.5" fill="currentColor" />
      <rect x="6" y="18" width="12" height="8" rx="2.5" fill="currentColor" />
    </svg>
  ),
  salesforce: (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="6" fill="currentColor" />
      <path
        d="M13.3 9.3c1-2 3-3.3 5.3-3.3 2.7 0 5 1.7 5.7 4.3.7-.3 1.7-1 2.3-1 2.3 0 4 1.7 4 4s-1.7 4-4 4h-5.3c-2 0-3.7-1.7-3.7-3.7s1.7-3.7 3.7-3.7c.3 0 1 0 1.3.3.3-.7.7-1 1.3-1.3z"
        fill="#fff"
        transform="scale(0.55) translate(6,8)"
      />
    </svg>
  ),
  slack: (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="6" fill="#fff" />
      <g transform="translate(4,4) scale(0.55)">
        <path d="M8 18a3 3 0 1 1-3-3h3v3z" fill="currentColor" />
        <path d="M10 18a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0V18z" fill="currentColor" />
        <path d="M12 8a3 3 0 1 1 3-3v3H12z" fill="currentColor" />
        <path d="M12 10a3 3 0 0 1 0 6H4a3 3 0 0 1 0-6h8z" fill="currentColor" />
        <path d="M22 12a3 3 0 1 1 3 3h-3v-3z" fill="currentColor" />
        <path d="M20 12a3 3 0 0 1-6 0V4a3 3 0 0 1 6 0v8z" fill="currentColor" />
        <path d="M18 22a3 3 0 1 1-3 3v-3h3z" fill="currentColor" />
        <path d="M18 20a3 3 0 0 1 0-6h6a3 3 0 0 1 0 6H18z" fill="currentColor" />
      </g>
    </svg>
  ),
  stripe: (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="6" fill="currentColor" />
      <path
        d="M14 12c0-1 1-1.7 2.3-1.7 2 0 4 .7 5.7 1.7V8c-1.7-.7-3.7-1-5.7-1-4.7 0-7.7 2.3-7.7 6.3 0 6 8.3 5 8.3 7.7 0 1-1 1.7-2.7 1.7-2.3 0-4.7-1-6.3-2.3v4.7c1.7 1 4.7 1.3 6.3 1.3 4.7 0 8-2.3 8-6.3 0-6.7-8.3-5.3-8.3-7.3z"
        fill="#fff"
        transform="translate(0,1)"
      />
    </svg>
  ),
  xero: (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="6" fill="currentColor" />
      <text x="16" y="21" fontFamily="Arial, sans-serif" fontWeight="900" fontSize="15" fill="#fff" textAnchor="middle">x</text>
    </svg>
  ),
  discord: (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="6" fill="currentColor" />
      <g transform="translate(5,6) scale(0.95)">
        <path d="M13 4c-5 0-9 4-9 9v6c0 2 2 3.5 3.5 3.5h2.5l-1 2.5 3.5-2.5h.5c5 0 9-4 9-9S18 4 13 4zm-2.5 8c1 0 1.5 1 1.5 2s-.5 2-1.5 2-2-1-2-2 1-2 2-2zm5 0c1 0 1.5 1 1.5 2s-.5 2-1.5 2-2-1-2-2 1-2 2-2z" fill="#fff" />
      </g>
    </svg>
  ),
  telegram: (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="6" fill="currentColor" />
      <path
        d="M22 8L8 14c-1 .3-1 1-.3 1.3l2.5.5 1.5 4c0 .3.3.7.7.3l2-1.5 4 3c.7.7 1.3.3 1.7-.7l2.5-12c.3-1.3-.3-2-1.3-1.7z"
        fill="#fff"
        transform="translate(1,1) scale(0.75)"
      />
    </svg>
  ),
  whatsapp: (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="6" fill="currentColor" />
      <path
        d="M16 5c-6 0-11 5-11 11 0 2 1 4 2 5.5l-1 3 3-1c1.5 1 3.5 2 5.5 2 6 0 11-5 11-11S22 5 16 5zm0 2.5c4 0 7.5 3 7.5 7.5S20 25 16 25c-1.5 0-3-.5-4-1l-.5-.5-2 .5.5-2c-.5-1-1-2.5-1-4 0-4 3-7.5 7.5-7.5zm-1 2c-.3 0-1 0-1.3.5-.3 1-1.5 3-1.5 5.5s1.5 5 1.5 5 3.5 5 5.5 3.5c1.5-.3 3-1.5 4.5-2 1-.3 1-.5 0-.5s-1.5-2.5-2-3c-.5-.5-.5-1-.5-1 0 0 0 0 0 0-.3-.3-.3-.3-.5-.5s-.5-.5-1-.5c-.5 0-1 .3-1.3.5-.3.3-.3.3-.5 0s-2-2-2.5-2.5c-.5-.5-.5-.8-.5-1 0-.3 0-.3-.5-.3s-.8 0-1 .3c-.3.3-.3.3-.5 0 0 0 0 0 0 0-.3-.3-.3-.3-.5 0s-1.5-1.8-2-2.3c-.5-.5-.5-.8-.5-1 0 0 0 0 0 0-.3-.3-.3-.3-.5 0 0 0 0 0 0 0z"
        fill="#fff"
      />
    </svg>
  ),
  gmail: (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="6" fill="currentColor" />
      <g transform="translate(3,6)">
        <rect x="0" y="0" width="26" height="20" rx="1.5" fill="#fff" />
        <polygon points="0,0 13,11 26,0" fill="currentColor" opacity="0.15" />
        <polygon points="0,20 0,10 13,17 26,10 26,20" fill="currentColor" opacity="0.1" />
        <line x1="0" y1="0" x2="13" y2="11" stroke="currentColor" strokeWidth="0.8" opacity="0.3" />
        <line x1="26" y1="0" x2="13" y2="11" stroke="currentColor" strokeWidth="0.8" opacity="0.3" />
      </g>
    </svg>
  ),
  custom_rest: (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="32" height="32" rx="6" fill="currentColor" />
      <rect x="6" y="6" width="20" height="20" rx="2" fill="none" stroke="#fff" strokeWidth="2" opacity="0.5" />
      <path d="M10 16h12M16 10v12" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
};

const colorMap: Record<IntegrationProvider, string> = {
  microsoft_365: "var(--op-integration-microsoft)",
  outlook: "var(--op-integration-outlook)",
  teams: "var(--op-integration-teams)",
  salesforce: "var(--op-integration-salesforce)",
  slack: "var(--op-integration-slack)",
  stripe: "var(--op-integration-stripe)",
  xero: "var(--op-integration-xero)",
  discord: "var(--op-integration-discord)",
  telegram: "var(--op-integration-telegram)",
  whatsapp: "var(--op-integration-whatsapp)",
  gmail: "var(--op-integration-gmail)",
  custom_rest: "var(--op-accent)",
};

export function IntegrationIcon({ provider, size = 20, className = "" }: IntegrationIconProps) {
  const icon = icons[provider] ?? icons.custom_rest;
  const color = colorMap[provider] ?? colorMap.custom_rest;

  return (
    <span
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        color,
      }}
      aria-hidden="true"
    >
      <span style={{ width: size * 0.85, height: size * 0.85, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
        {icon}
      </span>
    </span>
  );
}

export type { IntegrationProvider };