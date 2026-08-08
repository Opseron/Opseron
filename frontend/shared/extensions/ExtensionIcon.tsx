import React from "react";
import { SiZoom, SiCalendly, SiXero, SiMailchimp, SiZapier, SiLinear, SiNotion, SiIntercom, SiShopify, SiMapbox, SiAnthropic, SiQuickbooks, SiHubspot, SiGithub, SiStripe, SiJira } from "react-icons/si";
import { FaSlack, FaSalesforce } from "react-icons/fa6";

interface IconProps {
  size?: number;
  className?: string;
}

type AnyIcon = React.ComponentType<{ size?: number; className?: string }>;

function wrapIcon(Icon: AnyIcon): React.FC<IconProps> {
  function WrappedIcon({ size = 20, className }: IconProps) {
    return <Icon size={size} className={className} />;
  }
  WrappedIcon.displayName = `WrappedIcon(${Icon.displayName ?? Icon.name ?? "Icon"})`;
  return WrappedIcon;
}

const Gmail: React.FC<IconProps> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M24 5.457v13.909c0 .904-.732 1.636-1.636 1.636h-3.819V11.73L12 16.64l-6.545-4.91v9.273H1.636A1.636 1.636 0 0 1 0 19.366V5.457c0-2.023 2.309-3.178 3.927-1.964L5.455 4.91 12 9.818l6.545-4.91 1.528-1.418C21.691 2.28 24 3.434 24 5.457z" fill="#EA4335"/>
  </svg>
);

const Outlook: React.FC<IconProps> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M4.8 3.6h9.6c.85 0 1.54.69 1.54 1.54V9.6l4.8-2.4v10.8l-4.8-2.4v2.86c0 .85-.69 1.54-1.54 1.54H4.8c-.85 0-1.54-.69-1.54-1.54V5.14c0-.85.69-1.54 1.54-1.54zm1.54 4.8v8.4h1.54V8.4H6.34zm3.08 0v8.4h1.54V8.4H9.42zm3.08 0v8.4h1.54l.33-.35V8.4h-1.87z" fill="#0078D4"/>
  </svg>
);

const Teams: React.FC<IconProps> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M18.5 11.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5S21 7.62 21 9s-1.12 2.5-2.5 2.5zm-13 0C4.12 11.5 3 10.38 3 9s1.12-2.5 2.5-2.5S8 7.62 8 9s-1.12 2.5-2.5 2.5zm9 8c0 .22-.05.43-.14.63-.28.62-.92 1.04-1.64 1.04H7.78c-.72 0-1.36-.42-1.64-1.04-.09-.2-.14-.41-.14-.63v-1.5c0-.97.78-1.75 1.75-1.75h5.5c.97 0 1.75.78 1.75 1.75V19.5zm4-3.5c.97 0 1.75.78 1.75 1.75V19.5c0 .22-.05.43-.14.63-.2.44-.56.76-1 .93V17.5c0-1.38-1.12-2.5-2.5-2.5H14c.72-.32 1.56-.5 2.5-.5z" fill="#6264A7"/>
  </svg>
);

const Twilio: React.FC<IconProps> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="10" fill="#F22F46"/>
    <circle cx="9" cy="9" r="2.5" fill="#fff"/>
    <circle cx="15" cy="9" r="2.5" fill="#fff"/>
    <circle cx="9" cy="15" r="2.5" fill="#fff"/>
    <circle cx="15" cy="15" r="2.5" fill="#fff"/>
  </svg>
);

const DocuSign: React.FC<IconProps> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" fill="#0B85A1"/>
  </svg>
);

const Segment: React.FC<IconProps> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="10" fill="#42E695"/>
    <path d="M7 8h5v3H7V8zm5 5h5v3h-5v-3zm-3-2.5h6" stroke="#000" strokeWidth="1.5" strokeLinecap="round" opacity="0.6"/>
    <path d="M9 13.5h6" stroke="#000" strokeWidth="1.5" strokeLinecap="round" opacity="0.6"/>
  </svg>
);

