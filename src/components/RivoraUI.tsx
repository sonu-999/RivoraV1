import React from 'react';

export interface RivoraCardProps {
  hasAura?: boolean;
  className?: string;
  onClick?: () => void;
  children: React.ReactNode;
}

export const RivoraCard: React.FC<RivoraCardProps> = ({
  hasAura = false,
  className = '',
  onClick,
  children,
}) => {
  return (
    <div
      onClick={onClick}
      className={`relative w-full overflow-hidden rounded-[22px] bg-[#17171A] border border-[#27272A] ${
        onClick ? 'cursor-pointer transition-colors hover:border-[#343437]' : ''
      } ${className}`}
    >
      {hasAura && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 90% -10%, rgba(243, 103, 18, 0.22) 0%, rgba(159, 72, 20, 0.10) 40%, transparent 72%)',
          }}
        />
      )}
      <div className="relative flex flex-col gap-3.5 p-[18px]">{children}</div>
    </div>
  );
};

export interface RivoraInsetBoxProps {
  className?: string;
  padding?: string;
  onClick?: () => void;
  children: React.ReactNode;
}

export const RivoraInsetBox: React.FC<RivoraInsetBoxProps> = ({
  className = '',
  padding = 'p-3.5',
  onClick,
  children,
}) => {
  return (
    <div
      onClick={onClick}
      className={`w-full rounded-[16px] bg-[#222225] border border-[#27272A] ${padding} ${
        onClick ? 'cursor-pointer transition-colors hover:border-[#343437]' : ''
      } ${className}`}
    >
      {children}
    </div>
  );
};

export type RivoraButtonVariant = 'default' | 'dark' | 'amber' | 'danger' | 'amberOutline';

export interface RivoraButtonProps {
  children?: React.ReactNode;
  text?: string;
  onClick?: () => void;
  variant?: RivoraButtonVariant;
  disabled?: boolean;
  className?: string;
  type?: 'button' | 'submit' | 'reset';
}

