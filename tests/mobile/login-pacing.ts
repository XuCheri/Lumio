// The real API allows 10 password attempts / minute from this shared loopback proxy.
// Reserve at case start so no artificial pause occurs inside an in-flight race test.
const reservations: number[] = [];
export async function reservePasswordLogins(count: number): Promise<void> {
  while (true) {
    const now = Date.now();
    while (reservations.length && reservations[0] <= now - 62_000)
      reservations.shift();
    if (reservations.length + count <= 9) {
      reservations.push(...Array<number>(count).fill(now));
      return;
    }
    await new Promise((resolve) =>
      setTimeout(resolve, reservations[0] + 62_000 - now),
    );
  }
}
