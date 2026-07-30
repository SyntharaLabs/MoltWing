const mobileProviderFacades = new WeakMap();
const installedMobileProviderFacades = new WeakSet();
const mobileX1InstallationKey = Symbol.for("moltwing.mobileWalletCompatibility.v5");

function isMobileWalletEnvironment(root) {
  const width = Number(root?.innerWidth || root?.document?.documentElement?.clientWidth || 0);
  const narrow = width > 0 && width <= 900;
  const coarse = Boolean(root?.matchMedia?.("(pointer: coarse)")?.matches);
  const touch = Number(root?.navigator?.maxTouchPoints || 0) > 0;
  const userAgent = String(root?.navigator?.userAgent || "");
  const platform = String(root?.navigator?.platform || "");
  const windows = /Windows/i.test(userAgent) || /^Win/i.test(platform);
  return !windows && narrow && (coarse || touch);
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

function networkLabels(result) {
  return [result?.network, result?.chain, result?.chainId, result?.networkId]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean);
}

function isGenericMainnet(label) {
  return /^(mainnet|mainnet-beta)$/i.test(label);
}

function isExactX1Mainnet(label) {
  return /^(x1:mainnet|x1 mainnet)$/i.test(label);
}

function withRequestedX1Mainnet(result, account, acceptGenericMainnet = false) {
  const labels = networkLabels(result);
  const genericMainnet = labels.some(isGenericMainnet);
  const explicitConflict = labels.some(
    (label) => !isGenericMainnet(label) && !isExactX1Mainnet(label),
  );
  const canonicalizeGenericMainnet =
    acceptGenericMainnet && genericMainnet && !explicitConflict;
  if (explicitConflict)
    return result && typeof result === "object"
      ? {
          ...result,
          publicKey: account || result.publicKey,
          network: `NETWORK CONFLICT: ${labels.join(" | ")}`,
        }
      : result;
  if (labels.length && !canonicalizeGenericMainnet)
    return result && typeof result === "object"
      ? { ...result, publicKey: account || result.publicKey }
      : result;
  if (result && typeof result === "object" && (result.publicKey || result.address))
    return {
      ...result,
      publicKey: account || result.publicKey || result.address,
      ...(canonicalizeGenericMainnet ? { network: "x1:mainnet" } : {}),
      chain: "x1:mainnet",
    };
  return { publicKey: account || null, chain: "x1:mainnet" };
}

function isRequestedOrReportedX1Mainnet(result) {
  const labels = networkLabels(result);
  return !labels.length || labels.some(isExactX1Mainnet);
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
    return new PublicKey(label);
  } catch {
    return raw;
  }
}

function replaceProviderSlot(owner, key, provider, facade) {
  if (!owner || owner[key] !== provider) return false;
  try { owner[key] = facade; } catch {}
  if (owner[key] === facade) return true;
  try {
    Object.defineProperty(owner, key, {
      value: facade,
      writable: true,
      configurable: true,
    });
  } catch {}
  return owner[key] === facade;
}

function createMobileProviderFacade(root, provider, requestMainnet, kind) {
  let connectedAccount = canonicalAccount(root, null, provider);
  let disconnected = false;
  const boundMethods = new Map();
  try {
    provider.on?.("accountChanged", (account) => {
      disconnected = !account;
      connectedAccount = account
        ? canonicalAccount(root, { publicKey: account }, provider)
        : null;
    });
    provider.on?.("disconnect", () => {
      disconnected = true;
      connectedAccount = null;
    });
  } catch {}
  const connect = async function (options) {
    const result = requestMainnet
      ? await provider.connect.call(provider, {
          ...(options && typeof options === "object" ? options : {}),
          chain: "x1:mainnet",
        })
      : arguments.length
        ? await provider.connect.call(provider, options)
        : await provider.connect.call(provider);
    const account = canonicalAccount(root, result, provider);
    const normalized = withRequestedX1Mainnet(
      result,
      account,
      kind === "backpack",
    );
    if (isRequestedOrReportedX1Mainnet(result) && !normalized.publicKey)
      throw new Error("Mobile wallet did not expose the connected account consistently");
    disconnected = false;
    connectedAccount = normalized.publicKey || connectedAccount;
    return normalized;
  };
  const facade = new Proxy(Object.create(null), {
    get(_surface, property) {
      if (property === "publicKey")
        return disconnected ? null : connectedAccount || canonicalAccount(root, null, provider);
      if (property === "connect") return connect;
      const value = Reflect.get(provider, property, provider);
      if (typeof value !== "function") return value;
      const cached = boundMethods.get(property);
      if (cached?.source === value) return cached.bound;
      const bound = value.bind(provider);
      boundMethods.set(property, { source: value, bound });
      return bound;
    },
    has(_surface, property) { return property === "connect" || property in provider; },
  });
  return facade;
}

function installProviderFacade(root, provider, facade, kind) {
  let installed = false;
  const rootKeys = kind === "x1"
    ? ["x1Wallet", "x1wallet", "x1"]
    : ["backpack"];
  for (const key of rootKeys)
    installed = replaceProviderSlot(root, key, provider, facade) || installed;
  if (root?.solana === provider)
    installed = replaceProviderSlot(root, "solana", provider, facade) || installed;
  if (kind === "backpack" && root?.xnft?.solana === provider)
    installed = replaceProviderSlot(root.xnft, "solana", provider, facade) || installed;
  return installed;
}

export function installMobileX1MainnetRequest({ root = globalThis, doc = root?.document } = {}) {
  if (!isMobileWalletEnvironment(root))
    return Object.freeze({ active: false, wrap: () => false, remove() {} });
  if (root?.[mobileX1InstallationKey]) return root[mobileX1InstallationKey];

  const wrap = () => {
    let available = false;
    const candidates = [
      { provider: findMobileX1Provider(root), requestMainnet: true, kind: "x1" },
      { provider: findMobileBackpackProvider(root), requestMainnet: false, kind: "backpack" },
    ];
    for (const { provider, requestMainnet, kind } of candidates) {
      if (!provider || typeof provider.connect !== "function") continue;
      available = true;
      if (installedMobileProviderFacades.has(provider)) continue;
      const facade = mobileProviderFacades.get(provider) ||
        createMobileProviderFacade(root, provider, requestMainnet, kind);
      mobileProviderFacades.set(provider, facade);
      if (!installProviderFacade(root, provider, facade, kind)) continue;
      installedMobileProviderFacades.add(facade);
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

export function installMobileRewardDeferral({ root = globalThis } = {}) {
  if (!isMobileWalletEnvironment(root)) return false;
  const key = Symbol.for("moltwing.mobileRewardDeferral.v1");
  if (root[key]) return true;
  let controller = root.__moltwingReward || null;
  let facade = null;
  const expose = (value) => {
    controller = value || null;
    facade = controller
      ? Object.freeze({
          isReady: (...args) => Boolean(controller.isReady?.(...args)),
          enable: (...args) => controller.enable?.(...args),
        })
      : null;
  };
  expose(controller);
  try {
    Object.defineProperty(root, "__moltwingReward", {
      configurable: true,
      get: () => facade,
      set: expose,
    });
  } catch {
    if (controller) root.__moltwingReward = facade;
  }
  try {
    Object.defineProperty(root, key, { value: true, configurable: true });
  } catch {}
  return true;
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  installMobileX1MainnetRequest({ root: window, doc: document });
  installMobileRewardDeferral({ root: window });
}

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