const Amplitude: React.FC<IconProps> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="10" fill="#1D8CEE"/>
    <path d="M12 6v5" stroke="#fff" strokeWidth="2" strokeLinecap="round"/>
    <path d="M12 13v5" stroke="#fff" strokeWidth="2" strokeLinecap="round"/>
    <path d="M8 9v6" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.7"/>
    <path d="M16 9v6" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.7"/>
    <path d="M6 11v2" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.4"/>
    <path d="M18 11v2" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.4"/>
  </svg>
);

const OpenAI: React.FC<IconProps> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path d="M22.28 10.46c-.95-1.63-2.63-2.35-4.4-2.14.9-1.18.99-2.8.08-4.13C16.56 2.52 14.18 1.85 12 3.08l-.34.2c.7 1.56.38 3.33-.76 4.52 1.2-.72 2.73-.76 4.05-.04 1.36.74 2.23 2.06 2.53 3.5.68-.12 1.4-.06 2.1.2 1.28.47 2.3 1.47 2.7 2.8.4 1.33.03 2.79-.92 3.82-1.18 1.28-3.02 1.68-4.68 1.19 1.14.35 2.46.07 3.47-.78 1.02-.86 1.57-2.15 1.45-3.47-.12-1.32-.88-2.5-1.96-3.2-.72-.47-1.56-.68-2.4-.65z" fill="#10A37F"/>
    <path d="M9.18 12.67c.48 1.08 1.34 1.91 2.43 2.36 1.09.45 2.3.47 3.41.06.82-.3 1.5-.86 1.96-1.59h.01c-.45-1.02-1.22-1.82-2.23-2.29-1.01-.47-2.16-.54-3.22-.2-.82.26-1.54.77-2.1 1.46-.27-.1-.53-.14-.79-.12-.64.04-1.28.35-1.8.82-.76.69-1.26 1.72-1.26 2.88 0 1.16.5 2.19 1.26 2.88.95.86 2.34 1.12 3.6.82 1.26-.3 2.3-1.14 2.88-2.23-1.14.35-2.46.07-3.47-.78-.79-.66-1.28-1.64-1.34-2.71-.02-.22-.02-.44 0-.66-.35.1-.7.13-1.06.1-.62-.06-1.22-.3-1.73-.69-.76-.57-1.3-1.4-1.5-2.35-.2-.95-.08-1.9.31-2.73.4-.84 1.06-1.5 1.9-1.9.84-.4 1.78-.52 2.73-.31.95.2 1.78.74 2.35 1.5-.72-1.2-.76-2.73-.04-4.05-1.08-.47-2.3-.48-3.41-.06-2.12.8-3.6 2.74-3.86 4.98-.26 2.24.7 4.45 2.5 5.82z" fill="#10A37F"/>
  </svg>
);

export const ExtensionIconMap: Record<string, React.FC<IconProps>> = {
  Slack: wrapIcon(FaSlack as AnyIcon),
  Gmail,
  Outlook,
  Teams,
  Zoom: wrapIcon(SiZoom as AnyIcon),
  Calendly: wrapIcon(SiCalendly as AnyIcon),
  Twilio,
  Stripe: wrapIcon(SiStripe as AnyIcon),
  QuickBooks: wrapIcon(SiQuickbooks as AnyIcon),
  Xero: wrapIcon(SiXero as AnyIcon),
  DocuSign,
  Mailchimp: wrapIcon(SiMailchimp as AnyIcon),
  HubSpot: wrapIcon(SiHubspot as AnyIcon),
  Salesforce: wrapIcon(FaSalesforce as AnyIcon),
  Zapier: wrapIcon(SiZapier as AnyIcon),
  GitHub: wrapIcon(SiGithub as AnyIcon),
  Jira: wrapIcon(SiJira as AnyIcon),
  Linear: wrapIcon(SiLinear as AnyIcon),
  Notion: wrapIcon(SiNotion as AnyIcon),
  Intercom: wrapIcon(SiIntercom as AnyIcon),
  Segment,
  Amplitude,
  Shopify: wrapIcon(SiShopify as AnyIcon),
  Mapbox: wrapIcon(SiMapbox as AnyIcon),
  OpenAI,
  Anthropic: wrapIcon(SiAnthropic as AnyIcon),
};

export function getExtensionIcon(iconName?: string): React.FC<IconProps> {
  if (iconName && ExtensionIconMap[iconName]) return ExtensionIconMap[iconName];
  return OpenAI;
}

export const ExtensionFallbackIcon = OpenAI;
