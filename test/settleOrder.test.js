import test from 'node:test';
import assert from 'node:assert/strict';
import { settleOrder } from '../api/_lib/settleOrder.js';

// Minimal stand-in for the three Supabase calls settleOrder makes.
function fakeDb(booking) {
    const payments = [];
    const from = (table) => {
        const filters = [];
        let update = null;
        const matches = () => booking && filters.every(f => f(booking));
        const q = {
            select: () => q,
            update: (v) => { update = v; return q; },
            insert: async (rows) => { payments.push(...rows); return { error: null }; },
            eq: (k, v) => { filters.push(b => b[k] === v); return q; },
            in: (k, vs) => { filters.push(b => vs.includes(b[k])); return q; },
            maybeSingle: async () => ({ data: matches() ? { ...booking } : null, error: null }),
            then: (resolve) => {
                const hit = matches();
                if (hit && update) Object.assign(booking, update);
                resolve({ data: hit ? [{ id: booking.id }] : [], error: null });
            }
        };
        assert.ok(['bookings', 'payments'].includes(table));
        return q;
    };
    return { from, payments };
}

const setup = (status = 'pending') => {
    const booking = { id: 'b1', status, total_price: '5000.00' };
    const sent = [];
    const db = fakeDb(booking);
    const settle = (order) => settleOrder({
        db, orderId: 'b1', order,
        sendConfirmed: async () => sent.push('confirmed'),
        sendFailed: async () => sent.push('failed')
    });
    return { booking, sent, db, settle };
};
const paid = (amount) => ({ state: 'COMPLETED', amount, paymentDetails: [{ transactionId: 'T1', paymentMode: 'UPI' }] });

test('a full payment confirms the booking once, however often it is reported', async () => {
    const { booking, sent, db, settle } = setup();
    assert.equal(await settle(paid(500000)), 'confirmed');
    assert.equal(await settle(paid(500000)), 'already_settled');
    assert.equal(booking.status, 'confirmed');
    assert.deepEqual(sent, ['confirmed']);
    assert.deepEqual(db.payments, [{ booking_id: 'b1', amount: 5000, status: 'completed', transaction_id: 'T1', payment_method: 'UPI' }]);
});

test('paying less than the total does not confirm the booking', async () => {
    const { booking, sent, settle } = setup();
    assert.equal(await settle(paid(100)), 'underpaid');
    assert.equal(await settle({ state: 'COMPLETED' }), 'underpaid');
    assert.equal(booking.status, 'pending');
    assert.deepEqual(sent, []);
});

test('a pending order changes nothing', async () => {
    const { booking, settle } = setup();
    assert.equal(await settle({ state: 'PENDING', amount: 500000 }), 'pending');
    assert.equal(booking.status, 'pending');
});

test('a failed payment cancels a pending booking but never a confirmed one', async () => {
    const a = setup();
    assert.equal(await a.settle({ state: 'FAILED' }), 'cancelled');
    assert.equal(a.booking.status, 'cancelled');
    const b = setup('confirmed');
    assert.equal(await b.settle({ state: 'FAILED' }), 'already_settled');
    assert.equal(b.booking.status, 'confirmed');
});

test('a mail failure does not undo the confirmation', async () => {
    const { db, booking } = setup();
    const result = await settleOrder({
        db, orderId: 'b1', order: { data: paid(500000) },
        sendConfirmed: async () => { throw new Error('mail down'); }, sendFailed: async () => {}
    });
    assert.equal(result, 'confirmed');
    assert.equal(booking.status, 'confirmed');
});
