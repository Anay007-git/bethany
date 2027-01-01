/**
 * Records the outcome of a payment. The order passed in must come straight from
 * PhonePe, never from a browser or a webhook body, because both can be forged.
 *
 * Safe to call repeatedly: the page polls and the webhook also fires, but only
 * the call that actually changes the booking records the payment and emails.
 */
export function readOrder(order) {
    const o = order?.state ? order : order?.data || {};
    const payment = o.paymentDetails?.[0];
    return {
        state: o.state,
        amount: Number(o.amount),
        transactionId: payment?.transactionId || null,
        method: payment?.paymentMode || 'phonepe'
    };
}

export async function settleOrder({ db, orderId, order, sendConfirmed, sendFailed }) {
    const { state, amount, transactionId, method } = readOrder(order);
    const paid = state === 'COMPLETED' || state === 'SUCCESS';
    if (!paid && state !== 'FAILED') return 'pending';

    const { data: booking, error } = await db
        .from('bookings').select('*, guests(*)').eq('id', orderId).maybeSingle();
    if (error) throw error;
    if (!booking) return 'unknown_booking';

    if (paid) {
        // One rupee of slack covers rounding.
        if (!(amount >= Math.round(Number(booking.total_price) * 100) - 100)) {
            console.error(`Order ${orderId}: paid ${amount} paise, less than the booking total. Not confirmed.`);
            return 'underpaid';
        }
        const { data: changed, error: updateError } = await db
            .from('bookings').update({ status: 'confirmed' })
            .eq('id', orderId).in('status', ['pending', 'cancelled']).select('id');
        if (updateError) throw updateError;
        if (!changed?.length) return 'already_settled';

        const { error: paymentError } = await db.from('payments').insert([{
            booking_id: orderId, amount: amount / 100, status: 'completed',
            transaction_id: transactionId, payment_method: method
        }]);
        if (paymentError) console.error('Payment insert error:', paymentError);
        await quietly(() => sendConfirmed({ ...booking, status: 'confirmed' }));
        return 'confirmed';
    }

    const { data: changed, error: cancelError } = await db
        .from('bookings').update({ status: 'cancelled' })
        .eq('id', orderId).eq('status', 'pending').select('id');
    if (cancelError) throw cancelError;
    if (!changed?.length) return 'already_settled';
    await quietly(() => sendFailed({ ...booking, status: 'cancelled' }));
    return 'cancelled';
}

// A mail problem must not make a recorded payment look like a failure.
async function quietly(send) {
    try {
        await send();
    } catch (err) {
        console.error('Booking email failed:', err);
    }
}
