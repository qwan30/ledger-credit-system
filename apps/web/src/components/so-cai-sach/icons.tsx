import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function BaseIcon({ children, className = "size-4", ...props }: IconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.5}
      viewBox="0 0 24 24"
      {...props}
    >
      {children}
    </svg>
  );
}

export function BrandLedgerIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect height="16" rx="2.5" width="16" x="4" y="4" />
      <path d="M9 9h6M9 12.5h6M9 16h3.5" />
    </BaseIcon>
  );
}

export function QrScanIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect height="5" rx="1" width="5" x="4" y="4" />
      <rect height="5" rx="1" width="5" x="15" y="4" />
      <rect height="5" rx="1" width="5" x="4" y="15" />
      <path d="M15 15h2v2h-2zM19 15v5h-4M15 19h1" />
    </BaseIcon>
  );
}

export function WalletCleanIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18a2 2 0 0 1 2 2v2h-3.5a2.5 2.5 0 0 0 0 5H20v3a2 2 0 0 1-2 2H6.5A2.5 2.5 0 0 1 4 16.5v-9Z" />
      <circle cx="16.5" cy="11.5" r="0.75" fill="currentColor" />
    </BaseIcon>
  );
}

export function VaultTaxIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M12 3 5 6v5.5c0 4.6 2.95 8.8 7 10 4.05-1.2 7-5.4 7-10V6l-7-3Z" />
      <path d="m9.5 12 1.8 1.8 3.4-3.6" />
    </BaseIcon>
  );
}

export function BriefcaseCapitalIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect height="12" rx="2" width="18" x="3" y="7" />
      <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 12h18" />
    </BaseIcon>
  );
}

export function ShieldEyeOffIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4 4l16 16" />
      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
      <path d="M9.9 5.1A10.4 10.4 0 0 1 12 5c5 0 8.8 3.9 10 7-.5 1.3-1.4 2.7-2.6 3.9M6.3 6.3C4.4 7.6 3 9.6 2 12c1.2 3.1 5 7 10 7 1.8 0 3.5-.5 5-1.3" />
    </BaseIcon>
  );
}

export function BankBuildingIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M3 9.5 12 4l9 5.5H3Z" />
      <path d="M6 9.5v8M10 9.5v8M14 9.5v8M18 9.5v8M3 20h18" />
    </BaseIcon>
  );
}

export function ArrowDownLeftIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M17 7 7 17M16 17H7V8" />
    </BaseIcon>
  );
}

export function ArrowUpRightIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M7 17 17 7M8 7h9v9" />
    </BaseIcon>
  );
}

export function MoonClockIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z" />
    </BaseIcon>
  );
}

export function RotateResetIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M4 11a8 8 0 1 1 2.1 5.4M4 11V6m0 5h5" />
    </BaseIcon>
  );
}

export function SunModeIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </BaseIcon>
  );
}

export function CopyHashIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect height="11" rx="2" width="11" x="9" y="9" />
      <path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </BaseIcon>
  );
}

export function CheckBadgeIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.2 2.3 2.3 4.7-4.8" />
    </BaseIcon>
  );
}

export function CloseSmallIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M17 7 7 17M7 7l10 10" />
    </BaseIcon>
  );
}

export function SparkleAiIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="m12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z" />
      <path d="m18.5 15.5.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2Z" />
    </BaseIcon>
  );
}

export function InvoiceContractIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </BaseIcon>
  );
}
