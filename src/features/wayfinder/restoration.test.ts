import { describe, expect, it } from 'vitest';
import { DEMO_CLOCK_START, demoPlans, demoTrip } from '../../core/index.ts';
import { tripFor } from './catalog.ts';
import { defaultPreferences, generatePlans } from './handler.ts';
import { restoredPreferences, savedSelections, selectionKey } from './restoration.ts';

const ctx = { workspaceId: 'workspace-restore', now: DEMO_CLOCK_START };
const trip = demoTrip(ctx);

describe('saved Plan restoration', () => {
  it('restores the stored free-time variant without inventing its original budget or ranking', async () => {
    const generated = await generatePlans({ ...defaultPreferences(ctx), budget: '800', interest: 'free_time', priority: 'convenience' }, { ...ctx, tripId: trip.id });
    if (!generated.ok) throw new Error(generated.error.message);
    const saved = generated.value.options.find((o) => o.plan.id === 'plan-demo-saver-free-time')!.plan;
    expect(restoredPreferences(trip, saved, ctx)).toMatchObject({ interest: 'free_time', budget: '1000', priority: 'price', travelers: 1 });
    expect(saved.total).toEqual({ amountMinor: 73500, currency: 'USD' });
  });

  it('uses actual trip route and dates, allowing existing unsupported-input validation to reject them', async () => {
    const preferences = restoredPreferences({ ...trip, origin: { name: 'Vienna', code: 'VIE' }, endDate: '2026-11-24' }, null, ctx);
    expect(preferences).toMatchObject({ origin: 'Vienna', destination: trip.destination.name, endDate: '2026-11-24' });
    const result = await generatePlans(preferences, { ...ctx, tripId: trip.id });
    expect(result).toMatchObject({ ok: false, error: { code: 'unsupported' } });
  });

  it('does not infer free time from an arbitrary ID or a missing paid activity alone', () => {
    expect(restoredPreferences(trip, null, ctx).interest).toBe('skyline');
    const sample = demoPlans(ctx)[0]!;
    expect(restoredPreferences(trip, { ...sample, id: 'arbitrary-free-time', lineItems: [], assumptions: ['No paid activity selected; free time has no booked service.'] }, ctx).interest).toBe('skyline');
    expect(restoredPreferences(trip, { ...sample, id: `${sample.id}-free-time`, lineItems: [] }, ctx).interest).toBe('skyline');
  });

  it('restores group size with free time, and raises the budget only as far as the saved plan needs', async () => {
    const generated = await generatePlans({ ...defaultPreferences(ctx), budget: '5000', interest: 'free_time', travelers: 2 }, { ...ctx, tripId: trip.id });
    if (!generated.ok) throw new Error(generated.error.message);
    const saved = generated.value.options.find((o) => o.plan.id === 'plan-demo-saver-free-time-x2')!.plan;
    expect(saved.total).toEqual({ amountMinor: 102500, currency: 'USD' });
    const restored = restoredPreferences(trip, saved, ctx);
    expect(restored).toMatchObject({ travelers: 2, interest: 'free_time', budget: '1025', priority: 'price' });
    const again = await generatePlans(restored, { ...ctx, tripId: trip.id });
    if (!again.ok) throw new Error(again.error.message);
    expect(again.value.options.find((o) => o.plan.id === saved.id)?.budgetStatus).toBe('within');
  });

  it('uses the defaults of the trip being opened, not New York', async () => {
    const chicago = tripFor('chi', ctx);
    const restored = restoredPreferences(chicago, null, ctx);
    expect(restored).toMatchObject({ destination: 'Chicago', startDate: '2026-12-11', endDate: '2026-12-13', budget: '800' });
    expect(await generatePlans(restored, { ...ctx, tripId: chicago.id })).toMatchObject({ ok: true });
  });

  it('keeps each trip’s saved plan separate and notices when any of them is cleared', () => {
    const chicago = { ...tripFor('chi', ctx), selectedPlanId: 'plan-chi-saver' };
    const plan = { ...demoPlans(ctx)[0]!, id: 'plan-chi-saver', tripId: chicago.id };
    const before = savedSelections({ trips: [trip, chicago], plans: [plan], bookings: [] });
    expect(before).toEqual({ [chicago.id]: { plan, booked: false } });
    const after = savedSelections({ trips: [trip], plans: [], bookings: [] });
    expect(after).toEqual({});
    expect(selectionKey(trip, before)).not.toBe(selectionKey(trip, after));
    expect(selectionKey(trip, before)).toBe(selectionKey(trip, structuredClone(before)));
  });
});
