import { checkAndSettle } from '../_lib/phonepe.js';

// PhonePe sends either a Base64 "response" (older format) or plain JSON.
export function readOrderId(body) {
    const payload = body?.response
        ? JSON.parse(Buffer.from(body.response, 'base64').toString('utf8'))
        : body;
    return payload?.data?.merchantOrderId || payload?.payload?.merchantOrderId || null;
}

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
        const orderId = readOrderId(req.body);
        if (!orderId) {
            return res.status(400).json({ error: 'Missing order id' });
        }

        // Anyone can post here, so the message is only a hint about which order
        // to look at. Whether it was paid is asked of PhonePe directly.
        const { result } = await checkAndSettle(orderId);

        // An error status makes PhonePe send the message again later.
        if (result === 'error') {
            return res.status(500).json({ error: 'Booking could not be updated' });
        }
        return res.status(200).json({ success: true });
    } catch (error) {
        console.error("Webhook Error:", error);
        return res.status(500).json({ error: error.message || 'Webhook processing failed' });
    }
}
