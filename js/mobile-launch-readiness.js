const wrappedMobileX1Providers = new WeakSet();
const mobileX1InstallationKey = Symbol.for("moltwing.mobileX1MainnetRequest");

function isMobileWalletEnvironment(root) {
  const width = Number(root?.innerWidth || root?.document?.documentElement?.clientWidth || 0);
  const narrow = width > 0 && width <= 900;
  const coarse = Boolean(root?.matchMedia?.("(pointer: coarse)")?.matches);
  const touch = Number(root?.navigator?.maxTouchPoints || 0) > 0;
  return narrow && (coarse || touch);
}

function findMobileX1Provider(root) {
  return (
    root?.x1Wallet ||
    root?.x1wallet ||
    root?.x1 ||
    (root?.solana?.isX1Wallet || root?.solana?.isX1 ? root.solana : null)
  );
}

function findMobileBackpackProvider(root) {
  return (
    root?.backpack ||
    root?.xnft?.solana ||
    (root?.solana?.isBackpack ? root.solana : null)
  );
}

function withRequestedX1Mainnet(result, account) {
  const reported = result?.network ?? result?.chain ?? result?.chainId ?? result?.networkId;
  if (reported != null && String(reported).trim())
    return result && typeof result === "object"
      ? { ...result, publicKey: account || result.publicKey }
      : result;
  if (result && typeof result === "object" && (result.publicKey || result.address))
    return { ...result, publicKey: account || result.publicKey || result.address, chain: "x1:mainnet" };
  return { publicKey: account || null, chain: "x1:mainnet" };
}

function isRequestedOrReportedX1Mainnet(result) {
  const reported = result?.network ?? result?.chain ?? result?.chainId ?? result?.networkId;
  if (reported == null || !String(reported).trim()) return true;
  const label = String(reported).trim().toLowerCase();
  return label.includes("x1") && label.includes("mainnet");
}

function accountLabel(value) {
  try {
    return String(value?.toBase58?.() || value?.toString?.() || value || "");
  } catch {
    return "";
  }
}

function canonicalAccount(root, result, provider) {
  const raw = result?.publicKey ?? result?.address ?? result ?? provider?.publicKey ?? null;
  const label = accountLabel(raw);
  const PublicKey = root?.solanaWeb3?.PublicKey;
  if (!label || typeof PublicKey !== "function") return raw;
  try {
    return raw instanceof PublicKey ? raw : new PublicKey(label);
  } catch {
    return raw;
  }
}

function providerAccountMatches(providerAccount, expectedAccount) {
  if (accountLabel(providerAccount) !== accountLabel(expectedAccount)) return false;
  return typeof expectedAccount?.toBuffer !== "function" || typeof providerAccount?.toBuffer === "function";
}

function synchronizeProviderAccount(provider, account) {
  if (!provider || !account) return false;
  const expected = accountLabel(account);
  if (!expected) return false;
  if (providerAccountMatches(provider.publicKey, account)) return true;
  try {
    if ("_publicKey" in provider) provider._publicKey = account;
  } catch {}
  if (providerAccountMatches(provider.publicKey, account)) return true;
  try {
    provider.publicKey = account;
  } catch {}
  if (providerAccountMatches(provider.publicKey, account)) return true;
  try {
    Object.defineProperty(provider, "publicKey", {
      value: account,
      writable: true,
      configurable: true,
    });
  } catch {}
  return providerAccountMatches(provider.publicKey, account);
}

export function installMobileX1MainnetRequest({ root = globalThis, doc = root?.document } = {}) {
  if (!isMobileWalletEnvironment(root))
    return Object.freeze({ active: false, wrap: () => false, remove() {} });
  if (root?.[mobileX1InstallationKey]) return root[mobileX1InstallationKey];

  const wrap = () => {
    let available = false;
    const candidates = [
      { provider: findMobileX1Provider(root), requestMainnet: true },
      { provider: findMobileBackpackProvider(root), requestMainnet: false },
    ];
    for (const { provider, requestMainnet } of candidates) {
      if (!provider || typeof provider.connect !== "function") continue;
      available = true;
      if (wrappedMobileX1Providers.has(provider)) continue;
      const originalConnect = provider.connect;
      const mainnetConnect = async function (options) {
        const result = requestMainnet
          ? await originalConnect.call(this, {
              ...(options && typeof options === "object" ? options : {}),
              chain: "x1:mainnet",
            })
          : arguments.length
            ? await originalConnect.call(this, options)
            : await originalConnect.call(this);
        const account = canonicalAccount(root, result, provider);
        const normalized = withRequestedX1Mainnet(result, account);
        if (
          isRequestedOrReportedX1Mainnet(result) &&
          normalized.publicKey &&
          !synchronizeProviderAccount(provider, normalized.publicKey)
        ) throw new Error("Mobile wallet did not expose the connected account consistently");
        return normalized;
      };
      try {
        provider.connect = mainnetConnect;
      } catch {
        continue;
      }
      if (provider.connect !== mainnetConnect) continue;
      wrappedMobileX1Providers.add(provider);
    }
    return available;
  };

  wrap();
  doc?.addEventListener?.("pointerdown", wrap, true);
  const installation = Object.freeze({
    active: true,
    wrap,
    remove() { doc?.removeEventListener?.("pointerdown", wrap, true); },
  });
  try {
    Object.defineProperty(root, mobileX1InstallationKey, {
      value: installation,
      configurable: true,
    });
  } catch {}
  return installation;
}

if (typeof window !== "undefined" && typeof document !== "undefined")
  installMobileX1MainnetRequest({ root: window, doc: document });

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
