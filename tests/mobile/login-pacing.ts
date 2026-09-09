// The real API allows 10 password attempts / minute from this shared loopback proxy.
// Reserve at case start so no artificial pause occurs inside an in-flight race test.
const reservations: number[] = [];
const otpReservations: number[] = [];
export async function reservePasswordLogins(count: number): Promise<void> {
  return reserveAuthRequests(count, 0);
}

/** Reserve both real throttles together before a journey; never pause an in-flight race. */
export async function reserveAuthRequests(
  passwordLogins: number,
  otpSends: number,
): Promise<void> {
  if (passwordLogins < 0 || passwordLogins > 9 || otpSends < 0 || otpSends > 4)
    throw new Error("Invalid auth request budget");
  while (true) {
    const now = Date.now();
    for (const rows of [reservations, otpReservations])
      while (rows.length && rows[0] <= now - 62_000) rows.shift();
    if (
      reservations.length + passwordLogins <= 9 &&
      otpReservations.length + otpSends <= 4
    ) {
      reservations.push(...Array<number>(passwordLogins).fill(now));
      otpReservations.push(...Array<number>(otpSends).fill(now));
      return;
    }
    const waits = [
      reservations.length + passwordLogins > 9
        ? reservations[0] + 62_000 - now
        : 0,
      otpReservations.length + otpSends > 4
        ? otpReservations[0] + 62_000 - now
        : 0,
    ];
    await new Promise((resolve) => setTimeout(resolve, Math.max(...waits)));
  }
}
