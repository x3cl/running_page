import {
  Activity as Pulse,
  Footprints,
  Bike,
  MountainSnow,
  Waves,
  Dumbbell,
  PersonStanding,
  Sailboat,
  Mountain,
  Snowflake,
} from 'lucide-react';
import { ArcheryIcon } from '../src/components/ArcheryIcon';
import { ClimbingIcon } from '../src/components/ClimbingIcon';
import { sports, isClimb, type Sport } from './data';
export function SportMark({ kind, size = 20 }: { kind: Sport; size?: number }) {
  const color = sports[kind].color;
  if (isClimb(kind)) return <ClimbingIcon size={size} color={color} />;
  if (kind === 'archery')
    return <ArcheryIcon color={color} width={size} height={size} />;
  if (kind === 'run' || kind === 'indoor_run')
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="16" cy="4" r="2.35" fill={color} stroke="none" />
        <path d="m5 10 3-3 5 .8-3.6 6.7 5 2.2.8 5M2 17h4l3.5-3M13 8l2.8 4.2L21 11" />
      </svg>
    );
  const Icon =
    (
      {
        trail: Mountain,
        walk: Footprints,
        cardio: Pulse,
        hike: Footprints,
        bike: Bike,
        swim: Waves,
        ski: Snowflake,
        strength: Dumbbell,
        water: Sailboat,
        multi: PersonStanding,
        other: Pulse,
      } as Partial<Record<Sport, typeof Pulse>>
    )[kind] || MountainSnow;
  return <Icon size={size} color={color} strokeWidth={2} aria-hidden="true" />;
}
export function Badge({ kind }: { kind: Sport }) {
  return (
    <i className="badge" style={{ background: sports[kind].color + '18' }}>
      <SportMark kind={kind} size={23} />
    </i>
  );
}
