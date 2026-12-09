type Lane = { pending: number[][]; busy: boolean };
const lane = (): Lane => ({ pending: [], busy: false });
// NSL1 input header (20 bytes) followed by the 16-byte input record.
const move = (p: number[]) => p.length === 36 && p[5] === 3 && p[20] === 3;
function replaceable(a: number[], b: number[]) {
  // Same generation, held buttons and modifiers. Never merge across an edge.
  return (
    move(a) &&
    move(b) &&
    [8, 9, 10, 11, 32, 33, 34, 35].every((i) => a[i] === b[i])
  );
}
export function relayQueue(
  send: (packets: number[][]) => Promise<boolean>,
  fail: (message: string) => void,
) {
  const input = lane(),
    video = lane();
  let stopped = false;
  function close() {
    stopped = true;
    input.pending.length = video.pending.length = 0;
  }
  async function drain(l: Lane) {
    if (l.busy || stopped) return;
    l.busy = true;
    try {
      while (!stopped && l.pending.length) {
        if (!(await send(l.pending.splice(0, 32))))
          throw Error("Stream expired");
      }
    } catch (e) {
      if (!stopped) {
        close();
        fail(String(e));
      }
    } finally {
      l.busy = false;
    }
  }
  return {
    close,
    enqueue(p: number[]) {
      if (stopped) return;
      const l = p[5] === 2 ? video : input;
      const last = l.pending[l.pending.length - 1];
      if (last && replaceable(last, p)) l.pending[l.pending.length - 1] = p;
      else if (l.pending.length >= 256) {
        close();
        fail("Stream too slow; reconnect to resume");
        return;
      } else l.pending.push(p);
      void drain(l);
    },
  };
}
