import React from 'react';
import { cn } from '@/lib/utils';

interface IconProps {
  className?: string;
}

/**
 * Studio-rendered photorealistic 3D obsidian titanium & emerald glass app icons.
 * Crisp 128x128 PNG assets — instant GPU rendering, zero SVG blur lag.
 */
function Real3DIcon({
  src,
  alt,
  className = 'h-7 w-7',
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      decoding="async"
      className={cn(
        'shrink-0 rounded-[9px] border border-emerald-400/20 object-cover shadow-[0_3px_10px_-3px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.18)]',
        className
      )}
    />
  );
}

export const OverviewIcon = ({ className }: IconProps) => (
  <Real3DIcon src="/icons/overview.png" alt="" className={className} />
);
export const JobsIcon = ({ className }: IconProps) => (
  <Real3DIcon src="/icons/jobs.png" alt="" className={className} />
);
export const SavedIcon = ({ className }: IconProps) => (
  <Real3DIcon src="/icons/saved.png" alt="" className={className} />
);
export const AppliedIcon = ({ className }: IconProps) => (
  <Real3DIcon src="/icons/applications.png" alt="" className={className} />
);
export const AutoApplyIcon = ({ className }: IconProps) => (
  <Real3DIcon src="/icons/autoapply.png" alt="" className={className} />
);
export const ResumeIcon = ({ className }: IconProps) => (
  <Real3DIcon src="/icons/resume.png" alt="" className={className} />
);
export const CoverLetterIcon = ({ className }: IconProps) => (
  <Real3DIcon src="/icons/coverletter.png" alt="" className={className} />
);
export const InterviewsIcon = ({ className }: IconProps) => (
  <Real3DIcon src="/icons/interviews.png" alt="" className={className} />
);
export const ProfileIcon = ({ className }: IconProps) => (
  <Real3DIcon src="/icons/profile.png" alt="" className={className} />
);
export const ExtensionIcon = ({ className }: IconProps) => (
  <Real3DIcon src="/icons/extension.png" alt="" className={className} />
);
export const AdminIcon = ({ className }: IconProps) => (
  <Real3DIcon src="/icons/admin.png" alt="" className={className} />
);
export const TargetMatchIcon = ({ className }: IconProps) => (
  <Real3DIcon src="/icons/target.png" alt="" className={className} />
);
export const AssessmentIcon = ({ className }: IconProps) => (
  <Real3DIcon src="/icons/resume.png" alt="" className={className} />
);