export const RivoraButton: React.FC<RivoraButtonProps> = ({
  children,
  text,
  onClick,
  variant = 'default',
  disabled = false,
  className = '',
  type = 'button',
}) => {
  const styles: Record<RivoraButtonVariant, string> = {
    default: 'bg-[#17171A] border-[#343437] text-[#EDEDEF] hover:bg-[#1D1D21]',
    dark: 'bg-[#222225] border-[#27272A] text-[#EDEDEF] hover:bg-[#2B2B30]',
    amber: 'bg-[#F36712] border-[#F36712] text-white font-semibold hover:bg-[#FF7A29]',
    danger: 'bg-[#381A1C] border-[#5C2629] text-[#FF6B6E] hover:bg-[#462023]',
    amberOutline: 'bg-[#222225] border-[#F36712]/50 text-[#F36712] hover:bg-[#F36712]/10',
  };

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-[38px] items-center justify-center gap-1.5 rounded-[8px] border px-3 text-[12.5px] font-medium transition-colors select-none whitespace-nowrap ${
        styles[variant]
      } ${disabled ? 'opacity-35 cursor-not-allowed' : 'cursor-pointer'} ${className}`}
    >
      {children ?? text}
    </button>
  );
};

export interface RivoraSwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  activeColor?: string;
  disabled?: boolean;
}

export const RivoraSwitch: React.FC<RivoraSwitchProps> = ({
  checked,
  onCheckedChange,
  activeColor = '#F36712',
  disabled = false,
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onCheckedChange(!checked);
      }}
      className={`relative inline-flex h-[22px] w-[36px] shrink-0 items-center rounded-full transition-colors duration-150 ${
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
      }`}
      style={{
        backgroundColor: disabled ? '#1E1E22' : checked ? activeColor : '#26262F',
      }}
    >
      <span
        className="inline-block h-[18px] w-[18px] rounded-full transition-transform duration-150"
        style={{
          backgroundColor: disabled ? '#505058' : checked ? '#FFFFFF' : '#8E8E99',
          transform: checked ? 'translateX(16px)' : 'translateX(2px)',
        }}
      />
    </button>
  );
};

export interface RivoraCheckboxProps {
  checked: boolean;
  checkColor?: string;
}

export const RivoraCheckbox: React.FC<RivoraCheckboxProps> = ({
  checked,
  checkColor = '#F36712',
}) => {
  return (
    <span
      className="inline-flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-[4px] border transition-colors"
      style={{
        backgroundColor: checked ? `${checkColor}26` : 'transparent',
        borderColor: checked ? checkColor : '#3E3E48',
      }}
    >
      {checked && (
        <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none">
          <path
            d="M2.5 6.2L5 8.7L9.5 3.5"
            stroke={checkColor}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
};

export interface NetworkDotProps {
  color: string;
  size?: number;
  hasHalo?: boolean;
}

export const NetworkDot: React.FC<NetworkDotProps> = ({
  color,
  size = 10,
  hasHalo = true,
}) => {
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size + 6, height: size + 6 }}
    >
      {hasHalo && (
        <span
          className="absolute inset-0 rounded-full opacity-30 animate-pulse"
          style={{ backgroundColor: color }}
        />
      )}
      <span
        className="relative rounded-full"
        style={{ width: size, height: size, backgroundColor: color }}
      />
    </span>
  );
};

export interface LargeProgressBarProps {
  progress: number; // 0..1
  secondaryProgress?: number; // 0..1
  height?: number;
  primaryColor?: string;
  secondaryColor?: string;
}

export const LargeProgressBar: React.FC<LargeProgressBarProps> = ({
  progress,
  secondaryProgress = 0,
  height = 6,
  primaryColor = '#F36712',
  secondaryColor = '#C5C5CB',
}) => {
  const p1 = Math.max(0, Math.min(1, progress));
  const p2 = Math.max(0, Math.min(1 - p1, secondaryProgress));

  return (
    <div
      className="flex w-full overflow-hidden rounded-full bg-[#333336]"
      style={{ height }}
    >
      {p1 > 0 && (
        <div
          className="h-full transition-all duration-300"
          style={{ width: `${p1 * 100}%`, backgroundColor: primaryColor }}
        />
      )}
      {p2 > 0 && (
        <div
          className="h-full transition-all duration-300"
          style={{ width: `${p2 * 100}%`, backgroundColor: secondaryColor }}
        />
      )}
    </div>
  );
};

export interface FileTileProps {
  extension: string;
  size?: 'sm' | 'md';
}

export const FileTile: React.FC<FileTileProps> = ({ extension, size = 'md' }) => {
  const clean = (extension || 'BIN').toUpperCase().slice(0, 5);
  if (size === 'sm') {
    return (
      <span className="inline-flex items-center justify-center rounded-[6px] bg-[#222225] border border-[#27272A] px-1.5 py-0.5 font-mono-rivora text-[10px] font-bold text-[#A0A0A7]">
        {clean}
      </span>
    );
  }
  return (
    <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[14px] bg-[#222225] border border-white/10 font-mono-rivora text-[13px] font-semibold tracking-wider text-[#EDEDEF]">
      {clean}
    </div>
  );
};

export const FolderOutlineIcon: React.FC<{ className?: string }> = ({
  className = 'w-3.5 h-3.5 text-[#C8C8CE]',
}) => (
  <svg viewBox="0 0 18 16" fill="none" className={className}>
    <path
      d="M1.5 5.2V14C1.5 14.2761 1.72386 14.5 2 14.5H16C16.2761 14.5 16.5 14.2761 16.5 14V5.7C16.5 5.42386 16.2761 5.2 16 5.2H9.2L7.5 2.8H2.5C1.94772 2.8 1.5 3.24772 1.5 3.8V5.2Z"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const MiniStatBox: React.FC<{
  label: string;
  value: string;
  valueColor?: string;
}> = ({ label, value, valueColor = '#EDEDEF' }) => (
  <div className="flex flex-1 flex-col gap-1 rounded-[12px] bg-[#222225] border border-[#27272A] px-3 py-2.5">
    <span className="font-mono-rivora text-[9.5px] tracking-[0.06em] text-[#85858D]">
      {label}
    </span>
    <span
      className="font-mono-rivora text-[12.5px] font-bold leading-4 truncate"
      style={{ color: valueColor }}
    >
      {value}
    </span>
  </div>
);
