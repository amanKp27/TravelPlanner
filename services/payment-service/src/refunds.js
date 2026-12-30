// Retry with the same receipt, including after a timeout between provider and database.
export async function reconcile(provider, job) {
  const order = job.gatewayReference;
  const amount = Math.round(job.amountInr * 100);
  const { items } = await provider.orders.fetchPayments(order);
  const payment = items.find(p => p.order_id === order && p.currency === "INR" &&
    p.amount === amount && ["captured","refunded"].includes(p.status));
  if (!payment) return { state:"REVIEW" };
  const receipt = job.paymentId;
  const prior = await provider.payments.fetchMultipleRefund(payment.id, {count:100});
  let refund = prior.items.find(r => r.receipt === receipt || r.id === job.reference);
  if (!refund) {
    if (job.reference || payment.amount_refunded || prior.items.length) return { state:"REVIEW" };
    refund = await provider.payments.refund(payment.id, {amount,receipt});
  }
  if (refund.payment_id !== payment.id || refund.amount !== amount || !refund.id)
    return {state:"REVIEW"};
  return {reference:refund.id, state:({processed:"PROCESSED",pending:"PENDING",failed:"FAILED"})[refund.status] ?? "REVIEW"};
}

export function startRefunds(db, provider) {
  async function tick() {
    try {
      // A lease permits recovery after a worker restart without holding a SQL lock during provider I/O.
      const jobs = await db.$queryRaw`
        UPDATE booking.refunds r SET "nextCheck"=now()+interval '2 minutes'
        FROM payment.payments p
        WHERE p.id=r."paymentId" AND p.status='SUCCEEDED' AND r."paymentId" IN (
          SELECT "paymentId" FROM booking.refunds WHERE state IN ('REQUESTED','PENDING')
          AND "nextCheck"<=now() ORDER BY "nextCheck" LIMIT 5 FOR UPDATE SKIP LOCKED
        ) RETURNING r."paymentId",r.reference,p."gatewayReference",p."amountInr"`;
      await Promise.all(jobs.map(async job=>{
        const result = await reconcile(provider,job);
        await db.$executeRaw`UPDATE booking.refunds SET state=${result.state}, reference=coalesce(${result.reference ?? null},reference),
          "nextCheck"=now()+interval '1 minute' WHERE "paymentId"=${job.paymentId} AND state IN ('REQUESTED','PENDING')`;
      }));
    } catch { console.warn("Refund check unavailable. Outstanding requests will be retried."); }
    setTimeout(tick,15000).unref();
  }
  tick();
}