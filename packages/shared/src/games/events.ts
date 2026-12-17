/**
 * Compact, game-agnostic replay log codec shared by every game.
 * Each event is `<one-letter action code><delta ms since previous event, base36>`, joined by ".".
 */
export interface TimedEvent<A extends string> {
  /** Game time in ms since start (pauses excluded). */
  t: number;
  action: A;
}

export interface EventCodec<A extends string> {
  encode(events: readonly TimedEvent<A>[]): string;
  decode(encoded: string): TimedEvent<A>[];
  /** Character class accepted in an encoded log (for request validation). */
  alphabet: RegExp;
}

export function createEventCodec<A extends string>(codes: Record<A, string>): EventCodec<A> {
  const letters = Object.values<string>(codes);
  if (new Set(letters).size !== letters.length || letters.some((c) => !/^[a-z]$/.test(c))) {
    throw new Error("Event codes must be unique single lowercase letters");
  }
  const byCode = Object.fromEntries(Object.entries(codes).map(([a, c]) => [c, a])) as Record<string, A>;
  const tokenRe = new RegExp(`^([${letters.join("")}])([0-9a-z]{1,8})$`);

  return {
    alphabet: new RegExp(`^[${letters.join("")}0-9a-z.]*$`),
    encode(events) {
      let prev = 0;
      return events
        .map((e) => {
          const token = `${codes[e.action]}${(e.t - prev).toString(36)}`;
          prev = e.t;
          return token;
        })
        .join(".");
    },
    decode(encoded) {
      if (encoded === "") return [];
      let t = 0;
      return encoded.split(".").map((token, i) => {
        const m = tokenRe.exec(token);
        if (!m) throw new Error(`Invalid event token #${i}`);
        t += parseInt(m[2]!, 36);
        return { t, action: byCode[m[1]!]! };
      });
    },
  };
}
