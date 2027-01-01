import { checkAndSettle } from '../_lib/phonepe.js';

export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
    res.setHeader(
        'Access-Control-Allow-Headers',
        'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization'
    );

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'GET') {
        return res.status(405).json({ error: 'Method Not Allowed' });
    }

    try {
        const { orderId } = req.query;
        if (!orderId) {
            return res.status(400).json({ error: 'Missing orderId' });
        }

        // The booking is updated here, on the server, so a browser cannot mark
        // its own booking as paid.
        const { order, result } = await checkAndSettle(orderId);
        return res.status(200).json({ ...order, settled: result });
    } catch (error) {
        console.error("Payment Status Check Error:", error);
        return res.status(500).json({ error: error.message || 'Payment status check failed' });
    }
}
