// Fuzz target: Dishweaver Family Command Center pairing parser (fast-check).
// Synthetic pairing strings only; no storage, network or real household data.
import test from "node:test";
import assert from "node:assert/strict";
import * as fc from "fast-check";
import { fccOrigin } from "../../src/lib/fcc-url.ts";
import { pairingFromText, pairingToText } from "../../src/lib/fcc-sync.ts";

const RUNS = Number(process.env.FUZZ_RUNS || 300);

test("fuzz: fccOrigin returns only https origins or throws an Error", () => {
  fc.assert(
    fc.property(fc.string({ maxLength: 80 }), (input) => {
      try {
        const origin = fccOrigin(input);
        assert.match(origin, /^https:\/\//);
        assert.equal(origin.endsWith("/"), false);
      } catch (error) {
        assert.ok(error instanceof Error);
      }
    }),
    { numRuns: RUNS },
  );
});

test("fuzz: fccOrigin refuses http, credentials and non-http schemes", () => {
  fc.assert(
    fc.property(fc.stringMatching(/^[a-z]{2,10}\.[a-z]{2,6}$/), (host) => {
      assert.throws(() => fccOrigin(`http://${host}`), /https/);
      assert.throws(() => fccOrigin(`https://user:pass@${host}`), /username or password/);
      assert.throws(() => fccOrigin(`http://user:pass@${host}`), /username or password/);
      assert.equal(fccOrigin(host), `https://${host}`);
    }),
    { numRuns: RUNS },
  );
});

test("fuzz: pairingFromText never throws and returns a pairing or null", () => {
  fc.assert(
    fc.property(fc.string({ maxLength: 160 }), (text) => {
      const pairing = pairingFromText(text);
      if (pairing !== null) {
        assert.equal(typeof pairing.url, "string");
        assert.equal(typeof pairing.token, "string");
      }
    }),
    { numRuns: RUNS },
  );
});

test("fuzz: a valid pairing survives encode and decode", () => {
  fc.assert(
    fc.property(
      fc.stringMatching(/^[A-Za-z0-9_-]{32,64}$/),
      fc.stringMatching(/^[a-z]{2,10}\.[a-z]{2,6}$/),
      (token, host) => {
        const pairing = { url: `https://${host}`, token };
        assert.deepEqual(pairingFromText(pairingToText(pairing)), pairing);
      },
    ),
    { numRuns: RUNS },
  );
});
