"use client";

import { useState } from "react";
import { COMMON_ALLERGENS, SUPPORTED_CITIES } from "@/lib/cities";

export type UserProfile = {
  id: string;
  email: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  budget: number;
};

type AuthModalProps = {
  mode: "auth" | "profile";
  initialProfile: UserProfile | null;
  onSuccess: (profile: UserProfile) => void;
  onLogout?: () => void;
  onClose?: () => void;
};

const DIET_OPTIONS: Array<{
  value: UserProfile["diet"];
  label: string;
  hint: string;
}> = [
  { value: "veg", label: "Veg", hint: "Vegetarian only" },
  { value: "jain", label: "Jain", hint: "Veg & Jain-friendly" },
  { value: "eggetarian", label: "Egg", hint: "Veg + egg" },
  { value: "nonveg", label: "Non-Veg", hint: "All dishes" },
];

export default function AuthModal({
  mode,
  initialProfile,
  onSuccess,
  onLogout,
  onClose,
}: AuthModalProps) {
  const [authTab, setAuthTab] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState(initialProfile?.email ?? "");
  const [password, setPassword] = useState("");
  const [address, setAddress] = useState(
    initialProfile?.address ?? "Indiranagar 100ft Rd, Bengaluru",
  );
  const [city, setCity] = useState(initialProfile?.city ?? "Bengaluru");
  const [diet, setDiet] = useState<UserProfile["diet"]>(
    initialProfile?.diet ?? "veg",
  );
  const [allergens, setAllergens] = useState<string[]>(
    initialProfile?.allergens ?? ["peanut"],
  );
  const [customAllergen, setCustomAllergen] = useState("");
  const [budget, setBudget] = useState(String(initialProfile?.budget ?? 500));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  function addCustomAllergen() {
    const cleaned = customAllergen.trim().toLowerCase();
    if (!cleaned || allergens.includes(cleaned)) {
      setCustomAllergen("");
      return;
    }
    setAllergens((prev) => [...prev, cleaned]);
    setCustomAllergen("");
  }

  async function handleDemoProfile() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/eval/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          diet: "veg",
          allergens: ["peanut"],
          city: "Bengaluru",
          budget: 500,
          setCookie: true,
        }),
      });
      if (!response.ok) {
        throw new Error("Could not create demo profile.");
      }
      const profileRes = await fetch("/api/auth/profile");
      if (!profileRes.ok) {
        throw new Error("Could not load demo profile.");
      }
      const data = (await profileRes.json()) as { profile: UserProfile };
      onSuccess(data.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo setup failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const numericBudget = Math.max(50, Math.trunc(Number(budget) || 500));
      if (mode === "profile") {
        const res = await fetch("/api/auth/profile", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            address,
            city,
            diet,
            allergens,
            budget: numericBudget,
          }),
        });
        const data = (await res.json()) as {
          profile?: UserProfile;
          error?: string;
        };
        if (!res.ok || !data.profile) {
          throw new Error(data.error ?? "Unable to save profile.");
        }
        onSuccess(data.profile);
        return;
      }

      if (authTab === "login") {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          throw new Error(data.error ?? "Invalid email or password.");
        }
        const profileRes = await fetch("/api/auth/profile");
        const profileData = (await profileRes.json()) as {
          profile?: UserProfile;
        };
        if (!profileRes.ok || !profileData.profile) {
          throw new Error("Logged in, but failed to load profile.");
        }
        onSuccess(profileData.profile);
        return;
      }

      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          address,
          city,
          diet,
          allergens,
          budget: numericBudget,
        }),
      });
      const data = (await res.json()) as {
        profile?: UserProfile;
        error?: string;
      };
      if (!res.ok || !data.profile) {
        throw new Error(data.error ?? "Unable to sign up.");
      }
      onSuccess(data.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="anim-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="anim-overlay-in nice-scroll max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-[#f7f5f0] p-6 text-ink-800 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-flame-600 uppercase">
              Twiggy Genie
            </p>
            <h2 className="font-display mt-1 text-2xl font-bold">
              {mode === "profile"
                ? "Your safety profile"
                : authTab === "login"
                  ? "Welcome back"
                  : "Create your account"}
            </h2>
            <p className="mt-1 text-sm text-ink-400">
              Diet, allergens, and budget are enforced in server code on every
              MCP tool call.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-3 py-1 text-sm text-ink-400 transition hover:bg-sand-100"
            >
              Close
            </button>
          )}
        </div>

        {mode === "auth" && (
          <div className="mt-5 grid grid-cols-2 gap-2 rounded-2xl bg-[#ebe4d8] p-1">
            <button
              type="button"
              onClick={() => {
                setAuthTab("login");
                setError("");
              }}
              className={`rounded-xl py-2 text-sm font-semibold transition ${
                authTab === "login"
                  ? "bg-white text-ink-800 shadow-sm"
                  : "text-ink-400"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab("signup");
                setError("");
              }}
              className={`rounded-xl py-2 text-sm font-semibold transition ${
                authTab === "signup"
                  ? "bg-white text-ink-800 shadow-sm"
                  : "text-ink-400"
              }`}
            >
              Sign up
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === "auth" && (
            <>
              <div>
                <label className="text-xs font-semibold tracking-wider text-ink-400 uppercase">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-xl border border-sand-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-flame-500 focus:ring-4 focus:ring-flame-100"
                />
              </div>
              <div>
                <label className="text-xs font-semibold tracking-wider text-ink-400 uppercase">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="mt-1 w-full rounded-xl border border-sand-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-flame-500 focus:ring-4 focus:ring-flame-100"
                />
              </div>
            </>
          )}

          {(mode === "profile" || authTab === "signup") && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold tracking-wider text-ink-400 uppercase">
                    City
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-sand-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-flame-500 focus:ring-4 focus:ring-flame-100"
                  >
                    {SUPPORTED_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold tracking-wider text-ink-400 uppercase">
                    Default Budget (₹)
                  </label>
                  <input
                    type="number"
                    min={50}
                    step={50}
                    required
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-sand-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-flame-500 focus:ring-4 focus:ring-flame-100"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold tracking-wider text-ink-400 uppercase">
                  Delivery address
                </label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Flat, street, landmark"
                  className="mt-1 w-full rounded-xl border border-sand-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-flame-500 focus:ring-4 focus:ring-flame-100"
                />
              </div>

              <div>
                <label className="text-xs font-semibold tracking-wider text-ink-400 uppercase">
                  Diet preference
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {DIET_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setDiet(option.value)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs transition active:scale-[0.97] ${
                        diet === option.value
                          ? "border-leaf-600 bg-leaf-50 font-semibold text-leaf-700 ring-2 ring-leaf-500/20"
                          : "border-sand-300 bg-white text-ink-400 hover:border-leaf-600/50"
                      }`}
                    >
                      <div>{option.label}</div>
                      <div className="mt-0.5 text-[10px] opacity-80">
                        {option.hint}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold tracking-wider text-ink-400 uppercase">
                  Allergens to strictly block
                </label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {[...new Set([...COMMON_ALLERGENS, ...allergens])].map(
                    (item) => {
                      const active = allergens.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleAllergen(item)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition active:scale-95 ${
                            active
                              ? "border-flame-500 bg-[color:var(--danger-bg)] text-[color:var(--danger-text)]"
                              : "border-sand-300 bg-white text-ink-400 hover:border-flame-500/50"
                          }`}
                        >
                          {active ? `No ${item.replace("_", " ")}` : item.replace("_", " ")}
                        </button>
                      );
                    },
                  )}
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    value={customAllergen}
                    onChange={(e) => setCustomAllergen(e.target.value)}
                    placeholder="Add custom allergen..."
                    className="flex-1 rounded-xl border border-sand-300 bg-white px-3 py-1.5 text-xs outline-none transition focus:border-flame-500 focus:ring-4 focus:ring-flame-100"
                  />
                  <button
                    type="button"
                    onClick={addCustomAllergen}
                    className="rounded-xl bg-sand-200 px-3 py-1.5 text-xs font-semibold text-ink-800 transition hover:bg-sand-300 active:scale-95"
                  >
                    Add
                  </button>
                </div>
              </div>
            </>
          )}

          {error && (
            <p className="rounded-xl bg-[color:var(--danger-bg)] px-3 py-2 text-sm text-[color:var(--danger-text)]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-2xl bg-flame-600 py-3 text-sm font-semibold text-white shadow-md transition hover:bg-flame-700 active:scale-[0.98] disabled:opacity-50"
          >
            {busy
              ? "Working..."
              : mode === "profile"
                ? "Save profile"
                : authTab === "login"
                  ? "Sign in"
                  : "Create account & start ordering"}
          </button>
        </form>

        {mode === "auth" && (
          <div className="mt-4 border-t border-sand-200 pt-4">
            <button
              type="button"
              disabled={busy}
              onClick={handleDemoProfile}
              className="w-full rounded-2xl border border-leaf-600 bg-leaf-50 py-2.5 text-sm font-semibold text-leaf-700 transition hover:bg-leaf-100 active:scale-[0.98] disabled:opacity-50"
            >
              Try instant demo (Veg · No Peanut · Bengaluru · ₹500)
            </button>
          </div>
        )}

        {mode === "profile" && onLogout && (
          <div className="mt-4 border-t border-sand-200 pt-4">
            <button
              type="button"
              onClick={onLogout}
              className="w-full rounded-2xl border border-sand-300 py-2.5 text-sm font-semibold text-[color:var(--danger-text)] transition hover:bg-[color:var(--danger-bg)]"
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
