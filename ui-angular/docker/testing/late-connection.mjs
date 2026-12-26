// Each page asks the gateway for the same things when the connection comes after the page. A page that
// asks only once, before it is connected, stays without its data.
//   node docker/testing/late-connection.mjs --out <folder> [options of browser.mjs]
import assert from "node:assert/strict";
import { run, until } from "./browser.mjs";
import { PAGES } from "./pages.mjs";

const LATE = 1500;
/** Asked by the shell now and then, or only in answer to an event. */
const NOW_AND_THEN =
  /^(?:connect|chat\.|sessions\.|node\.|device\.|health|status|system\.|presence)/u;

/** The methods that a page asks for when the answers of the gateway start `delay` ms late. */
async function asked(context, address, delay) {
  const page = await context.newPage();
  const methods = new Set();
  let last = Date.now();
  await page.routeWebSocket(/.*/u, (socket) => {
    const opened = Date.now();
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      const { type, method } = JSON.parse(message);
      if (type === "req") {
        methods.add(method);
        last = Date.now();
      }
      server.send(message);
    });
    server.onMessage((message) => {
      setTimeout(() => socket.send(message), Math.max(0, opened + delay - Date.now()));
    });
  });
  await page.goto(address);
  await until("a connection", () => methods.size > 1, Boolean, 20_000);
  await until("the end of the requests", () => Date.now() - last > 3000, Boolean, 15_000).catch(
    () => undefined,
  );
  await page.close();
  return methods;
}

const checks = Object.fromEntries(
  PAGES.map((address) => [
    address,
    async ({ context, origin }) => {
      const [soon, late] = await Promise.all(
        [0, LATE].map((delay) => asked(context, origin + address, delay)),
      );
      const missing = [...soon].filter((method) => !late.has(method) && !NOW_AND_THEN.test(method));
      assert.deepEqual(missing, []);
    },
  ]),
);

await run(checks, { shared: true });
