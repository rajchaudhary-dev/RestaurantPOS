import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({
  size = 18,
  children,
  ...rest
}: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export function ReceiptIcon({ size = 18, ...props }: IconProps) {
  return (
    <Svg size={size} {...props}>
      <path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21V3z" />
      <path d="M9 8h6M9 12h6M9 16h4" />
    </Svg>
  );
}

export function ErrorIcon({ size = 18, ...props }: IconProps) {
  return (
    <Svg size={size} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v5M12 16h.01" />
    </Svg>
  );
}

export function CheckCircleIcon({ size = 18, ...props }: IconProps) {
  return (
    <Svg size={size} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 12.5l2.5 2.5 4.5-5" />
    </Svg>
  );
}

export function MailCheckIcon({ size = 18, ...props }: IconProps) {
  return (
    <Svg size={size} {...props}>
      <rect x="3" y="5" width="18" height="14" />
      <path d="M3 7l9 6 9-6" />
    </Svg>
  );
}

export function EyeIcon({ size = 20, ...props }: IconProps) {
  return (
    <Svg size={size} {...props}>
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z" />
      <circle cx="12" cy="12" r="2.5" />
    </Svg>
  );
}

export function EyeOffIcon({ size = 20, ...props }: IconProps) {
  return (
    <Svg size={size} {...props}>
      <path d="M3 3l18 18" />
      <path d="M10.6 6.2A10.7 10.7 0 0 1 12 6c6.5 0 10 6 10 6a17.5 17.5 0 0 1-3.2 4" />
      <path d="M6.6 6.6C3.9 8.4 2 12 2 12s3.5 6 10 6c1.5 0 2.9-.3 4.1-.8" />
    </Svg>
  );
}

export function StorefrontIcon({ size = 16, ...props }: IconProps) {
  return (
    <Svg size={size} {...props}>
      <path d="M4 9l1.5-5h13L20 9" />
      <path d="M4 9v11h16V9" />
      <path d="M9 20v-6h6v6" />
    </Svg>
  );
}

export function LogoutIcon({ size = 16, ...props }: IconProps) {
  return (
    <Svg size={size} {...props}>
      <path d="M9 21H5V3h4" />
      <path d="M16 17l5-5-5-5" />
      <path d="M21 12H9" />
    </Svg>
  );
}

export function ShoppingBagIcon({ size = 16, ...props }: IconProps) {
  return (
    <Svg size={size} {...props}>
      <path d="M6 7h12l1 13H5L6 7z" />
      <path d="M9 7V5a3 3 0 0 1 6 0v2" />
    </Svg>
  );
}

export function SearchIcon({ size = 16, ...props }: IconProps) {
  return (
    <Svg size={size} {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </Svg>
  );
}

export function RefreshIcon({ size = 16, ...props }: IconProps) {
  return (
    <Svg size={size} {...props}>
      <path d="M20 11a8 8 0 0 0-14-4M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14 4M20 20v-4h-4" />
    </Svg>
  );
}

export function SwapHorizIcon({ size = 16, ...props }: IconProps) {
  return (
    <Svg size={size} {...props}>
      <path d="M7 16l-4-4 4-4M3 12h14" />
      <path d="M17 8l4 4-4 4" />
    </Svg>
  );
}

export function CloseIcon({ size = 16, ...props }: IconProps) {
  return (
    <Svg size={size} {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  );
}
