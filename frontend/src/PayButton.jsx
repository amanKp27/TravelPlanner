import { useEffect, useState } from "react";

let checkout;
function loadCheckout(){
  if(window.Razorpay)return Promise.resolve();
  if(!checkout)checkout=new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.src="https://checkout.razorpay.com/v1/checkout.js";
    script.onload=resolve;
    script.onerror=()=>{checkout=null;script.remove();reject(new Error("Test checkout could not load. Try again."));};
    document.head.append(script);
  });
  return checkout;
}

export default function PayButton({ traveler, gatewayUrl, token, booking, onBookingChange }) {
  const [expired,setExpired]=useState(false);
  useEffect(()=>{
    if(!booking.holdUntil) return;
    const timer=setTimeout(()=>setExpired(true),Math.max(0,Date.parse(booking.holdUntil)-Date.now()));
    return ()=>clearTimeout(timer);
  },[booking.holdUntil]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [verification, setVerification] = useState(null);
  const [checkingBooking, setCheckingBooking] = useState(false);

  async function request(path, body) {
    const headers = { Authorization: `Bearer ${token}` };
    if (body) headers["Content-Type"] = "application/json";

    const response = await fetch(new URL(path, gatewayUrl), {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      if(response.status===503 && path==="/payments")throw new Error("Test payments are unavailable right now.");
      if (data.code === "ORDER_PENDING") {
        throw new Error("Your order is pending. Check again shortly.");
      }
      throw new Error(data.error || `Request failed (${response.status}).`);
    }

    return data;
  }

  async function refreshBooking() {
    const data = await request(`/bookings/${encodeURIComponent(booking.id)}`);
    onBookingChange(data.booking);

    if (data.booking.status === "PENDING") {
      setMessage("Payment received. Booking confirmation is still pending.");
    }
  }

  async function verify(proof) {
    const result = await request(
      `/payments/${encodeURIComponent(proof.paymentId)}/verify`,
      {
        razorpay_payment_id: proof.providerPaymentId,
        razorpay_signature: proof.signature,
      },
    );

    if (result.code === "REFUND_REQUESTED") {
      setMessage("Reservation closed. Check My Trips for the test refund.");
      await refreshBooking();
      return;
    }
    if (result.code === "CAPTURE_PENDING") {
      setMessage("Payment authorized. Check again shortly for confirmation.");
      return;
    }

    setCheckingBooking(true);
    await refreshBooking();
  }

  async function handlePay() {
    setBusy(true);
    setMessage("");

    try {
      if (checkingBooking) {
        await refreshBooking();
        return;
      }

      if (verification) {
        await verify(verification);
        return;
      }

      await loadCheckout();
      if (!window.Razorpay) {
        throw new Error("Checkout could not load. Check your connection and reload.");
      }

      const order = await request("/payments", {
        bookingId: booking.id,
        idempotencyKey: `checkout-${booking.id}`,
      });

      if (order.payment.status === "SUCCEEDED") {
        setCheckingBooking(true);
        await refreshBooking();
        return;
      }

      if (order.payment.status !== "PENDING") {
        throw new Error(`This payment is ${order.payment.status}.`);
      }

      if (!order.razorpayKeyId?.startsWith("rzp_test_")) {
        throw new Error("Test checkout is temporarily unavailable.");
      }

      const result = await new Promise((resolve) => {
        const checkout = new window.Razorpay({
          key: order.razorpayKeyId,
          order_id: order.razorpayOrderId,
          amount: Math.round(order.payment.amountInr * 100),
          currency: "INR",
          name: "Travel Planner",
          theme: { color: "#ad4729" },
          ...(traveler && { prefill: traveler }),
          description: `${booking.itemType === "HOTEL" ? "Hotel" : "Flight"} reservation`,
          handler: resolve,
          modal: { ondismiss: () => resolve(null) },
        });

        checkout.open();
      });

      if (!result) {
        setMessage("Checkout closed. You can reopen it for this booking.");
        return;
      }

      const proof = {
        paymentId: order.payment.id,
        providerPaymentId: result.razorpay_payment_id,
        signature: result.razorpay_signature,
      };

      setVerification(proof);
      await verify(proof);
    } catch (err) {
      setMessage(
        err.name === "TimeoutError" || err instanceof TypeError
          ? "Could not reach the server. Try again for this booking."
          : err.message,
      );
    } finally {
      setBusy(false);
    }
  }

  if (expired && !verification && !checkingBooking) return null;
  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={handlePay}
        disabled={busy}
        className="rounded-lg bg-pine px-4 py-2 font-semibold text-white disabled:opacity-60"
      >
        {busy
          ? "Please wait…"
          : verification || checkingBooking
            ? "Check payment status"
            : "Test payment"}
      </button>

      {message && <p role="status" className="mt-2 text-sm">{message}</p>}
    </div>
  );
}