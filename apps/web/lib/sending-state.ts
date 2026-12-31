/**
 * Whether what was marked and is not on the server yet goes on its way: `held` without a connection, `signed_out` until
 * the person is back, and `resumed` when it goes after having been held.
 */
export type SendingState = "flowing" | "held" | "signed_out" | "resumed"
