import type { DeviceLocation } from '../services/ownLocation';
import type { PresenceSnapshot } from '../types/campus';

export type PeopleView = Omit<PresenceSnapshot, 't' | 'ts' | 'n'>;

/** The hub already includes the person who shares, so they are not added twice. */
export function withOwnLocation(
  view: PeopleView,
  own: DeviceLocation | null
): PeopleView {
  if (!own || view.me !== undefined) return view;
  return {
    ...view,
    p: [...view.p, [own.lat, own.lng]],
    acc: [...(view.acc ?? []), own.acc],
    me: view.p.length,
  };
}
