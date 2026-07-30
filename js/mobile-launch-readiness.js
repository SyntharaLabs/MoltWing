export function createLaunchReadinessQueue({
  prime = () => {},
  launch,
  isStarted = () => false,
  render = () => {},
  onError = () => {},
}) {
  if (typeof launch !== "function") throw new TypeError("launch is required");

  let phase = "loading";
  let queued = false;
  let inFlight = null;
  let failure = null;

  const show = (next) => {
    phase = next;
    render(next, failure);
  };

  const start = () => {
    if (phase === "failed" || phase === "launched") return false;
    if (inFlight) return inFlight;
    queued = false;
    show("launching");
    try {
      inFlight = Promise.resolve(launch())
        .then((result) => {
          if (isStarted()) show("launched");
          else show("ready");
          return result === true;
        })
        .catch((error) => {
          onError(error);
          show("ready");
          return false;
        })
        .finally(() => {
          inFlight = null;
        });
      return inFlight;
    } catch (error) {
      onError(error);
      show("ready");
      return Promise.resolve(false);
    }
  };

  render(phase, failure);

  return Object.freeze({
    state: () => phase,
    request() {
      if (phase === "failed" || phase === "launched") return false;
      prime();
      if (phase === "loading" || phase === "queued") {
        if (!queued) {
          queued = true;
          show("queued");
        }
        return true;
      }
      return start();
    },
    ready() {
      if (phase === "failed") return Promise.resolve(false);
      if (phase === "launched") return Promise.resolve(true);
      if (queued) return Promise.resolve(start());
      show("ready");
      return Promise.resolve(true);
    },
    fail(error) {
      failure = error instanceof Error ? error : new Error(String(error));
      queued = false;
      show("failed");
      return false;
    },
  });
}
