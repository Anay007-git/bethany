import { setSeasons } from '../utils/seasons';
import { supabase } from './supabase';

export const SupabaseService = {

    // 1. Create a New Booking
    // Guests go through a database function that always starts the booking as
    // 'pending'. Staff bookings are written directly, which needs an admin session.
    async createBooking(bookingData) {
        try {
            const roomIds = bookingData.selectedRooms.map(r => ({ id: r.id, name: r.name }));
            const result = bookingData.source === 'offline'
                ? await SupabaseService.createStaffBooking(bookingData, roomIds)
                : await SupabaseService.createGuestBooking(bookingData, roomIds);
            if (!result.success) return result;

            // Refresh the public calendars in the background
            roomIds.forEach(room => SupabaseService.generateAndUploadIcal(room.id));
            return result;
        } catch (error) {
            console.error('Booking Error:', error);
            return { success: false, error: error.message };
        }
    },

    async createGuestBooking(bookingData, roomIds) {
        const { data, error } = await supabase.rpc('create_guest_booking', {
            p: {
                name: bookingData.name,
                email: bookingData.email,
                phone: bookingData.phone,
                room_ids: roomIds,
                check_in: bookingData.checkIn,
                check_out: bookingData.checkOut,
                guests_count: parseInt(bookingData.guests, 10),
                total_price: bookingData.totalPrice,
                meal_preferences: bookingData.meals,
                special_requests: bookingData.message,
                source: 'website',
                invoice_items: bookingData.invoiceItems || []
            }
        });
        if (error) throw error;
        return data;
    },

    async createStaffBooking(bookingData, roomIds) {
        for (const room of roomIds) {
            const { data: subOverlap } = await supabase
                .from('subscription_bookings')
                .select('id')
                .eq('room_id', room.id)
                .eq('status', 'confirmed')
                .lt('check_in', bookingData.checkOut)
                .gt('check_out', bookingData.checkIn)
                .limit(1);
            if (subOverlap?.length > 0) {
                return { success: false, error: `Room "${room.name}" is already reserved by a subscription member during the selected dates.` };
            }
        }

        const { data: guest, error: guestError } = await supabase
            .from('guests')
            .insert([{ full_name: bookingData.name, email: bookingData.email, phone: bookingData.phone }])
            .select()
            .single();
        if (guestError) throw guestError;

        const { data: booking, error: bookingError } = await supabase
            .from('bookings')
            .insert([{
                guest_id: guest.id,
                room_ids: roomIds,
                check_in: bookingData.checkIn,
                check_out: bookingData.checkOut,
                guests_count: parseInt(bookingData.guests, 10),
                total_price: bookingData.totalPrice,
                meal_preferences: bookingData.meals,
                special_requests: bookingData.message,
                status: 'confirmed',
                source: 'offline'
            }])
            .select()
            .single();
        if (bookingError) throw bookingError;

        if (bookingData.invoiceItems?.length > 0) {
            await SupabaseService.createInvoice({
                bookingId: booking.id, items: bookingData.invoiceItems, total: bookingData.totalPrice
            });
        }
        return { success: true, booking, guest };
    },

    // 1.2 Send Booking Confirmation Email (Edge Function)
    async sendBookingConfirmation(bookingData) {
        try {
            console.log("Triggering Email Function...");
            const { data, error } = await supabase.functions.invoke('send-booking-email', {
                body: { booking: bookingData }
            });

            if (!error && data?.success) {
                console.log("Email Function Response:", data);
                return { success: true, data };
            }

            console.warn("Supabase Edge Email failed, invoking /api/booking/send-email fallback...", error);
            const res = await fetch('/api/booking/send-email', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ booking: bookingData })
            });
            const fallbackData = await res.json();
            return { success: fallbackData.success !== false, data: fallbackData };

        } catch (err) {
            console.error("Email Invocation Failed, attempting direct /api/booking/send-email fallback:", err);
            try {
                const res = await fetch('/api/booking/send-email', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ booking: bookingData })
                });
                const fallbackData = await res.json();
                return { success: fallbackData.success !== false, data: fallbackData };
            } catch (fallbackErr) {
                return { success: false, error: fallbackErr };
            }
        }
    },

    // 1.5 Create Invoice
    async createInvoice({ bookingId, items, total }) {
        try {
            const invNum = `INV-${Date.now().toString().slice(-6)}`;

            const { error } = await supabase
                .from('invoices')
                .insert([{
                    booking_id: bookingId,
                    invoice_number: invNum,
                    items: items, // JSONB Array
                    total_amount: total,
                    status: 'issued'
                }]);

            if (error) {
                console.error('Invoice Creation Error:', error);
            }
        } catch (err) {
            console.error('Invoice Logic Error:', err);
        }
    },

    // --- INVENTORY MANAGEMENT ---

    // Get all rooms, always together with the seasons that price them
    getRooms: async () => {
        const [{ data, error }] = await Promise.all([
            supabase.from('rooms').select('*').order('id'),
            SupabaseService.getSeasons()
        ]);
        if (error) {
            console.error('Error fetching rooms:', error);
            return [];
        }
        return data;
    },

    // --- SEASONS (peak and normal dates, chosen by the admin) ---

    // ready is false until supabase_seasons.sql has been run
    getSeasons: async () => {
        const { data, error } = await supabase.from('season_periods').select('*').order('created_at', { ascending: false });
        if (error) {
            console.warn('Seasons not loaded, using the built-in dates:', error.message);
            return { ready: false, data: [] };
        }
        setSeasons(data);
        return { ready: true, data };
    },
    addSeason: async (season) => {
        const { error } = await supabase.from('season_periods').insert([season]);
        return { success: !error, error };
    },
    deleteSeason: async (id) => {
        const { data, error } = await supabase.from('season_periods').delete().eq('id', id).select();
        return { success: !error && data.length > 0, error };
    },

    // Update room details
    updateRoom: async (roomId, updates) => {
        const { data, error } = await supabase
            .from('rooms')
            .update(updates)
            .eq('id', roomId)
            .select();

        if (error) {
            console.error('Error updating room:', error);
            return { success: false, error };
        }
        return { success: true, data };
    },

    // Create new room
    createRoom: async (roomData) => {
        try {
            const { data, error } = await supabase
                .from('rooms')
                .insert([roomData])
                .select();
            if (error) throw error;
            return { success: true, data: data?.[0] };
        } catch (error) {
            console.error('Error creating room:', error);
            return { success: false, error: error.message || error };
        }
    },

    // Delete room
    deleteRoom: async (roomId) => {
        try {
            const { error } = await supabase
                .from('rooms')
                .delete()
                .eq('id', roomId);
            if (error) throw error;
            return { success: true };
        } catch (error) {
            console.error('Error deleting room:', error);
            return { success: false, error: error.message || error };
        }
    },

    // Upload Room Image
    uploadRoomImage: async (file) => {
        try {
            const fileName = `${Date.now()}_${file.name.replace(/\s/g, '_')}`;
            const { data, error } = await supabase.storage
                .from('room-images')
                .upload(fileName, file);

            if (error) throw error;

            const { data: { publicUrl } } = supabase.storage
                .from('room-images')
                .getPublicUrl(fileName);

            return { success: true, publicUrl };
        } catch (error) {
            console.error('Error uploading image:', error);
            return { success: false, error };
        }
    },

    // Get OTA blocked dates from Supabase
    getBlockedDates: async (roomId = null) => {
        try {
            let query = supabase.from('ota_blocked_dates').select('*');

            if (roomId) {
                query = query.eq('room_id', roomId);
            }

            const { data, error } = await query;
            if (error) throw error;

            return { success: true, data: data || [] };
        } catch (error) {
            console.error('Error fetching blocked dates:', error);
            return { success: false, data: [] };
        }
    },

    // 2. Admin: Get Dashboard Stats
    getDashboardStats: async () => {
        try {
            // Fetch recent bookings (last 30 days)
            const { data: recentBookings, error } = await supabase
                .from('bookings')
                .select(`
                    *,
                    guests (
                        full_name,
                        email,
                        phone
                    )
                `)
                .order('created_at', { ascending: false })
                .order('created_at', { ascending: false });
            // .limit(50); // REMOVED LIMIT to allow full analytics calculation on client side

            if (error) throw error;

            // Calculate Metrics
            const totalRevenue = recentBookings.reduce((sum, b) => sum + (b.total_price || 0), 0);
            const totalBookings = recentBookings.length;
            const pendingBookings = recentBookings.filter(b => b.status === 'pending').length;

            return {
                totalRevenue,
                totalBookings,
                pendingBookings,
                recentBookings
            };

        } catch (error) {
            console.error('Stats Fetch Error:', error);
            return null;
        }
    },

    // 3. Taken dates for the availability check: dates and rooms only, no guest details
    getAllBookings: async () => {
        const { data, error } = await supabase.rpc('get_availability');
        if (error) {
            console.error('Supabase Availability Fetch Error:', error);
            return [];
        }
        return data || [];
    },

    // 4. Admin: Update Booking Status
    updateBookingStatus: async (bookingId, newStatus) => {
        try {
            // 1. Fetch booking details FIRST to get Email + CheckIn for matching
            const { data: booking, error: fetchError } = await supabase
                .from('bookings')
                .select('*, guests(email)')
                .eq('id', bookingId)
                .single();

            if (fetchError) throw fetchError;

            // 2. Update Supabase
            const { data, error } = await supabase
                .from('bookings')
                .update({ status: newStatus })
                .eq('id', bookingId)
                .select();

            if (error) throw error;

            // 4. Trigger Email Notification on Status Change
            if (['confirmed', 'booked', 'cancelled'].includes(newStatus.toLowerCase())) {
                // Ensure booking object has updated status before sending to email edge function
                const updatedBookingForEmail = {
                    ...booking,
                    status: newStatus
                };
                // Fire and forget email trigger
                SupabaseService.sendBookingConfirmation(updatedBookingForEmail).catch(err => console.error("Auto Email Failed:", err));
            }

            return { success: true, data };
        } catch (error) {
            console.error('Update Status Error:', error);
            return { success: false, error };
        }
    },

    // 5. Upload Invoice PDF
    uploadInvoice: async (fileBlob, fileName) => {
        try {
            // 1. Upload to Supabase Storage
            const { data, error } = await supabase.storage
                .from('invoices')
                .upload(fileName, fileBlob, {
                    contentType: 'application/pdf',
                    upsert: true
                });

            if (error) throw error;

            // 2. Get Public URL
            const { data: { publicUrl } } = supabase.storage
                .from('invoices')
                .getPublicUrl(fileName);

            return { success: true, publicUrl };

        } catch (error) {
            console.error('Invoice Upload Error:', error);
            return { success: false, error };
        }
    },

    // --- Dynamic Coupons ---

    // 6. Valid Coupon (Public)
    validateCoupon: async (code) => {
        const { data, error } = await supabase.rpc('validate_coupon', { p_code: code });
        if (error) return { success: false, error: 'Could not check this coupon. Please try again.' };
        return data;
    },

    // 8. Admin: Get All Coupons
    getCoupons: async () => {
        try {
            const { data, error } = await supabase
                .from('coupons')
                .select('*')
                .order('created_at', { ascending: false });

            if (error) throw error;
            return { success: true, data };
        } catch (error) {
            return { success: false, error };
        }
    },

    // 9. Admin: Create Coupon
    createCoupon: async (couponData) => {
        try {
            const { data, error } = await supabase.from('coupons').insert([couponData]).select();
            if (error) throw error;
            return { success: true, data };
        } catch (error) {
            return { success: false, error };
        }
    },

    // 10. Admin: Update Coupon
    updateCoupon: async (id, updates) => {
        try {
            const { data, error } = await supabase.from('coupons').update(updates).eq('id', id).select();
            if (error) throw error;
            return { success: true, data };
        } catch (error) {
            return { success: false, error };
        }
    },

    // 11. Admin: Delete Coupon
    deleteCoupon: async (id) => {
        try {
            const { error } = await supabase.from('coupons').delete().eq('id', id);
            if (error) throw error;
            return { success: true };
        } catch (error) {
            return { success: false, error };
        }
    },

    // 6. Get Booking by Phone (Bill Lookup). Needs the full number.
    getBookingsByPhone: async (phone) => {
        const { data, error } = await supabase.rpc('find_bookings_by_phone', { p_phone: phone });
        return error ? { success: false, error } : { success: true, data: data || [] };
    },

    // 6.5 Check Returning Customer (Loyalty)
    checkReturningCustomer: async (phone) => {
        const { data, error } = await supabase.rpc('is_returning_guest', { p_phone: phone });
        if (error) console.error('Loyalty Check Error:', error);
        return data === true;
    },

    // --- iCal Sync (Direct OTP Support) ---
    // The server rebuilds the calendar file, so visitors need no upload rights.
    async generateAndUploadIcal(roomId) {
        try {
            const res = await fetch('/api/booking/sync-calendar', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ roomId })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            return data.publicUrl;
        } catch (err) {
            console.error('iCal Generation Failed:', err);
            return null;
        }
    },

    // Bill page: one booking with its guest and invoices, by its private id
    getBookingById: async (bookingId) => {
        const { data, error } = await supabase.rpc('get_bill', { p_booking_id: bookingId });
        if (error || !data) {
            console.error('Fetch Booking Error:', error);
            return { success: false, error: error || 'Not found' };
        }
        return { success: true, data };
    }
};
