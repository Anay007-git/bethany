import { StandardCheckoutClient, Env } from 'pg-sdk-node';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { settleOrder } from './settleOrder.js';
import sendBookingEmail from '../booking/send-email.js';
import sendFailedEmail from '../payment/send-failed-email.js';

export function getPhonePe() {
    return StandardCheckoutClient.getInstance(
        (process.env.PHONEPE_CLIENT_ID || '').trim(),
        (process.env.PHONEPE_CLIENT_SECRET || '').trim(),
        parseInt((process.env.PHONEPE_CLIENT_VERSION || '1').trim(), 10),
        (process.env.PHONEPE_ENV || '').trim() === 'PRODUCTION' ? Env.PRODUCTION : Env.SANDBOX
    );
}

// The email endpoints are request handlers, so give them a minimal response.
const callHandler = (handler, body) => handler(
    { method: 'POST', body },
    { setHeader() {}, status: (code) => ({ end() {}, json: (r) => { if (code >= 400) console.error('Email error:', r?.error); } }) }
);

/** Asks PhonePe for the real state of an order and records it. */
export async function checkAndSettle(orderId) {
    const order = await getPhonePe().getOrderStatus(orderId);
    try {
        const db = getSupabaseAdmin();
        const result = await settleOrder({
            db,
            orderId,
            order,
            sendConfirmed: async (booking) => {
                const { error } = await db.functions.invoke('send-booking-email', { body: { booking } });
                if (error) await callHandler(sendBookingEmail, { booking });
            },
            sendFailed: (booking) => callHandler(sendFailedEmail, { booking, bookingId: booking.id })
        });
        return { order, result };
    } catch (err) {
        // The guest still needs to know what happened to their money.
        console.error(`Order ${orderId} could not be recorded:`, err);
        return { order, result: 'error' };
    }
}
