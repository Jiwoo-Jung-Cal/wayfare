import { isUnknown, type DemoContext, type PlanOption, type Trip, type WorkspaceSnapshot } from '../../core/index.ts';
import { catalogPlans, destinationOfTrip } from './catalog.ts';
import { defaultPreferences, type Preferences } from './handler.ts';

/** Each trip's saved plan, and whether that trip has bookings. */
export type SavedSelections = Record<string, { plan: PlanOption; booked: boolean }>;

export function savedSelections(snapshot: Pick<WorkspaceSnapshot, 'trips' | 'plans' | 'bookings'>): SavedSelections {
  const out: SavedSelections = {};
  for (const trip of snapshot.trips) {
    const plan = snapshot.plans.find((p) => p.tripId === trip.id && p.id === trip.selectedPlanId);
    if (plan) out[trip.id] = { plan, booked: snapshot.bookings.some((b) => b.tripId === trip.id) };
  }
  return out;
}

/** Changes when the stored trip facts or any saved plan change, but not on clock or booking refreshes. */
export function selectionKey(trip: Trip, selections: SavedSelections): string {
  return JSON.stringify([trip.workspaceId, trip.id, trip.origin, trip.destination, trip.startDate, trip.endDate,
    Object.entries(selections).map(([id, s]) => [id, s.plan]).sort(([a], [b]) => String(a).localeCompare(String(b)))]);
}

/** The feature's own persisted plan-ID convention: `<catalog plan>[-free-time][-x<travelers>]`. */
function savedVariant(trip: Trip, saved: PlanOption, ctx: DemoContext): { travelers: number; freeTime: boolean } | null {
  const destination = destinationOfTrip(trip.id);
  const match = /^(.+?)(-free-time)?(?:-x([2-9]))?$/.exec(saved.id);
  if (!destination || !match || !catalogPlans(destination.key, ctx).some((p) => p.id === match[1])) return null;
  return {
    travelers: Number(match[3] ?? 1),
    freeTime: !!match[2] && saved.assumptions.includes('No paid activity selected; free time has no booked service.')
      && !saved.lineItems.some((item) => item.kind === 'activity'),
  };
}

/**
 * Only restore facts the repository actually stores: route, dates, group size and activity choice.
 * Budget and ranking are absent in v1, so they return to the destination's defaults. The budget is
 * raised only as far as needed for the saved plan to fit.
 */
export function restoredPreferences(trip: Trip, saved: PlanOption | null, ctx: DemoContext): Preferences {
  const defaults = defaultPreferences(ctx, destinationOfTrip(trip.id)?.key);
  const variant = saved && savedVariant(trip, saved, ctx);
  const savedTotal = saved && !isUnknown(saved.total) ? Math.ceil(saved.total.amountMinor / 100) : 0;
  return {
    ...defaults,
    origin: trip.origin.name,
    destination: trip.destination.name,
    startDate: trip.startDate,
    endDate: trip.endDate,
    budget: String(Math.max(Number(defaults.budget), savedTotal)),
    travelers: variant?.travelers ?? defaults.travelers,
    interest: variant?.freeTime ? 'free_time' : defaults.interest,
  };
}
